import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isJobWithinOperatingWindow, isStoreOpenNow } from "@/lib/cron/guard";
import { runPaymentRecovery } from "@/infra/marketing/payment-recovery";
import { runWinbackCampaign } from "@/infra/marketing/campaigns";
import { dispatchDueFollowups } from "@/infra/whatsapp/followups";
import { runRatingRequests } from "@/infra/whatsapp/ratings";
import { retryStalledInbox } from "@/infra/whatsapp/inbox";
import { runReservationReminders } from "@/infra/whatsapp/reservation-notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(header: string | null, secret: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * Envia os retornos agendados (cliente que falou com a loja fechada) e roda a campanha de resgate. Só roda no horário de funcionamento da loja (+1h30). Chamar a cada ~5 min com
 * `Authorization: Bearer ${CRON_SECRET}`. Sem CRON_SECRET a rota fica desligada.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await isJobWithinOperatingWindow("whatsappFollowups"))) return NextResponse.json(OUTSIDE_HOURS_BODY);
  // Primeiro, atendimentos que ficaram sem resposta por falha momentânea (reenvio silencioso).
  const retried = await retryStalledInbox().catch(() => 0);
  /* Loja fechada (horário em cache): a fila de retornos e as campanhas só enviam com a loja aberta, então nem abrem o Neon. */
  const storeOpen = await isStoreOpenNow();
  const queueOff = storeOpen === false;
  const summary = queueOff
    ? { storeOpen: false, due: 0, sent: 0, cancelled: 0, skipped: 0, failed: 0 }
    : await dispatchDueFollowups();
  // Mesmo agendador: depois dos retornos, roda a campanha de resgate (desligada por padrão).
  const campaign = queueOff
    ? { ran: false, reason: "STORE_CLOSED" }
    : await runWinbackCampaign().catch((error) => {
        console.error("[marketing] campanha falhou:", error instanceof Error ? error.message : "erro");
        return { ran: false, reason: "ERROR" };
      });
  const paymentRecovery = await runPaymentRecovery().catch(() => ({ sent: 0, skipped: 0 }));
  const ratings = await runRatingRequests().catch(() => ({ sent: 0, skipped: 0 }));
  // Lembrete de reserva (1 h antes): só com a loja aberta e só para quem está dentro das 24 h da conversa.
  const reservations = queueOff ? { sent: 0, skipped: 0 } : await runReservationReminders().catch(() => ({ sent: 0, skipped: 0 }));
  return NextResponse.json({ ok: true, retried, ...summary, campaign, paymentRecovery, ratings, reservations }, { headers: { "Cache-Control": "no-store" } });
}
