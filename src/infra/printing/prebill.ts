import { and, eq } from "drizzle-orm";

import { resolvePrintSettings } from "@/core/store/print-settings";
import { calculateBill } from "@/core/tables/bill";
import { db } from "@/infra/db";
import { diningTables, printJobs, tableSessionLinks, tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { getAgentStatus } from "@/infra/printing/agent";
import { loadDineInSettings, loadSessionDetail } from "@/infra/tables/tables";
import { bytesToBase64 } from "@/lib/escpos";
import { buildPreBillEscPos, type PreBillData } from "@/lib/escpos-prebill";

/** Os dados da conferência de uma conta ABERTA (o navegador usa os mesmos para a impressão de reserva). */
export async function loadPreBillData(tenantId: string, sessionId: string, paper?: { paperWidth: 58 | 80; codepage: PreBillData["codepage"] }): Promise<PreBillData | null> {
  const detail = await loadSessionDetail(tenantId, sessionId);
  if (!detail || detail.status !== "OPEN") return null;

  const [tenant] = await db.select({ name: tenants.name, phone: tenants.phoneWhatsapp }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const merged = await db
    .select({ label: diningTables.label })
    .from(tableSessionLinks)
    .innerJoin(diningTables, eq(diningTables.id, tableSessionLinks.tableId))
    .where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.sessionId, sessionId)));

  const live = detail.orders.filter((o) => o.status !== "CANCELED");
  // A conferência mostra a taxa de serviço como opcional: o cliente pode recusá-la no caixa.
  const bill = calculateBill(live, { serviceFeePct: detail.serviceFeePct, applyServiceFee: detail.serviceFeePct > 0 });
  const settings = paper ?? (await loadPaper(tenantId));

  return {
    storeName: tenant?.name ?? "Passaporte Burguer",
    storePhone: tenant?.phone ?? null,
    tableLabel: [detail.tableLabel, ...merged.map((m) => m.label)].join(" + "),
    waiterName: detail.waiterName,
    guests: detail.guests,
    openedAt: detail.openedAt,
    printedAt: new Date().toISOString(),
    lines: live.flatMap((o) => o.lines.map((l) => ({ quantity: l.quantity, name: l.name, totalCents: l.totalCents, addons: l.addons }))),
    subtotalCents: bill.subtotalCents,
    serviceFeePct: detail.serviceFeePct,
    serviceFeeCents: bill.serviceFeeCents,
    totalCents: bill.totalCents,
    paperWidth: settings.paperWidth,
    codepage: settings.codepage,
  };
}

async function loadPaper(tenantId: string) {
  const store = await loadStoreSettings(tenantId);
  const print = resolvePrintSettings(store?.printSettings);
  return { paperWidth: print.paperWidth, codepage: print.codepage };
}

export type PreBillResult = { ok: true; jobId: string } | { ok: false; reason: "NOT_FOUND" | "NO_AGENT" };

/**
 * Manda a conferência da conta para a impressora do caixa (agente de impressão). Só enfileira com o agente ONLINE: sem
 * ele nada fica acumulado para sair horas depois (quem chama decide se cai para a impressão pelo navegador). Uma cópia.
 */
export async function enqueuePreBill(tenantId: string, sessionId: string): Promise<PreBillResult> {
  const data = await loadPreBillData(tenantId, sessionId);
  if (!data) return { ok: false, reason: "NOT_FOUND" };
  if (!(await getAgentStatus(tenantId)).online) return { ok: false, reason: "NO_AGENT" };

  const payload = bytesToBase64(buildPreBillEscPos(data));
  const [row] = await db.insert(printJobs).values({ tenantId, kind: "PREBILL", reason: "PRE_BILL", payload }).returning({ id: printJobs.id });
  return { ok: true, jobId: row.id };
}

/** Ao pedir a conta: imprime a conferência SÓ se o dono ligou `autoPrintPreBill` e há agente online. Nunca lança erro. */
export async function autoPrintPreBillIfEnabled(tenantId: string, sessionId: string): Promise<void> {
  try {
    if (!(await loadDineInSettings(tenantId)).autoPrintPreBill) return;
    await enqueuePreBill(tenantId, sessionId);
  } catch (error) {
    console.error("[prebill] falha ao imprimir a conferência:", error instanceof Error ? error.message : "erro");
  }
}
