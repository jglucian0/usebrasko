import type { Metadata } from "next";

import { getAdminBotKnowledge, getAdminBotMessages, getAdminStoreSettings, getAdminTeam } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { BotKnowledgeForm } from "@/components/admin/bot-knowledge-form";
import { BotMessagesForm } from "@/components/admin/bot-messages-form";
import { StoreSettingsForm } from "@/components/admin/store-settings-form";
import { TeamManager } from "@/components/admin/team-manager";
import { requireOwner } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Configurações | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminConfigPage() {
  const session = await requireOwner();

  const [settings, team, botMessages, knowledge] = await Promise.all([
    getAdminStoreSettings(),
    getAdminTeam(),
    getAdminBotMessages(),
    getAdminBotKnowledge(),
  ]);

  return (
    <AdminShell userName={session.name} role={session.role}>
      {settings ? (
        <StoreSettingsForm settings={settings} role={session.role}>
          {session.role === "OWNER" && botMessages ? <BotMessagesForm messages={botMessages} /> : null}
          {session.role === "OWNER" ? <BotKnowledgeForm entries={knowledge} /> : null}
          {session.role === "OWNER" ? <TeamManager members={team} currentUserId={session.userId} /> : null}
        </StoreSettingsForm>
      ) : (
        <p className="py-16 text-center text-sm text-slate-500">Loja não encontrada.</p>
      )}
    </AdminShell>
  );
}
