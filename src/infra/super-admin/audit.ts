/** Registro do que o operador fez. A loja é guardada por valor: o registro sobrevive à exclusão dela. */
import { desc } from "drizzle-orm";

import { safeAuditDetails, type OperatorAction } from "@/core/super-admin/audit";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { operatorAuditLog } from "@/infra/db/schema";
import { errorSummary } from "@/infra/whatsapp/log";

export type OperatorEntry = {
  email: string;
  action: OperatorAction;
  tenantId?: string | null;
  tenantSlug?: string | null;
  details?: Record<string, unknown>;
  ip?: string | null;
};

/** Nunca lança: a ação já aconteceu; a falha do registro vai para o log do servidor. */
export async function recordOperatorAction(entry: OperatorEntry): Promise<void> {
  try {
    await db.insert(operatorAuditLog).values({
      operatorEmail: entry.email.toLowerCase().slice(0, 160),
      action: entry.action,
      tenantRef: entry.tenantId ?? null,
      tenantSlug: entry.tenantSlug ?? null,
      details: safeAuditDetails(entry.details),
      ip: entry.ip?.slice(0, 64) ?? null,
    });
  } catch (error) {
    console.error("[operador] não registrou a ação:", entry.action, errorSummary(error));
  }
}

export async function listOperatorActions(limit = 200) {
  try {
    return await db.select().from(operatorAuditLog).orderBy(desc(operatorAuditLog.createdAt)).limit(limit);
  } catch (error) {
    if (isUndefinedTable(error)) return [];
    throw error;
  }
}
