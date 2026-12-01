import { describe, expect, it } from "vitest";

import { addressQuery, pickHitNearCity } from "./locate";

const MANOEL_RIBAS = { lat: -24.5143, lon: -51.6657 };
const GUARAPUAVA = { lat: -25.3907, lon: -51.4628 };
const MARINGA = { lat: -23.4205, lon: -51.9331 };

describe("pickHitNearCity", () => {
  it("fica com o resultado dentro da cidade e ignora o de outro município", () => {
    const near = { lat: -24.516, lon: -51.664, label: "Rua 7 de Setembro, Manoel Ribas" };
    expect(pickHitNearCity([GUARAPUAVA, MARINGA, near], MANOEL_RIBAS)).toBe(near);
  });
  it("nenhum perto = nulo (quem chama cai no centro da cidade)", () => {
    expect(pickHitNearCity([GUARAPUAVA, MARINGA], MANOEL_RIBAS)).toBeNull();
    expect(pickHitNearCity([], MANOEL_RIBAS)).toBeNull();
  });
  it("coordenada inválida é ignorada", () => {
    expect(pickHitNearCity([{ lat: Number.NaN, lon: 0 }], MANOEL_RIBAS)).toBeNull();
  });
});

describe("addressQuery", () => {
  it("junta endereço, cidade e UF sem vírgula sobrando", () => {
    expect(addressQuery("Rua 7 de Setembro , 951", "Manoel Ribas", "PR")).toBe("Rua 7 de Setembro, 951, Manoel Ribas, PR");
    expect(addressQuery("  Rua A ", "Cidade", null)).toBe("Rua A, Cidade");
  });
});
