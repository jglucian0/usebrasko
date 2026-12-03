import { getTenantRef } from "@/infra/tenant/resolve";

import { requireTenantBaseUrl, resolveTenantChannel, tenantBaseUrl } from "./channel";
import { getWhatsAppChannelScope, runWithWhatsAppChannel } from "./channel-scope";
import { verifyWhatsAppToken } from "./session-token";
import { getTenantId } from "./shared";
import { runWithTenantScope } from "./tenant-scope";

/** Loja de um link do WhatsApp aberto no navegador: a assinada no token; links antigos (sem ela) usam o endereço. */
async function tenantIdFor(token: string): Promise<string | null> {
  const claims = verifyWhatsAppToken(token);
  if (!claims) return null;
  if (claims.tenantId) return claims.tenantId;
  return (await getTenantRef())?.id ?? null;
}

/**
 * O número do ambiente é o da loja padrão: abre o escopo dela (loja nos tokens assinados e endereço público nos links).
 * Se a leitura falhar, segue sem escopo (`getTenantId` e `appUrl` já caem na loja padrão).
 */
export async function runInDefaultStore<T>(fn: () => Promise<T>): Promise<T> {
  let scope: { tenantId: string; baseUrl?: string } | null = null;
  try {
    const tenantId = await getTenantId();
    if (tenantId) {
      const baseUrl = await tenantBaseUrl(tenantId);
      scope = { tenantId, ...(baseUrl ? { baseUrl } : {}) };
    }
  } catch {
    scope = null;
  }
  return scope ? runWithTenantScope(scope, fn) : fn();
}

/** Loja dona de um link assinado (links antigos, sem a loja no token, são do número do ambiente: a loja padrão). */
export async function linkTokenTenantId(token: string): Promise<string | null> {
  const claims = verifyWhatsAppToken(token);
  if (!claims) return null;
  return claims.tenantId ?? (await getTenantId());
}

/**
 * Executa o fluxo web de um link assinado (Cardápio Rápido, cupom, cadastro) DENTRO da loja do link: tenant, endereço
 * dos links e número de envio são os dela. Token inválido ou leitura indisponível: segue sem escopo (a própria função
 * recusa o token).
 */
export async function runForLinkToken<T>(token: unknown, fn: () => Promise<T>): Promise<T> {
  if (getWhatsAppChannelScope() || typeof token !== "string" || !token) return fn();
  let tenantId: string | null = null;
  try {
    tenantId = await tenantIdFor(token);
  } catch {
    tenantId = null;
  }
  if (!tenantId) return fn();
  const channel = await resolveTenantChannel(tenantId).catch(() => null);
  if (channel?.source === "TENANT") return runWithWhatsAppChannel(channel.credentials, fn);
  const baseUrl = await requireTenantBaseUrl(tenantId);
  return runWithTenantScope({ tenantId, baseUrl }, fn);
}
