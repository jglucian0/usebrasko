import { describe, expect, it } from "vitest";

import { personalCouponOrigin, personalCouponStatus, originLabel } from "./origin";

describe("personalCouponOrigin", () => {
  it("reconhece os prefixos gerados pelo sistema", () => {
    expect(personalCouponOrigin("VOLTA-7K2QX")).toBe("CAMPAIGN");
    expect(personalCouponOrigin("FAMILIA-9TR4M")).toBe("CAMPAIGN");
    expect(personalCouponOrigin("SEGUNDO-AB12C")).toBe("CAMPAIGN");
    expect(personalCouponOrigin("BORA-AB12C")).toBe("CAMPAIGN");
    expect(personalCouponOrigin("CARRINHO-AB12C")).toBe("CART");
    expect(personalCouponOrigin("MILHAS-XYZ")).toBe("MILES");
    expect(personalCouponOrigin("BENEF-A-2026-11-AB")).toBe("MILES");
    expect(personalCouponOrigin("qualquer")).toBe("OTHER");
  });

  it("ignora maiúsculas", () => {
    expect(personalCouponOrigin("volta-abc")).toBe("CAMPAIGN");
  });
});

describe("personalCouponStatus", () => {
  const now = Date.parse("2026-11-23T12:00:00Z");
  const base = { isActive: true, usedCount: 0, maxUses: 1, expiresAt: null as string | null };

  it("disponível, usado, expirado e pausado", () => {
    expect(personalCouponStatus(base, now)).toBe("AVAILABLE");
    expect(personalCouponStatus({ ...base, usedCount: 1, isActive: false }, now)).toBe("USED");
    expect(personalCouponStatus({ ...base, expiresAt: "2026-11-22T00:00:00Z" }, now)).toBe("EXPIRED");
    expect(personalCouponStatus({ ...base, isActive: false }, now)).toBe("PAUSED");
  });

  it("sem limite de usos nunca fica 'usado'", () => {
    expect(personalCouponStatus({ ...base, maxUses: null, usedCount: 50 }, now)).toBe("AVAILABLE");
  });
});

describe("rótulo da origem", () => {
  it("a fidelidade usa a unidade da loja; as outras não mudam", () => {
    expect(originLabel("MILES", "Pontos")).toBe("Pontos");
    expect(originLabel("MILES", "Milhas")).toBe("Milhas");
    expect(originLabel("CART", "Pontos")).toBe("Carrinho abandonado");
  });
});
