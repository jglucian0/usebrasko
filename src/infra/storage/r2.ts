import { AwsClient } from "aws4fetch";

import { AVATAR_MAX_BYTES, AVATAR_TYPES, avatarKey } from "@/core/admin/profile";

export const ALLOWED_IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
} as const;

export type AllowedImageType = keyof typeof ALLOWED_IMAGE_TYPES;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const PRESIGN_EXPIRES_SECONDS = 60 * 5;

export type PresignedUpload = {
  uploadUrl: string;
  key: string;
  publicUrl: string;
  contentType: AllowedImageType;
  expiresInSeconds: number;
};

export type CreatePresignedUploadInput = {
  tenantId: string;
  contentType: string;
  sizeBytes: number;
  folder?: "products" | "logo" | "avatar";
  /** Usuário dono da foto de perfil. Vem SEMPRE da sessão no servidor; obrigatório quando a pasta é "avatar". */
  userId?: string;
};

let client: AwsClient | null = null;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} não definida.`);
  return value;
}

/* aws4fetch assina só com fetch/WebCrypto: o AWS SDK v3 tenta ler arquivos de config (fs) e quebra no Worker. */
function getClient(): AwsClient {
  if (!client) {
    client = new AwsClient({
      accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
      service: "s3",
      region: "auto",
    });
  }
  return client;
}

export function isAllowedImageType(value: string): value is AllowedImageType {
  return value in ALLOWED_IMAGE_TYPES;
}

export async function createPresignedUpload(
  input: CreatePresignedUploadInput,
): Promise<PresignedUpload> {
  if (!isAllowedImageType(input.contentType)) {
    throw new Error("Tipo de imagem não permitido.");
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_IMAGE_BYTES) {
    throw new Error("Tamanho de imagem inválido (máximo 5MB).");
  }

  const extension = ALLOWED_IMAGE_TYPES[input.contentType];
  if (input.folder === "avatar") {
    if (!input.userId) throw new Error("Foto de perfil exige o usuário da sessão.");
    if (!AVATAR_TYPES.includes(input.contentType)) throw new Error("Use uma foto PNG, JPG ou WebP.");
    if (input.sizeBytes > AVATAR_MAX_BYTES) throw new Error("A foto de perfil deve ter no máximo 2MB.");
  }
  const key =
    input.folder === "avatar" && input.userId
      ? avatarKey(input.tenantId, input.userId, extension)
      : `${input.tenantId}/${input.folder ?? "products"}/${crypto.randomUUID()}.${extension}`;

  const target = new URL(
    `https://${requireEnv("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${requireEnv("R2_BUCKET_NAME")}/${key}`,
  );
  target.searchParams.set("X-Amz-Expires", String(PRESIGN_EXPIRES_SECONDS));

  const signed = await getClient().sign(target.toString(), {
    method: "PUT",
    headers: { "Content-Type": input.contentType, "Content-Length": String(input.sizeBytes) },
    aws: { signQuery: true },
  });
  const uploadUrl = signed.url;

  const publicBase = requireEnv("R2_PUBLIC_URL").replace(/\/+$/, "");

  return {
    uploadUrl,
    key,
    publicUrl: `${publicBase}/${key}`,
    contentType: input.contentType,
    expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
  };
}

/**
 * Lê um trecho de um arquivo DIRETO no bucket de mídia (requisição assinada ao endpoint S3), sem passar pelo CDN público.
 * Usado para conferir o conteúdo de um envio recém-feito: independe de rota, cache ou domínio do CDN.
 */
export async function fetchMediaObjectRange(key: string, range: string, signal?: AbortSignal): Promise<Response> {
  if (!key || key.includes("..") || key.startsWith("/")) throw new Error("Chave de mídia inválida.");
  const target = `https://${requireEnv("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${requireEnv("R2_BUCKET_NAME")}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return getClient().fetch(target, { method: "GET", headers: { Range: range }, signal });
}

/**
 * Apaga um arquivo do bucket de mídia (melhor esforço: quem chama não deve falhar por causa disso). O chamador é quem
 * prova que a chave é dele (`ownedAvatarKey`); aqui só se recusa chave vazia ou com "..".
 */
export async function deleteMediaObject(key: string): Promise<boolean> {
  if (!key || key.includes("..") || key.startsWith("/")) return false;
  try {
    const target = `https://${requireEnv("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${requireEnv("R2_BUCKET_NAME")}/${key.split("/").map(encodeURIComponent).join("/")}`;
    const response = await getClient().fetch(target, { method: "DELETE" });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}
