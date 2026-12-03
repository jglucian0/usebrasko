/**
 * Loja de uma requisição WEB do fluxo do WhatsApp (Cardápio Rápido, cadastro pós-pagamento): ali não há número que
 * recebeu mensagem, então a loja vem do link assinado. Sem este escopo, `getTenantId()` cairia na loja padrão.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type TenantScope = { tenantId: string; baseUrl?: string };

const storage = new AsyncLocalStorage<TenantScope>();

export function runWithTenantScope<T>(scope: TenantScope, fn: () => Promise<T>): Promise<T> {
  return storage.run(scope, fn);
}

export function getTenantScope(): TenantScope | undefined {
  return storage.getStore();
}
