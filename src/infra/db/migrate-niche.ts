/**
 * Nicho da loja (HAMBURGUERIA | PIZZARIA | RESTAURANTE | CAFETERIA): tenants.niche. Ajusta o vocabulário dos textos
 * padrão do bot. Lojas existentes ficam HAMBURGUERIA (o padrão histórico). Idempotente.
 * Uso: npm run db:migrate-niche (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS niche text NOT NULL DEFAULT 'HAMBURGUERIA'`;
  console.log("tenants.niche ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
