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
