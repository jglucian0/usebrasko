import type { OpeningHours } from "@/core/store/opening-hours";

import { MIN_ACTIVE_PRODUCTS } from "./progress";
import { WIZARD_STEP_ORDER, type PrintChoice, type WizardFacts, type WizardProgress, type WizardStepId } from "./wizard";

/**
 * Conversa guiada da assistente (`AssistantGuidedFlow`): o que aparece em cada momento, os resumos das etapas já
 * respondidas, o caderno de progresso lateral e os módulos que serão liberados. Regra pura, sem React nem banco.
 */

export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}

/* ------------------------------------------------------------------ */
/* Horários                                                            */
/* ------------------------------------------------------------------ */

type DayKey = keyof OpeningHours;
/** Segunda a domingo (a semana do lojista), com a chave do banco (0 = domingo). */
export const WEEK_ORDER: readonly DayKey[] = ["1", "2", "3", "4", "5", "6", "0"];
const DAY_SHORT: Record<DayKey, string> = { "0": "Dom", "1": "Seg", "2": "Ter", "3": "Qua", "4": "Qui", "5": "Sex", "6": "Sáb" };

/** "Repetir horário de Seg a Dom": copia o horário de um dia para os sete, todos ligados. */
export function repeatDayHours(hours: OpeningHours, from: DayKey): OpeningHours {
  const source = hours[from];
  const copy = { enabled: true, open: source.open, close: source.close };
  return { "0": { ...copy }, "1": { ...copy }, "2": { ...copy }, "3": { ...copy }, "4": { ...copy }, "5": { ...copy }, "6": { ...copy } };
}

/** "18:00" -> "18h"; "18:30" -> "18h30". */
export function shortTime(value: string): string {
  const [h, m] = value.split(":");
  const hour = String(Number(h));
  return m && m !== "00" ? `${hour}h${m}` : `${hour}h`;
}

/** "Seg a Dom 18h–23h"; dias com horários diferentes viram trechos separados por vírgula. Sem dia ativo: "sem horário". */
export function summarizeHours(hours: Partial<OpeningHours> | null | undefined): string {
  if (!hours) return "sem horário";
  const runs: Array<{ from: DayKey; to: DayKey; label: string }> = [];
  for (const key of WEEK_ORDER) {
    const day = hours[key];
    if (!day?.enabled) continue;
    const label = `${shortTime(day.open)}–${shortTime(day.close)}`;
    const last = runs[runs.length - 1];
    const lastIndex = last ? WEEK_ORDER.indexOf(last.to) : -2;
    if (last && last.label === label && lastIndex === WEEK_ORDER.indexOf(key) - 1) last.to = key;
    else runs.push({ from: key, to: key, label });
  }
  if (runs.length === 0) return "sem horário";
  return runs.map((r) => `${r.from === r.to ? DAY_SHORT[r.from] : `${DAY_SHORT[r.from]} a ${DAY_SHORT[r.to]}`} ${r.label}`).join(", ");
}

/* ------------------------------------------------------------------ */
/* Balões resumidos das etapas respondidas                             */
/* ------------------------------------------------------------------ */

export const PRINT_CHOICE_LABEL: Record<PrintChoice, string> = {
  THERMAL_AGENT: "Impressora térmica",
  BROWSER: "Impressão pelo navegador",
  NONE: "Só na tela de Pedidos (KDS)",
};

export function summarizeStep(id: WizardStepId, facts: WizardFacts): string {
  switch (id) {
    case "identity":
      return `${facts.name?.trim() || "Loja"} • ${summarizeHours(facts.openingHours)}`;
    case "delivery":
      if (facts.deliveryMode === "PICKUP_ONLY") return "Apenas retirada no balcão";
      if (facts.deliveryMode === "DELIVERY") return "Entrega e retirada • pino da loja confirmado";
      return "Ainda não escolhido";
    case "menu":
      return `${facts.activeProducts} ${facts.activeProducts === 1 ? "produto ativo" : "produtos ativos"} no cardápio`;
    case "payments":
      if (facts.paymentOnDelivery) return "Recebendo na entrega (dinheiro / maquininha)";
      if (facts.asaasConfigured) return "Pix e cartão pelo site";
      if (facts.whatsappConfigured) return "WhatsApp conectado";
      return "Ainda não escolhido";
    case "printing":
      return facts.printChoice ? PRINT_CHOICE_LABEL[facts.printChoice] : "Ainda não escolhido";
  }
}

/* ------------------------------------------------------------------ */
/* Cardápio                                                            */
/* ------------------------------------------------------------------ */

export type MenuGreeting = { kind: "none" | "partial" | "ready"; text: string; canAdvance: boolean };

/** A assistente reconhece sozinha o que já existe no cardápio (sem mandar o dono a outra aba). */
export function menuGreeting(activeProducts: number): MenuGreeting {
  if (activeProducts >= MIN_ACTIVE_PRODUCTS) {
    return { kind: "ready", text: `Vi que você já tem ${activeProducts} produtos prontos no cardápio!`, canAdvance: true };
  }
  if (activeProducts <= 0) {
    return { kind: "none", text: `Vamos montar o começo do seu cardápio: preciso de ${MIN_ACTIVE_PRODUCTS} produtos.`, canAdvance: false };
  }
  const missing = MIN_ACTIVE_PRODUCTS - activeProducts;
  return { kind: "partial", text: `Você já tem ${activeProducts}. Faltam ${missing} para a loja ficar pronta.`, canAdvance: false };
}

/* ------------------------------------------------------------------ */
/* Recebimento                                                         */
/* ------------------------------------------------------------------ */

export type PaymentOptionId = "ONLINE" | "ON_DELIVERY";
export type PaymentOption = { id: PaymentOptionId; enabled: boolean };

/** Pix/cartão pelo site só quando já está ativo; receber na entrega está sempre disponível. */
export function paymentOptions(facts: Pick<WizardFacts, "asaasConfigured">): PaymentOption[] {
  return [
    { id: "ONLINE", enabled: facts.asaasConfigured },
    { id: "ON_DELIVERY", enabled: true },
  ];
}

/* ------------------------------------------------------------------ */
/* Conversa: o que aparece e para onde ir                              */
/* ------------------------------------------------------------------ */

export type BubbleStatus = "summary" | "active";
export type FlowBubble = { id: WizardStepId; status: BubbleStatus };

/**
 * Balões visíveis na conversa, na ordem das etapas: as respondidas ficam recolhidas ("summary"), a etapa em foco
 * aparece aberta ("active") e as pendentes futuras ainda não aparecem (1 foco por vez).
 */
export function flowBubbles(progress: WizardProgress, activeId: WizardStepId): FlowBubble[] {
  const bubbles: FlowBubble[] = [];
  for (const step of progress.steps) {
    if (step.id === activeId) bubbles.push({ id: step.id, status: "active" });
    else if (step.done) bubbles.push({ id: step.id, status: "summary" });
  }
  return bubbles;
}

/**
 * Para onde a conversa vai depois de responder uma etapa: a próxima pendente (primeiro à frente, senão qualquer
 * uma que tenha ficado para trás). Tudo pronto = null (a assistente oferece concluir).
 */
export function nextStepAfter(progress: WizardProgress, fromId: WizardStepId): WizardStepId | null {
  const pending = progress.steps.filter((s) => !s.done && s.id !== fromId);
  if (pending.length === 0) return null;
  const fromIndex = WIZARD_STEP_ORDER.indexOf(fromId);
  const ahead = pending.find((s) => WIZARD_STEP_ORDER.indexOf(s.id) > fromIndex);
  return (ahead ?? pending[0]).id;
}

/** Etapa em que a conversa começa (a primeira pendente; tudo pronto = última, pronta para concluir). */
export function startingStep(progress: WizardProgress): WizardStepId {
  return progress.currentStepId ?? "printing";
}

/** A conversa começa com a saudação só quando nada foi respondido ainda. */
export function shouldGreet(progress: WizardProgress): boolean {
  return progress.doneCount === 0;
}

/* ------------------------------------------------------------------ */
/* Caderno da Malu (painel lateral)                                    */
/* ------------------------------------------------------------------ */

export type NotebookStatus = "done" | "current" | "todo";
export type NotebookItem = { id: WizardStepId; number: number; title: string; status: NotebookStatus };
export type Notebook = { current: number; total: number; percent: number; items: NotebookItem[] };

/**
 * Caderno de progresso ao vivo. "Etapa X de 5" acompanha a etapa em foco; a porcentagem conta só o que está
 * realmente concluído. A etapa em foco aparece como "current" mesmo que já esteja concluída (revisão pelo "Alterar").
 */
export function buildNotebook(progress: WizardProgress, activeId: WizardStepId | null): Notebook {
  const items: NotebookItem[] = progress.steps.map((s) => ({
    id: s.id,
    number: s.number,
    title: s.title,
    status: s.id === activeId ? "current" : s.done ? "done" : "todo",
  }));
  const active = progress.steps.find((s) => s.id === activeId);
  return {
    current: active?.number ?? progress.total,
    total: progress.total,
    percent: Math.round((progress.doneCount / progress.total) * 100),
    items,
  };
}

export type LockedModule = { id: "team" | "marketing" | "dineIn" | "erpFinance"; title: string; description: string };

/** Recursos que serão liberados depois da ativação (mostrados com cadeado, só para educar o dono). */
export const LOCKED_MODULES: readonly LockedModule[] = [
  { id: "team", title: "Equipe & Motoboys", description: "Contas da cozinha, garçons e entregadores." },
  { id: "marketing", title: "Marketing & Fidelidade", description: "Cupons, links com QR Code e programa de fidelidade." },
  { id: "dineIn", title: "Salão & Mesas", description: "Mesas com QR Code, conta por mesa e garçons." },
  { id: "erpFinance", title: "Estoque & DRE", description: "Fichas técnicas, custo médio e DRE gerencial." },
];
