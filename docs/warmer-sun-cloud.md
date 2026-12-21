# Warmer Sun Cloud — what we can build now

**Status:** **done / ready / todo** below. Cloud APIs are live on **Neon Functions**; the playable SPA is **game**.  
**Clerk application:** `Warmer Sun Cloud`  
**Today:** optional Sign in on Future Forge (`feat/clerk-auth`). The portal runs as the Neon Function `cloudapi` on `proud-hill-53375382/main` behind **`https://cloud.warmersun.com`**; the account/subscribe SPA is a static here.now Site mounted at **`https://warmersun.com/portal/`**. Unsigned progress is **this browser’s localStorage**. Signed-in Cloud play **imports** the local solved set and last run into Neon ([A2](#A2)); after that, cloud is source of truth for solved ids (localStorage is a cache). Quest log: [C1](#C1). Continue: [C3](#C3).

**game** vs **portal** (same git repo, two Node processes):

| Name | Command | What |
|------|---------|------|
| **game** | `npm start` → `server.mjs` | Future Forge engine as it was before this branch. Self-host, Invent Night, unsigned play. No Clerk, no Neon. |
| **portal** | Neon Function `cloudapi` (`neon.portal.ts`) | Warmer Sun Cloud **HTTP APIs** (Clerk, Neon, quest boards, webhooks). No game UI. Live at **`https://cloud.warmersun.com`**. |

Do not run the local game and the local portal on port 8765 together. The playable game is a long-running Node process (`npm start`). The hosted portal API is the Neon Function `cloudapi` and needs no separate service.

Letter IDs that are **done** are in the repo. **Ready** means the next work is code, not a vendor search. That bucket is empty: every feature we could write on Clerk + Neon is **done**. **Todo** waits on **another building block** (a vendor or ops pick). Until we provision one, nothing moves to Ready.

---

## Stance

**The product is for people.** Someone curious about emerging tech, a friend at Invent Night, a teenager who wants a practice, an adult who wants a daily invent. Direct to consumer. Warmer Sun Cloud is the **hosted account + catalog APIs** (portal); the playable SPA is **game**. Not a school platform.

**The engine stays free software.** Self-host, unsigned play, friends in a room, Workshop play — the GNU GPL allows any purpose, including commercial use and education. Cloud is what you **cannot keep in one browser**: a name that follows you, a history, a paid catalog, a public scoreboard, AI that we pay for.

**Do not build for classrooms.** No LMS, no roster, no assignments, no gradebook, no teacher dashboard, no “section 3B due Friday,” no Canvas/Google Classroom. A school may run the software under the GPL (see `COMMERCIAL.md`). That is not a product surface we design around.

Orgs that pay are **companies, clubs that commercialize, consultancies, other hosts** — not an education SaaS detour.

---

## What is already true

| Piece | Today |
|--------|--------|
| Identity | Clerk (`user_…`). Optional. Production keys (`pk_live_` / `sk_live_`) are live on the Function. On `https://ff.warmersun.com` the game loads Clerk and signs in at **`https://accounts.warmersun.com/sign-in`**. Every other host never loads Clerk; Sign in opens **`https://warmersun.com/portal/signin`** and finishes a device code against `https://cloud.warmersun.com`. |
| Play | Works unsigned. Self-host needs no Clerk. |
| Progress | `localStorage` always (cache). Signed-in + portal `DATABASE_URL`: `solved_quests` + `runs` in Neon after [A2](#A2) import / later holds. Quest log: [C1](#C1). Continue board: [C3](#C3). |
| Daily | A **Learning** module (`isLearningModule`), not a UTC rotation. Play it from the Learning hub. Ranked on that tile’s [D1](#D1) board. |
| Lessons | Quest tiles with `isLearningModule`. Tutor UI gated by [A1](#A1). The Content subscription is coming later ([B1](#B1)). Today a sign-in is enough. Cloud progress via [C1](#C1) / [C3](#C3). |
| Friends | Rooms + WebSocket on **game**. Signed-in players send Clerk names ([E4](#E4)). Unsigned stays per-room names. |
| Money | None in software as a copyright fee. `COMMERCIAL.md` states that the GPL allows commercial use and education use. A hosted subscription is a service, not a copyright license. Clerk Billing is on. The Content plan (`content`, $48 USD/month or $480 USD/year) is in place, and the public site marks that subscription **coming later**. Hosted AI is a separate $20 Stripe top-up. |
| Database | **Neon Postgres** (branch `proud-hill-53375382/main`, `us-east-2`; `DATABASE_URL` is injected into the Function). Cloud tables from `js/server/db/*.sql`. Usage JSONL is still only operator cost logs. |

**Implementation default for almost everything below**

1. Keep Clerk as the user store (email, Google, profile, later Billing).  
2. Cloud rows live in **Neon**, keyed by `clerk_user_id`. No ORM: `pg`/`postgres` + `.sql` migrations.  
3. Browser sends `Authorization: Bearer <session JWT>` (already wired).  
4. Server verifies with `@clerk/backend`, then reads/writes **our** tables — never trust the client’s `userId`.  
5. Unsigned play stays on localStorage. Signed-in Cloud play **mirrors** (and eventually owns) that state.

Clerk user `publicMetadata` / `unsafeMetadata` is **not** a save game. Boards and run history will not fit. Metadata is for flags: `plan`, `display_name`, `founding`.

---

## Status: done / ready / todo

Three buckets. **Done** is in the repo or provisioned. **Ready** means a building block exists so the next work is code, not a vendor search. **Todo** still needs a building block (or is later product). Empty Ready + leftover Todo = pick the next block, then features become Ready.

### Done

| Item | Where |
|------|--------|
| Optional Sign in / Sign out | `js/auth.js`. Hosted game (`ff.warmersun.com`) loads Clerk and uses the Account Portal at `https://accounts.warmersun.com/sign-in`. Every other host never loads Clerk. `https://warmersun.com/portal/signin` mounts Clerk's own component and finishes the device handshake against the Function. |
| [**A1**](#A1) catalog/tutor account door | `js/server/cloud-gate.mjs` — strip `aiTutorContext` unsigned; tutor `401`; Learning lock |
| **App host** = **portal** | Neon Function `cloudapi` on `proud-hill-53375382/main`. Live: `https://cloud.warmersun.com`. [H](#H). |
| `GET /api/health` `clerk` + `db` blocks, `GET /api/me`, JWT on expensive POSTs | `portal/functions/cloud-api.mjs`, `js/server/clerk-auth.mjs` |
| [**A2**](#A2) save-at-pride / first sign-in import | `POST /api/me/import`, `POST /api/me/runs`; outcome Sign in CTA; union merge ([C4](#C4)) |
| [**C4**](#C4) Merge localStorage on first sign-in | same as [A2](#A2) — union of solved ids; cloud wins last run |
| SQL migrations `users` / `solved_quests` / `runs` / `run_state` / `quest_scores` | `js/server/db/*.sql` (no `daily_scores`), `pg` Pool |
| [**C1**](#C1) Quest log | `GET /api/me/runs`, `POST /api/me/runs/start`; signed-in Quest log screen |
| [**D1**](#D1) Per-quest leaderboard | `quest_scores` + `GET /api/board/:questId` (quest, catalog card). Title **Leaderboard** is `GET /api/board` top 10 inventors (sum of quest scores). Stills: top 3 BYTEA |
| [**C2**](#C2) Achievements | `js/server/achievements.mjs`; `GET /api/me/achievements`; title strip |
| [**E1**](#E1) Public inventor page (in-game) | `GET /api/u/:username` 404 if private; opt-in profile |
| [**B2**](#B2) Per-user AI quota | Grok top-ups; text, image, TTS, and voice rates |
| [**B3**](#B3) Sponsored lessons stay free | `needsPlayerBilling` is false for sponsor / catalog.free |
| [**E3**](#E3) Cloud pins | `GET/PUT /api/me/pins` max 3 |
| [**E4**](#E4) Friends rooms with Clerk names | room player `clerkUserId`; friends `runs` on hold |
| [**E7**](#E7) Founding / season badges | first 100 accounts; Invent Night 2026 on Wednesday Friends |
| [**E2**](#E2) Invent-day streak | hold/partial calendar days; `GET /api/me/achievements` includes `streak`; badges at 3, 7, 30 |
| [**E8**](#E8) Display name / hide email | profile hideEmail; public page never includes email; `POST /api/report` |
| Clerk → DB webhooks | `POST /api/webhooks/clerk` verifies Svix; user.deleted cascades Neon rows |
| [**C3**](#C3) Continue the board | `PUT/GET /api/me/run-state` — pathway board, play state, and chats; strips data-URL art; Continue on title |
| Clerk app **Warmer Sun Cloud** (production keys on the Function) | Dashboard + Function env |
| Neon project (branch `proud-hill-53375382/main`) | Injected into the Function; no connection string in the repo |
| Neon agent skills | `.agents/skills/neon`, `neon-postgres` |
| No ORM; Clerk = identity, Neon = Postgres only | [Decisions locked](#decisions-locked) |
| Unsigned engine: localStorage progress, theme play, learning tiles, Friends WS, usage JSONL | existing **game** |
| Copyright | GNU GPL version 3 or later. No paid copyright license for self-host, education, or commercial use (`COMMERCIAL.md`). [F1](#F1)–[F4](#F4) are hosting and product notes, not a copyright gate. |
| ToS / privacy that names Cloud stored runs | `warmersun.com/terms/`, `warmersun.com/privacy/` (effective 25 August 2026) |

### Ready (building blocks exist — write the feature)

None. Clerk + Neon are spent: every lettered ID those blocks unlocked is **done**. Remaining IDs stay **todo** until we pick another block (table below).

### Next building blocks (would fill Ready)

The first stack was Clerk identity + Neon + portal on Neon Functions. That is **done**. Each row here is a *pick*, not a feature. After the pick, the listed IDs become **ready**.

| Building block | What to pick | Then Ready |
|----------------|--------------|------------|
| **Clerk production** | **Done.** `pk_live_` / `sk_live_` on the Function. | Real users on warmersun.com. |
| **Clerk Billing** | **Done.** Content plan slug `content` ($48 USD/month or $480 USD/year). The public site marks the subscription coming later. Hosted AI is the $20 Stripe top-up, not a Clerk `cloud` plan. | [B1](#B1). [B2](#B2) quota is live for top-ups. |
| **Clerk Organizations** | Enable Orgs (with Billing) | [F2](#F2) company seats. Only when a company asks with money. |
| **Gated catalog CDN** | **Done — private Neon bucket.** The Function reads it with the branch's Object Storage credentials; nothing ships to the browser. | Superseded the here.now passworded-Site / Drive idea: there is no shared secret to leak. |
| **Marketing surface** | Where `warmersun.com` is served; optional `/cloud` 302 | A Learning tile on the marketing site; [E1](#E1) `warmersun.com/u/…`. In-game pages are already **done**. |
| **Observability** | Beyond Neon Function logs | Ops. Not a player feature. |

### Todo (missing a building block or later product)

| Item | Why it is todo |
|------|----------------|
| [**B1**](#B1) Public content subscription | Plan is in Clerk. The site says it is coming later. Today catalog content needs a sign-in. |
| [**F2**](#F2) Company seats on our Cloud | Clerk Organizations + Billing not on |
| Observability beyond console | Neon Function logs today |
| Optional: `warmersun.com/cloud` redirect | Ops after first deploy |

[**E9**](#E9) (cross-device is why Sign in exists) is a product rule, not a feature — it is [C1](#C1)+[C3](#C3)+[A2](#A2). [**D3**](#D3) (what not to rank) is a rule, not work. [**D2**](#D2) weekly door, [**E6**](#E6) ghost, and [**E10**](#E10) Daily homepage are **dropped**. [**E2**](#E2) is an invent-day streak, not a Daily check-in.

---

<a id="A"></a>
## A. Account as a door (not as the whole game)

<a id="A1"></a>
### A1. “You need an account for lessons” — **done** (Node gate + Learning lock); CDN leak still [H](#H)

**Idea.** On self-host, core invent (pick a theme, four-lane board, friends, surprise mission) stays open. On the hosted app, Sign in is required before any of that play. The **catalog that we curate** — learning modules, sponsored spotlights — asks you to sign in on every host. Reason: those are *our* drops, they cost us AI, and they only mean something if the same person can come back tomorrow.

#### Access wording (source of truth)

The tile's `access` field decides, not the id prefix and not `isLearningModule`. Core invent and any quest or module with `access: "open"` (learning modules included) use **"No account needed to invent"** (signup optional) on self-host, and are playable for free with TypeSafe Jev once signed in on hosted. Quests and modules with `access: "account"`, and remote learning tiles that leave `access` unset, use **"Free signup. No card."** `access: "paid"` that bills the player needs the **Content** plan (`FF_CONTENT_PLAN_SLUGS`, default `content`, $48 USD/month or $480 USD/year). The public site marks that subscription coming later. Today, catalog content only needs a sign-in. Sponsored tiles and `entitlement: "catalog.free"` stay sign-in only. Hosted AI offers two tiers: **Free (TypeSafe Jev)** for every signed-in account (feasibility, crisis impact, and pathway evaluations at 0 credits) and **Premium (xAI Grok)** via $20 Stripe Payment Link top-ups (each adds 15,000 points for full AI co-inventor, voice mode, images, and TTS), separate from the Content subscription.

Other docs and marketing copy must link here instead of restating the rule.

**How.**  
- Tag tiles: `access: "open" | "account" | "paid"`. Default today’s theme play = `open`. A remote learning module with no `access` set is treated as `account`; set `access: "open"` to make a learning module or its quests playable with no account.  
- Hub splits Themes / Sponsored / **Learning** / Library. Unsigned: remote `access: account|paid` tiles, and remote Learning tiles with no `access` set, show a lock + Sign in. Remote tiles with `access: "open"` play with no account, even when `isLearningModule` is set (`catalogNeedsAccount` in `js/quest-catalog.js`). **Library** (`hosted` disk or browser Import) is local JSON — play and tutor from that file, no account door, even when `isLearningModule` is set. There is no official Daily/weekly door — a Daily practice is a Learning tile. Boards are [D1](#D1).  
- **The browser lock is UX only** for the curated catalog. **portal** (the Neon Function) is the real gate for that catalog: no session → no tutor context. **game** does not gate theme play or Library side-load on self-host. On the hosted app, theme play, tutorial, friends, and surprise wait for Sign in.  
- `GET /api/quests` may list remote cards (title, access, price chip) for everyone; **bodies that matter** (`aiTutorContext`, full brief) stay off the wire until the server has allowed the user. Tutor AI (`POST /api/co-invent` in tutor mode) requires a verified Clerk JWT **for gated remote tiles**. Do not trust a client-supplied `aiTutorContext` for a gated tile — load it from the server catalog by id after the check. Library sessions keep the side-loaded notes and must not look up the remote-wins merge by id.  
- Self-host without Clerk keys: no gate (operator’s catalog, operator’s AI bill).  
- Do **not** hide the whole title screen behind Clerk. That kills self-host and Invent Night drop-ins. On the hosted app the title still paints, and Choose theme, tutorial, friends, Surprise Quest, and a lesson link open Sign in in the same tab until there is a session.

**Public gate:** **portal** — the Neon Function at `https://cloud.warmersun.com` ([H](#H)). The account/subscribe SPA is a static here.now Site at `https://warmersun.com/portal/`; here.now is files, not the gate.

**Softer variant:** anyone can *play* a Learning tile unsigned on self-host; on Cloud you need an account for tutor + to **count** a hold on the quest board.

<a id="A2"></a>
### A2. Soft account, hard save — **done** (import + live run write; quest-log UI is [C1](#C1))

**Idea.** Never block the first quest. After “pathway holds,” prompt: *Save this to your Warmer Sun Cloud account.* Conversion at the moment of pride, not at the door.

**How.** Keep unsigned localStorage. On outcome screen, if Clerk is on and signed out, CTA Sign in. After first sign-in, `POST /api/me/import` uploads the local solved-ids + last run (size-capped). Signed-in later holds `POST /api/me/runs`. Then cloud is source of truth for that user’s solved set. Merge rule: [C4](#C4). Clerk off or no `DATABASE_URL`: no-op.

---

<a id="B"></a>
## B. Free vs paid lessons

Lessons are quest tiles with a tutor (`isLearningModule`, `module`, `lesson`, `totalLessons`). Paid is a **catalog entitlement**, not a new game mode.

<a id="B1"></a>
### B1. Free shelf + paid modules — **coming later** (Content plan is in place)

**Status.** The Clerk Content plan is in place: slug `content`, $48 USD/month or $480 USD/year, with a 3-day free trial. The public site marks that subscription **coming later**. Today, catalog content only needs a sign-in. Hosted AI is the separate $20 Stripe top-up, not this plan. The retired Clerk `cloud` plan is not the content gate.

**Idea.** Lesson 1 of a module (or a named “open” set) is free with an account. The rest of the module is a paid pack: *Inventing with gene sequencing*, *Power as abundance*, etc. The invent job stays inventing — you are not buying a certificate.

**How.**  
- Tile field `access: "paid"` is the content gate. `entitlement: "catalog.free"` keeps a sponsored tile on sign-in only.  
- The Content plan unlocks `access: "paid"` bodies. It does not grant hosted AI points.  
- Server checks the Content entitlement from Clerk Billing webhooks (`subscription.*`). Same check on **start-run** and **tutor co-invent**, not only on the hub.  
- Self-host without Clerk: all local `quests/` tiles playable (operator’s catalog, operator’s AI bill). The paywall is **Warmer Sun Cloud’s** catalog, not the engine.

<a id="B2"></a>
### B2. Meter AI usage & Free Jev tier — **done** (Unified Grok top-up + Free Jev)

**Idea.** Every signed-in hosted user can invent for free using **TypeSafe Jev** (`FF_TYPESAFE_API_KEY`) for pathway feasibility, crisis impact, argument judging, and board evaluations — no credit card required. Full **Premium (Grok)** features (co-inventor chat, voice mode, Vision & idea artwork, Cloud TTS, challengers) are metered by a **$20 top-up** via Stripe's built-in Payment Link, which adds **15,000 points** (no monthly expiry). Topped-up accounts auto-select Grok and can also toggle between Premium (Grok) and Free (Jev) anytime to conserve credits; if credits run out mid-quest, the UI prompts to either top up or continue free with Jev. Self-host (`FF_CLOUD_AI` unset) stays open with no required account: the operator's own `FF_XAI_API_KEY` and/or `FF_TYPESAFE_API_KEY`, no paywall.

**How.** When `FF_CLOUD_AI=1`, game holds `FF_XAI_API_KEY` and `FF_TYPESAFE_API_KEY`, and routes each AI request by `body.aiEngine` (`"jev"` | `"grok"`):
- **Free (`aiEngine: "jev"`)**: Allowed for evaluation modes (`DECISIONS_API_ALLOWED_MODES`). Skips credit reservation and verifies the user's Clerk JWT via portal `GET /api/me` with a short-TTL bounded cache (`js/server/hosted-account-cache.mjs`). Unsigned calls return **401** (`sign_in_required`); Grok-only modes return **403** (`decisions_api_mode_disabled`).
- **Premium (`aiEngine: "grok"`, or Grok-only endpoints `/api/vision`, `/api/idea-image`, `/api/tts`, `/api/co-invent-voice/session`)**: Game asks portal to reserve before each live call. Portal checks the user's top-up ledger row in Neon (`ai_usage_period` at `1970-01-01T00:00:00.000Z`, `spent_points` + `spent_half / 2` + `held_points`). Paid catalog bodies are a separate check: the $48 USD/month or $480 USD/year Clerk **Content** plan (`contentEntitled`). The public site marks that subscription coming later. Each $20 Stripe Payment Link purchase (`POST /api/webhooks/stripe`) adds `FF_CLOUD_AI_BUDGET` (default 15,000 points) to the existing balance, preserving outstanding holds and any half-point debit. Text counts `FF_QUOTA_TEXT_IN_PER_KTOK` and `FF_QUOTA_TEXT_OUT_PER_KTOK` points per started 1,000 tokens (defaults 2 and 6). An image is `FF_QUOTA_IMAGE` points (default 20). TTS is `FF_QUOTA_TTS_PER_KCHAR` points per started 1,000 characters (default 15). Voice is `FF_QUOTA_VOICE_PER_MIN` points per started minute (default 80, $0.08). A text hold is the input blocks plus `FF_QUOTA_TEXT_MAX_OUT` (default 8192) plus `FF_QUOTA_TEXT_HOLD` reasoning headroom (default 20). Settle charges no more than that hold and no more than the remaining budget. A rate of 0 makes that modality free against the quota. TTS cache hits count as 0. Unsigned calls or accounts that have not topped up return **402** (with `topUpUrl` and `jevAvailable`). A hold the remaining budget cannot cover returns **429** (also with `topUpUrl` and `jevAvailable`). Settle needs the reservation’s user id and settle token. Room reserves need a grant from `GET /api/me`, signed with a key that stays in Neon. Denied calls do not fall through to the local co-inventor. Top-up link (`FF_STRIPE_TOPUP_URL` with `?client_reference_id=<clerk_user_id>`) is surfaced in the game UI next to the AI usage meter and in the credit-depletion modal; Content subscription lives at portal `GET /subscribe`.
- Setting `FF_DECISIONS_API_ONLY=1` on the game server continues to work as an operator override that locks the whole instance to Jev.

#### Shared AI content pricing (hosted, off by default)

See the [shared AI cache maintainer’s guide](shared-ai-cache.md) for eligible operations, purchase and replay rules, and how to reconcile a charge.

Only approved, reproducible game content qualifies. The player who generates a set pays the normal **settled** charge once. Each new purchase of that version costs **half its original price**, never half the previous sale or a new tariff. A 7-point set costs 3.5 points on every reuse. Each illustration and eligible initial feasibility check is priced separately.

Only the first check of an untouched shared Workbench or Superhero idea in the starting world qualifies. The server reconstructs the idea from its purchase receipt. With live search enabled, reuse requires the same UTC purchase date for the idea in each run. A retry keeps that date even after midnight. Edits, later assessments, player-specific evidence, Jev and gameplay actions keep their existing rules.

The portal records a private receipt per payer, run, actor and slot. Polls cost nothing; an authorized retry or Continue replays the same purchase without another debit, even at zero remaining balance. A new run is a new use. Receipts count integer half-points; balances include `.5`. Top-ups add to the balance without cancelling holds or rounding away half a point.

On a miss the game generates once. It normalizes the initial feasibility verdict just like an ordinary assessment, including capitalization, long reasons and numeric comparisons. A valid answer that cannot be shared or stored goes directly to its buyer, with no second inference. A confirmed private delivery counts as one full-price generation, not a reusable purchase. It creates no shared references or saved page and has no Cloud replay. Follow-up work on private cards uses the ordinary private path. Competitive idea sets still require a successful check against other seats.

Recheck access before delivery. A new reuse needs only its discounted available balance. Missing eligibility or insufficient credit denies delivery and offers the normal sign-in or top-up path. A blocked result, uncertain settlement or failed lookup is not permission to try a more expensive generation. For failed, unresolved work Cloud restores the verified charge once on failure or when the next fill request discovers the expired attempt. The player can retry after 15 seconds. A lost response after publication instead replays the original purchase. For rollback, [disable affected operations](deployment-and-environments.md#shared-ai-cache) and retain receipts, fractional balances and saved progress.

<a id="B3"></a>
### B3. Sponsored lessons stay free (with a name) — **done**

**Idea.** A company pays **us** to author a spotlight (already have `sponsorName`). Player does not pay. That is advertising / patronage, not a student license.

**How.** Tile `access: "account"` + `entitlement: "catalog.free"` + sponsor fields. No Billing check. Optional: sponsor wants a *campaign id* in run records so they know how many people invented, not who the children are.

---

<a id="C"></a>
## C. Cloud memory (quests taken, achievements, continue)

Replace “this laptop remembers” with “your account remembers.”

<a id="C1"></a>
### C1. Quest log — **done**

**Idea.** A list: what you started, what you held, what collapsed, which lesson N/M. Open it on your phone tomorrow.

**How.**  
Table `runs` (`id`, `clerk_user_id`, `quest_id`, `kind` theme|lesson|friends|import, `started_at`, `ended_at`, `outcome` hold|collapse|abandon, `stars`, `year_reached`, `tech_ids[]`, `place`).  
Write on start and on outcome (the same moment we write `STORAGE_SOLVED` / run reports).  
`GET /api/me/runs`. Profile screen: list + filters. Unsigned: keep localStorage only.

A log row is enough for “what I took.” The live workshop (pathway board, play state, chats) is [C3](#C3).

<a id="C2"></a>
### C2. Achievements — **done**

**Idea.** Consumer badges, not transcripts. *Held a pathway. Connected software and physical components in a pathway. Summoned all four challengers. Invented on a sponsored spotlight. First Friends hold.* Flavor in the practice’s language.

**How.**  
Table `achievements` (`clerk_user_id`, `code`, `unlocked_at`, `run_id`).  
Server awards on run complete from a small rules file (`js/server/achievements.mjs`) — never let the client say “I unlocked.”  
Surface: Achievements on the title strip when signed in.

<a id="C3"></a>
### C3. Continue the board — **done**

**Idea.** Close the laptop mid-quest, open another device, board and crisis lights are still there.

**How.** A debounced update (flushed on tab hide/unload and returning to the title screen) saves the four-lane board, play state (including unassigned Ideation Workbench ideas, selected use cases, lobbied town rules, and earned budget bonuses), and co-inventor and tutor chats to `run_state`. Select **Continue** on the title screen when signed in. The snapshot includes committed pathways, unassigned Workbench ideas, emTechs, use cases, all lane connections, and roadblocks. The cloud snapshot strips inline artwork while keeping `artId` cache keys and caps its size.

<a id="C4"></a>
### C4. Merge on first sign-in — **done** (solved-id union + last completed run; board continue is [C3](#C3))

**Idea.** People will invent unsigned, then Sign in. Don’t lose the local solved set.

**How.** One-shot import ([A2](#A2)). Conflict rule: union of solved ids; cloud wins on the last completed run if both exist (skip local `lastRun` when the account already has a `runs` row). Show a single toast: *Saved N quests to your account.* Mid-quest board snapshots stay [C3](#C3).

---

<a id="D"></a>
## D. Leaderboards (same quest, comparable invents)

Leaderboards only work if **everyone got the same job**. That is a **catalog quest** (Learning, sponsored, Library) — not “any theme you picked,” not a UTC-day rotation.

<a id="D1"></a>
### D1. Per-quest leaderboard — **done** (portal APIs; catalog card)

**Idea.** One board per **stable catalog quest**. Same job → comparable invents. Theme `gen-…` missions have no board. Each signed-in person appears **once** (personal best). Rank **score** = honesty stars of the hold ÷ years from the quest’s present (`year_reached - startYear`, same-year counts as 1). Multiply, do not add. **Waits** break ties only. The **pathway write-up** (placed invents + how-it-works) sits on the row. Vision stills only for the **current top 3** (`BYTEA` in Neon). Daily, if you want one, is a Learning tile on that board — not a featured door.

**How.**  
- `POST /api/me/quests/:id/score` copies year/stars/waits from the owned `runs` row; stores `pathway_text`.  
- `PUT /api/me/quests/:id/still` JPEG if that user is in the top 3. Displace deletes the blob.  
- `GET /api/board/:questId` public **top 10** + you + write-ups; `GET /api/board/:id/still/:user` the JPEG.  
- Title **Leaderboard** (`GET /api/board`): top 10 **inventors**. Score = sum of that person’s per-quest scores (★ ÷ years). Tie-break: more quests, then fewer waits.  
- Each catalog card still has that quest’s own board.  
- Unsigned practice does not submit.

<a id="D2"></a>
### D2. Seasonal / weekly — **dropped**

A UTC-week featured door was the same product as Daily-the-rotation. Invent Night stays a Wednesday Friends ritual. Ranking is always the quest board.

<a id="D3"></a>
### D3. What not to rank

Don’t rank “most lessons completed” as if it were homework. Don’t rank AI tokens used. Rank **holds** and **honesty stars** — things that match the practice.

---

<a id="E"></a>
## E. Other consumer things that fit

<a id="E1"></a>
### E1. Public inventor page — **done** in-game; **todo** as `warmersun.com/u/…`

**Idea.** `warmersun.com/u/sic` — display name, badges, last few public holds, favorite emTech. Opt-in. Default private.

**How.** `users.profile` (`username` unique, `bio`, `public` bool). Username via Clerk or our table. Only publish runs with `share: true` (outcome screen already has a share card — add “Publish to my page”).

<a id="E2"></a>
### E2. Invent-day streak — **done**

**Idea.** A run of days you held a pathway. Not a login check-in, and not a featured Daily door.

**How.** A day counts when a `hold` or `partial` run’s `ended_at` falls on that local calendar date. Two holds the same day count once. The streak stays alive until local midnight on a day you have not played yet. The browser’s IANA zone is stored once on `users.time_zone` (migration `017_streak_timezone.sql`). Until then, the boundary is UTC. `js/server/streaks.mjs` computes `{ current, best, today, days[7] }` from the runs. The client never sends a count. `GET /api/me/achievements` returns `streak` plus the locked `catalog`. Crossing 3, 7, or 30 days awards `streak_3`, `streak_7`, `streak_30` on the server when a run completes. The signed-in Forge screen paints the rail.

<a id="E3"></a>
### E3. Pins in the cloud (watch later) — **done**

**Idea.** Three pins already exist locally. Signed-in, they follow you. “I want this mission when I have an hour.”

**How.** Table `pins` (max 3 server-side). Replace `future-forge:pins` when signed in.

<a id="E4"></a>
### E4. Friends rooms with real names — **done**

**Idea.** Invent with friends, but the host sees *Tamas*, not `Player 2`, and the run can land on everyone’s quest log.

**How.** On room create/join, pass Clerk user id (server already has the JWT on REST). Store `clerk_user_id` on the room player. Outcome fan-out: each signed-in player gets a `runs` row (`kind: friends`). Unsigned guests still play; they just don’t keep the souvenir.

<a id="E5"></a>
### E5. Pathway gallery — **dropped** (was a dump of every published hold)

A public feed of every hold is not the product. Readable invents belong on the **per-quest leaderboard** ([D1](#D1)): write-up on every score row, vision still only for the current top 3. Inventor page ([E1](#E1)) can link to boards. No object store.

<a id="E6"></a>
### E6. Rematch / ghost — **dropped**

Share-ghost links (`?daily=&beat=&year=`) were a Daily-door feature. The board is the quest list.

<a id="E7"></a>
### E7. Founding / season badges — **done**

**Idea.** First N Cloud accounts, or “Invent Night 2026,” as a cosmetic badge. Consumer myth, not a certificate.

**How.** `achievements` codes granted by webhook on `user.created` if `created_at` before a cutoff, or by attending a tagged Friends room.

<a id="E8"></a>
### E8. Display name, age gate, block — **done**

**Idea.** Young audience is in the mission of the practice. Cloud needs a chosen name, a way to hide email, a way to block a gallery item. Still not a school.

**How.** Clerk username + our profile. Gallery report → operator queue (email). Keep it small.

<a id="E9"></a>
### E9. Cross-device is the actual reason to sign in

If we only paywall lessons and never save, people will screenshot. **C1 + [C3](#C3) + [A2](#A2)** are the product. Billing is how the catalog and AI get paid.

<a id="E10"></a>
### E10. Official Daily as a homepage ritual — **dropped**

There is no `GET /api/daily`. If marketing wants a ritual, put a **Learning** tile on the site. Not a UTC API.

---

<a id="F"></a>
## F. If an org wants to run Future Forge

This is **not** “add Classes.” Running the software, including for a company or a school, does not require a paid copyright license. See `COMMERCIAL.md`. Selling seats on Cloud is a service.

<a id="F1"></a>
### F1. They want to **self-host** (company, consultancy, paid workshop as a business)

**Idea.** They run Node. They bring their own xAI key. They do not need our Cloud quest boards. The GPL already allows that commercial use. They do not pay for a copyright license.

**How.**
- No copyright contract is required to run it.
- Their instance can disable Warmer Sun Cloud Sign in entirely (already the default without Clerk keys).
- We do **not** ship them an LMS. If they invent a teacher mode, that is their fork under the GPL.

<a id="F2"></a>
### F2. They want **seats on our Cloud** (company Invent Night, lab, studio) — **todo** (Clerk Orgs + Billing)

**Idea.** A company buys a **team pack**: N people who invent on warmersun.com under the company’s tab. They want SSO (Google Workspace / Okta), a shared bill, maybe a private gallery. They do **not** need assignments.

**How.**  
- Clerk **Organizations** actually fit here (B2B team), even though we refuse school orgs. One Clerk org per customer company.  
- Clerk Billing **per-seat** on the org. Admin invites by email.  
- Features: pooled AI quota, private gallery, company display name on Friends rooms.  
- Explicitly **no**: roster CSV from SIS, due dates, observer role that grades the board.  
- If they ask for “our manager can see completion %,” sell them the **quest log export for the org** (who invented this month) — a **usage story**, not a gradebook. Make it opt-in at the employee profile.

<a id="F3"></a>
### F3. They want to **resell hosting** (another cloud) — **done** (paper only)

**Idea.** Someone else hosts Future Forge for customers. The GPL allows that if they pass on the license and the source. They are not our consumer.

**How.** A support retainer can be sold. It is not a copyright license. Do not build multi-tenant white-label into v1 of Warmer Sun Cloud.

<a id="F4"></a>
### F4. Education institutions — no classroom UX

They do **not** need a paid license to self-host. We still **do not build classroom UX**. If a university wants seats on Cloud, treat them like [F2](#F2) (a company-shaped org) or send them to self-host. Do not grow a “for schools” SKU in the UI.

---

## Suggested order (if we do any of this)

Items 1–7 are **done**. Production Clerk keys and the Content plan are in place. The public content subscription is coming later.

1. **`runs` log + first-sign-in import** ([C1](#C1), [C4](#C4), [A2](#A2)) — **done**  
2. **Per-quest boards** ([D1](#D1)) — **done**  
3. **Achievements + profile privacy** ([C2](#C2), [E1](#E1)) — **done** (in-game; `warmersun.com/u/…` is **todo**)  
4. **AI quota** ([B2](#B2)) — **done**. Hosted Grok is the $20 Stripe top-up. The retired Clerk `cloud` plan is not the quota gate.  
5. **Paid lesson entitlements** ([B1](#B1)) — Content plan is in Clerk. The public subscription is coming later.  
6. **Friends identity** ([E4](#E4)) — **done**; gallery ([E5](#E5)) **dropped** (use [D1](#D1) boards)  
7. **Continue board** ([C3](#C3)) — **done**  
8. **Org seats** ([F2](#F2)) — **todo**; only when a company asks with money

---

## Non-goals (write them on the wall)

- LMS, LTI, grade pass-back, attendance, seating charts  
- Teacher / pupil roles, “assign this quest to a class”  
- Rubrics for a human marker (Moloch is already the hard question)  
- Forcing Sign in on self-host or for the game engine
- Storing essays for an institution to inspect  
- Selling “hours of professional development”

If a feature’s main customer is a teacher, it does not belong in Warmer Sun Cloud.

---

## Open product choices (decide when we implement, not now)

- Paid **modules** vs one monthly Cloud sub that unlocks all paid lessons?  
- Leaderboard public on the marketing site, or only in-game?  
- Username required, or “Tamas S.” from Clerk?  
- How brutal is the AI free cap? (This is a cost decision.)

Identity, quest log, per-quest boards, Continue, the portal host, production Clerk keys, and the Content plan are **done**. The public content subscription ([B1](#B1)) is coming later. Today, catalog content only needs a sign-in.

---

## Decisions locked

These are settled. Do not re-open them in implementation.

1. **No ORM.** This repo is vanilla JS, not TypeScript. Skip Drizzle, Prisma, and the rest. Talk to Neon with a Postgres driver (`pg` or `postgres`) and plain SQL (`CREATE TABLE`, migrations as `.sql` files under `js/server/db/`). Typed query builders buy nothing here.
2. **Clerk is identity; Neon is only Postgres.** Do not enable Neon Auth (or Supabase Auth, or a second user table that pretends to be login). Session JWT we already verify is the user. Neon stores `runs`, achievements, quest scores — keyed by `clerk_user_id`.
3. **The Cloud host is the gate.** The catalog lives in a **private Neon bucket**; only **portal** (the Function) holds the bucket credential. Neon, Clerk verify, and entitlements live **on portal**, not on here.now. Live xAI (co-inventor, Imagine, TTS) is **game**, not portal. **game** (self-host) never calls the portal. Details: [H](#H).
4. **The portal host is the Neon Function `cloudapi`** (`neon.portal.ts`, `neon functions deploy`), not a long-running service. **game** is a long-running Node process (`npm start`). This repo has no `render.yaml`. A laptop tunnel was a prototype, not the hosted portal. Optional: `https://warmersun.com/cloud` 302s to the game URL.

---

<a id="H"></a>
## H. The Cloud host — portal as a Neon Function

**Status:** **done** (Neon Functions). **Where it runs:** **portal** is the Neon Function `cloudapi` on `proud-hill-53375382/main`, deployed from `neon.portal.ts`, behind the custom domain **`https://cloud.warmersun.com`**. The account/subscribe SPA is a static here.now Site (`autumn-linden-y6rk`) mounted at **`https://warmersun.com/portal/`**; its `.herenow/proxy.json` forwards `/api/health` and `/api/device/complete` to the Function. **game** (`npm start`) is the playable SPA at `http://127.0.0.1:8765`. Set `FF_PORTAL_URL` on game to `https://cloud.warmersun.com`.

Warmer Sun Cloud (**portal**) is the hosted product. It is a stateless Function that:

- Verifies Clerk JWTs  
- Owns Neon (`runs`, entitlements, quotas)  
- Does **not** call xAI — live co-inventor / Imagine / TTS is **game**  
- Is the **only** client that can read the private quest bucket  

here.now stays a **CDN for files** — the SPA only. The catalog is a **private Neon bucket**, not a gated here.now Site: the Function holds the bucket credential and applies the account gate itself.

```
Browser
  │
  ├─ warmersun.com/portal   account/subscribe SPA (static here.now Site)
  │                          proxies /api/health + /api/device/complete
  │
  └─ cloud.warmersun.com    Cloud APIs (Neon Function: Clerk + Neon, no playable SPA, no xAI)
         │
         └─ private Neon bucket   official quest catalog + aiTutorContext
                                   credential known only to the Function
```

**Why the gate cannot be bypassed (for the Cloud catalog):** the catalog lives in a private Neon bucket. The bucket credential never ships in `js/` and is not in the SPA. Leaking it is an ops incident (rotate), not “inspect element.”

**Self-host** keeps local `quests/` and its own `FF_XAI_API_KEY`. Optional account connectivity through `FF_PORTAL_URL` does not change the quest catalog. Selecting the hosted catalog is a separate opt-in, `FF_PORTAL_QUESTS=1`. Self-hosters incur their own AI cost.

**Extend the host later** without moving files: Billing `has()`, gallery, extra quotas. Friends WS stays on **game**. Keep shared AI illustrations in a separate private `ai-cache` bucket on the same branch.

**Does not live on here.now:** Neon, Clerk verify, the private bucket. WebSockets and live xAI are **game**, not portal. The game SPA calls the Function `/api/*` with origin-bound CORS. Do not serve the SPA from portal.

### Where it runs

**Neon Function** (`neon.portal.ts`, project `proud-hill-53375382`, branch `main`):

1. **cloudapi.** Source `portal/functions/cloud-api-entry.mjs`. Env: Clerk keys, `CLERK_WEBHOOK_SECRET`, `FF_API_SECRET`, `FF_PORTAL_UI_URL=https://warmersun.com/portal/`, `FF_PUBLIC_ORIGIN=https://cloud.warmersun.com`, `FF_CLOUD_PLAN_SLUGS`, `FF_CONTENT_PLAN_SLUGS`, `FF_CLOUD_AI_BUDGET`, and the `FF_QUOTA_*` rates. **No `DATABASE_URL`** — Neon injects the branch URL. **No `FF_XAI_API_KEY`.** Custom domain `cloud.warmersun.com` (branch-scoped, bound to this one Function). Deploy: `neon deploy --config neon.portal.ts --env <env-file> --project-id proud-hill-53375382 --branch main --no-env-pull`. `neon.portal.ts` rejects that deploy if `FF_CONTENT_PLAN_SLUGS` is unset. After this code is deployed, a missing variable still means slug `content`.
2. **Game** (long-running Node, `npm start`). This repo does not ship its host config. Env on the process that serves the game: `FF_TRUST_PROXY=1`, `FF_CLOUD_AI=1`, `FF_PORTAL_QUESTS=1`, `FF_XAI_API_KEY`, `FF_PORTAL_URL=https://cloud.warmersun.com`, `FF_PORTAL_UI_URL=https://warmersun.com/portal/`, the same `FF_API_SECRET`, `FF_JOIN_ORIGIN`. This process spends the key. Self-host leaves `FF_CLOUD_AI` and `FF_PORTAL_QUESTS` unset. The hosted game must set `FF_PORTAL_QUESTS=1` to keep the gated catalog.
3. Optional: on warmersun.com, **`/cloud` → 302** to the game. Sign-in has two paths. The hosted game at `https://ff.warmersun.com` loads Clerk and uses the Account Portal at `https://accounts.warmersun.com/sign-in`. Every other host never loads Clerk. **`https://warmersun.com/portal/signin`** mounts Clerk's own component and finishes the device handshake. `https://cloud.warmersun.com` is the API, not the sign-in page.

Local Cloud: the Function needs the same env (see `neon.portal.ts`); the SPA is published from `portal/`. Engine only: `npm start` (`.env`).

**Clerk / CORS**

- Production Clerk keys load on `warmersun.com` and allowlisted subdomains. The hosted game at **`https://ff.warmersun.com`** calls `Clerk.load()` and signs in on the Account Portal at **`https://accounts.warmersun.com/sign-in`**. Every other host never loads Clerk; sign-in is Clerk's own component on **`https://warmersun.com/portal/signin`**, then a device code against the Function. `cloud.warmersun.com` is a Neon Functions custom domain (CNAME to Neon's edge) and serves the API; the account/subscribe SPA is at `warmersun.com/portal/`.
- Local **game** is HTTP **`:8765` only** (`http://127.0.0.1:8765` or `http://localhost:8765`). Do not bind port 443. That host never calls `Clerk.load()`.
- `CLERK_AUTHORIZED_PARTIES`: `https://ff.warmersun.com`, `https://cloud.warmersun.com`, `https://warmersun.com`, plus loopback game origins (`http://127.0.0.1:8765`, `http://localhost:8765`). If that env var is set, it **replaces** code defaults — keep those hosts. Allowed subdomains are `ff.warmersun.com` and `cloud.warmersun.com`.
- Webhooks: `https://cloud.warmersun.com/api/webhooks/clerk`. Single destination; `020_clerk_webhook_events.sql` makes delivery idempotent. Add it in the Clerk dashboard — the Svix signing secret must match `CLERK_WEBHOOK_SECRET` on the Function, and here.now proxy routes do **not** forward the browser `Authorization` header, so authenticated calls go straight to the Function.
- Device handshake (`POST /api/device/start`, `GET /api/device/status`) CORS is loopback game origins, any **private IPv4** origin (`http://192.168.1.140:8765`, `http://10.0.0.7:8765`, `http://172.16.0.9:8765`) by default, plus optional `FF_GAME_DEVICE_ORIGINS` (comma-separated Funnel/public game origins). Private literals are safe to accept because a page can only send one as its `Origin` when it is actually served from that address. `FF_ALLOW_LAN_ORIGINS=0` on the Function forbids private-LAN origins again; public HTTP hosts, link-local `169.254.x`, CGNAT `100.64.x`, IPv6 ULA and non-literal hostnames are always forbidden. Other Cloud APIs stay CORS `*`. Do not serve the playable SPA from portal.

**Ops honesty:** Neon Functions scale to zero when idle, so the first request after inactivity pays a cold start. The custom domain is branch-scoped and bound to `cloudapi`: recreating `main` means re-registering it (`neon functions domains register cloud.warmersun.com --slug cloudapi`). A laptop tunnel was a prototype; do not point production webhooks at `*.ts.net`.

---

<a id="G"></a>
## G. Outstanding building blocks — research and recommendation

**Researched:** 2026-08-25. Prices and plan names move; re-check before spending. The host pick below is historical research. Current host: **portal** is the Neon Function `cloudapi` (moved off Render 2026-10-19). **game** stays a long-running Node process. Production Clerk keys are live. The Content plan is in place.

<a id="G0"></a>
### G0. Constraints of *this* stack (do not pretend we are Next.js)

| Constraint | Why it matters |
|------------|----------------|
| Long-running Node (`server.mjs`) | **game** is not serverless: Friends rooms use **WebSockets**. Vercel / Netlify / Cloudflare Workers are the wrong shape for **game**. **portal** is the opposite — it is a Neon Function, stateless per request. |
| Disk already in play | Shared TTS cache under `data/tts-cache/`. The process wants a volume, not a read-only lambda. |
| Clerk already chosen | Do not buy a second auth (Supabase Auth, Firebase Auth, PlayFab). |
| Catalog vs game | `warmersun.com` already publishes quest/trend JSON. The **game** is a Node process (`npm start`). The Cloud catalog is a **private Neon bucket** read by **portal** (the Function), not inside the static site. |
| Scale | Sole prop, consumer, Invent Night + Daily. Hundreds of users first, not 100k DAU. **xAI tokens will dwarf the database bill.** |
| Self-host must stay simple | Hobby `npm start` without Cloud. No required Neon account for a LAN night. |

README deploy: **portal** is the Neon Function `cloudapi`; **game** is `npm start` with `FF_PORTAL_URL`. Self-host engine stays `npm start` without Clerk.

<a id="G1"></a>
### G1. Outstanding blocks (the shopping list)

| Block | What it is | Bucket | Needed for |
|-------|------------|--------|------------|
| **1. App host** | HTTPS endpoint for Cloud APIs | **Done** — Neon Function `cloudapi` at `https://cloud.warmersun.com` | Public webhooks, [A1](#A1), [E5](#E5) |
| **2. Database** | Relational store keyed by `clerk_user_id` | **Done** — Neon, injected into the Function | [C1](#C1), [D1](#D1), [B2](#B2) |
| **3. Schema + migrations** | Versioned `.sql`, no ORM | **Done** — `js/server/db/001`–`020` | Same |
| **4. Clerk → our DB** | Webhooks + JWT on writes | **Done** — JWT + `POST /api/webhooks/clerk` | Names on the board, delete-account |
| **5. Public webhook URL** | TLS endpoint Clerk/Svix can POST | **Done** — `https://cloud.warmersun.com/api/webhooks/clerk` | (4) in production |
| **6. Backups** | PITR off the app disk | **Done** — Neon instant restore on the project | Not losing the quest log |
| **7. Clerk production instance** | `pk_live_` / `sk_live_` on the Function | **Done** | Real users on warmersun.com |
| **8. Billing** | Content plan `content` ($48 USD/month or $480 USD/year). Public offer is coming later. | **Done** | [B1](#B1). Company seats ([F2](#F2)) still need Organizations. |
| **9. Object storage** | Gallery stills | **Not needed** — top-3 stills are Neon BYTEA on [D1](#D1) | Dropped [E5](#E5) |
| **10. Secrets / env** | Clerk keys, `FF_API_SECRET`, webhook secret | **Done** — Function env (`neon.portal.ts`); `DATABASE_URL` is injected by Neon | Deploy |
| **11. Observability** | Process up, webhook failures | **Todo** | Operating Cloud |
| **12. Legal** | Privacy / ToS for stored runs | **Done** — warmersun.com/terms and /privacy (25 Aug 2026) | Cloud rows, Continue, leaderboard stills named |

**Do not need in v1:** Redis, Kafka, a second region, Kubernetes, a game BaaS (PlayFab / Nakama / LootLocker / Beamable). Those are live-ops platforms for Unity/Unreal studios. We already have a game server.

<a id="G2"></a>
### G2. Market: what people buy for this job

Three markets, only one is ours.

**1. Game backend-as-a-service** (PlayFab, Nakama, LootLocker, Beamable, AccelByte). Leaderboards and cloud save are checkboxes. Pricing at even 1k DAU is tens to hundreds of USD, and the SDKs assume a game engine. **Skip.** We would throw away `server.mjs` and Clerk.

**2. Backend-as-a-service** (Supabase, Firebase). Postgres + auth + storage in one bill. Supabase Pro is a **$25/mo floor**; free tier **pauses after a week idle** — hostile to “today’s Daily.” Auth would duplicate Clerk. Supabase *can* sit behind Clerk as third-party auth; that is extra moving parts we do not need. **Skip as the primary backend.**

**3. “Just a database” + “just a VM”** — the 2026 indie default for a custom Node app that already has Clerk.

| Option | Kind | 2026 entry (approx.) | Fit |
|--------|------|----------------------|-----|
| **Neon** | Serverless Postgres | Free: 0.5 GB, 100 CU-hours/mo, scale-to-zero, commercial use. Paid Launch ~usage; light apps often **~$5–20/mo** | Strong. Clerk publishes a Neon guide. Branching for migrations. |
| **Supabase Postgres only** | Always-on Postgres (+ unused Auth) | Free pauses; Pro **$25/mo** | Paying for auth we will not use. |
| **Turso / libSQL** | Hosted SQLite | Free generous; paid from **~$5/mo**; **row-read** meter | Fine for a key-value save; leaderboards + “top N + your row” are SQL we want in Postgres. Edge replicas are irrelevant (one Node process). |
| **Fly.io Postgres** | DIY cluster on Fly machines | Dev single-node **~$2–8/mo**; **Managed** Postgres advertised from **~$38/mo** | DIY is cheap and you babysit backups. Managed is pricey for v1. |
| **Railway Postgres** | Metered, same project as the app | Hobby **$5/mo** credit + usage; small DB often **~$7–22/mo** | Fine if the **app** is also on Railway. Ties DB to that PaaS. |
| **Render Postgres** | Flat-ish | Basic from **~$6–7/mo**; free DB auto-deleted after a trial | Fine, less loved for WS than Fly. |
| **Hetzner / small VPS** | You run Postgres or SQLite | CX22-class **~€4–6/mo** for app+disk | Cheapest always-on. You are the DBA. |
| **SQLite on the app volume** | File next to TTS cache | $0 extra | Perfect **prototype**. Weak backups and multi-instance (we must not run two Nodes writing one file). |

Clerk’s own docs (2026): prefer **session JWT** for the current user; **sync a user row via webhooks** when you show *other* people’s names (leaderboard, gallery). Store extra fields in our DB, keyed by `clerk_user_id`. Do not stuff save-games into Clerk metadata (1.2 KB cookie cap).

<a id="G3"></a>
### G3. Recommendation

**Done in spirit, host pick updated:** schema is Postgres; Cloud Postgres is Neon; **portal** is a **Neon Function** (moved off Render 2026-10-19), not Fly. Do not put the database on the app’s local disk in production. The Fly.io notes below are the 2026-08-25 research that led here — do not re-open the host pick.

Why this split:

1. **Postgres** is what Clerk tutorials and every “top N + your score” query assume. Unique `(user_id, daily_date)`, window functions, backups you are not inventing.
2. **Neon** is the cheapest *managed* Postgres that does not pause-for-a-week, does not include a second auth product, and has a real free tier with commercial use. Clerk documents it. Scale-to-zero is acceptable: our Node is always on and will take a ~0.5s cold query after idle; Daily traffic is bursty. When Daily is a ritual, turn off scale-to-zero (Launch plan, still small money).
3. **Fly.io** matches the process we actually run (WebSocket rooms, TTS volume, `npm start`). Shared-cpu 1 GB is on the order of **$6/mo**. Volume for `data/tts-cache` is cents/GB. Region: `sea` or `yyz` (we are Vancouver-adjacent). Fly Managed Postgres at ~$38/mo is **not** worth it vs Neon.
4. **SQLite** is allowed as a **local-only** `FF_CLOUD_DB=sqlite:./data/cloud.sqlite` so `npm start` on a laptop can develop [C1](#C1) without Neon. Production Warmer Sun Cloud sets `DATABASE_URL=postgres://…`. If SQLite vs Postgres SQL diverges, drop the sqlite path rather than fork the schema.
5. **No ORM** — `pg` or `postgres` plus `.sql` migrations in `js/server/db/`. This repo is untyped JS; Drizzle/Prisma would be extra machinery. See **Decisions locked**.
6. **Webhooks:** `POST /api/webhooks/clerk`, `verifyWebhook` from `@clerk/backend`, env `CLERK_WEBHOOK_SECRET` (alias `CLERK_WEBHOOK_SIGNING_SECRET`). Local: `npx clerk webhooks listen --forward-to http://127.0.0.1:8765/api/webhooks/clerk` (first-party; skip ngrok unless that fails). Events: `user.created`, `user.updated`, `user.deleted`. Upsert `users(clerk_user_id, display_name, image_url)`.
7. **Writes from the game** still use the session JWT we already attach. Never trust a client-supplied `userId`.
8. **Object storage** not required. Per-quest stills are Neon BYTEA for the current top 3.
9. **Billing** stays Clerk Billing when we reach [B1](#B1) — one vendor with identity.
10. Production Clerk keys are live on the Function. Keyless dev keys are for local portal tests only (`.env.portal`).

**If Fly is annoying:** Railway (app + Postgres in one project) is the second choice. **If you already have a happy VPS for `/forge`:** keep the Node there, still put Postgres on Neon (backups and “I destroyed the box” are the point). **If spend must be ~€5 total:** Hetzner VPS + SQLite + daily `sqlite3 .backup` to object storage — acceptable for a private beta of *you plus Invent Night*, not for a public leaderboard you cannot restore.

<a id="G4"></a>
### G4. Rough monthly bill (Cloud v1, hundreds of users)

| Item | Ballpark |
|------|----------|
| Fly Machine 1 GB + small volume | ~$6–12 |
| Neon Free (then Launch if always-warm) | $0, then ~$5–20 |
| Clerk | Inside the existing MAU free/cheap band at this scale |
| TLS / domain | Already have warmersun.com |
| **xAI** | **The actual bill.** Quotas ([B2](#B2)) exist so this does not go unbounded. |

Infrastructure for save + Daily is cheap. Schema, webhook, and `runs` are **done**. Remaining spend risk is xAI, not the host.

<a id="G5"></a>
### G5. First infra slice — **done**

1. Clerk app **Warmer Sun Cloud**. Production keys are live on the Function. Local `npm run portal` may still use test keys in `.env.portal`.  
2. Neon project `proud-hill-53375382`, region `us-east-2`. `DATABASE_URL` is injected into the Function.
3. SQL migrations `001`–`020` (`users`, `runs`, achievements, profile, quota, pins, `run_state`, `quest_scores`, `device_handshakes`, `clerk_webhook_events`). No `daily_scores`. No ORM.  
4. `POST /api/webhooks/clerk` on portal.  
5. `POST /api/me/runs` (JWT required) + `GET /api/me/runs`.  
6. Portal is the Neon Function `cloudapi` at `https://cloud.warmersun.com`; webhook URL `https://cloud.warmersun.com/api/webhooks/clerk`.

Skip paid lessons, gallery, and org seats until that loop stays boringly reliable.

<a id="G6"></a>
### G6. Sources (2026)

- Clerk: [sync data with webhooks](https://clerk.com/docs/guides/development/webhooks/syncing), [Neon integration](https://clerk.com/docs/guides/development/integrations/databases/neon), [webhooks overview](https://clerk.com/docs/guides/development/webhooks/overview)  
- Neon vs Supabase vs Railway (SaaS Postgres, May–Aug 2026 roundups): free-tier pause vs scale-to-zero, Pro $25 floor vs Neon usage  
- Fly.io [resource pricing](https://fly.io/docs/about/pricing/) — machines, volumes, unmanaged vs managed Postgres  
- This repo: `README.md` deploy section; `portal/functions/cloud-api.mjs` Cloud APIs (Neon Function); `server.mjs` game HTTP + `ws`; Clerk + Neon in the Function env  
- Game BaaS pricing surveys (PlayFab / Nakama / LootLocker at 200–1k DAU) — used only as **negative** space
