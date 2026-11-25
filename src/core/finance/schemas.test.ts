import { describe, expect, it } from "vitest";

import { accountInputSchema, manualEntrySchema } from "./schemas";

const base = {
  accountId: "3f1d2a52-9a3c-4a62-8f0e-5a3a2d2b1c11",
  description: "Aluguel de maio",
  amountCents: 250_000,
  competenceDate: "2026-05-01",
  settlementDate: "2026-05-05",
  paymentMethod: "TRANSFER",
};

describe("manualEntrySchema", () => {
  it("aceita um lançamento válido (origem padrão: despesa manual)", () => {
    const r = manualEntrySchema.parse(base);
    expect(r.sourceType).toBe("EXPENSE_MANUAL");
  });
  it("aceita pendente (sem data de caixa)", () => {
    expect(manualEntrySchema.safeParse({ ...base, settlementDate: null, paymentMethod: null }).success).toBe(true);
  });
  it("recusa valor zero, decimal e data impossível", () => {
    expect(manualEntrySchema.safeParse({ ...base, amountCents: 0 }).success).toBe(false);
    expect(manualEntrySchema.safeParse({ ...base, amountCents: 10.5 }).success).toBe(false);
    expect(manualEntrySchema.safeParse({ ...base, competenceDate: "2026-02-31" }).success).toBe(false);
  });
  it("caixa antes da competência só é aceito na gaveta", () => {
    expect(manualEntrySchema.safeParse({ ...base, settlementDate: "2026-04-30" }).success).toBe(false);
    expect(manualEntrySchema.safeParse({ ...base, settlementDate: "2026-04-30", sourceType: "CASH_DRAWER" }).success).toBe(true);
  });
  it("não deixa o usuário forjar origem automática", () => {
    expect(manualEntrySchema.safeParse({ ...base, sourceType: "ORDER" }).success).toBe(false);
  });
});

describe("accountInputSchema", () => {
  it("valida o código no formato grupo.sequência", () => {
    const ok = { code: "5.07", name: "Seguro", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" };
    expect(accountInputSchema.safeParse(ok).success).toBe(true);
    expect(accountInputSchema.safeParse({ ...ok, code: "abc" }).success).toBe(false);
  });
});
