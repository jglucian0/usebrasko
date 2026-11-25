/**
 * Orquestra emissão, cancelamento e consulta de NFC-e sobre qualquer `FiscalDocumentProvider`. Puro: o
 * armazenamento entra por `FiscalDocumentStore`. Idempotente por pedido (um documento fiscal por pedido).
 */
import type {
  ConsultResult,
  EmitResult,
  FiscalDocumentProvider,
  FiscalOrderData,
  FiscalStatus,
  FiscalTaxContext,
} from "./provider";

export type FiscalDoc = {
  id: string;
  orderId: string;
  status: FiscalStatus;
  number: number | null;
  series: number | null;
  accessKey: string | null;
  xmlUrl: string | null;
  danfeUrl: string | null;
  errorMessage: string | null;
};

export interface FiscalDocumentStore {
  getByOrder(orderId: string): Promise<FiscalDoc | null>;
  /** Cria o documento PENDING do pedido; se já existe, devolve o existente (idempotente). */
  create(orderId: string): Promise<FiscalDoc>;
  update(id: string, patch: Partial<Omit<FiscalDoc, "id" | "orderId">>): Promise<FiscalDoc>;
}

export type FlowResult = { ok: true; doc: FiscalDoc; reused: boolean } | { ok: false; error: string; doc?: FiscalDoc };

/** Justificativa mínima de cancelamento exigida pela SEFAZ (15 a 255 caracteres, sem contar espaços nas pontas). */
export const MIN_CANCEL_JUSTIFICATION = 15;
export const MAX_CANCEL_JUSTIFICATION = 255;

const CLEAN: Pick<FiscalDoc, "errorMessage"> = { errorMessage: null };

function patchFrom(result: EmitResult | ConsultResult): Partial<Omit<FiscalDoc, "id" | "orderId">> {
  switch (result.status) {
    case "AUTHORIZED":
      return { status: "AUTHORIZED", number: result.number, series: result.series, accessKey: result.accessKey, xmlUrl: result.xmlUrl, danfeUrl: result.danfeUrl, ...CLEAN };
    case "REJECTED":
      return { status: "REJECTED", errorMessage: result.errorMessage };
    case "CANCELLED":
      return { status: "CANCELLED", ...CLEAN };
    default:
      return { status: "PENDING", ...CLEAN };
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "erro desconhecido");

type Deps = { store: FiscalDocumentStore; provider: FiscalDocumentProvider };

/** Consulta o provedor e grava o resultado. Falha de rede mantém o estado e devolve o aviso. */
async function consultAndSave(deps: Deps, doc: FiscalDoc): Promise<FlowResult> {
  try {
    const result = await deps.provider.consultStatus(doc.id);
    return { ok: true, doc: await deps.store.update(doc.id, patchFrom(result)), reused: true };
  } catch (e) {
    return { ok: false, error: `Sem resposta do emissor fiscal: ${errorText(e)}`, doc };
  }
}

export async function emitNfceForOrder(deps: Deps & { order: FiscalOrderData; tax: FiscalTaxContext }): Promise<FlowResult> {
  const { store, provider, order, tax } = deps;

  const existing = await store.getByOrder(order.orderId);
  if (existing?.status === "AUTHORIZED") return { ok: true, doc: existing, reused: true };
  if (existing?.status === "CANCELLED") return { ok: false, error: "A nota deste pedido já foi cancelada.", doc: existing };
  // Em processamento no broker (sem erro registrado): consulta, não reemite. Com erro de rede registrado não
  // sabemos se o broker recebeu; reenviar é seguro porque a referência (id do documento) é a mesma.
  if (existing?.status === "PENDING" && existing.errorMessage === null) return consultAndSave(deps, existing);

  if (order.items.length === 0) return { ok: false, error: "O pedido não tem itens." };
  if (order.totalCents <= 0) return { ok: false, error: "O pedido não tem valor a faturar." };

  const doc = existing ?? (await store.create(order.orderId));
  try {
    const result = await provider.emitNfce({ ...order, fiscalId: doc.id }, tax);
    const saved = await store.update(doc.id, patchFrom(result));
    return result.status === "REJECTED" ? { ok: false, error: result.errorMessage, doc: saved } : { ok: true, doc: saved, reused: false };
  } catch (e) {
    // O broker pode ter recebido o pedido antes de a resposta se perder: fica PENDING e o próximo clique
    // consulta (a referência é a mesma, então não emite em duplicidade).
    const message = `Sem resposta do emissor fiscal: ${errorText(e)}`;
    const saved = await store.update(doc.id, { status: "PENDING", errorMessage: message });
    return { ok: false, error: message, doc: saved };
  }
}

export async function cancelNfceForOrder(deps: Deps & { orderId: string; justification: string }): Promise<FlowResult> {
  const { store, provider, orderId } = deps;
  const justification = deps.justification.trim();

  const doc = await store.getByOrder(orderId);
  if (!doc) return { ok: false, error: "Este pedido não tem nota fiscal." };
  if (doc.status === "CANCELLED") return { ok: true, doc, reused: true };
  if (doc.status !== "AUTHORIZED") return { ok: false, error: "Só é possível cancelar uma nota autorizada.", doc };
  if (justification.length < MIN_CANCEL_JUSTIFICATION || justification.length > MAX_CANCEL_JUSTIFICATION) {
    return { ok: false, error: `A justificativa deve ter de ${MIN_CANCEL_JUSTIFICATION} a ${MAX_CANCEL_JUSTIFICATION} caracteres.`, doc };
  }

  try {
    const result = await provider.cancelNfce(doc.id, justification);
    if (result.status === "CANCELLED") return { ok: true, doc: await store.update(doc.id, { status: "CANCELLED", errorMessage: null }), reused: false };
    return { ok: false, error: result.errorMessage, doc: await store.update(doc.id, { errorMessage: result.errorMessage }) };
  } catch (e) {
    return { ok: false, error: `Sem resposta do emissor fiscal: ${errorText(e)}`, doc };
  }
}

export async function refreshNfceStatus(deps: Deps & { orderId: string }): Promise<FlowResult> {
  const doc = await deps.store.getByOrder(deps.orderId);
  if (!doc) return { ok: false, error: "Este pedido não tem nota fiscal." };
  return consultAndSave(deps, doc);
}
