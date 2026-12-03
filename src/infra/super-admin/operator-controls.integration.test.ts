/** Suspensão de loja, autenticador e registro do operador, com SQL real (PGlite). */
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { safeAuditDetails } from "@/core/super-admin/audit";
import { base32Encode, matchTotp, totpCode, totpStep } from "@/core/super-admin/totp";
import { getStoreStatus } from "@/core/store/opening-hours";
import { operatorControlStatements } from "@/infra/db/operator-controls-sql";
import { diningTables, operatorAuditLog, storeSettings, superAdminTotp, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { loadStoreSettings } from "@/infra/db/store-settings";
import { createTableOrder } from "@/infra/tables/tables";
import { isTenantSuspended } from "@/infra/tenant/suspension";
import { listWhatsAppStoreIds } from "@/infra/whatsapp/stores";

import { listOperatorActions, recordOperatorAction } from "./audit";
import { setTenantSuspension } from "./tenants";
import { consumeTotp, startTotpEnrollment, totpState } from "./totp";

const day = { enabled: true, open: "00:00", close: "23:59" };
const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };
const EMAIL = "operador@brasko.test";
let flagship = "";
let store = "";

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(32, 5).toString("base64"));
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "env-number");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "env-token");
  await resetTestDb();
  const { db } = await getTestDb();
  flagship = await seedTenant(db);
  store = await seedTenant(db);
  await db.update(tenants).set({ slug: "passaporteburguer" }).where(eq(tenants.id, flagship));
  await db.insert(storeSettings).values({ tenantId: store, openingHours: hours, isOpenOverride: true } as never);
});

describe("loja suspensa", () => {
  it("aparece fechada mesmo aberta à força e não recebe pedido; reativada volta como estava", async () => {
    const { db } = await getTestDb();
    const product = await seedProduct(db, store, "X", 1000);
    const [table] = await db.insert(diningTables).values({ tenantId: store, label: "1", qrToken: "b".repeat(36) }).returning({ id: diningTables.id });
    const order = () => createTableOrder({ tenantId: store, tableId: table.id, items: [{ productId: product, quantity: 1, addons: [] }], origin: "COUNTER", mayOpenTable: true });
    const open = async () => {
      const s = (await loadStoreSettings(store))!;
      return [s.suspended, getStoreStatus({ openingHours: s.openingHours, isOpenOverride: s.isOpenOverride }).isOpen];
    };

    expect(await setTenantSuspension({ tenantId: store, suspend: true, reason: "mensalidade" })).toMatchObject({ ok: true });
    expect(await open()).toEqual([true, false]);
    expect(await order()).toMatchObject({ ok: false });
    expect(await isTenantSuspended(store)).toBe(true);

    await setTenantSuspension({ tenantId: store, suspend: false, reason: null });
    expect(await open()).toEqual([false, true]);
    expect(await order()).toMatchObject({ ok: true });
  });

  it("sai da lista do agendador; a loja padrão não pode ser suspensa", async () => {
    expect(await setTenantSuspension({ tenantId: flagship, suspend: true, reason: "x" })).toMatchObject({ ok: false });
    const { db } = await getTestDb();
    await db.update(tenants).set({ status: "SUSPENDED" }).where(eq(tenants.id, flagship));
    expect(await listWhatsAppStoreIds()).toEqual([]);
  });
});

describe("autenticador", () => {
  it("gera os códigos do padrão (RFC 6238)", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpCode(secret, totpStep(new Date(59_000)))).toBe("287082");
    expect(totpCode(secret, totpStep(new Date(1_111_111_109_000)))).toBe("081804");
    expect(matchTotp(secret, "28 7082", new Date(89_000), null)).toBe(1);
    expect(matchTotp(secret, "287082", new Date(200_000), null)).toBeNull();
  });

  it("cadastro, confirmação e código de uso único; o segredo fica cifrado", async () => {
    expect(await totpState(EMAIL)).toBe("NOT_ENABLED");
    const first = (await startTotpEnrollment(EMAIL))!;
    expect((await startTotpEnrollment(EMAIL))!.secret).toBe(first.secret);
    const { db } = await getTestDb();
    const [row] = await db.select().from(superAdminTotp);
    expect(row.secretEncrypted).not.toContain(first.secret);

    const now = new Date("2026-12-03T12:00:00Z");
    const code = totpCode(first.secret, totpStep(now));
    expect(await consumeTotp(EMAIL, code, { now })).toBe(false); // ainda não confirmado
    expect(await consumeTotp(EMAIL, code, { now, confirm: true })).toBe(true);
    expect(await totpState(EMAIL)).toBe("ENABLED");
    expect(await consumeTotp(EMAIL, code, { now })).toBe(false); // reuso
    const next = new Date(now.getTime() + 30_000);
    expect(await consumeTotp(EMAIL, totpCode(first.secret, totpStep(next)), { now: next })).toBe(true);
    expect(await startTotpEnrollment(EMAIL)).toBeNull();
  });
});

describe("registro do operador", () => {
  it("guarda a ação sem nada que pareça segredo", async () => {
    await recordOperatorAction({ email: EMAIL, action: "TENANT_SUSPENDED", tenantId: store, tenantSlug: "loja", details: { motivo: "atraso", senha: "abc", totpCode: "123456", accessToken: "t" } });
    const [row] = await listOperatorActions();
    expect(row.details).toEqual({ motivo: "atraso" });
    const { db } = await getTestDb();
    await db.delete(tenants).where(eq(tenants.id, store));
    expect(await db.select().from(operatorAuditLog)).toHaveLength(1);
    expect(safeAuditDetails({ password: "x" })).toEqual({});
  });
});

describe("migração dos controles", () => {
  it("só acrescenta e pode repetir; loja existente fica ativa", async () => {
    const pg = new PGlite();
    await pg.exec("CREATE TABLE tenants (id serial PRIMARY KEY); INSERT INTO tenants DEFAULT VALUES;");
    for (let run = 0; run < 2; run++) for (const statement of operatorControlStatements) await pg.exec(statement);
    expect((await pg.query("select status from tenants")).rows).toEqual([{ status: "ACTIVE" }]);
  });
});
