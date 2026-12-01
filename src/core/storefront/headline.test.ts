import { describe, expect, it } from "vitest";

import { parseHeadline } from "./headline";

describe("parseHeadline", () => {
  it("destaca o que está entre asteriscos e separa as linhas", () => {
    expect(parseHeadline("O *MUNDO* EM\nCADA *MORDIDA*")).toEqual([
      [
        { text: "O ", highlight: false },
        { text: "MUNDO", highlight: true },
        { text: " EM", highlight: false },
      ],
      [
        { text: "CADA ", highlight: false },
        { text: "MORDIDA", highlight: true },
      ],
    ]);
  });
  it("texto sem asteriscos é uma linha comum", () => {
    expect(parseHeadline("Sabor artesanal")).toEqual([[{ text: "Sabor artesanal", highlight: false }]]);
  });
  it("asterisco sem par fica como texto e linhas vazias somem", () => {
    expect(parseHeadline("\nOlá *mundo\n\n")).toEqual([[{ text: "Olá *mundo", highlight: false }]]);
  });
});
