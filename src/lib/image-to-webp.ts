/**
 * Converte uma imagem escolhida no painel para WebP, no navegador, antes do upload ao R2
 * (o Worker não roda sharp). Reduz o tamanho e acelera o cardápio.
 *
 * Nunca falha o upload: se algo der errado, o navegador não gerar WebP (Safari antigo) ou o resultado
 * ficar maior que o original, devolve o arquivo original.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.82;

export async function toWebp(file: File): Promise<File> {
  if (file.type === "image/webp") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}
