/**
 * Migração (idempotente): admin_users.token_version — versão da sessão do operador.
 * O JWT carrega a versão; logout/revogação incrementa e derruba todos os tokens antigos.
 *
 * Uso: npm run db:migrate-all (ou db:migrate-all:prod)
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0`;
  console.log("admin_users.token_version ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
