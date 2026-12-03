"use client";

import { Check, Copy, Download, Printer } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { createPrintAgentKey, getPrintTestResult, queuePrintTest, savePrintSettings } from "@/actions/admin";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PrintMode, PrintSettings } from "@/core/store/print-settings";
import type { AgentStatus } from "@/infra/printing/agent";
import { sampleOrderForPrint } from "@/lib/print-sample";
import { cn } from "@/lib/utils";

import { AutoTicketPrinter, type PrintJob } from "./auto-ticket-printer";
import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { usePrintDevice } from "./use-print-device";
import { useRunAction } from "./use-run-action";
import { useStorefrontOrigin } from "./storefront-origin-context";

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

function agoLabel(iso: string | null): string {
  if (!iso) return "nunca conectou";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 90) return "agora há pouco";
  if (seconds < 3600) return `há ${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) return `há ${Math.round(seconds / 3600)} h`;
  return `há ${Math.round(seconds / 86_400)} dia(s)`;
}

type TestState = { phase: "idle" | "waiting" | "done" | "failed"; message: string };

/**
 * Impressão automática de comandas. A regra (quais pedidos) fica no banco. Quem imprime é o AGENTE instalado no computador
 * da impressora (fila no servidor, não depende do navegador); o navegador da cozinha fica como alternativa sem instalação.
 */
export function PrintSettingsForm({
  settings,
  agent,
  storeName,
  storePhone,
  etaMinutes,
}: {
  settings: PrintSettings;
  agent: AgentStatus;
  storeName: string;
  storePhone: string | null;
  etaMinutes: number;
}) {
  /* Endereço da loja, para o atalho da cozinha (o painel também responde nele). */
  const panelOrigin = useStorefrontOrigin() ?? "https://app.usebrasko.com.br";
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [mode, setMode] = useState<PrintMode>(settings.mode);
  const [paperWidth, setPaperWidth] = useState<58 | 80>(settings.paperWidth);
  const [copies, setCopies] = useState(String(settings.copies));
  const [grace, setGrace] = useState(String(settings.saiposGraceMin));
  const [codepage, setCodepage] = useState<850 | 1252>(settings.codepage);
  const [localError, setLocalError] = useState<string | null>(null);

  const [agentKey, setAgentKey] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [test, setTest] = useState<TestState>({ phase: "idle", message: "" });
  const pollRef = useRef<number | null>(null);

  const [deviceOn, setDeviceOn] = usePrintDevice();
  const [browserTest, setBrowserTest] = useState<PrintJob | null>(null);

  useEffect(() => () => void (pollRef.current && window.clearInterval(pollRef.current)), []);

  function save() {
    const c = Number(copies);
    const g = Number(grace);
    if (!Number.isInteger(c) || c < 1 || c > 3) return setLocalError("Vias: de 1 a 3.");
    if (!Number.isInteger(g) || g < 1 || g > 30) return setLocalError("Espera pelo Saipos: de 1 a 30 minutos.");
    setLocalError(null);
    run(
      () => savePrintSettings({ mode, paperWidth, copies: c, saiposGraceMin: g, codepage }),
      () => setToast({ kind: "success", message: "Impressão automática salva." }),
    );
  }

  async function generateKey() {
    if (agent.configured && !window.confirm("Gerar uma chave nova desliga o agente que está instalado agora (ele precisará da chave nova). Continuar?")) return;
    setKeyBusy(true);
    setKeyError(null);
    try {
      const result = await createPrintAgentKey();
      if (result.ok) setAgentKey(result.data.key);
      else setKeyError(result.error);
    } catch {
      setKeyError("Não foi possível gerar a chave. Tente de novo.");
    } finally {
      setKeyBusy(false);
    }
  }

  async function copyKey() {
    if (!agentKey) return;
    try {
      await navigator.clipboard.writeText(agentKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* sem permissão da área de transferência: o texto continua visível para copiar à mão */
    }
  }

  async function agentTest() {
    if (pollRef.current) window.clearInterval(pollRef.current);
    setTest({ phase: "waiting", message: "Enviando para a fila…" });
    const queued = await queuePrintTest().catch(() => null);
    if (!queued || !queued.ok) {
      setTest({ phase: "failed", message: queued && !queued.ok ? queued.error : "Não foi possível enviar o teste." });
      return;
    }
    const jobId = queued.data.jobId;
    const startedAt = Date.now();
    setTest({ phase: "waiting", message: "Aguardando o agente pegar a comanda (ele consulta a cada poucos segundos)…" });
    pollRef.current = window.setInterval(async () => {
      const r = await getPrintTestResult({ jobId }).catch(() => null);
      if (r && r.ok) {
        if (r.data.status === "DONE") {
          window.clearInterval(pollRef.current ?? 0);
          setTest({ phase: "done", message: "Saiu na impressora! Confira o papel (e se os acentos saíram certos)." });
          return;
        }
        if (r.data.status === "FAILED") {
          window.clearInterval(pollRef.current ?? 0);
          setTest({ phase: "failed", message: `A impressão falhou: ${r.data.error ?? "motivo não informado"}.` });
          return;
        }
        if (r.data.status === "PRINTING") setTest({ phase: "waiting", message: "O agente está imprimindo…" });
      }
      if (Date.now() - startedAt > 60_000) {
        window.clearInterval(pollRef.current ?? 0);
        setTest({
          phase: "failed",
          message: "O agente não respondeu em 1 minuto. Ele está ligado no computador da impressora? Fora do horário de funcionamento ele também não consulta.",
        });
      }
    }, 2500);
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      {browserTest ? (
        <AutoTicketPrinter job={browserTest} storeName={storeName} storePhone={storePhone} etaMinutes={etaMinutes} onDone={() => setBrowserTest(null)} />
      ) : null}

      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Printer className="h-5 w-5 text-slate-400" /> Impressão automática de comandas
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Imprime a comanda sozinha, sem ninguém apertar nada. Serve para qualquer impressora térmica (Elgin, Epson, Bematech…), por USB ou rede.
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
              mode === m.id ? "border-[#FF5A1F] bg-orange-50" : "border-slate-200 bg-white hover:bg-slate-50",
            )}
          >
            <p className="text-sm font-bold text-slate-900">{m.title}</p>
            <p className="mt-1 text-xs text-slate-600">{m.text}</p>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="Largura do papel">
          <div className="flex overflow-hidden rounded-xl border border-slate-300 text-sm font-semibold">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                aria-pressed={paperWidth === w}
                className={cn("flex-1 px-3 py-2.5", paperWidth === w ? "bg-[#FF5A1F] text-white" : "bg-white text-slate-600 hover:bg-slate-50")}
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
        <FormField label="Acentuação (agente)" hint="Se as letras acentuadas saírem trocadas no papel, mude.">
          <select
            value={codepage}
            onChange={(e) => setCodepage(Number(e.target.value) === 1252 ? 1252 : 850)}
            className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value={850}>Padrão (850)</option>
            <option value={1252}>Alternativa (1252)</option>
          </select>
        </FormField>
      </div>

      {error || localError ? <p className="text-xs text-red-600">{localError ?? error}</p> : null}
      <div className="flex justify-end">
        <Button onClick={save} disabled={isPending}>
          Salvar regra de impressão
        </Button>
      </div>

      {/* ------------------------- Agente (recomendado) ------------------------- */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900">Agente de impressão (recomendado)</p>
            <p className="text-xs text-slate-500">
              Programa pequeno instalado uma vez no computador da impressora. Roda sozinho com o Windows e não depende de navegador aberto.
            </p>
          </div>
          <span
            className={cn(
              "rounded-full px-3 py-1 text-xs font-bold",
              agent.online ? "bg-emerald-50 text-emerald-700" : agent.configured ? "bg-amber-50 text-amber-700" : "bg-slate-200 text-slate-600",
            )}
          >
            {agent.online ? "Online" : agent.configured ? `Offline (visto ${agoLabel(agent.lastSeenAt)})` : "Não instalado"}
          </span>
        </div>

        <ol className="space-y-3">
          <Step n={1}>
            No computador da impressora, instale o <b>driver da impressora</b> (USB) e confira que ela aparece em Configurações → Impressoras do Windows. Instale também o{" "}
            <b>Node.js (versão LTS)</b> em nodejs.org, se ainda não tiver.
          </Step>
          <Step n={2}>
            Baixe os 2 arquivos e salve <b>na mesma pasta</b> (por exemplo, <code className="rounded bg-white px-1 text-xs">C:\ImpressaoPedidos</code>):
            <div className="mt-2 flex flex-wrap gap-2">
              <a href="/print-agent/instalar.bat" download className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">
                <Download className="h-3.5 w-3.5" /> instalar.bat
              </a>
              <a href="/print-agent/agente-impressao.mjs" download className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">
                <Download className="h-3.5 w-3.5" /> agente-impressao.mjs
              </a>
            </div>
          </Step>
          <Step n={3}>
            Gere a chave do agente aqui:
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={generateKey} disabled={keyBusy}>
                {agent.configured ? "Gerar chave nova" : "Gerar chave"}
              </Button>
              {agentKey ? (
                <>
                  <code className="max-w-full break-all rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-slate-900">{agentKey}</code>
                  <Button size="sm" variant="outline" onClick={copyKey}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copiada" : "Copiar"}
                  </Button>
                </>
              ) : null}
            </div>
            {agentKey ? <p className="mt-1 text-xs text-amber-700">Guarde agora: por segurança a chave não é mostrada de novo.</p> : null}
            {keyError ? <p className="mt-1 text-xs text-red-600">{keyError}</p> : null}
          </Step>
          <Step n={4}>
            Dê <b>dois cliques em instalar.bat</b>. Ele pergunta o endereço do sistema (Enter), a chave, a impressora (USB: escolha da lista) e se quer imprimir um teste.
            Pronto: o agente já fica ligado e volta sozinho quando o Windows reiniciar.
          </Step>
          <Step n={5}>
            Salve a regra acima e use o botão abaixo para conferir o caminho completo (sistema → agente → papel).
          </Step>
        </ol>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={agentTest} disabled={test.phase === "waiting" || !agent.configured}>
            <Printer className="h-4 w-4" /> Imprimir teste pelo agente
          </Button>
          {test.phase !== "idle" ? (
            <span className={cn("text-xs", test.phase === "failed" ? "text-red-600" : test.phase === "done" ? "text-emerald-700" : "text-slate-600")}>{test.message}</span>
          ) : null}
        </div>
      </div>

      {/* ------------------- Alternativa: pelo navegador da cozinha ------------------- */}
      <details className="rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-bold text-slate-900">Alternativa sem instalar nada: pelo navegador da cozinha</summary>
        <div className="mt-3 space-y-3 text-sm text-slate-700">
          <p>
            O painel de Pedidos aberto no computador da impressora imprime as comandas. É mais frágil: precisa do Chrome aberto pelo atalho com{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">--kiosk-printing</code> (senão abre a janela de impressão a cada pedido) e a aba
            aberta o tempo todo. Com o agente online, o navegador não imprime (não duplica).
          </p>
          <ol className="space-y-3 rounded-lg border border-slate-200 p-3">
            <Step n={1}>
              <b>Instale a impressora no Windows</b> do computador da cozinha, com o driver do fabricante. Por <b>USB</b>: ligue o cabo e instale o driver. Por{" "}
              <b>Wi-Fi/rede</b>: em Configurações → Impressoras, adicione pelo IP. Deixe como <b>impressora padrão</b>, com o papel certo (58 ou 80 mm).
            </Step>
            <Step n={2}>
              <b>Feche todas as janelas do Chrome</b> e, na Área de Trabalho, clique com o botão direito → <b>Novo → Atalho</b>. No campo &quot;Local do item&quot;,
              cole (ajuste o caminho do Chrome se for diferente):
              <code className="mt-1 block break-all rounded bg-slate-100 p-2 text-xs">
                &quot;C:Program FilesGoogleChromeApplicationchrome.exe&quot; --kiosk-printing --user-data-dir=&quot;C:ChromeCozinha&quot; {panelOrigin}/admin/pedidos
              </code>
              Dê o nome &quot;Painel da Cozinha&quot;. Se preferir usar um atalho do Chrome que já existe: botão direito → Propriedades → Destino, e acrescente{" "}
              <code className="rounded bg-slate-100 px-1 text-xs">--kiosk-printing</code> depois das aspas finais.
            </Step>
            <Step n={3}>
              <b>Abra sempre o painel por esse atalho.</b> O <code className="rounded bg-slate-100 px-1 text-xs">--kiosk-printing</code> manda para a impressora padrão sem abrir a janela
              &quot;Imprimir&quot; a cada pedido. O <code className="rounded bg-slate-100 px-1 text-xs">--user-data-dir</code> faz o Chrome da cozinha ser separado: assim, abrir outro Chrome
              normal não atrapalha. Por ser um Chrome separado, <b>entre no painel de novo</b> nele uma única vez.
            </Step>
            <Step n={4}>
              Nesse Chrome, abra <b>Pedidos</b>, ligue a chave abaixo e clique em <b>Imprimir teste (navegador)</b>. Saiu direto na impressora, sem janela? Está certo. Se abriu a janela
              de impressão, o atalho não foi usado: feche todos os Chromes e abra de novo pelo atalho. Deixe a aba de Pedidos aberta durante o expediente.
            </Step>
          </ol>
          <div className="flex items-start justify-between gap-4 rounded-lg bg-slate-50 p-3">
            <div>
              <p className="font-bold text-slate-900">Este computador imprime as comandas (navegador)</p>
              <p className="text-xs text-slate-500">Vale só para este aparelho. Deixe desligado no celular.</p>
            </div>
            <Switch aria-label="Este computador imprime as comandas" checked={deviceOn} onCheckedChange={setDeviceOn} />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBrowserTest({ key: `test-${Date.now()}`, order: sampleOrderForPrint(), reason: "TEST", copies: 1, width: paperWidth })}
          >
            <Printer className="h-4 w-4" /> Imprimir teste (navegador)
          </Button>
        </div>
      </details>
    </section>
  );
}
