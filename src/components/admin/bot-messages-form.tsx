"use client";

import { Bot, Loader2 } from "lucide-react";
import { useCallback, useState } from "react";

import { saveBotMessages } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_CLOSED_TEXT,
  DEFAULT_ATTENDANT_NAME,
  previewBotText,
  type BotMessages,
} from "@/core/store/bot-messages";

import { defaultCartCouponText, defaultCartText, defaultRatingText, defaultReopenText } from "@/core/store/niche";

import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { WhatsAppPreview } from "./whatsapp-preview";
import { useRunAction } from "./use-run-action";
import { storePhrases } from "@/core/store/store-article";

const inputCls = "border-slate-300 bg-white text-slate-900";
const textareaCls =
  "min-h-24 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-60";

type Draft = {
  attendantName: string;
  storePhrase: string;
  closedEnabled: boolean;
  closedText: string;
  reopenEnabled: boolean;
  reopenText: string;
  reopenDelayMinMin: string;
  reopenDelayMaxMin: string;
  abandonedEnabled: boolean;
  abandonedText: string;
  abandonedDelayMinMin: string;
  abandonedDelayMaxMin: string;
  cartEnabled: boolean;
  cartText: string;
  cartDelayMin: string;
  cartDelayMaxMin: string;
  cartCouponPercent: string;
  cartCouponValidHours: string;
  ratingEnabled: boolean;
  ratingText: string;
  ratingDelayMin: string;
  ratingGoogleMin: string;
};

const toDraft = (m: BotMessages): Draft => ({
  ...m,
  reopenDelayMinMin: String(m.reopenDelayMinMin),
  reopenDelayMaxMin: String(m.reopenDelayMaxMin),
  abandonedDelayMinMin: String(m.abandonedDelayMinMin),
  abandonedDelayMaxMin: String(m.abandonedDelayMaxMin),
  cartDelayMin: String(m.cartDelayMin),
  cartDelayMaxMin: String(m.cartDelayMaxMin),
  cartCouponPercent: String(m.cartCouponPercent),
  cartCouponValidHours: String(m.cartCouponValidHours),
  ratingDelayMin: String(m.ratingDelayMin),
  ratingGoogleMin: String(m.ratingGoogleMin),
});

const digits = (value: string) => value.replace(/\D/g, "").slice(0, 3);

function Block({
  title,
  description,
  enabled,
  onEnabled,
  children,
}: {
  title: string;
  description: string;
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200/80 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <Switch aria-label={title} checked={enabled} onCheckedChange={onEnabled} />
      </div>
      <div className={enabled ? "space-y-4" : "pointer-events-none space-y-4 opacity-50"} aria-disabled={!enabled}>
        {children}
      </div>
    </div>
  );
}

/** Configura as mensagens automáticas do bot: textos (vazio = padrão da casa) e quanto tempo espera para enviar. */
/** `storeName`: nome da loja, usado nas prévias no lugar da variável {loja}. */
export function BotMessagesForm({ messages, storeName, niche }: { messages: BotMessages; storeName?: string; niche?: string | null }) {
  /* Os textos de exemplo (e os padrões quando o campo fica em branco) seguem o nicho da loja. */
  const DEFAULT_REOPEN_TEXT = defaultReopenText(niche);
  const DEFAULT_CART_TEXT = defaultCartText(niche);
  const DEFAULT_CART_COUPON_TEXT = defaultCartCouponText(niche);
  const DEFAULT_RATING_TEXT = defaultRatingText(niche);
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [draft, setDraft] = useState<Draft>(toDraft(messages));

  const attendant = draft.attendantName.trim() || DEFAULT_ATTENDANT_NAME;
  const preview = (text: string, fallback: string, button?: string) => (
    <WhatsAppPreview text={previewBotText(text, fallback, attendant, storeName)} attendant={attendant} button={button} />
  );

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  function handleSave() {
    const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
    const payload = {
      ...draft,
      reopenDelayMinMin: num(draft.reopenDelayMinMin),
      reopenDelayMaxMin: num(draft.reopenDelayMaxMin),
      abandonedDelayMinMin: num(draft.abandonedDelayMinMin),
      abandonedDelayMaxMin: num(draft.abandonedDelayMaxMin),
      cartDelayMin: num(draft.cartDelayMin),
      cartDelayMaxMin: num(draft.cartDelayMaxMin),
      cartCouponPercent: num(draft.cartCouponPercent),
      cartCouponValidHours: num(draft.cartCouponValidHours),
      ratingDelayMin: num(draft.ratingDelayMin),
      ratingGoogleMin: num(draft.ratingGoogleMin),
    };
    if (
      [
        payload.reopenDelayMinMin,
        payload.reopenDelayMaxMin,
        payload.abandonedDelayMinMin,
        payload.abandonedDelayMaxMin,
        payload.cartDelayMin,
        payload.cartDelayMaxMin,
        payload.cartCouponPercent,
        payload.cartCouponValidHours,
        payload.ratingDelayMin,
        payload.ratingGoogleMin,
      ].some(Number.isNaN)
    ) {
      setError("Informe os tempos de espera em minutos (0 envia no próximo ciclo, em até 5 min).");
      return;
    }
    run(
      () => saveBotMessages(payload),
      () => setToast({ kind: "success", message: "Mensagens do bot salvas." }),
    );
  }

  const delayFields = (
    minKey: "reopenDelayMinMin" | "abandonedDelayMinMin" | "cartDelayMin",
    maxKey: "reopenDelayMaxMin" | "abandonedDelayMaxMin" | "cartDelayMaxMin",
  ) => (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <FormField label="Espera mínima" suffix="min">
        <Input className={inputCls} inputMode="numeric" value={draft[minKey]} onChange={(e) => set(minKey, digits(e.target.value))} />
      </FormField>
      <FormField label="Espera máxima" suffix="min" hint="O envio sai num momento sorteado entre os dois valores.">
        <Input className={inputCls} inputMode="numeric" value={draft[maxKey]} onChange={(e) => set(maxKey, digits(e.target.value))} />
      </FormField>
    </div>
  );

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Bot className="h-5 w-5 text-slate-400" /> Mensagens automáticas do bot
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Deixe o texto em branco para usar a mensagem padrão. Use <b>{"{nome}"}</b> para o primeiro nome do cliente
          , <b>{"{atendente}"}</b> para o nome da atendente, <b>{"{loja}"}</b> para o nome da loja e <b>{"{abertura}"}</b> para o próximo horário de abertura.
        </p>
      </div>

      <div className="grid max-w-3xl items-start gap-4 sm:grid-cols-2">
        <FormField label="Nome da atendente" hint="Como a IA se apresenta e o que {atendente} vira nos textos. Vazio = Malu.">
          <Input
            className={inputCls}
            value={draft.attendantName}
            maxLength={30}
            placeholder="Malu"
            onChange={(e) => set("attendantName", e.target.value)}
          />
        </FormField>
        <FormField
          label="Como citar a loja nos modelos"
          hint={`Entra nos avisos de pedido e nos modelos do WhatsApp. Escreva com o do/da/de. Vazio = "${storePhrases(storeName?.trim() || "sua loja").of}".`}
        >
          <Input
            className={inputCls}
            value={draft.storePhrase}
            maxLength={60}
            placeholder={`Ex.: ${storePhrases(storeName?.trim() || "Padaria Sol").of}`}
            onChange={(e) => set("storePhrase", e.target.value)}
          />
        </FormField>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Block
          title="Aviso de loja fechada"
          description="Resposta quando o cliente chama com a loja fechada."
          enabled={draft.closedEnabled}
          onEnabled={(v) => set("closedEnabled", v)}
        >
          <FormField
            label="Texto"
            hint={'{abertura} vira "Por enquanto abrimos hoje às 18h." (some quando não há horário previsto).'}
          >
            <textarea
              className={textareaCls}
              value={draft.closedText}
              onChange={(e) => set("closedText", e.target.value)}
              maxLength={600}
              placeholder={DEFAULT_CLOSED_TEXT}
            />
          </FormField>
          {preview(draft.closedText, DEFAULT_CLOSED_TEXT)}
        </Block>

        <Block
          title="Aviso de que abrimos"
          description="Enviado a quem chamou com a loja fechada, depois que ela abrir (inclusive abertura manual)."
          enabled={draft.reopenEnabled}
          onEnabled={(v) => set("reopenEnabled", v)}
        >
          <FormField label="Texto">
            <textarea
              className={textareaCls}
              value={draft.reopenText}
              onChange={(e) => set("reopenText", e.target.value)}
              maxLength={600}
              placeholder={`${DEFAULT_REOPEN_TEXT} (em branco: alterna entre 3 mensagens da casa)`}
            />
          </FormField>
          {draft.reopenText.trim() ? preview(draft.reopenText, DEFAULT_REOPEN_TEXT) : <p className="text-xs text-slate-500">Em branco: o bot alterna entre 3 mensagens da casa (sem prévia fixa).</p>}
          {delayFields("reopenDelayMinMin", "reopenDelayMaxMin")}
        </Block>

        <Block
          title="Convite para quem não pediu"
          description="Para quem puxou conversa com a loja aberta e não fez pedido."
          enabled={draft.abandonedEnabled}
          onEnabled={(v) => set("abandonedEnabled", v)}
        >
          <FormField label="Texto">
            <textarea
              className={textareaCls}
              value={draft.abandonedText}
              onChange={(e) => set("abandonedText", e.target.value)}
              maxLength={600}
              placeholder="Em branco: alterna entre 3 mensagens da casa"
            />
          </FormField>
          {draft.abandonedText.trim() ? preview(draft.abandonedText, "") : <p className="text-xs text-slate-500">Em branco: o bot alterna entre 3 mensagens da casa (sem prévia fixa).</p>}
          {delayFields("abandonedDelayMinMin", "abandonedDelayMaxMin")}
        </Block>
        <Block
          title="Carrinho abandonado"
          description="Para quem abriu o checkout, não finalizou o pedido e já conversou com a loja no WhatsApp."
          enabled={draft.cartEnabled}
          onEnabled={(v) => set("cartEnabled", v)}
        >
          <FormField
            label="Texto"
            hint={"{cupom} e {desconto} só valem quando o cupom está ligado (desconto maior que 0)."}
          >
            <textarea
              className={textareaCls}
              value={draft.cartText}
              onChange={(e) => set("cartText", e.target.value)}
              maxLength={600}
              placeholder={`${DEFAULT_CART_TEXT} (com cupom: ${DEFAULT_CART_COUPON_TEXT})`}
            />
          </FormField>
          {preview(draft.cartText, Number(draft.cartCouponPercent) > 0 ? DEFAULT_CART_COUPON_TEXT : DEFAULT_CART_TEXT, "Finalizar pedido")}
          {delayFields("cartDelayMin", "cartDelayMaxMin")}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField label="Cupom de desconto" suffix="%" hint="0 = lembrete sem cupom. Máximo 50%.">
              <Input
                className={inputCls}
                inputMode="numeric"
                value={draft.cartCouponPercent}
                onChange={(e) => set("cartCouponPercent", digits(e.target.value))}
              />
            </FormField>
            <FormField label="Validade do cupom" suffix="h">
              <Input
                className={inputCls}
                inputMode="numeric"
                value={draft.cartCouponValidHours}
                onChange={(e) => set("cartCouponValidHours", digits(e.target.value))}
              />
            </FormField>
          </div>
        </Block>

        <Block
          title="Avaliação pós-entrega"
          description="Pede a nota de 1 a 5 depois que o pedido é entregue. Notas altas vão para o Google; baixas chamam a equipe."
          enabled={draft.ratingEnabled}
          onEnabled={(v) => set("ratingEnabled", v)}
        >
          <FormField label="Texto do pedido de nota" hint="As opções de 1 a 5 aparecem numa lista logo abaixo do texto.">
            <textarea
              className={textareaCls}
              value={draft.ratingText}
              onChange={(e) => set("ratingText", e.target.value)}
              maxLength={600}
              placeholder={DEFAULT_RATING_TEXT}
            />
          </FormField>
          {preview(draft.ratingText, DEFAULT_RATING_TEXT, "Escolher nota (1 a 5)")}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField label="Espera após a entrega" suffix="min">
              <Input className={inputCls} inputMode="numeric" value={draft.ratingDelayMin} onChange={(e) => set("ratingDelayMin", digits(e.target.value))} />
            </FormField>
            <FormField label="Convidar ao Google a partir da nota" hint="De 1 a 5. Padrão: 4.">
              <Input className={inputCls} inputMode="numeric" value={draft.ratingGoogleMin} onChange={(e) => set("ratingGoogleMin", digits(e.target.value).slice(0, 1))} />
            </FormField>
          </div>
        </Block>
      </div>

      <p className="text-xs text-slate-500">
        Os envios são conferidos a cada 5 minutos, então a espera real pode passar até 5 min do valor escolhido. O aviso de
        abertura só sai com a loja aberta, e é cancelado se o cliente voltar a falar, pedir ou pedir para parar. O lembrete de
        carrinho sai no máximo uma vez a cada 24 h por cliente, só com a loja aberta e dentro de 24 h da última mensagem dele. A avaliação só é pedida a quem conversou com a loja nas últimas 24 h.
      </p>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error ? <p className="mr-auto text-sm font-medium text-red-600">{error}</p> : null}
        <Button onClick={handleSave} disabled={isPending}>
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Salvar mensagens
        </Button>
      </div>
    </section>
  );
}
