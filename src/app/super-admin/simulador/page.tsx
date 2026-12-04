import type { Metadata } from "next";
import Link from "next/link";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { TurnSimulatorChat } from "@/components/super-admin/turn-simulator-chat";
import { WhatsappSimulator } from "@/components/super-admin/whatsapp-simulator";
import { requireOperator } from "@/infra/super-admin/guard";
import { listTenantsOverview } from "@/infra/super-admin/tenants";
import { loadStoreSimulation } from "@/infra/super-admin/whatsapp-simulator";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Simulador de WhatsApp | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuperAdminSimulatorPage({ searchParams }: { searchParams: Promise<{ loja?: string | string[] }> }) {
  const session = await requireOperator();
  const raw = (await searchParams).loja;
  const stores = await listTenantsOverview();
  const selected = stores.find((s) => s.slug === raw) ?? stores[0] ?? null;
  const data = selected ? await loadStoreSimulation(selected.id) : null;

  return (
    <SuperAdminShell email={session.email} active="simulador">
      <p className="mb-4 text-sm text-slate-400">Como a conversa de cada loja chega ao cliente, com os dados atuais dela. Nada é enviado ao cliente nem gravado na loja.</p>
      <nav aria-label="Escolher loja" className="mb-4 flex flex-wrap gap-2">
        {stores.map((s) => (
          <Link
            key={s.id}
            href={`/super-admin/simulador?loja=${encodeURIComponent(s.slug)}`}
            aria-current={s.id === selected?.id ? "page" : undefined}
            className={cn("rounded-lg border px-3 py-1.5 text-sm font-semibold", s.id === selected?.id ? "border-[#FF5A1F] text-white" : "border-white/10 text-slate-400 hover:text-white")}
          >
            {s.name}
          </Link>
        ))}
      </nav>
      {data && selected ? (
        <div className="space-y-4">
          <TurnSimulatorChat key={selected.id} tenantId={selected.id} />
          <WhatsappSimulator data={data} />
        </div>
      ) : (
        <p className="text-sm text-slate-400">Nenhuma loja para simular.</p>
      )}
    </SuperAdminShell>
  );
}
