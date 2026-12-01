/**
 * Vitrine das lojas: Instagram e textos do hero (tenants.instagram_handle, hero_theme, hero_badge_text, hero_title,
 * hero_subtitle). Idempotente.
 * Uso: npm run db:migrate-storefront-hero (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS instagram_handle text`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hero_theme text`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hero_badge_text text`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hero_title text`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hero_subtitle text`;
  console.log("tenants.instagram_handle, hero_theme, hero_badge_text, hero_title e hero_subtitle ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
