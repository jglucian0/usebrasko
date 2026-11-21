import { describe, expect, it } from "vitest";

import { shouldPingDatabase } from "./keep-alive-guard";

const PRODUCTION = { NODE_ENV: "production" };
/** Horário de Brasília (UTC-3, sem horário de verão): 17:30 BRT = 20:30 UTC. */
const brt = (hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 21, hour + 3, minute));

describe("shouldPingDatabase — janela de horário", () => {
  it.each([
    ["17:00", brt(17, 0)],
    ["17:30", brt(17, 30)],
    ["23:59", brt(23, 59)],
    ["00:00", brt(24, 0)],
    ["00:30", brt(24, 30)],
    ["00:59", brt(24, 59)],
  ])("permite às %s BRT", (_label, now) => {
    expect(shouldPingDatabase(now, PRODUCTION)).toEqual({ allowed: true, reason: "within_operating_hours" });
  });

  it.each([
    ["01:00", brt(1, 0)],
    ["03:00", brt(3, 0)],
    ["14:00", brt(14, 0)],
    ["16:59", brt(16, 59)],
  ])("bloqueia às %s BRT", (_label, now) => {
    expect(shouldPingDatabase(now, PRODUCTION)).toEqual({ allowed: false, reason: "outside_operating_hours" });
  });

  it("usa o fuso de São Paulo, não o do servidor (20:30 UTC é 17:30 BRT)", () => {
    expect(shouldPingDatabase(new Date("2026-11-21T20:30:00Z"), PRODUCTION).allowed).toBe(true);
    expect(shouldPingDatabase(new Date("2026-11-21T17:30:00Z"), PRODUCTION).allowed).toBe(false);
  });
});

describe("shouldPingDatabase — trava de ambiente", () => {
  const insideWindow = brt(18);

  it("permite com NODE_ENV=production", () => {
    expect(shouldPingDatabase(insideWindow, { NODE_ENV: "production" }).allowed).toBe(true);
  });

  it("permite com VERCEL_ENV=production", () => {
    expect(shouldPingDatabase(insideWindow, { VERCEL_ENV: "production", NODE_ENV: "development" }).allowed).toBe(true);
  });

  it("bloqueia preview e desenvolvimento, mesmo dentro do horário", () => {
    const blocked = { allowed: false, reason: "non_production_environment" };
    expect(shouldPingDatabase(insideWindow, { VERCEL_ENV: "preview", NODE_ENV: "development" })).toEqual(blocked);
    expect(shouldPingDatabase(insideWindow, { NODE_ENV: "development" })).toEqual(blocked);
    expect(shouldPingDatabase(insideWindow, {})).toEqual(blocked);
  });

  it("checa o ambiente antes do horário", () => {
    expect(shouldPingDatabase(brt(3), { NODE_ENV: "development" }).reason).toBe("non_production_environment");
  });
});
