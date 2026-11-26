import { describe, expect, it } from "vitest";

import { sampleOrderForPrint } from "./print-sample";
import { buildTicketEscPos, columnsFor, twoColumns, wrap } from "./escpos-ticket";
import { encodeText, EscPos } from "./escpos";

/** Lê o fluxo ESC/POS e devolve só as linhas de texto (sem os comandos), na largura em colunas da impressora. */
function printableLines(bytes: Uint8Array): string[] {
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x1b) i += bytes[i + 1] === 0x40 ? 1 : 2; // ESC @ | ESC t/a/E n
    else if (b === 0x1d && bytes[i + 1] === 0x28) i += 4 + (bytes[i + 3] | (bytes[i + 4] << 8)) - 1; // GS ( k pL pH ...: QR (comando + dados)
    else if (b === 0x1d) i += bytes[i + 1] === 0x56 ? 3 : 2; // GS V B 0 | GS ! / B n
    else if (b === 0x0a) {
      lines.push(current);
      current = "";
    } else current += String.fromCharCode(b);
  }
  return lines.filter((l) => l.length > 0);
}

const asText = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("encodeText", () => {
  it("ASCII passa igual", () => {
    expect(encodeText("Pedido 12", 850)).toEqual([...Buffer.from("Pedido 12")]);
  });

  it("acentos do português na página 850", () => {
    expect(encodeText("ção", 850)).toEqual([0x87, 0xc6, 0x6f]);
    expect(encodeText("É Â Ó", 850)).toEqual([0x90, 0x20, 0xb6, 0x20, 0xe0]);
  });

  it("acentos na página 1252 (Latin-1)", () => {
    expect(encodeText("ção", 1252)).toEqual([0xe7, 0xe3, 0x6f]);
  });

  it("emoji é descartado e espaço especial vira espaço", () => {
    expect(encodeText("a✈️b", 850)).toEqual([0x61, 0x62]);
    expect(encodeText("a b", 850)).toEqual([0x61, 0x20, 0x62]);
  });

  it("letra fora da página perde o acento em vez de virar lixo", () => {
    expect(encodeText("ů", 850)).toEqual([0x75]);
  });
});

describe("EscPos", () => {
  it("começa reiniciando e escolhendo a página, termina cortando", () => {
    const bytes = [...new EscPos(850).line("oi").cut().bytes()];
    expect(bytes.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 2]);
    expect(bytes.slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });
});

describe("wrap / twoColumns", () => {
  it("quebra por palavra sem passar da largura e parte palavra gigante", () => {
    expect(wrap("hambúrguer artesanal da casa", 12)).toEqual(["hambúrguer", "artesanal da", "casa"]);
    expect(wrap("abcdefghijkl", 5)).toEqual(["abcde", "fghij", "kl"]);
    for (const l of wrap("um texto bem longo para quebrar em varias linhas curtas", 10)) expect(l.length).toBeLessThanOrEqual(10);
  });

  it("valor alinhado à direita na largura exata", () => {
    const [line] = twoColumns("2x X-Burger", "R$ 54,00", 32);
    expect(line).toHaveLength(32);
    expect(line.endsWith("R$ 54,00")).toBe(true);
  });

  it("nome longo quebra e o valor fica na última linha", () => {
    const lines = twoColumns("2x Hambúrguer Duplo com Queijo e Bacon Especial", "R$ 54,00", 32);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.length <= 32)).toBe(true);
    expect(lines[lines.length - 1].endsWith("R$ 54,00")).toBe(true);
  });
});

describe("buildTicketEscPos", () => {
  const base = { storeName: "Passaporte Burguer", storePhone: "5544999999999", etaMinutes: 40, codepage: 850 as const };

  it("traz o que a cozinha precisa e termina cortando", () => {
    const bytes = buildTicketEscPos(sampleOrderForPrint(), { ...base, paperWidth: 80 });
    const text = asText(bytes);
    expect(text).toContain("PEDIDO #0");
    expect(text).toContain("2x Hamb");
    expect(text).toContain("Bacon extra");
    expect(text).toContain("TOTAL (=)");
    expect(text).toContain("R$");
    expect([...bytes].slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });

  it("faixa de contingência aparece no topo", () => {
    const text = asText(buildTicketEscPos(sampleOrderForPrint(), { ...base, paperWidth: 58, notice: "Contingência: Saipos não recebeu" }));
    expect(text.indexOf("CONTING")).toBeGreaterThan(-1);
    expect(text.indexOf("CONTING")).toBeLessThan(text.indexOf("PEDIDO #"));
  });
  it("entrega leva QR nativo com o código da comanda e o código curto em texto", () => {
    const order = { ...sampleOrderForPrint(), deliveryType: "DELIVERY" as const };
    const bytes = buildTicketEscPos(order, { ...base, paperWidth: 80 });
    const text = Buffer.from(bytes).toString("latin1");
    expect(text).toContain(`PB:${order.orderNumber}`);
    expect(text).toContain(`COD. ENTREGADOR: ${order.orderNumber}`);
    const pickup = Buffer.from(buildTicketEscPos({ ...order, deliveryType: "PICKUP" }, { ...base, paperWidth: 80 })).toString("latin1");
    expect(pickup).not.toContain("COD. ENTREGADOR");
  });


  it("nenhuma linha de texto passa da largura do papel", () => {
    for (const width of [58, 80] as const) {
      const lines = printableLines(buildTicketEscPos(sampleOrderForPrint(), { ...base, paperWidth: width, notice: "Contingência: o Saipos NÃO recebeu este pedido" }));
      expect(lines.length).toBeGreaterThan(10);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(columnsFor(width) * (line.startsWith("PEDIDO") ? 2 : 1));
    }
  });
});

describe("comanda de salão (DINE_IN)", () => {
  const dineIn = () => ({
    ...sampleOrderForPrint(new Date("2026-11-26T20:00:00Z")),
    deliveryType: "DINE_IN" as const,
    tableLabel: "12",
    waiterName: "Carlos",
    deliveryFeeCents: 0,
    customerName: "Cliente do salão",
    customerPhone: "00000000000",
    notes: "[Mesa 12] sem cebola",
  });
  const text = (o: ReturnType<typeof dineIn>) => printableLines(buildTicketEscPos(o, { storeName: "Passaporte Burguer", paperWidth: 80, codepage: 850 })).join("\n");

  it("mostra a mesa e o garçom, e não o cliente técnico nem entrega", () => {
    const t = text(dineIn());
    expect(t).toContain("MESA 12");
    expect(t).toMatch(/Gar.om: Carlos/); // "ç" sai em um byte da página 850
    expect(t).not.toContain("Cliente do salão");
    expect(t).not.toContain("00000000000");
    expect(t).not.toContain("ENTREGA");
    expect(t).not.toContain("COD. ENTREGADOR");
    expect(t).not.toContain("Previsão");
  });

  it("a conta fica aberta: não manda cobrar na entrega, não mostra troco e tira o prefixo da mesa das observações", () => {
    const t = text(dineIn());
    expect(t).toContain("CONTA ABERTA NA MESA");
    expect(t).not.toContain("COBRAR NA");
    expect(t).not.toContain("Sem troco");
    expect(t).toContain("OBS: SEM CEBOLA");
    expect(t).not.toContain("[MESA 12]");
  });
});
