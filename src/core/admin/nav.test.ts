import { describe, expect, it } from "vitest";

import { ALL_MODULES, CORE_ONLY_MODULES } from "@/core/store/modules";

import { NAV_SECTIONS, onboardingNavItems, visibleFinanceTabs, visibleNavItems } from "./nav";

const ids = (role: "OWNER" | "KITCHEN", modules: typeof ALL_MODULES) =>
  NAV_SECTIONS.flatMap((s) => visibleNavItems(s, role, modules)).map((i) => i.id);

describe("menu lateral por módulos", () => {
  it("loja nova mostra só o núcleo", () => {
    expect(ids("OWNER", CORE_ONLY_MODULES)).toEqual(["pedidos", "cardapio", "despacho", "financeiro", "entregadores", "clientes", "entregas", "falhas", "config"]);
  });

  it("com tudo ligado mostra todos os itens", () => {
    expect(ids("OWNER", ALL_MODULES)).toEqual(
      expect.arrayContaining(["mesas", "garcons", "entregadores", "marketing", "milhas", "cupons", "estoque"]),
    );
  });

  it("salão desligado esconde Mesas e Garçons", () => {
    const list = ids("OWNER", { ...ALL_MODULES, dineIn: false });
    expect(list).not.toContain("mesas");
    expect(list).not.toContain("garcons");
    expect(list).toContain("marketing");
  });

  it("marketing desligado esconde Marketing, Milhas e Cupons", () => {
    const list = ids("OWNER", { ...ALL_MODULES, marketing: false });
    expect(list).not.toContain("marketing");
    expect(list).not.toContain("milhas");
    expect(list).not.toContain("cupons");
    expect(list).toContain("estoque");
  });

  it("gestão avançada desligada esconde Estoque", () => {
    expect(ids("OWNER", { ...ALL_MODULES, erpFinance: false })).not.toContain("estoque");
  });

  it("cozinha só vê itens sem restrição de dono", () => {
    expect(ids("KITCHEN", ALL_MODULES)).toEqual(["pedidos", "mesas", "cardapio", "despacho"]);
  });

  it("abas avançadas do financeiro somem sem o módulo", () => {
    const tabs = [{ id: "visao" }, { id: "dre" }, { id: "lancamentos" }, { id: "contas" }, { id: "impostos" }, { id: "conciliacao" }];
    expect(visibleFinanceTabs(tabs, CORE_ONLY_MODULES).map((t) => t.id)).toEqual(["visao", "lancamentos", "impostos"]);
    expect(visibleFinanceTabs(tabs, ALL_MODULES)).toHaveLength(6);
    expect(visibleFinanceTabs(tabs, CORE_ONLY_MODULES, "dre").map((t) => t.id)).toContain("dre");
  });
});

describe("menu durante a ativação guiada", () => {
  it("mostra só o essencial, mesmo com todos os módulos ligados", () => {
    const items = NAV_SECTIONS.flatMap((s) => onboardingNavItems(visibleNavItems(s, "OWNER", ALL_MODULES))).map((i) => i.id);
    expect(items).toEqual(["pedidos", "cardapio", "entregas", "config"]);
  });
});
