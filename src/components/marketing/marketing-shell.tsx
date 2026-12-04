import type { ReactNode } from "react";

import type { SiteContact } from "@/infra/platform-site/contact";

import "./brasko.css";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** Casca de todas as páginas institucionais: cabeçalho, conteúdo e rodapé, com os tokens escopados. */
export function MarketingShell({ contact, children }: { contact: SiteContact; children: ReactNode }) {
  return (
    <div className="brasko-site">
      <SiteHeader loginUrl={contact.loginUrl} specialistHref={contact.salesWhatsAppUrl ?? "/comecar"} />
      <main>{children}</main>
      <SiteFooter contact={contact} />
    </div>
  );
}
