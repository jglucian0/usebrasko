/**
 * Integração (SQL real + Server Actions): caixa da tela de Pedidos. Abrir, suprimento, sangria, resumo por meio
 * de pagamento, fechamento e isolamento por loja. Reaproveita o turno/sangria que o Financeiro já usa.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storeDate } from "@/core/finance/ledger-rules";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accountId, seedOrder, seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

type Session = { userId: string; tenantId: string; name: string; role: "OWNER" | "KITCHEN" };
const state = vi.hoisted(() => ({ session: null as null | Session }));
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session }));

import { addSupply, addWithdrawal, closeShift, getCashRegister, openShift } from "./finance-admin";

const USER = "22222222-2222-4222-8222-222222222222";
const today = () => storeDate(new Date());
let tenantId: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  state.session = { userId: USER, tenantId, name: "Dona Maria", role: "OWNER" };
});

describe("caixa: abrir, entradas, saídas e fechar", () => {
  it("sem turno o caixa está fechado e o operador vem da sessão", async () => {
    const view = await getCashRegister();
    expect(view?.isOpen).toBe(false);
    expect(view?.operatorName).toBe("Dona Maria");
    expect(view?.drawer.shift).toBeNull();
  });

  it("resumo: saldo final = inicial + entradas por método + suprimento - saída; dinheiro em gaveta isolado", async () => {
    const { db } = await getTestDb();
    const product = await seedProduct(db, tenantId, "X-Burger");
    await seedOrder(db, tenantId, { items: [{ productId: product, quantity: 1, unitPriceCents: 3000 }], paymentMethod: "CASH" });
    await seedOrder(db, tenantId, { items: [{ productId: product, quantity: 1, unitPriceCents: 4000 }], paymentMethod: "PIX" });
    await seedOrder(db, tenantId, { status: "CANCELED", items: [{ productId: product, quantity: 1, unitPriceCents: 9000 }], paymentMethod: "CASH" });
    await seedOrder(db, tenantId, { status: "AWAITING_PAYMENT", items: [{ productId: product, quantity: 1, unitPriceCents: 7000 }], paymentMethod: "PIX" });

    expect((await openShift({ date: today(), openingCents: 10_000, notes: "fundo" })).ok).toBe(true);
    const opened = await getCashRegister();
    expect(opened?.isOpen).toBe(true);
    expect(opened?.drawer.shift?.openedByName).toBe("Dona Maria");

    expect((await addSupply({ shiftId: opened!.drawer.shift!.id, amountCents: 2_000, reason: "Troco extra" })).ok).toBe(true);
    const expense = await accountId(db, tenantId, "5.06");
    expect((await addWithdrawal({ accountId: expense, description: "Gelo", amountCents: 1_500, date: today() })).ok).toBe(true);

    const { summary } = (await getCashRegister())!.drawer;
    expect(summary.ordersCount).toBe(2);
    expect(summary.ordersTotalCents).toBe(7_000);
    expect(summary.finalBalanceCents).toBe(10_000 + 7_000 + 2_000 - 1_500);
    expect(summary.cashInDrawerCents).toBe(10_000 + 3_000 + 2_000 - 1_500);
    expect(summary.outflowCents).toBe(1_500);
  });

  it("fechar grava quem fechou, vira turno do histórico e não reabre no mesmo dia", async () => {
    await openShift({ date: today(), openingCents: 5_000 });
    const shiftId = (await getCashRegister())!.drawer.shift!.id;
    expect((await closeShift({ date: today(), countedCents: 5_000, notes: null })).ok).toBe(true);

    const view = await getCashRegister();
    expect(view?.isOpen).toBe(false);
    expect(view?.history[0]).toMatchObject({ closedByName: "Dona Maria", openedByName: "Dona Maria", countedCents: 5_000 });

    expect(await openShift({ date: today(), openingCents: 1_000 })).toMatchObject({ ok: false });
    expect(await addSupply({ shiftId, amountCents: 100, reason: "Atrasado" })).toMatchObject({ ok: false });
  });
});

describe("caixa: isolamento e permissão", () => {
  it("outra loja não enxerga o turno, os pedidos nem lança suprimento no turno alheio", async () => {
    const { db } = await getTestDb();
    const product = await seedProduct(db, tenantId, "X-Burger");
    await seedOrder(db, tenantId, { items: [{ productId: product, quantity: 1, unitPriceCents: 3000 }], paymentMethod: "CASH" });
    await openShift({ date: today(), openingCents: 10_000 });
    const shiftId = (await getCashRegister())!.drawer.shift!.id;

    const other = await seedTenant(db);
    state.session = { userId: USER, tenantId: other, name: "Outro Dono", role: "OWNER" };

    const view = await getCashRegister();
    expect(view?.isOpen).toBe(false);
    expect(view?.drawer.summary.ordersCount).toBe(0);
    expect(await addSupply({ shiftId, amountCents: 500, reason: "Invasão" })).toMatchObject({ ok: false });

    state.session = { userId: USER, tenantId, name: "Dona Maria", role: "OWNER" };
    expect((await getCashRegister())?.drawer.suppliesCents).toBe(0);
  });

  it("operador de cozinha não acessa o caixa", async () => {
    state.session = { userId: USER, tenantId, name: "Cozinha", role: "KITCHEN" };
    expect(await getCashRegister()).toBeNull();
    expect(await openShift({ date: today(), openingCents: 0 })).toMatchObject({ ok: false });
  });
});
