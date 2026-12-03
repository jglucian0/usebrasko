/**
 * As verificações que geram alerta ao operador. Rodam de carona nos agendamentos que já existem (o banco já está
 * acordado). Cada agendamento vigia o outro; se OS DOIS pararem, só um monitor externo percebe.
 */
import { and, eq, inArray, isNull, like, lt } from "drizzle-orm";

import { classifyMetaTokenResponse, CRON_STALE_MS, EVENT_ALERT_TTL_MS, isPeerCronStale, TOKEN_CHECK_EVERY_MS, type TokenVerdict } from "@/core/super-admin/alerts";
import { defaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import { operatorAlerts, tenants, tenantWhatsappChannels } from "@/infra/db/schema";
import { decryptSecret } from "@/infra/security/secret-box";
import { whatsappEncryptionKey } from "@/infra/whatsapp/channel";
import { errorSummary } from "@/infra/whatsapp/log";
import { isAnyStoreWithinOperatingWindow } from "@/lib/cron/guard";

import { listHeartbeats, notifyOpenAlerts, raiseAlert, recordHeartbeat, resolveAlert } from "./alerts";
import { findStuckPrinting } from "./print-watch";

const GRAPH = "https://graph.facebook.com/v21.0";
const TOKEN_CONCURRENCY = 4;

export async function checkMetaToken(phoneNumberId: string, accessToken: string): Promise<TokenVerdict> {
  try {
    const res = await fetch(`${GRAPH}/${phoneNumberId}?fields=id`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8_000) });
    return classifyMetaTokenResponse(res.status, res.ok ? "" : await res.text().catch(() => ""));
  } catch {
    return "UNKNOWN";
  }
}

type TokenTarget = { key: string; tenantId: string | null; phoneNumberId: string; token: () => Promise<string>; message: string };

async function tokenTargets(): Promise<TokenTarget[]> {
  const rows = await db
    .select({
      tenantId: tenants.id,
      slug: tenants.slug,
      status: tenants.status,
      phoneNumberId: tenantWhatsappChannels.phoneNumberId,
      token: tenantWhatsappChannels.accessTokenEncrypted,
      channelStatus: tenantWhatsappChannels.status,
    })
    .from(tenants)
    .leftJoin(tenantWhatsappChannels, eq(tenantWhatsappChannels.tenantId, tenants.id));

  const refused = "A Meta recusou o token do WhatsApp da loja: nenhuma mensagem sai. Gere um token permanente e atualize.";
  const envNumber = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const envToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const targets: TokenTarget[] = [];
  for (const r of rows) {
    if (r.status === "SUSPENDED") continue;
    const base = { key: `meta-token:${r.tenantId}`, tenantId: r.tenantId, message: refused };
    if (r.phoneNumberId && r.token && r.channelStatus === "ACTIVE") {
      const sealed = r.token;
      targets.push({
        ...base,
        phoneNumberId: r.phoneNumberId,
        token: async () => decryptSecret(whatsappEncryptionKey() ?? "", sealed),
      });
    } else if (r.slug === defaultTenantSlug() && envNumber && envToken) {
      targets.push({ ...base, phoneNumberId: envNumber, token: async () => envToken });
    }
  }
  const platformNumber = process.env.PLATFORM_WHATSAPP_PHONE_NUMBER_ID;
  const platformToken = process.env.PLATFORM_WHATSAPP_ACCESS_TOKEN;
  if (platformNumber && platformToken) {
    targets.push({
      key: "meta-token:plataforma",
      tenantId: null,
      phoneNumberId: platformNumber,
      token: async () => platformToken,
      message: "A Meta recusou o token do número da plataforma: os códigos de acesso dos clientes de TODAS as lojas não saem.",
    });
  }
  return targets;
}

/** Testa todos os tokens, abre alerta para os recusados e encerra o dos que voltaram (ou foram desconectados). */
export async function checkMetaTokens(now: Date = new Date()): Promise<{ tested: number; refused: number }> {
  const targets = await tokenTargets();
  const queue = [...targets];
  let refused = 0;
  const worker = async () => {
    for (let target = queue.shift(); target; target = queue.shift()) {
      try {
        const verdict = await checkMetaToken(target.phoneNumberId, await target.token());
        if (verdict === "REFUSED") {
          refused++;
          await raiseAlert({ key: target.key, kind: "META_TOKEN", tenantId: target.tenantId, message: target.message }, now);
        } else if (verdict === "OK") await resolveAlert(target.key, now);
      } catch (error) {
        console.error(`[alertas] token não testado (${target.key}):`, errorSummary(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(TOKEN_CONCURRENCY, targets.length) }, worker));
  await resolveMissing("META_TOKEN", targets.map((t) => t.key), now);
  return { tested: targets.length, refused };
}

/** Encerra os alertas de um tipo cujo problema não existe mais. */
async function resolveMissing(kind: "META_TOKEN" | "PRINT", stillValid: string[], now: Date): Promise<void> {
  const open = await db.select({ key: operatorAlerts.key }).from(operatorAlerts).where(and(eq(operatorAlerts.kind, kind), isNull(operatorAlerts.resolvedAt)));
  const gone = open.map((o) => o.key).filter((key) => !stillValid.includes(key));
  if (gone.length > 0) await db.update(operatorAlerts).set({ resolvedAt: now }).where(inArray(operatorAlerts.key, gone));
}

export async function checkPrinting(now: Date = new Date()): Promise<void> {
  const stuck = await findStuckPrinting(now);
  for (const s of stuck) await raiseAlert({ key: `print:${s.tenantId}`, kind: "PRINT", tenantId: s.tenantId, message: s.message }, now);
  await resolveMissing("PRINT", stuck.map((s) => `print:${s.tenantId}`), now);
}

async function expireEventAlerts(now: Date): Promise<void> {
  await db
    .update(operatorAlerts)
    .set({ resolvedAt: now })
    .where(and(like(operatorAlerts.key, "webhook:%"), isNull(operatorAlerts.resolvedAt), lt(operatorAlerts.lastSeenAt, new Date(now.getTime() - EVENT_ALERT_TTL_MS))));
}

export const CRON_LABELS = { whatsappFollowups: "mensagens automáticas", saiposRetry: "reenvio à Saipos" } as const;
type WatchedJob = keyof typeof CRON_LABELS;

async function watchCron(self: WatchedJob, peer: WatchedJob, now: Date): Promise<void> {
  const beat = await recordHeartbeat(self, now);
  if (!beat) return;
  await resolveAlert(`cron:${self}`, now);
  const other = (await listHeartbeats()).find((h) => h.job === peer) ?? null;
  const before = new Date(now.getTime() - CRON_STALE_MS);
  const expected = (await isAnyStoreWithinOperatingWindow(peer, before)) && (await isAnyStoreWithinOperatingWindow(peer, now));
  if (isPeerCronStale({ self: beat, peer: other, expected, now })) {
    await raiseAlert({ key: `cron:${peer}`, kind: "CRON", message: `O agendamento de ${CRON_LABELS[peer]} está há mais de 30 minutos sem rodar.` }, now);
  } else if (other && now.getTime() - other.lastRunAt.getTime() <= CRON_STALE_MS) {
    await resolveAlert(`cron:${peer}`, now);
  }
}

/** Cada verificação é independente e nenhuma derruba o agendamento. */
async function safely(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    console.error(`[alertas] ${label} falhou:`, errorSummary(error));
  }
}

/** De carona no agendamento das mensagens (a cada 5 min). */
export async function watchFromFollowups(now: Date = new Date()): Promise<void> {
  await safely("agendamentos", () => watchCron("whatsappFollowups", "saiposRetry", now));
  await safely("tokens", async () => {
    const last = (await listHeartbeats()).find((h) => h.job === "tokenCheck");
    if (last && now.getTime() - last.lastRunAt.getTime() < TOKEN_CHECK_EVERY_MS) return;
    if (!(await recordHeartbeat("tokenCheck", now))) return;
    await checkMetaTokens(now);
  });
  await safely("impressão", () => checkPrinting(now));
  await safely("webhooks", () => expireEventAlerts(now));
  await notifyOpenAlerts(now);
}

/** De carona no reenvio à Saipos (a cada 2 min): vigia o agendamento das mensagens. */
export async function watchFromSaiposRetry(now: Date = new Date()): Promise<void> {
  await safely("agendamentos", () => watchCron("saiposRetry", "whatsappFollowups", now));
  await notifyOpenAlerts(now);
}
