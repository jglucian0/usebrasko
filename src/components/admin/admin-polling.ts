"use client";

import { useEffect, useRef } from "react";

/** Loja fechada + operador parado por este tempo: o polling dorme (deixa o banco descansar). */
export const IDLE_TIMEOUT_MS = 15 * 60_000;

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/** Estado compartilhado entre os pollers do admin (por aba): última atividade do operador e se a loja está aberta. */
const state = { lastActivity: Date.now(), storeOpen: null as boolean | null };

export function setAdminStoreOpen(isOpen: boolean | null) {
  state.storeOpen = isOpen;
}

export function markAdminActivity(now = Date.now()) {
  state.lastActivity = now;
}

/**
 * Pode consultar o servidor agora? Nunca com a aba oculta. Com a loja aberta segue sempre (a cozinha precisa
 * dos pedidos novos mesmo sem ninguém tocar na tela); com a loja fechada só enquanto houver atividade recente.
 */
export function shouldPoll(visible: boolean, now = Date.now()): boolean {
  if (!visible) return false;
  if (state.storeOpen !== false) return true;
  return now - state.lastActivity < IDLE_TIMEOUT_MS;
}

/** Só para testes. */
export function resetAdminPollingState(now = Date.now()) {
  state.lastActivity = now;
  state.storeOpen = null;
}

/**
 * Polling GET do admin: roda `fn` a cada `intervalMs` só quando `shouldPoll` permite, e consulta de novo
 * assim que a aba volta a ficar visível ou o operador volta a mexer depois de um período parado.
 * Nunca use para Server Actions (POST): só para endpoints de leitura.
 */
export function useAdminPolling(fn: () => void | Promise<void>, intervalMs: number, enabled = true) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!enabled) return;
    let sleeping = false;

    const run = () => void fnRef.current();

    const tick = () => {
      if (shouldPoll(document.visibilityState === "visible")) {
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

    const timer = window.setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", onVisibility);
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, wake, { passive: true });
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, wake);
    };
  }, [intervalMs, enabled]);
}
