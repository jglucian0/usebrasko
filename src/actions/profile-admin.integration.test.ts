/**
 * Perfil do usuário logado com SQL real (PGlite): só a linha do usuário da SESSÃO muda, nunca a de outra pessoa (IDOR),
 * a foto precisa ser dele, a senha atual é conferida e a troca derruba as outras sessões.
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { avatarKey } from "@/core/admin/profile";
import { adminUsers, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

const state = vi.hoisted(() => ({
  session: null as null | { userId: string; tenantId: string; name: string; role: "OWNER" | "KITCHEN"; tokenVersion: number; avatarUrl: string | null },
  setCookie: vi.fn(),
  invalidate: vi.fn(),
  deleted: vi.fn(),
  verifyImage: vi.fn(),
  allowed: true,
}));

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session, invalidateAdminActiveCache: state.invalidate }));
vi.mock("@/infra/auth/session", () => ({ setAdminSessionCookie: state.setCookie }));
vi.mock("@/infra/security/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: state.allowed }) }));
vi.mock("@/infra/storage/r2", () => ({ deleteMediaObject: state.deleted }));
/* A conferência dos bytes busca a imagem na rede: aqui ela é simulada (o comportamento real tem teste próprio). */
vi.mock("@/infra/storage/verify-image", () => ({ verifyMediaImage: state.verifyImage }));
vi.mock("@/lib/cache/cache-tags", () => ({ revalidateStoreCache: vi.fn(), CACHE_TAGS: { storeConfig: "store-config" } }));

import { changeMyEmail, changeMyPassword, saveMyAvatar, saveMyProfile, savePanelLogo } from "./profile-admin";

const CDN = "https://cdn.usebrasko.com.br";
const CURRENT = "senha-atual-1";
let tenantId: string;
let me: string;
let other: string;

async function userRow(id: string) {
  const { db } = await getTestDb();
  const [row] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
  return row;
}

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  const hash = bcrypt.hashSync(CURRENT, 4);
  const [a] = await db
    .insert(adminUsers)
    .values({ tenantId, name: "Karina Gabriele", email: "karina@loja.com", passwordHash: hash, role: "OWNER" })
    .returning({ id: adminUsers.id });
  const [b] = await db
    .insert(adminUsers)
    .values({ tenantId, name: "Outro Usuário", email: "outro@loja.com", passwordHash: hash, role: "KITCHEN", phone: "44911112222" })
    .returning({ id: adminUsers.id });
  me = a.id;
  other = b.id;
  state.session = { userId: me, tenantId, name: "Karina Gabriele", role: "OWNER", tokenVersion: 0, avatarUrl: null };
  state.allowed = true;
  state.setCookie.mockReset();
  state.invalidate.mockReset();
  state.deleted.mockReset().mockResolvedValue(true);
  state.verifyImage.mockReset().mockResolvedValue({ ok: true });
  vi.stubEnv("R2_PUBLIC_URL", CDN);
});

describe("sem sessão nada acontece", () => {
  it("recusa tudo e não grava", async () => {
    state.session = null;
    expect((await saveMyProfile({ name: "X Y" })).ok).toBe(false);
    expect((await saveMyAvatar({ url: null })).ok).toBe(false);
    expect((await changeMyPassword({ currentPassword: CURRENT, newPassword: "nova-senha-9", confirmPassword: "nova-senha-9" })).ok).toBe(false);
    expect((await changeMyEmail({ newEmail: "x@y.com", currentPassword: CURRENT })).ok).toBe(false);
    expect((await userRow(me)).name).toBe("Karina Gabriele");
  });
});

describe("nome e telefone", () => {
  it("atualiza só o usuário da sessão e renova o cookie com o nome novo", async () => {
    const result = await saveMyProfile({ name: "  Karina G. Silva ", phone: "(44) 99999-8888" });
    expect(result.ok).toBe(true);
    expect(await userRow(me)).toMatchObject({ name: "Karina G. Silva", phone: "44999998888" });
    expect(state.setCookie).toHaveBeenCalledWith(expect.objectContaining({ userId: me, name: "Karina G. Silva" }));
    expect(await userRow(other)).toMatchObject({ name: "Outro Usuário", phone: "44911112222" }); // intacto
  });

  it("IDOR: userId, tenantId e role enviados no corpo são ignorados", async () => {
    await saveMyProfile({ name: "Nome Novo", userId: other, tenantId: "00000000-0000-4000-8000-000000000000", role: "KITCHEN" });
    expect((await userRow(me)).name).toBe("Nome Novo");
    expect((await userRow(me)).role).toBe("OWNER");
    expect((await userRow(other)).name).toBe("Outro Usuário");
  });

  it("telefone inválido e nome curto são recusados sem gravar; telefone vazio apaga", async () => {
    expect(await saveMyProfile({ name: "Karina", phone: "123" })).toMatchObject({ ok: false });
    expect(await saveMyProfile({ name: "K" })).toMatchObject({ ok: false });
    expect((await userRow(me)).name).toBe("Karina Gabriele");
    await saveMyProfile({ name: "Karina Gabriele", phone: "(44) 99999-8888" });
    await saveMyProfile({ name: "Karina Gabriele", phone: "" });
    expect((await userRow(me)).phone).toBeNull();
  });
});

describe("foto de perfil", () => {
  const mine = (n: number) => `${CDN}/${avatarKey(tenantId, me, "webp", n)}`;

  it("grava a foto do próprio usuário, apaga o arquivo antigo do R2 e renova o cookie", async () => {
    expect((await saveMyAvatar({ url: mine(1) })).ok).toBe(true);
    expect(state.deleted).not.toHaveBeenCalled(); // não havia foto antiga
    expect(state.setCookie).toHaveBeenLastCalledWith(expect.objectContaining({ avatarUrl: mine(1) }));

    expect((await saveMyAvatar({ url: mine(2) })).ok).toBe(true);
    expect(state.deleted).toHaveBeenCalledWith(avatarKey(tenantId, me, "webp", 1));
    expect((await userRow(me)).avatarUrl).toBe(mine(2));
  });

  it("arquivo enviado que NÃO é imagem é recusado: nada é gravado nem apagado", async () => {
    state.verifyImage.mockResolvedValue({ ok: false, error: "O arquivo enviado não é uma imagem válida" });
    expect(await saveMyAvatar({ url: mine(1) })).toMatchObject({ ok: false, error: expect.stringContaining("não é uma imagem") });
    expect((await userRow(me)).avatarUrl).toBeNull();
    expect(state.setCookie).not.toHaveBeenCalled();
    expect(state.deleted).not.toHaveBeenCalled();
  });

  it("remover a foto não busca imagem nenhuma", async () => {
    await saveMyAvatar({ url: null });
    expect(state.verifyImage).not.toHaveBeenCalled();
  });

  it("remover a foto limpa o perfil e apaga o arquivo", async () => {
    await saveMyAvatar({ url: mine(1) });
    expect((await saveMyAvatar({ url: null })).ok).toBe(true);
    expect((await userRow(me)).avatarUrl).toBeNull();
    expect(state.deleted).toHaveBeenCalledWith(avatarKey(tenantId, me, "webp", 1));
  });

  it("recusa a foto de OUTRO usuário, de outra loja, de host estranho ou de formato antigo", async () => {
    const theirs = `${CDN}/${avatarKey(tenantId, other, "webp", 1)}`;
    const otherTenant = `${CDN}/${avatarKey("99999999-9999-4999-8999-999999999999", me, "webp", 1)}`;
    for (const url of [theirs, otherTenant, `https://evil.com/${avatarKey(tenantId, me, "webp", 1)}`, `${CDN}/${tenantId}/avatar/uuid-antigo.webp`]) {
      expect(await saveMyAvatar({ url })).toMatchObject({ ok: false });
    }
    expect((await userRow(me)).avatarUrl).toBeNull();
    expect(state.deleted).not.toHaveBeenCalled();
  });

  it("nunca apaga o arquivo de outra pessoa, mesmo que esteja no perfil (dado legado)", async () => {
    const { db } = await getTestDb();
    await db.update(adminUsers).set({ avatarUrl: `${CDN}/${avatarKey(tenantId, other, "webp", 7)}` }).where(eq(adminUsers.id, me));
    await saveMyAvatar({ url: null });
    expect(state.deleted).not.toHaveBeenCalled();
    expect((await userRow(me)).avatarUrl).toBeNull();
  });

  it("não mexe na foto do outro usuário", async () => {
    await saveMyAvatar({ url: mine(1) });
    expect((await userRow(other)).avatarUrl).toBeNull();
  });
});

describe("troca de senha", () => {
  const body = { currentPassword: CURRENT, newPassword: "nova-senha-9", confirmPassword: "nova-senha-9" };

  it("senha atual correta: troca o hash, sobe a versão da sessão e mantém ESTE aparelho logado", async () => {
    const before = await userRow(me);
    expect((await changeMyPassword(body)).ok).toBe(true);
    const after = await userRow(me);
    expect(await bcrypt.compare("nova-senha-9", after.passwordHash)).toBe(true);
    expect(await bcrypt.compare(CURRENT, after.passwordHash)).toBe(false);
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    expect(state.invalidate).toHaveBeenCalledWith(tenantId, me);
    expect(state.setCookie).toHaveBeenCalledWith(expect.objectContaining({ tokenVersion: after.tokenVersion }));
    expect((await userRow(other)).passwordHash).toBe(before.passwordHash); // outro usuário intacto
  });

  it("senha atual errada: erro no campo, nada muda", async () => {
    const before = await userRow(me);
    const result = await changeMyPassword({ ...body, currentPassword: "errada-123" });
    expect(result).toMatchObject({ ok: false, error: "A senha atual está incorreta.", fieldErrors: { currentPassword: ["A senha atual está incorreta."] } });
    const after = await userRow(me);
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.tokenVersion).toBe(before.tokenVersion);
    expect(state.setCookie).not.toHaveBeenCalled();
  });

  it("confirmação divergente, senha curta ou igual à atual: recusa antes de tocar no banco", async () => {
    expect(await changeMyPassword({ ...body, confirmPassword: "diferente-9" })).toMatchObject({ ok: false });
    expect(await changeMyPassword({ currentPassword: CURRENT, newPassword: "curta", confirmPassword: "curta" })).toMatchObject({ ok: false });
    expect(await changeMyPassword({ currentPassword: CURRENT, newPassword: CURRENT, confirmPassword: CURRENT })).toMatchObject({ ok: false });
    expect(await bcrypt.compare(CURRENT, (await userRow(me)).passwordHash)).toBe(true);
  });

  it("muitas tentativas de senha atual: bloqueia", async () => {
    state.allowed = false;
    expect(await changeMyPassword(body)).toMatchObject({ ok: false, error: expect.stringContaining("Muitas tentativas") });
    expect(await bcrypt.compare(CURRENT, (await userRow(me)).passwordHash)).toBe(true);
  });

  it("IDOR: um userId no corpo não troca a senha de outra pessoa", async () => {
    const before = await userRow(other);
    await changeMyPassword({ ...body, userId: other });
    expect((await userRow(other)).passwordHash).toBe(before.passwordHash);
    expect(await bcrypt.compare("nova-senha-9", (await userRow(me)).passwordHash)).toBe(true);
  });
});

describe("troca de e-mail", () => {
  it("com a senha atual, grava em minúsculas", async () => {
    expect((await changeMyEmail({ newEmail: "  Karina.Nova@Loja.com ", currentPassword: CURRENT })).ok).toBe(true);
    expect((await userRow(me)).email).toBe("karina.nova@loja.com");
  });

  it("senha atual errada não troca", async () => {
    const result = await changeMyEmail({ newEmail: "novo@loja.com", currentPassword: "errada-123" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { currentPassword: expect.any(Array) } });
    expect((await userRow(me)).email).toBe("karina@loja.com");
  });

  it("e-mail de outro usuário (mesmo com maiúsculas) é recusado", async () => {
    const result = await changeMyEmail({ newEmail: "OUTRO@loja.com", currentPassword: CURRENT });
    expect(result).toMatchObject({ ok: false, fieldErrors: { newEmail: expect.any(Array) } });
    expect((await userRow(me)).email).toBe("karina@loja.com");
  });

  it("manter o próprio e-mail não conta como duplicado", async () => {
    expect((await changeMyEmail({ newEmail: "KARINA@loja.com", currentPassword: CURRENT })).ok).toBe(true);
  });
});

describe("logo do painel x logo do cardápio", () => {
  const MENU_LOGO = "https://cdn.usebrasko.com.br/cardapio-logo.webp";
  async function tenantRow() {
    const { db } = await getTestDb();
    const [row] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    return row;
  }

  it("o dono troca o logo do PAINEL e o logo do CARDÁPIO continua como estava", async () => {
    const { db } = await getTestDb();
    await db.update(tenants).set({ logoUrl: MENU_LOGO }).where(eq(tenants.id, tenantId));
    const panel = `${CDN}/${tenantId}/logo/painel.webp`;
    expect((await savePanelLogo({ url: panel })).ok).toBe(true);
    const row = await tenantRow();
    expect(row.panelLogoUrl).toBe(panel);
    expect(row.logoUrl).toBe(MENU_LOGO); // o cardápio não mudou
  });

  it("logo do painel que NÃO é imagem é recusado e nada é gravado", async () => {
    state.verifyImage.mockResolvedValue({ ok: false, error: "O arquivo enviado não é uma imagem válida" });
    expect(await savePanelLogo({ url: `${CDN}/${tenantId}/logo/falso.png` })).toMatchObject({ ok: false });
    expect((await tenantRow()).panelLogoUrl).toBeNull();
  });

  it("remover o logo do painel não mexe no do cardápio", async () => {
    const { db } = await getTestDb();
    await db.update(tenants).set({ logoUrl: MENU_LOGO, panelLogoUrl: `${CDN}/${tenantId}/logo/painel.webp` }).where(eq(tenants.id, tenantId));
    expect((await savePanelLogo({ url: null })).ok).toBe(true);
    const row = await tenantRow();
    expect(row.panelLogoUrl).toBeNull();
    expect(row.logoUrl).toBe(MENU_LOGO);
  });

  it("só o proprietário troca; o operador é recusado", async () => {
    state.session = { ...state.session!, role: "KITCHEN" };
    expect(await savePanelLogo({ url: `${CDN}/${tenantId}/logo/x.webp` })).toMatchObject({ ok: false });
    expect((await tenantRow()).panelLogoUrl).toBeNull();
  });

  it("recusa imagem de outra loja, de outra pasta ou de fora", async () => {
    for (const url of [`${CDN}/99999999-9999-4999-8999-999999999999/logo/x.webp`, `${CDN}/${tenantId}/products/x.webp`, "https://evil.com/x.png"]) {
      expect(await savePanelLogo({ url })).toMatchObject({ ok: false });
    }
    expect((await tenantRow()).panelLogoUrl).toBeNull();
  });
});
