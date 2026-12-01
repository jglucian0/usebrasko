import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/storefront", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("./cart-provider", () => ({ useCart: () => ({ addLine: () => undefined, openCart: () => undefined }) }));

import type { CustomerOrderView } from "@/actions/storefront";

import { OrdersView } from "./orders-view";

const STORE_COLOR = "#2F6B3A";

const active: CustomerOrderView = {
  id: "11111111-1111-4111-8111-111111111111",
  orderNumber: 42,
  status: "PREPARING",
  deliveryType: "DELIVERY",
  paymentMethod: "PIX",
  subtotalCents: 3000,
  deliveryFeeCents: 500,
  totalCents: 3500,
  cancelReason: null,
  createdAt: new Date().toISOString(),
  items: [{ productId: null, name: "Café coado", quantity: 1, unitPriceCents: 3000, totalItemCents: 3000, addons: [] }],
  address: null,
};

const past: CustomerOrderView = {
  ...active,
  id: "22222222-2222-4222-8222-222222222222",
  orderNumber: 7,
  status: "DELIVERED",
  items: [{ productId: null, name: "Bolo de fubá", quantity: 2, unitPriceCents: 1500, totalItemCents: 3000, addons: [] }],
};

const miles = { enabled: true, available: 120, milesPerReal: 1, nextTarget: null, cashbackCents: 1250 };

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(
    createElement(OrdersView, {
      tenantId: "t1",
      customerName: "Ana",
      customerPhone: "44999990000",
      orders: [],
      categories: [],
      zones: [],
      whatsapp: "5544999990000",
      ...props,
    } as never),
  );
}

describe("área do cliente: tema STANDARD sem marketing (ex.: Armazém Dona Luiza)", () => {
  const html = render({
    portal: { theme: "STANDARD", enableStampsCollection: false },
    marketingEnabled: false,
    primaryColor: STORE_COLOR,
    miles,
    orders: [active],
  });

  it("não tem avião, carimbos nem milhas", () => {
    expect(html).not.toContain("lucide-plane");
    expect(html).not.toContain("Carimbos");
    expect(html).not.toContain("Passaporte Milhas");
    expect(html).not.toContain("Últimos Embarques");
    expect(html).not.toContain("embarque");
    expect(html).not.toContain("Escolher meu destino");
  });

  it("mostra sacola no banner, mantém a timeline e o WhatsApp", () => {
    expect(html).toContain("lucide-shopping-bag");
    expect(html).toContain("Pedido Recebido");
    expect(html).toContain("Aguardando Entrega");
    expect(html).toContain("Falar no WhatsApp sobre este pedido");
  });

  it("mostra Últimos Pedidos com o botão na cor da loja", () => {
    expect(html).toContain("Últimos Pedidos");
    expect(html).toContain("Você ainda não tem pedidos anteriores");
    const explore = html.match(/<a[^>]*>Explorar cardápio<\/a>/)?.[0] ?? "";
    expect(explore.toLowerCase()).toContain(`background-color:${STORE_COLOR.toLowerCase()}`);
  });

  it("não renderiza nenhum card de fidelidade", () => {
    expect(html).not.toContain("em cashback");
    expect(html).not.toContain("pontos");
  });

  it("com pedido anterior lista o histórico com Pedir novamente", () => {
    const withHistory = render({ portal: { theme: "STANDARD", enableStampsCollection: false }, primaryColor: STORE_COLOR, orders: [past] });
    expect(withHistory).toContain("Pedir novamente");
    expect(withHistory).toContain("2x Bolo de fubá");
    expect(withHistory).not.toContain("Você ainda não tem pedidos anteriores");
  });

  it("os links de ação usam a cor da loja", () => {
    expect(html).toContain(`color:${STORE_COLOR}`);
  });
});

describe("área do cliente: tema STANDARD com marketing ligado", () => {
  const loyalty = { name: "Clube Armazém", unitLabel: "pontos", mode: "CASHBACK", icon: "coins" };

  it("mostra o card com o nome do programa e o cashback, nunca Passaporte Milhas", () => {
    const html = render({ portal: { theme: "STANDARD", enableStampsCollection: false }, marketingEnabled: true, primaryColor: STORE_COLOR, miles, loyalty });
    expect(html).toContain("Clube Armazém");
    expect(html).toMatch(/R\$\s?12,50 em cashback/);
    expect(html).toContain("lucide-coins");
    expect(html).not.toContain("Passaporte Milhas");
    expect(html).not.toContain("lucide-plane");
  });

  it("mecânica de pontos mostra saldo e unidade", () => {
    const html = render({
      portal: { theme: "STANDARD", enableStampsCollection: false },
      marketingEnabled: true,
      primaryColor: STORE_COLOR,
      miles,
      loyalty: { name: "Pontos", unitLabel: "pontos", mode: "POINTS", icon: "star" },
    });
    expect(html).toContain("120 pontos");
    expect(html).not.toContain("em cashback");
  });
});

describe("área do cliente: PASSPORT_TRAVEL com carimbos (Passaporte Burguer)", () => {
  const html = render({ portal: { theme: "PASSPORT_TRAVEL", enableStampsCollection: true }, miles: { ...miles, cashbackCents: 0 }, orders: [active] });

  it("preserva avião, carimbos, Passaporte Milhas e Últimos Embarques", () => {
    expect(html).toContain("lucide-plane");
    expect(html).toContain("Seus Carimbos (0/8)");
    expect(html).toContain("St. Louis");
    expect(html).toContain("Passaporte Milhas");
    expect(html).toContain("Últimos Embarques");
    expect(html).toContain("Seu primeiro embarque ainda não aconteceu.");
    expect(html).toContain("Escolher meu destino");
  });

  it("não mostra os textos do tema padrão", () => {
    expect(html).not.toContain("Últimos Pedidos");
    expect(html).not.toContain("Explorar cardápio");
  });

  it("sem props de tema o comportamento antigo (viagem) continua", () => {
    const legacy = render({ miles });
    expect(legacy).toContain("Seus Carimbos (0/8)");
    expect(legacy).toContain("Passaporte Milhas");
  });

  it("tema de viagem com carimbos desligados esconde só o grid de carimbos", () => {
    const noStamps = render({ portal: { theme: "PASSPORT_TRAVEL", enableStampsCollection: false }, miles });
    expect(noStamps).not.toContain("Seus Carimbos");
    expect(noStamps).toContain("Passaporte Milhas");
  });
});
