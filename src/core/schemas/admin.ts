import { z } from "zod";

import { phoneInput } from "./auth";
import {
  centsSchema,
  deliveryTypeSchema,
  orderStatusSchema,
  paymentMethodSchema,
  phoneSchema,
  timeSchema,
  uuidSchema,
} from "./common";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z.string().min(1, "Informe a senha.").max(200),
});

const dayHoursSchema = z.object({
  enabled: z.boolean(),
  open: timeSchema,
  close: timeSchema,
});

export const openingHoursSchema = z.object({
  "0": dayHoursSchema,
  "1": dayHoursSchema,
  "2": dayHoursSchema,
  "3": dayHoursSchema,
  "4": dayHoursSchema,
  "5": dayHoursSchema,
  "6": dayHoursSchema,
});

export const storeSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phoneWhatsapp: phoneSchema.nullish(),
  address: z.string().trim().max(200).nullish(),
  logoUrl: z.string().url().nullish(),
  /** Ausente = não mexe no que está salvo. Os textos do Hero NÃO entram aqui: são do operador (código). */
  instagramHandle: z.string().trim().max(60).nullish(),
  /** false = só delivery: o endereço fica interno e não há retirada no balcão. */
  hasPhysicalAddress: z.boolean().optional(),
  /** Telefone/WhatsApp do proprietário: uso interno, nunca aparece em público. */
  ownerPhone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || /^\d{10,13}$/.test(v.replace(/\D/g, "")), "Telefone do proprietário: informe DDD + número.")
    .nullish(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (#RRGGBB)."),
  minOrderCents: centsSchema,
  autoAcceptOrders: z.boolean(),
  estimatedDeliveryMinutes: z.coerce.number().int().min(5).max(240),
  openingHours: openingHoursSchema,
});

/** true = abrir agora, false = fechar agora, null = voltar ao horário automático. */
export const setOpenOverrideSchema = z.object({
  isOpenOverride: z.boolean().nullable(),
});

export const quickEditProductSchema = z.object({
  id: uuidSchema,
  priceCents: centsSchema,
  description: z.string().trim().max(400).nullish(),
});

export const deliveryZoneInputSchema = z.object({
  id: uuidSchema.optional(),
  neighborhood: z.string().trim().min(2).max(80),
  feeCents: centsSchema,
  estimatedMinutes: z.coerce.number().int().min(5).max(240).default(40),
  isActive: z.boolean().default(true),
});

export const advanceOrderSchema = z.object({
  orderId: uuidSchema,
  /** Etapa de destino pretendida (drag-and-drop). Se informada, deve ser exatamente a próxima. */
  toStatus: orderStatusSchema.optional(),
});

export const cancelOrderSchema = z.object({
  orderId: uuidSchema,
  reason: z.string().trim().min(3, "Informe o motivo.").max(200),
});

export const presignedUploadRequestSchema = z.object({
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/avif"]),
  sizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
  folder: z.enum(["products", "logo", "avatar"]).default("products"),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;
export type DeliveryZoneInput = z.infer<typeof deliveryZoneInputSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
export type PresignedUploadRequest = z.infer<typeof presignedUploadRequestSchema>;

/** Pedido lançado manualmente (balcão / WhatsApp) direto na fila da cozinha. */
export const manualOrderSchema = z
  .object({
    channel: z.enum(["COUNTER", "WHATSAPP"]),
    /** Chave da tentativa: reenvio devolve o pedido já criado. */
    idempotencyKey: z.string().uuid().nullish(),
    customerName: z.string().trim().min(2, "Informe o nome.").max(80),
    customerPhone: phoneSchema,
    deliveryType: deliveryTypeSchema,
    neighborhood: z.string().trim().max(80).optional(),
    street: z.string().trim().max(120).optional(),
    number: z.string().trim().max(20).optional(),
    reference: z.string().trim().max(120).optional(),
    deliveryFeeCents: centsSchema.default(0),
    /** Cartão online só nasce no checkout do site (precisa de confirmação do gateway). */
    paymentMethod: paymentMethodSchema.refine((m) => m !== "CREDIT_CARD", "Forma de pagamento inválida."),
    notes: z.string().trim().max(300).optional(),
    items: z
      .array(z.object({ productId: uuidSchema, quantity: z.number().int().min(1).max(50) }))
      .min(1, "Adicione ao menos um item.")
      .max(50),
  })
  .refine((v) => v.deliveryType !== "DELIVERY" || (v.street && v.number && v.neighborhood), {
    message: "Informe rua, número e bairro para entrega.",
    path: ["street"],
  });

export type ManualOrderInput = z.input<typeof manualOrderSchema>;

/* ---------------- Entregas por raio ---------------- */

export const deliveryRulesSchema = z
  .object({
    restrictToCity: z.boolean(),
    city: z.string().trim().min(2, "Informe a cidade.").max(80),
    maxRadiusKm: z.number().min(0.5, "Raio mínimo: 0,5 km.").max(100),
    /** Cópia do endereço da loja (fonte única em Configurações → Loja); o servidor sobrescreve ao salvar. */
    baseAddress: z.string().trim().max(200).default(""),
    baseLatitude: z.number().min(-90).max(90).nullable().optional(),
    baseLongitude: z.number().min(-180).max(180).nullable().optional(),
    bands: z
      .array(
        z.object({
          maxKm: z.number().min(0.1).max(100),
          feeCents: centsSchema,
        }),
      )
      .min(1, "Cadastre ao menos uma faixa.")
      .max(10),
  })
  .superRefine((v, ctx) => {
    v.bands.forEach((band, i) => {
      if (i > 0 && band.maxKm <= v.bands[i - 1].maxKm) {
        ctx.addIssue({ code: "custom", path: ["bands", i, "maxKm"], message: "Faixas devem ter limite crescente." });
      }
    });
    const last = v.bands[v.bands.length - 1];
    if (last && last.maxKm > v.maxRadiusKm) {
      ctx.addIssue({ code: "custom", path: ["bands"], message: "A última faixa não pode passar do raio máximo." });
    }
  });

export type DeliveryRulesInput = z.infer<typeof deliveryRulesSchema>;

/* ---------------- Equipe ---------------- */

export const teamMemberInputSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(80),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z.string().min(8, "A senha deve ter ao menos 8 caracteres.").max(100),
  role: z.enum(["OWNER", "KITCHEN"]),
});

/** Entregador próprio: celular é o usuário; a senha é combinada com a loja (mínimo 6). */
export const courierInputSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(80),
  phone: phoneInput,
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres.").max(100),
});

export const courierActiveSchema = z.object({ id: uuidSchema, isActive: z.boolean() });

export const courierPasswordSchema = z.object({
  id: uuidSchema,
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres.").max(100),
});

export const setTeamMemberActiveSchema = z.object({
  id: uuidSchema,
  isActive: z.boolean(),
});

/** Cupom promocional. PERCENT: value 1–100; FIXED: value em centavos. */
export const couponInputSchema = z
  .object({
    id: uuidSchema.optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Código: 3–20 letras, números, - ou _."),
    type: z.enum(["PERCENT", "FIXED"]),
    /** 0 só é aceito em cupom de frete grátis ou de brinde (sem desconto no valor). */
    value: z.number().int().min(0),
    minOrderCents: centsSchema.default(0),
    maxUses: z.number().int().min(1).max(1_000_000).nullable().default(null),
    isActive: z.boolean().default(true),
    /** Fim da validade (ISO); null = não expira. */
    expiresAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .default(null)
      .transform((v) => (v ? new Date(v) : null)),
    firstOrderOnly: z.boolean().default(false),
    maxUsesPerCustomer: z.number().int().min(1).max(100).nullable().default(null),
    validWeekdays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .nullable()
      .default(null)
      .transform((v) => (v && v.length > 0 && v.length < 7 ? [...new Set(v)].sort((a, b) => a - b) : null)),
    validFromMinute: z.number().int().min(0).max(1439).nullable().default(null),
    validToMinute: z.number().int().min(0).max(1439).nullable().default(null),
    freeShipping: z.boolean().default(false),
    freeProductId: uuidSchema.nullable().default(null),
  })
  .refine((c) => c.type !== "PERCENT" || c.value <= 100, {
    path: ["value"],
    message: "O desconto percentual não pode passar de 100%.",
  })
  .refine((c) => c.value >= 1 || c.freeShipping || !!c.freeProductId, {
    path: ["value"],
    message: "Informe o desconto (ou escolha frete grátis / brinde).",
  })
  .refine((c) => (c.validFromMinute == null) === (c.validToMinute == null), {
    path: ["validToMinute"],
    message: "Informe o horário inicial e o final.",
  })
  .refine((c) => c.validFromMinute == null || c.validFromMinute !== c.validToMinute, {
    path: ["validToMinute"],
    message: "O horário final precisa ser diferente do inicial.",
  });

export const setCouponActiveSchema = z.object({ id: uuidSchema, isActive: z.boolean() });
