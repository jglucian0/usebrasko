"use server";

import { headers } from "next/headers";

import { buildLeadEmail, leadMessage, leadSchema, normalizeSalesWhatsApp, quickLeadSchema, whatsAppUrl, type Lead } from "@/core/platform-site/lead";
import { operatorAlertRecipients } from "@/core/super-admin/alerts";
import { sendEmail } from "@/infra/email/resend";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { getHostTarget } from "@/infra/tenant/resolve";

export type LeadResult =
  | { ok: true; delivered: boolean; whatsappUrl: string | null }
  | { ok: false; error: string; whatsappUrl: string | null };

const TOO_MANY = "Muitas tentativas. Aguarde um pouco e tente novamente.";

/**
 * Recebe o pedido de implantação do site institucional: avisa a equipe por e-mail e devolve a conversa pronta no
 * WhatsApp comercial. O interessado não é gravado no banco. `delivered` só é verdadeiro quando o e-mail saiu.
 */
export async function submitPlatformLead(input: unknown, trap: unknown = ""): Promise<LeadResult> {
  /* Só existe no domínio institucional: nenhum endereço de loja usa esta ação. */
  if ((await getHostTarget()).kind !== "PLATFORM_ROOT") return { ok: false, error: "Indisponível neste endereço.", whatsappUrl: null };
  /* Campo-isca preenchido = robô: responde como sucesso e não envia nada. */
  if (trap) return { ok: true, delivered: true, whatsappUrl: null };

  const quick = typeof input === "object" && input !== null && "quick" in input;
  const parsed = (quick ? quickLeadSchema : leadSchema).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados.", whatsappUrl: null };
  const lead: Lead = parsed.data;

  const number = normalizeSalesWhatsApp(process.env.BRASKO_SALES_WHATSAPP);
  const whatsappUrl = number ? whatsAppUrl(number, leadMessage(lead)) : null;

  const perVisitor = await checkRateLimit({ identifier: getClientIp(await headers()), route: "platform-lead", limit: 5, windowSeconds: 3600 });
  if (!perVisitor.allowed) return { ok: false, error: TOO_MANY, whatsappUrl };
  const perDay = await checkRateLimit({ identifier: "all", route: "platform-lead-day", limit: 100, windowSeconds: 86_400 });
  if (!perDay.allowed) return { ok: false, error: TOO_MANY, whatsappUrl };

  let delivered = false;
  try {
    const explicit = operatorAlertRecipients({ OPERATOR_ALERT_EMAILS: process.env.BRASKO_LEADS_EMAILS });
    const to = explicit.length > 0 ? explicit : operatorAlertRecipients(process.env);
    if (to.length > 0) delivered = (await sendEmail({ to, ...buildLeadEmail(lead) })) === "SENT";
  } catch (error) {
    /* Sem dados do interessado no log. */
    console.error("[lead] e-mail não saiu:", error instanceof Error ? error.message : "erro desconhecido");
  }

  if (!delivered && !whatsappUrl) {
    return { ok: false, error: "Não conseguimos registrar seu pedido agora. Tente novamente mais tarde.", whatsappUrl: null };
  }
  return { ok: true, delivered, whatsappUrl };
}
