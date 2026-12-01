/**
 * Tema da área do cliente: tenants.customer_portal_theme (STANDARD | PASSPORT_TRAVEL) e tenants.enable_stamps_collection.
 * Só a loja padrão (Passaporte) vira PASSPORT_TRAVEL com carimbos, e só enquanto ainda está no padrão: não desfaz
 * uma escolha do operador. Idempotente.
 * Uso: npm run db:migrate-customer-portal (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS customer_portal_theme text NOT NULL DEFAULT 'STANDARD'`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS enable_stamps_collection boolean NOT NULL DEFAULT false`;
  await sql`
    UPDATE tenants
    SET customer_portal_theme = 'PASSPORT_TRAVEL', enable_stamps_collection = true
    WHERE slug = ${defaultSlug} AND customer_portal_theme = 'STANDARD' AND enable_stamps_collection = false
  `;
  console.log("tema da área do cliente ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
