import { describe, expect, it } from "vitest";

import { detectBagAlerts } from "./bag";

describe("detectBagAlerts", () => {
  it("detecta bebida pelo nome, sem acento e em qualquer caixa", () => {
    expect(detectBagAlerts([{ name: "X-Burguer" }, { name: "Guaraná Antarctica 2L" }], null).hasDrink).toBe(true);
    expect(detectBagAlerts([{ name: "Refrigerante Lata" }], null).hasDrink).toBe(true);
    expect(detectBagAlerts([{ name: "Água com gás" }], null).hasDrink).toBe(true);
    expect(detectBagAlerts([{ name: "Coca-Cola" }], null).hasDrink).toBe(true);
  });
  it("não confunde lanche com bebida", () => {
    const r = detectBagAlerts([{ name: "Passaporte Bacon" }, { name: "Batata frita", addons: ["Cheddar"] }], null);
    expect(r).toEqual({ hasDrink: false, hasObs: false, label: null });
  });
  it("observação gera aviso", () => {
    const r = detectBagAlerts([{ name: "X-Salada" }], "  sem cebola ");
    expect(r.hasObs).toBe(true);
    expect(r.label).toBe("📝 Tem observação • Conferir");
  });
  it("bebida e observação juntas", () => {
    expect(detectBagAlerts([{ name: "Suco de laranja" }], "capricha").label).toBe("🥤 Contém bebida • 📝 Tem observação • Conferir");
  });
  it("observação vazia não conta", () => {
    expect(detectBagAlerts([{ name: "X" }], "   ").hasObs).toBe(false);
  });
});
