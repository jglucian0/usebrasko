import { and, eq, inArray, sql } from "drizzle-orm";

import { parseNfeXml, type ParsedNfe } from "@/core/fiscal/nfe-xml-parser";
import { planNfeImport, type ImportError, type ImportLine } from "@/core/fiscal/nfe-import";
import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import { financialEntries, ingredients, nfeImports, stockMovements, supplierItemMappings } from "@/infra/db/schema";
import { isUniqueViolation } from "@/infra/db/errors";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { invalidateDreCache, loadAccounts, monthsAffected } from "@/infra/finance/ledger";

export type NfePreview = {
  nfe: ParsedNfe;
  alreadyImported: boolean;
  /** Mapeamentos salvos deste fornecedor, por código do item. */
  mappings: Record<string, { ingredientId: string; factor: number | null }>;
};

/** Lê o XML no servidor (nunca confiamos no que o navegador diz ter lido) e sugere os de-paras salvos. */
export async function previewNfe(tenantId: string, xml: string): Promise<NfePreview> {
  const nfe = parseNfeXml(xml);
  const [imported, saved] = await Promise.all([
    db
      .select({ id: nfeImports.id })
      .from(nfeImports)
      .where(and(eq(nfeImports.tenantId, tenantId), eq(nfeImports.accessKey, nfe.accessKey)))
      .limit(1),
    db
      .select({ code: supplierItemMappings.supplierItemCode, ingredientId: supplierItemMappings.ingredientId, factor: supplierItemMappings.factor })
      .from(supplierItemMappings)
      .where(and(eq(supplierItemMappings.tenantId, tenantId), eq(supplierItemMappings.supplierCnpj, nfe.supplier.cnpj))),
  ]);
  return {
    nfe,
    alreadyImported: imported.length > 0,
    mappings: Object.fromEntries(saved.map((m) => [m.code, { ingredientId: m.ingredientId, factor: m.factor === null ? null : Number(m.factor) }])),
  };
}

export type ImportPayment = { paid: boolean; settlementDate: string | null; method: FinancePaymentMethod | null };

export type ImportResult =
  | { ok: true; purchasedIngredients: number; totalCents: number }
  | { ok: false; code: "DUPLICATE" | "INVALID_PLAN" | "NO_ACCOUNT" | "PERIOD_CLOSED"; message: string; errors?: ImportError[] };

type BatchItem = Parameters<typeof db.batch>[0][number];

/**
 * Entrada no Kardex + custo médio ponderado e saldo, por insumo (instruções do mesmo lote transacional).
 * Espelha `applyPurchase` (core/inventory/weighted-average.ts): estoque <= 0 recomeça no custo da compra;
 * senão (saldo × custo + compra) / (saldo + qtd). Usado pela NF-e e pela notinha de compra.
 */
export function purchaseStatements(
  tenantId: string,
  sourceType: string,
  sourceId: string,
  purchases: readonly { ingredientId: string; qty: number; totalCostCents: number; unitCostMicro: number }[],
): BatchItem[] {
  const out: BatchItem[] = [];
  for (const p of purchases) {
    out.push(
      db.insert(stockMovements).values({
        tenantId,
        ingredientId: p.ingredientId,
        type: "PURCHASE_IN",
        qtyBaseUnit: p.qty,
        unitCostMicro: p.unitCostMicro,
        totalCostCents: p.totalCostCents,
        sourceType,
        sourceId,
      }) as unknown as BatchItem,
      db.execute(sql`
        update ingredients set
          average_cost_micro = case
            when current_stock_base_qty <= 0 then ${p.unitCostMicro}::bigint
            else round((current_stock_base_qty::numeric * average_cost_micro::numeric + ${p.totalCostCents}::numeric * 1000000) / (current_stock_base_qty + ${p.qty})::numeric)::bigint
          end,
          current_stock_base_qty = current_stock_base_qty + ${p.qty}
        where id = ${p.ingredientId}::uuid and tenant_id = ${tenantId}::uuid`) as unknown as BatchItem,
    );
  }
  return out;
}

/**
 * Confirma a importação: tudo em UM lote transacional (nfe_imports com chave única, entrada no Kardex,
 * custo médio e saldo, de-para do fornecedor e a compra no razão). Se a nota já foi importada, a chave
 * única derruba o lote inteiro e nada é gravado.
 */
export async function importNfe(tenantId: string, xml: string, lines: ImportLine[], payment: ImportPayment): Promise<ImportResult> {
  const nfe = parseNfeXml(xml);

  const [dupe] = await db
    .select({ id: nfeImports.id })
    .from(nfeImports)
    .where(and(eq(nfeImports.tenantId, tenantId), eq(nfeImports.accessKey, nfe.accessKey)))
    .limit(1);
  if (dupe) return { ok: false, code: "DUPLICATE", message: "Esta nota já foi importada." };

  const ids = [...new Set(lines.flatMap((l) => (l.ingredientId ? [l.ingredientId] : [])))];
  const found = ids.length
    ? await db
        .select({ id: ingredients.id, baseUnit: ingredients.baseUnit })
        .from(ingredients)
        .where(and(eq(ingredients.tenantId, tenantId), inArray(ingredients.id, ids)))
    : [];
  const plan = planNfeImport({ nfe, lines, ingredients: new Map(found.map((f) => [f.id, { baseUnit: f.baseUnit }])) });
  if (!plan.ok) return { ok: false, code: "INVALID_PLAN", message: "Há itens da nota sem vínculo ou com conversão inválida.", errors: plan.errors };

  const account = (await loadAccounts(tenantId)).find((a) => a.code === plan.entry.accountCode && a.active);
  if (!account) return { ok: false, code: "NO_ACCOUNT", message: "A conta 3.01 do plano de contas está ausente ou inativa." };

  // Trava de fechamento: a compra entra na competência da emissão da nota (e o estoque junto).
  const open = await assertPeriodsOpen(tenantId, [plan.entry.competenceDate]);
  if (!open.ok) return { ok: false, code: "PERIOD_CLOSED", message: open.error };

  const today = storeDate(new Date());
  const settlementDate = payment.paid ? (payment.settlementDate ?? today) : null;
  const entryStatus = settlementDate && settlementDate <= today ? ("SETTLED" as const) : ("PENDING" as const);

  const statements: BatchItem[] = [
    db.insert(nfeImports).values({
      tenantId,
      accessKey: nfe.accessKey,
      number: nfe.number,
      supplierCnpj: nfe.supplier.cnpj,
      supplierName: nfe.supplier.name,
      totalCents: nfe.totalCents,
      issuedOn: nfe.issuedOn,
    }) as unknown as BatchItem,
  ];

  statements.push(...purchaseStatements(tenantId, "NFE_XML", nfe.accessKey, plan.purchases));

  // De-para por fornecedor + código do item: a próxima nota já vem vinculada.
  for (const item of nfe.items) {
    const line = lines.find((l) => l.lineNumber === item.lineNumber);
    if (!line || line.ignore || !line.ingredientId) continue;
    statements.push(
      db
        .insert(supplierItemMappings)
        .values({
          tenantId,
          supplierCnpj: nfe.supplier.cnpj,
          supplierItemCode: item.code,
          supplierItemName: item.name,
          ingredientId: line.ingredientId,
          factor: line.factor === null ? null : String(line.factor),
        })
        .onConflictDoUpdate({
          target: [supplierItemMappings.tenantId, supplierItemMappings.supplierCnpj, supplierItemMappings.supplierItemCode],
          set: { ingredientId: line.ingredientId, supplierItemName: item.name, factor: line.factor === null ? null : String(line.factor), updatedAt: new Date() },
        }) as unknown as BatchItem,
    );
  }

  statements.push(
    db.insert(financialEntries).values({
      tenantId,
      accountId: account.id,
      description: plan.entry.description,
      amountCents: plan.entry.amountCents,
      competenceDate: plan.entry.competenceDate,
      settlementDate,
      status: entryStatus,
      paymentMethod: settlementDate ? payment.method : null,
      sourceType: "NFE_XML",
      sourceId: nfe.accessKey,
    }) as unknown as BatchItem,
  );

  try {
    await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, code: "DUPLICATE", message: "Esta nota já foi importada." };
    }
    throw error;
  }

  await invalidateDreCache(tenantId, monthsAffected({ competenceDate: plan.entry.competenceDate, settlementDate }));
  return { ok: true, purchasedIngredients: plan.purchases.length, totalCents: nfe.totalCents };
}
