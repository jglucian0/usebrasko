/**
 * TEXTOS DO SITE INSTITUCIONAL (usebrasko.com.br). Edite aqui; os componentes só desenham.
 * Cor principal: `src/components/marketing/brasko.css` (--brasko-accent).
 * Em títulos, o trecho entre *asteriscos* é a palavra-chave em laranja. Dados das telas: `marketing-demo.ts`.
 * Páginas de cada módulo: `marketing-features.ts`. Termos e privacidade: `marketing-legal.ts`.
 *
 * Regra: só publique número, depoimento ou logo que você consiga comprovar.
 */
import type { FeatureSlug } from "@/core/platform-site/routes";
import type { SitePlan } from "@/lib/marketing-calculators";

export type IconName =
  | "whatsapp"
  | "menu"
  | "kanban"
  | "salon"
  | "courier"
  | "loyalty"
  | "coupon"
  | "link"
  | "reports"
  | "stock"
  | "fiscal"
  | "domain"
  | "rocket"
  | "percent"
  | "support"
  | "mic"
  | "check"
  | "tone"
  | "repeat"
  | "stop"
  | "team";

export type TitledText = { title: string; text: string };
export type IconText = TitledText & { icon: IconName };
export type FaqItem = { question: string; answer: string };

export const SALES_MESSAGE = "Olá, Brasko! Quero falar com um especialista sobre o meu delivery.";

export const CTA = {
  start: "Começar agora",
  createStore: "Criar minha loja agora",
  save: "Ativar a Brasko na minha loja",
  plans: "Ver planos",
  whatsapp: "Falar no WhatsApp",
  specialist: "Falar com especialista",
  login: "Entrar",
} as const;

export const NAV_LINKS = {
  home: { label: "Início", href: "/" },
  features: { label: "Funcionalidades" },
  after: [
    { label: "Integrações", href: "/#integracoes" },
    { label: "Planos", href: "/planos" },
    { label: "Calculadora CMV", href: "/calculadora-cmv" },
    { label: "Sobre", href: "/sobre" },
  ],
} as const;

const feature = (slug: FeatureSlug, anchor = "") => `/funcionalidades/${slug}${anchor ? `#${anchor}` : ""}`;

export const MEGA_MENU: (IconText & { href: string })[] = [
  { icon: "whatsapp", title: "Malu & WhatsApp", text: "Atendente com IA, avisos de pedido e recompra", href: feature("whatsapp") },
  { icon: "menu", title: "Cardápio Digital Próprio", text: "Sua marca, frete no mapa e 0% de comissão", href: feature("cardapio-digital") },
  { icon: "link", title: "Link na Bio (/links)", text: "Sua página para o Instagram e o WhatsApp", href: feature("cardapio-digital", "link-na-bio") },
  { icon: "kanban", title: "Pedidos & Cozinha", text: "Tudo na tela, caixa e comanda impressa", href: feature("gestor-pedidos") },
  { icon: "salon", title: "Salão & App do Garçom", text: "QR de mesa, conta dividida e reservas", href: feature("gestor-pedidos", "salao") },
  { icon: "courier", title: "App do Entregador", text: "Turno, rota, bipagem e acerto", href: feature("gestor-pedidos", "entregadores") },
  { icon: "loyalty", title: "Fidelidade & Cashback", text: "Pontos, missões e validade", href: feature("fidelidade-cupons") },
  { icon: "coupon", title: "Cupons & Campanhas", text: "Desconto na hora certa para o cliente voltar", href: feature("fidelidade-cupons", "cupons") },
  { icon: "reports", title: "Financeiro & Lucro", text: "Veja quanto sobra no fim do mês", href: feature("relatorios") },
  { icon: "stock", title: "Estoque & CMV", text: "Custo de cada lanche e compras por foto", href: feature("relatorios", "estoque") },
  { icon: "fiscal", title: "Impostos & NFC-e", text: "Nota para o cliente direto do painel", href: feature("relatorios", "fiscal") },
  { icon: "domain", title: "Domínio Próprio & Unidades", text: "Sua marca no seu .com.br", href: feature("cardapio-digital", "dominio-proprio") },
];

export const MEGA_MENU_FOOTER = "Do cardápio ao DRE no mesmo sistema, sem comissão por pedido.";

export const HERO = {
  badge: "Cardápio digital • WhatsApp com IA (Malu) • PDV, salão e gestão",
  title: "Do pedido ao lucro. O sistema completo que *evoluiu o seu delivery e salão.*",
  subtitle: "Cardápio digital com sua marca, atendente Malu no WhatsApp, pedidos na tela da cozinha, apps do garçom e do entregador, fidelidade, estoque e financeiro. Tudo integrado e sem comissão por pedido.",
  seals: ["0% de comissão por pedido", "Pagamento direto na sua conta", "No ar hoje mesmo"],
  sealNote: "“No ar hoje mesmo” vale para cardápio e painel, com os dados da loja em mãos. O WhatsApp depende da liberação do número e dos modelos pela Meta.",
} as const;

export const BOARD_DEMO = {
  address: "app.usebrasko.com.br/admin/pedidos",
  caption: "Demonstração com dados fictícios. Filtre e avance um pedido; no celular, arraste a tela para o lado.",
};

export type ShowcaseId = "malu" | "cardapio" | "pdv" | "salao" | "entregador" | "marketing" | "gestao";

export const SHOWCASE: {
  title: string;
  text: string;
  tabs: { id: ShowcaseId; tab: string; title: string; text: string; href: string; benefits: TitledText[] }[];
} = {
  title: "Uma plataforma, sete frentes da sua operação",
  text: "Toque em uma frente e veja o que ela resolve no dia a dia.",
  tabs: [
    {
      id: "malu",
      tab: "Malu & WhatsApp",
      title: "A Malu atende e leva o cliente até o pedido",
      text: "Texto, áudio ou foto: ela entende e mostra o caminho.",
      href: feature("whatsapp"),
      benefits: [
        { title: "Entende texto, áudio e foto", text: "O cliente fala do jeito dele e recebe resposta na hora." },
        { title: "Cardápio Rápido no link do cliente", text: "O pedido é fechado no cardápio, com preço calculado pelo sistema." },
        { title: "Avisos do pedido", text: "Confirmação, saída para entrega e pedido de nota." },
        { title: "Carrinho recuperado", text: "Quem montou e saiu recebe o link para terminar de onde parou." },
      ],
    },
    {
      id: "cardapio",
      tab: "Cardápio & Checkout",
      title: "Vitrine com a sua marca e dinheiro na sua conta",
      text: "O cliente escolhe, marca o endereço no mapa e paga.",
      href: feature("cardapio-digital"),
      benefits: [
        { title: "Sua marca em destaque", text: "Nome, logo, cores e adicionais do seu jeito." },
        { title: "Link da bio", text: "A bio do Instagram leva direto ao pedido." },
        { title: "Frete por distância", text: "O cliente confirma o ponto no mapa e vê a taxa." },
        { title: "Pix e cartão na sua conta", text: "O dinheiro do pagamento online cai direto na conta da sua loja." },
      ],
    },
    {
      id: "pdv",
      tab: "Pedidos & Cozinha",
      title: "A cozinha enxerga tudo em uma tela",
      text: "Delivery, retirada, mesa e balcão na mesma fila.",
      href: feature("gestor-pedidos"),
      benefits: [
        { title: "Pedidos ao vivo", text: "Toca o aviso, você vê cada etapa e lança pedido de balcão." },
        { title: "Caixa do dia", text: "Abertura, suprimento, sangria, fechamento e comprovante." },
        { title: "Comanda sai sozinha", text: "Com a sua impressora térmica ligada a um computador com Windows." },
        { title: "Junto com o Saipos", text: "Quem já usa recebe os pedidos lá, sem digitar de novo." },
      ],
    },
    {
      id: "salao",
      tab: "Salão & App do Garçom",
      title: "Mesa, garçom e cozinha conectados",
      text: "O pedido sai da mesa direto para o preparo.",
      href: feature("gestor-pedidos", "salao"),
      benefits: [
        { title: "QR Code na mesa", text: "O cliente pede, chama o garçom ou pede a conta." },
        { title: "App do garçom", text: "Lançamento pelo celular e aviso de pedido pronto." },
        { title: "Junção e divisão de conta", text: "Mesas unidas para grupos, divisão por valor ou por item." },
        { title: "Reservas e comissão", text: "Agenda de mesas, desempenho e acerto da equipe." },
      ],
    },
    {
      id: "entregador",
      tab: "App do Entregador",
      title: "Sua entrega própria organizada",
      text: "Do despacho ao acerto, sem papel.",
      href: feature("gestor-pedidos", "entregadores"),
      benefits: [
        { title: "Turno online e offline", text: "Fila de entregas disponíveis e aviso no celular." },
        { title: "Bipagem da comanda", text: "O entregador lê o QR Code e assume a entrega." },
        { title: "Rota no Maps ou Waze", text: "Várias paradas em ordem, com ligação e WhatsApp do cliente." },
        { title: "Despacho em lote e acerto", text: "Distribua várias entregas e feche o repasse no painel." },
      ],
    },
    {
      id: "marketing",
      tab: "Fidelidade & Marketing",
      title: "O cliente volta pelo seu canal",
      text: "Benefício com regra e campanha na hora certa.",
      href: feature("fidelidade-cupons"),
      benefits: [
        { title: "Pontos e cashback com validade", text: "Níveis, missões e resgate na própria loja." },
        { title: "Cupons automáticos", text: "O cliente toca no link e o desconto já vai aplicado." },
        { title: "Régua de resgate", text: "Convida para o 2º pedido e chama quem sumiu, sem exagero." },
        { title: "De onde vem a venda", text: "Saiba qual anúncio, rede social ou link trouxe o pedido." },
      ],
    },
    {
      id: "gestao",
      tab: "Financeiro, Estoque & Fiscal",
      title: "Saiba quanto sobra, não só quanto entra",
      text: "As vendas alimentam o financeiro e o estoque.",
      href: feature("relatorios"),
      benefits: [
        { title: "Lucro do mês", text: "Quanto entrou, quanto saiu e o que sobrou, conferido com o banco." },
        { title: "Custo de cada lanche", text: "O estoque baixa sozinho e você vê onde está o desperdício." },
        { title: "Compra por foto", text: "Fotografe a notinha do mercado: o sistema lê e você só confere." },
        { title: "Nota para o cliente", text: "Emita pelo painel, com o emissor fiscal contratado pela loja." },
      ],
    },
  ],
};

export const PROOF = {
  /* A Home não cita loja nenhuma: outra hamburgueria não pode enxergar a plataforma como concorrente. */
  title: "Nascido no balcão. Feito para quem *vive de pedido.*",
  text: "Criado e validado na prática dentro de uma operação real de delivery — testado no horário de pico de sexta à noite, não em laboratório.",
  segments: ["Hamburguerias", "Pizzarias", "Cafeterias", "Açaiterias", "Restaurantes"],
  kpis: [
    { value: "0%", text: "de comissão da Brasko sobre os seus pedidos" },
    { value: "100%", text: "do Pix e cartão online direto na sua conta (as tarifas do provedor são cobradas nela)" },
    { value: "5 em 1", text: "delivery, WhatsApp com IA, salão, entregadores e financeiro" },
    { value: "24/7", text: "cardápio no ar e Malu respondendo, inclusive para avisar que a loja está fechada" },
  ],
};

export type MaluActionId = "welcome" | "cart" | "winback" | "expiring" | "rating";

export const MALU: {
  eyebrow: string;
  title: string;
  text: string;
  actions: ({ id: MaluActionId } & TitledText)[];
  capabilities: IconText[];
  note: string;
} = {
  eyebrow: "Sua atendente e vendedora no WhatsApp",
  title: "Conheça a Malu. A atendente que *responde, vende e traz o cliente de volta.*",
  text: "Integrada ao seu cardápio e ao seu painel, a Malu atende em segundos, entende texto e áudio, envia o Cardápio Rápido e dispara mensagens na hora certa para gerar recompra.",
  actions: [
    { id: "welcome", title: "Atendimento na hora", text: "Texto ou áudio: ela entende o que o cliente quer e manda o link do Cardápio Rápido, sem inventar preço." },
    { id: "cart", title: "Carrinho abandonado", text: "De 10 a 15 minutos depois, quem não finalizou recebe o link que restaura o carrinho." },
    { id: "winback", title: "2º pedido e resgate", text: "A régua chama quem comprou e não voltou, sem depender de anúncio." },
    { id: "expiring", title: "Saldo vencendo", text: "Aviso de pontos ou cashback antes de expirar." },
    { id: "rating", title: "Avaliação e equipe", text: "Nota alta convida a avaliar no Google; nota baixa chama a sua equipe no painel." },
  ],
  capabilities: [
    { icon: "mic", title: "Entende texto, áudio e imagem", text: "O cliente não precisa aprender menu de robô." },
    { icon: "check", title: "Pedido sem erro de digitação", text: "Fecha pelo Cardápio Rápido: itens e valores saem do sistema." },
    { icon: "tone", title: "Personalidade configurável", text: "Nome, estilo, tom de voz, emojis e base de conhecimento." },
    { icon: "repeat", title: "Régua de recompra e carrinho", text: "Disparos com limite diário, ligados por você." },
    { icon: "stop", title: "Respeita as regras", text: "Janela de 24 horas da Meta e saída pelo comando PARAR." },
    { icon: "team", title: "Equipe assume em 1 clique", text: "A Malu pausa e a conversa passa para uma pessoa." },
  ],
  note: "Fora da janela de 24 horas só saem modelos aprovados pela Meta (2º pedido, resgate, carrinho, loja aberta e saldo vencendo), que são cobrados por ela. A avaliação sai somente dentro das 24 horas.",
};

export type ArtId = "whatsapp" | "cardapio" | "pedidos" | "fidelidade" | "relatorios";

/** Célula do comparativo: `ok` decide o ícone; `text` é o que se lê. */
export type ComparisonCell = { ok: boolean; text: string };

const yes = (text: string): ComparisonCell => ({ ok: true, text });
const no = (text: string): ComparisonCell => ({ ok: false, text });

export const COMPARISON: { title: string; columns: [string, string, string]; rows: { topic: string; cells: [ComparisonCell, ComparisonCell, ComparisonCell] }[]; note: string } = {
  title: "Brasko vs. *marketplaces e sistemas incompletos*",
  columns: ["Brasko", "Apps de marketplace", "Cardápios simples"],
  rows: [
    { topic: "Comissão por venda", cells: [yes("0%"), no("Em geral 12% a 27%"), yes("Costuma não ter")] },
    { topic: "Atendente com IA no WhatsApp e régua de recompra", cells: [yes("Malu inclusa"), no("Não tem"), no("Não tem ou robô de botões")] },
    { topic: "Salão (QR de mesa e app do garçom) e app do entregador", cells: [yes("No mesmo sistema"), no("Fora do app"), no("Sistemas separados")] },
    { topic: "Financeiro, estoque, custo dos pratos e nota fiscal", cells: [yes("Já vem junto"), no("Planilha externa"), no("Planilha externa")] },
    { topic: "Base de clientes, Pix direto na conta e marca própria", cells: [yes("100% seus"), no("Presos no app"), no("Varia por fornecedor")] },
  ],
  note: "Comparação geral por categoria. Comissões de marketplace variam por plano e contrato; recursos de outros cardápios variam por fornecedor.",
};

export const SECURITY: { eyebrow: string; title: string; text: string; pillars: (TitledText & { number: string; label: string })[] } = {
  eyebrow: "LGPD · Seus dados",
  title: "Seu cliente *protegido.* Seu negócio *tranquilo.*",
  text: "O cliente é seu, e os dados dele também. A Brasko cuida de cada informação com o respeito que a LGPD pede.",
  pillars: [
    { number: "01", label: "Proteção", title: "O que é seu fica com você", text: "Os clientes, os pedidos e as vendas da sua loja não se misturam com os de ninguém." },
    { number: "02", label: "Segurança", title: "Cópia de segurança todo dia", text: "Guardamos cópias duas vezes por dia, e informações sensíveis, como as do seu pagamento, ficam protegidas." },
    { number: "03", label: "Controle", title: "Você decide quem vê o quê", text: "O financeiro fica só com o dono. E o cliente que não quiser mais mensagens é só responder PARAR." },
  ],
};

export const ONBOARDING: { title: string; text: string; cards: IconText[] } = {
  title: "No ar *hoje mesmo*",
  text: "Você não começa de uma tela em branco.",
  cards: [
    { icon: "rocket", title: "Implantação guiada", text: "Roteiro passo a passo no painel e apoio da nossa equipe." },
    { icon: "percent", title: "0% de comissão", text: "A Brasko não fica com percentual das suas vendas." },
    { icon: "domain", title: "Domínio próprio (.com.br)", text: "Comece no endereço .usebrasko.com.br; o seu domínio é ligado com a nossa equipe." },
    { icon: "support", title: "Suporte humano direto", text: "Gente de verdade para implantar e tirar dúvidas." },
  ],
};

export const FAQ_TITLE = "Perguntas *frequentes*";
export const FAQ_MORE = "Ficou alguma dúvida?";

export const FAQ: FaqItem[] = [
  { question: "O que é a Brasko?", answer: "Um sistema próprio para o seu negócio de comida: cardápio digital, a atendente Malu no WhatsApp, painel de pedidos, salão, entregadores, fidelidade e financeiro." },
  { question: "Quanto custa?", answer: "O plano depende do tamanho da operação e é informado sob consulta, sem percentual por pedido. Tarifas do Asaas, mensagens de modelo da Meta e o emissor fiscal são cobrados à parte pelos provedores." },
  { question: "A Brasko cobra comissão por pedido?", answer: "Não. A Brasko não fica com percentual das suas vendas. Tarifas do meio de pagamento e mensagens de modelo do WhatsApp são cobradas pelos próprios provedores." },
  { question: "Para onde vai o dinheiro do pagamento online?", answer: "Pix e cartão caem direto na conta Asaas da sua loja. Também dá para receber na entrega ou na retirada." },
  { question: "Já uso outro sistema. Como faço para migrar?", answer: "O cardápio é cadastrado no painel, com apoio da nossa equipe. Hoje não há importação automática de cardápio nem do histórico de clientes: a base se forma com os pedidos no novo canal. Dá para manter o sistema atual enquanto você prepara o novo." },
  { question: "Funciona junto com o Saipos?", answer: "Sim. O pedido vai sozinho para o Saipos, e se falhar o sistema tenta de novo. Só o cancelamento de um item solto de mesa precisa ser feito lá também." },
  { question: "Como funciona a impressão térmica?", answer: "Um computador com Windows ligado a uma impressora térmica USB ou de rede imprime as comandas sozinho. Também dá para imprimir pelo navegador." },
  { question: "Posso usar o meu número de WhatsApp?", answer: "Sim. O número da loja é conectado ao WhatsApp oficial da Meta, com ajuda da nossa equipe, e as mensagens de modelo são cobradas pela Meta na sua conta." },
  { question: "Tem salão e app de entregador?", answer: "Sim: mesas com QR Code, app do garçom e app do entregador instaláveis no celular, tudo no mesmo sistema." },
  { question: "Emite NFC-e?", answer: "Sim. A loja contrata um emissor fiscal parceiro e usa o próprio certificado digital. Confirme com o seu contador as regras do seu estado." },
  { question: "Preciso sair do iFood?", answer: "Não. Mantenha o aplicativo para ser descoberto e use a Brasko para levar o cliente recorrente ao seu canal." },
];

export const FINAL_CTA = {
  title: "Seu cliente já comprou uma vez. Faça ele voltar.",
  text: "Monte seu canal próprio com acompanhamento da nossa equipe.",
  includedTitle: "Já vai incluso na Brasko",
  included: [
    "Cardápio digital e link da bio",
    "Malu no WhatsApp e Cardápio Rápido",
    "Pedidos na tela, caixa e comanda impressa",
    "Salão, app do garçom e app do entregador",
    "Fidelidade, cupons e campanhas",
    "Financeiro, estoque e nota fiscal",
  ],
};

export const FOOTER = {
  tagline: "Do pedido ao lucro.",
  tools: [
    { label: "Calculadora de CMV", href: "/calculadora-cmv" },
    { label: "Simulador de Economia", href: "/planos#simulador" },
  ],
  legal: [
    { label: "Termos de Uso", href: "/termos" },
    { label: "Privacidade", href: "/privacidade" },
  ],
};

/**
 * PLANOS (nomes e faixas são um ponto de partida: ajuste ao seu comercial).
 * Defina `monthlyPriceCents` (R$ 99,00 = 9900) para exibir a mensalidade e descontá-la da economia. Nulo = "sob consulta".
 */
export const PLANS: SitePlan[] = [
  { id: "inicio", name: "Início", summary: "Para quem está montando o canal próprio.", maxRevenueCents: 800_000, monthlyPriceCents: null },
  { id: "crescimento", name: "Crescimento", summary: "Para a operação que roda todo dia e quer reter clientes.", maxRevenueCents: 2_500_000, monthlyPriceCents: null },
  { id: "escala", name: "Escala", summary: "Para alto volume, salão e gestão financeira completa.", maxRevenueCents: null, monthlyPriceCents: null },
];

export const SIMULATOR = {
  minCents: 300_000,
  maxCents: 8_000_000,
  stepCents: 100_000,
  initialCents: 2_000_000,
  rates: [12, 23, 27],
  initialRate: 23,
  /** Pedido médio usado nas contas por pedido. */
  ticketCents: 5_500,
  customers: { min: 100, max: 2000, step: 50, initial: 600 },
  /** Cenário de recompra: hipótese mostrada ao visitante, não resultado medido. */
  repurchase: { minPercent: 15, maxPercent: 20 },
  note: "Cenário, não garantia: de 15% a 20% da base fazendo 1 pedido a mais de R$ 55 no mês. Recompra é faturamento, não lucro. Sem descontos, tarifas de pagamento, mensagens cobradas pela Meta ou mensalidade sob consulta.",
};

export const PLANS_PAGE = {
  title: "Comece no seu ritmo. *Tudo incluso.*",
  subtitle: "Um plano só, com o sistema inteiro. O valor acompanha o tamanho do seu delivery.",
  lossTitle: "Quanto sua loja *está perdendo*",
  lossText: "Comissão de aplicativo e clientes que não voltam, na mesma conta.",
  footnote: "Tarifas do meio de pagamento (Asaas), conversas de modelo do WhatsApp (Meta) e o emissor fiscal da NFC-e são cobrados pelos próprios provedores.",
  included: [
    { icon: "whatsapp", title: "Malu no WhatsApp", text: "Atendimento, Cardápio Rápido, avisos e campanhas." },
    { icon: "menu", title: "Cardápio Digital", text: "Sua marca, adicionais, frete e link da bio." },
    { icon: "kanban", title: "Pedidos e Cozinha", text: "Pedidos ao vivo, caixa, comanda impressa e Saipos." },
    { icon: "salon", title: "Salão e App do Garçom", text: "QR de mesa, reservas e conta dividida." },
    { icon: "courier", title: "App do Entregador", text: "Turno, rota, bipagem e acerto." },
    { icon: "loyalty", title: "Fidelidade e Cupons", text: "Pontos, cashback, missões e regras de desconto." },
    { icon: "reports", title: "Financeiro", text: "Lucro do mês conferido com o banco." },
    { icon: "stock", title: "Estoque e CMV", text: "Custo dos pratos e compras lançadas por foto." },
    { icon: "fiscal", title: "Impostos e NFC-e", text: "Provisão e emissão por emissor contratado." },
  ] satisfies IconText[],
};

/**
 * BLOCO DO PLANO em /planos. Os valores vêm de `PLANS` (acima): preencha `monthlyPriceCents` e o preço aparece sozinho,
 * junto com o "por dia" no cartão escuro. Teste grátis, multa ou prazo de implantação só entram em `promises` depois
 * de decididos: o que está na página vale como oferta.
 */
export const PRICING: {
  eyebrow: string;
  question: string;
  slider: { minCents: number; maxCents: number; stepCents: number; initialCents: number; ticks: string[] };
  onRequest: string;
  onRequestText: string;
  pricedText: string;
  footnote: string;
  footnoteLink: string;
  cta: string;
  ctaOnRequest: string;
  included: { eyebrow: string; title: string; titleWithPrice: string; notes: IconText[]; highlights: TitledText[] };
  promises: IconText[];
} = {
  eyebrow: "Plano único",
  question: "Quanto o seu delivery fatura hoje, por mês?",
  slider: { minCents: 0, maxCents: 3_000_000, stepCents: 100_000, initialCents: 300_000, ticks: ["R$ 0", "R$ 10 mil", "R$ 20 mil", "R$ 30 mil+"] },
  onRequest: "Sob consulta",
  onRequestText: "Todos os recursos da Brasko, do primeiro pedido em diante. Fale com a gente para saber o seu valor.",
  pricedText: "Todos os recursos da Brasko, do primeiro pedido em diante.",
  footnote: "Tarifas de pagamento online e mensagens cobradas pela Meta são à parte.",
  footnoteLink: "Ver o que é à parte",
  cta: "Começar agora",
  ctaOnRequest: "Consultar o meu valor",
  included: {
    eyebrow: "Incluído na mensalidade",
    title: "Seu delivery no automático, *com tudo incluso.*",
    titleWithPrice: "Seu delivery no automático a partir de *{dia} por dia.*",
    notes: [
      { icon: "whatsapp", title: "A Malu vem junto", text: "Atendimento, carrinho recuperado e chamada de quem sumiu, sem contratar robô por fora." },
      { icon: "rocket", title: "Implantação acompanhada", text: "A nossa equipe ajuda a montar a loja e a conectar o WhatsApp." },
    ],
    highlights: [
      { title: "0%", text: "de comissão da Brasko por pedido no seu canal" },
      { title: "A Brasko inteira", text: "em qualquer tamanho de delivery" },
    ],
  },
  promises: [
    { icon: "percent", title: "0% de comissão", text: "A venda é sua" },
    { icon: "check", title: "Dinheiro na sua conta", text: "Pix e cartão direto para a loja" },
    { icon: "rocket", title: "Implantação guiada", text: "Passo a passo no painel" },
    { icon: "support", title: "Suporte humano", text: "Gente de verdade para ajudar" },
  ],
};

/** Resumo na Home: a perda em R$ para quem ainda não usa a Brasko e o plano ao lado. */
export const PLAN_TEASER = {
  title: "Sem canal próprio, quanto você está *deixando na mesa?*",
  text: "Arraste e veja em reais o que fica no aplicativo. Ao lado, o plano para trazer a venda para o seu canal.",
  revenueLabel: "Quanto você vende por mês no aplicativo",
  rateLabel: "Taxa que o aplicativo cobra",
  monthLabel: "Fica no aplicativo por mês",
  yearLabel: "Em um ano",
  alsoLost: "E ainda tem o cliente que pediu uma vez, sumiu e ninguém chamou de volta.",
  fullLink: "Calcular com a minha base de clientes",
  note: "Conta: vendas no aplicativo × taxa. Vale para os pedidos que passarem para o seu canal; sem descontar mensalidade e tarifas de pagamento.",
  planText: "Um plano só, com o sistema inteiro e sem comissão por pedido.",
  keepLabel: "Descontada a mensalidade, sobram",
  included: ["Cardápio digital com a sua marca", "Malu atendendo e trazendo o cliente de volta", "Pedidos, cozinha, salão e entregadores", "Fidelidade, cupons e financeiro"],
  plansLink: "Ver o plano completo",
};

/** O que não está na mensalidade, dito antes da contratação. */
export const PLANS_EXTRAS = {
  title: "O que é *cobrado à parte*",
  text: "Para você fazer a conta sem surpresa.",
  items: [
    { title: "Pagamento online", text: "Tarifas do Asaas, descontadas na conta da própria loja." },
    { title: "Mensagens de modelo", text: "Cobradas pela Meta quando saem fora da janela de 24 horas." },
    { title: "Nota fiscal", text: "Emissor de NFC-e e certificado digital contratados pela loja." },
    { title: "Domínio e equipamentos", text: "Registro do seu .com.br, impressora térmica e computador da cozinha." },
  ],
};

export const ABOUT = {
  title: "Para o dono *mandar no próprio negócio*",
  intro: "A Brasko reúne cardápio, a atendente Malu, cozinha, salão, entregadores, fidelidade, estoque e DRE em um só lugar, para restaurantes, hamburguerias, pizzarias, cafeterias e açaiterias.",
  origin: {
    title: "Uma história que *começa na cozinha*",
    pillars: [
      {
        title: "Por que a Brasko existe",
        text: "Nascemos dentro da rotina real de um delivery de hamburgueria, sentindo na pele as taxas altas dos aplicativos, a demora para responder o cliente no WhatsApp no horário de pico, a comanda perdida na cozinha e a dificuldade de fazer o cliente pedir de novo.",
      },
      {
        title: "Da operação real para uma plataforma multiloja",
        text: "As telas do sistema, do Cardápio Rápido que a Malu envia no WhatsApp aos pedidos na cozinha, ao app do entregador, às mesas e ao financeiro, foram pensadas a partir do dia a dia antes de virar plataforma para hamburguerias, cafeterias, pizzarias, açaiterias e restaurantes.",
      },
      {
        title: "Compromisso com o lojista",
        text: "Tecnologia direta ao ponto, sem comissão por pedido, com o pagamento online caindo direto na conta do estabelecimento e implantação acompanhada de perto.",
      },
    ],
  },
  valuesTitle: "No que a gente *acredita*",
  values: [
    { title: "A margem é sua", text: "Sem percentual sobre os pedidos." },
    { title: "O cliente é seu", text: "Cadastro, histórico e relacionamento ficam com a loja." },
    { title: "Operação de verdade", text: "Cozinha, impressão, garçom e entregador pensados para o horário de pico." },
    { title: "Número que fecha", text: "Ficha técnica, notinha por foto, CMV e DRE a partir das próprias vendas." },
  ],
};

export const CMV_PAGE = {
  title: "Calculadora de CMV *grátis*",
  subtitle: "Descubra quanto da sua receita vira custo de mercadoria. No sistema, a receita de cada prato e as compras lançadas por foto fazem essa conta andar.",
  fields: {
    openingStockCents: "Estoque Inicial (R$)",
    purchasesCents: "Compras do Mês (R$)",
    closingStockCents: "Estoque Final (R$)",
    revenueCents: "Receita/Faturamento do Mês (R$)",
  },
  levels: {
    IDEAL: { label: "Ideal", range: "até 28%", tips: ["Mantenha a ficha técnica atualizada a cada mudança de preço de fornecedor.", "Destaque no cardápio os itens de maior margem.", "Repita a contagem de estoque todo mês para não perder o controle."] },
    ATTENTION: { label: "Atenção", range: "acima de 28% até 35%", tips: ["Revise as porções: gramatura fora do padrão corrói a margem.", "Cote os insumos que mais pesam e renegocie.", "Reajuste itens cujo custo subiu e monte combos com acompanhamentos de boa margem."] },
    ALERT: { label: "Alerta", range: "acima de 35%", tips: ["Confira desperdício, perdas e retiradas sem registro.", "Calcule o custo de cada prato e reprecifique ou retire os que dão prejuízo.", "Reduza compras em excesso e controle a validade do estoque."] },
  },
  inconsistent: "O estoque final está maior que o estoque inicial somado às compras. Confira os valores.",
  missingRevenue: "Informe os valores e a receita do mês para ver o percentual e o diagnóstico.",
  cta: {
    ideal: { title: "CMV sob controle. Agora aumente a margem da venda.", text: "Com o custo no lugar, o próximo ganho está em vender direto: no seu canal não há comissão da Brasko sobre o pedido." },
    waste: { title: "levando o CMV a 28%", text: "Corte o desperdício com ficha técnica e estoque, e some a isso as vendas diretas sem comissão: as duas coisas aumentam a sua margem líquida." },
    button: "Quero aumentar minha margem",
  },
};

export const SIGNUP_PAGE = {
  title: "Quero meu *canal próprio*",
  subtitle: "Conte quem é você. Nossa equipe monta o próximo passo com você.",
  success: "Pedido recebido! Em breve falamos com você.",
  onlyWhatsApp: "Falta um passo: envie a mensagem pronta no WhatsApp para concluir.",
  submit: "Solicitar implantação",
  privacy: "Usamos seus dados apenas para falar sobre a implantação.",
};
