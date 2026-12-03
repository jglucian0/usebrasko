/**
 * Isolamento por loja das tabelas do WhatsApp (sessões, mensagens, buffer e fila de retornos). O mesmo telefone pode
 * ser cliente de várias lojas: nenhuma consulta pode procurar só pelo telefone.
 *
 * Dentro do atendimento (webhook, cron por loja, link assinado) a loja vem do escopo; fora dele (painel, site) quem
 * chama passa o `tenantId` da própria sessão ou do pedido.
 */
import { and, eq, inArray } from "drizzle-orm";

import { whatsappSessions } from "@/infra/db/schema";

import { getTenantId } from "./shared";

/** Loja da operação em andamento. Sem loja, falha: gravar ou ler "de ninguém" misturaria lojas. */
export async function currentWaTenantId(): Promise<string> {
  const tenantId = await getTenantId();
  if (!tenantId) throw new Error("Operação do WhatsApp sem loja definida.");
  return tenantId;
}

/** A conversa deste telefone NESTA loja. */
export const sessionWhere = (tenantId: string, phone: string) =>
  and(eq(whatsappSessions.tenantId, tenantId), eq(whatsappSessions.phone, phone));

/** A conversa, nesta loja, de qualquer uma das variações do telefone (com e sem o 9º dígito). */
export const sessionAnyWhere = (tenantId: string, phones: string[]) =>
  and(eq(whatsappSessions.tenantId, tenantId), inArray(whatsappSessions.phone, phones));

/** Alvo do `onConflict` das sessões (chave primária). */
export const SESSION_KEY = [whatsappSessions.tenantId, whatsappSessions.phone];
