import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";

import { db } from "@/infra/db";
import { tenantPaymentCredentials } from "@/infra/db/schema";
import { noteWebhookRefusal } from "@/infra/super-admin/webhook-refusal";

import { sha256Hex, tokenMatches } from "./webhook-auth";

const KEY_FORMAT = /^[A-Za-z0-9_-]{20,64}$/;
/** Hash de um token que ninguém conhece: mantém o custo da comparação quando a chave da URL não existe. */
const DUMMY_HASH = sha256Hex("sem-loja");

/**
 * Autoriza o webhook de UMA loja: a chave na URL identifica a loja e o cabeçalho `asaas-access-token` precisa bater
 * com o hash guardado (tempo constante). Devolve o tenant, e só ele poderá ser tocado pelo evento.
 */
export async function authorizeTenantWebhook(request: NextRequest): Promise<{ tenantId: string } | null> {
  const key = new URL(request.url).pathname.split("/").filter(Boolean).pop() ?? "";
  const received = request.headers.get("asaas-access-token");
  if (!KEY_FORMAT.test(key)) return null;

  const [row] = await db
    .select({ tenantId: tenantPaymentCredentials.tenantId, hash: tenantPaymentCredentials.webhookTokenHash })
    .from(tenantPaymentCredentials)
    .where(eq(tenantPaymentCredentials.webhookKey, key))
    .limit(1);

  const matches = tokenMatches(received ? sha256Hex(received) : null, row?.hash ?? DUMMY_HASH);
  /* Chave de uma loja que existe com token errado: é a conta dela falhando, o operador precisa saber. */
  if (row && !matches) await noteWebhookRefusal("asaas", row.tenantId);
  return row && matches ? { tenantId: row.tenantId } : null;
}
