import { describe, expect, it } from "vitest";

import { parseRatingReplyId, parseRatingText, ratingReplyKind, ratingRowId } from "./ratings";

const ORDER = "3f2b6c1e-8a4d-4b7e-9c11-0a5d2e7f4b90";

describe("parseRatingReplyId", () => {
  it("lê pedido e nota do id da linha", () => {
    expect(parseRatingReplyId(ratingRowId(ORDER, 4))).toEqual({ orderId: ORDER, rating: 4 });
  });
  it("recusa nota fora de 1–5, id solto e lixo", () => {
    expect(parseRatingReplyId(`rate:${ORDER}:6`)).toBeNull();
    expect(parseRatingReplyId(`rate:${ORDER}:0`)).toBeNull();
    expect(parseRatingReplyId("REPEAT_LAST")).toBeNull();
    expect(parseRatingReplyId(undefined)).toBeNull();
  });
});

describe("parseRatingText", () => {
  it("aceita só quando a mensagem é a nota", () => {
    expect(parseRatingText("5")).toBe(5);
    expect(parseRatingText(" nota 4 ")).toBe(4);
    expect(parseRatingText("3 estrelas")).toBe(3);
    expect(parseRatingText("2/5")).toBe(2);
  });
  it("não confunde com conversa", () => {
    expect(parseRatingText("quero 2 burgers")).toBeNull();
    expect(parseRatingText("10")).toBeNull();
    expect(parseRatingText("ok")).toBeNull();
  });
});

describe("ratingReplyKind", () => {
  it("separa Google, feedback e desculpas", () => {
    expect(ratingReplyKind(5, 4)).toBe("GOOGLE");
    expect(ratingReplyKind(4, 4)).toBe("GOOGLE");
    expect(ratingReplyKind(3, 4)).toBe("FEEDBACK");
    expect(ratingReplyKind(2, 4)).toBe("SORRY");
    expect(ratingReplyKind(4, 5)).toBe("FEEDBACK");
  });
});
