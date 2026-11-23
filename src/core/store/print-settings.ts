import { z } from "zod";

/**
 * Impressão automática de comandas (impressora térmica, qualquer marca, USB ou Wi-Fi: quem imprime é o computador
 * da cozinha, pelo driver que ele já tem). A regra de QUAIS pedidos imprimem fica aqui e é pura.
 *
 *  - OFF: não imprime sozinho (só o botão manual da comanda).
 *  - FALLBACK: só o pedido que o Saipos não recebeu (falhou, está fora do ar ou não está configurado).
 *  - ALL: todo pedido novo.
 */
export type PrintMode = "OFF" | "FALLBACK" | "ALL";

export type PrintSettings = {
  mode: PrintMode;
  /** Largura do papel (mm). */
  paperWidth: 58 | 80;
  /** Vias por pedido. */
  copies: number;
  /** Quanto esperar (min) o Saipos receber o pedido antes de imprimir por contingência. */
  saiposGraceMin: number;
  /** Página de código da impressora (acentos): 850 é a mais comum; 1252 se as letras saírem trocadas. Só no agente. */
  codepage: 850 | 1252;
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  mode: "OFF",
  paperWidth: 80,
  copies: 1,
  saiposGraceMin: 3,
  codepage: 850,
};

export const printSettingsSchema = z.object({
  mode: z.enum(["OFF", "FALLBACK", "ALL"]),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  copies: z.number().int().min(1).max(3),
  saiposGraceMin: z.number().int().min(1).max(30),
  codepage: z.union([z.literal(850), z.literal(1252)]),
});

/** Completa o que veio do banco (nulo/parcial/inválido) com os padrões. */
export function resolvePrintSettings(raw: unknown): PrintSettings {
  const merged = { ...DEFAULT_PRINT_SETTINGS, ...(raw && typeof raw === "object" ? (raw as object) : {}) };
  const parsed = printSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_PRINT_SETTINGS };
}

export type PrintReason = "ALL" | "SAIPOS_FAILED" | "SAIPOS_OFF" | "SAIPOS_SLOW";

export const PRINT_REASON_NOTICE: Record<PrintReason, string | null> = {
  ALL: null,
  SAIPOS_FAILED: "CONTINGÊNCIA: o Saipos NÃO recebeu este pedido",
  SAIPOS_OFF: "CONTINGÊNCIA: pedido fora do Saipos",
  SAIPOS_SLOW: "CONTINGÊNCIA: Saipos sem resposta",
};

export type PrintableOrder = {
  status: string;
  saiposSyncStatus: "PENDING" | "SYNCED" | "FAILED" | "DISABLED";
  printedAt: string | null;
  /** Quando o pedido ficou pronto para a cozinha (pago/aceito); usa a última atualização. */
  updatedAt: string;
};

/** Só imprime pedido que acabou de entrar na cozinha: nunca despeja pedidos antigos quando a impressão é ligada. */
export const PRINT_FRESH_WINDOW_MS = 60 * 60_000;

const KITCHEN_NEW = new Set(["RECEIVED", "PREPARING"]);

/** Por que este pedido deve sair na impressora agora? null = não imprimir. */
export function printReasonFor(order: PrintableOrder, settings: PrintSettings, now: number = Date.now()): PrintReason | null {
  if (settings.mode === "OFF" || order.printedAt) return null;
  if (!KITCHEN_NEW.has(order.status)) return null;
  const readyAt = new Date(order.updatedAt).getTime();
  if (!Number.isFinite(readyAt) || now - readyAt > PRINT_FRESH_WINDOW_MS) return null;

  if (settings.mode === "ALL") return "ALL";
  switch (order.saiposSyncStatus) {
    case "FAILED":
      return "SAIPOS_FAILED";
    case "DISABLED":
      return "SAIPOS_OFF";
    case "PENDING":
      return now - readyAt >= settings.saiposGraceMin * 60_000 ? "SAIPOS_SLOW" : null;
    default:
      return null;
  }
}
