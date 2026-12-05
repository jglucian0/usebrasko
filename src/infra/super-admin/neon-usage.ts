/** Horas de computação do projeto no Neon (API oficial), guardadas por 6 h. Sem credencial ou com falha, não quebra a página. */
import { unstable_cache } from "next/cache";
import { z } from "zod";

import type { NeonUsage } from "@/core/super-admin/usage";

const CACHE_SECONDS = 21_600;

const responseSchema = z.object({ project: z.object({ compute_time_seconds: z.number().nonnegative(), consumption_period_start: z.string().optional() }) });

/** Lança em qualquer falha, para a falha nunca ficar no cache. */
export async function fetchNeonProject(projectId: string, apiKey: string, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Neon respondeu ${response.status}.`);
  const { project } = responseSchema.parse(await response.json());
  return { computeSeconds: project.compute_time_seconds, periodStart: project.consumption_period_start ?? null };
}

export async function loadNeonUsage(): Promise<NeonUsage> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  const projectId = process.env.NEON_PROJECT_ID?.trim();
  if (!apiKey || !projectId) return { ok: false, reason: "NOT_CONFIGURED" };
  try {
    /* A chave fica fora da chave do cache. */
    const cached = unstable_cache(() => fetchNeonProject(projectId, apiKey), ["neon-usage", projectId], { revalidate: CACHE_SECONDS });
    return { ok: true, ...(await cached()) };
  } catch (error) {
    console.error("[usage] consumo do Neon indisponível:", error instanceof Error ? error.message.slice(0, 120) : "erro");
    return { ok: false, reason: "UNAVAILABLE" };
  }
}
