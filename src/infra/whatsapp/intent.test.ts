import { describe, expect, it } from "vitest";

import { DEBOUNCE_MS, debounceFor, isDirectMenuBatch, isDirectMenuIntent } from "./intent";
import type { InboundMessage } from "./webhook";

const text = (content: string): InboundMessage => ({ wamid: content, phone: "5543999999999", mediaType: "text", content, raw: {} });

describe("pedido direto de cardápio", () => {
  it.each(["cardapio", "Cardápio", "ver cardapio", "quero pedir", "fazer pedido", "Manda o cardápio", "Ta eu quero o cardápio", "oi, quero fazer um pedido", "me manda o menu por favor"])(
    "reconhece: %s",
    (t) => expect(isDirectMenuIntent(t)).toBe(true),
  );

  it.each(["oi", "o cardápio tem opção vegana?", "quero um burger", "quero pedir sem cebola", "cadê meu pedido", "vocês tem combo pra 3?", "não quero o cardápio"])(
    "deixa para a atendente: %s",
    (t) => expect(isDirectMenuIntent(t)).toBe(false),
  );

  it("o lote pode ter um cumprimento junto, mas nada além disso", () => {
    expect(isDirectMenuBatch([text("boa noite"), text("cardápio")])).toBe(true);
    expect(isDirectMenuBatch([text("boa noite")])).toBe(false);
    expect(isDirectMenuBatch([text("cardápio"), text("entregam no centro?")])).toBe(false);
    expect(isDirectMenuBatch([{ ...text("cardápio"), mediaType: "audio" }])).toBe(false);
  });
});

describe("espera antes de responder", () => {
  it("curta para rajada; nenhuma para pergunta, pedido direto ou botão", () => {
    expect(DEBOUNCE_MS).toBeGreaterThanOrEqual(800);
    expect(DEBOUNCE_MS).toBeLessThanOrEqual(900);
    expect(debounceFor(text("oi"))).toBe(DEBOUNCE_MS);
    expect(debounceFor(text("Tão abertos?  "))).toBe(0);
    expect(debounceFor(text("quero pedir"))).toBe(0);
    expect(debounceFor({ ...text("Repetir pedido"), mediaType: "interactive" })).toBe(0);
    expect(debounceFor({ ...text("[áudio]"), mediaType: "audio" })).toBe(DEBOUNCE_MS);
  });
});
