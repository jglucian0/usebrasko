/**
 * Páginas abertas por um link (Cardápio Rápido, pagamento, carrinho, cadastro) precisam estar no endereço da loja
 * do link: marca, cardápio, cookies e APIs saem do endereço. Link antigo apontando para o painel (ou outro endereço) é
 * levado ao certo, preservando os parâmetros.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { tenantBaseUrl } from "@/infra/whatsapp/channel";

import { getTenantRef } from "./resolve";

type Query = Record<string, string | string[] | undefined>;

/** Para onde levar a visita; nulo = já está no lugar certo (ou não há endereço para onde ir). */
export function storeRedirectTarget(input: { baseUrl: string | undefined; currentHost: string | null; path: string; query?: Query }): string | null {
  if (!input.baseUrl) return null;
  const url = new URL(input.path, input.baseUrl);
  const current = (input.currentHost ?? "").split(":")[0].toLowerCase();
  if (url.hostname.toLowerCase() === current) return null;
  for (const [key, value] of Object.entries(input.query ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) url.searchParams.append(key, item);
  }
  return url.toString();
}

export async function redirectToStoreHost(tenantId: string | null, path: string, query?: Query): Promise<void> {
  if (!tenantId) return;
  let target: string | null = null;
  try {
    const here = await getTenantRef();
    if (here?.id === tenantId) return;
    const h = await headers();
    target = storeRedirectTarget({ baseUrl: await tenantBaseUrl(tenantId), currentHost: h.get("x-tenant-host"), path, query });
  } catch (error) {
    console.warn("[link] não foi possível conferir o endereço da loja:", error instanceof Error ? error.message : "erro");
  }
  /* Fora do try: o redirect do Next funciona lançando uma exceção. */
  if (target) redirect(target);
}
