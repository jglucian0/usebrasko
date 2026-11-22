import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("@/infra/db/store-settings", () => ({
  loadStoreSettings: async () => ({
    botMessages: { ratingEnabled: true, ratingDelayMin: 40, ratingText: "", ratingGoogleMin: 4 },
  }),
}));
vi.mock("./shared", async (orig) => ({ ...(await orig<object>()), getTenantId: async () => "t1" }));
vi.mock("./handoff", () => ({ requestHumanHandoff: vi.fn() }));

import { RATING_ASK_PROBABILITY, runRatingRequests } from "./ratings";

const NOW = new Date("2026-11-22T20:00:00Z");
const PHONE = "5543999999999";

let due: { id: string; orderNumber: number; customerId: string }[];
let askedThisWeek: { customerId: string }[];
let orderSelects: number;

const deps = () => ({
  list: vi.fn(async () => ({})),
  text: vi.fn(async () => ({})),
  cta: vi.fn(async () => ({})),
});

/** Marcações gravadas em orders.ratingRequestedAt (por pedido). */
const marks = () =>
  fake.queries
    .filter((q) => q.kind === "update" && q.table === "orders" && q.set && "ratingRequestedAt" in q.set)
    .map((q) => (q.set as { ratingRequestedAt: Date }).ratingRequestedAt);

beforeEach(() => {
  fake.reset();
  orderSelects = 0;
  due = [{ id: "o1", orderNumber: 101, customerId: "c1" }];
  askedThisWeek = [];
  fake.handler = (q: Query) => {
    if (q.kind === "select" && q.table === "orders") {
      orderSelects++;
      return orderSelects === 1 ? due : askedThisWeek; // 1ª: pedidos devidos; 2ª: já perguntados na semana
    }
    if (q.kind === "select" && q.table === "customers") return [{ id: "c1", name: "Ana Souza", phone: "43999999999" }];
    if (q.kind === "select" && q.table === "whatsapp_sessions") {
      return [{ phone: PHONE, lastInteractionAt: new Date(NOW.getTime() - 60_000), botPausedUntil: null, marketingOptOutAt: null }];
    }
    if (q.kind === "update" && q.table === "orders") return [{ id: "o1" }];
    return [];
  };
});

describe("runRatingRequests: no máximo 1 por semana e 1 por dia, e nem todo pedido", () => {
  it("pede a nota quando o sorteio aceita e o cliente não foi perguntado na semana", async () => {
    const d = deps();
    const result = await runRatingRequests(NOW, d, () => 0);
    expect(result).toEqual({ sent: 1, skipped: 0 });
    expect(d.list).toHaveBeenCalledTimes(1);
  });

  it("sorteio recusa: não envia e não conta como pergunta (marca sentinela, não data atual)", async () => {
    const d = deps();
    const result = await runRatingRequests(NOW, d, () => 0.999);
    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(d.list).not.toHaveBeenCalled();
    expect(marks()).toEqual([new Date(0)]);
  });

  it("probabilidade de pedir é parcial (nunca todo pedido)", () => {
    expect(RATING_ASK_PROBABILITY).toBeGreaterThan(0);
    expect(RATING_ASK_PROBABILITY).toBeLessThan(1);
  });

  it("cliente já perguntado nos últimos 7 dias não recebe de novo, mesmo com sorteio favorável", async () => {
    askedThisWeek = [{ customerId: "c1" }];
    const d = deps();
    const result = await runRatingRequests(NOW, d, () => 0);
    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(d.list).not.toHaveBeenCalled();
    expect(marks()).toEqual([new Date(0)]);
  });

  it("vários pedidos do mesmo cliente no mesmo ciclo: só 1 pergunta, os outros são descartados", async () => {
    due = [
      { id: "o1", orderNumber: 101, customerId: "c1" },
      { id: "o2", orderNumber: 102, customerId: "c1" },
      { id: "o3", orderNumber: 103, customerId: "c1" },
      { id: "o4", orderNumber: 104, customerId: "c1" },
    ];
    const d = deps();
    const result = await runRatingRequests(NOW, d, () => 0);
    expect(result).toEqual({ sent: 1, skipped: 3 });
    expect(d.list).toHaveBeenCalledTimes(1);
  });

  it("cliente sem janela de atendimento: não envia e também não gasta a cota da semana", async () => {
    fake.handler = ((prev) => (q: Query) => {
      if (q.kind === "select" && q.table === "whatsapp_sessions") {
        return [{ phone: PHONE, lastInteractionAt: new Date(NOW.getTime() - 48 * 3_600_000), botPausedUntil: null, marketingOptOutAt: null }];
      }
      return prev(q);
    })(fake.handler);
    const d = deps();
    const result = await runRatingRequests(NOW, d, () => 0);
    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(marks()).toEqual([new Date(0)]);
  });
});
