import { buildPushPayload } from "@block65/webcrypto-web-push";
import { and, eq, inArray } from "drizzle-orm";

import { cleanEnvValue, courierPushPayload, vapidProblem } from "@/core/courier/push-message";
import { db } from "@/infra/db";
import { courierPushSubscriptions, couriers, orders } from "@/infra/db/schema";
import { ticketNeighborhood } from "@/lib/order-ticket-format";

/** Chaves VAPID (env). Sem elas o push fica desligado em silêncio: o app segue funcionando só com a consulta. */
function vapidEnv() {
  return {
    publicKey: cleanEnvValue(process.env.VAPID_PUBLIC_KEY),
    privateKey: cleanEnvValue(process.env.VAPID_PRIVATE_KEY),
    subject: cleanEnvValue(process.env.VAPID_SUBJECT) ?? "mailto:contato@passaporteburguer.com.br",
  };
}

function vapid() {
  const env = vapidEnv();
  return env.publicKey && env.privateKey ? { publicKey: env.publicKey, privateKey: env.privateKey, subject: env.subject } : null;
}

/** O que está errado nas chaves do servidor (ou null). Usado no botão de teste do app. */
export const pushConfigProblem = (): string | null => vapidProblem(vapidEnv());

export const isPushConfigured = (): boolean => vapid() !== null;

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

export type PushSendResult = { ok: boolean; status: number | null; detail: string | null; host: string | null };

/** Envia a notificação a cada inscrição e devolve o resultado de cada uma (status HTTP do serviço de push). */
export async function sendPush(subs: Sub[], payload: ReturnType<typeof courierPushPayload>): Promise<PushSendResult[]> {
  const keys = vapid();
  if (!keys) return subs.map(() => ({ ok: false, status: null, detail: "Chaves VAPID ausentes no servidor.", host: null }));
  const dead: string[] = [];
  const results = await Promise.all(
    subs.map(async (s): Promise<PushSendResult> => {
      try {
        const req = await buildPushPayload(
          // Sem o cabeçalho Topic: o iPhone (Apple) recusa com BadWebPushTopic; o aviso já é agrupado pela `tag` da notificação.
          { data: payload, options: { ttl: 120, urgency: "high" } },
          { endpoint: s.endpoint, expirationTime: null, keys: { auth: s.auth, p256dh: s.p256dh } },
          keys,
        );
        const res = await fetch(s.endpoint, { method: req.method, headers: req.headers, body: req.body });
        // 404/410: o aparelho cancelou ou a inscrição expirou: remove para não tentar de novo.
        if (res.status === 404 || res.status === 410) dead.push(s.id);
        const host = new URL(s.endpoint).host;
        if (res.ok) return { ok: true, status: res.status, detail: null, host };
        const detail = (await res.text().catch(() => "")).slice(0, 200) || null;
        console.error("[courier-push] serviço de push recusou:", res.status, detail ?? "");
        return { ok: false, status: res.status, detail, host };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "erro";
        console.error("[courier-push] falha no envio:", detail);
        return { ok: false, status: null, detail, host: null };
      }
    }),
  );
  if (dead.length > 0) await db.delete(courierPushSubscriptions).where(inArray(courierPushSubscriptions.id, dead)).catch(() => undefined);
  return results;
}

/** Aviso de teste para os aparelhos deste entregador (botão no app): mostra se o envio realmente funciona. */
export async function sendTestPush(tenantId: string, courierId: string): Promise<PushSendResult[]> {
  const subs = await db
    .select({ id: courierPushSubscriptions.id, endpoint: courierPushSubscriptions.endpoint, p256dh: courierPushSubscriptions.p256dh, auth: courierPushSubscriptions.auth })
    .from(courierPushSubscriptions)
    .where(and(eq(courierPushSubscriptions.tenantId, tenantId), eq(courierPushSubscriptions.courierId, courierId)));
  return sendPush(subs, { title: "Aviso de teste", body: "Se você viu isto, as notificações de entrega funcionam.", url: "/entregador", tag: "push-test" });
}

/**
 * Entrega nova (ficou "aguardando entrega"): avisa os entregadores ONLINE. Se já tem dono (atribuída pelo painel), avisa só
 * ele. Só roda quando há evento de pedido, então não acorda o banco fora do expediente.
 */
export async function notifyCouriersNewDelivery(orderId: string): Promise<void> {
  try {
    if (!vapid()) return;
    const [order] = await db
      .select({ tenantId: orders.tenantId, orderNumber: orders.orderNumber, deliveryType: orders.deliveryType, status: orders.status, courierId: orders.courierId, address: orders.addressSnapshot })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    if (!order || order.deliveryType !== "DELIVERY" || order.status !== "OUT_FOR_DELIVERY") return;

    const target = order.courierId
      ? eq(courierPushSubscriptions.courierId, order.courierId)
      : and(eq(couriers.isOnline, true), eq(couriers.isActive, true));
    const subs = await db
      .select({ id: courierPushSubscriptions.id, endpoint: courierPushSubscriptions.endpoint, p256dh: courierPushSubscriptions.p256dh, auth: courierPushSubscriptions.auth })
      .from(courierPushSubscriptions)
      .innerJoin(couriers, eq(couriers.id, courierPushSubscriptions.courierId))
      .where(and(eq(courierPushSubscriptions.tenantId, order.tenantId), target));

    await sendPush(
      subs,
      courierPushPayload({ orderNumber: order.orderNumber, neighborhood: order.address ? ticketNeighborhood(order.address) : null, assigned: Boolean(order.courierId) }),
    );
  } catch (error) {
    console.error("[courier-push] falha:", error instanceof Error ? error.message : "erro");
  }
}
