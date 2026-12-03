import type { Metadata } from "next";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { OPERATOR_ACTIONS, type OperatorAction } from "@/core/super-admin/audit";
import { listOperatorActions } from "@/infra/super-admin/audit";
import { requireOperator } from "@/infra/super-admin/guard";

export const metadata: Metadata = { title: "Registro | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function OperatorLogPage() {
  const session = await requireOperator();
  const rows = await listOperatorActions();

  return (
    <SuperAdminShell email={session.email} active="registro">
      <h1 className="mb-4 text-xl font-bold text-white">Registro do operador</h1>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-400">Nada registrado ainda.</p>
      ) : (
        <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#1B1F24]">
          {rows.map((r) => (
            <li key={r.id} className="space-y-0.5 p-3 text-sm">
              <p className="font-semibold text-white">
                {OPERATOR_ACTIONS[r.action as OperatorAction] ?? r.action}
                {r.tenantSlug ? <span className="text-slate-300"> · {r.tenantSlug}</span> : null}
              </p>
              <p className="text-xs text-slate-400">
                {when.format(r.createdAt)} · {r.operatorEmail}
                {r.ip ? ` · ${r.ip}` : ""}
              </p>
              {Object.keys(r.details).length > 0 ? (
                <p className="break-words text-xs text-slate-500">{Object.entries(r.details).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SuperAdminShell>
  );
}
