import { and, asc, desc, eq, gt, inArray, lte, or } from "drizzle-orm";

import { sendFailureOutcome } from "@/core/failures/send-failure";
import { describeCartForTemplate, restoreSavedCart, type RestoredLine } from "@/core/cart/saved-cart";
import { couponCodeFor, formatCouponDeadline, reopenTemplateParams } from "@/core/marketing/campaign";
import { resolveStorePhrase } from "@/core/store/bot-brand";
import { templateParams } from "@/core/whatsapp/templates";
import { DEFAULT_ATTENDANT_NAME, DEFAULT_STORE_LABEL, randomDelayMs, renderBotText } from "@/core/store/bot-messages";
import { abandonedChatVariants, defaultCartCouponText, defaultCartText, reopenVariants } from "@/core/store/niche";
import { getStoreStatus, nextOpeningAt } from "@/core/store/opening-hours";
import { isStoreOpenWithMargin } from "@/lib/cron/guard";
import { isOpenWithMargin } from "@/lib/cron/operating-window";
import { SAVED_CART_TTL_MS, loadCartSnapshotForCustomer } from "@/infra/carts";
import { normalizeBrPhone } from "@/infra/auth/otp";
import { db } from "@/infra/db";
import { loadCatalog } from "@/infra/db/queries";
import { coupons, customers, orders, tenants, whatsappFollowups, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";

import { hasWhatsAppChannel } from "./channel";
import { trackSend } from "@/infra/marketing/delivery";

import { sendCtaUrlButton, sendTemplateMessage, sendTextMessage } from "./client";
import { errorSummary, sendErrorReason } from "./log";
import { getBrazilianPhoneVariants } from "./phone";
import { appUrl, customerPhoneVariants, getTenantId } from "./shared";
import { generateQuickMenuLink, getCustomerContext } from "./tools";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";
import { currentWaTenantId, SESSION_KEY, sessionAnyWhere, sessionWhere } from "@/infra/whatsapp/tenant-data";

/** Janela de atendimento da Meta: texto livre só até 24 h depois da última mensagem do cliente. */
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PER_RUN = 30;
/** O link do cardápio enviado no retorno vale mais que o do chat (o cliente pode demorar a ver). */
const MENU_LINK_MINUTES = 180;

/* ------------------------------------------------------------------ */
/* Texto                                                               */
/* ------------------------------------------------------------------ */

/** Mesmo dia no calendário de Brasília. */
export function sameDaySaoPaulo(a: Date, b: Date): boolean {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  return day(a) === day(b);
}

/** Variações (humanizado): a primeira é o texto aprovado pela loja. */
export function reopenMessage(firstName: string | null, variant: number, attendant: string = DEFAULT_ATTENDANT_NAME, store: string = DEFAULT_STORE_LABEL, niche?: string | null): string {
  const name = firstName ? ` ${firstName}` : "";
  const variants = reopenVariants(niche, { name, attendant, store });
  return variants[((variant % variants.length) + variants.length) % variants.length];
}

/** Cliente puxou conversa com a loja ABERTA e não fechou pedido: variações do convite (só dentro das 24 h, texto livre). */
export function abandonedChatMessage(firstName: string | null, variant: number, niche?: string | null): string {
  const name = firstName ? ` ${firstName}` : "";
  const variants = abandonedChatVariants(niche, name);
  return variants[((variant % variants.length) + variants.length) % variants.length];
}

/** Template aprovado na Meta (plug-and-play): só é usado fora da janela de 24 h e se o nome estiver configurado. */
export function reopenTemplate(): { name: string; language: string } | null {
  const name = process.env.WHATSAPP_TEMPLATE_REOPEN?.trim();
  if (!name) return null;
  return { name, language: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "pt_BR" };
}

/* ------------------------------------------------------------------ */
/* Opt-out                                                             */
/* ------------------------------------------------------------------ */

export async function setMarketingOptOut(phone: string): Promise<void> {
  const tenantId = await currentWaTenantId();
  await db
    .insert(whatsappSessions)
    .values({ tenantId, phone, marketingOptOutAt: new Date() })
    .onConflictDoUpdate({ target: SESSION_KEY, set: { marketingOptOutAt: new Date() } });
  await cancelFollowups(phone, "OPT_OUT");
}

export async function cancelFollowups(phone: string, reason: string): Promise<void> {
  const tenantId = await currentWaTenantId();
  await db
    .update(whatsappFollowups)
    .set({ status: "CANCELLED", outcome: reason })
    .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.phone, phone), eq(whatsappFollowups.status, "PENDING")));
}

/* ------------------------------------------------------------------ */
/* Enfileirar (chamado no fim de cada turno do bot)                    */
/* ------------------------------------------------------------------ */

/**
 * Cliente falou com a loja FECHADA: agenda UMA mensagem de retorno para a próxima abertura
 * (ou, se não há horário previsto, ex.: pausa manual, para assim que a loja voltar).
 */
export async function enqueueReopenFollowup(phone: string, now: Date = new Date()): Promise<"queued" | "skipped"> {
  const tenantId = await getTenantId();
  if (!tenantId) return "skipped";
  const settings = await loadStoreSettings(tenantId);
  if (!settings) return "skipped";
  if (!settings.botMessages.reopenEnabled) return "skipped";

  const status = getStoreStatus({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride, now });
  if (status.isOpen) return "skipped";

  const [session] = await db.select().from(whatsappSessions).where(sessionWhere(tenantId, phone)).limit(1);
  if (session?.marketingOptOutAt) return "skipped";
  if (session?.botPausedUntil && session.botPausedUntil.getTime() > now.getTime()) return "skipped"; // humano atendendo

  const [lastUser] = await db
    .select({ createdAt: whatsappMessages.createdAt })
    .from(whatsappMessages)
    .where(and(eq(whatsappMessages.tenantId, tenantId), eq(whatsappMessages.phone, phone), eq(whatsappMessages.role, "user")))
    .orderBy(desc(whatsappMessages.createdAt))
    .limit(1);
  const lastCustomerMessageAt = lastUser?.createdAt ?? now;

  const opensAt = status.reason === "MANUALLY_CLOSED" ? null : nextOpeningAt(settings.openingHours, now);
  // Só vale se a loja abre NO MESMO DIA em que o cliente chamou: no dia seguinte o aviso perde o sentido.
  if (opensAt && !sameDaySaoPaulo(opensAt, now)) return "skipped";
  const base = opensAt ?? now;
  const scheduledFor = new Date(
    base.getTime() + randomDelayMs(settings.botMessages.reopenDelayMinMin, settings.botMessages.reopenDelayMaxMin),
  );

  try {
    await db.insert(whatsappFollowups).values({ tenantId, phone, kind: "REOPEN", scheduledFor, lastCustomerMessageAt });
    return "queued";
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") return "skipped"; // já existe um retorno pendente para este telefone
    throw error;
  }
}

/** Depois deste tempo sem enviar (ex.: loja fechou), o convite perde o sentido e é descartado. */
const ABANDONED_STALE_MS = 3 * 60 * 60_000;

/**
 * Cliente falou com a loja ABERTA e não pediu: agenda UM convite para ~40–60 min depois (texto livre, dentro das 24 h,
 * sem custo de template). No máximo um por telefone a cada 24 h; cancelado se o cliente voltar a falar ou pedir.
 */
export async function enqueueAbandonedChatFollowup(phone: string, now: Date = new Date()): Promise<"queued" | "skipped"> {
  const tenantId = await getTenantId();
  if (!tenantId) return "skipped";
  const settings = await loadStoreSettings(tenantId);
  if (!settings) return "skipped";
  if (!settings.botMessages.abandonedEnabled) return "skipped";
  const status = getStoreStatus({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride, now });
  if (!status.isOpen) return "skipped";

  const [session] = await db.select().from(whatsappSessions).where(sessionWhere(tenantId, phone)).limit(1);
  if (session?.marketingOptOutAt) return "skipped";
  if (session?.botPausedUntil && session.botPausedUntil.getTime() > now.getTime()) return "skipped";

  const [recent] = await db
    .select({ id: whatsappFollowups.id })
    .from(whatsappFollowups)
    .where(
      and(
        eq(whatsappFollowups.tenantId, tenantId),
        eq(whatsappFollowups.phone, phone),
        eq(whatsappFollowups.kind, "ABANDONED_CHAT"),
        eq(whatsappFollowups.status, "SENT"),
        gt(whatsappFollowups.sentAt, new Date(now.getTime() - SERVICE_WINDOW_MS)),
      ),
    )
    .limit(1);
  if (recent) return "skipped";

  try {
    await db.insert(whatsappFollowups).values({
      tenantId,
      phone,
      kind: "ABANDONED_CHAT",
      scheduledFor: new Date(
        now.getTime() + randomDelayMs(settings.botMessages.abandonedDelayMinMin, settings.botMessages.abandonedDelayMaxMin),
      ),
      lastCustomerMessageAt: now,
    });
    return "queued";
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") return "skipped";
    throw error;
  }
}

/** Depois deste tempo sem enviar, o lembrete de carrinho perde o sentido e é descartado. */
const CART_STALE_MS = 2 * 60 * 60_000;

/** O lembrete de carrinho só vale se a loja ainda ficar aberta por este tempo (sobra para o cliente pedir). */
export const CART_MIN_OPEN_MARGIN_MIN = 30;

/** Telefones de sessão/fila (E.164 como a Meta entrega, com e sem o 9º dígito) de um telefone de cliente. */
function sessionPhoneCandidates(customerPhone: string): string[] {
  return getBrazilianPhoneVariants(customerPhone).filter((v) => v.startsWith("55"));
}

/**
 * O cliente fez um pedido: tira da fila TUDO o que ainda estava pendente para ele (lembrete de carrinho incluído), na hora,
 * sem esperar o próximo ciclo do cron. Silencioso: nunca atrapalha o pedido.
 */
export async function cancelPendingFollowupsOnOrder(tenantId: string, customerPhone: string): Promise<void> {
  try {
    const candidates = sessionPhoneCandidates(customerPhone);
    if (candidates.length === 0) return;
    await db
      .update(whatsappFollowups)
      .set({ status: "CANCELLED", outcome: "ORDERED" })
      .where(and(eq(whatsappFollowups.tenantId, tenantId), inArray(whatsappFollowups.phone, candidates), eq(whatsappFollowups.status, "PENDING")));
  } catch (error) {
    console.error("[whatsapp-followups] não cancelou a fila do cliente:", errorSummary(error));
  }
}

/**
 * Cliente identificado chegou ao checkout com itens: agenda UM lembrete para `cartDelayMin` min depois (texto livre, dentro
 * das 24 h da última mensagem dele; sem template). No máximo um por telefone a cada 24 h. Cancelado se ele pedir ou voltar a falar.
 */
export async function enqueueAbandonedCartFollowup(tenantId: string, customerPhone: string, now: Date = new Date()): Promise<"queued" | "skipped"> {
  /* Loja sem número de WhatsApp não tem por onde lembrar (e nunca usa o número de outra). */
  if (!(await hasWhatsAppChannel(tenantId))) return "skipped";
  /* Horário em cache (sem acordar o Neon): fechada, ou fechando em menos de 30 min, não agenda. */
  if ((await isStoreOpenWithMargin(CART_MIN_OPEN_MARGIN_MIN, now, tenantId)) === false) return "skipped";
  const settings = await loadStoreSettings(tenantId);
  if (!settings || !settings.botMessages.cartEnabled) return "skipped";
  if (!getStoreStatus({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride, now }).isOpen) return "skipped";

  const candidates = sessionPhoneCandidates(customerPhone);
  if (candidates.length === 0) return "skipped";
  const [session] = await db.select().from(whatsappSessions).where(sessionAnyWhere(tenantId, candidates)).limit(1);
  if (session?.marketingOptOutAt) return "skipped";
  if (session?.botPausedUntil && session.botPausedUntil.getTime() > now.getTime()) return "skipped";
  /* Texto livre só dentro das 24 h da última mensagem; sem conversa recente (ou nenhuma) só com o template aprovado. */
  const insideWindow = !!session && now.getTime() - session.lastInteractionAt.getTime() < SERVICE_WINDOW_MS;
  if (!insideWindow && !cartTemplate()) return "skipped";
  const phone = session?.phone ?? normalizeBrPhone(customerPhone);
  if (!phone) return "skipped";

  const [recent] = await db
    .select({ id: whatsappFollowups.id })
    .from(whatsappFollowups)
    .where(
      and(
        eq(whatsappFollowups.tenantId, tenantId),
        eq(whatsappFollowups.phone, phone),
        eq(whatsappFollowups.kind, "ABANDONED_CART"),
        eq(whatsappFollowups.status, "SENT"),
        gt(whatsappFollowups.sentAt, new Date(now.getTime() - SERVICE_WINDOW_MS)),
      ),
    )
    .limit(1);
  if (recent) return "skipped";

  try {
    await db.insert(whatsappFollowups).values({
      tenantId,
      phone,
      kind: "ABANDONED_CART",
      /* 10–15 min (configurável): sorteado para não parecer robô. */
      scheduledFor: new Date(
        now.getTime() + randomDelayMs(settings.botMessages.cartDelayMin, settings.botMessages.cartDelayMaxMin),
      ),
      /* Sem conversa prévia: data antiga, a janela de 24 h conta como fechada (vai por template). */
      lastCustomerMessageAt: session?.lastInteractionAt ?? new Date(0),
    });
    return "queued";
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") return "skipped"; // já há algo pendente para este telefone
    throw error;
  }
}

/** Cupom pessoal (uso único) para o lembrete de carrinho; null se não foi possível criar. */
async function createCartCoupon(tenantId: string, phone: string, percent: number, validHours: number, now: Date) {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return null;
  const [customer] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.tenantId, tenantId), inArray(customers.phone, variants)))
    .limit(1);
  if (!customer) return null;
  const expiresAt = new Date(now.getTime() + validHours * 60 * 60_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = couponCodeFor(false, Math.random, "CARRINHO");
    try {
      const [row] = await db
        .insert(coupons)
        .values({ tenantId, code, type: "PERCENT", value: percent, maxUses: 1, isActive: true, expiresAt, customerId: customer.id })
        .returning({ id: coupons.id });
      return { id: row.id, code, deadline: formatCouponDeadline(expiresAt) };
    } catch (error) {
      const pg = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
      if (pg !== "23505") throw error;
    }
  }
  return null;
}

/** Template de resgate de carrinho (fora das 24 h): só é usado se o nome estiver configurado. */
export function cartTemplate(): { name: string; language: string } | null {
  const name = process.env.WHATSAPP_TEMPLATE_CART?.trim();
  if (!name) return null;
  return { name, language: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "pt_BR" };
}

type CartPlan = { token: string; lines: RestoredLine[] };

/**
 * Carrinho que o cliente deixou, como está agora no cardápio (indisponível sai, preço atual). null = não há carrinho
 * salvo (visitante, número não validado, já pediu ou link vencido) ou nada dele sobrou.
 */
async function loadCartPlan(tenantId: string, phone: string): Promise<CartPlan | null> {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return null;
  const [customer] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.tenantId, tenantId), inArray(customers.phone, variants)))
    .limit(1);
  if (!customer) return null;
  const snapshot = await loadCartSnapshotForCustomer(tenantId, customer.id);
  if (!snapshot || Date.now() - snapshot.updatedAt.getTime() > SAVED_CART_TTL_MS) return null;
  const catalog = (await loadCatalog(tenantId)).flatMap((c) => c.products);
  const restored = restoreSavedCart(snapshot.items, catalog);
  return restored.lines.length > 0 ? { token: snapshot.token, lines: restored.lines } : null;
}

/* ------------------------------------------------------------------ */
/* Disparo (cron)                                                      */
/* ------------------------------------------------------------------ */

export type DispatchSummary = { storeOpen: boolean; due: number; sent: number; cancelled: number; skipped: number; failed: number };

type SendDeps = {
  text: typeof sendTextMessage;
  cta: typeof sendCtaUrlButton;
  template: typeof sendTemplateMessage;
};
const defaultSend: SendDeps = { text: sendTextMessage, cta: sendCtaUrlButton, template: sendTemplateMessage };

async function orderedSince(tenantId: string, phone: string, since: Date): Promise<boolean> {
  const variants = customerPhoneVariants(phone);
  if (variants.length === 0) return false;
  const rows = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, tenantId), inArray(customers.phone, variants)));
  if (rows.length === 0) return false;
  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        inArray(
          orders.customerId,
          rows.map((r) => r.id),
        ),
        gt(orders.createdAt, since),
      ),
    )
    .limit(1);
  return !!order;
}

/** Envia os retornos vencidos. Só roda com a loja ABERTA; cada item é revalidado antes de sair. */
export async function dispatchDueFollowups(now: Date = new Date(), send: SendDeps = defaultSend): Promise<DispatchSummary> {
  const summary: DispatchSummary = { storeOpen: false, due: 0, sent: 0, cancelled: 0, skipped: 0, failed: 0 };

  const tenantId = await getTenantId();
  if (!tenantId) return summary;
  const settings = await loadStoreSettings(tenantId);
  if (!settings) return summary;
  const status = getStoreStatus({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride, now });
  summary.storeOpen = status.isOpen;
  if (!status.isOpen) return summary; // fechada: os itens continuam na fila

  const bm = settings.botMessages;
  const [tenantRow] = await db.select({ name: tenants.name, niche: tenants.niche, slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const niche = tenantRow?.niche;
  const storeName = tenantRow?.name?.trim() || DEFAULT_STORE_LABEL;
  /* Como o modelo de WhatsApp cita a loja ("do Passaporte Burguer", "de Divino Burguer"). */
  const storePhrase = resolveStorePhrase({ custom: bm.storePhrase, name: tenantRow?.name, flagship: isPassportBrand(tenantRow?.slug) });
  const earlyOpenThreshold = new Date(now.getTime() + bm.reopenDelayMaxMin * 60_000 + 60_000);

  const due = await db
    .select()
    .from(whatsappFollowups)
    .where(
      and(
        eq(whatsappFollowups.tenantId, tenantId),
        eq(whatsappFollowups.status, "PENDING"),
        or(
          lte(whatsappFollowups.scheduledFor, now),
          // Loja aberta antes do horário previsto (ex.: abertura manual): o aviso de abertura também entra.
          and(eq(whatsappFollowups.kind, "REOPEN"), gt(whatsappFollowups.scheduledFor, earlyOpenThreshold)),
        ),
      ),
    )
    .orderBy(asc(whatsappFollowups.scheduledFor))
    .limit(MAX_PER_RUN);
  summary.due = due.length;

  const finish = (id: string, statusValue: "CANCELLED" | "SKIPPED", outcome: string) =>
    db
      .update(whatsappFollowups)
      .set({ status: statusValue, outcome })
      .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.id, id), eq(whatsappFollowups.status, "PENDING")));

  for (const item of due) {
    try {
      const [session] = await db.select().from(whatsappSessions).where(sessionWhere(tenantId, item.phone)).limit(1);
      if (session?.marketingOptOutAt) {
        await finish(item.id, "CANCELLED", "OPT_OUT");
        summary.cancelled++;
        continue;
      }
      if (session?.botPausedUntil && session.botPausedUntil.getTime() > now.getTime()) {
        await finish(item.id, "CANCELLED", "HANDOFF");
        summary.cancelled++;
        continue;
      }
      // O cliente voltou a falar depois de entrar na fila: a conversa já seguiu, não incomoda.
      const [later] = await db
        .select({ id: whatsappMessages.id })
        .from(whatsappMessages)
        .where(
          and(
            eq(whatsappMessages.tenantId, tenantId),
            eq(whatsappMessages.phone, item.phone),
            eq(whatsappMessages.role, "user"),
            gt(whatsappMessages.createdAt, new Date(item.createdAt.getTime() + 1000)),
          ),
        )
        .limit(1);
      if (later) {
        await finish(item.id, "CANCELLED", "CUSTOMER_ACTIVE");
        summary.cancelled++;
        continue;
      }
      const isCart = item.kind === "ABANDONED_CART";
      /* Carrinho: faltando menos de 30 min para fechar não adianta (o cliente não teria tempo de pedir). */
      if (isCart && !isOpenWithMargin({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride }, now, CART_MIN_OPEN_MARGIN_MIN)) {
        await finish(item.id, "SKIPPED", "CLOSING_SOON");
        summary.skipped++;
        continue;
      }
      // Carrinho: qualquer pedido depois que ele entrou na fila já resolve; os demais contam desde a última mensagem.
      if (await orderedSince(tenantId, item.phone, isCart ? item.createdAt : item.lastCustomerMessageAt)) {
        await finish(item.id, "CANCELLED", "ORDERED");
        summary.cancelled++;
        continue;
      }

      const isAbandoned = item.kind === "ABANDONED_CHAT";
      // Aviso de abertura: só no mesmo dia da conversa (a loja pode ter ficado fechada o resto do dia, ou voltado só amanhã).
      if (item.kind === "REOPEN" && !sameDaySaoPaulo(item.lastCustomerMessageAt, now)) {
        await finish(item.id, "SKIPPED", "NEXT_DAY");
        summary.skipped++;
        continue;
      }
      if (!isAbandoned && !isCart && !bm.reopenEnabled) {
        await finish(item.id, "CANCELLED", "DISABLED");
        summary.cancelled++;
        continue;
      }
      if (isAbandoned && !bm.abandonedEnabled) {
        await finish(item.id, "CANCELLED", "DISABLED");
        summary.cancelled++;
        continue;
      }
      if (isCart && !bm.cartEnabled) {
        await finish(item.id, "CANCELLED", "DISABLED");
        summary.cancelled++;
        continue;
      }
      if (!isAbandoned && !isCart && item.scheduledFor.getTime() > earlyOpenThreshold.getTime()) {
        // Abriu antes do previsto: o atraso configurado passa a contar a partir de agora.
        const next = new Date(now.getTime() + randomDelayMs(bm.reopenDelayMinMin, bm.reopenDelayMaxMin));
        await db
          .update(whatsappFollowups)
          .set({ scheduledFor: next })
          .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.id, item.id), eq(whatsappFollowups.status, "PENDING")));
        if (next.getTime() > now.getTime()) continue;
      }
      if (isAbandoned && now.getTime() - item.scheduledFor.getTime() > ABANDONED_STALE_MS) {
        await finish(item.id, "SKIPPED", "STALE");
        summary.skipped++;
        continue;
      }
      if (isCart && now.getTime() - item.scheduledFor.getTime() > CART_STALE_MS) {
        await finish(item.id, "SKIPPED", "STALE");
        summary.skipped++;
        continue;
      }
      const insideWindow = now.getTime() - item.lastCustomerMessageAt.getTime() < SERVICE_WINDOW_MS;
      const template = isAbandoned ? null : isCart ? cartTemplate() : reopenTemplate();
      if (!insideWindow && !template) {
        // Sem template aprovado não dá para falar fora das 24 h: descarta sem enviar.
        await finish(item.id, "SKIPPED", "WINDOW_EXPIRED_NO_TEMPLATE");
        summary.skipped++;
        continue;
      }
      /* Carrinho: leva o cliente de volta ao carrinho que ele deixou. Sem ele, fora das 24 h não há o que dizer. */
      const cartPlan = isCart ? await loadCartPlan(tenantId, item.phone) : null;
      if (isCart && !insideWindow && !cartPlan) {
        await finish(item.id, "SKIPPED", "NO_SAVED_CART");
        summary.skipped++;
        continue;
      }

      // Reivindica o item: dois crons simultâneos nunca enviam duas vezes.
      const claimed = await db
        .update(whatsappFollowups)
        .set({ status: "SENT", sentAt: now, outcome: insideWindow ? "text" : "template" })
        .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.id, item.id), eq(whatsappFollowups.status, "PENDING")))
        .returning({ id: whatsappFollowups.id });
      if (claimed.length === 0) continue;

      const customer = await getCustomerContext(item.phone).catch(() => null);
      const firstName = customer && customer.isRegistered ? customer.firstName : null;

      let couponId: string | null = null;
      let response: unknown;
      try {
        if (isCart && !insideWindow && template && cartPlan) {
          /* Fora das 24 h: template aprovado. O cupom do carrinho não entra (o template não tem espaço para ele). */
          const nome = firstName ?? "amigo(a)";
          const cartText = describeCartForTemplate(cartPlan.lines);
          response = await send.template(item.phone, template.name, template.language, templateParams("CART", { nome, atendente: bm.attendantName, loja: storePhrase, itens: cartText }), null, cartPlan.token);
          await db
            .insert(whatsappMessages)
            .values({
              tenantId,
              phone: item.phone,
              role: "assistant",
              content: `Oi, ${nome}! Aqui é a ${bm.attendantName}, atendente ${storePhrase}. Vi que você deixou ${cartText} pronto no carrinho, mas não chegou a finalizar o pedido.`,
              mediaType: "text",
            })
            .catch(() => undefined);
        } else if (isCart) {
          const coupon =
            bm.cartCouponPercent > 0
              ? await createCartCoupon(tenantId, item.phone, bm.cartCouponPercent, bm.cartCouponValidHours, now)
              : null;
          couponId = coupon?.id ?? null;
          const raw = bm.cartText.trim() || (coupon ? defaultCartCouponText(niche) : defaultCartText(niche));
          const body = renderBotText(raw, {
            nome: firstName,
            atendente: bm.attendantName,
            loja: storeName,
            cupom: coupon?.code ?? null,
            desconto: coupon ? `${bm.cartCouponPercent}%` : null,
          });
          /* Com carrinho salvo, o botão devolve o carrinho como ele deixou; sem, abre o Cardápio Rápido. */
          const url = cartPlan ? `${appUrl()}/carrinho/${cartPlan.token}` : generateQuickMenuLink(item.phone, MENU_LINK_MINUTES).url;
          response = await send.cta(item.phone, coupon ? `${body}\nVálido até ${coupon.deadline}.` : body, "Finalizar pedido", url);
          await db
            .insert(whatsappMessages)
            .values({ tenantId, phone: item.phone, role: "assistant", content: body, mediaType: "text" })
            .catch(() => undefined);
        } else if (insideWindow) {
          const variant = Math.floor(Math.random() * 3);
          const custom = (isAbandoned ? bm.abandonedText : bm.reopenText).trim();
          const body = custom
            ? renderBotText(custom, { nome: firstName, atendente: bm.attendantName, loja: storeName })
            : isAbandoned
              ? abandonedChatMessage(firstName, variant, niche)
              : reopenMessage(firstName, variant, bm.attendantName, storeName, niche);
          const { url } = generateQuickMenuLink(item.phone, MENU_LINK_MINUTES);
          response = await send.cta(item.phone, body, isAbandoned ? "Ver cardápio" : "Cardápio Rápido", url);
          await db
            .insert(whatsappMessages)
            .values({ tenantId, phone: item.phone, role: "assistant", content: body, mediaType: "text" })
            .catch(() => undefined);
        } else if (template) {
          response = await send.template(item.phone, template.name, template.language, reopenTemplateParams(firstName ?? "amigo(a)", bm.attendantName, storePhrase));
          await db
            .insert(whatsappMessages)
            .values({ tenantId, phone: item.phone, role: "assistant", content: reopenMessage(firstName, 0, bm.attendantName, storeName, niche), mediaType: "text" })
            .catch(() => undefined);
        }
        summary.sent++;
        await trackSend({
          tenantId,
          kind: isCart ? "CART" : isAbandoned ? "CHAT" : "REOPEN",
          phone: item.phone,
          response,
          template: insideWindow ? null : (template?.name ?? null),
          sourceId: item.id,
          now,
        });
      } catch (error) {
        // Sem nova tentativa (evita spam): o motivo fica registrado.
        console.error("[whatsapp-followups] falha no envio:", errorSummary(error));
        if (couponId) await db.update(coupons).set({ isActive: false }).where(eq(coupons.id, couponId)).catch(() => undefined);
        await db
          .update(whatsappFollowups)
          .set({ status: "CANCELLED", outcome: sendFailureOutcome(sendErrorReason(error)) })
          .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.id, item.id)));
        summary.failed++;
      }
    } catch (error) {
      console.error("[whatsapp-followups] falha ao processar item:", errorSummary(error));
      summary.failed++;
    }
  }
  return summary;
}
