/**
 * SQL da migração que dá uma loja a cada linha das tabelas do WhatsApp. Pura (sem conexão) para o script de produção e o
 * teste com PostgreSQL em memória rodarem exatamente as mesmas instruções. Idempotente.
 */
const TABLES = ["whatsapp_sessions", "whatsapp_messages", "whatsapp_inbox_buffer", "whatsapp_followups"] as const;

export function whatsappTenancyStatements(defaultSlug: string): string[] {
  if (!/^[a-z0-9-]+$/.test(defaultSlug)) throw new Error(`Slug da loja padrão inválido: ${defaultSlug}`);
  const fallback = `(SELECT id FROM tenants WHERE slug = '${defaultSlug}' LIMIT 1)`;
  const fillRest = (table: string) => `UPDATE ${table} SET tenant_id = ${fallback} WHERE tenant_id IS NULL`;
  /* Antes da migração cada telefone tem no máximo uma conversa: a loja dela vale para o histórico e as filas. */
  const fromSession = (table: string) =>
    `UPDATE ${table} AS x SET tenant_id = s.tenant_id FROM whatsapp_sessions s WHERE x.tenant_id IS NULL AND s.phone = x.phone`;

  return [
    ...TABLES.map((t) => `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS tenant_id uuid`),
    /* Conversa de cliente cadastrado: é da loja do cadastro. As demais vieram do número da loja padrão. */
    `UPDATE whatsapp_sessions AS s SET tenant_id = c.tenant_id FROM customers c WHERE s.tenant_id IS NULL AND c.id = s.customer_id`,
    fillRest("whatsapp_sessions"),
    /* Aviso de pedido (`notif:{pedido}:tipo`): é da loja do pedido. */
    `UPDATE whatsapp_messages AS m SET tenant_id = o.tenant_id FROM orders o WHERE m.tenant_id IS NULL AND m.wamid LIKE 'notif:%' AND split_part(m.wamid, ':', 2) = o.id::text`,
    ...TABLES.slice(1).flatMap((t) => [fromSession(t), fillRest(t)]),
    ...TABLES.map((t) => `ALTER TABLE ${t} ALTER COLUMN tenant_id SET NOT NULL`),
    ...TABLES.map(
      (t) => `DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${t}_tenant_id_tenants_id_fk') THEN
    ALTER TABLE ${t} ADD CONSTRAINT ${t}_tenant_id_tenants_id_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$`,
    ),
    /* Chave da conversa: de (telefone) para (loja, telefone). */
    `DO $$ DECLARE pk record; BEGIN
  SELECT conname, array_length(conkey, 1) AS size INTO pk FROM pg_constraint WHERE conrelid = 'whatsapp_sessions'::regclass AND contype = 'p';
  IF pk.conname IS NULL OR pk.size = 1 THEN
    IF pk.conname IS NOT NULL THEN EXECUTE format('ALTER TABLE whatsapp_sessions DROP CONSTRAINT %I', pk.conname); END IF;
    ALTER TABLE whatsapp_sessions ADD CONSTRAINT whatsapp_sessions_tenant_id_phone_pk PRIMARY KEY (tenant_id, phone);
  END IF;
END $$`,
    `DROP INDEX IF EXISTS whatsapp_messages_phone_idx`,
    `CREATE INDEX whatsapp_messages_phone_idx ON whatsapp_messages (tenant_id, phone, created_at)`,
    `DROP INDEX IF EXISTS whatsapp_inbox_phone_idx`,
    `CREATE INDEX whatsapp_inbox_phone_idx ON whatsapp_inbox_buffer (tenant_id, phone, processed, received_at)`,
    `DROP INDEX IF EXISTS whatsapp_followups_due_idx`,
    `CREATE INDEX whatsapp_followups_due_idx ON whatsapp_followups (tenant_id, status, scheduled_for)`,
    /* Um retorno pendente por telefone EM CADA loja. */
    `DROP INDEX IF EXISTS whatsapp_followups_pending_uq`,
    `CREATE UNIQUE INDEX whatsapp_followups_pending_uq ON whatsapp_followups (tenant_id, phone) WHERE status = 'PENDING'`,
  ];
}
