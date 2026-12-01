import type { MilesTierName } from "./ledger";

/**
 * Nomes dos níveis do programa de fidelidade. O tema de viagem (Turista, Executiva, Primeira Classe) é do programa
 * "Milhas"; qualquer outro programa (Pontos, Cashback...) usa nomes neutros. Regra pura.
 */
export type TierLabels = Record<MilesTierName, string>;

const TRAVEL: TierLabels = { TURISTA: "Turista", EXECUTIVA: "Executiva", PRIMEIRA_CLASSE: "Primeira Classe" };
const NEUTRAL: TierLabels = { TURISTA: "Básico", EXECUTIVA: "Prata", PRIMEIRA_CLASSE: "Ouro" };

/** O programa é o de milhas (tema viagem)? Mesma regra do ícone de avião: o nome/unidade fala em "milhas". */
export function isTravelProgram(unitOrName: string | null | undefined): boolean {
  return /milha/i.test(unitOrName ?? "");
}

export function tierLabelsFor(unitOrName: string | null | undefined): TierLabels {
  return isTravelProgram(unitOrName) ? TRAVEL : NEUTRAL;
}
