"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { recordOperatorAction } from "@/infra/super-admin/audit";
import { getOperator } from "@/infra/super-admin/guard";
import { tenantSlug } from "@/infra/super-admin/tenants";
import { simulateTurn, type SimulatedTurn } from "@/infra/super-admin/turn-simulator";
import { errorSummary } from "@/infra/whatsapp/log";

import { failure, success, type ActionResult } from "./result";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const schema = z.object({
  tenantId: z.string().uuid(),
  text: z.string().trim().min(1).max(500),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1500), at: z.number().int().positive() })).max(40),
  /** Quanto o relógio do simulador está adiantado. */
  offsetMs: z.number().int().min(0).max(WEEK_MS),
});

/** Roda um turno da atendente no simulador: gasta uma chamada à IA, não envia nem grava nada da loja. */
export async function simulateTurnAction(input: unknown): Promise<ActionResult<SimulatedTurn>> {
  const operator = await getOperator();
  if (!operator) return failure("Sessão de operador expirada. Entre de novo.");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return failure("Dados inválidos.");
  const { tenantId, text, history, offsetMs } = parsed.data;

  const limit = await checkRateLimit({ identifier: operator.email, route: "super-admin:simulator", limit: 30, windowSeconds: 600, failClosed: true });
  if (!limit.allowed) return failure("Limite de 30 mensagens a cada 10 minutos no simulador.");

  try {
    if (history.length === 0) {
      await recordOperatorAction({ email: operator.email, action: "SIMULATOR_CHAT", tenantId, tenantSlug: await tenantSlug(tenantId), details: {}, ip: getClientIp(await headers()) });
    }
    return success(await simulateTurn(tenantId, { text, history, now: new Date(Date.now() + offsetMs) }));
  } catch (error) {
    console.error("[super-admin] falha no simulador:", errorSummary(error));
    return failure("A atendente não respondeu agora (confira a chave do Gemini). Tente de novo.");
  }
}
