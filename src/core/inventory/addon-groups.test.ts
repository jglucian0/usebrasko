import { describe, expect, it } from "vitest";

import { groupDuplicateAddons, type AddonRow } from "./addon-groups";

const row = (id: string, name: string, group: string, product: string, priceCents = 500): AddonRow => ({ id, name, group, productName: product, priceCents });

describe("groupDuplicateAddons — o mesmo adicional copiado em vários produtos vira um só", () => {
  it("junta mesmo grupo + nome + preço (sem acento/caixa) e guarda os ids e os produtos", () => {
    const out = groupDuplicateAddons([
      row("a3", "Bacon", "Gimme the works!", "Smash C"),
      row("a1", "Bacon", "Gimme the works!", "Smash A"),
      row("a2", "BACON", "gimme the works!", "Smash B"),
      row("p1", "Picles", "Gimme the works!", "Smash A"),
    ]);
    expect(out).toHaveLength(2);
    const bacon = out.find((g) => g.name === "Bacon")!;
    expect(bacon.memberIds).toEqual(["a1", "a2", "a3"]);
    expect(bacon.id).toBe("a1"); // canônico = menor id (estável)
    expect(bacon.usedIn).toEqual(["Smash A", "Smash B", "Smash C"]);
    expect(out.find((g) => g.name === "Picles")!.memberIds).toEqual(["p1"]);
  });

  it("nomes genéricos com preço diferente NÃO se juntam (10 unidades de nugget x de outra coisa)", () => {
    const out = groupDuplicateAddons([row("n1", "10 unidades", "Qual tamanho?", "Nuggets", 1990), row("c1", "10 unidades", "Qual tamanho?", "Anéis de cebola", 2490)]);
    expect(out).toHaveLength(2);
  });

  it("grupos diferentes não se juntam, mesmo com o mesmo nome e preço", () => {
    expect(groupDuplicateAddons([row("a", "Bacon", "Extras", "X"), row("b", "Bacon", "Turbine", "Y")])).toHaveLength(2);
  });

  it("produto repetido na lista de usos aparece uma vez; ordem estável por grupo e nome", () => {
    const out = groupDuplicateAddons([row("b", "Zebra", "G2", "P1"), row("a", "Alfa", "G1", "P1"), row("c", "Alfa", "G1", "P1")]);
    expect(out.map((g) => g.name)).toEqual(["Alfa", "Zebra"]);
    expect(out[0].usedIn).toEqual(["P1"]);
    expect(out[0].memberIds).toEqual(["a", "c"]);
  });
});
