/**
 * Contraste e luminância (WCAG 2.x) e a paleta do "fundo claro" do hero. Funções puras.
 *
 * O site nasceu sobre fundo escuro. Uma loja que cadastra uma cor de fundo CLARA (creme, off-white) ganha textos
 * escuros e cartões claros; sem cor de fundo, ou com cor escura, nada muda.
 */

export type Rgb = [number, number, number];

/** "#abc" ou "#aabbcc" (com ou sem "#"); qualquer outra coisa é nula. */
export function parseHexColor(value: string | null | undefined): Rgb | null {
  const text = (value ?? "").trim().replace(/^#/, "");
  const full = /^[0-9a-f]{3}$/i.test(text)
    ? text
        .split("")
        .map((c) => c + c)
        .join("")
    : text;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

/** Luminância relativa (0 = preto, 1 = branco). */
export function relativeLuminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** Razão de contraste entre duas cores (1 a 21); cor inválida = 1. */
export function contrastRatio(a: string, b: string): number {
  const first = parseHexColor(a);
  const second = parseHexColor(b);
  if (!first || !second) return 1;
  const [hi, lo] = [relativeLuminance(first), relativeLuminance(second)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Corte do "fundo claro". Mais alto que o ponto de virada do texto preto/branco (~0,18) de propósito: tons médios
 * (um verde-sálvia, um dourado) continuam no desenho escuro; só creme, off-white e brancos viram fundo claro.
 */
export const LIGHT_LUMINANCE_THRESHOLD = 0.6;

/** A cor é um fundo claro? Cor vazia ou inválida = não (mantém o desenho escuro). */
export function isLightColor(hexColor: string | null | undefined): boolean {
  const rgb = parseHexColor(hexColor);
  return rgb !== null && relativeLuminance(rgb) > LIGHT_LUMINANCE_THRESHOLD;
}

/** Texto principal e secundário sobre fundo claro. */
export const LIGHT_INK = "#1F1612";
export const LIGHT_MUTED = "#574A42";
/** Destaque escuro usado quando a cor da loja não tem contraste suficiente sobre o fundo. */
export const LIGHT_FALLBACK_ACCENT = "#2C1810";
/** Contraste mínimo (WCAG AA para texto normal). */
export const MIN_TEXT_CONTRAST = 4.5;

export type LightSurface = {
  background: string;
  ink: string;
  muted: string;
  /** Destaque escuro (botões e palavras em destaque): a cor da loja se ela tiver contraste; senão um marrom-café. */
  accent: string;
  /** Texto sobre o destaque. */
  onAccent: string;
  /** Véu translúcido sobre a foto de fundo: a foto aparece de leve sem escurecer a tela. */
  veil: string;
  /** Variáveis CSS para pôr no elemento raiz do bloco claro. */
  vars: Record<string, string>;
};

/** Paleta do fundo claro; nulo quando a cor de fundo não é clara (a tela fica como sempre). */
export function lightSurface(background: string | null | undefined, primaryColor: string | null | undefined): LightSurface | null {
  const rgb = parseHexColor(background);
  if (!rgb || !isLightColor(background)) return null;
  const bg = `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  const primary = parseHexColor(primaryColor) ? `#${primaryColor!.trim().replace(/^#/, "")}` : null;
  const accent = primary && contrastRatio(primary, bg) >= MIN_TEXT_CONTRAST ? primary : LIGHT_FALLBACK_ACCENT;
  const onAccent = contrastRatio(bg, accent) >= MIN_TEXT_CONTRAST ? bg : "#FFFFFF";
  return {
    background: bg,
    ink: LIGHT_INK,
    muted: LIGHT_MUTED,
    accent,
    onAccent,
    veil: `rgba(${rgb.join(", ")}, 0.88)`,
    vars: {
      "--surface-bg": bg,
      "--surface-ink": LIGHT_INK,
      "--surface-muted": LIGHT_MUTED,
      "--surface-accent": accent,
      "--surface-on-accent": onAccent,
    },
  };
}

/** Cor de fundo salva no cadastro da loja (`tenants.theme.background`); nulo quando não há ou é inválida. */
export function resolveBackgroundColor(theme: unknown): string | null {
  const value = theme && typeof theme === "object" ? (theme as { background?: unknown }).background : null;
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : null;
}
