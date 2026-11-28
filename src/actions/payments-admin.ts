"use server";

import { z } from "zod";

import { connectInputSchema } from "@/core/payments/asaas-connection";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { confirmManualWebhook, connectAsaasAccount, retryWebhookRegistration } from "@/infra/payments/connect";
import { countPendingOnlinePayments, removeAsaasConnection } from "@/infra/payments/connection-state";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Conta Asaas da loja (somente OWNER). A chave e o token nunca voltam ao navegador depois de salvos. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");
  return fn(session);
}

/** Resposta enviada à tela. O `token` só existe quando o registro automático falhou (cadastro manual, mostrado uma vez). */
export type ConnectOutcome =
  | { webhook: "REGISTERED" }
  | { webhook: "MANUAL_NEEDED"; manual: { url: string; token: string }; reason: string };

function toOutcome(result: Awaited<ReturnType<typeof connectAsaasAccount>>): ActionResult<ConnectOutcome> {
  if (!result.ok) return failure(result.error);
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success(result.webhook === "REGISTERED" ? { webhook: "REGISTERED" } : { webhook: "MANUAL_NEEDED", manual: result.manual, reason: result.reason });
}

/** Valida a chave no Asaas, guarda cifrada e registra o webhook sozinho. */
export async function connectAsaas(input: unknown): Promise<ActionResult<ConnectOutcome>> {
  return guardOwner(async (session) => {
    const parsed = connectInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return toOutcome(await connectAsaasAccount(session.tenantId, parsed.data));
  });
}

const retrySchema = z.object({ alertEmail: connectInputSchema.shape.alertEmail });

/** Tenta de novo registrar o webhook (token novo; a chave salva é reaproveitada). */
export async function retryAsaasWebhook(input: unknown): Promise<ActionResult<ConnectOutcome>> {
  return guardOwner(async (session) => {
    const parsed = retrySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return toOutcome(await retryWebhookRegistration(session.tenantId, parsed.data.alertEmail));
  });
}

/** "Já cadastrei no Asaas": libera a cobrança com o webhook cadastrado à mão. */
export async function confirmAsaasWebhookManual(): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const done = await confirmManualWebhook(session.tenantId);
    if (!done) return failure("Não há cadastro manual pendente.");
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Desconecta a conta. Recusa com pagamentos online ainda em aberto (ficariam sem baixa). */
export async function disconnectAsaas(): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const pending = await countPendingOnlinePayments(session.tenantId);
    if (pending > 0) {
      return failure(`Há ${pending} pagamento${pending > 1 ? "s" : ""} online aguardando o cliente. Desconecte quando forem concluídos ou expirarem.`);
    }
    await removeAsaasConnection(session.tenantId);
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}
