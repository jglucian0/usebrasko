/** Consumo do mês de toda a plataforma, para o painel do operador. */
import { count, eq, sql } from "drizzle-orm";

import { buildUsageCards, usageConfig, usageMonth, type NeonUsage, type UsageCard, type UsageRow } from "@/core/super-admin/usage";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { apiUsageMonthly, mapUsage, tenants } from "@/infra/db/schema";

import { loadNeonUsage } from "./neon-usage";

export type UsageReport = { month: string; cards: UsageCard[]; totalCostCents: number; migrationPending: boolean };

export async function loadUsageReport(now: Date = new Date(), loadNeon: () => Promise<NeonUsage> = loadNeonUsage): Promise<UsageReport> {
  const month = usageMonth(now);
  let migrationPending = false;
  const counters = async (): Promise<UsageRow[]> => {
    try {
      return (await db.select().from(apiUsageMonthly).where(eq(apiUsageMonthly.month, month))) as UsageRow[];
    } catch (error) {
      if (!isUndefinedTable(error)) throw error;
      migrationPending = true;
      return [];
    }
  };
  const [rows, [tiles], [stores], neon] = await Promise.all([
    counters(),
    db.select({ total: sql<string>`coalesce(sum(${mapUsage.tiles}), 0)` }).from(mapUsage).where(eq(mapUsage.month, month)),
    db.select({ total: count() }).from(tenants).where(eq(tenants.status, "ACTIVE")),
    loadNeon(),
  ]);
  const cards = buildUsageCards({ rows, mapTiles: Number(tiles?.total ?? 0), activeStores: stores?.total ?? 0, neon }, usageConfig(process.env));
  return { month, cards, totalCostCents: cards.reduce((sum, card) => sum + card.costCents, 0), migrationPending };
}
