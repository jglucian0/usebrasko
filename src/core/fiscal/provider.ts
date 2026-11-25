/**
 * Contrato de emissão de NFC-e (modelo 65). As rotas de pedido só conhecem esta interface: o broker fiscal
 * (Focus NFe, Nuvem Fiscal...) é um adaptador trocável. Valores em centavos inteiros.
 */

export type FiscalPaymentMethod = "PIX" | "CREDIT_CARD" | "CARD_ON_DELIVERY" | "CASH";

export type FiscalItem = {
  name: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  /** CSOSN do Simples (102 normal, 500 ST/monofásico). */
  csosn: string;
  cfop: string;
  ncm: string;
};

export type FiscalOrderData = {
  /** Id do documento fiscal (`fiscal_documents.id`): é a referência de idempotência no broker. */
  fiscalId: string;
  orderId: string;
  orderNumber: number;
  items: FiscalItem[];
  subtotalCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  totalCents: number;
  paymentMethod: FiscalPaymentMethod;
  /** Só dígitos; a NFC-e pode ser emitida sem identificar o consumidor. */
  customerCpf: string | null;
  customerName: string | null;
};

export type FiscalTaxContext = {
  taxRegime: "SIMPLES_NACIONAL" | "MEI" | "LUCRO_PRESUMIDO";
  csosnDefault: string;
  ncmDefault: string;
  series: number;
  environment: "HOMOLOGACAO" | "PRODUCAO";
};

export type FiscalStatus = "PENDING" | "AUTHORIZED" | "REJECTED" | "CANCELLED";

export type AuthorizedResult = {
  status: "AUTHORIZED";
  number: number;
  series: number;
  accessKey: string;
  xmlUrl: string;
  danfeUrl: string;
};

export type EmitResult = AuthorizedResult | { status: "PENDING" } | { status: "REJECTED"; errorMessage: string };
export type CancelResult = { status: "CANCELLED" } | { status: "REJECTED"; errorMessage: string };
export type ConsultResult = EmitResult | { status: "CANCELLED" };

export interface FiscalDocumentProvider {
  /** Idempotente por `orderData.fiscalId`. Falha de rede/5xx lança; recusa da SEFAZ vira `REJECTED`. */
  emitNfce(orderData: FiscalOrderData, taxSettings: FiscalTaxContext): Promise<EmitResult>;
  cancelNfce(fiscalId: string, justification: string): Promise<CancelResult>;
  consultStatus(fiscalId: string): Promise<ConsultResult>;
}

/** CFOP de venda no balcão: 5405 para ST/monofásico (CSOSN 500), 5102 nos demais. */
export const cfopForCsosn = (csosn: string) => (csosn === "500" ? "5405" : "5102");
