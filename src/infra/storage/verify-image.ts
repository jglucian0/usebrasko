import { IMAGE_SIGNATURE_BYTES, detectImageType } from "@/core/media/image-signature";
import { isAcceptedMediaUrl, mediaKeyOf } from "@/core/media/urls";
import { fetchMediaObjectRange } from "./r2";

export type ImageCheck = { ok: true } | { ok: false; error: string };

const TIMEOUT_MS = 5000;
const ATTEMPTS = 2;
const MAX_REDIRECTS = 2;

export const IMAGE_NOT_VALID = "O arquivo enviado não é uma imagem válida (use JPG, PNG, WebP ou AVIF). Envie de novo.";
export const IMAGE_NOT_FOUND = "Não encontrei a imagem enviada. Envie de novo.";
export const IMAGE_UNREACHABLE = "Não consegui conferir a imagem agora. Tente de novo em instantes.";

/** Lê só o começo do corpo e cancela o resto (o armazenamento pode ignorar o Range e mandar o arquivo todo). */
async function readHead(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const head = new Uint8Array(IMAGE_SIGNATURE_BYTES);
  let filled = 0;
  while (filled < head.length) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    const chunk = value.subarray(0, head.length - filled);
    head.set(chunk, filled);
    filled += chunk.length;
  }
  await reader.cancel().catch(() => undefined);
  return head.subarray(0, filled);
}

/**
 * Confere se o arquivo que o painel acabou de enviar ao armazenamento é mesmo uma imagem: busca só os primeiros bytes
 * da URL pública e compara a assinatura. A URL de envio (presign) fixa o tipo declarado, mas o conteúdo vai direto ao
 * bucket, sem passar pelo servidor.
 *
 * Só confere URL do armazenamento da plataforma (host de mídia aceito). Qualquer outro endereço devolve ok: quem chama
 * já tem a própria regra para ele (logo, avatar e foto de links só aceitam o nosso host; o produto ainda aceita link
 * externo por decisão antiga e fica fora desta conferência). Sem seguir redirecionamento e com prazo curto.
 * Falha de rede NEGA (mensagem pede para tentar de novo): a conferência é uma trava, não um enfeite.
 */
export async function verifyMediaImage(url: string, deps: { fetch?: typeof fetch } = {}): Promise<ImageCheck> {
  const accepted = isAcceptedMediaUrl(url, { publicBase: process.env.R2_PUBLIC_URL, extraHosts: process.env.MEDIA_EXTRA_HOSTS });
  if (!accepted) return { ok: true };

  const opts = { publicBase: process.env.R2_PUBLIC_URL, extraHosts: process.env.MEDIA_EXTRA_HOSTS };
  /* Padrão: lê direto no bucket (assinado), sem depender do CDN público. `deps.fetch` existe para os testes. */
  const key = mediaKeyOf(url, opts);
  const doFetch: typeof fetch =
    deps.fetch ??
    (key
      ? ((async (_target: unknown, init?: RequestInit) =>
          fetchMediaObjectRange(key, String((init?.headers as Record<string, string> | undefined)?.Range ?? ""), init?.signal ?? undefined)) as typeof fetch)
      : fetch);

  /** Uma tentativa. Redirecionamento só é seguido (até 2 vezes) se o destino também for host de mídia aceito. */
  async function attempt(): Promise<ImageCheck> {
    let target = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await doFetch(target, {
        method: "GET",
        headers: { Range: `bytes=0-${IMAGE_SIGNATURE_BYTES - 1}` },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location");
        const resolved = next ? new URL(next, target).toString() : null;
        await response.body?.cancel().catch(() => undefined);
        if (!resolved || !isAcceptedMediaUrl(resolved, opts)) {
          console.warn(`[verify-image] redirecionamento recusado (${response.status}) de ${target}`);
          return { ok: false, error: IMAGE_UNREACHABLE };
        }
        target = resolved;
        continue;
      }
      if (response.status === 404 || response.status === 403) return { ok: false, error: IMAGE_NOT_FOUND };
      if (!response.ok) {
        console.warn(`[verify-image] resposta ${response.status} de ${target}`);
        return { ok: false, error: IMAGE_UNREACHABLE };
      }
      return detectImageType(await readHead(response)) ? { ok: true } : { ok: false, error: IMAGE_NOT_VALID };
    }
    console.warn(`[verify-image] redirecionamentos demais em ${url}`);
    return { ok: false, error: IMAGE_UNREACHABLE };
  }

  let last: ImageCheck = { ok: false, error: IMAGE_UNREACHABLE };
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      last = await attempt();
    } catch (error) {
      console.warn(`[verify-image] falha ao buscar ${url}: ${error instanceof Error ? error.message : String(error)}`);
      last = { ok: false, error: IMAGE_UNREACHABLE };
    }
    /* Só vale repetir quando foi indisponibilidade (propagação do bucket, rede lenta); veredito de conteúdo é final. */
    if (last.ok || last.error !== IMAGE_UNREACHABLE) return last;
  }
  return last;
}
