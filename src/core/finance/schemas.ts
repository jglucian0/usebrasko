import { z } from "zod";

import {
  ACCOUNT_NATURES,
  DRE_GROUPS,
  FINANCE_PAYMENT_METHODS,
  MONTH_REGEX,
  isIsoDate,
} from "./chart-of-accounts";

const cents = z.number().int().min(1, "Informe um valor maior que zero.").max(1_000_000_000);
const isoDate = z.string().refine(isIsoDate, "Data inválida.");
export const monthSchema = z.string().regex(MONTH_REGEX, "Mês inválido (AAAA-MM).");

/** Origens que o usuário pode lançar à mão (NFE_XML fica para a importação de notas). */
export const MANUAL_SOURCE_TYPES = ["EXPENSE_MANUAL", "PURCHASE_MANUAL", "CASH_DRAWER"] as const;
export type ManualSourceType = (typeof MANUAL_SOURCE_TYPES)[number];

export const manualEntrySchema = z
  .object({
    accountId: z.string().uuid("Escolha a conta."),
    description: z.string().trim().min(2, "Descreva o lançamento.").max(200),
    amountCents: cents,
    competenceDate: isoDate,
    /** Vazio = ainda não pago (pendente). */
    settlementDate: isoDate.nullable(),
    paymentMethod: z.enum(FINANCE_PAYMENT_METHODS).nullable(),
    sourceType: z.enum(MANUAL_SOURCE_TYPES).default("EXPENSE_MANUAL"),
  })
  .refine((v) => v.settlementDate === null || v.settlementDate >= v.competenceDate || v.sourceType === "CASH_DRAWER", {
    message: "A data do caixa não pode ser anterior à competência.",
    path: ["settlementDate"],
  });
export type ManualEntryInput = z.infer<typeof manualEntrySchema>;

export const updateEntrySchema = z.object({ id: z.string().uuid(), entry: manualEntrySchema });
export const entryIdSchema = z.object({ id: z.string().uuid() });

export const accountInputSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{1,2}\.\d{2,3}$/, "Use o formato 5.07 (grupo.sequência)."),
  name: z.string().trim().min(2, "Informe o nome.").max(80),
  dreGroup: z.enum(DRE_GROUPS),
  nature: z.enum(ACCOUNT_NATURES),
});
export type AccountInput = z.infer<typeof accountInputSchema>;

export const accountUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  active: z.boolean(),
});

export const inventorySchema = z.object({
  month: monthSchema,
  closingStockValueCents: z.number().int().min(0).max(1_000_000_000),
  notes: z.string().trim().max(300).nullable(),
});

const feeRule = z.object({
  /** Pontos-base: 299 = 2,99%. */
  percentBps: z.number().int().min(0).max(2_000),
  fixedCents: z.number().int().min(0).max(10_000),
});
export const financeSettingsSchema = z.object({
  taxRateBps: z.number().int().min(0).max(3_000),
  fees: z.object({ PIX: feeRule, CREDIT_CARD: feeRule, CARD_ON_DELIVERY: feeRule, CASH: feeRule }),
});

export const openShiftSchema = z.object({
  date: isoDate,
  openingCents: z.number().int().min(0).max(100_000_000),
  notes: z.string().trim().max(300).nullable().optional(),
});
/** Suprimento: dinheiro colocado na gaveta durante o turno. */
export const supplySchema = z.object({
  shiftId: z.string().uuid(),
  amountCents: cents,
  reason: z.string().trim().min(2, "Informe o motivo.").max(200),
});
export const closeShiftSchema = z.object({
  date: isoDate,
  countedCents: z.number().int().min(0).max(100_000_000),
  notes: z.string().trim().max(300).nullable(),
});
export const withdrawalSchema = z.object({
  accountId: z.string().uuid("Escolha a conta."),
  description: z.string().trim().min(2).max(200),
  amountCents: cents,
  date: isoDate,
});

export const closeMonthSchema = z.object({ month: monthSchema });
export const reopenMonthSchema = z.object({ month: monthSchema, reason: z.string().trim().min(10, "Explique o motivo (mínimo 10 caracteres).").max(400) });
