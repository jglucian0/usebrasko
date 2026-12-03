import { Clock, Instagram, MapPin, MessageCircle } from "lucide-react";
import Link from "next/link";

import type { PublicTenant } from "@/actions/storefront";
import { summarizeOpeningHours } from "@/core/store/hours-summary";
import { whatsappLink } from "@/lib/utils";

const PAYMENTS = ["PIX", "Cartão de Crédito", "Débito", "Dinheiro"];

const columnTitle = "mb-3 text-xs font-bold uppercase tracking-wider text-white";
const contactBtn =
  "inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs transition hover:border-amber-400/50 hover:text-white";
const navLink = "text-sm text-slate-300 transition hover:text-amber-400";

export function Footer({ tenant }: { tenant: PublicTenant }) {
  const { brand } = tenant;
  const hoursLines = summarizeOpeningHours(tenant.openingHours);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(brand.mapsQuery)}`;
  return (
    <footer className="border-t border-white/10 bg-[#071329] px-4 pb-32 pt-12 text-slate-300 sm:px-6 md:pb-10">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 md:grid-cols-3 lg:gap-12">
        {/* Coluna 1 — Identidade */}
        <div>
          <p className="text-lg font-extrabold uppercase tracking-wide text-white">{brand.name}</p>
          {brand.slogan ? <p className="mt-3 text-sm font-medium text-amber-400">{brand.slogan}</p> : null}
          <p className="mt-2 text-xs leading-relaxed text-slate-400">{brand.about}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {brand.instagramUrl ? (
              <a href={brand.instagramUrl} target="_blank" rel="noopener noreferrer" className={contactBtn}>
                <Instagram className="h-4 w-4" /> Instagram
              </a>
            ) : null}
            {tenant.phoneWhatsapp ? (
              <a
                href={whatsappLink(tenant.phoneWhatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className={contactBtn}
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            ) : null}
          </div>
        </div>

        {/* Coluna 2 — Horário & Retirada */}
        <div>
          <h2 className={columnTitle}>{tenant.hasPhysicalAddress === false ? "Horário" : "Horário & Retirada"}</h2>
          <ul className="space-y-1.5 text-sm">
            {hoursLines.map((line, i) =>
              i === 0 ? (
                <li key={line} className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{line}</span>
                </li>
              ) : (
                <li key={line} className="pl-6 text-slate-400">
                  {line}
                </li>
              ),
            )}
          </ul>
          {brand.address ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex items-start gap-2 text-sm transition hover:text-amber-400"
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{brand.address}</span>
            </a>
          ) : null}
        </div>

        {/* Coluna 3 — Navegação & Pagamento */}
        <div>
          <h2 className={columnTitle}>Acesso Rápido</h2>
          <nav aria-label="Links do rodapé" className="flex flex-col gap-2">
            <Link href="/#cardapio" className={navLink}>
              Cardápio
            </Link>
            <Link href="/meus-pedidos" className={navLink}>
              Acompanhar meus pedidos
            </Link>
            <Link href="/meus-pedidos" className={navLink}>
              Fazer Login / Minha Conta
            </Link>
          </nav>
          <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Formas de pagamento
          </p>
          <ul className="flex flex-wrap gap-2">
            {PAYMENTS.map((p) => (
              <li
                key={p}
                className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300"
              >
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mx-auto mt-10 flex max-w-6xl flex-col items-center justify-between gap-2 border-t border-dashed border-white/15 pt-6 text-xs text-slate-400 sm:flex-row">
        <p>
          © {new Date().getFullYear()} {brand.name}. Todos os direitos reservados.
          {brand.cnpj ? (
            <>
              {" "}
              <span className="whitespace-nowrap">CNPJ {brand.cnpj}</span>
            </>
          ) : null}
        </p>
        <p className="flex items-center gap-3">
          <Link href="/termos" className="transition hover:text-amber-400">
            Termos de Uso
          </Link>
          <Link href="/privacidade" className="transition hover:text-amber-400">
            Privacidade
          </Link>
          <Link href="/admin" rel="nofollow" className="transition hover:text-amber-400">
            Painel Admin
          </Link>
        </p>
        {brand.footerSeal ? <p className="font-mono text-[11px] text-slate-500">{brand.footerSeal}</p> : null}
      </div>
    </footer>
  );
}
