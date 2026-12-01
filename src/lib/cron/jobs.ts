/**
 * Qual rota cada trigger do wrangler.jsonc chama. A chave é a expressão cron EXATA de `triggers.crons`
 * (em UTC; Brasília = UTC-3): se divergir, o trigger dispara e não faz nada.
 *
 * Os triggers são só um ENVELOPE largo (06:00–02:59 BRT, cobre lojas que abrem de manhã e as que fecham de
 * madrugada); quem decide se o job roda é a trava dentro da rota, que segue o horário cadastrado pelo dono (dia fechado
 * = nada roda, Neon dorme). A faixa 03:00–05:59 BRT nunca dispara. Se uma loja passar a funcionar fora do envelope,
 * é preciso ampliar o cron aqui e no wrangler.jsonc.
 */
export const CRON_JOBS: Record<string, string[]> = {
  // 06:00–02:59 BRT
  "*/5 9-23,0-5 * * *": ["/api/cron/whatsapp-followups"],
  // 06:00–02:59 BRT
  "*/2 9-23,0-5 * * *": ["/api/cron/saipos-retry"],
  // 23:00 BRT (dentro do expediente; fora dele acordaria o Neon só para isso)
  "0 2 * * *": ["/api/cron/expire-orders"],
  // Keep-alive do Neon: 06:00–02:59 BRT (a rota só consulta o banco quando ALGUMA loja está em horário de funcionamento)
  "*/4 9-23,0-5 * * *": ["/api/health"],
};
