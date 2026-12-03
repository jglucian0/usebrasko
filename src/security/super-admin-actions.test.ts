import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatSuperAdminUser } from "@/core/super-admin/access";

const calls = vi.hoisted(() => ({ delete: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), audit: vi.fn(), tokens: vi.fn() }));
/* Autenticador do operador: estado e códigos válidos controlados pelo teste. */
const totp = vi.hoisted(() => ({ state: "ENABLED" as "ENABLED" | "NOT_ENABLED", valid: "123456" }));
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined), set: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/cache/cache-tags", () => ({ revalidateStoreCache: vi.fn(), CACHE_TAGS: { storeConfig: "store-config", menu: "menu" } }));
vi.mock("@/infra/security/rate-limit", () => ({ checkRateLimit: vi.fn(), getClientIp: () => "1.1.1.1" }));
vi.mock("@/infra/super-admin/whatsapp", () => ({ disconnectWhatsappChannel: vi.fn() }));
vi.mock("@/infra/whatsapp/channel", () => ({ connectTenantChannel: vi.fn() }));
vi.mock("@/infra/super-admin/audit", () => ({ recordOperatorAction: calls.audit }));
vi.mock("@/infra/super-admin/alerts", () => ({ notifyOpenAlerts: vi.fn() }));
vi.mock("@/infra/super-admin/monitor", () => ({ checkMetaTokens: calls.tokens, checkPrinting: vi.fn() }));
vi.mock("@/infra/super-admin/totp", () => ({
  totpState: async () => totp.state,
  consumeTotp: async (_email: string, code: string) => code === totp.valid,
}));
vi.mock("@/infra/super-admin/tenants", () => ({
  setTenantSuspension: calls.suspend,
  tenantSlug: async () => "loja-sai",
  createTenantAtomic: calls.create,
  updateTenantAsOperator: calls.update,
  deleteTenantAsOperator: calls.delete,
}));

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "x".repeat(40));
  /* Hash bcrypt de mentira: aqui só se testa a sessão, não a senha. */
  vi.stubEnv("SUPER_ADMIN_USERS", formatSuperAdminUser("dono@brasko.com.br", "$2a$10$8IytLfpLpQsVRX/HA3dDX.Nj3YOCqR/q9Ah03t.QC3eP5LLP6Fe7i"));
  jar.value = undefined;
  Object.values(calls).forEach((fn) => fn.mockReset());
  totp.state = "ENABLED";
});
afterEach(() => vi.unstubAllEnvs());

const TENANT = "11111111-1111-4111-8111-111111111111";

describe("teste de saúde", () => {
  it("sem sessão de operador não testa token nenhum", async () => {
    const { runHealthCheckAction } = await import("@/actions/super-admin");
    expect((await runHealthCheckAction()).ok).toBe(false);
    expect(calls.tokens).not.toHaveBeenCalled();
  });
});

describe("ações do super-admin exigem a sessão de operador", () => {
  it("sem sessão: criar, editar e EXCLUIR são recusados e nada é gravado", async () => {
    const { createTenantAction, deleteTenantAction, updateTenantAction } = await import("@/actions/super-admin");
    expect((await deleteTenantAction({ tenantId: TENANT, confirmSlug: "x", includeOrders: true })).ok).toBe(false);
    expect((await updateTenantAction({})).ok).toBe(false);
    expect((await createTenantAction({})).ok).toBe(false);
    expect(calls.delete).not.toHaveBeenCalled();
    expect(calls.update).not.toHaveBeenCalled();
    expect(calls.create).not.toHaveBeenCalled();
  });

  it("sessão de lojista (token de painel) também não exclui loja", async () => {
    const { signAdminToken } = await import("@/infra/auth/session");
    const { deleteTenantAction } = await import("@/actions/super-admin");
    jar.value = await signAdminToken({ userId: "u1", tenantId: TENANT, name: "Dono", role: "OWNER", tokenVersion: 0 });
    expect((await deleteTenantAction({ tenantId: TENANT, confirmSlug: "x", includeOrders: true })).ok).toBe(false);
    expect(calls.delete).not.toHaveBeenCalled();
  });

  it("operador logado exclui; a loja padrão vai como protegida e o resultado do banco volta ao chamador", async () => {
    const { signSuperAdminToken } = await import("@/infra/auth/super-admin-session");
    const { deleteTenantAction } = await import("@/actions/super-admin");
    jar.value = await signSuperAdminToken("dono@brasko.com.br");
    vi.stubEnv("DEFAULT_TENANT_SLUG", "passaporteburguer");
    calls.delete.mockResolvedValue({ ok: true, data: { slug: "loja-sai" } });
    expect((await deleteTenantAction({ tenantId: TENANT, confirmSlug: "loja-sai", includeOrders: false, totpCode: "123456" })).ok).toBe(true);
    expect(calls.delete).toHaveBeenCalledWith(expect.objectContaining({ tenantId: TENANT, confirmSlug: "loja-sai", includeOrders: false, defaultSlug: "passaporteburguer" }));
    expect(calls.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TENANT_DELETED", tenantSlug: "loja-sai" }));

    calls.delete.mockResolvedValue({ ok: false, error: "A loja padrão da plataforma não pode ser excluída." });
    const refused = await deleteTenantAction({ tenantId: TENANT, confirmSlug: "passaporteburguer", includeOrders: true, totpCode: "123456" });
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining("padrão") });
  });

  it("entrada inválida (id que não é UUID) é recusada antes de tocar no banco", async () => {
    const { signSuperAdminToken } = await import("@/infra/auth/super-admin-session");
    const { deleteTenantAction } = await import("@/actions/super-admin");
    jar.value = await signSuperAdminToken("dono@brasko.com.br");
    expect((await deleteTenantAction({ tenantId: "abc", confirmSlug: "x" })).ok).toBe(false);
    expect(calls.delete).not.toHaveBeenCalled();
  });
});

describe("segundo fator nas ações sensíveis", () => {
  const login = async () => {
    const { signSuperAdminToken } = await import("@/infra/auth/super-admin-session");
    jar.value = await signSuperAdminToken("dono@brasko.com.br");
  };

  it("excluir, suspender e trocar a senha do dono exigem um código válido", async () => {
    await login();
    const { deleteTenantAction, setTenantSuspensionAction } = await import("@/actions/super-admin");
    expect((await deleteTenantAction({ tenantId: TENANT, confirmSlug: "loja-sai" })).ok).toBe(false);
    expect((await setTenantSuspensionAction({ tenantId: TENANT, suspend: true, reason: "atraso", totpCode: "000000" })).ok).toBe(false);
    expect([calls.delete.mock.calls.length, calls.suspend.mock.calls.length, calls.audit.mock.calls.length]).toEqual([0, 0, 0]);

    calls.suspend.mockResolvedValue({ ok: true, data: { slug: "loja-sai" } });
    expect((await setTenantSuspensionAction({ tenantId: TENANT, suspend: true, reason: "atraso", totpCode: "123456" })).ok).toBe(true);
    expect(calls.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TENANT_SUSPENDED" }));
  });

  it("operador sem autenticador ligado não age", async () => {
    await login();
    totp.state = "NOT_ENABLED";
    const { setTenantSuspensionAction, createTenantAction } = await import("@/actions/super-admin");
    expect((await setTenantSuspensionAction({ tenantId: TENANT, suspend: false, totpCode: "123456" })).ok).toBe(false);
    expect((await createTenantAction({})).ok).toBe(false);
    expect([calls.suspend.mock.calls.length, calls.create.mock.calls.length]).toEqual([0, 0]);
  });
});

describe("WhatsApp das lojas (super-admin)", () => {
  it("sem sessão de operador, conectar e desconectar são recusados e nada é gravado", async () => {
    const { connectWhatsappChannelAction, disconnectWhatsappChannelAction } = await import("@/actions/super-admin");
    const { connectTenantChannel } = await import("@/infra/whatsapp/channel");
    const { disconnectWhatsappChannel } = await import("@/infra/super-admin/whatsapp");
    const input = { tenantId: "11111111-1111-4111-8111-111111111111", phoneNumberId: "123456789012", wabaId: "123456789013", accessToken: "x".repeat(40) };
    expect((await connectWhatsappChannelAction(input)).ok).toBe(false);
    expect((await disconnectWhatsappChannelAction({ tenantId: input.tenantId })).ok).toBe(false);
    expect(connectTenantChannel).not.toHaveBeenCalled();
    expect(disconnectWhatsappChannel).not.toHaveBeenCalled();
  });
});
