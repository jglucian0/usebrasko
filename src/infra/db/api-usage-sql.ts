/** Contadores mensais de consumo das APIs externas (plataforma inteira, painel do operador). Pura e idempotente. */
export const apiUsageStatements: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS api_usage_monthly (
    month text NOT NULL,
    provider text NOT NULL,
    quantity bigint NOT NULL DEFAULT 0,
    input_tokens bigint NOT NULL DEFAULT 0,
    output_tokens bigint NOT NULL DEFAULT 0,
    cost_micro_usd bigint NOT NULL DEFAULT 0,
    paid_cost_micro_usd bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT api_usage_monthly_pk PRIMARY KEY (month, provider)
  )`,
];
