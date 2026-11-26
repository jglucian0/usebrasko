import { EscPos, type Codepage } from "./escpos";
import { columnsFor, twoColumns, wrap } from "./escpos-ticket";
import { formatCents, formatPhone } from "./utils";

export type PreBillLine = { quantity: number; name: string; totalCents: number; addons: string[] };

export type PreBillData = {
  storeName: string;
  storePhone?: string | null;
  /** "12" ou "12 + 13" quando há mesas juntas. */
  tableLabel: string;
  waiterName: string | null;
  guests: number;
  openedAt: string;
  printedAt: string;
  lines: PreBillLine[];
  subtotalCents: number;
  serviceFeePct: number;
  serviceFeeCents: number;
  totalCents: number;
  paperWidth: 58 | 80;
  codepage: Codepage;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Pré-conta para o cliente conferir o consumo antes de pagar. NÃO é documento fiscal nem fecha a conta: o pagamento e a
 * taxa de serviço são decididos no caixa. A taxa aparece como "opcional" porque o cliente pode recusá-la.
 */
export function buildPreBillEscPos(d: PreBillData): Uint8Array {
  const cols = columnsFor(d.paperWidth);
  const p = new EscPos(d.codepage);
  const rule = "-".repeat(cols);

  p.align("center").bold(true).size(1, 2);
  for (const l of wrap(d.storeName.toUpperCase(), cols)) p.line(l);
  p.size(1, 1).bold(false);
  if (d.storePhone) p.line(`Tel: ${formatPhone(d.storePhone.replace(/^55/, ""))}`);
  p.feed(1).bold(true).line("CONFERENCIA DE CONTA").bold(false);
  p.size(2, 2).invert(true).bold(true);
  for (const l of wrap(`MESA ${d.tableLabel}`, Math.floor(cols / 2) - 1)) p.line(` ${l} `);
  p.size(1, 1).invert(false).bold(false);
  p.align("left").line(rule);

  if (d.waiterName) p.line(`Garçom: ${d.waiterName}`);
  p.line(`Pessoas: ${d.guests}`);
  p.line(`Abertura: ${when(d.openedAt)}`);
  p.line(`Impresso: ${when(d.printedAt)}`);
  p.line(rule);

  for (const item of d.lines) {
    for (const l of twoColumns(`${item.quantity}x ${item.name}`, formatCents(item.totalCents), cols)) p.line(l);
    for (const addon of item.addons) for (const l of wrap(`+ ${addon}`, cols - 2)) p.line(`  ${l}`);
  }
  p.line(rule);

  for (const l of twoColumns("Consumo", formatCents(d.subtotalCents), cols)) p.line(l);
  if (d.serviceFeePct > 0 && d.serviceFeeCents > 0) {
    for (const l of twoColumns(`Serviço (${d.serviceFeePct}%) - opcional`, formatCents(d.serviceFeeCents), cols)) p.line(l);
  }
  p.bold(true);
  for (const l of twoColumns("TOTAL", formatCents(d.totalCents), cols)) p.line(l);
  p.bold(false).feed(1);

  p.align("center").invert(true).bold(true);
  for (const l of wrap("NÃO É DOCUMENTO FISCAL - CONFERENCIA", cols - 2)) p.line(` ${l} `);
  p.invert(false).bold(false).feed(1).line("Pagamento no caixa. Obrigado!");
  return p.cut().bytes();
}
