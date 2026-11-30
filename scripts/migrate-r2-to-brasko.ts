/**
 * Copia a mídia do bucket antigo (passaporteburguer-fotos) para o novo (brasko-media), com a MESMA chave e o mesmo
 * ContentType, e, opcionalmente, troca no banco as URLs do CDN antigo pelas do novo.
 *
 * Seguro por construção:
 *  - NUNCA grava, sobrescreve nem apaga nada no bucket antigo (só lista e lê);
 *  - idempotente: o que já está no destino com o mesmo tamanho é pulado; tamanho diferente vira "conflito" e não é tocado;
 *  - a cópia é do lado do servidor (CopyObject, sem baixar o arquivo);
 *  - o banco só muda com --update-db e só nas URLs cujo arquivo já existe no bucket novo.
 *
 * Uso:
 *   npm run r2:migrate-brasko -- --dry-run                 (mostra o que faria; não escreve em lugar nenhum)
 *   npm run r2:migrate-brasko                              (copia o que falta)
 *   npm run r2:migrate-brasko -- --update-db               (copia e atualiza as URLs no banco)
 *   Opções: --from <bucket> (padrão passaporteburguer-fotos)  --to <bucket> (padrão brasko-media)
 *
 * Variáveis (.env.local): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e, com --update-db, DATABASE_URL.
 */
import { CopyObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";

import { planCopy, planUrlUpdates, type ObjectInfo } from "../src/core/media/migration";

const flag = (name: string) => process.argv.includes(`--${name}`);
const option = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} não definida (.env.local).`);
  return v;
};

const dryRun = flag("dry-run");
const updateDb = flag("update-db");
const fromBucket = option("from", "passaporteburguer-fotos");
const toBucket = option("to", "brasko-media");
if (fromBucket === toBucket) throw new Error("Origem e destino são o mesmo bucket.");

const client = new S3Client({
  region: "auto",
  endpoint: `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY") },
});

async function listAll(bucket: string): Promise<ObjectInfo[]> {
  const out: ObjectInfo[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
    for (const item of page.Contents ?? []) if (item.Key) out.push({ key: item.Key, size: item.Size ?? 0 });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/** Copia em lotes pequenos (o R2 limita a concorrência por conta). */
async function copyAll(objects: ObjectInfo[]): Promise<{ done: number; failed: string[] }> {
  let done = 0;
  const failed: string[] = [];
  for (let i = 0; i < objects.length; i += 8) {
    await Promise.all(
      objects.slice(i, i + 8).map(async (object) => {
        try {
          await client.send(
            new CopyObjectCommand({
              Bucket: toBucket,
              Key: object.key,
              // Chave com acento/espaço precisa ir codificada no cabeçalho de origem.
              CopySource: `${fromBucket}/${object.key.split("/").map(encodeURIComponent).join("/")}`,
              MetadataDirective: "COPY", // mantém ContentType, CacheControl e metadados do original
            }),
          );
          done++;
        } catch (error) {
          failed.push(`${object.key} (${(error as Error).name})`);
        }
      }),
    );
  }
  return { done, failed };
}

async function updateDatabase(destKeys: ReadonlySet<string>): Promise<void> {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/infra/db");
  const { adminUsers, products, tenants } = await import("../src/infra/db/schema");

  const targets = [
    { name: "products.image_url", rows: await db.select({ id: products.id, value: products.imageUrl }).from(products), write: (id: string, v: string) => db.update(products).set({ imageUrl: v }).where(eq(products.id, id)) },
    { name: "tenants.logo_url", rows: await db.select({ id: tenants.id, value: tenants.logoUrl }).from(tenants), write: (id: string, v: string) => db.update(tenants).set({ logoUrl: v }).where(eq(tenants.id, id)) },
    { name: "admin_users.avatar_url", rows: await db.select({ id: adminUsers.id, value: adminUsers.avatarUrl }).from(adminUsers), write: (id: string, v: string) => db.update(adminUsers).set({ avatarUrl: v }).where(eq(adminUsers.id, id)) },
  ];
  for (const target of targets) {
    const updates = planUrlUpdates(target.rows, destKeys);
    console.log(`  ${target.name}: ${updates.length} URL(s) a trocar`);
    if (dryRun) continue;
    for (const update of updates) await target.write(update.id, update.to);
  }
}

async function main() {
  console.log(`${dryRun ? "[SIMULAÇÃO] " : ""}Migrando mídia: ${fromBucket} -> ${toBucket}${updateDb ? " (+ banco)" : ""}`);
  const [source, destination] = await Promise.all([listAll(fromBucket), listAll(toBucket)]);
  const plan = planCopy(source, destination);
  console.log(`Origem: ${source.length} objeto(s). Destino: ${destination.length}.`);
  console.log(`  a copiar: ${plan.copy.length} (${(plan.copyBytes / 1024 / 1024).toFixed(1)} MB) | já no destino: ${plan.alreadyThere.length} | conflitos: ${plan.conflicts.length}`);
  for (const c of plan.conflicts) console.warn(`  CONFLITO (não sobrescrito): ${c.key} origem=${c.size}B destino=${c.destSize}B`);

  const destKeys = new Set(destination.map((o) => o.key));
  if (!dryRun && plan.copy.length > 0) {
    const result = await copyAll(plan.copy);
    console.log(`Copiados: ${result.done}/${plan.copy.length}`);
    for (const failure of result.failed) console.error(`  FALHOU: ${failure}`);
    // Só as chaves que de fato chegaram ao destino liberam a troca de URL no banco.
    const refreshed = await listAll(toBucket);
    for (const o of refreshed) destKeys.add(o.key);
    if (result.failed.length > 0) process.exitCode = 1;
  } else if (dryRun) {
    for (const o of plan.copy.slice(0, 20)) console.log(`  copiaria: ${o.key}`);
    if (plan.copy.length > 20) console.log(`  ... e mais ${plan.copy.length - 20}`);
    // Na simulação, o que seria copiado conta como "existente" para mostrar o efeito no banco.
    for (const o of plan.copy) destKeys.add(o.key);
  }

  if (updateDb) {
    console.log("Banco (só URLs cujo arquivo existe no bucket novo):");
    await updateDatabase(destKeys);
  } else {
    console.log("Banco não alterado (use --update-db depois de conferir a cópia).");
  }
  console.log(dryRun ? "Simulação concluída: nada foi escrito." : "Concluído.");
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
