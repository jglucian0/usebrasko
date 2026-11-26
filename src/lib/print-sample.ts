import type { AdminOrderView } from "@/infra/db/admin-orders";

/** Pedido fictício para o "Imprimir teste": confere papel, corte e acentos sem criar nada no banco. */
export function sampleOrderForPrint(now: Date = new Date()): AdminOrderView {
  const iso = now.toISOString();
  return {
    id: "00000000-0000-0000-0000-000000000000",
    orderNumber: 0,
    status: "RECEIVED",
    deliveryType: "DELIVERY",
    paymentMethod: "PIX",
    changeForCents: null,
    subtotalCents: 6400,
    discountCents: 0,
    deliveryFeeCents: 600,
    totalCents: 7000,
    notes: "TESTE DE IMPRESSÃO: nada foi criado no sistema.",
    documentNumber: null,
    cancelReason: null,
    financialAlertType: null,
    saiposCancelStatus: "NOT_APPLICABLE",
    saiposSyncStatus: "SYNCED",
    courierId: null,
    courierName: null,
    tableLabel: null,
    waiterName: null,
    deliveryIssue: null,
    printedAt: null,
    reconciledAt: null,
    reconciledBy: null,
    addressSnapshot: null,
    latitude: null,
    longitude: null,
    customerName: "Cliente de Teste",
    customerPhone: "44999999999",
    customerOrderNumber: 1,
    createdAt: iso,
    updatedAt: iso,
    items: [
      { productId: null, name: "Hambúrguer de Teste", quantity: 2, totalItemCents: 5400, addons: [{ name: "Bacon extra", price_cents: 300, quantity: 1, addon_id: "x" }] },
      { productId: null, name: "Refrigerante Lata", quantity: 1, totalItemCents: 1000, addons: [] },
    ],
  };
}
