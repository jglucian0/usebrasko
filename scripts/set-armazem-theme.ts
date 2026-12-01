/**
 * Define o tema visual (cores do site do cliente) do "Armazém Dona Luiza". SÓ essa loja: a Passaporte e as demais ficam
 * com tema nulo (visual de sempre). Rodar `db:migrate-store-theme` antes (cria tenants.theme).
 *
 * Uso (produção):
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-theme.ts --dry-run
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-theme.ts
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-theme.ts --remove   (volta ao visual padrão)
 */
import { eq } from "drizzle-orm";

import { storeThemeSchema } from "../src/core/brand/store-theme";
import { db } from "../src/infra/db/index";
import { tenants } from "../src/infra/db/schema";

const dryRun = process.argv.includes("--dry-run");
const remove = process.argv.includes("--remove");
const SLUGS = ["armazemdonaluiza", "armazem-dona-luiza"];

// Paleta tirada do logo: faixa verde-sálvia (#ABBC96) e anel cinza-esverdeado; o escuro é o verde-acinzentado bem fechado.
const THEME = storeThemeSchema.parse({ accent: "#ABBC96", dark: "#2F3D39", ink: "#27322E", accentDeep: "#5F7550" });

async function invalidateCache(): Promise<string> {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return "NÃO invalidado (faltam NEXT_PUBLIC_APP_URL/CRON_SECRET).";
  try {
    const res = await fetch(new URL("/api/cron/revalidate-cache", base), { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok ? "cache invalidado." : `NÃO invalidado (rota respondeu ${res.status}; o tema aparece em até 4 h ou depois do deploy).`;
  } catch {
    return "NÃO invalidado (sem contato com o app).";
  }
}

async function main() {
  const all = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug, theme: tenants.theme }).from(tenants);
  const tenant = all.find((t) => SLUGS.includes(t.slug));
  if (!tenant) {
    console.error("Loja do Armazém não encontrada. Lojas existentes:");
    for (const t of all) console.error(`  - ${t.name} (slug: ${t.slug})`);
    process.exit(1);
  }
  console.log(`Loja: ${tenant.name} (slug ${tenant.slug})`);
  console.log(`Tema atual: ${JSON.stringify(tenant.theme)}`);
  const next = remove ? null : THEME;
  console.log(`Tema novo:  ${JSON.stringify(next)}${dryRun ? "  [SIMULAÇÃO: nada gravado]" : ""}`);
  console.log(`Outras lojas (não serão tocadas): ${all.filter((t) => t.id !== tenant.id).map((t) => t.slug).join(", ") || "nenhuma"}`);
  if (dryRun) return;
  await db.update(tenants).set({ theme: next }).where(eq(tenants.id, tenant.id));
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
