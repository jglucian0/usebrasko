import { describe, expect, it } from "vitest";

import {
  chargeMethodLabel,
  formatCep,
  isPaidOnline,
  parseTicketNotes,
  ticketForecast,
  ticketNeighborhood,
  ticketPaymentLabel,
} from "./order-ticket-format";

describe("ticketNeighborhood", () => {
  it("prefere o bairro real (district)", () => {
    expect(ticketNeighborhood({ neighborhood: "Demais bairros de Maringá", district: "Zona 07" })).toBe("Zona 07");
  });
  it("omite o fallback de faixa de frete", () => {
    expect(ticketNeighborhood({ neighborhood: "Demais bairros de Maringá" })).toBeNull();
  });
  it("usa a zona quando ela é um bairro de verdade", () => {
    expect(ticketNeighborhood({ neighborhood: "Zona 05", district: null })).toBe("Zona 05");
  });
});

describe("parseTicketNotes", () => {
  const items = [
    { name: "X-Burger", quantity: 2 },
    { name: "Coca", quantity: 1 },
  ];

  it("remove o texto de pagamento do OBS e detecta débito", () => {
    const r = parseTicketNotes("Pagamento: cartão de DÉBITO na máquina.\nPortão azul", items);
    expect(r.onsiteCard).toBe("DEBIT");
    expect(r.obs).toBe("Portão azul");
  });
  it("não gera OBS quando só havia texto de pagamento", () => {
    const r = parseTicketNotes("Pagamento: cartão de CRÉDITO na máquina.", items);
    expect(r.obs).toBeNull();
    expect(r.onsiteCard).toBe("CREDIT");
  });
  it("atribui a observação ao item correspondente", () => {
    const r = parseTicketNotes("2x X-Burger: sem cebola\nTocar a campainha", items);
    expect(r.itemNotes.get(0)).toEqual(["sem cebola"]);
    expect(r.obs).toBe("Tocar a campainha");
  });
  it("mantém no OBS linhas que não casam com nenhum item", () => {
    expect(parseTicketNotes("3x Outro: x", items).obs).toBe("3x Outro: x");
  });
  it("aceita notas vazias", () => {
    expect(parseTicketNotes(null, items)).toEqual({ obs: null, itemNotes: new Map(), onsiteCard: null });
  });
});

describe("metadados", () => {
  it("formata CEP e previsão", () => {
    expect(formatCep("87020123")).toBe("87020-123");
    expect(formatCep("abc")).toBeNull();
    expect(ticketForecast("2026-11-21T20:00:00.000Z", 40)).toBe("17:40");
    expect(chargeMethodLabel("CARD_ON_DELIVERY", "DEBIT")).toBe("DÉBITO");
    expect(chargeMethodLabel("CASH", null)).toBe("DINHEIRO");
  });
});

describe("pagamento", () => {
  it("rotula a forma exata", () => {
    expect(ticketPaymentLabel("PIX", "DELIVERY", null)).toBe("PIX Online");
    expect(ticketPaymentLabel("CASH", "DELIVERY", null)).toBe("Dinheiro");
    expect(ticketPaymentLabel("CARD_ON_DELIVERY", "DELIVERY", "DEBIT")).toBe("Cartão de Débito na entrega");
    expect(ticketPaymentLabel("CARD_ON_DELIVERY", "DELIVERY", "CREDIT")).toBe("Cartão de Crédito na entrega");
  });
  it("identifica pagamento online", () => {
    expect(isPaidOnline("PIX")).toBe(true);
    expect(isPaidOnline("CREDIT_CARD")).toBe(true);
    expect(isPaidOnline("CASH")).toBe(false);
    expect(isPaidOnline("CARD_ON_DELIVERY")).toBe(false);
  });
});
