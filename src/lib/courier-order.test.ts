import { describe, expect, it } from "vitest";

import type { AdminOrderView } from "@/infra/db/admin-orders";

import { routeUrls, toCourierOrder } from "./courier-order";
import { sampleOrderForPrint } from "./print-sample";

const base = (over: Partial<AdminOrderView> = {}): AdminOrderView => ({
  ...sampleOrderForPrint(),
  status: "OUT_FOR_DELIVERY",
  notes: null,
  documentNumber: "12345678901",
  addressSnapshot: {
    street: "Rua das Flores",
    number: "120",
    complement: "Ap 3",
    reference: "Portão azul",
    neighborhood: "Zona 7",
    deliveryZoneId: "z",
    district: "Zona 7",
    postalCode: "87020000",
    latitude: -23.42,
    longitude: -51.93,
    city: "Maringá",
  } as AdminOrderView["addressSnapshot"],
  latitude: -23.42,
  longitude: -51.93,
  ...over,
});

describe("toCourierOrder", () => {
  it("não vaza CPF nem valores internos do pedido", () => {
    const view = toCourierOrder(base(), "c1");
    const json = JSON.stringify(view);
    expect(json).not.toContain("12345678901");
    expect(Object.keys(view)).not.toContain("subtotalCents");
    expect(Object.keys(view)).not.toContain("documentNumber");
  });

  it("Pix/cartão online: nada a cobrar", () => {
    const p = toCourierOrder(base({ paymentMethod: "PIX" }), "c1").payment;
    expect(p.paidOnline).toBe(true);
    expect(p.collectCents).toBe(0);
    expect(p.collectMethod).toBeNull();
  });

  it("dinheiro: cobra o total e calcula o troco a levar", () => {
    const p = toCourierOrder(base({ paymentMethod: "CASH", totalCents: 7000, changeForCents: 10000 }), "c1").payment;
    expect(p.paidOnline).toBe(false);
    expect(p.collectCents).toBe(7000);
    expect(p.collectMethod).toBe("DINHEIRO");
    expect(p.changeForCents).toBe(10000);
    expect(p.changeBackCents).toBe(3000);
  });

  it("dinheiro sem troco", () => {
    const p = toCourierOrder(base({ paymentMethod: "CASH", totalCents: 7000, changeForCents: null }), "c1").payment;
    expect(p.changeBackCents).toBeNull();
  });

  it("cartão na máquina informa débito ou crédito", () => {
    const debit = toCourierOrder(base({ paymentMethod: "CARD_ON_DELIVERY", notes: "Pagamento: cartão de DÉBITO na máquina." }), "c1").payment;
    expect(debit.collectMethod).toBe("DÉBITO");
    expect(debit.label).toMatch(/Débito/);
  });

  it("marca se a entrega já é dele e tira as linhas técnicas da observação", () => {
    const view = toCourierOrder(base({ courierId: "c1", notes: "Pagamento: cartão de DÉBITO na máquina.\nSem campainha" }), "c1");
    expect(view.mine).toBe(true);
    expect(view.obs).toBe("Sem campainha");
    expect(toCourierOrder(base({ courierId: null }), "c1").mine).toBe(false);
    expect(toCourierOrder(base({ courierId: "outro" }), "c1").mine).toBe(false);
  });
});

describe("routeUrls", () => {
  it("com ponto confirmado usa a coordenada", () => {
    const { mapsUrl, wazeUrl } = routeUrls({ street: "X", number: "1", neighborhood: null }, -23.4, -51.9);
    expect(mapsUrl).toContain("destination=-23.4,-51.9");
    expect(wazeUrl).toContain("ll=-23.4,-51.9");
  });

  it("sem ponto usa o endereço escrito, codificado", () => {
    const { mapsUrl } = routeUrls({ street: "Rua A", number: "10", neighborhood: "Zona 7", city: "Maringá" }, null, null);
    expect(mapsUrl).toContain(encodeURIComponent("Rua A, 10, Zona 7, Maringá, PR"));
  });

  it("sem nada devolve nulos", () => {
    expect(routeUrls(null, null, null)).toEqual({ mapsUrl: null, wazeUrl: null });
  });
});
