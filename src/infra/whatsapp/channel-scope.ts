import { AsyncLocalStorage } from "node:async_hooks";

/** Credenciais usadas numa chamada à Cloud API. `tenantId` (quando conhecido) também faz o bot enxergar a loja certa. */
export type WhatsAppCredentials = {
  phoneNumberId: string;
  accessToken: string;
  tenantId?: string;
  /** Endereço público da loja para os links enviados (ausente = o do ambiente, da loja de marca própria). */
  baseUrl?: string;
};

/** Número da operação em andamento. Isolado por requisição/tarefa (AsyncLocalStorage), nunca global. */
const store = new AsyncLocalStorage<WhatsAppCredentials>();

export function runWithWhatsAppChannel<T>(credentials: WhatsAppCredentials, fn: () => Promise<T>): Promise<T> {
  return store.run(credentials, fn);
}

export function getWhatsAppChannelScope(): WhatsAppCredentials | undefined {
  return store.getStore();
}

/** A loja não tem número de WhatsApp utilizável: nada é enviado por ela. */
export class WhatsAppNotConfiguredError extends Error {
  constructor() {
    super("WhatsApp não configurado para a loja");
    this.name = "WhatsAppNotConfiguredError";
  }
}
