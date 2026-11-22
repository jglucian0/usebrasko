import { checkRateLimit } from "@/infra/security/rate-limit";

const HOUR = 3600;
const DAY = 86_400;
/** Um cliente real não passa disso por hora; quem passa é loop/abuso (cada turno custa uma chamada ao Gemini). */
const PHONE_TURNS_PER_HOUR = 40;
const DEFAULT_DAILY_CAP = 3000;

/** Disjuntor global de custo do Gemini por dia. BOT_DAILY_TURN_CAP sobrescreve. */
function dailyCap(): number {
  const n = Number(process.env.BOT_DAILY_TURN_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_CAP;
}

/**
 * Pode gastar um turno da IA para este telefone? Do mais específico ao mais geral, parando no primeiro bloqueio.
 * Falha aberta se o banco de limites cair (o atendimento não pode parar por isso).
 */
export async function allowBotTurn(phone: string): Promise<boolean> {
  const perPhone = await checkRateLimit({ route: "bot-turn-phone", identifier: phone, limit: PHONE_TURNS_PER_HOUR, windowSeconds: HOUR });
  if (!perPhone.allowed) return false;
  const global = await checkRateLimit({ route: "bot-turn-day", identifier: "all", limit: dailyCap(), windowSeconds: DAY });
  return global.allowed;
}
