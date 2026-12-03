/** Alertas ao operador e registro de execução dos agendamentos. Pura e idempotente; só acrescenta. */
export const operatorAlertStatements: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS operator_alerts (
    key text PRIMARY KEY,
    kind text NOT NULL,
    tenant_ref uuid,
    tenant_slug text,
    message text NOT NULL,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    notified_at timestamptz,
    resolved_at timestamptz
  )`,
  `CREATE TABLE IF NOT EXISTS operator_heartbeats (
    job text PRIMARY KEY,
    last_run_at timestamptz NOT NULL,
    streak_started_at timestamptz NOT NULL
  )`,
];
