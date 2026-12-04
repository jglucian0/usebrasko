/** Retorno visual imediato a quem escreveu: mensagem lida e "digitando...", antes mesmo de a resposta ser montada. */
import { db } from "@/infra/db";
import { whatsappSessions } from "@/infra/db/schema";
import { isTenantSuspended } from "@/infra/tenant/suspension";
import { currentWaTenantId, sessionWhere } from "@/infra/whatsapp/tenant-data";

import { markMessageAsRead, markReadAndTyping } from "./client";
import { errorSummary } from "./log";
import type { InboundMessage } from "./webhook";

/** Se o banco demorar mais que isto para dizer se a assistente está calada neste chat, o indicador sai assim mesmo. */
const PAUSE_CHECK_MS = 150;

/** Atendente na conversa ou loja suspensa: ninguém vai "digitar". */
async function isSilent(phone: string): Promise<boolean> {
  const tenantId = await currentWaTenantId();
  if (await isTenantSuspended(tenantId)) return true;
  const [row] = await db.select({ until: whatsappSessions.botPausedUntil }).from(whatsappSessions).where(sessionWhere(tenantId, phone)).limit(1);
  return !!row?.until && row.until.getTime() > Date.now();
}

/** Uma confirmação por telefone (a última mensagem). Sem resposta automática a caminho: só "lida", sem "digitando". */
export async function acknowledgeInbound(messages: InboundMessage[]): Promise<void> {
  const last = new Map(messages.map((m) => [m.phone, m.wamid]));
  await Promise.all(
    [...last].map(async ([phone, wamid]) => {
      try {
        const silent = await Promise.race([
          isSilent(phone).catch(() => false),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PAUSE_CHECK_MS)),
        ]);
        await (silent ? markMessageAsRead(wamid) : markReadAndTyping(wamid));
      } catch (error) {
        console.warn("[whatsapp-bot] falha ao confirmar o recebimento:", errorSummary(error));
      }
    }),
  );
}
