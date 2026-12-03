import { and, asc, eq, gte } from "drizzle-orm";

import { hasReservationConflict, reservationTimeError } from "@/core/tables/reservations";
import { RESERVATION_GRACE_MS } from "@/core/tables/table-status";
import { db } from "@/infra/db";
import { diningTables, tableReservations, type ReservationStatus } from "@/infra/db/schema";
import { openTableSession } from "@/infra/tables/tables";

export type ReservationRow = {
  id: string;
  tableId: string;
  tableLabel: string;
  customerName: string;
  phone: string | null;
  guests: number;
  reservedFor: string;
  notes: string | null;
  status: ReservationStatus;
};

/** Reservas que ainda seguram a mesa (BOOKED) de pouco antes de agora em diante, em ordem de horário. */
export async function loadUpcomingReservations(tenantId: string, now: number = Date.now()): Promise<ReservationRow[]> {
  const rows = await db
    .select({
      id: tableReservations.id,
      tableId: tableReservations.tableId,
      tableLabel: diningTables.label,
      customerName: tableReservations.customerName,
      phone: tableReservations.phone,
      guests: tableReservations.guests,
      reservedFor: tableReservations.reservedFor,
      notes: tableReservations.notes,
      status: tableReservations.status,
    })
    .from(tableReservations)
    .innerJoin(diningTables, eq(diningTables.id, tableReservations.tableId))
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.status, "BOOKED"),
        // Atrasadas ainda aparecem por algumas horas, para a equipe marcar "não veio".
        gte(tableReservations.reservedFor, new Date(now - RESERVATION_GRACE_MS - 6 * 60 * 60_000)),
      ),
    )
    .orderBy(asc(tableReservations.reservedFor))
    .limit(200);
  return rows.map((r) => ({ ...r, reservedFor: r.reservedFor.toISOString() }));
}

export async function createReservation(
  tenantId: string,
  input: { tableId: string; customerName: string; phone: string | null; guests: number; reservedFor: string; notes: string | null },
  now: number = Date.now(),
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const timeError = reservationTimeError(input.reservedFor, now);
  if (timeError) return { ok: false, error: timeError };

  const [table] = await db
    .select({ id: diningTables.id, isActive: diningTables.isActive })
    .from(diningTables)
    .where(and(eq(diningTables.id, input.tableId), eq(diningTables.tenantId, tenantId)))
    .limit(1);
  if (!table || !table.isActive) return { ok: false, error: "Mesa não encontrada." };

  const sameTable = await db
    .select({ reservedFor: tableReservations.reservedFor })
    .from(tableReservations)
    .where(and(eq(tableReservations.tenantId, tenantId), eq(tableReservations.tableId, input.tableId), eq(tableReservations.status, "BOOKED")));
  if (hasReservationConflict(sameTable.map((r) => ({ reservedFor: r.reservedFor.toISOString() })), input.reservedFor)) {
    return { ok: false, error: "Esta mesa já tem reserva nesse horário (cada reserva segura a mesa por 2 h)." };
  }

  const [row] = await db
    .insert(tableReservations)
    .values({
      tenantId,
      tableId: input.tableId,
      customerName: input.customerName,
      phone: input.phone,
      guests: input.guests,
      reservedFor: new Date(input.reservedFor),
      notes: input.notes,
    })
    .returning({ id: tableReservations.id });
  return { ok: true, id: row.id };
}

/** Cancela ou marca como "não veio". Só vale para reserva ainda ativa. */
export async function closeReservation(tenantId: string, reservationId: string, status: "CANCELED" | "NO_SHOW"): Promise<boolean> {
  const done = await db
    .update(tableReservations)
    .set({ status })
    .where(and(eq(tableReservations.id, reservationId), eq(tableReservations.tenantId, tenantId), eq(tableReservations.status, "BOOKED")))
    .returning({ id: tableReservations.id });
  return done.length > 0;
}

/** O cliente chegou: abre a conta da mesa com o número de pessoas da reserva e dá a reserva como atendida. */
export async function seatReservation(
  tenantId: string,
  reservationId: string,
): Promise<{ ok: true; sessionId: string } | { ok: false; error: string }> {
  const [r] = await db
    .select()
    .from(tableReservations)
    .where(and(eq(tableReservations.id, reservationId), eq(tableReservations.tenantId, tenantId), eq(tableReservations.status, "BOOKED")))
    .limit(1);
  if (!r) return { ok: false, error: "Reserva não encontrada ou já atendida." };

  const opened = await openTableSession({ tenantId, tableId: r.tableId, guests: r.guests, openedBy: "PANEL" });
  if (!opened.ok) return opened;
  await db
    .update(tableReservations)
    .set({ status: "SEATED", sessionId: opened.sessionId })
    .where(and(eq(tableReservations.id, r.id), eq(tableReservations.status, "BOOKED")));
  return { ok: true, sessionId: opened.sessionId };
}
