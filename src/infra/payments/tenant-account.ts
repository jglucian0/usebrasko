import { eq } from "drizzle-orm";

import { ASAAS_API_URL, credentialSource, describeConnection, type AsaasEnvironment } from "@/core/payments/asaas-connection";
import { db } from "@/infra/db";
import { tenantPaymentCredentials, tenants } from "@/infra/db/schema";
import { decryptSecret } from "@/infra/security/secret-box";

import { AsaasNotConfiguredError, hasAsaasAccountScope, runWithAsaasAccount, type AsaasAccount } from "./account-scope";
import { isDefaultTenantSlug } from "@/core/tenant/default-tenant";

/** Chave de cifra das credenciais de pagamento. Reaproveita a do emissor fiscal quando não há uma própria. */
export function paymentsEncryptionKey(): string | undefined {
  return process.env.PAYMENTS_ENCRYPTION_KEY || process.env.FISCAL_ENCRYPTION_KEY || undefined;
}

/** A conta do ambiente (`ASAAS_API_KEY`) é da loja original do operador; outra loja nunca a usa. */
async function isPlatformTenant(tenantId: string): Promise<boolean> {
  const [row] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return isDefaultTenantSlug(row?.slug);
}

export type ResolvedAccount =
  | { source: "TENANT"; account: AsaasAccount; environment: AsaasEnvironment }
  | { source: "PLATFORM_ENV" }
  | { source: "NONE"; reason: "NOT_CONNECTED" | "INCOMPLETE" };

/** Decide de qual conta Asaas a loja recebe. Nunca devolve a conta do operador para outra loja. */
export async function resolveTenantAsaasAccount(tenantId: string): Promise<ResolvedAccount> {
  const [row] = await db
    .select({
      environment: tenantPaymentCredentials.environment,
      apiKeyEncrypted: tenantPaymentCredentials.apiKeyEncrypted,
      webhookStatus: tenantPaymentCredentials.webhookStatus,
      verifiedAt: tenantPaymentCredentials.verifiedAt,
    })
    .from(tenantPaymentCredentials)
    .where(eq(tenantPaymentCredentials.tenantId, tenantId))
    .limit(1);

  const envConfigured = Boolean(process.env.ASAAS_API_URL && process.env.ASAAS_API_KEY);
  const source = credentialSource({
    hasTenantCredentials: Boolean(row),
    envConfigured,
    // Só consulta o slug quando ele decide algo.
    isPlatformTenant: !row && envConfigured ? await isPlatformTenant(tenantId) : false,
  });

  if (source === "PLATFORM_ENV") return { source };
  if (source === "NONE" || !row) return { source: "NONE", reason: "NOT_CONNECTED" };

  /* Conexão incompleta (chave não verificada ou webhook sem registrar): cobrar agora deixaria o pedido sem baixa. */
  if (!describeConnection(row).ready) return { source: "NONE", reason: "INCOMPLETE" };

  const key = paymentsEncryptionKey();
  if (!key) throw new Error("PAYMENTS_ENCRYPTION_KEY (ou FISCAL_ENCRYPTION_KEY) não configurada.");
  const environment: AsaasEnvironment = row.environment === "SANDBOX" ? "SANDBOX" : "PRODUCTION";
  const apiKey = await decryptSecret(key, row.apiKeyEncrypted);
  return { source: "TENANT", account: { baseUrl: ASAAS_API_URL[environment], apiKey }, environment };
}

/**
 * Executa `fn` com o Asaas apontando para a conta da loja. Dentro de um escopo já aberto, só repassa. Loja sem conta
 * utilizável recebe `AsaasNotConfiguredError` (nunca cai na conta do operador).
 */
export async function runInTenantAsaasAccount<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
  if (hasAsaasAccountScope()) return fn();
  const resolved = await resolveTenantAsaasAccount(tenantId);
  if (resolved.source === "TENANT") return runWithAsaasAccount(resolved.account, fn);
  if (resolved.source === "PLATFORM_ENV") return fn();
  throw new AsaasNotConfiguredError(
    resolved.reason === "INCOMPLETE"
      ? "A conexão do pagamento online desta loja está incompleta. Use outra forma de pagamento por enquanto."
      : "Esta loja ainda não aceita pagamento online.",
  );
}

/** A loja consegue cobrar online agora? (checkout e tela de config). Nunca lança. */
export async function isOnlinePaymentAvailable(tenantId: string): Promise<boolean> {
  try {
    const resolved = await resolveTenantAsaasAccount(tenantId);
    return resolved.source === "TENANT" || resolved.source === "PLATFORM_ENV";
  } catch {
    return false;
  }
}
