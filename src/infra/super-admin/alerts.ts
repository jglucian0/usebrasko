/**
 * Alertas ao operador: um registro por problema (a chave identifica o problema), aviso por e-mail quando abre e, se
 * continuar aberto, no máximo um a cada 24 h. Nada aqui lança: alerta nunca derruba o que está sendo vigiado.
 */
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { ALERT_RENOTIFY_MS, buildAlertEmail, operatorAlertRecipients, type AlertKind, type Beat } from "@/core/super-admin/alerts";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { operatorAlerts, operatorHeartbeats, tenants } from "@/infra/db/schema";
import { sendEmail } from "@/infra/email/resend";
import { errorSummary } from "@/infra/whatsapp/log";

/** Falha por falta da migração é esperada (silêncio); o resto vai para o log. */
function report(what: string, error: unknown): void {
  if (!isUndefinedTable(error)) console.error(`[alertas] ${what}:`, errorSummary(error));
}

export type AlertInput = { key: string; kind: AlertKind; message: string; tenantId?: string | null };

export async function raiseAlert(input: AlertInput, now: Date = new Date()): Promise<void> {
  try {
    const [tenant] = input.tenantId ? await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1) : [];
    const values = { kind: input.kind, tenantRef: input.tenantId ?? null, tenantSlug: tenant?.slug ?? null, message: input.message.slice(0, 400), lastSeenAt: now };
    await db
      .insert(operatorAlerts)
      .values({ key: input.key, firstSeenAt: now, ...values })
      .onConflictDoUpdate({
        target: operatorAlerts.key,
        set: {
          ...values,
          firstSeenAt: sql`case when ${operatorAlerts.resolvedAt} is null then ${operatorAlerts.firstSeenAt} else excluded.first_seen_at end`,
          resolvedAt: null,
        },
      });
  } catch (error) {
    report(`não registrou ${input.key}`, error);
  }
}

export async function resolveAlert(key: string, now: Date = new Date()): Promise<void> {
  try {
    await db.update(operatorAlerts).set({ resolvedAt: now }).where(and(eq(operatorAlerts.key, key), isNull(operatorAlerts.resolvedAt)));
  } catch (error) {
    report(`não encerrou ${key}`, error);
  }
}

export async function listOpenAlerts() {
  try {
    return await db.select().from(operatorAlerts).where(isNull(operatorAlerts.resolvedAt)).orderBy(desc(operatorAlerts.lastSeenAt)).limit(200);
  } catch (error) {
    if (isUndefinedTable(error)) return [];
    throw error;
  }
}

/** Envia o que está aberto e ainda não foi avisado. A reserva (`notified_at`) é atômica; se o envio falha, é desfeita. */
export async function notifyOpenAlerts(now: Date = new Date()): Promise<number> {
  try {
    const recipients = operatorAlertRecipients(process.env);
    if (recipients.length === 0 || !process.env.RESEND_API_KEY) return 0;
    const due = await db
      .update(operatorAlerts)
      .set({ notifiedAt: now })
      .where(
        and(
          isNull(operatorAlerts.resolvedAt),
          or(isNull(operatorAlerts.notifiedAt), lt(operatorAlerts.notifiedAt, new Date(now.getTime() - ALERT_RENOTIFY_MS))),
        ),
      )
      .returning({ key: operatorAlerts.key, message: operatorAlerts.message, tenantSlug: operatorAlerts.tenantSlug });
    if (due.length === 0) return 0;
    const panelHost = process.env.PLATFORM_PANEL_HOST;
    const email = buildAlertEmail(due, { environment: process.env.APP_ENV, panelUrl: panelHost ? `https://${panelHost}/super-admin/saude` : null });
    try {
      await sendEmail({ to: recipients, ...email });
    } catch (error) {
      await db.update(operatorAlerts).set({ notifiedAt: null }).where(inArray(operatorAlerts.key, due.map((d) => d.key)));
      throw error;
    }
    return due.length;
  } catch (error) {
    report("não enviou o aviso", error);
    return 0;
  }
}

/** Marca que o agendamento rodou agora. A sequência recomeça se ficou mais de 15 min sem rodar. */
export async function recordHeartbeat(job: string, now: Date = new Date()): Promise<Beat | null> {
  try {
    const [row] = await db
      .insert(operatorHeartbeats)
      .values({ job, lastRunAt: now, streakStartedAt: now })
      .onConflictDoUpdate({
        target: operatorHeartbeats.job,
        set: {
          lastRunAt: now,
          streakStartedAt: sql`case when excluded.last_run_at - ${operatorHeartbeats.lastRunAt} > interval '15 minutes' then excluded.streak_started_at else ${operatorHeartbeats.streakStartedAt} end`,
        },
      })
      .returning({ lastRunAt: operatorHeartbeats.lastRunAt, streakStartedAt: operatorHeartbeats.streakStartedAt });
    return row ?? null;
  } catch (error) {
    report(`não registrou a execução de ${job}`, error);
    return null;
  }
}

export async function listHeartbeats() {
  try {
    return await db.select().from(operatorHeartbeats);
  } catch (error) {
    if (isUndefinedTable(error)) return [];
    throw error;
  }
}
