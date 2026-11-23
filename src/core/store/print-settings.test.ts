import { describe, expect, it } from "vitest";

import { DEFAULT_PRINT_SETTINGS, PRINT_FRESH_WINDOW_MS, printReasonFor, resolvePrintSettings, type PrintableOrder, type PrintSettings } from "./print-settings";

const NOW = Date.parse("2026-11-23T20:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const order = (over: Partial<PrintableOrder> = {}): PrintableOrder => ({
  status: "RECEIVED",
  saiposSyncStatus: "SYNCED",
  printedAt: null,
  updatedAt: ago(1),
  ...over,
});
const settings = (over: Partial<PrintSettings> = {}): PrintSettings => ({ ...DEFAULT_PRINT_SETTINGS, mode: "FALLBACK", ...over });

describe("printReasonFor", () => {
  it("desligado nunca imprime", () => {
    expect(printReasonFor(order({ saiposSyncStatus: "FAILED" }), settings({ mode: "OFF" }), NOW)).toBeNull();
  });

  it("contingência: imprime quando o Saipos falhou ou não está configurado", () => {
    expect(printReasonFor(order({ saiposSyncStatus: "FAILED" }), settings(), NOW)).toBe("SAIPOS_FAILED");
    expect(printReasonFor(order({ saiposSyncStatus: "DISABLED" }), settings(), NOW)).toBe("SAIPOS_OFF");
  });

  it("contingência: Saipos sincronizado não imprime", () => {
    expect(printReasonFor(order({ saiposSyncStatus: "SYNCED" }), settings(), NOW)).toBeNull();
  });

  it("pendente só imprime depois da espera configurada (Saipos fora do ar sem dar erro)", () => {
    const pending = (min: number) => order({ saiposSyncStatus: "PENDING", updatedAt: ago(min) });
    expect(printReasonFor(pending(2), settings({ saiposGraceMin: 3 }), NOW)).toBeNull();
    expect(printReasonFor(pending(3), settings({ saiposGraceMin: 3 }), NOW)).toBe("SAIPOS_SLOW");
    expect(printReasonFor(pending(5), settings({ saiposGraceMin: 10 }), NOW)).toBeNull();
  });

  it("todos: imprime qualquer pedido novo, mesmo com o Saipos ok", () => {
    expect(printReasonFor(order({ saiposSyncStatus: "SYNCED" }), settings({ mode: "ALL" }), NOW)).toBe("ALL");
  });

  it("nunca imprime duas vezes", () => {
    expect(printReasonFor(order({ saiposSyncStatus: "FAILED", printedAt: ago(1) }), settings(), NOW)).toBeNull();
    expect(printReasonFor(order({ printedAt: ago(1) }), settings({ mode: "ALL" }), NOW)).toBeNull();
  });

  it("só pedido na cozinha: aguardando pagamento, em rota, entregue e cancelado não imprimem", () => {
    for (const status of ["AWAITING_PAYMENT", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP", "DELIVERED", "CANCELED"]) {
      expect(printReasonFor(order({ status, saiposSyncStatus: "FAILED" }), settings({ mode: "ALL" }), NOW)).toBeNull();
    }
    expect(printReasonFor(order({ status: "PREPARING", saiposSyncStatus: "FAILED" }), settings(), NOW)).toBe("SAIPOS_FAILED");
  });

  it("pedido antigo não imprime (ligar a impressão não despeja o histórico)", () => {
    const old = ago(PRINT_FRESH_WINDOW_MS / 60_000 + 1);
    expect(printReasonFor(order({ saiposSyncStatus: "FAILED", updatedAt: old }), settings(), NOW)).toBeNull();
  });
});

describe("resolvePrintSettings", () => {
  it("sem configuração: desligado com os padrões", () => {
    expect(resolvePrintSettings(null)).toEqual(DEFAULT_PRINT_SETTINGS);
  });

  it("aceita parcial e rejeita lixo", () => {
    expect(resolvePrintSettings({ mode: "FALLBACK" }).mode).toBe("FALLBACK");
    expect(resolvePrintSettings({ mode: "FALLBACK", paperWidth: 90 })).toEqual(DEFAULT_PRINT_SETTINGS);
    expect(resolvePrintSettings({ copies: 9 })).toEqual(DEFAULT_PRINT_SETTINGS);
  });
});
