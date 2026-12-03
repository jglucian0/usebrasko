import { and, eq, inArray } from "drizzle-orm";

import { buildBotBrand } from "@/core/store/bot-brand";
import { storePhrases } from "@/core/store/store-article";
import { offlineOrderPlacedText, outForDeliveryText, paymentConfirmedText, readyForPickupText } from "@/core/whatsapp/order-messages";
import { milesEarnedLine } from "@/infra/miles/miles";
import { db } from "@/infra/db";
import {
  customers,
  orders,
  whatsappMessages,
  whatsappSessions,
} from "@/infra/db/schema";

import { runInTenantWhatsAppChannel } from "./channel";
import { WhatsAppNotConfiguredError } from "./channel-scope";
import { sendCtaUrlButton, sendTextMessage } from "./client";
import { signWhatsAppToken } from "./session-token";
import { getBrazilianPhoneVariants } from "./phone";

import { appUrl } from "./shared";
import { loadStoreVoice } from "./store-voice";
import { errorSummary } from "./log";
import { sessionAnyWhere, sessionWhere } from "@/infra/whatsapp/tenant-data";

/** A Meta só aceita texto livre até 24h depois da última mensagem do cliente. */
const SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;
export const REGISTRATION_TOKEN_MINUTES = 1440;

/**
 * Pedido "do WhatsApp" = o cliente do pedido tem sessão de conversa ativa.
 * O número de envio é o da própria sessão (como a Meta o entregou, com ou sem o 9º dígito).
 */
async function findChat(orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  const [customer] = await db.select().from(customers).where(and(eq(customers.tenantId, order.tenantId), eq(customers.id, order.customerId))).limit(1);
  if (!customer) return null;

  // customers.phone pode estar com/sem 9º dígito e a sessão guarda o wa_id da Meta: casa pelas variações.
  const candidates = getBrazilianPhoneVariants(customer.phone).filter((v) => v.startsWith("55"));
  if (candidates.length === 0) return null;
  const [session] = await db
    .select()
    .from(whatsappSessions)
    .where(sessionAnyWhere(order.tenantId, candidates))
    .limit(1);
  if (!session) return null;
  if (Date.now() - session.lastInteractionAt.getTime() > SESSION_WINDOW_MS) return null;
  const store = await loadStoreVoice(order.tenantId);
  const brand = buildBotBrand({ name: store.name, flagship: store.flagship, niche: store.niche });
  return { order, customer, session, cooking: brand.cooking, ...storePhrases(store.name, store.phrase) };
}

/**
 * Executa o aviso pelo número de WhatsApp da loja do pedido. Loja sem número conectado não envia nada (nunca usa o
 * número de outra loja) e o aviso é só descartado.
 */
async function inOrderChannel(orderId: string, fn: () => Promise<void>): Promise<void> {
  try {
    const [order] = await db.select({ tenantId: orders.tenantId }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return;
    await runInTenantWhatsAppChannel(order.tenantId, fn);
  } catch (error) {
    if (error instanceof WhatsAppNotConfiguredError) return;
    // Aviso nunca derruba a operação que o chamou.
    console.error("[whatsapp-notify] falha ao resolver o número da loja:", errorSummary(error));
  }
}

/** Envio único por (pedido, tipo): o registro com wamid `notif:*` é ao mesmo tempo o histórico e a trava. */
async function claimNotification(tenantId: string, phone: string, key: string, content: string): Promise<boolean> {
  const claimed = await db
    .insert(whatsappMessages)
    .values({ tenantId, wamid: key, phone, role: "assistant", content, mediaType: "text" })
    .onConflictDoNothing({ target: whatsappMessages.wamid })
    .returning({ id: whatsappMessages.id });
  return claimed.length > 0;
}

/** Pagamento aprovado: confirma no WhatsApp e, se o cadastro está incompleto, oferece completá-lo. */
async function paymentConfirmed(orderId: string): Promise<void> {
  try {
    const chat = await findChat(orderId);
    if (!chat) return;
    const { order, customer, session } = chat;

    const text = paymentConfirmedText({ orderNumber: order.orderNumber, delivery: order.deliveryType === "DELIVERY" }, chat);

    const milesLine = await milesEarnedLine(orderId);
    const key = `notif:${orderId}:paid`;
    if (!(await claimNotification(order.tenantId, session.phone, key, text + milesLine))) return; // já enviada
    try {
      await sendTextMessage(session.phone, text + milesLine);
    } catch (error) {
      await db.delete(whatsappMessages).where(and(eq(whatsappMessages.tenantId, order.tenantId), eq(whatsappMessages.wamid, key))).catch(() => undefined);
      throw error;
    }

    await db
      .update(whatsappSessions)
      .set({ state: "COMPLETED", updatedAt: new Date() })
      .where(sessionWhere(order.tenantId, session.phone))
      .catch(() => undefined);

    /* Cadastro pós-pagamento (sem OTP: o telefone já foi provado pela conversa). */
    // Já tem CPF: o cadastro está resolvido (o endereço é salvo no próprio pedido), não convida de novo.
    if (customer.documentNumber) return;

    const token = signWhatsAppToken(
      { phone: session.phone, orderId, purpose: "COMPLETE_REGISTRATION" },
      REGISTRATION_TOKEN_MINUTES,
    );
    const url = `${appUrl()}/completar-cadastro?token=${encodeURIComponent(token)}`;
    await sendCtaUrlButton(
      session.phone,
      "Quer salvar seu endereço e CPF para pedir com 1 clique na próxima vez? Leva 15 segundos (sem precisar confirmar código):",
      "Completar cadastro",
      url,
    );
  } catch (error) {
    // Notificação nunca derruba a liquidação do pagamento.
    console.error("[whatsapp-notify] falha (pagamento):", errorSummary(error));
  }
}

/** Pedido com pagamento na entrega/retirada (Cardápio Rápido): confirma no WhatsApp que a cozinha já recebeu. */
async function offlineOrderPlaced(orderId: string): Promise<void> {
  try {
    const chat = await findChat(orderId);
    if (!chat) return;
    const { order, session } = chat;

    const text = offlineOrderPlacedText(
      {
        orderNumber: order.orderNumber,
        delivery: order.deliveryType === "DELIVERY",
        paymentMethod: order.paymentMethod,
        changeForCents: order.changeForCents,
        totalCents: order.totalCents,
        preparing: order.status === "PREPARING",
      },
      chat,
    );

    const key = `notif:${orderId}:placed`;
    if (!(await claimNotification(order.tenantId, session.phone, key, text))) return;
    try {
      await sendTextMessage(session.phone, text);
    } catch (error) {
      await db.delete(whatsappMessages).where(and(eq(whatsappMessages.tenantId, order.tenantId), eq(whatsappMessages.wamid, key))).catch(() => undefined);
      throw error;
    }
    await db
      .update(whatsappSessions)
      .set({ state: "COMPLETED", updatedAt: new Date() })
      .where(sessionWhere(order.tenantId, session.phone))
      .catch(() => undefined);
  } catch (error) {
    console.error("[whatsapp-notify] falha (pedido offline):", errorSummary(error));
  }
}

/** Pedido de retirada / consumo no local ficou pronto (painel, KDS ou Saipos). */
async function readyForPickup(orderId: string): Promise<void> {
  try {
    const chat = await findChat(orderId);
    if (!chat || chat.order.deliveryType !== "PICKUP" || chat.order.status !== "READY_FOR_PICKUP") return;
    const text = readyForPickupText(chat.order.orderNumber, chat);
    const key = `notif:${orderId}:ready`;
    if (!(await claimNotification(chat.order.tenantId, chat.session.phone, key, text))) return;
    try {
      await sendTextMessage(chat.session.phone, text);
    } catch (error) {
      await db.delete(whatsappMessages).where(and(eq(whatsappMessages.tenantId, chat.order.tenantId), eq(whatsappMessages.wamid, key))).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("[whatsapp-notify] falha (pronto para retirada):", errorSummary(error));
  }
}

/** Pedido saiu para entrega (painel ou Saipos). */
async function outForDelivery(orderId: string): Promise<void> {
  try {
    const chat = await findChat(orderId);
    if (!chat || chat.order.deliveryType !== "DELIVERY" || chat.order.status !== "OUT_FOR_DELIVERY") return;
    const text = outForDeliveryText(chat.order.orderNumber);
    const key = `notif:${orderId}:out`;
    if (!(await claimNotification(chat.order.tenantId, chat.session.phone, key, text))) return;
    try {
      await sendTextMessage(chat.session.phone, text);
    } catch (error) {
      await db.delete(whatsappMessages).where(and(eq(whatsappMessages.tenantId, chat.order.tenantId), eq(whatsappMessages.wamid, key))).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("[whatsapp-notify] falha (entrega):", errorSummary(error));
  }
}

/* Os avisos saem pelo número de WhatsApp da loja do pedido; loja sem número conectado não envia nada. */
export const notifyPaymentConfirmed = (orderId: string): Promise<void> => inOrderChannel(orderId, () => paymentConfirmed(orderId));
export const notifyOfflineOrderPlaced = (orderId: string): Promise<void> => inOrderChannel(orderId, () => offlineOrderPlaced(orderId));
export const notifyReadyForPickup = (orderId: string): Promise<void> => inOrderChannel(orderId, () => readyForPickup(orderId));
export const notifyOutForDelivery = (orderId: string): Promise<void> => inOrderChannel(orderId, () => outForDelivery(orderId));
