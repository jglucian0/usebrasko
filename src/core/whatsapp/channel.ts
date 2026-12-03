/** Regra pura de qual número de WhatsApp uma loja usa e de qual endereço vão os links dela (sem banco nem Next). */
import { classifyHost, type HostConfig } from "../tenant/host";
import { PASSPORT_CANONICAL_URL } from "../themes/passport-travel/identity";

export type ChannelSource = "TENANT" | "PLATFORM_ENV" | "NONE";

/**
 * Número próprio ativo > número do ambiente SÓ para a loja original (a Passaporte) > nada.
 * Outra loja nunca usa o número do operador: sem canal conectado, nada é enviado por ela.
 */
export function channelSource(input: {
  hasActiveChannel: boolean;
  envConfigured: boolean;
  isPlatformTenant: boolean;
}): ChannelSource {
  if (input.hasActiveChannel) return "TENANT";
  if (input.envConfigured && input.isPlatformTenant) return "PLATFORM_ENV";
  return "NONE";
}

/** Só dígitos, 8 a 20 (os IDs da Meta são numéricos longos). Texto vazio ou com letras é recusado. */
export function normalizeMetaId(value: string | null | undefined): string | null {
  const digits = (value ?? "").trim();
  return /^\d{8,20}$/.test(digits) ? digits : null;
}

export type ChannelInput = { phoneNumberId: string; wabaId: string; accessToken: string };

/** Confere os três dados que o dono pega na Meta. Devolve os valores limpos ou o motivo em português. */
export function validateChannelInput(raw: {
  phoneNumberId?: string;
  wabaId?: string;
  accessToken?: string;
}): { ok: true; value: ChannelInput } | { ok: false; error: string } {
  const phoneNumberId = normalizeMetaId(raw.phoneNumberId);
  if (!phoneNumberId) return { ok: false, error: "O ID do número deve ter só dígitos." };
  const wabaId = normalizeMetaId(raw.wabaId);
  if (!wabaId) return { ok: false, error: "O ID da conta do WhatsApp Business deve ter só dígitos." };
  const accessToken = (raw.accessToken ?? "").trim();
  if (accessToken.length < 20 || /\s/.test(accessToken)) {
    return { ok: false, error: "O token parece incompleto. Cole o token inteiro, sem espaços." };
  }
  return { ok: true, value: { phoneNumberId, wabaId, accessToken } };
}

/** Quais números o webhook aceita para o bot: o do ambiente (loja original) e os canais ativos das lojas. */
export function isKnownBotNumber(phoneNumberId: string | undefined, envNumberId: string | undefined, channelIds: ReadonlySet<string>): boolean {
  if (!phoneNumberId) return true; // sem metadado = comportamento antigo
  if (channelIds.has(phoneNumberId)) return true;
  return !envNumberId || phoneNumberId === envNumberId;
}

/** O endereço configurado serve cardápio? O painel e a raiz da plataforma não têm loja: um link para lá não abre. */
export function isStorefrontUrl(value: string | null | undefined, config: HostConfig): value is string {
  const text = value?.trim();
  if (!text) return false;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const kind = classifyHost(url.hostname, config).kind;
    return kind !== "PANEL" && kind !== "PLATFORM_ROOT" && kind !== "UNKNOWN";
  } catch {
    return false;
  }
}

const trimSlash = (value: string) => value.trim().replace(/\/+$/, "");

/** Endereço da loja de marca própria: o do ambiente, se servir cardápio; senão o domínio cadastrado; senão o histórico. */
export function flagshipBaseUrl(input: { envUrl: string | null | undefined; host: string | null; config: HostConfig }): string {
  if (isStorefrontUrl(input.envUrl, input.config)) return trimSlash(input.envUrl);
  const host = input.host?.trim();
  return host ? `https://${host}` : PASSPORT_CANONICAL_URL;
}

/**
 * Endereço público da loja para os links que a atendente envia (Cardápio Rápido, pagamento, carrinho). Domínio próprio
 * (principal) > `{slug}.{domínio da plataforma}`; a de marca própria segue `flagshipBaseUrl`. NUNCA o painel.
 */
export function storefrontBaseUrl(input: { slug: string; host: string | null; flagship: boolean; envUrl: string | null | undefined; config: HostConfig }): string | null {
  if (input.flagship) return flagshipBaseUrl(input);
  const host = input.host?.trim();
  if (host) return `https://${host}`;
  const base = input.config.baseDomain?.trim();
  return base ? `https://${input.slug}.${base}` : null;
}
