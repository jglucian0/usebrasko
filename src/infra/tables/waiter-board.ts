import { createHash } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/infra/db";
import { orders } from "@/infra/db/schema";
import { loadDineInSettings, loadTablesBoard, type TableBoardRow } from "@/infra/tables/tables";

export type WaiterTable = {
  id: string;
  label: string;
  seats: number;
  area: string | null;
  state: TableBoardRow["state"];
  /** Mesas extras juntas a esta (a conta é uma só). */
  mergedWith: { id: string; label: string }[];
  /** A conta aberta é minha (eu sou o garçom dela). */
  mine: boolean;
  callWaiterAt: string | null;
  billRequestedAt: string | null;
  session: {
    id: string;
    openedAt: string;
    guests: number;
    waiterName: string | null;
    subtotalCents: number;
    kitchenCount: number;
    readyCount: number;
  } | null;
};

export type WaiterReadyOrder = { id: string; orderNumber: number; tableLabel: string; mine: boolean };

export type WaiterBoard = {
  tables: WaiterTable[];
  /** Pedidos prontos para servir (de todas as mesas; os meus vêm marcados). */
  ready: WaiterReadyOrder[];
  enabled: boolean;
  signature: string;
};

/**
 * Quadro do garçom: todas as mesas ativas (ele pode abrir qualquer livre), com as minhas em destaque e os pedidos
 * prontos para servir. `knownSignature` igual => devolve null (a consulta de 5 s fica leve).
 */
export async function loadWaiterBoard(tenantId: string, waiterId: string, knownSignature?: string | null): Promise<WaiterBoard | null> {
  const [settings, rows] = await Promise.all([loadDineInSettings(tenantId), loadTablesBoard(tenantId)]);
  if (!settings.enabled) return { tables: [], ready: [], enabled: false, signature: "off" };

  // Mesas juntas aparecem como UM cartão (o da principal); as extras não entram na lista.
  const active = rows.filter((t) => t.isActive && !t.mergedInto);
  const sessionIds = active.map((t) => t.session?.id).filter((id): id is string => !!id);
  const readyRows = sessionIds.length
    ? await db
        .select({ id: orders.id, orderNumber: orders.orderNumber, tableLabel: orders.tableLabel, sessionId: orders.tableSessionId })
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), eq(orders.status, "READY_FOR_PICKUP"), eq(orders.deliveryType, "DINE_IN"), inArray(orders.tableSessionId, sessionIds)))
    : [];

  const mineSessions = new Set(active.filter((t) => t.session?.waiterId === waiterId).map((t) => t.session!.id));
  const tables: WaiterTable[] = active.map((t) => ({
    id: t.id,
    label: t.label,
    seats: t.seats,
    area: t.area,
    state: t.state,
    mergedWith: t.mergedWith,
    mine: !!t.session && t.session.waiterId === waiterId,
    callWaiterAt: t.callWaiterAt,
    billRequestedAt: t.billRequestedAt,
    session: t.session
      ? {
          id: t.session.id,
          openedAt: t.session.openedAt,
          guests: t.session.guests,
          waiterName: t.session.waiterName,
          subtotalCents: t.session.subtotalCents,
          kitchenCount: t.session.kitchenCount,
          readyCount: t.session.readyCount,
        }
      : null,
  }));
  const ready: WaiterReadyOrder[] = readyRows.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    tableLabel: o.tableLabel ?? "",
    mine: !!o.sessionId && mineSessions.has(o.sessionId),
  }));

  // A hora de abertura e o valor mudam a toda hora; a assinatura só olha o que exige reação (estado, chamados, prontos, dono).
  const signature = createHash("sha1")
    .update(
      JSON.stringify([
        tables.map((t) => [t.id, t.state, t.mine, t.session?.id ?? "", t.session?.waiterName ?? "", t.session?.kitchenCount ?? 0, t.session?.readyCount ?? 0, t.session?.subtotalCents ?? 0, t.callWaiterAt, t.billRequestedAt, t.mergedWith.map((m) => m.id)]),
        ready.map((o) => o.id),
      ]),
    )
    .digest("hex")
    .slice(0, 16);
  if (knownSignature && knownSignature === signature) return null;
  return { tables, ready, enabled: true, signature };
}
