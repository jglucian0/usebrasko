import { describe, expect, it } from "vitest";

import { computeOrderTax, resolveTaxSettings, splitOrderRevenue } from "@/core/tax/das";

import {
  DEFAULT_FINANCE_SETTINGS,
  addDaysIso,
  buildCourierPayoutEntry,
  buildServiceFeeEntries,
  buildServiceFeePayoutEntry,
  buildWaiterPayoutEntry,
  buildOrderEntries,
  buildRefundEntries,
  entryKey,
  estimatePaymentFeeCents,
  filterNewEntries,
  planOrderSync,
  settlementDateFor,
  shouldRecognizeRevenue,
  storeDate,
  type LedgerOrder,
} from "./ledger-rules";

const settings = {
  taxRateBps: 400, // 4%
  fees: {
    PIX: { percentBps: 0, fixedCents: 199 },
    CREDIT_CARD: { percentBps: 299, fixedCents: 49 },
    CARD_ON_DELIVERY: { percentBps: 199, fixedCents: 0 },
    CASH: { percentBps: 0, fixedCents: 0 },
  },
};

const order = (over: Partial<LedgerOrder> = {}): LedgerOrder => ({
  id: "ord-1",
  orderNumber: 101,
  status: "RECEIVED",
  deliveryType: "DELIVERY",
  paymentMethod: "PIX",
  subtotalCents: 10_000,
  deliveryFeeCents: 700,
  discountCents: 1_000,
  totalCents: 9_700,
  createdAt: new Date("2026-05-10T15:00:00Z"), // 12:00 em Brasília
  paidAt: new Date("2026-05-10T15:05:00Z"),
  ...over,
});

describe("storeDate / addDaysIso", () => {
  it("usa o fuso de Brasília (23h de um dia ainda é o mesmo dia)", () => {
    expect(storeDate(new Date("2026-05-11T01:30:00Z"))).toBe("2026-05-10");
    expect(storeDate(new Date("2026-05-11T03:00:00Z"))).toBe("2026-05-11");
  });
  it("soma dias atravessando o mês", () => {
    expect(addDaysIso("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDaysIso("2026-05-10", 30)).toBe("2026-06-09");
  });
});

describe("shouldRecognizeRevenue", () => {
  it("só reconhece pedido pago/aceito e não cancelado", () => {
    expect(shouldRecognizeRevenue("AWAITING_PAYMENT")).toBe(false);
    expect(shouldRecognizeRevenue("CANCELED")).toBe(false);
    for (const s of ["RECEIVED", "PREPARING", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP", "DELIVERED"] as const) {
      expect(shouldRecognizeRevenue(s)).toBe(true);
    }
  });
});

describe("settlementDateFor / estimatePaymentFeeCents", () => {
  it("PIX e dinheiro liquidam no mesmo dia; débito D+1; crédito D+30", () => {
    expect(settlementDateFor("PIX", "2026-05-10")).toBe("2026-05-10");
    expect(settlementDateFor("CASH", "2026-05-10")).toBe("2026-05-10");
    expect(settlementDateFor("DEBIT_CARD", "2026-05-10")).toBe("2026-05-11");
    expect(settlementDateFor("CREDIT_CARD", "2026-05-10")).toBe("2026-06-09");
  });
  it("taxa = percentual arredondado + fixo", () => {
    expect(estimatePaymentFeeCents("PIX", 9_700, settings)).toBe(199);
    expect(estimatePaymentFeeCents("CREDIT_CARD", 10_000, settings)).toBe(299 + 49);
    expect(estimatePaymentFeeCents("CASH", 9_700, settings)).toBe(0);
  });
  it("padrões da loja não inventam imposto", () => {
    expect(DEFAULT_FINANCE_SETTINGS.taxRateBps).toBe(0);
  });
});

describe("buildOrderEntries", () => {
  const TODAY = "2026-05-20";

  it("separa receita, frete, desconto, taxa do gateway e imposto; tudo na data do pedido", () => {
    const entries = buildOrderEntries(order(), settings, TODAY);
    const by = Object.fromEntries(entries.map((e) => [e.accountCode, e]));
    expect(by["1.01"].amountCents).toBe(10_000);
    expect(by["1.03"].amountCents).toBe(700);
    expect(by["2.02"].amountCents).toBe(1_000);
    expect(by["4.01"].amountCents).toBe(199);
    expect(by["2.03"].amountCents).toBe(388); // 4% de 9.700
    for (const e of entries) {
      expect(e.competenceDate).toBe("2026-05-10");
      expect(Number.isInteger(e.amountCents)).toBe(true);
      expect(e.amountCents).toBeGreaterThan(0);
    }
  });

  it("receita - desconto + frete fecha com o total do pedido", () => {
    const e = buildOrderEntries(order(), settings, TODAY);
    const sum = (c: string) => e.find((x) => x.accountCode === c)?.amountCents ?? 0;
    expect(sum("1.01") + sum("1.03") - sum("2.02")).toBe(9_700);
  });

  it("retirada vai para 1.02 e não gera taxa de entrega", () => {
    const e = buildOrderEntries(order({ deliveryType: "PICKUP", deliveryFeeCents: 0, totalCents: 9_000 }), settings, TODAY);
    expect(e.some((x) => x.accountCode === "1.02")).toBe(true);
    expect(e.some((x) => x.accountCode === "1.01")).toBe(false);
    expect(e.some((x) => x.accountCode === "1.03")).toBe(false);
  });

  it("não cria linha para valor zero (sem cupom, sem imposto configurado, dinheiro)", () => {
    const e = buildOrderEntries(
      order({ paymentMethod: "CASH", discountCents: 0, totalCents: 10_700 }),
      { ...settings, taxRateBps: 0 },
      TODAY,
    );
    expect(e.map((x) => x.accountCode).sort()).toEqual(["1.01", "1.03"]);
  });

  it("cartão online: caixa só 30 dias depois, status PENDING até lá", () => {
    const e = buildOrderEntries(order({ paymentMethod: "CREDIT_CARD" }), settings, TODAY);
    const revenue = e.find((x) => x.accountCode === "1.01")!;
    expect(revenue.settlementDate).toBe("2026-06-09");
    expect(revenue.status).toBe("PENDING");
    expect(revenue.paymentMethod).toBe("CREDIT_CARD");
  });

  it("PIX já liquidado fica SETTLED", () => {
    const e = buildOrderEntries(order(), settings, TODAY);
    expect(e.every((x) => x.status === "SETTLED")).toBe(true);
  });

  it("pagamento tardio usa a data de pagamento para o caixa, não a do pedido", () => {
    const e = buildOrderEntries(order({ paidAt: new Date("2026-05-12T15:00:00Z") }), settings, TODAY);
    const r = e.find((x) => x.accountCode === "1.01")!;
    expect(r.competenceDate).toBe("2026-05-10");
    expect(r.settlementDate).toBe("2026-05-12");
  });

  it("pedido não pago ou cancelado não gera lançamentos", () => {
    expect(buildOrderEntries(order({ status: "AWAITING_PAYMENT" }), settings, TODAY)).toEqual([]);
    expect(buildOrderEntries(order({ status: "CANCELED" }), settings, TODAY)).toEqual([]);
  });

  it("chaves de idempotência são únicas dentro do pedido", () => {
    const keys = buildOrderEntries(order(), settings, TODAY).map(entryKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("idempotência (reprocessar o mesmo pedido)", () => {
  it("segunda passada não gera nada novo", () => {
    const planned = buildOrderEntries(order(), settings, "2026-05-20");
    const first = filterNewEntries(planned, new Set());
    expect(first).toHaveLength(planned.length);
    const existing = new Set(first.map(entryKey));
    expect(filterNewEntries(buildOrderEntries(order(), settings, "2026-05-20"), existing)).toEqual([]);
  });

  it("não duplica a taxa do gateway nem a receita", () => {
    const planned = [...buildOrderEntries(order(), settings, "2026-05-20"), ...buildOrderEntries(order(), settings, "2026-05-20")];
    const fresh = filterNewEntries(planned, new Set());
    expect(fresh.filter((e) => e.sourceType === "PAYMENT_FEE")).toHaveLength(1);
    expect(fresh.filter((e) => e.accountCode === "1.01")).toHaveLength(1);
  });
});

describe("buildRefundEntries", () => {
  const base = { orderId: "ord-1", orderNumber: 101, totalCents: 9_700, previouslyRefundedCents: 0, date: "2026-05-11" };

  it("estorno total lança o valor pago em 2.01 e anula a provisão de imposto", () => {
    const r = buildRefundEntries({ ...base, kind: "FULL" });
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({
      accountCode: "2.01",
      amountCents: 9_700,
      competenceDate: "2026-05-11",
      sourceType: "ORDER_REFUND",
      sourceId: "ord-1:full",
      status: "SETTLED",
    });
    expect(r.voidTaxSourceId).toBe("ord-1:2.03");
  });

  it("estorno parcial lança só o valor devolvido e mantém o imposto", () => {
    const r = buildRefundEntries({ ...base, kind: "PARTIAL", refundedCents: 2_500, partialKey: "a1" });
    expect(r.entries[0].amountCents).toBe(2_500);
    expect(r.entries[0].sourceId).toBe("ord-1:partial:a1");
    expect(r.voidTaxSourceId).toBeNull();
  });

  it("parcial não passa do saldo estornável", () => {
    const r = buildRefundEntries({ ...base, previouslyRefundedCents: 9_000, kind: "PARTIAL", refundedCents: 2_500, partialKey: "b" });
    expect(r.entries[0].amountCents).toBe(700);
  });

  it("parcial que zera o saldo vira estorno total (anula imposto)", () => {
    const r = buildRefundEntries({ ...base, previouslyRefundedCents: 7_000, kind: "PARTIAL", refundedCents: 2_700, partialKey: "c" });
    expect(r.voidTaxSourceId).toBe("ord-1:2.03");
  });

  it("total depois de parcial devolve só o que falta", () => {
    const r = buildRefundEntries({ ...base, previouslyRefundedCents: 2_500, kind: "FULL" });
    expect(r.entries[0].amountCents).toBe(7_200);
  });

  it("sem saldo ou valor inválido não lança nada", () => {
    expect(buildRefundEntries({ ...base, previouslyRefundedCents: 9_700, kind: "FULL" }).entries).toEqual([]);
    expect(buildRefundEntries({ ...base, kind: "PARTIAL", refundedCents: 0, partialKey: "z" }).entries).toEqual([]);
  });

  it("reprocessar o mesmo cancelamento não duplica", () => {
    const r = buildRefundEntries({ ...base, kind: "FULL" });
    expect(filterNewEntries(r.entries, new Set(r.entries.map(entryKey)))).toEqual([]);
  });
});

describe("planOrderSync", () => {
  const TODAY = "2026-05-20";
  const asExisting = (entries: ReturnType<typeof buildOrderEntries>) =>
    entries.map((x) => ({ sourceType: x.sourceType, sourceId: x.sourceId, amountCents: x.amountCents }));

  it("pedido pago novo: lança tudo; segunda passada não lança nada", () => {
    const first = planOrderSync({ order: order(), settings, today: TODAY, existing: [] });
    expect(first.entries.length).toBeGreaterThan(0);
    const second = planOrderSync({ order: order(), settings, today: TODAY, existing: asExisting(first.entries) });
    expect(second.entries).toEqual([]);
  });

  it("completa só o que falta (ex.: taxa já existia)", () => {
    const all = buildOrderEntries(order(), settings, TODAY);
    const existing = asExisting(all.filter((x) => x.sourceType === "PAYMENT_FEE"));
    const plan = planOrderSync({ order: order(), settings, today: TODAY, existing });
    expect(plan.entries.some((x) => x.sourceType === "PAYMENT_FEE")).toBe(false);
    expect(plan.entries.some((x) => x.accountCode === "1.01")).toBe(true);
  });

  it("cancelado depois de pago: estorno total na data do cancelamento, uma vez só", () => {
    const paid = buildOrderEntries(order(), settings, TODAY);
    const canceled = order({ status: "CANCELED" });
    const plan = planOrderSync({ order: canceled, settings, today: TODAY, canceledOn: "2026-05-12", existing: asExisting(paid) });
    expect(plan.entries).toHaveLength(1);
    expect(plan.entries[0]).toMatchObject({ accountCode: "2.01", amountCents: 9_700, competenceDate: "2026-05-12" });
    expect(plan.voidTaxSourceId).toBe("ord-1:2.03");

    const again = planOrderSync({
      order: canceled,
      settings,
      today: TODAY,
      canceledOn: "2026-05-12",
      existing: [...asExisting(paid), ...asExisting(plan.entries)],
    });
    expect(again.entries).toEqual([]);
  });

  it("cancelado depois de estorno parcial: devolve só o saldo", () => {
    const paid = asExisting(buildOrderEntries(order(), settings, TODAY));
    const partial = { sourceType: "ORDER_REFUND" as const, sourceId: "ord-1:partial:x", amountCents: 2_000 };
    const plan = planOrderSync({ order: order({ status: "CANCELED" }), settings, today: TODAY, existing: [...paid, partial] });
    expect(plan.entries[0].amountCents).toBe(7_700);
  });

  it("cancelado que nunca foi pago não gera nada", () => {
    expect(planOrderSync({ order: order({ status: "CANCELED" }), settings, today: TODAY, existing: [] }).entries).toEqual([]);
  });
});

describe("buildCourierPayoutEntry", () => {
  it("repasse = taxa de entrega do pedido em 4.02", () => {
    const e = buildCourierPayoutEntry({ orderId: "ord-1", orderNumber: 101, feeCents: 700, competenceDate: "2026-05-10", settlementDate: "2026-05-11" });
    expect(e).toMatchObject({
      accountCode: "4.02",
      amountCents: 700,
      sourceType: "MOTOBOY_SETTLEMENT",
      sourceId: "ord-1",
      competenceDate: "2026-05-10",
      settlementDate: "2026-05-11",
      status: "SETTLED",
    });
  });
  it("taxa zero não gera lançamento", () => {
    expect(buildCourierPayoutEntry({ orderId: "x", orderNumber: 1, feeCents: 0, competenceDate: "2026-05-10", settlementDate: "2026-05-11" })).toBeNull();
  });
});

describe("buildOrderEntries — provisão tributária parametrizada (2.03)", () => {
  const TODAY = "2026-05-20";
  const tax = resolveTaxSettings({ taxRegime: "SIMPLES_NACIONAL", effectiveDasRateBps: 450 });
  const provisionFor = (o: LedgerOrder, monophasicSubtotalCents: number) =>
    computeOrderTax(
      tax,
      splitOrderRevenue({ subtotalCents: o.subtotalCents, deliveryFeeCents: o.deliveryFeeCents, discountCents: o.discountCents, monophasicSubtotalCents }),
    ).provisionCents;

  it("usa a provisão calculada no lugar da alíquota global", () => {
    const o = order();
    const e = buildOrderEntries({ ...o, taxProvisionCents: provisionFor(o, 0) }, settings, TODAY);
    expect(e.find((x) => x.accountCode === "2.03")?.amountCents).toBe(437); // 4,50% de 9.700 (não os 4% globais)
  });

  it("produto monofásico/ST sai da base do DAS", () => {
    const o = order(); // subtotal 10.000, frete 700, desconto 1.000
    const withMono = provisionFor(o, 3_000);
    const without = provisionFor(o, 0);
    expect(withMono).toBeLessThan(without);
    // monofásico líquido = 3.000 − 300 = 2.700; base = 9.700 − 2.700 = 7.000 → 4,50% = 315
    expect(withMono).toBe(315);
    const e = buildOrderEntries({ ...o, taxProvisionCents: withMono }, settings, TODAY);
    expect(e.find((x) => x.accountCode === "2.03")?.amountCents).toBe(315);
  });

  it("pedido só de monofásico (sem frete) não gera lançamento de imposto", () => {
    const o = order({ subtotalCents: 5_000, deliveryFeeCents: 0, discountCents: 0, totalCents: 5_000 });
    const e = buildOrderEntries({ ...o, taxProvisionCents: provisionFor(o, 5_000) }, settings, TODAY);
    expect(e.find((x) => x.accountCode === "2.03")).toBeUndefined();
  });

  it("sem provisão calculada mantém o comportamento antigo", () => {
    const e = buildOrderEntries(order(), settings, TODAY);
    expect(e.find((x) => x.accountCode === "2.03")?.amountCents).toBe(388);
  });
});

describe("buildOrderEntries — taxa real do gateway (4.01)", () => {
  const TODAY = "2026-05-20";
  const fee = (o: LedgerOrder) => buildOrderEntries(o, settings, TODAY).find((e) => e.accountCode === "4.01");

  it("usa a taxa real informada no lugar da estimativa", () => {
    expect(fee(order())?.amountCents).toBe(199); // estimativa PIX
    expect(fee({ ...order(), paymentFeeCents: 99 })?.amountCents).toBe(99);
  });

  it("taxa real zero não gera lançamento (o razão não aceita valor zero)", () => {
    expect(fee({ ...order(), paymentFeeCents: 0 })).toBeUndefined();
  });

  it("mantém a chave de idempotência do lançamento de taxa (sourceId = id do pedido)", () => {
    const e = fee({ ...order(), paymentFeeCents: 99 });
    expect(e).toMatchObject({ sourceType: "PAYMENT_FEE", sourceId: "ord-1" });
  });
});

describe("pedido de salão no razão", () => {
  const TODAY = "2026-05-20";
  it("vende na conta de balcão (como a retirada), sem taxa de entrega", () => {
    const counter = buildOrderEntries(order({ deliveryType: "PICKUP", deliveryFeeCents: 0 }), settings, TODAY);
    const dineIn = buildOrderEntries(order({ deliveryType: "DINE_IN", deliveryFeeCents: 0 }), settings, TODAY);
    const sales = (entries: typeof counter) => entries.find((e) => e.accountCode.startsWith("1.0") && e.description.includes("produtos"))?.accountCode;
    expect(sales(dineIn)).toBe(sales(counter));
    expect(sales(dineIn)).not.toBe(sales(buildOrderEntries(order({ deliveryType: "DELIVERY" }), settings, TODAY)));
  });
});

describe("buildWaiterPayoutEntry", () => {
  it("comissão vira custo 4.04 liquidado na data do acerto, uma por acerto", () => {
    const e = buildWaiterPayoutEntry({ waiterId: "w1", waiterName: "Carlos", commissionCents: 1200, settledAtIso: "2026-11-26T22:00:00.000Z", settlementDate: "2026-11-26" });
    expect(e).toMatchObject({ accountCode: "4.04", amountCents: 1200, status: "SETTLED", sourceType: "WAITER_SETTLEMENT", sourceId: "w1:2026-11-26T22:00:00.000Z", competenceDate: "2026-11-26" });
  });
  it("sem comissão não lança nada", () => {
    expect(buildWaiterPayoutEntry({ waiterId: "w1", waiterName: "C", commissionCents: 0, settledAtIso: "x", settlementDate: "2026-11-26" })).toBeNull();
  });
});

describe("taxa de serviço: conta transitória (fora da Receita Bruta)", () => {
  const base = { sessionId: "s1", tableLabel: "12", closedOn: "2026-11-26", today: "2026-11-26" };

  it("a taxa vira UM lançamento por meio de pagamento, em 7.01, com a data de caixa de cada meio", () => {
    const entries = buildServiceFeeEntries({
      ...base,
      feeCents: 1000,
      totalCents: 11000,
      payments: [
        { method: "PIX", amountCents: 7700 },
        { method: "CREDIT_CARD", amountCents: 3300 },
      ],
    });
    expect(entries.map((e) => [e.accountCode, e.sourceType, e.sourceId, e.amountCents, e.paymentMethod])).toEqual([
      ["7.01", "SERVICE_FEE", "s1:PIX", 700, "PIX"],
      ["7.01", "SERVICE_FEE", "s1:CREDIT_CARD", 300, "CREDIT_CARD"],
    ]);
    expect(entries[0]).toMatchObject({ settlementDate: "2026-11-26", status: "SETTLED" }); // Pix cai no dia
    expect(entries[1]).toMatchObject({ status: "PENDING" }); // crédito é D+30
    expect(entries[1].settlementDate! > "2026-11-26").toBe(true);
    // nunca em receita nem em despesa: só a conta transitória
    expect(entries.every((e) => e.accountCode === "7.01")).toBe(true);
  });

  it("a soma dos lançamentos é exatamente a taxa (sem perder centavo) e o troco em dinheiro não infla a parcela", () => {
    const entries = buildServiceFeeEntries({
      ...base,
      feeCents: 1001,
      totalCents: 11011,
      payments: [
        { method: "CASH", amountCents: 6000 }, // deu R$ 60 para uma conta de R$ 40 em dinheiro: R$ 20 de troco
        { method: "PIX", amountCents: 7011 },
      ],
    });
    expect(entries.reduce((s, e) => s + e.amountCents, 0)).toBe(1001);
    const cash = entries.find((e) => e.paymentMethod === "CASH")!;
    const pix = entries.find((e) => e.paymentMethod === "PIX")!;
    expect(cash.amountCents).toBeLessThan(pix.amountCents); // dinheiro líquido (4000) < pix (7011)
  });

  it("sem taxa cobrada ou sem pagamentos não lança nada", () => {
    expect(buildServiceFeeEntries({ ...base, feeCents: 0, totalCents: 5000, payments: [{ method: "PIX", amountCents: 5000 }] })).toEqual([]);
    expect(buildServiceFeeEntries({ ...base, feeCents: 500, totalCents: 5500, payments: [] })).toEqual([]);
  });

  it("o repasse da taxa aos garçons é a saída 7.02 (zera a conta transitória)", () => {
    const e = buildServiceFeePayoutEntry({ waiterId: "w1", waiterName: "Carlos", amountCents: 1000, settledAtIso: "2026-11-27T01:00:00.000Z", settlementDate: "2026-11-26" });
    expect(e).toMatchObject({ accountCode: "7.02", amountCents: 1000, sourceType: "SERVICE_FEE_PAYOUT", sourceId: "w1:2026-11-27T01:00:00.000Z", status: "SETTLED" });
    expect(buildServiceFeePayoutEntry({ waiterId: "w1", waiterName: "C", amountCents: 0, settledAtIso: "x", settlementDate: "2026-11-26" })).toBeNull();
  });
});
