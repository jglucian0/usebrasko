import { AwsClient } from "aws4fetch";

/**
 * Cache dos relatórios financeiros no R2 (`tenants/{tenantId}/reports/dre-{YYYY-MM}.json`).
 *
 * Usa um bucket PRIVADO próprio (`R2_REPORTS_BUCKET_NAME`): o bucket de fotos é público e dado financeiro
 * nunca pode ir para lá. Sem a variável, o cache fica desligado e o relatório é calculado na hora.
 * Toda falha de cache é silenciosa: o relatório sempre pode ser recalculado do banco.
 */

let client: AwsClient | null = null;

function config(): { client: AwsClient; base: string } | null {
  const bucket = process.env.R2_REPORTS_BUCKET_NAME;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!bucket || !accountId || !accessKeyId || !secretAccessKey) return null;
  client ??= new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
  return { client, base: `https://${accountId}.r2.cloudflarestorage.com/${bucket}` };
}

export const dreCacheKey = (tenantId: string, month: string) => `tenants/${tenantId}/reports/dre-${month}.json`;

export async function readReportCache<T>(key: string): Promise<T | null> {
  const cfg = config();
  if (!cfg) return null;
  try {
    const res = await cfg.client.fetch(`${cfg.base}/${key}`, { method: "GET" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function writeReportCache(key: string, data: unknown): Promise<void> {
  const cfg = config();
  if (!cfg) return;
  try {
    await cfg.client.fetch(`${cfg.base}/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    /* cache é otimização: segue sem ele */
  }
}

export async function deleteReportCache(keys: readonly string[]): Promise<void> {
  const cfg = config();
  if (!cfg) return;
  await Promise.all(
    keys.map((key) => cfg.client.fetch(`${cfg.base}/${key}`, { method: "DELETE" }).catch(() => undefined)),
  );
}
