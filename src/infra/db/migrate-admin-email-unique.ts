/**
 * E-mail do painel único no sistema todo: índice único em lower(email). Idempotente.
 * ANTES de criar o índice confere se há e-mail repetido entre lojas; se houver, lista e para sem alterar nada
 * (resolva trocando o e-mail de um dos usuários e rode de novo).
 * Uso: npm run db:migrate-admin-email-unique
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  const duplicates = await sql`
    SELECT lower(email) AS email, count(*)::int AS usuarios
    FROM admin_users
    GROUP BY lower(email)
    HAVING count(*) > 1
  `;
  if (duplicates.length > 0) {
    console.error("Há e-mails repetidos entre lojas. Troque o e-mail de um dos usuários e rode de novo:");
    for (const d of duplicates) console.error(`  ${d.email} (${d.usuarios} usuários)`);
    process.exit(1);
  }

  await sql`CREATE UNIQUE INDEX IF NOT EXISTS admin_users_email_ci_uq ON admin_users (lower(email))`;
  console.log("e-mail do painel único ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
