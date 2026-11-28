<h1 align="center" style="font-weight: bold;">Passaporte Burguer — Delivery, Digital Menu & Admin Panel ✈️</h1>

<p align="center">
  <a href="#-english">English</a> • 
  <a href="#-português">Português</a>
</p>

<p align="center">
<a href="#tech">Technologies</a> •
<a href="#features">Features & Architecture</a> •
<a href="#started">Getting Started</a> •
<a href="#extension">Courier PWA & Print Agent</a> •
<a href="#routes">Routes & Endpoints</a> •
<a href="#colab">Collaborators</a> •
<a href="#contribute">Contribute</a>
</p>

<h5 id="-english">🇺🇸 English</h5>

<p align="center">
<b>Full-stack delivery system for the Passaporte Burguer burger shop (Maringá-PR, Brazil): landing page, digital menu, checkout, customer area, admin panel (KDS), courier PWA and a WhatsApp attendant ("Malu"), running on Cloudflare Workers with a scale-to-zero Neon Postgres.</b>
</p>

<p align="center">
<i>The product goal is to reach the level of a delivery panel like Brendi. Every business rule is computed on the server (prices, coupons, freight, opening hours), money is always an integer in cents, and every business table carries a <code>tenant_id</code> (multi-tenant ready; today there is a single tenant). The system is engineered to cost almost nothing while the store is closed: cron jobs, keep-alive and polling endpoints consult a cached opening schedule and never wake up the database outside business hours.</i>
</p>

<h2 id="tech">💻 Technologies</h2>

Next.js 15 (App Router, Server Actions) + React 19 (Main framework)

TypeScript 5 in `strict` mode (path alias `@/*` → `src/*`)

Tailwind CSS 3 + shadcn/ui (Radix Dialog/Slot/Switch) + Lucide + `tailwindcss-animate`

Drizzle ORM 0.45 + Neon Postgres over the serverless HTTP driver (`@neondatabase/serverless`)

Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`) + Wrangler 4 (Durable Object tag cache, R2 incremental cache, Cron Triggers)

Cloudflare R2 (product images by presigned URL with `aws4fetch`, Next cache bucket, brand assets)

Zod (schemas shared between client and server)

`jose` (JWT in HttpOnly cookies) + `bcryptjs` (password hashes)

Asaas v3 (Pix and credit card) · Saipos (POS integration) · Meta WhatsApp Cloud API · Google Gemini (Malu) · Resend (password-reset e-mail) · Cloudflare Turnstile (anti-bot)

Meta Pixel + Conversions API and GA4 (optional, enabled by env)

Leaflet / react-leaflet (address map), OpenStreetMap tiles with Esri World Imagery satellite fallback logic

`@block65/webcrypto-web-push` (Web Push compatible with Workers), `qrcode` and `jsqr` (QR code generation/scanning), `@dnd-kit/*` (drag and drop in the menu manager)

Vitest 3 (114 test files / 865 tests passing at the time of this documentation)

GitHub Actions (twice-daily `pg_dump` backup of Neon to R2)

<h2 id="features">🧾 Key Features & Architecture</h2>

```mermaid
flowchart LR
    C[Customer browser] -->|HTTPS| W
    A[Admin / KDS] -->|HTTPS + __Host-admin_token| W
    M[Courier PWA /entregador] -->|HTTPS + __Host-courier_token| W
    P[Print agent - Windows Node.js] -->|Bearer pba_...| W
    subgraph CF[Cloudflare]
      W[Worker: worker.ts + OpenNext]
      R2C[(R2 passaporteburguer-cache)]
      R2F[(R2 passaporteburguer-fotos)]
      DO[(Durable Object DOShardedTagCache)]
      CR[[Cron Triggers]]
    end
    W --> R2C
    W --> DO
    W --> R2F
    CR -->|Bearer CRON_SECRET| W
    W -->|HTTP driver| N[(Neon Postgres)]
    W <--> AS[Asaas Pix/Card]
    W <--> SP[Saipos PDV]
    W <--> WA[Meta WhatsApp Cloud API]
    WA --> W
    W --> GM[Gemini - Malu]
```

**Architecture (layers under `src/`):**

| Layer               | Path                             | Responsibility                                                                                                                                                                                   |
| ------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pages / API         | `src/app/**`                     | Route groups `(storefront)`, `(customer)`, `(admin)/admin`, `(legal)`, plus `entregador`, `cardapio-rapido`, `carrinho/[token]`, `completar-cadastro`, `links` and `api/*`                       |
| Pure business rules | `src/core/**`                    | No Next/Drizzle imports; fully unit-tested (`cart`, `coupons`, `courier`, `customers`, `delivery`, `failures`, `maps`, `marketing`, `menu`, `miles`, `orders`, `schemas`, `store`, `validation`) |
| Server Actions      | `src/actions/*.ts`               | `storefront`, `admin`, `auth`, `courier`, `couriers-admin`, `customers-admin`, `dispatch-admin`, `miles`, `whatsapp-admin`                                                                       |
| Infrastructure      | `src/infra/**`                   | `db`, `auth`, `payments`, `whatsapp`, `marketing`, `miles`, `orders`, `printing`, `push`, `security`, `storage`, `tenant`, `maps`                                                                |
| Helpers             | `src/lib/**`                     | `cache`, `cron`, `health`, Saipos client, ESC/POS builders, attribution, campaign links                                                                                                          |
| Edge entry          | `worker.ts`, `src/middleware.ts` | Worker `fetch` + `scheduled`; CSRF/auth/tenant headers                                                                                                                                           |

**Business and platform highlights (all verified in code):**

- **Server-side pricing:** `src/core/cart/calculate-cart.ts` (`calculateCart`) recomputes items, add-ons (min/max selections and per-add-on quantity), minimum order, change (`changeForCents`), freight and coupon. The browser price is never trusted; coupons are validated in `src/infra/coupons.ts` (`lookupCoupon`) when validating and again when the order is created, and consumed only after payment (`consumeOrderCoupon`, `orders.coupon_consumed_at`).
- **Coupons (`coupons` table):** percent/fixed, validity, minimum, global limit, per-customer limit, first-order-only, weekdays + time window (Brasília), free shipping and free gift product; personal coupons carry `customer_id` (campaign, miles, cart). Only the single best coupon applies (`pickBestCoupon`).
- **Distance-based freight (Maringá-PR):** `src/core/delivery/quote.ts` (`calculateDeliveryQuote`): haversine × `URBAN_FACTOR` 1.28, tiers up to 6 km → R$ 6,99, 8.5 km → R$ 9,99, 11 km → R$ 12,99, outside the city or beyond 11 km is rejected. Configurable `DeliveryRules` live in `store_settings.delivery_rules` (`src/core/store/delivery-rules.ts`, used by the freight simulator and the admin form).
- **Checkout (`createOrder` in `src/actions/storefront.ts`):** requires a logged-in customer with a **validated WhatsApp** and complete profile (name + CPF); validates opening hours (cached first, fresh DB afterwards), rate limit (6 orders / 10 min per IP), idempotency key (`orders_tenant_idempotency_uq`), blocked customers, a cap of open pay-on-delivery orders (`openOfflineOrdersLimitError`), then stores immutable snapshots (`address_snapshot`, `order_items.*_snapshot`). It returns `{ ok, redirectTo }` (the browser navigates; `redirect()` inside the action freezes on Cloudflare).
- **Online payment (Asaas):** `POST /api/orders/[orderId]/payment` creates Pix or credit-card charges (transparent checkout) or returns the hosted invoice; unpaid orders stay `AWAITING_PAYMENT` and expire after 30 min (`ABANDONED_ORDER_MINUTES`, `src/infra/payments/expire-orders.ts`). The webhook is idempotent (`payment_events`) and `settlePayment` releases the order atomically (`db.batch`), consumes the coupon, credits miles and fires Saipos, WhatsApp and Meta Purchase events in `after()`. Card data (PAN/CVV) is never stored.
- **Order state machine:** `src/core/orders/state-machine.ts` — `AWAITING_PAYMENT → RECEIVED → PREPARING → OUT_FOR_DELIVERY | READY_FOR_PICKUP → DELIVERED`, with `CANCELED` available from any non-terminal state. Only the owner may cancel or manually release an online-paid order (`cancel-policy.ts`).
- **Miles / loyalty:** `src/core/miles/*` + `src/infra/miles/*`: earn per paid order, tiers by orders in a window, monthly tier benefits (discount coupon and free shipping), cashback and "free item" via personal coupon, welcome bonus, rolling validity, missions (weekly/monthly) and expiry reminders.
- **Malu (WhatsApp attendant):** text/audio/image only; **orders only through the Quick Menu** (signed link `/cardapio-rapido`). Messages are buffered/debounced (`whatsapp_inbox_buffer`, 3.5 s), a per-phone processing lock prevents double replies, Gemini is called with a model/key fallback chain, tools are `getDraftCart`, `sendQuickMenu`, `escalateToHuman`, `cancelUnpaidOrder`, `sendReviewRequest`, `requestHumanHandoff`; every answer goes through `guardrails` (values only from menu/tools) and `sanitizer` (no links). Editable knowledge base (`store_settings.bot_knowledge`) and editable automatic messages (`store_settings.bot_messages`).
- **Meta 24-hour window:** free text only within 24 h of the customer's last message (`SERVICE_WINDOW_MS`); outside it only approved templates are sent (see the table in the [WhatsApp section](#whatsapp-window)).
- **Marketing:** Links & QR Code with UTM and `?cupom=`, funnel (`funnel_events`), best sellers, abandoned-cart recovery, payment recovery, post-delivery rating (1–5), automatic win-back ruler (`marketing_settings`, `marketing_sends`), attribution cookie `pb_attr` (30 days, last click) and `pb_cupom` (7 days).
- **Admin panel (`/admin`):** KDS orders, menu/categories/add-ons/availability, coupons, deliveries, dispatch and courier settlement, customer CRM (internal note + blocking), finance (+ CSV export), marketing, miles, failures screen, config tabs ("Loja & Horários", "Bot & IA", "Impressão", "Equipe & Entregadores") and a WhatsApp inbox with human take-over.
- **Courier PWA (`/entregador`):** separate account system, shift ONLINE/OFFLINE, claim/release/complete deliveries, order-code scanning, multi-stop route, delivery issue reporting, settlement tab and Web Push.
- **Thermal printing agent:** Node.js agent installed in the store computer that polls the server and prints raw ESC/POS bytes.
- **Backups:** `.github/workflows/backup-neon.yml` (17:15 and 02:15 BRT) → `s3://passaportburguer-backups/`; restore guide in `docs/disaster-recovery.md`.

<h3 id="scale-to-zero">🌙 Edge cache & scale-to-zero (Neon)</h3>

The database only wakes up when it is really needed:

| Mechanism           | File                                                                          | Behaviour                                                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cached public reads | `src/lib/cache/store-cache.ts`                                                | `getCachedMenu`, `getCachedStoreConfig`, `getCachedDeliveryZones`, `getCachedStoreOrigin`, `getCachedOperatingSchedule` use `unstable_cache`, persisted in the R2 incremental cache by OpenNext (`open-next.config.ts`)       |
| Tags + TTLs         | `src/lib/cache/cache-tags.ts`                                                 | Tags `menu`, `store-config`, `delivery-rules`; TTL `menu` 14 400 s, `storeConfig` 14 400 s, `deliveryRules` 43 200 s, `operatingSchedule` 86 400 s. `revalidateStoreCache(...)` is called by admin mutations and never throws |
| Tag invalidation    | `wrangler.jsonc`, `open-next.config.ts`                                       | Durable Object `DOShardedTagCache` (`doShardedTagCache({ baseShardSize: 4 })`) so `revalidateTag` reaches the R2 cache                                                                                                        |
| Tenant resolution   | `src/infra/tenant/resolve.ts`                                                 | `getTenantRef()` cached 86 400 s (tag `tenant`); middleware only sets `x-tenant-host` / `x-tenant-slug`, the DB is never queried at the edge                                                                                  |
| Operating windows   | `src/lib/cron/operating-window.ts`                                            | `WINDOW_PROFILES`: `health` (15 min before open, 0 after), `saiposRetry` (+60 min), `printAgent` (+60), `whatsappFollowups` (+90), `track` (60 before / 30 after), `orderTracking` (+120)                                     |
| Guards              | `src/lib/cron/guard.ts`                                                       | `isJobWithinOperatingWindow`, `isStoreOpenWithMargin`, `isStoreOpenNow` read only the cached schedule; fallback to fixed windows (`business-hours.ts`)                                                                        |
| Keep-alive          | `src/app/api/health/route.ts`                                                 | `SELECT 1` only in production **and** inside the real window; otherwise answers `skipped` without opening a connection                                                                                                        |
| Cheap polling       | `/api/admin/orders/ping`, `/api/courier/orders?sig=`, `/api/print-agent/jobs` | Return `idle`/`unchanged` without touching Neon outside hours or when nothing changed                                                                                                                                         |

<h3 id="cron">⏱️ Cron Triggers (`wrangler.jsonc` + `src/lib/cron/jobs.ts`)</h3>

`worker.ts#scheduled` calls `GET {APP_URL}{path}` with `Authorization: Bearer $CRON_SECRET`. Triggers are only a wide envelope (UTC); each route decides if it should run.

| Cron (UTC)            | BRT window  | Route                          | Purpose                                                                                    |
| --------------------- | ----------- | ------------------------------ | ------------------------------------------------------------------------------------------ |
| `*/5 13-23,0-6 * * *` | 10:00–03:59 | `/api/cron/whatsapp-followups` | Follow-up queue, win-back campaign, payment recovery, rating requests, stalled-inbox retry |
| `*/2 18-23,0-6 * * *` | 15:00–03:59 | `/api/cron/saipos-retry`       | `retryPendingSaiposOrders` (limit 3, min age 45 s)                                         |
| `*/4 18-23,0-6 * * *` | 15:00–03:59 | `/api/health`                  | Neon keep-alive                                                                            |
| `0 2 * * *`           | 23:00       | `/api/cron/expire-orders`      | Expire unpaid orders, miles-expiry reminders, monthly tier benefits                        |

<h2 id="started">🚀 Getting started</h2>

The app is a Next.js project that is built for Cloudflare Workers with OpenNext. Locally it runs as a regular Next.js app (`next dev`).

<h3>Prerequisites</h3>

Node.js `>=20.6.0` (see `engines` in `package.json`)

Git

A Neon Postgres database (connection string with pooler/HTTP)

Cloudflare account with Workers and R2 (for deploy)

Optional for full features: Asaas, Saipos, Meta WhatsApp Cloud API, Gemini, Resend, Turnstile, Esri ArcGIS (satellite tiles)

<h3>Cloning</h3>

```bash
git clone https://github.com/jglucian0/passaporteburguer-lp
cd passaporteburguer-lp
npm install
```

<h3>Config .env variables</h3>

Copy `.env.example` to `.env.local`. Variables are read from `process.env` (Workers: `wrangler secret put NAME`; `APP_URL` is a `vars` entry in `wrangler.jsonc`). `NEXT_PUBLIC_*` variables are baked at **build** time (and into the CSP in `next.config.ts`). Never commit real `.env*` files.

```yaml
# Core
DATABASE_URL=""                      # Neon connection string
AUTH_SECRET=""                       # >= 32 chars (HS256 key for admin/courier JWT)
DEFAULT_TENANT_SLUG="passaporteburguer"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
CRON_SECRET=""                       # protects /api/cron/* and /api/health (Bearer only)

# Cloudflare R2
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET_NAME=""
R2_PUBLIC_URL=""

# Seed (npm run db:seed)
SEED_ADMIN_NAME="Administrador"
SEED_ADMIN_EMAIL=""
SEED_ADMIN_PASSWORD=""

# WhatsApp login (OTP) and anti-abuse
STORE_WHATSAPP="5544999999999"
WHATSAPP_AUTH_MODE="meta"            # "sandbox" (non-production only) | "meta"
WHATSAPP_OTP_DELIVERY="window"       # "window" | "template" | "inbound"
WHATSAPP_OTP_TEMPLATE=""             # only in "template" mode
WHATSAPP_OTP_TEMPLATE_LANG="pt_BR"
NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
TURNSTILE_SECRET_KEY=""              # production refuses OTP without it
OTP_DAILY_SEND_CAP="300"
WHATSAPP_ECHO_PAUSE_MINUTES="60"

# Meta Cloud API + Malu
WHATSAPP_PHONE_NUMBER_ID=""
WHATSAPP_ACCESS_TOKEN=""
WHATSAPP_APP_SECRET=""               # x-hub-signature-256 validation
WHATSAPP_APP_SECRET_2=""             # optional second Meta app
WHATSAPP_VERIFY_TOKEN=""             # legacy name WHATSAPP_WEBHOOK_VERIFY_TOKEN still accepted
WHATSAPP_BUSINESS_NUMBER=""
WHATSAPP_SESSION_SECRET=""           # >= 32 chars, HMAC for signed links
GEMINI_API_KEY=""
GEMINI_MODEL=""
GEMINI_API_KEY_FALLBACK=""
GEMINI_API_KEY_PAID=""
BOT_DAILY_TURN_CAP="3000"

# E-mail (password recovery)
RESEND_API_KEY=""
RESEND_FROM=""

# Saipos
SAIPOS_API_URL="https://order-api.saipos.com"
SAIPOS_PARTNER_ID=""
SAIPOS_SECRET=""
SAIPOS_STORE_ID=""
SAIPOS_WEBHOOK_SECRET=""
SAIPOS_DEFAULT_STATE="PR"
SAIPOS_DEFAULT_POSTAL_CODE=""

# Asaas
ASAAS_API_URL="https://api-sandbox.asaas.com/v3"
ASAAS_API_KEY=""
ASAAS_WEBHOOK_TOKEN=""               # sent in the asaas-access-token header

# WhatsApp templates (outside the 24 h window)
WHATSAPP_TEMPLATE_LANG="pt_BR"
WHATSAPP_TEMPLATE_WINBACK=""
WHATSAPP_TEMPLATE_SECOND_ORDER=""
WHATSAPP_TEMPLATE_MILES_EXPIRY=""
WHATSAPP_TEMPLATE_CART=""
WHATSAPP_TEMPLATE_REOPEN=""
WHATSAPP_TEMPLATE_HEADER_IMAGE=""

# Ads (optional; build-time)
NEXT_PUBLIC_META_PIXEL_ID=""
NEXT_PUBLIC_GA_ID=""
META_CAPI_TOKEN=""

# Others (optional)
GOOGLE_REVIEW_URL=""
VAPID_PUBLIC_KEY=""                  # npm run push:keys
VAPID_PRIVATE_KEY=""
VAPID_SUBJECT="mailto:contato@seudominio.com.br"
ARCGIS_API_KEY=""                    # Esri satellite tiles (Basemaps privilege only)
ARCGIS_MONTHLY_TILE_BUDGET="1500000"
NEXT_PUBLIC_MAP_TILES_URL=""         # optional custom OSM tile server (CSP + map)
```

<h3>Database</h3>

Schema lives in `src/infra/db/schema.ts` (Drizzle). Production evolves through **idempotent scripts** `src/infra/db/migrate-*.ts` (`ALTER TABLE ... IF NOT EXISTS`), exposed as `npm run db:migrate-*`. A new column in `schema.ts` **requires** running the migration in production **before** the deploy (Drizzle selects every column and breaks without it).

```bash
npm run db:push                 # create tables from schema.ts (drizzle-kit)
npm run db:migrate-all          # run every migrate-*.ts against .env.local
npm run db:migrate-all:prod     # same, against .env.production.local
npm run db:seed                 # tenant, admin user, menu
npm run db:seed-zones           # delivery zones
```

<h3>Starting</h3>

1. For Local Development:

```bash
npm run dev          # Next.js dev server
npm test             # Vitest (all suites)
npx tsc --noEmit     # type check (must be clean before committing)
```

2. For Production (Cloudflare Workers):

```bash
npx wrangler login
npx wrangler r2 bucket create passaportburguer-cache
npx wrangler secret put DATABASE_URL     # repeat for each secret (CRON_SECRET, ASAAS_*, WHATSAPP_*, ...)
npx opennextjs-cloudflare build && npx wrangler deploy
npx opennextjs-cloudflare preview        # local Workers preview
```

`wrangler.jsonc` highlights: Worker `passaporteburguer`, `nodejs_compat`, `placement.region = aws:us-east-2` (close to Neon), `limits.subrequests = 5000`, observability sampling 5 %, R2 bindings `NEXT_INC_CACHE_R2_BUCKET` (`passaporteburguer-cache`) and `passaporteburguer_fotos`, Durable Object `NEXT_TAG_CACHE_DO_SHARDED`. More in `CLOUDFLARE.md`.

Other scripts: `npm run lint`, `img:webp`, `db:sync-images`, `db:sync-descriptions`, `db:add-item`, `push:keys`, `brand:upload`, `photos:upload`.

<h3>Security (summary)</h3>

| Topic            | Implementation                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headers / CSP    | `next.config.ts`: `X-Frame-Options: DENY`, `nosniff`, HSTS, `frame-ancestors 'none'`, `object-src 'none'`, `Permissions-Policy`; CSP origins for R2, Turnstile, Esri/OSM tiles and Pixel/GA4 only when configured                                                                                                                                                                                                                       |
| CSRF             | `src/middleware.ts`: `Origin` must equal host on `POST/PUT/PATCH/DELETE` to `/api/*`, except `/api/webhooks/*` and `/api/print-agent/*` (server-to-server)                                                                                                                                                                                                                                                                              |
| Admin auth       | JWT HS256 (`jose`, `kind: "admin"`, 8 h) in cookie `__Host-admin_token` (prod); middleware protects `/admin/*`, `/api/admin/*`, `/api/upload/*`; `getActiveAdminSession` re-checks the user in the DB (30 s isolate cache) and `admin_users.token_version` revokes tokens; roles `OWNER` / `KITCHEN`                                                                                                                                    |
| Customer auth    | Server-side sessions (`sessions`, only SHA-256 of the token), cookie `customer_token` (HttpOnly, SameSite=Lax, 30 days); passwordless login by WhatsApp code `PASS-XXXX` (`whatsapp_otps`, 5 min TTL, 5 wrong attempts)                                                                                                                                                                                                                 |
| Courier auth     | Separate table `couriers` (phone + bcrypt), JWT `kind: "courier"` in `__Host-courier_token` (30 days); isolation covered by `src/infra/auth/courier-isolation.test.ts`                                                                                                                                                                                                                                                                  |
| Rate limiting    | Table `rate_limits` (`checkRateLimit`, one atomic UPSERT, fixed window, opportunistic cleanup, optional fail-closed); IP from `cf-connecting-ip` (never the first `x-forwarded-for` item). Examples: `admin:login-ip` 10/5 min, `admin:login-email` 5/15 min, `orders` 6/10 min, `pay` 30/10 min, `pay-card` 5/10 min (fail-closed), `miles-redeem` 8/10 min (fail-closed), `address` 30/min, `track` 240/10 min, `bot-turn-phone` 40/h |
| OTP cost control | `src/infra/auth/otp-guard.ts`: cooldown 60 s, 3 sends/h per phone, 10/h per IP, global daily cap (fail-closed) + Turnstile verified before any paid call                                                                                                                                                                                                                                                                                |
| Webhooks         | Asaas: `asaas-access-token` compared in constant time + idempotent `payment_events` + paid value must equal `orders.total_cents`; WhatsApp: `x-hub-signature-256` (`verifyMetaSignature`, fail-closed) and `hub.verify_token` handshake; Saipos: `SAIPOS_WEBHOOK_SECRET` (query, `x-webhook-secret` or Bearer)                                                                                                                          |
| Crons / health   | `Authorization: Bearer $CRON_SECRET` only (`?secret=` is no longer accepted); disabled when the secret is missing                                                                                                                                                                                                                                                                                                                       |
| Privacy          | CPF/phone masked on token-based order views (`order-privacy.ts`, `mask.ts`); logs carry only ids/status                                                                                                                                                                                                                                                                                                                                 |
| Tests            | `src/security/*.test.ts` (pricing and limits, admin release) plus suites per module                                                                                                                                                                                                                                                                                                                                                     |

<h3 id="whatsapp-window">💬 WhatsApp: inside vs. outside the 24 h window</h3>

| Message                                          | Outside 24 h                                               | Where to configure             |
| ------------------------------------------------ | ---------------------------------------------------------- | ------------------------------ |
| Store-open notice (same day)                     | discarded                                                  | Config → Bot messages          |
| Invitation to who chatted but did not order      | ignored                                                    | Config → Bot messages          |
| Abandoned cart reminder (~10 min after checkout) | **template** `WHATSAPP_TEMPLATE_CART` (needs a saved cart) | Config → Bot messages          |
| Pending payment reminder                         | ignored                                                    | automatic                      |
| Post-delivery rating request                     | ignored                                                    | Config → Bot messages          |
| Loyal customer reminder                          | ignored                                                    | Marketing → Automatic win-back |
| Win-back (at risk/lost)                          | **template** `WHATSAPP_TEMPLATE_WINBACK`                   | Marketing → Automatic win-back |
| Second-order invitation                          | **template** `WHATSAPP_TEMPLATE_SECOND_ORDER`              | Marketing → Automatic win-back |
| Miles expiring                                   | **template** `WHATSAPP_TEMPLATE_MILES_EXPIRY`              | env                            |

All of them respect opt-out ("PARAR"), bot paused by human attendance and (when applicable) an open store.

<h2 id="extension">🧩 Courier PWA & Thermal Print Agent</h2>

**Courier app (`/entregador`)** — installable PWA (`public/entregador.webmanifest`, scope `/entregador`; the only service worker is `public/entregador/sw.js`, push only, no cache).

1. **Install:** the owner creates the courier in _Config → Equipe & Entregadores_ (`src/actions/couriers-admin.ts`); the courier opens `/entregador`, logs in with phone + password and installs the PWA (on iPhone it must be on the home screen for push).
2. **Go online:** the ONLINE/OFFLINE switch (`setCourierShift`); OFFLINE does not poll nor build the queue.
3. **Work:** "Available" and "Mine" lists (`claimDelivery` is an atomic `UPDATE ... WHERE courier_id IS NULL`), "Scan order" (`claimDeliveryByCode`, QR `PB:<number>` printed on the ticket), multi-stop route by nearest neighbour with manual reordering and a full Google Maps link (`src/core/courier/route.ts`, `nav-urls.ts`), "Could not deliver" (`reportDeliveryIssue`), `completeDelivery` (DELIVERED + miles) and the settlement tab (`getMySettlement`).
4. **Charging rules:** the app shows only what the courier needs (address, route, call/WhatsApp, paid online or amount to collect, card machine, change, bag) and never CPF or internal values (`src/lib/courier-order.ts`). Courier payout = the order's delivery fee; cash collected goes back to the store's cash (`src/core/courier/settlement.ts`).
5. **Polling and push:** `GET /api/courier/orders?sig=` every ~6 s only with a visible screen; Web Push (`src/infra/push/courier-push.ts`) notifies ONLINE couriers when an order becomes "waiting for delivery" and only the owner when the panel assigns one. Requires `VAPID_*` (`npm run push:keys`).
6. **Back-office:** `/admin/despacho` (batch assignment, settlement per courier, "mark as settled" for the owner only — `src/actions/dispatch-admin.ts`, `src/infra/db/courier-settlement.ts`).

**Print agent** — Node.js program with no dependencies (`public/print-agent/agente-impressao.mjs` + `instalar.bat`, downloaded in _Config → Impressão_): starts with Windows, polls `GET /api/print-agent/jobs` every ~4 s (key `pba_...` as Bearer; only the hash is stored in `print_agents`), prints raw ESC/POS through the Windows spooler (any USB driver) or network `IP:9100`, and reports `POST /api/print-agent/jobs/[id]/result`. The server applies the rule (`printReasonFor` in `src/core/store/print-settings.ts`: OFF / FALLBACK / ALL), reserves `orders.printed_at` and stores ready bytes in `print_jobs` (`src/lib/escpos-ticket.ts`); jobs return to the queue after 90 s without an answer, up to 3 attempts. Without an agent, the browser of the kitchen computer can print (`AutoTicketPrinter`, `window.print()`), claiming the order first (`claimOrderPrint`) so two screens never print the same ticket.

<h2 id="routes">📍 Routes & Endpoints</h2>

**Pages**

| route                                                                                                                                                                           | description                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| <kbd>/</kbd> `(storefront)`                                                                                                                                                     | Landing page                                            |
| <kbd>/cardapio</kbd>                                                                                                                                                            | Digital menu (cached read, `getStorefrontData`)         |
| <kbd>/checkout</kbd>                                                                                                                                                            | Checkout (address map, freight, coupon, payment choice) |
| <kbd>/pagamento/[orderId]</kbd>, <kbd>/pedido/[orderId]/pagamento</kbd>                                                                                                         | Pix / card payment screen                               |
| <kbd>/meus-pedidos</kbd>, <kbd>/milhas</kbd>                                                                                                                                    | Customer area (orders and miles)                        |
| <kbd>/cardapio-rapido</kbd>                                                                                                                                                     | Quick Menu opened by the signed WhatsApp link           |
| <kbd>/carrinho/[token]</kbd>                                                                                                                                                    | Restores a saved cart (abandoned-cart recovery)         |
| <kbd>/completar-cadastro</kbd>                                                                                                                                                  | Post-WhatsApp registration (name, CPF, password)        |
| <kbd>/links</kbd>, <kbd>/termos</kbd>, <kbd>/privacidade</kbd>                                                                                                                  | Bio links page and legal pages                          |
| <kbd>/admin</kbd> + `login`, `pedidos`, `cardapio`, `cardapio/gerenciar`, `cupons`, `entregas`, `despacho`, `clientes`, `financeiro`, `marketing`, `milhas`, `falhas`, `config` | Admin panel (OWNER/KITCHEN; some screens owner-only)    |
| <kbd>/entregador</kbd>, <kbd>/entregador/login</kbd>                                                                                                                            | Courier PWA                                             |

**API routes (`src/app/api`)**

| route                                                                                                                                                                   | description                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| <kbd>GET /api/health</kbd>                                                                                                                                              | Neon keep-alive (Bearer `CRON_SECRET`; production + operating window only)                     |
| <kbd>GET /api/cron/whatsapp-followups</kbd> · <kbd>saipos-retry</kbd> · <kbd>expire-orders</kbd>                                                                        | Scheduled jobs (Bearer `CRON_SECRET`)                                                          |
| <kbd>POST /api/auth/whatsapp/init</kbd> · <kbd>GET /api/auth/whatsapp/check</kbd>                                                                                       | WhatsApp OTP login (Turnstile + rate limits)                                                   |
| <kbd>POST /api/auth/check-account</kbd> · <kbd>register</kbd> · <kbd>GET me</kbd> · <kbd>POST logout</kbd>                                                              | Customer account                                                                               |
| <kbd>GET/POST /api/orders/[orderId]/payment</kbd>                                                                                                                       | Payment status / create Pix, card, hosted invoice, cancel Pix                                  |
| <kbd>GET /api/orders/live</kbd>                                                                                                                                         | Light polling of "Meu Passaporte" (customer order status)                                      |
| <kbd>GET /api/address/search</kbd> · <kbd>geocode</kbd> · <kbd>reverse</kbd>                                                                                            | Address autocomplete/geocoding (30/min per IP)                                                 |
| <kbd>POST /api/track</kbd>                                                                                                                                              | Anonymous menu funnel events                                                                   |
| <kbd>GET /api/maps/provider</kbd> · <kbd>POST /api/maps/usage</kbd>                                                                                                     | Satellite/OSM provider decision and tile usage reporting                                       |
| <kbd>GET /api/marketing/photo</kbd>                                                                                                                                     | Menu photo as JPEG for WhatsApp template headers (public: Meta fetches it)                     |
| <kbd>POST /api/upload/presigned</kbd>                                                                                                                                   | R2 presigned upload (admin; jpeg/png/webp/avif, max 5 MB, 5 min)                               |
| <kbd>GET /api/admin/orders</kbd> · <kbd>orders/poll</kbd> · <kbd>orders/ping</kbd> · <kbd>store-status</kbd> · <kbd>whatsapp-chats</kbd> · <kbd>financeiro/export</kbd> | Admin data/polling endpoints (middleware-protected)                                            |
| <kbd>GET /api/courier/orders</kbd>                                                                                                                                      | Courier queue (session + `sig`)                                                                |
| <kbd>GET /api/print-agent/jobs</kbd> · <kbd>POST /api/print-agent/jobs/[id]/result</kbd>                                                                                | Print agent (Bearer `pba_...`)                                                                 |
| <kbd>POST /api/whatsapp/cart-submit</kbd> · <kbd>quick-coupon</kbd> · <kbd>complete-registration</kbd>                                                                  | Quick Menu cart submission, coupon preview, registration (HMAC-signed token)                   |
| <kbd>GET/POST /api/webhooks/whatsapp</kbd>                                                                                                                              | Meta webhook (handshake + signed messages)                                                     |
| <kbd>POST /api/webhooks/asaas</kbd>                                                                                                                                     | Asaas payment events                                                                           |
| <kbd>POST /api/webhooks/saipos</kbd>                                                                                                                                    | Saipos status events (`CONFIRMED`, `READY_TO_DELIVER`, `DISPATCHED`, `CONCLUDED`, `CANCELLED`) |

**Server Actions** (`src/actions`): `createOrder`, `validateCoupon`, `registerCartIntent`, `syncCartSnapshot`, `getCheckoutCustomer`, `getCustomerOrders`, `cancelCustomerOrder` (storefront); `advanceOrder`, `cancelOrder`, `createManualOrder`, `reconcileSaiposAdjustment`, `save*` / `delete*` for menu, coupons, miles, marketing, bot, print, team (admin); `loginAdmin`; `loginCourier`, `claimDelivery`, `releaseDelivery`, `completeDelivery`, `setCourierShift`, `claimDeliveryByCode`, `reportDeliveryIssue`, `saveCourierPush` (courier); `assignOrdersToCourier`, `settleCourier` (dispatch); `saveCustomerCrm`; `redeemMilesReward`, `redeemMilesCashback`; `takeOverWhatsAppChat`, `resumeWhatsAppBot`.

<h3>Database model (Drizzle — `src/infra/db/schema.ts`)</h3>

Enums: `admin_role` (`OWNER`, `KITCHEN`), `order_status`, `delivery_type` (`DELIVERY`, `PICKUP`), `payment_method` (`PIX`, `CREDIT_CARD`, `CARD_ON_DELIVERY`, `CASH`), `coupon_type`.

| Domain            | Tables                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant / settings | `tenants` (unique slug and custom domain), `store_settings` (1 per tenant: opening hours, override, delivery rules, bot messages/knowledge, print settings) |
| Access            | `admin_users`, `customers`, `sessions`, `password_resets`, `whatsapp_otps`, `rate_limits`, `couriers`                                                       |
| Catalog           | `categories`, `products`, `addon_groups`, `addons`, `delivery_zones`                                                                                        |
| Orders / payments | `orders`, `order_items`, `customer_addresses`, `coupons`, `payments`, `payment_events`, `order_timeline_events`                                             |
| WhatsApp          | `whatsapp_sessions`, `whatsapp_messages`, `whatsapp_inbox_buffer`, `whatsapp_followups`                                                                     |
| Marketing         | `marketing_settings`, `marketing_sends`, `funnel_events`, `abandoned_carts`                                                                                 |
| Miles             | `miles_settings`, `miles_rewards`, `miles_ledger`, `miles_missions`, `miles_mission_awards`                                                                 |
| Operations        | `print_agents`, `print_jobs`, `courier_push_subscriptions`, `map_usage`                                                                                     |

Money columns are `integer` cents. Business tables carry `tenant_id` with `ON DELETE CASCADE`. Operational tables keyed by phone or customer (`whatsapp_*`, `rate_limits`, `sessions`, `payments`, `order_timeline_events`) are scoped through their phone/customer/order relation and have no direct `tenant_id` column.

<h2 id="colab">🤝 Collaborators</h2>

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/jglucian0">
        <img src="https://github.com/jglucian0.png" width="100px;" alt="João Gabriel Profile Picture"/><br>
        <sub>
          <b>João Gabriel Luciano</b>
        </sub>
      </a>
    </td>
  </tr>
</table>

<h2 id="contribute">📫 Contribute</h2>

git checkout dev && git checkout -b feature/your-feature

Commit messages: short, lowercase, English, `type: description`, no scope (`feat`, `fix`, `chore`), e.g. `feat: add abandoned cart recovery`.

Ensure `npx tsc --noEmit` is clean and `npm test` passes.

Push to the production remote branch `dev` (`main` is promoted from `dev` only on request) and open a Pull Request detailing the changes.

---

<h5 id="-português">🇧🇷 Português</h5>

<p align="center">
<b>Sistema completo de delivery da hamburgueria Passaporte Burguer (Maringá-PR): landing page, cardápio digital, checkout, área do cliente, painel administrativo (KDS), PWA do entregador e atendente de WhatsApp ("Malu"), rodando em Cloudflare Workers com Neon Postgres em modo scale-to-zero.</b>
</p>

<p align="center">
<i>A meta de produto é chegar ao nível de um painel como o da Brendi. Toda regra de negócio é calculada no servidor (preços, cupons, frete, horário), dinheiro é sempre <code>integer</code> em centavos e toda tabela de negócio tem <code>tenant_id</code> (pronto para multi-tenant; hoje há um único tenant). O sistema é desenhado para custar quase nada com a loja fechada: crons, keep-alive e polling consultam um horário de funcionamento em cache e nunca acordam o banco fora do expediente.</i>
</p>

<h2 id="tech-pt">💻 Tecnologias</h2>

Next.js 15 (App Router, Server Actions) + React 19 (Framework principal)

TypeScript 5 em modo `strict` (alias `@/*` → `src/*`)

Tailwind CSS 3 + shadcn/ui (Radix Dialog/Slot/Switch) + Lucide + `tailwindcss-animate`

Drizzle ORM 0.45 + Neon Postgres pelo driver HTTP serverless (`@neondatabase/serverless`)

Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`) + Wrangler 4 (cache de tags em Durable Object, cache incremental em R2, Cron Triggers)

Cloudflare R2 (imagens de produto por URL pré-assinada com `aws4fetch`, bucket do cache do Next, identidade visual)

Zod (schemas compartilhados entre cliente e servidor)

`jose` (JWT em cookie HttpOnly) + `bcryptjs` (hash de senha)

Asaas v3 (Pix e cartão) · Saipos (PDV) · Meta WhatsApp Cloud API · Google Gemini (Malu) · Resend (e-mail de recuperação de senha) · Cloudflare Turnstile (anti-bot)

Meta Pixel + API de Conversões e GA4 (opcionais, ligados por env)

Leaflet / react-leaflet (mapa do endereço), tiles OpenStreetMap com lógica de fallback para satélite Esri World Imagery

`@block65/webcrypto-web-push` (Web Push compatível com Workers), `qrcode` e `jsqr` (gerar/ler QR Code), `@dnd-kit/*` (arrastar e soltar no gerenciador de cardápio)

Vitest 3 (114 arquivos / 865 testes passando na data desta documentação)

GitHub Actions (backup do Neon via `pg_dump` duas vezes ao dia para o R2)

<h2 id="features-pt">🧾 Principais Funcionalidades e Arquitetura</h2>

```mermaid
flowchart LR
    C[Navegador do cliente] -->|HTTPS| W
    A[Admin / KDS] -->|HTTPS + __Host-admin_token| W
    M[PWA do entregador /entregador] -->|HTTPS + __Host-courier_token| W
    P[Agente de impressão - Node.js no Windows] -->|Bearer pba_...| W
    subgraph CF[Cloudflare]
      W[Worker: worker.ts + OpenNext]
      R2C[(R2 passaporteburguer-cache)]
      R2F[(R2 passaporteburguer-fotos)]
      DO[(Durable Object DOShardedTagCache)]
      CR[[Cron Triggers]]
    end
    W --> R2C
    W --> DO
    W --> R2F
    CR -->|Bearer CRON_SECRET| W
    W -->|driver HTTP| N[(Neon Postgres)]
    W <--> AS[Asaas Pix/Cartão]
    W <--> SP[Saipos PDV]
    W <--> WA[Meta WhatsApp Cloud API]
    WA --> W
    W --> GM[Gemini - Malu]
```

**Arquitetura (camadas em `src/`):**

| Camada                | Caminho                          | Responsabilidade                                                                                                                                                                                      |
| --------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Páginas / API         | `src/app/**`                     | Grupos `(storefront)`, `(customer)`, `(admin)/admin`, `(legal)`, mais `entregador`, `cardapio-rapido`, `carrinho/[token]`, `completar-cadastro`, `links` e `api/*`                                    |
| Regra de negócio pura | `src/core/**`                    | Sem imports de Next/Drizzle; totalmente testada (`cart`, `coupons`, `courier`, `customers`, `delivery`, `failures`, `maps`, `marketing`, `menu`, `miles`, `orders`, `schemas`, `store`, `validation`) |
| Server Actions        | `src/actions/*.ts`               | `storefront`, `admin`, `auth`, `courier`, `couriers-admin`, `customers-admin`, `dispatch-admin`, `miles`, `whatsapp-admin`                                                                            |
| Infraestrutura        | `src/infra/**`                   | `db`, `auth`, `payments`, `whatsapp`, `marketing`, `miles`, `orders`, `printing`, `push`, `security`, `storage`, `tenant`, `maps`                                                                     |
| Helpers               | `src/lib/**`                     | `cache`, `cron`, `health`, cliente Saipos, ESC/POS, atribuição, links de campanha                                                                                                                     |
| Entrada de borda      | `worker.ts`, `src/middleware.ts` | `fetch` + `scheduled` do Worker; CSRF/autenticação/headers de tenant                                                                                                                                  |

**Destaques de negócio e plataforma (todos verificados no código):**

- **Preço calculado no servidor:** `src/core/cart/calculate-cart.ts` (`calculateCart`) recalcula itens, adicionais (mín./máx. de seleções e quantidade por adicional), pedido mínimo, troco (`changeForCents`), frete e cupom. O preço do navegador nunca é confiado; o cupom é validado em `src/infra/coupons.ts` (`lookupCoupon`) na validação e de novo ao criar o pedido, e só é consumido após o pagamento (`consumeOrderCoupon`, `orders.coupon_consumed_at`).
- **Cupons (tabela `coupons`):** percentual/fixo, validade, mínimo, limite total, limite por cliente, só 1º pedido, dias da semana + janela de horário (Brasília), frete grátis e brinde; cupons pessoais têm `customer_id` (campanha, milhas, carrinho). Vale um só cupom, o de maior benefício (`pickBestCoupon`).
- **Frete por distância (Maringá-PR):** `src/core/delivery/quote.ts` (`calculateDeliveryQuote`): haversine × `URBAN_FACTOR` 1,28; faixas até 6 km → R$ 6,99, 8,5 km → R$ 9,99, 11 km → R$ 12,99; fora da cidade ou além de 11 km é recusado. As `DeliveryRules` configuráveis ficam em `store_settings.delivery_rules` (`src/core/store/delivery-rules.ts`, usadas pelo simulador de frete e pelo formulário do painel).
- **Checkout (`createOrder` em `src/actions/storefront.ts`):** exige cliente logado com **WhatsApp validado** e cadastro completo (nome + CPF); valida horário (cache primeiro, banco fresco depois), rate limit (6 pedidos / 10 min por IP), chave de idempotência (`orders_tenant_idempotency_uq`), cliente bloqueado, teto de pedidos abertos para pagamento na entrega (`openOfflineOrdersLimitError`) e grava snapshots imutáveis (`address_snapshot`, `order_items.*_snapshot`). Devolve `{ ok, redirectTo }` (o navegador navega; `redirect()` dentro da action trava na Cloudflare).
- **Pagamento online (Asaas):** `POST /api/orders/[orderId]/payment` gera Pix ou cobrança no cartão (checkout transparente) ou devolve a fatura hospedada; pedido não pago fica `AWAITING_PAYMENT` e expira em 30 min (`ABANDONED_ORDER_MINUTES`, `src/infra/payments/expire-orders.ts`). O webhook é idempotente (`payment_events`) e `settlePayment` libera o pedido de forma atômica (`db.batch`), consome o cupom, credita milhas e dispara Saipos, WhatsApp e evento de compra da Meta em `after()`. PAN/CVV do cartão nunca são guardados.
- **Máquina de estados do pedido:** `src/core/orders/state-machine.ts` — `AWAITING_PAYMENT → RECEIVED → PREPARING → OUT_FOR_DELIVERY | READY_FOR_PICKUP → DELIVERED`, com `CANCELED` possível de qualquer estado não terminal. Só o proprietário cancela ou libera manualmente pedido pago online (`cancel-policy.ts`).
- **Milhas / fidelidade:** `src/core/miles/*` + `src/infra/miles/*`: acúmulo por pedido pago, níveis por pedidos numa janela, benefícios mensais de nível (cupom de desconto e frete grátis), cashback e "item grátis" por cupom pessoal, bônus de boas-vindas, validade renovável, missões (semanal/mensal) e lembretes de vencimento.
- **Malu (atendente de WhatsApp):** só texto/áudio/imagem; **pedido só pelo Cardápio Rápido** (link assinado `/cardapio-rapido`). Mensagens são agrupadas (`whatsapp_inbox_buffer`, 3,5 s), um lock por telefone evita resposta dupla, o Gemini é chamado com cadeia de modelos/chaves de reserva, as ferramentas são `getDraftCart`, `sendQuickMenu`, `escalateToHuman`, `cancelUnpaidOrder`, `sendReviewRequest`, `requestHumanHandoff`; toda resposta passa por `guardrails` (valores só do cardápio/ferramentas) e `sanitizer` (sem links). Base de conhecimento (`store_settings.bot_knowledge`) e mensagens automáticas (`store_settings.bot_messages`) editáveis.
- **Janela de 24 h da Meta:** texto livre só até 24 h após a última mensagem do cliente (`SERVICE_WINDOW_MS`); fora disso só template aprovado (ver a tabela na [seção de WhatsApp](#whatsapp-janela)).
- **Marketing:** Links & QR Code com UTM e `?cupom=`, funil (`funnel_events`), mais vendidos, recuperação de carrinho abandonado, recuperação de pagamento, avaliação pós-entrega (1–5), régua automática de resgate (`marketing_settings`, `marketing_sends`), atribuição por cookie `pb_attr` (30 dias, último clique) e `pb_cupom` (7 dias).
- **Painel administrativo (`/admin`):** pedidos (KDS), cardápio/categorias/adicionais/disponibilidade, cupons, entregas, despacho e acerto de entregadores, CRM de clientes (observação interna + bloqueio), financeiro (+ exportação CSV), marketing, milhas, tela de falhas, abas de configuração ("Loja & Horários", "Bot & IA", "Impressão", "Equipe & Entregadores") e caixa de entrada do WhatsApp com assumir atendimento humano.
- **PWA do entregador (`/entregador`):** contas separadas, turno ONLINE/OFFLINE, pegar/devolver/concluir entregas, bipagem de comanda, rota multi-paradas, registro de ocorrência, aba de acerto e Web Push.
- **Agente de impressão térmica:** programa Node.js instalado no computador da loja que consulta o servidor e imprime bytes ESC/POS crus.
- **Backups:** `.github/workflows/backup-neon.yml` (17:15 e 02:15 BRT) → `s3://passaportburguer-backups/`; guia de restauração em `docs/disaster-recovery.md`.

<h3 id="scale-to-zero-pt">🌙 Cache de borda e scale-to-zero (Neon)</h3>

O banco só acorda quando é realmente necessário:

| Mecanismo                  | Arquivo                                                                       | Comportamento                                                                                                                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leituras públicas em cache | `src/lib/cache/store-cache.ts`                                                | `getCachedMenu`, `getCachedStoreConfig`, `getCachedDeliveryZones`, `getCachedStoreOrigin`, `getCachedOperatingSchedule` usam `unstable_cache`, persistido no cache incremental em R2 pelo OpenNext (`open-next.config.ts`)            |
| Tags + TTLs                | `src/lib/cache/cache-tags.ts`                                                 | Tags `menu`, `store-config`, `delivery-rules`; TTL `menu` 14.400 s, `storeConfig` 14.400 s, `deliveryRules` 43.200 s, `operatingSchedule` 86.400 s. `revalidateStoreCache(...)` é chamado pelas mutações do painel e nunca lança erro |
| Invalidação por tag        | `wrangler.jsonc`, `open-next.config.ts`                                       | Durable Object `DOShardedTagCache` (`doShardedTagCache({ baseShardSize: 4 })`) para o `revalidateTag` chegar ao cache em R2                                                                                                           |
| Resolução de tenant        | `src/infra/tenant/resolve.ts`                                                 | `getTenantRef()` em cache por 86.400 s (tag `tenant`); o middleware só grava `x-tenant-host` / `x-tenant-slug`, o banco nunca é consultado na borda                                                                                   |
| Janelas de operação        | `src/lib/cron/operating-window.ts`                                            | `WINDOW_PROFILES`: `health` (15 min antes de abrir, 0 depois), `saiposRetry` (+60 min), `printAgent` (+60), `whatsappFollowups` (+90), `track` (60 antes / 30 depois), `orderTracking` (+120)                                         |
| Travas                     | `src/lib/cron/guard.ts`                                                       | `isJobWithinOperatingWindow`, `isStoreOpenWithMargin`, `isStoreOpenNow` leem só o horário em cache; fallback para janelas fixas (`business-hours.ts`)                                                                                 |
| Keep-alive                 | `src/app/api/health/route.ts`                                                 | `SELECT 1` só em produção **e** dentro da janela real; senão responde `skipped` sem abrir conexão                                                                                                                                     |
| Polling barato             | `/api/admin/orders/ping`, `/api/courier/orders?sig=`, `/api/print-agent/jobs` | Respondem `idle`/`unchanged` sem tocar no Neon fora do horário ou quando nada mudou                                                                                                                                                   |

<h3 id="cron-pt">⏱️ Cron Triggers (`wrangler.jsonc` + `src/lib/cron/jobs.ts`)</h3>

`worker.ts#scheduled` chama `GET {APP_URL}{rota}` com `Authorization: Bearer $CRON_SECRET`. Os triggers são só um envelope largo (UTC); cada rota decide se roda.

| Cron (UTC)            | Janela BRT  | Rota                           | Função                                                                                                      |
| --------------------- | ----------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `*/5 13-23,0-6 * * *` | 10:00–03:59 | `/api/cron/whatsapp-followups` | Fila de follow-ups, campanha de resgate, recuperação de pagamento, pedido de nota, reenvio de inbox travado |
| `*/2 18-23,0-6 * * *` | 15:00–03:59 | `/api/cron/saipos-retry`       | `retryPendingSaiposOrders` (limite 3, idade mínima 45 s)                                                    |
| `*/4 18-23,0-6 * * *` | 15:00–03:59 | `/api/health`                  | Keep-alive do Neon                                                                                          |
| `0 2 * * *`           | 23:00       | `/api/cron/expire-orders`      | Expira pedidos não pagos, lembretes de milhas vencendo, benefícios mensais de nível                         |

<h2 id="started-pt">🚀 Primeiros Passos</h2>

O app é um projeto Next.js compilado para Cloudflare Workers com OpenNext. Localmente roda como Next.js comum (`next dev`).

<h3>Prerequisites</h3>

Node.js `>=20.6.0` (campo `engines` do `package.json`)

Git

Banco Neon Postgres (connection string com pooler/HTTP)

Conta Cloudflare com Workers e R2 (para o deploy)

Opcionais para todos os recursos: Asaas, Saipos, Meta WhatsApp Cloud API, Gemini, Resend, Turnstile, Esri ArcGIS (tiles de satélite)

<h3>Cloning</h3>

```bash
git clone https://github.com/jglucian0/passaporteburguer-lp
cd passaporteburguer-lp
npm install
```

<h3>Config .env variables</h3>

Copie `.env.example` para `.env.local`. As variáveis são lidas de `process.env` (Workers: `wrangler secret put NOME`; `APP_URL` é um `vars` do `wrangler.jsonc`). As `NEXT_PUBLIC_*` entram no **build** (e no CSP do `next.config.ts`). Nunca commite `.env*` reais.

```yaml
# Essenciais
DATABASE_URL=""                      # connection string do Neon
AUTH_SECRET=""                       # >= 32 caracteres (chave HS256 dos JWT de admin/entregador)
DEFAULT_TENANT_SLUG="passaporteburguer"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
CRON_SECRET=""                       # protege /api/cron/* e /api/health (só Bearer)

# Cloudflare R2
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET_NAME=""
R2_PUBLIC_URL=""

# Seed (npm run db:seed)
SEED_ADMIN_NAME="Administrador"
SEED_ADMIN_EMAIL=""
SEED_ADMIN_PASSWORD=""

# Login por WhatsApp (OTP) e anti-abuso
STORE_WHATSAPP="5544999999999"
WHATSAPP_AUTH_MODE="meta"            # "sandbox" (só fora de produção) | "meta"
WHATSAPP_OTP_DELIVERY="window"       # "window" | "template" | "inbound"
WHATSAPP_OTP_TEMPLATE=""             # só no modo "template"
WHATSAPP_OTP_TEMPLATE_LANG="pt_BR"
NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
TURNSTILE_SECRET_KEY=""              # produção recusa OTP sem esta chave
OTP_DAILY_SEND_CAP="300"
WHATSAPP_ECHO_PAUSE_MINUTES="60"

# Meta Cloud API + Malu
WHATSAPP_PHONE_NUMBER_ID=""
WHATSAPP_ACCESS_TOKEN=""
WHATSAPP_APP_SECRET=""               # valida x-hub-signature-256
WHATSAPP_APP_SECRET_2=""             # segundo app da Meta (opcional)
WHATSAPP_VERIFY_TOKEN=""             # o nome antigo WHATSAPP_WEBHOOK_VERIFY_TOKEN ainda é aceito
WHATSAPP_BUSINESS_NUMBER=""
WHATSAPP_SESSION_SECRET=""           # >= 32 caracteres, HMAC dos links assinados
GEMINI_API_KEY=""
GEMINI_MODEL=""
GEMINI_API_KEY_FALLBACK=""
GEMINI_API_KEY_PAID=""
BOT_DAILY_TURN_CAP="3000"

# E-mail (recuperação de senha)
RESEND_API_KEY=""
RESEND_FROM=""

# Saipos
SAIPOS_API_URL="https://order-api.saipos.com"
SAIPOS_PARTNER_ID=""
SAIPOS_SECRET=""
SAIPOS_STORE_ID=""
SAIPOS_WEBHOOK_SECRET=""
SAIPOS_DEFAULT_STATE="PR"
SAIPOS_DEFAULT_POSTAL_CODE=""

# Asaas
ASAAS_API_URL="https://api-sandbox.asaas.com/v3"
ASAAS_API_KEY=""
ASAAS_WEBHOOK_TOKEN=""               # enviado no header asaas-access-token

# Templates do WhatsApp (fora da janela de 24 h)
WHATSAPP_TEMPLATE_LANG="pt_BR"
WHATSAPP_TEMPLATE_WINBACK=""
WHATSAPP_TEMPLATE_SECOND_ORDER=""
WHATSAPP_TEMPLATE_MILES_EXPIRY=""
WHATSAPP_TEMPLATE_CART=""
WHATSAPP_TEMPLATE_REOPEN=""
WHATSAPP_TEMPLATE_HEADER_IMAGE=""

# Anúncios (opcionais; entram no build)
NEXT_PUBLIC_META_PIXEL_ID=""
NEXT_PUBLIC_GA_ID=""
META_CAPI_TOKEN=""

# Outros (opcionais)
GOOGLE_REVIEW_URL=""
VAPID_PUBLIC_KEY=""                  # npm run push:keys
VAPID_PRIVATE_KEY=""
VAPID_SUBJECT="mailto:contato@seudominio.com.br"
ARCGIS_API_KEY=""                    # tiles de satélite Esri (só privilégio Mapas Base)
ARCGIS_MONTHLY_TILE_BUDGET="1500000"
NEXT_PUBLIC_MAP_TILES_URL=""         # servidor de tiles OSM próprio (opcional; CSP + mapa)
```

<h3>Banco de dados</h3>

O schema está em `src/infra/db/schema.ts` (Drizzle). Em produção o banco evolui por **scripts idempotentes** `src/infra/db/migrate-*.ts` (`ALTER TABLE ... IF NOT EXISTS`), expostos como `npm run db:migrate-*`. Coluna nova no `schema.ts` **exige** rodar a migração em produção **antes** do deploy (o Drizzle faz `select()` de todas as colunas e quebra sem ela).

```bash
npm run db:push                 # cria as tabelas a partir do schema.ts (drizzle-kit)
npm run db:migrate-all          # roda todos os migrate-*.ts em .env.local
npm run db:migrate-all:prod     # idem, em .env.production.local
npm run db:seed                 # tenant, usuário admin, cardápio
npm run db:seed-zones           # zonas de entrega
```

<h3>Starting</h3>

1. Para Desenvolvimento Local:

```bash
npm run dev          # servidor de desenvolvimento do Next.js
npm test             # Vitest (todas as suítes)
npx tsc --noEmit     # checagem de tipos (deve estar limpa antes de commitar)
```

2. Para Produção (Cloudflare Workers):

```bash
npx wrangler login
npx wrangler r2 bucket create passaportburguer-cache
npx wrangler secret put DATABASE_URL     # repita para cada segredo (CRON_SECRET, ASAAS_*, WHATSAPP_*, ...)
npx opennextjs-cloudflare build && npx wrangler deploy
npx opennextjs-cloudflare preview        # preview local no runtime de Workers
```

Destaques do `wrangler.jsonc`: Worker `passaporteburguer`, `nodejs_compat`, `placement.region = aws:us-east-2` (perto do Neon), `limits.subrequests = 5000`, amostragem de observabilidade 5 %, buckets R2 `NEXT_INC_CACHE_R2_BUCKET` (`passaporteburguer-cache`) e `passaporteburguer_fotos`, Durable Object `NEXT_TAG_CACHE_DO_SHARDED`. Mais detalhes em `CLOUDFLARE.md`.

Outros scripts: `npm run lint`, `img:webp`, `db:sync-images`, `db:sync-descriptions`, `db:add-item`, `push:keys`, `brand:upload`, `photos:upload`.

<h3>Segurança (resumo)</h3>

| Tema               | Implementação                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headers / CSP      | `next.config.ts`: `X-Frame-Options: DENY`, `nosniff`, HSTS, `frame-ancestors 'none'`, `object-src 'none'`, `Permissions-Policy`; origens do CSP para R2, Turnstile, tiles Esri/OSM e Pixel/GA4 só quando configurados                                                                                                                                                                                                                              |
| CSRF               | `src/middleware.ts`: `Origin` precisa ser o próprio host em `POST/PUT/PATCH/DELETE` de `/api/*`, exceto `/api/webhooks/*` e `/api/print-agent/*` (servidor-a-servidor)                                                                                                                                                                                                                                                                             |
| Auth do admin      | JWT HS256 (`jose`, `kind: "admin"`, 8 h) no cookie `__Host-admin_token` (prod); o middleware protege `/admin/*`, `/api/admin/*`, `/api/upload/*`; `getActiveAdminSession` revalida o usuário no banco (cache de 30 s no isolate) e `admin_users.token_version` revoga tokens; papéis `OWNER` / `KITCHEN`                                                                                                                                           |
| Auth do cliente    | Sessões no servidor (`sessions`, só o SHA-256 do token), cookie `customer_token` (HttpOnly, SameSite=Lax, 30 dias); login sem senha por código de WhatsApp `PASS-XXXX` (`whatsapp_otps`, TTL 5 min, 5 erros)                                                                                                                                                                                                                                       |
| Auth do entregador | Tabela separada `couriers` (celular + bcrypt), JWT `kind: "courier"` em `__Host-courier_token` (30 dias); isolamento coberto por `src/infra/auth/courier-isolation.test.ts`                                                                                                                                                                                                                                                                        |
| Rate limiting      | Tabela `rate_limits` (`checkRateLimit`, um UPSERT atômico, janela fixa, limpeza oportunista, falha fechada opcional); IP vem de `cf-connecting-ip` (nunca do primeiro item do `x-forwarded-for`). Exemplos: `admin:login-ip` 10/5 min, `admin:login-email` 5/15 min, `orders` 6/10 min, `pay` 30/10 min, `pay-card` 5/10 min (falha fechada), `miles-redeem` 8/10 min (falha fechada), `address` 30/min, `track` 240/10 min, `bot-turn-phone` 40/h |
| Custo do OTP       | `src/infra/auth/otp-guard.ts`: cooldown de 60 s, 3 envios/h por telefone, 10/h por IP, teto diário global (falha fechada) + Turnstile validado antes de qualquer chamada paga                                                                                                                                                                                                                                                                      |
| Webhooks           | Asaas: `asaas-access-token` em tempo constante + `payment_events` idempotente + valor pago deve ser igual a `orders.total_cents`; WhatsApp: `x-hub-signature-256` (`verifyMetaSignature`, falha fechada) e handshake `hub.verify_token`; Saipos: `SAIPOS_WEBHOOK_SECRET` (query, `x-webhook-secret` ou Bearer)                                                                                                                                     |
| Crons / health     | Somente `Authorization: Bearer $CRON_SECRET` (`?secret=` não é mais aceito); desligados sem o segredo                                                                                                                                                                                                                                                                                                                                              |
| Privacidade        | CPF/telefone mascarados nas telas de pedido por token (`order-privacy.ts`, `mask.ts`); logs levam só ids/status                                                                                                                                                                                                                                                                                                                                    |
| Testes             | `src/security/*.test.ts` (preço e limites, liberação admin) além das suítes por módulo                                                                                                                                                                                                                                                                                                                                                             |

<h3 id="whatsapp-janela">💬 WhatsApp: o que sai dentro e fora das 24 h</h3>

| Disparo                                                   | Fora das 24 h                                                 | Onde configurar                |
| --------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------ |
| Aviso de abertura (loja abriu no mesmo dia)               | descartado                                                    | Config → Mensagens do bot      |
| Convite a quem puxou conversa e não pediu                 | ignorado                                                      | Config → Mensagens do bot      |
| Lembrete de carrinho abandonado (~10 min após o checkout) | **template** `WHATSAPP_TEMPLATE_CART` (só com carrinho salvo) | Config → Mensagens do bot      |
| Lembrete de pagamento pendente                            | ignorado                                                      | automático                     |
| Pedido de nota pós-entrega                                | ignorado                                                      | Config → Mensagens do bot      |
| Lembrete de cliente fiel                                  | ignorado                                                      | Marketing → Resgate Automático |
| Resgate (em risco/perdido)                                | **template** `WHATSAPP_TEMPLATE_WINBACK`                      | Marketing → Resgate Automático |
| Convite ao 2º pedido                                      | **template** `WHATSAPP_TEMPLATE_SECOND_ORDER`                 | Marketing → Resgate Automático |
| Milhas vencendo                                           | **template** `WHATSAPP_TEMPLATE_MILES_EXPIRY`                 | env                            |

Todos respeitam opt-out ("PARAR"), bot pausado por atendimento humano e (quando aplicável) loja aberta.

<h2 id="extension-pt">🧩 PWA do Entregador e Agente de Impressão Térmica</h2>

**App do entregador (`/entregador`)** — PWA instalável (`public/entregador.webmanifest`, escopo `/entregador`; o único service worker é `public/entregador/sw.js`, só push, sem cache).

1. **Instale:** o dono cria o entregador em _Config → Equipe & Entregadores_ (`src/actions/couriers-admin.ts`); o entregador abre `/entregador`, entra com celular + senha e instala o PWA (no iPhone precisa estar na tela inicial para receber push).
2. **Fique online:** chave ONLINE/OFFLINE (`setCourierShift`); OFFLINE não consulta nem monta a fila.
3. **Trabalhe:** listas "Disponíveis" e "Minhas" (`claimDelivery` é um `UPDATE ... WHERE courier_id IS NULL` atômico), "Bipar comanda" (`claimDeliveryByCode`, QR `PB:<número>` impresso na comanda), rota multi-paradas por vizinho mais próximo com reordenação manual e link completo do Google Maps (`src/core/courier/route.ts`, `nav-urls.ts`), "Não consegui entregar" (`reportDeliveryIssue`), `completeDelivery` (DELIVERED + milhas) e aba de acerto (`getMySettlement`).
4. **Regras de cobrança:** o app mostra só o necessário (endereço, rota, ligar/WhatsApp, pago online ou valor a cobrar, máquina, troco, sacola) e nunca CPF nem valores internos (`src/lib/courier-order.ts`). Repasse do entregador = taxa de entrega do pedido; o dinheiro cobrado na rua volta ao caixa (`src/core/courier/settlement.ts`).
5. **Consulta e push:** `GET /api/courier/orders?sig=` a cada ~6 s só com a tela visível; Web Push (`src/infra/push/courier-push.ts`) avisa os entregadores ONLINE quando o pedido vira "aguardando entrega" e só o dono quando o painel atribui. Exige `VAPID_*` (`npm run push:keys`).
6. **Retaguarda:** `/admin/despacho` (atribuição em lote, acerto por entregador, "Marcar como acertado" só para o dono — `src/actions/dispatch-admin.ts`, `src/infra/db/courier-settlement.ts`).

**Agente de impressão** — programa Node.js sem dependências (`public/print-agent/agente-impressao.mjs` + `instalar.bat`, baixados em _Config → Impressão_): liga com o Windows, consulta `GET /api/print-agent/jobs` a cada ~4 s (chave `pba_...` em Bearer; só o hash fica em `print_agents`), imprime ESC/POS cru pelo spooler do Windows (qualquer driver USB) ou rede `IP:9100` e informa o resultado em `POST /api/print-agent/jobs/[id]/result`. O servidor aplica a regra (`printReasonFor` em `src/core/store/print-settings.ts`: OFF / FALLBACK / ALL), reserva `orders.printed_at` e grava os bytes prontos em `print_jobs` (`src/lib/escpos-ticket.ts`); jobs voltam à fila após 90 s sem resposta, até 3 tentativas. Sem agente, o navegador do computador da cozinha pode imprimir (`AutoTicketPrinter`, `window.print()`), reivindicando o pedido antes (`claimOrderPrint`) para duas telas nunca imprimirem a mesma comanda.

<h2 id="routes-pt">📍 Rotas e Endpoints</h2>

**Páginas**

| rota                                                                                                                                                                            | descrição                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| <kbd>/</kbd> `(storefront)`                                                                                                                                                     | Landing page                                                    |
| <kbd>/cardapio</kbd>                                                                                                                                                            | Cardápio digital (leitura em cache, `getStorefrontData`)        |
| <kbd>/checkout</kbd>                                                                                                                                                            | Checkout (mapa de endereço, frete, cupom, forma de pagamento)   |
| <kbd>/pagamento/[orderId]</kbd>, <kbd>/pedido/[orderId]/pagamento</kbd>                                                                                                         | Tela de pagamento Pix / cartão                                  |
| <kbd>/meus-pedidos</kbd>, <kbd>/milhas</kbd>                                                                                                                                    | Área do cliente (pedidos e milhas)                              |
| <kbd>/cardapio-rapido</kbd>                                                                                                                                                     | Cardápio Rápido aberto pelo link assinado do WhatsApp           |
| <kbd>/carrinho/[token]</kbd>                                                                                                                                                    | Restaura carrinho salvo (resgate de carrinho abandonado)        |
| <kbd>/completar-cadastro</kbd>                                                                                                                                                  | Cadastro pós-WhatsApp (nome, CPF, senha)                        |
| <kbd>/links</kbd>, <kbd>/termos</kbd>, <kbd>/privacidade</kbd>                                                                                                                  | Página de links (bio) e páginas legais                          |
| <kbd>/admin</kbd> + `login`, `pedidos`, `cardapio`, `cardapio/gerenciar`, `cupons`, `entregas`, `despacho`, `clientes`, `financeiro`, `marketing`, `milhas`, `falhas`, `config` | Painel administrativo (OWNER/KITCHEN; algumas telas só do dono) |
| <kbd>/entregador</kbd>, <kbd>/entregador/login</kbd>                                                                                                                            | PWA do entregador                                               |

**Rotas de API (`src/app/api`)**

| rota                                                                                                                                                                    | descrição                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| <kbd>GET /api/health</kbd>                                                                                                                                              | Keep-alive do Neon (Bearer `CRON_SECRET`; só produção + janela de operação)                           |
| <kbd>GET /api/cron/whatsapp-followups</kbd> · <kbd>saipos-retry</kbd> · <kbd>expire-orders</kbd>                                                                        | Jobs agendados (Bearer `CRON_SECRET`)                                                                 |
| <kbd>POST /api/auth/whatsapp/init</kbd> · <kbd>GET /api/auth/whatsapp/check</kbd>                                                                                       | Login por código de WhatsApp (Turnstile + rate limits)                                                |
| <kbd>POST /api/auth/check-account</kbd> · <kbd>register</kbd> · <kbd>GET me</kbd> · <kbd>POST logout</kbd>                                                              | Conta do cliente                                                                                      |
| <kbd>GET/POST /api/orders/[orderId]/payment</kbd>                                                                                                                       | Status do pagamento / criar Pix, cartão, fatura hospedada, cancelar Pix                               |
| <kbd>GET /api/orders/live</kbd>                                                                                                                                         | Polling leve do "Meu Passaporte" (status dos pedidos do cliente)                                      |
| <kbd>GET /api/address/search</kbd> · <kbd>geocode</kbd> · <kbd>reverse</kbd>                                                                                            | Autocomplete/geocodificação de endereço (30/min por IP)                                               |
| <kbd>POST /api/track</kbd>                                                                                                                                              | Eventos anônimos do funil do cardápio                                                                 |
| <kbd>GET /api/maps/provider</kbd> · <kbd>POST /api/maps/usage</kbd>                                                                                                     | Decisão satélite/OSM e relato de consumo de tiles                                                     |
| <kbd>GET /api/marketing/photo</kbd>                                                                                                                                     | Foto do lanche em JPEG para cabeçalho de template do WhatsApp (pública: a Meta busca)                 |
| <kbd>POST /api/upload/presigned</kbd>                                                                                                                                   | Upload pré-assinado no R2 (admin; jpeg/png/webp/avif, máx. 5 MB, 5 min)                               |
| <kbd>GET /api/admin/orders</kbd> · <kbd>orders/poll</kbd> · <kbd>orders/ping</kbd> · <kbd>store-status</kbd> · <kbd>whatsapp-chats</kbd> · <kbd>financeiro/export</kbd> | Dados/polling do admin (protegidos pelo middleware)                                                   |
| <kbd>GET /api/courier/orders</kbd>                                                                                                                                      | Fila do entregador (sessão + `sig`)                                                                   |
| <kbd>GET /api/print-agent/jobs</kbd> · <kbd>POST /api/print-agent/jobs/[id]/result</kbd>                                                                                | Agente de impressão (Bearer `pba_...`)                                                                |
| <kbd>POST /api/whatsapp/cart-submit</kbd> · <kbd>quick-coupon</kbd> · <kbd>complete-registration</kbd>                                                                  | Envio da sacola do Cardápio Rápido, prévia de cupom, cadastro (token assinado por HMAC)               |
| <kbd>GET/POST /api/webhooks/whatsapp</kbd>                                                                                                                              | Webhook da Meta (handshake + mensagens assinadas)                                                     |
| <kbd>POST /api/webhooks/asaas</kbd>                                                                                                                                     | Eventos de pagamento do Asaas                                                                         |
| <kbd>POST /api/webhooks/saipos</kbd>                                                                                                                                    | Eventos de status do Saipos (`CONFIRMED`, `READY_TO_DELIVER`, `DISPATCHED`, `CONCLUDED`, `CANCELLED`) |

**Server Actions** (`src/actions`): `createOrder`, `validateCoupon`, `registerCartIntent`, `syncCartSnapshot`, `getCheckoutCustomer`, `getCustomerOrders`, `cancelCustomerOrder` (vitrine); `advanceOrder`, `cancelOrder`, `createManualOrder`, `reconcileSaiposAdjustment`, `save*` / `delete*` de cardápio, cupons, milhas, marketing, bot, impressão, equipe (admin); `loginAdmin`; `loginCourier`, `claimDelivery`, `releaseDelivery`, `completeDelivery`, `setCourierShift`, `claimDeliveryByCode`, `reportDeliveryIssue`, `saveCourierPush` (entregador); `assignOrdersToCourier`, `settleCourier` (despacho); `saveCustomerCrm`; `redeemMilesReward`, `redeemMilesCashback`; `takeOverWhatsAppChat`, `resumeWhatsAppBot`.

<h3>Modelo de dados (Drizzle — `src/infra/db/schema.ts`)</h3>

Enums: `admin_role` (`OWNER`, `KITCHEN`), `order_status`, `delivery_type` (`DELIVERY`, `PICKUP`), `payment_method` (`PIX`, `CREDIT_CARD`, `CARD_ON_DELIVERY`, `CASH`), `coupon_type`.

| Domínio                | Tabelas                                                                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant / configurações | `tenants` (slug e domínio customizado únicos), `store_settings` (1 por tenant: horários, override, regras de entrega, mensagens/conhecimento do bot, impressão) |
| Acesso                 | `admin_users`, `customers`, `sessions`, `password_resets`, `whatsapp_otps`, `rate_limits`, `couriers`                                                           |
| Catálogo               | `categories`, `products`, `addon_groups`, `addons`, `delivery_zones`                                                                                            |
| Pedidos / pagamentos   | `orders`, `order_items`, `customer_addresses`, `coupons`, `payments`, `payment_events`, `order_timeline_events`                                                 |
| WhatsApp               | `whatsapp_sessions`, `whatsapp_messages`, `whatsapp_inbox_buffer`, `whatsapp_followups`                                                                         |
| Marketing              | `marketing_settings`, `marketing_sends`, `funnel_events`, `abandoned_carts`                                                                                     |
| Milhas                 | `miles_settings`, `miles_rewards`, `miles_ledger`, `miles_missions`, `miles_mission_awards`                                                                     |
| Operação               | `print_agents`, `print_jobs`, `courier_push_subscriptions`, `map_usage`                                                                                         |

Colunas de dinheiro são `integer` em centavos. Tabelas de negócio têm `tenant_id` com `ON DELETE CASCADE`. Tabelas operacionais chaveadas por telefone ou cliente (`whatsapp_*`, `rate_limits`, `sessions`, `payments`, `order_timeline_events`) são escopadas pela relação com telefone/cliente/pedido e não têm coluna `tenant_id` própria.

<h2 id="colab-pt">🤝 Colaboradores</h2>

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/jglucian0">
        <img src="https://github.com/jglucian0.png" width="100px;" alt="João Gabriel Profile Picture"/><br>
        <sub>
          <b>João Gabriel Luciano</b>
        </sub>
      </a>
    </td>
  </tr>
</table>

<h2 id="contribute-pt">📫 Contribuições</h2>

git checkout dev && git checkout -b feature/sua-feature

Mensagens de commit: curtas, minúsculas, em inglês, `tipo: descrição`, sem escopo (`feat`, `fix`, `chore`), ex.: `feat: add abandoned cart recovery`.

Certifique-se de que `npx tsc --noEmit` está limpo e `npm test` passa.

Envie para a branch `dev` do remoto de produção (`main` só é promovida a partir da `dev` quando pedido) e abra um Pull Request detalhando as alterações.
