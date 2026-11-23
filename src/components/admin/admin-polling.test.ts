import { beforeEach, describe, expect, it } from "vitest";

import { IDLE_TIMEOUT_MS, markAdminActivity, resetAdminPollingState, setAdminStoreOpen, shouldPoll } from "./admin-polling";

const T0 = 1_000_000;

beforeEach(() => {
  resetAdminPollingState(T0);
});

describe("shouldPoll", () => {
  it("nunca com a aba oculta", () => {
    setAdminStoreOpen(true);
    expect(shouldPoll(false, T0)).toBe(false);
  });

  it("aba oculta só consulta quando o alerta em segundo plano está ligado", () => {
    setAdminStoreOpen(true);
    expect(shouldPoll(false, T0, true)).toBe(true);
  });

  it("em segundo plano, loja fechada e operador parado ainda dorme (o banco descansa)", () => {
    setAdminStoreOpen(false);
    expect(shouldPoll(false, T0 + IDLE_TIMEOUT_MS, true)).toBe(false);
  });

  it("loja aberta: segue mesmo sem atividade (a cozinha precisa dos pedidos novos)", () => {
    setAdminStoreOpen(true);
    expect(shouldPoll(true, T0 + IDLE_TIMEOUT_MS * 10)).toBe(true);
  });

  it("status ainda desconhecido: segue", () => {
    setAdminStoreOpen(null);
    expect(shouldPoll(true, T0 + IDLE_TIMEOUT_MS * 10)).toBe(true);
  });

  it("loja fechada: para depois de 15 min sem atividade e volta com atividade", () => {
    setAdminStoreOpen(false);
    expect(shouldPoll(true, T0 + IDLE_TIMEOUT_MS - 1)).toBe(true);
    expect(shouldPoll(true, T0 + IDLE_TIMEOUT_MS)).toBe(false);
    markAdminActivity(T0 + IDLE_TIMEOUT_MS + 5);
    expect(shouldPoll(true, T0 + IDLE_TIMEOUT_MS + 10)).toBe(true);
  });
});
