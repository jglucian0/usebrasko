import { and, desc, eq, inArray } from "drizzle-orm";

import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";
import {
  itemMappingKey,
  normalizeName,
  planReceiptApproval,
  prepareNewIngredients,
  supplierMappingKey,
  type ApprovalError,
  type ApprovalLine,
} from "@/core/fiscal/receipt-approval";
import { db } from "@/infra/db";
import { isUniqueViolation } from "@/infra/db/errors";
import { financialEntries, ingredients, receiptDrafts, supplierItemMappings } from "@/infra/db/schema";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { invalidateDreCache, loadAccounts, monthsAffected } from "@/infra/finance/ledger";
import { purchaseStatements } from "@/infra/inventory/purchase";
import type { ExtractedReceipt, ExtractionMethod } from "@/services/fiscal/receipt-ocr";

export type ReceiptDraftRow = typeof receiptDrafts.$inferSelect;

type BatchItem = Parameters<typeof db.batch>[0][number];

/**
 * Cria o rascunho (PENDING_REVIEW) sem tocar em estoque nem razão. Com `whatsappMessageId` repetido a chave única
 * barra o segundo insert e devolve null (já processado).
 */
export async function createReceiptDraft(
  tenantId: string,
  input: { source: "WHATSAPP" | "UPLOAD"; whatsappMessageId?: string; method: ExtractionMethod; receipt: ExtractedReceipt },
): Promise<{ id: string } | null> {
  const [row] = await db
    .insert(receiptDrafts)
    .values({
      tenantId,
      source: input.source,
      whatsappMessageId: input.whatsappMessageId ?? null,
      extractionMethod: input.method,
      merchantName: input.receipt.merchantName,
      merchantCnpj: input.receipt.merchantCnpj,
      receiptDate: input.receipt.date,
      totalCents: input.receipt.totalCents,
      rawItemsJson: input.receipt.items,
    })
    .onConflictDoNothing()
    .returning({ id: receiptDrafts.id });
  return row ?? null;
}

export async function draftExistsForMessage(tenantId: string, wamid: string): Promise<boolean> {
  const [row] = await db
    .select({ id: receiptDrafts.id })
    .from(receiptDrafts)
    .where(and(eq(receiptDrafts.tenantId, tenantId), eq(receiptDrafts.whatsappMessageId, wamid)))
    .limit(1);
  return !!row;
}

export async function loadReceiptDraft(tenantId: string, id: string): Promise<ReceiptDraftRow | null> {
  // Id fora do formato uuid não pode derrubar a página com erro de SQL.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [row] = await db
    .select()
    .from(receiptDrafts)
    .where(and(eq(receiptDrafts.tenantId, tenantId), eq(receiptDrafts.id, id)))
    .limit(1);
  return row ?? null;
}

export async function loadPendingDrafts(tenantId: string, limit = 20): Promise<ReceiptDraftRow[]> {
  return db
    .select()
    .from(receiptDrafts)
    .where(and(eq(receiptDrafts.tenantId, tenantId), eq(receiptDrafts.status, "PENDING_REVIEW")))
    .orderBy(desc(receiptDrafts.createdAt))
    .limit(limit);
}

/** De-para salvo do fornecedor: chave do item -> insumo (e fator de embalagem). */
export async function loadSavedMappings(
  tenantId: string,
  supplierKey: string,
): Promise<Map<string, { ingredientId: string; factor: number | null }>> {
  const rows = await db
    .select({ code: supplierItemMappings.supplierItemCode, ingredientId: supplierItemMappings.ingredientId, factor: supplierItemMappings.factor })
    .from(supplierItemMappings)
    .where(and(eq(supplierItemMappings.tenantId, tenantId), eq(supplierItemMappings.supplierCnpj, supplierKey)));
  return new Map(rows.map((r) => [r.code, { ingredientId: r.ingredientId, factor: r.factor === null ? null : Number(r.factor) }]));
}

export async function rejectReceiptDraft(tenantId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(receiptDrafts)
    .set({ status: "REJECTED", decidedAt: new Date() })
    .where(and(eq(receiptDrafts.tenantId, tenantId), eq(receiptDrafts.id, id), eq(receiptDrafts.status, "PENDING_REVIEW")))
    .returning({ id: receiptDrafts.id });
  return rows.length > 0;
}

export type ApproveResult =
  | { ok: true; totalCents: number; purchasedIngredients: number; createdIngredients: number }
  | {
      ok: false;
      code: "NOT_FOUND" | "ALREADY_DECIDED" | "INVALID_PLAN" | "NO_ACCOUNT" | "PERIOD_CLOSED";
      message: string;
      errors?: ApprovalError[];
    };

/**
 * Aprova o rascunho: UM lote transacional com a entrada no Kardex, custo médio e saldo, os lançamentos por conta
 * (competência = data da compra, já liquidados), o de-para do fornecedor e a mudança de status. A chave única do
 * Kardex e do razão (origem RECEIPT + id do rascunho) derruba o lote inteiro numa segunda aprovação.
 */
export async function approveReceiptDraft(
  tenantId: string,
  draftId: string,
  lines: readonly ApprovalLine[],
  payment: { method: FinancePaymentMethod },
): Promise<ApproveResult> {
  const draft = await loadReceiptDraft(tenantId, draftId);
  if (!draft) return { ok: false, code: "NOT_FOUND", message: "Notinha não encontrada." };
  if (draft.status !== "PENDING_REVIEW") return { ok: false, code: "ALREADY_DECIDED", message: "Esta notinha já foi aprovada ou descartada." };

  const accounts = await loadAccounts(tenantId);
  const codeById = new Map(accounts.map((a) => [a.id, a.code]));
  const accountByCode = new Map(accounts.filter((a) => a.active).map((a) => [a.code, a.id]));

  // Itens ainda sem insumo: o dono pediu para criá-los. Nome que já existe (outra caixa/acento) é recusado.
  const prep = prepareNewIngredients(lines, () => crypto.randomUUID());
  if (!prep.ok) return { ok: false, code: "INVALID_PLAN", message: "Há itens com nome de insumo inválido ou com unidades diferentes.", errors: prep.errors };
  const toCreate = prep.created;
  if (toCreate.length > 0) {
    const existing = await db.select({ name: ingredients.name }).from(ingredients).where(eq(ingredients.tenantId, tenantId));
    const taken = new Set(existing.map((e) => normalizeName(e.name)));
    const clash = toCreate.find((c) => taken.has(normalizeName(c.name)));
    if (clash) {
      return { ok: false, code: "INVALID_PLAN", message: `Já existe um insumo chamado "${clash.name}": escolha ele na lista em vez de criar outro.`, errors: [{ index: -1, reason: "NAME_EXISTS" }] };
    }
    if (toCreate.some((c) => !accountByCode.has(c.accountCode))) {
      return { ok: false, code: "NO_ACCOUNT", message: "Uma conta do plano de contas (3.01 ou 3.02) está ausente ou inativa." };
    }
  }
  const effective = prep.lines;

  const ids = [...new Set(effective.flatMap((l) => (!l.ignore && l.ingredientId && !toCreate.some((c) => c.id === l.ingredientId) ? [l.ingredientId] : [])))];
  const found = ids.length
    ? await db
        .select({ id: ingredients.id, baseUnit: ingredients.baseUnit, accountId: ingredients.accountId })
        .from(ingredients)
        .where(and(eq(ingredients.tenantId, tenantId), inArray(ingredients.id, ids)))
    : [];

  const plan = planReceiptApproval({
    draftId: draft.id,
    merchantName: draft.merchantName,
    receiptDate: draft.receiptDate ?? storeDate(new Date()),
    lines: effective,
    ingredients: new Map([
      ...found.map((f) => [f.id, { baseUnit: f.baseUnit, accountCode: codeById.get(f.accountId) ?? "" }] as const),
      ...toCreate.map((c) => [c.id, { baseUnit: c.baseUnit, accountCode: c.accountCode }] as const),
    ]),
  });
  if (!plan.ok) return { ok: false, code: "INVALID_PLAN", message: "Há itens sem vínculo, sem conta ou com conversão inválida.", errors: plan.errors };

  if (plan.entries.some((e) => !accountByCode.has(e.accountCode))) {
    return { ok: false, code: "NO_ACCOUNT", message: "Uma conta do plano de contas (3.01, 3.02 ou 5.06) está ausente ou inativa." };
  }

  // Trava de fechamento: a compra entra na competência da data da notinha (e o estoque junto).
  const today = storeDate(new Date());
  const competenceDate = draft.receiptDate ?? today;
  const open = await assertPeriodsOpen(tenantId, [competenceDate]);
  if (!open.ok) return { ok: false, code: "PERIOD_CLOSED", message: open.error };

  const settled = competenceDate <= today;
  const statements: BatchItem[] = [
    // Insumos novos primeiro: as entradas de estoque abaixo apontam para eles (saldo 0 => custo = custo da compra).
    ...toCreate.map(
      (c) =>
        db.insert(ingredients).values({ id: c.id, tenantId, name: c.name, baseUnit: c.baseUnit, accountId: accountByCode.get(c.accountCode)! }) as unknown as BatchItem,
    ),
    ...purchaseStatements(tenantId, "RECEIPT", draft.id, plan.purchases),
  ];

  for (const entry of plan.entries) {
    statements.push(
      db.insert(financialEntries).values({
        tenantId,
        accountId: accountByCode.get(entry.accountCode)!,
        description: entry.description,
        amountCents: entry.amountCents,
        competenceDate,
        settlementDate: settled ? competenceDate : null,
        status: settled ? "SETTLED" : "PENDING",
        paymentMethod: settled ? payment.method : null,
        sourceType: "RECEIPT",
        sourceId: entry.sourceId,
      }) as unknown as BatchItem,
    );
  }

  // De-para por fornecedor: a próxima notinha do mesmo mercado já vem vinculada.
  const supplierKey = supplierMappingKey(draft);
  for (const line of effective) {
    const item = draft.rawItemsJson[line.index];
    if (line.ignore || !line.ingredientId || !item) continue;
    statements.push(
      db
        .insert(supplierItemMappings)
        .values({
          tenantId,
          supplierCnpj: supplierKey,
          supplierItemCode: itemMappingKey(item),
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
    db
      .update(receiptDrafts)
      .set({ status: "APPROVED", decidedAt: new Date() })
      .where(and(eq(receiptDrafts.id, draft.id), eq(receiptDrafts.tenantId, tenantId), eq(receiptDrafts.status, "PENDING_REVIEW"))) as unknown as BatchItem,
  );

  try {
    await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, code: "ALREADY_DECIDED", message: "Esta notinha já foi aprovada." };
    throw error;
  }

  await invalidateDreCache(tenantId, monthsAffected({ competenceDate, settlementDate: settled ? competenceDate : null }));
  return { ok: true, totalCents: plan.totalCents, purchasedIngredients: plan.purchases.length, createdIngredients: toCreate.length };
}
