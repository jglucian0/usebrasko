import { z } from "zod";

import { TAX_REGIMES, isValidCsosn } from "@/core/tax/das";

export const RECONCILIATION_STATUSES = ["UNMATCHED", "MATCHED", "IGNORED"] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];

/** Limite do arquivo OFX enviado (a Server Action aceita ~1 MB de corpo). */
export const MAX_OFX_BYTES = 900_000;

export const importOfxSchema = z.object({
  content: z.string().min(1, "Arquivo vazio.").max(MAX_OFX_BYTES, "Arquivo grande demais (máx. 900 KB)."),
  /** Nome da conta como o dono quer ver (ex.: "Sicredi PJ"); vazio usa banco/conta do arquivo. */
  accountLabel: z.string().trim().max(60).optional(),
});

export const matchOptionsSchema = z.object({
  toleranceCents: z.number().int().min(0).max(100_000).default(0),
  toleranceBps: z.number().int().min(0).max(2_000).default(0),
});

export const confirmMatchSchema = z.object({
  transactionId: z.string().uuid(),
  entryId: z.string().uuid(),
});

export const createEntryFromTxSchema = z.object({
  transactionId: z.string().uuid(),
  accountId: z.string().uuid(),
  description: z.string().trim().min(1, "Informe a descrição.").max(200),
});

export const confirmBatchSchema = z.object({
  transactionId: z.string().uuid(),
  entryIds: z.array(z.string().uuid()).min(1, "Selecione ao menos um lançamento.").max(300),
  toleranceCents: z.number().int().min(0).max(100_000).default(0),
  toleranceBps: z.number().int().min(0).max(2_000).default(0),
});

export const transactionIdSchema = z.object({ transactionId: z.string().uuid() });

const bps = z.number().int().min(0).max(10_000);

export const taxSettingsSchema = z.object({
  taxRegime: z.enum(TAX_REGIMES),
  cnaePrincipal: z.string().trim().max(20),
  rbt12Cents: z.number().int().min(0).max(100_000_000_000),
  effectiveDasRateBps: bps,
  enableRtcTransition: z.boolean(),
  csosnDefault: z.string().refine(isValidCsosn, "CSOSN inválido."),
  ncmDefault: z.string().regex(/^(\d{8})?$/, "NCM tem 8 dígitos."),
  monophasicProductIds: z.array(z.string().uuid()).max(500),
});

export const fiscalConfigSchema = z.object({
  provider: z.enum(["NONE", "MOCK", "REST"]),
  environment: z.enum(["HOMOLOGACAO", "PRODUCAO"]),
  series: z.number().int().min(1).max(999),
  /** Só quando REST. Vazio mantém o token já salvo. */
  baseUrl: z.string().trim().url("URL inválida.").startsWith("https://", "Use https.").optional().or(z.literal("")),
  token: z.string().trim().max(500).optional(),
});

export const emitNfceSchema = z.object({ orderId: z.string().uuid() });
export const cancelNfceSchema = z.object({ orderId: z.string().uuid(), justification: z.string().max(400) });
