"use server";

import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { loginSchema } from "@/core/schemas/admin";
import { invalidateAdminActiveCache, revokeAdminSessions } from "@/infra/auth/active-session";
import { clearAdminSessionCookie, getAdminSession, setAdminSessionCookie } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { adminUsers } from "@/infra/db/schema";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { getTenantRef } from "@/infra/tenant/resolve";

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
    checkRateLimit({ identifier: ip, route: "admin:login-ip", limit: 10, windowSeconds: 300 }),
    checkRateLimit({ identifier: parsed.data.email, route: "admin:login-email", limit: 5, windowSeconds: 900 }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) {
    const seconds = Math.max(byIp.allowed ? 0 : byIp.retryAfterSeconds, byEmail.allowed ? 0 : byEmail.retryAfterSeconds);
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return failure(`Muitas tentativas. Tente novamente em ${minutes} min.`);
  }

  const ref = await getTenantRef();
  if (!ref) return failure("Loja não encontrada.");

  const [user] = await db
    .select({
      id: adminUsers.id,
      tenantId: adminUsers.tenantId,
      name: adminUsers.name,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      passwordHash: adminUsers.passwordHash,
      tokenVersion: adminUsers.tokenVersion,
    })
    .from(adminUsers)
    .where(and(eq(adminUsers.tenantId, ref.id), eq(adminUsers.email, parsed.data.email)))
    .limit(1);

  const passwordOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) return failure(INVALID_CREDENTIALS);
  if (!user.isActive) return failure("Acesso desativado. Fale com o proprietário da loja.");

  await setAdminSessionCookie({
    userId: user.id,
    tenantId: user.tenantId,
    name: user.name,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });

  return { redirectTo: "/admin" };
}

export async function logoutAdmin(): Promise<void> {
  const session = await getAdminSession();
  if (session) await revokeAdminSessions(session.tenantId, session.userId).catch(() => invalidateAdminActiveCache(session.tenantId, session.userId));
  await clearAdminSessionCookie();
  redirect("/admin/login");
}
