/**
 * Módulos opcionais do painel: store_settings.modules. Idempotente.
 * Lojas que JÁ existem (coluna recém-criada, valor nulo) recebem marketing e gestão avançada LIGADOS, para o menu
 * não mudar para quem já usa; o salão segue o `dine_in_settings.enabled` de sempre. Loja criada depois fica nula = só o núcleo.
 * Uso: npm run db:migrate-modules
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS modules jsonb`;
  await sql`UPDATE store_settings SET modules = '{"marketing":true,"erpFinance":true}'::jsonb WHERE modules IS NULL`;
  console.log("módulos do painel ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
