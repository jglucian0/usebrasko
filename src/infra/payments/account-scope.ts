import { AsyncLocalStorage } from "node:async_hooks";

/** Conta Asaas usada numa chamada: a da loja (conectada em Configurações) ou, só para a loja original, a do ambiente. */
export type AsaasAccount = { baseUrl: string; apiKey: string };

/** Conta da loja da operação em andamento. Isolada por requisição/tarefa (AsyncLocalStorage), nunca global. */
const accountStore = new AsyncLocalStorage<AsaasAccount>();

/** Executa `fn` com todas as chamadas ao Asaas indo para a conta informada. */
export function runWithAsaasAccount<T>(account: AsaasAccount, fn: () => Promise<T>): Promise<T> {
  return accountStore.run(account, fn);
}

export function getAsaasAccountScope(): AsaasAccount | undefined {
  return accountStore.getStore();
}

/** Há uma conta de loja ativa neste contexto? */
export function hasAsaasAccountScope(): boolean {
  return accountStore.getStore() !== undefined;
}

/** A loja não tem conta de pagamento utilizável (não conectou, ou a conexão ficou incompleta). */
export class AsaasNotConfiguredError extends Error {
  readonly userMessage: string;
  constructor(userMessage = "O pagamento online ainda não está ativado nesta loja.") {
    super("Asaas não configurado para a loja");
    this.name = "AsaasNotConfiguredError";
    this.userMessage = userMessage;
  }
}
