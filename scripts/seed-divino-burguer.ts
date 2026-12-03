/**
 * Carga ÚNICA do cardápio da "Divino Burguer": 10 categorias, produtos (sem fotos) e o grupo de adicionais.
 * Idempotente: categoria, produto e grupo que já existem não são duplicados. Não cria loja. Tudo vai em UMA transação.
 *
 * Uso (a loja está no banco de PRODUÇÃO):
 *   npx tsx --env-file=.env.production.local scripts/seed-divino-burguer.ts --dry-run   (só mostra o plano)
 *   npx tsx --env-file=.env.production.local scripts/seed-divino-burguer.ts             (grava)
 */
import { eq } from "drizzle-orm";

import { db } from "../src/infra/db/index";
import { addonGroups, addons, categories, products, tenants } from "../src/infra/db/schema";
import { ADDON_GROUP, DIVINO_ADDONS, planDivinoSeed, productsMissingAddons } from "../src/infra/db/seeds/divino-burguer";

const dryRun = process.argv.includes("--dry-run");
const TENANT_SLUG = "divinoburguer";

function databaseHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname.replace(/^[^.]+/, "***");
  } catch {
    return "(DATABASE_URL ausente)";
  }
}

async function invalidateCache(): Promise<string> {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return "NÃO invalidado (faltam NEXT_PUBLIC_APP_URL/CRON_SECRET no arquivo de ambiente).";
  try {
    const res = await fetch(new URL("/api/cron/revalidate-cache", base), { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok ? "cache da vitrine invalidado." : `NÃO invalidado (a rota respondeu ${res.status}).`;
  } catch {
    return "NÃO invalidado (não foi possível falar com o app).";
  }
}

async function main() {
  console.log(`Banco: ${databaseHost()}${dryRun ? "  [SIMULAÇÃO: nada será gravado]" : ""}`);

  const [tenant] = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants).where(eq(tenants.slug, TENANT_SLUG)).limit(1);
  if (!tenant) {
    console.error(`Loja de slug "${TENANT_SLUG}" não encontrada neste banco. Confira o arquivo de ambiente. Nada foi criado.`);
    process.exit(1);
  }
  console.log(`Loja: ${tenant.name} (slug ${tenant.slug})`);

  const existingCategories = await db.select({ id: categories.id, name: categories.name, sortOrder: categories.sortOrder }).from(categories).where(eq(categories.tenantId, tenant.id));
  const existingProducts = await db.select({ id: products.id, categoryId: products.categoryId, name: products.name, sortOrder: products.sortOrder }).from(products).where(eq(products.tenantId, tenant.id));
  const existingGroups = await db.select({ productId: addonGroups.productId, name: addonGroups.name }).from(addonGroups).where(eq(addonGroups.tenantId, tenant.id));

  const plan = planDivinoSeed(existingCategories, existingProducts);

  // IDs gerados aqui para categorias, produtos, grupos e adicionais irem juntos, numa única transação.
  const categoryRows: Array<typeof categories.$inferInsert> = [];
  const productRows: Array<typeof products.$inferInsert & { id: string }> = [];
  for (const category of plan.categories) {
    const categoryId = category.existingId ?? crypto.randomUUID();
    if (!category.existingId) categoryRows.push({ id: categoryId, tenantId: tenant.id, name: category.name, sortOrder: category.sortOrder, isActive: true });
    for (const p of category.products) {
      productRows.push({ id: crypto.randomUUID(), tenantId: tenant.id, categoryId, name: p.name, description: p.description, priceCents: p.priceCents, imageUrl: null, isAvailable: true, isFeatured: false, sortOrder: p.sortOrder });
    }
  }

  const groupRows = productsMissingAddons(
    [...existingProducts.map((p) => ({ id: p.id, name: p.name })), ...productRows.map((p) => ({ id: p.id, name: p.name }))],
    existingGroups,
  ).map((p) => ({ id: crypto.randomUUID(), tenantId: tenant.id, productId: p.id, ...ADDON_GROUP, sortOrder: 1 }));
  const addonRows = groupRows.flatMap((g) => DIVINO_ADDONS.map((a) => ({ tenantId: tenant.id, addonGroupId: g.id, name: a.name, priceCents: a.priceCents, maxQuantity: 1, isAvailable: true })));

  console.log("\nPlano:");
  for (const c of plan.categories) {
    console.log(`  ${String(c.sortOrder).padStart(2)}. ${c.name.padEnd(26)} categoria ${(c.existingId ? "já existe" : "nova").padEnd(9)} | produtos novos: ${String(c.products.length).padStart(2)} | já existiam: ${c.skippedProducts.length}`);
  }
  console.log(`\nResumo: ${categoryRows.length} categoria(s), ${productRows.length} produto(s), ${groupRows.length} grupo(s) de adicionais e ${addonRows.length} adicional(is) a criar.`);

  if (dryRun) {
    console.log("Simulação concluída: nada foi gravado.");
    return;
  }

  const statements: PromiseLike<unknown>[] = [];
  if (categoryRows.length > 0) statements.push(db.insert(categories).values(categoryRows));
  if (productRows.length > 0) statements.push(db.insert(products).values(productRows));
  if (groupRows.length > 0) statements.push(db.insert(addonGroups).values(groupRows));
  if (addonRows.length > 0) statements.push(db.insert(addons).values(addonRows));
  if (statements.length === 0) {
    console.log("Nada a gravar (a carga já foi feita).");
    return;
  }
  await db.batch(statements as never);

  console.log("Gravado.");
  console.log(`Cache: ${await invalidateCache()}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
