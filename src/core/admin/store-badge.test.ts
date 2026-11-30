import { describe, expect, it } from "vitest";

import { buildStoreBadge, FALLBACK_STORE_COLOR, FALLBACK_STORE_NAME } from "./store-badge";

describe("buildStoreBadge", () => {
  it("usa a logo só quando é https", () => {
    expect(buildStoreBadge({ name: "X", logoUrl: " https://cdn.x/logo.webp " }).logoUrl).toBe("https://cdn.x/logo.webp");
    expect(buildStoreBadge({ name: "X", logoUrl: "javascript:alert(1)" }).logoUrl).toBeNull();
    expect(buildStoreBadge({ name: "X", logoUrl: null }).logoUrl).toBeNull();
  });

  it("usa a inicial, o nome e a cor da loja", () => {
    const badge = buildStoreBadge({ name: "  passaporte Burguer ", color: "#112233", isOpen: true });
    expect(badge).toEqual({ name: "passaporte Burguer", initial: "P", color: "#112233", logoUrl: null, statusLabel: "Aberta" });
  });

  it("mostra Fechada quando a loja está fechada", () => {
    expect(buildStoreBadge({ name: "X", isOpen: false }).statusLabel).toBe("Fechada");
  });

  it("não afirma status enquanto não sabe (carregando)", () => {
    expect(buildStoreBadge({ name: "X", isOpen: null }).statusLabel).toBeNull();
    expect(buildStoreBadge({ name: "X" }).statusLabel).toBeNull();
  });

  it("cai no nome e na cor padrão quando faltam ou são inválidos", () => {
    const badge = buildStoreBadge({ name: "   ", color: "azul" });
    expect(badge.name).toBe(FALLBACK_STORE_NAME);
    expect(badge.initial).toBe("M");
    expect(badge.color).toBe(FALLBACK_STORE_COLOR);
    expect(buildStoreBadge({ name: null, color: null }).name).toBe(FALLBACK_STORE_NAME);
  });

  it("aceita cor curta de 3 dígitos e inicial acentuada", () => {
    const badge = buildStoreBadge({ name: "érica Lanches", color: "#fa0" });
    expect(badge.color).toBe("#fa0");
    expect(badge.initial).toBe("É");
  });
});
