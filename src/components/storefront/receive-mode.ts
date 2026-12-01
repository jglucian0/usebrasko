export type ReceiveMode = "DELIVERY" | "PICKUP";

const KEY = "pb:receive-mode";

/**
 * Escolha "Entrega" ou "Retirada" feita no hero da vitrine. O checkout lê esse valor ao abrir, então o cliente não
 * precisa escolher de novo. Armazenamento indisponível = ninguém escolheu (nulo).
 */
export function readReceiveMode(tenantId: string): ReceiveMode | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { tenantId?: string; mode?: string } | null;
    if (raw?.tenantId === tenantId && (raw.mode === "DELIVERY" || raw.mode === "PICKUP")) return raw.mode;
  } catch {
    /* armazenamento indisponível ou valor corrompido: sem preferência */
  }
  return null;
}

export function saveReceiveMode(tenantId: string, mode: ReceiveMode): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ tenantId, mode }));
  } catch {
    /* sem armazenamento: a escolha vale só nesta tela */
  }
}
