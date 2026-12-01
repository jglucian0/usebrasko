/**
 * Converte uma imagem escolhida no painel para WebP, no navegador, antes do upload ao R2
 * (o Worker não roda sharp). Reduz o tamanho e acelera o cardápio.
 *
 * Nunca falha o upload: se algo der errado, o navegador não gerar WebP (Safari antigo) ou o resultado
 * ficar maior que o original, devolve o arquivo original.
 */
const QUALITY = 0.82;

/** Maior lado, em px, de cada tipo de imagem: logo e foto de perfil são exibidas pequenas, então não precisam de mais. */
export const MAX_SIDE_BY_FOLDER = { products: 1600, logo: 512, avatar: 256 } as const;
export type ImageFolder = keyof typeof MAX_SIDE_BY_FOLDER;

/** Dimensões depois de reduzir para caber em `max` (nunca amplia). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number; scale: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), scale };
}

export async function toWebp(file: File, maxSide: number = MAX_SIDE_BY_FOLDER.products): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height, scale } = fitWithin(bitmap.width, bitmap.height, maxSide);
    // WebP que já cabe no limite segue como está (sem recodificar nem perder qualidade).
    if (file.type === "image/webp" && scale === 1) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
    if (!blob || blob.type !== "image/webp") return file;
    // Só descarta o resultado se ficou maior E não foi preciso reduzir o tamanho em pixels.
    if (blob.size >= file.size && scale === 1) return file;

    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}
