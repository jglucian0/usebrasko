"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { customers } from "@/infra/db/schema";

import { failure, fromZod, success, type ActionResult } from "./result";

/* CRM de clientes (somente OWNER). Fora de admin.ts, que já é grande demais para o compilador. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

const crmSchema = z.object({
  customerId: z.string().uuid(),
  internalNote: z.string().trim().max(500, "A observação aceita até 500 caracteres.").default(""),
  isBlocked: z.boolean(),
});

/** Salva a observação interna e o bloqueio de um cliente do tenant. */
export async function saveCustomerCrm(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = crmSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { customerId, internalNote, isBlocked } = parsed.data;

    const updated = await db
      .update(customers)
      .set({ internalNote: internalNote || null, isBlocked })
      .where(and(eq(customers.id, customerId), eq(customers.tenantId, session.tenantId)))
      .returning({ id: customers.id });
    if (updated.length === 0) return failure("Cliente não encontrado.");
    return success(null);
  });
}
