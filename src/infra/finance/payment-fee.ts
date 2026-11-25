import { and, eq } from "drizzle-orm";

import { planFeeAdjustment } from "@/core/finance/payment-fee";
import { storeDate } from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import { financialEntries } from "@/infra/db/schema";

import { loadClosedUntil } from "./closing";
import { invalidateDreCache, monthsAffected } from "./ledger";
import { isPeriodLocked } from "@/core/finance/closing";

/**
 * Ajusta o lançamento 4.01 (taxa estimada do pedido, `sourceId = orderId`) para a taxa real do gateway. A chave
 * `(tenant, PAYMENT_FEE, orderId)` não muda, então continua idempotente. Sem lançamento ainda, não faz nada: ele
 * nasce com a taxa real (gravada em `payments.provider_fee_cents`). Mês fechado não é alterado. Nunca lança erro.
 */
export async function adjustPaymentFeeEntry(tenantId: string, orderId: string, realFeeCents: number): Promise<"updated" | "cancelled" | "unchanged"> {
  try {
    const [entry] = await db
      .select({
        id: financialEntries.id,
        amountCents: financialEntries.amountCents,
        status: financialEntries.status,
        competenceDate: financialEntries.competenceDate,
        settlementDate: financialEntries.settlementDate,
      })
      .from(financialEntries)
      .where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceType, "PAYMENT_FEE"), eq(financialEntries.sourceId, orderId)))
      .limit(1);

    const plan = planFeeAdjustment(entry ? { amountCents: entry.amountCents, status: entry.status } : null, realFeeCents);
    if (!entry || plan.action === "NONE") return "unchanged";

    if (isPeriodLocked(entry.competenceDate, await loadClosedUntil(tenantId))) {
      console.warn("[finance] taxa real não aplicada: mês fechado", JSON.stringify({ orderId }));
      return "unchanged";
    }

    const today = storeDate(new Date());
    const set =
      plan.action === "CANCEL"
        ? { status: "CANCELLED" as const }
        : { amountCents: plan.amountCents, status: entry.settlementDate && entry.settlementDate <= today ? ("SETTLED" as const) : ("PENDING" as const) };
    await db.update(financialEntries).set(set).where(and(eq(financialEntries.id, entry.id), eq(financialEntries.tenantId, tenantId)));
    await invalidateDreCache(tenantId, monthsAffected(entry));
    return plan.action === "CANCEL" ? "cancelled" : "updated";
  } catch (error) {
    console.error("[finance] falha ao ajustar a taxa real do pedido:", error instanceof Error ? error.message : "erro");
    return "unchanged";
  }
}
