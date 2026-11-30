/** Recuperação de senha do painel com SQL real (PGlite): código, consumo único, tentativas e sessões. */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminPasswordResets, adminUsers } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { confirmAdminPasswordReset, requestAdminPasswordReset } from "./admin-recovery";

const EMAIL = "dona@exemplo.com";
let userId: string;
let info: ReturnType<typeof vi.spyOn>;

/** Sem RESEND_API_KEY o código sai no log (dev); o teste o lê dali. */
function lastCode(): string {
  const call = info.mock.calls.at(-1)?.[0] as string;
  return /: (\d{6})$/.exec(call)![1];
}

beforeEach(async () => {
  vi.stubEnv("AUTH_SECRET", "s".repeat(40));
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("NODE_ENV", "test");
  info = vi.spyOn(console, "info").mockImplementation(() => {});
  await resetTestDb();
  const { db } = await getTestDb();
  const tenantId = await seedTenant(db);
  const [user] = await db
    .insert(adminUsers)
    .values({ tenantId, name: "Dona", email: EMAIL, passwordHash: await bcrypt.hash("senha-antiga", 4), role: "OWNER" })
    .returning({ id: adminUsers.id });
  userId = user.id;
});

describe("recuperação de senha do painel", () => {
  it("troca a senha com o código certo, uma única vez, e derruba as sessões", async () => {
    await requestAdminPasswordReset(EMAIL);
    const code = lastCode();
    expect(await confirmAdminPasswordReset(EMAIL, code, "senha-nova-123")).toBe("OK");

    const { db } = await getTestDb();
    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, userId));
    expect(await bcrypt.compare("senha-nova-123", user.passwordHash)).toBe(true);
    expect(user.tokenVersion).toBe(1);
    expect(await confirmAdminPasswordReset(EMAIL, code, "outra-senha-456")).toBe("INVALID");
  });

  it("código errado conta tentativa e, no limite, descarta o código", async () => {
    await requestAdminPasswordReset(EMAIL);
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await confirmAdminPasswordReset(EMAIL, wrong, "senha-nova-123")).toBe("INVALID");
    expect(await confirmAdminPasswordReset(EMAIL, code, "senha-nova-123")).toBe("INVALID");
  });

  it("e-mail desconhecido ou conta desativada não gera código", async () => {
    await requestAdminPasswordReset("ninguem@exemplo.com");
    const { db } = await getTestDb();
    await db.update(adminUsers).set({ isActive: false }).where(eq(adminUsers.id, userId));
    await requestAdminPasswordReset(EMAIL);
    expect(await db.select().from(adminPasswordResets)).toHaveLength(0);
    expect(info).not.toHaveBeenCalled();
  });

  it("pedido repetido em menos de 60 s não envia outro código", async () => {
    await requestAdminPasswordReset(EMAIL);
    await requestAdminPasswordReset(EMAIL);
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("código expirado é recusado", async () => {
    await requestAdminPasswordReset(EMAIL);
    const code = lastCode();
    const { db } = await getTestDb();
    await db.update(adminPasswordResets).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await confirmAdminPasswordReset(EMAIL, code, "senha-nova-123")).toBe("INVALID");
  });

  it("senha curta é recusada sem gastar o código", async () => {
    await requestAdminPasswordReset(EMAIL);
    const code = lastCode();
    expect(await confirmAdminPasswordReset(EMAIL, code, "curta")).toBe("WEAK_PASSWORD");
    expect(await confirmAdminPasswordReset(EMAIL, code, "senha-nova-123")).toBe("OK");
  });
});
