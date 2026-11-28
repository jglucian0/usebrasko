import { describe, expect, it } from "vitest";

import { computeOnboarding } from "./progress";
import { guideFor, MODULE_GUIDES } from "./guides";
import {
  completeOnboarding,
  computeWizard,
  DEFAULT_ONBOARDING_STATE,
  dismissGuide,
  moduleOffers,
  printSettingsForChoice,
  reopenGuide,
  resolveOnboardingState,
  shouldRedirectToWizard,
  withModule,
  type WizardFacts,
} from "./wizard";
import { ALL_MODULES, CORE_ONLY_MODULES } from "@/core/store/modules";

const day = { enabled: true, open: "18:00", close: "23:00" };
const ready: WizardFacts = {
  name: "Loja Teste",
  phoneWhatsapp: "5544999999999",
  hasAddress: true,
  openingHours: { "1": day },
  deliveryRulesSaved: true,
  pinConfirmed: true,
  deliveryMode: "DELIVERY",
  activeProducts: 3,
  paymentOrWhatsappConnected: false,
  asaasConfigured: false,
  whatsappConfigured: false,
  paymentOnDelivery: true,
  printReviewed: true,
  printChoice: "BROWSER",
};
const empty: WizardFacts = {
  name: "",
  phoneWhatsapp: null,
  hasAddress: false,
  openingHours: null,
  deliveryRulesSaved: false,
  pinConfirmed: false,
  deliveryMode: null,
  activeProducts: 0,
  paymentOrWhatsappConnected: false,
  asaasConfigured: false,
  whatsappConfigured: false,
  paymentOnDelivery: false,
  printReviewed: false,
  printChoice: null,
};

describe("computeWizard", () => {
  it("loja nova: nada pronto e a primeira etapa é a identidade", () => {
    const p = computeWizard(empty);
    expect(p.doneCount).toBe(0);
    expect(p.total).toBe(5);
    expect(p.currentStepId).toBe("identity");
    expect(p.canComplete).toBe(false);
  });

  it("tudo pronto libera a conclusão", () => {
    const p = computeWizard(ready);
    expect(p.doneCount).toBe(5);
    expect(p.currentStepId).toBeNull();
    expect(p.canComplete).toBe(true);
  });

  it("identidade exige nome, WhatsApp, endereço e um dia válido (abre != fecha)", () => {
    expect(computeWizard({ ...ready, name: "  " }).steps[0].done).toBe(false);
    expect(computeWizard({ ...ready, phoneWhatsapp: null }).steps[0].done).toBe(false);
    expect(computeWizard({ ...ready, hasAddress: false }).steps[0].done).toBe(false);
    expect(computeWizard({ ...ready, openingHours: { "1": { enabled: true, open: "10:00", close: "10:00" } } }).steps[0].done).toBe(false);
    expect(computeWizard({ ...ready, openingHours: { "1": { enabled: false, open: "10:00", close: "20:00" } } }).steps[0].done).toBe(false);
  });

  it("entrega: sem escolha pendente; com entrega exige pino confirmado E faixas", () => {
    expect(computeWizard({ ...ready, deliveryMode: null }).steps[1].done).toBe(false);
    const noPin = computeWizard({ ...ready, pinConfirmed: false }).steps[1];
    expect(noPin.done).toBe(false);
    expect(noPin.missing).toContain("confirmar o pino da loja no mapa");
    expect(computeWizard({ ...ready, deliveryRulesSaved: false }).steps[1].done).toBe(false);
  });

  it("apenas retirada não exige pino nem faixas", () => {
    const p = computeWizard({ ...ready, deliveryMode: "PICKUP_ONLY", pinConfirmed: false, deliveryRulesSaved: false });
    expect(p.steps[1].done).toBe(true);
    expect(p.canComplete).toBe(true);
  });

  it("cardápio: informa quantos produtos faltam", () => {
    const step = computeWizard({ ...ready, activeProducts: 1 }).steps[2];
    expect(step.done).toBe(false);
    expect(step.missing[0]).toBe("faltam 2 de 3 produtos ativos");
    expect(computeWizard({ ...ready, activeProducts: 3 }).steps[2].done).toBe(true);
  });

  it("pagamento na entrega libera a etapa mesmo sem Asaas/WhatsApp no ambiente", () => {
    expect(computeWizard({ ...ready, paymentOnDelivery: false }).steps[3].done).toBe(false);
    expect(computeWizard({ ...ready, paymentOnDelivery: true }).steps[3].done).toBe(true);
  });

  it("Asaas ou WhatsApp configurados também liberam, sem exigir a escolha", () => {
    expect(computeWizard({ ...ready, paymentOnDelivery: false, asaasConfigured: true }).steps[3].done).toBe(true);
    expect(computeWizard({ ...ready, paymentOnDelivery: false, whatsappConfigured: true }).steps[3].done).toBe(true);
  });

  it("impressão: qualquer escolha (inclusive sem impressora) conclui; nulo não", () => {
    expect(computeWizard({ ...ready, printChoice: null }).steps[4].done).toBe(false);
    expect(computeWizard({ ...ready, printChoice: "NONE" }).steps[4].done).toBe(true);
  });

  it("aponta a primeira pendente, não a última", () => {
    expect(computeWizard({ ...ready, activeProducts: 0, printChoice: null }).currentStepId).toBe("menu");
  });
});

describe("computeOnboarding (checklist) com modo retirada/pagamento na entrega", () => {
  const base = { hasAddress: true, deliveryRulesSaved: false, openingHours: { "1": day }, activeProducts: 3, paymentOrWhatsappConnected: false, printReviewed: true };
  it("só retirada dispensa faixas e pagamento na entrega dispensa conexões", () => {
    const p = computeOnboarding({ ...base, pickupOnly: true, paymentOnDelivery: true });
    expect(p.complete).toBe(true);
  });
  it("sem as flags continua exigindo", () => {
    expect(computeOnboarding(base).complete).toBe(false);
  });
});

describe("estado da ativação", () => {
  it("nulo ou lixo = pendente com os padrões", () => {
    expect(resolveOnboardingState(null)).toEqual(DEFAULT_ONBOARDING_STATE);
    expect(resolveOnboardingState("x").completed).toBe(false);
    expect(resolveOnboardingState({ completed: "sim", deliveryMode: "VOANDO" })).toMatchObject({ completed: false, deliveryMode: null });
  });

  it("lê o que foi gravado", () => {
    const s = resolveOnboardingState({ completed: true, completedAt: "2026-01-01T00:00:00.000Z", deliveryMode: "PICKUP_ONLY", paymentOnDelivery: true, printChoice: "NONE", dismissedGuides: ["dineIn"] });
    expect(s).toEqual({ completed: true, completedAt: "2026-01-01T00:00:00.000Z", deliveryMode: "PICKUP_ONLY", paymentOnDelivery: true, printChoice: "NONE", dismissedGuides: ["dineIn"] });
  });

  it("não compartilha o array do padrão entre chamadas", () => {
    const a = resolveOnboardingState(null);
    a.dismissedGuides.push("x");
    expect(resolveOnboardingState(null).dismissedGuides).toEqual([]);
  });

  it("só o dono pendente é redirecionado ao roteiro", () => {
    expect(shouldRedirectToWizard("OWNER", DEFAULT_ONBOARDING_STATE)).toBe(true);
    expect(shouldRedirectToWizard("KITCHEN", DEFAULT_ONBOARDING_STATE)).toBe(false);
    expect(shouldRedirectToWizard("OWNER", { ...DEFAULT_ONBOARDING_STATE, completed: true })).toBe(false);
  });

  it("completeOnboarding marca a data e é idempotente", () => {
    const first = completeOnboarding(DEFAULT_ONBOARDING_STATE, new Date("2026-05-01T12:00:00Z"));
    expect(first.completed).toBe(true);
    expect(first.completedAt).toBe("2026-05-01T12:00:00.000Z");
    const again = completeOnboarding(first, new Date("2026-06-01T12:00:00Z"));
    expect(again.completedAt).toBe("2026-05-01T12:00:00.000Z");
  });
});

describe("liberação dos módulos opcionais", () => {
  it("lista as ofertas em ordem de fase com o estado atual", () => {
    const offers = moduleOffers({ ...CORE_ONLY_MODULES, dineIn: true });
    expect(offers.map((o) => o.key)).toEqual(["marketing", "dineIn", "erpFinance"]);
    expect(offers.map((o) => o.phase)).toEqual([2, 3, 3]);
    expect(offers.find((o) => o.key === "dineIn")?.active).toBe(true);
    expect(offers.find((o) => o.key === "marketing")?.active).toBe(false);
  });

  it("withModule liga um sem mexer nos demais", () => {
    expect(withModule(CORE_ONLY_MODULES, "erpFinance", true)).toEqual({ dineIn: false, marketing: false, erpFinance: true });
    expect(withModule(ALL_MODULES, "marketing", false)).toEqual({ dineIn: true, marketing: false, erpFinance: true });
  });
});

describe("impressão", () => {
  it("sem impressora desliga; térmica e navegador imprimem tudo", () => {
    expect(printSettingsForChoice("NONE", null).mode).toBe("OFF");
    expect(printSettingsForChoice("THERMAL_AGENT", null).mode).toBe("ALL");
    expect(printSettingsForChoice("BROWSER", null).mode).toBe("ALL");
  });
  it("preserva papel e vias já escolhidos", () => {
    const s = printSettingsForChoice("THERMAL_AGENT", { paperWidth: 58, copies: 2 });
    expect(s.paperWidth).toBe(58);
    expect(s.copies).toBe(2);
  });
});

describe("guias dos módulos", () => {
  it("mostra só com o módulo ligado", () => {
    expect(guideFor("dineIn", CORE_ONLY_MODULES, DEFAULT_ONBOARDING_STATE)).toBeNull();
    expect(guideFor("dineIn", ALL_MODULES, DEFAULT_ONBOARDING_STATE)?.id).toBe("dineIn");
  });

  it("dispensar oculta e religar traz de volta", () => {
    const dismissed = dismissGuide(DEFAULT_ONBOARDING_STATE, "erpFinance");
    expect(dismissed.dismissedGuides).toEqual(["erpFinance"]);
    expect(dismissGuide(dismissed, "erpFinance")).toBe(dismissed);
    expect(guideFor("erpFinance", ALL_MODULES, dismissed)).toBeNull();
    expect(guideFor("erpFinance", ALL_MODULES, reopenGuide(dismissed, "erpFinance"))?.id).toBe("erpFinance");
  });

  it("o guia da gestão avançada segue Plano de Contas → Insumos → XML", () => {
    expect(MODULE_GUIDES.erpFinance.steps.map((s) => s.href)).toEqual(["/admin/financeiro?aba=contas", "/admin/estoque", "/admin/estoque/importar-xml"]);
  });
});
