/**
 * Formato EXATO das mensagens enviadas à Cloud API da Meta (sem `messaging_product`). Regra PURA, usada pelo cliente de
 * envio e pelo simulador do operador: o que se vê no simulador é o que sai.
 */
export const WHATSAPP_LIMITS = { text: 4096, body: 1024, buttonTitle: 20, buttonId: 256 } as const;

/** Corta por pontos de código (não parte emoji ao meio); com `ellipsis`, o "…" cabe dentro do limite. */
export function truncate(text: string, max: number, ellipsis = false): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return ellipsis ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.slice(0, max).join("");
}

export type ReplyButton = { id: string; title: string };

export function textPayload(to: string, text: string) {
  return { to, type: "text", text: { body: truncate(text, WHATSAPP_LIMITS.text), preview_url: false } };
}

export function buttonsPayload(to: string, bodyText: string, buttons: ReplyButton[]) {
  return {
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: truncate(bodyText, WHATSAPP_LIMITS.body, true) },
      action: {
        buttons: buttons.map((b) => ({
          type: "reply",
          reply: { id: truncate(b.id, WHATSAPP_LIMITS.buttonId), title: truncate(b.title.trim(), WHATSAPP_LIMITS.buttonTitle) },
        })),
      },
    },
  };
}

export function ctaPayload(to: string, bodyText: string, buttonText: string, url: string, imageUrl?: string | null) {
  return {
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      // Foto no topo (JPEG/PNG em https): abre o apetite e continua sendo UMA mensagem só.
      ...(imageUrl ? { header: { type: "image", image: { link: imageUrl } } } : {}),
      body: { text: truncate(bodyText, WHATSAPP_LIMITS.body, true) },
      action: { name: "cta_url", parameters: { display_text: truncate(buttonText.trim(), WHATSAPP_LIMITS.buttonTitle), url } },
    },
  };
}
