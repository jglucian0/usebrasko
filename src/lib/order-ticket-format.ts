import type { DeliveryType, PaymentMethod } from "@/core/schemas/common";

/** Rótulos genéricos de faixa de frete que nunca devem aparecer no lugar do bairro real. */
const GENERIC_ZONE = /^\s*demais\s+bairros/i;

type TicketAddress = { neighborhood: string; district?: string | null };

/**
 * Bairro para a comanda: o real (`district`, geocodificado) quando existe; `neighborhood` guarda o nome da zona
 * de frete e só serve se não for o fallback "Demais bairros de Maringá". Sem bairro confiável, retorna null.
 */
export function ticketNeighborhood(address: TicketAddress): string | null {
  const district = address.district?.trim();
  if (district && !GENERIC_ZONE.test(district)) return district;
  const zone = address.neighborhood?.trim();
  if (zone && !GENERIC_ZONE.test(zone)) return zone;
  return null;
}

const ONSITE_CARD = /^Pagamento:\s*cartão de (CRÉDITO|DÉBITO) na máquina\.?\s*$/i;
const ITEM_NOTE = /^(\d+)x (.+?):\s+(.+)$/;

export type ParsedTicketNotes = {
  /** Observação do cliente (preparo/entrega), sem texto de pagamento e sem notas já atribuídas a itens. */
  obs: string | null;
  /** Observações por item, indexadas pela posição do item. */
  itemNotes: Map<number, string[]>;
  /** Modalidade do cartão na entrega, quando registrada nas notas pelo checkout. */
  onsiteCard: "CREDIT" | "DEBIT" | null;
};

/**
 * As notas do pedido misturam texto livre do cliente com linhas injetadas pelo checkout
 * ("Pagamento: cartão de DÉBITO na máquina.", "2x X-Burger: sem cebola"). Aqui elas são separadas.
 */
export function parseTicketNotes(
  notes: string | null | undefined,
  items: { name: string; quantity: number }[],
): ParsedTicketNotes {
  const itemNotes = new Map<number, string[]>();
  const rest: string[] = [];
  let onsiteCard: ParsedTicketNotes["onsiteCard"] = null;

  for (const raw of (notes ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;

    const card = ONSITE_CARD.exec(line);
    if (card) {
      onsiteCard = card[1].toUpperCase() === "DÉBITO" ? "DEBIT" : "CREDIT";
      continue;
    }

    const match = ITEM_NOTE.exec(line);
    if (match) {
      const index = items.findIndex((it) => it.quantity === Number(match[1]) && it.name === match[2]);
      if (index >= 0) {
        itemNotes.set(index, [...(itemNotes.get(index) ?? []), match[3]]);
        continue;
      }
    }
    rest.push(line);
  }

  return { obs: rest.length ? rest.join("\n") : null, itemNotes, onsiteCard };
}

/** Tira o "[Mesa 12]" do começo das observações: a comanda já mostra a mesa no cabeçalho. */
export function stripTableTag(notes: string | null | undefined): string | null {
  const text = (notes ?? "").replace(/^\s*\[Mesa [^\]]*\]\s*/i, "").trim();
  return text || null;
}

export function ticketPaymentLabel(
  method: PaymentMethod,
  deliveryType: DeliveryType,
  onsiteCard: ParsedTicketNotes["onsiteCard"],
): string {
  // Salão: a conta fica aberta e o meio de pagamento só é escolhido no fechamento.
  if (deliveryType === "DINE_IN") return "Conta da mesa (paga no fechamento)";
  const where = deliveryType === "DELIVERY" ? "na entrega" : "na retirada";
  switch (method) {
    case "PIX":
      return "PIX Online";
    case "CREDIT_CARD":
      return "Cartão de Crédito (online)";
    case "CASH":
      return "Dinheiro";
    case "CARD_ON_DELIVERY":
      return onsiteCard === "DEBIT"
        ? `Cartão de Débito ${where}`
        : onsiteCard === "CREDIT"
          ? `Cartão de Crédito ${where}`
          : `Cartão ${where}`;
  }
}

/** Sufixo da caixa de cobrança: o que o entregador deve passar/receber. */
export function chargeMethodLabel(method: PaymentMethod, onsiteCard: ParsedTicketNotes["onsiteCard"]): string {
  if (method === "CASH") return "DINHEIRO";
  return onsiteCard === "DEBIT" ? "DÉBITO" : onsiteCard === "CREDIT" ? "CRÉDITO" : "CARTÃO";
}

/** "HH:mm" (America/Sao_Paulo) do horário de entrada + tempo médio da loja. */
export function ticketForecast(createdAtIso: string, etaMinutes: number): string {
  return new Date(new Date(createdAtIso).getTime() + etaMinutes * 60_000).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

export function formatCep(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : null;
}

/** PIX e cartão de crédito são cobrados online (Asaas): a cozinha/entregador não cobra nada. */
export function isPaidOnline(method: PaymentMethod): boolean {
  return method === "PIX" || method === "CREDIT_CARD";
}
