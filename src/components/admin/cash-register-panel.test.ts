import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CashRegisterView } from "@/actions/finance-admin";
import { summarizeRegister } from "@/core/finance/cash-register";

vi.mock("@/actions/finance-admin", () => ({}));

import { CashButton } from "./cash-register-dialog";
import { CashRegisterPanel, type CashPanelActions } from "./cash-register-panel";

const actions: CashPanelActions = {
  busy: false,
  onRefresh: () => {},
  onOpen: () => {},
  onSupply: () => {},
  onWithdraw: () => {},
  onClose: () => {},
  onPrint: () => {},
};

const NOW = new Date("2026-05-10T18:00:00Z").getTime();

function view(open: boolean): CashRegisterView {
  const summary = summarizeRegister({
    openingCents: 10_000,
    suppliesCents: 2_000,
    withdrawalsCents: 1_500,
    sales: [
      { method: "CASH", count: 1, totalCents: 3_000 },
      { method: "PIX", count: 1, totalCents: 4_000 },
    ],
  });
  return {
    isOpen: open,
    operatorName: "Dona Maria",
    expenseAccounts: [{ id: "a1", code: "5.06", name: "Manutenção" }],
    defaultAccountId: "a1",
    history: [],
    drawer: {
      date: "2026-05-10",
      shift: open
        ? {
            id: "s1",
            openingCents: 10_000,
            countedCents: null,
            notes: null,
            closed: false,
            openedAt: new Date(NOW - 8_100_000).toISOString(),
            closedAt: null,
            openedByName: "Dona Maria",
            closedByName: null,
          }
        : null,
      cashSalesCents: 3_000,
      withdrawals: [{ id: "w1", description: "Gelo", amountCents: 1_500, accountCode: "5.06", accountName: "Manutenção" }],
      withdrawalsCents: 1_500,
      supplies: [],
      suppliesCents: 2_000,
      summary,
      reconciliation: null,
    },
  };
}

const render = (open: boolean) =>
  renderToStaticMarkup(createElement(CashRegisterPanel, { view: view(open), storeName: "Loja Teste", now: NOW, actions }));

describe("botão Caixa da barra de Pedidos", () => {
  it("fechado: neutro; aberto: ponto verde", () => {
    const closed = renderToStaticMarkup(createElement(CashButton, { open: false, onClick: () => {} }));
    const open = renderToStaticMarkup(createElement(CashButton, { open: true, onClick: () => {} }));
    expect(closed).toContain("Caixa");
    expect(closed).toContain("border-zinc-200");
    expect(closed).not.toContain("#10B981");
    expect(open).toContain("bg-[#10B981]");
    expect(open).toContain("border-emerald-200");
  });
});

describe("modal do Caixa: estados", () => {
  it("fechado: pede o saldo inicial e mostra o operador", () => {
    const html = render(false);
    expect(html).toContain("Abrir Caixa");
    expect(html).toContain("Dona Maria");
    expect(html).toContain("Saldo inicial");
    expect(html).not.toContain("Fechar caixa");
  });

  it("aberto: resumo, duração, comprovante e ações do turno", () => {
    const html = render(true);
    expect(html).toContain("Caixa aberto");
    expect(html).toContain("2h 15min");
    expect(html).toContain("Caixa em funcionamento");
    expect(html).toContain("(+) SALDO INICIAL");
    expect(html).toContain("TOTAL ENTRADAS");
    expect(html).toContain("(=) SALDO FINAL");
    expect(html).toContain("Somente dinheiro em gaveta");
    expect(html).toContain("+ Adicionar entrada");
    expect(html).toContain("Adicionar saída");
    expect(html).toContain("Fechar caixa");
    expect(html).not.toContain("Abrir Caixa");
  });
});
