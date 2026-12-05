import { describe, expect, it } from "vitest";

import { advanceActionLabel, advanceCard, columnCards, columnTotalCents, DEMO_COLUMNS, INITIAL_PIPELINE, receiveCard, type DemoFilter } from "./demo-pipeline";

const numbers = (state: typeof INITIAL_PIPELINE, column: number, filter?: DemoFilter) => columnCards(state, column, filter).map((c) => c.number);

describe("quadro de pedidos da demonstração", () => {
  it("tem as três colunas do painel, todas com pedido no começo", () => {
    expect(DEMO_COLUMNS.map((c) => c.title)).toEqual(["Novos", "Na Chapa", "Em Rota / Pronto"]);
    expect([0, 1, 2].map((c) => numbers(INITIAL_PIPELINE, c))).toEqual([[105, 106], [102, 104], [103]]);
    expect(columnTotalCents(columnCards(INITIAL_PIPELINE, 0))).toBe(14_970);
  });

  it("o filtro por tipo vale em todas as colunas", () => {
    expect(numbers(INITIAL_PIPELINE, 1, "Mesa")).toEqual([102]);
    expect(numbers(INITIAL_PIPELINE, 0, "Entrega")).toEqual([106]);
    expect(numbers(INITIAL_PIPELINE, 1, "Retirada")).toEqual([]);
    expect(INITIAL_PIPELINE.cards.filter((c) => c.recovered).map((c) => c.number)).toEqual([105]);
  });

  it("o botão segue o texto do painel em cada etapa e tipo", () => {
    expect(advanceActionLabel({ column: 0, type: "Entrega" })).toBe("Aceitar Pedido");
    expect(advanceActionLabel({ column: 1, type: "Mesa" })).toBe("Pronto / Despachar");
    expect((["Entrega", "Retirada", "Mesa"] as const).map((type) => advanceActionLabel({ column: 2, type }))).toEqual(["Concluir Entrega", "Concluir Retirada", "Marcar como servido"]);
  });

  it("avança de coluna e, no fim, vai para o histórico do dia", () => {
    const next = advanceCard(INITIAL_PIPELINE, 106);
    expect(numbers(next, 1)).toEqual([102, 104, 106]);
    expect(next.history).toBe(INITIAL_PIPELINE.history);
    const done = advanceCard(INITIAL_PIPELINE, 103);
    expect(numbers(done, 2)).toEqual([]);
    expect(done.history).toBe(INITIAL_PIPELINE.history + 1);
  });

  it("pedido inexistente não muda nada; pedido que chega entra em Novos, com número sequencial e relógio zerado", () => {
    expect(advanceCard(INITIAL_PIPELINE, 1)).toBe(INITIAL_PIPELINE);
    const state = receiveCard(receiveCard(INITIAL_PIPELINE));
    expect(numbers(state, 0)).toEqual([105, 106, 107, 108]);
    expect(columnCards(state, 0).slice(-2).map((c) => c.minutes)).toEqual([0, 0]);
  });
});
