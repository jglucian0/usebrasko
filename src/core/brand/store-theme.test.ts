import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildThemeCss, escapeClass, isStorefrontPath, resolveStoreTheme, THEMED_TOKENS, themeVariables, tokenToRule } from "./store-theme";

const ARMAZEM = { accent: "#ABBC96", dark: "#2F3D39", ink: "#27322E", accentDeep: "#5F7550" };

describe("resolveStoreTheme", () => {
  it("aceita o tema completo e o mínimo (destaque + escuro)", () => {
    expect(resolveStoreTheme(ARMAZEM)).toEqual(ARMAZEM);
    expect(resolveStoreTheme({ accent: "#abbc96", dark: "#2f3d39" })).toEqual({ accent: "#abbc96", dark: "#2f3d39" });
  });
  it("nulo, vazio ou cor inválida = sem tema (visual padrão)", () => {
    expect(resolveStoreTheme(null)).toBeNull();
    expect(resolveStoreTheme({})).toBeNull();
    expect(resolveStoreTheme({ accent: "verde", dark: "#2F3D39" })).toBeNull();
    expect(resolveStoreTheme({ accent: "#ABBC96" })).toBeNull();
  });
});

describe("onde o tema vale", () => {
  it("só no site do cliente", () => {
    for (const p of ["/", "/cardapio", "/checkout", "/meus-pedidos", "/milhas", "/mesa/abc", "/cardapio-rapido", "/links", null])
      expect(isStorefrontPath(p), String(p)).toBe(true);
  });
  it("nunca no painel, nos apps da equipe nem nas APIs", () => {
    for (const p of ["/admin", "/admin/pedidos", "/super-admin", "/garcom", "/entregador/login", "/api/track"]) expect(isStorefrontPath(p), p).toBe(false);
  });
  it("não confunde /administracao com /admin", () => {
    expect(isStorefrontPath("/administracao")).toBe(true);
  });
});

describe("tokenToRule", () => {
  it("troca a cor da classe, só dentro de uma loja com tema (seletor com data-store-theme)", () => {
    expect(tokenToRule("bg-[#F59E0B]")).toBe("html[data-store-theme] .bg-\\[\\#F59E0B\\]{background-color:var(--sf-accent)}");
    expect(tokenToRule("text-[#0A2540]")).toBe("html[data-store-theme] .text-\\[\\#0A2540\\]{color:var(--sf-ink)}");
    expect(tokenToRule("bg-[#071329]")).toContain("background-color:var(--sf-dark)");
  });
  it("transparência vira mistura com transparente", () => {
    expect(tokenToRule("bg-[#F59E0B]/15")).toContain("color-mix(in srgb, var(--sf-accent) 15%, transparent)");
    expect(tokenToRule("text-[#0a2540b3]")).toContain("color-mix(in srgb, var(--sf-ink) 70%, transparent)");
  });
  it("tons claros do âmbar viram tons claros do destaque", () => {
    expect(tokenToRule("bg-amber-50")).toContain("color-mix(in srgb, var(--sf-accent) 10%, white)");
    expect(tokenToRule("border-amber-200")).toContain("color-mix(in srgb, var(--sf-accent) 38%, white)");
  });
  it("variantes (hover, focus, after, estado do Radix) mantêm o estado", () => {
    expect(tokenToRule("hover:bg-amber-400")).toContain(":hover{");
    expect(tokenToRule("focus:border-[#F59E0B]")).toContain(":focus{");
    expect(tokenToRule("after:bg-[#0a2540b3]/40")).toContain("::after{");
    expect(tokenToRule("data-[state=checked]:bg-[#F59E0B]")).toContain('[data-state="checked"]{');
  });
  it("anel, sombra e degradê usam as variáveis do Tailwind", () => {
    expect(tokenToRule("focus:ring-[#F59E0B]/30")).toContain("--tw-ring-color:");
    expect(tokenToRule("shadow-amber-500/20")).toContain("--tw-shadow-color:");
    expect(tokenToRule("from-[#071329]/75")).toContain("--tw-gradient-from:");
    expect(tokenToRule("via-[#071329]/25")).toContain("--tw-gradient-stops:");
  });
  it("classe que não é cor do site é ignorada", () => {
    expect(tokenToRule("bg-slate-100")).toBeNull();
    expect(tokenToRule("text-[#FF5A1F]")).toBeNull();
    expect(tokenToRule("p-4")).toBeNull();
  });
});

describe("buildThemeCss", () => {
  const css = buildThemeCss(ARMAZEM);
  it("define as variáveis do tema na raiz marcada e usa as cores informadas", () => {
    expect(css).toContain("html[data-store-theme]{--sf-accent:#ABBC96;--sf-dark:#2F3D39;--sf-ink:#27322E;--sf-accent-deep:#5F7550}");
  });
  it("sem ink/accentDeep eles são derivados das cores principais", () => {
    const vars = themeVariables({ accent: "#ABBC96", dark: "#2F3D39" });
    expect(vars["--sf-ink"]).toContain("#2F3D39");
    expect(vars["--sf-accent-deep"]).toContain("#ABBC96");
  });
  it("toda regra fica sob html[data-store-theme]: sem o atributo nada muda (Passaporte intacta)", () => {
    const rules = css.split("\n").slice(1);
    expect(rules.length).toBeGreaterThan(40);
    for (const rule of rules) expect(rule.startsWith("html[data-store-theme] ")).toBe(true);
  });
  it("não deixa a cor antiga da Passaporte nos valores (só nos nomes de classe escapados)", () => {
    const values = css.split("\n").slice(1).map((rule) => rule.slice(rule.indexOf("{")));
    for (const value of values) expect(value).not.toMatch(/#071329|#F59E0B|#0A2540|#B45309/i);
  });
  it("escapeClass gera um seletor válido", () => {
    expect(escapeClass("hover:bg-[#F59E0B]/10")).toBe("hover\\:bg-\\[\\#F59E0B\\]\\/10");
  });
});

/* -------- Cobertura: toda cor fixa do site precisa estar no tema (senão aparece uma "ilha" âmbar) -------- */

const ROOTS = ["src/components/legal", "src/app/(legal)", "src/components/storefront", "src/components/quick-menu", "src/app/(storefront)", "src/app/(customer)", "src/app/links"];
function sourceFiles(dir: string): string[] {
  const full = path.resolve(process.cwd(), dir);
  let entries: string[];
  try {
    entries = readdirSync(full);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(path.resolve(process.cwd(), p)).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

describe("cobertura do tema sobre o site do cliente", () => {
  const found = new Set<string>();
  for (const file of ROOTS.flatMap(sourceFiles)) {
    const text = readFileSync(path.resolve(process.cwd(), file), "utf8");
    const cls = /[^\s"'`{}]*(?:#071329|#F59E0B|#0A2540|#B45309|#0A162B|#0A162E|#0B132B|#0B1D3D|#13264D|#D4A03E|#92400E|amber-\d+)[^\s"'`{}]*/gi;
    for (const match of text.match(cls) ?? []) found.add(match);
    const named = /(?<![\w-])((?:[a-z-]+:)*(?:text|bg|border|ring|from|to|via|fill|shadow|outline)-(?:gold|ink)(?:\/\d+)?)(?![\w-])/g;
    for (const match of text.matchAll(named)) found.add(match[1]);
  }

  it("encontra as cores fixas do site (a varredura está funcionando)", () => {
    expect(found.size).toBeGreaterThan(40);
  });

  it("toda classe de cor da Passaporte usada no site tem regra no tema", () => {
    const uncovered = [...found].filter((token) => tokenToRule(token) === null);
    expect(uncovered, `classes sem regra no tema: ${uncovered.join(", ")}`).toEqual([]);
  });

  it("a lista de classes do tema cobre todas as usadas (adicionou uma cor nova? inclua em THEMED_TOKENS)", () => {
    const missing = [...found].filter((token) => !THEMED_TOKENS.includes(token));
    expect(missing, `faltam em THEMED_TOKENS: ${missing.join(", ")}`).toEqual([]);
  });
});

describe("variantes compostas", () => {
  it("group-hover, filho ([&_a]) e pseudo-elemento", () => {
    expect(tokenToRule("group-hover:text-amber-400")).toBe("html[data-store-theme] .group:hover .group-hover\\:text-amber-400{color:var(--sf-accent)}");
    expect(tokenToRule("[&_a]:text-amber-400")).toContain(" a{color:var(--sf-accent)}");
    expect(tokenToRule("[&_li]:before:bg-amber-400")).toContain(" li::before{background-color:var(--sf-accent)}");
  });
  it("transparência fracionada /[0.06] vale 6%", () => {
    expect(tokenToRule("bg-amber-400/[0.06]")).toContain("var(--sf-accent) 6%, transparent");
  });
});

describe("tema da equipe (garçom)", () => {
  it("só o app do garçom usa o tema da Brasko; entregador e painel não", async () => {
    const { isBraskoStaffPath } = await import("./store-theme");
    expect(isBraskoStaffPath("/garcom")).toBe(true);
    expect(isBraskoStaffPath("/garcom/login")).toBe(true);
    expect(isBraskoStaffPath("/entregador")).toBe(false);
    expect(isBraskoStaffPath("/admin")).toBe(false);
    expect(isBraskoStaffPath("/garcomx")).toBe(false);
  });
});

describe("tema com escopo (preview do painel)", () => {
  const theme = { accent: "#2F6B3A", dark: "#1B2A1E" };

  it("troca o seletor global pelo escopo informado, sem vazar para o resto da página", () => {
    const css = buildThemeCss(theme, "[data-preview-theme]");
    expect(css).toContain("[data-preview-theme]{--sf-accent:#2F6B3A");
    expect(css).toContain("[data-preview-theme] .bg-");
    expect(css).not.toContain("html[data-store-theme]");
  });

  it("sem escopo continua valendo o tema da página inteira", () => {
    expect(buildThemeCss(theme)).toContain("html[data-store-theme]{--sf-accent:#2F6B3A");
  });
});
