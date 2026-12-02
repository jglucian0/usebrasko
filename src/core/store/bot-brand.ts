import { resolveNiche, type Niche } from "./niche";

/**
 * Como a atendente (Malu) fala DA LOJA: apresentação, identidade, boas-vindas, vocabulário da cozinha e o programa de
 * fidelidade. Regra PURA, sem banco. A loja de marca própria (a Passaporte, `flagship`) mantém os textos editoriais de
 * sempre; toda outra loja recebe texto gerado do que ela cadastrou (nome, nicho, cidade, programa), sem citar outra marca.
 *
 * Os textos evitam "do/da/no/na" + nome da loja (o gênero não dá para adivinhar): usam "de {nome}" ou só o nome.
 */

export type BotBrandInput = {
  /** Nome cadastrado da loja; nulo/vazio = não se sabe (texto neutro, sem nome). */
  name: string | null | undefined;
  flagship: boolean;
  niche: Niche | string | null | undefined;
  /** Cidade de atendimento ("Maringá - PR"), se cadastrada. */
  city?: string | null;
  loyalty?: { programName?: string | null; unitLabel?: string | null } | null;
};

export type BotBrand = {
  flagship: boolean;
  /** Nome da loja ou nulo. */
  name: string | null;
  /** Completa "Você só fala ___": "do Passaporte Burguer" / "de Divino Burguer" / "da loja". */
  of: string;
  /** Depois de "Você é a {atendente}, ": quem é a casa. */
  intro: string;
  /** Linha da identidade da marca no prompt. */
  identity: string;
  /** Resposta curta para assunto fora do escopo (exemplo do prompt e resposta fixa). */
  offTopic: string;
  /** Onde o pedido está sendo feito: "na chapa", "no forno", "em preparo". */
  cooking: string;
  /** Programa de fidelidade da loja (nome e unidade: "milhas", "pontos"). */
  loyalty: { name: string; unit: string };
  /** Pedido de avaliação (corpo do botão). */
  reviewMessage: string;
};

const NICHE_DESCRIPTOR: Record<Niche, string> = {
  HAMBURGUERIA: "hamburgueria artesanal",
  PIZZARIA: "pizzaria",
  RESTAURANTE: "restaurante",
  CAFETERIA: "cafeteria",
};

const COOKING: Record<Niche, string> = {
  HAMBURGUERIA: "na chapa",
  PIZZARIA: "no forno",
  RESTAURANTE: "em preparo",
  CAFETERIA: "em preparo",
};

const FLAGSHIP_INTRO =
  'atendente do Passaporte Burguer, hamburgueria artesanal de smash burgers em Maringá-PR ("O mundo em cada mordida"), atendendo pelo WhatsApp.';

const FLAGSHIP_IDENTITY =
  'A casa é uma viagem gastronômica: hambúrgueres inspirados em países e cidades, com "passaporte", "destino", "embarque" e "carimbo". Use NO MÁXIMO uma referência dessas por conversa, só quando encaixar natural (ex.: "qual vai ser o destino de hoje?", "seu pedido já está embarcando"). Nunca em toda mensagem.';

export function buildBotBrand(input: BotBrandInput): BotBrand {
  const niche = resolveNiche(input.niche);
  const name = input.name?.trim() || null;
  const cooking = COOKING[niche];
  const unit = input.loyalty?.unitLabel?.trim() || "pontos";
  const program = input.loyalty?.programName?.trim() || "Fidelidade";

  if (input.flagship) {
    return {
      flagship: true,
      name: name ?? "Passaporte Burguer",
      of: "do Passaporte Burguer",
      intro: FLAGSHIP_INTRO,
      identity: FLAGSHIP_IDENTITY,
      offTopic: "Aqui eu cuido só dos pedidos e dúvidas do Passaporte Burguer, tá? ✈️\n\nQuer dar uma olhada no cardápio ou já me conta o que vai pedir?",
      cooking,
      loyalty: { name: "Passaporte", unit: "milhas" },
      reviewMessage: "Se puder, deixa sua avaliação pra gente? Leva só um minutinho e ajuda muito o Passaporte Burguer ✈️",
    };
  }

  const city = input.city?.trim().replace(/\s*-\s*[A-Z]{2}$/, "") || null;
  const descriptor = NICHE_DESCRIPTOR[niche];
  return {
    flagship: false,
    name,
    of: name ? `de ${name}` : "da loja",
    intro: `atendente ${name ? `de ${name}` : "da loja"}, ${descriptor}${city ? ` em ${city}` : ""}, atendendo pelo WhatsApp.`,
    identity: `A casa${name ? ` é ${name}` : ""}: fale como a própria casa. Não invente história, slogan, campanha nem referências que não estejam no cardápio ou na base de conhecimento.`,
    offTopic: `Aqui eu cuido só dos pedidos e dúvidas ${name ? `de ${name}` : "da loja"}, tá?\n\nQuer dar uma olhada no cardápio ou já me conta o que vai pedir?`,
    cooking,
    loyalty: { name: program, unit },
    reviewMessage: `Se puder, deixa sua avaliação pra gente? Leva só um minutinho e ajuda muito${name ? ` ${name}` : " a loja"} 🙏`,
  };
}

/** Marca neutra: quando não foi possível ler a loja (nunca cai na marca de outra loja). */
export const NEUTRAL_BRAND: BotBrand = buildBotBrand({ name: null, flagship: false, niche: null });

/** Boas-vindas do primeiro contato (depois do "Boa noite!"). */
export function welcomeLine(brand: BotBrand, attendant: string): string {
  if (brand.flagship) return "Bem-vindo a bordo do Passaporte Burguer! ✈️";
  return brand.name ? `Aqui é a ${attendant}, de ${brand.name}. Que bom ter você por aqui!` : `Aqui é a ${attendant}. Que bom ter você por aqui!`;
}

/** Boas-vindas a quem já é cliente: no primeiro contato do dia e nas voltas seguintes. */
export function welcomeBackLine(brand: BotBrand, firstContactToday: boolean, firstName: string, greeting: string): string {
  const cap = greeting.charAt(0).toUpperCase() + greeting.slice(1);
  if (brand.flagship) return firstContactToday ? `${cap}, ${firstName}! Bem-vindo de volta a bordo ✈️` : `Oi de novo, ${firstName}! ✈️`;
  return firstContactToday ? `${cap}, ${firstName}! Que bom te ver de novo 😊` : `Oi de novo, ${firstName}!`;
}

/** Corpo do botão do Cardápio Rápido no primeiro contato. */
export function startMenuBody(brand: BotBrand): string {
  return brand.flagship ? "Escolha o destino de hoje 👇" : "Escolha seu pedido pelo cardápio 👇";
}

/**
 * A frase que cita a loja nos modelos de WhatsApp ("do Passaporte Burguer", "de Divino Burguer"). O que o dono escreveu
 * vence; senão sai do nome da loja ("de {nome}", ou "do Passaporte Burguer" para a loja de marca própria).
 */
export function resolveStorePhrase(input: { custom?: string | null; name: string | null | undefined; flagship: boolean }): string {
  const custom = input.custom?.replace(/\s+/g, " ").trim();
  if (custom) return custom;
  return buildBotBrand({ name: input.name, flagship: input.flagship, niche: null }).of;
}
