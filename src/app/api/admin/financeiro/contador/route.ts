import { NextResponse } from "next/server";

import { MONTH_REGEX } from "@/core/finance/chart-of-accounts";
import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import { buildMonthlyAccountantCsv } from "@/infra/finance/dre-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Exportação para o contador (somente OWNER): resumo da DRE do mês + livro-razão analítico, em CSV. */
export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (session.role !== "OWNER") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const month = params.get("mes") ?? "";
  if (!MONTH_REGEX.test(month)) return NextResponse.json({ error: "Mês inválido." }, { status: 400 });
  const basis = params.get("regime") === "caixa" ? "CASH" : "COMPETENCE";

  const csv = await buildMonthlyAccountantCsv(session.tenantId, month, basis);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contador-${month}-${basis === "CASH" ? "caixa" : "competencia"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
