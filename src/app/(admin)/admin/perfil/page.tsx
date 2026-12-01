import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/admin/admin-shell";
import { ProfileForm } from "@/components/admin/profile-form";
import { requireOperator } from "@/infra/auth/admin-guard";
import { loadMyProfile } from "@/infra/auth/profile";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

export const metadata: Metadata = { title: "Meu perfil | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Perfil do próprio usuário logado (qualquer papel do painel). O usuário vem da sessão: não há id na URL. */
export default async function ProfilePage() {
  const session = await requireOperator();
  const [profile, config] = await Promise.all([
    loadMyProfile(session.tenantId, session.userId),
    getCachedStoreConfig(session.tenantId).catch(() => null),
  ]);
  if (!profile) redirect("/admin/login");

  return (
    <AdminShell userName={profile.name} role={session.role}>
      <ProfileForm
        profile={{
          name: profile.name,
          email: profile.email,
          phone: profile.phone,
          avatarUrl: profile.avatarUrl,
          role: session.role,
          storeName: config?.tenant.name ?? "",
        }}
      />
    </AdminShell>
  );
}
