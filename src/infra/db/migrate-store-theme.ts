/**
 * Tema visual do site do cliente por loja: tenants.theme (jsonb, nulo = visual padrão). Idempotente.
 * Uso: npm run db:migrate-store-theme (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS theme jsonb`;
  console.log("tenants.theme ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
