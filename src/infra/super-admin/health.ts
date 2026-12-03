/** Junta, para TODAS as lojas de uma vez, o que o semáforo precisa. Só o operador usa; não chama serviço externo. */
import { and, count, eq, gte, like, max } from "drizzle-orm";

import { resolveIntegrations } from "@/core/integrations/config";
import { getStoreStatus, type OpeningHours } from "@/core/store/opening-hours";
import { resolvePrintSettings } from "@/core/store/print-settings";
import { evaluateStoreHealth, type StoreHealth } from "@/core/super-admin/health";
import { isDefaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import {
  marketingSends,
  orders,
  payments,
  printAgents,
  printJobs,
  storeSettings,
  tenantIntegrations,
  tenantPaymentCredentials,
  tenants,
  tenantWhatsappChannels,
  whatsappFollowups,
  whatsappMessages,
} from "@/infra/db/schema";

import { listOpenAlerts } from "./alerts";
import { stuckQueueTenantIds } from "./print-watch";

export type TenantHealth = StoreHealth & { tenantId: string; name: string; slug: string; suspended: boolean };

const DAY_MS = 24 * 60 * 60_000;

const byTenant = <T extends { tenantId: string }>(rows: T[]) => new Map(rows.map((r) => [r.tenantId, r]));
const totals = (rows: { tenantId: string; n: number }[]) => new Map(rows.map((r) => [r.tenantId, r.n]));

export async function loadStoresHealth(now: Date = new Date()): Promise<TenantHealth[]> {
  const since = new Date(now.getTime() - DAY_MS);
  const stores = await db
    .select({
      tenantId: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      status: tenants.status,
      tenantHours: tenants.openingHours,
      hours: storeSettings.openingHours,
      override: storeSettings.isOpenOverride,
      print: storeSettings.printSettings,
    })
    .from(tenants)
    .leftJoin(storeSettings, eq(storeSettings.tenantId, tenants.id))
    .orderBy(tenants.name);

  const [channels, credentials, integrations, agents, stuck, saiposFailed, paymentFailed, followupFailed, campaignFailed, unanswered, printFailed, lastOrders, alerts] = await Promise.all([
    db.select({ tenantId: tenantWhatsappChannels.tenantId, status: tenantWhatsappChannels.status, subscribeError: tenantWhatsappChannels.subscribeError }).from(tenantWhatsappChannels),
    db.select({ tenantId: tenantPaymentCredentials.tenantId, webhookStatus: tenantPaymentCredentials.webhookStatus }).from(tenantPaymentCredentials),
    db
      .select({ tenantId: tenantIntegrations.tenantId, saiposPartnerId: tenantIntegrations.saiposPartnerId, saiposSecret: tenantIntegrations.saiposSecretEncrypted, saiposStoreId: tenantIntegrations.saiposStoreId })
      .from(tenantIntegrations),
    db.select({ tenantId: printAgents.tenantId, lastSeenAt: printAgents.lastSeenAt }).from(printAgents),
    stuckQueueTenantIds(now),
    db.select({ tenantId: orders.tenantId, n: count() }).from(orders).where(and(eq(orders.saiposSyncStatus, "FAILED"), gte(orders.createdAt, since))).groupBy(orders.tenantId),
    db
      .select({ tenantId: orders.tenantId, n: count() })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(and(eq(payments.status, "FAILED"), gte(payments.createdAt, since)))
      .groupBy(orders.tenantId),
    db
      .select({ tenantId: whatsappFollowups.tenantId, n: count() })
      .from(whatsappFollowups)
      .where(and(eq(whatsappFollowups.status, "CANCELLED"), like(whatsappFollowups.outcome, "SEND_FAILED%"), gte(whatsappFollowups.createdAt, since)))
      .groupBy(whatsappFollowups.tenantId),
    db.select({ tenantId: marketingSends.tenantId, n: count() }).from(marketingSends).where(and(eq(marketingSends.status, "FAILED"), gte(marketingSends.createdAt, since))).groupBy(marketingSends.tenantId),
    db
      .select({ tenantId: whatsappMessages.tenantId, n: count() })
      .from(whatsappMessages)
      .where(and(eq(whatsappMessages.role, "system"), like(whatsappMessages.content, "HANDOFF: o assistente não conseguiu responder%"), gte(whatsappMessages.createdAt, since)))
      .groupBy(whatsappMessages.tenantId),
    db.select({ tenantId: printJobs.tenantId, n: count() }).from(printJobs).where(and(eq(printJobs.status, "FAILED"), gte(printJobs.createdAt, since))).groupBy(printJobs.tenantId),
    db.select({ tenantId: orders.tenantId, at: max(orders.createdAt) }).from(orders).groupBy(orders.tenantId),
    listOpenAlerts(),
  ]);

  const channelOf = byTenant(channels);
  const credentialOf = byTenant(credentials);
  const integrationOf = byTenant(integrations);
  const agentOf = byTenant(agents);
  const lastOrderOf = byTenant(lastOrders);
  const [saipos, charges, followups, campaigns, lost, prints] = [saiposFailed, paymentFailed, followupFailed, campaignFailed, unanswered, printFailed].map(totals);
  const open = new Set(alerts.map((a) => a.key));

  return stores.map((s) => {
    const isDefault = isDefaultTenantSlug(s.slug);
    const channel = channelOf.get(s.tenantId);
    const credential = credentialOf.get(s.tenantId);
    const envWhatsApp = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN);
    const refused = (source: string) => open.has(`webhook:${source}:${s.tenantId}`) || (isDefault && open.has(`webhook:${source}:servidor`));
    const suspended = s.status === "SUSPENDED";
    const health = evaluateStoreHealth(
      {
        suspended,
        openNow: !suspended && getStoreStatus({ openingHours: (s.hours ?? s.tenantHours) as OpeningHours, isOpenOverride: s.override ?? null, now }).isOpen,
        whatsapp: {
          source: channel?.status === "ACTIVE" ? "TENANT" : isDefault && envWhatsApp ? "PLATFORM_ENV" : "NONE",
          subscribeError: channel?.status === "ACTIVE" ? channel.subscribeError : null,
          tokenRefused: open.has(`meta-token:${s.tenantId}`),
        },
        payments: {
          source: credential ? "STORE" : isDefault && process.env.ASAAS_API_KEY ? "ENV" : "NONE",
          webhookStatus: credential?.webhookStatus ?? null,
          webhookRefused: refused("asaas"),
        },
        saipos: {
          configured: resolveIntegrations({ stored: integrationOf.get(s.tenantId) ?? null, isDefaultStore: isDefault, env: process.env }).saipos !== null,
          webhookRefused: refused("saipos"),
        },
        printing: {
          enabled: resolvePrintSettings(s.print).mode !== "OFF",
          lastSeenAt: agentOf.get(s.tenantId)?.lastSeenAt ?? null,
          stuck: stuck.has(s.tenantId),
        },
        failures: {
          saipos: saipos.get(s.tenantId) ?? 0,
          payments: charges.get(s.tenantId) ?? 0,
          messages: (followups.get(s.tenantId) ?? 0) + (campaigns.get(s.tenantId) ?? 0),
          unanswered: lost.get(s.tenantId) ?? 0,
          prints: prints.get(s.tenantId) ?? 0,
        },
        lastOrderAt: lastOrderOf.get(s.tenantId)?.at ?? null,
      },
      now,
    );
    return { ...health, tenantId: s.tenantId, name: s.name, slug: s.slug, suspended };
  });
}
