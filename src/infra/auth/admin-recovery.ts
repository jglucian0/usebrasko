import bcrypt from "bcryptjs";
import { desc, eq, sql } from "drizzle-orm";

import {
  ADMIN_PASSWORD_MIN,
  ADMIN_RESET_TTL_MS,
  adminResetCodeMatches,
  generateAdminResetCode,
  hashAdminResetCode,
  isAdminResetUsable,
  isInsideResetCooldown,
} from "@/core/auth/admin-recovery";
import { buildAdminRecoveryEmail } from "@/emails/admin-recovery-email";
import { db } from "@/infra/db";
import { adminPasswordResets, adminUsers } from "@/infra/db/schema";

import { revokeAdminSessions } from "./active-session";
import { findAdminByEmail } from "./admin-lookup";

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET ausente ou com menos de 32 caracteres.");
  return value;
}

/** Envia pela Resend; sem RESEND_API_KEY só loga o código fora de produção. O remetente é sempre o da Brasko. */
async function sendRecoveryEmail(to: string, name: string, code: string): Promise<void> {
  const { subject, html, text } = buildAdminRecoveryEmail({ name, code });
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") console.error("[admin-recovery] RESEND_API_KEY não configurada; e-mail não enviado.");
    else console.info(`[admin-recovery] (dev) código para ${to}: ${code}`);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM ?? "Brasko <nao-responda@usebrasko.com.br>", to: [to], subject, html, text }),
  });
  if (!response.ok) throw new Error(`Resend respondeu ${response.status}.`);
}

/**
 * Emite o código e envia por e-mail. Não revela se o e-mail existe: quem chama responde sempre igual.
 * Conta inexistente, desativada ou pedido repetido em menos de 60 s não envia nada.
 */
export async function requestAdminPasswordReset(email: string): Promise<void> {
  const user = await findAdminByEmail(email);
  if (!user || !user.isActive) return;

  const [last] = await db
    .select({ createdAt: adminPasswordResets.createdAt })
    .from(adminPasswordResets)
    .where(eq(adminPasswordResets.adminUserId, user.id))
    .orderBy(desc(adminPasswordResets.createdAt))
    .limit(1);
  if (last && isInsideResetCooldown(last.createdAt)) return;

  const code = generateAdminResetCode();
  /* Um único código ativo por usuário. */
  await db.delete(adminPasswordResets).where(eq(adminPasswordResets.adminUserId, user.id));
  await db.insert(adminPasswordResets).values({
    adminUserId: user.id,
    tokenHash: hashAdminResetCode(user.id, code, secret()),
    expiresAt: new Date(Date.now() + ADMIN_RESET_TTL_MS),
  });
  await sendRecoveryEmail(email.trim().toLowerCase(), user.name, code);
}

export type ResetOutcome = "OK" | "INVALID" | "WEAK_PASSWORD";

/** Confere o código e troca a senha. Consumo único; derruba todas as sessões abertas do usuário. */
export async function confirmAdminPasswordReset(email: string, code: string, password: string): Promise<ResetOutcome> {
  if (password.length < ADMIN_PASSWORD_MIN || password.length > 200) return "WEAK_PASSWORD";

  const user = await findAdminByEmail(email);
  if (!user || !user.isActive) return "INVALID";

  const [reset] = await db.select().from(adminPasswordResets).where(eq(adminPasswordResets.adminUserId, user.id)).limit(1);
  if (!reset) return "INVALID";
  if (!isAdminResetUsable(reset)) {
    await db.delete(adminPasswordResets).where(eq(adminPasswordResets.id, reset.id));
    return "INVALID";
  }

  if (!adminResetCodeMatches(reset.tokenHash, hashAdminResetCode(user.id, code, secret()))) {
    await db
      .update(adminPasswordResets)
      .set({ attempts: sql`${adminPasswordResets.attempts} + 1` })
      .where(eq(adminPasswordResets.id, reset.id));
    return "INVALID";
  }

  /* Consumo único: só quem apagar a linha segue (evita reuso concorrente). */
  const consumed = await db.delete(adminPasswordResets).where(eq(adminPasswordResets.id, reset.id)).returning({ id: adminPasswordResets.id });
  if (consumed.length === 0) return "INVALID";

  await db.update(adminUsers).set({ passwordHash: await bcrypt.hash(password, 10) }).where(eq(adminUsers.id, user.id));
  await revokeAdminSessions(user.tenantId, user.id);
  return "OK";
}
