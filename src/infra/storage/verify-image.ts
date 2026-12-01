import { IMAGE_SIGNATURE_BYTES, detectImageType } from "@/core/media/image-signature";
import { isAcceptedMediaUrl } from "@/core/media/urls";

export type ImageCheck = { ok: true } | { ok: false; error: string };

const TIMEOUT_MS = 4000;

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

  try {
    const response = await (deps.fetch ?? fetch)(url, {
      method: "GET",
      headers: { Range: `bytes=0-${IMAGE_SIGNATURE_BYTES - 1}` },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404 || response.status === 403) return { ok: false, error: IMAGE_NOT_FOUND };
    if (!response.ok) return { ok: false, error: IMAGE_UNREACHABLE };
    return detectImageType(await readHead(response)) ? { ok: true } : { ok: false, error: IMAGE_NOT_VALID };
  } catch {
    return { ok: false, error: IMAGE_UNREACHABLE };
  }
}
