import type { Metadata } from "next";

import { getAdminBotKnowledge, getAdminBotMessages, getAdminPrintSettings, getAdminStoreSettings, getAdminTeam, getPrintAgentStatus } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { BotKnowledgeForm } from "@/components/admin/bot-knowledge-form";
import { BotPersonaForm } from "@/components/admin/bot-persona-form";
import { BotMessagesForm } from "@/components/admin/bot-messages-form";
import { parseConfigTab } from "@/components/admin/config-tab-ids";
import { ConfigTabs } from "@/components/admin/config-tabs";
import { CourierManager } from "@/components/admin/courier-manager";
import { getAdminCouriers } from "@/actions/couriers-admin";
import { getAdminWaiters } from "@/actions/waiters-admin";
import { WaiterManager } from "@/components/admin/waiter-manager";
import { getLinksPageState } from "@/actions/links-admin";
import { getModulesState } from "@/actions/modules-admin";
import { LinksPageForm } from "@/components/admin/links-page-form";
import { ModulesForm } from "@/components/admin/modules-form";
import { ALL_MODULES } from "@/core/store/modules";
import { getTablesBoard } from "@/actions/tables-admin";
import { SalonSettingsForm } from "@/components/admin/salon-settings-form";
import { PrintSettingsForm } from "@/components/admin/print-settings-form";
import { StoreSettingsForm } from "@/components/admin/store-settings-form";
import { TeamManager } from "@/components/admin/team-manager";
import { PaymentConnectionForm } from "@/components/admin/payment-connection-form";
import { requireOwner } from "@/infra/auth/admin-guard";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";
import { loadPaymentConnectionState } from "@/infra/payments/connection-state";
import { DEFAULT_PERSONA } from "@/core/store/bot-persona";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { IntegrationsForm } from "@/components/admin/integrations-form";
import { loadIntegrationsView } from "@/infra/integrations/store";
import { tenantBaseUrl } from "@/infra/whatsapp/channel";

export const metadata: Metadata = { title: "Configurações | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminConfigPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await requireOwner();
  const initial = parseConfigTab((await searchParams).aba);

  const [settings, team, botMessages, knowledge, printSettings, printAgent, couriers, salon, waiterList, modules, paymentState, storeConfig, linksState, botSettings, integrations] = await Promise.all([
    getAdminStoreSettings(),
    getAdminTeam(),
    getAdminBotMessages(),
    getAdminBotKnowledge(),
    getAdminPrintSettings(),
    getPrintAgentStatus(),
    getAdminCouriers(),
    getTablesBoard(),
    getAdminWaiters(),
    getModulesState(),
    loadPaymentConnectionState(session.tenantId),
    getCachedStoreConfig(session.tenantId).catch(() => null),
    getLinksPageState().catch(() => null),
    loadStoreSettings(session.tenantId).catch(() => null),
    loadIntegrationsView(session.tenantId).catch(() => null),
  ]);
  const publicUrl = (await tenantBaseUrl(session.tenantId)) ?? process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ?? "";

  return (
    <AdminShell userName={session.name} role={session.role}>
      {settings ? (
        <ConfigTabs
          initial={initial}
          panels={{
            loja: <StoreSettingsForm settings={settings} role={session.role} />,
            bot: (
              <>
                {botMessages ? <BotMessagesForm messages={botMessages} storeName={settings?.name} niche={storeConfig?.tenant.niche} /> : null}
                <BotPersonaForm persona={botSettings?.botPersona ?? DEFAULT_PERSONA} />
                <BotKnowledgeForm entries={knowledge} />
              </>
            ),
            impressao: (
              <PrintSettingsForm
                settings={printSettings}
                agent={printAgent}
                storeName={settings.name ?? "Sua loja"}
                storePhone={settings.phoneWhatsapp ?? null}
                etaMinutes={settings.estimatedDeliveryMinutes ?? 40}
              />
            ),
            salao: salon.ok ? <SalonSettingsForm settings={salon.data.settings} tables={salon.data.tables} /> : null,
            pagamentos: <PaymentConnectionForm state={paymentState} />,
            integracoes: integrations ? <IntegrationsForm view={integrations} publicUrl={publicUrl} /> : null,
            modulos: <ModulesForm modules={modules ?? ALL_MODULES} />,
            links: linksState ? <LinksPageForm state={linksState} /> : null,
            equipe: (
              <>
                <CourierManager couriers={couriers} />
                <WaiterManager waiters={waiterList} />
                <TeamManager members={team} currentUserId={session.userId} />
              </>
            ),
          }}
        />
      ) : (
        <p className="py-16 text-center text-sm text-slate-500">Loja não encontrada.</p>
      )}
    </AdminShell>
  );
}
