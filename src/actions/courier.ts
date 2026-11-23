"use server";

import bcrypt from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";

import { phoneInput } from "@/core/schemas/auth";
import {
  clearCourierSessionCookie,
  getCourierSession,
  revokeCourierSessions,
  setCourierSessionCookie,
} from "@/infra/auth/courier-session";
import { db } from "@/infra/db";
import { couriers, orders } from "@/infra/db/schema";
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
      .set({ status: "DELIVERED", updatedAt: new Date() })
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
