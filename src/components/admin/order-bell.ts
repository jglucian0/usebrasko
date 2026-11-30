/**
 * Alerta de pedido novo do painel: a sineta (Web Audio), o aviso do navegador e o título piscando.
 * O navegador só libera áudio depois de um gesto do operador e pode suspendê-lo de novo; por isso `ring()` sempre
 * tenta retomar o áudio antes de tocar e informa quando não conseguiu (o painel então pede um toque).
 */

const PARTIALS: { ratio: number; level: number; decay: number }[] = [
  { ratio: 1, level: 0.4, decay: 1.1 },
  { ratio: 2.4, level: 0.22, decay: 0.7 },
  { ratio: 4.1, level: 0.12, decay: 0.4 },
  { ratio: 6.3, level: 0.06, decay: 0.22 },
];
const STRIKES = 3;
const FUNDAMENTAL_HZ = 2300;
/** Intervalo entre as batidas: mais curto que antes (0,42 s) para o alerta soar logo e não se arrastar. */
export const STRIKE_GAP_S = 0.28;
/** Quase imediato: só o tempo de o áudio agendar a 1ª batida. */
const START_DELAY_S = 0.02;

export type Bell = {
  /** Cria/retoma o áudio. Chame num gesto do operador (clique, toque, tecla). Retorna se está tocando. */
  unlock(): Promise<boolean>;
  /** Toca a sineta. false = o navegador está bloqueando o áudio (precisa de um toque do operador). */
  ring(): Promise<boolean>;
  isRunning(): boolean;
  /** Avisa quando o áudio passa a rodar/bloquear. Devolve a função que cancela. */
  onChange(listener: (running: boolean) => void): () => void;
  dispose(): void;
};

export function createBell(): Bell {
  let ctx: AudioContext | null = null;
  const listeners = new Set<(running: boolean) => void>();
  const emit = () => {
    const running = ctx?.state === "running";
    listeners.forEach((l) => l(running));
  };

  function ensure(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    ctx.onstatechange = emit;
    return ctx;
  }

  async function resume(c: AudioContext): Promise<boolean> {
    if (c.state !== "running") {
      try {
        await c.resume();
      } catch {
        /* bloqueado: segue o estado abaixo */
      }
    }
    return c.state === "running";
  }

  function strike(c: AudioContext, start: number) {
    for (const { ratio, level, decay } of PARTIALS) {
      const oscillator = c.createOscillator();
      const gain = c.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = FUNDAMENTAL_HZ * ratio;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(level, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      oscillator.connect(gain);
      gain.connect(c.destination);
      oscillator.start(start);
      oscillator.stop(start + decay + 0.05);
    }
  }

  return {
    async unlock() {
      const c = ensure();
      if (!c) return false;
      const ok = await resume(c);
      emit();
      return ok;
    },
    async ring() {
      const c = ensure();
      if (!c) return false;
      // Retoma ANTES de agendar: com o áudio suspenso o relógio do áudio está parado e as batidas sairiam atrasadas.
      if (!(await resume(c))) {
        emit();
        return false;
      }
      for (let i = 0; i < STRIKES; i++) strike(c, c.currentTime + START_DELAY_S + i * STRIKE_GAP_S);
      return true;
    },
    isRunning: () => ctx?.state === "running",
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}

/** Pede permissão para avisar com a aba em segundo plano. Chame num gesto do operador. */
export async function ensureNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Aviso do navegador de pedido novo (só com permissão). Clicar traz o painel para frente. */
export function notifyNewOrders(count: number, icon = "/logo_passaporteburguer_nav.min.webp"): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const note = new Notification(count > 1 ? `${count} pedidos novos!` : "Pedido novo!", {
      body: "Abra o painel para aceitar.",
      tag: "new-order",
      icon,
    });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  } catch {
    /* alguns navegadores móveis só aceitam via service worker */
  }
}

/** Pisca o título da aba até `stop()`. Devolve o `stop` (que restaura o título original). */
export function startTitleFlash(text: string): () => void {
  const original = document.title;
  let on = false;
  const timer = window.setInterval(() => {
    on = !on;
    document.title = on ? text : original;
  }, 1000);
  return () => {
    window.clearInterval(timer);
    document.title = original;
  };
}
