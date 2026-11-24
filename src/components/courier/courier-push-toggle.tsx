"use client";

import { Bell, BellOff, BellRing } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { removeCourierPush, saveCourierPush, testCourierPush } from "@/actions/courier";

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
 * Ativar pede a permissão do sistema; desativar remove a inscrição deste aparelho.
 */
export function CourierPushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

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
    if (!supported()) return setState("unsupported");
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
  }, [register]);

  async function enable() {
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await register();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
      const saved = await saveCourierPush(sub.toJSON());
      if (!saved.ok) throw new Error(saved.error);
      setState("on");
    } catch (error) {
      setMessage(`Não foi possível ativar os avisos${error instanceof Error && error.message ? ` (${error.message})` : ""}. Tente de novo.`);
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await testCourierPush();
      setMessage(r.ok ? r.data.message : r.error);
    } catch {
      setMessage("Sem conexão. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/entregador/");
      const sub = (await reg?.pushManager.getSubscription()) ?? null;
      if (sub) {
        await removeCourierPush({ endpoint: sub.endpoint }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking") return null;
  if (state === "unsupported")
    return (
      <p className="flex items-start gap-2 rounded-xl border border-white/15 bg-white/5 p-3 text-xs text-white/70">
        <BellOff className="mt-0.5 h-4 w-4 shrink-0" /> Avisos com o app fechado não funcionam neste navegador. No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra o app instalado.
      </p>
    );
  if (state === "denied")
    return (
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-xs font-semibold text-amber-100">
        <BellOff className="mt-0.5 h-4 w-4 shrink-0" /> As notificações estão bloqueadas. Libere nas configurações do celular (ou do navegador) para receber aviso de entrega nova.
      </p>
    );
  if (state === "on")
    return (
      <div className="space-y-1.5 rounded-xl bg-white/5 px-3 py-2.5 text-xs text-white/70">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold text-emerald-300">
            <BellRing className="h-4 w-4" /> Avisos de entrega ativos
          </span>
          <span className="flex gap-3">
            <button type="button" onClick={sendTest} disabled={busy} className="underline disabled:opacity-50">
              Testar
            </button>
            <button type="button" onClick={disable} disabled={busy} className="underline disabled:opacity-50">
              Desativar
            </button>
          </span>
        </div>
        {message ? <p className="font-semibold text-white/80">{message}</p> : null}
      </div>
    );
  return (
    <div className="space-y-1.5">
      <button type="button" onClick={enable} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-400/10 text-sm font-bold text-amber-100 disabled:opacity-50">
        <Bell className="h-4 w-4" /> Ativar avisos de entrega nova
      </button>
      {message ? <p className="text-xs font-semibold text-red-200">{message}</p> : null}
    </div>
  );
}
