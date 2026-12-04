import { renderKnowledge } from "@/core/store/bot-knowledge";
import { buildBotBrand, type BotBrand } from "@/core/store/bot-brand";
import type { BotPersona } from "@/core/store/bot-persona";
import { getStoreStatus, DEFAULT_TIME_ZONE, type OpeningHours } from "@/core/store/opening-hours";
import { effectiveMinOrderCents } from "@/core/store/min-order";
import { db } from "@/infra/db";
import { loadStoreSettings, type StoreSettingsRow } from "@/infra/db/store-settings";
import { milesRewards, tenants } from "@/infra/db/schema";
import { loadMilesConfig } from "@/infra/miles/config";
import { formatCents } from "@/lib/utils";
import { and, asc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { getTenantId } from "./shared";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache/cache-tags";
import { isPassportBrand, PASSPORT_BOT } from "@/core/themes/passport-travel/identity";

/** Situação operacional da loja, já em texto, para o prompt do atendente. */
export type StoreContext = {
  statusText: string;
  rulesText: string;
  /** Programa de milhas real (nunca inventar). */
  milesText?: string;
  /** Base de conhecimento escrita pela loja no painel (uma linha por informação); ausente = vazia. */
  knowledgeText?: string;
  /** Nome da loja (variável {loja} dos textos automáticos). */
  storeName?: string;
  /** Como a atendente fala da loja (nome, nicho, cidade, programa de fidelidade). Ausente = texto neutro. */
  brand?: BotBrand;
  /** Personalidade da atendente configurada no painel (ausente = padrão). */
  persona?: BotPersona;
  /** Nome da atendente configurado no painel (ausente = "Malu"). */
  attendantName?: string;
  /** Horário da grade para hoje ("das 18h às 23h30" | "hoje não abrimos"). */
  todayHours?: string;
  /** Aviso de loja fechada configurado no painel (ausente = padrão da casa). */
  closedMessage?: { enabled: boolean; text: string; /** Frase com o horário normal de abertura ("Por enquanto abrimos hoje às 18h."), se houver. */ opens?: string };
};

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const SHORT_DAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** "18:30" -> "18h30", "18:00" -> "18h". */
export function formatClock(time: string): string {
  const [h, m] = time.split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

function localClock(now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DEFAULT_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return { day: SHORT_DAY[get("weekday")] ?? 0, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** Próxima abertura a partir de agora: "hoje às 18h30", "amanhã às 18h" ou "na terça-feira às 18h". */
export function nextOpeningText(openingHours: OpeningHours, now: Date = new Date()): string | null {
  const { day, minutes } = localClock(now);
  for (let offset = 0; offset < 7; offset++) {
    const d = openingHours[String((day + offset) % 7) as keyof OpeningHours];
    if (!d?.enabled) continue;
    if (offset === 0 && toMinutes(d.open) <= minutes) continue; // a janela de hoje já começou/passou
    const when = offset === 0 ? "hoje" : offset === 1 ? "amanhã" : `na ${WEEKDAYS[(day + offset) % 7]}`;
    return `${when} às ${formatClock(d.open)}`;
  }
  return null;
}

/** Horário em que a janela atual fecha (considera a que virou a madrugada), ex.: "23h30". */
function closingTimeNow(openingHours: OpeningHours, now: Date): string | null {
  const { day, minutes } = localClock(now);
  const today = openingHours[String(day) as keyof OpeningHours];
  if (today?.enabled && toMinutes(today.open) <= minutes && (toMinutes(today.close) > minutes || toMinutes(today.close) < toMinutes(today.open))) {
    return formatClock(today.close);
  }
  const yesterday = openingHours[String((day + 6) % 7) as keyof OpeningHours];
  return yesterday?.enabled && toMinutes(yesterday.open) > toMinutes(yesterday.close) ? formatClock(yesterday.close) : null;
}

/**
 * Horário NORMAL de abertura (da grade de horários), mesmo com a loja pausada à mão.
 * Pausa durante o expediente: devolve a janela de hoje; fora dele: a próxima abertura.
 */
export function normalOpeningNote(openingHours: OpeningHours, now: Date = new Date()): string | null {
  const scheduled = getStoreStatus({ openingHours, isOpenOverride: null, now });
  if (!scheduled.isOpen) {
    const next = nextOpeningText(openingHours, now);
    return next ? `Por enquanto abrimos ${next}.` : null;
  }
  const { day } = localClock(now);
  const today = openingHours[String(day) as keyof OpeningHours];
  return today?.enabled ? `Nosso horário normal de hoje é das ${formatClock(today.open)} às ${formatClock(today.close)}.` : null;
}

/** Janela de hoje na grade de horários. */
export function describeTodayHours(openingHours: OpeningHours, now: Date = new Date()): string {
  const today = openingHours[String(localClock(now).day) as keyof OpeningHours];
  return today?.enabled ? `das ${formatClock(today.open)} às ${formatClock(today.close)}` : "hoje não abrimos";
}

export function describeStoreStatus(
  settings: Pick<StoreSettingsRow, "openingHours" | "isOpenOverride">,
  now: Date = new Date(),
): string {
  const status = getStoreStatus({ openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride, now });
  if (status.reason === "MANUALLY_CLOSED") {
    const normal = normalOpeningNote(settings.openingHours, now);
    return `Fechada agora (pausa da loja), sem previsão exata de volta.${normal ? ` ${normal}` : ""}`;
  }
  if (status.isOpen) {
    const closes = status.reason === "OPEN" ? closingTimeNow(settings.openingHours, now) : null;
    return closes ? `Aberta agora, fechamos às ${closes}.` : "Aberta agora.";
  }
  const next = nextOpeningText(settings.openingHours, now);
  return next ? `Fechada agora, abrimos ${next}.` : "Fechada agora (sem horário de abertura cadastrado).";
}

export function describeStoreRules(settings: StoreSettingsRow, minOrderCents: number, flagship = false): string {
  const rules = settings.deliveryRules;
  const pickup = settings.hasPhysicalAddress !== false;
  const fees = rules.bands.map((b) => b.feeCents);
  const feeText = fees.length > 0 ? `frete por distância (de ${formatCents(Math.min(...fees))} a ${formatCents(Math.max(...fees))})` : "frete por distância";
  return [
    "Atendemos só pedidos para agora (não há pedidos agendados).",
    `Tempo médio: cerca de ${settings.estimatedDeliveryMinutes} min (entrega e retirada).`,
    rules.city.trim()
      ? `Entrega só em ${rules.city.replace(/\s*-\s*[A-Z]{2}$/i, "")}, até ${rules.maxRadiusKm} km, ${feeText}${pickup ? "; também há retirada na loja" : ""}.`
      : "Área de entrega ainda não cadastrada: não prometa entrega, confirme com a equipe.",
    pickup ? "" : "Não há retirada no balcão: só entrega.",
    `Pedido mínimo para entrega: ${formatCents(minOrderCents)}${pickup ? " (retirada sem mínimo)" : ""}.`,
    flagship
      ? PASSPORT_BOT.paymentRules
      : "Formas de pagamento: só cite as que estiverem na base de conhecimento ou no cardápio digital; na dúvida, confirme com a equipe.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Regras REAIS do programa de milhas, para a atendente responder sem inventar. */
async function describeMiles(tenantId: string, unit = "milhas"): Promise<string> {
  const config = await loadMilesConfig(tenantId);
  if (!config.enabled) return `O programa de ${unit} está desligado no momento: não prometa nem explique ${unit}.`;
  const rewards = await db
    .select({ name: milesRewards.name, milesCost: milesRewards.milesCost })
    .from(milesRewards)
    .where(and(eq(milesRewards.tenantId, tenantId), eq(milesRewards.isActive, true)))
    .orderBy(asc(milesRewards.milesCost))
    .limit(6);
  const list = rewards.length > 0 ? ` Recompensas: ${rewards.map((r) => `${r.name} (${r.milesCost} ${unit})`).join(", ")}.` : "";
  return `Programa de ${unit} ATIVO: cada R$ 1 em itens de pedido pago rende ${config.milesPerReal} ${unit} (a taxa de entrega não conta). As ${unit} chegam depois do pagamento, valem ${config.validityMonths} meses e são trocadas por cupons de desconto na página "Minhas ${unit}" do site (entrando com a conta).${list}`;
}

/** O que a atendente precisa da loja, sem nada que dependa do relógio (por isso pode ficar em cache). */
async function readStoreData(tenantId: string) {
  const [settings, [tenant]] = await Promise.all([
    loadStoreSettings(tenantId),
    db
      .select({
        minOrderCents: tenants.minOrderCents,
        name: tenants.name,
        slug: tenants.slug,
        niche: tenants.niche,
        loyaltyProgramName: tenants.loyaltyProgramName,
        loyaltyUnitLabel: tenants.loyaltyUnitLabel,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1),
  ]);
  if (!settings) return null;
  const flagship = isPassportBrand(tenant?.slug);
  const brand = buildBotBrand({
    name: tenant?.name,
    flagship,
    niche: tenant?.niche,
    city: settings.deliveryRules?.city,
    storePhrase: settings.botMessages.storePhrase,
    loyalty: { programName: tenant?.loyaltyProgramName, unitLabel: flagship ? "milhas" : tenant?.loyaltyUnitLabel },
  });
  const milesText = (await describeMiles(tenantId, brand.loyalty.unit).catch(() => undefined)) ?? null;
  const { openingHours, isOpenOverride, estimatedDeliveryMinutes, deliveryRules, hasPhysicalAddress, botMessages, botKnowledge, botPersona } = settings;
  return {
    settings: { openingHours, isOpenOverride, estimatedDeliveryMinutes, deliveryRules, hasPhysicalAddress, botMessages, botKnowledge, botPersona },
    tenant: tenant ?? null,
    brand,
    milesText,
  };
}

/** Mesma leitura pelo cache da loja (tag `store-config`, invalidada pelo painel): a conversa não espera o banco. */
async function loadStoreData(tenantId: string) {
  try {
    return await unstable_cache(() => readStoreData(tenantId), ["bot-store", tenantId], {
      tags: [CACHE_TAGS.storeConfig],
      revalidate: CACHE_TTL_SECONDS.storeConfig,
    })();
  } catch {
    return readStoreData(tenantId); // sem o cache do Next (testes, scripts) ou com ele indisponível
  }
}

/** Situação da loja agora: dados em cache, status e horários calculados pelo relógio a cada turno. */
export async function loadStoreContext(now: Date = new Date()): Promise<StoreContext | null> {
  const tenantId = await getTenantId();
  if (!tenantId) return null;
  const data = await loadStoreData(tenantId);
  if (!data) return null;
  const { settings, tenant, brand, milesText } = data;
  const knowledge = renderKnowledge(settings.botKnowledge);
  return {
    statusText: describeStoreStatus(settings, now),
    ...(settings.openingHours ? { todayHours: describeTodayHours(settings.openingHours, now) } : {}),
    attendantName: settings.botMessages.attendantName,
    persona: settings.botPersona,
    brand,
    ...(tenant?.name ? { storeName: tenant.name } : {}),
    closedMessage: {
      enabled: settings.botMessages.closedEnabled,
      text: settings.botMessages.closedText,
      opens: normalOpeningNote(settings.openingHours, now) ?? undefined,
    },
    rulesText: describeStoreRules(settings as StoreSettingsRow, effectiveMinOrderCents(tenant?.minOrderCents ?? 0), brand.flagship),
    ...(milesText ? { milesText } : {}),
    ...(knowledge ? { knowledgeText: knowledge } : {}),
  };
}
