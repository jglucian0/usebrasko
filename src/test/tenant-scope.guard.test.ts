/**
 * Guarda de isolamento entre lojas (substitui, em parte, o RLS): todo `update`, `delete` e leitura (`.from`) de tabela
 * de negócio precisa citar a loja no mesmo comando, ou estar nas listas de exceções abaixo COM o motivo. Comando novo sem
 * filtro faz este teste falhar; exceção que deixou de existir também (para as listas só encolherem).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { findUnscopedReads, findUnscopedWrites, tenantTablesOf } from "./tenant-scope-scan";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** Motivos aceitos. Toda exceção cita um deles. */
const BY_VALIDATED_ID = "id já validado por consulta anterior filtrada por loja, na mesma função";
const BY_OWN_ORDER = "id do pedido/cupom/cliente que a própria função acabou de criar ou carregar (sessão do cliente, webhook ou cron autenticado)";
const BY_UNIQUE_ID = "chave única global (id/token/código) obtida de fluxo autenticado; não aceita id vindo de outra loja";
const BY_VARIABLE = "o filtro de loja está numa variável montada acima (a varredura de texto não enxerga)";
const BY_SCRIPT = "script de linha de comando, não é rota nem ação";

/** `arquivo operação(tabela)` -> quantos comandos sem filtro de loja são aceitos nele, e por quê. */
const ALLOWED: Record<string, { count: number; reason: string }> = {
  "actions/storefront.ts update(orders)": { count: 2, reason: BY_OWN_ORDER },
  "app/api/orders/[orderId]/payment/route.ts update(orders)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/auth/admin-recovery.ts update(adminUsers)": { count: 1, reason: BY_UNIQUE_ID },
  "infra/carts.ts delete(abandonedCarts)": { count: 1, reason: BY_UNIQUE_ID },
  "infra/coupons.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
  "infra/coupons.ts update(coupons)": { count: 1, reason: BY_OWN_ORDER },
  "infra/db/sync-descriptions.ts update(products)": { count: 1, reason: BY_SCRIPT },
  "infra/finance/ledger.ts update(financialEntries)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/inventory/recipes.ts delete(productRecipes)": { count: 1, reason: BY_VARIABLE },
  "infra/marketing/campaigns.ts update(coupons)": { count: 1, reason: BY_OWN_ORDER },
  "infra/miles/miles.ts delete(milesLedger)": { count: 1, reason: BY_OWN_ORDER },
  "infra/miles/miles.ts delete(coupons)": { count: 1, reason: BY_OWN_ORDER },
  "infra/payments/asaas.ts update(customers)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/payments/expire-orders.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
  "infra/payments/settle.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
  "infra/payments/webhook-processor.ts update(orders)": { count: 4, reason: BY_OWN_ORDER },
  "infra/printing/agent.ts update(printJobs)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/push/courier-push.ts delete(courierPushSubscriptions)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/super-admin/tenants.ts update(adminUsers)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/tables/reservations.ts update(tableReservations)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/tables/tables.ts update(diningTables)": { count: 5, reason: BY_VALIDATED_ID },
  "infra/tables/tables.ts update(tableSessions)": { count: 2, reason: BY_VALIDATED_ID },
  "infra/tables/tables.ts delete(tableSessionLinks)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/whatsapp/cancel-order.ts update(orders)": { count: 1, reason: BY_VALIDATED_ID },
  "infra/whatsapp/followups.ts update(coupons)": { count: 1, reason: BY_OWN_ORDER },
  "infra/whatsapp/order-flow.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
  "infra/whatsapp/ratings.ts update(orders)": { count: 3, reason: BY_VALIDATED_ID },
  "lib/saipos.ts update(orders)": { count: 2, reason: BY_OWN_ORDER },
};

const BY_OPERATOR = "visão da plataforma inteira, de propósito: área do operador (sessão própria) ou rotina que percorre as lojas";
const BY_DISCOVERY = "é a consulta que DESCOBRE a loja: por token, chave, e-mail, endereço ou número, todos únicos no sistema";
const BY_ID_TO_TENANT = "carrega o registro pelo id para descobrir a loja dele; o id vem de pedido/reserva já conferido por quem chama";

/** Leituras: `arquivo from(tabela)` -> quantas sem filtro de loja são aceitas nele, e por quê. */
const ALLOWED_READS: Record<string, { count: number; reason: string }> = {
  "infra/auth/admin-lookup.ts from(adminUsers)": { count: 2, reason: BY_DISCOVERY },
  "infra/auth/profile.ts from(adminUsers)": { count: 1, reason: BY_DISCOVERY },
  "infra/carts.ts from(abandonedCarts)": { count: 1, reason: BY_DISCOVERY },
  "infra/coupons.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/db/create-tenant.ts from(adminUsers)": { count: 1, reason: BY_DISCOVERY },
  "infra/db/create-tenant.ts from(tenantDomains)": { count: 1, reason: BY_DISCOVERY },
  "infra/db/customers-admin.ts from(customers)": { count: 2, reason: BY_VARIABLE },
  "infra/db/failures.ts from(marketingSends)": { count: 2, reason: BY_VARIABLE },
  "infra/db/failures.ts from(orders)": { count: 2, reason: BY_VARIABLE },
  "infra/db/failures.ts from(whatsappFollowups)": { count: 2, reason: BY_VARIABLE },
  "infra/db/failures.ts from(whatsappMessages)": { count: 2, reason: BY_VARIABLE },
  "infra/db/finance.ts from(orderItems)": { count: 1, reason: BY_VARIABLE },
  "infra/db/finance.ts from(orders)": { count: 5, reason: BY_VARIABLE },
  "infra/db/queries.ts from(categories)": { count: 1, reason: BY_VARIABLE },
  "infra/db/queries.ts from(deliveryZones)": { count: 1, reason: BY_VARIABLE },
  "infra/finance/ledger.ts from(orders)": { count: 2, reason: BY_ID_TO_TENANT },
  "infra/integrations/store.ts from(tenantIntegrations)": { count: 2, reason: BY_DISCOVERY },
  "infra/inventory/stock.ts from(orders)": { count: 2, reason: BY_ID_TO_TENANT },
  "infra/marketing/attribution.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/marketing/profile.ts from(orderItems)": { count: 1, reason: BY_VARIABLE },
  "infra/marketing/profile.ts from(orders)": { count: 1, reason: BY_VARIABLE },
  "infra/miles/benefits.ts from(milesSettings)": { count: 1, reason: BY_OPERATOR },
  "infra/miles/miles.ts from(milesLedger)": { count: 2, reason: BY_ID_TO_TENANT },
  "infra/miles/miles.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/miles/reminders.ts from(milesSettings)": { count: 1, reason: BY_OPERATOR },
  "infra/payments/asaas.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/payments/expire-orders.ts from(orders)": { count: 1, reason: BY_VARIABLE },
  "infra/payments/order-access.ts from(orders)": { count: 1, reason: BY_DISCOVERY },
  "infra/payments/order-privacy.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/payments/webhook-tenant-auth.ts from(tenantPaymentCredentials)": { count: 1, reason: BY_DISCOVERY },
  "infra/printing/agent.ts from(printAgents)": { count: 1, reason: BY_DISCOVERY },
  "infra/printing/agent.ts from(printJobs)": { count: 2, reason: BY_VARIABLE },
  "infra/push/courier-push.ts from(orders)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/receipts/platform-intake.ts from(storeSettings)": { count: 1, reason: BY_DISCOVERY },
  "infra/super-admin/health.ts from(printAgents)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/usage-report.ts from(mapUsage)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/health.ts from(tenantIntegrations)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/health.ts from(tenantPaymentCredentials)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/health.ts from(tenantWhatsappChannels)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/print-watch.ts from(printJobs)": { count: 1, reason: BY_OPERATOR },
  "infra/super-admin/tenants.ts from(adminUsers)": { count: 2, reason: BY_OPERATOR },
  "infra/super-admin/tenants.ts from(tenantDomains)": { count: 3, reason: BY_OPERATOR },
  "infra/super-admin/whatsapp.ts from(tenantWhatsappChannels)": { count: 1, reason: BY_OPERATOR },
  "infra/tables/tables.ts from(diningTables)": { count: 1, reason: BY_DISCOVERY },
  "infra/tenant/resolve.ts from(tenantDomains)": { count: 1, reason: BY_DISCOVERY },
  "infra/whatsapp/agent.ts from(whatsappMessages)": { count: 1, reason: BY_VARIABLE },
  "infra/whatsapp/channel.ts from(tenantWhatsappChannels)": { count: 1, reason: BY_DISCOVERY },
  "infra/whatsapp/notifications.ts from(orders)": { count: 2, reason: BY_ID_TO_TENANT },
  "infra/whatsapp/reservation-notify.ts from(tableReservations)": { count: 1, reason: BY_ID_TO_TENANT },
  "infra/whatsapp/stores.ts from(tenantWhatsappChannels)": { count: 1, reason: BY_OPERATOR },
  "lib/saipos.ts from(orders)": { count: 2, reason: BY_ID_TO_TENANT },
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

describe("varredura (scanner)", () => {
  const tables = tenantTablesOf(`
    export const orders = pgTable("orders", { tenantId: uuid("tenant_id") });
    export const globalThings = pgTable("global_things", { id: uuid("id") });
    export const coupons = pgTable("coupons", { tenantId: uuid("tenant_id") });
  `);

  it("lê só as tabelas que têm tenant_id", () => {
    expect([...tables].sort()).toEqual(["coupons", "orders"]);
  });

  it("acusa update e delete sem a loja, e aceita os que citam a loja", () => {
    const code = `
      await db.update(orders).set({ a: 1 }).where(eq(orders.id, id));
      await db.update(orders).set({ a: 1 }).where(and(eq(orders.id, id), eq(orders.tenantId, tenantId)));
      await db.delete(coupons).where(eq(coupons.id, id));
      await db.update(globalThings).set({ a: 1 }).where(eq(globalThings.id, id));
    `;
    expect(findUnscopedWrites(code, tables)).toEqual([
      { operation: "update", table: "orders", line: 2 },
      { operation: "delete", table: "coupons", line: 4 },
    ]);
  });

  it("em lote (array), o filtro de um comando não esconde a falta no vizinho", () => {
    const code = `await db.batch([
      db.update(orders).set({ a: 1 }).where(and(eq(orders.id, a), eq(orders.tenantId, t))),
      db.update(coupons).set({ b: 2 }).where(eq(coupons.id, b)),
    ]);`;
    expect(findUnscopedWrites(code, tables)).toEqual([{ operation: "update", table: "coupons", line: 3 }]);
  });
});

describe("leituras (scanner)", () => {
  const tables = new Set(["orders"]);

  it("acusa o from sem a loja, mesmo que ela apareça só nas colunas", () => {
    const code = `
      await db.select({ t: orders.tenantId }).from(orders).where(eq(orders.id, id));
      await db.select().from(orders).where(and(eq(orders.tenantId, t), eq(orders.id, id)));
    `;
    expect(findUnscopedReads(code, tables)).toEqual([{ table: "orders", line: 2 }]);
  });
});

describe("isolamento entre lojas: leituras sem filtro de loja", () => {
  const tables = tenantTablesOf(readFileSync(join(SRC, "infra", "db", "schema.ts"), "utf8"));
  const found = new Map<string, number>();
  for (const file of sourceFiles(SRC)) {
    for (const hit of findUnscopedReads(readFileSync(file, "utf8"), tables)) {
      const key = `${relative(SRC, file).split(sep).join("/")} from(${hit.table})`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }

  it("nenhuma leitura NOVA sem filtro de loja: ou filtra por tenantId, ou entra na lista com motivo", () => {
    const novas = [...found].filter(([key, count]) => count > (ALLOWED_READS[key]?.count ?? 0)).map(([key, count]) => `${key} (achou ${count}, aceito ${ALLOWED_READS[key]?.count ?? 0})`);
    expect(novas, "Acrescente `eq(tabela.tenantId, tenantId)` ao where, ou justifique em ALLOWED_READS.").toEqual([]);
  });

  it("a lista de exceções de leitura só encolhe", () => {
    const velhas = Object.entries(ALLOWED_READS)
      .filter(([key, { count }]) => (found.get(key) ?? 0) < count)
      .map(([key, { count }]) => `${key} (aceito ${count}, achou ${found.get(key) ?? 0})`);
    expect(velhas, "Reduza ou remova essas entradas de ALLOWED_READS.").toEqual([]);
  });
});

describe("isolamento entre lojas: update/delete sem filtro de loja", () => {
  const schema = readFileSync(join(SRC, "infra", "db", "schema.ts"), "utf8");
  const tables = tenantTablesOf(schema);

  const found = new Map<string, number>();
  for (const file of sourceFiles(SRC)) {
    const hits = findUnscopedWrites(readFileSync(file, "utf8"), tables);
    for (const hit of hits) {
      const key = `${relative(SRC, file).split(sep).join("/")} ${hit.operation}(${hit.table})`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }

  it("o schema tem tabelas com tenant_id (a leitura do schema não quebrou)", () => {
    expect(tables.size).toBeGreaterThan(30);
    expect(tables.has("orders")).toBe(true);
  });

  it("nenhum comando NOVO sem filtro de loja: ou filtra por tenantId, ou entra na lista com motivo", () => {
    const novos = [...found].filter(([key, count]) => count > (ALLOWED[key]?.count ?? 0)).map(([key, count]) => `${key} (achou ${count}, aceito ${ALLOWED[key]?.count ?? 0})`);
    expect(novos, "Acrescente `eq(tabela.tenantId, tenantId)` ao where, ou justifique na lista ALLOWED.").toEqual([]);
  });

  it("a lista de exceções não guarda o que já foi corrigido ou removido", () => {
    const velhas = Object.entries(ALLOWED)
      .filter(([key, { count }]) => (found.get(key) ?? 0) < count)
      .map(([key, { count }]) => `${key} (aceito ${count}, achou ${found.get(key) ?? 0})`);
    expect(velhas, "Reduza ou remova essas entradas de ALLOWED.").toEqual([]);
  });
});
