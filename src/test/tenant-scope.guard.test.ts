/**
 * Guarda de isolamento entre lojas (substitui, em parte, o RLS): todo `update`/`delete` de tabela de negócio precisa
 * citar a loja no mesmo comando, ou estar na lista de exceções abaixo COM o motivo. Comando novo sem filtro faz este
 * teste falhar; exceção que deixou de existir também (para a lista só encolher).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { findUnscopedWrites, tenantTablesOf } from "./tenant-scope-scan";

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
  "app/api/webhooks/saipos/route.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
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
  "lib/saipos.ts update(orders)": { count: 1, reason: BY_OWN_ORDER },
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
