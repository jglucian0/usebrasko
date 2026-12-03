/** Quais lojas estão com a impressão parada agora (usado pelos alertas e pela tela de saúde). Só leitura. */
import { and, eq, gt, inArray, lt } from "drizzle-orm";

import { getStoreStatus, type OpeningHours } from "@/core/store/opening-hours";
import { resolvePrintSettings } from "@/core/store/print-settings";
import { PRINT_ABANDONED_MS, PRINT_SILENT_MS, PRINT_STUCK_MS } from "@/core/super-admin/alerts";
import { db } from "@/infra/db";
import { printAgents, printJobs, storeSettings, tenants } from "@/infra/db/schema";

/** Comanda mais velha que isto já não será impressa por ninguém: deixa de contar como fila parada. */
const STUCK_HORIZON_MS = 6 * 60 * 60_000;

export type StuckPrinting = { tenantId: string; message: string };

export async function stuckQueueTenantIds(now: Date): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ tenantId: printJobs.tenantId })
    .from(printJobs)
    .where(
      and(
        inArray(printJobs.status, ["PENDING", "PRINTING"]),
        lt(printJobs.createdAt, new Date(now.getTime() - PRINT_STUCK_MS)),
        gt(printJobs.createdAt, new Date(now.getTime() - STUCK_HORIZON_MS)),
      ),
    );
  return new Set(rows.map((r) => r.tenantId));
}

export async function findStuckPrinting(now: Date = new Date()): Promise<StuckPrinting[]> {
  const [stuck, rows] = await Promise.all([
    stuckQueueTenantIds(now),
    db
      .select({
        tenantId: tenants.id,
        status: tenants.status,
        tenantHours: tenants.openingHours,
        hours: storeSettings.openingHours,
        override: storeSettings.isOpenOverride,
        print: storeSettings.printSettings,
        lastSeenAt: printAgents.lastSeenAt,
      })
      .from(printAgents)
      .innerJoin(tenants, eq(tenants.id, printAgents.tenantId))
      .leftJoin(storeSettings, eq(storeSettings.tenantId, tenants.id)),
  ]);

  const found: StuckPrinting[] = [];
  for (const r of rows) {
    if (r.status === "SUSPENDED" || resolvePrintSettings(r.print).mode === "OFF") continue;
    const openAt = (at: Date) => getStoreStatus({ openingHours: (r.hours ?? r.tenantHours) as OpeningHours, isOpenOverride: r.override ?? null, now: at }).isOpen;
    if (!openAt(now)) continue;
    if (stuck.has(r.tenantId)) {
      found.push({ tenantId: r.tenantId, message: "Há comandas paradas na fila de impressão há mais de 10 minutos." });
      continue;
    }
    if (!r.lastSeenAt) continue;
    const silent = now.getTime() - r.lastSeenAt.getTime();
    /* Aberta também há 15 min: na hora de abrir, o computador ainda pode estar sendo ligado. */
    if (silent > PRINT_SILENT_MS && silent < PRINT_ABANDONED_MS && openAt(new Date(now.getTime() - PRINT_SILENT_MS))) {
      found.push({ tenantId: r.tenantId, message: "O computador da impressora parou de responder com a loja aberta." });
    }
  }
  return found;
}
