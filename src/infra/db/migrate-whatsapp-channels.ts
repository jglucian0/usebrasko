/**
 * Número de WhatsApp por loja: tenant_whatsapp_channels. Idempotente.
 * Uso: npm run db:migrate-whatsapp-channels (rodar ANTES do deploy que usa a tabela).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS tenant_whatsapp_channels (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      phone_number_id text NOT NULL,
      waba_id text NOT NULL,
      access_token_encrypted text NOT NULL,
      access_token_last4 text NOT NULL DEFAULT '',
      display_phone text,
      status text NOT NULL DEFAULT 'ACTIVE',
      subscribed_at timestamptz,
      subscribe_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS tenant_whatsapp_channels_phone_number_id_uq ON tenant_whatsapp_channels (phone_number_id)`;
  console.log("canais de WhatsApp por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
