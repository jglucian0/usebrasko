import { and, eq, inArray, sql } from "drizzle-orm";

import { MockFiscalProvider } from "@/core/fiscal/mock-provider";
import type { FiscalDoc, FiscalDocumentStore } from "@/core/fiscal/nfce-flow";
import {
  cfopForCsosn,
  type FiscalDocumentProvider,
  type FiscalOrderData,
  type FiscalTaxContext,
} from "@/core/fiscal/provider";
import { RestFiscalBrokerProvider } from "@/core/fiscal/rest-broker-provider";
import { db } from "@/infra/db";
import { customers, fiscalDocuments, orderItems, orders, tenantTaxSettings } from "@/infra/db/schema";
import { decryptSecret, encryptSecret } from "@/infra/security/secret-box";
import { loadTaxConfig } from "@/infra/tax/tax-settings";

/* ------------------------------------------------------------------ */
/* Configuração fiscal (token cifrado)                                 */
/* ------------------------------------------------------------------ */

export type FiscalProviderKind = "NONE" | "MOCK" | "REST";
export type FiscalConfigView = {
  provider: FiscalProviderKind;
  environment: "HOMOLOGACAO" | "PRODUCAO";
  series: number;
  /** Só o host (nunca o token). */
  baseUrlHost: string | null;
  hasToken: boolean;
};

type Secret = { baseUrl: string; token: string };

const encryptionKey = () => process.env.FISCAL_ENCRYPTION_KEY ?? "";

async function readSecret(sealed: string | null): Promise<Secret | null> {
  if (!sealed) return null;
  try {
    const value = JSON.parse(await decryptSecret(encryptionKey(), sealed)) as Partial<Secret>;
    return value.baseUrl && value.token ? { baseUrl: value.baseUrl, token: value.token } : null;
  } catch {
    return null;
  }
}

async function loadFiscalRow(tenantId: string) {
  const [row] = await db
    .select({
      provider: tenantTaxSettings.fiscalProvider,
      environment: tenantTaxSettings.fiscalEnvironment,
      series: tenantTaxSettings.fiscalSeries,
      sealed: tenantTaxSettings.fiscalConfigEncrypted,
    })
    .from(tenantTaxSettings)
    .where(eq(tenantTaxSettings.tenantId, tenantId))
    .limit(1);
  return row ?? null;
}

export async function loadFiscalConfigView(tenantId: string): Promise<FiscalConfigView> {
  const row = await loadFiscalRow(tenantId);
  const secret = await readSecret(row?.sealed ?? null);
  return {
    provider: (row?.provider as FiscalProviderKind | undefined) ?? "NONE",
    environment: (row?.environment as FiscalConfigView["environment"] | undefined) ?? "HOMOLOGACAO",
    series: row?.series ?? 1,
    baseUrlHost: secret ? new URL(secret.baseUrl).host : null,
    hasToken: !!secret,
  };
}

export type SaveFiscalConfigInput = {
  provider: FiscalProviderKind;
  environment: "HOMOLOGACAO" | "PRODUCAO";
  series: number;
  baseUrl?: string;
  token?: string;
};

/** Grava a configuração. Token/URL vazios mantêm os já salvos; sem a chave de cifra o REST não é aceito. */
export async function saveFiscalConfig(tenantId: string, input: SaveFiscalConfigInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await loadFiscalRow(tenantId);
  let sealed = row?.sealed ?? null;

  if (input.provider === "REST") {
    const previous = await readSecret(sealed);
    const baseUrl = input.baseUrl || previous?.baseUrl;
    const token = input.token || previous?.token;
    if (!baseUrl || !token) return { ok: false, error: "Informe a URL e o token do emissor fiscal." };
    if (!encryptionKey()) return { ok: false, error: "FISCAL_ENCRYPTION_KEY não está configurada no servidor." };
    try {
      sealed = await encryptSecret(encryptionKey(), JSON.stringify({ baseUrl, token }));
    } catch {
      return { ok: false, error: "FISCAL_ENCRYPTION_KEY inválida (precisa de 32 bytes em base64)." };
    }
  }

  const values = { fiscalProvider: input.provider, fiscalEnvironment: input.environment, fiscalSeries: input.series, fiscalConfigEncrypted: sealed };
  await db
    .insert(tenantTaxSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: tenantTaxSettings.tenantId, set: { ...values, updatedAt: new Date() } });
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Provedor do tenant                                                  */
/* ------------------------------------------------------------------ */

export type TenantFiscal = { provider: FiscalDocumentProvider; tax: FiscalTaxContext };

export async function loadTenantFiscal(tenantId: string): Promise<{ ok: true; fiscal: TenantFiscal } | { ok: false; error: string }> {
  const [row, { settings }] = await Promise.all([loadFiscalRow(tenantId), loadTaxConfig(tenantId)]);
  const kind = (row?.provider as FiscalProviderKind | undefined) ?? "NONE";
  if (kind === "NONE") return { ok: false, error: "A emissão de NFC-e está desligada. Ative em Financeiro → Impostos e Fiscal." };

  const tax: FiscalTaxContext = {
    taxRegime: settings.taxRegime,
    csosnDefault: settings.csosnDefault,
    ncmDefault: settings.ncmDefault,
    series: row?.series ?? 1,
    environment: (row?.environment as FiscalTaxContext["environment"] | undefined) ?? "HOMOLOGACAO",
  };

  if (kind === "MOCK") {
    const [last] = await db
      .select({ max: sql<number>`coalesce(max(${fiscalDocuments.number}), 0)`.mapWith(Number) })
      .from(fiscalDocuments)
      .where(eq(fiscalDocuments.tenantId, tenantId));
    const mock = new MockFiscalProvider({ startNumber: (last?.max ?? 0) + 1 });
    const docs = await db.select().from(fiscalDocuments).where(and(eq(fiscalDocuments.tenantId, tenantId), eq(fiscalDocuments.model, "65")));
    for (const d of docs) {
      if ((d.status === "AUTHORIZED" || d.status === "CANCELLED") && d.number && d.series && d.accessKey) {
        mock.seed(d.id, { status: "AUTHORIZED", number: d.number, series: d.series, accessKey: d.accessKey, xmlUrl: d.xmlUrl ?? "", danfeUrl: d.danfeUrl ?? "" }, d.status === "CANCELLED");
      }
    }
    return { ok: true, fiscal: { provider: mock, tax } };
  }

  const secret = await readSecret(row?.sealed ?? null);
  if (!secret) return { ok: false, error: "Emissor fiscal sem URL/token válidos. Salve a configuração de novo." };
  return { ok: true, fiscal: { provider: new RestFiscalBrokerProvider({ baseUrl: secret.baseUrl, token: secret.token }), tax } };
}

/* ------------------------------------------------------------------ */
/* Persistência dos documentos                                         */
/* ------------------------------------------------------------------ */

const toDoc = (r: typeof fiscalDocuments.$inferSelect): FiscalDoc => ({
  id: r.id,
  orderId: r.orderId,
  status: r.status,
  number: r.number,
  series: r.series,
  accessKey: r.accessKey,
  xmlUrl: r.xmlUrl,
  danfeUrl: r.danfeUrl,
  errorMessage: r.errorMessage,
});

export function createFiscalStore(tenantId: string): FiscalDocumentStore {
  const byOrder = async (orderId: string) => {
    const [row] = await db
      .select()
      .from(fiscalDocuments)
      .where(and(eq(fiscalDocuments.tenantId, tenantId), eq(fiscalDocuments.orderId, orderId), eq(fiscalDocuments.model, "65")))
      .limit(1);
    return row ? toDoc(row) : null;
  };
  return {
    getByOrder: byOrder,
    async create(orderId) {
      await db.insert(fiscalDocuments).values({ tenantId, orderId }).onConflictDoNothing({ target: [fiscalDocuments.tenantId, fiscalDocuments.orderId, fiscalDocuments.model] });
      const doc = await byOrder(orderId);
      if (!doc) throw new Error("Não foi possível criar o documento fiscal.");
      return doc;
    },
    async update(id, patch) {
      const [row] = await db
        .update(fiscalDocuments)
        .set(patch)
        .where(and(eq(fiscalDocuments.id, id), eq(fiscalDocuments.tenantId, tenantId)))
        .returning();
      return toDoc(row);
    },
  };
}

export async function loadFiscalDocsByOrder(tenantId: string, orderIds: readonly string[]): Promise<Map<string, FiscalDoc>> {
  const map = new Map<string, FiscalDoc>();
  if (orderIds.length === 0) return map;
  const rows = await db
    .select()
    .from(fiscalDocuments)
    .where(and(eq(fiscalDocuments.tenantId, tenantId), eq(fiscalDocuments.model, "65"), inArray(fiscalDocuments.orderId, [...orderIds])));
  for (const r of rows) map.set(r.orderId, toDoc(r));
  return map;
}

/* ------------------------------------------------------------------ */
/* Pedido -> dados fiscais                                             */
/* ------------------------------------------------------------------ */

export async function buildFiscalOrderData(tenantId: string, orderId: string): Promise<FiscalOrderData | null> {
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      paymentMethod: orders.paymentMethod,
      subtotalCents: orders.subtotalCents,
      deliveryFeeCents: orders.deliveryFeeCents,
      discountCents: orders.discountCents,
      totalCents: orders.totalCents,
      documentNumber: orders.documentNumber,
      customerName: customers.name,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
    .limit(1);
  if (!order || order.status === "CANCELED" || order.status === "AWAITING_PAYMENT") return null;

  const [items, { settings }] = await Promise.all([
    db
      .select({ productId: orderItems.productId, name: orderItems.productNameSnapshot, unit: orderItems.unitPriceCentsSnapshot, quantity: orderItems.quantity })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId))),
    loadTaxConfig(tenantId),
  ]);
  const mono = new Set(settings.monophasicProductIds);
  const digits = (order.documentNumber ?? "").replace(/\D/g, "");
  const cpf = digits.length === 11 ? digits : null;

  return {
    fiscalId: "",
    orderId: order.id,
    orderNumber: order.orderNumber,
    items: items.map((i) => {
      const csosn = i.productId && mono.has(i.productId) ? "500" : settings.csosnDefault;
      return { name: i.name, quantity: i.quantity, unitPriceCents: i.unit, totalCents: i.unit * i.quantity, csosn, cfop: cfopForCsosn(csosn), ncm: settings.ncmDefault };
    }),
    subtotalCents: order.subtotalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    discountCents: order.discountCents,
    totalCents: order.totalCents,
    paymentMethod: order.paymentMethod,
    customerCpf: cpf,
    customerName: cpf ? order.customerName : null,
  };
}
