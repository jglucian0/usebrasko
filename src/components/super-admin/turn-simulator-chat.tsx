"use client";

import { useState, useTransition } from "react";

import { simulateTurnAction } from "@/actions/super-simulator";
import type { SimulatedTurn } from "@/infra/super-admin/turn-simulator";
import { cn } from "@/lib/utils";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const HISTORY_SENT = 40;

type Line = { role: "user" | "assistant"; content: string; text: string; at: number; button?: string | null; turn?: SimulatedTurn };
type Entry = Line | { role: "clock"; hours: number };

const ROUTES: Record<SimulatedTurn["route"], string> = { fast_menu: "atalho sem IA", canned: "resposta fixa", ai: "atendente (IA)" };

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

const isLine = (e: Entry): e is Line => e.role !== "clock";

/** Conversa de teste com a atendente da loja, com tempo de resposta e passagem de tempo. Nada é enviado ao cliente. */
export function TurnSimulatorChat({ tenantId }: { tenantId: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [offsetMs, setOffsetMs] = useState(0);
  const [cycleStart, setCycleStart] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const send = () => {
    const value = text.trim();
    if (!value || pending) return;
    const history = entries.filter(isLine).slice(-HISTORY_SENT).map(({ role, content, at }) => ({ role, content, at }));
    const at = Date.now() + offsetMs;
    setError(null);
    startTransition(async () => {
      const result = await simulateTurnAction({ tenantId, text: value, history, offsetMs });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const turn = result.data;
      setText("");
      setCycleStart(turn.cycleStartAt);
      setEntries((previous) => [
        ...previous,
        { role: "user", content: value, text: value, at },
        { role: "assistant", content: turn.historyContent, text: turn.reply, at: at + 1, button: turn.button, turn },
      ]);
    });
  };

  const advance = () => {
    const next = offsetMs + TWO_HOURS_MS;
    setOffsetMs(next);
    setCycleStart(Date.now() + next - TWO_HOURS_MS);
    setEntries((previous) => [...previous, { role: "clock", hours: next / (60 * 60 * 1000) }]);
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h2 className="text-sm font-bold text-white">Conversar com a atendente</h2>
      <p className="mb-3 text-xs text-slate-400">Cliente novo, sem pedido. Usa a IA de verdade; nada é enviado, gravado ou executado.</p>

      <ol aria-live="polite" className="mb-3 max-h-96 space-y-2 overflow-y-auto rounded-xl bg-[#0B141A] p-3">
        {entries.length === 0 ? <li className="text-sm text-slate-500">Escreva como se fosse o cliente.</li> : null}
        {entries.map((entry, i) =>
          entry.role === "clock" ? (
            <li key={i} className="text-center text-[11px] font-semibold uppercase tracking-wide text-amber-300">
              Passaram {entry.hours} h desde o começo
            </li>
          ) : (
            <li key={i} className={cn("flex flex-col", entry.role === "user" ? "items-end" : "items-start", entry.at < cycleStart && "opacity-40")}>
              <div className={cn("max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm text-slate-100", entry.role === "user" ? "bg-[#005C4B]" : "bg-[#202C33]")}>
                {entry.text}
                {entry.button ? <div className="mt-2 border-t border-white/10 pt-2 text-center text-sm font-semibold text-[#53BDEB]">{entry.button}</div> : null}
              </div>
              {entry.turn ? (
                <span className="mt-1 text-[11px] text-slate-500">
                  {seconds(entry.turn.timings.debounceMs + entry.turn.timings.totalMs)} (fila {seconds(entry.turn.timings.debounceMs)} + dados {seconds(entry.turn.timings.cacheMs)} + IA{" "}
                  {seconds(entry.turn.timings.llmMs)}) • {ROUTES[entry.turn.route]}
                </span>
              ) : null}
            </li>
          ),
        )}
      </ol>

      {error ? <p className="mb-2 text-sm text-red-300">{error}</p> : null}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={500}
          aria-label="Mensagem do cliente"
          placeholder="Vocês têm combo pra 3 pessoas?"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"
        />
        <button type="submit" disabled={pending || !text.trim()} className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "Respondendo..." : "Enviar"}
        </button>
        <button type="button" onClick={advance} disabled={pending} className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 hover:text-white disabled:opacity-50">
          Simular Passagem de Tempo (+2h)
        </button>
      </form>
      <p className="mt-2 text-[11px] text-slate-500">O tempo não inclui o envio pela Meta. Mensagens esmaecidas ficaram fora do atendimento atual.</p>
    </section>
  );
}
