import {
  GeminiHttpError,
  normalizeContents,
  GeminiUnavailableError,
  geminiUrl,
  normalizeModel,
  sanitizeErrorBody,
  type GeminiContent,
  type GeminiRequest,
} from "./gemini";
import type { GeminiUsageMetadata } from "@/core/super-admin/usage";
import { trackGeminiUsage } from "@/infra/telemetry/usage";

/**
 * Cadeia de modelos, em ordem: os Flash-Lite (mais rápidos) primeiro, depois os Flash. GEMINI_MODEL substitui o
 * PRIMEIRO. Um modelo desativado para a conta responde 404 e só é pulado.
 */
export const DEFAULT_MODEL_CHAIN = [
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-3.8-flash",
  "gemini-2.0-flash",
] as const;

export function modelChain(): string[] {
  const override = (process.env.GEMINI_MODEL ?? "").trim();
  const chain = override ? [override, ...DEFAULT_MODEL_CHAIN.slice(1)] : [...DEFAULT_MODEL_CHAIN];
  return [...new Set(chain.map(normalizeModel))];
}

/**
 * Reserva GRATUITA: se existir GEMINI_API_KEY_FALLBACK (chave de OUTRO projeto do Google AI Studio, sem faturamento),
 * ela só é usada quando a chave principal falhou em todos os modelos. Só modelos estáveis, para nunca cobrar nem usar preview.
 */
export const FALLBACK_MODEL_CHAIN = ["gemini-2.5-flash-lite", "gemini-2.5-flash"] as const;

/** Erros transitórios: vale repetir no mesmo modelo e, esgotado, trocar de modelo. */
export const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);
/** Backoff entre as repetições no mesmo modelo (1ª chamada + 2 repetições). */
export const BACKOFF_MS = [800, 2000] as const;

/** Um modelo lento não pode comer o orçamento dos próximos: 12 s por tentativa. */
const ATTEMPT_TIMEOUT_MS = 12_000;
/** Orçamento total de uma chamada (todos os modelos): o after() do webhook tem teto de 60s. */
const TOTAL_BUDGET_MS = 40_000;
const MIN_ATTEMPT_MS = 3_000;
/** Fatia do orçamento que cada chave gratuita pode usar antes de passar a vez à próxima. */
const FREE_KEY_BUDGET_MS = 12_000;
/** Modelo que respondeu 404 (desativado para a conta) não é tentado de novo por um tempo. */
const DEAD_MODEL_TTL_MS = 30 * 60_000;

const deadModels = new Map<string, number>();
/**
 * Degradação por modelo após 400: 0 = pedido completo; 1 = sem thinkingConfig; 2 = sem thinkingConfig e sem toolConfig.
 * (Modelos "preview" costumam recusar só a configuração, não o conteúdo.)
 */
const degradeLevel = new Map<string, number>();
export function resetDeadModels(): void {
  deadModels.clear();
  degradeLevel.clear();
}

/** Sem "pensar" (thinkingBudget 0) e com teto curto a resposta sai rápido e do tamanho de uma mensagem de WhatsApp. */
export const MAX_OUTPUT_TOKENS = 180;
/** Folga usada quando o teto curto cortou a resposta, ou quando o modelo não aceita desligar o "pensar" (que gasta o teto). */
const ROOMY_OUTPUT_TOKENS = 1024;
const GENERATION_CONFIG = { temperature: 0.35, maxOutputTokens: ROOMY_OUTPUT_TOKENS };

export type GenerateDeps = {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/**
 * Chamada ao Gemini com resiliência:
 *  - 429/500/502/503/504: até 2 repetições no mesmo modelo (800 ms, 2000 ms) e então o PRÓXIMO modelo,
 *    com o mesmo corpo (texto, áudio/imagem inline e tools intactos);
 *  - 404 (modelo desativado) e timeout: próximo modelo na hora, sem repetir;
 *  - 400/401/403 e demais 4xx: falha imediata, sem repetição e sem trocar de modelo.
 */
export async function generateContent(req: GeminiRequest, deps: GenerateDeps = {}): Promise<GeminiContent | null> {
  const mainKey = process.env.GEMINI_API_KEY;
  if (!mainKey) throw new Error("GEMINI_API_KEY não definida.");
  const now = deps.now ?? Date.now;
  const deadline = now() + TOTAL_BUDGET_MS;

  /* Ordem: principal (gratuita) → reserva gratuita → paga (último recurso). Chaves repetidas/vazias caem fora. */
  const plan: Array<{ key: string; chain: string[]; scope: string }> = [{ key: mainKey, chain: modelChain(), scope: "main" }];
  const add = (key: string | undefined, chain: string[], scope: string) => {
    const k = (key ?? "").trim();
    if (k && !plan.some((p) => p.key === k)) plan.push({ key: k, chain, scope });
  };
  add(process.env.GEMINI_API_KEY_FALLBACK, [...FALLBACK_MODEL_CHAIN], "fallback");
  add(process.env.GEMINI_API_KEY_PAID, modelChain(), "paid");

  let firstError: unknown;
  for (let i = 0; i < plan.length; i++) {
    const { key, chain, scope } = plan[i];
    const last = i === plan.length - 1;
    /* Chaves que não são a última têm sub-orçamento: sobra tempo para a seguinte (a paga) responder. */
    const keyDeadline = last ? deadline : Math.min(deadline - MIN_ATTEMPT_MS * 2, now() + FREE_KEY_BUDGET_MS);
    try {
      return await generateWithKey(req, key, chain, scope, keyDeadline, deps, !last);
    } catch (error) {
      firstError ??= error;
      if (!last) {
        console.error(`[whatsapp-bot] chave ${scope} falhou; tentando a próxima:`, error instanceof Error ? error.message.slice(0, 200) : "erro");
      }
    }
  }
  throw firstError; // o erro que importa é o da chave principal
}

async function generateWithKey(
  req: GeminiRequest,
  key: string,
  chain: string[],
  scope: string,
  deadline: number,
  deps: GenerateDeps,
  /** Há outra chave depois desta: 429 (cota) troca de modelo/chave na hora, sem backoff. */
  hasNextKey = false,
): Promise<GeminiContent | null> {
  const sleep = deps.sleep ?? realSleep;
  const now = deps.now ?? Date.now;
  const stateKey = (m: string) => `${scope}:${m}`;

  // Corpo montado uma vez por variante (com/sem thinkingConfig): o payload multimodal é idêntico em todos os modelos.
  const buildBody = (level: number) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: req.systemInstruction }] },
      contents: normalizeContents(req.contents),
      tools: [{ functionDeclarations: req.functionDeclarations }],
      ...(level >= 2 ? {} : { toolConfig: { functionCallingConfig: { mode: "AUTO" } } }),
      generationConfig:
        level === 0
          ? { ...GENERATION_CONFIG, maxOutputTokens: roomy ? ROOMY_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingBudget: 0 } }
          : GENERATION_CONFIG,
    });
  /** O teto curto cortou uma resposta: repete com folga (nunca sai frase pela metade). */
  let roomy = false;

  const log: string[] = [];
  /** 400 de um modelo não encerra o turno: outro modelo pode aceitar. Só falha se TODOS recusarem. */
  let lastBadRequest: GeminiHttpError | null = null;
  const alive = chain.filter((m) => (deadModels.get(stateKey(m)) ?? 0) <= now());
  const candidates = alive.length > 0 ? alive : chain; // tudo "morto": tenta mesmo assim

  for (const model of candidates) {
    for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
      const remaining = deadline - now();
      if (remaining < MIN_ATTEMPT_MS) {
        log.push(`${model}: orçamento de tempo esgotado`);
        throw new GeminiUnavailableError(log);
      }

      let res: Response;
      try {
        res = await fetch(geminiUrl(model), {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: buildBody(degradeLevel.get(stateKey(model)) ?? 0),
          signal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, remaining)),
        });
      } catch (error) {
        if (isTimeout(error)) {
          log.push(`${model}: timeout`);
          break; // já esperou bastante: próximo modelo
        }
        log.push(`${model}: erro de rede`);
        if (attempt < BACKOFF_MS.length) {
          await sleep(BACKOFF_MS[attempt]);
          continue;
        }
        break;
      }

      if (res.ok) {
        const json = (await res.json()) as { candidates?: { content?: GeminiContent; finishReason?: string }[]; usageMetadata?: GeminiUsageMetadata };
        trackGeminiUsage(model, json.usageMetadata, scope === "paid");
        const candidate = json.candidates?.[0];
        if (candidate?.finishReason === "MAX_TOKENS" && !roomy && (degradeLevel.get(stateKey(model)) ?? 0) === 0) {
          roomy = true;
          log.push(`${model}: resposta cortada, repetindo com teto maior`);
          attempt--;
          continue;
        }
        return candidate?.content ?? null;
      }

      const errorBody = sanitizeErrorBody(await res.text().catch(() => ""), key);
      const httpError = new GeminiHttpError(res.status, errorBody, model);

      if (res.status === 404) {
        deadModels.set(stateKey(model), now() + DEAD_MODEL_TTL_MS);
        log.push(`${model}: 404 ${errorBody.slice(0, 120)}`);
        break; // modelo indisponível para a conta: próximo
      }
      if (res.status === 400) {
        const level = degradeLevel.get(stateKey(model)) ?? 0;
        if (level < 2) {
          // Pode ser só a configuração: repete o MESMO modelo com um pedido mais simples (sem gastar backoff).
          degradeLevel.set(stateKey(model), level + 1);
          log.push(`${model}: 400, repetindo com pedido simplificado (nível ${level + 1})`);
          attempt--;
          continue;
        }
        lastBadRequest = httpError;
        log.push(`${model}: 400 ${errorBody.slice(0, 120)}`);
        console.error("[whatsapp-bot] gemini 400:", model, errorBody.slice(0, 200), describeShape(req));
        break; // este modelo recusou o pedido: tenta o próximo
      }
      if (!TRANSIENT_STATUSES.has(res.status)) {
        throw httpError; // 401/403/...: chave/permissão, trocar de modelo não ajuda
      }

      log.push(`${model}: ${res.status}`);
      if (res.status === 429 && hasNextKey) break; // cota esgotada: esperar não ajuda, passa adiante
      if (attempt < BACKOFF_MS.length) {
        await sleep(BACKOFF_MS[attempt]);
        continue;
      }
      // Esgotou as repetições neste modelo: segue para o próximo.
    }
  }

  if (lastBadRequest) throw lastBadRequest;
  throw new GeminiUnavailableError(log);
}

/** Forma do pedido (papéis e tipos de parte, sem conteúdo): ajuda a achar a causa de um 400 sem vazar a conversa. */
function describeShape(req: GeminiRequest): string {
  const shape = req.contents.map((c) => `${c.role[0]}:${(c.parts ?? []).map((p) => (p.text !== undefined ? "t" : p.inlineData ? "i" : p.functionCall ? "fc" : p.functionResponse ? "fr" : "?")).join("")}`);
  return shape.join(" ");
}
