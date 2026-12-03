/** Links do WhatsApp: sempre no endereço do cardápio (nunca no painel) e o botão junto de quem fala em "link". */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { storeRedirectTarget } from "@/infra/tenant/link-redirect";

import { appUrl } from "./shared";
import { shouldAttachMenu } from "./start-flow";

afterEach(() => vi.unstubAllEnvs());

describe("appUrl sem escopo", () => {
  it("o ambiente apontando para o painel é ignorado: o link do cliente vai para o cardápio", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.usebrasko.com.br");
    vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
    vi.stubEnv("PLATFORM_PANEL_HOST", "app.usebrasko.com.br");
    expect(appUrl()).toBe("https://www.passaporteburguer.com.br");
  });
});

describe("link antigo aberto no painel", () => {
  const base = { baseUrl: "https://passaporteburguer.com.br", path: "/cardapio-rapido", query: { token: "abc.def", cupom: "VOLTA" } };

  it("vai para o endereço da loja com os mesmos parâmetros", () => {
    expect(storeRedirectTarget({ ...base, currentHost: "app.usebrasko.com.br" })).toBe("https://passaporteburguer.com.br/cardapio-rapido?token=abc.def&cupom=VOLTA");
  });

  it("já no endereço certo, ou sem endereço conhecido: fica (sem laço de redirecionamento)", () => {
    expect(storeRedirectTarget({ ...base, currentHost: "passaporteburguer.com.br" })).toBeNull();
    expect(storeRedirectTarget({ ...base, baseUrl: "http://localhost:3000", currentHost: "localhost:3000" })).toBeNull();
    expect(storeRedirectTarget({ ...base, baseUrl: undefined, currentHost: "app.usebrasko.com.br" })).toBeNull();
  });
});

describe("o botão do cardápio acompanha a resposta", () => {
  const open = { storeOpen: true, hasActiveOrder: false, menuSentRecently: false, firstReply: true };
  const asked = ["Tem combo pra três pessoas sem cebola?"];

  it("o caso real: resposta que fala em 'link de pedidos 👇' leva o botão", () => {
    const reply = "Para tirar a cebola, é só colocar na observação do item pelo link de pedidos 👇";
    expect(shouldAttachMenu({ ...open, firstReply: false, reply, texts: asked })).toBe(true);
  });

  it("primeira resposta a quem pergunta por combo leva o botão mesmo sem citar link", () => {
    expect(shouldAttachMenu({ ...open, reply: "Temos combos para 2 e para 4.", texts: asked })).toBe(true);
  });

  it("dúvida comum, conversa em andamento sem citar link: só texto", () => {
    expect(shouldAttachMenu({ ...open, reply: "Aceitamos Pix e cartão.", texts: ["vocês aceitam pix?"] })).toBe(false);
    expect(shouldAttachMenu({ ...open, firstReply: false, reply: "Temos combos para 2.", texts: asked })).toBe(false);
  });

  it("loja fechada, pedido em andamento ou botão recém-enviado: nunca", () => {
    const reply = "É só pelo link 👇";
    expect(shouldAttachMenu({ ...open, storeOpen: false, reply, texts: asked })).toBe(false);
    expect(shouldAttachMenu({ ...open, hasActiveOrder: true, reply, texts: asked })).toBe(false);
    expect(shouldAttachMenu({ ...open, menuSentRecently: true, reply, texts: asked })).toBe(false);
  });
});
