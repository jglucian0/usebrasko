/**
 * Endereços por loja: tenant_domains. Idempotente. Copia o `custom_domain` que cada loja já tinha.
 * Uso: npm run db:migrate-tenant-domains
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS tenant_domains (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      host text NOT NULL,
      kind text NOT NULL DEFAULT 'STOREFRONT',
      is_primary boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS tenant_domains_host_uq ON tenant_domains (host)`;
  await sql`CREATE INDEX IF NOT EXISTS tenant_domains_tenant_idx ON tenant_domains (tenant_id)`;
  await sql`
    INSERT INTO tenant_domains (tenant_id, host, kind, is_primary)
    SELECT id, regexp_replace(lower(trim(custom_domain)), '^www\.', ''), 'STOREFRONT', true
    FROM tenants
    WHERE custom_domain IS NOT NULL AND trim(custom_domain) <> ''
    ON CONFLICT (host) DO NOTHING
  `;
  console.log("endereços por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
