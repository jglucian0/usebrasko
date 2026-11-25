"use client";

import { FileText, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { cancelNfceAction, emitNfceAction, getNfceAction, refreshNfceAction } from "@/actions/fiscal-admin";
import { Button } from "@/components/ui/button";
import { MIN_CANCEL_JUSTIFICATION } from "@/core/fiscal/nfce-flow";
import type { FiscalStatus } from "@/core/fiscal/provider";

import { actionErrorMessage } from "./use-run-action";

type Doc = { status: FiscalStatus; number: number | null; series: number | null; danfeUrl: string | null; xmlUrl: string | null; errorMessage: string | null };

const STATUS_LABEL: Record<FiscalStatus, string> = {
  PENDING: "Processando",
  AUTHORIZED: "Autorizada",
  REJECTED: "Rejeitada",
  CANCELLED: "Cancelada",
};
const STATUS_TONE: Record<FiscalStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  AUTHORIZED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-700",
  CANCELLED: "bg-slate-200 text-slate-700",
};

/** NFC-e no detalhe do pedido: emitir, atualizar, reimprimir o DANFE e cancelar. Só o dono vê (a ação também exige). */
export function NfceSection({ orderId }: { orderId: string }) {
  const [state, setState] = useState<{ enabled: boolean; provider: string; doc: Doc | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [justification, setJustification] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    getNfceAction({ orderId })
      .then((r) => {
        if (!alive) return;
        if (r.ok) setState(r.data);
        else setError(actionErrorMessage(r));
      })
      .catch(() => alive && setError("Não foi possível carregar a NFC-e."));
    return () => {
      alive = false;
    };
  }, [orderId]);

  function act(call: () => ReturnType<typeof emitNfceAction>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await call();
        if (r.ok) {
          setState((s) => (s ? { ...s, doc: r.data } : s));
          after?.();
        } else {
          setError(actionErrorMessage(r));
          // A rejeição também grava o motivo no documento: recarrega para mostrar o estado real.
          const fresh = await getNfceAction({ orderId });
          if (fresh.ok) setState(fresh.data);
        }
      } catch {
        setError("Não foi possível concluir a ação. Tente novamente.");
      }
    });
  }

  if (!state && !error) return <Loader2 className="h-4 w-4 animate-spin text-slate-400" />;
  if (state && !state.enabled) return null;

  const doc = state?.doc ?? null;
  const simulated = state?.provider === "MOCK";
  const canEmit = !doc || doc.status === "REJECTED";
  const link = (url: string | null, label: string) =>
    url && !url.startsWith("mock://") ? (
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50">
        <FileText className="h-3.5 w-3.5" /> {label}
      </a>
    ) : null;

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label="Nota fiscal (NFC-e)">
      <div className="flex items-center justify-between gap-2">
        <h5 className="text-sm font-extrabold">NFC-e</h5>
        {doc ? (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[doc.status]}`}>
            {STATUS_LABEL[doc.status]}
            {doc.number ? ` · nº ${doc.number}/${doc.series ?? 1}` : ""}
          </span>
        ) : (
          <span className="text-xs text-slate-500">Ainda não emitida</span>
        )}
      </div>
      {simulated ? <p className="text-[11px] font-semibold text-amber-700">Emissor simulado: a nota não tem valor fiscal.</p> : null}
      {doc?.errorMessage ? <p className="text-xs text-red-700">{doc.errorMessage}</p> : null}
      {error ? (
        <p role="alert" className="text-xs font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canEmit ? (
          <Button className="h-9 px-3 text-xs" disabled={isPending} onClick={() => act(() => emitNfceAction({ orderId }))}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {doc ? "Reenviar NFC-e" : "Emitir NFC-e"}
          </Button>
        ) : null}
        {doc?.status === "PENDING" ? (
          <Button variant="secondary" className="h-9 px-3 text-xs" disabled={isPending} onClick={() => act(() => refreshNfceAction({ orderId }))}>
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar status
          </Button>
        ) : null}
        {doc?.status === "AUTHORIZED" ? (
          <>
            {link(doc.danfeUrl, "Imprimir DANFE")}
            {link(doc.xmlUrl, "XML")}
            <Button variant="outline" className="h-9 px-3 text-xs" disabled={isPending} onClick={() => setCancelling((v) => !v)}>
              Cancelar nota
            </Button>
          </>
        ) : null}
      </div>

      {cancelling && doc?.status === "AUTHORIZED" ? (
        <div className="space-y-2">
          <textarea
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            rows={2}
            placeholder={`Justificativa (mínimo ${MIN_CANCEL_JUSTIFICATION} caracteres)`}
            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
          />
          <Button
            className="h-9 px-3 text-xs"
            disabled={isPending || justification.trim().length < MIN_CANCEL_JUSTIFICATION}
            onClick={() => act(() => cancelNfceAction({ orderId, justification }), () => setCancelling(false))}
          >
            Confirmar cancelamento
          </Button>
        </div>
      ) : null}
    </section>
  );
}
