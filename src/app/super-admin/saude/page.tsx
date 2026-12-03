import type { Metadata } from "next";

import { HealthCheckButton } from "@/components/super-admin/health-check-button";
import { HEALTH_DOT, HEALTH_LABEL } from "@/components/super-admin/health-dot";
import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { operatorAlertRecipients } from "@/core/super-admin/alerts";
import type { HealthLevel } from "@/core/super-admin/health";
import { listHeartbeats, listOpenAlerts } from "@/infra/super-admin/alerts";
import { requireOperator } from "@/infra/super-admin/guard";
import { loadStoresHealth } from "@/infra/super-admin/health";

export const metadata: Metadata = { title: "Saúde | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const ORDER: Record<HealthLevel, number> = { DOWN: 0, WARN: 1, OK: 2, OFF: 3 };
const JOBS = { whatsappFollowups: "Mensagens automáticas", saiposRetry: "Reenvio à Saipos", tokenCheck: "Teste dos tokens" } as Record<string, string>;

export default async function HealthPage() {
  const session = await requireOperator();
  const [stores, alerts, beats] = await Promise.all([loadStoresHealth(), listOpenAlerts(), listHeartbeats()]);
  const emailReady = Boolean(process.env.RESEND_API_KEY) && operatorAlertRecipients(process.env).length > 0;

  return (
    <SuperAdminShell email={session.email} active="saude">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white">Saúde das lojas</h1>
        <HealthCheckButton />
      </div>

      {!emailReady ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
          Os avisos por e-mail estão desligados: defina RESEND_API_KEY neste ambiente.
        </p>
      ) : null}

      <section className="mb-6 rounded-2xl border border-white/10 bg-[#1B1F24] p-4">
        <h2 className="mb-2 text-sm font-bold text-white">Problemas abertos</h2>
        {alerts.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhum.</p>
        ) : (
          <ul className="space-y-2">
            {alerts.map((a) => (
              <li key={a.key} className="text-sm text-slate-200">
                <span className="font-semibold">{a.tenantSlug ?? "Plataforma"}:</span> {a.message}
                <span className="block text-xs text-slate-500">
                  desde {when.format(a.firstSeenAt)}
                  {a.notifiedAt ? ` · avisado em ${when.format(a.notifiedAt)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 border-t border-white/10 pt-2 text-xs text-slate-500">
          {beats.length === 0
            ? "Nenhum agendamento registrado ainda (eles só rodam no horário das lojas)."
            : beats.map((b) => `${JOBS[b.job] ?? b.job}: ${when.format(b.lastRunAt)}`).join(" · ")}
        </p>
      </section>

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[...stores]
          .sort((a, b) => ORDER[a.level] - ORDER[b.level])
          .map((store) => (
            <li key={store.tenantId} id={store.slug} className="rounded-2xl border border-white/10 bg-[#1B1F24] p-4">
              <p className="flex items-center gap-2 font-semibold text-white">
                <span className={`h-2.5 w-2.5 rounded-full ${HEALTH_DOT[store.level]}`} aria-hidden />
                {store.name}
                <span className="ml-auto text-xs font-semibold text-slate-400">{store.suspended ? "Suspensa" : HEALTH_LABEL[store.level]}</span>
              </p>
              <dl className="mt-3 space-y-2">
                {store.items.map((item) => (
                  <div key={item.id} className="flex items-start gap-2 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${HEALTH_DOT[item.level]}`} aria-label={HEALTH_LABEL[item.level]} />
                    <div>
                      <dt className="text-xs text-slate-500">{item.label}</dt>
                      <dd className="text-slate-200">{item.detail}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </li>
          ))}
      </ul>
    </SuperAdminShell>
  );
}
