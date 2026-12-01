/**
 * Assinatura (magic bytes) dos formatos de imagem que a plataforma aceita no upload. Regra PURA.
 * O navegador do dono declara o tipo ao pedir a URL de envio, mas o arquivo vai direto ao armazenamento: só olhando os
 * primeiros bytes dá para saber se é mesmo uma imagem (e não, por exemplo, um HTML renomeado para .png).
 */

export type DetectedImageType = "image/jpeg" | "image/png" | "image/webp" | "image/avif";

/** Quantos bytes do início do arquivo bastam para reconhecer todos os formatos acima. */
export const IMAGE_SIGNATURE_BYTES = 32;

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));

/** Reconhece JPEG, PNG, WebP e AVIF pelo início do arquivo; qualquer outra coisa (HTML, SVG, texto...) volta nula. */
export function detectImageType(bytes: Uint8Array): DetectedImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(bytes, ascii("ftyp"), 4) && (startsWith(bytes, ascii("avif"), 8) || startsWith(bytes, ascii("avis"), 8))) return "image/avif";
  return null;
}
