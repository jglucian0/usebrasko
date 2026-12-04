import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { after } from "next/server";

import {
  CODE_REGEX,
  getOtpDelivery,
  isOtpRequestMessage,
  otpReplyText,
  phoneVariants,
  samePhone,
  toLocalPhone,
} from "@/infra/auth/otp";
import { extractStatusUpdates } from "@/core/marketing/delivery";
import { saveAdReferral } from "@/infra/marketing/attribution";
import { applyStatusUpdate } from "@/infra/marketing/delivery";
import { getTenantId } from "@/infra/whatsapp/shared";
import { checkRateLimit } from "@/infra/security/rate-limit";
import { db } from "@/infra/db";
import { maskPhone } from "@/infra/security/mask";
import { whatsappOtps } from "@/infra/db/schema";
import { acknowledgeInbound } from "@/infra/whatsapp/ack";
import { bufferInbound, processAfterDebounce } from "@/infra/whatsapp/inbox";
import { DEBOUNCE_MS, debounceFor } from "@/infra/whatsapp/intent";
import { runInBackground } from "@/lib/background";
import { errorSummary } from "@/infra/whatsapp/log";
import { isKnownBotNumber } from "@/core/whatsapp/channel";
import { isPlatformNumber } from "@/core/whatsapp/platform-inbox";
import { handlePlatformMessages } from "@/infra/receipts/platform-intake";
import { findChannelByNumber } from "@/infra/whatsapp/channel";
import { runInDefaultStore } from "@/infra/whatsapp/web-scope";
import { runWithWhatsAppChannel, type WhatsAppCredentials } from "@/infra/whatsapp/channel-scope";
import { extractInboundMessages, safeEqual, verifyMetaSignature, type InboundMessage } from "@/infra/whatsapp/webhook";
import { extractEchoes, pauseBotForOwnerReply } from "@/infra/whatsapp/echo";
import { noteWebhookRefusal } from "@/infra/super-admin/webhook-refusal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/* after() precisa sobreviver ao debounce de 5s + processamento do bot. */
export const maxDuration = 60;

/** GET: handshake de verificação do Webhook (Meta Cloud API). */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  /* WHATSAPP_VERIFY_TOKEN é o nome novo; WHATSAPP_WEBHOOK_VERIFY_TOKEN segue aceito (legado). */
  const expected = process.env.WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (
    expected &&
    params.get("hub.mode") === "subscribe" &&
    safeEqual(params.get("hub.verify_token"), expected)
  ) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

function validSignature(raw: string, header: string | null): boolean {
  /* Falha fechada: sem segredo ou sem assinatura, nada é aceito (em nenhum ambiente).
     WHATSAPP_APP_SECRET_2: segundo app da Meta apontando para o mesmo webhook (cada app tem o seu segredo). */
  return verifyMetaSignature(raw, header, [process.env.WHATSAPP_APP_SECRET, process.env.WHATSAPP_APP_SECRET_2]);
}

type MetaPayload = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: Array<{ from?: string; type?: string; text?: { body?: string } }>;
      };
    }>;
  }>;
};

/** Resposta automática (best-effort): nunca lança erro nem atrasa o webhook por mais de 4s. */
async function sendConfirmation(phoneNumberId: string | undefined, to: string, text?: string) {
  /* O código de confirmação sai sempre do número da plataforma (reserva: o do ambiente). */
  const token = process.env.PLATFORM_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN;
  const numberId = process.env.PLATFORM_WHATSAPP_PHONE_NUMBER_ID || phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !numberId) {
    console.warn("[WhatsApp Reply] token/número da plataforma ausente; resposta automática não enviada");
    return;
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${numberId}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: {
            body:
              text ??
              "✅ Código confirmado! Agora volte para a página da loja no seu navegador para concluir seu cadastro.",
          },
        }),
        signal: AbortSignal.timeout(4000),
      },
    );
    /* Sem o corpo da resposta da Meta: ele ecoa o telefone do cliente (wa_id). */
    console.log("[WhatsApp Reply]", res.status, maskPhone(to));
  } catch (error) {
    console.warn("[WhatsApp Reply] erro ao enviar:", (error as Error).name, maskPhone(to));
  }
}

/** Roda `fn` com o número da loja (credenciais + loja do bot); sem canal, no escopo da loja original (número do ambiente). */
function inChannel<T>(scope: WhatsAppCredentials | null, fn: () => Promise<T>): Promise<T> {
  return scope ? runWithWhatsAppChannel(scope, fn) : runInDefaultStore(fn);
}

/**
 * Escopo do número que recebeu o evento: nulo = loja padrão (número do ambiente); `undefined` = número que o bot não
 * atende (plataforma ou desconhecido), e o evento não toca nos dados de loja nenhuma.
 */
async function scopeForNumber(phoneNumberId: string | undefined): Promise<WhatsAppCredentials | null | undefined> {
  const envNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!phoneNumberId || phoneNumberId === envNumberId) return null;
  if (phoneNumberId === process.env.PLATFORM_WHATSAPP_PHONE_NUMBER_ID?.trim()) return undefined;
  const channel = await findChannelByNumber(phoneNumberId);
  if (channel) return channel;
  return isKnownBotNumber(phoneNumberId, envNumberId, new Set()) ? null : undefined;
}

/**
 * Mensagens do bot de UM número: buffer com debounce e resposta (sempre no escopo do número). O telefone do dono é um
 * cliente como outro qualquer aqui: notinha de compra só existe no número da plataforma.
 */
async function processBotMessages(forBot: InboundMessage[], scope: WhatsAppCredentials | null) {
  if (forBot.length > 0) {
    const fresh = await bufferInbound(forBot);
    const lastByPhone = new Map<string, InboundMessage>();
    for (const m of fresh) lastByPhone.set(m.phone, m);
    for (const [phone, last] of lastByPhone) {
      after(() =>
        inChannel(scope, () => processAfterDebounce(phone, last.wamid, debounceFor(last), 0, DEBOUNCE_MS)).catch((error) =>
          console.error("[whatsapp-bot] falha no processamento:", errorSummary(error)),
        ),
      );
    }
  }
}

/** POST: mensagens recebidas. Marca como verificado o código de acesso enviado pelo próprio número. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"))) {
    if (request.headers.get("x-hub-signature-256")) await noteWebhookRefusal("whatsapp");
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: MetaPayload;
  try {
    payload = JSON.parse(raw) as MetaPayload;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  /* Coexistência: o dono respondeu pelo celular (smb_message_echoes) → o bot se cala naquele chat. */
  try {
    for (const echo of extractEchoes(payload)) {
      const scope = await scopeForNumber(echo.phoneNumberId);
      if (scope !== undefined) await inChannel(scope, () => pauseBotForOwnerReply(echo.phone));
    }
  } catch (error) {
    console.error("[whatsapp-webhook] falha ao pausar o bot (eco):", errorSummary(error));
  }

  /* Confirmações de entrega (aceita → entregue → lida, ou falha) das mensagens automáticas. */
  try {
    for (const update of extractStatusUpdates(payload)) {
      const scope = await scopeForNumber(update.phoneNumberId);
      if (scope === undefined) continue;
      const tenantId = scope?.tenantId ?? (await runInDefaultStore(() => getTenantId()));
      if (tenantId) await applyStatusUpdate(tenantId, update);
    }
  } catch (error) {
    console.error("[whatsapp-webhook] falha ao registrar a entrega:", errorSummary(error));
  }

  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const message of change.value?.messages ?? []) {
          const from = message.from;
          const referral = (message as { referral?: unknown }).referral;
          if (from && referral) {
            const scope = await scopeForNumber(change.value?.metadata?.phone_number_id).catch(() => undefined);
            if (scope !== undefined) await inChannel(scope, () => saveAdReferral(from, referral)).catch(() => undefined);
          }

          /* Modo "window": a mensagem do cliente abre a janela de 24 h e o bot responde com o código dele. */
          if (from && isOtpRequestMessage(message.text?.body)) {
            if (getOtpDelivery() === "window") {
              const phones = phoneVariants(toLocalPhone(from)).map((v) => `55${v}`);
              const [pending] = await db
                .select({ code: whatsappOtps.code })
                .from(whatsappOtps)
                .where(
                  and(
                    inArray(whatsappOtps.phone, phones),
                    eq(whatsappOtps.verified, false),
                    gt(whatsappOtps.expiresAt, new Date()),
                  ),
                )
                .orderBy(desc(whatsappOtps.createdAt))
                .limit(1);
              const reply = pending
                ? await checkRateLimit({ identifier: from, route: "otp-window-reply", limit: 5, windowSeconds: 600 })
                : null;
              if (pending && reply?.allowed) {
                await sendConfirmation(change.value?.metadata?.phone_number_id, from, otpReplyText(pending.code));
              }
            }
            continue;
          }

          const match = message.text?.body?.match(CODE_REGEX);
          if (!from || !match) continue;

          const code = match[0].toUpperCase();
          const [otp] = await db
            .select({ id: whatsappOtps.id, phone: whatsappOtps.phone })
            .from(whatsappOtps)
            .where(and(eq(whatsappOtps.code, code), gt(whatsappOtps.expiresAt, new Date())))
            .limit(1);

          /* O remetente precisa ser o mesmo telefone que iniciou o fluxo. */
          if (otp && samePhone(otp.phone, from)) {
            await db.update(whatsappOtps).set({ verified: true }).where(eq(whatsappOtps.id, otp.id));
            await sendConfirmation(change.value?.metadata?.phone_number_id, from);
          }
        }
      }
    }
  } catch (error) {
    console.error("[whatsapp-webhook] falha ao processar:", errorSummary(error));
    return new Response("Error", { status: 500 }); // a Meta reenvia
  }

  /* Bot: tudo que não é código OTP vai para o buffer (dedupe por wamid) e é processado após o debounce. */
  try {
    /* O bot só atende números conhecidos: o do ambiente (loja original) e os canais ativos das lojas.
       Mensagens recebidas em outro número (ex.: o do login por OTP) não entram. */
    const envNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const platformNumberId = process.env.PLATFORM_WHATSAPP_PHONE_NUMBER_ID?.trim() || undefined;
    const candidates = extractInboundMessages(payload).filter(
      (m) => !(m.mediaType === "text" && (CODE_REGEX.test(m.content) || isOtpRequestMessage(m.content))),
    );

    /* Descobre a loja de cada número recebido (uma consulta por número distinto). */
    const channels = new Map<string, WhatsAppCredentials & { tenantId: string }>();
    for (const id of new Set(candidates.map((m) => m.phoneNumberId).filter((v): v is string => Boolean(v)))) {
      if (id === envNumberId || id === platformNumberId) continue;
      const channel = await findChannelByNumber(id);
      if (channel) channels.set(id, channel);
    }
    const known = new Set(channels.keys());

    /* Número da plataforma: só donos cadastrados (notinha de compra); o resto recebe o aviso de que não há pedidos ali. */
    const platformMessages = candidates.filter((m) => isPlatformNumber(m.phoneNumberId, platformNumberId, known));
    if (platformMessages.length > 0) after(() => handlePlatformMessages(platformMessages));
    /* O que é da plataforma nunca vai para a Malu, ainda que o ID repita o do ambiente. */
    const botMessages = candidates.filter((m) => !platformMessages.includes(m) && isKnownBotNumber(m.phoneNumberId, envNumberId, known));

    /* Cada grupo roda com as credenciais (e a loja) do número que recebeu; sem canal = fluxo da loja original. */
    const groups = new Map<string, { scope: WhatsAppCredentials | null; messages: typeof botMessages }>();
    for (const m of botMessages) {
      const scope = (m.phoneNumberId ? channels.get(m.phoneNumberId) : undefined) ?? null;
      const key = scope?.phoneNumberId ?? "";
      const group = groups.get(key) ?? { scope, messages: [] };
      group.messages.push(m);
      groups.set(key, group);
    }
    /* "Lida" e "digitando..." saem na hora, em paralelo com a gravação no buffer. */
    for (const { scope, messages } of groups.values()) {
      runInBackground(
        inChannel(scope, () => acknowledgeInbound(messages)),
        "confirmação de recebimento",
      );
    }
    for (const { scope, messages } of groups.values()) {
      await inChannel(scope, () => processBotMessages(messages, scope));
    }
  } catch (error) {
    console.error("[whatsapp-bot] falha ao bufferizar:", errorSummary(error));
    return new Response("Error", { status: 500 }); // a Meta reenvia; o dedupe por wamid torna seguro
  }

  return new Response("OK", { status: 200 });
}
