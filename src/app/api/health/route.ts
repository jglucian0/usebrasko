import { neon } from "@neondatabase/serverless";
import { NextResponse, type NextRequest } from "next/server";

import { checkCriticalEnv } from "@/core/env/app-env";
import { tokenMatches } from "@/infra/payments/webhook-auth";
import { isAnyStoreWithinOperatingWindow } from "@/lib/cron/guard";
import { isProduction } from "@/lib/health/keep-alive-guard";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice(7) : null;
}

function isAuthorized(request: NextRequest, secret: string | undefined): boolean {
  if (!secret) return false;
  const received = bearerToken(request);
  return tokenMatches(received, secret);
}

/**
 * Keep-alive do Neon: mantém o banco acordado só enquanto ALGUMA loja está em horário de funcionamento (o cadastrado por
 * cada dono, lido de cache; dia fechado e madrugada sem loja aberta = não acorda). Fora da janela responde 200 sem abrir conexão, então o agendador não consome a cota.
 */
export async function GET(request: NextRequest) {
  // Sem Authorization: healthcheck público e leve (não abre o banco, não expõe segredos): só confirma que o app
  // responde e em qual ambiente (APP_ENV) e se as variáveis críticas estão completas.
  if (!request.headers.has("authorization")) {
    const env = checkCriticalEnv(process.env);
    return NextResponse.json(
      { status: env.ok ? "ok" : "degraded", env: env.appEnv, envOk: env.ok },
      { status: env.ok ? 200 : 503, headers: NO_STORE },
    );
  }
  if (!isAuthorized(request, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!isProduction(process.env)) {
    return NextResponse.json({ status: "skipped", reason: "non_production_environment" }, { headers: NO_STORE });
  }
  if (!(await isAnyStoreWithinOperatingWindow("health"))) {
    return NextResponse.json({ status: "skipped", reason: "outside_operating_hours" }, { headers: NO_STORE });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ status: "error", reason: "database_not_configured" }, { status: 503, headers: NO_STORE });
  }

  const startedAt = Date.now();
  try {
    await neon(databaseUrl)`SELECT 1`;
  } catch {
    return NextResponse.json({ status: "error", reason: "database_unreachable" }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json({ status: "awake", latencyMs: Date.now() - startedAt }, { headers: NO_STORE });
}
