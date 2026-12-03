/** Disparo de teste: o modelo REAL, pelo número da loja, para um telefone escolhido pelo operador. */
import { and, desc, eq, inArray } from "drizzle-orm";

import { explainSendFailure } from "@/core/failures/send-failure";
import { formatCouponDeadline } from "@/core/marketing/campaign";
import { favoriteFallback } from "@/core/store/niche";
import { renderTemplateExample, templateParams, templateSpec, type TemplateKey, type TemplateVarKey } from "@/core/whatsapp/templates";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { whatsappDeliveries } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { templateHasHeaderImage } from "@/infra/marketing/campaigns";
import { toDeliveryRow, trackSend, type DeliveryRow } from "@/infra/marketing/delivery";
import { hasWhatsAppChannel, runInTenantWhatsAppChannel } from "@/infra/whatsapp/channel";
import { sendTemplateMessage } from "@/infra/whatsapp/client";
import { sendErrorReason } from "@/infra/whatsapp/log";
import { appUrl } from "@/infra/whatsapp/shared";
import { loadStoreVoice } from "@/infra/whatsapp/store-voice";

export type TestSendResult = { ok: true; preview: string; templateName: string } | { ok: false; error: string };

export async function sendTemplateTest(input: { tenantId: string; key: TemplateKey; phone: string }, now: Date = new Date()): Promise<TestSendResult> {
  const spec = templateSpec(input.key);
  const templateName = process.env[spec.envVar]?.trim();
  if (!templateName) return { ok: false, error: `Defina ${spec.envVar} no servidor com o nome do modelo aprovado na Meta.` };
  if (!(await hasWhatsAppChannel(input.tenantId))) return { ok: false, error: "Esta loja não tem número de WhatsApp conectado." };

  const [voice, settings] = await Promise.all([loadStoreVoice(input.tenantId), loadStoreSettings(input.tenantId)]);
  const inAWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const values: Record<TemplateVarKey, string> = {
    nome: "Teste",
    atendente: settings?.botMessages.attendantName?.trim() || "Atendente",
    loja: voice.phrase,
    lanche: favoriteFallback(voice.niche),
    desconto: "10%",
    validade: formatCouponDeadline(inAWeek),
    itens: "1 item de teste",
    saldo: `100 ${voice.loyaltyUnit}`,
    data: inAWeek.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }),
  };
  const params = templateParams(input.key, values);
  const language = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "pt_BR";
  const wantsImage = (input.key === "SECOND_ORDER" || input.key === "WINBACK") && templateHasHeaderImage();

  try {
    const response = await runInTenantWhatsAppChannel(input.tenantId, () =>
      sendTemplateMessage(
        input.phone,
        templateName,
        language,
        params,
        wantsImage ? `${appUrl()}/og-image.jpg` : null,
        /* Botão de link do carrinho: o sufixo de teste abre a página de "link expirado". */
        spec.button ? "teste" : null,
      ),
    );
    await trackSend({ tenantId: input.tenantId, kind: "TEST", phone: input.phone, response, template: templateName, now });
    return { ok: true, templateName, preview: renderTemplateExample(spec, values) };
  } catch (error) {
    const reason = sendErrorReason(error);
    return { ok: false, error: `${explainSendFailure(reason)} (${reason})` };
  }
}

export type RecentTest = DeliveryRow & { tenantId: string };

/** Últimos testes das lojas informadas, com o status que a Meta confirmou. */
export async function listRecentTests(tenantIds: string[]): Promise<RecentTest[]> {
  if (tenantIds.length === 0) return [];
  try {
    const rows = await db
      .select()
      .from(whatsappDeliveries)
      .where(and(inArray(whatsappDeliveries.tenantId, tenantIds), eq(whatsappDeliveries.kind, "TEST")))
      .orderBy(desc(whatsappDeliveries.sentAt))
      .limit(10);
    return rows.map((r) => ({ ...toDeliveryRow(r), tenantId: r.tenantId }));
  } catch (error) {
    if (isUndefinedTable(error)) return [];
    throw error;
  }
}
