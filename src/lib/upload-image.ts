import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "@/core/admin/profile";
import { MAX_SIDE_BY_FOLDER, toWebp } from "@/lib/image-to-webp";
import { verifyImageUrl } from "@/lib/verify-image-url";

const MAX_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

export const UPLOAD_FAILED = "Não foi possível enviar a imagem. Tente de novo.";
export const UPLOAD_NOT_REACHABLE =
  "A imagem foi enviada, mas não abriu pelo endereço público. Nada foi alterado; tente de novo em instantes e, se continuar, avise o suporte.";

/**
 * Envia uma imagem ao armazenamento (URL pré-assinada) e devolve o endereço público. Antes de devolver, confere que a
 * imagem ABRE nesse endereço: assim o painel nunca grava uma foto que apareceria quebrada. Lança Error com mensagem
 * para o usuário.
 */
export async function uploadImage(original: File, folder: "products" | "logo" | "avatar"): Promise<string> {
  if (folder === "avatar") {
    // Foto de perfil: PNG, JPG ou WebP, até 2MB.
    if (!AVATAR_TYPES.includes(original.type)) throw new Error("Use uma foto PNG, JPG ou WebP.");
    if (original.size > AVATAR_MAX_BYTES) throw new Error("A foto de perfil deve ter no máximo 2MB.");
  } else {
    if (!ACCEPTED_IMAGE_TYPES.includes(original.type)) throw new Error("Use uma imagem JPG, PNG, WEBP ou AVIF.");
    if (original.size > MAX_BYTES) throw new Error("A imagem deve ter no máximo 5MB.");
  }

  let publicUrl: string;
  try {
    const file = await toWebp(original, MAX_SIDE_BY_FOLDER[folder]);
    const presign = await fetch("/api/upload/presigned", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: file.type, sizeBytes: file.size, folder }),
    });
    if (!presign.ok) throw new Error("presign");
    const signed = (await presign.json()) as { uploadUrl: string; publicUrl: string };
    const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    if (!put.ok) throw new Error("upload");
    publicUrl = signed.publicUrl;
  } catch {
    throw new Error(UPLOAD_FAILED);
  }

  if (!(await verifyImageUrl(publicUrl))) throw new Error(UPLOAD_NOT_REACHABLE);
  return publicUrl;
}
