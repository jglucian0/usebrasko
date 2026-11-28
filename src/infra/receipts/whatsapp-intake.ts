/**
 * Compra pelo WhatsApp: a FOTO da notinha ou o TEXTO ("queijo 2kg R$ 40, agua 1,40 10un") enviados pelo telefone do
 * dono viram rascunho para conferência. A Malu NUNCA responde o número do dono (áudio, figurinha e botão são ignorados);
 * qualquer outro número segue no atendimento normal.
 */
import { eq } from "drizzle-orm";

import { isOwnerPhone } from "@/core/fiscal/receipt-approval";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { downloadMedia, sendCtaUrlButton, sendTextMessage } from "@/infra/whatsapp/client";
import { appUrl } from "@/infra/whatsapp/shared";
import type { InboundMessage } from "@/infra/whatsapp/webhook";
import { extractReceipt, extractReceiptFromText, type ExtractedReceipt, type ExtractResult, type ReceiptImage } from "@/services/fiscal/receipt-ocr";

import { createReceiptDraft, draftExistsForMessage } from "./drafts";

export type IntakeDeps = {
  loadOwnerPhone: (tenantId: string) => Promise<string | null>;
  download: (mediaId: string) => Promise<ReceiptImage>;
  extract: (image: ReceiptImage) => Promise<ExtractResult>;
  extractText: (text: string) => Promise<ExtractResult>;
  reply: (to: string, text: string) => Promise<void>;
  /** Mensagem com botão nativo (cta_url) para abrir a conferência: o link nunca vai em texto solto. */
  replyCta: (to: string, body: string, buttonText: string, url: string) => Promise<void>;
  adminBaseUrl: string;
};

/** Telefone do dono: cadastrado no tenant; `OWNER_WHATSAPP_PHONE` serve de reserva. */
export async function loadOwnerPhone(tenantId: string): Promise<string | null> {
  const [row] = await db.select({ phone: storeSettings.ownerPhone }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
  return row?.phone?.trim() || process.env.OWNER_WHATSAPP_PHONE?.trim() || null;
}

export async function saveOwnerPhone(tenantId: string, phone: string | null): Promise<void> {
  await db.update(storeSettings).set({ ownerPhone: phone }).where(eq(storeSettings.tenantId, tenantId));
}

/** O painel é sempre https (login com cookie seguro): só localhost fica em http. */
export function secureBaseUrl(url: string): string {
  return /^http:\/\/(localhost|127\.0\.0\.1)/i.test(url) ? url : url.replace(/^http:\/\//i, "https://");
}

export const defaultIntakeDeps = (): IntakeDeps => ({
  loadOwnerPhone,
  download: downloadMedia,
  extract: (image) => extractReceipt(image),
  extractText: (text) => extractReceiptFromText(text),
  reply: async (to, text) => {
    await sendTextMessage(to, text);
  },
  replyCta: async (to, body, buttonText, url) => {
    await sendCtaUrlButton(to, body, buttonText, url);
  },
  adminBaseUrl: secureBaseUrl(appUrl()),
});

/**
 * Separa o que é do dono (foto -> notinha, texto -> compra por texto; o resto dele é descartado, a Malu não responde)
 * do que segue para o bot. Erro ao consultar o dono nunca desvia nem descarta mensagem: tudo fica com o bot.
 */
export async function partitionOwnerMessages(
  messages: InboundMessage[],
  tenantId: string,
  deps: Pick<IntakeDeps, "loadOwnerPhone">,
): Promise<{ photos: InboundMessage[]; texts: InboundMessage[]; rest: InboundMessage[] }> {
  const untouched = { photos: [], texts: [], rest: messages };
  if (messages.length === 0) return untouched;
  let ownerPhone: string | null;
  try {
    ownerPhone = await deps.loadOwnerPhone(tenantId);
  } catch {
    return untouched;
  }
  if (!ownerPhone) return untouched;
  const photos: InboundMessage[] = [];
  const texts: InboundMessage[] = [];
  const rest: InboundMessage[] = [];
  for (const m of messages) {
    if (!isOwnerPhone(m.phone, ownerPhone)) rest.push(m);
    else if (m.mediaType === "image" && m.mediaId) photos.push(m);
    else if (m.mediaType === "text") texts.push(m);
    // áudio, figurinha, botão, foto sem mídia: do dono, mas não é compra; a Malu não responde.
  }
  return { photos, texts, rest };
}

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MAX_LISTED = 8;

/** Resumo para o dono: itens lidos e total (o link de conferência vai no botão, não no texto). */
export function buildReceiptReply(receipt: ExtractedReceipt, method: "SEFAZ_QR" | "VISION_AI", kind: "PHOTO" | "TEXT" = "PHOTO"): string {
  const lines = receipt.items.slice(0, MAX_LISTED).map((i) => `• ${i.name} — ${i.qty.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${i.unit} — R$ ${brl(i.totalCents)}`);
  if (receipt.items.length > MAX_LISTED) lines.push(`… e mais ${receipt.items.length - MAX_LISTED} item(ns)`);
  return [
    kind === "TEXT"
      ? "🧾 Entendi a compra assim:"
      : `🧾 Li a notinha${receipt.merchantName ? ` de ${receipt.merchantName}` : ""} (${method === "SEFAZ_QR" ? "QR Code da SEFAZ" : "leitura por IA"}):`,
    "",
    ...lines,
    "",
    `Total: R$ ${brl(receipt.totalCents)}`,
    "",
    kind === "TEXT" ? "Nada foi lançado ainda. Confira os valores (principalmente total x preço unitário), ajuste e aprove pelo botão abaixo." : "Nada foi lançado ainda. Confira, ajuste e aprove pelo botão abaixo.",
  ].join("\n");
}

export type IntakeOutcome = { status: "CREATED"; draftId: string } | { status: "DUPLICATE" } | { status: "UNREADABLE" };

export const REVIEW_BUTTON_TEXT = "Conferir notinha";

const UNREADABLE_TEXT =
  "Não consegui ler essa notinha 😕. Tente de novo com a foto bem de frente, com boa luz (se for cupom fiscal, mostre o QR Code inteiro) ou envie pelo painel em Estoque.";

/** Uma foto do dono: lê, grava o rascunho (idempotente por wamid) e responde na janela de 24 h. Nunca lança erro. */
export async function processOwnerReceipt(
  tenantId: string,
  msg: { wamid: string; phone: string; mediaId: string },
  deps: IntakeDeps = defaultIntakeDeps(),
): Promise<IntakeOutcome> {
  const safeReply = (text: string) => deps.reply(msg.phone, text).catch(() => undefined);
  const safeCta = (body: string, url: string) => deps.replyCta(msg.phone, body, REVIEW_BUTTON_TEXT, url).catch(() => undefined);
  try {
    if (await draftExistsForMessage(tenantId, msg.wamid)) return { status: "DUPLICATE" };

    let extracted: ExtractResult;
    try {
      extracted = await deps.extract(await deps.download(msg.mediaId));
    } catch {
      extracted = { ok: false, reason: "UNREADABLE" };
    }
    if (!extracted.ok) {
      await safeReply(UNREADABLE_TEXT);
      return { status: "UNREADABLE" };
    }

    const draft = await createReceiptDraft(tenantId, {
      source: "WHATSAPP",
      whatsappMessageId: msg.wamid,
      method: extracted.method,
      receipt: extracted.receipt,
    });
    // Outra entrega do mesmo webhook ganhou a corrida: ela é quem responde.
    if (!draft) return { status: "DUPLICATE" };

    await safeCta(buildReceiptReply(extracted.receipt, extracted.method), `${deps.adminBaseUrl}/admin/estoque/conferir/${draft.id}`);
    return { status: "CREATED", draftId: draft.id };
  } catch (error) {
    console.error("[receipt-intake] falha:", error instanceof Error ? error.name : "erro");
    await safeReply(UNREADABLE_TEXT);
    return { status: "UNREADABLE" };
  }
}

/**
 * Ponto de entrada do webhook: devolve o que segue para o bot, as fotos e os textos do dono (com o tenant).
 * Qualquer erro deixa tudo com o bot.
 */
export async function splitOwnerReceipts(
  messages: InboundMessage[],
  deps: Pick<IntakeDeps, "loadOwnerPhone"> & { getTenantId?: () => Promise<string | null> } = { loadOwnerPhone },
): Promise<{ rest: InboundMessage[]; photos: InboundMessage[]; texts: InboundMessage[]; tenantId: string | null }> {
  const untouched = { rest: messages, photos: [], texts: [], tenantId: null };
  if (messages.length === 0) return untouched;
  try {
    const tenantId = await (deps.getTenantId ?? (await import("@/infra/whatsapp/shared")).getTenantId)();
    if (!tenantId) return untouched;
    return { ...(await partitionOwnerMessages(messages, tenantId, deps)), tenantId };
  } catch {
    return untouched;
  }
}

const HELP_TEXT =
  "Não entendi 😕. Para lançar uma compra, mande a foto da notinha ou escreva os itens com quantidade e valor, por exemplo:\n\nqueijo 2kg R$ 40, agua sem gas 1,40 10un\n\n(valor depois da quantidade = total do item; valor antes da quantidade = preço de cada unidade).";

export type TextOutcome = { status: "CREATED"; draftId: string } | { status: "DUPLICATE" } | { status: "NOT_UNDERSTOOD" };

/** Texto do dono descrevendo uma compra: a IA monta os itens, grava o rascunho (idempotente por wamid) e responde. */
export async function processOwnerText(
  tenantId: string,
  msg: { wamid: string; phone: string; text: string },
  deps: IntakeDeps = defaultIntakeDeps(),
): Promise<TextOutcome> {
  const safeReply = (text: string) => deps.reply(msg.phone, text).catch(() => undefined);
  const safeCta = (body: string, url: string) => deps.replyCta(msg.phone, body, REVIEW_BUTTON_TEXT, url).catch(() => undefined);
  try {
    if (await draftExistsForMessage(tenantId, msg.wamid)) return { status: "DUPLICATE" };

    // Sem nenhum número não há quantidade nem valor: nem gasta a IA.
    if (!/\d/.test(msg.text)) {
      await safeReply(HELP_TEXT);
      return { status: "NOT_UNDERSTOOD" };
    }
    const extracted = await deps.extractText(msg.text).catch((): ExtractResult => ({ ok: false, reason: "UNREADABLE" }));
    if (!extracted.ok) {
      await safeReply(HELP_TEXT);
      return { status: "NOT_UNDERSTOOD" };
    }

    const draft = await createReceiptDraft(tenantId, {
      source: "WHATSAPP",
      whatsappMessageId: msg.wamid,
      method: extracted.method,
      receipt: extracted.receipt,
    });
    if (!draft) return { status: "DUPLICATE" };

    await safeCta(buildReceiptReply(extracted.receipt, extracted.method, "TEXT"), `${deps.adminBaseUrl}/admin/estoque/conferir/${draft.id}`);
    return { status: "CREATED", draftId: draft.id };
  } catch (error) {
    console.error("[receipt-intake] falha no texto:", error instanceof Error ? error.name : "erro");
    await safeReply(HELP_TEXT);
    return { status: "NOT_UNDERSTOOD" };
  }
}
