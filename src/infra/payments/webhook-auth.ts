import { createHash, timingSafeEqual } from "node:crypto";

/** Compara em tempo constante, sem vazar o tamanho do segredo (compara os SHA-256). */
export function tokenMatches(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** SHA-256 em hexadecimal: do token do webhook só o hash fica no banco. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
