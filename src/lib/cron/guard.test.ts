import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OpeningHours } from "@/core/store/opening-hours";

const m = vi.hoisted(() => ({
  getTenantRef: vi.fn(),
  getCachedOperatingSchedule: vi.fn(),
}));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: m.getTenantRef }));
vi.mock("@/lib/cache/store-cache", () => ({ getCachedOperatingSchedule: m.getCachedOperatingSchedule }));

import { isJobWithinOperatingWindow } from "./guard";

const day = (open: string, close: string) => ({ enabled: true, open, close });
const hours: OpeningHours = {
  "0": day("18:00", "23:00"),
  "1": day("18:00", "23:00"),
  "2": { enabled: false, open: "18:00", close: "23:00" },
  "3": day("18:00", "23:00"),
  "4": day("18:00", "23:00"),
  "5": day("18:00", "23:00"),
  "6": day("18:00", "23:00"),
};
const at = (dayOfMonth: number, hour: number) => new Date(Date.UTC(2026, 10, dayOfMonth, hour + 3, 30));

beforeEach(() => {
  m.getTenantRef.mockReset().mockResolvedValue({ id: "t1" });
  m.getCachedOperatingSchedule.mockReset().mockResolvedValue({ openingHours: hours, isOpenOverride: null });
});

describe("isJobWithinOperatingWindow", () => {
  it("usa o horário cadastrado: terça fechada = fora; quarta à noite = dentro", async () => {
    expect(await isJobWithinOperatingWindow("saiposRetry", at(24, 19))).toBe(false);
    expect(await isJobWithinOperatingWindow("saiposRetry", at(25, 19))).toBe(true);
    expect(m.getCachedOperatingSchedule).toHaveBeenCalledWith("t1");
  });

  it("se o horário não puder ser lido (cache/banco falhou), cai na janela fixa de segurança", async () => {
    m.getCachedOperatingSchedule.mockRejectedValue(new Error("sem cache"));
    expect(await isJobWithinOperatingWindow("saiposRetry", at(24, 19))).toBe(true); // 17h–01:59 fixo
    expect(await isJobWithinOperatingWindow("saiposRetry", at(24, 4))).toBe(false);
  });

  it("sem tenant também cai na janela fixa", async () => {
    m.getTenantRef.mockResolvedValue(null);
    expect(await isJobWithinOperatingWindow("whatsappFollowups", at(24, 12))).toBe(true);
    expect(await isJobWithinOperatingWindow("whatsappFollowups", at(24, 23))).toBe(false);
  });
});

import { isStoreOpenNow } from "./guard";

describe("isStoreOpenNow (cache, sem Neon)", () => {
  it("aberta/fechada conforme o horário cadastrado", async () => {
    expect(await isStoreOpenNow(at(25, 19))).toBe(true); // quarta 19:30
    expect(await isStoreOpenNow(at(25, 10))).toBe(false); // quarta 10:30
    expect(await isStoreOpenNow(at(24, 19))).toBe(false); // terça fechada
  });

  it("fechada à força (override) vale mesmo no horário de funcionamento", async () => {
    m.getCachedOperatingSchedule.mockResolvedValue({ openingHours: hours, isOpenOverride: false });
    expect(await isStoreOpenNow(at(25, 19))).toBe(false);
  });

  it("sem horário legível devolve null (quem chama decide; nunca bloqueia por engano)", async () => {
    m.getCachedOperatingSchedule.mockRejectedValue(new Error("sem cache"));
    expect(await isStoreOpenNow(at(25, 10))).toBeNull();
  });
});

describe("acompanhamento de pedidos (orderTracking)", () => {
  it("segue por até 2 h depois de fechar e depois para", async () => {
    expect(await isJobWithinOperatingWindow("orderTracking", at(25, 23))).toBe(true); // 23:30, 30 min após fechar
    expect(await isJobWithinOperatingWindow("orderTracking", at(26, 0))).toBe(true); // 00:30
    expect(await isJobWithinOperatingWindow("orderTracking", at(26, 2))).toBe(false); // 02:30
  });
});
