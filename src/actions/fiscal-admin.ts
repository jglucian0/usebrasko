"use server";

import { cancelNfceSchema, emitNfceSchema } from "@/core/banking/schemas";
import { cancelNfceForOrder, emitNfceForOrder, refreshNfceStatus, type FiscalDoc } from "@/core/fiscal/nfce-flow";
import { buildFiscalOrderData, createFiscalStore, loadFiscalConfigView, loadTenantFiscal } from "@/infra/fiscal/nfce";

import { guardOwner } from "./owner-guard";
import { failure, fromZod, success, type ActionResult } from "./result";

/* NFC-e: emitir, cancelar e atualizar. Somente OWNER. O provedor (Mock/REST) é resolvido por tenant. */

type DocView = Pick<FiscalDoc, "status" | "number" | "series" | "danfeUrl" | "xmlUrl" | "errorMessage">;
const view = (d: FiscalDoc): DocView => ({ status: d.status, number: d.number, series: d.series, danfeUrl: d.danfeUrl, xmlUrl: d.xmlUrl, errorMessage: d.errorMessage });

export async function emitNfceAction(input: unknown): Promise<ActionResult<DocView>> {
  return guardOwner(async (session) => {
    const parsed = emitNfceSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const tenant = await loadTenantFiscal(session.tenantId);
    if (!tenant.ok) return failure(tenant.error);
    const order = await buildFiscalOrderData(session.tenantId, parsed.data.orderId);
    if (!order) return failure("Pedido não encontrado ou ainda não pago/cancelado.");
    const result = await emitNfceForOrder({ store: createFiscalStore(session.tenantId), provider: tenant.fiscal.provider, order, tax: tenant.fiscal.tax });
    return result.ok ? success(view(result.doc)) : failure(result.error);
  });
}

export async function cancelNfceAction(input: unknown): Promise<ActionResult<DocView>> {
  return guardOwner(async (session) => {
    const parsed = cancelNfceSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const tenant = await loadTenantFiscal(session.tenantId);
    if (!tenant.ok) return failure(tenant.error);
    const result = await cancelNfceForOrder({
      store: createFiscalStore(session.tenantId),
      provider: tenant.fiscal.provider,
      orderId: parsed.data.orderId,
      justification: parsed.data.justification,
    });
    return result.ok ? success(view(result.doc)) : failure(result.error);
  });
}

export async function refreshNfceAction(input: unknown): Promise<ActionResult<DocView>> {
  return guardOwner(async (session) => {
    const parsed = emitNfceSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const tenant = await loadTenantFiscal(session.tenantId);
    if (!tenant.ok) return failure(tenant.error);
    const result = await refreshNfceStatus({ store: createFiscalStore(session.tenantId), provider: tenant.fiscal.provider, orderId: parsed.data.orderId });
    return result.ok ? success(view(result.doc)) : failure(result.error);
  });
}

/** Estado da NFC-e do pedido para o detalhe: se a emissão está ligada e o documento (se houver). */
export async function getNfceAction(input: unknown): Promise<ActionResult<{ enabled: boolean; provider: string; doc: DocView | null }>> {
  return guardOwner(async (session) => {
    const parsed = emitNfceSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [config, doc] = await Promise.all([loadFiscalConfigView(session.tenantId), createFiscalStore(session.tenantId).getByOrder(parsed.data.orderId)]);
    return success({ enabled: config.provider !== "NONE", provider: config.provider, doc: doc ? view(doc) : null });
  });
}
