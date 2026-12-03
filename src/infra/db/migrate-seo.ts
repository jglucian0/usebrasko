/**
 * SEO por loja: tenants.seo (campos opcionais do operador) e updated_at em tenants, categories e products
 * (data do sitemap). Idempotente. Uso: npm run db:migrate-seo (rodar ANTES do deploy).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS seo jsonb`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`;
  await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`;
  console.log("colunas de SEO ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
