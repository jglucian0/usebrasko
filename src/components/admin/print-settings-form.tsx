"use client";

import { Printer } from "lucide-react";
import { useCallback, useState } from "react";

import { savePrintSettings } from "@/actions/admin";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PrintMode, PrintSettings } from "@/core/store/print-settings";
import { sampleOrderForPrint } from "@/lib/print-sample";
import { cn } from "@/lib/utils";

import { AutoTicketPrinter, type PrintJob } from "./auto-ticket-printer";
import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { usePrintDevice } from "./use-print-device";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";

const MODES: { id: PrintMode; title: string; text: string }[] = [
  { id: "OFF", title: "Desligada", text: "Não imprime sozinho. A comanda só sai pelo botão de imprimir do pedido." },
  {
    id: "FALLBACK",
    title: "Só se o Saipos falhar (recomendado)",
    text: "Imprime o pedido que o Saipos não recebeu: erro no envio, Saipos fora do ar ou sem resposta. O Saipos segue imprimindo o resto.",
  },
  { id: "ALL", title: "Todos os pedidos", text: "Imprime toda comanda nova, além do que o Saipos imprimir. Mais seguro, gasta mais papel." },
];

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{n}</span>
    <div className="min-w-0 text-sm text-slate-700">{children}</div>
  </li>
);

/**
 * Impressão automática de comandas. A regra (quais pedidos) fica no banco; "este computador imprime" fica no navegador de
 * cada aparelho. Funciona com qualquer impressora térmica instalada no Windows (USB ou Wi-Fi, qualquer marca): quem manda
 * para ela é o computador da cozinha, pelo driver que ele já tem.
 */
export function PrintSettingsForm({
  settings,
  storeName,
  storePhone,
  etaMinutes,
}: {
  settings: PrintSettings;
  storeName: string;
  storePhone: string | null;
  etaMinutes: number;
}) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [mode, setMode] = useState<PrintMode>(settings.mode);
  const [paperWidth, setPaperWidth] = useState<58 | 80>(settings.paperWidth);
  const [copies, setCopies] = useState(String(settings.copies));
  const [grace, setGrace] = useState(String(settings.saiposGraceMin));
  const [deviceOn, setDeviceOn] = usePrintDevice();
  const [testJob, setTestJob] = useState<PrintJob | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  function save() {
    const c = Number(copies);
    const g = Number(grace);
    if (!Number.isInteger(c) || c < 1 || c > 3) return setLocalError("Vias: de 1 a 3.");
    if (!Number.isInteger(g) || g < 1 || g > 30) return setLocalError("Espera pelo Saipos: de 1 a 30 minutos.");
    setLocalError(null);
    run(
      () => savePrintSettings({ mode, paperWidth, copies: c, saiposGraceMin: g }),
      () => setToast({ kind: "success", message: "Impressão automática salva." }),
    );
  }

  function printTest() {
    setTestJob({
      key: `test-${Date.now()}`,
      order: sampleOrderForPrint(),
      reason: "TEST",
      copies: 1,
      width: paperWidth,
    });
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      {testJob ? (
        <AutoTicketPrinter job={testJob} storeName={storeName} storePhone={storePhone} etaMinutes={etaMinutes} onDone={() => setTestJob(null)} />
      ) : null}

      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Printer className="h-5 w-5 text-slate-400" /> Impressão automática de comandas
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Funciona com qualquer impressora térmica instalada no computador da cozinha (USB ou Wi-Fi, de qualquer marca). O painel de Pedidos
          precisa ficar aberto nesse computador.
        </p>
      </div>

      <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="Quais pedidos imprimir">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => setMode(m.id)}
            className={cn(
              "rounded-xl border-2 p-3 text-left transition",
              mode === m.id ? "border-[#F59E0B] bg-amber-50" : "border-slate-200 bg-white hover:bg-slate-50",
            )}
          >
            <p className="text-sm font-bold text-slate-900">{m.title}</p>
            <p className="mt-1 text-xs text-slate-600">{m.text}</p>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-3">
        <FormField label="Largura do papel">
          <div className="flex overflow-hidden rounded-xl border border-slate-300 text-sm font-semibold">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                aria-pressed={paperWidth === w}
                className={cn("flex-1 px-3 py-2.5", paperWidth === w ? "bg-[#F59E0B] text-black" : "bg-white text-slate-600 hover:bg-slate-50")}
              >
                {w} mm
              </button>
            ))}
          </div>
        </FormField>
        <FormField label="Vias por pedido" hint="De 1 a 3.">
          <Input className={inputCls} inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value.replace(/\D/g, "").slice(0, 1))} />
        </FormField>
        <FormField label="Esperar o Saipos" suffix="min" hint="Sem resposta nesse tempo, imprime por contingência.">
          <Input className={inputCls} inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value.replace(/\D/g, "").slice(0, 2))} />
        </FormField>
      </div>

      {error || localError ? <p className="text-xs text-red-600">{localError ?? error}</p> : null}
      <div className="flex justify-end">
        <Button onClick={save} disabled={isPending}>
          Salvar regra de impressão
        </Button>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-slate-900">Este computador imprime as comandas</p>
            <p className="text-xs text-slate-500">
              Vale só para este aparelho/navegador. Ligue no computador ligado à impressora; no celular, deixe desligado.
            </p>
          </div>
          <Switch aria-label="Este computador imprime as comandas" checked={deviceOn} onCheckedChange={setDeviceOn} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={printTest}>
            <Printer className="h-4 w-4" /> Imprimir teste
          </Button>
          <span className="text-xs text-slate-500">Sai uma comanda de exemplo na impressora padrão deste computador.</span>
        </div>
      </div>

      <details className="rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-bold text-slate-900">Como instalar (passo a passo)</summary>
        <ol className="mt-4 space-y-3">
          <Step n={1}>
            <b>Instale a impressora no Windows</b> do computador da cozinha, com o driver do fabricante (Elgin, Epson, Bematech, Daruma ou
            qualquer outra). Por <b>USB</b>: ligue o cabo e instale o driver. Por <b>Wi-Fi/rede</b>: em Configurações → Impressoras, adicione a
            impressora pelo IP dela. Se aparecer no Windows e imprimir uma página de teste, serve.
          </Step>
          <Step n={2}>
            Deixe essa impressora como <b>padrão</b> do Windows e, nas preferências dela, escolha o papel certo (58 ou 80 mm) e o corte automático.
          </Step>
          <Step n={3}>
            <b>Abra o Chrome sem janela de confirmação.</b> Crie um atalho do Chrome e, em Propriedades → Destino, acrescente no final:{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">--kiosk-printing</code>. Sempre abra o painel por esse atalho. Sem isso o
            navegador mostra a janela de impressão a cada pedido.
          </Step>
          <Step n={4}>
            Entre no painel nesse computador, abra <b>Pedidos</b>, ligue a chave <b>&quot;Este computador imprime as comandas&quot;</b> acima e clique em{" "}
            <b>Imprimir teste</b>. Deixe a aba de Pedidos aberta durante o expediente.
          </Step>
        </ol>
        <p className="mt-4 text-xs text-slate-500">
          Atenção: se o computador ou a aba de Pedidos estiver fechado, nada imprime. O sistema não consegue saber se o papel acabou ou se a
          impressora está desligada; a comanda também pode ser reimpressa pelo botão no pedido.
        </p>
      </details>
    </section>
  );
}
