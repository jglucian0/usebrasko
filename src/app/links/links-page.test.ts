// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildStoreBrand } from "@/core/brand/store-brand";
import type { OpeningHours } from "@/core/store/opening-hours";

const day = { enabled: true, open: "09:00", close: "18:00" };
const hours = { "0": { enabled: false, open: "", close: "" }, "1": day, "2": day, "3": day, "4": day, "5": day, "6": { enabled: true, open: "09:00", close: "12:00" } } as OpeningHours;

const state = vi.hoisted(() => ({ found: null as unknown, data: null as unknown }));

vi.mock("@/actions/storefront", () => ({ getStorefrontData: async () => state.data }));
vi.mock("@/infra/brand/get-brand", () => ({ getBrandOrDefault: async () => state.found }));
vi.mock("next/image", async () => {
  const { createElement } = await import("react");
  return {
    default: (props: Record<string, unknown>) => {
      const { priority, ...rest } = props;
      void priority;
      return createElement("img", rest);
    },
  };
});

import LinksPage from "./page";

const REVIEW = "https://share.google/9GyX9J9cd5KGSRuTY";

const armazemLinks = {
  avatarUrl: null,
  title: "Armazém e Café Dona Luiza",
  tagline: "Cafés especiais, lanches artesanais e empório natural ☕",
  locationLine: "Rua 7 de Setembro, 951 - Centro • Manoel Ribas - PR",
  infoLine: "🍞 Presencial & Delivery 🛵",
  links: [
    { id: "menu", label: "Cardápio Online", hint: "Pedir pelo site", url: "/cardapio", icon: "menu", highlight: true },
    { id: "map", label: "Como Chegar", hint: "Google Maps", url: "https://maps.example/x", icon: "map", highlight: false },
    { id: "review", label: "Avalie no Google", hint: "Conte como foi sua experiência", url: REVIEW, icon: "star", highlight: false },
  ],
};

function setStore(slug: "armazem-dona-luiza" | "passaporteburguer") {
  const flagship = slug === "passaporteburguer";
  const brand = buildStoreBrand({ name: flagship ? "Passaporte Burguer" : "Armazém Dona Luiza", slug, address: flagship ? null : "Rua 7 de Setembro, 951", flagship });
  state.found = {
    brand,
    logoUrl: flagship ? null : "https://cdn.x/logo-dona-luiza.webp",
    primaryColor: flagship ? "#f59e0b" : "#8FA876",
    linksPage: flagship ? null : armazemLinks,
  };
  state.data = { tenant: { phoneWhatsapp: null, openingHours: hours } };
}

beforeEach(() => vi.stubEnv("DEFAULT_TENANT_SLUG", "passaporteburguer"));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("/links do Armazém Dona Luiza", () => {
  it("logo vazada (sem círculo branco) e fundo atmosférico na cor da loja", async () => {
    setStore("armazem-dona-luiza");
    const { container } = render(await LinksPage());
    const logo = screen.getByTestId("links-logo");
    expect(logo.className).not.toContain("bg-white");
    expect(logo.className).not.toContain("rounded-full");
    expect(logo.className).toContain("drop-shadow");
    const main = container.querySelector("main") as HTMLElement;
    expect(main.getAttribute("style")).toContain("--primary: #8FA876");
    expect(main.getAttribute("style")).toContain("background-color");
    expect(screen.getByTestId("links-glow").getAttribute("style")).toContain("color-mix(in srgb, var(--primary) 22%, transparent)");
  });

  it("bloco de informações padronizado e botão Avalie no Google com o link de avaliação", async () => {
    setStore("armazem-dona-luiza");
    render(await LinksPage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Armazém e Café Dona Luiza");
    const tagline = screen.getByText("Cafés especiais, lanches artesanais e empório natural ☕");
    expect(tagline.getAttribute("style")).toContain("rgb(143, 168, 118)");
    expect(screen.getByText(/Rua 7 de Setembro, 951 - Centro • Manoel Ribas - PR/)).toBeTruthy();
    expect(screen.getByTestId("links-info").textContent).toContain("🍞 Presencial & Delivery 🛵");
    // os horários seguem abaixo da modalidade, como na Passaporte
    expect(screen.getByText(/Segunda a Sexta|Seg/)).toBeTruthy();

    const review = screen.getByRole("link", { name: /Avalie no Google/ });
    expect(review.getAttribute("href")).toBe(REVIEW);
    expect(review.textContent).toContain("Conte como foi sua experiência");
    expect(review.className).toContain("bg-white/[0.04]");
    expect(review.className).toContain("backdrop-blur-sm");
    // os demais links continuam
    expect(screen.getByRole("link", { name: /Cardápio Online/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Como Chegar/ })).toBeTruthy();
  });
});

describe("/links da Passaporte Burguer", () => {
  it("segue intacta: título fixo, fundo azul, sem brilho da loja comum e avaliação da viagem", async () => {
    setStore("passaporteburguer");
    const { container } = render(await LinksPage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Passaporte Burguer | Maringá");
    const main = container.querySelector("main") as HTMLElement;
    expect(main.className).toContain("bg-[#0B132B]");
    expect(main.getAttribute("style")).toBeNull();
    expect(screen.queryByTestId("links-glow")).toBeNull();
    expect(container.querySelector(".store-glow")).not.toBeNull();
    const review = screen.getByRole("link", { name: /Avalie no Google/ });
    expect(review.getAttribute("href")).toContain("writereview?placeid=");
    expect(review.textContent).toContain("Conte como foi sua viagem");
  });
});
