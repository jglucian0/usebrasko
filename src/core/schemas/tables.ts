import { z } from "zod";

import { cartInputSchema } from "./cart";
import { uuidSchema } from "./common";

export const tableInputSchema = z.object({
  id: uuidSchema.optional(),
  label: z.string().trim().min(1, "Informe o nome da mesa.").max(20, "Nome muito longo (máx. 20)."),
  seats: z.number().int().min(1, "Mínimo 1 lugar.").max(40),
  area: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((v) => (v ? v : null)),
});

export const openTableSchema = z.object({
  tableId: uuidSchema,
  guests: z.number().int().min(1).max(40).default(1),
});

export const placeTableOrderSchema = z.object({
  tableId: uuidSchema,
  items: cartInputSchema,
  notes: z.string().trim().max(500).nullish(),
  guests: z.number().int().min(1).max(40).optional(),
  /** Chave da tentativa: reenvio devolve o pedido já criado. */
  idempotencyKey: z.string().uuid().nullish(),
});

export const billPaymentSchema = z.object({
  method: z.enum(["CASH", "CARD_ON_DELIVERY", "PIX", "CREDIT_CARD"]),
  amountCents: z.number().int().min(1).max(100_000_000),
});

export const closeSessionSchema = z.object({
  sessionId: uuidSchema,
  applyServiceFee: z.boolean(),
  payments: z.array(billPaymentSchema).max(10),
  guests: z.number().int().min(1).max(40).optional(),
});

/** Pedido feito pelo cliente no QR da mesa. O token (36 hex) é o único "login": identifica só aquela mesa. */
export const qrTokenSchema = z.string().regex(/^[0-9a-f]{36}$/, "QR inválido.");

export const qrOrderSchema = z.object({
  token: qrTokenSchema,
  items: cartInputSchema,
  notes: z.string().trim().max(500).nullish(),
  idempotencyKey: z.string().uuid().nullish(),
});

export const qrRequestSchema = z.object({
  token: qrTokenSchema,
  kind: z.enum(["CALL", "BILL"]),
});

export const sessionIdSchema = z.object({ sessionId: uuidSchema });
export const tableIdSchema = z.object({ tableId: uuidSchema });
export const moveSessionSchema = z.object({ sessionId: uuidSchema, toTableId: uuidSchema });
export const tableActiveSchema = z.object({ tableId: uuidSchema, isActive: z.boolean() });
export const assignWaiterSchema = z.object({ sessionId: uuidSchema, waiterId: uuidSchema.nullable() });

export const reservationInputSchema = z.object({
  tableId: uuidSchema,
  customerName: z.string().trim().min(2, "Informe o nome de quem reservou.").max(80),
  phone: z
    .string()
    .trim()
    .max(20)
    .nullish()
    .transform((v) => (v ? v.replace(/\D/g, "") || null : null)),
  guests: z.number().int().min(1).max(40),
  reservedFor: z.string().datetime({ offset: true }),
  notes: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => (v ? v : null)),
});

export const reservationIdSchema = z.object({ reservationId: uuidSchema });

export const mergeTablesSchema = z.object({ sessionId: uuidSchema, tableIds: z.array(uuidSchema).min(1, "Escolha ao menos uma mesa.").max(10) });
export const unmergeTableSchema = z.object({ sessionId: uuidSchema, tableId: uuidSchema });

export const cancelItemSchema = z.object({ itemId: uuidSchema, reason: z.string().max(400) });
export const transferItemsSchema = z.object({ itemIds: z.array(uuidSchema).min(1, "Escolha ao menos um item.").max(50), toSessionId: uuidSchema });
