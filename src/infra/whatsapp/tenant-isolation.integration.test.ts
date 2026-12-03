/**
 * Duas lojas e o MESMO telefone, com SQL real (PGlite): conversa, histórico, fila de retornos, falhas, painel e envio
 * de cada uma ficam separados.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tenants, tenantWhatsappChannels, whatsappFollowups, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
const admin = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => ({ tenantId: admin.tenantId, name: "Dono", role: "OWNER" }) }));

import { listWhatsAppChats, takeOverWhatsAppChat } from "@/actions/whatsapp-admin";
import { loadFailuresReport } from "@/infra/db/failures";
import { getRecoveryReport } from "@/infra/marketing/recovery-report";

import { cancelFollowups, setMarketingOptOut } from "./followups";
import { requestHumanHandoff } from "./handoff";
import { forEachWhatsAppStore, listWhatsAppStoreIds } from "./stores";
import { getTenantId } from "./shared";
import { runWithTenantScope } from "./tenant-scope";

const PHONE = "5543999990022";
const KEY = Buffer.alloc(32, 7).toString("base64");
let flagship = "";
let other = "";

const inStore = <T>(tenantId: string, fn: () => Promise<T>) => runWithTenantScope({ tenantId }, fn);
const pending = (tenantId: string) => ({ tenantId, phone: PHONE, scheduledFor: new Date(), lastCustomerMessageAt: new Date() });

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  flagship = await seedTenant(db);
  other = await seedTenant(db);
  await db.update(tenants).set({ slug: "passaporteburguer" }).where(eq(tenants.id, flagship));
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "env-number");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "env-token");
  vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
});

describe("isolamento do WhatsApp entre lojas", () => {
  it("o mesmo telefone tem uma conversa em cada loja: pausar e sair do marketing numa não afeta a outra", async () => {
    const { db } = await getTestDb();
    await inStore(flagship, () => requestHumanHandoff(PHONE, "quer falar com alguém"));
    await inStore(other, () => setMarketingOptOut(PHONE));

    const rows = await db.select().from(whatsappSessions).where(eq(whatsappSessions.phone, PHONE));
    expect(rows).toHaveLength(2);
    const a = rows.find((r) => r.tenantId === flagship)!;
    const b = rows.find((r) => r.tenantId === other)!;
    expect([!!a.botPausedUntil, !!a.marketingOptOutAt]).toEqual([true, false]);
    expect([!!b.botPausedUntil, !!b.marketingOptOutAt]).toEqual([false, true]);
  });

  it("a tela de Falhas e o relatório de recuperação mostram só o que é da loja", async () => {
    const { db } = await getTestDb();
    await db.insert(whatsappFollowups).values([
      { ...pending(flagship), status: "CANCELLED", outcome: "SEND_FAILED: Meta #190: Authentication Error" },
      { ...pending(flagship), status: "SKIPPED", outcome: "NO_SAVED_CART" },
      { ...pending(flagship), kind: "ABANDONED_CHAT", status: "SENT", sentAt: new Date() },
    ]);
    await db.insert(whatsappMessages).values({ tenantId: flagship, phone: PHONE, role: "system", content: "HANDOFF: o assistente não conseguiu responder (falha)" });

    const own = await loadFailuresReport(flagship, "24h");
    expect([own.followups.total, own.inbox.total, own.discarded.length]).toEqual([1, 1, 1]);
    const foreign = await loadFailuresReport(other, "24h");
    expect([foreign.totalFailures, foreign.discarded.length]).toEqual([0, 0]);
    expect((await getRecoveryReport(other)).days).toBe(30);
    expect(JSON.stringify(await getRecoveryReport(other))).not.toContain(PHONE);
  });

  it("o painel não lista nem assume conversa de outra loja", async () => {
    const { db } = await getTestDb();
    await db.insert(whatsappSessions).values({ tenantId: flagship, phone: PHONE });

    admin.tenantId = other;
    const listed = await listWhatsAppChats();
    expect(listed.ok && listed.data).toEqual([]);
    expect((await takeOverWhatsAppChat({ phone: PHONE })).ok).toBe(false);
    const [untouched] = await db.select().from(whatsappSessions).where(eq(whatsappSessions.phone, PHONE));
    expect(untouched.botPausedUntil).toBeNull();

    admin.tenantId = flagship;
    const mine = await listWhatsAppChats();
    expect(mine.ok && mine.data.map((c) => c.phone)).toEqual([PHONE]);
  });

  it("cancelar a fila de uma loja deixa a da outra pendente", async () => {
    const { db } = await getTestDb();
    await db.insert(whatsappFollowups).values([pending(flagship), pending(other)]);
    await inStore(other, () => cancelFollowups(PHONE, "CUSTOMER_ACTIVE"));
    const left = await db.select().from(whatsappFollowups).where(and(eq(whatsappFollowups.phone, PHONE), eq(whatsappFollowups.status, "PENDING")));
    expect(left.map((r) => r.tenantId)).toEqual([flagship]);
  });
});

describe("agendador por loja", () => {
  it("loja sem número fica de fora; a padrão entra pelo número do ambiente", async () => {
    expect(await listWhatsAppStoreIds()).toEqual([flagship]);
  });

  it("loja com número próprio entra, cada job roda na própria loja e a falha de uma não para a outra", async () => {
    const { db } = await getTestDb();
    const { encryptSecret } = await import("@/infra/security/secret-box");
    vi.stubEnv("WHATSAPP_ENCRYPTION_KEY", KEY);
    await db.insert(tenantWhatsappChannels).values({
      tenantId: other,
      phoneNumberId: "other-number",
      wabaId: "waba",
      accessTokenEncrypted: await encryptSecret(KEY, "token-da-outra"),
    });
    const ids = await listWhatsAppStoreIds();
    expect([...ids].sort()).toEqual([flagship, other].sort());

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const seen = await forEachWhatsAppStore("teste", ids, async (id) => {
      expect(await getTenantId()).toBe(id);
      if (id === flagship) throw new Error("token vencido");
      return id;
    });
    expect(seen).toEqual([other]);
  });
});
