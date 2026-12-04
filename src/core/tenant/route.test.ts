import { describe, expect, it } from "vitest";

import type { HostConfig } from "./host";
import { resolveEdgeRoute } from "./route";

const config: HostConfig = { baseDomain: "usebrasko.com.br", panelHost: "app.usebrasko.com.br" };
const route = (host: string, pathname: string, hasSession = false, search = "") =>
  resolveEdgeRoute({ host, pathname, search, protocol: "https", config, hasSession });
const NEXT = { action: "next" };
const to = (url: string) => ({ action: "redirect", to: url });

describe("domínio raiz da plataforma (usebrasko.com.br e www)", () => {
  it.each(["usebrasko.com.br", "www.usebrasko.com.br"])("%s: a página inicial é reescrita para o site institucional", (host) => {
    expect(route(host, "/")).toEqual({ action: "rewrite", to: "/site" });
  });
  it("o site existe mesmo sem painel configurado, e o endereço interno volta ao público", () => {
    const bare = { baseDomain: "usebrasko.com.br", panelHost: null };
    expect(resolveEdgeRoute({ host: "usebrasko.com.br", pathname: "/", config: bare, hasSession: false })).toEqual({ action: "rewrite", to: "/site" });
    expect(route("usebrasko.com.br", "/site")).toEqual(to("/"));
    expect(route("usebrasko.com.br", "/site/termos")).toEqual(to("/termos"));
  });
  it("/login leva ao login do painel", () => {
    expect(route("usebrasko.com.br", "/login")).toEqual(to("https://app.usebrasko.com.br/admin/login"));
  });
  it("lojas (subdomínio e domínio próprio) nunca são reescritas", () => {
    for (const host of ["divinoburguer.usebrasko.com.br", "minhaloja.com.br"]) {
      for (const p of ["/", "/termos", "/privacidade"]) expect(route(host, p)).toEqual(NEXT);
    }
  });
  it("áreas internas vão para o endereço do painel, mantendo caminho e parâmetros", () => {
    expect(route("usebrasko.com.br", "/admin/pedidos", false, "?x=1")).toEqual(to("https://app.usebrasko.com.br/admin/pedidos?x=1"));
    expect(route("usebrasko.com.br", "/super-admin")).toEqual(to("https://app.usebrasko.com.br/super-admin"));
  });
  it("termos e privacidade são os da plataforma; as demais páginas ficam onde estão", () => {
    expect(route("usebrasko.com.br", "/termos")).toEqual({ action: "rewrite", to: "/site/termos" });
    expect(route("usebrasko.com.br", "/privacidade")).toEqual({ action: "rewrite", to: "/site/privacidade" });
    expect(route("usebrasko.com.br", "/planos")).toEqual(NEXT);
  });
});

describe("app.usebrasko.com.br (operação)", () => {
  it("a página inicial vai ao login, ou aos pedidos com sessão", () => {
    expect(route("app.usebrasko.com.br", "/")).toEqual(to("/admin/login"));
    expect(route("app.usebrasko.com.br", "/", true)).toEqual(to("/admin/pedidos"));
  });
  it("login, painel e super-admin abrem normalmente", () => {
    for (const p of ["/admin/login", "/admin/pedidos", "/super-admin", "/garcom", "/entregador"]) expect(route("app.usebrasko.com.br", p)).toEqual(NEXT);
  });
});

describe("subdomínio automático da loja (<slug>.usebrasko.com.br)", () => {
  it.each(["/", "/cardapio", "/admin", "/admin/login", "/garcom", "/entregador", "/mesa/abc"])("%s abre no próprio endereço", (p) => {
    expect(route("divinoburguer.usebrasko.com.br", p)).toEqual(NEXT);
  });
  it("loja que não existe também passa pelo edge (o 404 vem da página, a partir do índice em cache)", () => {
    expect(route("naoexiste.usebrasko.com.br", "/")).toEqual(NEXT);
  });
});

describe("domínio próprio (passaporteburguer.com.br)", () => {
  it.each(["passaporteburguer.com.br", "www.passaporteburguer.com.br"])("%s: cardápio e áreas da loja abrem no próprio endereço", (host) => {
    for (const p of ["/", "/cardapio", "/admin", "/garcom", "/entregador", "/mesa/xyz"]) expect(route(host, p)).toEqual(NEXT);
  });
});

describe("painel.<domínio da loja>", () => {
  const host = "painel.passaporteburguer.com.br";
  it("a página inicial vai ao login, ou aos pedidos com sessão", () => {
    expect(route(host, "/")).toEqual(to("/admin/login"));
    expect(route(host, "/", true)).toEqual(to("/admin/pedidos"));
  });
  it("o painel abre normalmente", () => {
    expect(route(host, "/admin/pedidos")).toEqual(NEXT);
    expect(route(host, "/admin/login")).toEqual(NEXT);
  });
  it("o cardápio volta ao domínio da loja", () => {
    expect(route(host, "/cardapio", false, "?cupom=X")).toEqual(to("https://passaporteburguer.com.br/cardapio?cupom=X"));
  });
});

describe("webhooks e APIs nunca são redirecionados (POST externo)", () => {
  const hosts = ["usebrasko.com.br", "app.usebrasko.com.br", "passaporteburguer.usebrasko.com.br", "passaporteburguer.com.br", "painel.passaporteburguer.com.br"];
  it.each(hosts)("%s", (host) => {
    for (const p of ["/api/webhooks/asaas", "/api/webhooks/whatsapp", "/api/webhooks/saipos", "/api/cron/saipos-retry"]) expect(route(host, p)).toEqual(NEXT);
  });
});

describe("desenvolvimento e ambientes sem a configuração", () => {
  it("localhost não redireciona nada", () => {
    const dev: HostConfig = { baseDomain: "localhost", panelHost: "app.localhost" };
    expect(resolveEdgeRoute({ host: "localhost:3000", pathname: "/", protocol: "http", config: dev, hasSession: false })).toEqual(NEXT);
    expect(resolveEdgeRoute({ host: "loja1.localhost:3000", pathname: "/", protocol: "http", config: dev, hasSession: false })).toEqual(NEXT);
  });
  it("sem painel configurado o domínio raiz não redireciona", () => {
    const bare = { baseDomain: "usebrasko.com.br", panelHost: null };
    expect(resolveEdgeRoute({ host: "usebrasko.com.br", pathname: "/admin", config: bare, hasSession: false })).toEqual(NEXT);
    expect(resolveEdgeRoute({ host: "usebrasko.com.br", pathname: "/login", config: bare, hasSession: false })).toEqual(NEXT);
  });
  it("workers.dev (sem configuração de domínio) segue como sempre", () => {
    expect(resolveEdgeRoute({ host: "passaporteburguer.conta.workers.dev", pathname: "/", config: { baseDomain: null, panelHost: null }, hasSession: false })).toEqual(NEXT);
  });
});
