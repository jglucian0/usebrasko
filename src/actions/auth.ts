"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { ADMIN_PASSWORD_MIN, normalizeAdminResetCode } from "@/core/auth/admin-recovery";
import { loginSchema } from "@/core/schemas/admin";
import { canLoginOnHost } from "@/core/tenant/host";
import { findAdminByEmail } from "@/infra/auth/admin-lookup";
import { confirmAdminPasswordReset, requestAdminPasswordReset } from "@/infra/auth/admin-recovery";
import { invalidateAdminActiveCache, revokeAdminSessions } from "@/infra/auth/active-session";
import { clearAdminSessionCookie, getAdminSession, setAdminSessionCookie } from "@/infra/auth/session";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { getHostTarget, getTenantRef } from "@/infra/tenant/resolve";

import { failure, fromZod, type ActionFailure } from "./result";

// Hash descartável: mantém o tempo de resposta parecido quando o e-mail não existe.
const DUMMY_HASH = bcrypt.hashSync("passaporteburguer-dummy", 10);

const INVALID_CREDENTIALS = "E-mail ou senha inválidos.";

export type LoginSuccess = { redirectTo: string };

/**
 * Compatível com `useActionState`: (estadoAnterior, formData). Em sucesso devolve o destino e o navegador faz a
 * navegação completa (redirect() dentro da action quebrava a tela logo após o login na Cloudflare).
 */
export async function loginAdmin(
  _prevState: ActionFailure | LoginSuccess | null,
  formData: FormData,
): Promise<ActionFailure | LoginSuccess | null> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return fromZod(parsed.error);

  /* Força bruta: limite por IP e por e-mail (o do e-mail protege contra ataques distribuídos). */
  const ip = getClientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "admin:login-ip", limit: 10, windowSeconds: 300, failClosed: true }),
    checkRateLimit({ identifier: parsed.data.email, route: "admin:login-email", limit: 5, windowSeconds: 900, failClosed: true }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) {
    const seconds = Math.max(byIp.allowed ? 0 : byIp.retryAfterSeconds, byEmail.allowed ? 0 : byEmail.retryAfterSeconds);
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return failure(`Muitas tentativas. Tente novamente em ${minutes} min.`);
  }

  /* Painel único (app.): a loja vem do usuário (e-mail único no sistema). Endereço de loja: só entra gente dela. */
  const target = await getHostTarget();
  const ref = target.kind === "PANEL" ? null : await getTenantRef();
  if (target.kind !== "PANEL" && !ref) return failure("Loja não encontrada.");

  const user = await findAdminByEmail(parsed.data.email);

  const passwordOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  /* Senha certa mas de outra loja: a mesma mensagem, para não confirmar a quem tenta que o e-mail existe. */
  if (!user || !passwordOk || !canLoginOnHost(target.kind, ref?.id ?? null, user.tenantId)) return failure(INVALID_CREDENTIALS);
  if (!user.isActive) return failure("Acesso desativado. Fale com o proprietário da loja.");

  await setAdminSessionCookie({
    userId: user.id,
    tenantId: user.tenantId,
    name: user.name,
    role: user.role,
    tokenVersion: user.tokenVersion,
    avatarUrl: user.avatarUrl,
  });

  return { redirectTo: "/admin" };
}

export async function logoutAdmin(): Promise<void> {
  const session = await getAdminSession();
  if (session) await revokeAdminSessions(session.tenantId, session.userId).catch(() => invalidateAdminActiveCache(session.tenantId, session.userId));
  await clearAdminSessionCookie();
  redirect("/admin/login");
}

/* ------------------------------------------------------------------ */
/* Recuperação de senha do painel (código por e-mail)                  */
/* ------------------------------------------------------------------ */

const recoverRequestSchema = z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido.") });
const recoverConfirmSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  code: z.string().transform(normalizeAdminResetCode).pipe(z.string().length(6, "Informe os 6 dígitos do código.")),
  password: z.string().min(ADMIN_PASSWORD_MIN, `A senha precisa de no mínimo ${ADMIN_PASSWORD_MIN} caracteres.`).max(200),
});

export type RecoverState = {
  step: "REQUEST" | "CONFIRM" | "DONE";
  email: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

/** Passo 1: pede o código. A resposta é a mesma exista ou não a conta (não confirma cadastros). */
export async function requestAdminReset(_prev: RecoverState, formData: FormData): Promise<RecoverState> {
  const parsed = recoverRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { step: "REQUEST", email: String(formData.get("email") ?? ""), error: "Informe um e-mail válido." };

  const ip = getClientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "admin:recover-ip", limit: 5, windowSeconds: 900, failClosed: true }),
    checkRateLimit({ identifier: parsed.data.email, route: "admin:recover-email", limit: 5, windowSeconds: 3600, failClosed: true }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) return { step: "REQUEST", email: parsed.data.email, error: "Muitas tentativas. Tente novamente mais tarde." };

  try {
    await requestAdminPasswordReset(parsed.data.email);
  } catch (error) {
    console.error("[admin-recovery] falha ao emitir código:", error);
  }
  return { step: "CONFIRM", email: parsed.data.email };
}

/** Passo 2: confere o código e grava a senha nova. */
export async function confirmAdminReset(_prev: RecoverState, formData: FormData): Promise<RecoverState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const parsed = recoverConfirmSchema.safeParse({ email, code: formData.get("code"), password: formData.get("password") });
  if (!parsed.success) return { step: "CONFIRM", email, error: "Confira os dados.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ip = getClientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "admin:recover-confirm-ip", limit: 10, windowSeconds: 900, failClosed: true }),
    checkRateLimit({ identifier: parsed.data.email, route: "admin:recover-confirm-email", limit: 10, windowSeconds: 900, failClosed: true }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) return { step: "CONFIRM", email, error: "Muitas tentativas. Tente novamente em alguns minutos." };

  let outcome: Awaited<ReturnType<typeof confirmAdminPasswordReset>>;
  try {
    outcome = await confirmAdminPasswordReset(parsed.data.email, parsed.data.code, parsed.data.password);
  } catch (error) {
    console.error("[admin-recovery] falha ao trocar a senha:", error);
    return { step: "CONFIRM", email, error: "Não foi possível trocar a senha agora. Tente de novo." };
  }
  if (outcome === "WEAK_PASSWORD") return { step: "CONFIRM", email, error: `A senha precisa de no mínimo ${ADMIN_PASSWORD_MIN} caracteres.` };
  if (outcome !== "OK") return { step: "CONFIRM", email, error: "Código inválido ou expirado." };
  return { step: "DONE", email };
}
