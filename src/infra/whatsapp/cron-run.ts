/** O ciclo do agendador do WhatsApp em UMA loja (chamado dentro do canal dela). */
import { isStoreOpenNow, isStoreWithinOperatingWindow } from "@/lib/cron/guard";
import { runWinbackCampaign } from "@/infra/marketing/campaigns";
import { runPaymentRecovery } from "@/infra/marketing/payment-recovery";

import { dispatchDueFollowups, type DispatchSummary } from "./followups";
import { retryStalledInbox } from "./inbox";
import { errorSummary } from "./log";
import { runRatingRequests } from "./ratings";
import { runReservationReminders } from "./reservation-notify";
import { forEachWhatsAppStore, listWhatsAppStoreIds } from "./stores";

type Count = { sent: number; skipped: number };
type StoreCycle = {
  retried: number;
  queue: DispatchSummary;
  campaignsSent: number;
  paymentRecovery: Count;
  ratings: Count;
  reservations: Count;
};

const CLOSED: DispatchSummary = { storeOpen: false, due: 0, sent: 0, cancelled: 0, skipped: 0, failed: 0 };
const NONE: Count = { sent: 0, skipped: 0 };

/** Uma etapa que falha não derruba as seguintes. */
async function step<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error(`[whatsapp-cron] ${label} falhou:`, errorSummary(error));
    return fallback;
  }
}

async function runStoreCycle(tenantId: string): Promise<StoreCycle> {
  // Primeiro, atendimentos que ficaram sem resposta por falha momentânea (reenvio silencioso).
  const retried = await step("reenvio", 0, () => retryStalledInbox());
  /* Loja fechada (horário em cache): fila, campanhas e lembretes de reserva só saem com a loja aberta. */
  const closed = (await isStoreOpenNow(new Date(), tenantId)) === false;
  const queue = closed ? CLOSED : await step("fila de retornos", CLOSED, () => dispatchDueFollowups());
  const campaignsSent = closed ? 0 : await step("campanha", 0, async () => (await runWinbackCampaign()).sent);
  const paymentRecovery = await step("lembrete de pagamento", NONE, () => runPaymentRecovery());
  const ratings = await step("pedido de nota", NONE, () => runRatingRequests());
  const reservations = closed ? NONE : await step("lembrete de reserva", NONE, () => runReservationReminders(tenantId));
  return { retried, queue, campaignsSent, paymentRecovery, ratings, reservations };
}

const add = (a: Count, b: Count): Count => ({ sent: a.sent + b.sent, skipped: a.skipped + b.skipped });

/** Roda o ciclo em todas as lojas com WhatsApp que estão no horário (cada uma no seu) e devolve os totais. */
export async function runWhatsAppCron() {
  const all = await listWhatsAppStoreIds();
  const inWindow = await Promise.all(all.map((id) => isStoreWithinOperatingWindow(id, "whatsappFollowups")));
  const stores = all.filter((_, i) => inWindow[i]);
  const cycles = await forEachWhatsAppStore("whatsapp-cron", stores, runStoreCycle);

  const totals = cycles.reduce(
    (t, c) => ({
      retried: t.retried + c.retried,
      due: t.due + c.queue.due,
      sent: t.sent + c.queue.sent,
      cancelled: t.cancelled + c.queue.cancelled,
      skipped: t.skipped + c.queue.skipped,
      failed: t.failed + c.queue.failed,
      campaignsSent: t.campaignsSent + c.campaignsSent,
      paymentRecovery: add(t.paymentRecovery, c.paymentRecovery),
      ratings: add(t.ratings, c.ratings),
      reservations: add(t.reservations, c.reservations),
    }),
    { retried: 0, due: 0, sent: 0, cancelled: 0, skipped: 0, failed: 0, campaignsSent: 0, paymentRecovery: NONE, ratings: NONE, reservations: NONE },
  );
  return { stores: stores.length, ...totals };
}
