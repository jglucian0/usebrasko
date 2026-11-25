import { describe, expect, it } from "vitest";

import { MockFiscalProvider } from "./mock-provider";
import {
  cancelNfceForOrder,
  emitNfceForOrder,
  refreshNfceStatus,
  type FiscalDocumentStore,
  type FiscalDoc,
} from "./nfce-flow";
import type { FiscalDocumentProvider, FiscalOrderData, FiscalTaxContext } from "./provider";

const tax: FiscalTaxContext = { taxRegime: "SIMPLES_NACIONAL", csosnDefault: "102", ncmDefault: "21069090", series: 1, environment: "HOMOLOGACAO" };

const order = (over: Partial<FiscalOrderData> = {}): FiscalOrderData => ({
  fiscalId: "",
  orderId: "order-1",
  orderNumber: 1001,
  items: [
    { name: "X-Burger", quantity: 2, unitPriceCents: 2500, totalCents: 5000, csosn: "102", cfop: "5102", ncm: "21069090" },
    { name: "Coca-Cola Lata", quantity: 1, unitPriceCents: 600, totalCents: 600, csosn: "500", cfop: "5405", ncm: "22021000" },
  ],
  subtotalCents: 5600,
  deliveryFeeCents: 0,
  discountCents: 0,
  totalCents: 5600,
  paymentMethod: "PIX",
  customerCpf: null,
  customerName: null,
  ...over,
});

function memoryStore(): FiscalDocumentStore & { docs: Map<string, FiscalDoc> } {
  const docs = new Map<string, FiscalDoc>();
  let seq = 0;
  return {
    docs,
    async getByOrder(orderId) {
      return [...docs.values()].find((d) => d.orderId === orderId) ?? null;
    },
    async create(orderId) {
      const existing = [...docs.values()].find((d) => d.orderId === orderId);
      if (existing) return existing;
      const doc: FiscalDoc = { id: `fd-${++seq}`, orderId, status: "PENDING", number: null, series: null, accessKey: null, xmlUrl: null, danfeUrl: null, errorMessage: null };
      docs.set(doc.id, doc);
      return doc;
    },
    async update(id, patch) {
      const next = { ...docs.get(id)!, ...patch };
      docs.set(id, next);
      return next;
    },
  };
}

/** Provedor espião: conta chamadas e devolve o que o teste mandar. */
function spyProvider(handlers: Partial<FiscalDocumentProvider>): FiscalDocumentProvider & { calls: Record<string, number> } {
  const calls = { emit: 0, cancel: 0, consult: 0 };
  return {
    calls,
    async emitNfce(...a) {
      calls.emit++;
      return handlers.emitNfce!(...a);
    },
    async cancelNfce(...a) {
      calls.cancel++;
      return handlers.cancelNfce!(...a);
    },
    async consultStatus(...a) {
      calls.consult++;
      return handlers.consultStatus!(...a);
    },
  };
}

const authorized = { status: "AUTHORIZED" as const, number: 77, series: 1, accessKey: "3".repeat(44), xmlUrl: "https://x/xml", danfeUrl: "https://x/danfe" };

describe("MockFiscalProvider", () => {
  it("autoriza com número sequencial, chave de 44 dígitos e links", async () => {
    const p = new MockFiscalProvider();
    const r = await p.emitNfce(order({ fiscalId: "a" }), tax);
    expect(r.status).toBe("AUTHORIZED");
    if (r.status !== "AUTHORIZED") return;
    expect(r.number).toBe(1);
    expect(r.accessKey).toMatch(/^\d{44}$/);
    expect(r.danfeUrl).toContain("a");
  });

  it("é idempotente por fiscalId: reenviar devolve a mesma nota", async () => {
    const p = new MockFiscalProvider();
    const a = await p.emitNfce(order({ fiscalId: "a" }), tax);
    const b = await p.emitNfce(order({ fiscalId: "a" }), tax);
    expect(b).toEqual(a);
    const c = await p.emitNfce(order({ fiscalId: "b" }), tax);
    expect(c.status === "AUTHORIZED" && c.number).toBe(2);
  });

  it("rejeita como a SEFAZ quando configurado", async () => {
    const p = new MockFiscalProvider({ rejectWith: "Rejeição 539: duplicidade" });
    expect(await p.emitNfce(order({ fiscalId: "a" }), tax)).toEqual({ status: "REJECTED", errorMessage: "Rejeição 539: duplicidade" });
  });

  it("cancela nota autorizada e consulta mostra cancelada", async () => {
    const p = new MockFiscalProvider();
    await p.emitNfce(order({ fiscalId: "a" }), tax);
    expect(await p.cancelNfce("a", "Pedido lançado em duplicidade")).toEqual({ status: "CANCELLED" });
    expect((await p.consultStatus("a")).status).toBe("CANCELLED");
  });

  it("não cancela nota que não existe", async () => {
    const r = await new MockFiscalProvider().cancelNfce("zzz", "Pedido lançado em duplicidade");
    expect(r.status).toBe("REJECTED");
  });
});

describe("emitNfceForOrder", () => {
  it("sucesso: grava AUTHORIZED com número, série, chave e links", async () => {
    const store = memoryStore();
    const r = await emitNfceForOrder({ store, provider: new MockFiscalProvider(), order: order(), tax });
    expect(r.ok).toBe(true);
    const doc = await store.getByOrder("order-1");
    expect(doc).toMatchObject({ status: "AUTHORIZED", number: 1, series: 1, errorMessage: null });
    expect(doc?.accessKey).toMatch(/^\d{44}$/);
    expect(doc?.danfeUrl).toBeTruthy();
  });

  it("passa o id do documento fiscal ao provedor (é a referência de idempotência)", async () => {
    const store = memoryStore();
    let seen = "";
    const provider = spyProvider({
      async emitNfce(o) {
        seen = o.fiscalId;
        return authorized;
      },
    });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(seen).toBe("fd-1");
  });

  it("rejeição SEFAZ: grava REJECTED com a mensagem e permite reenviar depois", async () => {
    const store = memoryStore();
    let attempt = 0;
    const provider = spyProvider({
      async emitNfce() {
        attempt++;
        return attempt === 1 ? { status: "REJECTED", errorMessage: "NCM inválido" } : authorized;
      },
    });
    const first = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(first).toMatchObject({ ok: false });
    expect(await store.getByOrder("order-1")).toMatchObject({ status: "REJECTED", errorMessage: "NCM inválido" });

    const second = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(second.ok).toBe(true);
    expect(await store.getByOrder("order-1")).toMatchObject({ status: "AUTHORIZED", errorMessage: null, number: 77 });
    expect(provider.calls.emit).toBe(2);
  });

  it("idempotência: nota já autorizada não é emitida de novo", async () => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => authorized });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    const again = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(again).toMatchObject({ ok: true, reused: true });
    expect(provider.calls.emit).toBe(1);
    expect(store.docs.size).toBe(1);
  });

  it("nota em processamento: consulta o provedor em vez de reemitir", async () => {
    const store = memoryStore();
    const provider = spyProvider({
      emitNfce: async () => ({ status: "PENDING" }),
      consultStatus: async () => authorized,
    });
    const first = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(first).toMatchObject({ ok: true });
    expect((await store.getByOrder("order-1"))?.status).toBe("PENDING");

    const second = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(second).toMatchObject({ ok: true, reused: true });
    expect(provider.calls.emit).toBe(1);
    expect(provider.calls.consult).toBe(1);
    expect((await store.getByOrder("order-1"))?.status).toBe("AUTHORIZED");
  });

  it("falha de rede: fica PENDING com o aviso (não perde o pedido nem estoura erro)", async () => {
    const store = memoryStore();
    const provider = spyProvider({
      emitNfce: async () => {
        throw new Error("timeout");
      },
    });
    const r = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(r).toMatchObject({ ok: false });
    expect(await store.getByOrder("order-1")).toMatchObject({ status: "PENDING" });
    expect((await store.getByOrder("order-1"))?.errorMessage).toContain("timeout");
  });

  it("recusa pedido sem itens ou sem valor, sem chamar o provedor", async () => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => authorized });
    expect(await emitNfceForOrder({ store, provider, order: order({ items: [] }), tax })).toMatchObject({ ok: false });
    expect(await emitNfceForOrder({ store, provider, order: order({ totalCents: 0 }), tax })).toMatchObject({ ok: false });
    expect(provider.calls.emit).toBe(0);
  });

  it("nota cancelada não é reemitida por este fluxo", async () => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => authorized, cancelNfce: async () => ({ status: "CANCELLED" }) });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    const r = await emitNfceForOrder({ store, provider, order: order(), tax });
    expect(r).toMatchObject({ ok: false });
    expect(provider.calls.emit).toBe(1);
  });
});

describe("cancelNfceForOrder", () => {
  const setup = async (cancel: FiscalDocumentProvider["cancelNfce"] = async () => ({ status: "CANCELLED" })) => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => authorized, cancelNfce: cancel });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    return { store, provider };
  };

  it("cancela nota autorizada", async () => {
    const { store, provider } = await setup();
    const r = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    expect(r.ok).toBe(true);
    expect((await store.getByOrder("order-1"))?.status).toBe("CANCELLED");
  });

  it("justificativa curta (menos de 15 caracteres) é recusada sem chamar o provedor", async () => {
    const { store, provider } = await setup();
    const r = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "erro" });
    expect(r).toMatchObject({ ok: false });
    expect(provider.calls.cancel).toBe(0);
    expect((await store.getByOrder("order-1"))?.status).toBe("AUTHORIZED");
  });

  it("espaços não contam para a justificativa mínima", async () => {
    const { store, provider } = await setup();
    const r = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "   erro               " });
    expect(r.ok).toBe(false);
  });

  it("idempotente: cancelar de novo não chama o provedor", async () => {
    const { store, provider } = await setup();
    await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    const again = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    expect(again).toMatchObject({ ok: true, reused: true });
    expect(provider.calls.cancel).toBe(1);
  });

  it("rejeição da SEFAZ no cancelamento mantém a nota autorizada e guarda o motivo", async () => {
    const { store, provider } = await setup(async () => ({ status: "REJECTED", errorMessage: "Prazo de cancelamento excedido" }));
    const r = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    expect(r).toMatchObject({ ok: false });
    expect(await store.getByOrder("order-1")).toMatchObject({ status: "AUTHORIZED", errorMessage: "Prazo de cancelamento excedido" });
  });

  it("não cancela o que nunca foi autorizado", async () => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => ({ status: "REJECTED", errorMessage: "x" }), cancelNfce: async () => ({ status: "CANCELLED" }) });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    const r = await cancelNfceForOrder({ store, provider, orderId: "order-1", justification: "Pedido lançado em duplicidade" });
    expect(r).toMatchObject({ ok: false });
    expect(provider.calls.cancel).toBe(0);
  });

  it("pedido sem nota: erro claro", async () => {
    const store = memoryStore();
    const r = await cancelNfceForOrder({ store, provider: new MockFiscalProvider(), orderId: "nada", justification: "Pedido lançado em duplicidade" });
    expect(r).toMatchObject({ ok: false });
  });
});

describe("refreshNfceStatus", () => {
  it("atualiza uma nota pendente pelo retorno do provedor", async () => {
    const store = memoryStore();
    const provider = spyProvider({ emitNfce: async () => ({ status: "PENDING" }), consultStatus: async () => ({ status: "REJECTED", errorMessage: "Rejeição 233" }) });
    await emitNfceForOrder({ store, provider, order: order(), tax });
    const r = await refreshNfceStatus({ store, provider, orderId: "order-1" });
    expect(r.ok).toBe(true);
    expect(await store.getByOrder("order-1")).toMatchObject({ status: "REJECTED", errorMessage: "Rejeição 233" });
  });
});
