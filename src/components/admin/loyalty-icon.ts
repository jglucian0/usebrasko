import { Coins, Gift, Plane, Star } from "lucide-react";

import type { LoyaltyIcon } from "@/core/loyalty/program";

const ICONS = { star: Star, coins: Coins, gift: Gift, plane: Plane } as const;

/** Ícone lucide do programa de fidelidade da loja (menu lateral e preview do cardápio). */
export function loyaltyIconComponent(icon: LoyaltyIcon) {
  return ICONS[icon] ?? Coins;
}
