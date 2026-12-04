/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { ReactNode } from "react";

import { CTA, FOOTER } from "@/data/marketing-content";
import { FEATURE_PAGES } from "@/data/marketing-features";
import type { SiteContact } from "@/infra/platform-site/contact";

import { CONTAINER } from "./ui";

const ITEM = "text-sm text-zinc-400 hover:text-white";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-sm font-medium text-white">{title}</h2>
      <ul className="mt-4 space-y-3">{children}</ul>
    </div>
  );
}

export function SiteFooter({ contact }: { contact: SiteContact }) {
  return (
    <footer className="border-t border-white/10 bg-bk-dark text-white">
      <div className={`${CONTAINER} grid gap-10 py-20 sm:grid-cols-2 lg:grid-cols-5`}>
        <div>
          <img src="/brasko/brasko-horizontal-negativo.webp" alt="Brasko" className="h-9 w-auto self-start" />
          <p className="mt-4 text-sm text-zinc-400">{FOOTER.tagline}</p>
        </div>
        <Column title="Funcionalidades">
          {Object.values(FEATURE_PAGES).map((page) => (
            <li key={page.slug}>
              <Link href={`/funcionalidades/${page.slug}`} className={ITEM}>
                {page.label}
              </Link>
            </li>
          ))}
        </Column>
        <Column title="Ferramentas Grátis">
          {FOOTER.tools.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={ITEM}>
                {link.label}
              </Link>
            </li>
          ))}
        </Column>
        <Column title="Contato">
          {contact.salesWhatsAppUrl ? (
            <li>
              <a href={contact.salesWhatsAppUrl} target="_blank" rel="noopener noreferrer" className={ITEM}>
                {CTA.whatsapp}
              </a>
            </li>
          ) : null}
          <li>
            <Link href="/comecar" className={ITEM}>
              Solicitar implantação
            </Link>
          </li>
          <li>
            <a href={contact.loginUrl} rel="nofollow" className={ITEM}>
              Entrar no painel
            </a>
          </li>
        </Column>
        <Column title="Legal">
          {FOOTER.legal.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={ITEM}>
                {link.label}
              </Link>
            </li>
          ))}
        </Column>
      </div>
      <p className="border-t border-zinc-800/80 px-4 py-6 text-center text-xs text-zinc-500">© {new Date().getFullYear()} Brasko. Todos os direitos reservados.</p>
    </footer>
  );
}
