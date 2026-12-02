import { describe, expect, it } from "vitest";

import { classifyPlatformMessage, isPlatformNumber } from "./platform-inbox";

describe("isPlatformNumber", () => {
  const none = new Set<string>();
  it("só o número da plataforma", () => {
    expect(isPlatformNumber("P1", "P1", none)).toBe(true);
    expect(isPlatformNumber("OUTRO", "P1", none)).toBe(false);
  });
  it("sem número de plataforma configurado, nada é da plataforma", () => {
    expect(isPlatformNumber("P1", undefined, none)).toBe(false);
    expect(isPlatformNumber(undefined, "P1", none)).toBe(false);
  });
  it("o ID da plataforma vale mesmo repetido em WHATSAPP_PHONE_NUMBER_ID; só um canal de loja com o mesmo ID segue o fluxo da loja", () => {
    expect(isPlatformNumber("P1", "P1", none)).toBe(true);
    expect(isPlatformNumber("P1", "P1", new Set(["P1"]))).toBe(false);
  });
});

describe("classifyPlatformMessage", () => {
  it("quem não é dono cadastrado recebe o aviso de que não há pedidos", () => {
    expect(classifyPlatformMessage({ mediaType: "text" }, [])).toEqual({ kind: "REPLY_NOT_ORDERS" });
    expect(classifyPlatformMessage({ mediaType: "image", mediaId: "m" }, [])).toEqual({ kind: "REPLY_NOT_ORDERS" });
  });
  it("dono: foto vira notinha e texto vira compra por texto, na loja dele", () => {
    expect(classifyPlatformMessage({ mediaType: "image", mediaId: "m" }, ["t1"])).toEqual({ kind: "RECEIPT_PHOTO", tenantId: "t1" });
    expect(classifyPlatformMessage({ mediaType: "text" }, ["t1"])).toEqual({ kind: "RECEIPT_TEXT", tenantId: "t1" });
  });
  it("dono: áudio, figurinha e foto sem mídia são ignorados", () => {
    expect(classifyPlatformMessage({ mediaType: "audio", mediaId: "a" }, ["t1"])).toEqual({ kind: "IGNORE" });
    expect(classifyPlatformMessage({ mediaType: "sticker" }, ["t1"])).toEqual({ kind: "IGNORE" });
    expect(classifyPlatformMessage({ mediaType: "image" }, ["t1"])).toEqual({ kind: "IGNORE" });
  });
  it("telefone dono de duas lojas não lança em nenhuma", () => {
    expect(classifyPlatformMessage({ mediaType: "text" }, ["t1", "t2"])).toEqual({ kind: "REPLY_AMBIGUOUS_OWNER" });
  });
});
