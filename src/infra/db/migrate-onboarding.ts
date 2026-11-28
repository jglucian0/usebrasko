/**
 * Ativação guiada e identidade da assistente: store_settings.onboarding e store_settings.assistant. Idempotente.
 * Lojas que JÁ existem (colunas recém-criadas, valor nulo) entram como ativação concluída, para ninguém ser levado
 * ao roteiro de uma loja que já vende. Loja criada depois fica nula = ativação pendente.
 * Uso: npm run db:migrate-onboarding
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS onboarding jsonb`;
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS assistant jsonb`;
  await sql`UPDATE store_settings SET onboarding = '{"completed":true}'::jsonb WHERE onboarding IS NULL`;
  console.log("ativação guiada e assistente ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
