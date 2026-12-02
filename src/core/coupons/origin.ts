/** De onde veio um cupom pessoal (de um cliente só). Deduzido do prefixo do código gerado pelo sistema. */
export type PersonalCouponOrigin = "CAMPAIGN" | "CART" | "MILES" | "OTHER";

export const ORIGIN_LABELS: Record<PersonalCouponOrigin, string> = {
  CAMPAIGN: "Resgate / campanha",
  CART: "Carrinho abandonado",
  MILES: "Milhas",
  OTHER: "Outro",
};

/** Nome da origem na tela: a da fidelidade leva a unidade do programa da loja ("Milhas", "Pontos"). */
export function originLabel(origin: PersonalCouponOrigin, loyaltyUnit: string): string {
  return origin === "MILES" ? loyaltyUnit : ORIGIN_LABELS[origin];
}

export function personalCouponOrigin(code: string): PersonalCouponOrigin {
  const c = code.toUpperCase();
  if (/^(VOLTA|FAMILIA|SEGUNDO|BORA)-/.test(c)) return "CAMPAIGN";
  if (c.startsWith("CARRINHO-")) return "CART";
  if (c.startsWith("MILHAS-") || c.startsWith("PREMIO-") || c.startsWith("BENEF-")) return "MILES";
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
