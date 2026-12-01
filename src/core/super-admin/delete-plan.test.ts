import { describe, expect, it } from "vitest";

import { checkTenantDeletion } from "./delete-plan";

const base = { slug: "loja-teste", confirmSlug: "loja-teste", defaultSlug: "passaporteburguer", orderCount: 0, includeOrders: false };

describe("checkTenantDeletion", () => {
  it("libera loja vazia com o slug digitado", () => {
    expect(checkTenantDeletion(base)).toEqual({ ok: true });
  });
  it("a loja padrão nunca é excluída, mesmo confirmando", () => {
    const r = checkTenantDeletion({ ...base, slug: "passaporteburguer", confirmSlug: "passaporteburguer", includeOrders: true });
    expect(r.ok).toBe(false);
  });
  it("exige o slug exato (sem diferenciar caixa e espaços)", () => {
    expect(checkTenantDeletion({ ...base, confirmSlug: "outra" })).toMatchObject({ ok: false, field: "confirmSlug" });
    expect(checkTenantDeletion({ ...base, confirmSlug: " LOJA-TESTE " }).ok).toBe(true);
  });
  it("loja com pedidos só é excluída com a confirmação extra", () => {
    expect(checkTenantDeletion({ ...base, orderCount: 12 })).toMatchObject({ ok: false, field: "includeOrders" });
    expect(checkTenantDeletion({ ...base, orderCount: 12, includeOrders: true })).toEqual({ ok: true });
  });
});
