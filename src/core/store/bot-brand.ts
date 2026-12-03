import { resolveNiche, type Niche } from "./niche";
import { storePhrases } from "./store-article";
import { PASSPORT_BOT, PASSPORT_NAME } from "../themes/passport-travel/identity";

/**
 * Como a atendente (Malu) fala DA LOJA: apresentação, identidade, boas-vindas, vocabulário da cozinha e o programa de
 * fidelidade. Regra PURA, sem banco. A loja de marca própria (`flagship`) usa os textos do tema
 * PASSPORT_TRAVEL; toda outra loja recebe texto gerado do que ela cadastrou (nome, nicho, cidade, programa), sem citar outra marca.
 *
 * "do/da/de" + nome da loja sai de `store-article.ts`.
 */

export type BotBrandInput = {
  /** Nome cadastrado da loja; nulo/vazio = não se sabe (texto neutro, sem nome). */
  name: string | null | undefined;
  flagship: boolean;
  niche: Niche | string | null | undefined;
  /** Cidade de atendimento ("Maringá - PR"), se cadastrada. */
  city?: string | null;
  /** "Como citar a loja" escrito pelo dono ("da Padaria Sol"). */
  storePhrase?: string | null;
  loyalty?: { programName?: string | null; unitLabel?: string | null } | null;
};

export type BotBrand = {
  flagship: boolean;
  /** Nome da loja ou nulo. */
  name: string | null;
  /** Completa "Você só fala ___": "do Divino Burguer" / "da loja". */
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

export function buildBotBrand(input: BotBrandInput): BotBrand {
  const niche = resolveNiche(input.niche);
  const name = input.name?.trim() || null;
  const cooking = COOKING[niche];
  const unit = input.loyalty?.unitLabel?.trim() || "pontos";
  const program = input.loyalty?.programName?.trim() || "Fidelidade";

  if (input.flagship) {
    return {
      flagship: true,
      name: name ?? PASSPORT_NAME,
      of: PASSPORT_BOT.of,
      intro: PASSPORT_BOT.intro,
      identity: PASSPORT_BOT.identity,
      offTopic: PASSPORT_BOT.offTopic,
      cooking,
      loyalty: { ...PASSPORT_BOT.loyalty },
      reviewMessage: PASSPORT_BOT.reviewMessage,
    };
  }

  const city = input.city?.trim().replace(/\s*-\s*[A-Z]{2}$/, "") || null;
  const descriptor = NICHE_DESCRIPTOR[niche];
  const { of } = storePhrases(name, input.storePhrase);
  return {
    flagship: false,
    name,
    of,
    intro: `atendente ${of}, ${descriptor}${city ? ` em ${city}` : ""}, atendendo pelo WhatsApp.`,
    identity: `A casa${name ? ` é ${name}` : ""}: fale como a própria casa. Não invente história, slogan, campanha nem referências que não estejam no cardápio ou na base de conhecimento.`,
    offTopic: `Aqui eu cuido só dos pedidos e dúvidas ${of}, tá?\n\nQuer dar uma olhada no cardápio ou já me conta o que vai pedir?`,
    cooking,
    loyalty: { name: program, unit },
    reviewMessage: `Se puder, deixa sua avaliação pra gente? Leva só um minutinho e ajuda muito ${name ?? "a loja"} 🙏`,
  };
}

/** Marca neutra: quando não foi possível ler a loja (nunca cai na marca de outra loja). */
export const NEUTRAL_BRAND: BotBrand = buildBotBrand({ name: null, flagship: false, niche: null });

/** Boas-vindas do primeiro contato (depois do "Boa noite!"). */
export function welcomeLine(brand: BotBrand, attendant: string): string {
  if (brand.flagship) return PASSPORT_BOT.welcome;
  return brand.name ? `Aqui é a ${attendant}, ${brand.of}. Que bom ter você por aqui!` : `Aqui é a ${attendant}. Que bom ter você por aqui!`;
}

/** Boas-vindas a quem já é cliente: no primeiro contato do dia e nas voltas seguintes. */
export function welcomeBackLine(brand: BotBrand, firstContactToday: boolean, firstName: string, greeting: string): string {
  const cap = greeting.charAt(0).toUpperCase() + greeting.slice(1);
  if (brand.flagship) return firstContactToday ? `${cap}, ${firstName}! ${PASSPORT_BOT.welcomeBack}` : `Oi de novo, ${firstName}! ✈️`;
  return firstContactToday ? `${cap}, ${firstName}! Que bom te ver de novo 😊` : `Oi de novo, ${firstName}!`;
}

/** Corpo do botão do Cardápio Rápido no primeiro contato. */
export function startMenuBody(brand: BotBrand): string {
  return brand.flagship ? PASSPORT_BOT.startMenuBody : "Escolha seu pedido pelo cardápio 👇";
}

/**
 * A frase que cita a loja nos modelos de WhatsApp ("do Divino Burguer"). O que o dono escreveu vence; senão sai do
 * nome da loja (`store-article.ts`; a de marca própria tem a frase no tema).
 */
export function resolveStorePhrase(input: { custom?: string | null; name: string | null | undefined; flagship: boolean }): string {
  const custom = input.custom?.replace(/\s+/g, " ").trim();
  if (custom) return custom;
  return buildBotBrand({ name: input.name, flagship: input.flagship, niche: null }).of;
}
