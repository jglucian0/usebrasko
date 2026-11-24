import { describe, expect, it } from "vitest";

import { cardImageLoading } from "./card-image-priority";

describe("cardImageLoading", () => {
  it("cartão central é o LCP: eager + high", () => {
    expect(cardImageLoading(0)).toEqual({ loading: "eager", fetchPriority: "high" });
  });

  it("vizinhos visíveis carregam normalmente", () => {
    expect(cardImageLoading(-1)).toEqual({ loading: "eager", fetchPriority: "auto" });
    expect(cardImageLoading(1)).toEqual({ loading: "eager", fetchPriority: "auto" });
  });

  it("cartões escondidos ficam lazy e com prioridade baixa", () => {
    expect(cardImageLoading(2)).toEqual({ loading: "lazy", fetchPriority: "low" });
  });
});
