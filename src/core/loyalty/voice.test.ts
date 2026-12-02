import { describe, expect, it } from "vitest";

import { personalCouponOrigin } from "@/core/coupons/origin";
import { milesCouponCode } from "@/core/miles/ledger";

import { customerUnit, earnedLine, rewardCouponPrefix, unitWording } from "./voice";

describe("unidade do programa de cada loja", () => {
  it("a marca própria é sempre milhas", () => {
    expect(customerUnit("pontos", true)).toBe("milhas");
  });
  it("usa o rótulo da loja; vazio ou símbolo vira pontos", () => {
    expect(customerUnit("Estrelas")).toBe("estrelas");
    for (const raw of ["", "  ", "R$", null, undefined]) expect(customerUnit(raw)).toBe("pontos");
  });
  it("concordância e tema viagem", () => {
    expect(unitWording("pontos")).toEqual({ unit: "pontos", Unit: "Pontos", mine: "Meus", travel: false });
    expect(unitWording("estrelas").mine).toBe("Minhas");
    expect(unitWording("milhas")).toMatchObject({ mine: "Minhas", travel: true });
  });
  it("WhatsApp e cupom: avião e MILHAS só no programa de milhas", () => {
    expect(earnedLine("pontos", 30, 130)).toBe("\n\nVocê ganhou 30 pontos 🎉 Seu saldo: 130 pontos.");
    expect(earnedLine("milhas", 30, 130)).toContain("30 milhas ✈️");
    expect(milesCouponCode(() => 0, rewardCouponPrefix("pontos"))).toBe("PREMIO-AAAAA");
    expect(milesCouponCode(() => 0, rewardCouponPrefix("milhas"))).toBe("MILHAS-AAAAA");
    expect(personalCouponOrigin("PREMIO-AAAAA")).toBe("MILES");
  });
});
