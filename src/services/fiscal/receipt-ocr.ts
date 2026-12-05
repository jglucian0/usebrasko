/**
 * Leitura de notinha de compra (NFC-e/SAT ou recibo) a partir da FOTO.
 *
 *  1. QR Code da NFC-e (custo zero): decodifica o QR, busca a página pública da SEFAZ e lê os dados de forma
 *     determinística. Só busca hosts de governo (`*.gov.br` com nfce/fazenda/sefaz): o QR vem de uma foto
 *     enviada por terceiros e jamais pode apontar o servidor para um endereço interno.
 *  2. Reserva: IA multimodal (`ReceiptVisionProvider`; adaptador Gemini abaixo) para recibo sem QR ou página ilegível.
 *
 * Tudo é injetável (`ExtractDeps`) para testar sem rede, sem imagem real e sem chave.
 */
import jsQR from "jsqr";
import jpeg from "jpeg-js";
import { z } from "zod";

import type { ReceiptItem } from "@/core/fiscal/receipt-approval";
import type { GeminiUsageMetadata } from "@/core/super-admin/usage";
import { trackGeminiUsage } from "@/infra/telemetry/usage";
import { geminiUrl } from "@/infra/whatsapp/gemini";
import { DEFAULT_MODEL_CHAIN } from "@/infra/whatsapp/gemini-client";

export type ExtractionMethod = "SEFAZ_QR" | "VISION_AI";

export type ExtractedReceipt = {
  merchantName: string;
  /** 14 dígitos ou nulo. */
  merchantCnpj: string | null;
  /** `YYYY-MM-DD` ou nulo. */
  date: string | null;
  totalCents: number;
  items: ReceiptItem[];
};

export type ReceiptImage = { buffer: Buffer; mimeType: string };

export type ReceiptVisionProvider = {
  extract(image: ReceiptImage): Promise<ExtractedReceipt | null>;
  /** Compra descrita em texto livre ("queijo 2kg R$ 40, agua 1,40 10un"). Opcional. */
  extractText?(text: string): Promise<ExtractedReceipt | null>;
};

export type ExtractResult =
  | { ok: true; method: ExtractionMethod; receipt: ExtractedReceipt }
  | { ok: false; reason: "UNREADABLE" };

/* ------------------------------------------------------------------ */
/* Números e datas                                                     */
/* ------------------------------------------------------------------ */

/** "1.234,56" -> 123456 (sem ponto flutuante no valor); vazio/ilegível -> null. */
export function brMoneyToCents(text: string): number | null {
  const clean = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(clean)) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

function brNumber(text: string): number | null {
  const clean = text.replace(/[^\d.,]/g, "");
  if (!/\d/.test(clean)) return null;
  const n = Number(clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean);
  return Number.isFinite(n) ? n : null;
}

function toIsoDate(text: string | null | undefined): string | null {
  if (!text) return null;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = text.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
}

/* ------------------------------------------------------------------ */
/* Página pública da NFC-e                                             */
/* ------------------------------------------------------------------ */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

const textOf = (html: string) => decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Texto do primeiro elemento com a classe, sem o rótulo `<strong>` interno ("Qtde.:" etc.). */
function spanByClass(block: string, cls: string): string | null {
  const m = block.match(new RegExp(`<(span|div|td|label)[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`, "i"));
  return m ? textOf(m[2].replace(/<strong>[\s\S]*?<\/strong>/gi, "")) : null;
}

/**
 * Lê a página de consulta da NFC-e no layout comum das SEFAZ (classes txtTopo/txtTit/Rqtd/RUN/RvlUnit/valor).
 * Layout diferente, captcha ou página sem itens: devolve null e o fluxo cai na IA.
 */
export function parseSefazHtml(html: string): ExtractedReceipt | null {
  const items: ReceiptItem[] = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const block = row[1];
    if (!/class="[^"]*\btxtTit\b/i.test(block) || !/class="[^"]*\bRqtd\b/i.test(block)) continue;
    const name = spanByClass(block, "txtTit");
    const qty = brNumber(spanByClass(block, "Rqtd") ?? "");
    const unit = (spanByClass(block, "RUN") ?? "UN").toUpperCase();
    const unitCents = brMoneyToCents(spanByClass(block, "RvlUnit") ?? "");
    const totalCents = brMoneyToCents(spanByClass(block, "valor") ?? "");
    if (!name || !qty || qty <= 0 || totalCents === null || totalCents < 0) continue;
    const code = (spanByClass(block, "RCod") ?? "").match(/(\d{3,})/)?.[1];
    items.push({
      name,
      qty,
      unit,
      unitCents: unitCents ?? Math.round(totalCents / qty),
      totalCents,
      ...(code ? { code } : {}),
    });
  }
  if (items.length === 0) return null;

  const merchantName = spanByClass(html, "txtTopo") ?? "";
  const cnpj = textOf(html).match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)?.[0].replace(/\D/g, "") ?? null;
  const date = toIsoDate(textOf(html).match(/Emiss[ãa]o:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  const total = brMoneyToCents(spanByClass(html, "totalNumb") ?? "");
  return {
    merchantName,
    merchantCnpj: cnpj,
    date,
    totalCents: total ?? items.reduce((s, i) => s + i.totalCents, 0),
    items,
  };
}

/** Só páginas públicas de governo: https/http, host `*.gov.br` e com fazenda/nfce/sefaz no endereço. */
export function isSefazUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host.endsWith(".gov.br")) return false;
  return /(nfce|fazenda|sefaz|sefin)/.test(host);
}

const PAGE_TIMEOUT_MS = 8000;
const PAGE_MAX_CHARS = 2_000_000;

/** Busca a página da SEFAZ (timeout e tamanho limitados; confere o host também após redirecionamentos). */
export async function fetchSefazPage(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; notinha/1.0)", accept: "text/html" },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`SEFAZ respondeu ${res.status}`);
  if (res.url && !isSefazUrl(res.url)) throw new Error("Redirecionamento para fora da SEFAZ.");
  const text = await res.text();
  if (text.length > PAGE_MAX_CHARS) throw new Error("Página grande demais.");
  return text;
}

/* ------------------------------------------------------------------ */
/* Resposta da IA                                                      */
/* ------------------------------------------------------------------ */

const visionSchema = z.object({
  merchantName: z.string().trim().default(""),
  merchantCnpj: z.string().nullish(),
  date: z.string().nullish(),
  totalCents: z.coerce.number().nullish(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        qty: z.coerce.number().positive().default(1),
        unit: z.string().trim().nullish(),
        unitPriceCents: z.coerce.number().nullish(),
        totalCents: z.coerce.number().nullish(),
      }),
    )
    .min(1),
});

/** Converte o JSON do modelo (com ou sem cerca ```json) no recibo; qualquer inconsistência -> null. */
export function parseVisionJson(text: string): ExtractedReceipt | null {
  const body = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = visionSchema.safeParse(raw);
  if (!parsed.success) return null;

  const items: ReceiptItem[] = [];
  for (const i of parsed.data.items) {
    const unitCents = i.unitPriceCents != null ? Math.round(i.unitPriceCents) : null;
    const totalCents = i.totalCents != null ? Math.round(i.totalCents) : unitCents !== null ? Math.round(unitCents * i.qty) : null;
    if (totalCents === null || totalCents < 0) return null;
    items.push({
      name: i.name,
      qty: i.qty,
      unit: (i.unit?.trim() || "UN").toUpperCase(),
      unitCents: unitCents ?? Math.round(totalCents / i.qty),
      totalCents,
    });
  }
  const cnpj = (parsed.data.merchantCnpj ?? "").replace(/\D/g, "");
  const total = parsed.data.totalCents != null && parsed.data.totalCents > 0 ? Math.round(parsed.data.totalCents) : items.reduce((s, i) => s + i.totalCents, 0);
  return {
    merchantName: parsed.data.merchantName,
    merchantCnpj: cnpj.length === 14 ? cnpj : null,
    date: toIsoDate(parsed.data.date),
    totalCents: total,
    items,
  };
}

const VISION_PROMPT = `Você lê fotos de cupom fiscal e recibos de compra de uma hamburgueria no Brasil.
Extraia: nome do estabelecimento, CNPJ (14 dígitos, se aparecer), data da compra (YYYY-MM-DD), total e a lista de itens.
Valores SEMPRE em centavos inteiros (R$ 12,50 = 1250). qty é a quantidade (número, pode ter casas decimais, ex.: 2.5 kg); unit é a unidade (KG, G, L, ML, UN, PCT, CX...).
Não invente itens nem valores que não estejam legíveis. Se não for um cupom ou recibo, devolva items vazio.`;

const TEXT_PROMPT = `Você interpreta mensagens em que o dono de uma hamburgueria no Brasil descreve uma compra que fez, por exemplo:
"queijo 2kg R$ 40, agua sem gas 1,40R$ 10un."
Extraia cada item com nome, quantidade, unidade e valor, em centavos inteiros (R$ 12,50 = 1250).
Regra do valor (importante):
- É preço UNITÁRIO (preencha unitPriceCents) quando vier com "cada", "a unidade", "/un", "/kg", "por kg", "x" ou quando o valor aparece ANTES da quantidade (ex.: "agua 1,40 10un" = 10 un a R$ 1,40 cada).
- É valor TOTAL do item (preencha totalCents) quando o valor aparece DEPOIS da quantidade (ex.: "queijo 2kg R$ 40" = R$ 40 pelos 2 kg).
- Na dúvida, trate como TOTAL.
qty é a quantidade (número); unit é a unidade (KG, G, L, ML, UN, PCT, CX...; sem unidade = UN).
Não invente itens. A data e o estabelecimento são opcionais: só preencha se a mensagem trouxer. Se a mensagem não descrever uma compra, devolva items vazio.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    merchantName: { type: "STRING" },
    merchantCnpj: { type: "STRING", nullable: true },
    date: { type: "STRING", nullable: true },
    totalCents: { type: "INTEGER" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          qty: { type: "NUMBER" },
          unit: { type: "STRING" },
          unitPriceCents: { type: "INTEGER" },
          totalCents: { type: "INTEGER" },
        },
        required: ["name", "qty", "totalCents"],
      },
    },
  },
  required: ["merchantName", "totalCents", "items"],
};

/** Um modelo que respondeu 404 (desativado para a conta) não é tentado de novo por um tempo. */
const DEAD_MODEL_TTL_MS = 30 * 60_000;
const deadModels = new Map<string, number>();
const ATTEMPT_TIMEOUT_MS = 15_000;
const TOTAL_BUDGET_MS = 45_000;

/** Adaptador REST do Gemini com saída JSON estruturada; tenta várias chaves e modelos até um responder. */
export class GeminiReceiptProvider implements ReceiptVisionProvider {
  private readonly apiKeys: string[];
  private readonly models: string[];
  private readonly fetchImpl: typeof fetch;

  private readonly retryDelayMs: number;

  constructor(opts: { apiKey?: string; apiKeys?: string[]; models?: string[]; fetchImpl?: typeof fetch; retryDelayMs?: number }) {
    this.retryDelayMs = opts.retryDelayMs ?? 2500;
    this.apiKeys = [...new Set([...(opts.apiKeys ?? []), ...(opts.apiKey ? [opts.apiKey] : [])].map((k) => k.trim()).filter(Boolean))];
    this.models = opts.models ?? receiptModelChain();
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  /** Provedor padrão do ambiente (mesmas chaves e modelos da Malu); nulo sem chave. */
  static fromEnv(): GeminiReceiptProvider | null {
    const apiKeys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_FALLBACK, process.env.GEMINI_API_KEY_PAID].filter((k): k is string => !!k?.trim());
    return apiKeys.length > 0 ? new GeminiReceiptProvider({ apiKeys }) : null;
  }

  async extract(image: ReceiptImage): Promise<ExtractedReceipt | null> {
    return this.call([{ text: VISION_PROMPT }, { inlineData: { mimeType: image.mimeType, data: image.buffer.toString("base64") } }]);
  }

  async extractText(text: string): Promise<ExtractedReceipt | null> {
    return this.call([{ text: TEXT_PROMPT }, { text: `Mensagem do dono:\n${text}` }]);
  }

  /**
   * Percorre chave por chave e, em cada uma, modelo por modelo: 404 (desativado), 429 (cota), 5xx (pico de demanda),
   * 400 e timeout passam para o próximo. Resposta 200 encerra (mesmo sem itens: aí é "não entendi", não falha).
   * Só lança se NENHUMA combinação respondeu.
   */
  private async call(parts: unknown[]): Promise<ExtractedReceipt | null> {
    const body = JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
    });
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    const failures: string[] = [];
    /* Duas rodadas: pico de demanda (503) e cota (429) costumam passar em segundos. */
    for (let round = 0; round < 2; round++) {
    let transient = false;
    for (const apiKey of this.apiKeys) {
      const alive = this.models.filter((m) => (deadModels.get(m) ?? 0) <= Date.now());
      for (const model of alive.length > 0 ? alive : this.models) {
        const remaining = deadline - Date.now();
        if (remaining < 2000) break;
        let res: Response;
        try {
          res = await this.fetchImpl(geminiUrl(model), {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body,
            signal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, remaining)),
          });
        } catch (error) {
          failures.push(`${model}: ${error instanceof Error ? error.name : "erro de rede"}`);
          continue;
        }
        if (res.ok) {
          const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: GeminiUsageMetadata };
          trackGeminiUsage(model, json.usageMetadata, apiKey === process.env.GEMINI_API_KEY_PAID?.trim());
          const out = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
          return parseVisionJson(out);
        }
        if (res.status === 404) deadModels.set(model, Date.now() + DEAD_MODEL_TTL_MS);
        if (res.status === 429 || res.status >= 500) transient = true;
        failures.push(`${model}: ${res.status}`);
      }
    }
    if (!transient || deadline - Date.now() < 8000) break;
    await new Promise((r) => setTimeout(r, this.retryDelayMs));
    }
    // Só códigos de status e nomes de modelo: nada de chave nem do conteúdo da foto/mensagem.
    throw new Error(`Gemini indisponível (${failures.join("; ") || "sem tentativa"})`);
  }
}

/** Cadeia de modelos: GEMINI_RECEIPT_MODEL (se houver) na frente, depois os mesmos da Malu (os 2.x antigos dão 404 nesta conta). */
export function receiptModelChain(): string[] {
  const override = process.env.GEMINI_RECEIPT_MODEL?.trim();
  return [...new Set([...(override ? [override] : []), ...DEFAULT_MODEL_CHAIN])];
}

/* ------------------------------------------------------------------ */
/* QR Code da imagem                                                   */
/* ------------------------------------------------------------------ */

/** Reduz pela metade (QR de foto grande costuma decodificar melhor em escala menor). */
function halve(data: ArrayLike<number>, width: number, height: number) {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const src = (y * 2 * width + x * 2) * 4;
      const dst = (y * w + x) * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Decodifica o QR Code de uma foto JPEG (formato que o WhatsApp entrega). Outros formatos ou foto ilegível: null
 * (o fluxo segue para a IA). Nunca lança erro.
 */
export function decodeQrFromImage(image: ReceiptImage): string | null {
  if (!/jpe?g/i.test(image.mimeType)) return null;
  try {
    const decoded = jpeg.decode(image.buffer, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 20, maxMemoryUsageInMB: 200 });
    let frame: { data: Uint8ClampedArray; width: number; height: number } = {
      data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength),
      width: decoded.width,
      height: decoded.height,
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "attemptBoth" });
      if (result?.data) return result.data;
      if (frame.width < 600 || frame.height < 600) break;
      frame = halve(frame.data, frame.width, frame.height);
    }
  } catch {
    /* imagem corrompida ou grande demais: cai na IA */
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Orquestração                                                        */
/* ------------------------------------------------------------------ */

export type ExtractDeps = {
  decodeQr: (image: ReceiptImage) => string | null;
  fetchPage: (url: string) => Promise<string>;
  vision: ReceiptVisionProvider | null;
};

export const defaultExtractDeps = (): ExtractDeps => ({
  decodeQr: decodeQrFromImage,
  fetchPage: (url) => fetchSefazPage(url),
  vision: GeminiReceiptProvider.fromEnv(),
});

/** Compra descrita em texto (mensagem do dono): só a IA entende; sem provedor ou sem resposta útil, UNREADABLE. */
export async function extractReceiptFromText(text: string, vision: ReceiptVisionProvider | null = GeminiReceiptProvider.fromEnv()): Promise<ExtractResult> {
  if (!vision?.extractText) return { ok: false, reason: "UNREADABLE" };
  try {
    const receipt = await vision.extractText(text);
    if (receipt) return { ok: true, method: "VISION_AI", receipt };
  } catch (error) {
    console.error("[receipt-ocr] IA indisponível (texto):", error instanceof Error ? error.message : "erro");
  }
  return { ok: false, reason: "UNREADABLE" };
}

/** QR da SEFAZ primeiro (custo zero); se não houver QR válido ou a página falhar, IA multimodal. */
export async function extractReceipt(image: ReceiptImage, deps: ExtractDeps = defaultExtractDeps()): Promise<ExtractResult> {
  const qr = deps.decodeQr(image);
  if (qr && isSefazUrl(qr)) {
    try {
      const receipt = parseSefazHtml(await deps.fetchPage(qr));
      if (receipt) return { ok: true, method: "SEFAZ_QR", receipt };
    } catch {
      /* SEFAZ fora do ar, captcha ou bloqueio: segue para a IA */
    }
  }
  if (deps.vision) {
    try {
      const receipt = await deps.vision.extract(image);
      if (receipt) return { ok: true, method: "VISION_AI", receipt };
    } catch (error) {
      console.error("[receipt-ocr] IA indisponível (imagem):", error instanceof Error ? error.message : "erro");
    }
  }
  return { ok: false, reason: "UNREADABLE" };
}
