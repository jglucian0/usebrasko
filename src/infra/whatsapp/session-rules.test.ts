import { describe, expect, it } from "vitest";

import {
  cycleStartAt,
  HISTORY_LIMIT,
  isCheckoutReady,
  isClosingMessage,
  nextStep,
  selectCycleMessages,
  selectSessionMessages,
  SESSION_IDLE_RESET_MS,
} from "./session-rules";

const at = (iso: string) => new Date(iso);

describe("selectSessionMessages (isolamento por sessionStartedAt)", () => {
  const rows = [
    { role: "user", content: "quero um nova york", createdAt: at("2026-01-01T19:00:00Z") },
    { role: "assistant", content: "Anotado! Entrega ou retirada?", createdAt: at("2026-01-01T19:01:00Z") },
    { role: "assistant", content: "Pedido #101 confirmado", createdAt: at("2026-01-01T19:10:00Z") },
    { role: "user", content: "quero uma batata", createdAt: at("2026-01-01T21:00:00Z") },
  ];

  it("depois de um pedido concluído, só entram mensagens a partir do novo sessionStartedAt", () => {
    const out = selectSessionMessages(rows, at("2026-01-01T19:10:30Z"));
    expect(out.map((r) => r.content)).toEqual(["quero uma batata"]);
  });

  it("inclui a mensagem exatamente no instante de início", () => {
    expect(selectSessionMessages(rows, at("2026-01-01T21:00:00Z"))).toHaveLength(1);
  });

  it("limita às últimas 10 mensagens, mantendo a ordem", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      role: "user",
      content: `m${i}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 12, i)),
    }));
    const out = selectSessionMessages(many, new Date(0));
    expect(HISTORY_LIMIT).toBe(10);
    expect(out).toHaveLength(10);
    expect(out[0].content).toBe("m20");
    expect(out.at(-1)?.content).toBe("m29");
  });

  it("sem sessionStartedAt (sessão nova) não filtra nada", () => {
    expect(selectSessionMessages(rows, null)).toHaveLength(4);
  });
});

describe("máquina de estado: isCheckoutReady / nextStep", () => {
  const cart = [{ productId: "p1", quantity: 1 }];
  it("fecha com carrinho + entrega/retirada resolvida: a forma de pagamento é escolhida na página, não no chat", () => {
    expect(isCheckoutReady({ draftCart: cart, addressConfirmed: true, paymentMethod: "PIX" })).toBe(true);
    expect(isCheckoutReady({ draftCart: cart, addressConfirmed: true, paymentMethod: null })).toBe(true);
    expect(isCheckoutReady({ draftCart: [], addressConfirmed: true, paymentMethod: "PIX" })).toBe(false);
    expect(isCheckoutReady({ draftCart: null, addressConfirmed: true, paymentMethod: "PIX" })).toBe(false);
    expect(isCheckoutReady({ draftCart: cart, addressConfirmed: false, paymentMethod: "PIX" })).toBe(false);
  });

  it("nextStep aponta o que falta, na ordem carrinho → entrega → checkout", () => {
    expect(nextStep({ draftCart: [], addressConfirmed: false, paymentMethod: null })).toBe("CART");
    expect(nextStep({ draftCart: cart, addressConfirmed: false, paymentMethod: null })).toBe("DELIVERY");
    expect(nextStep({ draftCart: cart, addressConfirmed: true, paymentMethod: null })).toBe("CHECKOUT");
    expect(nextStep({ draftCart: cart, addressConfirmed: true, paymentMethod: "CASH" })).toBe("CHECKOUT");
  });
});

describe("isClosingMessage (cliente encerrou o papo)", () => {
  it.each(["Já chegou", "já chegou!", "Valeu", "valeu!!", "Obrigado", "vlw 👍", "Chegou, valeu"])(
    "encerra: %s",
    (t) => expect(isClosingMessage(t)).toBe(true),
  );
  it.each(["valeu, mas quero mais uma batata", "quero um burger", "já chegou meu pedido? veio errado"])(
    "não encerra: %s",
    (t) => expect(isClosingMessage(t)).toBe(false),
  );
});

describe("ciclo de atendimento", () => {
  const now = at("2026-01-02T20:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  const row = (content: string, min: number, role = "user") => ({ role, content, createdAt: ago(min) });

  it("TTL de 2 horas: conversa antiga (inclusive do mesmo dia) fica fora", () => {
    expect(SESSION_IDLE_RESET_MS).toBe(2 * 60 * 60 * 1000);
    const rows = [row("nota 5", 8 * 60), row("Obrigado pela nota", 8 * 60 - 1, "assistant"), row("oi", 3)];
    expect(selectCycleMessages(rows, { sessionStartedAt: null, now }).map((r) => r.content)).toEqual(["oi"]);
  });

  it("pedido entregue há 30 min ou mais: nada de antes da entrega entra", () => {
    const rows = [row("cadê meu pedido?", 50), row("valeu", 10)];
    const input = { sessionStartedAt: null, lastDeliveredAt: ago(40), now };
    expect(selectCycleMessages(rows, input).map((r) => r.content)).toEqual(["valeu"]);
    expect(selectCycleMessages(rows, { ...input, lastDeliveredAt: ago(20) })).toHaveLength(2);
  });

  it("o início da sessão gravado continua valendo, e marcas do sistema não vão para o modelo", () => {
    const rows = [row("antigo", 60), row("HANDOFF: x", 5, "system"), row("novo", 4)];
    expect(selectCycleMessages(rows, { sessionStartedAt: ago(30), now }).map((r) => r.content)).toEqual(["novo"]);
    expect(cycleStartAt({ sessionStartedAt: ago(30), now })).toEqual(ago(30));
  });
});
