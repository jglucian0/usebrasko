import { z } from "zod";

import { FINANCE_PAYMENT_METHODS } from "@/core/finance/chart-of-accounts";

import { BASE_UNITS } from "./units";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ingredientCreateSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(80),
  sku: z.string().trim().max(40).nullable(),
  baseUnit: z.enum(BASE_UNITS),
  minStockBaseQty: z.number().int().min(0).max(2_000_000_000),
  /** Custo médio inicial em micro-centavos por unidade base (0 = ainda não comprado). */
  averageCostMicro: z.number().int().min(0).max(1_000_000_000_000),
  accountId: uuid,
});

export const ingredientUpdateSchema = z.object({
  id: uuid,
  name: z.string().trim().min(2).max(80),
  sku: z.string().trim().max(40).nullable(),
  minStockBaseQty: z.number().int().min(0).max(2_000_000_000),
  accountId: uuid,
  active: z.boolean(),
});

export const recipeSchema = z.object({
  kind: z.enum(["PRODUCT", "ADDON"]),
  id: uuid,
  /** Adicional copiado em vários produtos: todas as cópias iguais (a ficha é gravada em cada uma). */
  memberIds: z.array(uuid).max(300).optional(),
  lines: z
    .array(
      z
        .object({
          /** Insumo OU produto-componente (combo usa a ficha do lanche): exatamente um dos dois. */
          ingredientId: uuid.nullish(),
          componentProductId: uuid.nullish(),
          /** Insumo: quantidade líquida na unidade base. Produto: quantas unidades dele. */
          netQty: z.number().int().min(1, "A quantidade deve ser maior que zero.").max(1_000_000),
          /** 1,00 = sem perda; 1,25 = 20% de perda (não se aplica a produto: vale a ficha dele). */
          wasteFactor: z.number().min(1, "O fator de correção não pode ser menor que 1,00.").max(10),
        })
        .refine((l) => !!l.ingredientId !== !!l.componentProductId, "Escolha um insumo ou um produto em cada linha."),
    )
    .max(60),
});

export const stockAdjustSchema = z.discriminatedUnion("kind", [
  /** Perda/desperdício: quantidade positiva que SAI do estoque. */
  z.object({ kind: z.literal("WASTE"), ingredientId: uuid, qty: z.number().int().min(1).max(2_000_000_000) }),
  /** Contagem física: o saldo passa a ser este valor (a diferença vira ajuste). */
  z.object({ kind: z.literal("COUNT"), ingredientId: uuid, countedQty: z.number().int().min(0).max(2_000_000_000) }),
]);

export const nfeImportSchema = z.object({
  xml: z.string().min(1).max(2_000_000),
  lines: z
    .array(
      z.object({
        lineNumber: z.number().int().min(1),
        ingredientId: uuid.nullable(),
        factor: z.number().positive().max(100_000_000).nullable(),
        ignore: z.boolean(),
      }),
    )
    .min(1)
    .max(500),
  paid: z.boolean(),
  settlementDate: isoDate.nullable(),
  paymentMethod: z.enum(FINANCE_PAYMENT_METHODS).nullable(),
});

export const nfePreviewSchema = z.object({ xml: z.string().min(1).max(2_000_000) });

/** Aprovação de uma notinha de compra (conferência): uma linha por item lido. */
export const receiptApproveSchema = z.object({
  draftId: uuid,
  lines: z
    .array(
      z.object({
        index: z.number().int().min(0),
        ignore: z.boolean(),
        ingredientId: uuid.nullable(),
        factor: z.number().positive().max(100_000_000).nullable(),
        accountCode: z.enum(["3.01", "3.02", "5.06"]).nullable(),
        newIngredient: z
          .object({ name: z.string().trim().min(2).max(80), baseUnit: z.enum(BASE_UNITS), accountCode: z.enum(["3.01", "3.02"]) })
          .nullable()
          .optional(),
        qty: z.number().positive().max(1_000_000),
        unit: z.string().trim().min(1).max(12),
        totalCents: z.number().int().min(0).max(100_000_000),
      }),
    )
    .min(1)
    .max(300),
  paymentMethod: z.enum(FINANCE_PAYMENT_METHODS),
});

export const ownerPhoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || /^\d{10,13}$/.test(v.replace(/\D/g, "")), "Informe DDD + número (ex.: 44 99999-9999)."),
});

/** Compra manual (sem nota): quantidade e valor TOTAL pago na unidade em que foi comprada. */
export const manualPurchaseSchema = z.object({
  ingredientId: uuid,
  qty: z.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(12),
  factor: z.number().positive().max(100_000_000).nullable(),
  totalCents: z.number().int().min(1).max(100_000_000),
  date: isoDate,
  paid: z.boolean(),
  paymentMethod: z.enum(FINANCE_PAYMENT_METHODS).nullable(),
});
