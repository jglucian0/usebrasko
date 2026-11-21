import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { sameDaySaoPaulo } from "./followups";

describe("sameDaySaoPaulo", () => {
  it("compara o dia no calendário de Brasília (UTC-3), não em UTC", () => {
    // 21/11 23:30 BRT = 22/11 02:30 UTC; 21/11 18:00 BRT = 21/11 21:00 UTC
    expect(sameDaySaoPaulo(new Date("2026-11-21T21:00:00Z"), new Date("2026-11-22T02:30:00Z"))).toBe(true);
    // 22/11 00:30 BRT = 22/11 03:30 UTC -> já é outro dia em Brasília
    expect(sameDaySaoPaulo(new Date("2026-11-21T21:00:00Z"), new Date("2026-11-22T03:30:00Z"))).toBe(false);
  });
});
