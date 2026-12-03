/**
 * Fonte única das configurações da loja. Idempotente.
 *  1. `store_settings.has_physical_address` (padrão true: nada muda para quem já está no ar).
 *  2. Loja de marca própria (a padrão): grava como registros EDITÁVEIS o que antes era fixo no código (página /links,
 *     endereço, Instagram, regras de entrega e tema da área do cliente), só onde ainda não há nada salvo.
 * Uso: npm run db:migrate-single-source (rodar ANTES do deploy: o Drizzle lê todas as colunas de store_settings;
 * depois de `db:migrate-links-page` e `db:migrate-storefront-hero`).
 */
import { neon } from "@neondatabase/serverless";

import { PASSPORT_DELIVERY_RULES, PASSPORT_LINKS_PRESET, PASSPORT_SLUG, PASSPORT_TEXT } from "../../core/themes/passport-travel/identity";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS has_physical_address boolean NOT NULL DEFAULT true`;
  console.log("store_settings.has_physical_address ok");

  const slug = process.env.DEFAULT_TENANT_SLUG ?? PASSPORT_SLUG;
  if (slug !== PASSPORT_SLUG) {
    console.log(`Loja padrão "${slug}" não é a de marca própria: nenhum dado semeado.`);
    return;
  }
  const [tenant] = (await sql`SELECT id FROM tenants WHERE slug = ${slug}`) as { id: string }[];
  if (!tenant) {
    console.log(`Loja "${slug}" não encontrada: nenhum dado semeado.`);
    return;
  }

  const links = JSON.stringify(PASSPORT_LINKS_PRESET);
  const rules = JSON.stringify(PASSPORT_DELIVERY_RULES);
  await sql`
    UPDATE store_settings SET
      links_page = COALESCE(links_page, ${links}::jsonb),
      delivery_rules = COALESCE(delivery_rules, ${rules}::jsonb),
      address = COALESCE(NULLIF(trim(address), ''), ${PASSPORT_TEXT.address})
    WHERE tenant_id = ${tenant.id}
  `;
  const handle = PASSPORT_TEXT.instagramUrl.replace(/\/+$/, "").split("/").pop() ?? null;
  await sql`UPDATE tenants SET instagram_handle = COALESCE(NULLIF(trim(instagram_handle), ''), ${handle}) WHERE id = ${tenant.id}`;
  console.log("dados da loja de marca própria gravados como registros editáveis (nada salvo foi sobrescrito).");
  console.log("Reinicie o cache da vitrine: GET /api/cron/revalidate-cache (ou aguarde o TTL).");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
