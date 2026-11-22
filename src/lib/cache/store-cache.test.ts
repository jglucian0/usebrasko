import { beforeEach, describe, expect, it, vi } from "vitest";

type CacheOpts = { tags: string[]; revalidate: number };
const registered: { keyParts: string[]; opts: CacheOpts }[] = [];

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: () => unknown, keyParts: string[], opts: CacheOpts) => {
    registered.push({ keyParts, opts });
    return fn;
  },
}));

const { loadCatalog, loadDeliveryZones } = vi.hoisted(() => ({
  loadCatalog: vi.fn(async () => [{ id: "c1", products: [] }]),
  loadDeliveryZones: vi.fn(async () => [{ id: "z1" }]),
}));
vi.mock("@/infra/db/queries", () => ({ loadCatalog, loadDeliveryZones }));
vi.mock("@/infra/db/store-settings", () => ({
  loadStoreSettings: vi.fn(async () => ({
    isOpenOverride: null,
    estimatedDeliveryMinutes: 40,
    openingHours: { mon: {} },
  })),
}));
vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());

import { fake, type Query } from "@/test/fake-db";

import { getCachedDeliveryZones, getCachedMenu, getCachedOperatingSchedule, getCachedStoreConfig } from "./store-cache";

beforeEach(() => {
  registered.length = 0;
  fake.reset();
  fake.handler = (q: Query) =>
    q.kind === "select" && q.table === "tenants" ? [{ id: "t1", name: "Loja", slug: "loja" }] : [];
});

describe("store-cache", () => {
  it("cardápio: tag 'menu', 4h, chave por tenant", async () => {
    expect(await getCachedMenu("t1")).toEqual([{ id: "c1", products: [] }]);
    expect(registered[0]).toEqual({ keyParts: ["store-menu", "t1"], opts: { tags: ["menu"], revalidate: 14_400 } });
  });

  it("config da loja: tag 'store-config', 4h, com tenant e ajustes", async () => {
    const config = await getCachedStoreConfig("t1");
    expect(registered[0].opts).toEqual({ tags: ["store-config"], revalidate: 14_400 });
    expect(registered[0].keyParts).toEqual(["store-config", "t1"]);
    expect(config?.tenant.id).toBe("t1");
    expect(config?.settings.estimatedDeliveryMinutes).toBe(40);
  });

  it("horário de funcionamento (crons/health): tag 'store-config', 24h, só horários e override", async () => {
    expect(await getCachedOperatingSchedule("t1")).toEqual({ isOpenOverride: null, openingHours: { mon: {} } });
    expect(registered[0]).toEqual({
      keyParts: ["operating-schedule", "t1"],
      opts: { tags: ["store-config"], revalidate: 86_400 },
    });
  });

  it("zonas de entrega: tag 'delivery-rules', 12h", async () => {
    expect(await getCachedDeliveryZones("t1")).toEqual([{ id: "z1" }]);
    expect(registered[0]).toEqual({
      keyParts: ["delivery-zones", "t1"],
      opts: { tags: ["delivery-rules"], revalidate: 43_200 },
    });
  });
});
