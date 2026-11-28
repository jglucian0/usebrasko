import { and, eq, count } from "drizzle-orm";

import { describeConnection, isPublicHttpsUrl, type ConnectionView } from "@/core/payments/asaas-connection";
import { db } from "@/infra/db";
import { orders, payments, tenantPaymentCredentials } from "@/infra/db/schema";

import { resolveTenantAsaasAccount } from "./tenant-account";

/** O que a tela de Configurações → Pagamentos mostra. Nada aqui contém a chave nem o token. */
export type PaymentConnectionState = {
  view: ConnectionView;
  last4: string | null;
  webhookError: string | null;
  /** A loja usa a conta do ambiente (loja original do operador), sem conexão própria. */
  platformEnv: boolean;
  /** O endereço do sistema é público (https)? Sem isso o registro automático do webhook não funciona. */
  publicAddress: boolean;
};

export async function loadPaymentConnectionState(tenantId: string): Promise<PaymentConnectionState> {
  const [row] = await db
    .select({
      environment: tenantPaymentCredentials.environment,
      webhookStatus: tenantPaymentCredentials.webhookStatus,
      verifiedAt: tenantPaymentCredentials.verifiedAt,
      last4: tenantPaymentCredentials.apiKeyLast4,
      webhookError: tenantPaymentCredentials.webhookError,
    })
    .from(tenantPaymentCredentials)
    .where(eq(tenantPaymentCredentials.tenantId, tenantId))
    .limit(1);

  const platformEnv = !row && (await resolveTenantAsaasAccount(tenantId).catch(() => null))?.source === "PLATFORM_ENV";
  return {
    view: describeConnection(row ?? null),
    last4: row?.last4 ?? null,
    webhookError: row?.webhookError ?? null,
    platformEnv: Boolean(platformEnv),
    publicAddress: isPublicHttpsUrl(process.env.NEXT_PUBLIC_APP_URL ?? ""),
  };
}

/** Quantos pagamentos online ainda aguardam o cliente? Desconectar com pagamento em aberto deixaria pedido sem baixa. */
export async function countPendingOnlinePayments(tenantId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(eq(orders.tenantId, tenantId), eq(payments.status, "PENDING"), eq(orders.status, "AWAITING_PAYMENT")));
  return row?.total ?? 0;
}

/** Remove a conexão da loja (a chave cifrada e o webhook deixam de existir aqui). */
export async function removeAsaasConnection(tenantId: string): Promise<void> {
  await db.delete(tenantPaymentCredentials).where(eq(tenantPaymentCredentials.tenantId, tenantId));
}
