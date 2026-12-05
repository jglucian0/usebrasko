/**
 * Contexto do simulador que viaja para /comecar (`?faturamento=20000&clientes=600&ganho=9550`, em reais inteiros).
 * Vem da barra de endereço, então é tratado como digitado pelo visitante: só inteiros dentro de limites. Regra pura.
 */
import { z } from "zod";

import { formatWholeReais } from "./money-input";

const bounded = (max: number) => z.number().int().min(0).max(max);

export const simulationSchema = z.object({
  faturamento: bounded(10_000_000).optional(),
  clientes: bounded(1_000_000).optional(),
  ganho: bounded(10_000_000).optional(),
});

export type Simulation = z.infer<typeof simulationSchema>;

const KEYS = ["faturamento", "clientes", "ganho"] as const;

type Params = Record<string, string | string[] | undefined>;

/** Parâmetro ausente, repetido, negativo ou fora do limite é ignorado; sem nenhum válido, nulo. */
export function parseSimulation(params: Params): Simulation | null {
  const result: Simulation = {};
  for (const key of KEYS) {
    const raw = params[key];
    if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw)) continue;
    const parsed = simulationSchema.shape[key].safeParse(Number(raw));
    if (parsed.success) result[key] = parsed.data;
  }
  return Object.keys(result).length ? result : null;
}

export function signupHref(input: { revenueCents: number; customers: number; gainCents: number }): string {
  const whole = (value: number) => String(Math.max(0, Math.round(value)));
  const query = new URLSearchParams({
    faturamento: whole(input.revenueCents / 100),
    clientes: whole(input.customers),
    ganho: whole(input.gainCents / 100),
  });
  return `/comecar?${query}`;
}

/** Linhas legíveis do diagnóstico, para a tela, o e-mail e a mensagem do WhatsApp. */
export function simulationLines(simulation: Simulation): string[] {
  const lines: string[] = [];
  if (simulation.faturamento !== undefined) lines.push(`Faturamento no delivery: ${formatWholeReais(simulation.faturamento * 100)} por mês`);
  if (simulation.clientes !== undefined) lines.push(`Clientes que já compraram: ${simulation.clientes.toLocaleString("pt-BR")}`);
  if (simulation.ganho !== undefined) lines.push(`Ganho estimado no simulador: ${formatWholeReais(simulation.ganho * 100)} por mês`);
  return lines;
}

/** Troca o texto pronto do link comercial pelo texto com o diagnóstico. */
export function withSimulationMessage(whatsAppLink: string, simulation: Simulation): string {
  const message = ["Olá, Brasko! Fiz o simulador no site e quero receber o diagnóstico.", ...simulationLines(simulation)].join("\n");
  return `${whatsAppLink.split("?")[0]}?text=${encodeURIComponent(message)}`;
}
