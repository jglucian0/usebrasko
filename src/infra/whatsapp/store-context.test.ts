import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));
vi.mock("@/infra/db/store-settings", () => ({}));
vi.mock("@/infra/miles/config", () => ({ loadMilesConfig: vi.fn() }));
vi.mock("./shared", () => ({ getTenantId: vi.fn() }));

import type { OpeningHours } from "@/core/store/opening-hours";

import { describeStoreStatus, normalOpeningNote } from "./store-context";

const day = { enabled: true, open: "18:00", close: "23:30" };
const hours = Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((k) => [k, day])) as OpeningHours;

// 2026-11-21 (sábado) 14:00 em São Paulo = 17:00 UTC; 20:00 em SP = 23:00 UTC
const beforeOpening = new Date("2026-11-21T17:00:00Z");
const duringOpening = new Date("2026-11-21T23:00:00Z");

describe("horário normal de abertura com a loja pausada", () => {
  it("fora do expediente informa a próxima abertura", () => {
    expect(normalOpeningNote(hours, beforeOpening)).toBe("Por enquanto abrimos hoje às 18h.");
    expect(describeStoreStatus({ openingHours: hours, isOpenOverride: false }, beforeOpening)).toContain("abrimos hoje às 18h");
  });
  it("pausa durante o expediente informa a janela de hoje", () => {
    expect(normalOpeningNote(hours, duringOpening)).toBe("Nosso horário normal de hoje é das 18h às 23h30.");
  });
});
