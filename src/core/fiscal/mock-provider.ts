import type {
  CancelResult,
  ConsultResult,
  EmitResult,
  FiscalDocumentProvider,
  FiscalOrderData,
  FiscalTaxContext,
} from "./provider";

type Stored = Extract<EmitResult, { status: "AUTHORIZED" }> & { cancelled: boolean };

/**
 * Provedor de mentira para testes e para lojas sem emissão fiscal ativa. Não fala com a SEFAZ: o documento
 * gerado NÃO tem valor fiscal. Mantém estado em memória (por instância) e é idempotente por `fiscalId`.
 */
export class MockFiscalProvider implements FiscalDocumentProvider {
  private readonly docs = new Map<string, Stored>();
  private next: number;

  constructor(private readonly options: { rejectWith?: string; startNumber?: number } = {}) {
    this.next = options.startNumber ?? 1;
  }

  /** Reidrata uma nota já emitida (o provedor vive só uma requisição; o estado real está no banco). */
  seed(fiscalId: string, doc: Extract<EmitResult, { status: "AUTHORIZED" }>, cancelled = false): void {
    this.docs.set(fiscalId, { ...doc, cancelled });
  }

  async emitNfce(orderData: FiscalOrderData, taxSettings: FiscalTaxContext): Promise<EmitResult> {
    const existing = this.docs.get(orderData.fiscalId);
    if (existing) return this.toResult(existing);
    if (this.options.rejectWith) return { status: "REJECTED", errorMessage: this.options.rejectWith };

    const number = this.next++;
    const doc: Stored = {
      status: "AUTHORIZED",
      number,
      series: taxSettings.series,
      accessKey: `00${String(number).padStart(42, "0")}`,
      xmlUrl: `mock://nfce/${orderData.fiscalId}.xml`,
      danfeUrl: `mock://nfce/${orderData.fiscalId}.html`,
      cancelled: false,
    };
    this.docs.set(orderData.fiscalId, doc);
    return this.toResult(doc);
  }

  async cancelNfce(fiscalId: string, justification: string): Promise<CancelResult> {
    void justification;
    const doc = this.docs.get(fiscalId);
    if (!doc) return { status: "REJECTED", errorMessage: "Nota não encontrada." };
    doc.cancelled = true;
    return { status: "CANCELLED" };
  }

  async consultStatus(fiscalId: string): Promise<ConsultResult> {
    const doc = this.docs.get(fiscalId);
    if (!doc) return { status: "REJECTED", errorMessage: "Nota não encontrada." };
    return doc.cancelled ? { status: "CANCELLED" } : this.toResult(doc);
  }

  private toResult(doc: Stored): EmitResult {
    const { cancelled, ...rest } = doc;
    void cancelled;
    return rest;
  }
}
