/**
 * Cifra de segredos do tenant (token do emissor fiscal) com AES-256-GCM via WebCrypto (funciona no Worker).
 * Formato: `v1.<iv base64>.<texto cifrado + tag base64>`. A chave (32 bytes em base64) vem de
 * `FISCAL_ENCRYPTION_KEY` e nunca é gravada no banco.
 */

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function parseEncryptionKey(value: string | undefined): Uint8Array {
  if (!value) throw new Error("FISCAL_ENCRYPTION_KEY não configurada.");
  let bytes: Uint8Array;
  try {
    bytes = fromB64(value);
  } catch {
    throw new Error("FISCAL_ENCRYPTION_KEY deve ter 32 bytes em base64.");
  }
  if (bytes.length !== 32) throw new Error("FISCAL_ENCRYPTION_KEY deve ter 32 bytes em base64.");
  return bytes;
}

const importKey = (b64Key: string) =>
  crypto.subtle.importKey("raw", parseEncryptionKey(b64Key) as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function encryptSecret(b64Key: string, plain: string): Promise<string> {
  const key = await importKey(b64Key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  return `v1.${toB64(iv)}.${toB64(cipher)}`;
}

export async function decryptSecret(b64Key: string, sealed: string): Promise<string> {
  const [version, iv, data] = sealed.split(".");
  if (version !== "v1" || !iv || !data) throw new Error("Formato de segredo desconhecido.");
  const key = await importKey(b64Key);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) as BufferSource }, key, fromB64(data) as BufferSource);
  return new TextDecoder().decode(plain);
}
