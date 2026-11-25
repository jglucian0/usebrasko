import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import Link from "next/link";

import { InfoTip } from "@/components/admin/info-tip";
import { CMV_DIVERGENCE_THRESHOLD_PCT, type CmvDivergence } from "@/core/inventory/cmv";
import { cn, formatCents } from "@/lib/utils";

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1).replace(".", ",")}%`;

/**
 * CMV realizado × teórico. Teórico = baixas por ficha técnica (custo no momento da venda).
 * Realizado = estoque inicial + compras − estoque final (inventário informado). A diferença são perdas,
 * desperdício, porcionamento fora da ficha ou erro de cadastro.
 */
export function CmvPanel({ theoreticalCents, realCents, divergence }: { theoreticalCents: number; realCents: number | null; divergence: CmvDivergence }) {
  const alert = divergence.status === "ALERT";
  return (
    <section className={cn("rounded-2xl border bg-white p-4 shadow-sm", alert ? "border-rose-300" : "border-slate-200/80")}>
      <h2 className="flex items-center gap-1.5 font-extrabold">CMV realizado × teórico <InfoTip>CMV é o custo do que foi vendido. O teórico é o que as fichas técnicas dizem que deveria ter sido gasto; o realizado é o que de fato saiu do estoque. A diferença mostra desperdício, perda ou ficha errada.</InfoTip></h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CMV teórico (fichas) <InfoTip>Soma do custo das baixas feitas pelas fichas técnicas a cada venda: quanto os ingredientes dos pedidos DEVERIAM ter custado.</InfoTip></p>
          <p className="text-xl font-extrabold tabular-nums">{formatCents(theoreticalCents)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CMV realizado <InfoTip>Estoque do início do mês + compras − estoque final contado. É o que realmente foi consumido. Precisa do estoque final informado em Lançamentos.</InfoTip></p>
          <p className="text-xl font-extrabold tabular-nums">{realCents === null ? "—" : formatCents(realCents)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Divergência <InfoTip>Realizado menos teórico. Positivo = gastou mais do que as fichas previam (perda, desperdício, porção maior). Acima de 3% o painel alerta.</InfoTip></p>
          <p className={cn("text-xl font-extrabold tabular-nums", alert ? "text-rose-700" : "text-slate-900")}>
            {divergence.status === "NO_REAL" || divergence.status === "NO_THEORETICAL" ? "—" : `${formatCents(divergence.divergenceCents)} (${pct(divergence.divergencePct)})`}
          </p>
        </div>
      </div>

      <div
        className={cn(
          "mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm",
          alert ? "bg-rose-50 text-rose-800" : divergence.status === "OK" ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-600",
        )}
      >
        {alert ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : divergence.status === "OK" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
        <p>
          {divergence.status === "ALERT" && `Perda acima de ${CMV_DIVERGENCE_THRESHOLD_PCT}%: o estoque consumiu ${formatCents(divergence.divergenceCents)} a mais do que as fichas técnicas previam. Confira desperdício, porcionamento, fichas desatualizadas e contagem do estoque.`}
          {divergence.status === "OK" && `Dentro da tolerância de ${CMV_DIVERGENCE_THRESHOLD_PCT}%: o consumo real bate com o das fichas técnicas.`}
          {divergence.status === "BELOW" && `O CMV real ficou ${formatCents(Math.abs(divergence.divergenceCents))} abaixo do teórico: fichas com quantidade acima da real, contagem de estoque alta ou compras ainda não lançadas.`}
          {divergence.status === "NO_REAL" && (
            <>
              Informe o estoque final do mês em <Link href="/admin/financeiro?aba=lancamentos" className="font-semibold underline">Lançamentos &amp; Compras</Link> para calcular o CMV realizado.
            </>
          )}
          {divergence.status === "NO_THEORETICAL" && (
            <>
              Ainda não há baixa por ficha técnica neste mês. Cadastre insumos e fichas em <Link href="/admin/estoque?aba=fichas" className="font-semibold underline">Estoque</Link>.
            </>
          )}
        </p>
      </div>
    </section>
  );
}
