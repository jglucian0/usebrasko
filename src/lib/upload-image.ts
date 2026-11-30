import { toWebp } from "@/lib/image-to-webp";

const MAX_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

/** Envia uma imagem ao armazenamento (URL pré-assinada) e devolve o endereço público. Lança Error com mensagem para o usuário. */
export async function uploadImage(original: File, folder: "products" | "logo" | "avatar"): Promise<string> {
  if (!ACCEPTED_IMAGE_TYPES.includes(original.type)) throw new Error("Use uma imagem JPG, PNG, WEBP ou AVIF.");
  if (original.size > MAX_BYTES) throw new Error("A imagem deve ter no máximo 5MB.");
  try {
    const file = await toWebp(original);
    const presign = await fetch("/api/upload/presigned", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: file.type, sizeBytes: file.size, folder }),
    });
    if (!presign.ok) throw new Error("presign");
    const { uploadUrl, publicUrl } = (await presign.json()) as { uploadUrl: string; publicUrl: string };
    const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    if (!put.ok) throw new Error("upload");
    return publicUrl;
  } catch {
    throw new Error("Não foi possível enviar a imagem. Tente de novo.");
  }
}
