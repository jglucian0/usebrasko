/**
 * Como citar a loja numa frase: "do Divino Burguer", "na Pizzaria Sol". Regra PURA.
 *
 * O gênero sai da palavra que diz o que a casa é (a primeira ou a última do nome). Nome sem nenhuma palavra
 * conhecida fica neutro ("de {nome}", "em {nome}"). O que o dono escreveu em "Como citar a loja" vence sempre.
 */

export type StoreGender = "M" | "F";

export type StorePhrases = {
  /** "do Divino Burguer", "da Pizzaria Sol", "de Sabores". */
  of: string;
  /** "no Divino Burguer", "na Pizzaria Sol", "em Sabores". */
  at: string;
};

const MASCULINE = new Set(
  (
    "acai armazem assado bar barzinho bistro boteco botequim buffet burger burgao burguer cafe cantinho carrinho " +
    "chef churrasco dog emporio espaco espeto espetinho food grill hamburger hamburguer hotdog lanche pastel " +
    "point pub quiosque rancho restaurante rei sabor smash sushi trailer"
  ).split(" "),
);

const FEMININE = new Set(
  (
    "acaiteria adega burgueria cafeteria cantina casa chapa choperia churrascaria confeitaria cozinha creperia " +
    "doceria esfiharia esquina hamburgueria hamburgaria kombi lanchonete loja marmitaria padaria panificadora " +
    "pastelaria peixaria petiscaria pizza pizzaria sorveteria tapiocaria taverna temakeria"
  ).split(" "),
);

/** Palavras do fim do nome que não dizem o que a casa é ("Divino Burguer Delivery"). */
const TRAILING = new Set(["delivery", "express", "oficial", "ltda", "me"]);

function words(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function genderOfWord(word: string | undefined): StoreGender | null {
  if (!word) return null;
  if (MASCULINE.has(word)) return "M";
  return FEMININE.has(word) ? "F" : null;
}

export function storeGender(name: string): StoreGender | null {
  const list = words(name);
  while (list.length > 1 && TRAILING.has(list[list.length - 1])) list.pop();
  /* "O Rei do Burguer" já traz o artigo: "do O Rei" ficaria errado. */
  if (list.length > 1 && (list[0] === "o" || list[0] === "a")) return null;
  return genderOfWord(list[0]) ?? genderOfWord(list[list.length - 1]);
}

const PREPOSITIONS = { M: { of: "do", at: "no" }, F: { of: "da", at: "na" }, NONE: { of: "de", at: "em" } } as const;
const AT_FOR_OF: Record<string, string> = { do: "no", da: "na", de: "em" };

/** `custom`: a frase do dono ("da Padaria Sol"); só vale aqui se começar com do/da/de. Sem nome: "da loja"/"na loja". */
export function storePhrases(name: string | null | undefined, custom?: string | null): StorePhrases {
  const own = custom?.replace(/\s+/g, " ").trim();
  const match = own ? /^(do|da|de) (.+)$/i.exec(own) : null;
  if (own && match) return { of: own, at: `${AT_FOR_OF[match[1].toLowerCase()]} ${match[2]}` };
  const clean = name?.replace(/\s+/g, " ").trim();
  if (!clean) return { of: "da loja", at: "na loja" };
  const preposition = PREPOSITIONS[storeGender(clean) ?? "NONE"];
  return { of: `${preposition.of} ${clean}`, at: `${preposition.at} ${clean}` };
}

/**
 * Acerta a preposição escrita antes de {loja} ("aqui na {loja}" vira "aqui no Divino Burguer"). Gênero
 * desconhecido ou sem nome: o texto fica como foi escrito.
 */
export function agreeStoreVariable(template: string, name: string | null | undefined): string {
  const gender = name?.trim() ? storeGender(name) : null;
  if (!gender) return template;
  return template.replace(/(?<![\p{L}])(no|na|do|da)(\s+\{loja\})/giu, (_all, preposition: string, rest: string) => {
    const kind = preposition[0].toLowerCase() === "n" ? "at" : "of";
    const right = PREPOSITIONS[gender][kind];
    return `${preposition[0] === preposition[0].toUpperCase() ? right[0].toUpperCase() + right.slice(1) : right}${rest}`;
  });
}
