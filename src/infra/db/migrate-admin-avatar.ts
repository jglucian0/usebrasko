/**
 * Foto de perfil de cada usuário do painel: admin_users.avatar_url. Idempotente.
 * Uso: npm run db:migrate-admin-avatar (rodar ANTES do deploy que lê a coluna).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS avatar_url text`;
  console.log("admin_users.avatar_url ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
