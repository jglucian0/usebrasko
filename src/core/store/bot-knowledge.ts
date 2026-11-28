import { z } from "zod";

/**
 * Base de conhecimento da Malu: respostas que a loja escreve no painel (formas de pagamento extras, alergênicos,
 * estacionamento, política de troca...). Entram no prompt como fonte oficial; o que não estiver aqui nem nos dados da
 * loja, a Malu continua sem afirmar (confirma com a equipe).
 */
export type KnowledgeEntry = {
  id: string;
  /** Pergunta ou assunto, ex.: "Aceitam vale-refeição?" */
  title: string;
  /** Resposta oficial da casa. */
  answer: string;
  enabled: boolean;
};

export const MAX_KNOWLEDGE_ENTRIES = 40;
export const MAX_TITLE = 80;
export const MAX_ANSWER = 600;
/** Teto do texto que vai ao prompt (as entradas ligadas somadas). */
export const MAX_KNOWLEDGE_CHARS = 9000;

export const knowledgeEntrySchema = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2, "Dê um título à informação (ex.: Aceitam vale-refeição?).").max(MAX_TITLE),
  answer: z.string().trim().min(2, "Escreva a resposta.").max(MAX_ANSWER, `Resposta: até ${MAX_ANSWER} caracteres.`),
  enabled: z.boolean(),
});

export const knowledgeSchema = z
  .array(knowledgeEntrySchema)
  .max(MAX_KNOWLEDGE_ENTRIES, `No máximo ${MAX_KNOWLEDGE_ENTRIES} informações.`)
  .refine((list) => new Set(list.map((e) => e.id)).size === list.length, "Informações repetidas.")
  .refine(
    (list) => list.filter((e) => e.enabled).reduce((n, e) => n + e.title.length + e.answer.length, 0) <= MAX_KNOWLEDGE_CHARS,
    "Texto demais: desligue ou encurte algumas informações.",
  );

/** Completa o que veio do banco (nulo/inválido) com lista vazia. */
export function resolveKnowledge(raw: unknown): KnowledgeEntry[] {
  const parsed = knowledgeSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/** Atalhos para começar: o dono escolhe e só preenche a resposta. */
export const KNOWLEDGE_SUGGESTIONS: readonly string[] = [
  "Aceitam vale-refeição ou alimentação?",
  "Tem opção vegetariana?",
  "Quais são os alergênicos?",
  "Qual o endereço e como chegar?",
  "Tem estacionamento ou consumo no local?",
  "Fazem pedido para festa ou grande quantidade?",
  "Como funciona a troca ou o reembolso?",
  "O pedido pode ser pago na entrega?",
];

/** Texto do prompt: uma linha por informação ligada. Vazio = a Malu não recebe a seção. */
export function renderKnowledge(entries: KnowledgeEntry[]): string {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();
  return entries
    .filter((e) => e.enabled && e.title.trim() && e.answer.trim())
    .map((e) => `- ${flat(e.title)}: ${flat(e.answer)}`)
    .join("\n");
}
