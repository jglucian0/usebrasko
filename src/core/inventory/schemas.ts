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
  lines: z
    .array(
      z.object({
        ingredientId: uuid,
        netQty: z.number().int().min(1, "A quantidade líquida deve ser maior que zero.").max(1_000_000),
        /** 1,00 = sem perda; 1,25 = 20% de perda. */
        wasteFactor: z.number().min(1, "O fator de correção não pode ser menor que 1,00.").max(10),
      }),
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
