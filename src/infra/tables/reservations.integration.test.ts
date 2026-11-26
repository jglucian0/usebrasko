/** Reservas com SQL real (PGlite): conflito de horário, mesa "reservada" na grade e "cliente chegou" abrindo a conta. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { closeReservation, createReservation, loadUpcomingReservations, seatReservation } from "./reservations";
import { loadTablesBoard, saveTable } from "./tables";

let tenantId: string;
let tableId: string;

const inMinutes = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const book = (min: number, over: Partial<Parameters<typeof createReservation>[1]> = {}) =>
  createReservation(tenantId, { tableId, customerName: "Maria", phone: null, guests: 4, reservedFor: inMinutes(min), notes: null, ...over });

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  const t = await saveTable(tenantId, { label: "1", seats: 4, area: null });
  if (!t.ok) throw new Error(t.error);
  tableId = t.id;
});

describe("reservas de mesa", () => {
  it("duas reservas a menos de 2 h na mesma mesa não passam", async () => {
    expect((await book(180)).ok).toBe(true);
    expect(await book(240)).toMatchObject({ ok: false });
    expect((await book(320)).ok).toBe(true);
  });

  it("recusa horário passado e mesa de outra loja", async () => {
    expect(await book(-120)).toEqual({ ok: false, error: "Esse horário já passou." });
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    expect(await createReservation(other, { tableId, customerName: "Joao", phone: null, guests: 2, reservedFor: inMinutes(60), notes: null })).toEqual({ ok: false, error: "Mesa não encontrada." });
  });

  it("a mesa fica reservada perto do horário e livre quando a reserva é cancelada", async () => {
    const r = await book(30);
    if (!r.ok) throw new Error(r.error);
    expect((await loadTablesBoard(tenantId)).find((t) => t.id === tableId)).toMatchObject({ state: "RESERVED", reservationName: "Maria" });
    expect(await closeReservation(tenantId, r.id, "CANCELED")).toBe(true);
    expect(await closeReservation(tenantId, r.id, "CANCELED")).toBe(false);
    expect((await loadTablesBoard(tenantId)).find((t) => t.id === tableId)?.state).toBe("FREE");
  });

  it("reserva distante não segura a mesa ainda", async () => {
    await book(60 * 24);
    expect((await loadTablesBoard(tenantId)).find((t) => t.id === tableId)?.state).toBe("FREE");
    expect(await loadUpcomingReservations(tenantId)).toHaveLength(1);
  });

  it("'cliente chegou' abre a conta com as pessoas da reserva, uma única vez", async () => {
    const r = await book(10, { guests: 6 });
    if (!r.ok) throw new Error(r.error);
    const seated = await seatReservation(tenantId, r.id);
    expect(seated.ok).toBe(true);
    const board = (await loadTablesBoard(tenantId)).find((t) => t.id === tableId);
    expect(board).toMatchObject({ state: "OCCUPIED", session: { guests: 6 } });
    expect(await seatReservation(tenantId, r.id)).toEqual({ ok: false, error: "Reserva não encontrada ou já atendida." });
    expect(await loadUpcomingReservations(tenantId)).toHaveLength(0);
  });
});
