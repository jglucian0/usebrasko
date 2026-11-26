import { describe, expect, it } from "vitest";

import { buildPreBillEscPos, type PreBillData } from "./escpos-prebill";
import { columnsFor } from "./escpos-ticket";

/** Texto impresso (sem comandos), uma linha por entrada. */
function printableLines(bytes: Uint8Array): string[] {
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x1b) i += bytes[i + 1] === 0x40 ? 1 : 2;
    else if (b === 0x1d && bytes[i + 1] === 0x28) i += 4 + (bytes[i + 3] | (bytes[i + 4] << 8)) - 1;
    else if (b === 0x1d) i += bytes[i + 1] === 0x56 ? 3 : 2;
    else if (b === 0x0a) {
      lines.push(current);
      current = "";
    } else current += String.fromCharCode(b);
  }
  return lines.filter((l) => l.length > 0);
}

const data = (over: Partial<PreBillData> = {}): PreBillData => ({
  storeName: "Passaporte Burguer",
  storePhone: "5544999999999",
  tableLabel: "12",
  waiterName: "Carlos",
  guests: 4,
  openedAt: "2026-11-26T22:00:00Z",
  printedAt: "2026-11-27T00:10:00Z",
  lines: [
    { quantity: 2, name: "X-Burger", totalCents: 6000, addons: ["Bacon"] },
    { quantity: 1, name: "Refrigerante Lata", totalCents: 700, addons: [] },
  ],
  subtotalCents: 6700,
  serviceFeePct: 10,
  serviceFeeCents: 670,
  totalCents: 7370,
  paperWidth: 80,
  codepage: 850,
  ...over,
});

const text = (d: PreBillData) => printableLines(buildPreBillEscPos(d)).join("\n");

describe("pré-conta (conferência) em ESC/POS", () => {
  it("traz mesa, garçom, itens, serviço e total, e avisa que não é documento fiscal", () => {
    const t = text(data());
    expect(t).toContain("CONFERENCIA");
    expect(t).toContain("MESA 12");
    expect(t).toMatch(/Gar.om: Carlos/);
    expect(t).toContain("2x X-Burger");
    expect(t).toContain("+ Bacon");
    expect(t).toContain("R$ 60,00");
    expect(t).toMatch(/Servi.o \(10%\)/);
    expect(t).toContain("R$ 6,70");
    expect(t).toContain("TOTAL");
    expect(t).toContain("R$ 73,70");
    expect(t).toMatch(/N.O . DOCUMENTO FISCAL/i);
  });

  it("sem taxa de serviço não mostra a linha de serviço", () => {
    const t = text(data({ serviceFeePct: 0, serviceFeeCents: 0, totalCents: 6700 }));
    expect(t).not.toMatch(/Servi.o \(/);
    expect(t).toContain("R$ 67,00");
  });

  it("mesas juntas aparecem somadas no cabeçalho", () => {
    expect(text(data({ tableLabel: "12 + 13 + 14" }))).toContain("MESA 12 + 13 + 14");
  });

  it("nenhuma linha passa da largura do papel (58 e 80 mm), nem com nome longo", () => {
    for (const width of [58, 80] as const) {
      const d = data({ paperWidth: width, lines: [{ quantity: 1, name: "Hambúrguer Duplo com Queijo Cheddar e Bacon Especial da Casa", totalCents: 5990, addons: ["Molho verde da casa extra picante"] }] });
      const lines = printableLines(buildPreBillEscPos(d));
      expect(lines.length).toBeGreaterThan(8);
      for (const l of lines) expect(l.length).toBeLessThanOrEqual(columnsFor(width) * 2);
    }
  });

  it("termina cortando o papel", () => {
    const bytes = buildPreBillEscPos(data());
    expect([...bytes].slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });
});
