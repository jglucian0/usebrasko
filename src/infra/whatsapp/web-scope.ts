import { getTenantRef } from "@/infra/tenant/resolve";

import { resolveTenantChannel, tenantBaseUrl } from "./channel";
import { getWhatsAppChannelScope, runWithWhatsAppChannel } from "./channel-scope";
import { verifyWhatsAppToken } from "./session-token";
import { runWithTenantScope } from "./tenant-scope";

/** Loja de um link do WhatsApp aberto no navegador: a assinada no token; links antigos (sem ela) usam o endereço. */
async function tenantIdFor(token: string): Promise<string | null> {
  const claims = verifyWhatsAppToken(token);
  if (!claims) return null;
  if (claims.tenantId) return claims.tenantId;
  return (await getTenantRef())?.id ?? null;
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
  const baseUrl = await tenantBaseUrl(tenantId);
  return runWithTenantScope({ tenantId, ...(baseUrl ? { baseUrl } : {}) }, fn);
}
