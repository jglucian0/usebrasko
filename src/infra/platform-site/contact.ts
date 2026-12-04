/** Contatos e endereços do site institucional, lidos do ambiente em tempo de execução. */
import { normalizeSalesWhatsApp, whatsAppUrl } from "@/core/platform-site/lead";
import { SALES_MESSAGE } from "@/data/marketing-content";

export type SiteContact = {
  /** Login do lojista no painel único. */
  loginUrl: string;
  /** Link de conversa com o comercial; nulo sem `BRASKO_SALES_WHATSAPP` (os botões levam a /comecar). */
  salesWhatsAppUrl: string | null;
};

export function getSiteContact(): SiteContact {
  const panel = process.env.PLATFORM_PANEL_HOST;
  const number = normalizeSalesWhatsApp(process.env.BRASKO_SALES_WHATSAPP);
  return {
    loginUrl: panel ? `https://${panel}/admin/login` : "/admin/login",
    salesWhatsAppUrl: number ? whatsAppUrl(number, SALES_MESSAGE) : null,
  };
}
