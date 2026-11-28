import { z } from "zod";

import { deliveryRulesSchema, storeSettingsSchema } from "@/core/schemas/admin";
import { centsSchema, uuidSchema } from "@/core/schemas/common";
import { productInputSchema } from "@/core/schemas/product";
import type { DeliveryRules } from "@/core/store/delivery-rules";

import { isSafeAvatarUrl } from "./assistant";
import { hasOpeningHours } from "./progress";

/** Etapa 1: identidade e horários. Mesmos campos da tela de Configurações, com endereço obrigatório. */
export const activationIdentitySchema = storeSettingsSchema
  .pick({ name: true, primaryColor: true, minOrderCents: true, estimatedDeliveryMinutes: true, openingHours: true })
  .extend({
    phoneWhatsapp: storeSettingsSchema.shape.phoneWhatsapp.refine((v) => Boolean(v), "Informe o WhatsApp de contato."),
    address: z.string().trim().min(5, "Informe o endereço da loja.").max(200),
  })
  .superRefine((v, ctx) => {
    if (!hasOpeningHours(v.openingHours)) {
      ctx.addIssue({ code: "custom", path: ["openingHours"], message: "Ative ao menos 1 dia com abertura diferente do fechamento." });
    }
  });

export type ActivationIdentityInput = z.input<typeof activationIdentitySchema>;

/**
 * Etapa 2: entrega e retirada OU só retirada. Com entrega o pino é OBRIGATÓRIO (nunca se assume coordenada padrão):
 * a tela só envia depois do dono confirmar o ponto no mapa.
 */
export const activationDeliverySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("PICKUP_ONLY") }),
  z.object({
    mode: z.literal("DELIVERY"),
    city: z.string().trim().min(2, "Informe a cidade.").max(80),
    baseLatitude: z.number().min(-90).max(90),
    baseLongitude: z.number().min(-180).max(180),
    bands: z.array(z.object({ maxKm: z.number().min(0.1).max(100), feeCents: centsSchema })).min(1, "Cadastre ao menos uma faixa.").max(10),
  }),
]);

export type ActivationDeliveryInput = z.input<typeof activationDeliverySchema>;

/** Monta as regras de entrega a partir da etapa 2 (raio = última faixa) e valida com o schema oficial. */
export function buildDeliveryRules(input: Extract<z.output<typeof activationDeliverySchema>, { mode: "DELIVERY" }>, address: string):
  | { ok: true; rules: DeliveryRules }
  | { ok: false; error: string } {
  const bands = [...input.bands].sort((a, b) => a.maxKm - b.maxKm);
  const candidate = {
    restrictToCity: true,
    city: input.city,
    maxRadiusKm: bands[bands.length - 1].maxKm,
    baseAddress: address,
    baseLatitude: input.baseLatitude,
    baseLongitude: input.baseLongitude,
    bands,
  };
  const parsed = deliveryRulesSchema.safeParse(candidate);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Faixas de entrega inválidas." };
  return { ok: true, rules: parsed.data };
}

export const activationPaymentsSchema = z.object({ paymentOnDelivery: z.boolean() });
export const activationPrintSchema = z.object({ choice: z.enum(["THERMAL_AGENT", "BROWSER", "NONE"]) });

/** Cadastro rápido do primeiro produto (a categoria padrão é criada se a loja ainda não tiver nenhuma). */
export const quickProductSchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto.").max(80),
  priceCents: centsSchema.min(1, "Informe o preço."),
  categoryId: uuidSchema.optional(),
  /** Foto opcional (URL do upload, a mesma regra do cadastro completo do cardápio). */
  imageUrl: productInputSchema.shape.imageUrl.refine((v) => v == null || isSafeAvatarUrl(v), "Imagem inválida."),
});

export const DEFAULT_FIRST_CATEGORY = "Cardápio";
