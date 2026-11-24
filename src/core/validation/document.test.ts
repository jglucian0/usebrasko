import { describe, expect, it } from "vitest";

import { documentError, formatDocument, isValidCnpj, isValidCpf } from "./document";

describe("document", () => {
  it("valida CPF pelos dígitos verificadores", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });

  it("valida CNPJ", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCnpj("00000000000000")).toBe(false);
  });

  it("máscara dinâmica CPF/CNPJ", () => {
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatDocument("5299")).toBe("529.9");
  });

  it("mensagens de erro", () => {
    expect(documentError("")).toBe("Informe o CPF ou CNPJ.");
    expect(documentError("5299")).toBe("CPF incompleto.");
    expect(documentError("52998224724")).toBe("CPF inválido.");
    expect(documentError("52998224725")).toBeNull();
    expect(documentError("1122233300018")).toBe("CNPJ incompleto.");
    expect(documentError("11222333000182")).toBe("CNPJ inválido.");
    expect(documentError("11222333000181")).toBeNull();
  });
});
