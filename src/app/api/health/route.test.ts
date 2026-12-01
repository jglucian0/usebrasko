import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("@neondatabase/serverless", () => ({ neon: () => query }));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => null })); // sem tenant: vale a janela fixa
vi.mock("@/lib/cache/store-cache", () => ({ getCachedOperatingSchedule: async () => null }));

import { GET } from "./route";

const SECRET = "s3cret-token";
const call = (init?: { auth?: string; query?: string }) =>
  GET(
    new NextRequest(`https://loja.test/api/health${init?.query ?? ""}`, {
      headers: init?.auth ? { authorization: init.auth } : undefined,
    }),
  );

/** 18:00 BRT (dentro da janela) e 03:00 BRT (fora). */
const INSIDE = new Date("2026-11-21T21:00:00Z");
const OUTSIDE = new Date("2026-11-21T06:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(INSIDE);
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("DATABASE_URL", "postgres://user:pass@host/db");
  vi.stubEnv("NODE_ENV", "production");
  query.mockReset().mockResolvedValue([{ "?column?": 1 }]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GET /api/health", () => {
  it("sem Authorization: healthcheck público com o ambiente, sem tocar no banco e sem segredos", async () => {
    vi.stubEnv("APP_ENV", "staging");
    const body = await (await call()).json();
    expect(body).toEqual({ status: expect.stringMatching(/^(ok|degraded)$/), env: "staging", envOk: expect.any(Boolean) });
    expect(JSON.stringify(body)).not.toContain(SECRET);
    /* Segredo na URL vaza em logs/proxies: não vale na query (só o healthcheck público responde). */
    expect(await (await call({ query: `?secret=${SECRET}` })).json()).not.toHaveProperty("latencyMs");
    expect(query).not.toHaveBeenCalled();
  });

  it("401 com token errado ou sem CRON_SECRET configurado", async () => {
    expect((await call({ auth: "Bearer errado" })).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call({ auth: `Bearer ${SECRET}` })).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("dentro da janela: SELECT 1 e status awake (só Bearer)", async () => {
    for (const res of [await call({ auth: `Bearer ${SECRET}` })]) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "awake", latencyMs: expect.any(Number) });
      expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    }
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("fora da janela: skipped e NÃO abre conexão com o banco", async () => {
    vi.setSystemTime(OUTSIDE);
    const res = await call({ auth: `Bearer ${SECRET}` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "skipped", reason: "outside_operating_hours" });
    expect(query).not.toHaveBeenCalled();
  });

  it("fora de produção: skipped mesmo dentro do horário", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = await call({ auth: `Bearer ${SECRET}` });
    expect(await res.json()).toEqual({ status: "skipped", reason: "non_production_environment" });
    expect(query).not.toHaveBeenCalled();
  });

  it("503 quando o banco não responde", async () => {
    query.mockRejectedValue(new Error("down"));
    const res = await call({ auth: `Bearer ${SECRET}` });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", reason: "database_unreachable" });
  });
});
