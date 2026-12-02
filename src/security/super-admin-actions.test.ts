import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatSuperAdminUser } from "@/core/super-admin/access";

const calls = vi.hoisted(() => ({ delete: vi.fn(), create: vi.fn(), update: vi.fn() }));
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
vi.mock("@/infra/super-admin/tenants", () => ({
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
});
afterEach(() => vi.unstubAllEnvs());

const TENANT = "11111111-1111-4111-8111-111111111111";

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
    expect((await deleteTenantAction({ tenantId: TENANT, confirmSlug: "loja-sai", includeOrders: false })).ok).toBe(true);
    expect(calls.delete).toHaveBeenCalledWith({ tenantId: TENANT, confirmSlug: "loja-sai", includeOrders: false, defaultSlug: "passaporteburguer" });

    calls.delete.mockResolvedValue({ ok: false, error: "A loja padrão da plataforma não pode ser excluída." });
    const refused = await deleteTenantAction({ tenantId: TENANT, confirmSlug: "passaporteburguer", includeOrders: true });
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
