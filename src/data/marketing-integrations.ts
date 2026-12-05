/**
 * Integrações mostradas na Home. REGRA: só entra aqui o que já funciona no sistema (a lista é conferida em teste).
 * Para acrescentar uma (ex.: Mercado Pago ou iFood quando ficarem prontos), inclua um item no grupo certo.
 * Logotipo oficial (opcional): salve em `public/integrations/` e informe em `logo`; sem ele aparecem as iniciais de `mark`.
 */
export type Integration = { name: string; mark: string; text: string; logo?: string };

export type IntegrationGroup = { title: string; items: Integration[] };

export const INTEGRATIONS: { eyebrow: string; title: string; text: string; groups: IntegrationGroup[]; note: string } = {
  eyebrow: "Integrações",
  title: "Um ecossistema conectado com o que *você já usa.*",
  text: "WhatsApp, pagamento, caixa, impressora, anúncios e nota: tudo girando em volta da mesma operação.",
  groups: [
    {
      title: "Canais & Atendimento",
      items: [
        { name: "WhatsApp Cloud API (Meta)", mark: "WA", text: "O número oficial da loja, com a Malu atendendo." },
        { name: "Link na Bio & Domínio Próprio .com.br", mark: ".br", text: "Sua página para o Instagram; o domínio é ligado com a nossa equipe." },
      ],
    },
    {
      title: "Pagamentos",
      items: [{ name: "Asaas", mark: "As", text: "Pix e cartão online direto na conta da sua loja." }],
    },
    {
      title: "PDV & Operação",
      items: [
        { name: "PDV Saipos", mark: "Sp", text: "O pedido vai sozinho para o Saipos, com reenvio se falhar." },
        { name: "Impressoras Térmicas ESC/POS", mark: "ESC", text: "USB ou rede, ligadas a um computador com Windows." },
      ],
    },
    {
      title: "Marketing & Rastreamento",
      items: [
        { name: "Meta Pixel & API de Conversões (CAPI)", mark: "MP", text: "Seus anúncios aprendem com os pedidos reais." },
        { name: "Google Analytics 4 (GA4)", mark: "GA", text: "Visitas e vendas do cardápio na sua conta Google." },
        { name: "Google Meu Negócio (Avaliações)", mark: "G", text: "Quem dá nota alta recebe o convite para avaliar, pelo seu link." },
      ],
    },
    {
      title: "Fiscal, Estoque & Mapas",
      items: [
        { name: "Importação XML de NF-e", mark: "XML", text: "A nota do fornecedor entra no estoque e no financeiro." },
        { name: "Leitura de Notinha por IA", mark: "IA", text: "A foto da compra vira rascunho para você conferir." },
        { name: "Emissão de NFC-e", mark: "NF", text: "Com o emissor fiscal parceiro contratado pela loja." },
        { name: "Google Maps & Waze", mark: "GM", text: "A rota do entregador abre em um toque." },
      ],
    },
  ],
  note: "Algumas integrações exigem conta e configuração no próprio provedor. Nomes e marcas pertencem aos respectivos donos.",
};
