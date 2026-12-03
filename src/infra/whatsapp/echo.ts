import { db } from "@/infra/db";
import { whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { currentWaTenantId, SESSION_KEY } from "@/infra/whatsapp/tenant-data";

/**
 * Coexistência (app WhatsApp Business + API): quando o dono responde pelo celular, a Meta manda
 * `smb_message_echoes`. O bot então se cala naquele chat por um tempo, para não atravessar o atendente.
 */

const DEFAULT_PAUSE_MINUTES = 60;
const MAX_PAUSE_MINUTES = 1440;

export function echoPauseMinutes(): number {
  const n = Number(process.env.WHATSAPP_ECHO_PAUSE_MINUTES);
  return Number.isInteger(n) && n >= 1 && n <= MAX_PAUSE_MINUTES ? n : DEFAULT_PAUSE_MINUTES;
}

type EchoPayload = {
  entry?: Array<{
    changes?: Array<{ field?: string; value?: { metadata?: { phone_number_id?: string }; message_echoes?: Array<{ to?: unknown }> } }>;
  }>;
};

export type Echo = { phone: string; /** Número da loja que respondeu (decide de qual loja é o chat). */ phoneNumberId?: string };

/** Telefones dos CLIENTES (campo `to`) que receberam resposta manual, com o número que respondeu; sem duplicatas. */
export function extractEchoes(payload: unknown): Echo[] {
  const echoes = new Map<string, Echo>();
  for (const entry of (payload as EchoPayload)?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "smb_message_echoes") continue;
      for (const echo of change.value?.message_echoes ?? []) {
        if (typeof echo.to === "string" && /^\d{10,15}$/.test(echo.to)) {
          const phoneNumberId = change.value?.metadata?.phone_number_id;
          echoes.set(`${phoneNumberId ?? ""}:${echo.to}`, { phone: echo.to, ...(phoneNumberId ? { phoneNumberId } : {}) });
        }
      }
    }
  }
  return [...echoes.values()];
}

/** Pausa o bot deste chat por `minutes` e deixa o aviso no histórico (visível no painel). */
export async function pauseBotForOwnerReply(phone: string, minutes: number = echoPauseMinutes()): Promise<void> {
  const tenantId = await currentWaTenantId();
  const until = new Date(Date.now() + minutes * 60_000);
  await db
    .insert(whatsappSessions)
    .values({ tenantId, phone, botPausedUntil: until })
    .onConflictDoUpdate({ target: SESSION_KEY, set: { botPausedUntil: until, updatedAt: new Date() } });
  await db
    .insert(whatsappMessages)
    .values({
      tenantId,
      phone,
      role: "system",
      content: `ATENDENTE respondeu pelo celular: bot pausado por ${minutes} min neste chat.`,
      mediaType: "text",
    })
    .catch(() => undefined);
}
