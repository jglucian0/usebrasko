/**
 * Telefone/WhatsApp de cada usuário do painel: admin_users.phone (só dígitos, opcional). Idempotente.
 * Uso: npm run db:migrate-admin-phone (rodar ANTES do deploy que lê a coluna: o Drizzle seleciona todas as colunas).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS phone text`;
  console.log("admin_users.phone ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
