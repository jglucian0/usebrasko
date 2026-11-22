/**
 * Envia as fotos .webp de public/{lanches,combos,bebidas,molhos} para o bucket R2 de fotos,
 * mantendo o mesmo caminho (ex.: public/combos/x.webp -> combos/x.webp). Idempotente.
 *
 * Uso: npm run photos:upload
 * Requer: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME no .env.local
 *         (R2_BUCKET_NAME deve ser o bucket de fotos: passaporteburguer-fotos).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const FOLDERS = ["lanches", "combos", "bebidas", "molhos"];
const ROOT = join(process.cwd(), "public");

const need = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} não definida (.env.local).`);
  return v;
};

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (name.toLowerCase().endsWith(".webp")) out.push(full);
  }
  return out;
}

const bucket = need("R2_BUCKET_NAME");
const client = new S3Client({
  region: "auto",
  endpoint: `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY") },
});

let sent = 0;
for (const folder of FOLDERS) {
  let files = [];
  try {
    files = walk(join(ROOT, folder));
  } catch {
    console.log(`(pasta ausente: public/${folder})`);
  }
  for (const file of files) {
    const key = relative(ROOT, file).split(sep).join("/");
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: readFileSync(file),
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    sent++;
    console.log(`ok ${key}`);
  }
}
console.log(`${sent} foto(s) enviadas para ${bucket}.`);
