import { z } from "zod";

import type { AdminRole } from "@/core/schemas/common";

/**
 * Perfil do usuário logado no painel. Regra PURA (sem banco nem Next): validações, telefone, rótulo do cargo e a
 * prova de que uma foto é do próprio usuário.
 */

/* ------------------------------ Cargo ------------------------------ */

/** O sistema só tem dois papéis: o dono e a operação (cozinha/atendimento). */
export function roleLabel(role: AdminRole): string {
  return role === "OWNER" ? "Proprietário" : "Operador";
}

/* ----------------------------- Telefone ---------------------------- */

/** Só dígitos, com DDD (10 ou 11). Aceita +55 e formatação; devolve nulo se não for um telefone brasileiro válido. */
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? "").replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) digits = digits.slice(2);
  if (!/^[1-9][1-9]\d{8,9}$/.test(digits)) return null;
  // Celular (11 dígitos) começa com 9 depois do DDD.
  if (digits.length === 11 && digits[2] !== "9") return null;
  return digits;
}

/** Máscara de digitação: "(44) 99999-9999" / "(44) 3333-4444". Aceita número parcial. */
export function formatPhoneBr(value: string | null | undefined): string {
  const d = (value ?? "").replace(/\D/g, "").slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/* ------------------------------ Schemas ---------------------------- */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome completo.").max(80, "O nome aceita até 80 caracteres."),
  /** Vazio = sem telefone. Preenchido precisa ser um telefone brasileiro com DDD. */
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((value, ctx) => {
      if (!value) return null;
      const phone = normalizePhone(value);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Telefone inválido. Informe o DDD e o número." });
        return z.NEVER;
      }
      return phone;
    }),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha atual.").max(MAX_PASSWORD_LENGTH),
    newPassword: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `A nova senha precisa de no mínimo ${MIN_PASSWORD_LENGTH} caracteres.`)
      .max(MAX_PASSWORD_LENGTH, "A senha aceita até 100 caracteres."),
    confirmPassword: z.string().max(MAX_PASSWORD_LENGTH),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { message: "A confirmação não é igual à nova senha.", path: ["confirmPassword"] })
  .refine((v) => v.newPassword !== v.currentPassword, { message: "A nova senha precisa ser diferente da atual.", path: ["newPassword"] });
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

export const emailChangeSchema = z.object({
  newEmail: z.string().trim().toLowerCase().email("E-mail inválido.").max(160),
  currentPassword: z.string().min(1, "Informe a senha atual para confirmar.").max(MAX_PASSWORD_LENGTH),
});
export type EmailChangeInput = z.infer<typeof emailChangeSchema>;

/* ------------------------------- Foto ------------------------------ */

/** Foto de perfil: PNG, JPG ou WebP, até 2 MB (o painel reduz para 256 px antes de enviar). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

/** Chave do arquivo da foto no bucket: `<loja>/avatar/<usuário>-<instante>.<ext>`. O usuário vem da sessão, nunca do cliente. */
export function avatarKey(tenantId: string, userId: string, extension: string, now: number = Date.now()): string {
  return `${tenantId}/avatar/${userId}-${now}.${extension}`;
}

/**
 * A URL é de uma foto DESTE usuário nesta loja? (nome do arquivo começa com o id dele). É a prova usada antes de gravar
 * a URL no perfil e antes de apagar o arquivo antigo: ninguém consegue apontar para (ou apagar) a foto de outra pessoa.
 */
export function avatarOwnedBy(url: string | null | undefined, tenantId: string, userId: string): boolean {
  if (!url) return false;
  try {
    const path = decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
    return path.startsWith(`${tenantId}/avatar/${userId}-`) && !path.includes("..");
  } catch {
    return false;
  }
}

/** Chave do objeto no bucket a partir da URL pública, só se a foto é deste usuário (para apagar o arquivo antigo). */
export function ownedAvatarKey(url: string | null | undefined, tenantId: string, userId: string): string | null {
  if (!avatarOwnedBy(url, tenantId, userId)) return null;
  return decodeURIComponent(new URL(url as string).pathname.replace(/^\/+/, ""));
}
