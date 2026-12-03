/** Saúde das lojas e alertas ao operador, com SQL real (PGlite). A Meta e a Resend são simuladas. */
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { classifyMetaTokenResponse, isPeerCronStale, operatorAlertRecipients } from "@/core/super-admin/alerts";
import { operatorAlertStatements } from "@/infra/db/operator-alerts-sql";
import { operatorAlerts, printAgents, printJobs, storeSettings, tenants, tenantWhatsappChannels } from "@/infra/db/schema";
import { encryptSecret } from "@/infra/security/secret-box";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
vi.mock("@/lib/cron/guard", () => ({ isAnyStoreWithinOperatingWindow: async () => true }));

import { listOpenAlerts, notifyOpenAlerts, raiseAlert, recordHeartbeat, resolveAlert } from "./alerts";
import { loadStoresHealth } from "./health";
import { checkMetaTokens, checkPrinting, watchFromFollowups, watchFromSaiposRetry } from "./monitor";
import { noteWebhookRefusal, resetWebhookRefusalThrottle } from "./webhook-refusal";

const KEY = Buffer.alloc(32, 7).toString("base64");
const NOW = new Date("2026-12-03T22:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const day = { enabled: true, open: "00:00", close: "23:59" };
const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };

const emails: { to: string[]; text: string }[] = [];
const meta = { status: 200, body: "{}" };
let emailStatus = 200;
let store = "";

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("WHATSAPP_ENCRYPTION_KEY", KEY);
  vi.stubEnv("RESEND_API_KEY", "re_teste");
  vi.stubEnv("OPERATOR_ALERT_EMAILS", "operador@brasko.test");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "");
  vi.stubEnv("PLATFORM_WHATSAPP_PHONE_NUMBER_ID", "");
  emails.length = 0;
  meta.status = 200;
  meta.body = "{}";
  emailStatus = 200;
  resetWebhookRefusalThrottle();
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    if (String(url).includes("resend.com")) {
      if (emailStatus === 200) emails.push(JSON.parse(init!.body!));
      return new Response("{}", { status: emailStatus });
    }
    return new Response(meta.body, { status: meta.status });
  });
  await resetTestDb();
  const { db } = await getTestDb();
  store = await seedTenant(db);
  await db.insert(storeSettings).values({ tenantId: store, openingHours: hours, printSettings: { mode: "ALL" } } as never);
  await db.insert(tenantWhatsappChannels).values({ tenantId: store, phoneNumberId: "123", wabaId: "w", accessTokenEncrypted: await encryptSecret(KEY, "token") });
});
afterEach(() => vi.unstubAllGlobals());

describe("regras", () => {
  it("só a recusa explícita da Meta conta", () => {
    expect(classifyMetaTokenResponse(400, '{"error":{"code":190}}')).toBe("REFUSED");
    expect(classifyMetaTokenResponse(401, "")).toBe("REFUSED");
    expect(classifyMetaTokenResponse(500, "erro")).toBe("UNKNOWN");
    expect(classifyMetaTokenResponse(400, '{"error":{"code":4}}')).toBe("UNKNOWN");
    expect(classifyMetaTokenResponse(200, "")).toBe("OK");
  });

  it("destinatários: lista própria ou os operadores", () => {
    expect(operatorAlertRecipients({ OPERATOR_ALERT_EMAILS: " A@x.com, lixo " })).toEqual(["a@x.com"]);
    expect(operatorAlertRecipients({})).toEqual([]);
  });

  it("no começo do expediente o registro de ontem não é falha", () => {
    const old = { lastRunAt: later(-600), streakStartedAt: later(-900) };
    expect(isPeerCronStale({ self: { lastRunAt: NOW, streakStartedAt: later(-5) }, peer: old, expected: true, now: NOW })).toBe(false);
    expect(isPeerCronStale({ self: { lastRunAt: NOW, streakStartedAt: later(-40) }, peer: old, expected: true, now: NOW })).toBe(true);
    expect(isPeerCronStale({ self: { lastRunAt: NOW, streakStartedAt: later(-40) }, peer: old, expected: false, now: NOW })).toBe(false);
  });
});

describe("aviso por e-mail", () => {
  it("token recusado gera UM aviso, não um por ciclo; volta a avisar depois de 24 h; encerra quando o token volta", async () => {
    meta.status = 401;
    for (let cycle = 0; cycle < 3; cycle++) {
      await checkMetaTokens(later(cycle * 5));
      await notifyOpenAlerts(later(cycle * 5));
    }
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toEqual(["operador@brasko.test"]);
    expect(emails[0].text).toContain("recusou o token");

    await notifyOpenAlerts(later(25 * 60));
    expect(emails).toHaveLength(2);

    meta.status = 500; // instabilidade não encerra
    await checkMetaTokens(later(26 * 60));
    expect(await listOpenAlerts()).toHaveLength(1);
    meta.status = 200;
    await checkMetaTokens(later(27 * 60));
    expect(await listOpenAlerts()).toHaveLength(0);
  });

  it("envio recusado não perde o aviso", async () => {
    await raiseAlert({ key: "cron:x", kind: "CRON", message: "parado" }, NOW);
    emailStatus = 500;
    expect(await notifyOpenAlerts(NOW)).toBe(0);
    emailStatus = 200;
    expect(await notifyOpenAlerts(later(5))).toBe(1);
  });

  it("reaberto depois de resolvido ganha nova data de início", async () => {
    await raiseAlert({ key: "k", kind: "CRON", message: "a" }, NOW);
    await raiseAlert({ key: "k", kind: "CRON", message: "a" }, later(5));
    expect((await listOpenAlerts())[0].firstSeenAt).toEqual(NOW);
    await resolveAlert("k", later(6));
    await raiseAlert({ key: "k", kind: "CRON", message: "a" }, later(60));
    expect((await listOpenAlerts())[0].firstSeenAt).toEqual(later(60));
  });

  it("webhook recusado repetido grava um alerta só e expira sozinho", async () => {
    await noteWebhookRefusal("asaas", store, NOW);
    await noteWebhookRefusal("asaas", store, later(1));
    expect(await listOpenAlerts()).toHaveLength(1);
    await watchFromFollowups(later(25 * 60));
    expect((await listOpenAlerts()).filter((a) => a.kind === "WEBHOOK")).toHaveLength(0);
  });
});

describe("vigias", () => {
  it("um agendamento percebe que o outro parou e encerra quando volta", async () => {
    await recordHeartbeat("saiposRetry", NOW);
    for (let m = 5; m <= 45; m += 5) await watchFromFollowups(later(m));
    expect((await listOpenAlerts()).map((a) => a.key)).toContain("cron:saiposRetry");
    await watchFromSaiposRetry(later(46));
    expect((await listOpenAlerts()).map((a) => a.key)).not.toContain("cron:saiposRetry");
  });

  it("impressora calada com a loja aberta ou com comanda presa abre alerta; resolvida, encerra", async () => {
    const { db } = await getTestDb();
    await db.insert(printAgents).values({ tenantId: store, tokenHash: "h", lastSeenAt: later(-30) });
    await checkPrinting(NOW);
    expect(await listOpenAlerts()).toHaveLength(1);

    await db.update(printAgents).set({ lastSeenAt: NOW });
    await checkPrinting(NOW);
    expect(await listOpenAlerts()).toHaveLength(0);

    await db.insert(printJobs).values({ tenantId: store, payload: "x", createdAt: later(-20) });
    await checkPrinting(NOW);
    expect((await listOpenAlerts())[0].message).toContain("paradas");
  });

  it("loja suspensa não gera alerta", async () => {
    const { db } = await getTestDb();
    await db.update(tenants).set({ status: "SUSPENDED" }).where(eq(tenants.id, store));
    await db.insert(printAgents).values({ tenantId: store, tokenHash: "h", lastSeenAt: later(-30) });
    meta.status = 401;
    await checkMetaTokens(NOW);
    await checkPrinting(NOW);
    expect(await listOpenAlerts()).toHaveLength(0);
  });
});

describe("semáforo", () => {
  it("cada loja vê só o que é dela", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    meta.status = 401;
    await checkMetaTokens(NOW);
    const health = await loadStoresHealth(NOW);
    expect(health.find((h) => h.tenantId === store)!.level).toBe("DOWN");
    const clean = health.find((h) => h.tenantId === other)!;
    expect(clean.level).toBe("OK");
    expect(clean.items.find((i) => i.id === "whatsapp")!.level).toBe("OFF");
  });
});

describe("migração", () => {
  it("pode repetir", async () => {
    const pg = new PGlite();
    for (let run = 0; run < 2; run++) for (const statement of operatorAlertStatements) await pg.exec(statement);
    expect((await pg.query("select count(*)::int as n from operator_alerts")).rows).toEqual([{ n: 0 }]);
    expect(operatorAlerts).toBeDefined();
  });
});
