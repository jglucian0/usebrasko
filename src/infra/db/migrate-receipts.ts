/**
 * Notinhas de compra por foto: telefone do dono em store_settings e a tabela de rascunhos (receipt_drafts).
 * Idempotente. Rodar DEPOIS de `db:migrate-inventory`. Uso: npm run db:migrate-receipts
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS owner_phone text`;

  await sql`
    CREATE TABLE IF NOT EXISTS receipt_drafts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      source text NOT NULL CHECK (source IN ('WHATSAPP', 'UPLOAD')),
      whatsapp_message_id text,
      extraction_method text NOT NULL CHECK (extraction_method IN ('SEFAZ_QR', 'VISION_AI')),
      merchant_name text NOT NULL DEFAULT '',
      merchant_cnpj text,
      receipt_date text,
      total_cents integer NOT NULL DEFAULT 0,
      raw_items_json jsonb NOT NULL,
      status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),
      decided_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS receipt_drafts_wamid_uq ON receipt_drafts (tenant_id, whatsapp_message_id)`;
  await sql`CREATE INDEX IF NOT EXISTS receipt_drafts_tenant_status_idx ON receipt_drafts (tenant_id, status, created_at)`;

  console.log("receipts ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
