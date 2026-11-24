/**
 * CRM de clientes: customers.internal_note (observação interna) e customers.is_blocked (bloqueio de pedidos). Idempotente.
 * Uso: npm run db:migrate-customer-crm
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS internal_note text`;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_blocked boolean NOT NULL DEFAULT false`;
  /* Ordenação da lista de clientes (mais recentes primeiro) dentro do tenant. */
  await sql`CREATE INDEX IF NOT EXISTS customers_tenant_created_idx ON customers (tenant_id, created_at DESC)`;
  console.log("customer crm ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
