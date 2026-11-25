import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminShell } from "@/components/admin/admin-shell";
import { ReceiptReview, type ReviewItem } from "@/components/admin/inventory/receipt-review";
import { PageHeader } from "@/components/admin/page-header";
import { suggestIngredientLink, supplierMappingKey } from "@/core/fiscal/receipt-approval";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadReceiptDraft, loadSavedMappings } from "@/infra/receipts/drafts";
import { loadIngredients } from "@/infra/inventory/stock";

export const metadata: Metadata = { title: "Conferir notinha | Estoque | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ReviewReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireOwner();
  const { id } = await params;
  const draft = await loadReceiptDraft(session.tenantId, id);
  if (!draft) notFound();

  const ingredients = (await loadIngredients(session.tenantId)).filter((i) => i.active).map((i) => ({ id: i.id, name: i.name, baseUnit: i.baseUnit }));
  const supplierKey = supplierMappingKey(draft);
  const saved = await loadSavedMappings(session.tenantId, supplierKey);
  const mappings = new Map([...saved].map(([code, v]) => [`${supplierKey}|${code}`, v]));
  const items: ReviewItem[] = draft.rawItemsJson.map((item) => ({
    ...item,
    suggestion: suggestIngredientLink({ item, supplierKey, mappings, ingredients }),
  }));

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader
          title="Conferir notinha"
          description="Revise o que foi lido. Nada entra no estoque nem na DRE até você aprovar."
          actions={
            <Link href="/admin/estoque" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" /> Voltar ao estoque
            </Link>
          }
        />
        {draft.status !== "PENDING_REVIEW" ? (
          <p className="rounded-2xl bg-slate-100 p-4 text-sm text-slate-700">
            Esta notinha já foi {draft.status === "APPROVED" ? "aprovada e lançada" : "descartada"}.
          </p>
        ) : (
          <ReceiptReview
            draftId={draft.id}
            merchantName={draft.merchantName}
            receiptDate={draft.receiptDate}
            method={draft.extractionMethod}
            totalCents={draft.totalCents}
            items={items}
            ingredients={ingredients}
          />
        )}
      </div>
    </AdminShell>
  );
}
