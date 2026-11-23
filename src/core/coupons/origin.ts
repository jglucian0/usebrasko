/** De onde veio um cupom pessoal (de um cliente só). Deduzido do prefixo do código gerado pelo sistema. */
export type PersonalCouponOrigin = "CAMPAIGN" | "CART" | "MILES" | "OTHER";

export const ORIGIN_LABELS: Record<PersonalCouponOrigin, string> = {
  CAMPAIGN: "Resgate / campanha",
  CART: "Carrinho abandonado",
  MILES: "Milhas",
  OTHER: "Outro",
};

export function personalCouponOrigin(code: string): PersonalCouponOrigin {
  const c = code.toUpperCase();
  if (c.startsWith("VOLTA-") || c.startsWith("FAMILIA-")) return "CAMPAIGN";
  if (c.startsWith("CARRINHO-")) return "CART";
  if (c.startsWith("MILHAS-") || c.startsWith("BENEF-")) return "MILES";
  return "OTHER";
}

export type PersonalCouponStatus = "AVAILABLE" | "USED" | "EXPIRED" | "PAUSED";

/** Situação para a lista: usado vence expirado, que vence pausado. */
export function personalCouponStatus(c: {
  isActive: boolean;
  usedCount: number;
  maxUses: number | null;
  expiresAt: string | null;
}, now: number = Date.now()): PersonalCouponStatus {
  if (c.maxUses !== null && c.usedCount >= c.maxUses) return "USED";
  if (c.expiresAt && new Date(c.expiresAt).getTime() <= now) return "EXPIRED";
  if (!c.isActive) return "PAUSED";
  return "AVAILABLE";
}
