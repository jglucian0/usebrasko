/** SQL da migração das integrações por loja (pura, para o script e o teste rodarem o mesmo). Idempotente. */
export function integrationsStatements(defaultSlug: string): string[] {
  if (!/^[a-z0-9-]+$/.test(defaultSlug)) throw new Error(`Slug da loja padrão inválido: ${defaultSlug}`);
  return [
    `CREATE TABLE IF NOT EXISTS tenant_integrations (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      saipos_partner_id text,
      saipos_secret_encrypted text,
      saipos_store_id text,
      saipos_webhook_key text,
      saipos_webhook_secret_hash text,
      meta_pixel_id text,
      meta_capi_token_encrypted text,
      ga_measurement_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS tenant_integrations_saipos_webhook_key_uq ON tenant_integrations (saipos_webhook_key)`,
    /* Corta o vínculo herdado: pedido de outra loja sem Saipos próprio nunca mais é enviado nem reenviado. */
    `UPDATE orders SET saipos_sync_status = 'DISABLED', saipos_last_error = NULL
      WHERE saipos_sync_status IN ('PENDING', 'FAILED')
        AND tenant_id <> (SELECT id FROM tenants WHERE slug = '${defaultSlug}' LIMIT 1)
        AND tenant_id NOT IN (SELECT tenant_id FROM tenant_integrations WHERE saipos_secret_encrypted IS NOT NULL)`,
  ];
}
