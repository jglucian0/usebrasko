"use server";

import { headers } from "next/headers";
import { after } from "next/server";

import { qrOrderSchema, qrRequestSchema } from "@/core/schemas/tables";
import { syncOrderBooks } from "@/infra/finance/order-books";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import {
  createTableOrder,
  findTableByQrToken,
  loadDineInSettings,
  recentQrOrdersCount,
  requestBillOnce,
  requestFromTable,
} from "@/infra/tables/tables";
import { autoPrintPreBillIfEnabled } from "@/infra/printing/prebill";
import { isStoreOpenNow } from "@/lib/cron/guard";
import { sendOrderToSaipos } from "@/lib/saipos";

import { failure, fromZod, success, type ActionResult } from "./result";

/** Quantos pedidos do QR uma mesa aceita em 10 min (freio contra spam por quem tem a foto do QR). */
const MAX_QR_ORDERS_PER_10_MIN = 8;

/** Pedido do cliente pelo QR da mesa. Preço sempre do servidor; a conta fica aberta na mesa (paga no fechamento). */
export async function submitQrOrder(input: unknown): Promise<ActionResult<{ orderNumber: number }>> {
  const parsed = qrOrderSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  if ((await isStoreOpenNow()) === false) return failure("O restaurante está fechado no momento.");

  const limit = await checkRateLimit({
    identifier: getClientIp(await headers()),
    route: "table-qr-order",
    limit: 12,
    windowSeconds: 600,
  });
  if (!limit.allowed) return failure("Muitos pedidos em pouco tempo. Chame o garçom.");

  const table = await findTableByQrToken(parsed.data.token);
  if (!table || !table.isActive) return failure("Mesa não encontrada. Chame o garçom.");

  const settings = await loadDineInSettings(table.tenantId);
  if (!settings.enabled || !settings.qrOrdering) return failure("Pedidos pelo QR estão desligados. Chame o garçom.");

  if ((await recentQrOrdersCount(table.tenantId, table.id, 10)) >= MAX_QR_ORDERS_PER_10_MIN) {
    return failure("Esta mesa fez muitos pedidos em pouco tempo. Chame o garçom.");
  }

  const r = await createTableOrder({
    tenantId: table.tenantId,
    tableId: table.id,
    items: parsed.data.items,
    notes: parsed.data.notes,
    origin: "QR",
    idempotencyKey: parsed.data.idempotencyKey,
    mayOpenTable: settings.qrOpensTable,
  });
  if (!r.ok) return failure(r.error);

  const orderId = r.orderId;
  after(() => sendOrderToSaipos(orderId));
  if (r.status === "PREPARING") after(() => syncOrderBooks(orderId));
  return success({ orderNumber: r.orderNumber });
}

/** "Chamar garçom" / "Pedir a conta": só com a conta aberta e com o recurso ligado. */
export async function requestWaiterFromQr(input: unknown): Promise<ActionResult> {
  const parsed = qrRequestSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const limit = await checkRateLimit({
    identifier: getClientIp(await headers()),
    route: "table-qr-call",
    limit: 10,
    windowSeconds: 600,
  });
  if (!limit.allowed) return failure("Já avisamos o garçom. Aguarde um instante.");

  const table = await findTableByQrToken(parsed.data.token);
  if (!table || !table.isActive) return failure("Mesa não encontrada.");

  const settings = await loadDineInSettings(table.tenantId);
  if (!settings.enabled || !settings.callWaiterEnabled) return failure("Este recurso não está disponível.");

  if (parsed.data.kind === "BILL") {
    const bill = await requestBillOnce(table.tenantId, table.id);
    if (!bill.ok) return failure("Faça um pedido primeiro ou chame o garçom pessoalmente.");
    // Só o primeiro pedido de conta imprime a conferência (e só se o dono ligou a opção): cliques repetidos não reimprimem.
    if (bill.firstTime) {
      const { tenantId } = table;
      const sessionId = bill.sessionId;
      after(() => autoPrintPreBillIfEnabled(tenantId, sessionId));
    }
    return success(null);
  }

  const ok = await requestFromTable(table, parsed.data.kind);
  return ok ? success(null) : failure("Faça um pedido primeiro ou chame o garçom pessoalmente.");
}
