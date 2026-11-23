"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * "Este computador imprime as comandas sozinho": a escolha é POR APARELHO (a impressora está ligada a um computador),
 * por isso fica no navegador e não no banco. Assim o celular do dono, com o painel aberto, nunca imprime nada.
 */
const KEY = "pb:print-device";
const EVENT = "pb:print-device-change";

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("storage", listener);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(EVENT, listener);
  };
}

export function usePrintDevice(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, read, () => false);
  const setEnabled = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      /* armazenamento indisponível: não liga */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [enabled, setEnabled];
}
