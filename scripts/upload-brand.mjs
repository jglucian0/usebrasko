/**
 * Envia os ícones do app do entregador (public/entregador/*.png) para o bucket R2 de fotos, em brand/entregador/.
 * O app usa a cópia local (mesma origem, mais confiável para o manifesto); a do R2 serve de cópia no CDN. Idempotente.
 *
 * Uso: npm run brand:upload
 * Requer: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME (bucket de fotos) no .env.local
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const need = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} não definida (.env.local).`);
  return v;
};

const client = new S3Client({
  region: "auto",
  endpoint: `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY") },
});
const bucket = need("R2_BUCKET_NAME");
const dir = join(process.cwd(), "public", "entregador");

for (const name of readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".png"))) {
  const key = `brand/entregador/${name}`;
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: readFileSync(join(dir, name)),
      ContentType: "image/png",
      // Ícones podem ser trocados: cache curto (1 dia), diferente das fotos de produto.
      CacheControl: "public, max-age=86400",
    }),
  );
  console.log(`ok ${key}`);
}
