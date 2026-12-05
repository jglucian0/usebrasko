/**
 * Um turno da atendente de UMA loja, para o operador conferir resposta e tempo: usa as mesmas regras e o mesmo prompt
 * do atendimento real, sem enviar nada, sem gravar nada e sem executar ferramentas.
 */
import { applyEmojiPolicy, DEFAULT_PERSONA } from "@/core/store/bot-persona";
import { buildSystemPrompt, cannedReply, toGeminiHistory, type TurnContext } from "@/infra/whatsapp/agent";
import { tenantBaseUrl } from "@/infra/whatsapp/channel";
import type { GeminiContent, GeminiPart, GeminiRequest } from "@/infra/whatsapp/gemini";
import { generateContent } from "@/infra/whatsapp/gemini-client";
import { greetingForHour, resolveGreetingMode } from "@/infra/whatsapp/greeting";
import { debounceFor, isDirectMenuBatch } from "@/infra/whatsapp/intent";
import { findLeakedToolCall, stripLeakedToolCalls, stripRepeatedGreeting, stripUrlsAndMarkdownLinks } from "@/infra/whatsapp/sanitizer";
import { cycleStartAt, selectCycleMessages, type CycleInput } from "@/infra/whatsapp/session-rules";
import { buildDirectMenuReply, MENU_BUTTON_BODY, MENU_SENT_MARKER, shouldAttachMenu, stripSentMarkers } from "@/infra/whatsapp/start-flow";
import { loadStoreContext } from "@/infra/whatsapp/store-context";
import { runWithTenantScope } from "@/infra/whatsapp/tenant-scope";
import { getAvailableMenu, TOOL_DECLARATIONS } from "@/infra/whatsapp/tools";
import type { InboundMessage } from "@/infra/whatsapp/webhook";

export type SimulatorLine = { role: "user" | "assistant"; content: string; at: number };

export type SimulatedTurn = {
  reply: string;
  /** Rótulo do botão que iria junto, se houver. */
  button: string | null;
  /** O que vai para o histórico (com a marca do botão). */
  historyContent: string;
  route: "fast_menu" | "canned" | "ai";
  /** Início do atendimento atual: o que é anterior não vai para a atendente. */
  cycleStartAt: number;
  timings: { debounceMs: number; cacheMs: number; llmMs: number; totalMs: number };
};

type Deps = { generate: (req: GeminiRequest) => Promise<GeminiContent | null> };

const MENU_LABEL = "Cardápio Rápido";
const REVIEW_LABEL = "Avaliar no Google";
const MAX_ROUNDS = 3;

export async function simulateTurn(
  tenantId: string,
  input: { text: string; history: SimulatorLine[]; now: Date },
  deps: Deps = { generate: generateContent },
): Promise<SimulatedTurn> {
  const baseUrl = (await tenantBaseUrl(tenantId)) ?? undefined;
  return runWithTenantScope({ tenantId, baseUrl }, () => run(input, deps));
}

async function run({ text, history, now }: { text: string; history: SimulatorLine[]; now: Date }, deps: Deps): Promise<SimulatedTurn> {
  const startedAt = Date.now();
  const message: InboundMessage = { wamid: "simulador", phone: "5500900000000", mediaType: "text", content: text, raw: {} };
  const [menu, store] = await Promise.all([getAvailableMenu(), loadStoreContext(now)]);
  const cacheMs = Date.now() - startedAt;

  const rows = [...history].sort((a, b) => b.at - a.at).map((l) => ({ role: l.role, content: l.content, createdAt: new Date(l.at) }));
  const cycle: CycleInput = { sessionStartedAt: null, now };
  const mode = resolveGreetingMode(rows[0]?.createdAt ?? null, cycleStartAt(cycle), now);
  const said = selectCycleMessages(rows, cycle).filter((r) => r.role === "assistant").map((r) => r.content);
  const context: TurnContext = {
    customer: { isRegistered: false },
    session: { state: "IDLE", draftCart: null, deliveryAddress: null, addressConfirmed: false, paymentMethod: null, nextStep: "CART", sessionStartedAt: null },
    menu,
    store,
  };
  const emojis = store?.persona?.emojis ?? DEFAULT_PERSONA.emojis;
  const open = !!store && !/fechad/i.test(store.statusText);
  let llmMs = 0;

  const done = (reply: string, button: string | null, route: SimulatedTurn["route"]): SimulatedTurn => ({
    reply: applyEmojiPolicy(reply, emojis, false),
    button,
    historyContent: button === MENU_LABEL ? `${reply}\n${MENU_SENT_MARKER}` : reply,
    route,
    cycleStartAt: cycleStartAt(cycle).getTime(),
    timings: { debounceMs: debounceFor(message), cacheMs, llmMs, totalMs: Date.now() - startedAt },
  });

  if (open && isDirectMenuBatch([message])) {
    const reply = buildDirectMenuReply({ greeting: greetingForHour(now), mode, brand: store.brand, attendant: store.attendantName?.trim() || undefined, sent: said });
    return done(reply, MENU_LABEL, "fast_menu");
  }
  const canned = cannedReply([message], context, mode);
  if (canned) return done(canned, null, "canned");

  const clean = (value: string) => {
    const noLinks = stripUrlsAndMarkdownLinks(stripSentMarkers(stripLeakedToolCalls(value)));
    return applyEmojiPolicy(stripRepeatedGreeting(noLinks, mode) || noLinks, emojis, true).trim();
  };
  const contents: GeminiContent[] = [...toGeminiHistory(rows, cycle), { role: "user", parts: [{ text }] }];
  const systemInstruction = buildSystemPrompt({ now, greetingMode: mode, context, recentReplies: said });

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const askedAt = Date.now();
    const content = await deps.generate({ systemInstruction, contents, functionDeclarations: TOOL_DECLARATIONS });
    llmMs += Date.now() - askedAt;
    const parts = content?.parts ?? [];
    const calls = parts.filter((p) => p.functionCall);
    if (calls.length === 0) {
      const raw = parts.map((p) => p.text ?? "").join("");
      const leak = findLeakedToolCall(raw);
      if (leak?.tool === "sendQuickMenu") {
        return done(clean([leak.before, leak.messageText].filter(Boolean).join("\n\n")) || MENU_BUTTON_BODY, MENU_LABEL, "ai");
      }
      const reply = clean(raw);
      if (!reply) break;
      const attach = shouldAttachMenu({ reply, storeOpen: open, hasActiveOrder: false, menuSentRecently: false });
      return done(reply, attach ? MENU_LABEL : null, "ai");
    }
    const responses: GeminiPart[] = [];
    for (const part of calls) {
      const { name, args } = part.functionCall!;
      const messageText = clean(typeof args?.messageText === "string" ? args.messageText : "");
      if (name === "sendQuickMenu") return done(messageText || MENU_BUTTON_BODY, MENU_LABEL, "ai");
      if (name === "sendReviewRequest") return done(messageText || "(agradecimento com o botão de avaliação)", REVIEW_LABEL, "ai");
      if (name === "escalateToHuman") return done("(sem resposta: a conversa passaria para a equipe)", null, "ai");
      responses.push({ functionResponse: { name, response: { ok: true, note: "Simulação: a ação não é executada. Responda ao cliente." } } });
    }
    contents.push(content!, { role: "user", parts: responses });
  }
  throw new Error("O modelo não devolveu resposta de texto.");
}
