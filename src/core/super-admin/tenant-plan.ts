import { z } from "zod";

import { customerPortalThemeSchema } from "@/core/customer/portal";
import { loyaltyProgramSchema, resolveLoyalty } from "@/core/loyalty/program";
import { DEFAULT_ASSISTANT_NAME } from "@/core/onboarding/assistant";
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, toStoredTenantSeo } from "@/core/seo/tenant-seo";
import { DEFAULT_BOT_MESSAGES } from "@/core/store/bot-messages";
import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { DEFAULT_NICHE, nicheSchema } from "@/core/store/niche";
import type { OpeningHours } from "@/core/store/opening-hours";
import { isValidTenantSlug, normalizeHost } from "@/core/tenant/host";

/**
 * Planejamento da criação/edição de loja pelo operador (/super-admin). Regra pura: devolve as linhas a gravar; quem
 * grava (infra) as manda numa única transação. A loja nasce VAZIA: sem produtos, zonas nem dados de exemplo.
 */

/** Terça a domingo, 18h às 23h: ponto de partida; o dono ajusta na ativação guiada. */
export const STARTER_OPENING_HOURS: OpeningHours = {
  "0": { enabled: true, open: "18:00", close: "23:00" },
  "1": { enabled: false, open: "18:00", close: "23:00" },
  "2": { enabled: true, open: "18:00", close: "23:00" },
  "3": { enabled: true, open: "18:00", close: "23:00" },
  "4": { enabled: true, open: "18:00", close: "23:00" },
  "5": { enabled: true, open: "18:00", close: "23:00" },
  "6": { enabled: true, open: "18:00", close: "23:00" },
};

export const DEFAULT_PRIMARY_COLOR = "#FF5A1F";

export const MIN_OWNER_PASSWORD_LENGTH = 8;

const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB.");
const hostField = z
  .string()
  .trim()
  .optional()
  .transform((v) => normalizeHost((v ?? "").replace(/^https?:\/\//i, "").split("/")[0]) || undefined)
  .refine((v) => v === undefined || /^[a-z0-9.-]+\.[a-z]{2,}$|^[a-z0-9-]+\.localhost$/.test(v), "Endereço inválido.");

export const modulesInputSchema = z.object({
  moduleDineIn: z.boolean().default(false),
  moduleMarketing: z.boolean().default(false),
  moduleErpFinance: z.boolean().default(false),
});
export type ModulesInput = z.infer<typeof modulesInputSchema>;

/** Experiência da área do cliente: só o operador define (padrão Brasko, sem carimbos). */
const portalFields = {
  customerPortalTheme: customerPortalThemeSchema.default("STANDARD"),
  enableStampsCollection: z.boolean().default(false),
};

const loyaltyFields = {
  loyaltyProgramName: z.string(),
  loyaltyUnitLabel: z.string(),
  loyaltyMode: z.enum(["POINTS", "CASHBACK", "BOTH"]),
  loyaltyIcon: z.enum(["star", "coins", "gift", "plane"]),
};

/** Confere a governança de fidelidade com a mesma regra do programa (nome, unidade, ícone de avião só no tema viagem). */
function loyaltyOk(v: { loyaltyProgramName: string; loyaltyUnitLabel: string; loyaltyMode: string; loyaltyIcon: string }) {
  return loyaltyProgramSchema.safeParse({ name: v.loyaltyProgramName, unitLabel: v.loyaltyUnitLabel, mode: v.loyaltyMode, icon: v.loyaltyIcon });
}

/** Cor de fundo da vitrine: vazio = sem (desenho escuro). Ausente = não mexe. */
const backgroundColorField = z
  .string()
  .trim()
  .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Use uma cor no formato #RRGGBB (ou deixe vazio).")
  .optional();

export const createTenantSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome da loja.").max(80),
    slug: z.string().trim().toLowerCase().refine(isValidTenantSlug, "Slug inválido: 3 a 30 caracteres (a-z, 0-9, hífen no meio), fora dos nomes reservados."),
    host: hostField,
    primaryColor: hexColor.default(DEFAULT_PRIMARY_COLOR),
    backgroundColor: backgroundColorField,
    /** Hamburgueria, pizzaria, restaurante ou cafeteria: ajusta o vocabulário dos textos padrão do bot. */
    niche: nicheSchema.default(DEFAULT_NICHE),
    assistantName: z.string().trim().min(2, "A assistente precisa de ao menos 2 letras.").max(30).default(DEFAULT_ASSISTANT_NAME),
    ...loyaltyFields,
    ...portalFields,
    ...modulesInputSchema.shape,
    ownerName: z.string().trim().min(2, "Informe o nome do proprietário.").max(80),
    ownerEmail: z.string().trim().toLowerCase().email("E-mail inválido.").max(160),
    ownerPassword: z.string().min(MIN_OWNER_PASSWORD_LENGTH, `A senha precisa de no mínimo ${MIN_OWNER_PASSWORD_LENGTH} caracteres.`).max(100),
  })
  .superRefine((v, ctx) => {
    const loyalty = loyaltyOk(v);
    if (!loyalty.success) {
      for (const issue of loyalty.error.issues) {
        const field = issue.path[0] === "icon" ? "loyaltyIcon" : issue.path[0] === "unitLabel" ? "loyaltyUnitLabel" : issue.path[0] === "mode" ? "loyaltyMode" : "loyaltyProgramName";
        ctx.addIssue({ code: "custom", message: issue.message, path: [field] });
      }
    }
  });
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

export const updateTenantSchema = z
  .object({
    tenantId: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    host: hostField,
    primaryColor: hexColor,
    backgroundColor: backgroundColorField,
    niche: nicheSchema,
    ...loyaltyFields,
    ...portalFields,
    ...modulesInputSchema.shape,
    /** SEO opcional: vazio = gerado do cadastro; os quatro ausentes = não mexe. */
    seoTitle: z.string().trim().max(SEO_TITLE_MAX, `Até ${SEO_TITLE_MAX} caracteres.`).optional(),
    seoDescription: z.string().trim().max(SEO_DESCRIPTION_MAX, `Até ${SEO_DESCRIPTION_MAX} caracteres.`).optional(),
    seoImageUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https:\/\/[^\s"'<>]+$/i.test(v), "Use um link https:// de imagem (ou deixe vazio).")
      .optional(),
    seoHidden: z.boolean().optional(),
    /** Vazio = não mexe na senha do proprietário. */
    newOwnerPassword: z
      .string()
      .max(100)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined))
      .refine((v) => v === undefined || v.length >= MIN_OWNER_PASSWORD_LENGTH, `A senha precisa de no mínimo ${MIN_OWNER_PASSWORD_LENGTH} caracteres.`),
  })
  .superRefine((v, ctx) => {
    const loyalty = loyaltyOk(v);
    if (!loyalty.success) ctx.addIssue({ code: "custom", message: loyalty.error.issues[0].message, path: ["loyaltyIcon"] });
  });
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;

/** O que gravar em `tenants.seo`; `undefined` = o formulário não mandou nada, não mexe. */
export function seoFromInput(input: Pick<UpdateTenantInput, "seoTitle" | "seoDescription" | "seoImageUrl" | "seoHidden">) {
  const { seoTitle, seoDescription, seoImageUrl, seoHidden } = input;
  if (seoTitle === undefined && seoDescription === undefined && seoImageUrl === undefined && seoHidden === undefined) return undefined;
  return toStoredTenantSeo({ title: seoTitle ?? "", description: seoDescription ?? "", ogImageUrl: seoImageUrl ?? "", hidden: seoHidden ?? false });
}

/** Carimbos só existem no tema de viagem: fora dele a coleção fica sempre desligada. */
export function customerPortalFromInput(input: { customerPortalTheme: "STANDARD" | "PASSPORT_TRAVEL"; enableStampsCollection: boolean }) {
  return {
    customerPortalTheme: input.customerPortalTheme,
    enableStampsCollection: input.customerPortalTheme === "PASSPORT_TRAVEL" && input.enableStampsCollection,
  };
}

/** Módulos como a loja os guarda: marketing e gestão em `modules`, salão em `dine_in_settings.enabled`. */
export function storedModulesFromInput(input: ModulesInput) {
  return { modules: { marketing: input.moduleMarketing, erpFinance: input.moduleErpFinance }, dineInEnabled: input.moduleDineIn };
}

export type TenantCreationPlan = {
  tenant: {
    id: string;
    name: string;
    slug: string;
    primaryColor: string;
    /** Só com cor de fundo: `{ background }` (não cria tema de cores para o resto do site). */
    theme?: { background: string };
    niche: string;
    openingHours: OpeningHours;
    whiteLabel: false;
    loyaltyProgramName: string;
    loyaltyUnitLabel: string;
    loyaltyMode: string;
    loyaltyIcon: string;
    customerPortalTheme: string;
    enableStampsCollection: boolean;
  };
  owner: { tenantId: string; name: string; email: string; passwordHash: string; role: "OWNER" };
  settings: {
    tenantId: string;
    openingHours: OpeningHours;
    botMessages: typeof DEFAULT_BOT_MESSAGES;
    assistant: { name: string };
    modules: { marketing: boolean; erpFinance: boolean };
    dineInSettings: typeof DEFAULT_DINE_IN_SETTINGS;
  };
  domain: { tenantId: string; host: string; kind: "STOREFRONT"; isPrimary: true } | null;
};

/** Tudo que a criação grava, e SÓ isso: nenhum produto, categoria, zona de entrega ou cliente de exemplo. */
export function buildTenantCreationPlan(input: CreateTenantInput, ids: { tenantId: string; passwordHash: string }): TenantCreationPlan {
  const loyalty = resolveLoyalty({ name: input.loyaltyProgramName, unitLabel: input.loyaltyUnitLabel, mode: input.loyaltyMode, icon: input.loyaltyIcon });
  const { modules, dineInEnabled } = storedModulesFromInput(input);
  return {
    tenant: {
      id: ids.tenantId,
      name: input.name,
      slug: input.slug,
      primaryColor: input.primaryColor,
      ...(input.backgroundColor ? { theme: { background: input.backgroundColor } } : {}),
      niche: input.niche,
      openingHours: STARTER_OPENING_HOURS,
      whiteLabel: false,
      loyaltyProgramName: loyalty.name,
      loyaltyUnitLabel: loyalty.unitLabel,
      loyaltyMode: loyalty.mode,
      loyaltyIcon: loyalty.icon,
      ...customerPortalFromInput(input),
    },
    owner: { tenantId: ids.tenantId, name: input.ownerName, email: input.ownerEmail, passwordHash: ids.passwordHash, role: "OWNER" },
    settings: {
      tenantId: ids.tenantId,
      openingHours: STARTER_OPENING_HOURS,
      botMessages: { ...DEFAULT_BOT_MESSAGES, attendantName: input.assistantName },
      assistant: { name: input.assistantName },
      modules,
      dineInSettings: { ...DEFAULT_DINE_IN_SETTINGS, enabled: dineInEnabled },
    },
    domain: input.host ? { tenantId: ids.tenantId, host: input.host, kind: "STOREFRONT", isPrimary: true } : null,
  };
}

/**
 * Aplica a cor de fundo ao tema guardado (`tenants.theme`) sem tocar nas outras cores. `undefined` = não mexe;
 * vazio = remove; tema sem mais nada vira nulo.
 */
export function themeWithBackground(current: unknown, background: string | undefined): Record<string, unknown> | null | undefined {
  if (background === undefined) return undefined;
  const base = current && typeof current === "object" ? { ...(current as Record<string, unknown>) } : {};
  delete base.background;
  if (background) base.background = background;
  return Object.keys(base).length > 0 ? base : null;
}
