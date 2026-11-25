/**
 * Núcleo financeiro: plano de contas, razão (financial_entries), inventário mensal, turnos de caixa e
 * parâmetros financeiros (idempotente). Uso: npm run db:migrate-finance
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`
    CREATE TABLE IF NOT EXISTS chart_of_accounts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code text NOT NULL,
      name text NOT NULL,
      dre_group text NOT NULL,
      nature text NOT NULL,
      is_system boolean NOT NULL DEFAULT false,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS chart_of_accounts_tenant_code_uq ON chart_of_accounts (tenant_id, code)`;

  await sql`
    CREATE TABLE IF NOT EXISTS financial_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      account_id uuid NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
      description text NOT NULL,
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      competence_date text NOT NULL,
      settlement_date text,
      status text NOT NULL DEFAULT 'PENDING',
      payment_method text,
      source_type text NOT NULL,
      source_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS financial_entries_source_uq ON financial_entries (tenant_id, source_type, source_id)`;
  await sql`CREATE INDEX IF NOT EXISTS financial_entries_competence_idx ON financial_entries (tenant_id, competence_date)`;
  await sql`CREATE INDEX IF NOT EXISTS financial_entries_settlement_idx ON financial_entries (tenant_id, settlement_date)`;

  await sql`
    CREATE TABLE IF NOT EXISTS monthly_inventory_snapshots (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      reference_month text NOT NULL,
      closing_stock_value_cents integer NOT NULL,
      notes text,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS monthly_inventory_tenant_month_uq ON monthly_inventory_snapshots (tenant_id, reference_month)`;

  await sql`
    CREATE TABLE IF NOT EXISTS cash_drawer_shifts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      shift_date text NOT NULL,
      opening_cents integer NOT NULL,
      counted_cents integer,
      notes text,
      closed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS cash_drawer_tenant_date_uq ON cash_drawer_shifts (tenant_id, shift_date)`;

  await sql`
    CREATE TABLE IF NOT EXISTS finance_settings (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      settings jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS finance_settings_tenant_uq ON finance_settings (tenant_id)`;

  console.log("finance ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
