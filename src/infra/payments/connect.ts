import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";

import {
  ASAAS_API_URL,
  ASAAS_WEBHOOK_EVENTS,
  isPublicHttpsUrl,
  last4,
  webhookUrl,
  type AsaasEnvironment,
} from "@/core/payments/asaas-connection";
import { db } from "@/infra/db";
import { customers, tenantPaymentCredentials } from "@/infra/db/schema";
import { encryptSecret, decryptSecret } from "@/infra/security/secret-box";

import type { AsaasAccount } from "./account-scope";
import { AsaasError, asaasRequestWith } from "./asaas";
import { paymentsEncryptionKey } from "./tenant-account";
import { sha256Hex } from "./webhook-auth";

/**
 * Conexão da conta Asaas da loja. A chave é cifrada (AES-GCM) e NUNCA volta ao navegador; do token do webhook só
 * o hash é guardado. Nada aqui registra chave ou token em log nem em mensagem de erro.
 */

const b64url = (bytes: Buffer) => bytes.toString("base64url");

/** Resultado para a tela: o token só aparece quando o registro automático falhou e o dono precisa cadastrar à mão. */
export type ConnectResult =
  | { ok: true; webhook: "REGISTERED" }
  | { ok: true; webhook: "MANUAL_NEEDED"; manual: { url: string; token: string }; reason: string }
  | { ok: false; error: string };

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
}

/** Traduz a recusa do Asaas em linguagem de lojista (sem expor corpo da resposta). */
function friendlyKeyError(error: unknown, environment: AsaasEnvironment): string {
  if (error instanceof AsaasError) {
    if (error.httpStatus === 401 || error.httpStatus === 403) {
      return `O Asaas não aceitou esta chave. Confira se ela é do ambiente "${environment === "SANDBOX" ? "Testes (sandbox)" : "Valendo (produção)"}" e se foi copiada inteira.`;
    }
    if (error.httpStatus === 0) return "Não consegui falar com o Asaas agora. Tente de novo em instantes.";
  }
  return "Não consegui validar a chave no Asaas. Confira a chave e tente de novo.";
}

/** Registra (ou re-registra) o webhook na conta do lojista, com um token novo gerado aqui. Nunca lança. */
async function registerWebhook(args: {
  account: AsaasAccount;
  url: string;
  alertEmail: string;
}): Promise<{ ok: true; token: string } | { ok: false; token: string; reason: string }> {
  const token = b64url(randomBytes(32));
  if (!isPublicHttpsUrl(args.url)) {
    return { ok: false, token, reason: "O endereço do sistema não é público (https). Isso é normal em testes locais." };
  }
  try {
    await asaasRequestWith(args.account, "POST", "/webhooks", {
      name: "Passaporte Burguer",
      url: args.url,
      email: args.alertEmail,
      enabled: true,
      interrupted: false,
      apiVersion: 3,
      authToken: token,
      sendType: "SEQUENTIALLY",
      events: [...ASAAS_WEBHOOK_EVENTS],
    });
    return { ok: true, token };
  } catch (error) {
    const detail = error instanceof AsaasError && error.httpStatus >= 400 && error.httpStatus < 500 ? error.userMessage : "O Asaas não respondeu ao pedido.";
    return { ok: false, token, reason: detail };
  }
}

/** Valida a chave, guarda cifrada e tenta registrar o webhook sozinho. */
export async function connectAsaasAccount(tenantId: string, input: { environment: AsaasEnvironment; apiKey: string; alertEmail: string }): Promise<ConnectResult> {
  const encKey = paymentsEncryptionKey();
  if (!encKey) return { ok: false, error: "O sistema ainda não tem a chave de proteção configurada (PAYMENTS_ENCRYPTION_KEY). Fale com o suporte." };

  const account: AsaasAccount = { baseUrl: ASAAS_API_URL[input.environment], apiKey: input.apiKey };
  try {
    /* Chamada barata e só de leitura: se a chave serve, o Asaas responde com o saldo. */
    await asaasRequestWith(account, "GET", "/finance/balance");
  } catch (error) {
    return { ok: false, error: friendlyKeyError(error, input.environment) };
  }

  const [existing] = await db
    .select({ webhookKey: tenantPaymentCredentials.webhookKey })
    .from(tenantPaymentCredentials)
    .where(eq(tenantPaymentCredentials.tenantId, tenantId))
    .limit(1);
  const webhookKey = existing?.webhookKey ?? b64url(randomBytes(24));
  const url = webhookUrl(appUrl(), webhookKey);

  const registered = await registerWebhook({ account, url, alertEmail: input.alertEmail });
  const sealed = await encryptSecret(encKey, input.apiKey);
  const values = {
    environment: input.environment,
    apiKeyEncrypted: sealed,
    apiKeyLast4: last4(input.apiKey),
    webhookKey,
    webhookTokenHash: sha256Hex(registered.token),
    webhookStatus: registered.ok ? "REGISTERED" : "FAILED",
    webhookError: registered.ok ? null : registered.reason.slice(0, 300),
    verifiedAt: new Date(),
  };
  await db
    .insert(tenantPaymentCredentials)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: tenantPaymentCredentials.tenantId, set: { ...values, updatedAt: new Date() } });

  /* Os cadastros de cliente ("cus_...") pertencem à conta antiga: na conta nova são recriados no 1º pagamento. */
  await db.update(customers).set({ asaasCustomerId: null }).where(eq(customers.tenantId, tenantId));

  if (registered.ok) return { ok: true, webhook: "REGISTERED" };
  return { ok: true, webhook: "MANUAL_NEEDED", manual: { url, token: registered.token }, reason: registered.reason };
}

/** Nova tentativa de registrar o webhook (gera um token novo; a chave já salva é reaproveitada). */
export async function retryWebhookRegistration(tenantId: string, alertEmail: string): Promise<ConnectResult> {
  const encKey = paymentsEncryptionKey();
  if (!encKey) return { ok: false, error: "O sistema ainda não tem a chave de proteção configurada. Fale com o suporte." };

  const [row] = await db.select().from(tenantPaymentCredentials).where(eq(tenantPaymentCredentials.tenantId, tenantId)).limit(1);
  if (!row) return { ok: false, error: "Conecte a sua conta do Asaas primeiro." };

  const environment: AsaasEnvironment = row.environment === "SANDBOX" ? "SANDBOX" : "PRODUCTION";
  const account: AsaasAccount = { baseUrl: ASAAS_API_URL[environment], apiKey: await decryptSecret(encKey, row.apiKeyEncrypted) };
  const url = webhookUrl(appUrl(), row.webhookKey);

  const registered = await registerWebhook({ account, url, alertEmail });
  await db
    .update(tenantPaymentCredentials)
    .set({
      webhookTokenHash: sha256Hex(registered.token),
      webhookStatus: registered.ok ? "REGISTERED" : "FAILED",
      webhookError: registered.ok ? null : registered.reason.slice(0, 300),
    })
    .where(eq(tenantPaymentCredentials.tenantId, tenantId));

  if (registered.ok) return { ok: true, webhook: "REGISTERED" };
  return { ok: true, webhook: "MANUAL_NEEDED", manual: { url, token: registered.token }, reason: registered.reason };
}

/** O dono cadastrou o webhook à mão no Asaas, com o endereço e o token mostrados. */
export async function confirmManualWebhook(tenantId: string): Promise<boolean> {
  const updated = await db
    .update(tenantPaymentCredentials)
    .set({ webhookStatus: "MANUAL", webhookError: null })
    .where(and(eq(tenantPaymentCredentials.tenantId, tenantId), eq(tenantPaymentCredentials.webhookStatus, "FAILED")))
    .returning({ tenantId: tenantPaymentCredentials.tenantId });
  return updated.length > 0;
}
