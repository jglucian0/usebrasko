import { and, eq, ne } from "drizzle-orm";

import { channelSource, storefrontBaseUrl, validateChannelInput, type ChannelInput } from "@/core/whatsapp/channel";
import { db } from "@/infra/db";
import { tenantDomains, tenants, tenantWhatsappChannels } from "@/infra/db/schema";
import { decryptSecret, encryptSecret } from "@/infra/security/secret-box";

import {
  getWhatsAppChannelScope,
  runWithWhatsAppChannel,
  WhatsAppNotConfiguredError,
  type WhatsAppCredentials,
} from "./channel-scope";
import { defaultTenantSlug, isDefaultTenantSlug } from "@/core/tenant/default-tenant";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";
import { parseHostConfig } from "@/core/tenant/host";

const GRAPH = "https://graph.facebook.com/v21.0";

/** Chave de cifra do token do WhatsApp da loja. Reaproveita a das credenciais de pagamento/fiscal quando não há uma própria. */
export function whatsappEncryptionKey(): string | undefined {
  return process.env.WHATSAPP_ENCRYPTION_KEY || process.env.PAYMENTS_ENCRYPTION_KEY || process.env.FISCAL_ENCRYPTION_KEY || undefined;
}

function requireKey(): string {
  const key = whatsappEncryptionKey();
  if (!key) throw new Error("WHATSAPP_ENCRYPTION_KEY (ou PAYMENTS_ENCRYPTION_KEY / FISCAL_ENCRYPTION_KEY) não configurada.");
  return key;
}

/** Endereço público da loja para os links da atendente (nulo = o do ambiente). Nunca lança: sem endereço, cai no do ambiente. */
export async function tenantBaseUrl(tenantId: string): Promise<string | undefined> {
  try {
    const [tenant] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) return undefined;
    const [domain] = await db
      .select({ host: tenantDomains.host })
      .from(tenantDomains)
      .where(and(eq(tenantDomains.tenantId, tenantId), eq(tenantDomains.kind, "STOREFRONT"), eq(tenantDomains.isPrimary, true)))
      .limit(1);
    return (
      storefrontBaseUrl({
        slug: tenant.slug,
        host: domain?.host ?? null,
        flagship: isPassportBrand(tenant.slug),
        envUrl: process.env.NEXT_PUBLIC_APP_URL,
        config: parseHostConfig(process.env),
      }) ?? undefined
    );
  } catch {
    return undefined;
  }
}

/**
 * Como `tenantBaseUrl`, para quando um link VAI SER ENVIADO: sem o endereço da própria loja a operação falha (a Meta
 * reentrega, o cron tenta de novo). Seguir sem ele faria o link cair no endereço da loja padrão.
 */
export async function requireTenantBaseUrl(tenantId: string): Promise<string> {
  const baseUrl = await tenantBaseUrl(tenantId);
  if (!baseUrl) throw new Error(`Endereço público da loja ${tenantId} indisponível (confira PLATFORM_BASE_DOMAIN e os domínios dela).`);
  return baseUrl;
}

/** Credenciais do número de uma loja a partir do `phone_number_id` que a Meta manda no webhook. Nulo = número desconhecido. */
export async function findChannelByNumber(phoneNumberId: string): Promise<(WhatsAppCredentials & { tenantId: string }) | null> {
  const [row] = await db
    .select({
      tenantId: tenantWhatsappChannels.tenantId,
      phoneNumberId: tenantWhatsappChannels.phoneNumberId,
      token: tenantWhatsappChannels.accessTokenEncrypted,
    })
    .from(tenantWhatsappChannels)
    .where(and(eq(tenantWhatsappChannels.phoneNumberId, phoneNumberId), eq(tenantWhatsappChannels.status, "ACTIVE")))
    .limit(1);
  if (!row) return null;
  const baseUrl = await requireTenantBaseUrl(row.tenantId);
  return { tenantId: row.tenantId, phoneNumberId: row.phoneNumberId, accessToken: await decryptSecret(requireKey(), row.token), baseUrl };
}

async function isPlatformTenant(tenantId: string): Promise<boolean> {
  const [row] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return isDefaultTenantSlug(row?.slug);
}

export type ResolvedChannel =
  | { source: "TENANT"; credentials: WhatsAppCredentials }
  | { source: "PLATFORM_ENV" }
  | { source: "NONE" };

/** De qual número a loja envia. Nunca devolve o número do operador para outra loja. */
export async function resolveTenantChannel(tenantId: string): Promise<ResolvedChannel> {
  const [row] = await db
    .select({
      phoneNumberId: tenantWhatsappChannels.phoneNumberId,
      token: tenantWhatsappChannels.accessTokenEncrypted,
      status: tenantWhatsappChannels.status,
    })
    .from(tenantWhatsappChannels)
    .where(eq(tenantWhatsappChannels.tenantId, tenantId))
    .limit(1);

  const hasActiveChannel = row?.status === "ACTIVE";
  const envConfigured = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN);
  const source = channelSource({
    hasActiveChannel,
    envConfigured,
    // Só consulta o slug quando ele decide algo.
    isPlatformTenant: !hasActiveChannel && envConfigured ? await isPlatformTenant(tenantId) : false,
  });
  if (source === "PLATFORM_ENV") return { source };
  if (source === "NONE" || !row) return { source: "NONE" };
  const baseUrl = await requireTenantBaseUrl(tenantId);
  return {
    source: "TENANT",
    credentials: { tenantId, phoneNumberId: row.phoneNumberId, accessToken: await decryptSecret(requireKey(), row.token), baseUrl },
  };
}

/**
 * Executa `fn` com o WhatsApp apontando para o número da loja. Dentro de um escopo já aberto, só repassa. Loja sem número
 * recebe `WhatsAppNotConfiguredError` (nunca cai no número do operador).
 */
export async function runInTenantWhatsAppChannel<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
  if (getWhatsAppChannelScope()) return fn();
  const resolved = await resolveTenantChannel(tenantId);
  if (resolved.source === "TENANT") return runWithWhatsAppChannel(resolved.credentials, fn);
  if (resolved.source === "PLATFORM_ENV") {
    const baseUrl = await requireTenantBaseUrl(tenantId);
    return runWithWhatsAppChannel({ ...envCredentials(tenantId), baseUrl }, fn);
  }
  throw new WhatsAppNotConfiguredError();
}

/** Credenciais do ambiente (loja original). Só chamar depois de `resolveTenantChannel` confirmar PLATFORM_ENV. */
function envCredentials(tenantId?: string): WhatsAppCredentials {
  return {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
    ...(tenantId ? { tenantId } : {}),
  };
}

/** A loja tem número de WhatsApp utilizável agora? Nunca lança. */
export async function hasWhatsAppChannel(tenantId: string): Promise<boolean> {
  try {
    return (await resolveTenantChannel(tenantId)).source !== "NONE";
  } catch {
    return false;
  }
}

/** Inscreve o app na conta do WhatsApp Business: sem isso a Meta não manda as mensagens do número ao nosso webhook. */
export async function subscribeAppToWaba(wabaId: string, accessToken: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${GRAPH}/${wabaId}/subscribed_apps`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    const body = (await res.text().catch(() => "")).replaceAll(accessToken, "<redacted>").slice(0, 300);
    return { ok: false, error: `Meta ${res.status}: ${body}` };
  } catch (error) {
    return { ok: false, error: (error as Error).name };
  }
}

/** Confere o token lendo o próprio número (GET /{phone_number_id}); devolve o número como o cliente vê. */
export async function verifyChannelToken(
  phoneNumberId: string,
  accessToken: string,
): Promise<{ ok: true; displayPhone: string | null } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${GRAPH}/${phoneNumberId}?fields=display_phone_number`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, error: "A Meta recusou o token ou o ID do número. Confira os dois e as permissões do usuário do sistema." };
    const data = (await res.json()) as { display_phone_number?: string };
    return { ok: true, displayPhone: data.display_phone_number ?? null };
  } catch {
    return { ok: false, error: "Não foi possível falar com a Meta agora. Tente de novo." };
  }
}

/** Conecta (ou troca) o número da loja: confere o token, grava cifrado e inscreve o app na conta. */
export async function connectTenantChannel(
  tenantId: string,
  raw: { phoneNumberId?: string; wabaId?: string; accessToken?: string },
): Promise<{ ok: true; displayPhone: string | null; subscribed: boolean; subscribeError: string | null } | { ok: false; error: string }> {
  const parsed = validateChannelInput(raw);
  if (!parsed.ok) return parsed;
  const input: ChannelInput = parsed.value;

  const [taken] = await db
    .select({ tenantId: tenantWhatsappChannels.tenantId })
    .from(tenantWhatsappChannels)
    .where(and(eq(tenantWhatsappChannels.phoneNumberId, input.phoneNumberId), ne(tenantWhatsappChannels.tenantId, tenantId)))
    .limit(1);
  if (taken) return { ok: false, error: "Este número já está conectado a outra loja." };

  const verified = await verifyChannelToken(input.phoneNumberId, input.accessToken);
  if (!verified.ok) return verified;

  const subscribe = await subscribeAppToWaba(input.wabaId, input.accessToken);
  const sealed = await encryptSecret(requireKey(), input.accessToken);
  const values = {
    phoneNumberId: input.phoneNumberId,
    wabaId: input.wabaId,
    accessTokenEncrypted: sealed,
    accessTokenLast4: input.accessToken.slice(-4),
    displayPhone: verified.displayPhone,
    status: "ACTIVE",
    subscribedAt: subscribe.ok ? new Date() : null,
    subscribeError: subscribe.ok ? null : subscribe.error,
  };
  await db
    .insert(tenantWhatsappChannels)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: tenantWhatsappChannels.tenantId, set: values });

  return { ok: true, displayPhone: verified.displayPhone, subscribed: subscribe.ok, subscribeError: subscribe.ok ? null : subscribe.error };
}
