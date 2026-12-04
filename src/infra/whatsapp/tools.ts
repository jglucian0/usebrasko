import { and, eq, gte, like, or } from "drizzle-orm";

import { db } from "@/infra/db";
import { loadCatalog } from "@/infra/db/queries";
import { whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { formatCents } from "@/lib/utils";

import type { GeminiFunctionDeclaration } from "./gemini";
import { getCustomerContext } from "./customer-context";
import { repeatLastOrder } from "./repeat-order";
import { REVIEW_SENT_MARKER } from "./start-flow";
import { cancelUnpaidOrderTool } from "./cancel-order";
import { setDeliveryAndPaymentTool, updateCartTool } from "./draft-flow";
import { escalateForToday, requestHumanHandoff } from "./handoff";
import { stripUrlsAndMarkdownLinks } from "./sanitizer";
import { signWhatsAppToken } from "./session-token";
import { appUrl, getTenantId, type ToolContext } from "./shared";
import { errorSummary } from "./log";
import { currentWaTenantId, sessionWhere } from "@/infra/whatsapp/tenant-data";
import { buildBotBrand } from "@/core/store/bot-brand";
import { loadReviewUrl } from "./review-link";
import { loadStoreVoice } from "./store-voice";
import { getCachedMenu } from "@/lib/cache/store-cache";

export { getCustomerContext };
export type { CustomerContext } from "./customer-context";
export { HANDOFF_MINUTES, requestHumanHandoff } from "./handoff";

/* ------------------------------------------------------------------ */
/* 2. Cardápio (pré-carregado, em cache por loja)                       */
/* ------------------------------------------------------------------ */

type MenuCategory = {
  name: string;
  products: {
    id: string;
    name: string;
    description: string | null;
    priceCents: number;
    price: string;
    addonGroups: {
      name: string;
      minSelections: number;
      maxSelections: number;
      addons: { id: string; name: string; priceCents: number; price: string; maxQuantity: number }[];
    }[];
  }[];
};

/** Memória curta do próprio isolate, na frente do cache da loja (R2). */
export const MENU_CACHE_MS = 60_000;
type Menu = Awaited<ReturnType<typeof buildMenu>>;
/** Uma entrada por loja: o cardápio de uma nunca serve para outra. */
const menuCache = new Map<string, { at: number; menu: Menu }>();
export function resetMenuCache(): void {
  menuCache.clear();
}

/** Cardápio ativo da loja desta conversa. */
export async function getAvailableMenu(now: number = Date.now()): Promise<Menu> {
  const tenantId = await getTenantId();
  if (!tenantId) return { categories: [] };
  const hit = menuCache.get(tenantId);
  if (hit && now - hit.at < MENU_CACHE_MS) return hit.menu;
  const menu = await buildMenu(tenantId);
  // Cardápio vazio (falha) não é cacheado.
  if (menu.categories.length > 0) menuCache.set(tenantId, { at: now, menu });
  return menu;
}

async function loadMenuCatalog(tenantId: string) {
  try {
    return await getCachedMenu(tenantId);
  } catch {
    return loadCatalog(tenantId); // sem o cache do Next (testes, scripts) ou com ele indisponível
  }
}

async function buildMenu(tenantId: string): Promise<{ categories: MenuCategory[] }> {
  const catalog = await loadMenuCatalog(tenantId);
  return {
    categories: catalog
      .map((c) => ({
        name: c.name,
        products: c.products
          .filter((p) => p.isAvailable)
          .map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            priceCents: p.priceCents,
            price: formatCents(p.priceCents),
            addonGroups: p.addonGroups
              .map((g) => ({
                name: g.name,
                minSelections: g.minSelections,
                maxSelections: g.maxSelections,
                addons: g.addons
                  .filter((a) => a.isAvailable)
                  .map((a) => ({
                    id: a.id,
                    name: a.name,
                    priceCents: a.priceCents,
                    price: formatCents(a.priceCents),
                    maxQuantity: a.maxQuantity,
                  })),
              }))
              .filter((g) => g.addons.length > 0),
          })),
      }))
      .filter((c) => c.products.length > 0),
  };
}

/* Itens já escolhidos pelo cliente (ex.: no Cardápio Rápido), com nomes e ids reais. */
export async function getDraftCart(phone: string) {
  const tenantId = await getTenantId();
  const [session] = tenantId ? await db.select().from(whatsappSessions).where(sessionWhere(tenantId, phone)).limit(1) : [];
  const draft = session?.draftCart;
  if (!tenantId || !draft || draft.length === 0) return { hasDraft: false };

  const products = new Map((await loadCatalog(tenantId)).flatMap((c) => c.products).map((p) => [p.id, p]));
  return {
    hasDraft: true,
    items: draft.map((i) => {
      const product = products.get(i.productId);
      const addonNames = new Map(product?.addonGroups.flatMap((g) => g.addons).map((a) => [a.id, a.name]) ?? []);
      return {
        productId: i.productId,
        name: product?.name ?? "Item indisponível",
        quantity: i.quantity,
        notes: i.notes ?? null,
        addons: (i.addons ?? []).map((a) => ({
          addonId: a.addonId,
          name: addonNames.get(a.addonId) ?? "Adicional",
          quantity: a.quantity,
        })),
      };
    }),
    hasDeliveryAddress: !!session?.deliveryAddress,
  };
}

/* ------------------------------------------------------------------ */
/* 3. generateQuickMenuLink                                            */
/* ------------------------------------------------------------------ */

export function generateQuickMenuLink(phone: string, validMinutes = 30): { url: string } {
  const token = signWhatsAppToken({ phone, purpose: "QUICK_MENU" }, validMinutes);
  return { url: `${appUrl()}/cardapio-rapido?token=${encodeURIComponent(token)}` };
}

/* ------------------------------------------------------------------ */
/* Declarações para o Gemini + despacho                                */
/* ------------------------------------------------------------------ */

/** O telefone NUNCA é parâmetro exposto ao modelo: vem da conversa (evita consultar dados de terceiros). */
export const TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: "getDraftCart",
    description: "Itens que o cliente já escolheu (por exemplo, pelo Cardápio Rápido), com ids reais.",
  },
  {
    name: "sendQuickMenu",
    description:
      'Anexa o botão "Cardápio Rápido" à sua resposta. É o ÚNICO jeito de pedir: use quando o cliente quiser pedir ou ver o cardápio, ou aceitar sua oferta. Dúvida (combo, ingrediente, entrega, horário) se responde antes, em texto. NUNCA em saudação pura. O messageText é a sua resposta completa e a única mensagem do turno.',
    parameters: {
      type: "object",
      properties: {
        messageText: {
          type: "string",
          description:
            'Sua resposta completa, de 1 a 3 linhas, natural e ligada ao que o cliente disse (ex.: "Boa escolha! É só tocar aqui embaixo, escolher e finalizar 👇"). Sem link nem Markdown.',
        },
      },
      required: ["messageText"],
    },
  },
  {
    name: "escalateToHuman",
    description:
      "Use quando o cliente INSISTE em pedir itens pelo chat mesmo depois de você enviar o Cardápio Rápido, ou quando você não entendeu o que ele quer. O bot para de responder esse cliente pelo resto do dia e a equipe é avisada no painel. NÃO escreva nenhum texto ao cliente neste turno.",
    parameters: { type: "object", properties: { reason: { type: "string", description: "Motivo curto para a equipe." } }, required: ["reason"] },
  },
  {
    name: "cancelUnpaidOrder",
    description:
      "Cancela o pedido do cliente que AINDA NÃO FOI PAGO (aguardando pagamento) e libera a sessão para um novo pedido; o bot segue ativo. Se o pedido já foi pago ou está em preparo/entrega, passa automaticamente para um atendente humano. O telefone é o da conversa.",
    parameters: {
      type: "object",
      properties: { reason: { type: "string", description: "Motivo do cancelamento, nas palavras do cliente." } },
      required: ["reason"],
    },
  },
  {
    name: "sendReviewRequest",
    description:
      "Use quando o cliente ELOGIAR ou der feedback POSITIVO sobre a comida ou o atendimento (ex.: 'estava delicioso'). Anexa o botão de avaliação no Google à sua resposta. Não use em reclamação (use requestHumanHandoff) nem em simples 'obrigado'.",
    parameters: {
      type: "object",
      properties: { messageText: { type: "string", description: "Agradecimento curto e convite para avaliar, sem link. É a única mensagem do turno." } },
      required: ["messageText"],
    },
  },
  {
    name: "repeatLastOrder",
    description:
      "Use quando o cliente cadastrado pedir para REPETIR o último pedido ('o de sempre', 'o mesmo de ontem'). O sistema confere os itens no cardápio atual e envia o botão para finalizar. Não escreva outra mensagem.",
  },
  {
    name: "requestHumanHandoff",
    description:
      "Passa a conversa para um atendente humano (pausa o bot por 30 min). Use em reclamações, problemas com pedido já feito, pedidos fora do comum ou quando o cliente pedir uma pessoa.",
    parameters: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
    },
  },
];

type Args = Record<string, unknown>;

/**
 * Gera o token assinado e arma o botão nativo cta_url. O texto do botão é o `messageText` da IA,
 * higienizado (nunca URL/Markdown); a URL real nunca vai ao texto nem ao modelo.
 */
export function sendQuickMenuTool(
  ctx: ToolContext,
  input: { messageText?: unknown },
): { sent: true; note: string } | { sent: false; error: string } {
  const bodyText = typeof input.messageText === "string" ? stripUrlsAndMarkdownLinks(input.messageText) : "";
  if (!bodyText) {
    return { sent: false, error: "Informe messageText: uma frase curta e natural, sem link, para o corpo do botão." };
  }
  const { url } = generateQuickMenuLink(ctx.phone);
  ctx.cta = { buttonText: "Cardápio Rápido", url, bodyText, kind: "MENU" };
  return { sent: true, note: "O botão com o seu messageText já será enviado. Não escreva outra mensagem." };
}

/** Como a casa fala no pedido de avaliação (texto próprio de cada loja). */
async function loadReviewBrand(tenantId: string) {
  const voice = await loadStoreVoice(tenantId);
  return { brand: buildBotBrand({ name: voice.name, flagship: voice.flagship, niche: voice.niche }) };
}

/**
 * Elogio do cliente: o botão de avaliação vai na MESMA mensagem do agradecimento.
 * No máximo uma vez por cliente a cada 30 dias (contando o convite feito depois da nota).
 */
export async function sendReviewRequestTool(ctx: ToolContext, input: { messageText?: unknown } = {}): Promise<{ attached: boolean; note: string }> {
  if (ctx.cta) return { attached: false, note: "Já há um botão nesta resposta. Apenas agradeça." };
  const tenantId = await currentWaTenantId();
  // Só o link de avaliação da página de links da própria loja: sem ele, apenas o agradecimento.
  const reviewUrl = await loadReviewUrl(tenantId);
  if (!reviewUrl) return { attached: false, note: "Esta loja não tem link de avaliação cadastrado. Apenas agradeça o elogio com carinho." };
  const { brand } = await loadReviewBrand(tenantId);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [already] = await db
    .select({ id: whatsappMessages.id })
    .from(whatsappMessages)
    .where(
      and(
        eq(whatsappMessages.tenantId, tenantId),
        eq(whatsappMessages.phone, ctx.phone),
        eq(whatsappMessages.role, "assistant"),
        gte(whatsappMessages.createdAt, since),
        or(
          like(whatsappMessages.content, `%${REVIEW_SENT_MARKER}%`),
          // Formatos antigos: URL no texto, só o corpo fixo, ou o convite enviado junto da nota.
          like(whatsappMessages.content, `%${reviewUrl}%`),
          eq(whatsappMessages.content, brand.reviewMessage),
          like(whatsappMessages.content, "%avaliação no Google%"),
        ),
      ),
    )
    .limit(1);
  if (already) return { attached: false, note: "O pedido de avaliação já foi enviado a este cliente. Apenas agradeça." };

  const text = typeof input.messageText === "string" ? stripUrlsAndMarkdownLinks(input.messageText) : "";
  ctx.cta = { kind: "REVIEW", buttonText: "Avaliar no Google", url: reviewUrl, bodyText: text || brand.reviewMessage, fallbackText: brand.reviewMessage };
  return { attached: true, note: "O botão de avaliação sai junto do seu messageText. Não escreva outra mensagem." };
}

/** Executa uma tool no servidor. O fechamento do pedido NÃO é tool: o backend o dispara no fim do turno. */
export async function executeTool(ctx: ToolContext, name: string, args: Args = {}): Promise<Record<string, unknown>> {
  try {
    switch (name) {
      case "getDraftCart":
        return { ...(await getDraftCart(ctx.phone)) };
      case "sendQuickMenu":
        return sendQuickMenuTool(ctx, args);
      case "updateCart":
        return { ...(await updateCartTool(ctx, args)) };
      // Fora de TOOL_DECLARATIONS: o chat não coleta mais endereço (é o Cardápio Rápido). Mantida só para a lógica de endereço reutilizada.
      case "setDeliveryAndPayment":
        return { ...(await setDeliveryAndPaymentTool(ctx, args)) };
      case "escalateToHuman":
        ctx.silent = true;
        await escalateForToday(ctx.phone, String(args.reason ?? ""));
        return { ok: true, note: "Um atendente humano assume. Não escreva nada ao cliente." };
      case "cancelUnpaidOrder":
        return { ...(await cancelUnpaidOrderTool({ phone: ctx.phone, reason: String(args.reason ?? "") })) };
      case "sendReviewRequest":
        return { ...(await sendReviewRequestTool(ctx, args)) };
      case "repeatLastOrder": {
        const body = await repeatLastOrder(ctx, await getCustomerContext(ctx.phone));
        return body
          ? { sent: true, note: "O resumo do pedido com o botão para finalizar já será enviado. Não escreva outra mensagem." }
          : { sent: false, error: "Não deu para repetir (sem pedido anterior ou item fora do cardápio). Ofereça o cardápio com sendQuickMenu." };
      }
      case "requestHumanHandoff":
        return { ...(await requestHumanHandoff(ctx.phone, String(args.reason ?? ""))) };
      default:
        return { error: `Ferramenta desconhecida: ${name}` };
    }
  } catch (error) {
    console.error("[whatsapp-bot] falha na ferramenta", name, errorSummary(error));
    return { error: "Falha interna ao executar a ferramenta. Tente de novo ou chame um atendente." };
  }
}
