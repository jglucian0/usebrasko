import { z } from "zod";

/**
 * Identidade da assistente do painel (onboarding, guias e ajuda). O padrão do sistema é "Malu"; cada loja pode
 * trocar o nome (ex.: "Bia" na Passaporte Burguer). Regra pura: nada de banco aqui.
 */
export const DEFAULT_ASSISTANT_NAME = "Malu";
export const DEFAULT_ASSISTANT_AVATAR = "/assistant/malu-avatar.webp";
export const ASSISTANT_NAME_MAX = 30;

export type AssistantIdentity = { name: string; avatarUrl: string };

/** Valor guardado em `store_settings.assistant` (parcial: o que faltar cai no padrão). */
export type StoredAssistant = { name?: string | null; avatarUrl?: string | null };

export const assistantInputSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome com ao menos 2 letras.").max(ASSISTANT_NAME_MAX, `Máximo de ${ASSISTANT_NAME_MAX} letras.`),
});

/** Avatar só pode ser caminho do próprio site ou URL https; qualquer outra coisa (javascript:, data:) cai no padrão. */
export function isSafeAvatarUrl(value: string): boolean {
  if (/^\/(?!\/)[^\s]*$/.test(value)) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** Nome e avatar efetivos da loja, com fallback para a Malu. Aceita nulo/lixo vindo do banco. */
export function resolveAssistant(raw: unknown): AssistantIdentity {
  const stored = raw && typeof raw === "object" ? (raw as StoredAssistant) : {};
  const name = typeof stored.name === "string" ? stored.name.trim().slice(0, ASSISTANT_NAME_MAX) : "";
  const avatar = typeof stored.avatarUrl === "string" ? stored.avatarUrl.trim() : "";
  return {
    name: name.length >= 2 ? name : DEFAULT_ASSISTANT_NAME,
    avatarUrl: avatar && isSafeAvatarUrl(avatar) ? avatar : DEFAULT_ASSISTANT_AVATAR,
  };
}
