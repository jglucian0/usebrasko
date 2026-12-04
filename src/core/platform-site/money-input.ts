/** Campo de dinheiro em reais: o que se digita vira centavos inteiros (digitar 1234 = R$ 12,34). Regra pura. */

/** Teto de 11 dígitos (R$ 999.999.999,99): mantém a conta dentro dos inteiros seguros. */
const MAX_DIGITS = 11;

export function centsFromInput(value: string): number | null {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, MAX_DIGITS);
  return digits === "" ? null : Number(digits);
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  const reais = Math.floor(absolute / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}R$ ${reais},${String(absolute % 100).padStart(2, "0")}`;
}

/** Sem centavos, para números grandes de destaque. */
export function formatWholeReais(cents: number): string {
  return formatCents(Math.round(cents / 100) * 100).replace(/,00$/, "");
}
