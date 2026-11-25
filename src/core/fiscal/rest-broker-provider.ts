import type {
  CancelResult,
  ConsultResult,
  EmitResult,
  FiscalDocumentProvider,
  FiscalOrderData,
  FiscalPaymentMethod,
  FiscalTaxContext,
} from "./provider";

/**
 * Adaptador REST para brokers fiscais no formato da API da Focus NFe (`/v2/nfce`, autenticação Basic com o
 * token, ref = id do documento). A certificação e o envio à SEFAZ ficam no broker; aqui só traduzimos.
 * O token vem da configuração criptografada do tenant e nunca aparece em mensagens de erro.
 */

const reais = (cents: number) => (cents / 100).toFixed(2);

/** Código da forma de pagamento da NFC-e: 17 = PIX, 03 = crédito, 04 = débito, 01 = dinheiro. */
const PAYMENT_CODE: Record<FiscalPaymentMethod, string> = { PIX: "17", CREDIT_CARD: "03", CARD_ON_DELIVERY: "04", CASH: "01" };

type BrokerBody = {
  status?: string;
  numero?: string | number;
  serie?: string | number;
  chave_nfe?: string;
  caminho_xml_nota_fiscal?: string;
  caminho_danfe?: string;
  status_sefaz?: string;
  mensagem_sefaz?: string;
  mensagem?: string;
  codigo?: string;
};

export class RestFiscalBrokerProvider implements FiscalDocumentProvider {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly token: string;

  constructor(options: { baseUrl: string; token: string; fetchImpl?: typeof fetch }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  async emitNfce(orderData: FiscalOrderData, taxSettings: FiscalTaxContext): Promise<EmitResult> {
    const body = {
      natureza_operacao: "Venda ao consumidor",
      ambiente: taxSettings.environment === "PRODUCAO" ? 1 : 2,
      serie: taxSettings.series,
      presenca_comprador: orderData.customerCpf ? "4" : "1",
      ...(orderData.customerCpf ? { cpf_destinatario: orderData.customerCpf } : {}),
      ...(orderData.customerName && orderData.customerCpf ? { nome_destinatario: orderData.customerName } : {}),
      valor_desconto: reais(orderData.discountCents),
      valor_frete: reais(orderData.deliveryFeeCents),
      itens: orderData.items.map((item, index) => ({
        numero_item: index + 1,
        codigo_produto: String(index + 1),
        descricao: item.name,
        codigo_ncm: item.ncm || taxSettings.ncmDefault,
        cfop: item.cfop,
        unidade_comercial: "UN",
        quantidade_comercial: item.quantity,
        valor_unitario_comercial: reais(item.unitPriceCents),
        valor_bruto: reais(item.totalCents),
        unidade_tributavel: "UN",
        quantidade_tributavel: item.quantity,
        valor_unitario_tributavel: reais(item.unitPriceCents),
        icms_origem: "0",
        icms_situacao_tributaria: item.csosn || taxSettings.csosnDefault,
      })),
      formas_pagamento: [{ forma_pagamento: PAYMENT_CODE[orderData.paymentMethod], valor_pagamento: reais(orderData.totalCents) }],
    };
    const { status, json } = await this.call("POST", `/v2/nfce?ref=${encodeURIComponent(orderData.fiscalId)}`, body);
    if (status === 422 || status === 400) return { status: "REJECTED", errorMessage: json.mensagem ?? "Dados recusados pelo emissor fiscal." };
    return this.toResult(json);
  }

  async cancelNfce(fiscalId: string, justification: string): Promise<CancelResult> {
    const { status, json } = await this.call("DELETE", `/v2/nfce/${encodeURIComponent(fiscalId)}`, { justificativa: justification });
    if (json.status === "cancelado") return { status: "CANCELLED" };
    const reason = json.mensagem_sefaz ?? json.mensagem ?? (status >= 400 ? "Cancelamento recusado." : "Cancelamento não confirmado.");
    return { status: "REJECTED", errorMessage: reason };
  }

  async consultStatus(fiscalId: string): Promise<ConsultResult> {
    const { status, json } = await this.call("GET", `/v2/nfce/${encodeURIComponent(fiscalId)}`);
    if (status === 404) return { status: "REJECTED", errorMessage: "Nota não encontrada no emissor fiscal." };
    if (json.status === "cancelado") return { status: "CANCELLED" };
    return this.toResult(json);
  }

  private toResult(json: BrokerBody): EmitResult {
    switch (json.status) {
      case "autorizado":
        return {
          status: "AUTHORIZED",
          number: Number(json.numero),
          series: Number(json.serie),
          accessKey: (json.chave_nfe ?? "").replace(/^NFe/i, ""),
          xmlUrl: this.absolute(json.caminho_xml_nota_fiscal),
          danfeUrl: this.absolute(json.caminho_danfe),
        };
      case "erro_autorizacao":
      case "denegado": {
        const text = json.mensagem_sefaz ?? json.mensagem ?? "Nota rejeitada pela SEFAZ.";
        return { status: "REJECTED", errorMessage: json.status_sefaz ? `${json.status_sefaz} — ${text}` : text };
      }
      default:
        return { status: "PENDING" };
    }
  }

  private absolute(path: string | undefined): string {
    if (!path) return "";
    return /^https?:\/\//i.test(path) ? path : `${new URL(this.baseUrl).origin}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  private async call(method: string, path: string, body?: unknown): Promise<{ status: number; json: BrokerBody }> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${btoa(`${this.token}:`)}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await response.json().catch(() => ({}))) as BrokerBody;
    // 4xx de validação (400/422) e o resultado de cancelamento/consulta são tratados por quem chamou; o resto
    // (token inválido, 5xx) é falha de infraestrutura: lança sem nunca ecoar o corpo (pode conter segredo).
    if (response.status === 401 || response.status === 403 || response.status >= 500) {
      throw new Error(`Emissor fiscal indisponível (HTTP ${response.status}).`);
    }
    return { status: response.status, json };
  }
}
