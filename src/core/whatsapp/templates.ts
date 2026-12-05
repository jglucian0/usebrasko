/**
 * Catálogo dos modelos (templates) de WhatsApp que o sistema envia FORA da janela de 24 h. Regra PURA, uma só fonte:
 * o texto que o operador cadastra na Meta, a ordem das variáveis ({{1}}, {{2}}…) e os exemplos que a Meta exige.
 *
 * O NOME DA LOJA É VARIÁVEL ("da Padaria Sol", "de Divino Burguer"): o mesmo modelo serve a todas as lojas e o
 * "do/da/de" vem escrito na própria frase da loja (ver `resolveStorePhrase`). Cada loja tem a SUA conta WhatsApp Business
 * (cobrança separada), então os mesmos modelos precisam ser criados em cada conta, com os mesmos nomes.
 *
 * Mudou um texto ou a ordem das variáveis aqui? O modelo na Meta precisa mudar junto (modelo aprovado não se edita:
 * crie um novo, com outro nome, e troque a variável de ambiente).
 */

export type TemplateKey = "SECOND_ORDER" | "WINBACK" | "REOPEN" | "CART" | "MILES_EXPIRY";

export type TemplateVarKey = "nome" | "atendente" | "loja" | "lanche" | "desconto" | "validade" | "itens" | "saldo" | "data";

export type TemplateVar = { key: TemplateVarKey; label: string; example: string };

export type TemplateSpec = {
  key: TemplateKey;
  title: string;
  /** Quando o sistema usa este modelo. */
  when: string;
  /** Variável de ambiente que guarda o NOME do modelo aprovado na Meta. */
  envVar: string;
  /** Nome sugerido ao criar na Meta (minúsculas, números e _). */
  suggestedName: string;
  category: "MARKETING" | "UTILITY";
  language: "pt_BR";
  /** Corpo, com {{1}}… na ordem de `vars`. */
  body: string;
  footer: string | null;
  /** Botão de URL com sufixo dinâmico: o texto e o caminho depois do endereço da loja. */
  button: { text: string; path: string } | null;
  /** Em ordem: a posição na lista é o número da variável ({{1}}, {{2}}…). */
  vars: TemplateVar[];
};

const OPT_OUT_FOOTER = "Para não receber mais mensagens, responda PARAR.";

const nome: TemplateVar = { key: "nome", label: "Primeiro nome do cliente", example: "João" };
const atendente: TemplateVar = { key: "atendente", label: "Nome da atendente", example: "Malu" };
const loja: TemplateVar = { key: "loja", label: 'A loja com o "do/da/de" (frase da loja)', example: "da Padaria Sol" };

export const TEMPLATE_SPECS: readonly TemplateSpec[] = [
  {
    key: "SECOND_ORDER",
    title: "Convite ao 2º pedido",
    when: "Cliente que pediu uma vez e ainda não voltou (Marketing → Resgate Automático), fora das 24 h.",
    envVar: "WHATSAPP_TEMPLATE_SECOND_ORDER",
    suggestedName: "brasko_segundo_pedido",
    category: "MARKETING",
    language: "pt_BR",
    body: "Oi, {{1}}! Aqui é a {{2}}, atendente {{3}}. Curtiu o seu {{4}}? Separei {{5}} de desconto nos itens do seu próximo pedido, válido até {{6}}. É só pedir que o desconto já está no seu carrinho!",
    footer: OPT_OUT_FOOTER,
    button: null,
    vars: [
      nome,
      atendente,
      loja,
      { key: "lanche", label: "Item que o cliente pediu (ou o favorito)", example: "X-Burger" },
      { key: "desconto", label: "Desconto", example: "15%" },
      { key: "validade", label: "Validade do desconto", example: "10/12" },
    ],
  },
  {
    key: "WINBACK",
    title: "Resgate de cliente sumido",
    when: "Cliente em risco ou perdido (Marketing → Resgate Automático), fora das 24 h.",
    envVar: "WHATSAPP_TEMPLATE_WINBACK",
    suggestedName: "brasko_resgate",
    category: "MARKETING",
    language: "pt_BR",
    body: "Oi, {{1}}! Aqui é a equipe {{2}}. Faz um tempinho que a gente não te vê por aqui: bateu saudade do seu {{3}}? Separei {{4}} de desconto nos itens do seu próximo pedido, válido até {{5}}. É só pedir que o desconto já está no seu carrinho!",
    footer: OPT_OUT_FOOTER,
    button: null,
    vars: [
      nome,
      loja,
      { key: "lanche", label: "Item favorito do cliente", example: "X-Burger" },
      { key: "desconto", label: "Desconto", example: "15%" },
      { key: "validade", label: "Validade do desconto", example: "10/12" },
    ],
  },
  {
    key: "REOPEN",
    title: "Aviso de loja aberta",
    when: "Cliente que chamou com a loja fechada e a loja abriu (já fora das 24 h).",
    envVar: "WHATSAPP_TEMPLATE_REOPEN",
    suggestedName: "brasko_loja_aberta",
    category: "MARKETING",
    language: "pt_BR",
    body: "Oi, {{1}}! Aqui é a {{2}}, atendente {{3}}. Já abrimos e estamos prontos para receber o seu pedido. Quer ver o cardápio?",
    footer: OPT_OUT_FOOTER,
    button: null,
    vars: [nome, atendente, loja],
  },
  {
    key: "CART",
    title: "Resgate de carrinho",
    when: "Cliente que chegou ao checkout e não finalizou (~10 min depois), fora das 24 h. Só com carrinho salvo.",
    envVar: "WHATSAPP_TEMPLATE_CART",
    suggestedName: "brasko_resgate_carrinho",
    category: "MARKETING",
    language: "pt_BR",
    body: "Oi, {{1}}! Aqui é a {{2}}, atendente {{3}}. Vi que você deixou {{4}} pronto no carrinho, mas não chegou a finalizar o pedido. Quer terminar agora?",
    footer: OPT_OUT_FOOTER,
    button: { text: "Finalizar pedido", path: "/carrinho/{{1}}" },
    vars: [nome, atendente, loja, { key: "itens", label: "Itens do carrinho", example: "2 X-Burger e 1 Batata" }],
  },
  {
    key: "MILES_EXPIRY",
    title: "Pontos ou milhas vencendo",
    when: "Cliente com saldo perto de vencer (Marketing → Fidelidade), fora das 24 h.",
    envVar: "WHATSAPP_TEMPLATE_MILES_EXPIRY",
    suggestedName: "brasko_saldo_vencendo",
    category: "MARKETING",
    language: "pt_BR",
    body: "Oi, {{1}}! Aqui é a equipe {{2}}. Você tem {{3}} para usar e eles vencem em {{4}}. Aproveite antes que expirem: é só pedir pelo nosso cardápio e resgatar no pedido.",
    footer: OPT_OUT_FOOTER,
    button: null,
    vars: [
      nome,
      loja,
      { key: "saldo", label: "Saldo com a unidade da loja", example: "1.250 milhas" },
      { key: "data", label: "Data de vencimento (dia/mês)", example: "30/12" },
    ],
  },
];

export function templateSpec(key: TemplateKey): TemplateSpec {
  const spec = TEMPLATE_SPECS.find((t) => t.key === key);
  if (!spec) throw new Error(`Modelo desconhecido: ${key}`);
  return spec;
}

/** Variáveis na ordem do modelo ({{1}}, {{2}}…). Falta um valor? Texto vazio é recusado pela Meta, então quem chama deve preencher tudo. */
export function templateParams(key: TemplateKey, values: Partial<Record<TemplateVarKey, string>>): string[] {
  return templateSpec(key).vars.map((v) => {
    const value = values[v.key]?.trim();
    if (!value) throw new Error(`Modelo ${key}: falta o valor de "${v.key}".`);
    return value;
  });
}

/** Corpo com os exemplos no lugar das variáveis (para conferir como o cliente vai ler). */
export function renderTemplateExample(spec: TemplateSpec, values?: Partial<Record<TemplateVarKey, string>>): string {
  return spec.body.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => {
    const v = spec.vars[Number(n) - 1];
    return (v && (values?.[v.key] ?? v.example)) || "";
  });
}

/** Endereço do botão de URL na Meta (a parte fixa vai no modelo e a variável é o sufixo). Nulo = sem botão ou sem endereço. */
export function templateButtonUrl(spec: TemplateSpec, storeBaseUrl: string | null | undefined): string | null {
  if (!spec.button) return null;
  const base = storeBaseUrl?.trim().replace(/\/+$/, "");
  return base ? `${base}${spec.button.path}` : null;
}

/**
 * Confere as regras da Meta para o corpo de um modelo: variáveis numeradas em sequência, todas usadas, nenhuma no começo
 * ou no fim, nenhuma colada em outra e todas com exemplo. Devolve os problemas (vazio = ok).
 */
export function validateTemplateSpec(spec: TemplateSpec): string[] {
  const problems: string[] = [];
  const found = [...spec.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const unique = [...new Set(found)];
  if (unique.length !== spec.vars.length) problems.push("A quantidade de variáveis no texto difere da lista.");
  unique.forEach((n, i) => {
    if (n !== i + 1) problems.push("As variáveis precisam aparecer numeradas em sequência ({{1}}, {{2}}…).");
  });
  if (/^\{\{/.test(spec.body) || /\}\}[.!?\s]*$/.test(spec.body)) problems.push("O texto não pode começar nem terminar com uma variável.");
  if (/\}\}\s*\{\{/.test(spec.body)) problems.push("Duas variáveis não podem ficar coladas.");
  for (const v of spec.vars) if (!v.example.trim()) problems.push(`A variável "${v.key}" precisa de exemplo.`);
  return problems;
}

/** Em qual contador de consumo entra o disparo de um modelo, pelo nome configurado no ambiente. Fora do catálogo: marketing. */
export function templateUsageProvider(name: string, env: Record<string, string | undefined>): "whatsapp_utility" | "whatsapp_marketing" {
  const spec = TEMPLATE_SPECS.find((s) => env[s.envVar]?.trim() === name);
  return spec?.category === "UTILITY" ? "whatsapp_utility" : "whatsapp_marketing";
}
