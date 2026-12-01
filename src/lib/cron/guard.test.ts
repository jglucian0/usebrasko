import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OpeningHours } from "@/core/store/opening-hours";

const m = vi.hoisted(() => ({
  getTenantRef: vi.fn(),
  getCachedOperatingSchedule: vi.fn(),
  getCachedAllOperatingSchedules: vi.fn(),
}));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: m.getTenantRef }));
vi.mock("@/lib/cache/store-cache", () => ({
  getCachedOperatingSchedule: m.getCachedOperatingSchedule,
  getCachedAllOperatingSchedules: m.getCachedAllOperatingSchedules,
}));

import { isAnyStoreWithinOperatingWindow, isJobWithinOperatingWindow } from "./guard";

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
  m.getCachedAllOperatingSchedules.mockReset();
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

  it("endereço sem loja (painel único): segue o expediente de QUALQUER loja, não o horário fixo de uma só", async () => {
    m.getTenantRef.mockResolvedValue(null);
    const everyDay = (open: string, close: string): OpeningHours =>
      Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), day(open, close)])) as OpeningHours;
    m.getCachedAllOperatingSchedules.mockResolvedValue([{ openingHours: everyDay("09:00", "18:00"), isOpenOverride: null }]);
    expect(await isJobWithinOperatingWindow("printAgent", at(25, 10))).toBe(true); // 10:30: a loja de dia está aberta
    expect(await isJobWithinOperatingWindow("printAgent", at(25, 3))).toBe(false); // madrugada: ninguém funciona
  });

  it("sem tenant e sem lojas legíveis cai na janela fixa", async () => {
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

describe("isAnyStoreWithinOperatingWindow (keep-alive do Neon com várias lojas)", () => {
  /** Loja de noite (18h–23h, todos os dias) e loja de dia (09h–18h, todos os dias). */
  const everyDay = (open: string, close: string): OpeningHours =>
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), day(open, close)])) as OpeningHours;
  const night = { openingHours: everyDay("18:00", "23:00"), isOpenOverride: null };
  const daytime = { openingHours: everyDay("09:00", "18:00"), isOpenOverride: null };

  it("acorda no horário da loja de dia mesmo com a loja da noite fechada (o que não acontecia)", async () => {
    m.getCachedAllOperatingSchedules.mockResolvedValue([night, daytime]);
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 10))).toBe(true); // 10:30: só a de dia
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 20))).toBe(true); // 20:30: só a da noite
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 14))).toBe(true); // 14:30: a de dia
  });

  it("dorme quando NENHUMA loja funciona (madrugada)", async () => {
    m.getCachedAllOperatingSchedules.mockResolvedValue([night, daytime]);
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 3))).toBe(false); // 03:30
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 5))).toBe(false); // 05:30
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 23))).toBe(false); // 23:30 (a da noite já fechou)
  });

  it("acorda poucos minutos antes de abrir (sem cold start no primeiro pedido)", async () => {
    m.getCachedAllOperatingSchedules.mockResolvedValue([daytime]);
    expect(await isAnyStoreWithinOperatingWindow("health", new Date(Date.UTC(2026, 10, 25, 11, 50)))).toBe(true); // 08:50, abre 09:00
    expect(await isAnyStoreWithinOperatingWindow("health", new Date(Date.UTC(2026, 10, 25, 11, 30)))).toBe(false); // 08:30
  });

  it("loja aberta à força mantém o banco acordado", async () => {
    m.getCachedAllOperatingSchedules.mockResolvedValue([{ openingHours: everyDay("09:00", "18:00"), isOpenOverride: true }]);
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 3))).toBe(true);
  });

  it("sem lojas ou com falha na leitura, cai na regra de uma loja só", async () => {
    m.getCachedAllOperatingSchedules.mockResolvedValue([]);
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 19))).toBe(true); // quarta 19:30 pela loja do tenant
    m.getCachedAllOperatingSchedules.mockRejectedValue(new Error("sem cache"));
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 19))).toBe(true);
    expect(await isAnyStoreWithinOperatingWindow("health", at(25, 10))).toBe(false);
  });
});
