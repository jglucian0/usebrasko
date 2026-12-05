/** Telemetria de consumo com SQL real (PGlite): soma no mês, não duplica linha e o relatório lê a plataforma inteira. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiUsageStatements } from "@/infra/db/api-usage-sql";
import { mapUsage, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { recordUsage } from "@/infra/telemetry/usage";

import { fetchNeonProject } from "./neon-usage";
import { loadUsageReport } from "./usage-report";

const NOW = new Date("2026-12-04T12:00:00Z");
const noNeon = async () => ({ ok: false, reason: "NOT_CONFIGURED" }) as const;

beforeEach(async () => {
  await resetTestDb();
});

describe("telemetria de consumo", () => {
  it("a migração é idempotente sobre o schema", async () => {
    const { pg } = await getTestDb();
    for (const statement of [...apiUsageStatements, ...apiUsageStatements]) await pg.exec(statement);
  });

  it("soma no contador do mês e separa o mês anterior", async () => {
    await Promise.all([recordUsage({ provider: "resend", quantity: 2 }, NOW), recordUsage({ provider: "resend" }, NOW)]);
    await recordUsage({ provider: "resend", quantity: 50 }, new Date("2026-11-30T23:00:00Z"));
    await recordUsage({ provider: "gemini", inputTokens: 100, outputTokens: 20, costMicroUsd: 2_000_000, paidCostMicroUsd: 500_000 }, NOW);
    const report = await loadUsageReport(NOW, noNeon);
    const card = (id: string) => report.cards.find((c) => c.id === id)!;
    expect(report).toMatchObject({ month: "2026-12", migrationPending: false });
    expect(card("resend").used).toBe("3 e-mails");
    expect(card("gemini").costCents).toBe(1100);
    expect(report.totalCostCents).toBe(1100);
  });

  it("soma o mapa de todas as lojas e conta só as ativas na franquia", async () => {
    const { db } = await getTestDb();
    const a = await seedTenant(db);
    const b = await seedTenant(db);
    await db.insert(mapUsage).values([{ tenantId: a, month: "2026-12", tiles: 300 }, { tenantId: b, month: "2026-12", tiles: 200 }]);
    await db.update(tenants).set({ status: "SUSPENDED" }).where(eq(tenants.id, b));
    const report = await loadUsageReport(NOW, noNeon);
    expect(report.cards.find((c) => c.id === "arcgis")!.used).toBe("500 quadros");
    expect(report.cards.find((c) => c.id === "whatsapp")!.limit).toBe("1.000 mensagens");
  });

  it("lê o Neon e recusa resposta de erro", async () => {
    const ok = async () => new Response(JSON.stringify({ project: { compute_time_seconds: 7200, consumption_period_start: "2026-12-01T00:00:00Z" } }));
    await expect(fetchNeonProject("p", "k", ok)).resolves.toEqual({ computeSeconds: 7200, periodStart: "2026-12-01T00:00:00Z" });
    await expect(fetchNeonProject("p", "k", async () => new Response("{}", { status: 401 }))).rejects.toThrow("401");
  });
});
