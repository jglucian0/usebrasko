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
import { createTenantAtomic, deleteTenantAsOperator, setTenantSuspension, tenantSlug, updateTenantAsOperator } from "@/infra/super-admin/tenants";
import { disconnectWhatsappChannel } from "@/infra/super-admin/whatsapp";
import { connectTenantChannel } from "@/infra/whatsapp/channel";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionFailure, type ActionResult } from "./result";
import { defaultTenantSlug } from "@/core/tenant/default-tenant";
import type { OperatorAction } from "@/core/super-admin/audit";
import { recordOperatorAction } from "@/infra/super-admin/audit";
import { getOperator, REAUTH_ERROR, reauthenticate, SECURITY_PATH } from "@/infra/super-admin/guard";
import { consumeTotp, totpState } from "@/infra/super-admin/totp";
import { notifyOpenAlerts } from "@/infra/super-admin/alerts";
import { checkMetaTokens, checkPrinting } from "@/infra/super-admin/monitor";

/* Área do operador da plataforma. Toda ação confere a sessão de operador ANTES de qualquer outra coisa. */

const deleteSchema = z.object({ tenantId: z.string().uuid(), confirmSlug: z.string().max(60), includeOrders: z.boolean().default(false), totpCode: z.string().max(12).default("") });

const INVALID = "E-mail ou senha inválidos.";
const loginSchema = z.object({ email: z.string().trim().max(160), password: z.string().max(200), code: z.string().trim().max(12).default("") });
const SESSION_EXPIRED = "Sessão de operador expirada. Entre de novo.";

async function clientIp(): Promise<string> {
  return getClientIp(await headers());
}

/** Registra a ação já feita (nunca guarda segredo; ver `core/super-admin/audit.ts`). */
async function audit(email: string, action: OperatorAction, extra: { tenantId?: string | null; tenantSlug?: string | null; details?: Record<string, unknown> } = {}) {
  await recordOperatorAction({ email, action, ip: await clientIp(), ...extra });
}

export async function loginSuperAdmin(
  _prev: ActionFailure | { redirectTo: string } | null,
  formData: FormData,
): Promise<ActionFailure | { redirectTo: string } | null> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password"), code: formData.get("code") ?? "" });
  if (!parsed.success) return failure(INVALID);

  const ip = getClientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit({ identifier: ip, route: "super-admin:login-ip", limit: 5, windowSeconds: 600, failClosed: true }),
    checkRateLimit({ identifier: parsed.data.email.toLowerCase(), route: "super-admin:login-email", limit: 5, windowSeconds: 900, failClosed: true }),
  ]);
  if (!byIp.allowed || !byEmail.allowed) return failure("Muitas tentativas. Tente novamente em alguns minutos.");

  if (!(await verifySuperAdminPassword(parsed.data.email, parsed.data.password, process.env.SUPER_ADMIN_USERS))) {
    await audit(parsed.data.email, "LOGIN_FAILED", { details: { motivo: "credencial" } });
    return failure(INVALID);
  }

  const state = await totpState(parsed.data.email);
  if (state === "ENABLED") {
    if (!parsed.data.code) return failure("Informe o código do aplicativo autenticador.");
    if (!(await consumeTotp(parsed.data.email, parsed.data.code))) {
      await audit(parsed.data.email, "LOGIN_FAILED", { details: { motivo: "autenticador" } });
      return failure(REAUTH_ERROR);
    }
  }

  await setSuperAdminSessionCookie(parsed.data.email);
  await audit(parsed.data.email, "LOGIN");
  return { redirectTo: state === "NOT_ENABLED" ? SECURITY_PATH : "/super-admin" };
}

/** Conclui o cadastro do autenticador com o primeiro código do aplicativo. */
export async function confirmTotpAction(input: unknown): Promise<ActionResult> {
  const session = await getSuperAdminSession();
  if (!session) return failure(SESSION_EXPIRED);
  const parsed = z.object({ code: z.string().trim().max(12) }).safeParse(input);
  if (!parsed.success) return failure("Informe o código de 6 dígitos.");
  const limit = await checkRateLimit({ identifier: session.email, route: "super-admin:totp", limit: 8, windowSeconds: 900, failClosed: true });
  if (!limit.allowed) return failure("Muitas tentativas. Tente novamente em alguns minutos.");
  if (!(await consumeTotp(session.email, parsed.data.code, { confirm: true }))) return failure("Código incorreto. Confira o relógio do celular e tente o próximo.");
  await audit(session.email, "TOTP_ENABLED");
  return success(null);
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
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = createTenantSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const result = await createTenantAtomic(parsed.data);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  await audit(operator.email, "TENANT_CREATED", { tenantId: result.data.tenantId, tenantSlug: parsed.data.slug });
  invalidateTenantCaches();
  return success(result.data);
}

export async function updateTenantAction(input: unknown): Promise<ActionResult> {
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = updateTenantSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const resetsPassword = !!parsed.data.newOwnerPassword;
  if (resetsPassword && !(await reauthenticate(operator.email, (input as { totpCode?: unknown }).totpCode))) {
    return failure(REAUTH_ERROR, { totpCode: [REAUTH_ERROR] });
  }
  const result = await updateTenantAsOperator(parsed.data);
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  const slug = await tenantSlug(parsed.data.tenantId);
  await audit(operator.email, "TENANT_UPDATED", { tenantId: parsed.data.tenantId, tenantSlug: slug, details: { nome: parsed.data.name, endereco: parsed.data.host || "plataforma" } });
  if (resetsPassword) await audit(operator.email, "OWNER_PASSWORD_RESET", { tenantId: parsed.data.tenantId, tenantSlug: slug });
  invalidateTenantCaches();
  return success(null);
}

export async function deleteTenantAction(input: unknown): Promise<ActionResult> {
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  if (!(await reauthenticate(operator.email, parsed.data.totpCode))) return failure(REAUTH_ERROR);

  const slug = await tenantSlug(parsed.data.tenantId);
  const result = await deleteTenantAsOperator({ ...parsed.data, defaultSlug: defaultTenantSlug() });
  if (!result.ok) return failure(result.error, result.field ? { [result.field]: [result.error] } : undefined);
  await audit(operator.email, "TENANT_DELETED", { tenantId: parsed.data.tenantId, tenantSlug: slug, details: { comPedidos: parsed.data.includeOrders } });
  invalidateTenantCaches();
  return success(null);
}

const suspensionSchema = z.object({ tenantId: z.string().uuid(), suspend: z.boolean(), reason: z.string().trim().max(200).default(""), totpCode: z.string().max(12).default("") });

/** "Testar agora" da tela de saúde: confere tokens e impressão e envia o que estiver pendente de aviso. */
export async function runHealthCheckAction(): Promise<ActionResult<{ tested: number; refused: number }>> {
  const session = await getOperator();
  if (!session) return failure(SESSION_EXPIRED);
  const limit = await checkRateLimit({ identifier: session.email, route: "super-admin:health-check", limit: 6, windowSeconds: 600, failClosed: false });
  if (!limit.allowed) return failure("Teste feito há pouco. Aguarde alguns minutos.");
  try {
    const tokens = await checkMetaTokens();
    await checkPrinting();
    await notifyOpenAlerts();
    return success(tokens);
  } catch {
    return failure("Não foi possível testar agora. Confira se a migração db:migrate-operator-alerts rodou neste ambiente.");
  }
}

/** Suspende ou reativa uma loja (manual). O cardápio continua no ar, como loja fechada. */
export async function setTenantSuspensionAction(input: unknown): Promise<ActionResult> {
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = suspensionSchema.safeParse(input);
  if (!parsed.success) return failure("Dados inválidos.");
  const { tenantId, suspend, reason, totpCode } = parsed.data;
  if (suspend && reason.length < 3) return failure("Escreva o motivo da suspensão.");
  if (!(await reauthenticate(operator.email, totpCode))) return failure(REAUTH_ERROR);
  const result = await setTenantSuspension({ tenantId, suspend, reason: reason || null });
  if (!result.ok) return failure(result.error);
  await audit(operator.email, suspend ? "TENANT_SUSPENDED" : "TENANT_REACTIVATED", { tenantId, tenantSlug: result.data.slug, details: suspend ? { motivo: reason } : {} });
  invalidateTenantCaches();
  return success(null);
}

const connectWhatsappSchema = z.object({
  tenantId: z.string().uuid(),
  phoneNumberId: z.string().trim().max(30),
  wabaId: z.string().trim().max(30),
  accessToken: z.string().max(600),
});

/** Conecta (ou troca) o número de WhatsApp de uma loja. O token é cifrado no servidor e nunca volta para a tela. */
export async function connectWhatsappChannelAction(
  input: unknown,
): Promise<ActionResult<{ displayPhone: string | null; subscribed: boolean; subscribeError: string | null }>> {
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = connectWhatsappSchema.safeParse(input);
  if (!parsed.success) return failure("Dados inválidos.");

  try {
    const result = await connectTenantChannel(parsed.data.tenantId, parsed.data);
    if (!result.ok) return failure(result.error);
    await audit(operator.email, "WHATSAPP_CONNECTED", { tenantId: parsed.data.tenantId, tenantSlug: await tenantSlug(parsed.data.tenantId), details: { numero: result.displayPhone ?? "" } });
    return success({ displayPhone: result.displayPhone, subscribed: result.subscribed, subscribeError: result.subscribeError });
  } catch (error) {
    console.error("[super-admin] falha ao conectar o WhatsApp da loja:", (error as Error).message);
    return failure("Não foi possível guardar o token. Confira se a chave de cifra (WHATSAPP_ENCRYPTION_KEY) está definida.");
  }
}

export async function disconnectWhatsappChannelAction(input: unknown): Promise<ActionResult> {
  const operator = await getOperator();
  if (!operator) return failure(SESSION_EXPIRED);
  const parsed = z.object({ tenantId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return failure("Dados inválidos.");
  await disconnectWhatsappChannel(parsed.data.tenantId);
  await audit(operator.email, "WHATSAPP_DISCONNECTED", { tenantId: parsed.data.tenantId, tenantSlug: await tenantSlug(parsed.data.tenantId) });
  return success(null);
}
