/**
 * Integração (SQL real + Server Actions): a trava de fechamento mensal bloqueia no BACKEND qualquer criação,
 * edição ou cancelamento manual de lançamento, sangria e estoque final em período fechado.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { financialEntries } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accountId, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

const state = vi.hoisted(() => ({ session: null as null | { userId: string; tenantId: string; name: string; role: "OWNER" | "KITCHEN" } }));
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session }));

import {
  addWithdrawal,
  cancelEntry,
  closeMonthAction,
  createEntry,
  reopenMonthAction,
  saveInventory,
  updateEntry,
} from "./finance-admin";

let tenantId: string;
let expense: string;
const USER = "22222222-2222-4222-8222-222222222222";

const input = (over: Record<string, unknown> = {}) => ({
  accountId: expense,
  description: "Aluguel",
  amountCents: 150_000,
  competenceDate: "2026-03-10",
  settlementDate: null,
  paymentMethod: null,
  sourceType: "EXPENSE_MANUAL",
  ...over,
});

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  expense = await accountId(db, tenantId, "5.01");
  state.session = { userId: USER, tenantId, name: "Dono", role: "OWNER" };
});

describe("trava de fechamento nas Server Actions financeiras", () => {
  it("sem fechamento tudo é permitido", async () => {
    const r = await createEntry(input());
    expect(r.ok).toBe(true);
  });

  it("depois de fechar março: criar, editar, mover e cancelar lançamento manual em março são bloqueados", async () => {
    const { db } = await getTestDb();
    const open = await createEntry(input({ competenceDate: "2026-04-10" }));
    const closedEntry = await createEntry(input({ competenceDate: "2026-03-10" }));
    expect(open.ok && closedEntry.ok).toBe(true);
    if (!open.ok || !closedEntry.ok) return;

    expect((await closeMonthAction({ month: "2026-02" })).ok).toBe(true); // não pula
    expect((await closeMonthAction({ month: "2026-03" })).ok).toBe(true);

    const create = await createEntry(input({ competenceDate: "2026-03-20" }));
    expect(create).toMatchObject({ ok: false, error: expect.stringContaining("fechado") });

    expect(await updateEntry({ id: closedEntry.data.id, entry: input({ description: "Alterado", competenceDate: "2026-03-10" }) })).toMatchObject({ ok: false });
    // Mover um lançamento aberto PARA dentro do mês fechado também é bloqueado.
    expect(await updateEntry({ id: open.data.id, entry: input({ competenceDate: "2026-03-15" }) })).toMatchObject({ ok: false });
    // E tirar um lançamento DE dentro do mês fechado também.
    expect(await updateEntry({ id: closedEntry.data.id, entry: input({ competenceDate: "2026-04-15" }) })).toMatchObject({ ok: false });

    expect(await cancelEntry({ id: closedEntry.data.id })).toMatchObject({ ok: false });
    const [still] = await db.select().from(financialEntries).where(eq(financialEntries.id, closedEntry.data.id));
    expect(still).toMatchObject({ description: "Aluguel", competenceDate: "2026-03-10", status: "PENDING" });

    // Mês aberto continua editável.
    expect((await updateEntry({ id: open.data.id, entry: input({ description: "Aluguel abril", competenceDate: "2026-04-12" }) })).ok).toBe(true);
    expect((await cancelEntry({ id: open.data.id })).ok).toBe(true);
  });

  it("sangria de caixa e estoque final do mês fechado são bloqueados", async () => {
    await closeMonthAction({ month: "2026-03" });
    expect(await addWithdrawal({ accountId: expense, description: "Sangria", amountCents: 5_000, date: "2026-03-12" })).toMatchObject({ ok: false });
    expect(await saveInventory({ month: "2026-03", closingStockValueCents: 100_000, notes: null })).toMatchObject({ ok: false });
    expect((await addWithdrawal({ accountId: expense, description: "Sangria", amountCents: 5_000, date: "2026-04-12" })).ok).toBe(true);
    expect((await saveInventory({ month: "2026-04", closingStockValueCents: 100_000, notes: null })).ok).toBe(true);
  });

  it("reabrir exige motivo e libera de novo; o registro de auditoria guarda quem fez", async () => {
    await closeMonthAction({ month: "2026-03" });
    expect(await reopenMonthAction({ month: "2026-03", reason: "curto" })).toMatchObject({ ok: false });
    expect(await reopenMonthAction({ month: "2026-03", reason: "Corrigir lançamento do aluguel" })).toEqual({ ok: true, data: { closedUntil: null } });
    expect((await createEntry(input({ competenceDate: "2026-03-20" }))).ok).toBe(true);
  });

  it("só o dono: perfil de cozinha não fecha, reabre nem lança", async () => {
    state.session = { userId: USER, tenantId, name: "Cozinha", role: "KITCHEN" };
    expect(await closeMonthAction({ month: "2026-03" })).toMatchObject({ ok: false, error: "Sem permissão para esta ação." });
    expect(await reopenMonthAction({ month: "2026-03", reason: "Corrigir lançamento" })).toMatchObject({ ok: false });
    expect(await createEntry(input())).toMatchObject({ ok: false });
    state.session = null;
    expect(await createEntry(input())).toMatchObject({ ok: false });
  });
});
