import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AdminShell } from "@/components/admin/admin-shell";
import { NfeImporter } from "@/components/admin/inventory/nfe-importer";
import { PageHeader } from "@/components/admin/page-header";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadIngredients } from "@/infra/inventory/stock";
import { loadPendingDrafts } from "@/infra/receipts/drafts";
import { loadOwnerPhone } from "@/infra/receipts/whatsapp-intake";

export const metadata: Metadata = { title: "Importar XML | Estoque | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ImportNfePage() {
  const session = await requireOwner();
  const [allIngredients, ownerPhone, drafts] = await Promise.all([loadIngredients(session.tenantId), loadOwnerPhone(session.tenantId), loadPendingDrafts(session.tenantId, 10)]);
  const ingredients = allIngredients.filter((i) => i.active);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader
          title="Importar XML de compra"
          description="Suba o XML da NF-e, vincule cada item a um insumo (o vínculo fica salvo por fornecedor) e confirme: o estoque, o custo médio e a compra no financeiro são atualizados juntos."
          actions={
            <Link href="/admin/estoque" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" /> Voltar ao estoque
            </Link>
          }
        />
        {ingredients.length === 0 ? (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
            Cadastre os insumos antes de importar notas: <Link href="/admin/estoque" className="font-semibold underline">ir para Estoque</Link>.
          </p>
        ) : null}
        {drafts.length > 0 ? (
          <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-900">Notinhas aguardando conferência</p>
            <ul className="space-y-1 text-sm">
              {drafts.map((d) => (
                <li key={d.id}>
                  <Link href={`/admin/estoque/conferir/${d.id}`} className="font-semibold text-amber-900 underline">
                    {d.merchantName || "Notinha"} — R$ {(d.totalCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          {ownerPhone ? `Notinhas aceitas do telefone do proprietário (final ${ownerPhone.slice(-4)}).` : "Para enviar notinhas pelo WhatsApp, cadastre o telefone do proprietário."}{" "}
          <a href="/admin/config?aba=loja" className="font-semibold text-slate-900 underline">
            Alterar em Configurações → Contatos & WhatsApp da loja
          </a>
        </p>
        <NfeImporter ingredients={ingredients.map((i) => ({ id: i.id, name: i.name, baseUnit: i.baseUnit }))} />
      </div>
    </AdminShell>
  );
}
