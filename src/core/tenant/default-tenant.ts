/**
 * Loja PADRÃO da implantação (`DEFAULT_TENANT_SLUG`): a dona das credenciais do ambiente (WhatsApp, Asaas), o destino
 * de endereços sem loja e a que o operador nunca pode apagar. É um papel de infraestrutura; identidade visual e textos
 * ficam no tema (`core/themes/passport-travel`).
 */
import { PASSPORT_SLUG } from "../themes/passport-travel/identity";

export function defaultTenantSlug(): string {
  return process.env.DEFAULT_TENANT_SLUG ?? PASSPORT_SLUG;
}

export function isDefaultTenantSlug(slug: string | null | undefined): boolean {
  return !!slug && slug === defaultTenantSlug();
}
