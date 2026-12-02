import { isTravelProgram } from "@/core/miles/tier-labels";

/**
 * Como o programa de fidelidade FALA com o cliente de cada loja: unidade ("milhas", "pontos", "estrelas"),
 * concordância e o tema de viagem (avião). A loja de marca própria (Passaporte) é sempre "milhas". Regra pura.
 */

/** Unidade usada nos textos. Rótulo vazio ou que não é uma palavra (ex.: "R$") cai em "pontos": o saldo é contado em pontos. */
export function customerUnit(unitLabel: string | null | undefined, flagship = false): string {
  if (flagship) return "milhas";
  const unit = (unitLabel ?? "").trim().toLocaleLowerCase("pt-BR");
  return /^\p{L}[\p{L} .-]*$/u.test(unit) ? unit : "pontos";
}

export type UnitWording = {
  unit: string;
  /** Com a inicial maiúscula, para títulos. */
  Unit: string;
  /** "Minhas milhas" x "Meus pontos". */
  mine: "Meus" | "Minhas";
  /** Tema viagem: avião e ✈️. */
  travel: boolean;
};

export function unitWording(unitLabel: string | null | undefined, flagship = false): UnitWording {
  const unit = customerUnit(unitLabel, flagship);
  return {
    unit,
    Unit: unit.charAt(0).toLocaleUpperCase("pt-BR") + unit.slice(1),
    mine: unit.endsWith("as") ? "Minhas" : "Meus",
    travel: isTravelProgram(unit),
  };
}

/** Linha do WhatsApp depois do pagamento. */
export function earnedLine(unitLabel: string, earned: number, balance: number): string {
  const { unit, travel } = unitWording(unitLabel);
  return `\n\nVocê ganhou ${earned.toLocaleString("pt-BR")} ${unit} ${travel ? "✈️" : "🎉"} Seu saldo: ${balance.toLocaleString("pt-BR")} ${unit}.`;
}

/** Prefixo do cupom de resgate que o cliente vê. */
export function rewardCouponPrefix(unitLabel: string): "MILHAS" | "PREMIO" {
  return unitWording(unitLabel).travel ? "MILHAS" : "PREMIO";
}
