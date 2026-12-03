"use client";

import { useCallback, useMemo, useState } from "react";

/** UUID v4 de uma tentativa de envio (idempotência no servidor). */
export function newAttemptKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * Chave de um pedido a enviar. Reenviar o MESMO conteúdo (duplo toque, rede que caiu) repete a chave e o servidor
 * devolve o pedido já criado. Mudar o conteúdo gera outra; depois de um pedido aceito, chame `renew`.
 */
export function useAttemptKey(content: unknown): { key: string; renew: () => void } {
  const signature = JSON.stringify(content);
  const [round, setRound] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave depende justamente destes dois
  const key = useMemo(() => newAttemptKey(), [signature, round]);
  const renew = useCallback(() => setRound((n) => n + 1), []);
  return { key, renew };
}
