import { describe, expect, it } from "vitest";

import { explainSendFailure, isSendFailure, metaCodeFrom, sendFailureOutcome, sendFailureReason } from "./send-failure";

describe("send failure outcome", () => {
  it("guarda o motivo depois de SEND_FAILED e o recupera", () => {
    const outcome = sendFailureOutcome("Meta #132000: params mismatch");
    expect(outcome).toBe("SEND_FAILED: Meta #132000: params mismatch");
    expect(isSendFailure(outcome)).toBe(true);
    expect(sendFailureReason(outcome)).toBe("Meta #132000: params mismatch");
  });

  it("aceita o formato antigo (sem motivo) e outros resultados não são falha", () => {
    expect(isSendFailure("SEND_FAILED")).toBe(true);
    expect(sendFailureReason("SEND_FAILED")).toBe("");
    expect(sendFailureOutcome("")).toBe("SEND_FAILED");
    expect(isSendFailure("text")).toBe(false);
    expect(isSendFailure(null)).toBe(false);
    expect(isSendFailure("WINDOW_EXPIRED_NO_TEMPLATE")).toBe(false);
  });

  it("limita o tamanho e tira quebras de linha", () => {
    const outcome = sendFailureOutcome(`a\n\nb ${"x".repeat(500)}`);
    expect(outcome.length).toBeLessThanOrEqual("SEND_FAILED: ".length + 240);
    expect(outcome).not.toMatch(/\n/);
  });
});

describe("explainSendFailure", () => {
  it("extrai o código da Meta e explica", () => {
    expect(metaCodeFrom("Meta #131026: undeliverable")).toBe(131026);
    expect(explainSendFailure("Meta #132000: x")).toMatch(/template/i);
    expect(explainSendFailure("Meta #131049: x")).toMatch(/marketing/i);
    expect(explainSendFailure("Meta #190: x")).toMatch(/token/i);
  });

  it("sem código ou sem motivo, devolve texto genérico", () => {
    expect(explainSendFailure("timeout")).toMatch(/Erro devolvido/);
    expect(explainSendFailure("")).toMatch(/não registrado/);
  });
});
