import { neon } from "@neondatabase/serverless";
import { NextResponse, type NextRequest } from "next/server";

import { tokenMatches } from "@/infra/payments/webhook-auth";
import { shouldPingDatabase } from "@/lib/health/keep-alive-guard";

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
 * Keep-alive do Neon: mantém o banco acordado só no horário de operação (ver `shouldPingDatabase`).
 * Fora da janela responde 200 sem abrir conexão, então um agendador 24/7 não consome a cota do banco.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const decision = shouldPingDatabase(new Date(), process.env);
  if (!decision.allowed) {
    return NextResponse.json({ status: "skipped", reason: decision.reason }, { headers: NO_STORE });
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
