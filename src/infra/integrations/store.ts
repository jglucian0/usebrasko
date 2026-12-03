/** Leitura e gravação das integrações de cada loja. Segredos ficam cifrados (AES-GCM) e nunca voltam ao navegador. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { eq } from "drizzle-orm";

import { resolveIntegrations, type MarketingInput, type SaiposCredentials, type StoreIntegrations, type StoredIntegrations } from "@/core/integrations/config";
import { defaultTenantSlug, isDefaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { tenantIntegrations, tenants } from "@/infra/db/schema";
import { decryptSecret, encryptSecret } from "@/infra/security/secret-box";
import { noteWebhookRefusal } from "@/infra/super-admin/webhook-refusal";

export function integrationsEncryptionKey(): string | undefined {
  return process.env.INTEGRATIONS_ENCRYPTION_KEY || process.env.PAYMENTS_ENCRYPTION_KEY || process.env.FISCAL_ENCRYPTION_KEY || undefined;
}

function requireKey(): string {
  const key = integrationsEncryptionKey();
  if (!key) throw new Error("INTEGRATIONS_ENCRYPTION_KEY (ou PAYMENTS_ENCRYPTION_KEY / FISCAL_ENCRYPTION_KEY) não configurada.");
  return key;
}

type Row = typeof tenantIntegrations.$inferSelect;

async function loadRow(tenantId: string): Promise<Row | null> {
  try {
    const [row] = await db.select().from(tenantIntegrations).where(eq(tenantIntegrations.tenantId, tenantId)).limit(1);
    return row ?? null;
  } catch (error) {
    /* Migração `db:migrate-integrations` ainda não rodou: nenhuma loja tem cadastro próprio. */
    if (isUndefinedTable(error)) return null;
    throw error;
  }
}

async function unseal(sealed: string | null | undefined): Promise<string | null> {
  return sealed ? decryptSecret(requireKey(), sealed) : null;
}

async function isDefaultStore(tenantId: string): Promise<boolean> {
  const [row] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return isDefaultTenantSlug(row?.slug);
}

/** As integrações que ESTA loja usa agora (as do ambiente só para a loja padrão). */
export async function loadIntegrations(tenantId: string): Promise<StoreIntegrations> {
  const [row, isDefault] = await Promise.all([loadRow(tenantId), isDefaultStore(tenantId)]);
  const stored: StoredIntegrations | null = row
    ? {
        saiposPartnerId: row.saiposPartnerId,
        saiposSecret: await unseal(row.saiposSecretEncrypted),
        saiposStoreId: row.saiposStoreId,
        metaPixelId: row.metaPixelId,
        metaCapiToken: await unseal(row.metaCapiTokenEncrypted),
        gaMeasurementId: row.gaMeasurementId,
      }
    : null;
  return resolveIntegrations({ stored, isDefaultStore: isDefault, env: process.env });
}

/** Lojas que podem ter pedidos a reenviar ao PDV: as com Saipos próprio e a padrão, se o ambiente o configura. */
export async function listSaiposStoreIds(): Promise<string[]> {
  let rows: { id: string; partner: string | null; secret: string | null; store: string | null }[] = [];
  try {
    rows = await db
      .select({ id: tenantIntegrations.tenantId, partner: tenantIntegrations.saiposPartnerId, secret: tenantIntegrations.saiposSecretEncrypted, store: tenantIntegrations.saiposStoreId })
      .from(tenantIntegrations);
  } catch (error) {
    if (!isUndefinedTable(error)) throw error;
  }
  const ids = new Set(rows.filter((r) => r.partner && r.secret && r.store).map((r) => r.id));
  if (process.env.SAIPOS_PARTNER_ID && process.env.SAIPOS_SECRET && process.env.SAIPOS_STORE_ID) {
    const [fallback] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, defaultTenantSlug())).limit(1);
    if (fallback) ids.add(fallback.id);
  }
  return [...ids];
}

type Patch = Partial<Omit<typeof tenantIntegrations.$inferInsert, "tenantId" | "createdAt" | "updatedAt">>;

async function upsert(tenantId: string, patch: Patch): Promise<void> {
  const values = { ...patch, updatedAt: new Date() };
  await db.insert(tenantIntegrations).values({ tenantId, ...values }).onConflictDoUpdate({ target: tenantIntegrations.tenantId, set: values });
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Grava o Saipos da loja e gera um webhook novo; o segredo do webhook só aparece nesta resposta. */
export async function saveSaipos(tenantId: string, credentials: SaiposCredentials): Promise<{ webhookKey: string; webhookSecret: string }> {
  const webhookKey = randomBytes(16).toString("hex");
  const webhookSecret = randomBytes(24).toString("hex");
  await upsert(tenantId, {
    saiposPartnerId: credentials.partnerId,
    saiposStoreId: credentials.storeId,
    saiposSecretEncrypted: await encryptSecret(requireKey(), credentials.secret),
    saiposWebhookKey: webhookKey,
    saiposWebhookSecretHash: sha256(webhookSecret),
  });
  return { webhookKey, webhookSecret };
}

export async function removeSaipos(tenantId: string): Promise<void> {
  await upsert(tenantId, { saiposPartnerId: null, saiposStoreId: null, saiposSecretEncrypted: null, saiposWebhookKey: null, saiposWebhookSecretHash: null });
}

export async function saveMarketingIntegrations(tenantId: string, input: MarketingInput): Promise<void> {
  const current = await loadRow(tenantId);
  /* O token só continua valendo enquanto o pixel for o mesmo. */
  const keepToken = input.metaPixelId && current?.metaPixelId === input.metaPixelId ? current.metaCapiTokenEncrypted : null;
  await upsert(tenantId, {
    metaPixelId: input.metaPixelId,
    metaCapiTokenEncrypted: input.metaPixelId && input.metaCapiToken ? await encryptSecret(requireKey(), input.metaCapiToken) : keepToken,
    gaMeasurementId: input.gaMeasurementId,
  });
}

export type IntegrationsView = {
  /** A loja padrão usa as contas do servidor enquanto não cadastrar as próprias. */
  isDefaultStore: boolean;
  saipos: { connected: boolean; source: "STORE" | "ENV" | null; partnerId: string; storeId: string; webhookKey: string | null };
  marketing: { metaPixelId: string; hasCapiToken: boolean; gaMeasurementId: string; serverProvided: string[] };
};

/** O que a tela mostra: só o cadastro da loja (nunca segredos nem os valores do ambiente). */
export async function loadIntegrationsView(tenantId: string): Promise<IntegrationsView> {
  const [row, effective, isDefault] = await Promise.all([loadRow(tenantId), loadIntegrations(tenantId), isDefaultStore(tenantId)]);
  const serverProvided = [
    effective.metaPixelId && !row?.metaPixelId ? "Meta Pixel" : "",
    effective.gaMeasurementId && !row?.gaMeasurementId ? "Google Analytics" : "",
  ].filter(Boolean);
  return {
    isDefaultStore: isDefault,
    saipos: {
      connected: !!effective.saipos,
      source: effective.saipos?.source ?? null,
      partnerId: row?.saiposPartnerId ?? "",
      storeId: row?.saiposStoreId ?? "",
      webhookKey: row?.saiposWebhookKey ?? null,
    },
    marketing: {
      metaPixelId: row?.metaPixelId ?? "",
      hasCapiToken: !!row?.metaCapiTokenEncrypted,
      gaMeasurementId: row?.gaMeasurementId ?? "",
      serverProvided,
    },
  };
}

/** Webhook do Saipos de uma loja: chave na URL + segredo, comparado em tempo constante com o hash guardado. */
export async function authorizeSaiposWebhook(key: string, secret: string | null): Promise<{ tenantId: string; storeId: string } | null> {
  if (!/^[0-9a-f]{32}$/.test(key) || !secret) return null;
  const [row] = await db
    .select({ tenantId: tenantIntegrations.tenantId, storeId: tenantIntegrations.saiposStoreId, hash: tenantIntegrations.saiposWebhookSecretHash })
    .from(tenantIntegrations)
    .where(eq(tenantIntegrations.saiposWebhookKey, key))
    .limit(1);
  if (!row?.hash || !row.storeId) return null;
  const a = Buffer.from(sha256(secret));
  const b = Buffer.from(row.hash);
  if (a.length === b.length && timingSafeEqual(a, b)) return { tenantId: row.tenantId, storeId: row.storeId };
  await noteWebhookRefusal("saipos", row.tenantId);
  return null;
}
