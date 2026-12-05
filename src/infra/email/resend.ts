/** Envio de e-mail pela Resend. O remetente é sempre o da Brasko. */
import { trackUsage } from "@/infra/telemetry/usage";

export type EmailMessage = { to: string[]; subject: string; html: string; text: string };

/** "NOT_CONFIGURED" = sem RESEND_API_KEY (nada saiu). Recusa da Resend lança erro. */
export async function sendEmail(message: EmailMessage): Promise<"SENT" | "NOT_CONFIGURED"> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return "NOT_CONFIGURED";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM ?? "Brasko <nao-responda@usebrasko.com.br>", ...message }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend respondeu ${response.status}.`);
  trackUsage({ provider: "resend", quantity: message.to.length });
  return "SENT";
}
