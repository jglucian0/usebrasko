/**
 * Nenhum texto enviado a clientes de QUALQUER loja pode citar a Passaporte Burguer (a loja original só aparece onde o
 * cadastro dela manda). Estes testes seguram os textos que antes tinham o nome fixo.
 */
import { describe, expect, it, vi } from "vitest";

// Estas funções moram em módulos que importam o banco; aqui só os textos importam.
vi.mock("@/infra/db", () => ({ db: {} }));

import { frequentMessage, secondOrderMessage, winbackMessage } from "@/core/marketing/campaign";
import { DEFAULT_REOPEN_TEXT, renderBotText } from "@/core/store/bot-messages";
import { ratingThanksText } from "@/core/store/ratings";
import { reopenMessage } from "@/infra/whatsapp/followups";
import { OTP_REQUEST_TEXT, isOtpRequestMessage } from "@/infra/auth/otp";
import { milesExpiryMessage } from "@/infra/miles/reminders";

const legacy = /passaporte/i;
const base = { firstName: "Ana", favoriteName: "X-Bacon", percent: 10, deadline: "sexta", isFan: false };

describe("textos sem a marca da Passaporte", () => {
  it("campanhas: 2º pedido, fiéis e resgate (com e sem nome da loja)", () => {
    for (const input of [base, { ...base, isFan: true }, { ...base, storeName: "Burger do Zé" }, { ...base, isFan: true, storeName: "Burger do Zé" }]) {
      for (const variant of [0, 1, 2]) {
        for (const fn of [secondOrderMessage, frequentMessage, winbackMessage]) expect(fn(input, variant)).not.toMatch(legacy);
      }
    }
  });
  it("campanha assina com a loja quando o nome vem", () => {
    expect(secondOrderMessage({ ...base, storeName: "Burger do Zé" }, 0)).toContain("do Burger do Zé");
    expect(winbackMessage({ ...base, isFan: true, storeName: "Burger do Zé" }, 0)).toContain("família Burger do Zé");
  });
  it("aviso de abertura, milhas e nota", () => {
    expect(DEFAULT_REOPEN_TEXT).not.toMatch(legacy);
    for (const v of [0, 1, 2]) expect(reopenMessage("Ana", v, "Malu", "Burger do Zé")).toContain("Burger do Zé");
    for (const v of [0, 1, 2]) expect(reopenMessage("Ana", v)).not.toMatch(legacy);
    expect(milesExpiryMessage("Ana", 500, new Date())).not.toMatch(legacy);
    expect(milesExpiryMessage("Ana", 500, new Date(), "Burger do Zé")).toContain("do Burger do Zé");
    for (const kind of ["GOOGLE", "FEEDBACK", "SORRY"] as const) expect(ratingThanksText(kind, "Ana")).not.toMatch(legacy);
  });
  it("código de acesso (OTP) sai em nome da Brasko e o webhook ainda reconhece o texto antigo", () => {
    expect(OTP_REQUEST_TEXT).toContain("Brasko");
    expect(isOtpRequestMessage(OTP_REQUEST_TEXT)).toBe(true);
    expect(isOtpRequestMessage("Olá Passaporte Burguer! Quero meu código de acesso 🔐")).toBe(true);
  });
  it("variável {loja} nos textos do painel", () => {
    expect(renderBotText("Já abrimos na {loja}", { loja: "Burger do Zé" })).toBe("Já abrimos no Burger do Zé");
  });
});
