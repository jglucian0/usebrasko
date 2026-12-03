import type { Metadata } from "next";

import { HEALTH_DOT, HEALTH_LABEL } from "@/components/super-admin/health-dot";
import { MarketingTestForm } from "@/components/super-admin/marketing-test-form";
import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { DELIVERY_STATUS_LABEL } from "@/core/marketing/delivery";
import { TEMPLATE_SPECS } from "@/core/whatsapp/templates";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { loadMarketingStatus } from "@/infra/marketing/readiness";
import { requireOperator } from "@/infra/super-admin/guard";
import { listRecentTests } from "@/infra/super-admin/marketing-test";
import { hasWhatsAppChannel } from "@/infra/whatsapp/channel";
import { formatCents } from "@/lib/utils";

export const metadata: Metadata = { title: "Marketing | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const card = "rounded-2xl border border-white/10 bg-[#1B1F24] p-4";

export default async function SuperMarketingPage() {
  const session = await requireOperator();
  const stores = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).orderBy(tenants.name);
  const rows = await Promise.all(
    stores.map(async (store) => ({ ...store, hasNumber: await hasWhatsAppChannel(store.id), status: await loadMarketingStatus(store.id) })),
  );
  const tests = await listRecentTests(stores.map((s) => s.id));
  const nameOf = new Map(stores.map((s) => [s.id, s.name]));
  const pending = rows.some((r) => r.status === null);

  return (
    <SuperAdminShell email={session.email} active="marketing">
      <h1 className="mb-4 text-xl font-bold text-white">Mensagens automáticas</h1>

      {pending ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
          O registro de entrega ainda não existe neste ambiente: rode db:migrate-marketing-delivery.
        </p>
      ) : null}

      <section className={`${card} mb-6`}>
        <h2 className="mb-3 text-sm font-bold text-white">Disparo de teste</h2>
        <MarketingTestForm
          stores={rows.filter((r) => r.hasNumber).map((r) => ({ id: r.id, label: r.name }))}
          templates={TEMPLATE_SPECS.map((t) => ({ id: t.key, label: t.title }))}
        />
        {tests.length > 0 ? (
          <ul className="mt-4 space-y-1 border-t border-white/10 pt-3 text-sm text-slate-200">
            {tests.map((t) => (
              <li key={t.id}>
                {when.format(t.sentAt)} · {nameOf.get(t.tenantId)} · {t.template} para {t.phone}: <strong>{DELIVERY_STATUS_LABEL[t.status]}</strong>
                {t.status === "FAILED" ? <span className="text-red-300"> ({t.errorCode ? `#${t.errorCode} ` : ""}{t.errorText})</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <ul className="grid gap-3 lg:grid-cols-2">
        {rows.map((store) => (
          <li key={store.id} className={card}>
            <p className="flex items-center gap-2 font-semibold text-white">
              <span className={`h-2.5 w-2.5 rounded-full ${HEALTH_DOT[store.status?.readiness.level ?? "OFF"]}`} aria-hidden />
              {store.name}
              <span className="ml-auto text-xs font-semibold text-slate-400">{HEALTH_LABEL[store.status?.readiness.level ?? "OFF"]}</span>
            </p>
            {store.status ? (
              <>
                <p className="mt-1 text-sm text-slate-300">{store.status.readiness.headline}</p>
                <dl className="mt-3 space-y-2">
                  {store.status.readiness.items.map((item) => (
                    <div key={item.id} className="flex items-start gap-2 text-sm">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${HEALTH_DOT[item.level]}`} aria-label={HEALTH_LABEL[item.level]} />
                      <div>
                        <dt className="text-xs text-slate-500">{item.label}</dt>
                        <dd className="text-slate-200">{item.detail}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 border-t border-white/10 pt-2 text-xs text-slate-400">
                  30 dias: {store.status.report.totals.accepted} aceitas · {store.status.report.totals.delivered} entregues · {store.status.report.totals.read} lidas ·{" "}
                  {store.status.report.totals.failed} falhas · {store.status.report.orders} pedidos em até 72 h ({formatCents(store.status.report.revenueCents)})
                </p>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </SuperAdminShell>
  );
}
