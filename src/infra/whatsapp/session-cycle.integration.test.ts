/**
 * Fim do ciclo de atendimento com SQL real (PGlite): a nota encerra a avaliação, o silêncio de 2 h zera a conversa sem
 * apagar o cadastro e o que veio antes não volta para a atendente.
 */
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { customers, orders, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedOrder, seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
vi.mock("./followups", () => ({
  cancelFollowups: async () => {},
  enqueueAbandonedChatFollowup: async () => "skipped",
  enqueueReopenFollowup: async () => "skipped",
  setMarketingOptOut: async () => {},
}));

import { runBotTurn, type AgentDeps } from "./agent";
import type { GeminiRequest } from "./gemini";
import { touchSession } from "./inbox";
import { consumeRatingReplies } from "./ratings";
import { runWithTenantScope } from "./tenant-scope";
import type { InboundMessage } from "./webhook";

const PHONE = "5544999990000";
const HOUR = 60;
const msg = (wamid: string, content: string): InboundMessage => ({ wamid, phone: PHONE, mediaType: "text", content, raw: {} });

let tenantId: string;
let customerId: string;
let orderId: string;
const send = () => ({ list: vi.fn(async () => ({})), text: vi.fn(async () => ({})), cta: vi.fn(async () => ({})) });
const inStore = <T>(fn: () => Promise<T>) => runWithTenantScope({ tenantId }, fn);

/** Faz o relógio andar: tudo o que já aconteceu passa a ter acontecido há mais `minutes` minutos. */
async function pass(minutes: number) {
  const { db } = await getTestDb();
  const back = (column: unknown) => sql`${column} - ${`${minutes} minutes`}::interval`;
  await db.update(whatsappMessages).set({ createdAt: back(whatsappMessages.createdAt) });
  await db.update(whatsappSessions).set({
    sessionStartedAt: back(whatsappSessions.sessionStartedAt),
    lastInteractionAt: back(whatsappSessions.lastInteractionAt),
    updatedAt: back(whatsappSessions.updatedAt),
  });
  await db.update(orders).set({ ratingRequestedAt: back(orders.ratingRequestedAt), updatedAt: back(orders.updatedAt) });
}

async function say(wamid: string, role: "user" | "assistant", content: string) {
  const { db } = await getTestDb();
  await db.insert(whatsappMessages).values({ tenantId, phone: PHONE, wamid, role, content, mediaType: "text" });
}

async function session() {
  const { db } = await getTestDb();
  const [row] = await db.select().from(whatsappSessions).where(eq(whatsappSessions.tenantId, tenantId));
  return row;
}

beforeEach(async () => {
  process.env.WHATSAPP_SESSION_SECRET = "test-secret-with-enough-length-32";
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  const productId = await seedProduct(db, tenantId, "Combo Trio", 8900);
  orderId = (await seedOrder(db, tenantId, { status: "DELIVERED", items: [{ productId, quantity: 1 }] })).id;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  customerId = order.customerId;
  await db.update(customers).set({ phone: "44999990000", name: "Ana Souza" }).where(eq(customers.id, customerId));
  await db.update(orders).set({ ratingRequestedAt: new Date(Date.now() - 60_000) }).where(eq(orders.id, orderId));
  await db.insert(whatsappSessions).values({ tenantId, phone: PHONE, customerId, state: "CONFIRMING_ORDER" });
});

describe("a nota encerra a avaliação", () => {
  it.each([10, 8 * HOUR])("nota 5 e, %i min depois, uma pergunta: atendimento normal, sem agradecimento de novo", async (later) => {
    const deps = send();
    await say("r1", "user", "5");
    expect(await inStore(() => consumeRatingReplies(PHONE, [msg("r1", "5")], new Date(), deps))).toEqual([]);
    expect(deps.text.mock.calls.length + deps.cta.mock.calls.length).toBe(1);
    expect(await session()).toMatchObject({ state: "IDLE" });

    await pass(later);
    const question = msg("q1", "Vocês tem combo pra 3 pessoas?");
    await say("q1", "user", question.content);
    expect(await inStore(() => consumeRatingReplies(PHONE, [question], new Date(), deps))).toEqual([question]);
    await inStore(() => touchSession(tenantId, PHONE));

    const requests: GeminiRequest[] = [];
    const sent: string[] = [];
    const agent: AgentDeps = {
      generate: async (req) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        return { role: "model", parts: [{ text: "Temos o Combo Trio! Quer conhecer?" }] };
      },
      runTool: async () => ({}),
      sendText: async (_to, text) => void sent.push(text),
      sendCta: async (_to, body) => void sent.push(body),
      download: vi.fn(),
    };
    expect(await inStore(() => runBotTurn(PHONE, [question], agent))).toBe(true);
    expect(sent).toEqual(["Temos o Combo Trio! Quer conhecer?"]);
    expect(JSON.stringify(requests[0].contents)).not.toMatch(/saber disso|Google/);
    expect(deps.text.mock.calls.length + deps.cta.mock.calls.length).toBe(1);
  });

  it("nota junto com uma pergunta: grava a nota e devolve só a pergunta, sem mensagem de avaliação", async () => {
    const deps = send();
    const question = msg("q1", "tão abertos?");
    expect(await inStore(() => consumeRatingReplies(PHONE, [msg("r1", "5"), question], new Date(), deps))).toEqual([question]);
    const { db } = await getTestDb();
    expect((await db.select().from(orders).where(eq(orders.id, orderId)))[0].rating).toBe(5);
    expect(deps.text).not.toHaveBeenCalled();
    expect(deps.cta).not.toHaveBeenCalled();
  });

  it("quem mudou de assunto largou a avaliação: um '3' depois é conversa comum", async () => {
    await say("q1", "user", "quantos hambúrgueres vêm no combo?");
    const three = msg("r1", "3");
    expect(await inStore(() => consumeRatingReplies(PHONE, [three], new Date(), send()))).toEqual([three]);
  });
});

describe("silêncio de 2 horas", () => {
  it("zera estado e rascunho, mantém o cadastro, o endereço e o PARAR", async () => {
    const { db } = await getTestDb();
    const optOut = new Date("2026-01-01T12:00:00Z");
    await db.update(whatsappSessions).set({
      draftCart: [{ productId: "p", quantity: 1 }],
      addressConfirmed: true,
      paymentMethod: "PIX",
      deliveryAddress: { street: "Rua A", number: "1" } as never,
      marketingOptOutAt: optOut,
    });
    await pass(30);
    await inStore(() => touchSession(tenantId, PHONE));
    expect(await session()).toMatchObject({ state: "CONFIRMING_ORDER", addressConfirmed: true });

    await pass(2 * HOUR + 1);
    const before = Date.now();
    await inStore(() => touchSession(tenantId, PHONE));
    const after = await session();
    expect(after).toMatchObject({ state: "IDLE", draftCart: [], addressConfirmed: false, paymentMethod: null, customerId, marketingOptOutAt: optOut });
    expect(after.deliveryAddress).toMatchObject({ street: "Rua A" });
    expect(after.sessionStartedAt.getTime()).toBeGreaterThan(before - 5_000);
  });
});
