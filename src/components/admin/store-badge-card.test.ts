import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StoreBadgeCard } from "./store-badge-card";

const render = (props: Parameters<typeof StoreBadgeCard>[0]) => renderToStaticMarkup(createElement(StoreBadgeCard, props));

describe("StoreBadgeCard", () => {
  it("mostra inicial, nome, cor da loja e Aberta", () => {
    const html = render({ name: "Passaporte Burguer", color: "#123456", isOpen: true });
    expect(html).toContain("Passaporte Burguer");
    expect(html).toContain(">P<");
    expect(html).toContain("background-color:#123456");
    expect(html).toContain("Aberta");
    expect(html).toContain("bg-emerald-500");
  });

  it("mostra Fechada em vermelho", () => {
    const html = render({ name: "Loja", isOpen: false });
    expect(html).toContain("Fechada");
    expect(html).toContain("bg-red-500");
  });

  it("sem status conhecido não afirma aberta nem fechada", () => {
    const html = render({ name: "Loja", isOpen: null });
    expect(html).not.toContain("Aberta");
    expect(html).not.toContain("Fechada");
  });

  it("fallback de nome e cor quando a loja ainda não tem cadastro", () => {
    const html = render({ name: "", color: "invalida", isOpen: true });
    expect(html).toContain("Minha loja");
    expect(html).toContain("background-color:#FF5A1F");
  });
});
