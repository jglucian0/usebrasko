import type { Metadata } from "next";
import QRCode from "qrcode";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { TotpSetup } from "@/components/super-admin/totp-setup";
import { requireSuperAdmin } from "@/infra/auth/super-admin-session";
import { startTotpEnrollment, totpState } from "@/infra/super-admin/totp";
import { errorSummary } from "@/infra/whatsapp/log";

export const metadata: Metadata = { title: "Segurança | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function Info({ children }: { children: string }) {
  return <p className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#1B1F24] p-6 text-sm text-slate-300">{children}</p>;
}

export default async function SecurityPage() {
  const session = await requireSuperAdmin();
  const state = await totpState(session.email);

  let body;
  if (state === "ENABLED") body = <Info>Autenticador ligado. Ele é pedido na entrada e para suspender, excluir ou redefinir senhas. Perdeu o celular? Rode o script super-admin-reset-2fa no servidor.</Info>;
  else if (state === "UNAVAILABLE") body = <Info>O autenticador ainda não está disponível: rode a migração db:migrate-operator-controls neste ambiente.</Info>;
  else {
    try {
      const enrollment = (await startTotpEnrollment(session.email))!;
      body = <TotpSetup qrDataUrl={await QRCode.toDataURL(enrollment.url, { margin: 1, width: 384 })} secret={enrollment.secret} />;
    } catch (error) {
      console.error("[operador] falha ao preparar o autenticador:", errorSummary(error));
      body = <Info>Não foi possível preparar o autenticador. Confira se há uma chave de cifra definida (INTEGRATIONS_ENCRYPTION_KEY ou PAYMENTS_ENCRYPTION_KEY).</Info>;
    }
  }

  return (
    <SuperAdminShell email={session.email} active="seguranca">
      {body}
    </SuperAdminShell>
  );
}
