import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";

import { renderBotText } from "@/core/store/bot-messages";
import { defaultRatingText } from "@/core/store/niche";
import {
  parseRatingReplyId,
  parseRatingText,
  RATING_OPTIONS,
  ratingReplyKind,
  ratingRowId,
  ratingThanksText,
} from "@/core/store/ratings";
import { db } from "@/infra/db";
import { customers, orders, tenants, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";

import { sendCtaUrlButton, sendInteractiveList, sendTextMessage } from "./client";
import { requestHumanHandoff } from "./handoff";
import { errorSummary } from "./log";
import { getBrazilianPhoneVariants } from "./phone";
import { customerPhoneVariants, getTenantId } from "./shared";
import type { InboundMessage } from "./webhook";
import { currentWaTenantId, sessionAnyWhere } from "@/infra/whatsapp/tenant-data";
import { loadReviewUrl } from "./review-link";

const MIN = 60_000;
/** Janela de atendimento da Meta: texto livre só até 24 h depois da última mensagem do cliente. */
const WINDOW_MS = 24 * 60 * MIN;
/** Pedido entregue há mais que isto sem pedir a nota: já passou do ponto, não incomoda. */
const STALE_MS = 3 * 60 * MIN;
const MAX_PER_RUN = 10;
/** Cada cliente é perguntado no máximo 1 vez a cada 7 dias (o que também garante 1 por dia). */
const ASK_INTERVAL_MS = 7 * 24 * 60 * MIN;
/** Chance de pedir a nota quando o cliente já pode receber: assim nem todo pedido gera a pergunta. */
export const RATING_ASK_PROBABILITY = 0.5;
/** Marca "decidi não perguntar": não conta na cota semanal nem nos relatórios de pedidos de nota enviados. */
const NOT_ASKED_AT = new Date(0);
/** Atendimento humano depois de nota baixa (1–2): a equipe fala com o cliente. */
const LOW_RATING_HANDOFF_MINUTES = 6 * 60;

type Deps = {
  list: typeof sendInteractiveList;
  text: typeof sendTextMessage;
  cta: typeof sendCtaUrlButton;
};
const defaultDeps: Deps = { list: sendInteractiveList, text: sendTextMessage, cta: sendCtaUrlButton };

const firstNameOf = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

/**
 * Pede a nota (1 a 5) de pedidos entregues há `ratingDelayMin` minutos, por lista no WhatsApp. Só para quem conversou
 * com a loja nas últimas 24 h (texto livre, sem template); respeita opt-out e atendimento humano. Para não incomodar:
 * no máximo 1 pergunta por cliente a cada 7 dias (vários pedidos no dia geram uma só) e sorteio entre os elegíveis.
 */
export async function runRatingRequests(
  now: Date = new Date(),
  deps: Deps = defaultDeps,
  random: () => number = Math.random,
): Promise<{ sent: number; skipped: number }> {
  const result = { sent: 0, skipped: 0 };
  const tenantId = await getTenantId();
  if (!tenantId) return result;
  const settings = await loadStoreSettings(tenantId);
  if (!settings?.botMessages.ratingEnabled) return result;
  const bm = settings.botMessages;
  const [tenantRow] = await db.select({ name: tenants.name, niche: tenants.niche }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);

  const due = await db
    .select({ id: orders.id, orderNumber: orders.orderNumber, customerId: orders.customerId })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(orders.status, "DELIVERED"),
        isNull(orders.ratingRequestedAt),
        isNull(orders.rating),
        lte(orders.updatedAt, new Date(now.getTime() - bm.ratingDelayMin * MIN)),
        gte(orders.updatedAt, new Date(now.getTime() - STALE_MS)),
      ),
    )
    .limit(MAX_PER_RUN);

  /* Quem já foi perguntado na última semana não entra de novo. */
  const askedRecently =
    due.length === 0
      ? []
      : await db
          .select({ customerId: orders.customerId })
          .from(orders)
          .where(
            and(
              eq(orders.tenantId, tenantId),
              inArray(orders.customerId, [...new Set(due.map((o) => o.customerId))]),
              gte(orders.ratingRequestedAt, new Date(now.getTime() - ASK_INTERVAL_MS)),
            ),
          );
  const blocked = new Set(askedRecently.map((r) => r.customerId));
  const decided = new Set<string>(); // um sorteio por cliente por ciclo
  const markNotAsked = (orderId: string) =>
    db.update(orders).set({ ratingRequestedAt: NOT_ASKED_AT }).where(and(eq(orders.id, orderId), isNull(orders.ratingRequestedAt)));

  for (const order of due) {
    try {
      if (blocked.has(order.customerId) || decided.has(order.customerId) || random() >= RATING_ASK_PROBABILITY) {
        decided.add(order.customerId);
        await markNotAsked(order.id);
        result.skipped++;
        continue;
      }
      decided.add(order.customerId);

      const [customer] = await db.select().from(customers).where(and(eq(customers.tenantId, tenantId), eq(customers.id, order.customerId))).limit(1);
      if (!customer) continue;
      const candidates = getBrazilianPhoneVariants(customer.phone).filter((v) => v.startsWith("55"));
      const [session] = candidates.length
        ? await db.select().from(whatsappSessions).where(sessionAnyWhere(tenantId, candidates)).limit(1)
        : [];
      const insideWindow = !!session && now.getTime() - session.lastInteractionAt.getTime() <= WINDOW_MS;
      const paused = !!session?.botPausedUntil && session.botPausedUntil.getTime() > now.getTime();
      if (!session || !insideWindow || paused || session.marketingOptOutAt) {
        // Sem como falar agora: não tenta de novo (o pedido não fica na fila para sempre), sem gastar a cota do cliente.
        await markNotAsked(order.id);
        result.skipped++;
        continue;
      }

      // Reivindica o pedido: dois crons simultâneos nunca pedem a nota duas vezes.
      const claimed = await db
        .update(orders)
        .set({ ratingRequestedAt: now })
        .where(and(eq(orders.id, order.id), isNull(orders.ratingRequestedAt)))
        .returning({ id: orders.id });
      if (claimed.length === 0) continue;

      const body = renderBotText(bm.ratingText.trim() || defaultRatingText(tenantRow?.niche), { nome: firstNameOf(customer.name), atendente: bm.attendantName, loja: tenantRow?.name });
      try {
        await deps.list(
          session.phone,
          body,
          "Dar minha nota",
          RATING_OPTIONS.map((o) => ({ id: ratingRowId(order.id, o.rating), title: o.title, description: o.description })),
        );
        await db
          .insert(whatsappMessages)
          .values({ tenantId, phone: session.phone, role: "assistant", content: body, mediaType: "text" })
          .catch(() => undefined);
        result.sent++;
      } catch (error) {
        console.error("[ratings] envio falhou:", errorSummary(error));
      }
    } catch (error) {
      console.error("[ratings] falha ao processar pedido:", errorSummary(error));
    }
  }
  return result;
}

/** Existe um pedido de nota recente (últimas 24 h) sem resposta para este telefone? Devolve o pedido mais recente. */
async function pendingRatingOrder(phone: string, now: Date): Promise<string | null> {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return null;
  const tenantId = await currentWaTenantId();
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(
      and(
        eq(orders.tenantId, tenantId),
        inArray(customers.phone, variants),
        isNull(orders.rating),
        gte(orders.ratingRequestedAt, new Date(now.getTime() - WINDOW_MS)),
      ),
    )
    .orderBy(orders.ratingRequestedAt)
    .limit(1);
  return row?.id ?? null;
}

/**
 * Grava a nota do pedido (uma vez só) e responde: nota alta convida a avaliar no Google; média pede sugestões;
 * baixa pede desculpas e chama a equipe (bot pausado para o cliente). true = a nota foi registrada agora.
 */
export async function applyRating(phone: string, orderId: string, rating: number, now: Date = new Date(), deps: Deps = defaultDeps): Promise<boolean> {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return false;
  const tenantId = await currentWaTenantId();
  const [row] = await db
    .select({ id: orders.id, orderNumber: orders.orderNumber, tenantId: orders.tenantId, customerName: customers.name })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId), inArray(customers.phone, variants), eq(orders.status, "DELIVERED"), isNull(orders.rating)))
    .limit(1);
  if (!row) return false; // pedido de outra pessoa, ainda não entregue ou já avaliado

  const saved = await db
    .update(orders)
    .set({ rating, ratedAt: now })
    .where(and(eq(orders.id, orderId), isNull(orders.rating)))
    .returning({ id: orders.id });
  if (saved.length === 0) return false;

  const settings = await loadStoreSettings(row.tenantId);
  const googleMin = settings?.botMessages.ratingGoogleMin ?? 4;
  const kind = ratingReplyKind(rating, googleMin);
  const reviewUrl = kind === "GOOGLE" ? await loadReviewUrl(row.tenantId) : null;
  const body = ratingThanksText(kind, firstNameOf(row.customerName), !!reviewUrl);

  if (reviewUrl) await deps.cta(phone, body, "Avaliar no Google", reviewUrl);
  else await deps.text(phone, body);
  await db.insert(whatsappMessages).values({ tenantId, phone, role: "assistant", content: body, mediaType: "text" }).catch(() => undefined);

  if (kind === "SORRY") {
    await requestHumanHandoff(phone, `Nota ${rating}/5 no pedido #${row.orderNumber}: falar com o cliente`, LOW_RATING_HANDOFF_MINUTES);
  }
  return true;
}

/**
 * Antes da IA: se o lote é só a resposta da nota (linha da lista ou "5"), registra e encerra o turno sem chamar o bot.
 * true = tratado aqui.
 */
export async function handleRatingReplies(phone: string, batch: InboundMessage[], now: Date = new Date()): Promise<boolean> {
  if (batch.length === 0) return false;
  try {
    const picks = batch.map((m) => (m.mediaType === "interactive" ? parseRatingReplyId(m.replyId) : null));
    if (picks.every((p) => p !== null)) {
      const last = picks[picks.length - 1]!;
      await applyRating(phone, last.orderId, last.rating, now);
      return true; // mesmo se já avaliado: não vale gastar a IA com um toque repetido
    }
    // Lista que o WhatsApp mostrou como texto: "5", "nota 4"…
    if (batch.length === 1 && batch[0].mediaType === "text") {
      const rating = parseRatingText(batch[0].content);
      if (rating !== null) {
        const orderId = await pendingRatingOrder(phone, now);
        if (orderId) {
          await applyRating(phone, orderId, rating, now);
          return true;
        }
      }
    }
  } catch (error) {
    console.error("[ratings] falha ao registrar nota:", errorSummary(error));
  }
  return false;
}
