/**
 * Ajusta a página de links (/links) do "Armazém Dona Luiza": textos do cabeçalho e o botão "Avalie no Google".
 * Mantém todos os links que a loja já tem (só acrescenta o de avaliação, depois de "Como Chegar", se ainda não houver).
 * SÓ essa loja: a Passaporte e as demais não são tocadas.
 *
 * Uso (produção):
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-links.ts --dry-run
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-links.ts
 *
 * Link de avaliação: por padrão o link compartilhado do perfil do Google. Para abrir DIRETO a caixa de 5 estrelas, passe o
 * Place ID (começa com "ChIJ"; ache em https://developers.google.com/maps/documentation/places/web-service/place-id):
 *   npx tsx --env-file=.env.production.local scripts/set-armazem-links.ts --place-id ChIJxxxxxxxx
 */
import { eq } from "drizzle-orm";

import { defaultLinks, parseLinksPageInput, resolveLinksPage, type LinkItem } from "../src/core/store/links-page";
import { db } from "../src/infra/db/index";
import { storeSettings, tenants } from "../src/infra/db/schema";

const dryRun = process.argv.includes("--dry-run");
const SLUGS = ["armazemdonaluiza", "armazem-dona-luiza"];
const SHARE_URL = "https://share.google/9GyX9J9cd5KGSRuTY";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const placeId = arg("place-id")?.trim();
if (placeId && !/^ChIJ[A-Za-z0-9_-]{10,}$/.test(placeId)) {
  console.error("Place ID inválido (deve começar com ChIJ).");
  process.exit(1);
}
const REVIEW_URL = placeId ? `https://search.google.com/local/writereview?placeid=${placeId}` : SHARE_URL;

const HEADER = {
  title: "Armazém e Café Dona Luiza",
  tagline: "Cafés especiais, lanches artesanais e empório natural ☕",
  locationLine: "Rua 7 de Setembro, 951 - Centro • Manoel Ribas - PR",
  infoLine: "🍞 Presencial & Delivery 🛵",
};

async function invalidateCache(): Promise<string> {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return "NÃO invalidado (faltam NEXT_PUBLIC_APP_URL/CRON_SECRET).";
  try {
    const res = await fetch(new URL("/api/cron/revalidate-cache", base), { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok ? "cache invalidado." : `NÃO invalidado (rota respondeu ${res.status}).`;
  } catch {
    return "NÃO invalidado (sem contato com o app).";
  }
}

async function main() {
  const all = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants);
  const tenant = all.find((t) => SLUGS.includes(t.slug));
  if (!tenant) {
    console.error("Loja do Armazém não encontrada. Lojas existentes:");
    for (const t of all) console.error(`  - ${t.name} (slug: ${t.slug})`);
    process.exit(1);
  }
  const [row] = await db.select({ linksPage: storeSettings.linksPage }).from(storeSettings).where(eq(storeSettings.tenantId, tenant.id)).limit(1);
  if (!row) throw new Error("Configurações da loja não encontradas.");

  const current = resolveLinksPage(row.linksPage);
  const links: LinkItem[] = [...(current?.links ?? defaultLinks({ phone: null, address: null, mapsQuery: "", instagramUrl: null }))];

  const review: LinkItem = { id: "review", label: "Avalie no Google", hint: "Conte como foi sua experiência", url: REVIEW_URL, icon: "star", highlight: false };
  const existing = links.findIndex((l) => l.id === "review" || /avalie no google/i.test(l.label));
  if (existing >= 0) links[existing] = { ...links[existing], ...review };
  else {
    const afterMap = links.findIndex((l) => l.icon === "map");
    links.splice(afterMap >= 0 ? afterMap + 1 : links.length, 0, review);
  }

  const parsed = parseLinksPageInput({ avatarUrl: current?.avatarUrl ?? null, ...HEADER, links });
  if (!parsed.ok) throw new Error(parsed.error);

  console.log(`Loja: ${tenant.name} (slug ${tenant.slug})`);
  console.log(`Links (${parsed.data.links.length}): ${parsed.data.links.map((l) => l.label).join(" | ")}`);
  console.log(`Avaliação: ${REVIEW_URL}${placeId ? "" : "  [link compartilhado; use --place-id para abrir direto a caixa de avaliação]"}`);
  console.log(`Outras lojas (não serão tocadas): ${all.filter((t) => t.id !== tenant.id).map((t) => t.slug).join(", ") || "nenhuma"}`);
  if (dryRun) {
    console.log("[SIMULAÇÃO: nada gravado]");
    return;
  }
  await db.update(storeSettings).set({ linksPage: parsed.data }).where(eq(storeSettings.tenantId, tenant.id));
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
