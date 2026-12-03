import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { identifier: string; route: string; limit: number; windowSeconds: number; failClosed?: boolean };
const rl = vi.hoisted(() => ({ calls: [] as Call[], deny: new Set<string>() }));

vi.mock("@/infra/security/rate-limit", () => ({
  checkRateLimit: async (o: Call) => {
    rl.calls.push(o);
    return { allowed: !rl.deny.has(o.route), remaining: 0, retryAfterSeconds: o.windowSeconds };
  },
}));

import { allowBotTurn } from "./bot-guard";

beforeEach(() => {
  rl.calls.length = 0;
  rl.deny.clear();
  delete process.env.BOT_DAILY_TURN_CAP;
});

describe("allowBotTurn (custo do Gemini)", () => {
  it("libera e conta por telefone (hora) e global (dia)", async () => {
    expect(await allowBotTurn("loja-1", "5544999998888")).toBe(true);
    expect(rl.calls.map((c) => c.route)).toEqual(["bot-turn-phone", "bot-turn-store-day", "bot-turn-day"]);
    expect(rl.calls[0]).toMatchObject({ identifier: "loja-1:5544999998888", windowSeconds: 3600 });
    expect(rl.calls[1]).toMatchObject({ identifier: "loja-1", windowSeconds: 86400 });
    expect(rl.calls[2]).toMatchObject({ identifier: "all", windowSeconds: 86400 });
  });

  it("telefone acima do teto: bloqueia sem gastar o teto global", async () => {
    rl.deny.add("bot-turn-phone");
    expect(await allowBotTurn("loja-1", "5544999998888")).toBe(false);
    expect(rl.calls.map((c) => c.route)).toEqual(["bot-turn-phone"]);
  });

  it("loja que esgotou a fatia dela não consome o teto da plataforma", async () => {
    rl.deny.add("bot-turn-store-day");
    expect(await allowBotTurn("loja-1", "5544999998888")).toBe(false);
    expect(rl.calls.map((c) => c.route)).toEqual(["bot-turn-phone", "bot-turn-store-day"]);
  });

  it("teto global diário estourado bloqueia, configurável por BOT_DAILY_TURN_CAP", async () => {
    process.env.BOT_DAILY_TURN_CAP = "77";
    rl.deny.add("bot-turn-day");
    expect(await allowBotTurn("loja-1", "5544999998888")).toBe(false);
    expect(rl.calls.find((c) => c.route === "bot-turn-day")?.limit).toBe(77);
  });
});
