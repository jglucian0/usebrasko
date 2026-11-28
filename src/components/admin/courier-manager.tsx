"use client";

import { Bike, KeyRound, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";

import { createCourier, deleteCourier, resetCourierPassword, setCourierActive, type AdminCourier } from "@/actions/couriers-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatPhone } from "@/lib/utils";

import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";

function CourierRow({ courier, onToast }: { courier: AdminCourier; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");

  function toggle(isActive: boolean) {
    run(async () => {
      const result = await setCourierActive({ id: courier.id, isActive });
      onToast(result.ok ? { kind: "success", message: isActive ? "Acesso ativado." : "Acesso desativado." } : { kind: "error", message: result.error });
      return result;
    });
  }

  function remove() {
    if (!window.confirm(`Excluir entregador ${courier.name}? O cadastro e o acesso dele são apagados e não dá para desfazer.`)) return;
    run(async () => {
      const result = await deleteCourier({ id: courier.id });
      onToast(result.ok ? { kind: "success", message: `${courier.name} excluído.` } : { kind: "error", message: result.error });
      return result;
    });
  }

  function reset(event: React.FormEvent) {
    event.preventDefault();
    run(async () => {
      const result = await resetCourierPassword({ id: courier.id, password });
      if (result.ok) {
        setPassword("");
        setResetting(false);
        onToast({ kind: "success", message: `Senha de ${courier.name} trocada. Ele entra de novo com a senha nova.` });
      } else onToast({ kind: "error", message: result.error });
      return result;
    });
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{courier.name}</p>
          <p className="truncate text-xs text-slate-500">
            {formatPhone(courier.phone)} • {courier.deliveredToday} {courier.deliveredToday === 1 ? "entrega" : "entregas"} hoje
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" size="sm" variant="outline" onClick={() => setResetting((v) => !v)}>
            <KeyRound className="h-4 w-4" /> Nova senha
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={remove} disabled={isPending} aria-label={`Excluir entregador ${courier.name}`} className="border-red-200 text-red-700 hover:bg-red-50">
            <Trash2 className="h-4 w-4" />
          </Button>
          <Switch aria-label={`Acesso de ${courier.name}`} checked={courier.isActive} disabled={isPending} onCheckedChange={toggle} />
        </div>
      </div>
      {resetting ? (
        <form onSubmit={reset} className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
          <div className="min-w-[200px] flex-1">
            <FormField label="Nova senha" hint="Mínimo de 6 caracteres.">
              <Input className={inputCls} type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} maxLength={100} required autoComplete="off" />
            </FormField>
          </div>
          <Button type="submit" size="sm" disabled={isPending}>
            Salvar
          </Button>
        </form>
      ) : null}
    </li>
  );
}

/** Entregadores próprios: contas que entram só no app /entregador (não veem cardápio, finanças nem configurações). */
export function CourierManager({ couriers }: { couriers: AdminCourier[] }) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  function create(event: React.FormEvent) {
    event.preventDefault();
    run(
      () => createCourier({ name, phone, password }),
      () => {
        setName("");
        setPhone("");
        setPassword("");
        setToast({ kind: "success", message: "Entregador cadastrado. Passe o celular e a senha para ele entrar no app." });
      },
    );
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Bike className="h-5 w-5 text-slate-400" /> Entregadores (app do entregador)
        </h2>
        <p className="text-xs text-slate-500">
          O entregador entra em <b>/entregador</b> pelo celular (pode instalar como app: menu do navegador → &quot;Instalar app&quot; ou &quot;Adicionar à tela inicial&quot;), com o
          celular e a senha daqui. Ele só vê as entregas prontas para sair. Desativar bloqueia o acesso na hora.
        </p>
      </div>

      {couriers.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">Nenhum entregador cadastrado.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {couriers.map((c) => (
            <CourierRow key={`${c.id}-${c.isActive}`} courier={c} onToast={setToast} />
          ))}
        </ul>
      )}

      <form onSubmit={create} className="space-y-4 rounded-xl bg-slate-50 p-4">
        <h3 className="text-sm font-bold text-slate-900">Novo entregador</h3>
        <fieldset disabled={isPending} className="grid items-start gap-4 sm:grid-cols-3">
          <FormField label="Nome">
            <Input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </FormField>
          <FormField label="Celular (com DDD)" hint="É o usuário do login.">
            <Input className={inputCls} type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="(44) 99999-9999" />
          </FormField>
          <FormField label="Senha" hint="Mínimo de 6 caracteres.">
            <Input className={inputCls} type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} maxLength={100} autoComplete="off" />
          </FormField>
        </fieldset>
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
        <div className="flex justify-end">
          <Button type="submit" disabled={isPending}>
            Cadastrar entregador
          </Button>
        </div>
      </form>
    </section>
  );
}
