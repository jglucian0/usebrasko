import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { shouldRedirectToWizard } from "@/core/onboarding/wizard";
import type { AdminSession } from "@/infra/auth/session";

import { getOnboardingGateOrNull } from "./status";

/** Cookie que o botão "Ir para o painel agora" grava: o dono dispensou o roteiro por enquanto (12 h). */
export const SKIP_ACTIVATION_COOKIE = "pb_skip_activation";
export const ACTIVATION_PATH = "/admin/ativacao";

/**
 * Leva o dono ao roteiro guiado enquanto a ativação estiver pendente. Estado vem do cache da config (sem Neon a cada
 * página); erro de leitura nunca bloqueia o painel. A cozinha nunca é redirecionada.
 */
export async function redirectToActivationIfPending(session: Pick<AdminSession, "role" | "tenantId">): Promise<void> {
  if (session.role !== "OWNER") return;
  const jar = await cookies();
  if (jar.get(SKIP_ACTIVATION_COOKIE)?.value === "1") return;
  const gate = await getOnboardingGateOrNull(session.tenantId);
  if (gate && shouldRedirectToWizard(session.role, gate.state)) redirect(ACTIVATION_PATH);
}
