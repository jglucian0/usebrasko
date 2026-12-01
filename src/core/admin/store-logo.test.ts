import { describe, expect, it } from "vitest";

import { checkStoreLogo } from "./store-logo";

const TENANT = "11111111-1111-4111-8111-111111111111";
const base = { tenantId: TENANT, publicBase: "https://cdn.usebrasko.com.br" };
const mine = `https://cdn.usebrasko.com.br/${TENANT}/logo/a.webp`;

describe("checkStoreLogo", () => {
  it("remover, manter o atual e enviar uma imagem da própria loja passam", () => {
    expect(checkStoreLogo({ ...base, next: null, current: mine })).toBeNull();
    expect(checkStoreLogo({ ...base, next: undefined, current: mine })).toBeNull();
    expect(checkStoreLogo({ ...base, next: "https://qualquer.com/antigo.png", current: "https://qualquer.com/antigo.png" })).toBeNull(); // dado antigo mantido
    expect(checkStoreLogo({ ...base, next: mine, current: null })).toBeNull();
  });
  it("recusa endereço de fora, de outra loja ou de outra pasta", () => {
    expect(checkStoreLogo({ ...base, next: "https://evil.com/x.png", current: null })).toContain("Logo inválido");
    expect(checkStoreLogo({ ...base, next: `https://cdn.usebrasko.com.br/99999999-9999-4999-8999-999999999999/logo/a.webp`, current: null })).toContain("Logo inválido");
    expect(checkStoreLogo({ ...base, next: `https://cdn.usebrasko.com.br/${TENANT}/products/a.webp`, current: null })).toContain("Logo inválido");
  });
  it("o CDN antigo da transição também é aceito", () => {
    expect(checkStoreLogo({ ...base, next: `https://cdn.passaporteburguer.com.br/${TENANT}/logo/a.webp`, current: null })).toBeNull();
  });
});
