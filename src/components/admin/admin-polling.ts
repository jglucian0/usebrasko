"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/** Loja fechada + operador parado por este tempo: o polling dorme (deixa o banco descansar). */
export const IDLE_TIMEOUT_MS = 15 * 60_000;

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/** Estado compartilhado entre os pollers do admin (por aba): última atividade do operador e se a loja está aberta. */
const state = { lastActivity: Date.now(), storeOpen: null as boolean | null };

const storeOpenListeners = new Set<() => void>();

export function setAdminStoreOpen(isOpen: boolean | null) {
  const changed = state.storeOpen !== isOpen;
  state.storeOpen = isOpen;
  if (changed) storeOpenListeners.forEach((listener) => listener());
}

/** Estado aberto/fechado já consultado pela barra superior (nenhuma consulta nova): null = ainda não sabemos. */
export function useAdminStoreOpen(): boolean | null {
  return useSyncExternalStore(
    (listener) => {
      storeOpenListeners.add(listener);
      return () => storeOpenListeners.delete(listener);
    },
    () => state.storeOpen,
    () => null,
  );
}

export function markAdminActivity(now = Date.now()) {
  state.lastActivity = now;
}

/**
 * Pode consultar o servidor agora? Nunca com a aba oculta. Com a loja aberta segue sempre (a cozinha precisa
 * dos pedidos novos mesmo sem ninguém tocar na tela); com a loja fechada só enquanto houver atividade recente.
 */
export function shouldPoll(visible: boolean, now = Date.now(), allowHidden = false): boolean {
  if (!visible && !allowHidden) return false;
  if (state.storeOpen !== false) return true;
  return now - state.lastActivity < IDLE_TIMEOUT_MS;
}

/** Só para testes. */
export function resetAdminPollingState(now = Date.now()) {
  state.lastActivity = now;
  state.storeOpen = null;
}

/**
 * Relógio do polling. Em segundo plano o navegador atrasa os timers da página (até 1 vez por minuto), e com isso o alerta
 * de pedido novo chegava tarde; o timer de um Worker não sofre esse atraso. Sem Worker, cai no setInterval normal.
 */
function startTicker(intervalMs: number, onTick: () => void, background: boolean): () => void {
  if (background && typeof Worker !== "undefined") {
    try {
      const worker = new Worker("/admin-ticker.js");
      worker.onmessage = () => onTick();
      worker.postMessage(intervalMs);
      return () => worker.terminate();
    } catch {
      /* Worker indisponível: usa o timer da página */
    }
  }
  const timer = window.setInterval(onTick, intervalMs);
  return () => window.clearInterval(timer);
}

/**
 * Polling GET do admin: roda `fn` a cada `intervalMs` só quando `shouldPoll` permite, e consulta de novo
 * assim que a aba volta a ficar visível ou o operador volta a mexer depois de um período parado.
 * Nunca use para Server Actions (POST): só para endpoints de leitura.
 * `background`: continua consultando com a aba oculta/minimizada e sem atraso (para quem precisa do alerta de pedido novo).
 */
export function useAdminPolling(
  fn: () => void | Promise<void>,
  intervalMs: number,
  enabled = true,
  options: { background?: boolean } = {},
) {
  const background = options.background ?? false;
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!enabled) return;
    let sleeping = false;

    const run = () => void fnRef.current();

    const tick = () => {
      if (shouldPoll(document.visibilityState === "visible", Date.now(), background)) {
        sleeping = false;
        run();
      } else {
        sleeping = true;
      }
    };

    const wake = () => {
      markAdminActivity();
      if (sleeping && document.visibilityState === "visible") {
        sleeping = false;
        run();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };

    const stopTicker = startTicker(intervalMs, tick, background);
    document.addEventListener("visibilitychange", onVisibility);
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, wake, { passive: true });
    return () => {
      stopTicker();
      document.removeEventListener("visibilitychange", onVisibility);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, wake);
    };
  }, [intervalMs, enabled, background]);
}
