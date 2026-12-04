import { createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  buffer: vi.fn(),
  process: vi.fn(),
  platform: vi.fn(),
  afterCbs: [] as Array<() => unknown>,
}));

vi.mock("next/server", () => ({ after: (cb: () => unknown) => m.afterCbs.push(cb) }));
vi.mock("@/infra/whatsapp/ack", () => ({ acknowledgeInbound: async () => {} }));
vi.mock("@/infra/db", () => ({ db: {} }));
vi.mock("@/infra/whatsapp/inbox", () => ({ bufferInbound: m.buffer, processAfterDebounce: m.process }));
vi.mock("@/infra/receipts/platform-intake", () => ({ handlePlatformMessages: m.platform }));
vi.mock("@/infra/whatsapp/channel", () => ({ findChannelByNumber: async () => null }));

import { POST } from "./route";

const SECRET = "app-secret";
const STORE = "111";
const PLATFORM = "999";
const OWNER = "5544999112233";
const req = (payload: unknown) => {
  const raw = JSON.stringify(payload);
  return new Request("http://localhost/x", {
    method: "POST",
    body: raw,
    headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(raw).digest("hex") },
  });
};
const image = (id: string) => ({ id, from: OWNER, type: "image", image: { id: "media-" + id } });
const text = (id: string, body: string) => ({ id, from: OWNER, type: "text", text: { body } });
const wrap = (numberId: string, messages: unknown[]) => ({ entry: [{ changes: [{ value: { metadata: { phone_number_id: numberId }, messages } }] }] });

describe("webhook WhatsApp — notinha só no número da plataforma", () => {
  beforeEach(() => {
    m.buffer.mockReset().mockImplementation(async (x) => x);
    m.process.mockReset().mockResolvedValue(undefined);
    m.platform.mockReset().mockResolvedValue(undefined);
    m.afterCbs.length = 0;
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRET);
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", STORE);
    vi.stubEnv("PLATFORM_WHATSAPP_PHONE_NUMBER_ID", PLATFORM);
  });

  it("no número da loja, foto e texto do dono vão para o atendimento como os de qualquer cliente", async () => {
    expect((await POST(req(wrap(STORE, [image("w1"), text("w2", "queijo 2kg R$ 40")])))).status).toBe(200);
    expect(m.buffer.mock.calls[0][0].map((x: { wamid: string }) => x.wamid)).toEqual(["w1", "w2"]);
    for (const cb of m.afterCbs) await cb();
    expect(m.process).toHaveBeenCalledWith(OWNER, "w2", 850, 0, 850);
    expect(m.platform).not.toHaveBeenCalled();
  });

  it("no número da plataforma, o dono cai no fluxo de compras e nunca no atendimento", async () => {
    expect((await POST(req(wrap(PLATFORM, [image("w3")])))).status).toBe(200);
    expect(m.buffer).not.toHaveBeenCalled();
    for (const cb of m.afterCbs) await cb();
    expect(m.platform.mock.calls[0][0][0]).toMatchObject({ wamid: "w3", mediaType: "image" });
  });
});
