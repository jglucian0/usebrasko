/**
 * E-mail de recuperação de senha do painel. Sempre da Brasko (a plataforma), mesmo nas lojas com marca própria.
 * HTML tabular com CSS inline (Gmail, Outlook e Apple Mail) + versão em texto puro.
 */

export const ADMIN_RECOVERY_SUBJECT = "Seu código para redefinir a senha — Brasko";

const CHARCOAL = "#141A16";
const FLAME = "#FF5A1F";
const PAPER = "#F5F5F0";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function buildAdminRecoveryEmail(input: { name: string; code: string }): { subject: string; html: string; text: string } {
  const first = input.name.trim().split(/\s+/)[0] ?? "";
  const greeting = first ? `Olá, ${first}!` : "Olá!";
  const code = input.code.replace(/\D/g, "").slice(0, 6);
  const intro = "Recebemos um pedido para redefinir a senha do seu acesso ao painel.";
  const security =
    "Este código expira em 15 minutos e vale uma única vez. Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.";

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(ADMIN_RECOVERY_SUBJECT)}</title>
</head>
<body style="margin:0;padding:0;background-color:${PAPER};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAPER};">Seu código: ${code}. Expira em 15 minutos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${PAPER};">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;">
        <tr>
          <td align="center" bgcolor="${CHARCOAL}" style="background-color:${CHARCOAL};border-radius:16px 16px 0 0;padding:28px 24px;">
            <div style="font-family:${FONT};font-size:28px;line-height:32px;font-weight:800;letter-spacing:1px;color:${PAPER};">brasko<span style="color:${FLAME};">.</span></div>
            <div style="font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:1.5px;color:#9CA3AF;margin-top:8px;">RECUPERAÇÃO DE SENHA</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#FFFFFF" style="background-color:#FFFFFF;padding:32px 28px;border-left:1px solid #E5E7EB;border-right:1px solid #E5E7EB;">
            <p style="margin:0 0 12px 0;font-family:${FONT};font-size:20px;line-height:26px;font-weight:700;color:${CHARCOAL};">${escapeHtml(greeting)}</p>
            <p style="margin:0 0 24px 0;font-family:${FONT};font-size:15px;line-height:24px;color:#374151;">${intro}</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="${PAPER}" style="background-color:${PAPER};border:2px dashed #D1D5DB;border-radius:12px;padding:20px;">
                  <div style="font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:1.5px;color:#6B7280;margin-bottom:8px;">SEU CÓDIGO</div>
                  <div style="font-family:${MONO};font-size:32px;line-height:40px;font-weight:800;letter-spacing:8px;color:${CHARCOAL};padding-left:8px;">${code}</div>
                </td>
              </tr>
            </table>
            <p style="margin:24px 0 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:#6B7280;">${security}</p>
          </td>
        </tr>
        <tr>
          <td align="center" bgcolor="${CHARCOAL}" style="background-color:${CHARCOAL};border-radius:0 0 16px 16px;padding:20px;">
            <div style="font-family:${FONT};font-size:12px;line-height:18px;color:#9CA3AF;">Brasko &middot; do pedido ao lucro<br>&copy; ${new Date().getFullYear()} Brasko. Todos os direitos reservados.</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = [
    "BRASKO — RECUPERAÇÃO DE SENHA",
    "",
    greeting,
    "",
    intro,
    "",
    `Seu código: ${code}`,
    "",
    security,
    "",
    "Brasko · do pedido ao lucro",
  ].join("\n");

  return { subject: ADMIN_RECOVERY_SUBJECT, html, text };
}
