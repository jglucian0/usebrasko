import { describe, expect, it } from "vitest";
import { calculateBill, checkPayments, serviceFeeFor, splitEvenly } from "./bill";
import {
  deriveTableState,
  formatDuration,
  isOverTime,
  occupiedMinutes,
  RESERVATION_GRACE_MS,
  RESERVATION_LEAD_MS,
} from "./table-status";
import { getNextStatus, getProgressSteps, statusLabelFor } from "../orders/state-machine";
import { DEFAULT_DINE_IN_SETTINGS, resolveDineInSettings } from "../store/dine-in-settings";

const NOW = new Date("2026-11-26T20:00:00Z").getTime();

describe("deriveTableState", () => {
  it("ocupada tem prioridade sobre tudo", () => {
    expect(deriveTableState({ hasOpenSession: true, needsCleaning: true }, NOW)).toBe("OCCUPIED");
  });
  it("conta fechada sem liberar fica a limpar", () => {
    expect(deriveTableState({ hasOpenSession: false, needsCleaning: true }, NOW)).toBe("NEEDS_CLEANING");
  });
  it("reserva próxima segura a mesa; muito longe ou muito atrasada não", () => {
    const at = (offset: number) => new Date(NOW + offset).toISOString();
    const base = { hasOpenSession: false, needsCleaning: false };
    expect(deriveTableState({ ...base, nextReservationAt: at(RESERVATION_LEAD_MS - 1) }, NOW)).toBe("RESERVED");
    expect(deriveTableState({ ...base, nextReservationAt: at(RESERVATION_LEAD_MS + 60_000) }, NOW)).toBe("FREE");
    expect(deriveTableState({ ...base, nextReservationAt: at(-RESERVATION_GRACE_MS + 1) }, NOW)).toBe("RESERVED");
    expect(deriveTableState({ ...base, nextReservationAt: at(-RESERVATION_GRACE_MS - 60_000) }, NOW)).toBe("FREE");
  });
  it("sem nada é livre", () => {
    expect(deriveTableState({ hasOpenSession: false, needsCleaning: false }, NOW)).toBe("FREE");
  });
});

describe("tempo de mesa", () => {
  it("calcula minutos e alerta", () => {
    const opened = new Date(NOW - 95 * 60_000).toISOString();
    expect(occupiedMinutes(opened, NOW)).toBe(95);
    expect(isOverTime(opened, 90, NOW)).toBe(true);
    expect(isOverTime(opened, 120, NOW)).toBe(false);
    expect(occupiedMinutes(null, NOW)).toBe(0);
    expect(occupiedMinutes("lixo", NOW)).toBe(0);
  });
  it("formata a duração", () => {
    expect(formatDuration(0)).toBe("agora");
    expect(formatDuration(40)).toBe("40min");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(85)).toBe("1h 25min");
  });
});

describe("conta da mesa", () => {
  it("ignora cancelados e soma a taxa de serviço", () => {
    const bill = calculateBill(
      [
        { status: "DELIVERED", totalCents: 5000 },
        { status: "PREPARING", totalCents: 3590 },
        { status: "CANCELED", totalCents: 9999 },
      ],
      { serviceFeePct: 10, applyServiceFee: true },
    );
    expect(bill).toEqual({ subtotalCents: 8590, serviceFeeCents: 859, totalCents: 9449, ordersCount: 2 });
  });
  it("sem taxa quando o cliente recusa", () => {
    const bill = calculateBill([{ status: "RECEIVED", totalCents: 1000 }], { serviceFeePct: 10, applyServiceFee: false });
    expect(bill.serviceFeeCents).toBe(0);
    expect(bill.totalCents).toBe(1000);
  });
  it("arredonda a taxa ao centavo e trata zero/negativo", () => {
    expect(serviceFeeFor(3333, 10)).toBe(333);
    expect(serviceFeeFor(3335, 10)).toBe(334);
    expect(serviceFeeFor(0, 10)).toBe(0);
    expect(serviceFeeFor(1000, 0)).toBe(0);
  });
  it("divide sem perder centavo", () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(1000, 3).reduce((a, b) => a + b, 0)).toBe(1000);
    expect(splitEvenly(500, 0)).toEqual([500]);
  });
  it("confere pagamentos: falta, exato, troco em dinheiro e excesso inválido", () => {
    expect(checkPayments(1000, [{ method: "PIX", amountCents: 900 }])).toMatchObject({ ok: false, missingCents: 100 });
    expect(checkPayments(1000, [{ method: "PIX", amountCents: 1000 }])).toEqual({ ok: true, paidCents: 1000, changeCents: 0 });
    expect(checkPayments(1000, [{ method: "CASH", amountCents: 1500 }])).toEqual({ ok: true, paidCents: 1500, changeCents: 500 });
    expect(checkPayments(1000, [{ method: "PIX", amountCents: 1500 }])).toMatchObject({ ok: false });
  });
});

describe("pedido de salão (DINE_IN)", () => {
  it("segue RECEIVED → PREPARING → pronto p/ servir → servido, sem rota de entrega", () => {
    expect(getProgressSteps("DINE_IN")).toEqual(["RECEIVED", "PREPARING", "READY_FOR_PICKUP", "DELIVERED"]);
    expect(getNextStatus("PREPARING", "DINE_IN")).toBe("READY_FOR_PICKUP");
    expect(getNextStatus("READY_FOR_PICKUP", "DINE_IN")).toBe("DELIVERED");
  });
  it("usa rótulos de salão", () => {
    expect(statusLabelFor("READY_FOR_PICKUP", "DINE_IN")).toBe("Pronto p/ servir");
    expect(statusLabelFor("DELIVERED", "DINE_IN")).toBe("Servido");
    expect(statusLabelFor("READY_FOR_PICKUP", "PICKUP")).toBe("Pronto para retirada");
  });
});

describe("resolveDineInSettings", () => {
  it("vem desligado por padrão e completa o parcial", () => {
    expect(resolveDineInSettings(null)).toEqual(DEFAULT_DINE_IN_SETTINGS);
    expect(resolveDineInSettings({ enabled: true, serviceFeePct: 12 })).toMatchObject({ enabled: true, serviceFeePct: 12, qrOrdering: true, qrOpensTable: true });
  });
  it("valor inválido volta ao padrão", () => {
    expect(resolveDineInSettings({ serviceFeePct: 99 })).toEqual(DEFAULT_DINE_IN_SETTINGS);
  });
});

describe("tipo de pedido remoto", () => {
  it("o checkout do site e o WhatsApp não aceitam DINE_IN (não dá para forjar o tipo e escapar do frete)", async () => {
    const { remoteDeliveryTypeSchema, deliveryTypeSchema } = await import("../schemas/common");
    expect(remoteDeliveryTypeSchema.safeParse("DINE_IN").success).toBe(false);
    expect(remoteDeliveryTypeSchema.safeParse("DELIVERY").success).toBe(true);
    expect(deliveryTypeSchema.safeParse("DINE_IN").success).toBe(true);
  });
});

describe("conta dividida por itens", () => {
  it("cada um paga o que consumiu, item compartilhado divide e a taxa fecha sem perder centavo", async () => {
    const { splitByItems } = await import("./bill");
    const r = splitByItems(
      [
        { id: "1", totalCents: 5000, persons: [0] },
        { id: "2", totalCents: 3000, persons: [1] },
        { id: "3", totalCents: 1001, persons: [0, 1] }, // porção dividida
      ],
      2,
      { serviceFeePct: 10, applyServiceFee: true },
    );
    expect(r.shares.map((s) => s.itemsCents)).toEqual([5501, 3500]);
    expect(r.unassignedCents).toBe(0);
    const total = r.shares.reduce((a, s) => a + s.totalCents, 0);
    expect(total).toBe(9001 + 900); // subtotal + taxa de 10% (900,1 arredonda para 900)
  });
  it("item sem dono não entra e fica separado; sem taxa quando recusada", async () => {
    const { splitByItems } = await import("./bill");
    const r = splitByItems([{ id: "1", totalCents: 2000, persons: [] }, { id: "2", totalCents: 1000, persons: [0] }], 2, { serviceFeePct: 10, applyServiceFee: false });
    expect(r.unassignedCents).toBe(2000);
    expect(r.shares).toEqual([
      { itemsCents: 1000, serviceFeeCents: 0, totalCents: 1000 },
      { itemsCents: 0, serviceFeeCents: 0, totalCents: 0 },
    ]);
  });
});

describe("impressão da pré-conta (autoPrintPreBill)", () => {
  it("vem DESLIGADA por padrão (a maioria das lojas só tem a impressora da cozinha) e respeita o que o dono ligou", () => {
    expect(DEFAULT_DINE_IN_SETTINGS.autoPrintPreBill).toBe(false);
    expect(resolveDineInSettings(null).autoPrintPreBill).toBe(false);
    expect(resolveDineInSettings({ autoPrintPreBill: true }).autoPrintPreBill).toBe(true);
  });
  it("valor inválido volta ao padrão desligado", () => {
    expect(resolveDineInSettings({ autoPrintPreBill: "sim" }).autoPrintPreBill).toBe(false);
  });
});
