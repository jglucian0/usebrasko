import { neon } from "@neondatabase/serverless";
import { NextResponse, type NextRequest } from "next/server";

import { tokenMatches } from "@/infra/payments/webhook-auth";
import { isJobWithinOperatingWindow } from "@/lib/cron/guard";
import { isProduction } from "@/lib/health/keep-alive-guard";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice(7) : null;
}

function isAuthorized(request: NextRequest, secret: string | undefined): boolean {
  if (!secret) return false;
  const received = bearerToken(request) ?? request.nextUrl.searchParams.get("secret");
  return tokenMatches(received, secret);
}

/**
 * Keep-alive do Neon: mantém o banco acordado só no horário de funcionamento da loja (o cadastrado pelo dono, lido
 * de cache; dia fechado = não acorda). Fora da janela responde 200 sem abrir conexão, então o agendador não consome a cota.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!isProduction(process.env)) {
    return NextResponse.json({ status: "skipped", reason: "non_production_environment" }, { headers: NO_STORE });
  }
  if (!(await isJobWithinOperatingWindow("health"))) {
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
