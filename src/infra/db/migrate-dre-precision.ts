/**
 * Precisão da DRE: taxa real do gateway, trava de fechamento mensal (com auditoria) e conciliação N-para-1.
 * Idempotente. Requer `db:migrate-asaas` (payments), `db:migrate-finance` e `db:migrate-banking` antes.
 * Uso: npm run db:migrate-dre-precision
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_fee_cents integer CHECK (provider_fee_cents IS NULL OR provider_fee_cents >= 0)`;
  await sql`ALTER TABLE finance_settings ADD COLUMN IF NOT EXISTS accounting_closed_until text`;

  await sql`
    CREATE TABLE IF NOT EXISTS accounting_lock_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      action text NOT NULL CHECK (action IN ('CLOSE', 'REOPEN')),
      month text NOT NULL,
      previous_closed_until text,
      new_closed_until text,
      reason text,
      user_id uuid,
      user_name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS accounting_lock_events_tenant_idx ON accounting_lock_events (tenant_id, created_at)`;

  await sql`
    CREATE TABLE IF NOT EXISTS bank_transaction_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      transaction_id uuid NOT NULL REFERENCES bank_transactions(id) ON DELETE CASCADE,
      entry_id uuid NOT NULL REFERENCES financial_entries(id) ON DELETE CASCADE
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS bank_transaction_entries_entry_uq ON bank_transaction_entries (entry_id)`;
  await sql`CREATE INDEX IF NOT EXISTS bank_transaction_entries_tx_idx ON bank_transaction_entries (transaction_id)`;

  console.log("dre-precision ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
