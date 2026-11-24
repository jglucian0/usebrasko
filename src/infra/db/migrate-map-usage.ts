/**
 * Consumo mensal de tiles do mapa de satélite (orçamento do mapa de satélite). Idempotente.
 * Uso: npm run db:migrate-map-usage
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS map_usage (
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      month text NOT NULL,
      tiles integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS map_usage_tenant_month_uq ON map_usage (tenant_id, month)`;
  console.log("uso de mapas ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
