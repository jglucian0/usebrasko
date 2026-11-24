"use client";

import { useCallback, useEffect, useState } from "react";

import { saveCourierPush } from "@/actions/courier";

type PushState = "checking" | "unsupported" | "denied" | "off" | "on";

function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/**
 * Avisos de entrega nova com o app fechado (Web Push). No iPhone só funciona com o app instalado na tela inicial.
 * Sem banner: o app chama `enable()` no toque de ficar ONLINE (precisa de um gesto do usuário para a permissão do sistema).
 * Quem já autorizou tem o service worker e a inscrição renovados sozinhos ao abrir o app.
 */
export function useCourierPush(publicKey: string | null) {
  const [state, setState] = useState<PushState>("checking");

  /**
   * Registra o service worker e espera ele ficar ativo. Não usa navigator.serviceWorker.ready: a página é /entregador
   * (sem barra) e o escopo do worker é /entregador/, então o "ready" nunca resolveria.
   */
  const register = useCallback(async (): Promise<ServiceWorkerRegistration> => {
    const reg = await navigator.serviceWorker.register("/entregador/sw.js", { scope: "/entregador/" });
    if (reg.active) return reg;
    const worker = reg.installing ?? reg.waiting;
    if (!worker) return reg;
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("timeout")), 10_000);
      const check = () => {
        if (worker.state === "activated") {
          window.clearTimeout(timer);
          resolve();
        } else if (worker.state === "redundant") {
          window.clearTimeout(timer);
          reject(new Error("sw redundant"));
        }
      };
      worker.addEventListener("statechange", check);
      check();
    });
    return reg;
  }, []);

  useEffect(() => {
    if (!publicKey || !supported()) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    if (Notification.permission !== "granted") return setState("off");
    // Já autorizado: garante o service worker e reenvia a inscrição (cobre troca de entregador no mesmo aparelho).
    register()
      .then((reg) => reg.pushManager.getSubscription())
      .then(async (sub) => {
        if (!sub) return setState("off");
        await saveCourierPush(sub.toJSON()).catch(() => undefined);
        setState("on");
      })
      .catch(() => setState("off"));
  }, [publicKey, register]);

  /** Pede a permissão e inscreve este aparelho. Chame direto de um toque. Só age quando ainda está "off". */
  const enable = useCallback(async () => {
    if (!publicKey || state !== "off") return;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = await register();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
      const saved = await saveCourierPush(sub.toJSON());
      if (saved.ok) setState("on");
    } catch {
      /* sem aviso com o app fechado; o app segue funcionando com a tela aberta */
    }
  }, [publicKey, register, state]);

  return { state, enable };
}
