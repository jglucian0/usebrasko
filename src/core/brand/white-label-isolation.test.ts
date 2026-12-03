/**
 * Loja comum nunca recebe identidade, cor, texto ou regra da loja de marca própria; e a identidade dela só é escrita no
 * tema PASSPORT_TRAVEL.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildStoreBrand, legalContactFromBrand } from "@/core/brand/store-brand";
import { buildThemeCss, deriveStoreTheme, resolveSiteTheme } from "@/core/brand/store-theme";
import { deliveryAreaFor } from "@/core/delivery/area";
import { calculateDeliveryQuote } from "@/core/delivery/quote";
import { storeSettingsSchema } from "@/core/schemas/admin";
import { buildBotBrand } from "@/core/store/bot-brand";
import { resolveDeliveryRules } from "@/core/store/delivery-rules";
import { resolveStoreLinks, storeLinksPage } from "@/core/store/links-page";
import { PASSPORT_DELIVERY_RULES } from "@/core/themes/passport-travel/identity";

const PASSPORT_WORDS = /passaporte|maring[áa]|\bMGA\b|\bSTL\b|carimb|embar(que|cando)|\bvoo\b|milhas?|✈/i;
const PASSPORT_COLORS = /#F59E0B|#D97706|#0B132B|#071329/i;
const store = { name: "Divino Burguer", slug: "divinoburguer", address: "Rua A, 10 - Centro, Manoel Ribas - PR" };

describe("loja comum não herda nada da marca própria", () => {
  it("marca, bot, fidelidade e links automáticos", () => {
    const brand = buildStoreBrand({ ...store, flagship: false });
    const bot = buildBotBrand({ name: store.name, flagship: false, niche: "HAMBURGUERIA", loyalty: null });
    const links = storeLinksPage(null, { flagship: false, phone: "44999990000", address: brand.address, instagramUrl: brand.instagramUrl });
    const everything = JSON.stringify([brand, bot, links, legalContactFromBrand(brand, "44999990000")]);
    expect(everything).not.toMatch(PASSPORT_WORDS);
    expect(brand.footerSeal).toBeNull();
    expect(brand.cnpj).toBeNull();
  });

  it("sem entrega cadastrada: nenhuma cidade, ponto ou faixa de outra loja", () => {
    const rules = resolveDeliveryRules(null, false);
    expect(JSON.stringify(rules)).not.toMatch(PASSPORT_WORDS);
    expect(rules.bands).toEqual([]);
    const quote = calculateDeliveryQuote(-23.4139, -51.9378, "Maringá", deliveryAreaFor(false, rules));
    expect(quote.deliverable).toBe(false);
    expect(resolveDeliveryRules(null, true)).toBe(PASSPORT_DELIVERY_RULES);
  });

  it("o site usa um tema derivado da cor da própria loja", () => {
    const brand = buildStoreBrand({ ...store, flagship: false });
    const theme = resolveSiteTheme({ theme: null, primaryColor: "#1D6F42", brand })!;
    expect(theme.accent).toBe("#1D6F42");
    const css = buildThemeCss(theme);
    expect(css).toContain("--sf-accent:#1D6F42");
    expect(Object.values(theme).join(" ")).not.toMatch(PASSPORT_COLORS);
    // cor escura: texto claro sobre o botão
    expect(theme.onAccent).toBe("#FFFFFF");
    expect(deriveStoreTheme("#FFE08A").onAccent).toBe("#111827");
    // a de marca própria, sem tema cadastrado, fica no desenho original
    expect(resolveSiteTheme({ theme: null, primaryColor: "#f5a623", brand: buildStoreBrand({ ...store, flagship: true }) })).toBeNull();
  });
});

describe("endereço físico desligado (só delivery)", () => {
  it("o endereço some da marca (rodapé, JSON-LD, mapa), inclusive na marca própria", () => {
    for (const flagship of [false, true]) {
      const brand = buildStoreBrand({ ...store, flagship, hasPhysicalAddress: false });
      expect(brand.address).toBeNull();
      expect(brand.mapsQuery).toBe(store.name);
      expect(brand.footerSeal).toBeNull();
      expect(`${brand.mapsQuery} ${flagship ? "" : brand.description}`).not.toContain("Rua A");
    }
  });

  it("os links de mapa não aparecem", () => {
    const links = storeLinksPage(null, { flagship: false, phone: "44999990000", address: store.address, instagramUrl: null }).links;
    const shown = resolveStoreLinks(links, { phone: "44999990000", mapsQuery: store.name, hasPhysicalAddress: false });
    expect(shown.map((l) => l.icon)).toEqual(["menu", "whatsapp"]);
  });
});

describe("Hero é do operador", () => {
  it("o formulário do lojista não consegue gravar textos do Hero", () => {
    const day = { enabled: true, open: "09:00", close: "18:00" };
    const parsed = storeSettingsSchema.parse({
      name: "Loja",
      primaryColor: "#112233",
      minOrderCents: 0,
      autoAcceptOrders: false,
      estimatedDeliveryMinutes: 30,
      openingHours: { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day },
      heroTitle: "invadi",
      heroSubtitle: "invadi",
      heroBadgeText: "invadi",
      heroTheme: "STANDARD_SHOWCASE",
    });
    expect(JSON.stringify(parsed)).not.toContain("invadi");
    expect(parsed).not.toHaveProperty("heroTheme");
  });
});

describe("a identidade da marca própria só é escrita no tema PASSPORT_TRAVEL", () => {
  const SRC = path.resolve(__dirname, "../..");
  /* Lugares que citam a loja de propósito: o tema, o conteúdo do hero, cargas de dados e a transição do CDN. */
  const ALLOWED = [
    /^core\/themes\/passport-travel\//,
    /^components\/storefront\/(heroes\/|destinations\.ts|passport-|digital-boarding-pass)/,
    /^infra\/db\/(seed|seeds\/|migrate-|sync-|add-menu-item)/,
    /^core\/media\//,
    /^core\/store\/maringa-zones\.ts$/,
  ];

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
    });
  }

  const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

  it("nenhum slug, nome ou cidade da marca própria fora dele", () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const relative = path.relative(SRC, file).replace(/\\/g, "/");
      if (ALLOWED.some((rule) => rule.test(relative))) continue;
      withoutComments(readFileSync(file, "utf8"))
        .split("\n")
        .forEach((line) => {
          /* Nomes de arquivos públicos da própria marca e a zona histórica de contingência não são texto ao cliente. */
          const text = line.replace(/logo_passaporteburguer[\w.]*|\/brand\/passaporte[\w.-]*/g, "");
          if (/passaporteburguer|Passaporte Burguer|Maring[áa]-PR|"Maring[áa]/i.test(text)) offenders.push(`${relative}: ${line.trim().slice(0, 140)}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
