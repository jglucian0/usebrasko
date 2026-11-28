import { z } from "zod";

import type { AdminRole } from "@/core/schemas/common";
import { resolvePrintSettings, type PrintSettings } from "@/core/store/print-settings";
import { MODULE_LABELS, type ModuleKey, type StoreModules } from "@/core/store/modules";

import { hasOpeningHours, MIN_ACTIVE_PRODUCTS, type OnboardingFacts } from "./progress";

/**
 * Roteiro guiado da primeira sessão (`/admin/ativacao`). Regra pura: o estado vem de `store_settings.onboarding`
 * e os fatos do banco; aqui só se decide o que está pronto, para onde ir e o que concluir.
 * Loja nova nasce com estado nulo = ativação pendente; a migração marca as lojas que já existiam como concluídas.
 */
export type DeliveryMode = "DELIVERY" | "PICKUP_ONLY";
export type PrintChoice = "THERMAL_AGENT" | "BROWSER" | "NONE";

export const DELIVERY_MODES: readonly DeliveryMode[] = ["DELIVERY", "PICKUP_ONLY"];
export const PRINT_CHOICES: readonly PrintChoice[] = ["THERMAL_AGENT", "BROWSER", "NONE"];

export type OnboardingState = {
  completed: boolean;
  completedAt: string | null;
  deliveryMode: DeliveryMode | null;
  /** Começar recebendo só na entrega/balcão (sem Pix online nem WhatsApp automático). */
  paymentOnDelivery: boolean;
  printChoice: PrintChoice | null;
  /** Guias de módulo que o dono dispensou ("Entendi, ocultar guia"). */
  dismissedGuides: string[];
};

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  completed: false,
  completedAt: null,
  deliveryMode: null,
  paymentOnDelivery: false,
  printChoice: null,
  dismissedGuides: [],
};

const storedSchema = z.object({
  completed: z.boolean().catch(false),
  completedAt: z.string().nullable().catch(null),
  deliveryMode: z.enum(["DELIVERY", "PICKUP_ONLY"]).nullable().catch(null),
  paymentOnDelivery: z.boolean().catch(false),
  printChoice: z.enum(["THERMAL_AGENT", "BROWSER", "NONE"]).nullable().catch(null),
  dismissedGuides: z.array(z.string().max(40)).max(20).catch([]),
});

/** Completa o que veio do banco. Nulo/lixo = ativação pendente com os padrões. */
export function resolveOnboardingState(raw: unknown): OnboardingState {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_ONBOARDING_STATE, dismissedGuides: [] };
  const parsed = storedSchema.safeParse({ ...DEFAULT_ONBOARDING_STATE, ...(raw as object) });
  return parsed.success ? parsed.data : { ...DEFAULT_ONBOARDING_STATE, dismissedGuides: [] };
}

/* ------------------------------------------------------------------ */
/* Etapas                                                              */
/* ------------------------------------------------------------------ */

export type WizardFacts = OnboardingFacts & {
  name: string | null | undefined;
  phoneWhatsapp: string | null | undefined;
  /** O dono confirmou o pino da loja no mapa (coordenadas gravadas; nunca o ponto padrão do código). */
  pinConfirmed: boolean;
  deliveryMode: DeliveryMode | null;
  paymentOnDelivery: boolean;
  printChoice: PrintChoice | null;
  asaasConfigured: boolean;
  whatsappConfigured: boolean;
};

export type WizardStepId = "identity" | "delivery" | "menu" | "payments" | "printing";

export const WIZARD_STEP_ORDER: readonly WizardStepId[] = ["identity", "delivery", "menu", "payments", "printing"];

export type WizardStep = { id: WizardStepId; number: number; title: string; done: boolean; missing: string[] };

export type WizardProgress = {
  steps: WizardStep[];
  doneCount: number;
  total: number;
  /** Primeira etapa pendente; null com tudo pronto. */
  currentStepId: WizardStepId | null;
  canComplete: boolean;
};

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim().length > 0);
}

export function computeWizard(facts: WizardFacts): WizardProgress {
  const identityMissing: string[] = [];
  if (!hasText(facts.name)) identityMissing.push("nome da loja");
  if (!hasText(facts.phoneWhatsapp)) identityMissing.push("WhatsApp de contato");
  if (!facts.hasAddress) identityMissing.push("endereço");
  if (!hasOpeningHours(facts.openingHours)) identityMissing.push("ao menos 1 dia de funcionamento");

  const deliveryMissing: string[] = [];
  if (facts.deliveryMode === null) deliveryMissing.push("escolher entrega e retirada ou só retirada");
  else if (facts.deliveryMode === "DELIVERY") {
    if (!facts.pinConfirmed) deliveryMissing.push("confirmar o pino da loja no mapa");
    if (!facts.deliveryRulesSaved) deliveryMissing.push("faixas de frete");
  }

  const menuMissing: string[] = [];
  if (facts.activeProducts < MIN_ACTIVE_PRODUCTS) {
    menuMissing.push(`faltam ${MIN_ACTIVE_PRODUCTS - facts.activeProducts} de ${MIN_ACTIVE_PRODUCTS} produtos ativos`);
  }

  /* Sem credenciais no ambiente o dono não fica travado: "receber na entrega" libera a etapa. */
  const paymentsDone = facts.asaasConfigured || facts.whatsappConfigured || facts.paymentOnDelivery;
  const paymentsMissing = paymentsDone ? [] : ["escolher como vai receber"];

  const printingMissing = facts.printChoice === null ? ["escolher a impressão"] : [];

  const raw: Array<[WizardStepId, string, string[]]> = [
    ["identity", "Identidade e horários", identityMissing],
    ["delivery", "Mapa e entrega", deliveryMissing],
    ["menu", "Primeiros produtos", menuMissing],
    ["payments", "Receber e atender", paymentsMissing],
    ["printing", "Impressão e teste final", printingMissing],
  ];
  const steps: WizardStep[] = raw.map(([id, title, missing], i) => ({ id, number: i + 1, title, done: missing.length === 0, missing }));
  const doneCount = steps.filter((s) => s.done).length;
  const current = steps.find((s) => !s.done);
  return { steps, doneCount, total: steps.length, currentStepId: current?.id ?? null, canComplete: doneCount === steps.length };
}

/* ------------------------------------------------------------------ */
/* Redirecionamento e conclusão                                        */
/* ------------------------------------------------------------------ */

/** Só o dono é levado ao roteiro, e só enquanto a ativação não foi concluída. A cozinha nunca é redirecionada. */
export function shouldRedirectToWizard(role: AdminRole | string, state: OnboardingState): boolean {
  return role === "OWNER" && !state.completed;
}

/** Marca a ativação como concluída. Idempotente: concluir de novo mantém a data original. */
export function completeOnboarding(state: OnboardingState, now: Date): OnboardingState {
  if (state.completed) return state;
  return { ...state, completed: true, completedAt: now.toISOString() };
}

/** Dispensar um guia (sem duplicar). */
export function dismissGuide(state: OnboardingState, guideId: string): OnboardingState {
  if (state.dismissedGuides.includes(guideId)) return state;
  return { ...state, dismissedGuides: [...state.dismissedGuides, guideId] };
}

/** Ligar um módulo de novo mostra o guia de novo: tira da lista de dispensados. */
export function reopenGuide(state: OnboardingState, guideId: string): OnboardingState {
  if (!state.dismissedGuides.includes(guideId)) return state;
  return { ...state, dismissedGuides: state.dismissedGuides.filter((g) => g !== guideId) };
}

/* ------------------------------------------------------------------ */
/* Impressão                                                           */
/* ------------------------------------------------------------------ */

/**
 * Configuração de impressão correspondente à escolha visual. Agente térmico e navegador imprimem todo pedido novo
 * (o que muda é QUEM imprime: o agente do Windows ou o navegador do computador da cozinha); sem impressora = desligado.
 * Preserva papel, vias e página de código que o dono já tinha.
 */
export function printSettingsForChoice(choice: PrintChoice, current: unknown): PrintSettings {
  const base = resolvePrintSettings(current);
  return { ...base, mode: choice === "NONE" ? "OFF" : "ALL" };
}

/* ------------------------------------------------------------------ */
/* Módulos opcionais na tela de celebração                             */
/* ------------------------------------------------------------------ */

export type ModuleOffer = { key: ModuleKey; phase: 2 | 3; title: string; description: string; active: boolean };

const MODULE_PHASE: Record<ModuleKey, 2 | 3> = { marketing: 2, dineIn: 3, erpFinance: 3 };

/** Módulos que a celebração oferece, na ordem das fases (Marketing → Salão → Gestão avançada). */
export function moduleOffers(modules: StoreModules): ModuleOffer[] {
  const order: ModuleKey[] = ["marketing", "dineIn", "erpFinance"];
  return order.map((key) => ({ key, phase: MODULE_PHASE[key], ...MODULE_LABELS[key], active: modules[key] }));
}

/** Liga/desliga um módulo sem tocar nos outros (liberação em 1 clique). */
export function withModule(modules: StoreModules, key: ModuleKey, on: boolean): StoreModules {
  return { ...modules, [key]: on };
}
