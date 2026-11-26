"use client";

import { CalendarClock, Check, Phone, Users, X } from "lucide-react";
import { useState } from "react";

import { closeReservationAction, createReservationAction, seatReservationAction } from "@/actions/tables-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RESERVATION_GRACE_MS } from "@/core/tables/table-status";
import type { ReservationRow } from "@/infra/tables/reservations";
import type { TableBoardRow } from "@/infra/tables/tables";
import { formatPhone } from "@/lib/utils";

import { FormField } from "./form-field";

const inputCls = "border-slate-300 bg-white text-slate-900";

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Reservas: lista (chegou / cancelar / não veio) e formulário de nova reserva. A mesa fica "reservada" perto do horário. */
export function ReservationsPanel({
  reservations,
  tables,
  now,
  onChanged,
}: {
  reservations: ReservationRow[];
  tables: TableBoardRow[];
  now: number;
  onChanged: () => Promise<void> | void;
}) {
  const active = tables.filter((t) => t.isActive);
  const [tableId, setTableId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [guests, setGuests] = useState("2");
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Não foi possível concluir.");
      else after?.();
    } catch {
      setError("Sem conexão.");
    }
    await onChanged();
    setBusy(null);
  }

  function create(event: React.FormEvent) {
    event.preventDefault();
    const when_ = new Date(when);
    if (!tableId) return setError("Escolha a mesa.");
    if (Number.isNaN(when_.getTime())) return setError("Informe o dia e a hora.");
    void act(
      "create",
      () => createReservationAction({ tableId, customerName: name, phone: phone || null, guests: Number(guests), reservedFor: when_.toISOString(), notes: notes || null }),
      () => {
        setName("");
        setPhone("");
        setNotes("");
        setWhen("");
      },
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
          <CalendarClock className="h-5 w-5 text-slate-400" /> Reservas
        </h2>
        <p className="text-sm text-slate-500">A mesa aparece como reservada 1 h antes e segura o horário por 30 min de tolerância. Cada reserva ocupa a mesa por 2 h.</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm font-semibold text-red-600">
          {error}
        </p>
      ) : null}

      {reservations.length === 0 ? (
        <p className="py-2 text-sm text-slate-500">Nenhuma reserva ativa.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {reservations.map((r) => {
            const late = now > new Date(r.reservedFor).getTime() + RESERVATION_GRACE_MS;
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-bold text-slate-900">
                    Mesa {r.tableLabel} • {timeLabel(r.reservedFor)} {late ? <span className="text-red-600">(atrasada)</span> : null}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                    <span>{r.customerName}</span>
                    <span className="flex items-center gap-1">
                      <Users className="h-3 w-3" /> {r.guests}
                    </span>
                    {r.phone ? (
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {formatPhone(r.phone)}
                      </span>
                    ) : null}
                    {r.notes ? <span className="italic">{r.notes}</span> : null}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy === r.id} onClick={() => act(r.id, () => seatReservationAction({ reservationId: r.id }))}>
                    <Check className="h-4 w-4" /> Chegou
                  </Button>
                  {late ? (
                    <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r.id, () => closeReservationAction({ reservationId: r.id, status: "NO_SHOW" }))}>
                      Não veio
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r.id, () => closeReservationAction({ reservationId: r.id, status: "CANCELED" }))}>
                    <X className="h-4 w-4" /> Cancelar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={create} className="space-y-4 rounded-xl bg-slate-50 p-4">
        <h3 className="text-sm font-bold text-slate-900">Nova reserva</h3>
        <fieldset disabled={busy === "create"} className="grid items-start gap-4 sm:grid-cols-3">
          <FormField label="Mesa">
            <select value={tableId} onChange={(e) => setTableId(e.target.value)} required className={`h-10 w-full rounded-md border px-3 text-sm ${inputCls}`}>
              <option value="">Escolha…</option>
              {active.map((t) => (
                <option key={t.id} value={t.id}>
                  Mesa {t.label} ({t.seats} lugares)
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Dia e hora">
            <Input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required />
          </FormField>
          <FormField label="Pessoas">
            <Input className={inputCls} type="number" inputMode="numeric" min={1} max={40} value={guests} onChange={(e) => setGuests(e.target.value)} required />
          </FormField>
          <FormField label="Nome">
            <Input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </FormField>
          <FormField label="Celular (opcional)">
            <Input className={inputCls} type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(44) 99999-9999" />
          </FormField>
          <FormField label="Observação (opcional)">
            <Input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="aniversário, cadeirão…" />
          </FormField>
        </fieldset>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy === "create"}>
            Reservar mesa
          </Button>
        </div>
      </form>
    </section>
  );
}
