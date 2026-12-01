/**
 * Integração (SQL real): a foto de um produto só entra se o arquivo enviado é mesmo uma imagem (conferência dos
 * primeiros bytes). Foto que já estava salva não é rebuscada, para salvar o produto não depender da rede.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { categories, products } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

const state = vi.hoisted(() => ({
  session: null as null | { userId: string; tenantId: string; name: string; role: "OWNER" | "KITCHEN" },
  verifyImage: vi.fn(),
}));

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session }));
vi.mock("@/infra/storage/verify-image", () => ({ verifyMediaImage: state.verifyImage }));
vi.mock("@/lib/cache/cache-tags", () => ({
  revalidateStoreCache: vi.fn(),
  CACHE_TAGS: { menu: "menu", storeConfig: "store-config", deliveryRules: "delivery-rules" },
}));

import { saveProduct } from "./admin";

const CDN = "https://cdn.usebrasko.com.br";
let tenantId: string;
let categoryId: string;

const input = (over: Record<string, unknown> = {}) => ({ categoryId, name: "X-Burger", priceCents: 3500, imageUrl: null, ...over });

async function allProducts() {
  const { db } = await getTestDb();
  return db.select().from(products).where(eq(products.tenantId, tenantId));
}

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  const [cat] = await db.insert(categories).values({ tenantId, name: "Lanches" }).returning({ id: categories.id });
  categoryId = cat.id;
  state.session = { userId: "22222222-2222-4222-8222-222222222222", tenantId, name: "Dono", role: "OWNER" };
  state.verifyImage.mockReset().mockResolvedValue({ ok: true });
});

describe("foto de produto", () => {
  it("arquivo que NÃO é imagem é recusado e o produto não é criado", async () => {
    state.verifyImage.mockResolvedValue({ ok: false, error: "O arquivo enviado não é uma imagem válida" });
    const result = await saveProduct(input({ imageUrl: `${CDN}/${tenantId}/products/falso.png` }));
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("não é uma imagem") });
    expect(await allProducts()).toHaveLength(0);
  });

  it("imagem verdadeira entra normalmente", async () => {
    const url = `${CDN}/${tenantId}/products/ok.webp`;
    expect((await saveProduct(input({ imageUrl: url }))).ok).toBe(true);
    expect(state.verifyImage).toHaveBeenCalledWith(url);
    expect((await allProducts())[0].imageUrl).toBe(url);
  });

  it("trocar por arquivo falso em produto existente é recusado e a foto antiga fica", async () => {
    const old = `${CDN}/${tenantId}/products/antiga.webp`;
    const created = await saveProduct(input({ imageUrl: old }));
    if (!created.ok) throw new Error("setup falhou");
    state.verifyImage.mockResolvedValue({ ok: false, error: "O arquivo enviado não é uma imagem válida" });
    const result = await saveProduct(input({ id: created.data.id, imageUrl: `${CDN}/${tenantId}/products/falso.png` }));
    expect(result.ok).toBe(false);
    expect((await allProducts())[0].imageUrl).toBe(old);
  });

  it("salvar sem trocar a foto não busca a imagem de novo (nem depende da rede)", async () => {
    const url = `${CDN}/${tenantId}/products/ok.webp`;
    const created = await saveProduct(input({ imageUrl: url }));
    if (!created.ok) throw new Error("setup falhou");
    state.verifyImage.mockReset().mockResolvedValue({ ok: false, error: "rede fora" });
    expect((await saveProduct(input({ id: created.data.id, imageUrl: url, name: "X-Burger Duplo" }))).ok).toBe(true);
    expect(state.verifyImage).not.toHaveBeenCalled();
  });

  it("produto sem foto não busca imagem nenhuma", async () => {
    expect((await saveProduct(input())).ok).toBe(true);
    expect(state.verifyImage).not.toHaveBeenCalled();
  });
});
