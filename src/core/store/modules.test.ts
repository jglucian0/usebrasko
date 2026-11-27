import { describe, expect, it } from "vitest";

import { resolveModules } from "./modules";

describe("resolveModules", () => {
  it("nulo = só o núcleo (loja nova)", () => {
    expect(resolveModules(null, false)).toEqual({ dineIn: false, marketing: false, erpFinance: false });
  });
  it("lê o JSON guardado e o flag do salão", () => {
    expect(resolveModules({ marketing: true, erpFinance: false }, true)).toEqual({ dineIn: true, marketing: true, erpFinance: false });
  });
  it("JSON inválido cai no núcleo", () => {
    expect(resolveModules({ marketing: "sim" }, false)).toEqual({ dineIn: false, marketing: false, erpFinance: false });
  });
});
