import type { Metadata } from "next";

import { RecoverForm } from "@/components/admin/recover-form";

export const metadata: Metadata = { title: "Recuperar senha | Admin", robots: { index: false, follow: false } };

/** Mesma grade da tela de login. */
const GRID_BG: React.CSSProperties = {
  backgroundImage: [
    "radial-gradient(circle at 50% 0%, rgba(245,158,11,0.10), transparent 55%)",
    "linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)",
  ].join(","),
  backgroundSize: "100% 100%, 44px 44px, 44px 44px",
};

/** Sempre Brasko: a recuperação de senha é da plataforma, mesmo nas lojas com marca própria. */
export default function RecoverPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#121417] p-4" style={GRID_BG}>
      <RecoverForm />
    </main>
  );
}
