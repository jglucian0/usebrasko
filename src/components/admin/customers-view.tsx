"use client";

import { Ban, ChevronLeft, ChevronRight, Loader2, Search, StickyNote } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, useTransition } from "react";

import { saveCustomerCrm } from "@/actions/customers-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { AdminCustomerRow, AdminCustomersPage } from "@/infra/db/customers-admin";
import { unitWording } from "@/core/loyalty/voice";
import { usePanelBrand } from "@/components/admin/panel-brand-context";
import { cn, formatCents, formatPhone } from "@/lib/utils";

import { PageHeader } from "./page-header";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });

function pageHref(query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/admin/clientes?${qs}` : "/admin/clientes";
}

/** Edição da observação interna e do bloqueio de um cliente. */
function CrmEditor({ customer, onDone }: { customer: AdminCustomerRow; onDone: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState(customer.internalNote ?? "");
  const [blocked, setBlocked] = useState(customer.isBlocked);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const r = await saveCustomerCrm({ customerId: customer.id, internalNote: note, isBlocked: blocked }).catch(() => null);
      if (!r) return setError("Sem conexão. Tente de novo.");
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone();
    });
  }

  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <label className="block text-xs font-semibold text-slate-600" htmlFor={`note-${customer.id}`}>
        Observação interna (só a equipe vê)
      </label>
      <textarea
        id={`note-${customer.id}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        rows={3}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
        placeholder="Ex.: prefere sem cebola; já pediu estorno duas vezes."
      />
      <div className="flex items-center justify-between gap-4 rounded-xl bg-white p-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Bloquear pedidos deste cliente</p>
          <p className="text-xs text-slate-500">Ele não consegue finalizar novos pedidos (site e WhatsApp).</p>
        </div>
        <Switch aria-label="Bloquear cliente" checked={blocked} onCheckedChange={setBlocked} />
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="border-slate-300 text-slate-700" onClick={onDone} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={save} disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Salvar
        </Button>
      </div>
    </div>
  );
}

/** CRM: clientes com busca (nome/telefone), métricas, observação interna e bloqueio. Paginado no servidor. */
export function CustomersView({ data }: { data: AdminCustomersPage }) {
  const router = useRouter();
  const points = unitWording(usePanelBrand().loyalty?.unitLabel);
  const [query, setQuery] = useState(data.query);
  const [editingId, setEditingId] = useState<string | null>(null);
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
  const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const to = Math.min(data.total, data.page * data.pageSize);

  return (
    <div className="space-y-5">
      <PageHeader title="Clientes" description={`Quem pede na loja: histórico de compras, saldo de ${points.unit} e observações internas.`} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(pageHref(query.trim(), 1));
        }}
        className="flex flex-wrap items-center gap-2"
        role="search"
      >
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome ou telefone…"
            className="border-slate-200 bg-white pl-9"
            aria-label="Buscar cliente"
            maxLength={60}
          />
        </div>
        <Button type="submit" variant="outline" className="border-slate-200 text-slate-700">
          Buscar
        </Button>
        {data.query ? (
          <Button asChild variant="ghost" className="text-slate-600">
            <Link href="/admin/clientes">Limpar</Link>
          </Button>
        ) : null}
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {data.rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500">
            {data.query ? "Nenhum cliente encontrado para essa busca." : "Nenhum cliente cadastrado ainda."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Cliente</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Pedidos</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total gasto</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Ticket médio</th>
                  <th className="px-3 py-2.5 font-semibold">Último pedido</th>
                  <th className="px-3 py-2.5 text-right font-semibold">{points.Unit}</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Obs.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((c) => (
                  <Fragment key={c.id}>
                    <tr className={cn(c.isBlocked && "bg-rose-50/50")}>
                      <td className="px-4 py-3">
                        <p className="flex items-center gap-2 font-semibold text-slate-900">
                          {c.name}
                          {c.isBlocked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                              <Ban className="h-3 w-3" /> Bloqueado
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">{formatPhone(c.phone.replace(/^55/, ""))}</p>
                        {c.internalNote && editingId !== c.id ? (
                          <p className="mt-1 flex items-start gap-1 text-xs text-amber-700">
                            <StickyNote className="mt-0.5 h-3 w-3 shrink-0" /> <span className="line-clamp-2">{c.internalNote}</span>
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-right">{c.orders}</td>
                      <td className="px-3 py-3 text-right font-semibold">{formatCents(c.totalSpentCents)}</td>
                      <td className="px-3 py-3 text-right">{c.orders > 0 ? formatCents(c.averageTicketCents) : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3">{c.lastOrderAt ? dateFmt.format(new Date(c.lastOrderAt)) : "—"}</td>
                      <td className="px-3 py-3 text-right">{c.milesBalance.toLocaleString("pt-BR")}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-slate-300 text-slate-700"
                          onClick={() => setEditingId(editingId === c.id ? null : c.id)}
                        >
                          {editingId === c.id ? "Fechar" : "Editar"}
                        </Button>
                      </td>
                    </tr>
                    {editingId === c.id ? (
                      <tr key={`${c.id}-edit`}>
                        <td colSpan={7} className="px-4 pb-4">
                          <CrmEditor customer={c} onDone={() => setEditingId(null)} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <nav className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600" aria-label="Paginação">
        <p>
          {from}–{to} de {data.total.toLocaleString("pt-BR")} {data.total === 1 ? "cliente" : "clientes"}
        </p>
        <div className="flex items-center gap-2">
          {data.page > 1 ? (
            <Button asChild variant="outline" size="sm" className="border-slate-200 text-slate-700">
              <Link href={pageHref(data.query, data.page - 1)}>
                <ChevronLeft className="h-4 w-4" /> Anterior
              </Link>
            </Button>
          ) : null}
          <span className="px-1 font-semibold">
            Página {data.page} de {lastPage}
          </span>
          {data.page < lastPage ? (
            <Button asChild variant="outline" size="sm" className="border-slate-200 text-slate-700">
              <Link href={pageHref(data.query, data.page + 1)}>
                Próxima <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
