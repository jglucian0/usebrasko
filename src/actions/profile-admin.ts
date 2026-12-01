"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { imageBelongsToTenant, isOwnImageUrl } from "@/core/admin/avatar";
import { avatarOwnedBy, emailChangeSchema, ownedAvatarKey, passwordChangeSchema, profileSchema } from "@/core/admin/profile";
import { getActiveAdminSession, invalidateAdminActiveCache } from "@/infra/auth/active-session";
import { changeMyEmail as changeEmailInDb, changeMyPassword as changePasswordInDb, setMyAvatar, updateMyProfile } from "@/infra/auth/profile";
import { setAdminSessionCookie } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { checkRateLimit } from "@/infra/security/rate-limit";
import { deleteMediaObject } from "@/infra/storage/r2";
import { verifyMediaImage } from "@/infra/storage/verify-image";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";

/*
 * Perfil do usuário logado e logo da loja. Arquivo próprio: admin.ts já é grande demais para o compilador.
 * REGRA DE SEGURANÇA: quem é o usuário vem SEMPRE da sessão autenticada no servidor. Nenhuma ação lê userId, tenantId
 * ou cargo do corpo da requisição (o que vier a mais é ignorado), então ninguém edita o perfil de outra pessoa (IDOR).
 */

const SESSION_EXPIRED = "Sessão expirada. Faça login novamente.";
const imageSchema = z.object({ url: z.string().trim().url().max(500).nullable() });

/** Só aceita imagem enviada pelo próprio painel (armazenamento da plataforma, pasta desta loja). */
function checkLogo(url: string | null, tenantId: string): string | null {
  if (url === null) return null;
  if (!isOwnImageUrl(url, process.env.R2_PUBLIC_URL, process.env.MEDIA_EXTRA_HOSTS) || !imageBelongsToTenant(url, tenantId, "logo")) {
    return "Imagem inválida. Envie a foto de novo.";
  }
  return null;
}

/* ------------------------------ Nome e telefone ------------------------------ */

export async function saveMyProfile(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  if (!(await updateMyProfile(session.tenantId, session.userId, parsed.data))) return failure("Usuário não encontrado.");
  // O menu lê o nome do token: renova o cookie para o nome novo aparecer já no próximo carregamento.
  await setAdminSessionCookie({ ...session, name: parsed.data.name });
  return success(null);
}

/* ---------------------------------- Foto ---------------------------------- */

/**
 * Troca (ou remove, com `url: null`) a foto de perfil do usuário logado. A URL precisa ser de uma foto DESTE usuário
 * (o nome do arquivo leva o id dele, definido no servidor ao assinar o upload). O arquivo antigo é apagado do R2.
 */
export async function saveMyAvatar(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { url } = parsed.data;

  if (url !== null) {
    const ownsFile = isOwnImageUrl(url, process.env.R2_PUBLIC_URL, process.env.MEDIA_EXTRA_HOSTS) && avatarOwnedBy(url, session.tenantId, session.userId);
    if (!ownsFile) return failure("Imagem inválida. Envie a foto de novo.");
    const imageCheck = await verifyMediaImage(url);
    if (!imageCheck.ok) return failure(imageCheck.error);
  }

  const result = await setMyAvatar(session.tenantId, session.userId, url);
  if (!result.ok) return failure("Usuário não encontrado.");

  // Melhor esforço: só apaga se o arquivo antigo é comprovadamente deste usuário e não é a foto que acabou de entrar.
  const oldKey = result.previous && result.previous !== url ? ownedAvatarKey(result.previous, session.tenantId, session.userId) : null;
  if (oldKey) await deleteMediaObject(oldKey);

  await setAdminSessionCookie({ ...session, avatarUrl: url });
  return success(null);
}

/* ------------------------------ Senha e e-mail ------------------------------ */

/** Tentativas de senha atual (troca de senha e de e-mail dividem o limite): barra quem tenta adivinhar com a sessão aberta. */
async function secretAttemptsAllowed(userId: string): Promise<boolean> {
  const check = await checkRateLimit({ identifier: userId, route: "admin:profile-secret", limit: 5, windowSeconds: 900 });
  return check.allowed;
}

export async function changeMyPassword(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  const parsed = passwordChangeSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  if (!(await secretAttemptsAllowed(session.userId))) return failure("Muitas tentativas. Aguarde alguns minutos e tente de novo.");

  const result = await changePasswordInDb(session.tenantId, session.userId, parsed.data.currentPassword, parsed.data.newPassword);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);

  // A versão da sessão subiu: os outros aparelhos caem e este continua com um token novo.
  invalidateAdminActiveCache(session.tenantId, session.userId);
  await setAdminSessionCookie({ ...session, tokenVersion: result.tokenVersion });
  return success(null);
}

export async function changeMyEmail(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  const parsed = emailChangeSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  if (!(await secretAttemptsAllowed(session.userId))) return failure("Muitas tentativas. Aguarde alguns minutos e tente de novo.");

  const result = await changeEmailInDb(session.tenantId, session.userId, parsed.data.currentPassword, parsed.data.newEmail);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  return success(null);
}

/* ------------------------------- Logo do painel ------------------------------ */

/**
 * Logo do PAINEL (somente OWNER): aparece só no cartão da loja do menu lateral. É separado do logo do CARDÁPIO, que se
 * troca em Configurações → Loja & horários (esta ação nunca altera o cardápio).
 */
export async function savePanelLogo(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  if (session.role !== "OWNER") return failure("Somente o proprietário pode trocar o logo do painel.");
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const problem = checkLogo(parsed.data.url, session.tenantId);
  if (problem) return failure(problem);
  if (parsed.data.url) {
    const imageCheck = await verifyMediaImage(parsed.data.url);
    if (!imageCheck.ok) return failure(imageCheck.error);
  }

  await db.update(tenants).set({ panelLogoUrl: parsed.data.url }).where(eq(tenants.id, session.tenantId));
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success(null);
}
