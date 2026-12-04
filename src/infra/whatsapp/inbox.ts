import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import {
  whatsappInboxBuffer,
  whatsappMessages,
  whatsappSessions,
} from "@/infra/db/schema";

import { allowBotTurn } from "./bot-guard";
import { DEBOUNCE_MS } from "./intent";
import { errorSummary } from "./log";
import { parseRatingReplyId, parseRatingText } from "@/core/store/ratings";
import { SESSION_IDLE_RESET_MS } from "./session-rules";
import type { InboundMessage } from "./webhook";
import { currentWaTenantId, SESSION_KEY, sessionWhere } from "@/infra/whatsapp/tenant-data";
import { isTenantSuspended } from "@/infra/tenant/suspension";

/** Espera para agrupar mensagens em rajada: só responde se o cliente ficou quieto por esse tempo. */
export { DEBOUNCE_MS };
/** Lock atômico do turno por telefone (whatsapp_sessions.processing_lock_until). */
export const TURN_LOCK_MS = 30_000;
/** Quantas vezes um turno pode reencadear o seguinte (mensagens que chegaram enquanto respondia). */
const MAX_FOLLOW_UPS = 3;
/** Falhou (IA/Meta fora)? Silêncio total para o cliente e nova tentativa depois deste intervalo. */
export const RETRY_DELAY_MS = 8_000;
/** Passado este tempo no mesmo webhook (teto da função: 60 s) a nova tentativa fica para a varredura do cron. */
const RETRY_WINDOW_MS = 38_000;
/** Mensagem parada na fila há mais que isto é pega pela varredura (retryStalledInbox). */
const STALLED_AFTER_MS = 30_000;

/**
 * Adquire o lock do turno de forma atômica (um único statement):
 *   INSERT ... ON CONFLICT (phone) DO UPDATE SET processing_lock_until = now()+30s
 *   WHERE processing_lock_until IS NULL OR processing_lock_until < now()
 * Sem linha devolvida => outro turno já está respondendo este telefone.
 */
async function acquireTurnLock(tenantId: string, phone: string): Promise<boolean> {
  const until = new Date(Date.now() + TURN_LOCK_MS);
  const rows = await db
    .insert(whatsappSessions)
    .values({ tenantId, phone, processingLockUntil: until })
    .onConflictDoUpdate({
      target: SESSION_KEY,
      set: { processingLockUntil: until },
      setWhere: or(isNull(whatsappSessions.processingLockUntil), lt(whatsappSessions.processingLockUntil, sql`now()`)),
    })
    .returning({ phone: whatsappSessions.phone });
  return rows.length > 0;
}

/** Turnos encadeados podem passar de 30 s: renova o lock a cada turno. */
async function renewTurnLock(tenantId: string, phone: string): Promise<void> {
  await db
    .update(whatsappSessions)
    .set({ processingLockUntil: new Date(Date.now() + TURN_LOCK_MS) })
    .where(sessionWhere(tenantId, phone))
    .catch((error) => console.error("[whatsapp-bot] falha ao renovar o lock:", errorSummary(error)));
}

async function releaseTurnLock(tenantId: string, phone: string): Promise<void> {
  await db
    .update(whatsappSessions)
    .set({ processingLockUntil: null })
    .where(sessionWhere(tenantId, phone))
    .catch((error) => console.error("[whatsapp-bot] falha ao liberar o lock:", errorSummary(error)));
}

/**
 * Grava no buffer. `onConflictDoNothing` por wamid => reentrega da Meta é ignorada.
 * Retorna só as mensagens realmente novas.
 */
export async function bufferInbound(messages: InboundMessage[]): Promise<InboundMessage[]> {
  const fresh: InboundMessage[] = [];
  if (messages.length === 0) return fresh;
  const tenantId = await currentWaTenantId();
  for (const m of messages) {
    const inserted = await db
      .insert(whatsappInboxBuffer)
      .values({ tenantId, phone: m.phone, wamid: m.wamid, payload: m })
      .onConflictDoNothing({ target: whatsappInboxBuffer.wamid })
      .returning({ id: whatsappInboxBuffer.id });
    if (inserted.length > 0) fresh.push(m);
  }
  return fresh;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Após 3 turnos que falharam, o item é dado como processado (a IA não fica em loop). */
export const MAX_ATTEMPTS = 3;
/** Reserva do lote durante o turno; se o processo morrer, expira e o item volta à fila. */
export const LOCK_MS = 120_000;

/**
 * Debounce por telefone. Após esperar, se chegou mensagem mais recente (de outra execução),
 * esta encerra; a última execução assume todas as pendentes agrupadas.
 *
 * Não-perda: o lote é só RESERVADO (lock + attempts) ao começar; `processed = true` só depois que o
 * turno da IA terminou e a resposta foi enviada. Se falhar, os itens voltam à fila (com a contagem de
 * tentativas) e entram no próximo turno desse cliente, até MAX_ATTEMPTS.
 */
export async function processAfterDebounce(
  phone: string,
  myLastWamid: string,
  delayMs = DEBOUNCE_MS,
  followUps = 0,
  /** Espera depois de um turno interrompido (o cliente continuou digitando), mesmo que o primeiro tenha sido imediato. */
  regroupMs = delayMs,
): Promise<void> {
  await sleep(delayMs);
  const tenantId = await currentWaTenantId();

  const [latest] = await db
    .select({ wamid: whatsappInboxBuffer.wamid })
    .from(whatsappInboxBuffer)
    .where(pendingWhere(tenantId, phone))
    .orderBy(desc(whatsappInboxBuffer.receivedAt), desc(whatsappInboxBuffer.id))
    .limit(1);
  if (!latest || latest.wamid !== myLastWamid) return; // outra execução assume (ou já processado)

  // Lock atômico por telefone: se outro turno está respondendo, encerra sem duplicar a resposta.
  // As mensagens novas ficam no buffer (processed = false); o turno ativo as atende em fila, sem atropelar.
  if (!(await acquireTurnLock(tenantId, phone))) return;

  const startedAt = Date.now();
  const seen = new Set<string>();
  try {
    let run = await claimAndRunBatch(tenantId, phone);
    run.ids.forEach((id) => seen.add(id));

    // O turno acima já PERSISTIU a resposta em whatsapp_messages. Só então olha o que chegou enquanto
    // respondia e encadeia o próximo turno AINDA com o lock (nenhum outro turno entra no meio).
    for (let i = followUps; i < MAX_FOLLOW_UPS + 2; i++) {
      if ((await pendingWamids(tenantId, phone, seen)).length === 0) break;
      // Turno interrompido (cliente escreveu de novo): espera ele terminar de digitar e refaz com tudo junto.
      if (run.interrupted) await sleep(regroupMs);
      if (run.failed) {
        // Sem tempo para outra tentativa neste webhook: a varredura do cron refaz (nada é dito ao cliente).
        const retryIn = regroupMs === 0 ? 0 : RETRY_DELAY_MS; // sem reagrupamento = modo de teste/varredura
        if (Date.now() - startedAt + retryIn > RETRY_WINDOW_MS) break;
        await sleep(retryIn);
      }
      await renewTurnLock(tenantId, phone);
      run = await claimAndRunBatch(tenantId, phone);
      if (run.ids.length === 0 && !run.interrupted && !run.failed) break;
      run.ids.forEach((id) => seen.add(id));
    }
  } finally {
    await releaseTurnLock(tenantId, phone);
  }

  // Corrida na borda: mensagem que entrou depois da última checagem e antes de liberar o lock
  // não conseguiu o lock; sem webhook novo ela ficaria encalhada.
  if (followUps < MAX_FOLLOW_UPS) {
    const fresh = await pendingWamids(tenantId, phone, seen);
    if (fresh.length > 0) await processAfterDebounce(phone, fresh[0], 0, followUps + 1);
  }
}

/** Mensagens deste telefone, nesta loja, que ainda esperam um turno. */
const pendingWhere = (tenantId: string, phone: string) =>
  and(eq(whatsappInboxBuffer.tenantId, tenantId), eq(whatsappInboxBuffer.phone, phone), eq(whatsappInboxBuffer.processed, false));

/** wamids (mais recente primeiro) das mensagens ainda não processadas, fora as que este turno já tratou. */
async function pendingWamids(tenantId: string, phone: string, seen: Set<string>): Promise<string[]> {
  const pending = await db
    .select({ id: whatsappInboxBuffer.id, wamid: whatsappInboxBuffer.wamid })
    .from(whatsappInboxBuffer)
    .where(pendingWhere(tenantId, phone))
    .orderBy(desc(whatsappInboxBuffer.receivedAt), desc(whatsappInboxBuffer.id));
  return pending.filter((r) => !seen.has(r.id)).map((r) => r.wamid);
}

/**
 * Reserva o lote pendente, roda o turno e atualiza o buffer. Devolve os ids do lote tratado.
 * `interrupted` = o cliente escreveu de novo no meio do turno: nada foi enviado e o lote voltou à fila para ser
 * refeito junto com a(s) mensagem(ns) nova(s).
 */
async function claimAndRunBatch(tenantId: string, phone: string): Promise<{ ids: string[]; interrupted: boolean; failed: boolean }> {
  // Reserva atômica: só uma execução leva as linhas (as já reservadas e não expiradas ficam de fora).
  const now = new Date();
  const claimed = await db
    .update(whatsappInboxBuffer)
    .set({ attempts: sql`${whatsappInboxBuffer.attempts} + 1`, lockedUntil: new Date(now.getTime() + LOCK_MS) })
    .where(
      and(
        pendingWhere(tenantId, phone),
        or(isNull(whatsappInboxBuffer.lockedUntil), lt(whatsappInboxBuffer.lockedUntil, now)),
      ),
    )
    .returning({
      id: whatsappInboxBuffer.id,
      payload: whatsappInboxBuffer.payload,
      receivedAt: whatsappInboxBuffer.receivedAt,
      attempts: whatsappInboxBuffer.attempts,
    });
  if (claimed.length === 0) return { ids: [], interrupted: false, failed: false };

  const ordered = [...claimed].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const ids = ordered.map((r) => r.id);
  const batch = ordered.map((r) => r.payload as InboundMessage);

  let ok: boolean | "superseded" = false;
  try {
    ok = await handleBatch(tenantId, phone, batch);
  } catch (error) {
    console.error("[whatsapp-bot] falha no lote:", errorSummary(error));
  }

  if (ok === "superseded") {
    // Devolve o lote à fila sem gastar tentativa: a próxima rodada leva todas as mensagens de uma vez.
    await db
      .update(whatsappInboxBuffer)
      .set({ attempts: sql`greatest(${whatsappInboxBuffer.attempts} - 1, 0)`, lockedUntil: null })
      .where(and(eq(whatsappInboxBuffer.tenantId, tenantId), inArray(whatsappInboxBuffer.id, ids)));
    return { ids: [], interrupted: true, failed: false };
  }

  if (ok) {
    await db
      .update(whatsappInboxBuffer)
      .set({ processed: true, lockedUntil: null })
      .where(and(eq(whatsappInboxBuffer.tenantId, tenantId), inArray(whatsappInboxBuffer.id, ids)));
    return { ids, interrupted: false, failed: false };
  }

  // Falhou: itens que já esgotaram as tentativas são dados como processados; os demais voltam à fila.
  const giveUp = ordered.filter((r) => r.attempts >= MAX_ATTEMPTS).map((r) => r.id);
  const retry = ordered.filter((r) => r.attempts < MAX_ATTEMPTS).map((r) => r.id);
  if (giveUp.length > 0) {
    console.error("[whatsapp-bot] desistindo de itens após tentativas esgotadas:", giveUp.length);
    await alertStore(tenantId, phone);
    await db
      .update(whatsappInboxBuffer)
      .set({ processed: true, lockedUntil: null })
      .where(and(eq(whatsappInboxBuffer.tenantId, tenantId), inArray(whatsappInboxBuffer.id, giveUp)));
  }
  if (retry.length > 0) {
    await db
      .update(whatsappInboxBuffer)
      .set({ lockedUntil: null })
      .where(and(eq(whatsappInboxBuffer.tenantId, tenantId), inArray(whatsappInboxBuffer.id, retry)));
  }
  // Os que voltam à fila NÃO entram em `seen`: a próxima rodada (ou a varredura do cron) os reprocessa.
  const handledIds = ordered.filter((r) => r.attempts >= MAX_ATTEMPTS).map((r) => r.id);
  return { ids: handledIds, interrupted: false, failed: retry.length > 0 };
}

/**
 * Esgotou as tentativas: o cliente não recebe nada. Fica só o registro no histórico (aparece no painel como
 * atendimento pendente); NÃO se manda WhatsApp para a loja, porque o número do bot é o mesmo do atendente.
 */
async function alertStore(tenantId: string, phone: string): Promise<void> {
  await db
    .insert(whatsappMessages)
    .values({ tenantId, phone, role: "system", content: "HANDOFF: o assistente não conseguiu responder (falha após várias tentativas)", mediaType: "text" })
    .catch(() => undefined);
}

/**
 * Varredura (chamada pelo cron): mensagens do cliente paradas na fila, por falha anterior ou função que morreu,
 * são reprocessadas. Nada é enviado ao cliente além da resposta normal. Roda no escopo de UMA loja.
 */
export async function retryStalledInbox(limit = 10): Promise<number> {
  const tenantId = await currentWaTenantId();
  const cutoff = new Date(Date.now() - STALLED_AFTER_MS);
  const rows = await db
    .select({ phone: whatsappInboxBuffer.phone, wamid: whatsappInboxBuffer.wamid, receivedAt: whatsappInboxBuffer.receivedAt })
    .from(whatsappInboxBuffer)
    .where(and(eq(whatsappInboxBuffer.tenantId, tenantId), eq(whatsappInboxBuffer.processed, false), lt(whatsappInboxBuffer.receivedAt, cutoff)))
    .orderBy(desc(whatsappInboxBuffer.receivedAt))
    .limit(200);
  const latestByPhone = new Map<string, string>();
  for (const r of rows) if (!latestByPhone.has(r.phone)) latestByPhone.set(r.phone, r.wamid);
  let count = 0;
  for (const [phone, wamid] of latestByPhone) {
    if (count >= limit) break;
    count++;
    await processAfterDebounce(phone, wamid, 0).catch((e) => console.error("[whatsapp-bot] varredura falhou:", errorSummary(e)));
  }
  return count;
}

/**
 * Registra o contato na sessão. Depois de `SESSION_IDLE_RESET_MS` de silêncio o ciclo recomeça: estado e rascunho
 * voltam ao zero e o histórico anterior deixa de valer. Cadastro, endereço salvo e opt-out ficam.
 */
export async function touchSession(tenantId: string, phone: string) {
  const idle = sql`greatest(${whatsappSessions.lastInteractionAt}, ${whatsappSessions.updatedAt}) < now() - interval '${sql.raw(String(SESSION_IDLE_RESET_MS / 1000))} seconds'`;
  const [row] = await db
    .insert(whatsappSessions)
    .values({ tenantId, phone })
    .onConflictDoUpdate({
      target: SESSION_KEY,
      set: {
        state: sql`case when ${idle} then 'IDLE' else ${whatsappSessions.state} end`,
        draftCart: sql`case when ${idle} then '[]'::jsonb else ${whatsappSessions.draftCart} end`,
        addressConfirmed: sql`case when ${idle} then false else ${whatsappSessions.addressConfirmed} end`,
        paymentMethod: sql`case when ${idle} then null else ${whatsappSessions.paymentMethod} end`,
        sessionStartedAt: sql`case when ${idle} then now() else ${whatsappSessions.sessionStartedAt} end`,
        lastInteractionAt: sql`now()`,
        updatedAt: sql`now()`,
      },
    })
    .returning({ botPausedUntil: whatsappSessions.botPausedUntil });
  return row;
}

/** true = lote concluído (resposta entregue ou bot pausado); false = falhou e deve voltar à fila; "superseded" = chegou mensagem nova no meio. */
async function handleBatch(tenantId: string, phone: string, batch: InboundMessage[]): Promise<boolean | "superseded"> {
  // Histórico (idempotente por wamid).
  await db
    .insert(whatsappMessages)
    .values(
      batch.map((m) => ({
        tenantId,
        wamid: m.wamid,
        phone,
        role: "user" as const,
        content: m.content,
        mediaType: m.mediaType,
      })),
    )
    .onConflictDoNothing({ target: whatsappMessages.wamid });

  const session = await touchSession(tenantId, phone);

  // Nota da avaliação pós-entrega (lista ou "5"): registra, encerra a avaliação e devolve o que sobrar para a atendente.
  // Só carrega o módulo quando o lote parece mesmo uma nota (o caso comum não paga esse custo).
  const looksLikeRating = batch.some(
    (m) => (m.mediaType === "interactive" && parseRatingReplyId(m.replyId)) || (m.mediaType === "text" && parseRatingText(m.content) !== null),
  );
  let pending = batch;
  if (looksLikeRating && !(await isTenantSuspended(tenantId))) {
    const { consumeRatingReplies } = await import("./ratings");
    pending = await consumeRatingReplies(phone, batch);
    if (pending.length === 0) return true;
  }

  // Transbordo humano: só registra, não aciona a IA (concluído).
  if (session?.botPausedUntil && session.botPausedUntil.getTime() > Date.now()) return true;

  /* Loja suspensa: a conversa fica no histórico, sem resposta automática nem custo de IA. */
  if (await isTenantSuspended(tenantId)) return true;

  /* Teto de custo (Gemini): acima dele a mensagem fica só no histórico, sem resposta da IA (visível no painel). */
  if (!(await allowBotTurn(tenantId, phone))) {
    console.warn("[whatsapp-bot] teto de turnos da IA atingido; mensagem registrada sem resposta.");
    return true;
  }

  const { runBotTurn } = await import("./agent");
  if (pending.length === batch.length) return runBotTurn(phone, batch);
  return runBotTurn(phone, pending, undefined, { consumedWamids: batch.filter((m) => !pending.includes(m)).map((m) => m.wamid) });
}
