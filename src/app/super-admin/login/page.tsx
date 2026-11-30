import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { superAdminConfigured } from "@/core/super-admin/access";
import { SuperAdminLoginForm } from "@/components/super-admin/super-admin-login-form";
import { getSuperAdminSession } from "@/infra/auth/super-admin-session";

export const metadata: Metadata = { title: "Operador | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuperAdminLoginPage() {
  if (await getSuperAdminSession()) redirect("/super-admin");
  const configured = superAdminConfigured({ SUPER_ADMIN_EMAILS: process.env.SUPER_ADMIN_EMAILS, SUPER_ADMIN_SECRET: process.env.SUPER_ADMIN_SECRET });
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#121417] p-4">
      <SuperAdminLoginForm configured={configured} />
    </main>
  );
}
