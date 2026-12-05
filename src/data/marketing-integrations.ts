/**
 * Integrações mostradas na Home. REGRA: só entra aqui o que já funciona no sistema (a lista é conferida em teste).
 * Para acrescentar uma (ex.: Mercado Pago ou iFood quando ficarem prontos), inclua um item no grupo certo.
 * Marca de terceiro: salve o logotipo oficial em `public/brasko/integrations/` e informe em `logos`. O que é recurso
 * (e não empresa) usa um desenho de `icon`. Todo item precisa de um dos dois (conferido em teste).
 */
import type { IconName } from "./marketing-content";

export type Integration = { name: string; text: string } & ({ logos: string[]; wide?: boolean; icon?: never } | { icon: IconName; logos?: never; wide?: never });

const logo = (file: string) => `/brasko/integrations/${file}`;

export type IntegrationGroup = { title: string; items: Integration[] };

export const INTEGRATIONS: { eyebrow: string; title: string; text: string; groups: IntegrationGroup[]; note: string } = {
  eyebrow: "Integrações",
  title: "Um ecossistema conectado com o que *você já usa.*",
  text: "WhatsApp, pagamento, caixa, impressora, anúncios e nota: tudo girando em volta da mesma operação.",
  groups: [
    {
      title: "Canais & Atendimento",
      items: [
        { name: "WhatsApp Cloud API (Meta)", logos: [logo("whatsapp.svg")], text: "O número oficial da loja, com a Malu atendendo." },
        { name: "Link na Bio & Domínio Próprio .com.br", icon: "domain", text: "Sua página para o Instagram; o domínio é ligado com a nossa equipe." },
      ],
    },
    {
      title: "Pagamentos",
      items: [{ name: "Asaas", logos: [logo("asaas.png")], text: "Pix e cartão online direto na conta da sua loja." }],
    },
    {
      title: "PDV & Operação",
      items: [
        { name: "PDV Saipos", logos: [logo("saipos.svg")], wide: true, text: "O pedido vai sozinho para o Saipos, com reenvio se falhar." },
        { name: "Impressoras Térmicas ESC/POS", icon: "printer", text: "USB ou rede, ligadas a um computador com Windows." },
      ],
    },
    {
      title: "Marketing & Rastreamento",
      items: [
        { name: "Meta Pixel & API de Conversões (CAPI)", logos: [logo("meta.svg")], text: "Seus anúncios aprendem com os pedidos reais." },
        { name: "Google Analytics 4 (GA4)", logos: [logo("google-analytics.svg")], text: "Visitas e vendas do cardápio na sua conta Google." },
        { name: "Google Meu Negócio (Avaliações)", logos: [logo("google.svg")], text: "Quem dá nota alta recebe o convite para avaliar, pelo seu link." },
      ],
    },
    {
      title: "Fiscal, Estoque & Mapas",
      items: [
        { name: "Importação XML de NF-e", icon: "file", text: "A nota do fornecedor entra no estoque e no financeiro." },
        { name: "Leitura de Notinha por IA", icon: "camera", text: "A foto da compra vira rascunho para você conferir." },
        { name: "Emissão de NFC-e", icon: "fiscal", text: "Com o emissor fiscal parceiro contratado pela loja." },
        { name: "Google Maps & Waze", logos: [logo("google-maps.svg"), logo("waze.svg")], text: "A rota do entregador abre em um toque." },
      ],
    },
  ],
  note: "Algumas integrações exigem conta e configuração no próprio provedor. Nomes e marcas pertencem aos respectivos donos.",
};
