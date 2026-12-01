// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  target: { kind: "NONE" } as { kind: string; host?: string; slug?: string },
  pathname: "/" as string | null,
  brand: null as null | { brand: { name: string }; primaryColor: string; logoUrl: string | null },
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers(mocks.pathname ? { "x-pathname": mocks.pathname } : {}) }));
vi.mock("@/infra/tenant/resolve", () => ({ getHostTarget: async () => mocks.target }));
vi.mock("@/infra/brand/get-brand", () => ({ getRequestBrand: async () => mocks.brand }));

import ErrorPage from "./error";
import GlobalError from "./global-error";
import NotFound from "./not-found";

async function renderNotFound() {
  return render(await NotFound());
}
const primary = () => screen.getAllByRole("link")[0] as HTMLAnchorElement;

beforeEach(() => {
  mocks.target = { kind: "NONE" };
  mocks.pathname = "/";
  mocks.brand = null;
});
afterEach(() => cleanup());

describe("NotFound no painel e na plataforma (identidade Brasko)", () => {
  it("app.usebrasko.com.br: logo Brasko, 404 discreto, Voltar para o Painel e nenhum ícone de avião", async () => {
    mocks.target = { kind: "PANEL" };
    mocks.pathname = "/rota-que-nao-existe";
    const { container } = await renderNotFound();

    expect(screen.getByAltText("Brasko").getAttribute("src")).toContain("brasko-horizontal-principal");
    expect(screen.getByTestId("error-code").textContent).toBe("404");
    expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeTruthy();
    expect(primary().textContent).toBe("Voltar para o Painel");
    expect(primary().getAttribute("href")).toBe("/admin/pedidos");
    expect(primary().className).toContain("bg-[#FF5A1F]");
    expect(primary().className).toContain("h-11");
    expect(container.querySelector("svg")).toBeNull(); // sem ícone de avião nem marca d água
    expect(container.querySelector("main")?.getAttribute("data-variant")).toBe("brasko");
    expect(screen.queryByText(/Voltar para o Cardápio/)).toBeNull();
    expect(container.textContent).not.toMatch(/passaporte|portão|destino/i);
  });

  it("painel.<domínio da loja> e /admin também levam ao painel", async () => {
    mocks.target = { kind: "PANEL_OF_DOMAIN", host: "passaporteburguer.com.br" };
    await renderNotFound();
    expect(primary().textContent).toBe("Voltar para o Painel");
    cleanup();

    mocks.target = { kind: "SUBDOMAIN", slug: "divino" };
    mocks.pathname = "/admin/pagina-inexistente";
    await renderNotFound();
    expect(primary().textContent).toBe("Voltar para o Painel");
  });

  it("usebrasko.com.br (institucional): Ir para a Página Inicial", async () => {
    mocks.target = { kind: "PLATFORM_ROOT" };
    await renderNotFound();
    expect(primary().textContent).toBe("Ir para a Página Inicial");
    expect(primary().getAttribute("href")).toBe("/");
  });
});

describe("NotFound no cardápio de uma loja (identidade da loja)", () => {
  it("mostra nome e cor da loja, Voltar para o Cardápio e nada de Brasko, avião ou âmbar fixo", async () => {
    mocks.target = { kind: "SUBDOMAIN", slug: "divino" };
    mocks.pathname = "/pagina-que-nao-existe";
    mocks.brand = { brand: { name: "Divino Burguer" }, primaryColor: "#2563EB", logoUrl: null };
    const { container } = await renderNotFound();

    expect(screen.getByText("Divino Burguer")).toBeTruthy();
    expect(primary().textContent).toBe("Voltar para o Cardápio");
    expect(primary().getAttribute("href")).toBe("/");
    expect(primary().style.backgroundColor).toBe("rgb(37, 99, 235)"); // primaryColor da loja
    expect(primary().style.color).toBe("rgb(255, 255, 255)"); // texto legível sobre o azul
    expect(container.querySelector("main")?.getAttribute("data-variant")).toBe("store");
    expect(screen.queryByAltText("Brasko")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.innerHTML).not.toMatch(/F59E0B|amber-|Passaporte/i);
  });

  it("usa o logo da loja quando existe", async () => {
    mocks.target = { kind: "DOMAIN", host: "divino.com.br" };
    mocks.brand = { brand: { name: "Divino Burguer" }, primaryColor: "#f5a623", logoUrl: "https://cdn.usebrasko.com.br/t1/logo/a.webp" };
    await renderNotFound();
    expect(screen.getByAltText("Divino Burguer").getAttribute("src")).toBe("https://cdn.usebrasko.com.br/t1/logo/a.webp");
    expect(primary().style.color).toBe("rgb(18, 20, 23)"); // fundo claro: texto grafite
  });
});

describe("NotFound de loja inexistente", () => {
  it("<slug-invalido>.usebrasko.com.br: Brasko, explicação clara e Conhecer a Brasko", async () => {
    mocks.target = { kind: "SUBDOMAIN", slug: "naoexiste" };
    mocks.brand = null;
    await renderNotFound();
    expect(screen.getByRole("heading", { name: "Loja não encontrada" })).toBeTruthy();
    expect(screen.getByText("Verifique o endereço digitado ou entre em contato com o restaurante.")).toBeTruthy();
    expect(primary().textContent).toBe("Conhecer a Brasko");
    expect(primary().getAttribute("href")).toBe("https://usebrasko.com.br");
    expect(screen.getByAltText("Brasko")).toBeTruthy();
  });
});

describe("error.tsx (erro 500)", () => {
  const boom = Object.assign(new Error("connection to server failed: SELECT * FROM customers"), { digest: "abc123" });

  it("Tentar novamente aciona reset() e a mensagem técnica NÃO aparece na tela", async () => {
    const reset = vi.fn();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const user = userEvent.setup();
    const { container } = render(createElement(ErrorPage, { error: boom, reset }));

    expect(screen.getByTestId("error-code").textContent).toBe("500");
    expect(screen.getByRole("heading", { name: "Algo deu errado" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/SELECT|connection to server|customers/);
    expect(container.textContent).toContain("abc123"); // só o código curto de suporte
    expect(container.querySelector("svg")).toBeNull();

    const retry = screen.getByRole("button", { name: "Tentar novamente" });
    expect(retry.className).toContain("h-11");
    await user.click(retry);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Voltar ao início" }).getAttribute("href")).toBe("/");
    spy.mockRestore();
  });
});

describe("global-error.tsx", () => {
  it("Brasko com estilos próprios (substitui o layout), botão Tentar novamente e sem vazar o erro", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const html = renderToStaticMarkup(createElement(GlobalError, { error: Object.assign(new Error("stack interno"), { digest: "zzz9" }), reset: () => undefined }));
    expect(html).toContain("<html");
    expect(html).toContain("#121417");
    expect(html).toContain("#FF5A1F");
    expect(html).toContain("Tentar novamente");
    expect(html).toContain("Voltar ao início");
    expect(html).toContain("zzz9");
    expect(html).not.toContain("stack interno");
    expect(html).not.toMatch(/F59E0B|Passaporte/i);
    spy.mockRestore();
  });
});

describe("resquícios da Passaporte nos arquivos de erro", () => {
  const files = ["src/app/not-found.tsx", "src/app/error.tsx", "src/app/global-error.tsx", "src/components/errors/error-screen.tsx"];
  it.each(files)("%s não tem avião, âmbar, fonte condensada nem texto do passaporte", (file) => {
    const source = readFileSync(path.resolve(process.cwd(), file), "utf8");
    expect(source).not.toMatch(/Plane|F59E0B|B45309|amber-|yellow-|font-display|Oswald|Passaporte|Portão|Meu Passaporte/);
  });
});
