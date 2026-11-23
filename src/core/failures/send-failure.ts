/**
 * Falhas de envio no WhatsApp: o motivo é guardado no próprio `outcome` do registro como "SEND_FAILED: <motivo>"
 * (sem coluna nova) e a tela de Falhas o traduz para o dono.
 */

export const SEND_FAILED = "SEND_FAILED";

/** "SEND_FAILED: Meta #132000: ..." (o motivo é curto e já vem sem telefone/token). */
export function sendFailureOutcome(reason: string | null | undefined): string {
  const clean = (reason ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
  return clean ? `${SEND_FAILED}: ${clean}` : SEND_FAILED;
}

export function isSendFailure(outcome: string | null | undefined): boolean {
  return !!outcome && (outcome === SEND_FAILED || outcome.startsWith(`${SEND_FAILED}:`));
}

/** Motivo bruto guardado depois do "SEND_FAILED:" ("" se não houver). */
export function sendFailureReason(outcome: string | null | undefined): string {
  if (!outcome || !outcome.startsWith(`${SEND_FAILED}:`)) return "";
  return outcome.slice(SEND_FAILED.length + 1).trim();
}

/** Código da Meta (#131026, 132000…) que vem no motivo, se houver. */
export function metaCodeFrom(reason: string): number | null {
  const m = /#(\d{3,6})/.exec(reason);
  return m ? Number(m[1]) : null;
}

/** O que cada erro conhecido da Meta quer dizer e o que fazer, em português. */
export function explainSendFailure(reason: string): string {
  const code = metaCodeFrom(reason);
  switch (code) {
    case 132000:
    case 132001:
    case 132005:
    case 132007:
    case 132012:
    case 132015:
    case 132016:
      return "O template não bate com o aprovado na Meta (nome, idioma ou quantidade/formato das variáveis). Confira o nome nas variáveis do Worker e o texto do modelo.";
    case 131026:
      return "A mensagem não pôde ser entregue: o número pode não ter WhatsApp ou o cliente bloqueou.";
    case 131030:
      return "Número fora da lista de teste da Meta (só acontece com número de teste).";
    case 131047:
      return "Fora da janela de 24 h sem template: o texto livre não é aceito.";
    case 131049:
      return "A Meta limitou mensagens de marketing para este cliente (proteção de qualidade). Não adianta reenviar.";
    case 131056:
    case 130429:
    case 80007:
      return "Limite de envios da Meta atingido por um instante. Tende a passar sozinho.";
    case 190:
    case 10:
    case 200:
      return "Token ou permissão da Meta inválidos ou expirados. Gere um novo token permanente.";
    case 131008:
    case 131009:
      return "Parâmetro inválido enviado à Meta. Veja o motivo técnico ao lado.";
    default:
      return reason ? "Erro devolvido pela Meta ou pela rede. Veja o motivo técnico ao lado." : "Motivo não registrado (falha antiga ou erro de rede).";
  }
}
