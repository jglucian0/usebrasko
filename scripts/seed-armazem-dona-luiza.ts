/**
 * Carga ÚNICA do cardápio do "Armazém Dona Luiza": 9 categorias e os produtos (sem fotos; imageUrl nulo).
 * Idempotente: categoria e produto que já existem (nome normalizado) não são duplicados; pode rodar de novo sem medo.
 * Não cria loja: se a loja não existir, aborta listando as que existem. Tudo vai em UMA transação.
 *
 * Uso (a loja está no banco de PRODUÇÃO, então use o arquivo de produção):
 *   npx tsx --env-file=.env.production.local scripts/seed-armazem-dona-luiza.ts --dry-run   (só mostra o plano)
 *   npx tsx --env-file=.env.production.local scripts/seed-armazem-dona-luiza.ts              (grava)
 */
import { eq } from "drizzle-orm";

import { db } from "../src/infra/db/index";
import { categories, products, storeSettings, tenants } from "../src/infra/db/schema";
import { ARMAZEM_MENU, normalizeName, planSeed, STORE_ADDRESS, STORE_MIN_ORDER_CENTS } from "../src/infra/db/seeds/armazem-dona-luiza";

const dryRun = process.argv.includes("--dry-run");
const TENANT_NAME = "Armazém Dona Luiza";
const SLUG_CANDIDATES = ["armazem-dona-luiza", "armazemdonaluiza"];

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
    if (res.ok) return "cache da vitrine invalidado.";
    return `NÃO invalidado (a rota respondeu ${res.status}: ela só existe depois do próximo deploy).`;
  } catch {
    return "NÃO invalidado (não foi possível falar com o app).";
  }
}

async function main() {
  console.log(`Banco: ${databaseHost()}${dryRun ? "  [SIMULAÇÃO: nada será gravado]" : ""}`);

  const all = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug, minOrderCents: tenants.minOrderCents }).from(tenants);
  const tenant = all.find((t) => normalizeName(t.name) === normalizeName(TENANT_NAME) || SLUG_CANDIDATES.includes(t.slug));
  if (!tenant) {
    console.error(`Loja "${TENANT_NAME}" não encontrada neste banco. Lojas existentes:`);
    for (const t of all) console.error(`  - ${t.name} (slug: ${t.slug})`);
    console.error("Nada foi criado. Confira se está usando o arquivo de ambiente certo (.env.production.local).");
    process.exit(1);
  }
  console.log(`Loja: ${tenant.name} (slug ${tenant.slug})`);

  const existingCategories = await db.select({ id: categories.id, name: categories.name, sortOrder: categories.sortOrder }).from(categories).where(eq(categories.tenantId, tenant.id));
  const existingProducts = await db.select({ categoryId: products.categoryId, name: products.name, sortOrder: products.sortOrder }).from(products).where(eq(products.tenantId, tenant.id));
  const [settings] = await db.select({ id: storeSettings.id, address: storeSettings.address }).from(storeSettings).where(eq(storeSettings.tenantId, tenant.id)).limit(1);

  const plan = planSeed(existingCategories, existingProducts, ARMAZEM_MENU);
  const setMinOrder = tenant.minOrderCents === 0;
  const setAddress = Boolean(settings) && !(settings?.address ?? "").trim();

  console.log("\nPlano:");
  for (const c of plan.categories) {
    const state = c.existingId ? "já existe" : "nova";
    console.log(`  ${c.name.padEnd(18)} categoria ${state.padEnd(9)} | produtos novos: ${String(c.products.length).padStart(2)} | já existiam: ${c.skippedProducts.length}`);
  }
  console.log(`  Pedido mínimo: ${setMinOrder ? `será definido como R$ ${(STORE_MIN_ORDER_CENTS / 100).toFixed(2)}` : `mantido (R$ ${(tenant.minOrderCents / 100).toFixed(2)})`}`);
  console.log(`  Endereço: ${setAddress ? "será preenchido" : `mantido (${settings ? JSON.stringify(settings.address) : "sem registro de configuração"})`}`);
  console.log(`\nResumo: ${plan.newCategoryCount} categoria(s) nova(s), ${plan.newProductCount} produto(s) novo(s), ${plan.skippedProductCount} já existente(s).`);

  if (dryRun) {
    console.log("Simulação concluída: nada foi gravado.");
    return;
  }
  if (plan.newCategoryCount === 0 && plan.newProductCount === 0 && !setMinOrder && !setAddress) {
    console.log("Nada a gravar (a carga já foi feita).");
    return;
  }

  // IDs das categorias novas são gerados aqui para categorias e produtos irem juntos, numa única transação.
  const newCategoryIds = new Map<string, string>();
  const categoryRows = plan.categories
    .filter((c) => c.existingId === null)
    .map((c) => {
      const id = crypto.randomUUID();
      newCategoryIds.set(c.name, id);
      return { id, tenantId: tenant.id, name: c.name, sortOrder: c.sortOrder, isActive: true };
    });
  const productRows = plan.categories.flatMap((c) =>
    c.products.map((p) => ({
      tenantId: tenant.id,
      categoryId: (c.existingId ?? newCategoryIds.get(c.name)) as string,
      name: p.name,
      description: null,
      priceCents: p.priceCents,
      imageUrl: null,
      isAvailable: true,
      isFeatured: false,
      sortOrder: p.sortOrder,
    })),
  );

  const statements: PromiseLike<unknown>[] = [];
  if (categoryRows.length > 0) statements.push(db.insert(categories).values(categoryRows));
  if (productRows.length > 0) statements.push(db.insert(products).values(productRows));
  if (setMinOrder) statements.push(db.update(tenants).set({ minOrderCents: STORE_MIN_ORDER_CENTS }).where(eq(tenants.id, tenant.id)));
  if (setAddress) statements.push(db.update(storeSettings).set({ address: STORE_ADDRESS }).where(eq(storeSettings.tenantId, tenant.id)));
  await db.batch(statements as never);

  console.log(`\nGravado: ${categoryRows.length} categoria(s) e ${productRows.length} produto(s).`);
  console.log(`Cache: ${await invalidateCache()}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
