import { describe, expect, it } from "vitest";

import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import type { OpeningHours } from "@/core/store/opening-hours";

import {
  artGradient,
  artKindFor,
  fanSlots,
  fanTransform,
  formatMinOrder,
  heroCopy,
  instagramUrl,
  normalizeInstagramHandle,
  pickShowcaseItems,
  resolveHeroTheme,
  showcasePalette,
  todayHoursLabel,
} from "./hero";

const day = (open: string, close: string, enabled = true) => ({ enabled, open, close });
const week = (d: ReturnType<typeof day>): OpeningHours => ({ "0": d, "1": d, "2": d, "3": d, "4": d, "5": d, "6": d });

const product = (id: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id,
  categoryId: "c",
  name: `Produto ${id}`,
  description: null,
  priceCents: 1000,
  imageUrl: null,
  isAvailable: true,
  isFeatured: false,
  sortOrder: 0,
  addonGroups: [],
  ...over,
});
const category = (name: string, products: CatalogProduct[]) => ({ id: name, name, products }) as unknown as CatalogCategory;

describe("resolveHeroTheme", () => {
  it("a vitrine nova só vale quando escolhida de propósito", () => {
    expect(resolveHeroTheme("STANDARD_SHOWCASE")).toBe("STANDARD_SHOWCASE");
    expect(resolveHeroTheme("PASSPORT_TRAVEL")).toBe("PASSPORT_TRAVEL");
  });
  it("sem valor (ou inválido), toda loja usa o hero original", () => {
    expect(resolveHeroTheme(null)).toBe("PASSPORT_TRAVEL");
    expect(resolveHeroTheme(undefined)).toBe("PASSPORT_TRAVEL");
    expect(resolveHeroTheme("INVALIDO")).toBe("PASSPORT_TRAVEL");
  });
});

describe("paleta", () => {
  it("fundo profundo e brilho derivados da cor da loja", () => {
    const p = showcasePalette("#8FA876");
    expect(p.glow).toContain("rgba(143, 168, 118, 0.28)");
    expect(p.base).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    const [r, g, b] = p.base.match(/\d+/g)!.map(Number);
    expect(Math.max(r, g, b)).toBeLessThan(40);
  });
  it("cor inválida cai no âmbar padrão", () => {
    expect(showcasePalette("xyz").glow).toContain("rgba(245, 166, 35");
  });
  it("gradiente do card sem foto varia por posição", () => {
    expect(artGradient("#8FA876", 0)).not.toBe(artGradient("#8FA876", 1));
  });
});

describe("heroCopy", () => {
  const brand = { name: "Armazém Dona Luiza", about: "Faça seu pedido online." };
  it("usa o que a loja cadastrou", () => {
    expect(heroCopy({ heroBadgeText: " Cafeteria • Empório ", heroTitle: "Sabor artesanal", heroSubtitle: "Café." }, brand)).toEqual({
      badge: "Cafeteria • Empório",
      title: "Sabor artesanal",
      subtitle: "Café.",
    });
  });
  it("vazio cai no padrão neutro com o nome da loja", () => {
    expect(heroCopy({ heroBadgeText: "  ", heroTitle: null }, brand)).toEqual({
      badge: null,
      title: "Peça online no Armazém Dona Luiza",
      subtitle: "Faça seu pedido online.",
    });
  });
});

describe("formatMinOrder", () => {
  it("formata em reais e some o mínimo zerado", () => {
    expect(formatMinOrder(1000)).toBe("R$ 10,00");
    expect(formatMinOrder(0)).toBe("Sem mínimo");
    expect(formatMinOrder(null)).toBe("Sem mínimo");
  });
});

describe("instagram", () => {
  it("normaliza @, URL e domínio", () => {
    expect(normalizeInstagramHandle("@minha.loja")).toBe("minha.loja");
    expect(normalizeInstagramHandle("https://www.instagram.com/armazem.dona.luiza/")).toBe("armazem.dona.luiza");
    expect(normalizeInstagramHandle("instagram.com/minhaloja")).toBe("minhaloja");
    expect(normalizeInstagramHandle("nome inválido!")).toBeNull();
    expect(normalizeInstagramHandle("")).toBeNull();
    expect(instagramUrl("@loja")).toBe("https://www.instagram.com/loja");
    expect(instagramUrl(null)).toBeNull();
  });
});

describe("todayHoursLabel", () => {
  // 2026-11-30 é segunda-feira; 15:00Z = 12:00 em Brasília.
  const noon = new Date("2026-11-30T15:00:00Z");
  it("mostra o fechamento do dia", () => {
    expect(todayHoursLabel(week(day("08:00", "19:00")), noon)).toBe("Hoje até 19h");
    expect(todayHoursLabel(week(day("08:00", "23:30")), noon)).toBe("Hoje até 23h30");
  });
  it("dia sem expediente", () => {
    const hours = { ...week(day("08:00", "18:00")), "1": day("08:00", "18:00", false) } as OpeningHours;
    expect(todayHoursLabel(hours, noon)).toBe("Fechado hoje");
  });
  it("expediente que vira a madrugada usa o fechamento dele", () => {
    const lateNight = new Date("2026-12-01T03:10:00Z"); // 00:10 de terça em Brasília
    expect(todayHoursLabel(week(day("18:00", "00:30")), lateNight)).toBe("Hoje até 0h30");
  });
  it("sem horário nenhum, nulo", () => {
    expect(todayHoursLabel(week(day("00:00", "00:00", false)), noon)).toBeNull();
    expect(todayHoursLabel(null, noon)).toBeNull();
  });
});

describe("pickShowcaseItems", () => {
  it("prefere os destaques disponíveis e completa até 3 com os primeiros ativos", () => {
    const cats = [
      category("Cafés", [product("1"), product("2", { isFeatured: true }), product("3", { isFeatured: true, isAvailable: false })]),
      category("Lanches", [product("4"), product("5"), product("6")]),
    ];
    expect(pickShowcaseItems(cats).map((i) => i.product.id)).toEqual(["2", "1", "4"]);
    expect(pickShowcaseItems(cats)[0].categoryName).toBe("Cafés");
  });
  it("sem destaque, usa os primeiros ativos até o limite", () => {
    const cats = [category("A", ["1", "2", "3", "4", "5", "6", "7"].map((id) => product(id)))];
    expect(pickShowcaseItems(cats)).toHaveLength(5);
    expect(pickShowcaseItems(cats, 3)).toHaveLength(3);
  });
  it("cardápio vazio, lista vazia", () => {
    expect(pickShowcaseItems([])).toEqual([]);
  });
});

describe("leque", () => {
  it("o ativo fica no centro; as pontas só existem se houver vizinho", () => {
    expect(fanSlots(5, 2).map((s) => `${s.slot}:${s.index}`).sort()).toEqual(["center:2", "left:1", "right:3"]);
    expect(fanSlots(5, 0).map((s) => s.slot).sort()).toEqual(["center", "right"]);
    expect(fanSlots(5, 4).map((s) => s.slot).sort()).toEqual(["center", "left"]);
    expect(fanSlots(1, 0).map((s) => s.slot)).toEqual(["center"]);
    expect(fanSlots(0, 0)).toEqual([]);
  });
  it("laterais giram -6° e +6°", () => {
    expect(fanTransform("left")).toContain("rotate(-6deg)");
    expect(fanTransform("right")).toContain("rotate(6deg)");
    expect(fanTransform("center")).toContain("rotate(0deg)");
  });
});

describe("artKindFor", () => {
  it("escolhe a ilustração pela categoria e pelo nome", () => {
    expect(artKindFor("Cafés", "Espresso")).toBe("coffee");
    expect(artKindFor("Bebidas", "Kombucha de gengibre")).toBe("leaf");
    expect(artKindFor("Salgados", "Croissant")).toBe("bakery");
    expect(artKindFor("Empório", "Geleia")).toBe("jar");
  });
});
