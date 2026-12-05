/**
 * Registro leve do consumo das APIs externas: um UPSERT que soma no contador do mês. Medir nunca atrapalha quem
 * chamou: a gravação roda depois da resposta (`after`) e falha só vai para o log.
 */
import { sql } from "drizzle-orm";
import { after } from "next/server";

import { geminiCost, usageMonth, type GeminiUsageMetadata, type UsageProvider } from "@/core/super-admin/usage";

export type UsageIncrement = { provider: UsageProvider; quantity?: number; inputTokens?: number; outputTokens?: number; costMicroUsd?: number; paidCostMicroUsd?: number };

/* Importados na hora (quem só envia mensagem, e os testes sem banco, não dependem da conexão), uma vez só. */
let loading: Promise<[typeof import("@/infra/db"), typeof import("@/infra/db/schema")]> | null = null;
function database() {
  loading ??= Promise.all([import("@/infra/db"), import("@/infra/db/schema")]).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

export async function recordUsage(increment: UsageIncrement, now: Date = new Date()): Promise<void> {
  try {
    const [{ db }, { apiUsageMonthly: table }] = await database();
    const values = { quantity: increment.quantity ?? 1, inputTokens: increment.inputTokens ?? 0, outputTokens: increment.outputTokens ?? 0, costMicroUsd: increment.costMicroUsd ?? 0, paidCostMicroUsd: increment.paidCostMicroUsd ?? 0 };
    await db
      .insert(table)
      .values({ month: usageMonth(now), provider: increment.provider, ...values, updatedAt: now })
      .onConflictDoUpdate({
        target: [table.month, table.provider],
        set: {
          quantity: sql`${table.quantity} + ${values.quantity}`,
          inputTokens: sql`${table.inputTokens} + ${values.inputTokens}`,
          outputTokens: sql`${table.outputTokens} + ${values.outputTokens}`,
          costMicroUsd: sql`${table.costMicroUsd} + ${values.costMicroUsd}`,
          paidCostMicroUsd: sql`${table.paidCostMicroUsd} + ${values.paidCostMicroUsd}`,
          updatedAt: now,
        },
      });
  } catch (error) {
    console.error("[usage] consumo não registrado:", increment.provider, error instanceof Error ? error.name : "erro");
  }
}

/** Dispara o registro sem esperar. Sem banco configurado (testes, scripts soltos) não faz nada. */
export function trackUsage(increment: UsageIncrement): void {
  if (!process.env.DATABASE_URL) return;
  try {
    after(() => recordUsage(increment));
  } catch {
    void recordUsage(increment); // fora de uma requisição (script): não há "depois da resposta"
  }
}

/** Uma resposta do Gemini: tokens e custo a preço de tabela; `paid` marca a chave que gera fatura. */
export function trackGeminiUsage(model: string, usage: GeminiUsageMetadata | undefined, paid: boolean): void {
  if (!usage) return;
  const cost = geminiCost(model, usage, new Date());
  trackUsage({ provider: "gemini", ...cost, paidCostMicroUsd: paid ? cost.costMicroUsd : 0 });
}
