import { createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  buffer: vi.fn(),
  process: vi.fn(),
  split: vi.fn(),
  receipt: vi.fn(),
  text: vi.fn(),
  afterCbs: [] as Array<() => unknown>,
}));

vi.mock("next/server", () => ({ after: (cb: () => unknown) => m.afterCbs.push(cb) }));
vi.mock("@/infra/db", () => ({ db: {} }));
vi.mock("@/infra/whatsapp/inbox", () => ({ bufferInbound: m.buffer, processAfterDebounce: m.process }));
vi.mock("@/infra/receipts/whatsapp-intake", () => ({ splitOwnerReceipts: m.split, processOwnerReceipt: m.receipt, processOwnerText: m.text }));

import { POST } from "./route";

const SECRET = "app-secret";
const req = (payload: unknown) => {
  const raw = JSON.stringify(payload);
  return new Request("http://localhost/x", {
    method: "POST",
    body: raw,
    headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(raw).digest("hex") },
  });
};
const image = (id: string, from: string) => ({ id, from, type: "image", image: { id: "media-" + id } });
const wrap = (messages: unknown[]) => ({ entry: [{ changes: [{ value: { messages } }] }] });

describe("webhook WhatsApp — notinha do dono", () => {
  beforeEach(() => {
    m.buffer.mockReset().mockImplementation(async (x) => x);
    m.process.mockReset().mockResolvedValue(undefined);
    m.receipt.mockReset().mockResolvedValue({ status: "CREATED" });
    m.text.mockReset().mockResolvedValue({ status: "CREATED" });
    m.split.mockReset();
    m.afterCbs.length = 0;
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRET);
  });

  it("foto do dono vira notinha e NÃO entra no bot", async () => {
    m.split.mockImplementation(async (msgs: unknown[]) => ({ rest: [], photos: msgs, texts: [], tenantId: "t1" }));
    const res = await POST(req(wrap([image("w1", "5544999112233")])));
    expect(res.status).toBe(200);
    expect(m.buffer).not.toHaveBeenCalled();
    expect(m.afterCbs).toHaveLength(1);
    await m.afterCbs[0]();
    expect(m.receipt).toHaveBeenCalledWith("t1", { wamid: "w1", phone: "5544999112233", mediaId: "media-w1" });
    expect(m.process).not.toHaveBeenCalled();
  });

  it("foto de outro número segue o fluxo normal do bot", async () => {
    m.split.mockImplementation(async (msgs: unknown[]) => ({ rest: msgs, photos: [], texts: [], tenantId: null }));
    await POST(req(wrap([image("w2", "5544988887777")])));
    expect(m.receipt).not.toHaveBeenCalled();
    expect(m.buffer).toHaveBeenCalledTimes(1);
    expect(m.buffer.mock.calls[0][0][0]).toMatchObject({ wamid: "w2", mediaType: "image" });
  });

  it("mistura: foto do dono desviada, texto do dono e foto de cliente ficam com o bot", async () => {
    m.split.mockImplementation(async (msgs: { wamid: string }[]) => ({
      rest: msgs.filter((x) => x.wamid !== "w3"),
      photos: msgs.filter((x) => x.wamid === "w3"),
      texts: [],
      tenantId: "t1",
    }));
    await POST(req(wrap([image("w3", "5544999112233"), image("w4", "5544977776666")])));
    expect(m.buffer.mock.calls[0][0].map((x: { wamid: string }) => x.wamid)).toEqual(["w4"]);
    expect(m.afterCbs).toHaveLength(2); // uma notinha + um processamento do bot
  });

  it("texto do dono vira lançamento por texto e NÃO entra no bot", async () => {
    m.split.mockImplementation(async (msgs: unknown[]) => ({ rest: [], photos: [], texts: msgs, tenantId: "t1" }));
    const body = { id: "w6", from: "5544999112233", type: "text", text: { body: "queijo 2kg R$ 40" } };
    expect((await POST(req(wrap([body])))).status).toBe(200);
    expect(m.buffer).not.toHaveBeenCalled();
    await m.afterCbs[0]();
    expect(m.text).toHaveBeenCalledWith("t1", { wamid: "w6", phone: "5544999112233", text: "queijo 2kg R$ 40" });
    expect(m.process).not.toHaveBeenCalled();
  });

  it("falha ao processar a notinha não derruba o webhook", async () => {
    m.split.mockImplementation(async (msgs: unknown[]) => ({ rest: [], photos: msgs, texts: [], tenantId: "t1" }));
    m.receipt.mockRejectedValue(new Error("boom"));
    expect((await POST(req(wrap([image("w5", "5544999112233")])))).status).toBe(200);
    await expect(Promise.resolve(m.afterCbs[0]())).resolves.toBeUndefined();
  });
});

