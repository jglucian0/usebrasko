/** Avaliação no Google por loja, com SQL real (PGlite): o link vem da página de links; sem ele não há pedido. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findReviewUrl, type LinkItem } from "@/core/store/links-page";
import { PASSPORT_REVIEW_URL } from "@/core/themes/passport-travel/identity";
import { storeSettings, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { loadReviewUrl } from "./review-link";

const link = (over: Partial<LinkItem>): LinkItem => ({ id: "l1", label: "Link", hint: "", url: "https://example.com", icon: "link", highlight: false, ...over });
const REVIEW = "https://g.page/r/abc123/review";

describe("findReviewUrl", () => {
  it("reconhece pelo endereço de avaliar, pela estrela ou pelo texto", () => {
    expect(findReviewUrl([link({ url: REVIEW })])).toBe(REVIEW);
    expect(findReviewUrl([link({ url: "https://maps.app.goo.gl/x", icon: "star" })])).toBe("https://maps.app.goo.gl/x");
    expect(findReviewUrl([link({ url: "https://maps.app.goo.gl/y", label: "Avalie a gente" })])).toBe("https://maps.app.goo.gl/y");
  });

  it("mapa, outro site com estrela e endereço sem https não contam", () => {
    expect(findReviewUrl([link({ url: "https://maps.app.goo.gl/x", icon: "map", label: "Como Chegar" })])).toBeNull();
    expect(findReviewUrl([link({ url: "https://ifood.com.br/loja", icon: "star", label: "Avalie" })])).toBeNull();
    expect(findReviewUrl([link({ url: "http://g.page/r/abc", icon: "star" })])).toBeNull();
    expect(findReviewUrl([])).toBeNull();
  });
});

describe("loadReviewUrl", () => {
  const day = { enabled: true, open: "00:00", close: "23:59" };
  const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };

  async function store(slug: string | null, links: LinkItem[] | null) {
    const { db } = await getTestDb();
    const id = await seedTenant(db);
    if (slug) await db.update(tenants).set({ slug }).where(eq(tenants.id, id));
    await db.insert(storeSettings).values({ tenantId: id, openingHours: hours, ...(links ? { linksPage: { links } } : {}) } as never);
    return id;
  }

  beforeEach(() => resetTestDb());

  it("cada loja usa o link da própria página; sem link, nada", async () => {
    const withLink = await store(null, [link({ url: REVIEW, icon: "star" })]);
    const without = await store(null, [link({ url: "/cardapio", icon: "menu" })]);
    const untouched = await store(null, null);
    expect(await loadReviewUrl(withLink)).toBe(REVIEW);
    expect(await loadReviewUrl(without)).toBeNull();
    expect(await loadReviewUrl(untouched)).toBeNull();
  });

  it("a Passaporte segue com o link dela e, se o dono apagar da página, deixa de pedir", async () => {
    const original = await store("passaporteburguer", null);
    expect(await loadReviewUrl(original)).toBe(PASSPORT_REVIEW_URL);
    const { db } = await getTestDb();
    await db.update(storeSettings).set({ linksPage: { links: [] } as never }).where(eq(storeSettings.tenantId, original));
    expect(await loadReviewUrl(original)).toBeNull();
  });
});
