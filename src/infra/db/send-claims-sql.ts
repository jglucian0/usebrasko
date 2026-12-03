/**
 * Reservas contra envio em dobro (pedido ao Saipos e campanha) e os índices únicos que viviam só em migrações.
 * Pura e idempotente: o script de produção e o teste rodam as mesmas instruções.
 */
export const sendClaimStatements: readonly string[] = [
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS saipos_claimed_at timestamptz`,
  `ALTER TABLE marketing_sends ADD COLUMN IF NOT EXISTS send_day text`,
  `CREATE UNIQUE INDEX IF NOT EXISTS marketing_sends_customer_day_uq ON marketing_sends (tenant_id, customer_id, send_day) WHERE send_day IS NOT NULL`,
];
