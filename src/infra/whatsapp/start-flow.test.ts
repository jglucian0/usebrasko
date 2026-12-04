import { describe, expect, it } from "vitest";

import { endOfTodaySaoPaulo } from "./greeting";
import { buildDirectMenuReply, DIRECT_MENU_LINES, isMenuMessage, isRepeatRequest, MENU_SENT_MARKER, replyPointsToMenu, stripSentMarkers } from "./start-flow";
import { buildBotBrand } from "@/core/store/bot-brand";

const PASSPORT = buildBotBrand({ name: "Passaporte Burguer", flagship: true, niche: "HAMBURGUERIA" });

describe("buildDirectMenuReply (pedido direto de cardápio)", () => {
  it("sem marca informada o texto é neutro (nunca o de uma loja específica)", () => {
    expect(buildDirectMenuReply({ greeting: "Boa tarde", mode: "FIRST_TODAY" })).not.toMatch(/passaporte|destino|bordo|✈/i);
  });

  it("primeiro contato do dia: cumprimenta uma vez; cadastrado é chamado pelo nome", () => {
    expect(buildDirectMenuReply({ greeting: "Boa tarde", mode: "FIRST_TODAY", brand: PASSPORT })).toContain("Boa tarde! Bem-vindo a bordo do Passaporte Burguer! ✈️");
    expect(buildDirectMenuReply({ greeting: "Bom dia", mode: "FIRST_TODAY", firstName: "João", brand: PASSPORT })).toContain("Bom dia, João!");
  });

  it("em conversa: só a frase do botão, sem repetir a que já saiu", () => {
    const first = buildDirectMenuReply({ greeting: "Boa noite", mode: "IN_CONVERSATION" });
    expect(first).toBe(DIRECT_MENU_LINES[0]);
    expect(buildDirectMenuReply({ greeting: "Boa noite", mode: "IN_CONVERSATION", sent: [`${first}\n${MENU_SENT_MARKER}`] })).toBe(DIRECT_MENU_LINES[1]);
  });
});

describe("marcas e atalhos", () => {
  it("o histórico sabe quando o botão saiu; a marca nunca vai para o cliente", () => {
    expect(isMenuMessage(`Olha aqui\n${MENU_SENT_MARKER}`)).toBe(true);
    expect(isMenuMessage("Aceitamos Pix.")).toBe(false);
    expect(stripSentMarkers(`Olha aqui\n${MENU_SENT_MARKER}`)).toBe("Olha aqui");
  });
  it("oferta em forma de pergunta não anexa o botão", () => {
    expect(replyPointsToMenu("Quer que eu te mande o cardápio digital? 😊")).toBe(false);
    expect(replyPointsToMenu("É só tocar aqui embaixo 👇")).toBe(true);
  });
  it("atalho: só o clique em 'Repetir pedido'", () => {
    expect(isRepeatRequest(["Repetir pedido"])).toBe(true);
    expect(isRepeatRequest(["quero repetir o pedido de ontem"])).toBe(false);
  });
});

describe("endOfTodaySaoPaulo", () => {
  it("é a próxima meia-noite de Brasília (03:00 UTC)", () => {
    expect(endOfTodaySaoPaulo(new Date("2026-11-19T16:30:00Z")).toISOString()).toBe("2026-11-20T03:00:00.000Z");
    expect(endOfTodaySaoPaulo(new Date("2026-11-20T02:00:00Z")).toISOString()).toBe("2026-11-20T03:00:00.000Z");
    expect(endOfTodaySaoPaulo(new Date("2026-11-20T03:30:00Z")).toISOString()).toBe("2026-11-21T03:00:00.000Z");
  });
});
