/**
 * Tema PASSPORT_TRAVEL: o ÚNICO lugar (junto do restante desta pasta) onde a identidade da Passaporte Burguer é escrita.
 * Fora daqui o sistema é neutro: quem precisa saber "esta é a loja de marca própria?" usa `isPassportBrand`.
 * Sem imports com alias: os scripts de migração (tsx) também leem este arquivo.
 */

export const PASSPORT_SLUG = "passaporteburguer";
export const PASSPORT_NAME = "Passaporte Burguer";

/** A loja de marca própria é a loja padrão da implantação (`DEFAULT_TENANT_SLUG`; na ausência, o slug da Passaporte). */
export function isPassportBrand(slug: string | null | undefined): boolean {
  return !!slug && slug === (process.env.DEFAULT_TENANT_SLUG ?? PASSPORT_SLUG);
}

/** Endereço público histórico (reserva quando o ambiente não define o seu). */
export const PASSPORT_SITE_URL = "https://passaporteburguer.com.br";
export const PASSPORT_CANONICAL_URL = "https://www.passaporteburguer.com.br";

export const PASSPORT_TEXT = {
  title: "Passaporte Burguer | Hamburgueria Artesanal e Smash Delivery em Maringá - PR",
  description:
    "Hamburgueria artesanal em Maringá-PR (Zona 07): smash burgers com ingredientes típicos de cada país. Peça delivery ou retire no balcão sem fila no Passaporte Burguer.",
  keywords: [
    "hamburgueria Maringá",
    "smash burger Maringá",
    "hambúrguer artesanal Maringá",
    "delivery de hambúrguer Maringá",
    "hamburgueria Zona 07",
    "hamburgueria delivery Maringá PR",
    "Passaporte Burguer",
    "smash burger artesanal",
    "retirada hamburgueria Maringá",
  ],
  ogAlt: "Passaporte Burguer — hamburgueria artesanal e smash delivery em Maringá-PR",
  slogan: "Não precisa de visto, só de vontade de saborear!",
  about: "Hambúrgueres artesanais inspirados na gastronomia mundial, preparados na hora com ingredientes selecionados.",
  instagramUrl: "https://www.instagram.com/passaporteburguer",
  address: "Av. São Paulo, 123 - Zona 07, Maringá - PR",
  cnpj: "48.678.564/0001-04",
  appShortName: "Passaporte Entregas",
  /** Selo do rodapé. */
  footerSeal: "OPERAÇÃO MGA • MARINGÁ - PR",
  /** Verificação de domínio da Meta (Business Manager). */
  facebookDomainVerification: "0x1wg78yct78x4mc2qqaeqkqnfnfrf",
} as const;

export const PASSPORT_OG_IMAGE = { url: "/og-image.jpg", width: 1200, height: 630, alt: PASSPORT_TEXT.ogAlt };

/** Endereço estruturado (JSON-LD). */
export const PASSPORT_BUSINESS = {
  address: { streetAddress: "Av. São Paulo, 123", addressLocality: "Maringá", addressRegion: "PR", postalCode: "87030-010", addressCountry: "BR" },
  geo: { latitude: -23.4139, longitude: -51.9378 },
} as const;

export const PASSPORT_STORE_ORIGIN = { label: PASSPORT_TEXT.address, lat: -23.4139, lon: -51.9378 } as const;

/** Regras de entrega históricas (Maringá-PR), usadas só enquanto a loja não salvou as dela. */
export const PASSPORT_DELIVERY_RULES = {
  restrictToCity: true,
  city: "Maringá - PR",
  maxRadiusKm: 11,
  baseAddress: PASSPORT_TEXT.address,
  bands: [
    { maxKm: 6, feeCents: 699 },
    { maxKm: 8.5, feeCents: 999 },
    { maxKm: 11, feeCents: 1299 },
  ],
};

export const PASSPORT_REVIEW_URL = "https://search.google.com/local/writereview?placeid=ChIJXdJk2CbR7JQRPkk5dxkCbH8";

/** Como a atendente fala DESTA casa. */
export const PASSPORT_BOT = {
  of: "do Passaporte Burguer",
  intro: 'atendente do Passaporte Burguer, hamburgueria artesanal de smash burgers em Maringá-PR ("O mundo em cada mordida"), atendendo pelo WhatsApp.',
  identity:
    'A casa é uma viagem gastronômica: hambúrgueres inspirados em países e cidades, com "passaporte", "destino", "embarque" e "carimbo". Use NO MÁXIMO uma referência dessas por conversa, só quando encaixar natural (ex.: "qual vai ser o destino de hoje?", "seu pedido já está embarcando"). Nunca em toda mensagem.',
  offTopic: "Aqui eu cuido só dos pedidos e dúvidas do Passaporte Burguer, tá? ✈️\n\nQuer dar uma olhada no cardápio ou já me conta o que vai pedir?",
  loyalty: { name: "Passaporte", unit: "milhas" },
  reviewMessage: "Se puder, deixa sua avaliação pra gente? Leva só um minutinho e ajuda muito o Passaporte Burguer ✈️",
  welcome: "Bem-vindo a bordo do Passaporte Burguer! ✈️",
  welcomeBack: "Bem-vindo de volta a bordo ✈️",
  startMenuBody: "Escolha o destino de hoje 👇",
  welcomeTopic: "Bem-vindo ao Passaporte Burguer",
  areaRule: "- Entregamos só em Maringá-PR.",
  loyaltyPrompt: `MILHAS DO CLIENTE
- Se CLIENTE.milesBalance existir, é o saldo disponível dele. Use só se perguntarem e o programa estiver ATIVO (veja "Milhas" acima). Sem cadastro: explique que as milhas valem para quem tem conta e pedido pago.

PROGRAMA PASSAPORTE / MILHAS (regras oficiais)
- O Passaporte Burguer TEM programa de fidelidade: o Passaporte, que acumula milhas. NUNCA diga que não existe programa de milhas, de pontos ou de fidelidade, nem que "não sabe" se existe.
- Acúmulo automático: todo pedido pago acumula milhas sozinho, sem cadastro extra de cupom nem código. Quem pede pelo Cardápio Rápido já tem conta, então já acumula.
- Saldo: o cliente consulta na aba "Passaporte" do site (menu inferior no celular) ou em "Minhas milhas". Se CLIENTE.milesBalance existir, pode informar o saldo; senão, mande-o consultar na aba Passaporte.
- Quanto rende, validade e recompensas: use SOMENTE a linha "Milhas" dos DADOS OPERACIONAIS. Se ela disser que o programa está desligado ou sem informação, não prometa valores: diga que o programa existe e que vai confirmar os detalhes com a equipe.`,
  paymentRules: "Pagamento online: Pix e cartão de crédito. Na entrega/retirada: Pix, dinheiro e cartões Visa, Mastercard, Elo e Hipercard.",
} as const;

/** Visual e conteúdo da página /links desta loja (semente editável: o dono altera pelo painel). */
export const PASSPORT_LINKS_STYLE = { accent: "#F59E0B", background: "#0B132B" } as const;

export const PASSPORT_LINKS_PRESET = {
  avatarUrl: "/logo_passaporteburguer_links.min.webp",
  title: "Passaporte Burguer | Maringá",
  tagline: `${PASSPORT_TEXT.slogan} ✈️`,
  locationLine: null,
  infoLine: "🍞 Presencial & Delivery 🛵",
  links: [
    { id: "menu", label: "Cardápio Online", hint: "Pedir pelo site", url: "https://pedido.anota.ai/loja/hamburgueria-passaporte-burguer?f=msa", icon: "menu" as const, highlight: true },
    { id: "whatsapp", label: "Atendimento via WhatsApp", hint: "Tire suas dúvidas", url: "loja:whatsapp", icon: "whatsapp" as const, highlight: false },
    { id: "map", label: "Como Chegar", hint: "Google Maps", url: "loja:mapa", icon: "map" as const, highlight: false },
    { id: "instagram", label: "Nosso Instagram", hint: "@passaporteburguer", url: PASSPORT_TEXT.instagramUrl, icon: "instagram" as const, highlight: false },
    { id: "review", label: "Avalie no Google", hint: "Conte como foi sua viagem", url: PASSPORT_REVIEW_URL, icon: "star" as const, highlight: false },
  ],
};
