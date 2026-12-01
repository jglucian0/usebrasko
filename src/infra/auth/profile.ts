import bcrypt from "bcryptjs";
import { and, eq, ne, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import { adminUsers } from "@/infra/db/schema";

/**
 * Perfil do usuário logado no painel. TODAS as funções recebem `tenantId` e `userId` e só mexem nessa linha: quem chama
 * (as Server Actions) obtém os dois da SESSÃO autenticada no servidor, nunca do corpo da requisição.
 */
export type ProfileRow = { id: string; name: string; email: string; phone: string | null; avatarUrl: string | null; role: "OWNER" | "KITCHEN" };

export async function loadMyProfile(tenantId: string, userId: string): Promise<ProfileRow | null> {
  const [row] = await db
    .select({ id: adminUsers.id, name: adminUsers.name, email: adminUsers.email, phone: adminUsers.phone, avatarUrl: adminUsers.avatarUrl, role: adminUsers.role })
    .from(adminUsers)
    .where(and(eq(adminUsers.id, userId), eq(adminUsers.tenantId, tenantId), eq(adminUsers.isActive, true)))
    .limit(1);
  return row ?? null;
}

const mine = (tenantId: string, userId: string) => and(eq(adminUsers.id, userId), eq(adminUsers.tenantId, tenantId));

export async function updateMyProfile(tenantId: string, userId: string, data: { name: string; phone: string | null }): Promise<boolean> {
  const updated = await db.update(adminUsers).set({ name: data.name, phone: data.phone }).where(mine(tenantId, userId)).returning({ id: adminUsers.id });
  return updated.length > 0;
}

/** Grava a nova foto (ou nulo) e devolve a URL antiga, para o chamador apagar o arquivo. */
export async function setMyAvatar(tenantId: string, userId: string, url: string | null): Promise<{ ok: boolean; previous: string | null }> {
  const [before] = await db.select({ avatarUrl: adminUsers.avatarUrl }).from(adminUsers).where(mine(tenantId, userId)).limit(1);
  if (!before) return { ok: false, previous: null };
  await db.update(adminUsers).set({ avatarUrl: url }).where(mine(tenantId, userId));
  return { ok: true, previous: before.avatarUrl };
}

export type PasswordOutcome = { ok: true; tokenVersion: number } | { ok: false; error: string; field?: string };

// Hash descartável: compara mesmo sem usuário, para o tempo de resposta não revelar nada.
const DUMMY_HASH = bcrypt.hashSync("brasko-dummy-password", 10);

async function passwordMatches(tenantId: string, userId: string, password: string): Promise<boolean> {
  const [row] = await db.select({ hash: adminUsers.passwordHash }).from(adminUsers).where(mine(tenantId, userId)).limit(1);
  return bcrypt.compare(password, row?.hash ?? DUMMY_HASH);
}

/** Troca a senha conferindo a atual. Incrementa a versão da sessão: os outros aparelhos caem (o atual é reemitido). */
export async function changeMyPassword(tenantId: string, userId: string, currentPassword: string, newPassword: string): Promise<PasswordOutcome> {
  if (!(await passwordMatches(tenantId, userId, currentPassword))) return { ok: false, error: "A senha atual está incorreta.", field: "currentPassword" };
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const [row] = await db
    .update(adminUsers)
    .set({ passwordHash, tokenVersion: sql`${adminUsers.tokenVersion} + 1` })
    .where(mine(tenantId, userId))
    .returning({ tokenVersion: adminUsers.tokenVersion });
  return row ? { ok: true, tokenVersion: row.tokenVersion } : { ok: false, error: "Usuário não encontrado." };
}

/** Troca o e-mail de acesso: exige a senha atual e e-mail único no sistema (sem diferenciar maiúsculas). */
export async function changeMyEmail(
  tenantId: string,
  userId: string,
  currentPassword: string,
  newEmail: string,
): Promise<{ ok: true } | { ok: false; error: string; field?: string }> {
  if (!(await passwordMatches(tenantId, userId, currentPassword))) return { ok: false, error: "A senha atual está incorreta.", field: "currentPassword" };
  const [taken] = await db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(and(sql`lower(${adminUsers.email}) = ${newEmail.toLowerCase()}`, ne(adminUsers.id, userId)))
    .limit(1);
  if (taken) return { ok: false, error: "Este e-mail já está em uso por outro usuário.", field: "newEmail" };
  const updated = await db.update(adminUsers).set({ email: newEmail.toLowerCase() }).where(mine(tenantId, userId)).returning({ id: adminUsers.id });
  return updated.length > 0 ? { ok: true } : { ok: false, error: "Usuário não encontrado." };
}
