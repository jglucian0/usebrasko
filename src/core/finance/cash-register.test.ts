import { describe, expect, it } from "vitest";

import { formatShiftDuration, registerWindow, summarizeRegister } from "./cash-register";

describe("summarizeRegister", () => {
  const sales = [
    { method: "CASH" as const, count: 3, totalCents: 12_000 },
    { method: "PIX" as const, count: 2, totalCents: 8_000 },
    { method: "CREDIT_CARD" as const, count: 1, totalCents: 5_000 },
    { method: "CARD_ON_DELIVERY" as const, count: 1, totalCents: 4_000 },
  ];

  it("saldo final = inicial + entradas por método + suprimentos - saídas", () => {
    const s = summarizeRegister({ openingCents: 10_000, suppliesCents: 2_000, withdrawalsCents: 3_000, sales });
    expect(s.ordersCount).toBe(7);
    expect(s.ordersTotalCents).toBe(29_000);
    expect(s.inflowCents).toBe(31_000);
    expect(s.outflowCents).toBe(3_000);
    expect(s.finalBalanceCents).toBe(38_000);
  });

  it("somente dinheiro em gaveta ignora Pix e cartão", () => {
    const s = summarizeRegister({ openingCents: 10_000, suppliesCents: 2_000, withdrawalsCents: 3_000, sales });
    expect(s.cashSalesCents).toBe(12_000);
    expect(s.cashInDrawerCents).toBe(10_000 + 12_000 + 2_000 - 3_000);
  });

  it("lista todos os meios mesmo sem venda e soma linhas repetidas do mesmo meio", () => {
    const s = summarizeRegister({
      openingCents: 0,
      suppliesCents: 0,
      withdrawalsCents: 0,
      sales: [
        { method: "PIX", count: 1, totalCents: 1_000 },
        { method: "PIX", count: 2, totalCents: 500 },
      ],
    });
    expect(s.lines).toHaveLength(4);
    expect(s.lines.find((l) => l.method === "PIX")).toMatchObject({ count: 3, totalCents: 1_500 });
    expect(s.lines.find((l) => l.method === "CASH")).toMatchObject({ count: 0, totalCents: 0 });
    expect(s.finalBalanceCents).toBe(1_500);
  });
});

describe("registerWindow", () => {
  it("turno aberto passando da meia-noite segue até agora", () => {
    const now = new Date("2026-05-11T03:00:00Z"); // 00:00 de 11/05 em Brasília
    const w = registerWindow("2026-05-10", null, new Date(now.getTime() + 3_600_000));
    expect(w.from.toISOString()).toBe("2026-05-10T03:00:00.000Z");
    expect(w.to.getTime()).toBe(now.getTime() + 3_600_000);
  });

  it("no mesmo dia o fim é o fim do dia", () => {
    const w = registerWindow("2026-05-10", null, new Date("2026-05-10T15:00:00Z"));
    expect(w.to.toISOString()).toBe("2026-05-11T03:00:00.000Z");
  });
});

describe("formatShiftDuration", () => {
  it("formata horas e minutos", () => {
    expect(formatShiftDuration(8_100_000)).toBe("2h 15min");
    expect(formatShiftDuration(45 * 60_000)).toBe("45min");
    expect(formatShiftDuration(-5)).toBe("0min");
  });
});
