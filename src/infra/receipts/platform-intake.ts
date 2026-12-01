import { isNotNull, ne, and } from "drizzle-orm";

import { isOwnerPhone } from "@/core/fiscal/receipt-approval";
import { classifyPlatformMessage, PLATFORM_AMBIGUOUS_OWNER_TEXT, PLATFORM_NOT_ORDERS_TEXT } from "@/core/whatsapp/platform-inbox";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { checkRateLimit } from "@/infra/security/rate-limit";
import { maskPhone } from "@/infra/security/mask";
import { sendTextMessage, platformCredentials } from "@/infra/whatsapp/client";
import { runWithWhatsAppChannel } from "@/infra/whatsapp/channel-scope";
import { errorSummary } from "@/infra/whatsapp/log";
import type { InboundMessage } from "@/infra/whatsapp/webhook";

import { defaultIntakeDeps, processOwnerReceipt, processOwnerText, secureBaseUrl } from "./whatsapp-intake";

/** Lojas em que este telefone é o dono cadastrado (tolera DDI e 9º dígito). Normalmente 0 ou 1. */
export async function findOwnerTenantIds(phone: string): Promise<string[]> {
  const rows = await db
    .select({ tenantId: storeSettings.tenantId, phone: storeSettings.ownerPhone })
    .from(storeSettings)
    .where(and(isNotNull(storeSettings.ownerPhone), ne(storeSettings.ownerPhone, "")));
  return rows.filter((r) => isOwnerPhone(phone, r.phone)).map((r) => r.tenantId);
}

/** O telefone já é dono de OUTRA loja? Usado ao cadastrar, para o número da plataforma nunca ficar ambíguo. */
export async function ownerPhoneTakenByOtherTenant(phone: string, tenantId: string): Promise<boolean> {
  const owners = await findOwnerTenantIds(phone);
  return owners.some((id) => id !== tenantId);
}

/** Endereço do painel nos links de conferência: o painel único da plataforma (a loja vem do login), senão o do ambiente. */
function panelBaseUrl(fallback: string): string {
  const host = process.env.PLATFORM_PANEL_HOST?.trim();
  return host ? secureBaseUrl(/^https?:\/\//i.test(host) ? host : `https://${host}`) : fallback;
}

/**
 * Mensagens recebidas no número da plataforma (já sem OTP): dono cadastrado -> notinha/compra por texto na loja dele;
 * qualquer outra pessoa -> um aviso (no máximo 1 por hora por telefone) de que o número não recebe pedidos.
 * Tudo sai pelo número da plataforma. Nunca lança erro.
 */
export async function handlePlatformMessages(messages: InboundMessage[]): Promise<void> {
  if (messages.length === 0) return;
  let credentials;
  try {
    credentials = platformCredentials();
  } catch (error) {
    console.error("[platform-inbox] número da plataforma sem credenciais:", errorSummary(error));
    return;
  }

  const ownersByPhone = new Map<string, string[]>();
  const noticed = new Set<string>();

  for (const message of messages) {
    try {
      let owners = ownersByPhone.get(message.phone);
      if (!owners) {
        owners = await findOwnerTenantIds(message.phone);
        ownersByPhone.set(message.phone, owners);
      }
      const action = classifyPlatformMessage(message, owners);

      if (action.kind === "RECEIPT_PHOTO" && message.mediaId) {
        const job = { wamid: message.wamid, phone: message.phone, mediaId: message.mediaId };
        const deps = { ...defaultIntakeDeps(), adminBaseUrl: panelBaseUrl(defaultIntakeDeps().adminBaseUrl) };
        await runWithWhatsAppChannel({ ...credentials, tenantId: action.tenantId }, () => processOwnerReceipt(action.tenantId, job, deps));
      } else if (action.kind === "RECEIPT_TEXT") {
        const job = { wamid: message.wamid, phone: message.phone, text: message.content };
        const deps = { ...defaultIntakeDeps(), adminBaseUrl: panelBaseUrl(defaultIntakeDeps().adminBaseUrl) };
        await runWithWhatsAppChannel({ ...credentials, tenantId: action.tenantId }, () => processOwnerText(action.tenantId, job, deps));
      } else if (action.kind === "REPLY_NOT_ORDERS" || action.kind === "REPLY_AMBIGUOUS_OWNER") {
        if (noticed.has(message.phone)) continue;
        noticed.add(message.phone);
        const limit = await checkRateLimit({ identifier: message.phone, route: "platform-not-orders", limit: 1, windowSeconds: 3600 });
        if (!limit.allowed) continue;
        const text = action.kind === "REPLY_NOT_ORDERS" ? PLATFORM_NOT_ORDERS_TEXT : PLATFORM_AMBIGUOUS_OWNER_TEXT;
        await runWithWhatsAppChannel(credentials, () => sendTextMessage(message.phone, text));
      }
    } catch (error) {
      console.error("[platform-inbox] falha ao tratar mensagem de", maskPhone(message.phone), errorSummary(error));
    }
  }
}
