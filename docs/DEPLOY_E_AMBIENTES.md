# Deploy e ambientes (Brasko)

```text
 local (dev)            staging                          produção
 .env.local      →      dev.usebrasko.com.br      →      usebrasko.com.br, *.usebrasko.com.br, domínios próprios
 Neon "development"     Neon "development"               Neon "main" (produção)
 bucket brasko-dev      bucket brasko-dev                bucket brasko-media (+ brasko-reports)
 Asaas sandbox          Asaas sandbox                    Asaas real
 push na `dev` ───────► deploy-staging.yml               push na `main` ──► deploy-production.yml
```

`APP_ENV` (`development` | `staging` | `production`) identifica o ambiente. `GET /api/health` (sem cabeçalho) responde
`{ "status": "ok", "env": "staging", "envOk": true }`, sem segredos e sem tocar no banco; `503 degraded` se faltar variável crítica
(só os NOMES vão para o log, via `src/instrumentation.ts`). Com `Authorization: Bearer $CRON_SECRET` continua sendo o keep-alive do Neon.

Decisões que fogem do pedido original (e por quê):

- **Produção continua sendo o ambiente padrão do `wrangler.jsonc`**, sem bloco `env.production`: um ambiente nomeado criaria outro Worker
  (`brasko-production`) e abandonaria o `brasko` atual, com seus domínios, secrets e Durable Objects. Staging é `env.staging` (Worker `brasko-staging`).
- **Buckets de produção mantêm os nomes atuais** (`brasko-media`, `brasko-reports`), onde os dados reais estão. Staging usa `brasko-dev` (mídia) e `brasko-dev-reports` (cache).
- **Não existe `drizzle-kit migrate` aqui** (não há pasta `drizzle/`): o banco evolui pelos scripts idempotentes `src/infra/db/migrate-*.ts`.
  O pipeline roda `npm run db:migrate:prod` (= `scripts/migrate-all.mjs` com trava de confirmação), antes do deploy.
- Rotas/domínios de produção seguem gerenciados no painel da Cloudflare (Custom Domains), como já era. As de staging estão no `wrangler.jsonc`.

## 1. Bucket `brasko-dev` e secrets de staging

```bash
npx wrangler r2 bucket create brasko-dev            # fotos/logos de teste
npx wrangler r2 bucket create brasko-dev-reports    # cache do Next e DRE (privado)
```

1. R2 > `brasko-dev` > Settings > Custom Domains: `cdn-dev.usebrasko.com.br`. Use esse endereço em `R2_PUBLIC_URL` (variável do GitHub e secret).
2. Crie um token de API do R2 com acesso aos DOIS buckets `-dev` (não reaproveite o de produção).
3. Cadastre os secrets (cada comando pede o valor; nunca cole em arquivo versionado):

```bash
for s in DATABASE_URL AUTH_SECRET CRON_SECRET \
         R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET_NAME R2_PUBLIC_URL R2_REPORTS_BUCKET_NAME \
         ASAAS_API_URL ASAAS_API_KEY ASAAS_WEBHOOK_TOKEN \
         WHATSAPP_PHONE_NUMBER_ID WHATSAPP_ACCESS_TOKEN WHATSAPP_APP_SECRET WHATSAPP_VERIFY_TOKEN \
         TURNSTILE_SECRET_KEY RESEND_API_KEY FISCAL_ENCRYPTION_KEY PAYMENTS_ENCRYPTION_KEY GEMINI_API_KEY; do
  npx wrangler secret put "$s" --env staging
done
```

| Secret | Valor em staging |
| --- | --- |
| `DATABASE_URL` | connection string do **branch `development`** do Neon (nunca a de produção) |
| `AUTH_SECRET` | um valor NOVO (`openssl rand -base64 32`): sessões de staging não valem em produção |
| `R2_BUCKET_NAME` / `R2_REPORTS_BUCKET_NAME` | `brasko-dev` / `brasko-dev-reports` |
| `ASAAS_API_URL` / `ASAAS_API_KEY` | `https://api-sandbox.asaas.com/v3` e a chave do **sandbox** |
| `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` | número de **teste** da Meta (App > WhatsApp > API Setup) |
| `TURNSTILE_SECRET_KEY` | secret de um widget Turnstile próprio para `dev.usebrasko.com.br` (ou o de teste `1x0000000000000000000000000000000AA`) |
| `CRON_SECRET`, `FISCAL_ENCRYPTION_KEY`, `PAYMENTS_ENCRYPTION_KEY` | valores novos, diferentes de produção |

`APP_ENV`, `APP_URL`, `PLATFORM_*` e `NOINDEX_HOSTS` já vêm das `vars` do `wrangler.jsonc`. Confira com `GET https://dev.usebrasko.com.br/api/health`
(precisa devolver `"env":"staging"`) e localmente com `npm run env:check` (barra Asaas real e bucket de produção fora de produção).

Primeira carga do banco de staging: `npm run db:push:dev` e depois `npm run db:migrate:dev`. Para dados de exemplo: `npm run db:seed`
(recusa rodar com `APP_ENV=production` ou se `DATABASE_URL` tiver o mesmo host de `.env.production.local`).

### GitHub: secrets e variáveis

Settings > Environments, crie `staging` e `production`:

| Onde | Nome | Conteúdo |
| --- | --- | --- |
| Repositório (secrets) | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | token com permissão de Workers/R2 (ideal: um token por ambiente, nos Environments) |
| Env `production` (secret) | `NEON_DATABASE_URL_PROD` | connection string de produção, usada só pela migração |
| Cada Environment (variables) | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `R2_PUBLIC_URL` | staging: `https://dev.usebrasko.com.br`, site key de staging, `https://cdn-dev.usebrasko.com.br`. Produção: valores atuais |
| Env `production` (variables) | `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_GA_ID` | só em produção (staging não conta visita nos anúncios) |

As `NEXT_PUBLIC_*` e `R2_PUBLIC_URL` entram no **build** (e no CSP), por isso são variáveis do workflow e não secrets do Worker.
Em `production`, ative "Required reviewers" para exigir aprovação manual antes de migrar e publicar.

## 2. DNS de `dev.usebrasko.com.br`

O `wrangler.jsonc` declara `dev.usebrasko.com.br` e `app.dev.usebrasko.com.br` como **Custom Domains**: no primeiro `wrangler deploy --env staging` a
Cloudflare cria o DNS e o certificado sozinha (a zona `usebrasko.com.br` precisa estar na mesma conta). Para as lojas de teste em
`<slug>.dev.usebrasko.com.br`:

1. DNS > registro `A` `*.dev` → `192.0.2.1`, **proxied** (laranja).
2. SSL/TLS > Edge Certificates > Advanced Certificate Manager (pago): certificado para `*.dev.usebrasko.com.br` (o Universal SSL cobre só um nível).
   Sem isso, use só `dev.usebrasko.com.br` (a loja padrão responde por ele).
3. A rota de produção `*.usebrasko.com.br/*` também casa com esses nomes, mas a Cloudflare escolhe a rota **mais específica**, então `*.dev...` vai para o staging.

## 3. Branch protection (bloquear push direto na `main`)

GitHub > Settings > Branches > Add branch ruleset (ou classic rule) para `main`:

- **Require a pull request before merging** (1 aprovação, se houver mais de uma pessoa).
- **Require status checks to pass** (opcional): os workflows rodam em `push`, não em PR. Para um check no PR, crie um workflow com `on: pull_request` que rode `tsc` e `npm test`. Sem ele, só abra o PR quando o deploy de staging da `dev` estiver verde.
- **Block force pushes** e **Restrict deletions**.
- Não marque "Allow bypassing" nem inclua administradores, se quiser a trava valendo para você também.

Fluxo: commit na `dev` → push (deploy automático no staging) → testar em `dev.usebrasko.com.br` → Pull Request `dev` → `main` → merge dispara a produção.
(O CLAUDE.md cita "avanço simples da dev"; com a proteção ligada, o avanço passa a ser feito pelo merge do PR.)

## 4. Testar webhooks e pagamentos sem tocar na produção

**WhatsApp (número de teste da Meta)**

1. developers.facebook.com > seu app > WhatsApp > API Setup: use o número de teste, adicione seu celular como destinatário.
2. Configuration > Webhook: callback `https://dev.usebrasko.com.br/api/webhooks/whatsapp`, o mesmo `WHATSAPP_VERIFY_TOKEN` de staging, assine o campo `messages`.
3. Use um **app Meta de teste separado** (ou o mesmo com número de teste): o webhook de produção NÃO deve ser alterado. `WHATSAPP_APP_SECRET` deve ser o do app que assina o webhook.
4. Mande uma mensagem do seu celular para o número de teste; a resposta deve sair do staging.

**Pix no Asaas Sandbox**

1. Crie uma conta em sandbox.asaas.com, gere a chave de API (vai em `ASAAS_API_KEY`, com `ASAAS_API_URL=https://api-sandbox.asaas.com/v3`).
2. Em Config > Pagamentos do painel de staging (`https://app.dev.usebrasko.com.br`) conecte a chave: o webhook por loja é registrado sozinho apontando para `https://dev.usebrasko.com.br/api/webhooks/asaas/<chave>`.
   Se falhar, cadastre manualmente (a tela mostra URL e token).
3. Faça um pedido com Pix; no sandbox, confirme o pagamento pelo painel do Asaas ("Simular pagamento") e veja o pedido virar pago.

**Cuidados:** staging não tem crons (não acorda o Neon nem manda WhatsApp sozinho); para testar um job, chame
`curl -H "Authorization: Bearer $CRON_SECRET" https://dev.usebrasko.com.br/api/cron/whatsapp-followups`. Nunca coloque `ASAAS_API_KEY` real nem o
`DATABASE_URL` de produção em staging; o `/api/health` e o `npm run env:check` acusam o cruzamento.
