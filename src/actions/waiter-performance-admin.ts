"use server";

import { z } from "zod";

import { uuidSchema } from "@/core/schemas/common";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { startOfStoreDay } from "@/infra/db/admin-orders";
import { loadDineInSettings } from "@/infra/tables/tables";
import { loadWaiterPerformance, settleWaiter, type WaiterPerformanceReport } from "@/infra/tables/waiter-performance";
import type { WaiterMetric } from "@/core/tables/waiter-performance";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Desempenho e acerto dos garçons: só o dono vê comissão e fecha acerto. */

export type WaiterPerformanceData = WaiterPerformanceReport & { days: 1 | 7 | 30; metrics: WaiterMetric[] };

const PERFORMANCE_PERIODS = [1, 7, 30] as const;

export async function getWaiterPerformance(days: number): Promise<WaiterPerformanceData | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  const period = (PERFORMANCE_PERIODS as readonly number[]).includes(days) ? (days as 1 | 7 | 30) : 7;
  const today = startOfStoreDay();
  const from = new Date(today.getTime() - (period - 1) * 24 * 60 * 60_000);
  const now = new Date();
  const [report, settings] = await Promise.all([loadWaiterPerformance(session.tenantId, from, now), loadDineInSettings(session.tenantId)]);
  return { ...report, days: period, metrics: settings.waiterMetrics };
}

const settleSchema = z.object({ waiterId: uuidSchema, fromIso: z.string().datetime(), toIso: z.string().datetime() });

/** "Marcar como acertado": o período e o instante vêm da tela que o dono viu (nada que chegou depois entra). */
export async function settleWaiterAction(input: unknown): Promise<ActionResult<{ orders: number; sessions: number; commissionCents: number }>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode acertar garçons.");
  const parsed = settleSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const done = await settleWaiter(session.tenantId, parsed.data.waiterId, new Date(parsed.data.fromIso), new Date(parsed.data.toIso));
  return success(done);
}
