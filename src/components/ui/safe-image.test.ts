// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { StoreBadgeCard } from "@/components/admin/store-badge-card";
import { StoreLogo } from "@/components/storefront/store-logo";

import { SafeImage } from "./safe-image";

afterEach(() => cleanup());

const fallback = createElement("span", { "data-testid": "plano-b" }, "plano B");

describe("SafeImage", () => {
  it("mostra a imagem quando ela carrega", () => {
    render(createElement(SafeImage, { src: "https://cdn.usebrasko.com.br/a.webp", alt: "Logo", fallback }));
    expect(screen.getByAltText("Logo").getAttribute("src")).toBe("https://cdn.usebrasko.com.br/a.webp");
    expect(screen.queryByTestId("plano-b")).toBeNull();
  });

  it("se a imagem falhar, some a imagem quebrada e aparece o plano B", () => {
    render(createElement(SafeImage, { src: "https://cdn.usebrasko.com.br/quebrada.webp", alt: "Logo", fallback }));
    fireEvent.error(screen.getByAltText("Logo"));
    expect(screen.queryByAltText("Logo")).toBeNull();
    expect(screen.getByTestId("plano-b")).toBeTruthy();
  });

  it("sem endereço mostra direto o plano B", () => {
    render(createElement(SafeImage, { src: null, fallback }));
    expect(screen.getByTestId("plano-b")).toBeTruthy();
  });

  it("um endereço novo tenta de novo depois de uma falha", () => {
    const { rerender } = render(createElement(SafeImage, { src: "https://x/quebrada.webp", alt: "Logo", fallback }));
    fireEvent.error(screen.getByAltText("Logo"));
    expect(screen.getByTestId("plano-b")).toBeTruthy();
    rerender(createElement(SafeImage, { src: "https://x/nova.webp", alt: "Logo", fallback }));
    expect(screen.getByAltText("Logo").getAttribute("src")).toBe("https://x/nova.webp");
  });
});

describe("onde a logo aparece", () => {
  it("cartão da loja no menu: logo que não carrega vira a inicial colorida", () => {
    const { container } = render(createElement(StoreBadgeCard, { name: "Passaporte Burguer", color: "#FF5A1F", logoUrl: "https://cdn.usebrasko.com.br/x.webp", isOpen: false }));
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("store-badge-initial").textContent).toBe("P");
  });

  it("cabeçalho do site: logo que não carrega vira o nome da loja em texto", () => {
    const { container } = render(createElement(StoreLogo, { store: { name: "Divino Burguer", logoUrl: "https://cdn.usebrasko.com.br/y.webp", flagship: false } }));
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("Divino Burguer");
  });
});
