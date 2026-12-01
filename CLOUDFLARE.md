# Deploy na Cloudflare (Workers + OpenNext)

1. `npx wrangler login`
2. `npx wrangler r2 bucket create passaportburguer-cache`
3. Variáveis públicas/build: crie `.env.production` (ou use as do ambiente) — as `NEXT_PUBLIC_*` entram no build.
4. Segredos (uma vez): para cada env sensível: `npx wrangler secret put NOME` (DATABASE_URL, CRON_SECRET, ASAAS_*, WHATSAPP_*, META_CAPI_TOKEN, ...).
5. `APP_URL` (ex.: https://passaportburguer.<conta>.workers.dev) como var em `wrangler.jsonc` > `vars`.
6. `npx opennextjs-cloudflare build && npx wrangler deploy`
7. Teste na URL .workers.dev; só depois aponte o domínio (Workers > Settings > Domains).
Preview local: `npx opennextjs-cloudflare preview`.

## Endereços e rotas (usebrasko.com.br)

Matriz de roteamento (regra em `src/core/tenant/route.ts`, executada no middleware):

| Endereço | O que abre |
| --- | --- |
| `usebrasko.com.br`, `www.usebrasko.com.br` | `/` redireciona (307) para `https://app.usebrasko.com.br/admin/login`; `/admin`, `/super-admin`, `/garcom`, `/entregador` vão para o `app.` |
| `app.usebrasko.com.br` | Painel único: `/` vai ao login (ou aos pedidos com sessão); `/admin/*`, `/garcom`, `/entregador`, `/super-admin` |
| `<slug>.usebrasko.com.br` | Cardápio da loja (`/`, `/cardapio`), `/admin` (login Brasko da loja), `/garcom`, `/entregador`, `/mesa/[token]`. Slug inexistente = 404 |
| `<dominio-do-cliente>` e `www.` | Cardápio e áreas da loja, identificada pelo domínio (tabela `tenant_domains`) |
| `painel.<dominio-do-cliente>` | `/` vai ao login/pedidos; o cardápio volta ao domínio da loja |
| qualquer endereço, `/api/*` | Nunca é redirecionado (webhooks Asaas, WhatsApp e Saipos, crons, agente de impressão) |

Configuração na Cloudflare (uma vez, no painel; o `wrangler.jsonc` só carrega as variáveis `PLATFORM_BASE_DOMAIN` e `PLATFORM_PANEL_HOST`):

1. Zona `usebrasko.com.br` na Cloudflare.
2. Workers > o Worker > Settings > Domains & Routes: Custom Domains para `usebrasko.com.br`, `www.usebrasko.com.br` e `app.usebrasko.com.br`.
3. Lojas por subdomínio: registro DNS curinga `*` (proxied) na zona e a rota `*.usebrasko.com.br/*` apontando para o Worker. O subdomínio nasce sozinho: não precisa de nada no banco.
4. Domínio próprio do cliente: ele cria CNAME do domínio e de `painel.` para `<slug>.usebrasko.com.br`; o operador cadastra o domínio na loja (/super-admin) e o liga ao Worker (Cloudflare for SaaS / Custom Hostnames, ainda manual). Sem isso o domínio não chega ao Worker.
5. Variáveis: `PLATFORM_BASE_DOMAIN="usebrasko.com.br"`, `PLATFORM_PANEL_HOST="app.usebrasko.com.br"`. `TENANT_HOST_STRICT=1` só depois que todos os endereços estiverem cadastrados.

Cache e Neon: o mapa de endereços (slug + domínios de todas as lojas) fica em cache (R2 via OpenNext, tag `tenant`, renova a cada 15 min). Criar ou editar loja no /super-admin invalida a tag na hora; loja criada pelo script `tenant:create` pode levar até 15 min para aparecer.

## Buckets R2 da plataforma (Brasko)

| Bucket | Uso | Acesso |
| --- | --- | --- |
| `brasko-media` | Fotos de produto, logos, banners e avatares (`R2_BUCKET_NAME`) | Público, pelo domínio `cdn.usebrasko.com.br` (`R2_PUBLIC_URL`) |
| `brasko-reports` | Cache da DRE e relatórios (`R2_REPORTS_BUCKET_NAME`) e cache do Next/OpenNext (binding `NEXT_INC_CACHE_R2_BUCKET`) | Privado, sem domínio público |

O binding da mídia se chama `brasko_media` (nenhum código lê esse binding: as fotos usam a API S3 do R2 por `R2_*`); `NEXT_INC_CACHE_R2_BUCKET` mantém o nome porque o OpenNext exige. Os buckets antigos
(`passaporteburguer-fotos`, `passaporteburguer-cache`, `passaporteburguer-cache-dre`) não são apagados nem alterados.

Migração da mídia (`scripts/migrate-r2-to-brasko.ts`, idempotente, só lê o bucket antigo):

1. O token R2 usado nas variáveis `R2_*` precisa ter acesso (Object Read & Write) a `brasko-media` e `brasko-reports`.
2. `npm run r2:migrate-brasko -- --dry-run` mostra o que seria copiado; sem `--dry-run` copia o que falta (mesma chave e `ContentType`).
3. Ligue o Custom Domain `cdn.usebrasko.com.br` ao bucket `brasko-media` (R2 > bucket > Settings > Custom Domains).
4. Com o CDN no ar e a cópia conferida: `npm run r2:migrate-brasko -- --update-db` troca no banco as URLs `cdn.passaporteburguer.com.br`
   por `cdn.usebrasko.com.br` (só onde o arquivo já existe no bucket novo). Até lá, as duas URLs seguem válidas: o CSP, o
   `next.config.ts` e o helper `core/media/urls.ts` aceitam os dois CDNs e `MEDIA_EXTRA_HOSTS`.

## E-mail transacional (Resend)

`RESEND_FROM="Brasko <nao-responda@usebrasko.com.br>"` e `RESEND_API_KEY`. O domínio `usebrasko.com.br` precisa estar verificado no Resend
(registros SPF/DKIM no DNS da zona). Os e-mails da plataforma não carregam links com domínio de loja.

## Variáveis x secrets (evita o aviso "conflict with existing remote secrets")

`PLATFORM_BASE_DOMAIN` e `PLATFORM_PANEL_HOST` NÃO são segredos: ficam em `wrangler.jsonc` > `vars` (versionadas) e **não** devem constar no
`.env.production.local` usado no `wrangler secret bulk`. Se o mesmo nome existir como var e como secret, o deploy avisa e troca o secret pela var.
O mesmo vale para `APP_URL`. Se o aviso aparecer, apague a linha do `.env.production.local` (o próximo deploy já substitui o secret remoto pela var).

## CORS do bucket `brasko-media` (upload de fotos)

O navegador envia a foto direto ao R2 (PUT em URL assinada), então o bucket precisa liberar a origem do painel. Regra atual
(`npx wrangler r2 bucket cors list brasko-media`): `https://app.usebrasko.com.br`, `https://usebrasko.com.br`, `https://*.usebrasko.com.br`,
`https://passaporteburguer.com.br`, `https://www.passaporteburguer.com.br` e os de desenvolvimento; método `PUT`, cabeçalho `Content-Type`.
**Todo domínio próprio de cliente que abra o painel precisa entrar nessa lista**, senão o upload de foto falha com erro de CORS.
Para alterar, monte um JSON `{"rules":[{"allowed":{"origins":[...],"methods":["PUT"],"headers":["Content-Type"]},"maxAgeSeconds":3600}]}` e rode
`npx wrangler r2 bucket cors set brasko-media --file arquivo.json`.
