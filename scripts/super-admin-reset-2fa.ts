/**
 * Celular perdido: apaga o autenticador de UM operador, que cadastra outro no próximo acesso.
 * Uso: npx tsx --env-file=.env.production.local scripts/super-admin-reset-2fa.ts operador@exemplo.com
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const url = process.env.DATABASE_URL;
  if (!email) throw new Error("Informe o e-mail do operador.");
  if (!url) throw new Error("DATABASE_URL não definida.");
  const removed = await neon(url)`DELETE FROM super_admin_totp WHERE email = ${email} RETURNING email`;
  console.log(removed.length ? `Autenticador de ${email} removido.` : `${email} não tinha autenticador.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
