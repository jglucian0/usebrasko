import { z } from "zod";
import { WAITER_METRICS, type WaiterMetric } from "@/core/tables/waiter-performance";

/**
 * Salão (mesas, QR de mesa e garçons). Desligado por padrão: a loja só delivery não vê nada disso.
 * Regra pura; o banco guarda só o que o dono mudou (jsonb parcial em `store_settings.dine_in_settings`).
 */
export type DineInSettings = {
  /** Liga o módulo de salão (menu Mesas, QR, app do garçom). */
  enabled: boolean;
  /** O cliente pode pedir pelo QR da mesa. */
  qrOrdering: boolean;
  /**
   * O cliente pode ABRIR a mesa pelo QR. Desligado: só pede em mesa que a equipe já abriu
   * (evita pedido de trote por quem só tem a foto do QR).
   */
  qrOpensTable: boolean;
  /** Taxa de serviço (%) sobre os produtos. 0 = não cobra. Em pontos percentuais inteiros (10 = 10%). */
  serviceFeePct: number;
  /** O cliente pode pedir para tirar a taxa de serviço na hora de fechar. */
  serviceFeeOptional: boolean;
  /** Comissão do garçom (%) sobre o que ele vendeu. 0 = sem comissão. */
  waiterCommissionPct: number;
  /** Botões "Chamar garçom" e "Pedir a conta" no QR. */
  callWaiterEnabled: boolean;
  /** Imprime a conferência (pré-conta) sozinha quando alguém pede a conta. Desligada: a maioria das lojas só tem a impressora da cozinha. */
  autoPrintPreBill: boolean;
  /** Avisa a reserva por WhatsApp (confirmação e lembrete), só para quem falou com a loja nas últimas 24 h: sem custo de template. */
  reservationMessages: boolean;
  /** Métricas mostradas no desempenho dos garçons (o dono escolhe). */
  waiterMetrics: WaiterMetric[];
  /** Minutos de mesa ocupada a partir dos quais o painel destaca a mesa. */
  tableTimeAlertMinutes: number;
};

export const DEFAULT_DINE_IN_SETTINGS: DineInSettings = {
  enabled: false,
  qrOrdering: true,
  qrOpensTable: true,
  serviceFeePct: 10,
  serviceFeeOptional: true,
  waiterCommissionPct: 0,
  callWaiterEnabled: true,
  autoPrintPreBill: false,
  reservationMessages: true,
  waiterMetrics: [...WAITER_METRICS],
  tableTimeAlertMinutes: 90,
};

export const dineInSettingsSchema = z.object({
  enabled: z.boolean(),
  qrOrdering: z.boolean(),
  qrOpensTable: z.boolean(),
  serviceFeePct: z.number().int().min(0).max(30),
  serviceFeeOptional: z.boolean(),
  waiterCommissionPct: z.number().int().min(0).max(50),
  callWaiterEnabled: z.boolean(),
  autoPrintPreBill: z.boolean(),
  reservationMessages: z.boolean(),
  waiterMetrics: z.array(z.enum(WAITER_METRICS)).max(WAITER_METRICS.length),
  tableTimeAlertMinutes: z.number().int().min(15).max(480),
});

/** Completa o que veio do banco (nulo/parcial/inválido) com os padrões. */
export function resolveDineInSettings(raw: unknown): DineInSettings {
  const merged = { ...DEFAULT_DINE_IN_SETTINGS, ...(raw && typeof raw === "object" ? (raw as object) : {}) };
  const parsed = dineInSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_DINE_IN_SETTINGS };
}
