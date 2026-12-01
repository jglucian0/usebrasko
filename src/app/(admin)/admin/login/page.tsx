import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { LoginForm } from "@/components/admin/login-form";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { panelUsesOwnBrand } from "@/core/brand/store-brand";
import { getRequestBrand } from "@/infra/brand/get-brand";
import { LoginFooter } from "@/components/admin/login-footer";
import { getHostTarget, getTenantRef } from "@/infra/tenant/resolve";

export const metadata: Metadata = { title: "Entrar | Admin", robots: { index: false, follow: false } };

/** Grade sutil estilo mapa (linhas finas + pontos) sobre o Azul Noturno. */
const GRID_BG: React.CSSProperties = {
  backgroundImage: [
    "radial-gradient(circle at 50% 0%, rgba(255,90,31,0.10), transparent 55%)",
    "linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)",
  ].join(","),
  backgroundSize: "100% 100%, 44px 44px, 44px 44px",
};

export default async function AdminLoginPage() {
  /* Já logado de verdade (usuário ativo no banco) vai direto ao painel; cookie velho/revogado só mostra o formulário. */
  const session = await getActiveAdminSession().catch(() => null);
  if (session) redirect("/admin");

  /* Painel único: marca da plataforma. Endereço de uma loja: a marca dela só se for de marca própria. */
  const target = await getHostTarget().catch(() => null);
  const found = target?.kind === "PANEL" ? null : await getRequestBrand();
  /* Subdomínio da plataforma e painel.<domínio>: o card é SEMPRE da Brasko, com a loja identificada numa tag. */
  const brasko = target?.kind === "SUBDOMAIN" || target?.kind === "PANEL_OF_DOMAIN";
  const ref = !target || target.kind === "PANEL" ? null : await getTenantRef().catch(() => null);
  if (brasko && !ref) notFound(); // loja inexistente neste endereço
  const ownBrand = found && !brasko ? panelUsesOwnBrand(found.whiteLabel) : false;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[#121417] px-4 py-8" style={GRID_BG}>
      <LoginForm brandName={ownBrand ? found?.brand.name ?? null : null} storeName={ref?.name ?? null} />
      <LoginFooter />
    </main>
  );
}
