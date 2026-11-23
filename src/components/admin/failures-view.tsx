import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { explainSendFailure, sendFailureReason } from "@/core/failures/send-failure";
import { FAILURE_PERIOD_LABELS, type FailurePeriod, type FailuresReport } from "@/infra/db/failures";
import { cn, formatCents } from "@/lib/utils";

const PERIODS: FailurePeriod[] = ["24h", "7d", "30d"];

const KIND_LABELS: Record<string, string> = {
  ABANDONED_CART: "Carrinho abandonado",
  ABANDONED_CHAT: "Convite a quem não pediu",
  REOPEN: "Aviso de loja aberta",
};
const SEGMENT_LABELS: Record<string, string> = {
  NEW: "Segundo pedido",
  AT_RISK: "Resgate (em risco)",
  LOST: "Resgate (perdido)",
  ACTIVE: "Cliente fiel",
};
const METHOD_LABELS: Record<string, string> = { PIX: "Pix", CREDIT_CARD: "Cartão (online)" };

const DISCARD_LABELS: Record<FailuresReport["discarded"][number]["reason"], string> = {
  WINDOW_EXPIRED_NO_TEMPLATE: "Mensagens automáticas fora das 24 h sem template configurado",
  NO_SAVED_CART: "Lembretes de carrinho sem carrinho salvo (visitante, número não validado ou já pediu)",
  WAITING_TEMPLATE: "Campanhas (resgate/segundo pedido) esperando o template",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Section({ title, hint, total, shown, children }: { title: string; hint: string; total: number; shown: number; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-extrabold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
            total === 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
          )}
        >
          {total === 0 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          {total === 0 ? "Tudo certo" : `${total} ${total === 1 ? "falha" : "falhas"}`}
        </span>
      </div>
      {total > 0 ? (
        <>
          <ul className="mt-3 divide-y divide-slate-100">{children}</ul>
          {total > shown ? <p className="mt-2 text-xs text-slate-500">Mostrando as {shown} mais recentes de {total}.</p> : null}
        </>
      ) : null}
    </section>
  );
}

function Row({ title, meta, detail, help }: { title: ReactNode; meta: string; detail?: string; help?: string }) {
  return (
    <li className="space-y-0.5 py-2.5 text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-slate-900">{title}</span>
        <span className="text-xs tabular-nums text-slate-500">{meta}</span>
      </p>
      {help ? <p className="text-slate-700">{help}</p> : null}
      {detail ? <p className="break-words font-mono text-[11px] text-slate-500">{detail}</p> : null}
    </li>
  );
}

/** Tela de Falhas: tudo o que deu errado no período (envios, PDV, pagamentos, atendimento) com o motivo e o que fazer. */
export function FailuresView({ report }: { report: FailuresReport }) {
  return (
    <div className="space-y-4">
      <nav className="flex w-fit rounded-xl border border-slate-200 bg-white p-1" aria-label="Período">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={p === "24h" ? "/admin/falhas" : `/admin/falhas?periodo=${p}`}
            aria-current={report.period === p ? "page" : undefined}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-semibold transition",
              report.period === p ? "bg-[#F59E0B] text-[#0B131E]" : "text-slate-600 hover:text-slate-900",
            )}
          >
            {FAILURE_PERIOD_LABELS[p]}
          </Link>
        ))}
      </nav>

      <div
        className={cn(
          "flex items-center gap-3 rounded-2xl border p-4",
          report.totalFailures === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800",
        )}
      >
        {report.totalFailures === 0 ? <CheckCircle2 className="h-6 w-6 shrink-0" /> : <AlertTriangle className="h-6 w-6 shrink-0" />}
        <p className="text-sm font-semibold">
          {report.totalFailures === 0
            ? `Nenhuma falha registrada (${FAILURE_PERIOD_LABELS[report.period].toLowerCase()}).`
            : `${report.totalFailures} ${report.totalFailures === 1 ? "falha registrada" : "falhas registradas"} (${FAILURE_PERIOD_LABELS[report.period].toLowerCase()}). Veja abaixo o motivo de cada uma.`}
        </p>
      </div>

      <Section
        title="Pedidos que não chegaram ao PDV (Saipos)"
        hint="O pedido existe aqui mas a Saipos não recebeu, ou exige ajuste manual lá. O sistema reenvia sozinho enquanto puder."
        total={report.saipos.total}
        shown={report.saipos.rows.length}
      >
        {report.saipos.rows.map((r) => (
          <Row
            key={r.orderId}
            title={`Pedido #${r.orderNumber}`}
            meta={when(r.createdAt)}
            help={r.kind === "SEND_FAILED" ? "Não foi enviado à Saipos. Lance manualmente se a cozinha ainda não viu." : "Cancelado/estornado depois de aceito: ajuste manualmente na Saipos."}
            detail={r.detail}
          />
        ))}
      </Section>

      <Section
        title="Comandas que não saíram na impressora"
        hint="O agente de impressão tentou 3 vezes e não conseguiu. Veja se a impressora está ligada, com papel e com a tampa fechada, e reimprima pelo pedido."
        total={report.printJobs.total}
        shown={report.printJobs.rows.length}
      >
        {report.printJobs.rows.map((r, i) => (
          <Row
            key={`${r.createdAt}-${i}`}
            title={r.kind === "TEST" ? "Teste de impressão" : r.orderNumber !== null ? `Pedido #${r.orderNumber}` : "Comanda"}
            meta={when(r.createdAt)}
            help="Motivo informado pelo agente:"
            detail={r.lastError || "sem detalhe"}
          />
        ))}
      </Section>

      <Section
        title="Cobranças que falharam"
        hint="Pix ou cartão online que o Asaas recusou ou não conseguiu criar."
        total={report.payments.total}
        shown={report.payments.rows.length}
      >
        {report.payments.rows.map((r) => (
          <Row
            key={`${r.orderNumber}-${r.createdAt}`}
            title={`Pedido #${r.orderNumber} • ${METHOD_LABELS[r.method] ?? r.method}`}
            meta={`${formatCents(r.amountCents)} • ${when(r.createdAt)}`}
            help="O cliente pode tentar de novo pela tela de pagamento ou pagar de outra forma."
          />
        ))}
      </Section>

      <Section
        title="Mensagens automáticas recusadas"
        hint="Avisos e lembretes do WhatsApp que a Meta não aceitou. Cada um é tentado uma vez só."
        total={report.followups.total}
        shown={report.followups.rows.length}
      >
        {report.followups.rows.map((r, i) => (
          <Row
            key={`${r.phone}-${r.createdAt}-${i}`}
            title={`${KIND_LABELS[r.kind] ?? r.kind} • ${r.phone}`}
            meta={when(r.createdAt)}
            help={explainSendFailure(sendFailureReason(r.outcome))}
            detail={sendFailureReason(r.outcome) || undefined}
          />
        ))}
      </Section>

      <Section
        title="Campanhas recusadas"
        hint="Resgate e segundo pedido que a Meta não aceitou. O cupom criado para o envio é desativado."
        total={report.campaigns.total}
        shown={report.campaigns.rows.length}
      >
        {report.campaigns.rows.map((r, i) => (
          <Row
            key={`${r.phone}-${r.createdAt}-${i}`}
            title={`${SEGMENT_LABELS[r.segment] ?? r.segment} • ${r.phone}`}
            meta={when(r.createdAt)}
            help={explainSendFailure(sendFailureReason(r.outcome))}
            detail={sendFailureReason(r.outcome) || undefined}
          />
        ))}
      </Section>

      <Section
        title="Clientes que ficaram sem resposta do bot"
        hint="O atendimento automático tentou 3 vezes e desistiu. Vale responder pessoalmente (Pedidos → conversas do WhatsApp)."
        total={report.inbox.total}
        shown={report.inbox.rows.length}
      >
        {report.inbox.rows.map((r, i) => (
          <Row key={`${r.phone}-${r.at}-${i}`} title={r.phone} meta={when(r.at)} help="O bot não conseguiu responder e o cliente ficou sem retorno." />
        ))}
      </Section>

      {report.discarded.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="flex items-center gap-2 font-extrabold text-amber-900">
            <Info className="h-4 w-4" /> Não enviadas por configuração (não são erro)
          </h2>
          <p className="mt-1 text-xs text-amber-800">
            Estas mensagens deixaram de sair de propósito. Configurar o template correspondente (ou o carrinho salvo) faz elas voltarem a sair.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {report.discarded.map((d) => (
              <li key={`${d.source}-${d.reason}`} className="flex justify-between gap-3">
                <span>{DISCARD_LABELS[d.reason]}</span>
                <span className="font-bold tabular-nums">{d.total}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
