import { describe, expect, it } from "vitest";

import { activationDeliverySchema, activationIdentitySchema, buildDeliveryRules, quickProductSchema } from "./schemas";

const day = { enabled: true, open: "18:00", close: "23:00" };
const off = { enabled: false, open: "18:00", close: "23:00" };
const hours = { "0": off, "1": day, "2": off, "3": off, "4": off, "5": off, "6": off };
const identity = { name: "Loja", phoneWhatsapp: "(44) 99833-3450", address: "Rua A, 10 - Centro", primaryColor: "#ff6600", minOrderCents: 2000, estimatedDeliveryMinutes: 40, openingHours: hours };

describe("activationIdentitySchema", () => {
  it("aceita dados completos", () => {
    expect(activationIdentitySchema.safeParse(identity).success).toBe(true);
  });
  it("exige WhatsApp e endereço", () => {
    expect(activationIdentitySchema.safeParse({ ...identity, phoneWhatsapp: "" }).success).toBe(false);
    expect(activationIdentitySchema.safeParse({ ...identity, address: " " }).success).toBe(false);
  });
  it("exige um dia ativo com abertura diferente do fechamento", () => {
    const none = { ...hours, "1": off };
    expect(activationIdentitySchema.safeParse({ ...identity, openingHours: none }).success).toBe(false);
    const same = { ...hours, "1": { enabled: true, open: "10:00", close: "10:00" } };
    expect(activationIdentitySchema.safeParse({ ...identity, openingHours: same }).success).toBe(false);
  });
});

describe("activationDeliverySchema", () => {
  it("retirada não pede mais nada", () => {
    expect(activationDeliverySchema.safeParse({ mode: "PICKUP_ONLY" }).success).toBe(true);
  });
  it("entrega exige o pino (nunca assume coordenada padrão)", () => {
    expect(activationDeliverySchema.safeParse({ mode: "DELIVERY", city: "Maringá - PR", bands: [{ maxKm: 5, feeCents: 500 }] }).success).toBe(false);
    expect(activationDeliverySchema.safeParse({ mode: "DELIVERY", city: "Maringá - PR", baseLatitude: -23.4, baseLongitude: -51.9, bands: [{ maxKm: 5, feeCents: 500 }] }).success).toBe(true);
  });
});

describe("buildDeliveryRules", () => {
  const base = { mode: "DELIVERY" as const, city: "Maringá - PR", baseLatitude: -23.4, baseLongitude: -51.9 };
  it("ordena as faixas e usa a última como raio", () => {
    const r = buildDeliveryRules({ ...base, bands: [{ maxKm: 8, feeCents: 900 }, { maxKm: 3, feeCents: 500 }] }, "Rua A, 10 - Centro");
    expect(r.ok && r.rules.maxRadiusKm).toBe(8);
    expect(r.ok && r.rules.bands.map((b) => b.maxKm)).toEqual([3, 8]);
    expect(r.ok && r.rules.baseLatitude).toBe(-23.4);
  });
  it("recusa faixas repetidas", () => {
    const r = buildDeliveryRules({ ...base, bands: [{ maxKm: 3, feeCents: 500 }, { maxKm: 3, feeCents: 600 }] }, "Rua A, 10 - Centro");
    expect(r.ok).toBe(false);
  });
});

describe("quickProductSchema", () => {
  it("exige nome e preço maior que zero", () => {
    expect(quickProductSchema.safeParse({ name: "X-Burger", priceCents: 2590 }).success).toBe(true);
    expect(quickProductSchema.safeParse({ name: "X", priceCents: 2590 }).success).toBe(false);
    expect(quickProductSchema.safeParse({ name: "X-Burger", priceCents: 0 }).success).toBe(false);
  });
  it("foto é opcional e valida a URL", () => {
    expect(quickProductSchema.safeParse({ name: "X-Burger", priceCents: 2590, imageUrl: null }).success).toBe(true);
    expect(quickProductSchema.safeParse({ name: "X-Burger", priceCents: 2590, imageUrl: "https://cdn.exemplo.com/x.webp" }).success).toBe(true);
    expect(quickProductSchema.safeParse({ name: "X-Burger", priceCents: 2590, imageUrl: "javascript:alert(1)" }).success).toBe(false);
  });
});
