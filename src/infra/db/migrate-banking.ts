/**
 * Conciliação bancária (OFX), parametrização tributária e documentos fiscais (NFC-e). Idempotente.
 * Requer `db:migrate-finance` antes (usa financial_entries). Uso: npm run db:migrate-banking
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`
    CREATE TABLE IF NOT EXISTS bank_transactions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      bank_account_label text NOT NULL,
      fit_id text NOT NULL,
      posted_date text NOT NULL,
      amount_cents integer NOT NULL CHECK (amount_cents <> 0),
      memo text NOT NULL DEFAULT '',
      reconciliation_status text NOT NULL DEFAULT 'UNMATCHED' CHECK (reconciliation_status IN ('UNMATCHED', 'MATCHED', 'IGNORED')),
      matched_entry_id uuid REFERENCES financial_entries(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_fit_uq ON bank_transactions (tenant_id, bank_account_label, fit_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_entry_uq ON bank_transactions (matched_entry_id) WHERE matched_entry_id IS NOT NULL`;
  await sql`CREATE INDEX IF NOT EXISTS bank_transactions_status_idx ON bank_transactions (tenant_id, reconciliation_status, posted_date)`;

  await sql`
    CREATE TABLE IF NOT EXISTS tenant_tax_settings (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      tax_regime text NOT NULL DEFAULT 'SIMPLES_NACIONAL' CHECK (tax_regime IN ('SIMPLES_NACIONAL', 'MEI', 'LUCRO_PRESUMIDO')),
      cnae_principal text NOT NULL DEFAULT '',
      rbt12_cents bigint NOT NULL DEFAULT 0,
      effective_das_rate_bps integer NOT NULL DEFAULT 0 CHECK (effective_das_rate_bps BETWEEN 0 AND 10000),
      enable_rtc_transition boolean NOT NULL DEFAULT false,
      csosn_default text NOT NULL DEFAULT '102',
      ncm_default text NOT NULL DEFAULT '',
      monophasic_product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
      fiscal_provider text NOT NULL DEFAULT 'NONE' CHECK (fiscal_provider IN ('NONE', 'MOCK', 'REST')),
      fiscal_environment text NOT NULL DEFAULT 'HOMOLOGACAO' CHECK (fiscal_environment IN ('HOMOLOGACAO', 'PRODUCAO')),
      fiscal_series integer NOT NULL DEFAULT 1,
      fiscal_config_encrypted text,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS fiscal_documents (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      model text NOT NULL DEFAULT '65',
      number integer,
      series integer,
      access_key text,
      status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'AUTHORIZED', 'REJECTED', 'CANCELLED')),
      xml_url text,
      danfe_url text,
      error_message text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS fiscal_documents_order_uq ON fiscal_documents (tenant_id, order_id, model)`;
  await sql`CREATE INDEX IF NOT EXISTS fiscal_documents_status_idx ON fiscal_documents (tenant_id, status)`;

  console.log("banking ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
