export type CourierPushPayload = { title: string; body: string; url: string; tag: string };

/** Texto da notificação de entrega nova. `assigned`: o painel atribuiu direto a este entregador. */
export function courierPushPayload(input: { orderNumber: number; neighborhood: string | null; assigned?: boolean }): CourierPushPayload {
  const { orderNumber, neighborhood, assigned } = input;
  return {
    title: assigned ? `Entrega #${orderNumber} para você` : `Nova entrega #${orderNumber}`,
    body: neighborhood ? `Bairro ${neighborhood}. Toque para abrir.` : "Toque para abrir o app.",
    url: "/entregador",
    tag: `delivery-${orderNumber}`,
  };
}

/** Limpa o valor de uma variável de ambiente (espaços e aspas coladas junto do segredo). */
export function cleanEnvValue(value: string | undefined): string | undefined {
  const v = value?.trim().replace(/^["']+|["']+$/g, "").trim();
  return v ? v : undefined;
}

const SUBJECT_RE = /^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|https:\/\/\S+)$/;


/**
 * As chaves VAPID têm formato fixo: pública = ponto P-256 sem compressão (65 bytes → 87 caracteres base64url),
 * privada = 32 bytes (43 caracteres). Devolve o problema em português, ou null se estiver tudo certo.
 */
export function vapidProblem(input: { publicKey?: string; privateKey?: string; subject?: string }): string | null {
  const b64url = /^[A-Za-z0-9_-]+$/;
  if (!input.publicKey || !input.privateKey) return "Faltam VAPID_PUBLIC_KEY ou VAPID_PRIVATE_KEY no servidor.";
  if (!b64url.test(input.publicKey) || input.publicKey.length !== 87) return `VAPID_PUBLIC_KEY inválida (tem ${input.publicKey.length} caracteres; o esperado é 87, sem aspas nem espaços).`;
  if (!b64url.test(input.privateKey) || input.privateKey.length !== 43) return `VAPID_PRIVATE_KEY inválida (tem ${input.privateKey.length} caracteres; o esperado é 43, sem aspas nem espaços).`;
  if (!input.subject || !SUBJECT_RE.test(input.subject)) return "VAPID_SUBJECT inválido: use mailto:seu@email.com ou uma URL https://.";
  return null;
}
