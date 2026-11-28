import { describe, expect, it } from "vitest";

import type { OpeningHours } from "./opening-hours";
import { formatClock, summarizeOpeningHours } from "./hours-summary";

const day = (enabled: boolean, open = "18:30", close = "23:30") => ({ enabled, open, close });

describe("formatClock", () => {
  it("tira os minutos zerados", () => {
    expect(formatClock("18:30")).toBe("18h30");
    expect(formatClock("09:00")).toBe("9h");
  });
});

describe("summarizeOpeningHours", () => {
  it("agrupa dias seguidos iguais e lista o fechado à parte", () => {
    const hours: OpeningHours = { "0": day(true), "1": day(false), "2": day(true), "3": day(true), "4": day(true), "5": day(true), "6": day(true) };
    expect(summarizeOpeningHours(hours)).toEqual(["Terça a Domingo: 18h30 às 23h30", "Segunda: Fechado"]);
  });

  it("horários diferentes viram linhas diferentes", () => {
    const hours: OpeningHours = {
      "0": day(true, "12:00", "16:00"),
      "1": day(true, "18:00", "23:00"),
      "2": day(true, "18:00", "23:00"),
      "3": day(true, "18:00", "23:00"),
      "4": day(true, "18:00", "23:00"),
      "5": day(true, "18:00", "23:00"),
      "6": day(true, "18:00", "23:00"),
    };
    expect(summarizeOpeningHours(hours)).toEqual(["Segunda a Sábado: 18h às 23h", "Domingo: 12h às 16h"]);
  });

  it("dois dias seguidos usam 'e'", () => {
    const hours: OpeningHours = { "0": day(true), "1": day(false), "2": day(false), "3": day(false), "4": day(false), "5": day(false), "6": day(true) };
    expect(summarizeOpeningHours(hours)).toEqual(["Sábado e Domingo: 18h30 às 23h30", "Segunda a Sexta: Fechado"]);
  });

  it("tudo fechado", () => {
    const hours = Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((k) => [k, day(false)])) as OpeningHours;
    expect(summarizeOpeningHours(hours)).toEqual(["Segunda a Domingo: Fechado"]);
  });
});
