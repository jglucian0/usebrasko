/**
 * Salão, Fase 3 (acerto de garçom e reservas). Idempotente. Rodar DEPOIS de db:migrate-dine-in.
 *  - orders.waiter_settled_at (comissão acertada) e table_sessions.waiter_fee_settled_at (taxa de serviço repassada);
 *  - tabela table_reservations.
 *
 * Uso: npm run db:migrate-waiter-performance
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiter_settled_at timestamptz`;
  await sql`ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS waiter_fee_settled_at timestamptz`;

  await sql`
    CREATE TABLE IF NOT EXISTS table_reservations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      table_id uuid NOT NULL REFERENCES dining_tables(id) ON DELETE CASCADE,
      customer_name text NOT NULL,
      phone text,
      guests integer NOT NULL DEFAULT 2,
      reserved_for timestamptz NOT NULL,
      notes text,
      status text NOT NULL DEFAULT 'BOOKED',
      session_id uuid REFERENCES table_sessions(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS table_reservations_tenant_time_idx ON table_reservations (tenant_id, reserved_for)`;
  await sql`CREATE INDEX IF NOT EXISTS table_reservations_table_idx ON table_reservations (table_id, status)`;

  console.log("acerto de garçom e reservas ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
