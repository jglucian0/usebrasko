/** Junta os fatos de uma loja para responder se o envio automático está funcionando. */
import { eq } from "drizzle-orm";

import { evaluateReadiness, type LastRun } from "@/core/marketing/readiness";
import { TEMPLATE_SPECS } from "@/core/whatsapp/templates";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { marketingRunStatus } from "@/infra/db/schema";
import { listOpenAlerts } from "@/infra/super-admin/alerts";
import { resolveTenantChannel } from "@/infra/whatsapp/channel";

import { loadDeliveryReport, type DeliveryReport } from "./delivery";
import { loadMarketingConfig } from "./settings";

export function missingTemplateTitles(env: Record<string, string | undefined> = process.env): string[] {
  return TEMPLATE_SPECS.filter((spec) => !env[spec.envVar]?.trim()).map((spec) => spec.title);
}

async function lastCampaignRun(tenantId: string): Promise<LastRun | null> {
  try {
    const [row] = await db.select().from(marketingRunStatus).where(eq(marketingRunStatus.tenantId, tenantId)).limit(1);
    if (!row) return null;
    return { at: row.ranAt, reason: row.reason, candidates: row.candidates, sent: row.sent, skipped: row.skipped, failed: row.failed, lastSentAt: row.lastSentAt };
  } catch (error) {
    if (isUndefinedTable(error)) return null;
    throw error;
  }
}

export type MarketingStatus = { readiness: ReturnType<typeof evaluateReadiness>; report: DeliveryReport };

/** Nulo = a migração `db:migrate-marketing-delivery` ainda não rodou neste ambiente. */
export async function loadMarketingStatus(tenantId: string): Promise<MarketingStatus | null> {
  const [report, config, channel, alerts, lastRun] = await Promise.all([
    loadDeliveryReport(tenantId),
    loadMarketingConfig(tenantId),
    resolveTenantChannel(tenantId).catch(() => null),
    listOpenAlerts().catch(() => []),
    lastCampaignRun(tenantId),
  ]);
  if (!report) return null;
  const readiness = evaluateReadiness({
    number: channel?.source === "TENANT" ? "OWN" : channel?.source === "PLATFORM_ENV" ? "SERVER" : "NONE",
    tokenRefused: alerts.some((a) => a.key === `meta-token:${tenantId}`),
    campaignEnabled: config.enabled,
    missingTemplates: missingTemplateTitles(),
    lastRun,
    totals: report.totals,
    oldestUnconfirmedAt: report.oldestUnconfirmedAt,
  });
  return { readiness, report };
}
