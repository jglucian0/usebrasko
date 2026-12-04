import { beforeEach, describe, expect, it, vi } from "vitest";

import { isPrivatePath } from "@/core/seo/private-paths";
import { PLATFORM_PUBLIC_PATHS } from "@/core/seo/platform";

const site = vi.fn();
const updatedAt = vi.fn();

vi.mock("@/infra/seo/request-seo", () => ({ getRequestSite: () => site() }));
vi.mock("@/infra/seo/content-updated-at", () => ({ getContentUpdatedAt: () => updatedAt() }));

import robots from "./robots";
import sitemap from "./sitemap";

const store = (over: { currentOrigin?: string; canonical?: string; indexable?: boolean } = {}) => ({
  kind: "STORE",
  currentOrigin: over.currentOrigin ?? "https://loja1.usebrasko.com.br",
  store: { canonical: over.canonical ?? "https://loja1.usebrasko.com.br", tenantId: "t1", seo: { indexable: over.indexable ?? true } },
});

type Rule = { userAgent: string; allow?: string; disallow: string | string[] };
const firstRule = async () => ((await robots()).rules as Rule[])[0];

beforeEach(() => {
  site.mockResolvedValue(store());
  updatedAt.mockResolvedValue(new Date("2026-12-01T00:00:00Z"));
});

describe("robots.txt por endereço", () => {
  it("libera o site e bloqueia áreas privadas e de API", async () => {
    const rule = await firstRule();
    expect(rule.allow).toBe("/");
    for (const path of ["/api/", "/admin", "/super-admin", "/garcom", "/entregador", "/checkout", "/pedido", "/login", "/milhas", "/meus-pedidos"]) {
      expect(rule.disallow).toContain(path);
    }
  });

  it("o sitemap aponta para o domínio requisitado", async () => {
    expect((await robots()).sitemap).toBe("https://loja1.usebrasko.com.br/sitemap.xml");
    site.mockResolvedValue({ kind: "PLATFORM", origin: "https://usebrasko.com.br", currentOrigin: "https://www.usebrasko.com.br" });
    expect((await robots()).sitemap).toBe("https://www.usebrasko.com.br/sitemap.xml");
  });

  it("o painel e o endereço sem loja não são indexados", async () => {
    site.mockResolvedValue({ kind: "PRIVATE" });
    expect((await firstRule()).disallow).toBe("/");
    expect(await sitemap()).toEqual([]);
  });

  it("o mesmo bloqueio vale por segmento no cabeçalho X-Robots-Tag", () => {
    for (const p of ["/admin", "/admin/pedidos", "/super-admin/login", "/garcom", "/api/orders", "/pedido/1/pagamento", "/checkout"]) expect(isPrivatePath(p)).toBe(true);
    for (const p of ["/", "/cardapio", "/links", "/termos", "/administracao", "/garcom.webmanifest"]) expect(isPrivatePath(p)).toBe(false);
  });
});

describe("sitemap.xml por endereço", () => {
  it("a raiz da plataforma lista só páginas institucionais", async () => {
    site.mockResolvedValue({ kind: "PLATFORM", origin: "https://usebrasko.com.br", currentOrigin: "https://usebrasko.com.br" });
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toEqual(PLATFORM_PUBLIC_PATHS.map((p) => `https://usebrasko.com.br${p}`));
    for (const p of ["/", "/planos", "/sobre", "/calculadora-cmv", "/comecar", "/funcionalidades/whatsapp", "/funcionalidades/relatorios", "/termos", "/privacidade"]) {
      expect(urls).toContain(`https://usebrasko.com.br${p}`);
    }
  });

  it("a loja lista só as próprias URLs, com a data do conteúdo", async () => {
    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toEqual(["https://loja1.usebrasko.com.br/", "https://loja1.usebrasko.com.br/cardapio", "https://loja1.usebrasko.com.br/links"]);
    expect(entries[0].lastModified).toEqual(new Date("2026-12-01T00:00:00Z"));
  });

  it("rascunho e endereço alternativo não publicam sitemap", async () => {
    site.mockResolvedValue(store({ indexable: false }));
    expect(await sitemap()).toEqual([]);
    site.mockResolvedValue(store({ canonical: "https://loja1.com.br" }));
    expect(await sitemap()).toEqual([]);
  });
});
