import { describe, expect, it } from "vitest";

import { imageBelongsToTenant, initialOf, isOwnImageUrl } from "./avatar";

const BASE = "https://cdn.exemplo.com.br";

describe("isOwnImageUrl", () => {
  it("aceita arquivo do armazenamento da plataforma", () => {
    expect(isOwnImageUrl(`${BASE}/t1/avatar/a.webp`, BASE)).toBe(true);
    expect(isOwnImageUrl(`${BASE}/t1/avatar/a.webp`, `${BASE}/`)).toBe(true);
  });
  it("recusa outro domínio, http, lixo e base ausente", () => {
    expect(isOwnImageUrl("https://malicioso.com/t1/avatar/a.webp", BASE)).toBe(false);
    expect(isOwnImageUrl("http://cdn.exemplo.com.br/a.webp", BASE)).toBe(false);
    expect(isOwnImageUrl("javascript:alert(1)", BASE)).toBe(false);
    expect(isOwnImageUrl(`${BASE}/a.webp`, undefined)).toBe(false);
  });
});

describe("imageBelongsToTenant", () => {
  it("exige a pasta da loja e do tipo certo", () => {
    expect(imageBelongsToTenant(`${BASE}/t1/avatar/a.webp`, "t1", "avatar")).toBe(true);
    expect(imageBelongsToTenant(`${BASE}/t2/avatar/a.webp`, "t1", "avatar")).toBe(false);
    expect(imageBelongsToTenant(`${BASE}/t1/products/a.webp`, "t1", "avatar")).toBe(false);
    expect(imageBelongsToTenant(`${BASE}/t1/logo/a.webp`, "t1", "logo")).toBe(true);
  });
});

describe("initialOf", () => {
  it("usa a primeira letra em maiúscula, com fallback", () => {
    expect(initialOf("  joão")).toBe("J");
    expect(initialOf("")).toBe("?");
    expect(initialOf(null, "A")).toBe("A");
  });
});

describe("isOwnImageUrl com o CDN da plataforma e o antigo", () => {
  it("aceita cdn.usebrasko.com.br e cdn.passaporteburguer.com.br (transição) para foto de perfil e logo", () => {
    const base = "https://cdn.usebrasko.com.br";
    expect(isOwnImageUrl("https://cdn.usebrasko.com.br/t1/avatar/a.webp", base)).toBe(true);
    expect(isOwnImageUrl("https://cdn.passaporteburguer.com.br/t1/avatar/a.webp", base)).toBe(true);
  });
  it("continua recusando host de fora e aceita domínio extra configurado", () => {
    const base = "https://cdn.usebrasko.com.br";
    expect(isOwnImageUrl("https://evil.com/t1/avatar/a.webp", base)).toBe(false);
    expect(isOwnImageUrl("https://cdn.minhaloja.com.br/t1/logo/a.webp", base, "cdn.minhaloja.com.br")).toBe(true);
  });
});
