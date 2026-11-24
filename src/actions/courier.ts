"use server";

import bcrypt from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";

import { DELIVERY_ISSUE_LABELS, DELIVERY_ISSUE_REASONS } from "@/core/courier/issues";
import { parseOrderCode, scanOutcome } from "@/core/courier/status";
import { phoneInput } from "@/core/schemas/auth";
import {
  clearCourierSessionCookie,
  getCourierSession,
  revokeCourierSessions,
  setCourierSessionCookie,
} from "@/infra/auth/courier-session";
import { db } from "@/infra/db";
import { pushConfigProblem, sendTestPush } from "@/infra/push/courier-push";
import { loadCourierSettlement, type CourierSettlementView } from "@/infra/db/courier-settlement";
import { courierPushSubscriptions, couriers, orders } from "@/infra/db/schema";
import { creditOrderMiles } from "@/infra/miles/miles";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { getTenantRef } from "@/infra/tenant/resolve";

import { failure, fromZod, success, type ActionFailure, type ActionResult } from "./result";

// Hash descartável: mantém o tempo de resposta parecido quando o telefone não existe.
const DUMMY_HASH = bcrypt.hashSync("passaporteburguer-dummy", 10);
const INVALID_CREDENTIALS = "Celular ou senha inválidos.";

export type CourierLoginSuccess = { redirectTo: string };

const loginSchema = z.object({ phone: phoneInput, password: z.string().min(1, "Informe a senha.").max(200) });

/** Login do entregador (compatível com useActionState). Cookie próprio: não abre nada do painel. */
export async function loginCourier(
  _prev: ActionFailure | CourierLoginSuccess | null,
  formData: FormData,
): Promise<ActionFailure | CourierLoginSuccess | null> {
  const parsed = loginSchema.safeParse({ phone: formData.get("phone"), password: formData.get("password") });
  if (!parsed.success) return fromZod(parsed.error);

  const ip = getClientIp(await headers());
  const [byIp, byPhone] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "courier:login-ip", limit: 10, windowSeconds: 300 }),
    checkRateLimit({ identifier: parsed.data.phone, route: "courier:login-phone", limit: 5, windowSeconds: 900 }),
  ]);
  if (!byIp.allowed || !byPhone.allowed) {
    const seconds = Math.max(byIp.allowed ? 0 : byIp.retryAfterSeconds, byPhone.allowed ? 0 : byPhone.retryAfterSeconds);
    return failure(`Muitas tentativas. Tente novamente em ${Math.max(1, Math.ceil(seconds / 60))} min.`);
  }

  const ref = await getTenantRef();
  if (!ref) return failure("Loja não encontrada.");

  const [courier] = await db
    .select({ id: couriers.id, tenantId: couriers.tenantId, name: couriers.name, passwordHash: couriers.passwordHash, isActive: couriers.isActive, tokenVersion: couriers.tokenVersion })
    .from(couriers)
    .where(and(eq(couriers.tenantId, ref.id), eq(couriers.phone, parsed.data.phone)))
    .limit(1);

  const ok = await bcrypt.compare(parsed.data.password, courier?.passwordHash ?? DUMMY_HASH);
  if (!courier || !ok) return failure(INVALID_CREDENTIALS);
  if (!courier.isActive) return failure("Acesso desativado. Fale com a loja.");

  await setCourierSessionCookie({ courierId: courier.id, tenantId: courier.tenantId, name: courier.name, tokenVersion: courier.tokenVersion });
  return { redirectTo: "/entregador" };
}

export async function logoutCourier(): Promise<void> {
  const session = await getCourierSession();
  if (session) await revokeCourierSessions(session.tenantId, session.courierId).catch(() => undefined);
  await clearCourierSessionCookie();
  redirect("/entregador/login");
}

/* ------------------------------------------------------------------ */
/* Entregas                                                            */
/* ------------------------------------------------------------------ */

const orderIdSchema = z.object({ orderId: z.string().uuid() });

async function guardCourier<T>(
  input: unknown,
  fn: (ctx: { tenantId: string; courierId: string; orderId: string }) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const session = await getCourierSession();
  if (!session) return failure("Sessão expirada. Entre de novo.");
  const parsed = orderIdSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const limit = await checkRateLimit({ identifier: session.courierId, route: "courier:action", limit: 60, windowSeconds: 60 });
  if (!limit.allowed) return failure("Muitas ações seguidas. Aguarde um instante.");
  return fn({ tenantId: session.tenantId, courierId: session.courierId, orderId: parsed.data.orderId });
}

/**
 * Pegar a entrega. O UPDATE só acerta se ela ainda está "aguardando entrega" e SEM dono: dois entregadores tocando ao
 * mesmo tempo, só um ganha (o outro recebe o aviso).
 */
export async function claimDelivery(input: unknown): Promise<ActionResult> {
  return guardCourier(input, async ({ tenantId, courierId, orderId }) => {
    const won = await db
      .update(orders)
      .set({ courierId, courierClaimedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.tenantId, tenantId),
          eq(orders.deliveryType, "DELIVERY"),
          eq(orders.status, "OUT_FOR_DELIVERY"),
          isNull(orders.courierId),
        ),
      )
      .returning({ id: orders.id });
    return won.length > 0 ? success(null) : failure("Outro entregador já pegou esta entrega (ou ela mudou). Atualize a lista.");
  });
}

/** Devolver a entrega à fila (não vai conseguir levar). Só a que está com ele e ainda em rota. */
export async function releaseDelivery(input: unknown): Promise<ActionResult> {
  return guardCourier(input, async ({ tenantId, courierId, orderId }) => {
    const done = await db
      .update(orders)
      .set({ courierId: null, courierClaimedAt: null, updatedAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId), eq(orders.courierId, courierId), eq(orders.status, "OUT_FOR_DELIVERY")))
      .returning({ id: orders.id });
    return done.length > 0 ? success(null) : failure("Não foi possível devolver esta entrega.");
  });
}

/** Marcar como entregue: só a dele, ainda em rota. Mesmo efeito do painel (milhas creditadas, fim do pedido). */
export async function completeDelivery(input: unknown): Promise<ActionResult> {
  return guardCourier(input, async ({ tenantId, courierId, orderId }) => {
    const done = await db
      .update(orders)
      .set({ status: "DELIVERED", deliveryIssue: null, deliveryIssueAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.tenantId, tenantId),
          eq(orders.courierId, courierId),
          eq(orders.deliveryType, "DELIVERY"),
          eq(orders.status, "OUT_FOR_DELIVERY"),
        ),
      )
      .returning({ id: orders.id });
    if (done.length === 0) return failure("Esta entrega não está mais com você (ou já foi concluída). Atualize a lista.");
    after(() => creditOrderMiles(orderId).catch(() => undefined));
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Turno, código da comanda, ocorrência e acerto                       */
/* ------------------------------------------------------------------ */

async function guardSession<T>(fn: (ctx: { tenantId: string; courierId: string }) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getCourierSession();
  if (!session) return failure("Sessão expirada. Entre de novo.");
  const limit = await checkRateLimit({ identifier: session.courierId, route: "courier:action", limit: 60, windowSeconds: 60 });
  if (!limit.allowed) return failure("Muitas ações seguidas. Aguarde um instante.");
  return fn({ tenantId: session.tenantId, courierId: session.courierId });
}

/** Chave de turno: ONLINE recebe e vê entregas; OFFLINE pausa a consulta do app (poupa o banco). */
export async function setCourierShift(input: unknown): Promise<ActionResult<{ online: boolean }>> {
  const parsed = z.object({ online: z.boolean() }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guardSession(async ({ tenantId, courierId }) => {
    await db.update(couriers).set({ isOnline: parsed.data.online }).where(and(eq(couriers.id, courierId), eq(couriers.tenantId, tenantId)));
    return success({ online: parsed.data.online });
  });
}

/** "Bipar" a comanda: o código (QR ou digitado) é o número do pedido; assume a entrega se ela estiver livre. */
export async function claimDeliveryByCode(input: unknown): Promise<ActionResult<{ orderNumber: number }>> {
  const parsed = z.object({ code: z.string().min(1).max(40) }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const orderNumber = parseOrderCode(parsed.data.code);
  if (!orderNumber) return failure("Código inválido. Use o número da comanda.");
  return guardSession(async ({ tenantId, courierId }) => {
    const [found] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status, deliveryType: orders.deliveryType, courierId: orders.courierId, courierName: couriers.name })
      .from(orders)
      .leftJoin(couriers, eq(couriers.id, orders.courierId))
      .where(and(eq(orders.tenantId, tenantId), eq(orders.orderNumber, orderNumber)))
      .limit(1);

    const outcome = scanOutcome(found ?? null, courierId, orderNumber);
    if (outcome.kind === "error") return failure(outcome.message);
    if (outcome.kind === "already_mine") return success({ orderNumber });

    // Livre: assume com UPDATE atômico (dois entregadores bipando juntos, só um ganha).
    const won = await db
      .update(orders)
      .set({ courierId, courierClaimedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(orders.id, found.id), eq(orders.tenantId, tenantId), eq(orders.deliveryType, "DELIVERY"), eq(orders.status, "OUT_FOR_DELIVERY"), isNull(orders.courierId)))
      .returning({ id: orders.id });
    return won.length > 0 ? success({ orderNumber }) : failure(`O pedido #${orderNumber} acabou de mudar (outro entregador pegou ou saiu de rota). Tente de novo.`);
  });
}

const issueSchema = z.object({ orderId: z.string().uuid(), reason: z.enum(DELIVERY_ISSUE_REASONS) });

/** Ocorrência: não conseguiu entregar. A entrega volta à fila com o motivo, e o painel mostra o alerta na comanda. */
export async function reportDeliveryIssue(input: unknown): Promise<ActionResult> {
  const parsed = issueSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guardSession(async ({ tenantId, courierId }) => {
    const done = await db
      .update(orders)
      .set({
        courierId: null,
        courierClaimedAt: null,
        deliveryIssue: DELIVERY_ISSUE_LABELS[parsed.data.reason],
        deliveryIssueAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, parsed.data.orderId), eq(orders.tenantId, tenantId), eq(orders.courierId, courierId), eq(orders.status, "OUT_FOR_DELIVERY")))
      .returning({ id: orders.id });
    return done.length > 0 ? success(null) : failure("Não foi possível registrar: a entrega não está mais com você.");
  });
}

/** Acerto do entregador (hoje + últimos dias). Só quando a aba é aberta, fora do ciclo de consulta. */
export async function getMySettlement(): Promise<ActionResult<CourierSettlementView>> {
  return guardSession(async ({ tenantId, courierId }) => success(await loadCourierSettlement(tenantId, courierId)));
}

const pushSubSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

/** Guarda (ou troca de dono) a inscrição de push deste aparelho. O endpoint é único: reinstalar não duplica. */
export async function saveCourierPush(input: unknown): Promise<ActionResult> {
  const parsed = pushSubSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guardSession(async ({ tenantId, courierId }) => {
    const { endpoint, keys } = parsed.data;
    await db
      .insert(courierPushSubscriptions)
      .values({ tenantId, courierId, endpoint, p256dh: keys.p256dh, auth: keys.auth })
      .onConflictDoUpdate({ target: courierPushSubscriptions.endpoint, set: { tenantId, courierId, p256dh: keys.p256dh, auth: keys.auth } });
    return success(null);
  });
}

export async function removeCourierPush(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ endpoint: z.string().url().max(1000) }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guardSession(async ({ tenantId, courierId }) => {
    await db
      .delete(courierPushSubscriptions)
      .where(and(eq(courierPushSubscriptions.endpoint, parsed.data.endpoint), eq(courierPushSubscriptions.courierId, courierId), eq(courierPushSubscriptions.tenantId, tenantId)));
    return success(null);
  });
}

/** Botão "enviar aviso de teste": devolve o resultado do envio para o entregador saber se o aparelho recebe. */
export async function testCourierPush(): Promise<ActionResult<{ message: string }>> {
  return guardSession(async ({ tenantId, courierId }) => {
    const problem = pushConfigProblem();
    if (problem) return success({ message: `Configuração do servidor: ${problem}` });
    const results = await sendTestPush(tenantId, courierId);
    if (results.length === 0) return success({ message: "Este aparelho não está inscrito. Desative e ative os avisos de novo." });
    const ok = results.filter((r) => r.ok).length;
    if (ok > 0) return success({ message: "Teste enviado. Se não apareceu nada, veja as configurações de notificação do celular (e do app instalado)." });
    const first = results[0];
    const where = first.host ? ` (${first.host})` : "";
    return success({ message: `O serviço de push${where} recusou o envio: código ${first.status ?? "sem resposta"}${first.detail ? ` — ${first.detail}` : ""}` });
  });
}
