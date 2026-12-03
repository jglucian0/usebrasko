"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { normalizeBrPhone } from "@/infra/auth/otp";
import { maskPhone } from "@/infra/security/mask";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { recordOperatorAction } from "@/infra/super-admin/audit";
import { getOperator } from "@/infra/super-admin/guard";
import { sendTemplateTest } from "@/infra/super-admin/marketing-test";
import { tenantSlug } from "@/infra/super-admin/tenants";

import { failure, success, type ActionResult } from "./result";

const schema = z.object({
  tenantId: z.string().uuid(),
  key: z.enum(["SECOND_ORDER", "WINBACK", "REOPEN", "CART", "MILES_EXPIRY"]),
  phone: z.string().trim().max(24),
});

/** Envia um modelo real, pelo número da loja, para o telefone informado. A Meta cobra como uma mensagem normal. */
export async function sendMarketingTestAction(input: unknown): Promise<ActionResult<{ preview: string; templateName: string }>> {
  const operator = await getOperator();
  if (!operator) return failure("Sessão de operador expirada. Entre de novo.");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return failure("Dados inválidos.");
  const phone = normalizeBrPhone(parsed.data.phone);
  if (!phone) return failure("Informe o WhatsApp com DDD.");

  const limit = await checkRateLimit({ identifier: operator.email, route: "super-admin:marketing-test", limit: 10, windowSeconds: 3600, failClosed: true });
  if (!limit.allowed) return failure("Limite de 10 testes por hora atingido.");

  const result = await sendTemplateTest({ tenantId: parsed.data.tenantId, key: parsed.data.key, phone });
  await recordOperatorAction({
    email: operator.email,
    action: "MARKETING_TEST",
    tenantId: parsed.data.tenantId,
    tenantSlug: await tenantSlug(parsed.data.tenantId),
    details: { modelo: parsed.data.key, destino: maskPhone(phone), resultado: result.ok ? "aceito pela Meta" : "recusado" },
    ip: getClientIp(await headers()),
  });
  return result.ok ? success({ preview: result.preview, templateName: result.templateName }) : failure(result.error);
}
