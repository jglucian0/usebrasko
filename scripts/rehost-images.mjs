/*
 * Troca o host das URLs de imagem gravadas no banco (ex.: pub-xxxx.r2.dev -> cdn.passaporteburguer.com.br).
 *
 * Uso (simulação, não grava nada):
 *   node --env-file=.env.production.local scripts/rehost-images.mjs https://cdn.passaporteburguer.com.br
 * Para gravar de verdade, acrescente --apply:
 *   node --env-file=.env.production.local scripts/rehost-images.mjs https://cdn.passaporteburguer.com.br --apply
 *
 * Só mexe em URLs que começam com um host *.r2.dev. Idempotente: rodar de novo não altera mais nada.
 */
import { neon } from "@neondatabase/serverless";

const target = process.argv.slice(2).find((a) => a.startsWith("https://"))?.replace(/\/+$/, "");
const apply = process.argv.includes("--apply");
if (!target) {
  console.error("Informe o novo host, ex.: https://cdn.passaporteburguer.com.br");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL não definida (use --env-file).");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const pattern = "^https://[a-z0-9-]+\.r2\.dev";

const products = await sql`SELECT count(*)::int AS n FROM products WHERE image_url ~ ${pattern}`;
const logos = await sql`SELECT count(*)::int AS n FROM tenants WHERE logo_url ~ ${pattern}`;
console.log(`products.image_url a trocar: ${products[0].n} | tenants.logo_url a trocar: ${logos[0].n}`);

if (!apply) {
  console.log("Simulação: nada foi gravado. Use --apply para gravar.");
} else {
  await sql`UPDATE products SET image_url = regexp_replace(image_url, ${pattern}, ${target}) WHERE image_url ~ ${pattern}`;
  await sql`UPDATE tenants SET logo_url = regexp_replace(logo_url, ${pattern}, ${target}) WHERE logo_url ~ ${pattern}`;
  console.log("Atualizado.");
}
