import type { Metadata } from "next";
import { headers } from "next/headers";

import { notFoundCopy, resolveErrorContext, type ErrorStore } from "@/core/errors/error-context";
import { ErrorScreen } from "@/components/errors/error-screen";
import { getRequestBrand } from "@/infra/brand/get-brand";
import { getHostTarget } from "@/infra/tenant/resolve";

export const metadata: Metadata = {
  title: "Página não encontrada",
  robots: { index: false, follow: false },
};

/**
 * 404 conforme o endereço: painel e plataforma = identidade Brasko; cardápio de uma loja = identidade da loja;
 * loja inexistente = Brasko com a explicação. Tudo vem do cache (nunca abre o Neon). O caminho chega pelo cabeçalho
 * interno `x-pathname`, definido no middleware.
 */
export default async function NotFound() {
  const target = await getHostTarget().catch(() => null);
  const pathname = (await headers().catch(() => null))?.get("x-pathname") ?? null;

  // Painel único e endereços de painel não têm loja: só os demais consultam a marca (cache).
  const found = target?.kind === "PANEL" || target?.kind === "PLATFORM_ROOT" ? null : await getRequestBrand().catch(() => null);
  const store: ErrorStore | null = found ? { name: found.brand.name, color: found.primaryColor, logoUrl: found.logoUrl } : null;

  const context = resolveErrorContext({ target, pathname, store });
  return (
    <ErrorScreen
      {...notFoundCopy(context.kind)}
      primary={context.primary}
      store={context.kind === "store" ? context.store : undefined}
    />
  );
}
