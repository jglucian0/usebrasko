"use server";

import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createTenantSchema, updateTenantSchema } from "@/core/super-admin/tenant-plan";
import { verifySuperAdminPassword } from "@/infra/auth/super-admin-password";
import {
  clearSuperAdminSessionCookie,
  getSuperAdminSession,
  setSuperAdminSessionCookie,
} from "@/infra/auth/super-admin-session";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { createTenantAtomic, deleteTenantAsOperator, updateTenantAsOperator } from "@/infra/super-admin/tenants";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionFailure, type ActionResult } from "./result";

/* Área do operador da plataforma. Toda ação confere a sessão de operador ANTES de qualquer outra coisa. */

const deleteSchema = z.object({ tenantId: z.string().uuid(), confirmSlug: z.string().max(60), includeOrders: z.boolean().default(false) });

const INVALID = "E-mail ou senha inválidos.";
const loginSchema = z.object({ email: z.string().trim().max(160), password: z.string().max(200) });

export async function loginSuperAdmin(
  _prev: ActionFailure | { redirectTo: string } | null,
  formData: FormData,
): Promise<ActionFailure | { redirectTo: string } | null> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return failure(INVALID);

  const ip = getClientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "super-admin:login-ip", limit: 5, windowSeconds: 600, failClosed: true }),
    checkRateLimit({ identifier: parsed.data.email.toLowerCase(), route: "super-admin:login-email", limit: 5, windowSeconds: 900, failClosed: true }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) return failure("Muitas tentativas. Tente novamente em alguns minutos.");

  if (!(await verifySuperAdminPassword(parsed.data.email, parsed.data.password, process.env.SUPER_ADMIN_USERS))) return failure(INVALID);

  await setSuperAdminSessionCookie(parsed.data.email);
  return { redirectTo: "/super-admin" };
}

export async function logoutSuperAdmin(): Promise<void> {
  await clearSuperAdminSessionCookie();
  redirect("/super-admin/login");
}

/** Invalida o que a loja mostra (menu, módulos, marca, fidelidade) e a resolução por endereço. */
function invalidateTenantCaches(): void {
  revalidateStoreCache(CACHE_TAGS.storeConfig, CACHE_TAGS.menu);
  try {
    revalidateTag("tenant");
  } catch (error) {
    console.warn('[super-admin] revalidateTag("tenant") falhou', error);
  }
}

export async function createTenantAction(input: unknown): Promise<ActionResult<{ tenantId: string }>> {
  if (!(await getSuperAdminSession())) return failure("Sessão de operador expirada. Entre de novo.");
  const parsed = createTenantSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const result = await createTenantAtomic(parsed.data);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  invalidateTenantCaches();
  return success(result.data);
}

export async function updateTenantAction(input: unknown): Promise<ActionResult> {
  if (!(await getSuperAdminSession())) return failure("Sessão de operador expirada. Entre de novo.");
  const parsed = updateTenantSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const result = await updateTenantAsOperator(parsed.data);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  invalidateTenantCaches();
  return success(null);
}

export async function deleteTenantAction(input: unknown): Promise<ActionResult> {
  if (!(await getSuperAdminSession())) return failure("Sessão de operador expirada. Entre de novo.");
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const result = await deleteTenantAsOperator({ ...parsed.data, defaultSlug: process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer" });
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  invalidateTenantCaches();
  return success(null);
}
