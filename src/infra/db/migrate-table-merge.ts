/**
 * Salão: junção de mesas (festas e grupos grandes). Idempotente. Rodar DEPOIS de db:migrate-dine-in.
 *  - tabela table_session_links (mesas extras ligadas a uma conta aberta; uma mesa só em UMA conta por vez).
 *
 * Uso: npm run db:migrate-table-merge
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`
    CREATE TABLE IF NOT EXISTS table_session_links (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      session_id uuid NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
      table_id uuid NOT NULL REFERENCES dining_tables(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS table_session_links_table_uq ON table_session_links (table_id)`;
  await sql`CREATE INDEX IF NOT EXISTS table_session_links_session_idx ON table_session_links (session_id)`;

  console.log("junção de mesas ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
