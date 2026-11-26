/** Operações sobre itens de uma conta de mesa (regra pura): cancelar com motivo, transferir e recalcular o pedido. */

export const MIN_CANCEL_REASON_LENGTH = 5;
export const MAX_CANCEL_REASON_LENGTH = 200;

/** O motivo é obrigatório (mín. 5 caracteres de verdade, sem contar espaços das pontas). */
export function validateCancelReason(raw: unknown): { ok: true; reason: string } | { ok: false; error: string } {
  const reason = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (reason.length < MIN_CANCEL_REASON_LENGTH) {
    return { ok: false, error: `Informe o motivo do cancelamento (mínimo de ${MIN_CANCEL_REASON_LENGTH} caracteres).` };
  }
  if (reason.length > MAX_CANCEL_REASON_LENGTH) return { ok: false, error: `Motivo muito longo (máx. ${MAX_CANCEL_REASON_LENGTH}).` };
  return { ok: true, reason };
}

/** Subtotal/total de um pedido de salão a partir dos itens que sobraram (sem frete nem desconto no salão). */
export function orderTotalsFromItems(items: readonly { totalItemCents: number }[]): { subtotalCents: number; totalCents: number } {
  const subtotalCents = items.reduce((sum, i) => sum + Math.max(0, i.totalItemCents), 0);
  return { subtotalCents, totalCents: subtotalCents };
}

export type MovableItem = { id: string; orderId: string; totalItemCents: number };

/**
 * Agrupa os itens a transferir por pedido de origem (cada pedido de origem gera UM pedido novo na mesa de destino) e
 * diz quais pedidos de origem ficam vazios (viram cancelados).
 */
export function planTransfer(
  moving: readonly MovableItem[],
  itemsByOrder: ReadonlyMap<string, readonly { id: string }[]>,
): { groups: { orderId: string; itemIds: string[]; movedCents: number; emptiesSource: boolean }[] } {
  const byOrder = new Map<string, MovableItem[]>();
  for (const m of moving) byOrder.set(m.orderId, [...(byOrder.get(m.orderId) ?? []), m]);
  return {
    groups: [...byOrder.entries()].map(([orderId, list]) => {
      const ids = new Set(list.map((l) => l.id));
      const remaining = (itemsByOrder.get(orderId) ?? []).filter((i) => !ids.has(i.id));
      return { orderId, itemIds: list.map((l) => l.id), movedCents: list.reduce((s, l) => s + l.totalItemCents, 0), emptiesSource: remaining.length === 0 };
    }),
  };
}

export type ItemEventKind = "ITEM_CANCELED" | "ITEM_TRANSFERRED";

export type SessionHistoryEntry = {
  id: string;
  kind: ItemEventKind;
  itemName: string;
  quantity: number;
  amountCents: number;
  reason: string | null;
  fromLabel: string | null;
  toLabel: string | null;
  actorName: string;
  createdAt: string;
};
