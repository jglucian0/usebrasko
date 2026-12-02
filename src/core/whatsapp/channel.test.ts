import { describe, expect, it } from "vitest";

import { channelSource, isKnownBotNumber, normalizeMetaId, storefrontBaseUrl, validateChannelInput } from "./channel";

describe("channelSource", () => {
  it("canal próprio ativo vence tudo", () => {
    expect(channelSource({ hasActiveChannel: true, envConfigured: true, isPlatformTenant: true })).toBe("TENANT");
  });
  it("o número do ambiente é só da loja original", () => {
    expect(channelSource({ hasActiveChannel: false, envConfigured: true, isPlatformTenant: true })).toBe("PLATFORM_ENV");
    expect(channelSource({ hasActiveChannel: false, envConfigured: true, isPlatformTenant: false })).toBe("NONE");
  });
  it("sem nada configurado não envia", () => {
    expect(channelSource({ hasActiveChannel: false, envConfigured: false, isPlatformTenant: true })).toBe("NONE");
  });
});

describe("validateChannelInput", () => {
  const token = "EAAB" + "x".repeat(40);
  it("aceita dados corretos e limpa espaços", () => {
    const r = validateChannelInput({ phoneNumberId: " 123456789012345 ", wabaId: "987654321098765", accessToken: ` ${token} ` });
    expect(r).toEqual({ ok: true, value: { phoneNumberId: "123456789012345", wabaId: "987654321098765", accessToken: token } });
  });
  it("recusa ID com letra e token curto ou com espaço", () => {
    expect(validateChannelInput({ phoneNumberId: "abc", wabaId: "987654321098765", accessToken: token }).ok).toBe(false);
    expect(validateChannelInput({ phoneNumberId: "123456789012345", wabaId: "", accessToken: token }).ok).toBe(false);
    expect(validateChannelInput({ phoneNumberId: "123456789012345", wabaId: "987654321098765", accessToken: "curto" }).ok).toBe(false);
    expect(validateChannelInput({ phoneNumberId: "123456789012345", wabaId: "987654321098765", accessToken: `${token} ${token}` }).ok).toBe(false);
  });
  it("normalizeMetaId", () => {
    expect(normalizeMetaId(undefined)).toBeNull();
    expect(normalizeMetaId("12345")).toBeNull();
  });
});

describe("isKnownBotNumber", () => {
  const channels = new Set(["111111111"]);
  it("aceita o número do ambiente e os canais das lojas", () => {
    expect(isKnownBotNumber("999999999", "999999999", channels)).toBe(true);
    expect(isKnownBotNumber("111111111", "999999999", channels)).toBe(true);
  });
  it("recusa número desconhecido (ex.: o do OTP)", () => {
    expect(isKnownBotNumber("555555555", "999999999", channels)).toBe(false);
  });
  it("sem metadado ou sem número no ambiente mantém o comportamento antigo", () => {
    expect(isKnownBotNumber(undefined, "999999999", channels)).toBe(true);
    expect(isKnownBotNumber("555555555", undefined, new Set())).toBe(true);
  });
});

describe("storefrontBaseUrl", () => {
  const base = { slug: "divino", host: null, baseDomain: "usebrasko.com.br", flagship: false };
  it("domínio próprio vence; senão o subdomínio da plataforma", () => {
    expect(storefrontBaseUrl({ ...base, host: "pedidos.divino.com.br" })).toBe("https://pedidos.divino.com.br");
    expect(storefrontBaseUrl(base)).toBe("https://divino.usebrasko.com.br");
  });
  it("a loja de marca própria usa o endereço do ambiente (nulo); sem domínio da plataforma também", () => {
    expect(storefrontBaseUrl({ ...base, flagship: true })).toBeNull();
    expect(storefrontBaseUrl({ ...base, baseDomain: "" })).toBeNull();
  });
});
