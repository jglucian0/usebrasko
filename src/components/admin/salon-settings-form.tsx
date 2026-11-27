"use client";

import { Pencil, Plus, QrCode, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { removeTableAction, saveDineInSettingsAction, saveTableAction, setTableActiveAction } from "@/actions/tables-admin";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import type { DineInSettings } from "@/core/store/dine-in-settings";
import { WAITER_METRICS, WAITER_METRIC_LABELS } from "@/core/tables/waiter-performance";
import type { TableBoardRow } from "@/infra/tables/tables";
import { cn } from "@/lib/utils";

import { FormField } from "./form-field";
import { isFormDirty, StickySaveBar } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";

const Card = ({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) => (
  <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <div>
      <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
    </div>
    {children}
  </section>
);

function Toggle({ label, text, checked, onChange, disabled }: { label: string; text: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-3", disabled && "opacity-60")}>
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">{text}</p>
      </div>
      <Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

/** Configurações do salão: liga o módulo, taxa de serviço, comissão, QR e o cadastro das mesas. */
export function SalonSettingsForm({ settings, tables }: { settings: DineInSettings; tables: TableBoardRow[] }) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const [form, setForm] = useState<DineInSettings>(settings);
  const [saved, setSaved] = useState<DineInSettings>(settings);
  const isDirty = isFormDirty(form, saved);
  /* Ligar/desligar o salão é em Módulos & Recursos (mesmo campo): acompanha o valor atual do servidor. */
  useEffect(() => {
    setForm((f) => ({ ...f, enabled: settings.enabled }));
    setSaved((f) => ({ ...f, enabled: settings.enabled }));
  }, [settings.enabled]);
  const [localError, setLocalError] = useState<string | null>(null);
  const set = <K extends keyof DineInSettings>(key: K, value: DineInSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const num = (key: "serviceFeePct" | "waiterCommissionPct" | "tableTimeAlertMinutes") => (e: React.ChangeEvent<HTMLInputElement>) =>
    set(key, e.target.value === "" ? (0 as never) : (Math.round(Number(e.target.value)) as never));

  function save() {
    setLocalError(null);
    if (form.serviceFeePct < 0 || form.serviceFeePct > 30) return setLocalError("Taxa de serviço: de 0 a 30%.");
    if (form.waiterCommissionPct < 0 || form.waiterCommissionPct > 50) return setLocalError("Comissão: de 0 a 50%.");
    if (form.tableTimeAlertMinutes < 15 || form.tableTimeAlertMinutes > 480) return setLocalError("Alerta de tempo: de 15 a 480 minutos.");
    run(
      () => saveDineInSettingsAction(form),
      () => {
        setSaved(form);
        setToast({ kind: "success", message: "Configurações do salão salvas." });
      },
    );
  }

  /* Cadastro de mesas */
  const [label, setLabel] = useState("");
  const [seats, setSeats] = useState("4");
  const [area, setArea] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState({ label: "", seats: "4", area: "" });

  function addTable() {
    run(
      () => saveTableAction({ label, seats: Number(seats), area: area || null }),
      () => {
        setLabel("");
        setToast({ kind: "success", message: "Mesa cadastrada." });
      },
    );
  }

  function saveEdit(id: string) {
    run(
      () => saveTableAction({ id, label: edit.label, seats: Number(edit.seats), area: edit.area || null }),
      () => setEditing(null),
    );
  }

  function remove(t: TableBoardRow) {
    if (!window.confirm(`Remover a mesa ${t.label}? Se ela tiver histórico, só será desativada.`)) return;
    run(
      () => removeTableAction({ tableId: t.id }),
      (d) => setToast({ kind: "success", message: d.deactivated ? "Mesa desativada (tem histórico)." : "Mesa removida." }),
    );
  }

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <Card title="Atendimento no salão" description="Mesas com QR Code, pedidos direto na cozinha e conta aberta por mesa. Fica desligado até você ativar.">
        <p className={cn("rounded-xl border p-3 text-sm", form.enabled ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800")}>
          {form.enabled ? "Salão ligado." : "Salão desligado."} Para ligar ou desligar, use a aba Módulos & Recursos.
        </p>

        <div className="space-y-3">
          <Toggle label="Cliente pede pelo QR da mesa" text="O cliente lê o QR, escolhe os itens e o pedido vai para a cozinha com o número da mesa." checked={form.qrOrdering} disabled={!form.enabled} onChange={(v) => set("qrOrdering", v)} />
          <Toggle
            label="O QR pode abrir a mesa"
            text="Desligado: o cliente só pede depois que a equipe abre a mesa (evita pedido de trote por quem só tem a foto do QR)."
            checked={form.qrOpensTable}
            disabled={!form.enabled || !form.qrOrdering}
            onChange={(v) => set("qrOpensTable", v)}
          />
          <Toggle label={'Botões "Chamar garçom" e "Pedir a conta"'} text="Aparecem no QR quando a mesa tem conta aberta; o aviso aparece no painel." checked={form.callWaiterEnabled} disabled={!form.enabled || !form.qrOrdering} onChange={(v) => set("callWaiterEnabled", v)} />
          <Toggle label="Cliente pode recusar a taxa de serviço" text="Na hora de fechar a conta a taxa pode ser retirada." checked={form.serviceFeeOptional} disabled={!form.enabled} onChange={(v) => set("serviceFeeOptional", v)} />
        </div>

        <div className="grid items-start gap-4 sm:grid-cols-3">
          <FormField label="Taxa de serviço" suffix="%" hint="0 = não cobra. Vale para contas abertas daqui para frente.">
            <Input type="number" inputMode="numeric" min={0} max={30} value={form.serviceFeePct} onChange={num("serviceFeePct")} className={inputCls} disabled={!form.enabled} />
          </FormField>
          <FormField label="Comissão do garçom" suffix="%" info="Percentual sobre o que o garçom vendeu. Aparece no desempenho e no acerto dos garçons." hint="0 = sem comissão.">
            <Input type="number" inputMode="numeric" min={0} max={50} value={form.waiterCommissionPct} onChange={num("waiterCommissionPct")} className={inputCls} disabled={!form.enabled} />
          </FormField>
          <FormField label="Alerta de tempo de mesa" suffix="min" hint="A mesa fica em vermelho no painel depois deste tempo.">
            <Input type="number" inputMode="numeric" min={15} max={480} value={form.tableTimeAlertMinutes} onChange={num("tableTimeAlertMinutes")} className={inputCls} disabled={!form.enabled} />
          </FormField>
        </div>

        <Toggle
          label="Imprimir a conferência ao pedir a conta"
          text="Quando o cliente ou o garçom pede a conta, a pré-conta (consumo, serviço e total, sem valor fiscal) sai na impressora do caixa. Precisa do agente de impressão conectado. Desligado, o botão Imprimir conferência continua na conta da mesa."
          checked={form.autoPrintPreBill}
          disabled={!form.enabled}
          onChange={(v) => set("autoPrintPreBill", v)}
        />

        <Toggle
          label="Avisar reservas pelo WhatsApp"
          text="Confirma e lembra 1 h antes, só se o cliente falou com a loja nas últimas 24 h (texto livre, sem custo). Fora disso nada é enviado."
          checked={form.reservationMessages}
          disabled={!form.enabled}
          onChange={(v) => set("reservationMessages", v)}
        />

        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-900">Métricas do desempenho dos garçons</p>
          <p className="text-xs text-slate-500">Marque o que aparece em Garçons (a comissão e o acerto continuam disponíveis).</p>
          <div className="flex flex-wrap gap-2">
            {WAITER_METRICS.map((m) => {
              const on = form.waiterMetrics.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  disabled={!form.enabled}
                  onClick={() => set("waiterMetrics", on ? form.waiterMetrics.filter((x) => x !== m) : WAITER_METRICS.filter((x) => x === m || form.waiterMetrics.includes(x)))}
                  className={cn("rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-60", on ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-600")}
                >
                  {WAITER_METRIC_LABELS[m]}
                </button>
              );
            })}
          </div>
        </div>

        {localError ? (
          <p role="alert" className="text-sm font-semibold text-red-600">
            {localError}
          </p>
        ) : null}

      </Card>

      <Card title="Mesas" description="Cadastre as mesas e imprima o QR Code de cada uma para colar na mesa.">
        <div className="grid items-start gap-3 sm:grid-cols-[1fr_6rem_1fr_auto]">
          <FormField label="Nome da mesa" hint='Ex.: 1, 12, "Varanda 3".'>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={20} className={inputCls} />
          </FormField>
          <FormField label="Lugares">
            <Input type="number" inputMode="numeric" min={1} max={40} value={seats} onChange={(e) => setSeats(e.target.value)} className={inputCls} />
          </FormField>
          <FormField label="Ambiente" hint="Opcional: agrupa no painel.">
            <Input value={area} onChange={(e) => setArea(e.target.value)} maxLength={40} placeholder="Salão, Varanda…" className={inputCls} />
          </FormField>
          <div className="sm:pt-7">
            <Button type="button" onClick={addTable} disabled={isPending || !label.trim()} className="w-full sm:w-auto">
              <Plus className="mr-1 h-4 w-4" /> Adicionar
            </Button>
          </div>
        </div>

        {tables.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma mesa cadastrada ainda.</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {tables.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 p-3">
                  {editing === t.id ? (
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[1fr_5rem_1fr_auto]">
                      <Input aria-label="Nome" value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} className={inputCls} />
                      <Input aria-label="Lugares" type="number" min={1} max={40} value={edit.seats} onChange={(e) => setEdit({ ...edit, seats: e.target.value })} className={inputCls} />
                      <Input aria-label="Ambiente" value={edit.area} onChange={(e) => setEdit({ ...edit, area: e.target.value })} className={inputCls} />
                      <div className="flex gap-2">
                        <Button type="button" onClick={() => saveEdit(t.id)} disabled={isPending}>
                          Salvar
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm font-extrabold text-slate-900", !t.isActive && "text-slate-400 line-through")}>Mesa {t.label}</p>
                        <p className="text-xs text-slate-500">
                          {t.seats} lugares{t.area ? ` • ${t.area}` : ""}
                          {!t.isActive ? " • desativada" : ""}
                        </p>
                      </div>
                      <Switch
                        aria-label={`Mesa ${t.label} ativa`}
                        checked={t.isActive}
                        disabled={isPending}
                        onCheckedChange={(v) => run(() => setTableActiveAction({ tableId: t.id, isActive: v }))}
                      />
                      <Link href={`/admin/mesas/qr?mesa=${t.id}`} target="_blank" className="flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700">
                        <QrCode className="h-4 w-4" /> QR
                      </Link>
                      <button
                        type="button"
                        aria-label={`Editar mesa ${t.label}`}
                        onClick={() => {
                          setEditing(t.id);
                          setEdit({ label: t.label, seats: String(t.seats), area: t.area ?? "" });
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" aria-label={`Remover mesa ${t.label}`} onClick={() => remove(t)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <Link href="/admin/mesas/qr" target="_blank" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">
              <QrCode className="h-4 w-4" /> Imprimir todos os QR Codes
            </Link>
          </>
        )}
      </Card>
      <StickySaveBar
        isDirty={isDirty}
        isPending={isPending}
        error={error}
        onDiscard={() => {
          setForm(saved);
          setLocalError(null);
        }}
        onSave={save}
        message="Alterações não salvas em Salão & Mesas"
      />
    </div>
  );
}
