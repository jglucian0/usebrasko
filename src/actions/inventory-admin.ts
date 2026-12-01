"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { NfeParseError } from "@/core/fiscal/nfe-xml-parser";
import {
  ingredientCreateSchema,
  ingredientUpdateSchema,
  nfeImportSchema,
  nfePreviewSchema,
  manualPurchaseSchema,
  ownerPhoneSchema,
  receiptApproveSchema,
  recipeSchema,
  stockAdjustSchema,
} from "@/core/inventory/schemas";
import { costCents } from "@/core/inventory/weighted-average";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { chartOfAccounts, ingredients } from "@/infra/db/schema";
import { storeDate } from "@/core/finance/ledger-rules";
import { isUniqueViolation } from "@/infra/db/errors";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { applyMovements } from "@/infra/inventory/stock";
import { importNfe, previewNfe, type ImportResult, type NfePreview } from "@/infra/inventory/purchase";
import { recordManualPurchase } from "@/infra/inventory/manual-purchase";
import { saveRecipe } from "@/infra/inventory/recipes";
import { approveReceiptDraft, rejectReceiptDraft } from "@/infra/receipts/drafts";
import { ownerPhoneTakenByOtherTenant } from "@/infra/receipts/platform-intake";
import { saveOwnerPhone } from "@/infra/receipts/whatsapp-intake";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Estoque e compras: somente OWNER (custo e fornecedores são dado financeiro). */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

/** O insumo precisa apontar para uma conta de CMV (3.xx) ativa do tenant. */
async function cmvAccountOk(tenantId: string, accountId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: chartOfAccounts.id })
    .from(chartOfAccounts)
    .where(
      and(
        eq(chartOfAccounts.id, accountId),
        eq(chartOfAccounts.tenantId, tenantId),
        eq(chartOfAccounts.dreGroup, "CMV"),
        eq(chartOfAccounts.active, true),
      ),
    )
    .limit(1);
  return !!row;
}

const isUnique = isUniqueViolation;

export async function createIngredient(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = ingredientCreateSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await cmvAccountOk(session.tenantId, parsed.data.accountId))) return failure("Escolha uma conta de CMV (3.01 ou 3.02).");
    try {
      const [row] = await db
        .insert(ingredients)
        .values({ ...parsed.data, tenantId: session.tenantId })
        .returning({ id: ingredients.id });
      return success({ id: row.id });
    } catch (error) {
      if (isUnique(error)) return failure("Já existe um insumo com esse nome.");
      throw error;
    }
  });
}

/** Unidade base e saldo não mudam aqui: o saldo só se move pelo Kardex (compra, baixa, perda, contagem). */
export async function updateIngredient(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = ingredientUpdateSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await cmvAccountOk(session.tenantId, parsed.data.accountId))) return failure("Escolha uma conta de CMV (3.01 ou 3.02).");
    const { id, ...rest } = parsed.data;
    try {
      const rows = await db
        .update(ingredients)
        .set(rest)
        .where(and(eq(ingredients.id, id), eq(ingredients.tenantId, session.tenantId)))
        .returning({ id: ingredients.id });
      if (rows.length === 0) return failure("Insumo não encontrado.");
      return success({ id });
    } catch (error) {
      if (isUnique(error)) return failure("Já existe um insumo com esse nome.");
      throw error;
    }
  });
}

export async function saveRecipeAction(input: unknown): Promise<ActionResult<{ saved: true }>> {
  return guardOwner(async (session) => {
    const parsed = recipeSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await saveRecipe(session.tenantId, { kind: parsed.data.kind, id: parsed.data.id, memberIds: parsed.data.memberIds }, parsed.data.lines);
    return result.ok ? success({ saved: true as const }) : failure(result.error);
  });
}

/** Perda/desperdício (saída) ou contagem física (ajusta o saldo para o valor contado), sempre ao custo médio atual. */
export async function adjustStock(input: unknown): Promise<ActionResult<{ changed: boolean }>> {
  return guardOwner(async (session) => {
    const parsed = stockAdjustSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    const [ing] = await db
      .select({ id: ingredients.id, stock: ingredients.currentStockBaseQty, avg: ingredients.averageCostMicro })
      .from(ingredients)
      .where(and(eq(ingredients.id, data.ingredientId), eq(ingredients.tenantId, session.tenantId)))
      .limit(1);
    if (!ing) return failure("Insumo não encontrado.");

    const delta = data.kind === "WASTE" ? -data.qty : data.countedQty - ing.stock;
    if (delta === 0) return success({ changed: false as boolean });

    // Ajuste manual de estoque nasce na data de hoje: trava de fechamento mensal.
    const open = await assertPeriodsOpen(session.tenantId, [storeDate(new Date())]);
    if (!open.ok) return failure(open.error);

    await applyMovements(session.tenantId, [
      {
        ingredientId: ing.id,
        type: data.kind === "WASTE" ? "WASTE_LOSS" : "ADJUSTMENT",
        qtyBaseUnit: delta,
        unitCostMicro: ing.avg,
        totalCostCents: costCents(Math.abs(delta), ing.avg),
        sourceType: "MANUAL",
        sourceId: `manual:${crypto.randomUUID()}`,
      },
    ]);
    return success({ changed: true as boolean });
  });
}

/* ------------------------------ NF-e ------------------------------ */

export async function previewNfeAction(input: unknown): Promise<ActionResult<NfePreview>> {
  return guardOwner(async (session) => {
    const parsed = nfePreviewSchema.safeParse(input);
    if (!parsed.success) return failure("Arquivo inválido ou grande demais.");
    try {
      return success(await previewNfe(session.tenantId, parsed.data.xml));
    } catch (error) {
      if (error instanceof NfeParseError) return failure(error.message);
      throw error;
    }
  });
}

export async function importNfeAction(input: unknown): Promise<ActionResult<Extract<ImportResult, { ok: true }>>> {
  return guardOwner(async (session) => {
    const parsed = nfeImportSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    try {
      const result = await importNfe(session.tenantId, parsed.data.xml, parsed.data.lines, {
        paid: parsed.data.paid,
        settlementDate: parsed.data.settlementDate,
        method: parsed.data.paymentMethod,
      });
      return result.ok ? success(result) : failure(result.message);
    } catch (error) {
      if (error instanceof NfeParseError) return failure(error.message);
      throw error;
    }
  });
}

/* Notinha de compra por foto: conferência humana obrigatória antes de tocar estoque e DRE. */

export async function approveReceiptAction(input: unknown): Promise<ActionResult<{ totalCents: number; createdIngredients: number }>> {
  return guardOwner(async (session) => {
    const parsed = receiptApproveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await approveReceiptDraft(session.tenantId, parsed.data.draftId, parsed.data.lines, { method: parsed.data.paymentMethod });
    if (!result.ok) return failure(result.message);
    return success({ totalCents: result.totalCents, createdIngredients: result.createdIngredients });
  });
}

export async function rejectReceiptAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const id = z.string().uuid().safeParse(input);
    if (!id.success) return failure("Notinha inválida.");
    return (await rejectReceiptDraft(session.tenantId, id.data)) ? success(null) : failure("Esta notinha já foi aprovada ou descartada.");
  });
}

export async function saveOwnerPhoneAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = ownerPhoneSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const digits = parsed.data.phone.replace(/\D/g, "");
    if (digits && (await ownerPhoneTakenByOtherTenant(digits, session.tenantId))) {
      return failure("Este telefone já é o dono de outra loja. Use o seu próprio número.");
    }
    await saveOwnerPhone(session.tenantId, digits || null);
    return success(null);
  });
}

/** Entrada de compra sem nota: estoque + custo médio ponderado + lançamento na DRE (conta do insumo). */
export async function recordPurchaseAction(input: unknown): Promise<ActionResult<{ totalCents: number }>> {
  return guardOwner(async (session) => {
    const parsed = manualPurchaseSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await recordManualPurchase(session.tenantId, parsed.data);
    return result.ok ? success({ totalCents: result.totalCents }) : failure(result.message);
  });
}
