"use server";

import {
  confirmBatchSchema,
  confirmMatchSchema,
  createEntryFromTxSchema,
  fiscalConfigSchema,
  importOfxSchema,
  taxSettingsSchema,
  transactionIdSchema,
} from "@/core/banking/schemas";
import { resolveTaxSettings } from "@/core/tax/das";
import {
  confirmBatchMatch,
  confirmMatch,
  createEntryFromTransaction,
  importOfx,
  setTransactionIgnored,
  type ImportOfxResult,
} from "@/infra/banking/reconciliation";
import { saveFiscalConfig } from "@/infra/fiscal/nfce";
import { saveTaxSettings } from "@/infra/tax/tax-settings";

import { guardOwner } from "./owner-guard";
import { failure, fromZod, success, type ActionResult } from "./result";

/* Conciliação bancária e parametrização tributária/fiscal: somente OWNER. */

export async function importOfxAction(input: unknown): Promise<ActionResult<Extract<ImportOfxResult, { ok: true }>>> {
  return guardOwner(async (session) => {
    const parsed = importOfxSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await importOfx(session.tenantId, parsed.data.content, parsed.data.accountLabel);
    return result.ok ? success(result) : failure(result.error);
  });
}

export async function confirmMatchAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = confirmMatchSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await confirmMatch(session.tenantId, parsed.data.transactionId, parsed.data.entryId);
    return result.ok ? success(null) : failure(result.error);
  });
}

/** Conciliação N-para-1: vários lançamentos contra uma transação (repasse agregado). */
export async function confirmBatchMatchAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = confirmBatchSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { transactionId, entryIds, toleranceCents, toleranceBps } = parsed.data;
    const result = await confirmBatchMatch(session.tenantId, transactionId, entryIds, { toleranceCents, toleranceBps });
    return result.ok ? success(null) : failure(result.error);
  });
}

export async function createEntryFromTransactionAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = createEntryFromTxSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await createEntryFromTransaction(session.tenantId, parsed.data.transactionId, parsed.data.accountId, parsed.data.description);
    return result.ok ? success(null) : failure(result.error);
  });
}

export async function ignoreTransactionAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = transactionIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await setTransactionIgnored(session.tenantId, parsed.data.transactionId, true);
    return result.ok ? success(null) : failure(result.error);
  });
}

export async function restoreTransactionAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = transactionIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await setTransactionIgnored(session.tenantId, parsed.data.transactionId, false);
    return result.ok ? success(null) : failure(result.error);
  });
}

export async function saveTaxSettingsAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = taxSettingsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await saveTaxSettings(session.tenantId, resolveTaxSettings(parsed.data));
    return success(null);
  });
}

export async function saveFiscalConfigAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = fiscalConfigSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await saveFiscalConfig(session.tenantId, {
      provider: parsed.data.provider,
      environment: parsed.data.environment,
      series: parsed.data.series,
      baseUrl: parsed.data.baseUrl || undefined,
      token: parsed.data.token || undefined,
    });
    return result.ok ? success(null) : failure(result.error);
  });
}
