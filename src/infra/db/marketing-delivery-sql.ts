/** Entrega das mensagens automáticas e última passagem da campanha por loja. Pura e idempotente; só acrescenta. */
export const marketingDeliveryStatements: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS whatsapp_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    wamid text NOT NULL,
    kind text NOT NULL,
    phone text NOT NULL,
    template text,
    source_id uuid,
    status text NOT NULL DEFAULT 'SENT',
    status_at timestamptz,
    error_code integer,
    error_text text,
    sent_at timestamptz NOT NULL DEFAULT now(),
    delivered_at timestamptz,
    read_at timestamptz,
    failed_at timestamptz
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_deliveries_wamid_uq ON whatsapp_deliveries (tenant_id, wamid)`,
  `CREATE INDEX IF NOT EXISTS whatsapp_deliveries_sent_idx ON whatsapp_deliveries (tenant_id, sent_at)`,
  `CREATE TABLE IF NOT EXISTS marketing_run_status (
    tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    ran_at timestamptz NOT NULL,
    reason text,
    candidates integer NOT NULL DEFAULT 0,
    sent integer NOT NULL DEFAULT 0,
    skipped integer NOT NULL DEFAULT 0,
    failed integer NOT NULL DEFAULT 0,
    last_sent_at timestamptz
  )`,
];
