import { describe, expect, it } from "vitest";

import { acceptedMediaHosts, isAcceptedMediaUrl, mediaKeyOf, mediaOrigins, toPlatformMediaUrl } from "./urls";

describe("hosts de mídia aceitos", () => {
  it("inclui o CDN da plataforma, o antigo e o configurado, sem repetir", () => {
    expect(acceptedMediaHosts({ publicBase: "https://cdn.usebrasko.com.br" })).toEqual(["cdn.usebrasko.com.br", "cdn.passaporteburguer.com.br"]);
    expect(acceptedMediaHosts()).toEqual(["cdn.usebrasko.com.br", "cdn.passaporteburguer.com.br"]);
  });
  it("aceita domínios próprios de CDN pela lista de extras", () => {
    expect(acceptedMediaHosts({ extraHosts: "cdn.minhaloja.com.br, https://media.outra.com" })).toEqual([
      "cdn.usebrasko.com.br",
      "cdn.passaporteburguer.com.br",
      "cdn.minhaloja.com.br",
      "media.outra.com",
    ]);
  });
  it("origens para o CSP", () => {
    expect(mediaOrigins({ publicBase: "https://pub-abc.r2.dev" })).toContain("https://pub-abc.r2.dev");
  });
});

describe("isAcceptedMediaUrl", () => {
  it("aceita o CDN novo e o antigo (zero imagem quebrada na transição)", () => {
    expect(isAcceptedMediaUrl("https://cdn.usebrasko.com.br/t1/logo/a.webp")).toBe(true);
    expect(isAcceptedMediaUrl("https://cdn.passaporteburguer.com.br/t1/logo/a.webp")).toBe(true);
  });
  it("recusa http, host desconhecido e lixo", () => {
    expect(isAcceptedMediaUrl("http://cdn.usebrasko.com.br/a.webp")).toBe(false);
    expect(isAcceptedMediaUrl("https://evil.com/a.webp")).toBe(false);
    expect(isAcceptedMediaUrl("https://cdn.usebrasko.com.br.evil.com/a.webp")).toBe(false);
    expect(isAcceptedMediaUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("toPlatformMediaUrl", () => {
  it("troca só o host do CDN antigo, mantendo caminho e parâmetros", () => {
    expect(toPlatformMediaUrl("https://cdn.passaporteburguer.com.br/t1/products/x.webp?v=2")).toBe("https://cdn.usebrasko.com.br/t1/products/x.webp?v=2");
  });
  it("não mexe em URL já nova, de outro host, vazia ou inválida (idempotente)", () => {
    expect(toPlatformMediaUrl("https://cdn.usebrasko.com.br/a.webp")).toBe("https://cdn.usebrasko.com.br/a.webp");
    expect(toPlatformMediaUrl("https://outro.com/a.webp")).toBe("https://outro.com/a.webp");
    expect(toPlatformMediaUrl(null)).toBeNull();
    expect(toPlatformMediaUrl("/logo.webp")).toBe("/logo.webp");
  });
});

describe("mediaKeyOf", () => {
  it("devolve a chave do objeto", () => {
    expect(mediaKeyOf("https://cdn.passaporteburguer.com.br/t1/products/a%20b.webp")).toBe("t1/products/a b.webp");
    expect(mediaKeyOf("https://outro.com/x.webp")).toBeNull();
  });
});
