"use server";

import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { phoneInput } from "@/core/schemas/auth";
import { uuidSchema } from "@/core/schemas/common";
import { mergeTablesSchema, openTableSchema, placeTableOrderSchema, tableIdSchema, unmergeTableSchema } from "@/core/schemas/tables";
import {
  clearWaiterSessionCookie,
  getWaiterSession,
  revokeWaiterSessions,
  setWaiterSessionCookie,
} from "@/infra/auth/waiter-session";
import { db } from "@/infra/db";
import { diningTables, orders, tableSessions, waiters } from "@/infra/db/schema";
import { syncOrderBooks } from "@/infra/finance/order-books";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { getTenantRef } from "@/infra/tenant/resolve";
import { createTableOrder, loadDineInSettings, mergeTables, openTableSession, releaseTable, requestBillOnce, takeSession, unmergeTable } from "@/infra/tables/tables";
import { autoPrintPreBillIfEnabled } from "@/infra/printing/prebill";
import { isStoreOpenNow } from "@/lib/cron/guard";
import { sendOrderToSaipos } from "@/lib/saipos";

import { failure, fromZod, success, type ActionFailure, type ActionResult } from "./result";

// Hash descartável: mantém o tempo de resposta parecido quando o telefone não existe.
const DUMMY_HASH = bcrypt.hashSync("brasko-dummy", 10);
const INVALID_CREDENTIALS = "Celular ou senha inválidos.";

export type WaiterLoginSuccess = { redirectTo: string };

const loginSchema = z.object({ phone: phoneInput, password: z.string().min(1, "Informe a senha.").max(200) });

/** Login do garçom (compatível com useActionState). Cookie próprio: não abre nada do painel nem do entregador. */
export async function loginWaiter(
  _prev: ActionFailure | WaiterLoginSuccess | null,
  formData: FormData,
): Promise<ActionFailure | WaiterLoginSuccess | null> {
  const parsed = loginSchema.safeParse({ phone: formData.get("phone"), password: formData.get("password") });
  if (!parsed.success) return fromZod(parsed.error);

  const ip = getClientIp(await headers());
  const [byIp, byPhone] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "waiter:login-ip", limit: 10, windowSeconds: 300 }),
    checkRateLimit({ identifier: parsed.data.phone, route: "waiter:login-phone", limit: 5, windowSeconds: 900 }),
  ]);
  if (!byIp.allowed || !byPhone.allowed) {
    const seconds = Math.max(byIp.allowed ? 0 : byIp.retryAfterSeconds, byPhone.allowed ? 0 : byPhone.retryAfterSeconds);
    return failure(`Muitas tentativas. Tente novamente em ${Math.max(1, Math.ceil(seconds / 60))} min.`);
  }

  const ref = await getTenantRef();
  if (!ref) return failure("Loja não encontrada.");

  const [waiter] = await db
    .select({ id: waiters.id, tenantId: waiters.tenantId, name: waiters.name, passwordHash: waiters.passwordHash, isActive: waiters.isActive, tokenVersion: waiters.tokenVersion })
    .from(waiters)
    .where(and(eq(waiters.tenantId, ref.id), eq(waiters.phone, parsed.data.phone)))
    .limit(1);

  const ok = await bcrypt.compare(parsed.data.password, waiter?.passwordHash ?? DUMMY_HASH);
  if (!waiter || !ok) return failure(INVALID_CREDENTIALS);
  if (!waiter.isActive) return failure("Acesso desativado. Fale com a loja.");

  await setWaiterSessionCookie({ waiterId: waiter.id, tenantId: waiter.tenantId, name: waiter.name, tokenVersion: waiter.tokenVersion });
  return { redirectTo: "/garcom" };
}

export async function logoutWaiter(): Promise<void> {
  const session = await getWaiterSession();
  if (session) await revokeWaiterSessions(session.tenantId, session.waiterId).catch(() => undefined);
  await clearWaiterSessionCookie();
  redirect("/garcom/login");
}

/* ------------------------------------------------------------------ */
/* Operação                                                            */
/* ------------------------------------------------------------------ */

async function guardWaiter<T>(
  fn: (ctx: { tenantId: string; waiterId: string }) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const session = await getWaiterSession();
  if (!session) return failure("Sessão expirada. Entre de novo.");
  const limit = await checkRateLimit({ identifier: session.waiterId, route: "waiter:action", limit: 90, windowSeconds: 60 });
  if (!limit.allowed) return failure("Muitas ações seguidas. Aguarde um instante.");
  if (!(await loadDineInSettings(session.tenantId)).enabled) return failure("O salão está desligado pela loja.");
  return fn({ tenantId: session.tenantId, waiterId: session.waiterId });
}

/** Garçom abre a conta de uma mesa livre e passa a ser o responsável por ela. */
export async function waiterOpenTable(input: unknown): Promise<ActionResult<{ sessionId: string }>> {
  return guardWaiter(async ({ tenantId, waiterId }) => {
    const parsed = openTableSchema.extend({ mergeTableIds: z.array(uuidSchema).max(10).optional() }).safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await openTableSession({ tenantId, tableId: parsed.data.tableId, guests: parsed.data.guests, waiterId, openedBy: "WAITER" });
    if (!r.ok) return failure(r.error);
    // Já abre a mesa juntando as outras: o grupo todo vira uma conta só desde o primeiro pedido.
    if (parsed.data.mergeTableIds?.length) {
      const merged = await mergeTables(tenantId, r.sessionId, parsed.data.mergeTableIds);
      if (!merged.ok) return failure(`A mesa foi aberta, mas não deu para juntar: ${merged.error}`);
    }
    return success({ sessionId: r.sessionId });
  });
}

/**
 * Pedido do garçom: vai direto para a cozinha, com a mesa e o nome dele. Se a conta é de outro garçom, o pedido fica
 * gravado com quem o lançou (a venda é de quem vendeu) e a conta continua com o responsável.
 */
export async function waiterPlaceOrder(input: unknown): Promise<ActionResult<{ orderNumber: number }>> {
  return guardWaiter(async ({ tenantId, waiterId }) => {
    const parsed = placeTableOrderSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if ((await isStoreOpenNow()) === false) return failure("O restaurante está fechado no momento.");

    const r = await createTableOrder({
      tenantId,
      tableId: parsed.data.tableId,
      items: parsed.data.items,
      notes: parsed.data.notes,
      guests: parsed.data.guests,
      origin: "WAITER",
      waiterId,
      idempotencyKey: parsed.data.idempotencyKey,
      mayOpenTable: true,
    });
    if (!r.ok) return failure(r.error);
    // Conta sem garçom (aberta pelo QR ou pelo caixa): quem lança o pedido inicial vira o garçom dela. Depois, todos atendem.
    await takeSession(tenantId, r.sessionId, waiterId);

    const orderId = r.orderId;
    after(() => sendOrderToSaipos(orderId));
    if (r.status === "PREPARING") after(() => syncOrderBooks(orderId));
    return success({ orderNumber: r.orderNumber });
  });
}

/** "Servi": pedido pronto → servido. Só pedido de salão pronto, da própria loja; condicional ao status (sem corrida). */
export async function waiterServeOrder(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = z.object({ orderId: uuidSchema }).safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const done = await db
      .update(orders)
      .set({ status: "DELIVERED", updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, parsed.data.orderId),
          eq(orders.tenantId, tenantId),
          eq(orders.deliveryType, "DINE_IN"),
          eq(orders.status, "READY_FOR_PICKUP"),
        ),
      )
      .returning({ id: orders.id });
    if (done.length === 0) return failure("Este pedido já foi servido ou mudou. Atualize a tela.");
    const orderId = parsed.data.orderId;
    after(() => syncOrderBooks(orderId));
    return success(null);
  });
}

/** "Atendi": limpa o chamado do garçom da mesa. */
export async function waiterAttendTable(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await db
      .update(diningTables)
      .set({ callWaiterAt: null })
      .where(and(eq(diningTables.id, parsed.data.tableId), eq(diningTables.tenantId, tenantId)));
    return success(null);
  });
}

/**
 * O garçom avisa o caixa de que a mesa quer fechar (a conta é fechada no painel). O horário do primeiro pedido é mantido
 * e, se o dono ligou a impressão automática, só o primeiro pedido imprime a conferência.
 */
export async function waiterRequestBill(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await requestBillOnce(tenantId, parsed.data.tableId);
    if (!r.ok) return failure("Esta mesa não tem conta aberta.");
    if (r.firstTime) {
      const sessionId = r.sessionId;
      after(() => autoPrintPreBillIfEnabled(tenantId, sessionId));
    }
    return success(null);
  });
}

/** Assume uma conta aberta que ainda não tem garçom inicial. Só vale se ninguém assumiu antes. */
export async function waiterTakeTable(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId, waiterId }) => {
    const parsed = z.object({ sessionId: uuidSchema }).safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return (await takeSession(tenantId, parsed.data.sessionId, waiterId)) ? success(null) : failure("Esta conta já tem garçom.");
  });
}

/** Mesa limpa: qualquer garçom (ou o caixa) libera. Não mexe em mesa com conta aberta. */
export async function waiterReleaseTable(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return (await releaseTable(tenantId, parsed.data.tableId)) ? success(null) : failure("Esta mesa já foi liberada ou está em uso.");
  });
}

/** Juntar mesas à conta aberta (o garçom junta na hora que o grupo chega e já pede tudo numa conta só). */
export async function waiterMergeTables(input: unknown): Promise<ActionResult<{ merged: number }>> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = mergeTablesSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await mergeTables(tenantId, parsed.data.sessionId, parsed.data.tableIds);
    return r.ok ? success({ merged: r.merged }) : failure(r.error);
  });
}

export async function waiterUnmergeTable(input: unknown): Promise<ActionResult> {
  return guardWaiter(async ({ tenantId }) => {
    const parsed = unmergeTableSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const ok = await unmergeTable(tenantId, parsed.data.sessionId, parsed.data.tableId);
    return ok ? success(null) : failure("Esta mesa não está junta a essa conta.");
  });
}
