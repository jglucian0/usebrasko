/**
 * Regras puras que transformam fatos do sistema (pedido pago, cancelamento, acerto de motoboy) em
 * lançamentos do razão financeiro. Nada aqui toca em banco: a infra só grava o que sai daqui.
 *
 * Idempotência: cada lançamento tem `(sourceType, sourceId)` determinístico; reprocessar o mesmo fato
 * gera as mesmas chaves e `filterNewEntries` descarta o que já existe.
 */
import {
  SYSTEM_CODES,
  type EntrySourceType,
  type EntryStatus,
  type FinancePaymentMethod,
} from "./chart-of-accounts";

/* ------------------------------------------------------------------ */
/* Configuração financeira da loja                                     */
/* ------------------------------------------------------------------ */

export type OrderPaymentMethod = "PIX" | "CREDIT_CARD" | "CARD_ON_DELIVERY" | "CASH";
export type FeeRule = { percentBps: number; fixedCents: number };

export type FinanceSettings = {
  /** Alíquota de provisão de imposto sobre o total vendido, em pontos-base (400 = 4%). */
  taxRateBps: number;
  /** Taxa estimada do meio de pagamento (gateway ou maquininha). */
  fees: Record<OrderPaymentMethod, FeeRule>;
};

/** Padrões estimados: o dono ajusta em Financeiro → Plano de Contas. Imposto começa em zero (não inventamos alíquota). */
export const DEFAULT_FINANCE_SETTINGS: FinanceSettings = {
  taxRateBps: 0,
  fees: {
    PIX: { percentBps: 0, fixedCents: 199 },
    CREDIT_CARD: { percentBps: 299, fixedCents: 49 },
    CARD_ON_DELIVERY: { percentBps: 199, fixedCents: 0 },
    CASH: { percentBps: 0, fixedCents: 0 },
  },
};

/** Mescla o JSON salvo com os padrões (campos ausentes ou inválidos voltam ao padrão). */
export function resolveFinanceSettings(raw: unknown): FinanceSettings {
  const src = (raw && typeof raw === "object" ? raw : {}) as Partial<FinanceSettings>;
  const int = (v: unknown, fallback: number, max: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : fallback;
  const fees = { ...DEFAULT_FINANCE_SETTINGS.fees };
  for (const method of Object.keys(fees) as OrderPaymentMethod[]) {
    const rule = src.fees?.[method];
    fees[method] = {
      percentBps: int(rule?.percentBps, fees[method].percentBps, 10_000),
      fixedCents: int(rule?.fixedCents, fees[method].fixedCents, 100_000),
    };
  }
  return { taxRateBps: int(src.taxRateBps, DEFAULT_FINANCE_SETTINGS.taxRateBps, 10_000), fees };
}

/* ------------------------------------------------------------------ */
/* Datas                                                               */
/* ------------------------------------------------------------------ */

/** `YYYY-MM-DD` no fuso de Brasília (sem horário de verão). */
export function storeDate(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Quando o dinheiro cai: PIX/dinheiro no dia, débito D+1, crédito D+30 (estimativa; ajustável no lançamento). */
export function settlementDateFor(method: FinancePaymentMethod, baseIso: string): string {
  if (method === "DEBIT_CARD") return addDaysIso(baseIso, 1);
  if (method === "CREDIT_CARD") return addDaysIso(baseIso, 30);
  return baseIso;
}

/* ------------------------------------------------------------------ */
/* Lançamentos planejados                                              */
/* ------------------------------------------------------------------ */

export type PlannedEntry = {
  accountCode: string;
  description: string;
  amountCents: number;
  competenceDate: string;
  settlementDate: string | null;
  status: EntryStatus;
  paymentMethod: FinancePaymentMethod | null;
  sourceType: EntrySourceType;
  sourceId: string;
};

export const entryKey = (e: Pick<PlannedEntry, "sourceType" | "sourceId">) => `${e.sourceType}:${e.sourceId}`;

/** Descarta o que já existe no razão (mesma chave) e duplicatas dentro do próprio lote. */
export function filterNewEntries(planned: readonly PlannedEntry[], existingKeys: ReadonlySet<string>): PlannedEntry[] {
  const seen = new Set(existingKeys);
  const out: PlannedEntry[] = [];
  for (const entry of planned) {
    const key = entryKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

export type LedgerOrder = {
  id: string;
  orderNumber: number;
  status: "AWAITING_PAYMENT" | "RECEIVED" | "PREPARING" | "OUT_FOR_DELIVERY" | "READY_FOR_PICKUP" | "DELIVERED" | "CANCELED";
  deliveryType: "DELIVERY" | "PICKUP" | "DINE_IN";
  paymentMethod: OrderPaymentMethod;
  subtotalCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  totalCents: number;
  createdAt: Date;
  /** Pagamento online confirmado (nulo para dinheiro/cartão na entrega). */
  paidAt: Date | null;
  /** Provisão de imposto já calculada pela parametrização tributária (segrega monofásico/ST). Sem ela vale a alíquota global. */
  taxProvisionCents?: number;
  /** Taxa real cobrada pelo gateway (value − netValue do Asaas). Sem ela vale a estimativa das configurações. */
  paymentFeeCents?: number;
};

/** Só pedido pago/aceito e não cancelado vira receita. */
export function shouldRecognizeRevenue(status: LedgerOrder["status"]): boolean {
  return status !== "AWAITING_PAYMENT" && status !== "CANCELED";
}

const FINANCE_METHOD: Record<OrderPaymentMethod, FinancePaymentMethod> = {
  PIX: "PIX",
  CREDIT_CARD: "CREDIT_CARD",
  // O pedido não distingue crédito/débito na maquininha: tratamos como débito (D+1).
  CARD_ON_DELIVERY: "DEBIT_CARD",
  CASH: "CASH",
};

export function estimatePaymentFeeCents(method: OrderPaymentMethod, totalCents: number, settings: FinanceSettings): number {
  const rule = settings.fees[method];
  const percent = Math.round((totalCents * rule.percentBps) / 10_000);
  return percent + rule.fixedCents;
}

/** Id estável de cada linha de um pedido (a chave de idempotência). */
export const orderLineId = (orderId: string, code: string) => `${orderId}:${code}`;

/**
 * Receita bruta (1.01/1.02), taxa de entrega (1.03), desconto (2.02), taxa do meio de pagamento (4.01) e
 * provisão de imposto (2.03), todos com competência na data do pedido. `today` define SETTLED × PENDING.
 */
export function buildOrderEntries(order: LedgerOrder, settings: FinanceSettings, today: string): PlannedEntry[] {
  if (!shouldRecognizeRevenue(order.status)) return [];

  const method = FINANCE_METHOD[order.paymentMethod];
  const competenceDate = storeDate(order.createdAt);
  const cashBase = order.paidAt ? storeDate(order.paidAt) : competenceDate;
  const settlementDate = settlementDateFor(method, cashBase);
  const status: EntryStatus = settlementDate <= today ? "SETTLED" : "PENDING";
  const label = `Pedido #${order.orderNumber}`;

  const common = { competenceDate, settlementDate, status, paymentMethod: method };
  const lines: PlannedEntry[] = [];
  const push = (code: string, text: string, amountCents: number, sourceType: EntrySourceType = "ORDER", sourceId = orderLineId(order.id, code)) => {
    if (amountCents > 0) lines.push({ ...common, accountCode: code, description: `${label} — ${text}`, amountCents, sourceType, sourceId });
  };

  // Salão e retirada vendem no balcão; só a entrega vai para a conta de delivery.
  const salesCode = order.deliveryType === "DELIVERY" ? SYSTEM_CODES.SALES_DELIVERY : SYSTEM_CODES.SALES_COUNTER;
  push(salesCode, "produtos", order.subtotalCents);
  push(SYSTEM_CODES.DELIVERY_FEES, "taxa de entrega", order.deliveryFeeCents);
  push(SYSTEM_CODES.DISCOUNTS, order.discountCents > 0 ? "cupom/desconto" : "desconto", order.discountCents);
  push(
    SYSTEM_CODES.PAYMENT_FEES,
    "taxa do meio de pagamento (estimada)",
    order.paymentFeeCents ?? estimatePaymentFeeCents(order.paymentMethod, order.totalCents, settings),
    "PAYMENT_FEE",
    order.id,
  );
  push(SYSTEM_CODES.SALES_TAX, "provisão de imposto", order.taxProvisionCents ?? Math.round((order.totalCents * settings.taxRateBps) / 10_000));
  return lines;
}

/* ------------------------------------------------------------------ */
/* Estorno / cancelamento                                              */
/* ------------------------------------------------------------------ */

export type RefundInput = {
  orderId: string;
  orderNumber: number;
  /** Total pago pelo cliente (centavos). */
  totalCents: number;
  /** Quanto já foi devolvido em estornos anteriores deste pedido. */
  previouslyRefundedCents: number;
  /** Dia do cancelamento/estorno (`YYYY-MM-DD`). */
  date: string;
} & ({ kind: "FULL" } | { kind: "PARTIAL"; refundedCents: number; partialKey: string });

export type RefundPlan = {
  entries: PlannedEntry[];
  /** `sourceId` da provisão de imposto a anular (só quando o pedido foi devolvido por inteiro). */
  voidTaxSourceId: string | null;
};

/**
 * Lançamento compensatório em 2.01 na data do estorno. A taxa do gateway não volta (o gateway a retém);
 * a provisão de imposto só é anulada quando o pedido é todo devolvido.
 */
export function buildRefundEntries(input: RefundInput): RefundPlan {
  const remaining = Math.max(0, input.totalCents - input.previouslyRefundedCents);
  const requested = input.kind === "FULL" ? remaining : Math.min(Math.trunc(input.refundedCents), remaining);
  if (!(requested > 0)) return { entries: [], voidTaxSourceId: null };

  const closesOrder = input.previouslyRefundedCents + requested >= input.totalCents;
  const sourceId = input.kind === "FULL" ? `${input.orderId}:full` : `${input.orderId}:partial:${input.partialKey}`;
  return {
    entries: [
      {
        accountCode: SYSTEM_CODES.REFUNDS,
        description: `Pedido #${input.orderNumber} — ${closesOrder ? "cancelamento/estorno total" : "estorno parcial"}`,
        amountCents: requested,
        competenceDate: input.date,
        settlementDate: input.date,
        status: "SETTLED",
        paymentMethod: null,
        sourceType: "ORDER_REFUND",
        sourceId,
      },
    ],
    voidTaxSourceId: closesOrder ? orderLineId(input.orderId, SYSTEM_CODES.SALES_TAX) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Sincronização de um pedido com o razão                              */
/* ------------------------------------------------------------------ */

export type ExistingEntry = { sourceType: EntrySourceType; sourceId: string; amountCents: number };

/**
 * Decide o que falta lançar para o pedido, dado o que já está no razão. Serve para o hook em tempo real e para a
 * reconciliação do mês: rodar de novo (ou fora de ordem) nunca duplica.
 *  - pedido vivo e pago: receita, frete, desconto, taxa e imposto que ainda não existem;
 *  - pedido cancelado que já tinha receita: estorno compensatório do saldo ainda não devolvido;
 *  - pedido cancelado sem receita (nunca foi pago): nada.
 */
export function planOrderSync(args: {
  order: LedgerOrder;
  settings: FinanceSettings;
  today: string;
  /** Dia do cancelamento (padrão: hoje). */
  canceledOn?: string;
  existing: readonly ExistingEntry[];
}): RefundPlan {
  const { order, existing } = args;
  const keys = new Set(existing.map(entryKey));

  if (order.status !== "CANCELED") {
    return { entries: filterNewEntries(buildOrderEntries(order, args.settings, args.today), keys), voidTaxSourceId: null };
  }

  const hadRevenue = existing.some((e) => e.sourceType === "ORDER" && e.sourceId.startsWith(`${order.id}:1.`));
  if (!hadRevenue) return { entries: [], voidTaxSourceId: null };

  const refunded = existing.filter((e) => e.sourceType === "ORDER_REFUND").reduce((sum, e) => sum + e.amountCents, 0);
  const plan = buildRefundEntries({
    orderId: order.id,
    orderNumber: order.orderNumber,
    totalCents: order.totalCents,
    previouslyRefundedCents: refunded,
    date: args.canceledOn ?? args.today,
    kind: "FULL",
  });
  return { entries: filterNewEntries(plan.entries, keys), voidTaxSourceId: plan.voidTaxSourceId };
}

/* ------------------------------------------------------------------ */
/* Acerto de motoboy                                                   */
/* ------------------------------------------------------------------ */

/** Repasse do entregador = taxa de entrega do pedido, em 4.02, quando o acerto é concluído. */
export function buildCourierPayoutEntry(input: {
  orderId: string;
  orderNumber: number;
  feeCents: number;
  competenceDate: string;
  settlementDate: string;
}): PlannedEntry | null {
  if (!(input.feeCents > 0)) return null;
  return {
    accountCode: SYSTEM_CODES.COURIER_PAYOUT,
    description: `Pedido #${input.orderNumber} — repasse do entregador`,
    amountCents: input.feeCents,
    competenceDate: input.competenceDate,
    settlementDate: input.settlementDate,
    status: "SETTLED",
    paymentMethod: "CASH",
    sourceType: "MOTOBOY_SETTLEMENT",
    sourceId: input.orderId,
  };
}

/* ------------------------------------------------------------------ */
/* Acerto de garçom                                                    */
/* ------------------------------------------------------------------ */

/**
 * Comissão paga ao garçom no acerto = custo variável em 4.04, liquidado na data do acerto (que também é a competência:
 * um lançamento por acerto). A taxa de serviço repassada NÃO entra: não é receita da loja, só passa por ela.
 */
export function buildWaiterPayoutEntry(input: {
  waiterId: string;
  waiterName: string;
  commissionCents: number;
  /** Instante do acerto (ISO): é a chave de idempotência junto com o garçom. */
  settledAtIso: string;
  settlementDate: string;
}): PlannedEntry | null {
  if (!(input.commissionCents > 0)) return null;
  return {
    accountCode: SYSTEM_CODES.WAITER_COMMISSION,
    description: `Comissão do garçom ${input.waiterName}`,
    amountCents: input.commissionCents,
    competenceDate: input.settlementDate,
    settlementDate: input.settlementDate,
    status: "SETTLED",
    paymentMethod: "CASH",
    sourceType: "WAITER_SETTLEMENT",
    sourceId: `${input.waiterId}:${input.settledAtIso}`,
  };
}

/* ------------------------------------------------------------------ */
/* Taxa de serviço (conta transitória, fora da DRE)                    */
/* ------------------------------------------------------------------ */

type SessionPayment = { method: OrderPaymentMethod; amountCents: number };

/** Pagamentos já sem o troco: só dinheiro dá troco, então ele sai da parcela em dinheiro. */
function netPayments(payments: readonly SessionPayment[], totalCents: number): SessionPayment[] {
  const merged = new Map<OrderPaymentMethod, number>();
  for (const p of payments) if (p.amountCents > 0) merged.set(p.method, (merged.get(p.method) ?? 0) + p.amountCents);
  const paid = [...merged.values()].reduce((a, b) => a + b, 0);
  const change = Math.max(0, paid - totalCents);
  if (change > 0 && merged.has("CASH")) merged.set("CASH", Math.max(0, (merged.get("CASH") ?? 0) - change));
  return [...merged.entries()].filter(([, amount]) => amount > 0).map(([method, amountCents]) => ({ method, amountCents }));
}

/**
 * A taxa de serviço cobrada na mesa entra no banco junto com a venda, mas NÃO é receita: é dinheiro dos garçons que passa
 * pela loja. Vira lançamento em 7.01 (conta transitória, fora da DRE), um por meio de pagamento, na data de caixa de cada
 * meio (Pix D0, débito D+1, crédito D+30), para a conciliação do extrato OFX fechar com o valor TOTAL pago pelo cliente.
 * A taxa é dividida entre os meios na proporção do que cada um pagou (o resto de centavos vai para o maior), sem perder centavo.
 */
export function buildServiceFeeEntries(input: {
  sessionId: string;
  tableLabel: string;
  /** Dia do fechamento da conta (`YYYY-MM-DD`). */
  closedOn: string;
  today: string;
  feeCents: number;
  /** Total da conta (consumo + taxa) para descontar o troco. */
  totalCents: number;
  payments: readonly SessionPayment[];
}): PlannedEntry[] {
  if (!(input.feeCents > 0)) return [];
  const paid = netPayments(input.payments, input.totalCents);
  const total = paid.reduce((s, p) => s + p.amountCents, 0);
  if (total <= 0) return [];

  const shares = paid.map((p) => ({ ...p, fee: Math.floor((input.feeCents * p.amountCents) / total) }));
  let left = input.feeCents - shares.reduce((s, x) => s + x.fee, 0);
  [...shares]
    .sort((a, b) => b.amountCents - a.amountCents)
    .forEach((x) => {
      if (left > 0) {
        x.fee += 1;
        left -= 1;
      }
    });

  return shares
    .filter((x) => x.fee > 0)
    .map((x) => {
      const method = FINANCE_METHOD[x.method];
      const settlementDate = settlementDateFor(method, input.closedOn);
      return {
        accountCode: SYSTEM_CODES.SERVICE_FEE_IN,
        description: `Mesa ${input.tableLabel} — taxa de serviço a repassar aos garçons`,
        amountCents: x.fee,
        competenceDate: input.closedOn,
        settlementDate,
        status: settlementDate <= input.today ? ("SETTLED" as const) : ("PENDING" as const),
        paymentMethod: method,
        sourceType: "SERVICE_FEE" as const,
        sourceId: `${input.sessionId}:${x.method}`,
      };
    });
}

/** Repasse da taxa de serviço aos garçons no acerto: a saída 7.02 que zera a conta transitória. Um lançamento por acerto. */
export function buildServiceFeePayoutEntry(input: {
  waiterId: string;
  waiterName: string;
  amountCents: number;
  settledAtIso: string;
  settlementDate: string;
}): PlannedEntry | null {
  if (!(input.amountCents > 0)) return null;
  return {
    accountCode: SYSTEM_CODES.SERVICE_FEE_OUT,
    description: `Repasse da taxa de serviço — ${input.waiterName}`,
    amountCents: input.amountCents,
    competenceDate: input.settlementDate,
    settlementDate: input.settlementDate,
    status: "SETTLED",
    paymentMethod: "CASH",
    sourceType: "SERVICE_FEE_PAYOUT",
    sourceId: `${input.waiterId}:${input.settledAtIso}`,
  };
}
