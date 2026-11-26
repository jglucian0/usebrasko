/**
 * "Cliente do salão": pedido de mesa não tem cliente logado, mas `orders.customer_id` é obrigatório. Cada loja
 * tem UM cliente técnico, bloqueado e sem senha, identificado por este telefone sentinela (11 zeros: nunca é
 * um número real). Ele NUNCA recebe WhatsApp, milhas, campanha nem aparece na lista de clientes.
 */
export const SALON_CUSTOMER_PHONE = "00000000000";
export const SALON_CUSTOMER_NAME = "Cliente do salão";

export const isSalonCustomerPhone = (phone: string): boolean => phone === SALON_CUSTOMER_PHONE;

/** Prefixo das observações do pedido de mesa (a cozinha e o Saipos leem a mesa por aqui). */
export function tableNote(label: string, extra?: string | null): string {
  return [`[Mesa ${label}]`, extra?.trim()].filter(Boolean).join(" ");
}

/** Ordem "natural" das mesas: 2 antes de 10; texto depois dos números. */
export function compareTableLabels(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
}
