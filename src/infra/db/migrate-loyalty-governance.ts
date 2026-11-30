/**
 * Fidelidade governada por loja: tenants.loyalty_program_name / loyalty_unit_label / loyalty_mode / loyalty_icon.
 * A loja padrão (Passaporte) mantém "Milhas" (pontos + cashback, avião). Idempotente.
 * Uso: npm run db:migrate-loyalty-governance (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS loyalty_program_name text NOT NULL DEFAULT 'Pontos'`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS loyalty_unit_label text NOT NULL DEFAULT 'pontos'`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS loyalty_mode text NOT NULL DEFAULT 'CASHBACK'`;
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS loyalty_icon text NOT NULL DEFAULT 'coins'`;
  /* Só acerta a loja original enquanto ela ainda está no padrão: não desfaz uma escolha do operador. */
  await sql`
    UPDATE tenants
    SET loyalty_program_name = 'Milhas', loyalty_unit_label = 'milhas', loyalty_mode = 'BOTH', loyalty_icon = 'plane'
    WHERE slug = ${defaultSlug}
      AND loyalty_program_name = 'Pontos' AND loyalty_unit_label = 'pontos' AND loyalty_mode = 'CASHBACK' AND loyalty_icon = 'coins'
  `;
  console.log("fidelidade governada por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
