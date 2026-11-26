/**
 * Salão: histórico de itens da conta (cancelamento com motivo e transferência entre mesas). Idempotente.
 * Rodar DEPOIS de db:migrate-dine-in.
 *  - tabela table_item_events.
 *
 * Uso: npm run db:migrate-table-audit
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`
    CREATE TABLE IF NOT EXISTS table_item_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      session_id uuid NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
      target_session_id uuid REFERENCES table_sessions(id) ON DELETE CASCADE,
      order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
      kind text NOT NULL,
      item_name text NOT NULL,
      quantity integer NOT NULL,
      amount_cents integer NOT NULL,
      reason text,
      from_label text,
      to_label text,
      actor_name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS table_item_events_session_idx ON table_item_events (session_id, created_at)`;
  await sql`CREATE INDEX IF NOT EXISTS table_item_events_target_idx ON table_item_events (target_session_id)`;

  console.log("histórico de itens da conta ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
