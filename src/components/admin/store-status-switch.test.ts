// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/admin", () => ({ setStoreOpenOverride: vi.fn() }));

import { IDLE_TIMEOUT_MS, resetAdminPollingState } from "./admin-polling";
import { StoreStatusSwitch } from "./store-status-switch";

const fetchMock = vi.fn();
const NOW = new Date("2026-11-30T11:30:00Z"); // 08:30 em Brasília, antes de abrir
const MIN = 60_000;

const reply = (body: Record<string, unknown>) => ({
  ok: true,
  json: async () => ({ isOpen: false, reason: "OUTSIDE_HOURS", hasOverride: false, nextChangeAt: null, ...body }),
});

/** Servidor de mentira que segue o relógio: fechado até `opensAt`, depois aberto (como o horário real faria). */
function scheduleServer(opensAt: number, closesAt: number | null = null) {
  fetchMock.mockImplementation(async () => {
    const now = Date.now();
    const open = now >= opensAt && (closesAt === null || now < closesAt);
    const next = now < opensAt ? opensAt : open && closesAt !== null ? closesAt : null;
    return reply({ isOpen: open, reason: open ? "OPEN" : "OUTSIDE_HOURS", nextChangeAt: next === null ? null : new Date(next).toISOString() });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetAdminPollingState(NOW.getTime());
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("abertura e fechamento automáticos no painel", () => {
  it("fechada e com o operador parado: o painel para de consultar e AINDA ASSIM vira Aberta na hora certa", async () => {
    scheduleServer(NOW.getTime() + 40 * MIN); // abre às 09:10
    render(createElement(StoreStatusSwitch));
    await advance(100);
    expect(screen.getByText("Loja Fechada")).toBeTruthy();
    expect(screen.getByText("Automático")).toBeTruthy();

    // Passam os 15 min de inatividade: a consulta periódica dorme (o banco descansa).
    await advance(IDLE_TIMEOUT_MS + 2 * MIN);
    const asleepAt = fetchMock.mock.calls.length;
    await advance(15 * MIN); // chega perto das 09:10
    expect(fetchMock.mock.calls.length).toBe(asleepAt); // nenhuma consulta enquanto ocioso e fechado
    expect(screen.getByText("Loja Fechada")).toBeTruthy();

    await advance(10 * MIN); // passou das 09:10: a consulta AGENDADA para a abertura rodou
    expect(screen.getByText("Loja Aberta")).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(asleepAt);
  });

  it("vira exatamente na hora: antes ainda está fechada, logo depois já está aberta", async () => {
    scheduleServer(NOW.getTime() + 5 * MIN);
    render(createElement(StoreStatusSwitch));
    await advance(100);
    await advance(4 * MIN + 50_000); // 4 min 50 s depois
    expect(screen.getByText("Loja Fechada")).toBeTruthy();
    await advance(15_000); // passou das 5 min (com a folga de 2 s)
    expect(screen.getByText("Loja Aberta")).toBeTruthy();
  });

  it("com a loja aberta, o fechamento no horário também acontece sozinho", async () => {
    scheduleServer(NOW.getTime() - MIN, NOW.getTime() + 10 * MIN);
    render(createElement(StoreStatusSwitch));
    await advance(100);
    expect(screen.getByText("Loja Aberta")).toBeTruthy();
    await advance(10 * MIN + 5_000);
    expect(screen.getByText("Loja Fechada")).toBeTruthy();
  });

  it("modo manual (override): nenhuma virada é agendada e o painel dorme depois de ocioso", async () => {
    fetchMock.mockImplementation(async () => reply({ isOpen: false, reason: "MANUALLY_CLOSED", hasOverride: true, nextChangeAt: null }));
    render(createElement(StoreStatusSwitch));
    await advance(100);
    expect(screen.getByText("Manual")).toBeTruthy();
    await advance(IDLE_TIMEOUT_MS + 2 * MIN);
    const calls = fetchMock.mock.calls.length;
    await advance(5 * 3_600_000);
    expect(fetchMock.mock.calls.length).toBe(calls); // nada agendado, nada consultado
    expect(screen.getByText("Loja Fechada")).toBeTruthy();
  });
});
