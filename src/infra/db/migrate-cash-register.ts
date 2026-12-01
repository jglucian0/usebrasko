/**
 * Caixa na tela de Pedidos: quem abriu/fechou o turno e suprimentos da gaveta (idempotente).
 * Rodar DEPOIS de db:migrate-finance. Uso: npm run db:migrate-cash-register
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE cash_drawer_shifts ADD COLUMN IF NOT EXISTS opened_by_name text`;
  await sql`ALTER TABLE cash_drawer_shifts ADD COLUMN IF NOT EXISTS closed_by_name text`;

  await sql`
    CREATE TABLE IF NOT EXISTS cash_drawer_supplies (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      shift_id uuid NOT NULL REFERENCES cash_drawer_shifts(id) ON DELETE CASCADE,
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      reason text NOT NULL,
      created_by_name text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS cash_drawer_supplies_shift_idx ON cash_drawer_supplies (tenant_id, shift_id)`;

  console.log("cash-register ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
