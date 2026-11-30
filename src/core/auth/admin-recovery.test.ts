import { describe, expect, it } from "vitest";

import {
  ADMIN_RESET_COOLDOWN_MS,
  ADMIN_RESET_MAX_ATTEMPTS,
  ADMIN_RESET_TTL_MS,
  adminResetCodeMatches,
  generateAdminResetCode,
  hashAdminResetCode,
  isAdminResetUsable,
  isInsideResetCooldown,
  normalizeAdminResetCode,
} from "./admin-recovery";

const SECRET = "x".repeat(32);

describe("admin-recovery", () => {
  it("gera código de 6 dígitos", () => {
    for (let i = 0; i < 50; i++) expect(generateAdminResetCode()).toMatch(/^\d{6}$/);
  });

  it("o hash prende o código ao usuário", () => {
    const a = hashAdminResetCode("u1", "123456", SECRET);
    expect(adminResetCodeMatches(a, hashAdminResetCode("u1", "123456", SECRET))).toBe(true);
    expect(adminResetCodeMatches(a, hashAdminResetCode("u2", "123456", SECRET))).toBe(false);
    expect(adminResetCodeMatches(a, hashAdminResetCode("u1", "654321", SECRET))).toBe(false);
    expect(adminResetCodeMatches(a, "")).toBe(false);
  });

  it("vale só dentro da validade e do limite de tentativas", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(isAdminResetUsable({ expiresAt: new Date(now.getTime() + ADMIN_RESET_TTL_MS), attempts: 0 }, now)).toBe(true);
    expect(isAdminResetUsable({ expiresAt: new Date(now.getTime() - 1), attempts: 0 }, now)).toBe(false);
    expect(isAdminResetUsable({ expiresAt: new Date(now.getTime() + 1000), attempts: ADMIN_RESET_MAX_ATTEMPTS }, now)).toBe(false);
  });

  it("respeita o intervalo entre pedidos", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(isInsideResetCooldown(new Date(now.getTime() - 10_000), now)).toBe(true);
    expect(isInsideResetCooldown(new Date(now.getTime() - ADMIN_RESET_COOLDOWN_MS - 1), now)).toBe(false);
  });

  it("normaliza o código colado", () => {
    expect(normalizeAdminResetCode(" 123-456 ")).toBe("123456");
    expect(normalizeAdminResetCode("1234567")).toBe("123456");
  });
});
