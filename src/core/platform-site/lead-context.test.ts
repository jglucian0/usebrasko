import { describe, expect, it } from "vitest";

import { buildLeadEmail, leadMessage, leadSchema } from "./lead";
import { parseSimulation, signupHref, simulationLines, withSimulationMessage } from "./lead-context";

const simulation = { faturamento: 20_000, clientes: 600, ganho: 9_550 };
const lead = { name: "Ana Lima", business: "Lanches da Ana", whatsapp: "11988887777", segment: "Pizzaria" };
/* O formatador usa espaço não separável depois do "R$". */
const plain = (text: string) => text.replace(/ /g, " ");

describe("contexto do simulador em /comecar", () => {
  it("monta o endereço em reais inteiros e lê de volta", () => {
    const href = signupHref({ revenueCents: 2_000_000, customers: 600, gainCents: 955_000 });
    expect(href).toBe("/comecar?faturamento=20000&clientes=600&ganho=9550");
    expect(parseSimulation(Object.fromEntries(new URL(href, "https://x.test").searchParams))).toEqual(simulation);
  });

  it("ignora lixo, negativo, repetido e fora do limite", () => {
    expect(parseSimulation({})).toBeNull();
    expect(parseSimulation({ faturamento: "<script>", clientes: "-1", ganho: ["1", "2"] })).toBeNull();
    expect(parseSimulation({ faturamento: "999999999", clientes: "600" })).toEqual({ clientes: 600 });
  });

  it("ganho negativo não vira endereço inválido", () => {
    expect(signupHref({ revenueCents: 0, customers: 100, gainCents: -500 })).toContain("ganho=0");
  });

  it("vai na mensagem do WhatsApp e no e-mail do lead", () => {
    const parsed = leadSchema.parse({ ...lead, simulation });
    expect(plain(leadMessage(parsed))).toContain("Ganho estimado no simulador: R$ 9.550 por mês");
    expect(plain(buildLeadEmail(parsed).text)).toContain("Faturamento no delivery: R$ 20.000 por mês");
    const link = withSimulationMessage("https://wa.me/5511988887777?text=Oi", simulation);
    expect(link.startsWith("https://wa.me/5511988887777?text=")).toBe(true);
    expect(decodeURIComponent(link)).toContain("Clientes que já compraram: 600");
  });

  it("contexto inválido nunca derruba o pedido de implantação", () => {
    const parsed = leadSchema.parse({ ...lead, simulation: { faturamento: "muito" } });
    expect(parsed.simulation).toBeUndefined();
    expect(buildLeadEmail(parsed).text).not.toContain("simulador");
    expect(simulationLines({})).toEqual([]);
  });
});
