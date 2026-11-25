import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";

import { failure, type ActionResult } from "./result";

/** Executa a ação só para o dono (OWNER) com sessão ativa. */
export async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}
