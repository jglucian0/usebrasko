// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/admin", () => ({ saveBotMessages: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

import { DEFAULT_BOT_MESSAGES } from "@/core/store/bot-messages";

import { BotMessagesForm } from "./bot-messages-form";

afterEach(() => cleanup());

const placeholders = (niche?: string) => {
  const { container } = render(createElement(BotMessagesForm, { messages: DEFAULT_BOT_MESSAGES, storeName: "Loja Teste", niche }));
  return Array.from(container.querySelectorAll("textarea")).map((t) => t.placeholder).join(" | ");
};

describe("exemplos de texto do bot seguem o nicho da loja", () => {
  it("hamburgueria: chapa quente e lanche", () => {
    const text = placeholders("HAMBURGUERIA");
    expect(text).toContain("A chapa já está quente");
    expect(text).toContain("o lanche de hoje");
  });
  it("pizzaria: forno aceso e pizza, sem chapa nem lanche", () => {
    const text = placeholders("PIZZARIA");
    expect(text).toContain("O forno já está aceso");
    expect(text).toContain("a pizza de hoje");
    expect(text).toContain("🍕");
    expect(text).not.toMatch(/chapa|lanche|🍔/i);
  });
  it("restaurante e cafeteria também", () => {
    expect(placeholders("RESTAURANTE")).toContain("o prato de hoje");
    const coffee = placeholders("CAFETERIA");
    expect(coffee).toContain("Já estamos prontos para atender");
    expect(coffee).toContain("☕");
    expect(coffee).not.toMatch(/chapa|lanche|🍔/i);
  });
  it("sem nicho informado mantém o padrão histórico (hamburgueria)", () => {
    expect(placeholders()).toContain("A chapa já está quente");
  });
  it("a prévia troca {loja} pelo nome da loja", () => {
    const { container } = render(createElement(BotMessagesForm, { messages: { ...DEFAULT_BOT_MESSAGES, reopenText: "Já abrimos na {loja}!" }, storeName: "Pizza do Zé", niche: "PIZZARIA" }));
    expect(container.textContent).toContain("Já abrimos na Pizza do Zé!");
  });
});
