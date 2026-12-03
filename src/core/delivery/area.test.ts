import { describe, expect, it } from "vitest";

import { areaCityLabel, PASSPORT_DELIVERY_AREA, deliveryAreaFor, deliveryAreaFromRules, parseServiceCity } from "./area";
import { calculateDeliveryQuote } from "./quote";

const ARMAZEM_RULES = {
  city: "Manoel Ribas - PR",
  bands: [
    { maxKm: 5, feeCents: 399 },
    { maxKm: 3, feeCents: 0 },
  ],
  baseAddress: "Rua 7 de Setembro, 957",
  maxRadiusKm: 5,
  baseLatitude: -24.5192,
  baseLongitude: -51.6699,
  restrictToCity: true,
};

describe("parseServiceCity", () => {
  it("aceita hífen, vírgula, sem separador e sem UF", () => {
    expect(parseServiceCity("Manoel Ribas - PR")).toEqual({ name: "Manoel Ribas", uf: "PR" });
    expect(parseServiceCity("Manoel Ribas Pr")).toEqual({ name: "Manoel Ribas", uf: "PR" });
    expect(parseServiceCity("Maringá, PR")).toEqual({ name: "Maringá", uf: "PR" });
    expect(parseServiceCity("Maringá")).toEqual({ name: "Maringá", uf: null });
  });
});

describe("deliveryAreaFromRules", () => {
  it("usa cidade, ponto, raio e faixas (ordenadas) da loja", () => {
    const area = deliveryAreaFromRules(ARMAZEM_RULES);
    expect(area).toMatchObject({ cityKey: "manoel ribas", uf: "PR", maxKm: 5, origin: { lat: -24.5192, lon: -51.6699 } });
    expect(area.tiers).toEqual([{ maxKm: 3, feeCents: 0 }, { maxKm: 5, feeCents: 399 }]);
  });
  it("a marca própria fica com as constantes de sempre, ignorando as regras", () => {
    expect(deliveryAreaFor(true, ARMAZEM_RULES)).toBe(PASSPORT_DELIVERY_AREA);
    expect(deliveryAreaFor(false, ARMAZEM_RULES).cityKey).toBe("manoel ribas");
  });
});

describe("calculateDeliveryQuote com a área da loja", () => {
  const area = deliveryAreaFromRules(ARMAZEM_RULES);
  it("cobra pela faixa da loja", () => {
    // ~0,5 km do ponto da loja = faixa grátis
    expect(calculateDeliveryQuote(-24.5200, -51.6700, "Manoel Ribas", area)).toMatchObject({ deliverable: true, feeCents: 0 });
  });
  it("recusa outra cidade com a mensagem da cidade da loja (não Maringá)", () => {
    const q = calculateDeliveryQuote(-23.42, -51.93, "Maringá", area);
    expect(q).toEqual({ deliverable: false, distanceKm: null, message: "Entregamos apenas em Manoel Ribas-PR." });
  });
  it("acima do raio da loja é fora da área", () => {
    const q = calculateDeliveryQuote(-24.60, -51.67, "Manoel Ribas", area);
    expect(q.deliverable).toBe(false);
  });
  it("sem restringir à cidade aceita endereço de outra cidade dentro do raio", () => {
    const open = deliveryAreaFromRules({ ...ARMAZEM_RULES, restrictToCity: false });
    expect(calculateDeliveryQuote(-24.5200, -51.6700, "Outra", open).deliverable).toBe(true);
  });
  it("sem ponto marcado não entrega (nunca assume uma coordenada)", () => {
    const noPin = deliveryAreaFromRules({ ...ARMAZEM_RULES, baseLatitude: undefined, baseLongitude: undefined });
    expect(calculateDeliveryQuote(-24.52, -51.67, "Manoel Ribas", noPin)).toMatchObject({ deliverable: false });
  });
  it("a área da marca própria continua a histórica", () => {
    expect(calculateDeliveryQuote(-23.4139, -51.9378, "Maringá", PASSPORT_DELIVERY_AREA)).toMatchObject({ deliverable: true, feeCents: 699 });
    expect(calculateDeliveryQuote(-23.4139, -51.9378, "Londrina", PASSPORT_DELIVERY_AREA)).toMatchObject({ deliverable: false, message: "Entregamos apenas em Maringá-PR." });
    expect(areaCityLabel(PASSPORT_DELIVERY_AREA)).toBe("Maringá-PR");
  });
});
