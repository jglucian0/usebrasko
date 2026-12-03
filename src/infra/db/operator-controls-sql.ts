/** Suspensão de loja, registro do operador e autenticador. Pura e idempotente; só acrescenta. */
export const operatorControlStatements: readonly string[] = [
  `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ACTIVE'`,
  `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS suspended_at timestamptz`,
  `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS suspension_reason text`,
  `CREATE TABLE IF NOT EXISTS operator_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_email text NOT NULL,
    action text NOT NULL,
    tenant_ref uuid,
    tenant_slug text,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    ip text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS operator_audit_log_created_idx ON operator_audit_log (created_at)`,
  `CREATE TABLE IF NOT EXISTS super_admin_totp (
    email text PRIMARY KEY,
    secret_encrypted text NOT NULL,
    confirmed_at timestamptz,
    last_used_step integer,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
];
