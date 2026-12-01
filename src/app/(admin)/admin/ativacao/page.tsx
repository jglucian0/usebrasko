import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getModulesState } from "@/actions/modules-admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { AssistantGuidedFlow, type ActivationInitial } from "@/components/admin/assistant-guided-flow";
import { centsToReais } from "@/components/admin/money";
import { ALL_MODULES } from "@/core/store/modules";
import { requireOwner } from "@/infra/auth/admin-guard";
import { db } from "@/infra/db";
import { categories, storeSettings, tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { loadWizard } from "@/infra/onboarding/status";

export const metadata: Metadata = { title: "Ativação | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const EXAMPLE_BANDS = [
  { maxKm: "3", fee: "5,00" },
  { maxKm: "6", fee: "8,00" },
  { maxKm: "10", fee: "12,00" },
];

/** Roteiro guiado da primeira sessão do dono (uma coisa por tela). Concluída a ativação, volta para os pedidos. */
export default async function ActivationPage() {
  const session = await requireOwner();
  const settings = await loadStoreSettings(session.tenantId); // garante o registro de configurações
  if (!settings) redirect("/admin/pedidos");

  const [wizard, modules, [tenant], [raw], categoryRows] = await Promise.all([
    loadWizard(session.tenantId),
    getModulesState(),
    db.select({ name: tenants.name, phone: tenants.phoneWhatsapp, color: tenants.primaryColor, minOrderCents: tenants.minOrderCents }).from(tenants).where(eq(tenants.id, session.tenantId)).limit(1),
    /* Regras cruas: a leitura normal devolve o padrão de Maringá quando a loja ainda não salvou nada. */
    db.select({ rules: storeSettings.deliveryRules }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.tenantId, session.tenantId)).orderBy(asc(categories.sortOrder)),
  ]);
  if (wizard.state.completed) redirect("/admin/pedidos");
  if (!tenant) redirect("/admin/pedidos");

  const rules = raw?.rules ?? null;
  const initial: ActivationInitial = {
    identity: {
      name: tenant.name,
      phone: (tenant.phone ?? "").replace(/^55/, ""),
      primaryColor: tenant.color,
      address: settings.address ?? "",
      minOrder: centsToReais(tenant.minOrderCents),
      eta: String(settings.estimatedDeliveryMinutes),
      openingHours: settings.openingHours,
    },
    delivery: {
      /* Loja nova ainda não tem cidade: as regras padrão trazem uma de exemplo, que não pode vir preenchida. */
      city: typeof rules?.baseLatitude === "number" && typeof rules?.baseLongitude === "number" ? rules.city : "",
      pin: typeof rules?.baseLatitude === "number" && typeof rules?.baseLongitude === "number" ? { lat: rules.baseLatitude, lon: rules.baseLongitude } : null,
      bands: rules && rules.bands.length > 0 ? rules.bands.map((b) => ({ maxKm: String(b.maxKm).replace(".", ","), fee: centsToReais(b.feeCents) })) : EXAMPLE_BANDS,
    },
  };

  return (
    <AdminShell userName={session.name} role={session.role} onboarding>
      <AssistantGuidedFlow initialFacts={wizard.wizard} initial={initial} assistant={wizard.assistant} modules={modules ?? ALL_MODULES} ownerName={session.name} categories={categoryRows} />
    </AdminShell>
  );
}
