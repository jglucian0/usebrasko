/**
 * Carrinho salvo para o resgate de carrinho abandonado: tabela abandoned_carts. Idempotente.
 * Uso: npm run db:migrate-abandoned-carts
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS abandoned_carts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      token text NOT NULL,
      items jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS abandoned_carts_customer_uq ON abandoned_carts (customer_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS abandoned_carts_token_uq ON abandoned_carts (token)`;
  console.log("abandoned_carts ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
