import { and, eq, gt, gte, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";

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
import { currentWaTenantId, sessionAnyWhere, sessionWhere } from "@/infra/whatsapp/tenant-data";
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

/**
 * Pedido de nota ainda aberto (últimas 24 h) para este telefone. Se o cliente já falou de outra coisa depois da
 * pergunta, a avaliação foi deixada de lado: um "5" solto dali em diante é conversa comum.
 */
async function pendingRatingOrder(phone: string, now: Date, currentWamids: string[]): Promise<string | null> {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return null;
  const tenantId = await currentWaTenantId();
  const [row] = await db
    .select({ id: orders.id, askedAt: orders.ratingRequestedAt })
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
  if (!row?.askedAt) return null;
  const [talked] = await db
    .select({ id: whatsappMessages.id })
    .from(whatsappMessages)
    .where(
      and(
        eq(whatsappMessages.tenantId, tenantId),
        eq(whatsappMessages.phone, phone),
        eq(whatsappMessages.role, "user"),
        gt(whatsappMessages.createdAt, row.askedAt),
        currentWamids.length > 0 ? notInArray(whatsappMessages.wamid, currentWamids) : undefined,
      ),
    )
    .limit(1);
  return talked ? null : row.id;
}

/** Fecha o atendimento atual: estado e rascunho zerados e o que veio antes deixa de ser contexto. */
export async function endConversationCycle(tenantId: string, phone: string): Promise<void> {
  await db
    .update(whatsappSessions)
    .set({ state: "IDLE", draftCart: [], addressConfirmed: false, paymentMethod: null, sessionStartedAt: sql`now()`, updatedAt: sql`now()` })
    .where(sessionWhere(tenantId, phone));
}

/**
 * Grava a nota do pedido (uma vez só) e responde: nota alta convida a avaliar no Google; média pede sugestões;
 * baixa pede desculpas e chama a equipe (bot pausado para o cliente). true = a nota foi registrada agora.
 */
export async function applyRating(
  phone: string,
  orderId: string,
  rating: number,
  now: Date = new Date(),
  deps: Deps = defaultDeps,
  /** `reply: false` = o cliente escreveu mais coisa junto: só grava; quem responde é a atendente. */
  { reply = true }: { reply?: boolean } = {},
): Promise<boolean> {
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
  if (reply) {
    const reviewUrl = kind === "GOOGLE" ? await loadReviewUrl(row.tenantId) : null;
    const body = ratingThanksText(kind, firstNameOf(row.customerName), !!reviewUrl);

    if (reviewUrl) await deps.cta(phone, body, "Avaliar no Google", reviewUrl);
    else await deps.text(phone, body);
    await db.insert(whatsappMessages).values({ tenantId, phone, role: "assistant", content: body, mediaType: "text" }).catch(() => undefined);
  }
  /* A avaliação acaba aqui, sem esperar clique no Google. Só a nota média continua a conversa (pedimos sugestões). */
  if (!(reply && kind === "FEEDBACK")) {
    await endConversationCycle(tenantId, phone).catch((e) => console.error("[ratings] falha ao encerrar o ciclo:", errorSummary(e)));
  }

  if (kind === "SORRY") {
    await requestHumanHandoff(phone, `Nota ${rating}/5 no pedido #${row.orderNumber}: falar com o cliente`, LOW_RATING_HANDOFF_MINUTES);
  }
  return true;
}

/**
 * Antes da IA: tira do lote o que é resposta da nota (linha da lista ou "5") e grava. Devolve o que sobrou para a
 * atendente responder (vazio = turno encerrado aqui). Nota baixa gravada: a equipe assume e a IA não entra.
 */
export async function consumeRatingReplies(
  phone: string,
  batch: InboundMessage[],
  now: Date = new Date(),
  deps: Deps = defaultDeps,
): Promise<InboundMessage[]> {
  if (batch.length === 0) return batch;
  try {
    const taps = batch.flatMap((m) => {
      const pick = m.mediaType === "interactive" ? parseRatingReplyId(m.replyId) : null;
      return pick ? [{ m, ...pick }] : [];
    });
    const typed = batch.flatMap((m) => {
      const rating = m.mediaType === "text" ? parseRatingText(m.content) : null;
      return rating === null ? [] : [{ m, rating }];
    });
    const pendingOrderId = taps.length === 0 && typed.length > 0 ? await pendingRatingOrder(phone, now, batch.map((m) => m.wamid)) : null;
    const picks = pendingOrderId ? typed.map((t) => ({ ...t, orderId: pendingOrderId })) : taps;
    if (picks.length === 0) return batch;

    const rest = batch.filter((m) => !picks.some((p) => p.m === m));
    const last = picks[picks.length - 1];
    const saved = await applyRating(phone, last.orderId, last.rating, now, deps, { reply: rest.length === 0 });
    return saved && last.rating <= 2 ? [] : rest; // toque repetido não vale gastar a IA: já saiu de `rest`
  } catch (error) {
    console.error("[ratings] falha ao registrar nota:", errorSummary(error));
    return batch;
  }
}
