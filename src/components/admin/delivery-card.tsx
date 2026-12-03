import { explainSendFailure } from "@/core/failures/send-failure";
import { DELIVERY_KIND_LABEL } from "@/core/marketing/delivery";
import type { ReadinessLevel } from "@/core/marketing/readiness";
import type { MarketingStatus } from "@/infra/marketing/readiness";
import { cn, formatCents } from "@/lib/utils";

const DOT: Record<ReadinessLevel, string> = { OK: "bg-emerald-500", WARN: "bg-amber-500", DOWN: "bg-red-500", OFF: "bg-slate-300" };
const card = "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm";
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <p className="text-2xl font-extrabold text-slate-900">{value}</p>
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** O dono vê quantas mensagens automáticas saíram e quantos pedidos vieram depois delas. */
export function DeliveryCard({ status }: { status: MarketingStatus }) {
  const { readiness, report } = status;
  const t = report.totals;
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <span className={cn("h-3 w-3 rounded-full", DOT[readiness.level])} aria-hidden />
        Suas mensagens estão chegando?
      </h2>
      <p className="mt-1 text-sm text-slate-600">{readiness.headline}</p>

      <ul className="mt-3 space-y-2">
        {readiness.items.map((item) => (
          <li key={item.id} className="flex items-start gap-2 text-sm">
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT[item.level])} aria-hidden />
            <span className="text-slate-700">
              <span className="font-semibold">{item.label}:</span> {item.detail}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Figure label="Enviadas" value={String(t.accepted - t.failed)} hint={t.failed ? `${t.failed} não saíram: veja em Falhas` : `últimos ${report.days} dias`} />
        <Figure label="Pediram depois" value={String(report.orders)} hint={`${formatCents(report.revenueCents)} em até 72 h`} />
      </div>

      {report.byKind.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-1">Tipo</th>
                <th>Enviadas</th>
                <th>Pedidos</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody className="text-slate-700">
              {report.byKind.map((k) => (
                <tr key={k.kind} className="border-t border-slate-100">
                  <td className="py-1.5 font-semibold">{DELIVERY_KIND_LABEL[k.kind]}</td>
                  <td>{k.totals.accepted - k.totals.failed}</td>
                  <td>{k.orders}</td>
                  <td>{formatCents(k.revenueCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {report.recent.length > 0 ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">Últimos envios</summary>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {report.recent.map((r) => (
              <li key={r.id}>
                {when.format(r.sentAt)} · {DELIVERY_KIND_LABEL[r.kind]} · {r.phone}
                {r.status === "FAILED" ? (
                  <span className="block text-xs text-red-700">Não saiu. {explainSendFailure(`Meta #${r.errorCode ?? ""}: ${r.errorText ?? ""}`)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="mt-3 text-xs text-slate-500">
        &quot;Pediram depois&quot; conta pedidos reais de quem recebeu a mensagem, em até 72 h, com ou sem cupom. A contagem começa a partir da instalação deste registro.
      </p>
    </section>
  );
}
