import { z } from "zod";

import { couponDiscountCents, pickBestCoupon, type CartCoupon } from "@/core/cart/calculate-cart";
import { findPersonalCoupons, lookupCoupon } from "@/infra/coupons";
import { checkRateLimit } from "@/infra/security/rate-limit";
import { formatCents } from "@/lib/utils";

import { priceCart } from "./order-flow";
import { findCustomer } from "./quick-checkout";
import { quickItemsSchema, resolveQuickItems, type QuickCartResult } from "./quick-cart";
import { verifyWhatsAppToken } from "./session-token";
import { getTenantId } from "./shared";

const bodySchema = z.object({
  token: z.string().min(10).max(2000),
  items: quickItemsSchema,
  /** Código digitado (ou vindo do link). Vazio = só procura os cupons pessoais da conta. */
  code: z.string().trim().max(40).optional(),
  deliveryType: z.enum(["DELIVERY", "PICKUP"]).default("PICKUP"),
  /** Taxa mostrada na tela; só serve para comparar cupons na PRÉVIA. O fechamento recalcula tudo no servidor. */
  feeCents: z.number().int().min(0).max(1_000_000).optional(),
});

export type QuickCouponApplied = {
  code: string;
  /** Desconto nos itens, em centavos (0 quando o cupom é só de frete grátis). */
  discountCents: number;
  freeShipping: boolean;
  /** Item grátis (brinde), para a legenda. */
  giftName: string | null;
  /** Veio da conta do cliente (campanha/milhas/carrinho), sem digitar. */
  personal: boolean;
};

function describe(coupon: CartCoupon, discountCents: number): string {
  const parts: string[] = [];
  if (coupon.freeProductId) parts.push(`${coupon.freeProductName ?? "item"} grátis`);
  else if (discountCents > 0) parts.push(`-${formatCents(discountCents)}`);
  if (coupon.freeShipping) parts.push("frete grátis");
  return parts.join(" + ");
}

/**
 * Prévia do cupom no Cardápio Rápido (nada é gravado): junta os cupons pessoais da conta com o digitado e devolve o
 * que vai valer (um só, o de maior benefício). Autenticada pelo token assinado do WhatsApp.
 */
export async function previewQuickCoupon(raw: unknown): Promise<QuickCartResult> {
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return { status: 400, body: { ok: false, error: "Dados inválidos." } };
  const { token, items: rawItems, code, deliveryType, feeCents } = parsed.data;

  const claims = verifyWhatsAppToken(token);
  if (!claims || (claims.purpose !== "QUICK_MENU" && claims.purpose !== "QUICK_CHECKOUT")) {
    return { status: 401, body: { ok: false, error: "Link inválido ou expirado. Peça um novo no WhatsApp." } };
  }
  const limit = await checkRateLimit({ identifier: claims.phone, route: "quick-coupon", limit: 30, windowSeconds: 600 });
  if (!limit.allowed) return { status: 429, body: { ok: false, error: "Muitas tentativas. Aguarde um pouco." } };

  const tenantId = await getTenantId();
  if (!tenantId) return { status: 500, body: { ok: false, error: "Loja não encontrada." } };

  const resolved = await resolveQuickItems(claims.purpose, claims.phone, rawItems);
  if (!resolved.ok) return { status: resolved.status, body: { ok: false, error: resolved.error } };
  const priced = await priceCart(tenantId, resolved.items, "PICKUP", null, null);
  if (!priced.ok) return { status: 422, body: { ok: false, error: priced.error } };
  const { subtotalCents, lines } = priced.calc;

  const customer = await findCustomer(tenantId, claims.phone);
  const personal = customer ? await findPersonalCoupons(tenantId, customer.id).catch(() => []) : [];
  const candidates: { couponId: string; coupon: CartCoupon; personal: boolean }[] = personal.map((p) => ({ ...p, personal: true }));

  if (code) {
    const typed = await lookupCoupon(tenantId, code, customer?.id ?? null);
    if (!typed.ok) return { status: 200, body: { ok: false, error: typed.error } };
    if (subtotalCents < typed.coupon.minOrderCents) {
      return {
        status: 200,
        body: { ok: false, error: `O cupom ${typed.coupon.code} vale para pedidos a partir de ${formatCents(typed.coupon.minOrderCents)} em itens.` },
      };
    }
    if (typed.coupon.freeProductId && couponDiscountCents(subtotalCents, typed.coupon, lines) === 0) {
      return {
        status: 200,
        body: { ok: false, error: `O cupom ${typed.coupon.code} vale para 1 ${typed.coupon.freeProductName ?? "item específico"} grátis: adicione-o ao pedido.` },
      };
    }
    if (!candidates.some((c) => c.couponId === typed.couponId)) candidates.push({ ...typed, personal: false });
  }

  const best = pickBestCoupon(candidates, subtotalCents, lines, deliveryType === "DELIVERY" ? (feeCents ?? 0) : 0);
  if (!best) return { status: 200, body: { ok: true, applied: null } };

  const { coupon, personal: isPersonal } = best.candidate;
  const discountCents = couponDiscountCents(subtotalCents, coupon, lines);
  const applied: QuickCouponApplied = {
    code: coupon.code,
    discountCents,
    freeShipping: !!coupon.freeShipping,
    giftName: coupon.freeProductId ? (coupon.freeProductName ?? null) : null,
    personal: isPersonal,
  };
  /* Digitou um e outro vale mais: avisa em vez de parecer que o código foi ignorado. */
  const note =
    code && applied.code !== code.trim().toUpperCase().replace(/\s+/g, "")
      ? `Aplicamos ${applied.code} (${describe(coupon, discountCents)}), que rende mais. Só um cupom vale por pedido.`
      : null;
  return { status: 200, body: { ok: true, applied, note } };
}
