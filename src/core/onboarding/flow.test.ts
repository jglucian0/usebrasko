import { describe, expect, it } from "vitest";

import {
  buildNotebook,
  firstName,
  flowBubbles,
  LOCKED_MODULES,
  menuGreeting,
  nextStepAfter,
  paymentOptions,
  repeatDayHours,
  shortTime,
  shouldGreet,
  startingStep,
  summarizeHours,
  summarizeStep,
} from "./flow";
import { computeWizard, printSettingsForChoice, type WizardFacts } from "./wizard";
import type { OpeningHours } from "@/core/store/opening-hours";

const mk = (enabled: boolean, open = "18:00", close = "23:00") => ({ enabled, open, close });
const week: OpeningHours = { "0": mk(true), "1": mk(true), "2": mk(true), "3": mk(true), "4": mk(true), "5": mk(true), "6": mk(true) };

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
const ready: WizardFacts = {
  ...empty,
  name: "Passaporte Burguer",
  phoneWhatsapp: "5544999999999",
  hasAddress: true,
  openingHours: week,
  deliveryRulesSaved: true,
  pinConfirmed: true,
  deliveryMode: "DELIVERY",
  activeProducts: 4,
  paymentOnDelivery: true,
  printReviewed: true,
  printChoice: "BROWSER",
};

describe("firstName", () => {
  it("pega o primeiro nome", () => {
    expect(firstName("  João Gabriel Luciano ")).toBe("João");
    expect(firstName("Ana")).toBe("Ana");
    expect(firstName("")).toBe("");
    expect(firstName(null)).toBe("");
  });
});

describe("horários", () => {
  it("repeatDayHours copia um dia para os sete, ligados", () => {
    const base: OpeningHours = { ...week, "1": mk(true, "11:00", "15:00"), "0": mk(false), "3": mk(false) };
    const out = repeatDayHours(base, "1");
    for (const k of ["0", "1", "2", "3", "4", "5", "6"] as const) expect(out[k]).toEqual(mk(true, "11:00", "15:00"));
    expect(base["0"].enabled).toBe(false); // não muta o original
  });

  it("shortTime", () => {
    expect(shortTime("18:00")).toBe("18h");
    expect(shortTime("09:30")).toBe("9h30");
  });

  it("summarizeHours agrupa a semana (Seg a Dom) e separa trechos diferentes", () => {
    expect(summarizeHours(week)).toBe("Seg a Dom 18h–23h");
    expect(summarizeHours({ ...week, "5": mk(true, "18:00", "00:00"), "6": mk(true, "18:00", "00:00") })).toBe("Seg a Qui 18h–23h, Sex a Sáb 18h–0h, Dom 18h–23h");
    expect(summarizeHours({ ...week, "0": mk(false), "2": mk(false) })).toBe("Seg 18h–23h, Qua a Sáb 18h–23h");
  });

  it("sem dia ativo", () => {
    expect(summarizeHours(null)).toBe("sem horário");
    expect(summarizeHours({ "1": mk(false) })).toBe("sem horário");
  });
});

describe("summarizeStep", () => {
  it("identidade: nome e horários", () => {
    expect(summarizeStep("identity", ready)).toBe("Passaporte Burguer • Seg a Dom 18h–23h");
  });
  it("entrega", () => {
    expect(summarizeStep("delivery", ready)).toContain("Entrega e retirada");
    expect(summarizeStep("delivery", { ...ready, deliveryMode: "PICKUP_ONLY" })).toBe("Apenas retirada no balcão");
  });
  it("cardápio no singular e plural", () => {
    expect(summarizeStep("menu", { ...ready, activeProducts: 1 })).toBe("1 produto ativo no cardápio");
    expect(summarizeStep("menu", ready)).toBe("4 produtos ativos no cardápio");
  });
  it("recebimento", () => {
    expect(summarizeStep("payments", ready)).toContain("na entrega");
    expect(summarizeStep("payments", { ...ready, paymentOnDelivery: false, asaasConfigured: true })).toBe("Pix e cartão pelo site");
  });
  it("impressão", () => {
    expect(summarizeStep("printing", ready)).toBe("Impressão pelo navegador");
    expect(summarizeStep("printing", { ...ready, printChoice: "NONE" })).toBe("Só na tela de Pedidos (KDS)");
  });
});

describe("cardápio: reconhecimento automático", () => {
  it("3 ou mais produtos: reconhece e deixa avançar em 1 clique", () => {
    const g = menuGreeting(5);
    expect(g.kind).toBe("ready");
    expect(g.text).toBe("Vi que você já tem 5 produtos prontos no cardápio!");
    expect(g.canAdvance).toBe(true);
    expect(menuGreeting(3).canAdvance).toBe(true);
  });
  it("menos de 3: diz quantos faltam e não avança", () => {
    expect(menuGreeting(2)).toMatchObject({ kind: "partial", canAdvance: false });
    expect(menuGreeting(2).text).toContain("Faltam 1");
    expect(menuGreeting(0)).toMatchObject({ kind: "none", canAdvance: false });
  });
});

describe("recebimento", () => {
  it("Pix/cartão só habilitado com Asaas ativo; entrega sempre", () => {
    expect(paymentOptions({ asaasConfigured: false })).toEqual([
      { id: "ONLINE", enabled: false },
      { id: "ON_DELIVERY", enabled: true },
    ]);
    expect(paymentOptions({ asaasConfigured: true }).find((o) => o.id === "ONLINE")?.enabled).toBe(true);
  });
});

describe("transições da conversa", () => {
  it("começa pela saudação só com nada respondido, na primeira pendente", () => {
    const p = computeWizard(empty);
    expect(shouldGreet(p)).toBe(true);
    expect(startingStep(p)).toBe("identity");
    const half = computeWizard({ ...ready, activeProducts: 0, printChoice: null });
    expect(shouldGreet(half)).toBe(false);
    expect(startingStep(half)).toBe("menu");
  });

  it("tudo pronto começa na última etapa", () => {
    expect(startingStep(computeWizard(ready))).toBe("printing");
  });

  it("depois de responder, vai à próxima pendente à frente", () => {
    const p = computeWizard({ ...ready, activeProducts: 0, printChoice: null });
    expect(nextStepAfter(p, "identity")).toBe("menu");
    expect(nextStepAfter(p, "menu")).toBe("printing");
  });

  it("se só sobrou uma etapa para trás, volta a ela", () => {
    const p = computeWizard({ ...ready, activeProducts: 0 });
    expect(nextStepAfter(p, "printing")).toBe("menu");
  });

  it("tudo respondido: null (oferece concluir)", () => {
    expect(nextStepAfter(computeWizard(ready), "printing")).toBeNull();
  });

  it("balões: respondidas recolhidas, foco aberto, futuras escondidas", () => {
    const p = computeWizard({ ...ready, activeProducts: 0, paymentOnDelivery: false, printChoice: null });
    expect(flowBubbles(p, "menu")).toEqual([
      { id: "identity", status: "summary" },
      { id: "delivery", status: "summary" },
      { id: "menu", status: "active" },
    ]);
  });

  it("'Alterar' reabre uma etapa respondida sem perder as demais", () => {
    const p = computeWizard(ready);
    const bubbles = flowBubbles(p, "identity");
    expect(bubbles[0]).toEqual({ id: "identity", status: "active" });
    expect(bubbles.slice(1).every((b) => b.status === "summary")).toBe(true);
    expect(bubbles).toHaveLength(5);
  });
});

describe("salvamento automático da impressão", () => {
  it("a escolha vira configuração na hora (sem outra tela)", () => {
    expect(printSettingsForChoice("BROWSER", null).mode).toBe("ALL");
    expect(printSettingsForChoice("THERMAL_AGENT", { paperWidth: 58 })).toMatchObject({ mode: "ALL", paperWidth: 58 });
    expect(printSettingsForChoice("NONE", { mode: "ALL" }).mode).toBe("OFF");
  });
  it("escolher impressão conclui a etapa 5 no progresso", () => {
    expect(computeWizard({ ...ready, printChoice: null }).steps[4].done).toBe(false);
    expect(computeWizard({ ...ready, printChoice: "NONE" }).steps[4].done).toBe(true);
  });
});

describe("caderno da Malu", () => {
  it("loja nova: etapa 1 de 5 e 0%", () => {
    const n = buildNotebook(computeWizard(empty), "identity");
    expect(n).toMatchObject({ current: 1, total: 5, percent: 0 });
    expect(n.items.map((i) => i.status)).toEqual(["current", "todo", "todo", "todo", "todo"]);
  });

  it("acompanha a etapa em foco e conta só o concluído", () => {
    const n = buildNotebook(computeWizard({ ...ready, activeProducts: 0, paymentOnDelivery: false, printChoice: null }), "menu");
    expect(n.current).toBe(3);
    expect(n.percent).toBe(40);
    expect(n.items.map((i) => i.status)).toEqual(["done", "done", "current", "todo", "todo"]);
  });

  it("tudo pronto: 100%", () => {
    const n = buildNotebook(computeWizard(ready), null);
    expect(n.percent).toBe(100);
    expect(n.current).toBe(5);
    expect(n.items.every((i) => i.status === "done")).toBe(true);
  });

  it("etapa concluída em revisão aparece como atual", () => {
    expect(buildNotebook(computeWizard(ready), "delivery").items[1].status).toBe("current");
  });

  it("lista os 4 recursos que serão liberados", () => {
    expect(LOCKED_MODULES.map((m) => m.id)).toEqual(["team", "marketing", "dineIn", "erpFinance"]);
  });
});
