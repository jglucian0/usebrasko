import { describe, expect, it } from "vitest";

import { INVALID_CREDENTIALS_TEXT, loginFeedback, shouldShowStoreBadge, storeInitial } from "./login-feedback";

describe("loginFeedback", () => {
  it("credencial inválida vira a mensagem clara e leva o foco para a senha", () => {
    expect(loginFeedback("E-mail ou senha inválidos.")).toEqual({ text: INVALID_CREDENTIALS_TEXT, focus: "password" });
    expect(loginFeedback("Loja não encontrada.").focus).toBe("password");
  });
  it("erro sem texto também é tratado como credencial", () => {
    expect(loginFeedback(null)).toEqual({ text: INVALID_CREDENTIALS_TEXT, focus: "password" });
  });
  it("bloqueio e limite de tentativas mantêm o texto do servidor, sem forçar o foco", () => {
    expect(loginFeedback("Muitas tentativas. Tente novamente em 5 min.")).toEqual({ text: "Muitas tentativas. Tente novamente em 5 min.", focus: null });
    expect(loginFeedback("Acesso desativado. Fale com o proprietário da loja.").focus).toBeNull();
  });
});

describe("badge da loja", () => {
  it("só com loja identificada (nunca no login unificado do app.)", () => {
    expect(shouldShowStoreBadge("Passaporte Burguer")).toBe(true);
    expect(shouldShowStoreBadge(null)).toBe(false);
    expect(shouldShowStoreBadge("  ")).toBe(false);
  });
  it("inicial em maiúscula", () => {
    expect(storeInitial("passaporte burguer")).toBe("P");
    expect(storeInitial("   ")).toBe("?");
  });
});
