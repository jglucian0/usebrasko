import { beforeEach, describe, expect, it, vi } from "vitest";

const cfg = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/cache/store-cache", () => ({ getCachedStoreConfig: async () => cfg.value }));

import { getPanelBrand } from "./panel-brand";

const config = (over: Record<string, unknown>) => ({
  tenant: { name: "Armazém Dona Luiza", primaryColor: "#112233", whiteLabel: false, loyaltyProgramName: "Pontos", loyaltyUnitLabel: "pontos", loyaltyMode: "CASHBACK", loyaltyIcon: "coins", logoUrl: null, panelLogoUrl: null, ...over },
});

beforeEach(() => {
  cfg.value = null;
});

describe("logo do menu lateral do painel", () => {
  it("usa o logo PRÓPRIO do painel, diferente do cardápio", async () => {
    cfg.value = config({ logoUrl: "https://cdn/cardapio.webp", panelLogoUrl: "https://cdn/painel.webp" });
    expect((await getPanelBrand("t1")).logoUrl).toBe("https://cdn/painel.webp");
  });
  it("sem logo do painel, usa o do cardápio (nada some para lojas que já tinham logo)", async () => {
    cfg.value = config({ logoUrl: "https://cdn/cardapio.webp" });
    expect((await getPanelBrand("t1")).logoUrl).toBe("https://cdn/cardapio.webp");
  });
  it("sem nenhum, não há logo (o menu mostra a inicial)", async () => {
    cfg.value = config({});
    expect((await getPanelBrand("t1")).logoUrl).toBeNull();
  });
});
