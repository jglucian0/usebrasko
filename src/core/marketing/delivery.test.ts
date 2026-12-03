import { describe, expect, it } from "vitest";

import { extractStatusUpdates, sentWamid, summarizeDeliveries } from "./delivery";
import { evaluateReadiness, type ReadinessFacts } from "./readiness";

describe("confirmação de entrega", () => {
  it("lê o ID do envio aceito", () => {
    expect(sentWamid({ messages: [{ id: "wamid.A" }] })).toBe("wamid.A");
    expect([sentWamid(undefined), sentWamid({}), sentWamid({ messages: [] })]).toEqual([null, null, null]);
  });

  it("extrai os status do webhook e mascara telefones no erro", () => {
    const updates = extractStatusUpdates({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "9" },
                statuses: [
                  { id: "wamid.A", status: "delivered", timestamp: "1800000000" },
                  { id: "wamid.B", status: "failed", timestamp: "1800000001", errors: [{ code: 131026, error_data: { details: "undeliverable 5543999990000" } }] },
                  { id: "wamid.C", status: "deleted" },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(updates.map((u) => [u.wamid, u.status, u.errorCode])).toEqual([
      ["wamid.A", "DELIVERED", null],
      ["wamid.B", "FAILED", 131026],
    ]);
    expect(updates[1].errorText).toBe("undeliverable ***");
    expect(updates[0].at.getTime()).toBe(1_800_000_000_000);
  });

  it("lida conta como entregue", () => {
    const at = new Date();
    expect(
      summarizeDeliveries([
        { status: "READ", statusAt: at },
        { status: "SENT", statusAt: null },
        { status: "FAILED", statusAt: at },
      ]),
    ).toEqual({ accepted: 3, delivered: 1, read: 1, failed: 1, waiting: 1, confirmed: 2 });
  });
});

describe("prontidão do envio automático", () => {
  const now = new Date("2026-12-03T18:00:00Z");
  const base: ReadinessFacts = {
    number: "OWN",
    tokenRefused: false,
    campaignEnabled: true,
    missingTemplates: [],
    lastRun: { at: now, reason: null, candidates: 1, sent: 1, skipped: 0, failed: 0, lastSentAt: now },
    totals: { accepted: 4, delivered: 3, read: 1, failed: 0, waiting: 1, confirmed: 3 },
    oldestUnconfirmedAt: null,
  };

  it("tudo certo", () => expect(evaluateReadiness(base, now).level).toBe("OK"));

  it("aceita sem nenhuma confirmação há mais de 1 h é defeito", () => {
    const facts: ReadinessFacts = {
      ...base,
      totals: { accepted: 2, delivered: 0, read: 0, failed: 0, waiting: 2, confirmed: 0 },
      oldestUnconfirmedAt: new Date(now.getTime() - 2 * 3_600_000),
    };
    expect(evaluateReadiness(facts, now).level).toBe("DOWN");
    expect(evaluateReadiness({ ...facts, oldestUnconfirmedAt: now }, now).level).toBe("WARN");
  });

  it("sem número fica parado, não quebrado", () => expect(evaluateReadiness({ ...base, number: "NONE" }, now).level).toBe("OFF"));

  it("modelo faltando é ressalva", () => expect(evaluateReadiness({ ...base, missingTemplates: ["Resgate"] }, now).level).toBe("WARN"));
});
