import { and, eq, gt, inArray, isNotNull, lte } from "drizzle-orm";

import { reservationMessage } from "@/core/tables/reservations";
import { db } from "@/infra/db";
import { diningTables, tableReservations, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { loadDineInSettings } from "@/infra/tables/tables";

import { runInTenantWhatsAppChannel } from "./channel";
import { sendTextMessage } from "./client";
import { errorSummary } from "./log";
import { getBrazilianPhoneVariants } from "./phone";
import { sessionAnyWhere } from "@/infra/whatsapp/tenant-data";
import { isTenantSuspended } from "@/infra/tenant/suspension";

/** A Meta só aceita texto livre até 24 h depois da última mensagem do cliente (fora disso seria template, que é cobrado). */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** O lembrete sai por volta de 1 h antes do horário. */
const REMINDER_LEAD_MS = 60 * 60_000;

export type ReservationNotifyKind = "CONFIRMED" | "REMINDER";

/**
 * Avisa a reserva pelo WhatsApp SOMENTE se o cliente falou com a loja nas últimas 24 h (texto livre, sem custo).
 * Sem conversa recente não envia nada e nada é cobrado. Uma vez por reserva e tipo (o registro `notif:resv:*` é a trava).
 */
export async function notifyReservation(reservationId: string, kind: ReservationNotifyKind): Promise<"SENT" | "SKIPPED"> {
  try {
    const [r] = await db
      .select({
        tenantId: tableReservations.tenantId,
        phone: tableReservations.phone,
        customerName: tableReservations.customerName,
        guests: tableReservations.guests,
        reservedFor: tableReservations.reservedFor,
        status: tableReservations.status,
        tableLabel: diningTables.label,
      })
      .from(tableReservations)
      .innerJoin(diningTables, eq(diningTables.id, tableReservations.tableId))
      .where(eq(tableReservations.id, reservationId))
      .limit(1);
    if (!r || r.status !== "BOOKED" || !r.phone) return "SKIPPED";

    const settings = await loadDineInSettings(r.tenantId);
    if (!settings.enabled || !settings.reservationMessages || (await isTenantSuspended(r.tenantId))) return "SKIPPED";

    const candidates = getBrazilianPhoneVariants(r.phone).filter((v) => v.startsWith("55"));
    if (candidates.length === 0) return "SKIPPED";
    const [session] = await db.select().from(whatsappSessions).where(sessionAnyWhere(r.tenantId, candidates)).limit(1);
    if (!session || Date.now() - session.lastInteractionAt.getTime() > SERVICE_WINDOW_MS) return "SKIPPED";

    const text = reservationMessage(kind, { name: r.customerName, guests: r.guests, reservedForIso: r.reservedFor.toISOString() });
    const key = `notif:resv:${reservationId}:${kind}`;
    const claimed = await db
      .insert(whatsappMessages)
      .values({ tenantId: r.tenantId, wamid: key, phone: session.phone, role: "assistant", content: text, mediaType: "text" })
      .onConflictDoNothing({ target: whatsappMessages.wamid })
      .returning({ id: whatsappMessages.id });
    if (claimed.length === 0) return "SKIPPED"; // já enviada

    try {
      /* Sai pelo número da loja da reserva; loja sem número não envia (nunca usa o de outra). */
      await runInTenantWhatsAppChannel(r.tenantId, () => sendTextMessage(session.phone, text));
    } catch (error) {
      await db.delete(whatsappMessages).where(and(eq(whatsappMessages.tenantId, r.tenantId), eq(whatsappMessages.wamid, key))).catch(() => undefined);
      throw error;
    }
    return "SENT";
  } catch (error) {
    console.error("[whatsapp-reservation] falha:", errorSummary(error));
    return "SKIPPED";
  }
}

/** Lembretes das reservas de UMA loja que começam em até 1 h (agendador de 5 min, só com a loja aberta). */
export async function runReservationReminders(tenantId: string, now: number = Date.now()): Promise<{ sent: number; skipped: number }> {
  const due = await db
    .select({ id: tableReservations.id })
    .from(tableReservations)
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.status, "BOOKED"),
        isNotNull(tableReservations.phone),
        gt(tableReservations.reservedFor, new Date(now)),
        lte(tableReservations.reservedFor, new Date(now + REMINDER_LEAD_MS)),
      ),
    )
    .limit(50);
  let sent = 0;
  let skipped = 0;
  for (const r of due) {
    if ((await notifyReservation(r.id, "REMINDER")) === "SENT") sent += 1;
    else skipped += 1;
  }
  return { sent, skipped };
}
