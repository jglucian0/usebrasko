import { AwsClient } from "aws4fetch";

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
  const key = `${input.tenantId}/${input.folder ?? "products"}/${crypto.randomUUID()}.${extension}`;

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
