import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/auth", () => ({ loginAdmin: vi.fn() }));

import { LoginForm } from "./login-form";

describe("login do painel", () => {
  it("mantém a identidade Brasko e mostra a loja identificada pelo endereço", () => {
    const html = renderToStaticMarkup(createElement(LoginForm, { brandName: null, storeName: "Passaporte Burguer" }));
    expect(html).toContain("Acessando: Passaporte Burguer");
    expect(html).toContain("bg-[#FF5A1F]");
    expect(html).toContain("brasko-horizontal-negativo"); // logo da plataforma
    expect(html).not.toMatch(/amber-(100|800)/);
  });

  it("sem loja identificada (painel único) não mostra a tag", () => {
    const html = renderToStaticMarkup(createElement(LoginForm, { brandName: null }));
    expect(html).not.toContain("Acessando:");
  });
});
