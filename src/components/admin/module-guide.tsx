import { guideFor } from "@/core/onboarding/guides";
import type { ModuleKey } from "@/core/store/modules";
import { getOnboardingGateOrNull } from "@/infra/onboarding/status";
import { getModulesOrAll } from "@/lib/cache/store-cache";

import { ModuleGuideCard } from "./module-guide-card";

/**
 * Guia da assistente para o topo da tela de um módulo. Só lê o cache da config (tag `store-config`), nunca o Neon
 * direto; sem módulo ligado, com guia dispensado ou com erro de leitura, não renderiza nada.
 */
export async function ModuleGuide({ module, tenantId }: { module: ModuleKey; tenantId: string }) {
  const [modules, gate] = await Promise.all([getModulesOrAll(tenantId), getOnboardingGateOrNull(tenantId)]);
  if (!gate) return null;
  const guide = guideFor(module, modules, gate.state);
  return guide ? <ModuleGuideCard guide={guide} assistant={gate.assistant} /> : null;
}
