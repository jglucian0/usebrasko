import { describe, expect, it } from "vitest";

import { buildAppManifest } from "./app-manifest";
import { buildStoreBrand } from "./store-brand";

const flagship = buildStoreBrand({ name: "Passaporte Burguer", slug: "passaporteburguer", address: null, flagship: true });
const other = buildStoreBrand({ name: "Pizza do Zé", slug: "pizza-do-ze", address: null, flagship: false });

describe("buildAppManifest", () => {
  it("a loja de marca própria mantém nome e ícones de sempre", () => {
    const m = buildAppManifest("entregador", flagship, null);
    expect(m.name).toBe("Passaporte Burguer — Entregador");
    expect(m.short_name).toBe("Passaporte Entregas");
    expect(m.scope).toBe("/entregador");
    expect(m.icons).toHaveLength(3);
  });

  it("outra loja leva o próprio nome, sem citar a marca própria", () => {
    const m = buildAppManifest("garcom", other, null);
    expect(m.name).toBe("Pizza do Zé — Garçom");
    expect(m.description).toContain("Pizza do Zé");
    expect(JSON.stringify(m)).not.toMatch(/passaporte burguer/i);
    expect(m.scope).toBe("/garcom");
  });

  it("outra loja com logo usa a logo como ícone", () => {
    const m = buildAppManifest("garcom", other, "https://cdn.exemplo.com/logo.png");
    expect(m.icons).toEqual([{ src: "https://cdn.exemplo.com/logo.png", sizes: "512x512", purpose: "any" }]);
  });

  it("nome curto não passa de 12 caracteres mais reticências", () => {
    const long = buildStoreBrand({ name: "Hamburgueria Artesanal do Bairro", slug: "ha", address: null, flagship: false });
    expect(buildAppManifest("entregador", long, null).short_name.length).toBeLessThanOrEqual(13);
  });
});
