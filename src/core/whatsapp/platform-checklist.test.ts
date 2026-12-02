import { describe, expect, it } from "vitest";

import { buildWhatsappChecklist, webhookUrl } from "./platform-checklist";

const all = {
  PLATFORM_WHATSAPP_PHONE_NUMBER_ID: true,
  PLATFORM_WHATSAPP_ACCESS_TOKEN: true,
  WHATSAPP_OTP_TEMPLATE: true,
  WHATSAPP_VERIFY_TOKEN: true,
  WHATSAPP_APP_SECRET: true,
  WHATSAPP_APP_SECRET_2: true,
  FISCAL_ENCRYPTION_KEY: true,
  GEMINI_API_KEY: true,
};

describe("buildWhatsappChecklist", () => {
  it("tudo definido: nenhum pendente", () => {
    const items = buildWhatsappChecklist({ has: all, otpDelivery: "template", channelsTableReady: true });
    expect(items.every((i) => i.ok)).toBe(true);
  });
  it("aponta o que falta, com o passo", () => {
    const items = buildWhatsappChecklist({
      has: { ...all, WHATSAPP_APP_SECRET_2: false, FISCAL_ENCRYPTION_KEY: false },
      otpDelivery: "window",
      channelsTableReady: false,
    });
    expect(items.filter((i) => !i.ok).map((i) => i.id)).toEqual(["otp-template", "app-secrets", "encryption-key", "channels-table"]);
    expect(items.find((i) => i.id === "app-secrets")?.hint).toContain("WHATSAPP_APP_SECRET_2");
  });
  it("a chave de reserva de pagamentos também cifra o token", () => {
    const items = buildWhatsappChecklist({
      has: { ...all, FISCAL_ENCRYPTION_KEY: false, PAYMENTS_ENCRYPTION_KEY: true },
      otpDelivery: "template",
      channelsTableReady: true,
    });
    expect(items.find((i) => i.id === "encryption-key")?.ok).toBe(true);
  });
});

describe("webhookUrl", () => {
  it("monta no host do painel; sem host, nulo", () => {
    expect(webhookUrl("app.usebrasko.com.br")).toBe("https://app.usebrasko.com.br/api/webhooks/whatsapp");
    expect(webhookUrl("")).toBeNull();
    expect(webhookUrl(null)).toBeNull();
  });
});
