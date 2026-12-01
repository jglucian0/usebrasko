/**
 * Corrige o slug do "Armazém Dona Luiza": de "armazendonaluiza" (sem o "m") para "armazemdonaluiza".
 * O slug define o endereço {slug}.usebrasko.com.br e o conteúdo do hero; não é editável no painel.
 * Também renomeia os endereços cadastrados em tenant_domains que comecem pelo slug antigo (ex.: armazendonaluiza.usebrasko.com.br).
 * Nada mais muda (pedidos, produtos, clientes e fotos ficam ligados pelo id da loja, não pelo slug).
 *
 * Uso (produção):
 *   npx tsx --env-file=.env.production.local scripts/rename-armazem-slug.ts --dry-run
 *   npx tsx --env-file=.env.production.local scripts/rename-armazem-slug.ts
 */
import { eq } from "drizzle-orm";

import { db } from "../src/infra/db/index";
import { tenantDomains, tenants } from "../src/infra/db/schema";

const dryRun = process.argv.includes("--dry-run");
const OLD_SLUG = "armazendonaluiza";
const NEW_SLUG = "armazemdonaluiza";

async function invalidateCache(): Promise<string> {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return "NÃO invalidado (faltam NEXT_PUBLIC_APP_URL/CRON_SECRET).";
  try {
    const res = await fetch(new URL("/api/cron/revalidate-cache", base), { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok ? "cache invalidado." : `NÃO invalidado (rota respondeu ${res.status}; o endereço vale em até 15 min ou depois do deploy).`;
  } catch {
    return "NÃO invalidado (sem contato com o app).";
  }
}

async function main() {
  const all = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants);
  const tenant = all.find((t) => t.slug === OLD_SLUG);
  if (!tenant) {
    console.error(`Nenhuma loja com o slug "${OLD_SLUG}". Lojas existentes:`);
    for (const t of all) console.error(`  - ${t.name} (slug: ${t.slug})`);
    process.exit(1);
  }
  if (all.some((t) => t.slug === NEW_SLUG)) {
    console.error(`Já existe outra loja com o slug "${NEW_SLUG}"; nada foi alterado.`);
    process.exit(1);
  }

  const domains = await db.select({ id: tenantDomains.id, host: tenantDomains.host }).from(tenantDomains).where(eq(tenantDomains.tenantId, tenant.id));
  const renames = domains.filter((d) => d.host.toLowerCase().startsWith(`${OLD_SLUG}.`)).map((d) => ({ id: d.id, from: d.host, to: `${NEW_SLUG}${d.host.slice(OLD_SLUG.length)}` }));

  console.log(`Loja: ${tenant.name}`);
  console.log(`Slug: ${OLD_SLUG} -> ${NEW_SLUG}`);
  for (const r of renames) console.log(`Endereço: ${r.from} -> ${r.to}`);
  const others = domains.filter((d) => !renames.some((r) => r.id === d.id));
  if (others.length > 0) console.log(`Endereços mantidos: ${others.map((d) => d.host).join(", ")}`);
  if (dryRun) {
    console.log("[SIMULAÇÃO: nada gravado]");
    return;
  }

  const taken = await db.select({ host: tenantDomains.host }).from(tenantDomains);
  for (const r of renames) {
    if (taken.some((t) => t.host.toLowerCase() === r.to.toLowerCase())) {
      console.error(`O endereço ${r.to} já está em uso; nada foi alterado.`);
      process.exit(1);
    }
  }

  await db.batch([
    db.update(tenants).set({ slug: NEW_SLUG }).where(eq(tenants.id, tenant.id)),
    ...renames.map((r) => db.update(tenantDomains).set({ host: r.to }).where(eq(tenantDomains.id, r.id))),
  ]);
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
