import { describe, expect, it } from "vitest";

import { summarizePayment, type CourierPayment } from "./payment-display";

const base: CourierPayment = { paidOnline: false, label: "", collectCents: 5898, collectMethod: "DÉBITO", changeForCents: null, changeBackCents: null };

describe("summarizePayment", () => {
  it("pago online: não cobrar", () => {
    const s = summarizePayment({ ...base, paidOnline: true, collectCents: 0, collectMethod: null });
    expect(s.kind).toBe("paid");
    expect(s.short).toBe("Pago online");
    if (s.kind === "paid") expect(s.title).toContain("Não cobrar");
  });

  it("débito na máquina", () => {
    const s = summarizePayment(base);
    expect(s.kind).toBe("collect");
    expect(s.short).toBe("Cobrar R$ 58,98 • Débito na máquina");
  });

  it("crédito e cartão sem tipo", () => {
    expect(summarizePayment({ ...base, collectMethod: "CRÉDITO" }).short).toContain("Crédito na máquina");
    expect(summarizePayment({ ...base, collectMethod: null }).short).toContain("Cartão na máquina");
  });

  it("dinheiro com troco", () => {
    const s = summarizePayment({ ...base, collectMethod: "DINHEIRO", collectCents: 5898, changeForCents: 10000, changeBackCents: 4102 });
    expect(s.kind === "collect" && s.cash).toBe(true);
    expect(s.kind === "collect" && s.detail).toBe("Troco para R$ 100,00 • levar R$ 41,02");
  });

  it("dinheiro sem troco", () => {
    const s = summarizePayment({ ...base, collectMethod: "DINHEIRO" });
    expect(s.kind === "collect" && s.detail).toBe("Sem troco");
  });

  it("formata milhar", () => {
    expect(summarizePayment({ ...base, collectCents: 123456 }).short).toContain("R$ 1.234,56");
  });
});
