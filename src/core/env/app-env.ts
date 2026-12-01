import { z } from "zod";

/** Ambientes da plataforma. `APP_ENV` é a fonte da verdade (não confundir com NODE_ENV, que é "production" nos dois builds). */
export const APP_ENVS = ["development", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

type EnvLike = Readonly<Record<string, string | undefined>>;

/**
 * Resolve o ambiente ativo. Sem `APP_ENV`, build de produção conta como "production" (o comportamento que já
 * existia); fora disso, "development".
 */
export function resolveAppEnv(env: EnvLike): AppEnv {
  const raw = env.APP_ENV?.trim().toLowerCase();
  if (raw && (APP_ENVS as readonly string[]).includes(raw)) return raw as AppEnv;
  return env.NODE_ENV === "production" ? "production" : "development";
}

const required = (name: string) => z.string({ required_error: `${name} ausente` }).trim().min(1, `${name} vazia`);

const baseSchema = z.object({
  DATABASE_URL: required("DATABASE_URL").url("DATABASE_URL não é uma URL"),
  AUTH_SECRET: required("AUTH_SECRET").min(16, "AUTH_SECRET curta demais (use openssl rand -base64 32)"),
});

/** Em desenvolvimento o processo enxerga as NEXT_PUBLIC_* do .env.local. */
const developmentSchema = baseSchema.extend({
  NEXT_PUBLIC_APP_URL: required("NEXT_PUBLIC_APP_URL").url("NEXT_PUBLIC_APP_URL não é uma URL"),
});

/**
 * Staging/produção (Worker): as NEXT_PUBLIC_* são embutidas no código no BUILD e NÃO existem em process.env em tempo
 * de execução, então não podem ser exigidas aqui (o workflow as passa no build).
 */
const deployedSchema = baseSchema.extend({
  R2_ACCOUNT_ID: required("R2_ACCOUNT_ID"),
  R2_ACCESS_KEY_ID: required("R2_ACCESS_KEY_ID"),
  R2_SECRET_ACCESS_KEY: required("R2_SECRET_ACCESS_KEY"),
  R2_BUCKET_NAME: required("R2_BUCKET_NAME"),
  R2_PUBLIC_URL: required("R2_PUBLIC_URL").url("R2_PUBLIC_URL não é uma URL"),
  CRON_SECRET: required("CRON_SECRET"),
  ASAAS_API_URL: required("ASAAS_API_URL").url("ASAAS_API_URL não é uma URL"),
  ASAAS_API_KEY: required("ASAAS_API_KEY"),
  TURNSTILE_SECRET_KEY: required("TURNSTILE_SECRET_KEY"),
  WHATSAPP_PHONE_NUMBER_ID: required("WHATSAPP_PHONE_NUMBER_ID"),
  WHATSAPP_ACCESS_TOKEN: required("WHATSAPP_ACCESS_TOKEN"),
});

export type EnvCheck = { ok: boolean; appEnv: AppEnv; problems: string[] };

/**
 * Confere as variáveis críticas do ambiente. Devolve só NOMES e motivos, nunca valores (seguro para logar).
 * Também barra o cruzamento perigoso: produção com Asaas sandbox e staging/dev com Asaas ou bucket de produção.
 */
export function checkCriticalEnv(env: EnvLike): EnvCheck {
  const appEnv = resolveAppEnv(env);
  const schema = appEnv === "development" ? developmentSchema : deployedSchema;
  const parsed = schema.safeParse(env);
  const problems = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);

  const asaasUrl = env.ASAAS_API_URL ?? "";
  if (asaasUrl) {
    const sandbox = asaasUrl.includes("sandbox");
    /* Produção em sandbox só passa com a permissão EXPLÍCITA (fase de testes antes do lançamento); remova no go-live. */
    const sandboxAllowed = env.ALLOW_ASAAS_SANDBOX === "1";
    if (appEnv === "production" && sandbox && !sandboxAllowed) problems.push("ASAAS_API_URL aponta para o SANDBOX em produção");
    if (appEnv !== "production" && !sandbox) problems.push(`ASAAS_API_URL aponta para a conta REAL em ${appEnv}`);
  }
  if (appEnv !== "production" && env.R2_BUCKET_NAME === "brasko-media") {
    problems.push(`R2_BUCKET_NAME é o bucket de PRODUÇÃO em ${appEnv}`);
  }
  return { ok: problems.length === 0, appEnv, problems };
}

/** Extrai o host (sem usuário/senha) de uma URL de banco; nulo se não for uma URL válida. */
export function databaseHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Trava de scripts destrutivos (seed, reset): lança erro em produção, seja por `APP_ENV` ou porque o banco é o
 * MESMO host do banco de produção (`productionDatabaseUrl`, lido de .env.production.local quando existe).
 */
export function assertSafeForDataReset(input: {
  appEnv: string | undefined;
  databaseUrl: string | undefined;
  productionDatabaseUrl?: string | undefined;
}): void {
  if (input.appEnv?.trim().toLowerCase() === "production") {
    throw new Error("ABORTADO: APP_ENV=production. Scripts de seed/reset nunca rodam em produção.");
  }
  const host = databaseHost(input.databaseUrl);
  const prodHost = databaseHost(input.productionDatabaseUrl);
  if (host && prodHost && host === prodHost) {
    throw new Error(`ABORTADO: DATABASE_URL aponta para o banco de PRODUÇÃO (${host}). Use o banco de desenvolvimento.`);
  }
}
