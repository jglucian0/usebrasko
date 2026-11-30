/**
 * Plano "marca própria" por loja: tenants.white_label. Idempotente.
 * Com o valor ligado, painel, login, página de erro e apps da equipe saem com o nome e a logo da loja, sem Brasko.
 * Desligado (padrão), tudo isso é Brasko; só o cardápio é sempre da loja. A loja padrão (DEFAULT_TENANT_SLUG) já
 * usava marca própria, então a migração a liga para nada mudar para ela.
 * Uso: npm run db:migrate-white-label
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS white_label boolean NOT NULL DEFAULT false`;
  await sql`UPDATE tenants SET white_label = true WHERE slug = ${defaultSlug}`;
  console.log("marca própria por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
