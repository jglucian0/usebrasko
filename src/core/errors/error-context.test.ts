import { describe, expect, it } from "vitest";

import { classifyHost, type HostConfig } from "@/core/tenant/host";

import { notFoundCopy, readableTextOn, resolveErrorContext, SERVER_ERROR_COPY, type ErrorStore } from "./error-context";

const config: HostConfig = { baseDomain: "usebrasko.com.br", panelHost: "app.usebrasko.com.br" };
const store: ErrorStore = { name: "Divino Burguer", color: "#2563EB", logoUrl: null };
const ctx = (host: string, pathname: string, s: ErrorStore | null = null) =>
  resolveErrorContext({ target: classifyHost(host, config), pathname, store: s });

describe("contexto de plataforma e painel", () => {
  it("app.usebrasko.com.br: identidade Brasko e Voltar para o Painel", () => {
    expect(ctx("app.usebrasko.com.br", "/qualquer")).toEqual({ kind: "panel", primary: { label: "Voltar para o Painel", href: "/admin/pedidos" } });
  });
  it("painel.<domínio da loja> também é painel", () => {
    expect(ctx("painel.passaporteburguer.com.br", "/x", store).kind).toBe("panel");
  });
  it.each(["usebrasko.com.br", "www.usebrasko.com.br"])("%s: Ir para a Página Inicial", (host) => {
    expect(ctx(host, "/x")).toEqual({ kind: "platform", primary: { label: "Ir para a Página Inicial", href: "/" } });
  });
  it("rotas /admin e /super-admin são painel mesmo no endereço de uma loja", () => {
    expect(ctx("divinoburguer.usebrasko.com.br", "/admin/nada", store)).toMatchObject({ kind: "panel", primary: { href: "/admin/pedidos" } });
    expect(ctx("divinoburguer.usebrasko.com.br", "/super-admin/x", store)).toMatchObject({ kind: "panel", primary: { href: "/super-admin" } });
  });
  it("não confunde /administracao com /admin", () => {
    expect(ctx("divinoburguer.usebrasko.com.br", "/administracao", store).kind).toBe("store");
  });
  it("endereço reservado da plataforma leva ao site da Brasko", () => {
    expect(ctx("api.usebrasko.com.br", "/")).toMatchObject({ kind: "platform", primary: { label: "Conhecer a Brasko", href: "https://usebrasko.com.br" } });
  });
});

describe("contexto de loja", () => {
  it("subdomínio da loja: identidade da loja e Voltar para o Cardápio", () => {
    expect(ctx("divinoburguer.usebrasko.com.br", "/pagina-que-nao-existe", store)).toEqual({
      kind: "store",
      store,
      primary: { label: "Voltar para o Cardápio", href: "/" },
    });
  });
  it("domínio próprio válido também", () => {
    expect(ctx("passaporteburguer.com.br", "/x", { ...store, name: "Passaporte Burguer" })).toMatchObject({ kind: "store", store: { name: "Passaporte Burguer" } });
  });
  it("subdomínio inexistente: Brasko e Conhecer a Brasko", () => {
    expect(ctx("naoexiste.usebrasko.com.br", "/", null)).toEqual({ kind: "store-missing", primary: { label: "Conhecer a Brasko", href: "https://usebrasko.com.br" } });
  });
  it("domínio sem loja cadastrada cai no mesmo caso", () => {
    expect(ctx("dominio-desconhecido.com.br", "/", null).kind).toBe("store-missing");
  });
});

describe("textos", () => {
  it("loja inexistente explica o que fazer", () => {
    expect(notFoundCopy("store-missing")).toEqual({
      code: "404",
      title: "Loja não encontrada",
      message: "Verifique o endereço digitado ou entre em contato com o restaurante.",
    });
  });
  it("os demais 404 são genéricos, sem tema de passaporte", () => {
    for (const kind of ["panel", "platform", "store"] as const) {
      const copy = notFoundCopy(kind);
      expect(copy.title).toBe("Página não encontrada");
      expect(`${copy.title} ${copy.message}`).not.toMatch(/passaporte|portão|destino|embarque/i);
    }
  });
  it("erro 500 não vaza jargão técnico", () => {
    expect(SERVER_ERROR_COPY.code).toBe("500");
    expect(SERVER_ERROR_COPY.message).not.toMatch(/stack|exception|undefined|null|TypeError/i);
  });
});

describe("readableTextOn", () => {
  it("texto escuro em fundo claro e branco em fundo escuro", () => {
    expect(readableTextOn("#FFFFFF")).toBe("#121417");
    expect(readableTextOn("#f5a623")).toBe("#121417");
    expect(readableTextOn("#121417")).toBe("#FFFFFF");
    expect(readableTextOn("#2563EB")).toBe("#FFFFFF");
  });
  it("cor inválida usa a Brasa", () => {
    expect(readableTextOn("laranja")).toBe("#FFFFFF");
  });
});
