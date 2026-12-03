"use client";

import { useState, type ReactNode } from "react";

import type { AdminMarketing } from "@/actions/admin";
import type { SalesBySource } from "@/infra/marketing/attribution";
import type { FunnelReport } from "@/infra/marketing/funnel-report";
import type { RatingReport } from "@/infra/marketing/rating-report";
import type { RecoveryReport } from "@/infra/marketing/recovery-report";

import { CampaignLinks, type CampaignCoupon } from "./campaign-links";
import { FunnelCard, ProductSalesCard } from "./funnel-report";
import { MarketingForm } from "./marketing-form";
import { RatingCard, RecoveryCard, SalesBySourceCard } from "./marketing-reports";
import { PageHeader } from "./page-header";
import { TabBar } from "./tab-bar";

type TabId = "overview" | "rescue" | "sources" | "links";

const TABS = [
  { id: "overview", label: "Visão Geral & Funil" },
  { id: "rescue", label: "Resgate Automático" },
  { id: "sources", label: "Origem & Produtos" },
  { id: "links", label: "Links & QR Code" },
] as const;

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <p className="text-2xl font-extrabold text-slate-900">{value.toLocaleString("pt-BR")}</p>
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function Unavailable() {
  return <p className="py-16 text-center text-sm text-slate-500">Indisponível.</p>;
}

/**
 * Marketing em três abas: análise (visão geral, origem e produtos) separada da configuração (resgate automático).
 * As abas ficam todas montadas: o formulário do resgate mantém o que foi digitado ao trocar de aba.
 */
export function MarketingTabs({
  data,
  funnel,
  recovery,
  sales,
  coupons,
  ratings,
  delivery,
}: {
  /** Quadro de entrega das mensagens, montado no servidor. */
  delivery?: ReactNode;
  ratings: RatingReport | null;
  /** Cupons ativos para qualquer cliente, para o link de campanha. */
  coupons: CampaignCoupon[];
  data: AdminMarketing | null;
  funnel: FunnelReport | null;
  recovery: RecoveryReport | null;
  sales: SalesBySource[];
}) {
  const [tab, setTab] = useState<TabId>("overview");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing"
        description="Resultados do cardápio e das campanhas, e o resgate automático de clientes que pediram e sumiram."
        tabs={<TabBar tabs={TABS} value={tab} onChange={setTab} label="Seções do marketing" />}
      />

      <div role="tabpanel" hidden={tab !== "overview"} className="space-y-6">
        {data ? (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Mensagens enviadas" value={data.stats.sent30d} hint="últimos 30 dias" />
            <Kpi label="Viraram pedido" value={data.stats.converted30d} hint="cupom usado e pago" />
            <Kpi label="Clientes em risco" value={data.stats.atRisk} hint="pararam de pedir" />
            <Kpi label="Clientes fãs" value={data.stats.fans} hint="4+ pedidos em 60 dias" />
          </section>
        ) : null}
        {delivery}
        {funnel ? <FunnelCard report={funnel} /> : null}
        {ratings ? <RatingCard report={ratings} /> : null}
        {recovery ? <RecoveryCard recovery={recovery} /> : null}
        {!data && !funnel && !recovery ? <Unavailable /> : null}
      </div>

      <div role="tabpanel" hidden={tab !== "rescue"}>
        {data ? <MarketingForm data={data} /> : <Unavailable />}
      </div>

      <div role="tabpanel" hidden={tab !== "sources"} className="space-y-6">
        <SalesBySourceCard sales={sales} days={recovery?.days ?? funnel?.days ?? 30} />
        {funnel ? <ProductSalesCard report={funnel} /> : <Unavailable />}
      </div>

      <div role="tabpanel" hidden={tab !== "links"}>
        <CampaignLinks coupons={coupons} />
      </div>
    </div>
  );
}
