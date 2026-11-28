/**
 * Conta Asaas por loja: tenant_payment_credentials. Idempotente.
 * Uso: npm run db:migrate-payment-credentials
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS tenant_payment_credentials (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      provider text NOT NULL DEFAULT 'ASAAS',
      environment text NOT NULL DEFAULT 'PRODUCTION',
      api_key_encrypted text NOT NULL,
      api_key_last4 text NOT NULL DEFAULT '',
      webhook_key text NOT NULL,
      webhook_token_hash text NOT NULL,
      webhook_status text NOT NULL DEFAULT 'PENDING',
      webhook_error text,
      verified_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS tenant_payment_credentials_webhook_key_uq ON tenant_payment_credentials (webhook_key)`;
  console.log("credenciais de pagamento por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
