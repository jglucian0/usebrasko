import { brl, type UsageCard, type UsageLevel } from "@/core/super-admin/usage";

const BAR: Record<UsageLevel, string> = { OK: "bg-emerald-400", WARN: "bg-amber-400", OVER: "bg-red-500" };
const BADGE: Record<UsageLevel, string> = { OK: "bg-emerald-400/10 text-emerald-300", WARN: "bg-amber-400/10 text-amber-200", OVER: "bg-red-500/15 text-red-300" };

/** Um provedor: usado sobre a cota, barra (travada em 100%, o número passa), excedente e custo estimado. */
export function UsageCardView({ card }: { card: UsageCard }) {
  const percent = `${card.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return (
    <li className="flex flex-col rounded-2xl border border-white/10 bg-[#1B1F24] p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-bold text-white">{card.title}</h2>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${card.available ? BADGE[card.level] : "bg-white/5 text-slate-400"}`}>{card.available ? percent : "sem dados"}</span>
      </div>
      <p className="mt-3 text-2xl font-bold text-white">{card.used}</p>
      <p className="text-xs text-slate-400">de {card.limit}</p>
      <div
        role="progressbar"
        aria-label={`${card.title}: uso da cota`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={card.available ? Math.min(100, card.percent) : undefined}
        aria-valuetext={card.available ? percent : "sem dados"}
        className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
      >
        <div className={`h-full rounded-full ${BAR[card.level]}`} style={{ width: `${card.available ? Math.min(100, card.percent) : 0}%` }} />
      </div>
      {card.excess ? <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-200">Excedente: {card.excess}</p> : null}
      {card.available ? (
        <p className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-sm text-slate-400">
          {card.costLabel}
          <span className="shrink-0 font-bold text-white">{brl(card.costCents)}</span>
        </p>
      ) : null}
      <ul className="mt-2 space-y-1">
        {card.notes.map((note) => (
          <li key={note} className="text-xs leading-relaxed text-slate-500">
            {note}
          </li>
        ))}
      </ul>
    </li>
  );
}
