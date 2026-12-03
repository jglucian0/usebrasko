import { z } from "zod";
import { readableOn, safePrimaryColor } from "../customer/portal";

/**
 * Tema visual do SITE DO CLIENTE de uma loja (cardápio, checkout, meus pedidos). Regra PURA.
 *
 * O site foi desenhado com as cores da Passaporte (azul-marinho e âmbar) escritas direto nas classes. Em vez de editar
 * cada componente, uma loja COM tema recebe uma folha de estilo que troca essas cores pelas dela; loja SEM tema
 * (a Passaporte e as demais) não recebe nada e fica exatamente como sempre foi.
 *
 * Papéis: `accent` = destaque (botões, "+", chip ativo); `dark` = cabeçalho/rodapé; `ink` = texto escuro;
 * `accentDeep` = o destaque em tom fechado, para texto sobre fundo claro.
 */
const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB.");

export const storeThemeSchema = z.object({
  accent: hex,
  dark: hex,
  ink: hex.optional(),
  accentDeep: hex.optional(),
  /** Texto sobre o destaque (só nos temas derivados da cor da loja). */
  onAccent: hex.optional(),
});
export type StoreTheme = z.infer<typeof storeThemeSchema>;

/** Lê o que veio do banco. Nulo ou inválido = sem tema (visual padrão). */
export function resolveStoreTheme(raw: unknown): StoreTheme | null {
  const parsed = storeThemeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function mixHex(color: string, other: string, amount: number): string {
  const channel = (value: string, i: number) => parseInt(value.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(channel(color, i) * (1 - amount) + channel(other, i) * amount).toString(16).padStart(2, "0")).join("")}`;
}

/** Tema de uma loja que não cadastrou um: tudo sai da cor primária dela (nunca as cores de outra marca). */
export function deriveStoreTheme(primaryColor: string | null | undefined): StoreTheme {
  const accent = safePrimaryColor(primaryColor);
  const dark = mixHex(accent, "#000000", 0.86);
  return { accent, dark, ink: mixHex(accent, "#0b0b0c", 0.9), accentDeep: mixHex(accent, "#000000", 0.5), onAccent: readableOn(accent) };
}

/** Tema que o site do cliente aplica: o cadastrado; senão o derivado. A loja de marca própria sem tema fica no desenho original. */
export function resolveSiteTheme(store: { theme?: StoreTheme | null; primaryColor: string; brand: { flagship: boolean } }): StoreTheme | null {
  if (store.theme) return store.theme;
  return store.brand.flagship ? null : deriveStoreTheme(store.primaryColor);
}

/** Onde o tema vale: o site do cliente. Painel, apps de equipe e APIs nunca recebem o tema da loja. */
const NON_STOREFRONT = ["/admin", "/super-admin", "/garcom", "/entregador", "/api"];
export function isStorefrontPath(pathname: string | null | undefined): boolean {
  const path = pathname ?? "/";
  return !NON_STOREFRONT.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/* ------------------------- Cores originais do site ------------------------- */

type Role = "accent" | "dark" | "ink" | "accentDeep";
type Color = { role: Role; /** 0–100: mistura com branco (tons claros do destaque). */ tint?: number; alpha?: number };

/** O que cada cor fixa do site significa. */
function colorOf(raw: string): Color | null {
  const key = raw.toLowerCase();
  switch (key) {
    case "[#f59e0b]":
    case "amber-400":
    case "amber-500":
      return { role: "accent" };
    case "[#071329]":
    case "[#0b1d3d]":
    case "[#0a162b]":
    case "[#0a162e]":
    case "[#0b132b]":
    case "[#13264d]":
      return { role: "dark" };
    case "gold":
    case "[#d4a03e]":
    case "[#d98a09]":
    case "[#e08f0a]":
      return { role: "accent" };
    case "ink":
      return { role: "ink" };
    case "[#92400e]":
      return { role: "accentDeep" };
    case "[#0a2540]":
      return { role: "ink" };
    case "[#0a2540b3]":
      return { role: "ink", alpha: 70 };
    case "[#b45309]":
    case "amber-600":
    case "amber-900":
    case "amber-950":
      return { role: "accentDeep" };
    case "amber-50":
      return { role: "accent", tint: 10 };
    case "amber-100":
      return { role: "accent", tint: 22 };
    case "amber-200":
      return { role: "accent", tint: 38 };
    case "amber-300":
      return { role: "accent", tint: 60 };
    default:
      return null;
  }
}

const VAR: Record<Role, string> = { accent: "var(--sf-accent)", dark: "var(--sf-dark)", ink: "var(--sf-ink)", accentDeep: "var(--sf-accent-deep)" };

function cssColor(color: Color, alpha?: number): string {
  const base = VAR[color.role];
  // Tom claro do destaque: mistura com branco (amber-50 vira um verde bem clarinho, etc.).
  const tinted = color.tint !== undefined ? `color-mix(in srgb, ${base} ${color.tint}%, white)` : base;
  const percent = alpha ?? color.alpha;
  return percent !== undefined && percent < 100 ? `color-mix(in srgb, ${tinted} ${percent}%, transparent)` : tinted;
}

/** Seletor padrão do tema: a página inteira do site (o <html> recebe data-store-theme). */
export const THEME_SCOPE = "html[data-store-theme]";

/* --------------------------------- Classes --------------------------------- */

/** Variantes que viram pseudo-classe/elemento no fim do seletor. */
const PSEUDO: Record<string, string> = {
  hover: ":hover",
  focus: ":focus",
  "focus-visible": ":focus-visible",
  after: "::after",
  before: "::before",
  "data-[state=checked]": '[data-state="checked"]',
};

const TOKEN = /^(?<variants>(?:(?:hover|focus-visible|focus|after|before|group-hover|data-\[state=checked\]|\[&_[a-z]+\]):)*)(?<util>text|bg|border|ring|fill|accent|from|via|to|shadow|outline)-(?<color>\[#[0-9a-fA-F]{6,8}\]|amber-\d{2,3}|gold|ink)(?:\/(?<alpha>\d{1,3}|\[\d*\.?\d+\]))?$/;

/** Escapa o nome da classe para usar como seletor CSS (o Tailwind gera nomes com [ ] # : /). */
export function escapeClass(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}

function declarations(util: string, value: string): string | null {
  switch (util) {
    case "text":
      return `color:${value}`;
    case "bg":
      return `background-color:${value}`;
    case "border":
      return `border-color:${value}`;
    case "fill":
      return `fill:${value}`;
    case "accent":
      return `accent-color:${value}`;
    case "outline":
      return `outline-color:${value}`;
    case "ring":
      return `--tw-ring-color:${value}`;
    case "shadow":
      return `--tw-shadow-color:${value};--tw-shadow:var(--tw-shadow-colored)`;
    case "from":
      return `--tw-gradient-from:${value} var(--tw-gradient-from-position);--tw-gradient-to:color-mix(in srgb, ${value} 0%, transparent) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)`;
    case "via":
      return `--tw-gradient-stops:var(--tw-gradient-from),${value} var(--tw-gradient-via-position),var(--tw-gradient-to)`;
    case "to":
      return `--tw-gradient-to:${value} var(--tw-gradient-to-position)`;
    default:
      return null;
  }
}

/**
 * Regra CSS que troca UMA classe de cor do site pela cor do tema; nulo se a classe não é uma das cores da Passaporte
 * (ou usa um formato que o gerador não conhece: o teste de cobertura acusa).
 */
export function tokenToRule(token: string, scope: string = THEME_SCOPE): string | null {
  const match = TOKEN.exec(token);
  if (!match?.groups) return null;
  const color = colorOf(match.groups.color);
  if (!color) return null;
  const alphaRaw = match.groups.alpha;
  // "/15" = 15%; "/[0.06]" = 6%.
  const alpha = alphaRaw === undefined ? undefined : alphaRaw.startsWith("[") ? Math.round(Number(alphaRaw.slice(1, -1)) * 10000) / 100 : Number(alphaRaw);
  const decl = declarations(match.groups.util, cssColor(color, alpha));
  if (!decl) return null;

  // O seletor é montado variante a variante: "group-hover" põe o grupo na frente, "[&_a]" desce para o filho, o resto é pseudo.
  let prefix = "";
  let selector = `.${escapeClass(token)}`;
  for (const variant of match.groups.variants.split(":").filter(Boolean)) {
    if (variant === "group-hover") prefix = ".group:hover ";
    else if (variant.startsWith("[&_")) selector += ` ${variant.slice(3, -1)}`;
    else selector += PSEUDO[variant] ?? "";
  }
  return `${scope} ${prefix}${selector}{${decl}}`;
}

/** As classes de cor que o site usa (alimentada pelo teste de cobertura, que varre os arquivos do site). */
export const THEMED_TOKENS: readonly string[] = [
  "text-[#0A2540]", "bg-[#F59E0B]", "text-[#F59E0B]", "bg-[#071329]", "bg-amber-50", "border-[#F59E0B]", "focus:border-[#F59E0B]",
  "focus:ring-[#F59E0B]/30", "hover:text-[#0A2540]", "text-amber-900", "bg-[#0A2540]", "border-amber-200", "text-amber-400",
  "text-[#071329]", "hover:text-amber-400", "text-[#B45309]", "border-[#0A2540]", "hover:border-[#F59E0B]", "bg-amber-400/10",
  "fill-[#F59E0B]", "focus-visible:ring-[#F59E0B]", "data-[state=checked]:bg-[#F59E0B]", "hover:border-amber-400/50",
  "hover:bg-[#0A2540]/90", "border-amber-500", "bg-[#F59E0B]/10", "bg-[#F59E0B]/15", "border-amber-400/40", "text-amber-300",
  "bg-amber-100", "bg-amber-500", "border-[#F59E0B]/60", "from-[#071329]/75", "via-[#071329]/25", "text-amber-950",
  "hover:bg-[#F59E0B]/10", "border-[#F59E0B]/50", "text-[#0a2540b3]", "after:bg-[#0a2540b3]/40", "border-[#F59E0B]/40",
  "ring-[#F59E0B]/30", "text-amber-100", "hover:bg-amber-400/20", "hover:bg-amber-50", "accent-[#F59E0B]", "bg-[#0A2540]/10",
  "text-[#0A2540]/70", "bg-amber-50/40", "bg-amber-500/20", "text-amber-500", "bg-amber-400", "text-amber-600", "bg-amber-200/70",
  "focus-visible:outline-amber-400", "border-amber-400", "shadow-amber-500/20", "hover:bg-amber-400", "hover:bg-[#F59E0B]", "hover:text-[#0A162B]",
  // Cores nomeadas do Tailwind (gold, ink) e tons escuros/dourados avulsos.
  "border-[#D4A03E]/30", "border-[#D4A03E]/20", "bg-[#0A162B]", "text-[#0A162B]", "hover:text-gold", "text-gold", "bg-gold",
  "text-ink", "text-gold/70", "text-gold/80", "bg-ink/10", "bg-ink/5", "text-ink/45", "text-ink/30", "ring-ink/10",
  "text-[#92400E]", "from-[#13264D]", "to-[#0A162E]", "focus-visible:ring-gold", "bg-gold/30", "text-[#0B132B]",
  "bg-[#0B132B]", "text-[#0B132B]/70",
  // Páginas legais (termos e privacidade).
  "from-[#0b1d3d]", "to-[#071329]", "border-amber-400/30", "text-amber-400/70", "group-hover:text-amber-400", "border-amber-400/20",
  "bg-amber-400/[0.06]", "bg-amber-400/[0.07]", "[&_a]:text-amber-400", "[&_li]:before:bg-amber-400",
];

/** Variáveis do tema. O que o dono/operador não informou é derivado das cores principais. */
export function themeVariables(theme: StoreTheme): Record<string, string> {
  return {
    "--sf-accent": theme.accent,
    "--sf-dark": theme.dark,
    "--sf-ink": theme.ink ?? `color-mix(in srgb, ${theme.dark} 75%, black)`,
    "--sf-accent-deep": theme.accentDeep ?? `color-mix(in srgb, ${theme.accent} 50%, black)`,
  };
}

/** Folha de estilo completa do tema, para colocar no <head> do site da loja. */
export function buildThemeCss(theme: StoreTheme, scope: string = THEME_SCOPE): string {
  const vars = Object.entries(themeVariables(theme))
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  const rules = THEMED_TOKENS.map((token) => tokenToRule(token, scope)).filter((rule): rule is string => rule !== null);
  // O carimbo do "passaporte" no lugar da foto é identidade da Passaporte: em loja com tema fica só o fundo neutro.
  rules.push(`${scope} .lucide-stamp{display:none}`);
  // Texto sobre botões na cor da loja: preto ou branco conforme o contraste (a cor pode ser escura).
  if (theme.onAccent) {
    for (const accentClass of ["bg-[#F59E0B]", "bg-amber-400", "bg-amber-500"]) {
      rules.push(`${scope} .${escapeClass(accentClass)}{color:${theme.onAccent}}`);
      for (const ink of ["text-[#0A2540]", "text-[#071329]", "text-[#0A162B]", "text-[#0B132B]", "text-amber-950"]) {
        rules.push(`${scope} .${escapeClass(accentClass)}.${escapeClass(ink)}{color:${theme.onAccent}}`);
      }
    }
  }
  // O logo da loja com tema (cores próprias) vai direto no cabeçalho, sem a placa branca que serve aos logos sem tema.
  // Brilho âmbar atrás do conteúdo (página de links): é da Passaporte, loja com tema não tem.
  rules.push(`${scope} .store-glow{display:none}`);
  rules.push(`${scope} .store-logo-plate{background-color:transparent;padding:0}`);
  return `${scope}{${vars}}\n${rules.join("\n")}`;
}

/** Identidade da Brasko (laranja + grafite) aplicada ao cardápio embutido no app do garçom, que é da equipe e não da loja. */
export const BRASKO_STAFF_THEME: StoreTheme = { accent: "#FF5A1F", dark: "#121417", ink: "#1B1F25", accentDeep: "#B83A0D" };

/** Páginas de equipe que reaproveitam o cardápio do site e por isso ganham o tema da Brasko. */
export function isBraskoStaffPath(pathname: string | null | undefined): boolean {
  const path = pathname ?? "";
  return path === "/garcom" || path.startsWith("/garcom/");
}
