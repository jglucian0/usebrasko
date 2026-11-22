/**
 * Qual rota cada trigger do wrangler.jsonc chama. A chave é a expressão cron EXATA de `triggers.crons`
 * (em UTC; Brasília = UTC-3): se divergir, o trigger dispara e não faz nada.
 *
 * Os triggers são só um ENVELOPE largo (15:00–03:59 BRT); quem decide se o job roda é a trava dentro da rota,
 * que segue o horário cadastrado pelo dono (dia fechado = nada roda, Neon dorme). Se a loja passar a funcionar
 * fora do envelope, é preciso ampliar o cron aqui e no wrangler.jsonc.
 */
export const CRON_JOBS: Record<string, string[]> = {
  // 10:00–03:59 BRT
  "*/5 13-23,0-6 * * *": ["/api/cron/whatsapp-followups"],
  // 15:00–03:59 BRT
  "*/2 18-23,0-6 * * *": ["/api/cron/saipos-retry"],
  // 23:00 BRT (dentro do expediente; fora dele acordaria o Neon só para isso)
  "0 2 * * *": ["/api/cron/expire-orders"],
  // Keep-alive do Neon: 15:00–03:59 BRT (a rota só consulta o banco dentro do horário real da loja)
  "*/4 18-23,0-6 * * *": ["/api/health"],
};
