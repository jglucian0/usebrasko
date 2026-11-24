export type CourierPayment = {
  paidOnline: boolean;
  label: string;
  collectCents: number;
  collectMethod: string | null;
  changeForCents: number | null;
  changeBackCents: number | null;
};

export type PaymentSummary =
  | { kind: "paid"; title: string; detail: string | null; short: string }
  | { kind: "collect"; cents: number; method: string; detail: string | null; short: string; cash: boolean };

const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;

function methodText(method: string | null): string {
  if (method === "DINHEIRO") return "Dinheiro";
  if (method === "DÉBITO") return "Débito na máquina";
  if (method === "CRÉDITO") return "Crédito na máquina";
  return "Cartão na máquina";
}

/** O que o entregador lê sobre o pagamento: pago online (não cobrar) ou quanto cobrar, como e o troco. */
export function summarizePayment(p: CourierPayment): PaymentSummary {
  if (p.paidOnline) return { kind: "paid", title: "Pago online • Não cobrar", detail: null, short: "Pago online" };
  const cash = p.collectMethod === "DINHEIRO";
  const method = methodText(p.collectMethod);
  let detail: string | null = null;
  if (cash) {
    if (p.changeForCents) detail = `Troco para ${brl(p.changeForCents)}${p.changeBackCents ? ` • levar ${brl(p.changeBackCents)}` : ""}`;
    else detail = "Sem troco";
  }
  return { kind: "collect", cents: p.collectCents, method, detail, short: `Cobrar ${brl(p.collectCents)} • ${method}`, cash };
}
