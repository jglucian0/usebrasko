import { and, eq } from "drizzle-orm";

import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";
import { planReceiptApproval } from "@/core/fiscal/receipt-approval";
import { db } from "@/infra/db";
import { isUniqueViolation } from "@/infra/db/errors";
import { financialEntries, ingredients } from "@/infra/db/schema";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { invalidateDreCache, loadAccounts, monthsAffected } from "@/infra/finance/ledger";

import { purchaseStatements } from "./purchase";

export type ManualPurchaseInput = {
  ingredientId: string;
  /** Quantidade na unidade em que foi comprada (2,5 KG; 3 CX...). */
  qty: number;
  unit: string;
  /** Unidades base por 1 unidade comprada; obrigatório para embalagens (CX, PCT...). */
  factor: number | null;
  /** Valor TOTAL pago pela quantidade (centavos). */
  totalCents: number;
  /** Data da compra (`YYYY-MM-DD`). */
  date: string;
  paid: boolean;
  paymentMethod: FinancePaymentMethod | null;
};

export type ManualPurchaseResult =
  | { ok: true; totalCents: number }
  | { ok: false; code: "NOT_FOUND" | "INVALID" | "NO_ACCOUNT" | "PERIOD_CLOSED"; message: string };

/**
 * Compra sem nota (feira, atacado sem XML): entrada no Kardex com recálculo do custo médio ponderado e o valor
 * pago no razão (conta do insumo: 3.01/3.02). Mesmo lote transacional da NF-e e da notinha.
 */
export async function recordManualPurchase(tenantId: string, input: ManualPurchaseInput): Promise<ManualPurchaseResult> {
  const [ing] = await db
    .select({ id: ingredients.id, name: ingredients.name, baseUnit: ingredients.baseUnit, accountId: ingredients.accountId })
    .from(ingredients)
    .where(and(eq(ingredients.id, input.ingredientId), eq(ingredients.tenantId, tenantId)))
    .limit(1);
  if (!ing) return { ok: false, code: "NOT_FOUND", message: "Insumo não encontrado." };

  const accounts = await loadAccounts(tenantId);
  const account = accounts.find((a) => a.id === ing.accountId && a.active);
  if (!account) return { ok: false, code: "NO_ACCOUNT", message: "A conta de CMV deste insumo está ausente ou inativa." };

  const id = crypto.randomUUID();
  const plan = planReceiptApproval({
    draftId: id,
    merchantName: "",
    receiptDate: input.date,
    lines: [{ index: 0, ignore: false, ingredientId: ing.id, factor: input.factor, accountCode: null, qty: input.qty, unit: input.unit, totalCents: input.totalCents }],
    ingredients: new Map([[ing.id, { baseUnit: ing.baseUnit, accountCode: account.code }]]),
  });
  if (!plan.ok) {
    return { ok: false, code: "INVALID", message: "Confira a quantidade, o valor e (para embalagem) quantas unidades ela tem." };
  }

  const open = await assertPeriodsOpen(tenantId, [input.date]);
  if (!open.ok) return { ok: false, code: "PERIOD_CLOSED", message: open.error };

  const today = storeDate(new Date());
  const settlementDate = input.paid ? (input.date <= today ? input.date : today) : null;
  const sourceId = `manual:${id}`;

  try {
    await db.batch([
      ...purchaseStatements(tenantId, "PURCHASE_MANUAL", sourceId, plan.purchases),
      db.insert(financialEntries).values({
        tenantId,
        accountId: account.id,
        description: `Compra manual — ${ing.name}`,
        amountCents: input.totalCents,
        competenceDate: input.date,
        settlementDate,
        status: settlementDate ? "SETTLED" : "PENDING",
        paymentMethod: settlementDate ? input.paymentMethod : null,
        sourceType: "PURCHASE_MANUAL",
        sourceId,
      }),
    ] as unknown as Parameters<typeof db.batch>[0]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, code: "INVALID", message: "Compra já registrada." };
    throw error;
  }

  await invalidateDreCache(tenantId, monthsAffected({ competenceDate: input.date, settlementDate }));
  return { ok: true, totalCents: input.totalCents };
}
