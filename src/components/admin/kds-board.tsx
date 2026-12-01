"use client";

import { Bell, BellOff, Bike, Clock, Flame, Headset, History, Inbox, Plus, Printer, Rows3, Search, WifiOff, Zap, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { advanceOrder, claimOrderPrint } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { summarizeColumn, tabLabel } from "@/core/orders/kds-summary";
import { preparingStage } from "@/core/store/niche";
import { getNextStatus } from "@/core/orders/state-machine";
import type { OrderStatus } from "@/core/schemas/common";
import { DEFAULT_PRINT_SETTINGS, printReasonFor, type PrintSettings } from "@/core/store/print-settings";
import { cn, formatCents } from "@/lib/utils";
import type { CatalogCategoryWithStatus } from "@/infra/db/queries";
import type { AdminOrderView } from "@/infra/db/admin-orders";

import { useAdminPolling } from "./admin-polling";
import { createBell, ensureNotificationPermission, notifyNewOrders, startTitleFlash, type Bell as OrderBell } from "./order-bell";
import { usePanelBrand } from "./panel-brand-context";
import { TableCallsBanner } from "./kds-table-calls";
import type { TableCall } from "@/infra/tables/tables";
import { OrderTimelineDialog, SaiposAdjustBanner } from "./financial-alerts";
import { CashRegisterDialog } from "./cash-register-dialog";
import { HistoryDrawer, matchesOrderQuery } from "./history-drawer";
import { ManualOrderDialog } from "./manual-order-dialog";
import { KdsOrderCard } from "./kds-order-card";
import { AutoTicketPrinter, type PrintJob } from "./auto-ticket-printer";
import { OrderTicketDialog } from "./order-ticket";
import { usePrintDevice } from "./use-print-device";
import { Toast, type ToastState } from "./toast";
import { WhatsAppChatsDrawer } from "./whatsapp-chats-drawer";
import { actionErrorMessage } from "./use-run-action";

/** Com o alerta de som ligado a conferência é a cada 3 s (leve: só um contador); sem ele, 8 s. */
const FAST_POLL_MS = 3_000;
const POLL_INTERVAL_MS = 8_000;
/** Mesmo sem mudança no contador, a lista completa é recarregada a cada tanto (rede de segurança). */
const FULL_REFRESH_MS = 30_000;
const SOUND_PREF_KEY = "pb:kds-sound";
const CLOCK_INTERVAL_MS = 15_000;
const AUTO_ACCEPT_KEY = "kds:auto-accept";

type Column = {
  id: "awaiting" | "new" | "preparing" | "dispatch";
  title: string;
  /** Rótulo curto da aba no celular. */
  shortTitle: string;
  statuses: OrderStatus[];
  /** Coluna extra exibida só quando há pedidos (PIX aguardando pagamento). */
  onlyWhenFilled?: boolean;
  /** Borda superior colorida do cabeçalho e cor do contador. */
  accent: string;
  badge: string;
  /** Estado vazio da coluna. */
  icon: LucideIcon;
  emptyText: string;
};

type TypeFilter = "ALL" | "DELIVERY" | "PICKUP" | "DINE_IN";
const FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "DELIVERY", label: "Entrega" },
  { value: "PICKUP", label: "Retirada" },
  { value: "DINE_IN", label: "Mesa" },
];

const COLUMNS: Column[] = [
  { id: "awaiting", title: "Aguardando pagamento", shortTitle: "Pagamento", statuses: ["AWAITING_PAYMENT"], onlyWhenFilled: true, accent: "border-t-slate-400", badge: "bg-slate-200 text-slate-800", icon: Clock, emptyText: "Nenhum pagamento pendente" },
  { id: "new", title: "Novos", shortTitle: "Novos", statuses: ["RECEIVED"], accent: "border-t-sky-500", badge: "bg-sky-100 text-sky-800", icon: Inbox, emptyText: "Aguardando novos pedidos" },
  { id: "preparing", title: "Na Chapa", shortTitle: "Na Chapa", statuses: ["PREPARING"], accent: "border-t-amber-500", badge: "bg-amber-100 text-amber-800", icon: Flame, emptyText: "Nada na chapa agora" },
  { id: "dispatch", title: "Em Rota / Pronto", shortTitle: "Em Rota", statuses: ["OUT_FOR_DELIVERY", "READY_FOR_PICKUP"], accent: "border-t-violet-500", badge: "bg-violet-100 text-violet-800", icon: Bike, emptyText: "Nenhum pedido em rota, pronto ou p/ servir" },
];

type OrdersResponse = { orders: AdminOrderView[]; serverTime: string; humanHandoffs?: number; tableCalls?: TableCall[] };

export function KdsBoard({
  initialOrders,
  initialNow,
  storeName,
  storePhone = null,
  etaMinutes = 40,
  menu,
  headerExtra,
  canReconcile = false,
  cashRegisterOpen,
  printSettings = DEFAULT_PRINT_SETTINGS,
  printAgentOnline = false,
  niche,
}: {
  /** Estado do caixa ao carregar a página (só o proprietário o vê). Indefinido = sem botão "Caixa". */
  cashRegisterOpen?: boolean;
  /** Nicho da loja: nomeia a etapa de preparo (Na Chapa / No Forno / Em Preparo). */
  niche?: string;
  storePhone?: string | null;
  /** Tempo médio configurado da loja (min), usado na previsão impressa na comanda. */
  etaMinutes?: number;
  initialOrders: AdminOrderView[];
  /** Instante do servidor (ms) — evita divergência de hidratação nos cronômetros. */
  initialNow: number;
  storeName: string;
  menu: CatalogCategoryWithStatus[];
  headerExtra?: ReactNode;
  /** Proprietário (OWNER) pode confirmar o ajuste no Saipos. */
  canReconcile?: boolean;
  /** Regra de impressão automática de comandas (a chave "este computador imprime" é por aparelho). */
  printSettings?: PrintSettings;
  /** O agente de impressão da loja está online: ele imprime, então o navegador não imprime (não duplica). */
  printAgentOnline?: boolean;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [now, setNow] = useState(initialNow);
  const [online, setOnline] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [autoAccept, setAutoAccept] = useState(false);
  const [filter, setFilter] = useState<TypeFilter>("ALL");
  const [mobileTab, setMobileTab] = useState<Column["id"]>("new");
  const [query, setQuery] = useState("");
  const [detailed, setDetailed] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  /** Conversas do WhatsApp que o bot não consegue atender (pausado/escalado): precisam de uma pessoa. */
  const [handoffs, setHandoffs] = useState(0);
  const handoffsRef = useRef(0);
  /** Mesas (QR) que chamaram o garçom ou pediram a conta. */
  const [tableCalls, setTableCalls] = useState<TableCall[]>([]);
  const callsRef = useRef<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [printing, setPrinting] = useState<AdminOrderView | null>(null);
  const [timelineOrder, setTimelineOrder] = useState<AdminOrderView | null>(null);

  /* Impressão automática: fila de comandas deste computador (uma por vez) e pedidos já tentados nesta sessão. */
  const [printDevice, setPrintDevice] = usePrintDevice();
  const [printQueue, setPrintQueue] = useState<PrintJob[]>([]);
  const printAttemptedRef = useRef(new Set<string>());
  const autoPrintOn = printDevice && printSettings.mode !== "OFF" && !printAgentOnline;

  const [dragged, setDragged] = useState<AdminOrderView | null>(null);
  const [overColumn, setOverColumn] = useState<Column["id"] | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const movesRef = useRef(new Map<string, OrderStatus>());

  const soundOnRef = useRef(false);
  const bellRef = useRef<OrderBell | null>(null);
  /** O operador quer o som, mas o navegador está bloqueando o áudio (aba recarregada ou suspensa): pede um toque. */
  const [audioBlocked, setAudioBlocked] = useState(false);
  const lastSigRef = useRef<string | null>(null);
  const panelBrand = usePanelBrand();
  const lastFullRef = useRef(0);
  const stopFlashRef = useRef<(() => void) | null>(null);
  /** Todo pedido já visto: só o que NÃO está aqui e chega como "Novo" dispara o alerta. */
  const seenRef = useRef(new Set(initialOrders.map((o) => o.id)));
  const autoAcceptedRef = useRef(new Set<string>());
  const autoAcceptRef = useRef(false);

  /** Sineta + aviso do navegador + título piscando (os dois últimos só com a aba em segundo plano). */
  const alertNewOrders = useCallback((count: number) => {
    void bellRef.current?.ring().then((ok) => {
      if (!ok) setAudioBlocked(true);
    });
    if (document.visibilityState === "hidden") {
      notifyNewOrders(count, panelBrand.own ? undefined : "/brasko/app-192.png");
      stopFlashRef.current?.();
      stopFlashRef.current = startTitleFlash(count > 1 ? `🔔 ${count} pedidos novos!` : "🔔 Pedido novo!");
    }
  }, [panelBrand.own]);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/orders/poll", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        window.location.href = "/admin/login";
        return;
      }
      if (!response.ok) throw new Error("orders failed");

      const data = (await response.json()) as OrdersResponse;
      setOnline(true);
      // Movimentos otimistas ainda em voo não podem ser desfeitos por um polling antigo.
      setOrders(
        data.orders.map((o) => {
          const pending = movesRef.current.get(o.id);
          return pending ? { ...o, status: pending } : o;
        }),
      );
      setNow(new Date(data.serverTime).getTime());

      const fresh = data.orders.filter((o) => o.status === "RECEIVED" && !seenRef.current.has(o.id));
      for (const order of data.orders) seenRef.current.add(order.id);
      if (fresh.length > 0 && soundOnRef.current) alertNewOrders(fresh.length);

      // Aviso de atendimento humano pendente (bot escalou): contador no botão e o mesmo sininho quando aumenta.
      const humanHandoffs = data.humanHandoffs ?? 0;
      if (humanHandoffs > handoffsRef.current && soundOnRef.current) alertNewOrders(1);
      const calls = data.tableCalls ?? [];
      const keys = new Set(calls.map((c) => `${c.tableId}:${c.at}`));
      if (calls.some((c) => !callsRef.current.has(`${c.tableId}:${c.at}`)) && soundOnRef.current) alertNewOrders(1);
      callsRef.current = keys;
      setTableCalls(calls);
      handoffsRef.current = humanHandoffs;
      setHandoffs(humanHandoffs);
    } catch {
      setOnline(false);
    }
  }, [alertNewOrders]);

  /*
   * Confere o contador leve (/ping) e só baixa a lista completa quando algo mudou: o pedido novo aparece (e a sineta toca)
   * em poucos segundos sem pesar no banco. Com o som ligado segue com a aba em segundo plano, sem o atraso dos timers.
   */
  const check = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/orders/ping", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        window.location.href = "/admin/login";
        return;
      }
      if (!response.ok) throw new Error("ping failed");
      const ping = (await response.json()) as { total?: number; newOrders?: number; lastUpdatedAt?: string | null; humanHandoffs?: number; tableCalls?: string };
      const signature = `${ping.total}|${ping.newOrders}|${ping.lastUpdatedAt}|${ping.humanHandoffs}|${ping.tableCalls ?? ""}`;
      const stale = Date.now() - lastFullRef.current > FULL_REFRESH_MS;
      if (signature !== lastSigRef.current || stale) {
        lastSigRef.current = signature;
        lastFullRef.current = Date.now();
        await refresh();
      } else {
        setOnline(true);
      }
    } catch {
      setOnline(false);
    }
  }, [refresh]);

  /* Quem imprime também precisa seguir consultando com a aba em segundo plano (a comanda não pode esperar a aba voltar). */
  useAdminPolling(check, soundOn || autoPrintOn ? FAST_POLL_MS : POLL_INTERVAL_MS, true, { background: soundOn || autoPrintOn });

  /* Voltou para a aba: o título para de piscar. */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        stopFlashRef.current?.();
        stopFlashRef.current = null;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  /* Mantém a tela acesa (tablet/TV da cozinha) enquanto o som está ligado e a aba visível. */
  useEffect(() => {
    if (!soundOn || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen");
      } catch {
        /* sem permissão/bateria fraca: segue sem */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [soundOn]);

  /* Preferência de som por dispositivo: depois de recarregar a página o navegador volta a bloquear o áudio, então o
     primeiro toque/tecla em qualquer lugar da tela o libera (e enquanto isso o botão avisa). */
  useEffect(() => {
    const bell = createBell();
    bellRef.current = bell;
    const stopListening = bell.onChange((running) => setAudioBlocked(soundOnRef.current && !running));
    let wanted = false;
    try {
      wanted = window.localStorage.getItem(SOUND_PREF_KEY) === "1";
    } catch {
      /* armazenamento indisponível */
    }
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    const removeGestureListeners = () => events.forEach((name) => window.removeEventListener(name, unlock));
    function unlock() {
      void bell.unlock().then((ok) => {
        setAudioBlocked(soundOnRef.current && !ok);
        if (ok) removeGestureListeners();
      });
    }
    if (wanted) {
      soundOnRef.current = true;
      setSoundOn(true);
      setAudioBlocked(true);
      events.forEach((name) => window.addEventListener(name, unlock, { passive: true }));
    }
    return () => {
      removeGestureListeners();
      stopListening();
      bell.dispose();
      bellRef.current = null;
    };
  }, []);

  /* Relógio dos cronômetros (só estado local, sem rede). */
  useEffect(() => {
    const clockTimer = window.setInterval(() => setNow(Date.now()), CLOCK_INTERVAL_MS);
    return () => window.clearInterval(clockTimer);
  }, []);

  /*
   * Impressão automática: a cada atualização, o pedido que a regra manda imprimir é REIVINDICADO no servidor (só um
   * computador ganha, então duas telas abertas nunca imprimem a mesma comanda) e entra na fila deste computador.
   * O horário entra na dependência para a espera pelo Saipos (contingência) vencer sem precisar de pedido novo.
   */
  useEffect(() => {
    if (!autoPrintOn) return;
    for (const order of orders) {
      if (printAttemptedRef.current.has(order.id)) continue;
      const reason = printReasonFor(order, printSettings, now);
      if (!reason) continue;
      printAttemptedRef.current.add(order.id);
      void claimOrderPrint({ orderId: order.id, reason })
        .then((result) => {
          if (!result.ok) {
            printAttemptedRef.current.delete(order.id); // tenta de novo no próximo ciclo
            return;
          }
          if (!result.data.claimed) return; // outro computador já imprimiu
          setPrintQueue((queue) => [
            ...queue,
            { key: `${order.id}-${Date.now()}`, order, reason, copies: printSettings.copies, width: printSettings.paperWidth },
          ]);
          setToast({
            kind: "success",
            message: reason === "ALL" ? `Imprimindo comanda #${order.orderNumber}` : `Imprimindo comanda #${order.orderNumber} (contingência do Saipos)`,
          });
        })
        .catch(() => printAttemptedRef.current.delete(order.id));
    }
  }, [orders, now, autoPrintOn, printSettings]);

  /* Preferência de aceite automático por dispositivo. */
  useEffect(() => {
    try {
      if (window.localStorage.getItem(AUTO_ACCEPT_KEY) === "1") {
        autoAcceptRef.current = true;
        setAutoAccept(true);
      }
    } catch {
      /* armazenamento indisponível */
    }
  }, []);

  /* Aceite automático: move cada pedido "Novo" para "Na Chapa" uma única vez. */
  useEffect(() => {
    if (!autoAccept) return;
    const pending = orders.filter((o) => o.status === "RECEIVED" && !autoAcceptedRef.current.has(o.id));
    if (pending.length === 0) return;

    for (const order of pending) autoAcceptedRef.current.add(order.id);
    void Promise.allSettled(pending.map((o) => advanceOrder({ orderId: o.id }))).then(() => refresh());
  }, [autoAccept, orders, refresh]);

  function setSoundPref(on: boolean) {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, on ? "1" : "0");
    } catch {
      /* ignora */
    }
  }

  async function toggleSound() {
    // Bloqueado (som querido mas o navegador travou o áudio): o clique só destrava, não desliga.
    if (soundOn && audioBlocked) {
      const ok = (await bellRef.current?.unlock()) ?? false;
      setAudioBlocked(!ok);
      if (ok) void bellRef.current?.ring();
      return;
    }
    if (soundOn) {
      soundOnRef.current = false;
      setSoundOn(false);
      setAudioBlocked(false);
      setSoundPref(false);
      return;
    }
    // O navegador só libera áudio após um gesto do usuário: o áudio é destravado neste clique.
    soundOnRef.current = true;
    setSoundOn(true);
    setSoundPref(true);
    const ok = (await bellRef.current?.unlock()) ?? false;
    setAudioBlocked(!ok);
    if (ok) void bellRef.current?.ring(); // confirma que o som está funcionando
    void ensureNotificationPermission(); // permite avisar com a aba em segundo plano
  }

  function toggleAutoAccept(checked: boolean) {
    autoAcceptRef.current = checked;
    setAutoAccept(checked);
    try {
      window.localStorage.setItem(AUTO_ACCEPT_KEY, checked ? "1" : "0");
    } catch {
      /* ignora */
    }
  }

  /** Única coluna válida para o card arrastado: a que contém o próximo status do fluxo. */
  const validColumnId = dragged
    ? (() => {
        const next = getNextStatus(dragged.status, dragged.deliveryType);
        return next ? (COLUMNS.find((c) => c.statuses.includes(next))?.id ?? null) : null;
      })()
    : null;

  function endDrag() {
    setDragged(null);
    setOverColumn(null);
  }

  async function dropOn(column: Column) {
    const order = dragged;
    endDrag();
    if (!order || column.id !== validColumnId) return;
    const next = getNextStatus(order.status, order.deliveryType);
    if (!next) return;

    const previous = order.status;
    movesRef.current.set(order.id, next);
    setOrders((current) => current.map((o) => (o.id === order.id ? { ...o, status: next } : o)));

    try {
      const result = await advanceOrder({ orderId: order.id, toStatus: next });
      if (!result.ok) throw new Error(actionErrorMessage(result));
      movesRef.current.delete(order.id);
      void refresh();
    } catch (error) {
      movesRef.current.delete(order.id);
      setOrders((current) => current.map((o) => (o.id === order.id ? { ...o, status: previous } : o)));
      setToast({
        kind: "error",
        message: error instanceof Error && error.message ? error.message : "Não foi possível mover o pedido.",
      });
    }
  }

  const history = orders.filter((o) => o.status === "DELIVERED" || o.status === "CANCELED");

  const stage = preparingStage(niche);
  const visibleColumns = COLUMNS.map((column) =>
    column.id === "preparing" ? { ...column, title: stage.title, shortTitle: stage.title, emptyText: stage.empty } : column,
  ).filter((column) => !column.onlyWhenFilled || orders.some((o) => column.statuses.includes(o.status)));

  /** Pedidos da coluna respeitando o filtro de tipo e a busca (a soma e a contagem usam a mesma lista que o quadro mostra). */
  const ordersOf = (column: Column) =>
    orders.filter(
      (o) =>
        column.statuses.includes(o.status) &&
        (filter === "ALL" || o.deliveryType === filter) &&
        matchesOrderQuery(o, query),
    );
  /** Aba ativa no celular; se a coluna escolhida sumiu (ex.: Aguardando pagamento esvaziou), volta para a primeira. */
  const activeMobileColumn = visibleColumns.some((c) => c.id === mobileTab)
    ? mobileTab
    : (visibleColumns.find((c) => c.id === "new") ?? visibleColumns[0])?.id;

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label className="relative block w-full sm:w-60">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar #número ou nome..."
              aria-label="Buscar pedido"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            />
          </label>
          <div role="radiogroup" aria-label="Filtrar por tipo" className="flex rounded-xl border border-slate-200 bg-white p-1">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={`rounded-lg px-3 py-1 text-sm font-bold transition ${filter === f.value ? "bg-[#0B131E] text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {!online ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-black">
              <WifiOff className="h-4 w-4" /> Sem conexão
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2" title={soundOn ? "Atualiza sozinho a cada 3 segundos (som ligado)" : "Atualiza sozinho a cada 8 segundos"}>
          <button
            type="button"
            aria-pressed={detailed}
            onClick={() => setDetailed((v) => !v)}
            title="Alternar entre cards compactos e detalhados"
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition",
              detailed ? "border-[#0B131E] bg-[#0B131E] text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            <Rows3 className="h-4 w-4" />
            <span className="hidden xl:inline">{detailed ? "Modo Detalhado" : "Modo Compacto"}</span>
          </button>
          <label
            title="Aceite Automático"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Zap className="h-4 w-4 text-brand" />
            <span className="hidden xl:inline">Aceite Automático</span>
            <Switch checked={autoAccept} onCheckedChange={toggleAutoAccept} aria-label="Aceite automático" />
          </label>
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundOn}
            title={audioBlocked ? "O navegador bloqueou o som: toque para liberar" : soundOn ? "Silenciar som" : "Ativar som"}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition",
              audioBlocked
                ? "animate-pulse border-amber-300 bg-amber-50 text-amber-800"
                : soundOn
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {soundOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            <span className={audioBlocked ? "" : "hidden xl:inline"}>
              {audioBlocked ? "Toque p/ liberar o som" : soundOn ? "Som ligado" : "Ativar Som"}
            </span>
          </button>
          {printSettings.mode !== "OFF" && printAgentOnline ? (
            <span
              title="O agente de impressão da loja está online e imprime as comandas sozinho."
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-700"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden xl:inline">Agente imprimindo</span>
            </span>
          ) : null}
          {printSettings.mode !== "OFF" && !printAgentOnline ? (
            <button
              type="button"
              onClick={() => setPrintDevice(!printDevice)}
              aria-pressed={printDevice}
              title={
                printDevice
                  ? "Este computador imprime as comandas sozinho. Clique para desligar."
                  : "Clique para este computador imprimir as comandas sozinho (use no computador da impressora)."
              }
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition",
                printDevice ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <Printer className="h-4 w-4" />
              <span className="hidden xl:inline">{printDevice ? "Imprimindo auto." : "Impressão auto."}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            title="Histórico de hoje"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <History className="h-4 w-4" />
            <span className="hidden xl:inline">Histórico Hoje</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600">{history.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatsOpen(true)}
            title="Atendimentos WhatsApp"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Headset className="h-4 w-4" />
            <span className="hidden xl:inline">WhatsApp</span>
            {handoffs > 0 ? (
              <span
                className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white"
                title="Conversas que o bot não conseguiu atender"
              >
                {handoffs}
              </span>
            ) : null}
          </button>
          {cashRegisterOpen !== undefined ? <CashRegisterDialog initialOpen={cashRegisterOpen} storeName={storeName} /> : null}
          <Button className="h-10 bg-[#FF5A1F] text-white hover:bg-[#E04A12]" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Novo Pedido
          </Button>
          {headerExtra}
        </div>
      </div>

      <TableCallsBanner calls={tableCalls} onChanged={() => void refresh()} />

      <SaiposAdjustBanner orders={orders} canReconcile={canReconcile} onChanged={() => void refresh()} />

      {/* Celular: abas fixas no topo no lugar das colunas lado a lado (sem rolagem horizontal). */}
      <div role="tablist" aria-label="Etapas dos pedidos" className="sticky top-16 z-20 -mx-4 flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden">
        {visibleColumns.map((column) => {
          const { count } = summarizeColumn(ordersOf(column), column.statuses);
          const selected = activeMobileColumn === column.id;
          return (
            <button
              key={column.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setMobileTab(column.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-2 text-sm font-bold transition",
                selected ? "bg-[#FF5A1F] text-white" : "bg-slate-100 text-slate-700",
              )}
            >
              {tabLabel(column.shortTitle, count)}
            </button>
          );
        })}
      </div>

      <div
        className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))] lg:grid-rows-[minmax(0,1fr)]"
        style={{ ["--cols" as string]: visibleColumns.length } as React.CSSProperties}
      >
        {visibleColumns.map((column) => {
          const columnOrders = ordersOf(column)
            // Filas ativas: mais antigo primeiro (maior urgência).
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          const summary = summarizeColumn(columnOrders, column.statuses);

          return (
            <section
              key={column.id}
              className={cn(
                "min-h-0 min-w-0 flex-col gap-2 rounded-2xl transition md:flex",
                activeMobileColumn === column.id ? "flex" : "hidden",
                dragged && column.id !== validColumnId && "opacity-60",
                dragged && column.id === validColumnId && overColumn === column.id && "bg-amber-50/40 ring-2 ring-amber-400",
              )}
              onDragOver={(event) => {
                if (!dragged || column.id !== validColumnId) return; // coluna inválida: não aceita soltar
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (overColumn !== column.id) setOverColumn(column.id);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setOverColumn((c) => (c === column.id ? null : c));
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                void dropOn(column);
              }}
            >
              <h2
                className={`flex shrink-0 items-center justify-between rounded-xl border border-slate-200/90 border-t-4 bg-white px-3 py-2 text-base font-extrabold text-slate-900 shadow-sm ${column.accent}`}
              >
                <span className="min-w-0 truncate">{column.title}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-600" title="Soma dos pedidos desta etapa">
                    {formatCents(summary.totalCents)}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-sm tabular-nums ${column.badge}`}>{summary.count}</span>
                </span>
              </h2>
              <div className="space-y-2.5 pr-1 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {dragged && column.id === validColumnId && overColumn === column.id ? (
                <p className="rounded-xl border-2 border-dashed border-amber-400 p-3 text-center text-sm font-bold text-amber-700">
                  Solte aqui para avançar
                </p>
              ) : null}
              {columnOrders.length === 0 ? (
                <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-white/50 p-6 text-center">
                  <column.icon className="h-7 w-7 text-slate-300" aria-hidden />
                  <p className="text-sm font-medium text-slate-500">{column.emptyText}</p>
                </div>
              ) : (
                columnOrders.map((order) => (
                  <KdsOrderCard
                    key={order.id}
                    order={order}
                    now={now}
                    onChanged={() => void refresh()}
                    onPrint={setPrinting}
                    onTimeline={setTimelineOrder}
                    detailed={detailed}
                    dragging={dragged?.id === order.id}
                    onDragStartCard={setDragged}
                    onDragEndCard={endDrag}
                  />
                ))
              )}
              </div>
            </section>
          );
        })}
      </div>
      </div>

      <WhatsAppChatsDrawer open={chatsOpen} onOpenChange={setChatsOpen} />

      <HistoryDrawer open={historyOpen} onOpenChange={setHistoryOpen} orders={history} onPrint={(order) => { setHistoryOpen(false); setPrinting(order); }} onTimeline={setTimelineOrder} />

      {creating ? (
        <ManualOrderDialog
          menu={menu}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            void refresh();
          }}
        />
      ) : null}

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {timelineOrder ? <OrderTimelineDialog order={timelineOrder} onClose={() => setTimelineOrder(null)} canEmitFiscal={canReconcile} /> : null}

      {autoPrintOn && !printing && printQueue[0] ? (
        <AutoTicketPrinter
          key={printQueue[0].key}
          job={printQueue[0]}
          storeName={storeName}
          storePhone={storePhone}
          etaMinutes={etaMinutes}
          onDone={() => setPrintQueue((queue) => queue.slice(1))}
        />
      ) : null}

      {printing ? (
        <OrderTicketDialog
          order={printing}
          storeName={storeName}
          storePhone={storePhone}
          etaMinutes={etaMinutes}
          onClose={() => setPrinting(null)}
          onPrint={() => {
            printAttemptedRef.current.add(printing.id);
            void claimOrderPrint({ orderId: printing.id, reason: "MANUAL" });
          }}
        />
      ) : null}
    </>
  );
}
