# System Topology, Deployments, and Environment Configuration

This document provides an authoritative overview of Future Forge's operational topology: what services run where, how they communicate, and how each component is configured with environment variables.

---

## 1. System Topology Overview

```mermaid
flowchart TB
    subgraph Browser["Learner / Player Browser (Zero DB/S3 Access)"]
        GameClient["Playable Game SPA<br/>(ff.warmersun.com)"]
        PortalClient["Account & Billing SPA<br/>(warmersun.com/portal/)"]
    end

    subgraph GameProcess["Playable game (long-running Node, zero DB/S3 access)"]
        GameServer["Future Forge Node.js Server<br/>(server.mjs)<br/>• WebSockets (Friends Rooms)<br/>• xAI Grok API Client<br/>• Disk Cache (data/tts-cache/)<br/><i>(Holds ZERO DB or S3 credentials)</i>"]
    end

    subgraph HereNow["here.now Static CDN (Zero DB/S3 Access)"]
        HereNowSite["here.now Site: autumn-linden-y6rk<br/>(warmersun.com/portal/)<br/>• Static HTML/JS/CSS<br/>• Upstream Proxies (.herenow/proxy.json)"]
    end

    subgraph ExternalServices["External APIs & Auth"]
        Clerk["Clerk Auth & Billing"]
        XAI["xAI Grok API<br/>(api.x.ai)"]
    end

    subgraph NeonCloud["Neon Cloud Platform (AWS us-east-2)"]
        subgraph ServerlessIsolation["SOLE ACCESS LAYER"]
            CloudApi["cloudapi Serverless Function<br/>(cloud.warmersun.com)<br/><b>SOLE ENTITY with Database & Object Store Credentials</b>"]
        end

        subgraph NeonStorage["Protected Neon Data Plane (Private / Gated)"]
            PostgresDB[("Lakebase Postgres (neondb)<br/>• Users, Runs, Scores, Handshakes<br/><b>Connected ONLY by cloudapi</b>")]
            ObjectStore[("Neon Object Store (S3-compatible)<br/>• Private 'quests' bucket (catalog)<br/>• Private 'assets' bucket<br/><b>Read ONLY by cloudapi</b>")]
        end
    end

    %% Network flows
    GameClient -->|"HTTPS / WSS"| GameServer
    GameClient -->|"Account Portal sign-in"| Clerk
    GameServer -->|"LLM / Imagine / TTS"| XAI
    GameServer -->|"HTTPS Quota & Catalog calls<br/>(via cloud.warmersun.com)"| CloudApi

    PortalClient -->|"Static files"| HereNowSite
    HereNowSite -->|"Proxy /api/health & /api/device/complete"| CloudApi
    PortalClient -->|"Direct CORS API calls"| CloudApi
    PortalClient -->|"Sign-in & Billing UI"| Clerk

    %% EXCLUSIVE DATABASE & OBJECT STORE ACCESS
    CloudApi ==>|"<b>EXCLUSIVE:</b> Pooled SQL :5432"| PostgresDB
    CloudApi ==>|"<b>EXCLUSIVE:</b> S3 GetObject (Private Bucket)"| ObjectStore
    CloudApi -->|"JWT Verification & Webhooks"| Clerk
```

> [!IMPORTANT]
> **Strict Data Plane Isolation: Serverless Functions are the SOLE DB & Storage Client**
> - **Only the serverless Neon Function (`cloudapi`) connects to Lakebase Postgres and the Neon Object Store.**
> - **The game server** holds **zero** database connection strings and **zero** object storage credentials. It communicates exclusively over HTTPS with `cloudapi` (`/api/internal/ai/reserve` and `/api/quests`).
> - **Browser Clients** (both Game SPA and Portal SPA) never touch Postgres or the private S3 buckets directly.
> - **The private `quests` bucket is completely sealed** from public read; `cloudapi` is the sole reader, enforcing authentication and subscription checks before serving quest data.

---

## 2. What Is Running Where

### 2.1. Portal SPA on here.now

| Property | Detail |
| --- | --- |
| **Platform** | **here.now** (Static site hosting / CDN) |
| **Site Identifier** | `autumn-linden-y6rk` (`https://autumn-linden-y6rk.here.now/`) |
| **Mounted Custom Domain** | `https://warmersun.com/portal/` |
| **Source Directory** | `portal/` |
| **Published Bundle** | `portal/index.html`, `portal/app.js`, `portal/app.css`, HTML route shells (`signin`, `subscribe`), and `.herenow/proxy.json` |

#### Key Responsibilities
- **Account Dashboard (`/portal/`)**: Displays player identity, cloud progress, unlocked achievements, and claimed collector cards.
- **Learner Sign-In (`/portal/signin`)**: Mounts Clerk's sign-in component and finishes the device-code login used by every game host except `https://ff.warmersun.com`. That hosted game loads Clerk and signs in on the Account Portal at `https://accounts.warmersun.com/sign-in`, then returns to the game. `https://cloud.warmersun.com` is the API, not the sign-in page.
- **Subscription & Pricing (`/portal/subscribe`)**: Renders Clerk's Pricing Table and subscription checkout drawer for Warmer Sun Cloud memberships.

#### Runtime Discovery & Upstream Proxies
The SPA contains **no build-time secrets or static environment variables**. Instead, it dynamically discovers its configuration at runtime:
1. When loaded, `portal/app.js` fetches `/api/health` relative to itself.
2. The file `.herenow/proxy.json` (deployed from `portal/here-now/proxy.json`) routes specific endpoints directly to the backend:
   - `GET /api/health` &rarr; `https://cloud.warmersun.com/api/health`
   - `POST /api/device/complete` &rarr; `https://cloud.warmersun.com/api/device/complete`
3. `/api/health` responds with the active Clerk Publishable Key (`clerk.publishableKey`), backend API origin (`apiOrigin`), and allowed device origins.
4. Subsequent authenticated calls from the SPA send the user's Clerk JWT directly to `https://cloud.warmersun.com` using origin-bound CORS.

---

### 2.2. Portal Backend APIs on Neon Functions

| Property | Detail |
| --- | --- |
| **Platform** | **Neon Compute Functions** (`@neon/functions` serverless runtime) |
| **Project & Branch** | Project `proud-hill-53375382`, branch `main` (AWS `us-east-2`) |
| **Production Domain** | `https://cloud.warmersun.com` (Neon custom domain CNAME) |
| **Deployment Config** | `neon.portal.ts` (`neon deploy --config neon.portal.ts`) |
| **Primary Function** | `cloudapi` (source: `portal/functions/cloud-api-entry.mjs` &rarr; `portal/functions/cloud-api.mjs`) |
| **Diagnostic Function** | `portalgate` (API key smoke test, source: `portal/functions/api-key-check.ts` in dev/staging `neon.ts`) |

#### Serverless Function Architecture
The `cloudapi` function acts as the unified API gateway for Warmer Sun Cloud. It is stateless, automatically scales to zero when idle, connects to Neon PostgreSQL through an attached connection pooler, and holds private bucket credentials for reading official quest packages.

#### Complete Catalog of Backend APIs

##### 1. Health & Device Handshake (`portal/functions/cloud-api.mjs`)
- `GET /api/health`  
  Public health check. Returns service status, database connectivity, allowed CORS origins, and dynamic Clerk frontend configuration (`clerk.publishableKey`, `apiOrigin`).
- `POST /api/device/start`  
  Initiates the loopback/game sign-in handshake. Stores a 5-minute hashed one-time code in `device_handshakes` and returns the user sign-in URL (`https://warmersun.com/portal/signin?device=<code>`).
- `POST /api/device/complete`  
  Called by the portal SPA once the user authenticates with Clerk. Validates the bearer Clerk session token and binds a newly minted game session JWT to the device code.
- `GET /api/device/status?code=<code>`  
  Polled by the game client. Atomically consumes the completed handshake, removes the code, and delivers the minted game session JWT to the game.

##### 2. Account & Collector Cards (`portal/functions/account-routes.mjs`)
- `GET /api/me`  
  Returns learner identity, account standing, active Content subscription status, and hosted AI `usage` (`budget`, `spent`, `held`, `remaining`, `periodEnd`, `topUpUrl`). Signed-in accounts start with `remaining: 0` until a $20 Stripe top-up adds 15,000 points.
- `GET /api/me/cards`  
  Returns the list of collector cards unlocked and claimed by the learner.
- `POST /api/me/cards/:id/collect`  
  Claims an unlocked collector card to the learner's cloud inventory.

##### 3. Player Progress & Runs (`portal/functions/player-routes.mjs`)
- `GET /api/me/runs`  
  Retrieves historical quest runs for the signed-in player.
- `POST /api/me/runs/start`  
  Records the start of a new quest run session.
- `POST /api/me/runs`  
  Records completed run outcomes, evaluation scores, star ratings, and pathway metrics.
- `POST /api/me/runs/share`  
  Creates a shareable summary and payload for a completed run.
- `POST /api/me/import`  
  Imports anonymous local runs (from browser `localStorage`) into the user's permanent Neon profile upon first sign-in.
- `GET /api/me/pins` / `PUT /api/me/pins`  
  Reads and updates the player's pinned quest list.
- `GET /api/me/run-state` / `PUT /api/me/run-state`  
  Reads and saves in-flight quest execution state (powers the title-screen **Continue** button across devices).
- `GET /api/me/profile` / `PUT /api/me/profile`  
  Reads and updates the player's public profile (display handle, avatar).
- `GET /api/me/achievements`  
  Lists all unlocked milestones, badges, and achievements.

##### 4. Quests & Leaderboard Writes (`portal/functions/quest-write-routes.mjs`)
- `POST /api/report`  
  Accepts user feedback or content moderation reports.
- `POST /api/me/quests/:id/score`  
  Submits a verified quest score to the global leaderboard. Enforces run ownership and atomically updates leaderboard rankings.
- `PUT /api/me/quests/:id/still`  
  Submits a screenshot/still image for top leaderboard slots with automatic eviction of displaced ranks.

##### 5. Public Catalog, Profiles & Leaderboards (`portal/functions/public-routes.mjs`)
- `GET /api/quests`  
  Returns the public catalog of available quests (cached).
- `GET /api/quests/:id`  
  Retrieves a specific quest package manifest or metadata.
- `POST /api/quests/resolve-context`  
  Resolves quest world context and simulation parameters.
- `GET /api/u/:username`  
  Fetches public player profile, achievements, and showcase cards.
- `GET /api/board` / `GET /api/board/:questId`  
  Retrieves global quest leaderboards.
- `GET /api/board/:questId/still/:userId`  
  Fetches a player's submitted leaderboard still image.
- `GET /card/:id`  
  Renders the public collector card HTML and serves the OpenGraph preview image.

##### 6. Billing, Quota & Webhooks (`portal/functions/billing-routes.mjs`)
- `POST /api/me/ai/reserve`  
  Browser-initiated quota reserve hold prior to running AI operations.
- `POST /api/internal/ai/reserve`  
  Server-to-server quota reservation called by the hosted game server; authenticated via the shared secret `X-FF-Secret`.
- `POST /api/me/ai/settle`  
  Finalizes and settles actual AI compute points spent against a prior reservation.
- `POST /api/webhooks/clerk`  
  Svix-verified webhook endpoint listening for Clerk user and billing events (`subscription.created`, `subscription.updated`, `subscription.deleted`, `user.deleted`).
- `POST /api/webhooks/stripe`  
  Stripe-verified webhook endpoint listening for Stripe Payment Link events (`checkout.session.completed`, `checkout.session.async_payment_succeeded`) to add 15,000 points to the user's hosted AI balance.

---

### 2.3. Playable game at `ff.warmersun.com`

The playable game is a long-running Node process (`npm start` → `server.mjs`). It is not the portal, and it is not a Neon Function. The hosted Cloud API is the Neon Function `cloudapi`. This repo does not include `render.yaml` or a Cloudflare Tunnel config.

| Property | Detail |
| --- | --- |
| **Process** | `server.mjs` (`npm start`) |
| **Public URL** | `https://ff.warmersun.com` |
| **Portal API** | `https://cloud.warmersun.com` (Neon Function `cloudapi`) |
| **Core Components** | Playable Game SPA, WebSockets engine, xAI Grok client, local disk cache |

Self-host is the same process: `npm start` on a machine you operate.

#### Why the Game App Runs as a Long-Running Process (Not Serverless)
1. **Real-time WebSockets**: Future Forge includes cooperative multiplayer "Friends" rooms (`/ws`). Persistent WebSockets require a stateful process to hold room state, peer lists, and low-latency broadcast channels.
2. **Disk Caching**: Synthesized speech audio is cached on disk under `data/tts-cache/` to eliminate duplicate xAI TTS costs across repeated quest play.
3. **xAI API Execution & Live AI Search**: The game server directly handles prompt assembly, vision inspection, and real-time web & X search (`FF_AI_SEARCH=1` or `--ai-search`) using xAI Grok (`FF_XAI_API_KEY`). Co-inventor text stays one buffered JSON response unless `FF_CO_INVENT_STREAM=1` and the browser sends `Accept: text/event-stream` for a conversational mode. A separate switch, `FF_CO_INVENT_PROMPT_COMPACT=1`, uses the shorter conversational prompt. That prompt still includes the world-clock line and, for the tutor, the send-to-read rule that offers one matching lesson page and its illustration. Leave the compact switch unset. Voice stays on its own realtime path. Ordinary hosted conversation, including the lesson tutor, forwards the reserved output-token ceiling into the provider call. This is a budget correction, not a measured speedup. Live first-useful-sentence latency has not been measured. The portal HTTP route reads the same three flags. Portal rooms stay disabled.

---

### 2.4. Neon Platform Services: RDBMS and Object Store

Neon provides the managed serverless infrastructure underpinning Warmer Sun Cloud:

| Neon Service | Configuration & Usage |
| --- | --- |
| **Lakebase Postgres (RDBMS)** | **Database:** `neondb` on project `proud-hill-53375382`, branch `main` (AWS `us-east-2`).<br/>**Connection Pooling:** Serverless functions connect via Neon's connection pooler (`ep-...-pooler...` on port 5432) to prevent connection spikes under concurrent traffic.<br/>**Direct Endpoint:** Dedicated unpooled host (`ep-...`) used for schema migrations and DDL operations.<br/>**Key Tables:** `users`, `runs`, `quest_scores`, `user_collector_cards`, `collector_cards`, `device_handshakes`, `clerk_webhook_events`. |
| **Neon Object Store (S3-Compatible)** | **Private Buckets:**<br/>• `quests`: Stores official quest packages, lesson manifests, scenario packs, assets, and AI tutor context. Gated behind authentication; read only by `cloudapi` and never exposed directly to browser inspection.<br/>• `assets`: Stores brand marks, illustrations, and static badges.<br/>**API Compatibility:** S3 API standard, queried via `@aws-sdk/client-s3` using storage credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`). |

---

## 3. Environment Variable Configuration Guide

This section details all environment variables required for each running application, what each variable does, and exactly where to locate or generate its value.

### 3.1. Game process (`server.mjs`)

**Config Location:** `.env` (gitignored, copied from `.env.example`) or `.env.local`.

| Variable | Required? | Default / Example | Purpose | Where to Find the Value |
| --- | --- | --- | --- | --- |
| `FF_PORT` | Optional | `8765` | Local TCP port for the game server to listen on. | Set manually in `.env`. Default is `8765`. |
| `FF_HOST` | Optional | `0.0.0.0` | Network interface to bind (`0.0.0.0` for all interfaces, `127.0.0.1` for loopback). | Set manually in `.env`. |
| `FF_PORTAL_URL` | **Required** for Cloud | `https://cloud.warmersun.com` | Base origin of the portal backend API (Neon Function). Used for device sign-in, cloud saves, and quota checks. | Constant: `https://cloud.warmersun.com` (custom domain of the Neon `cloudapi` Function). |
| `FF_PORTAL_UI_URL` | **Required** for Cloud | `https://warmersun.com/portal/` | Public URL of the portal SPA. Used for generating sign-in links and upgrade prompts. | Constant: `https://warmersun.com/portal/`. |
| `FF_PORTAL_QUESTS` | Optional | `1` | Set to `1` to fetch quests from the hosted Neon portal catalog instead of relying solely on local disk. | Operator preference. Set to `1` on hosted deployment. |
| `FF_CLOUD_AI` | Optional | `1` | Set to `1` to enforce cloud AI subscription quota verification via portal before calling xAI. | Operator preference. Set to `1` on the production hosted service. |
| `FF_API_SECRET` | **Required** if `FF_CLOUD_AI=1` | `(random 64-char secret)` | Shared secret between game server and portal Function. Sent as header `X-FF-Secret` for internal quota reserve calls (`/api/internal/ai/reserve`). | Generate with `openssl rand -hex 32` (note the `-hex` flag to produce a readable hex string, or use `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`). Must match `FF_API_SECRET` configured on the Neon `cloudapi` Function. |
| `FF_XAI_API_KEY` | **Required** for AI | `xai-...` | API key used by the game server to invoke xAI Grok for co-inventing, text, images, and voice. | **xAI Console** ([console.x.ai](https://console.x.ai/)) &rarr; **API Keys** &rarr; **Create Key**. |
| `FF_XAI_MODEL` | Optional | `grok-4.7` | xAI Grok model used for reasoning and conversational co-invention. | Set in `.env`. Options include `grok-4.7` or newer Grok versions. |
| `FF_XAI_IMAGE_MODEL` | Optional | `grok-imagine-image` | xAI model used for generating scenario and card images. | Set in `.env`. Default is `grok-imagine-image`. |
| `FF_AI_SEARCH` | Optional | `1` | Enables live web and X (Twitter) search via Grok for timing/feasibility checks and "Ask for ideas" sparks. Off by default (can also be passed as CLI flag `--ai-search`). | Set to `1` in `.env` (or pass `--ai-search` to `server.mjs`). Force off with `--no-ai-search`. |
| `FF_CO_INVENT_STREAM` | Optional | off | When `1`, conversational modes (chat, spark, suggest-stack, draft-name, draft-how, draft-impact, push-further, explain-techs, art-of-the-possible, sit, scamper, complete-picture) may answer with server-sent events if the request `Accept` header asks for `text/event-stream`. Flag off, a missing Accept header, or any other mode still returns one JSON body, and that response is not retried. While the model is still thinking, the reasoning trace is one full-width Thinking block. It collapses as a whole when the answer starts, and the thoughts stay inside it. They are not sent back to the model. Proposals commit after the full answer validates. Voice stays on its own realtime path. Independent of `FF_CO_INVENT_PROMPT_COMPACT`. Live first-useful-sentence latency has not been measured. | Leave unset until the streaming path is accepted. `server.mjs` and `portal/server.mjs` both read it. Portal rooms stay disabled. When on, game `/api/health` `features.coInventStream` is true. |
| `FF_CO_INVENT_PROMPT_COMPACT` | Optional | off | When `1`, conversational co-invent and tutor turns use the shorter shared prompt. That prompt keeps the world-clock line. For the tutor it also keeps the send-to-read rule: answer in the chat bubble, then offer one matching lesson page as the long version and its matching illustration. It does not include the assess-feasibility timing line, and it does not cap tutor answers at 4–8 sentences. Fast-eval, scenarios, and judge modes keep their own prompts. Off leaves the existing system prompt and pretty-printed payload unchanged. Independent of `FF_CO_INVENT_STREAM`. | Leave unset. `server.mjs` and `portal/server.mjs` both read it. |
| `FF_CO_INVENT_JSON_SCHEMA` | Optional | off | When `1`, a conversational stream may attach a JSON schema. Off keeps prompt-requested JSON. xAI schema streaming was not probed. | Leave unset. |
| `FF_DEVELOPER` | Optional | `1` | Enables developer mode UI (quest inspection, trend inspection, and debug panels). Off by default. | Set to `1` in `.env` (or pass `--developer` to `server.mjs`). |
| `FF_TTS_VOICE` | Optional | `eve` | Default voice persona for text-to-speech audio synthesis. | Set in `.env`. Supported voices include `eve`, `ara`, etc. |
| `FF_TTS_CACHE_DIR` | Optional | `./data/tts-cache` | Directory path on local disk to store cached TTS audio files. | Local filesystem directory path. Default is `./data/tts-cache`. |
| `FF_GROK_HOME` | Optional | `~/.grok` | Path to Grok CLI credentials directory. Set to `/dev/null` to force exclusive use of `FF_XAI_API_KEY`. | Local filesystem path. Default is `~/.grok`. |
| `FF_TRUST_PROXY` | Optional | `1` | Uses `X-Forwarded-For` for rate-limiting keys instead of the raw socket IP (`127.0.0.1`). Recommended when hosting publicly so rate limits apply per visitor IP rather than sharing one bucket for all players. Off by default. | Set to `1` behind a reverse proxy. Leave unset otherwise. |
| `FF_JOIN_ORIGIN` | Optional | `https://ff.warmersun.com` | Public base URL included in multiplayer Friends room share invitations. | The public URL of the game. Hosted play uses `https://ff.warmersun.com`. |
| `FF_MAX_ROOMS` | Optional | `10` | Maximum number of concurrent active multiplayer rooms to permit. | Operator limit. Default is `200` locally, or `10` for public server. |
| `FF_ENABLE_ROOMS` | Optional | `1` | Toggles the multiplayer Friends room system on (`1`) or off (`0`). | Set to `1` to enable multiplayer rooms. |
| `FF_WS_MAX_PAYLOAD` | Optional | `262144` | Maximum incoming WebSocket message payload in bytes (default 256 KB). | Set in `.env` if custom limits are needed. |
| `FF_USAGE_ENABLED` | Optional | `1` | Enables local tracking of token usage, images, and TTS operations for cost estimation. | Set to `1` to write metrics into `data/usage/`. |
| `FF_QUESTS_REMOTE_URL` | Optional | `https://warmersun.com/quests/catalog.json` | Fallback URL to load quest definitions if not using local catalog (`off` to disable). | Default: `https://warmersun.com/quests/catalog.json`. |
| `FF_TRENDS_REMOTE_URL` | Optional | `https://warmersun.com/trends/catalog.json` | URL to fetch macro trend cards and charts (`off` to disable). | Default: `https://warmersun.com/trends/catalog.json`. |
| `FF_PREDICTIONS_FILE` | Optional | `predictions/default.json` | Path to predictions dataset used for the year dialog and outcome simulation. | Local path: `predictions/default.json` or custom file in `predictions/`. |

---

### 3.2. Portal Backend APIs (Neon Functions: `cloudapi`)

**Config Location:** Configured via `neon.portal.ts` and deployed using `neon deploy --config neon.portal.ts --env <env-file> --project-id proud-hill-53375382 --branch main --no-env-pull` (or managed in the **Neon Console** under **Functions** &rarr; **Environment Variables**).

| Variable | Required? | Default / Example | Purpose | Where to Find the Value |
| --- | --- | --- | --- | --- |
| `CLERK_PUBLISHABLE_KEY` | **Required** | `pk_live_...` | Clerk Publishable Key delivered to clients in `/api/health` to initialize Clerk SDK. | **Clerk Dashboard** ([dashboard.clerk.com](https://dashboard.clerk.com/)) &rarr; **API Keys** &rarr; **Publishable Key**. |
| `CLERK_SECRET_KEY` | **Required** | `sk_live_...` | Clerk Secret Key used by backend to verify session JWTs and query Clerk User APIs. | **Clerk Dashboard** &rarr; **API Keys** &rarr; **Secret Key**. |
| `CLERK_WEBHOOK_SECRET` | **Required** | `whsec_...` | Svix signing secret for verifying inbound webhooks at `/api/webhooks/clerk`. | **Clerk Dashboard** &rarr; **Configure** &rarr; **Webhooks** &rarr; Select Endpoint (`https://cloud.warmersun.com/api/webhooks/clerk`) &rarr; **Signing Secret**. |
| `FF_PORTAL_SESSION_SECRET` | Optional | `(random 64-char hex)` | Secret used to sign game session JWTs minted during device code exchange. Falls back to `CLERK_SECRET_KEY` if omitted. | Generate with `openssl rand -hex 32` (requires `-hex` for readable output) or reuse Clerk secret. |
| `FF_API_SECRET` | **Required** | `(random 64-char secret)` | Shared secret used to authenticate internal server-to-server quota reserve requests (`/api/internal/ai/reserve`). | Must match `FF_API_SECRET` on the hosted game server. |
| `FF_PUBLIC_ORIGIN` | **Required** | `https://cloud.warmersun.com` | Canonical public origin of the Cloud API. Used for CORS allowlisting and device sign-in links. | Constant: `https://cloud.warmersun.com`. |
| `FF_PORTAL_UI_URL` | **Required** | `https://warmersun.com/portal/` | Public origin of the portal SPA. Returned by `/api/health` so clients link to the correct UI. | Constant: `https://warmersun.com/portal/`. |
| `FF_QUESTS_BUCKET` | **Required** | `quests` | Name of the private Neon Object Storage bucket holding official quest packages. | Neon bucket name (`quests`). Created via `neon.portal.ts` / Neon Console. |
| `FF_GAME_DEVICE_ORIGINS` | Optional | `https://ff.warmersun.com` | Comma-separated list of additional game origins allowed for device handshake CORS (loopbacks and LAN IPs are allowed automatically). | Add `https://ff.warmersun.com` and any custom Tailscale Funnel origins. |
| `FF_ALLOW_LAN_ORIGINS` | Optional | `1` | Controls whether private LAN origins (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`) are allowed for device handshake CORS. Default `1` (allowed); set to `0` to forbid. | Operator preference. Default is `1`. |
| `FF_CONTENT_PLAN_SLUGS` | **Required** | `content` | Comma-separated list of Clerk subscription plan slugs eligible to unlock paid catalog quests (`access: "paid"`). | Matches the Content plan slug in **Clerk Dashboard** &rarr; **Billing** &rarr; **Plans** (`content`, $48 USD/month or $480 USD/year). The public site marks this subscription coming later. |
| `FF_STRIPE_TOPUP_URL` | **Required** for Top-Ups | `https://buy.stripe.com/...` | Stripe Payment Link URL for purchasing a $20 hosted AI top-up (15,000 points). The backend appends `?client_reference_id=<clerk_user_id>`. | **Stripe Dashboard** &rarr; **Payment Links** &rarr; Copy Link URL. |
| `FF_STRIPE_TOPUP_LINK_ID` | **Required** for Top-Ups | `plink_...` | Payment Link id the webhook must see on `checkout.session.payment_link` before it grants points. A Checkout that is not this link is ignored. | **Stripe Dashboard** &rarr; **Payment Links** &rarr; open the link &rarr; the id in the dashboard URL (`plink_...`). |
| `FF_STRIPE_PRICE_ID` | Optional | `price_...` | When set, the session must also list this price. Use it with the link id. A price id alone works only when the webhook payload includes line items. | **Stripe Dashboard** &rarr; **Product catalog** &rarr; the $20 price id. |
| `STRIPE_WEBHOOK_SECRET` | **Required** for Top-Ups | `whsec_...` | Stripe webhook signing secret for verifying inbound payment events at `/api/webhooks/stripe`. | **Stripe Dashboard** &rarr; **Developers** &rarr; **Webhooks** &rarr; Select Endpoint (`https://cloud.warmersun.com/api/webhooks/stripe`) &rarr; **Signing secret**. |
| `FF_CLOUD_AI_BUDGET` | **Required** | `15000` | Points granted per $20 top-up (additive). | Defined by operator pricing model (default `15000` points). |
| `FF_QUOTA_TEXT_IN_PER_KTOK` | **Required** | `2` | Quota points charged per 1,000 prompt input tokens. | Operator policy (see `.env.portal.example`). Default `2`. |
| `FF_QUOTA_TEXT_OUT_PER_KTOK` | **Required** | `6` | Quota points charged per 1,000 generated output tokens. | Operator policy (see `.env.portal.example`). Default `6`. |
| `FF_QUOTA_TEXT_HOLD` | **Required** | `20` | Headroom hold points temporarily reserved while awaiting text generation stream. | Operator policy. Default `20`. |
| `FF_QUOTA_TEXT_MAX_OUT` | **Required** | `8192` | Maximum output token ceiling allowed during single generation reservation. | Operator policy. Default `8192`. |
| `FF_QUOTA_IMAGE` | **Required** | `20` | Quota points charged per generated image. | Operator policy. Default `20`. |
| `FF_QUOTA_TTS_PER_KCHAR` | **Required** | `15` | Quota points charged per 1,000 characters of TTS audio. | Operator policy. Default `15`. |
| `FF_QUOTA_VOICE_PER_MIN` | **Required** | `80` | Quota points charged per started minute of a voice session ($0.08). | Operator policy. Default `80`. |
| `DATABASE_URL` | Automatic / Injected | `postgresql://...` | Connection-pooled PostgreSQL connection string (`ep-...-pooler.c-6.us-east-2.aws.neon.tech/neondb?sslmode=require`). | **Automatically injected by Neon** into the function environment on the target branch. Also available in **Neon Console** &rarr; **Dashboard** &rarr; **Connection Details** (select "Pooled"). |
| `AWS_ACCESS_KEY_ID` | Automatic / Optional | `nak_live_...` | S3 access key ID for accessing Neon private object buckets. | Generated in **Neon Console** &rarr; **Project Settings** &rarr; **Storage Keys** (injected automatically when using `@neon/functions`). |
| `AWS_SECRET_ACCESS_KEY` | Automatic / Optional | `nsk_live_...` | S3 secret access key for accessing Neon private object buckets. | Generated in **Neon Console** &rarr; **Project Settings** &rarr; **Storage Keys**. |
| `AWS_ENDPOINT_URL_S3` | Automatic / Optional | `https://br-....storage.c-6.us-east-2.aws.neon.tech` | S3 endpoint URL for Neon Object Store. | Displayed in **Neon Console** &rarr; **Object Storage** &rarr; **Bucket Details**. |
| `AWS_REGION` | Automatic / Optional | `us-east-2` | AWS region corresponding to the Neon project. | Region selected for the Neon project (e.g., `us-east-2`). |

---

### 3.3. Portal SPA on here.now (`warmersun.com/portal/`)

**Config Location:** Static deployment. Zero frontend environment variables required.

| Configuration Item | Detail | Purpose | Where to Find / Configure |
| --- | --- | --- | --- |
| **Upstream Proxies** (`.herenow/proxy.json`) | `/api/health` &rarr; `https://cloud.warmersun.com/api/health`<br/>`/api/device/complete` &rarr; `https://cloud.warmersun.com/api/device/complete` | Allows same-origin fetches from the static SPA to reach the backend without CORS complexity or exposing secrets. | File `portal/here-now/proxy.json`. Copied as `.herenow/proxy.json` during deployment. |
| **here.now Deploy Token** | `HERENOW_TOKEN` (CLI auth) | Authorizes publishing updated assets to here.now site `autumn-linden-y6rk`. | **here.now Dashboard** &rarr; Account Settings &rarr; Access Tokens (or via `herenow login`). |
| **Custom Domain Mount** | `https://warmersun.com/portal/` | Domain routing rule mapping `/portal/*` path on `warmersun.com` to here.now Site `autumn-linden-y6rk`. | Configured in **here.now Dashboard** &rarr; Custom Domains (attached to `warmersun.com`). |

---

### 3.4. What does not host production

Production is not a home laptop behind a Cloudflare Tunnel, and it is not a Render service. `render.yaml` is not in this repo. The portal API is the Neon Function `cloudapi`. The account pages are the here.now Site at `https://warmersun.com/portal/`. The playable game is the long-running Node process in section 2.3. Self-host that same process with `npm start`.

---

### 3.5. Neon Database & Object Store (Platform Credentials)

**Config Location:** Managed in **Neon Console** ([console.neon.tech](https://console.neon.tech/)) for project `proud-hill-53375382`.

| Resource | Value / Format | Purpose | Where to Find the Value |
| --- | --- | --- | --- |
| **Project ID** | `proud-hill-53375382` | Identifies the project across Neon CLI and deploy commands. | **Neon Console** &rarr; Project Settings &rarr; General &rarr; **Project ID**. |
| **Active Branch** | `main` | Production branch holding schema and serverless functions. | **Neon Console** &rarr; **Branches** &rarr; `main`. |
| `DATABASE_URL` (Pooled) | `postgresql://neondb_owner:<pwd>@ep-...-pooler.c-6.us-east-2.aws.neon.tech/neondb?sslmode=require` | Pooled connection string used by serverless functions and high-concurrency runtime queries. | **Neon Console** &rarr; **Project Dashboard** &rarr; **Connection Details** &rarr; Enable **Pooled connection** checkbox &rarr; Copy string. |
| `DATABASE_URL_UNPOOLED` (Direct) | `postgresql://neondb_owner:<pwd>@ep-...c-6.us-east-2.aws.neon.tech/neondb?sslmode=require` | Direct database connection string used for schema migrations and DDL scripts. | **Neon Console** &rarr; **Project Dashboard** &rarr; **Connection Details** &rarr; Disable **Pooled connection** checkbox &rarr; Copy string. |
| `AWS_ENDPOINT_URL_S3` | `https://br-....storage.c-6.us-east-2.aws.neon.tech` | S3-compatible endpoint for Neon Object Storage buckets. | **Neon Console** &rarr; **Object Storage** &rarr; Bucket Details. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | `nak_live_...` / `nsk_live_...` | API credentials for reading private bucket objects. | **Neon Console** &rarr; **Project Settings** &rarr; **Storage Keys** &rarr; **Generate Key**. |

---

<a id="shared-ai-cache"></a>
### 3.6. Shared AI cache (hosted only, default off)

See the [shared AI cache maintainer’s guide](shared-ai-cache.md) for request flow, cache keys, private delivery and incident diagnosis.

On an approved isolated branch, apply `js/server/db/024_ai_cache_pricing.sql` then `025_shared_ai_cache.sql` and provision the private `ai-cache` bucket separately from `quests` and `assets`. Verify both portal implementations, game and account displays understand half-points before enabling purchases. Test concurrent fills, object read-back, denied access, receipt replay, top-ups and Continue before enabling each operation. [Pricing](warmer-sun-cloud.md#B2): generation pays the normal settled amount; a new reuse pays exactly half per result. Top-ups preserve half-point balances and holds. Never retry a denied purchase as a paid fill.

Set `FF_AI_CACHE_MODE` on the hosted game and portal: `off` disables sharing, `observe` measures eligibility without selling results, `read` permits **new discounted purchases** and replays but no fills, and `fill` also permits generation. Use a comma-separated `FF_AI_CACHE_OPERATIONS` allowlist and a dedicated server-only `FF_AI_CACHE_SECRET` on the game and on the portal for `read`/`fill`. Keep database and storage access on the portal side. Never put credentials or signed URLs in client configuration, command arguments or logs.

**Private delivery upgrade.** After `025`, apply `js/server/db/026_ai_cache_private_delivery.sql`, deploy Cloud API, then deploy the game including its browser modules. The service-only `finish` action requires the new schema. Keep the same operation allowlist. A verified answer that is usable but not shareable, or cannot be stored, can go directly to the generating player. `finish` takes only metadata: it checks the payer, attempt, reservation and parents, retains the original debit and frees the slot. Competitive idea sets still reserve their normalized fingerprints. No private answer creates a version, purchase receipt or reusable item reference. If publication already committed, `finish` instead recovers that attempt's receipt metadata.

**Initial feasibility checks.** Keep `assess-feasibility` and the corresponding idea operations enabled on both services. With `FF_USAGE_ENABLED=1`, check the game's `ai_cache` usage events by operation and verdict (`generated`, `direct`, `reused`, `replay`). Hits and free replays do not appear in either console. `direct` distinguishes `not_shareable`, `cache_write_failed` and `cache_finish_unconfirmed`. The last means a verified answer was returned but Cloud could not confirm finalization; check `reconcile` rather than retrying inference. Competitive sets require confirmed exclusion checks.

**Billing safeguards.** Solo purchases wait for a Cloud run verified against the signed-in account and Quest. Each shared request uses the verified account's quota grant through publication, even if the browser token expires mid-call. A restored browser cursor cannot move a receipt between runs. An explicit provider authentication denial releases the hold. If a publication response is lost, retry only the same publication, never inference. A committed delivery remains available for replay.

After failed generation or on the first fill claim following lease expiry, Cloud checks the locked attempt. It restores a verified debit once only for unresolved, unpublished attempts without a receipt. A completed `private` attempt is not refundable by this process. A confirmed zero-debit release also clears the attempt. A new generation after failure requires a separate request after a 15-second cooldown. Unknown charges remain unavailable pending settlement or investigation. Status polls never change balances. Check `stuck` and `reconcile` before intervening; a missing publication is different from a missing object on an existing version.

**Operator checks.** Verify the branch first. Inject `DATABASE_URL` into a trusted operator environment; `orphans` and `repair` also need the matching branch's S3 settings above. Use a read-only role for reports. `SCOPE` below is the exact `ai_cache_slots.quest_scope` digest (64 lowercase hex characters), not a Quest name or slot key. Omit `--scope` to report on all scopes in this branch.

```sh
node scripts/ai-cache-maintenance.mjs counts --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs stuck --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs reconcile --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs orphans
```

`counts` includes blocked versions; a ready pointer alone does not mean deliverable. `stuck` shows the oldest 100 expired or uncertain attempts and the total. `reconcile` compares settlements, versions and receipts, not lifetime charges against the current balance. It separates `restored_generations` (expired with a verified settlement) from `unpublished_settlements`, which can include work in flight. Never credit restored attempts again. Account deletion can remove private owners and receipts. `orphans` counts unreferenced `v1/` uploads across the bucket, excluding pending and uncertain work. These reports never release attempts, adjust credits or delete data.

**Missing illustration.** Drain the affected scope. If you have an exact backup, use `node scripts/ai-cache-maintenance.mjs repair --version "$VERSION_ID" --confirm < "$BACKUP_FILE"` with the affected `ai_cache_versions.version_id`. This checks for a missing key, verifies the bytes against the stored digest, conditionally creates that one object and reads it back. It never calls a model, overwrites an existing object or changes a receipt. If storage is unavailable, the object is corrupt, or no matching backup exists, keep the image unavailable and investigate rather than billing again.

**Rollback.** Remove the affected operations on both services or set both to `off` if authorization is suspect. Restart/redeploy with the changed configuration. Drain outstanding fills; reconcile ambiguous charges. To block **all existing versions** in one compromised scope, review scoped counts first, then use an authorized write role:

```sh
node scripts/ai-cache-maintenance.mjs block --scope "$SCOPE" --confirm
node scripts/ai-cache-maintenance.mjs counts --scope "$SCOPE"
```

The block also prevents delivery through dependent versions, including on resume. It is not a ban on future fills: keep the operation disabled until corrected. Preserve tables, bucket, receipts, holds and saves. Never roll back to a ledger that ignores `spent_half`.

---

## 4. Clerk Dashboard Configuration Checklist

To allow players to sign in, purchase subscriptions, and sync accounts across both the hosted app (`ff.warmersun.com`) and portal (`warmersun.com/portal/`), configure the following in the **[Clerk Dashboard](https://dashboard.clerk.com/)**:

### 4.1. Allowed Origins & Redirect URLs
- **Domains & Routing**: Ensure your Clerk production instance allows `warmersun.com` and its subdomains.
- **Authorized Parties (`azp`) & CORS Origins**:
  - `https://ff.warmersun.com` (Hosted Game App)
  - `https://warmersun.com` (Portal UI on here.now)
  - `https://cloud.warmersun.com` (Neon Function API backend)
  - Local loopback origins (for development/testing): `http://127.0.0.1:8765`, `http://localhost:8765`
- **OAuth Providers (Google, GitHub, X, etc.)**: If social logins are active, add `https://warmersun.com` and `https://ff.warmersun.com` as **Authorized JavaScript Origins** and **Authorized Redirect URIs** in your OAuth provider developer consoles.

### 4.2. Webhooks (Neon Lifecycle & Subscription Sync)
In **Clerk Dashboard** &rarr; **Configure** &rarr; **Webhooks**:
- **Endpoint URL**: `https://cloud.warmersun.com/api/webhooks/clerk`  
  *(Must point directly to the Neon Function domain. Do not route webhooks through the static here.now proxy).*
- **Signing Secret**: Copy the generated Svix signing secret (`whsec_...`) into `CLERK_WEBHOOK_SECRET` in the `cloudapi` Neon Function environment.
- **Subscribed Events**:
  - **User Lifecycle**: `user.created`, `user.updated`, `user.deleted` (manages user rows and founding member badges in Neon).
  - **Billing & Subscriptions**:
    - `subscription.created`, `subscription.updated`, `subscription.active`, `subscription.pastDue`
    - `subscriptionItem.active`, `subscriptionItem.updated`, `subscriptionItem.canceled`, `subscriptionItem.ended`, `subscriptionItem.expired`, `subscriptionItem.pastDue`

### 4.3. Clerk Billing & Stripe Top-Ups
In **Clerk Dashboard** &rarr; **Configure** &rarr; **Billing**:
- **Enable Billing**: Toggle on Clerk Billing / Pricing features.
- **Create Plan** (user plan, not organization plan):
  - **Slug:** `content` (must match `FF_CONTENT_PLAN_SLUGS=content`). Name “Content,” $48 USD monthly or $480 USD yearly. The plan is in place. The public site marks the subscription coming later: today, catalog content only needs a sign-in. It unlocks paid catalog bodies (`access: "paid"`). It does not grant hosted AI points.
  *(The Hosted4U / `cloud` subscription plan has been retired in favor of Stripe top-ups. The backend ignores Clerk's built-in `free_user` plan and normalizes paid Clerk subscriptions to `content`.)*

In **Stripe Dashboard**:
- **Payment Link**: Create a one-time payment product for **$20 USD** (15,000 additional points) and create a Payment Link. Set its URL as `FF_STRIPE_TOPUP_URL` and its id (`plink_...`) as `FF_STRIPE_TOPUP_LINK_ID` on `cloudapi`. The webhook grants points only when the session is paid, `amount_total` is 2000 USD cents, and `payment_link` is that id.
- **Webhook**: Add an endpoint at `https://cloud.warmersun.com/api/webhooks/stripe` subscribed to `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Set its signing secret as `STRIPE_WEBHOOK_SECRET` on `cloudapi`.

### 4.4. Read-Only Remote MCP Server (`https://cloud.warmersun.com/mcp`)
`cloudapi` exposes a stateless read-only Streamable HTTP MCP server so signed-in players can connect external AI apps (Claude, ChatGPT, Cursor, Antigravity) to their active `run_state` session for deep research:
- **Protected Resource Metadata**: `GET https://cloud.warmersun.com/.well-known/oauth-protected-resource` (and `/.well-known/oauth-protected-resource/mcp`), pointing `authorization_servers` at the Clerk Frontend API issuer decoded from `CLERK_PUBLISHABLE_KEY` (overrideable with `FF_CLERK_ISSUER_URL`).
- **OAuth 2.1 Setup (Clerk Dashboard)**: In **Clerk Dashboard** &rarr; **Configure** &rarr; **OAuth Applications**, enable **Dynamic Client Registration** so MCP clients can perform one-click OAuth 2.1 + PKCE sign-in.
- **Personal Access Tokens (Fallback)**: Players can also create and revoke up to 5 read-only PATs (`ff_mcp_...`, stored as SHA-256 hashes in `mcp_tokens` via migration `023_mcp_tokens.sql`) in the Account Portal (`warmersun.com/portal/signin` &rarr; `/api/me/mcp-tokens`).
- **Optional Trend Bundle Override**: `FF_TRENDS_BUNDLE_URL` defaults to `https://warmersun.com/trends/bundle.json` (set to `off` to disable remote trend enrichment on `/mcp`).

