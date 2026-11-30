import { describe, expect, it } from "vitest";

import { planCopy, planUrlUpdates, rewriteStoredUrl } from "./migration";

const o = (key: string, size = 10) => ({ key, size });

describe("planCopy (idempotente, nunca sobrescreve)", () => {
  it("copia só o que falta no destino", () => {
    const plan = planCopy([o("t1/a.webp", 5), o("t1/b.webp", 7)], [o("t1/a.webp", 5)]);
    expect(plan.copy).toEqual([o("t1/b.webp", 7)]);
    expect(plan.alreadyThere).toEqual([o("t1/a.webp", 5)]);
    expect(plan.copyBytes).toBe(7);
  });
  it("rodar de novo depois de copiar não copia mais nada", () => {
    const source = [o("t1/a.webp", 5), o("brand/x.png", 9)];
    expect(planCopy(source, source).copy).toEqual([]);
  });
  it("objeto com o mesmo nome e tamanho diferente é conflito: não sobrescreve", () => {
    const plan = planCopy([o("t1/a.webp", 5)], [o("t1/a.webp", 99)]);
    expect(plan.copy).toEqual([]);
    expect(plan.conflicts).toEqual([{ key: "t1/a.webp", size: 5, destSize: 99 }]);
  });
  it("ignora chaves de pasta (terminam em /)", () => {
    expect(planCopy([o("t1/", 0)], []).copy).toEqual([]);
  });
});

describe("rewriteStoredUrl", () => {
  const dest = new Set(["t1/products/a.webp"]);
  it("troca o CDN antigo pelo novo SÓ se o arquivo já existe no bucket novo", () => {
    expect(rewriteStoredUrl("https://cdn.passaporteburguer.com.br/t1/products/a.webp", dest)).toBe("https://cdn.usebrasko.com.br/t1/products/a.webp");
    expect(rewriteStoredUrl("https://cdn.passaporteburguer.com.br/t1/products/b.webp", dest)).toBe("https://cdn.passaporteburguer.com.br/t1/products/b.webp");
  });
  it("não mexe no que já é novo, em outro host ou caminho local", () => {
    expect(rewriteStoredUrl("https://cdn.usebrasko.com.br/t1/products/a.webp", dest)).toBe("https://cdn.usebrasko.com.br/t1/products/a.webp");
    expect(rewriteStoredUrl("/produtos/x.webp", dest)).toBe("/produtos/x.webp");
    expect(rewriteStoredUrl(null, dest)).toBeNull();
  });
});

describe("planUrlUpdates", () => {
  it("lista só as linhas que realmente mudam", () => {
    const dest = new Set(["t1/a.webp"]);
    const updates = planUrlUpdates(
      [
        { id: "1", value: "https://cdn.passaporteburguer.com.br/t1/a.webp" },
        { id: "2", value: "https://cdn.passaporteburguer.com.br/t1/faltando.webp" },
        { id: "3", value: "https://cdn.usebrasko.com.br/t1/a.webp" },
        { id: "4", value: null },
      ],
      dest,
    );
    expect(updates).toEqual([{ id: "1", from: "https://cdn.passaporteburguer.com.br/t1/a.webp", to: "https://cdn.usebrasko.com.br/t1/a.webp" }]);
  });
});
