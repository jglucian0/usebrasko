import { describe, expect, it } from "vitest";

import { computeOnboarding, hasOpeningHours, type OnboardingFacts } from "./progress";

const day = { enabled: true, open: "18:00", close: "23:00" };
const full: OnboardingFacts = {
  hasAddress: true,
  deliveryRulesSaved: true,
  openingHours: { "1": day },
  activeProducts: 3,
  paymentOrWhatsappConnected: true,
  printReviewed: true,
};

describe("computeOnboarding", () => {
  it("loja nova: nenhum passo concluído", () => {
    const p = computeOnboarding({ hasAddress: false, deliveryRulesSaved: false, openingHours: null, activeProducts: 0, paymentOrWhatsappConnected: false, printReviewed: false });
    expect(p.doneCount).toBe(0);
    expect(p.total).toBe(5);
    expect(p.complete).toBe(false);
  });

  it("tudo pronto: completo", () => {
    const p = computeOnboarding(full);
    expect(p.complete).toBe(true);
    expect(p.doneCount).toBe(5);
  });

  it("entrega exige endereço E faixas salvas", () => {
    expect(computeOnboarding({ ...full, hasAddress: false }).steps[0].done).toBe(false);
    expect(computeOnboarding({ ...full, deliveryRulesSaved: false }).steps[0].done).toBe(false);
  });

  it("cardápio exige 3 produtos ativos", () => {
    expect(computeOnboarding({ ...full, activeProducts: 2 }).steps[2].done).toBe(false);
    expect(computeOnboarding({ ...full, activeProducts: 3 }).steps[2].done).toBe(true);
  });

  it("conta os passos concluídos", () => {
    const p = computeOnboarding({ ...full, activeProducts: 0, printReviewed: false });
    expect(p.doneCount).toBe(3);
    expect(p.complete).toBe(false);
  });
});

describe("hasOpeningHours", () => {
  it("todos os dias fechados não vale", () => {
    expect(hasOpeningHours({ "0": { enabled: false, open: "10:00", close: "20:00" } })).toBe(false);
    expect(hasOpeningHours({})).toBe(false);
    expect(hasOpeningHours(undefined)).toBe(false);
  });
  it("um dia aberto vale", () => {
    expect(hasOpeningHours({ "2": day })).toBe(true);
  });
});
