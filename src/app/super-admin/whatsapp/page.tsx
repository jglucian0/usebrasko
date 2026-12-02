import type { Metadata } from "next";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { WhatsappPanel } from "@/components/super-admin/whatsapp-panel";
import { buildWhatsappChecklist, webhookUrl } from "@/core/whatsapp/platform-checklist";
import { TEMPLATE_SPECS } from "@/core/whatsapp/templates";
import { requireSuperAdmin } from "@/infra/auth/super-admin-session";
import { channelsTableExists, listWhatsappChannels } from "@/infra/super-admin/whatsapp";
import { tenantBaseUrl } from "@/infra/whatsapp/channel";

export const metadata: Metadata = { title: "WhatsApp | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Só "tem valor?" de cada variável: o conteúdo nunca sai do servidor. */
const WATCHED = [
  "PLATFORM_WHATSAPP_PHONE_NUMBER_ID",
  "PLATFORM_WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_OTP_TEMPLATE",
  "WHATSAPP_VERIFY_TOKEN",
  "WHATSAPP_WEBHOOK_VERIFY_TOKEN",
  "WHATSAPP_APP_SECRET",
  "WHATSAPP_APP_SECRET_2",
  "WHATSAPP_ENCRYPTION_KEY",
  "PAYMENTS_ENCRYPTION_KEY",
  "FISCAL_ENCRYPTION_KEY",
  "GEMINI_API_KEY",
] as const;

export default async function SuperAdminWhatsappPage() {
  const session = await requireSuperAdmin();
  const tableReady = await channelsTableExists();
  const stores = tableReady ? await listWhatsappChannels() : [];
  const has = Object.fromEntries(WATCHED.map((name) => [name, Boolean(process.env[name]?.trim())]));
  /* Só "o nome do modelo está definido?" (nunca o valor). */
  const templatesConfigured = Object.fromEntries(TEMPLATE_SPECS.map((t) => [t.envVar, Boolean(process.env[t.envVar]?.trim())]));
  const envBase = process.env.NEXT_PUBLIC_APP_URL?.trim() || null;
  const storeUrls = await Promise.all(
    stores.map(async (s) => ({ name: s.name, slug: s.slug, baseUrl: (await tenantBaseUrl(s.tenantId)) ?? (s.isPlatformDefault ? envBase : null) })),
  );
  const checklist = buildWhatsappChecklist({
    has,
    otpDelivery: (process.env.WHATSAPP_OTP_DELIVERY ?? "").trim().toLowerCase() || null,
    channelsTableReady: tableReady,
  });

  return (
    <SuperAdminShell email={session.email} active="whatsapp">
      <WhatsappPanel
        checklist={checklist}
        stores={stores}
        webhookUrl={webhookUrl(process.env.PLATFORM_PANEL_HOST)}
        tableReady={tableReady}
        templatesConfigured={templatesConfigured}
        storeUrls={storeUrls}
      />
    </SuperAdminShell>
  );
}
