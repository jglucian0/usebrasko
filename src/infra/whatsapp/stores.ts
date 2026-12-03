/**
 * As lojas que têm WhatsApp e a execução de um job em cada uma delas, sempre pelo número e com os dados DELA. É o que
 * faz o agendador atender a plataforma inteira sem que uma loja enxergue (ou envie por) a outra.
 */
import { eq } from "drizzle-orm";

import { defaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import { tenants, tenantWhatsappChannels } from "@/infra/db/schema";

import { runInTenantWhatsAppChannel } from "./channel";
import { WhatsAppNotConfiguredError } from "./channel-scope";
import { errorSummary } from "./log";

/** Lojas atendidas ao mesmo tempo: o teto da função é 60 s e cada loja fala com o banco e com a Meta. */
export const STORE_CONCURRENCY = 4;

/** Lojas com número próprio ativo, mais a loja padrão quando o número do ambiente (o dela) está configurado. */
export async function listWhatsAppStoreIds(): Promise<string[]> {
  const channels = await db
    .select({ id: tenantWhatsappChannels.tenantId })
    .from(tenantWhatsappChannels)
    .where(eq(tenantWhatsappChannels.status, "ACTIVE"));
  const ids = new Set(channels.map((c) => c.id));
  if (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
    const [fallback] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, defaultTenantSlug())).limit(1);
    if (fallback) ids.add(fallback.id);
  }
  if (ids.size === 0) return [];
  /* Loja suspensa não dispara nada. */
  const suspended = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.status, "SUSPENDED"));
  for (const s of suspended) ids.delete(s.id);
  return [...ids];
}

/**
 * Roda `job` uma vez por loja, dentro do canal dela. A falha de uma loja (token vencido, dado ruim) é registrada e não
 * impede as demais. Devolve o resultado das que terminaram.
 */
export async function forEachWhatsAppStore<T>(
  label: string,
  storeIds: string[],
  job: (tenantId: string) => Promise<T>,
): Promise<T[]> {
  const results: T[] = [];
  const queue = [...storeIds];
  const worker = async () => {
    for (let tenantId = queue.shift(); tenantId; tenantId = queue.shift()) {
      const id = tenantId;
      try {
        results.push(await runInTenantWhatsAppChannel(id, () => job(id)));
      } catch (error) {
        if (!(error instanceof WhatsAppNotConfiguredError)) console.error(`[${label}] falha na loja ${id}:`, errorSummary(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(STORE_CONCURRENCY, storeIds.length) }, worker));
  return results;
}
