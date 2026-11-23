# Recuperação de desastre (banco Neon)

Backups automáticos: workflow `.github/workflows/backup-neon.yml`, 2x por dia (17:15 e 02:15 BRT), em
`s3://passaportburguer-backups/backup_AAAAMMDDTHHMMSSZ.sql.gz` (Cloudflare R2). Cada arquivo é um `pg_dump`
completo (esquema + dados) compactado.

> **Antes de restaurar um backup, tente o Neon:** Console → Branches → *Restore* (histórico de alguns
> dias/horas conforme o plano) devolve o banco a um instante exato sem usar o arquivo.

## Pré-requisitos

- `psql` e `gunzip` (cliente PostgreSQL 17+ de preferência igual ou mais novo que o servidor).
- AWS CLI com as credenciais do R2 e o endpoint: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
- Use a URL **direta** do Neon (host **sem** `-pooler`) para restaurar. O pooler quebra restauração.

```bash
export R2_ENDPOINT="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
export AWS_ACCESS_KEY_ID="<R2_ACCESS_KEY_ID>"
export AWS_SECRET_ACCESS_KEY="<R2_SECRET_ACCESS_KEY>"
export AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

## 1. Escolher e baixar o backup

```bash
aws s3 ls s3://passaportburguer-backups/ --endpoint-url "$R2_ENDPOINT"          # o nome traz data/hora em UTC
aws s3 cp s3://passaportburguer-backups/backup_20261122T201500Z.sql.gz . --endpoint-url "$R2_ENDPOINT"
gzip -t backup_20261122T201500Z.sql.gz                                           # confere se o arquivo está íntegro
```

## 2. Restaurar em um banco NOVO (recomendado)

Crie um branch ou projeto novo no Neon e copie a connection string **direta** dele:

```bash
export TARGET_DATABASE_URL="postgresql://<user>:<senha>@<endpoint-sem-pooler>/neondb?sslmode=require"

gunzip -c backup_20261122T201500Z.sql.gz | psql -v ON_ERROR_STOP=1 "$TARGET_DATABASE_URL"
```

> O dump foi feito com `--clean --if-exists`: ele **apaga e recria** as tabelas do banco de destino. Nunca
> aponte `TARGET_DATABASE_URL` para o banco de produção em uso sem ter certeza.

Confira se os dados chegaram:

```bash
psql "$TARGET_DATABASE_URL" -c "SELECT count(*) AS pedidos FROM orders;"
psql "$TARGET_DATABASE_URL" -c "SELECT max(created_at) AS ultimo_pedido FROM orders;"
```

## 3. Apontar o app para o banco restaurado

Use a URL **com pooler** (`-pooler` no host) no app, como a de produção atual.

```bash
npx wrangler secret put DATABASE_URL        # cole a nova connection string e confirme
```

O `secret put` já publica uma nova versão do Worker. Depois:

1. Atualize também o `DATABASE_URL` em `.env.production.local` (scripts `db:*:prod`).
2. Teste: `curl -H "Authorization: Bearer $CRON_SECRET" https://passaporteburguer.com.br/api/health`
   (responde `awake` dentro do expediente) e abra o cardápio e o `/admin`.
3. Se o cardápio parecer desatualizado, o cache expira sozinho em até 4 h; para forçar, salve qualquer
   item no admin (invalida a tag `menu`).

## 4. Depois da emergência

- Pedidos feitos depois do instante do backup foram perdidos: use o histórico do WhatsApp/Asaas/Saipos
  para reconciliar.
- Gere um backup manual novo: GitHub → Actions → *Backup Neon → Cloudflare R2* → *Run workflow*.
- Rotacione as credenciais que possam ter vazado e atualize os secrets do GitHub.

## Secrets necessários no GitHub

`NEON_DATABASE_URL` (conexão **direta**, sem `-pooler`), `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_ENDPOINT`.
