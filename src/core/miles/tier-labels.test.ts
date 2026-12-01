import { describe, expect, it } from "vitest";

import { isTravelProgram, tierLabelsFor } from "./tier-labels";

describe("nomes dos níveis", () => {
  it("programa de milhas mantém o tema de viagem", () => {
    expect(tierLabelsFor("milhas")).toEqual({ TURISTA: "Turista", EXECUTIVA: "Executiva", PRIMEIRA_CLASSE: "Primeira Classe" });
    expect(isTravelProgram("Milhas")).toBe(true);
  });
  it("pontos, cashback e qualquer outra unidade usam nomes neutros", () => {
    for (const unit of ["pontos", "R$", "Cashback", "", null, undefined]) {
      const labels = tierLabelsFor(unit);
      expect(labels).toEqual({ TURISTA: "Básico", EXECUTIVA: "Prata", PRIMEIRA_CLASSE: "Ouro" });
      expect(Object.values(labels).join(" ")).not.toMatch(/turista|executiva|classe/i);
    }
  });
});
