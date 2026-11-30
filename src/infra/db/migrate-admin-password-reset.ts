/**
 * Recuperação de senha do painel por e-mail: tabela admin_password_resets (código de 6 dígitos, só o HMAC é guardado).
 * Idempotente. Uso: npm run db:migrate-admin-password-reset
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS admin_password_resets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      admin_user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS admin_password_resets_user_idx ON admin_password_resets (admin_user_id, created_at)`;
  console.log("admin_password_resets ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
