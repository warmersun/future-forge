# Future Forge shared AI cache: maintainer’s guide

The cache fills **on demand**. The first player to ask for a particular game-generated result pays for one generation. Other players can buy the same result without another AI call. Nothing runs ahead of a player’s choices. Once a player supplies their own words or changes the starting conditions, their work stays out of the shared pool.

This guide describes the hosted implementation through migration `026`, not which features are enabled on a particular server. See [rollout and recovery](deployment-and-environments.md#shared-ai-cache) and [credit policy](warmer-sun-cloud.md#B2).

## Follow one button click

In Superhero mode on Paddy Step Wells, opening the wish picker requests a set of wishes. Choosing one suggested wish requests a matching set of cards. Four illustrated cards mean four separate image requests. Checking one untouched card adds one feasibility request. The other wishes never generate matches or pictures.

A second solo game following the same path can reuse all seven results. Selecting a different wish can reuse the picker but needs a different match. **Typing the identical words** is a private request: the server has no purchased wish reference to follow. In [Quick Invent](../js/board/pathway-workshop.js), three initial feasibility checks still precede the pictures. A fast suggestion response does not mean the whole illustrated action was a hit.

| Outcome for one result | Provider work | Charge | What can be resumed? |
|---|---|---|---|
| `generated` | One generation | Original settled price, e.g. 7 points | Published version |
| `reused` | None | Half the **original** price, e.g. 3.5 points on every new purchase | Same version |
| `replay` | None | Zero, even at zero balance, subject to access checks | Exact purchased version |
| `direct` with confirmed private completion | One generation | Original settled price once | No shared version or replay |

A receipt belongs to **payer + run + actor + slot**. Continue can replay a receipt; starting another game is a new purchase. Text, each illustration and each assessment have separate receipts. The producer’s receipt records the original settlement, not a second debit.

## Who does what?

```mermaid
flowchart LR
    B[Browser] -->|Selection and run binding| G[Game server]
    G -->|Verified payer and operation| C[Warmer Sun Cloud API]
    C -->|Claims, versions, receipts and quota| P[(Neon Postgres)]
    C -->|Private image bytes| S[(Neon Object Storage)]
    G -->|Only the fill owner on a shared miss| A[AI provider]
    A -->|One result| G
    C -->|Purchased result or claim state| G
    G -->|Shared result or private answer| B
```

1. The [browser client](../js/ai-deal-client.js) and [game](../js/game.js) use `/api/co-invent` or `/api/idea-image`. `contentRequest` carries `v: 1`, `operation`, `selection`, `intent` and optionally `previousSetRef`. `cacheBinding` identifies the play context. No chat history is allowed.
2. [The game server](../server.mjs) strips these controls before inference. [Quest authority](../js/server/quest-request-authority.mjs) verifies the mission. [Actor binding](../js/server/ai-cache-actor.mjs) checks the account’s Cloud run, original room seat and generation, or signed hotseat permit. The verified account’s quota grant covers the ongoing call, even if the browser token expires.
3. [Request policy](../js/server/ai-cache-policy.mjs) checks the original fields before filtering, resolves purchased parents and rebuilds the prompt from trusted data. Unknown fields and invalid references must not silently become private paid calls.
4. The [coordinator](../js/server/ai-cache-coordinator.mjs) uses the [service client](../js/server/ai-cache-client.mjs) to POST to `/api/internal/ai-cache/v1/<action>`. [Cloud routes](../portal/functions/ai-cache-routes.mjs) reject browser origins and require service and payer authorization. Only Cloud accesses the cache database and bucket. The [store](../js/server/ai-cache-store.mjs) uses short transactions, never holding a database connection across inference or object I/O.

## Which requests qualify?

Sharing is opt-in for hosted Grok operations. Except for images and summary, the original year, pressure and rules must match and no Considerations may be active. Live search normally bypasses sharing. The narrow exception is the initial feasibility check below.

| Operation | Reproducible input |
|---|---|
| `wish-sparks`, `wish-match` | Solo wish picker; matching requires a purchased `wishItemRef`, not free text. |
| `idea-sparks` | Catalog focus and technology selection from Idea Deck or Workshop. |
| `workbench-lens/discover`, `workbench-lens/define` | Approved catalog choices or purchased clues for the selected flow. |
| `workbench-lens/seed` | Quick Invent with approved slot, brief and use-case choices. |
| `workbench-lens/sit`, `workbench-lens/scamper` | Ordered lens choices and a purchased solution. |
| `fill-quest-summary` | An authored scene missing its summary. |
| `briefing-still` | An authored Imagine beat. |
| `card-art` | Purchased card or idea and approved rendering style. |
| `assess-feasibility` | First untouched `wish-match`, `seed`, `sit` or `scamper` card, rebuilt from its purchased `itemRef`. |

For search-enabled assessments, the recipe includes the **UTC day of the parent purchase**, not the time of the current click. A retry after midnight stays stable; a new parent purchase on another day can require a fresh check. Without search there is no day component. Edits, notes, later judgments, backcasts and annual evaluations stay private. Jev does not use this cache.

## How requests find the same result

- **Scope** identifies the authorized immutable package revision or the installed built-in seed and normalized mission. A matching Quest title is insufficient.
- **Family** hashes a canonical descriptor: format, scope, operation, selection, language and recipe. Text recipes include prompt and result versions. Images include the final prompt and reference-image digests, style inputs, generate/edit mode and aspect ratio. If semantics change without changing these inputs, bump the recipe version.
- **Slot** hashes `[1, family, position, page]`. Solo uses position 1. Multiplayer uses the original seat (1–6), not the current viewer or room ID. Art, stills, summaries and initial assessments use 0; parent ownership still applies.
- **Page** starts at 1 for `open`. `more` for idea sparks or Workshop requires the preceding purchase and advances one page. `resume` requests the exact purchased version. The browser cannot choose an arbitrary page.

`setRef` identifies a version; `itemRef` is `{setRef, index}` with a zero-based index. Neither grants access. [Deal state](../js/ai-deal-state.js) and [Continue](../js/cloud/continue.js) retain references and cursors, not proof of purchase. Check the active seat again before applying a delayed response.

## What happens on a hit, miss or failure?

| Cloud response | Game action |
|---|---|
| `ready` | `acquire` rechecks the version, access, ancestors and receipt. Verify image bytes before charging a reuse. |
| `pending` | Poll `status` without reserving points. Each waiter needs its own authorization and receipt. A waiter seeing `vacant` after another buyer’s private completion may claim in fill mode. |
| `owner` | Reserve quota, bind the reservation with `dispatch`, generate once, verify settlement, validate, then `publish`. Only this claim can start a fill. |
| Denied, blocked, unavailable or uncertain | Stop. Never interpret an error as permission to generate at full price. `resume` and read-only lookups cannot fill. |

The lease lasts 60 seconds, renews every 15 seconds and has a three-minute ceiling. The 45-second wait/pre-dispatch budget is not a model timeout. The game can try the **same immutable publication** twice, with a four-second budget each. It never retries inference to fix a write.

### A usable answer is not always shareable

`validateCacheResult` checks provider evidence retained by [fast evaluations](../js/server/fast-eval.mjs) and [wishes](../js/server/wish-first.mjs), not the outward response with Inspect or quota fields. Normalize initial verdicts as the ordinary evaluator does before validating them. A long reason or numeric comparison is not itself a failed assessment. `privateCacheResult` can salvage usable suggestion rows, not a fully local substitute.

**Do not confuse the two private paths:**

- Before purchase, an explicit `privateRequired` response or the client’s `null` eligibility result permits the ordinary private path.
- After generation, `privateDelivery: true` **is the answer**. Display it. Do not call AI again, invent a reference or advance the shared cursor. Follow-ups on these cards are private.

For a usable but unshareable result or failed write, `finish` sends metadata, not the private answer. Cloud verifies the payer, reservation, settlement, slot and parents, marks the attempt `private` and frees the slot. If publication actually committed but replies were lost, `finish` recovers the real receipt instead. Competitive sets must register normalized mechanism fingerprints atomically, even on private delivery. Prompt instructions to avoid titles are not sufficient.

If `finish` itself is unreachable, a verified noncompetitive or position-independent answer may still be shown as `cache_finish_unconfirmed`. Do not infer a final charge; reconcile it. Never bypass a denial, collision or unknown settlement.

For unusable output or interrupted work, `fail` or a later fill claim after expiry can restore a verified unpublished debit **once**. `expired` with verified settlement means already restored. A confirmed zero-debit release clears the attempt; uncertain usage stays quarantined. A new generation after failure requires a separate request after 15 seconds. Status polls never refund. Never use `fail` to close successful private delivery.

## Where to look during an incident

| Evidence | What it establishes |
|---|---|
| `ai_cache_slots`, `ai_cache_attempts`, `ai_cache_attempt_owners` | Current pointer, lease, producer, reservation and completion state. |
| `ai_cache_versions`, `ai_cache_items`, `ai_cache_dependencies`, `ai_cache_exclusions` | Immutable result or image metadata, item lineage and uniqueness across seats/pages. An exclusion points to a version or private attempt. |
| `ai_cache_receipts`, `ai_quota_reservations`, `ai_usage_period` | Purchases, verified provider settlements and balance including half-points. See [quota](../js/server/ai-quota.mjs) and [billing](../portal/functions/billing-routes.mjs). |
| Private `ai-cache` bucket | `v1/<slot>/<attemptId>/<digest>.<ext>`. [Image validation](../js/server/ai-cache-image.mjs) decodes PNG, JPEG or WebP up to 5 MiB and 4096 pixels per side. [Asset storage](../js/server/ai-cache-assets.mjs) verifies read-back before publication. |

**Slow second run:** Check `/api/health` → `aiCacheOperations` and both service allowlists. With `FF_USAGE_ENABLED=1`, inspect [usage events](../js/usage-metrics.mjs) named `ai_cache` by operation, verdict, reason, `elapsedMs` and `chargedHalfPoints`. Routine outcomes appear only in usage data, not in the browser or server console.

- **Hit:** `reused` is a new purchase and `replay` is a repeat delivery of a purchase.
- **Miss:** The lookup found no reusable answer. A successful generation ends in `generated` or `direct`.
- **Skipped lookup (formerly BYPASS):** The request took the private path, for example a typed wish or a request requiring live search (`live_search`). In `observe_only` mode even eligible requests skip purchases. Neither case is a miss. Browser-only eligibility checks send no telemetry request.
- `joined` means waiting. Count final outcomes, not intermediate events. Compare version IDs and receipt charges across fresh runs, not just matching pictures. A provider HTTP 200 does not establish delivery.

**Missing receipt:** Check `direct` reasons `not_shareable`, `cache_write_failed` and `cache_finish_unconfirmed` before assuming a refund is due. On the verified branch, use the [read-only reports](../scripts/ai-cache-maintenance.mjs) with `SCOPE` set to the 64-character lowercase hex `quest_scope`:

```sh
node scripts/ai-cache-maintenance.mjs counts --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs stuck --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs reconcile --scope "$SCOPE"
node scripts/ai-cache-maintenance.mjs orphans
```

Separate `private_generations` and `restored_generations` from `unpublished_settlements`, which may include in-flight work. `orphans` is bucket-wide and deletes nothing. **A missing or corrupt image on a published version is not a miss.** Follow the [repair procedure](deployment-and-environments.md#shared-ai-cache) only for a confirmed absent key with an exact backup. Never overwrite a corrupt object or regenerate at the buyer’s expense.

## Change and release checklist

1. For a new operation, update browser eligibility, server policy, coordinator and Cloud allowlists. Define parent authorization, recipe, validation, pricing and seat behavior. Test typed lookalikes, stale references, concurrent buyers, lost replies, storage failure and replay. Keep prompts, private content and credentials out of telemetry.
2. Run the focused tests below with `FF_TEST_POSTGRES_URL` pointing **only to a disposable test database**. Confirm Postgres tests ran, not just that the command exited successfully. Then run `npm run test`.

```sh
FF_SKIP_GAME_ENV_FILE=1 FF_SKIP_PORTAL_ENV_FILE=1 node --test \
  js/server/ai-cache-*.test.js js/ai-deal-*.test.js js/usage-metrics.test.js \
  js/board/pathway-workshop.test.js js/board/wish-first-apply.test.js \
  portal/functions/ai-cache-*.test.js scripts/ai-cache-maintenance.test.mjs
```

3. Apply [024 pricing](../js/server/db/024_ai_cache_pricing.sql), [025 cache](../js/server/db/025_shared_ai_cache.sql) and [026 private delivery](../js/server/db/026_ai_cache_private_delivery.sql) in order. Provision the private bucket. Deploy Cloud API before the game and its versioned browser modules.
4. Match `FF_AI_CACHE_OPERATIONS` and the server-only `FF_AI_CACHE_SECRET` on both services. `FF_AI_CACHE_MODE=observe` measures eligibility, `read` allows paid reuse and replay, and `fill` also generates. Roll back to `off` to stop purchases, not `read`. Preserve receipts, objects and settlement evidence.
