# Future Forge shared AI content cache — detailed design and implementation plan

> **For Hermes:** Use the subagent-driven-development skill to implement this plan task-by-task after approval. This document does not authorize implementation, spending, migration or deployment.

**Goal:** Generate each requested set of game-supplied ideas and its illustrations once, then reuse them for the same situation across players, sessions and game servers without sharing anything a player authored.

**Pricing decision:** The player who triggers generation pays the normal credit charge. Record that charge with the result. Every new use served from that cache entry costs exactly half the original charge. The player saves half; Warmer Sun retains the half billed without repeating inference. Background storage housekeeping is deferred.

**Architecture:** Future Forge turns a game action into a precisely defined content request. Warmer Sun Cloud looks up or claims a single numbered result in Neon Postgres and stores its illustrations in private Neon Object Storage. Only the game server calls the existing AI providers, and only on a permitted miss.

**Tech stack:** Browser JavaScript, Node ESM, existing game HTTP and Friends WebSocket handlers, Warmer Sun Cloud `cloudapi` Neon Function, `pg`, the existing S3-compatible storage dependencies, `node:test`.

**Baseline:** `main`, `7bc6fa8d3893c4eef27016cbba915342b4e32023`. Paths and line numbers below refer to this revision. New names and example payloads describe proposed contracts, not deployed APIs.

---

## 1. The player experience is the specification

Alice opens a Quest alone, selects Drones and asks for ideas. She gets three illustrated cards and pays the normal charge for generating them. Bob opens the same Quest alone, makes the same selection and asks for ideas. **Bob gets those same three cards and pictures for half the original credits.** Warmer Sun avoids the second inference. If Carol repeats the operation, she pays the same as Bob, not half of Bob's charge.

Alice presses **More**. She should get a different set. Bob has not pressed More, so his screen does not change. When he does, he gets Alice's second set. If Alice starts a new game, the first set is again the correct answer. No account-wide novelty history is needed.

In a Friends game or on a shared device, two competitors making the same selection should get different sets. Assign each player a stable position for that game. Reuse those positions in unrelated games.

| Game and actor | Logical position | Initial request | First More | Second More |
|---|---|---|---|---|
| Alice playing solo | `user1` | A | B | C |
| Bob playing solo | `user1` | A | B | C |
| Friends room North, first seat | `user1` | A | B | C |
| Friends room North, second seat | `user2` | D | E | F |
| Friends room South, second seat | `user2` | D | E | F |
| Hotseat, third seat | `user3` | G | H | I |

Letters identify sets, not AI calls. Every cell starts empty. If the only requests are Alice's first set and the third seat's first set, only A and G exist. Do not create D just to reach G. If the third seat arrives first, G is allowed to be the first set created.

`solo-room/user1` is a useful description of the solo actor. Store only the **position** in the shared key, not the literal room name. This lets the first position in a multiplayer game reuse the solo result when all other inputs agree. Do not create a dummy room in the multiplayer engine. Do not use an account ID, room code, room token, device, host privilege or current turn index in the shared key.

### What changes on screen

- Keep the existing buttons, card count, illustrations, order, rules and gameplay action costs. The discount applies to AI credits, not Moves or action points. Show the verified charge in usage history as “Generated” or “Reused · 50% off”. Do not add a cache selector or promise a discount before lookup.
- On a hit, display the cards without an artificial generation delay. On a cold request or a concurrent fill, use the existing loading treatment. Do not claim the AI is thinking on a hit. Keep the previous cards visible during More until the next set succeeds.
- A double-click, remount, retry, return from another panel or reconnect is not More. A deliberate additional deal is More even if that button is still labelled “Generate”.
- A player who writes or modifies a wish, clue, brief or invention gets the existing personalized interaction. Do not replace it with a near match. Selecting an unchanged suggestion is **not** authorship.
- Never reduce cost by illustrating only the card the player chooses. Every suggested card that receives art today must still receive art. A failed image can be retried without replacing the text or the other images.
- Existing mode restrictions stand. In particular, Wish First is currently solo-only (`js/game.js:1189`); this project does not enable superhero play in rooms. The multiplayer rule applies to the experiences available there.

### Non-goals

No pre-generation jobs, randomized variants, target pool sizes, per-account seen lists, similarity search, AI provider change, new subscription product, caching of player creations, or changes to scoring. This is a result cache, not provider-side prompt caching. No new service besides the existing game server and Cloud API is required.

## 2. What the game actually does today

| Path at baseline | Observed behaviour | Design consequence |
|---|---|---|
| `js/game.js:10266`, `js/wish-first-ui.js:138,419`, `js/game.js:1243` | Three wishes are prefetched during the briefing. The browser caches them by mission ID. A chip and a typed wish both become a string. | Preserve the chip's identity separately. Re-key the browser cache. The match branch is lazy, not part of prefetch. |
| `js/server/wish-first.mjs:451–528` | Wish prompts consume mission details and crises. Matching also needs the exact wish and tech catalogue, and asks for three or four cards. | Rebuild all these inputs from trusted sources for shared calls. Never match by title alone. |
| `js/board/pathway-workshop.js:6065,6180,6674` | Discover, Define and Develop all call `workbench-lens`. Develop can follow a selected brief, use case or remix seed. | Distinguish the method, lens, selected inputs and their origins. A single key for the endpoint would be wrong. |
| `js/board/pathway-workshop.js:6762–6786,6575`, `js/game.js:2690` | Draft IDs are timestamped. Each new draft is assessed, then art is requested. The host reconstructs the art request from selected fields. | Keep UI IDs local. Carry a stable item reference through the host, not just the renderer. Count assessment calls separately. |
| `js/board/pathway-workshop.js:3608`, `js/game.js:11947`, `js/idea-cards.js:393` | Idea Sparks has a Workbench caller and a separate deck caller with local caches and refresh logic. | Cover both. Share only if their effective contracts match. Do not count a deck repaint as a new request. |
| `js/briefing-ui.js:952,1044`, `js/game.js:10071` | Authored art wins. Some beats request generated stills and prefetch the next one. Missing summaries may trigger inference. | Authored content always wins. Only cache the missing, generated pieces. No extra prefetch. |
| `server.mjs:1944,2485–2591,3185` | Idea images use an 80-entry process map keyed largely by a client ID. Requests carry raw prompts. A quota reservation precedes the cache check. | Neither the ID nor a cache hit proves provenance. Split shared and private paths before this map and before provider reservation. |
| `server.mjs:533,3403–3512,3625–3688` | HTTP and room AI have different authority and quota paths. `js/game.js:2680` also sends Workbench actions over HTTP; not every multiplayer action uses the room AI handler. | Use one shared coordinator from both transports. Explicitly bind room HTTP calls to the actor. Do not assume WebSocket coverage is sufficient. |
| `js/board/pathway-workshop.js:481–545`, `js/game.js:5151`, `js/server/run-state.mjs:362,436`, `js/board/board-state.js:611` | Local Workbench storage is mission-keyed. Cloud saves sanitize fields. Room wire drops private Workbench state and inline art. | Scope private state by run and seat. Add allowlisted references to saves; never broadcast private cursors or credentials. |

### Blocking correctness issue before any shared write

An offline probe through `authoritativeQuestContext`, `buildWishMatchPrompt`, `leanCoInventContext` and `buildFastPayload` produced `distinctWishesSamePrompt: true`, `methodAfterLean: 'define'`, `methodAfterPackage: 'seed'`. This is a local reproduction of the package projection, not a claim about a live deployment.

`js/server/quest-world-context.mjs:34–44,131–143` rebuilds context using a restricted list. It loses `wish` and method-specific Workbench inputs. `js/server/quest-request-authority.mjs:174–182` restores other fields, not these. `js/server/fast-eval.mjs:821` defaults the missing method to `seed`. `js/server/wish-first.mjs:506` defaults the missing wish to empty. A cache would preserve a wrong answer.

Fix this as a separate, testable prerequisite:

1. Define a mode-specific input projection before package resolution loses intent. Validate the raw operation and origin **before** defaulting or clipping. Preserve bounded original player input on the **private** path. Do not globally spread client fields over the resolved world.
2. Derive mission, job/summary, stakeholder, theme, authored rules, place, crisis IDs/roles/descriptions and relevant bank data from the resolved record. Match `seedCrisisBoard` in `js/board/board-state.js:250`, including explicit empty roles. For shared requests derive tech definitions from the installed catalogue, not `availableTechs` sent by the browser.
3. Preserve method, ordered lenses, technology selection, problem-first/unbound behaviour, selected use cases, discovery notes, framing, seed and challenger fields where applicable. Compare what the UI selected, what `js/lean-coinvent-context.js:208–283` carries, what the portal returns, what `js/server/fast-eval.mjs:784–870` sends and what the sanitizer uses. In particular, selected use cases must actually reach the model if the UI promises them. Do not silently key a feature that the prompt ignores.
4. Test bound and unbound requests on both portal implementations, plus private typed wishes and edits. Never infer “no player input” from a missing field **after** filtering. Gate caching on passing these tests.

## 3. Eligibility: can the server reproduce the request without the player?

Approve **specific operations**, not entire routes. Construct a new shared request from the authorized Quest, installed game content, enumerated selections and previously validated shared items. Use that same object to derive the key and build the provider request. If the server cannot reconstruct a material input, do not share it. Do not hash personal text and call it anonymous.

| Operation | Shared inputs in addition to Quest and recipe | Position and sequence | Exclude or defer |
|---|---|---|---|
| `fill-quest-summary` | Authored scene, theme, spotlight and summary rules | Neither | Authored summary already exists; generated/imported mission. |
| Briefing still | Stable beat identity, authored scene prompt, place, style, reference assets | Neither | Authored URL exists, no image prompt, personalized frame. |
| `wish-sparks` | Authored initial situation, stakeholder and crises | `user1`, page 1 | No additional deals unless the UX introduces More. |
| `wish-match` | Verified selected wish item, matching catalogue and crisis IDs | `user1`, page 1 per wish | Typed, pasted, edited or unverifiable wish. Matching the text by coincidence is insufficient. |
| `idea-sparks` | Focus tech and initial game context; later, verified selected use cases | Seat and page | Live search, custom guidance, modified conditions. |
| `workbench-lens/discover` | Authored starting conditions and initial scarcity | Seat and page | Custom field notes used as context or exclusions. |
| `workbench-lens/define` | Ordered authored clue IDs or shared clue items, verified scarcity | Seat and page | Player clues, custom brief, changed constraints. |
| `workbench-lens/seed` | Problem-first or tech-first, ordered techs, optional verified brief, scarcity, selected use cases | Seat and page | Custom text, player inventions or unsupported live board dependencies. |
| `workbench-lens/sit` and `/scamper` | Verified unchanged seed item, exact ordered lenses, verified brief and selections | Seat and page | Custom remix, live Challenger question, edited source, unsupported lens count. |
| Card art | Canonical item content, image kind, complete rendering recipe and visual references | Inherited through the item; no additional seat/page dimension | Raw browser prompt, title or arbitrary `artId` without a verified parent. |

**First release:** only the authored initial world for generation that depends on world state. Require the relevant year, pressure, rule set and grounding to equal the reconstructed start and no additional revealed Considerations for these operations. A player can still retrieve the unchanged art of an already issued card after advancing. Do not recompute its original art from today's world. A later extension can support other verified snapshots keyed by the actual effective world, including the personal Quest year and revealed Consideration IDs and versions. Don't reject normal private gameplay just because a state isn't shareable.

**Do not share in this project:** chat, voice, live web/X results, tutorial fixtures, generated scenarios, Library imports, arbitrary loose missions, personal plans, user-supplied prompts, assessments, Arguments, judgments, pathway scores, player-dependent Future Vision or existing read-aloud audio. Preserve Jev/free-mode boundaries. Consider a separate future review for exact initial assessment reuse only after measuring residual calls; do not turn a cached card into a settled verdict.

### Content provenance and edits

- Authoritative roots are (a) an official package resolved with current access, exact `packageId`, `revision` and `questId`, or (b) a curated built-in identified by permanent `seedId` and a server-derived material content digest. `js/data.js:1346` provides `curatedSeedById`. Use the same deterministic mission construction as the game. A matching title, `source`, client `trust` value or seed ID alone is not proof. If a built-in varies, explicitly resolve the authored variant or bypass it. Never fall back from denied package access to a built-in with the same ID.
- A suggested item receives an opaque, immutable `itemRef` issued by the Cloud API. Preserve it separately from button indexes, draft IDs and input text. Store the parent set, slot and digest of the published content. Check expected operation, Quest revision, permissible parent type, slot, scope and active status on use. Never accept an arbitrary client-specified parent graph.
- Track origins in the UI: `authored`, `shared`, `player`, `localFallback`, `unknown`. On typing, paste, voice contribution, manually editing a card, changing its mechanism or applying a personal revision, detach the affected reference and downstream provenance. Undoing text to the same string does not restore eligibility; explicitly selecting the original suggestion does. Unrelated player activity should not invalidate game-only content.
- On the server, a shared selection means **load the referenced item**, never “trust this text because it has a reference”. Reject mixed reference and free-text requests on the shared contract. Legacy/private requests go through their existing provider path. Do not let forged flags, omitted fields, raw `avoidTitles`, saved IDs or client image URLs introduce material into a shared fill. The shared provider input must not inherit messages, player labels, history, profile data or a whole board.
- Do not send private results into the present global image map. On the private path, bypass cross-user reuse and in-flight joins. If retaining local reuse, scope it to the verified owner/run and full effective image inputs; otherwise bypass the map entirely. Old map entries must never populate Neon.

## 4. Identity and progression

There are three distinct identities. Confusing them causes most of the failure cases.

| Identity | Includes | Never used for |
|---|---|---|
| Shared content family | Key format, canonical Quest source and revision, operation, recipe/schema, output language, relevant world and selections, immutable parent identities | Access control or progression for an individual game. |
| Shared slot | Family plus position and positive deal number, or a single common slot for noncompetitive content | Deciding who is allowed to play. |
| Private progress | Local or cloud run, authenticated actor or local seat, family, last accepted page and reference, pending action | Shared lookup, AI prompt or cross-player telemetry. |

### Key recipe

Use a versioned, unambiguous serialization of validated JSON followed by SHA-256. Restrict input to declared records, arrays, strings, booleans, null and safe integers; represent any required decimal as a normalized explicit string. Sort object properties recursively, preserve array order by default, sort only declared mathematical sets. Reject unknown fields, duplicates in selections, `undefined`, non-finite values, unbounded depth or oversized inputs. Do not use delimiter concatenation, prefixes of display text or truncated hashes. Keep the complete digest. Hash full validated inputs, not whatever happens to survive a display cap.

Example **design fixture**, not a real catalogue identity:

```json
{
  "format": 1,
  "quest": {"source":"builtin","seedId":"fixture-roads","contentDigest":"fixture-revision"},
  "operation": "workbench-lens/seed",
  "recipe": {"text":1,"result":1},
  "language": "en",
  "world": {"year":2026,"initialWorldDigest":"fixture-world"},
  "selection": {"flow":"tech-first","techIds":["drones"],"lenses":["seed"],"briefRef":null,"useCases":[]}
}
```

Compute `family = SHA256(canonical(descriptor))`. A competitive request uses `slot = SHA256(canonical([1, family, position, page]))`. Reserve `(0,1)` for common content only. An illustration uses a separate descriptor containing Quest scope, immutable item or beat identity, effective scene digest, kind, style, ordered hero domains, reference file digests, image recipe, generation/edit mode and output format/size. Changing the visual recipe must not invalidate the text. Do not include superhero mode in a text key unless it changes the text contract.

`recipe` is a compatibility decision: bump it when prompts, grounding projection, allowed catalogues, output interpretation or visual references change materially. Record actual model and settings with the winning fill for audit. A compatible provider upgrade need not flush unrelated content. Require explicit compatibility review for model changes. Do not key by build timestamp, current date, run ID, action ID, raw request size or provider response ID.

For More, rebuild the exclusion list from already published content, not the player's titles. This is a **fill-time constraint**, not an extra identity dimension: a previously published page stays addressable when another seat subsequently requests a page. Record the effective input digest and winning recipe for diagnostics without storing raw prompts.

### Seat binding

- Solo uses position 1. Capture an explicit run generation before the first await; do not switch identity when a delayed cloud run ID arrives.
- Friends freezes a one-based map from `room.mp.seatOrder` on successful Quest start (`js/rooms/room-manager.mjs:839`, `js/sim/mp-session.js:215`). Use the authenticated acting player, never the viewed seat. `setFirstPlayer` changes the active index, not the assignment. Never renumber on reconnect, host transfer, a disconnect or turn rotation. A replacement run gets a new private progress map. Do not make seat 2 fall back to 1 if mapping fails.
- For room WebSocket work use the existing bound `room`, `player` and `runGeneration` from `js/rooms/room-manager.mjs:1154–1184`. For private Workbench HTTP actions add a game-origin-only room binding through `js/multiplayer/client.js`, `js/multiplayer/room-bridge.js` and `js/game.js`. Resolve existing player credentials against `playerInRoom` and verify room, player, signed-in payer where required, current generation, Quest, and permission to act. Keep credentials out of URLs, snapshots, logs, cache descriptors and portal/model bodies. Never accept an arbitrary HTTP seat number. Keep private draft results off room broadcasts. Do not route private Workbench requests through a broadcast chat path just to obtain a seat.
- Hotseat uses the run's frozen `seatOrder` and the editing seat, not whichever panel is visible when a response arrives. Use `js/multiplayer/hotseat-bridge.js` request identity for stale completion guards. Hotseat state is browser-managed: treat its position as an untrusted, bounded selector, **not** verified identity. For hosted fills issue a short-lived game-server run binding over a validated seat count and allowed positions; require the signed-in owner and matching Quest on renewal. This limits arbitrary slot creation; it cannot prove who is holding the keyboard. Preserve local-only play without Cloud credentials.
- The position rule prevents the normal game from dealing the same set to competitors. It is not anti-cheat isolation: a player can also play the public solo game. No personal data is stored in any slot.

### Deal state machine

Store `{family, acceptedPage, setRef}` privately for each active run/actor/family. No global counter. The Cloud library does not allocate “the next unused page”. Its job is to return **the requested slot**, even if another game filled later pages long ago.

| Event | Target and transition |
|---|---|
| First explicit deal or existing initial prefetch | Page 1. Start one pending action for this context. |
| Reopen, redraw, reconnect, reselect same unchanged context | Restore accepted page; fetch the existing reference if necessary. Never automatically deal another set. |
| Explicit More, Refresh or another intentional deal | Target `acceptedPage + 1`. Include previous set reference, not a caller-controlled free choice of page. |
| Duplicate action while pending | Join the pending action or ignore the duplicate. Retrying the same prior reference addresses the same next page. |
| Valid set delivered and accepted by the same live owner | Apply cards once and advance the cursor together. Art completion and assessments do not advance it. |
| Timeout, rejection, fallback, cancelled delivery, stale view or failed render | Do not advance. Keep old cards. Retry the same slot. A valid fill may already exist. |
| Different technology, method, framing, Quest or other material input | Different family. On returning to an earlier family in this run, resume its existing cursor. |
| Fresh game | Reset private cursors only. Never delete shared sets. |

For page 1 require no predecessor. Otherwise resolve the predecessor server-side, verify its family, position and version, and derive the next number. Reject arbitrary jumps and overflow. Do not let the user request page one million or force cache bypass. Replays and concurrent tabs that present the same predecessor must converge on the same page. In a room, keep the actor's accepted cursor private to that seat, acknowledge after successful application and replay unacknowledged delivery on reconnect. Bind acknowledgements to action, run generation and slot, never only to an action ID. Do not advance on another player's behalf.

Persist solo cursors in the private save and local run state, not in the shared board or by mission ID alone. Use bounded compact references. Preserve the existing UTF-8 save limit; do not truncate the current cursor because older visible cards fell out of the 24-card tray. Where a save cannot fit, surface a save error, preserve the last valid save and never silently reset to page 1. A missing legacy cursor means no known shared progression; retain old cards as private. Existing Continue supports saved snapshots, not cross-device simultaneous editing. Treat parallel divergent saves under the existing conflict policy; do not promise synchronized cursors beyond the last accepted snapshot.

### Distinct contents, not merely different IDs

Different slot keys alone cannot force a stochastic model to return different answers. For competitive idea families maintain a uniqueness index on normalized item fingerprints across seats **and** pages. Use the full displayed wish for wishes, the question for Define, insight text for Discover, and the core proposed mechanism for inventions or powers. Normalize Unicode, whitespace and case; exclude provider IDs, formatting, title-only changes and artwork. Require distinct items within each set. Skip this index for common content and art.

Provide a bounded list of recent same-family exclusions to the model, prioritizing the preceding page and other seats' same page. Enforce all exact exclusions transactionally at publication, even when generation happened concurrently. On conflict roll back the entire candidate set, never publish a partial set or start its art. Return a retryable result; no automatic paid retry loop. Track collision rates. This prevents exact normalized repeats, not paraphrases or similar concepts. Do not promise semantic uniqueness or add another inference call to judge it.

## 5. Components and request flow

```text
Browser: actor + operation + selections + intent + previous reference
    │  existing game-origin HTTP / authenticated room transport
    ▼
Future Forge server
    ├─ Existing access, rate, mode, run and Quest checks
    ├─ Reconstruct approved content or retain private behaviour
    ├─ Shared coordinator ─── internal HTTPS ──► Warmer Sun Cloud API
    │                                          ├─ Postgres: slots, items, leases
    │                                          └─ Private ai-cache: image bytes
    └─ Claim owner only: normal player hold + admission + existing AI provider
                        └─ validate → publish → deliver
```

Keep `DATABASE_URL` and S3 credentials on the portal side, provider secrets on the game server. Reuse the `cloudapi` Function's attached pool (`portal/functions/cloud-api.mjs:118–151`) and the same store module in the legacy portal. No Redis, background generation queue or second inference host. Use a dedicated private `ai-cache` bucket, separate from `assets` and `quests`. The existing production declaration is `neon.portal.ts:22–35`; coordinate the development and staging declarations, too. No public bucket or anonymous listing.

### Browser contract

Extend existing game requests with an optional versioned `contentRequest` envelope, distinct from `messages` and model `context`. Example for a player tapping an offered wish:

```json
{
  "mode":"wish-match",
  "contentRequest":{
    "v":1,
    "intent":"open",
    "selection":{"wishItemRef":"<opaque item reference>"},
    "previousSetRef":null
  }
}
```

The ordinary authority envelope still supplies Quest/run bindings, engine, and authentication. The example omits those for clarity. A shared chip sends its reference rather than user text. A typed wish follows the private route with no shared envelope. Allow `open`, `more` and `resume` only where defined; `resume` requires the current reference. Keep transient action correlation and room credentials outside the model body and quota estimate.

Keep current `wishes[]`, `cards[]`, `ideas[]` or summary output shapes. Return a separate `content` field with `{v, family, setRef, page, items:[{slot,itemRef,assetRef?}]}`. Map by validated slot, not by fuzzy title. Preserve references across both client and server sanitization; reject count/order mismatches. Never replay provider metadata, player context, usage tokens, raw prompts, traces, or settlement fields. `content` is absent for private and local fallback results. Strip the envelope before legacy provider dispatch.

Send shared art requests to the existing `/api/idea-image` with the authorized root and `itemRef` or authored beat ID, rendering kind and enumerated style. Do not accept a raw prompt on that path. Compute the final effective prompt and hero references on the game server. A failed shared lookup must not fall through to a second raw image request. Preserve the existing image response shape for old renderers.

### Cloud protocol (new, internal only)

Exact `POST /api/internal/ai-cache/v1/<action>` routes. No `startsWith` fallback to a generic inference route. No browser CORS. Authenticate before reading a large body or accessing the store. Use a dedicated server-to-server credential restricted to trusted hosted game deployments; do not reuse any secret available to game clients. Keep portal-side current user/Quest entitlement verification distinct from service authentication. Reuse the verified bearer or scoped server grant, not a claimed user ID. Fail closed if a required grant is absent. Never distribute cache-write credentials with a self-host install.

| Action | Input and response |
|---|---|
| `resolve` | Resolve a root-bound set/item for internal reconstruction. A resume must prove the existing private receipt before returning content to the client. No listings, arbitrary keys or cross-Quest parents. |
| `claim` | Validated family descriptor, operation, position and predecessor/current reference. Return `ready` with version and price metadata only, `owner` with slot, attempt and lease, `pending` with opaque poll handle and retry delay, or `unavailable` with reason and retry policy. A read-only mode must not create a lease. |
| `status` | Read authorized slot status only. No deliverable content, provider call, reservation, debit or hit-count inflation per poll. |
| `acquire` | Authorize one logical use of an exact ready version. Verify payer and private run/seat binding, then atomically charge half or replay an existing receipt (§7). Return only this actor's authorized projection or delivery authorization. No caller-supplied price. |
| `renew` | Extend only the matching unexpired attempt within a hard deadline. A stale lease cannot be revived. |
| `publish` | Publish a validated set or verified asset only against its confirmed full-price settlement and matching attempt. Persist the original cost and producer receipt with the ready pointer. Idempotent for the same attempt and content digest; conflict for different bytes or a different winner. |
| `fail` | Conditional release or cooldown for the matching attempt. Known pre-dispatch failure is distinct from uncertain provider completion. |
| `asset-write` / `asset-read` | Authorize a short-lived PUT or GET for one server-chosen immutable object key. Game server handles the signed URL privately. Do not store or log it. |

Use `400` for malformed input, `401/403` for missing/denied authority, `409` for stale references or lease conflicts, `429` for limits and `503` for unavailable infrastructure. Return explicit safe reason codes, not SQL, storage or provider messages. Respect existing billing denial UX. Never interpret denial, timeout, unreadable content or an unknown response as a clean miss. Bound JSON bodies, serialized results, array counts, text and decoded image sizes; use strict schemas per operation. Proposed starting bounds: 32 KiB control messages, 128 KiB set publication, 5 MiB per compressed still. Verify against real fixtures and adjust before enabling a lane. Keep provider response guards independently.

### Cold, warm and simultaneous requests

1. Check the player, mode, feature, Quest membership and revision, run ownership where applicable, rate limits and game permissions. Use the existing access checks on **every** shared read, including status, parent resolution and asset rehydration. Revalidate before delivery if ownership changes or a wait is long.
2. Bind the current actor and operation. Rebuild the authorized family. Never let a different user's request inherit the producer's access decision. For a legitimate private operation, use the ordinary personal path; for an invalid shared request, deny it rather than charging for an unintended fallback.
3. On `ready`, validate the stored result, root and availability. Use `acquire` before releasing the result. A new consumer pays half; replay of an already purchased use costs nothing extra. No provider request, AI admission slot or full-price hold. Retrieve each applicable image under the same rules.
4. On `pending`, join the shared production work only, never another player's billing or delivery promise. Otherwise poll Cloud status with jitter and bounded backoff, e.g. 250 ms rising to 2 s. Waiting costs nothing. After readiness each distinct active consumer goes through step 3. A cancelled waiter detaches without charge. Use one end-to-end deadline inside the applicable UI deadline, not a new full timeout per retry. On expiry offer retry for the same slot.
5. On `owner`, reserve the requesting player's normal full-price hold and obtain provider admission. Recheck payer, ownership and cancellation immediately before dispatch. Record the attempt as dispatched and call the existing model once. For shared images bypass the old process map. Validate the raw result and sanitized public result; distinguish real success from fallback. Settle actual provider work under existing rules even if publication fails. Only confirmed normal settlement permits a priced publication (§7). Deliver to the producer under the full-price receipt, never via a second debit.
6. If the owner disconnects before dispatch, release known unused holds and the lease. After dispatch, finish a bounded safe fill and account for it even if the original browser is gone. Never mutate a replaced run. A lost publish response triggers an exact status read or idempotent re-publication, not another inference.
7. A valid text set is ready independently of its art. Start only the images requested by the existing UI. Track each image as a distinct slot. If one fails, keep the set and successful images; retry only the missing image. Do not allow asset failures to regenerate a set.

## 6. Persistence and concurrency

Use the next available migration under `js/server/db/` (at baseline, `024_shared_ai_cache.sql`). `js/server/db.mjs:123` discovers migration files. Confirm the Function deployment's migration procedure separately; do not run schema changes per request. Use the existing `pg` pool and parameterized queries. Keep request progress separate from reusable content.

### Proposed relational model

| Relation | Essential fields and constraints |
|---|---|
| `ai_cache_slots` | `slot_key` primary key; `family_key`, `quest_scope`, `operation`, `recipe_version`, `position`, `page`, `kind` (`set` or `image`), `state`, `current_version_id`, `attempt_id`, `lease_until`, `retry_after`, `created_at`, `updated_at`. Unique `(family_key,position,page)`. Nonnegative position, positive page, common position only on page 1. Derive image family from the separate art descriptor. |
| `ai_cache_versions` | Immutable UUID `version_id` (public set or asset reference), `slot_key`, unique `attempt_id`, `result_schema`, validated `result_json` **or** `object_key`, `content_digest`, `mime`, `byte_count`, `provider_model`, `input_digest`, `created_at`, `retired_at`, `blocked_at`. Only one payload kind per version. Unique non-null object key. Check current version belongs to the same slot. |
| `ai_cache_items` | UUID `item_ref` primary key, `version_id`, `ordinal`, `item_digest`. Unique `(version_id,ordinal)`. Store item content once in the immutable set JSON. References never change meaning when a slot is refilled. |
| `ai_cache_dependencies` | `(child_version_id,parent_version_id)` primary key plus reverse index. Records shared input lineage, including images. Permit only validated operation transitions and bounded acyclic ancestry. Authored roots are represented by `quest_scope`. |
| `ai_cache_exclusions` | `(family_key, normalized_item_digest)` primary key, winning `version_id`. Insert all fingerprints in stable order in the publication transaction. Only competitive sets use this index. |
| `ai_cache_attempts` | UUID `attempt_id`, slot, status, opaque accounting reference, dispatch/deadline timestamps, terminal reason, known usage or unknown marker. No raw prompts, principal IDs or secrets. One decision per attempt. Billing details stay in the private ledger. |
| `ai_cache_versions` pricing columns | Immutable `original_charge_points BIGINT NOT NULL CHECK (original_charge_points >= 0)` and `pricing_version`. Bind to the winning attempt's confirmed debit. Never overwrite with a reuse price or infer from a token estimate. |
| `ai_cache_receipts` (private billing schema, not shared content) | Verified payer, server-bound run and actor, slot, version, unique logical-use key, charge type (`generation` or `reuse`), `charged_half_points`, opaque settlement/attempt reference and timestamp. Uniqueness on payer + run + actor + logical slot; also enforce one generation receipt per winning attempt. Restrict access and honor account deletion. Do not attach player identity to the shared version. |

Index active leases and retry times for recovery, scope/operation/recipe for invalidation, and versions by slot. Prefer aggregate counters to rewriting a hot slot on every read. Record statistics without private prompts or account identifiers. Use a separate private run snapshot for progression. Neither an access token nor a signed object URL belongs in any of these rows.

### Claim algorithm

Use one short transaction on one checked-out `pg` client. The following is the required ordering; do not hold a transaction open during AI, storage, browser or HTTP work.

```text
BEGIN
  Insert empty slot with its full tuple ON CONFLICT DO NOTHING.
  SELECT the slot FOR UPDATE; verify its descriptor and scope match.
  If blocked: deny. If valid ready: return reference.
  If generating and lease is current: return pending.
  If cooling down or dispatch outcome is unresolved: return retry status.
  If eligible to fill: allocate new attempt UUID, record lease using database time,
    update the slot and insert the attempt together.
COMMIT before returning the decision.
```

On publish, lock the slot, verify `state = generating`, exact attempt, unexpired lease, allowed recipe and live parents. Insert version, items, dependencies and exclusions; switch the ready pointer and clear the lease in the same transaction. Handle uniqueness conflicts by rolling the transaction back, then conditionally recording cooldown for the losing attempt. Retiring a parent and publishing a child must serialize: lock parents in a deterministic order and recheck. Readers must reject blocked ancestors even during invalidation. Never let a stale worker clear, publish over or renew a successor's lease.

Use database time for all lease decisions. Start with a 60-second lease renewed every 15 seconds, subject to a configured hard deadline based on the actual provider limit per operation. A claim lost before dispatch may be reclaimed after expiry. If dispatch may have happened, wait through a separate uncertainty window and reconcile the attempt before permitting another charge. After a process crash, an operator may have to release an unresolved attempt. A lease guarantees **one published winner**, not exactly-once billing across an external provider crash. Disable hidden paid retries for these calls or meter them explicitly. Never automatically run a second provider after an ambiguous error.

### Image write and read

1. Generate and normalize the image in the existing game image pipeline. Validate decoded bytes, allowed format, dimensions and size. Do not store AI-returned URLs, redirects, SVG, arbitrary files or Base64 in Postgres.
2. Obtain a private upload destination for `v1/<slot digest>/<attempt UUID>/<content digest>.<ext>` in `ai-cache`. Use the configured branch endpoint and path-style S3 client. PUT only that object from the game server. A new attempt never overwrites another's object.
3. Before publication, the Cloud API verifies the uploaded bytes, type, digest and length, using a bounded read where necessary. Record stale uploads as orphans for later housekeeping; they are neither valid hits nor billable reuses.
4. On read, authorize the immutable reference, issue a short-lived private read to the game server, verify bytes, and adapt them to the existing **transient** image representation. This avoids changing consumers that require `data:image` for comic export. Keep only stable asset references in saves and room wire. The initial design trades bandwidth for compatibility; measure it before adding a direct browser delivery path.
5. Expired delivery credentials require fresh authorization, not regeneration. A confirmed missing/corrupt object invalidates only that image and allows one coordinated repair. A transient storage failure is not evidence of deletion. No automatic repair from a modified draft or browser prompt.

### Versioning and removal

No calendar expiry for valid ideas or art. A recipe or Quest revision change directs new requests to a different family. Keep old authorized versions addressable for Continue. Distinguish normal retirement (not selected for new games) from a safety block (not served even on resume). For retired content define resume as read-only: if the old recipe is no longer supported, preserve existing cards and explicitly start a new series on the next new deal. A blocked card or asset shows an unavailable state, never another Quest's replacement. Do not allow descendants to expose a blocked parent.

**Long-term storage housekeeping is deferred.** Do not schedule eviction, garbage collection or age-based deletion in this release. Record byte sizes, creation, last use and orphan status so a future background job can safely identify candidates. It must protect saved games, dependencies, live attempts and billing records and support a dry run. Lease recovery, billing reconciliation, account deletion obligations and immediate safety blocks remain launch requirements; none depends on a future cleanup job.

## 7. Billing: split the savings equally

**The first player pays the normal price. Each subsequent use costs 50% of that recorded price.** Cache the original settled cost in credits alongside each result. A reuse neither invokes the provider nor changes that cost. Warmer Sun keeps the half billed implicitly: no transfer to a Warmer Sun wallet, second fee, rebate to the original player or new funding pool. Credits collected are not the same as cash profit; storage and delivery still have costs.

### Worked example

Illustrative prices, not production rates. The text call generates the whole set; do not charge its price once per card. Each illustration is a separate result because it can be generated or reused independently.

| Artifact | Alice generates | Bob reuses | Carol reuses |
|---|---:|---:|---:|
| One set of three ideas | 7 | 3.5 | 3.5 |
| First picture | 20 | 10 | 10 |
| Second picture | 20 | 10 | 10 |
| Third picture | 20 | 10 | 10 |
| **Total credits** | **67** | **33.5** | **33.5** |

Bob saves 33.5 credits. Warmer Sun bills 33.5 without another generation. Carol gets the same price even if the provider's rates have changed. For a mixed request, sum the applicable charges: each reused component costs half its own original price and each newly generated component costs its normal price. Assessments and other uncached work keep their existing charges and must be shown separately. A changed recipe creating a genuinely new result establishes a new baseline, not a discount on the previous discount.

### What counts as one use

| Event | Charge to the player |
|---|---|
| Claim owner generates a new result | Existing full provider-backed charge once. Store the actual debit after settlement, not the reservation, provider dollar cost or current tariff. |
| Another player requests a ready result, or a waiting player receives the winner's result | Half the immutable original charge once per distinct use. A follower does not pay for polling. |
| Same player starts another game and requests the same slot, or explicitly deals a different cached page | Half the original charge of the requested slot. Price follows the operation, not account history. |
| Duplicate click, transport retry, repaint, Continue, room resync, observer viewing an already dealt card, comic export or expiring image URL | No new purchase. Verify access and the existing acquisition for that game. Never charge a spectator or re-bill the actor. |
| Lookups, dependency resolution, waiting, abandoned hit before acquisition, invalid or unavailable content | No cache debit. A dispatched provider call is handled by the existing provider settlement policy, never a fabricated hit. |
| Private generation, unrelated gameplay actions or other AI modalities | Unchanged. The discount is not a change to AP, room limits, subscriptions, Jev, personal inference or existing TTS behaviour. |

Use the existing user operation as the purchasing boundary. Prefetch may inspect availability without charging. Where an existing automatic action actually generates content, the initiating player's normal generation charge applies. For a cached result looked up speculatively, defer purchase until the game requests that content for use. Do not bill the same wish in both briefing prefetch and panel open. Never allow an old local map to bypass a new run's charge. Separate in-memory bytes from proof of acquisition.

### Full-price generation and publication

1. Capture the verified payer before dispatch, including the actual room actor, not the shared `user1` position. Bind a unique reservation to the attempt. Preserve the existing normal hold, model cap, provider accounting and settlement policy. A failure before dispatch releases unused quota. Uncertain consumption is not a free result.
2. The Function returns `actualMicro: charged` after settlement (`portal/functions/billing-routes.mjs:182–209`); these are integer points, not money. Propagate the confirmed amount through both billing implementations. `withCloudQuota` currently discards the settlement response (`js/server/cloud-quota-client.mjs:300–330`); preserve the trusted settlement evidence for the coordinator without leaking it to the client. Do not rely on `held_points`, stale-hold cleanup, estimated tokens, zero-coerced missing usage or client assertions.
3. In the settlement transaction write durable evidence linking the attempt, verified payer, reservation, operation, outcome and actual debit. The normal reservation rows are short-lived. On publication verify that evidence against the winning attempt, then atomically record the price, producer receipt and ready version. The receipt records the original debit; **it must not debit again**. If settlement is unresolved, do not serve or price the version. Reconcile or retry the same settlement and publication idempotently. A failed storage write cannot create a reuse charge or trigger an automatic second generation.
4. A verified zero price is distinct from an unknown price. Zero remains zero; unknown, malformed or unpriced entries are unavailable for paid reuse until reconciled. Never reconstruct a missing price from today's rates. A blocked or corrupt artifact is not a hit. Do not silently charge a previous buyer for repairing missing bytes.

### Half-price acquisition transaction

The portal owns pricing and the debit. Use a **single transaction** for an immediately available hit, not a fake token count and not a full provider hold followed by a refund. Verify the payload or fetch and verify image bytes on the trusted game server before charging; expose no playable result to the browser until authorized. Never wait on the network while holding a database lock.

1. Verify the current user's access, room grant where applicable and server-bound run/actor identity. Derive a private logical-use key from payer, run, actor and requested slot. A slot includes page or asset identity. A request UUID alone is insufficient. Bind the actual immutable version to the receipt; do not silently switch versions mid-retry. A client-supplied `resume`, `cached`, price or receipt field proves nothing.
2. Take the same payer advisory transaction lock as normal reservations and top-ups. Check the existing receipt first, including after balance exhaustion. Revalidate current content access and block status. A replay returns the authorized original delivery without a second debit. An expired delivery URL can be renewed. If a receipt exists but its version is missing, return a repair state, not a second sale.
3. For a new use, lock and revalidate the selected ready version and usage row under a consistent lock order. Derive the exact half-price amount from its stored original charge. Respect other outstanding holds. Require the normal account and mode eligibility but only the discounted available balance, not the full cold-generation hold. Preserve the existing top-up and `quota_spent` UX. If short, return no new content and create no debit. Never fall through to a more expensive generation.
4. Update spent credits and insert the unique private receipt in that same transaction. Commit before delivery. Roll back both on failure. If the response is lost after commit, return the existing delivery on retry. Do not put a second debit in the HTTP/room quota wrapper or trust the browser to acknowledge payment. A failed or denied follower cannot affect the producer's receipt or other followers.

### Exact halves on the existing integer ledger

`js/server/ai-quota.mjs:23–24` specifies integer points. Rounding each reuse up or down would violate the rule for odd prices. **Proposed representation:** keep existing whole-credit rates, budgets, holds and provider settlements unchanged. Add `spent_half SMALLINT NOT NULL DEFAULT 0 CHECK (spent_half IN (0,1))` on `ai_usage_period`. Store receipt amounts as integers in half-credit units. Use checked integer arithmetic, not floating-point money.

```text
availableHalf = 2 × (budget_points − spent_points − held_points) − spent_half
generationReceiptHalf = 2 × original_charge_points
reuseDebitHalf = original_charge_points
require availableHalf >= reuseDebitHalf for a new reuse
combined = spent_half + reuseDebitHalf
spent_points += combined div 2
spent_half = combined mod 2
```

For whole-point reservations only, use `floor(availableHalf / 2)`. Report exact balances and receipts including `.5` through both account APIs and the player UI. Update all reservation, settlement, stale-hold, eligibility, top-up and balance readers together. The existing additive top-up carries forward the unspent whole budget and resets whole spent points (`js/server/ai-quota.mjs:484–496`); preserve the half debit as well as outstanding holds. A new account starts with zero half debit. Require deployment compatibility across every ledger writer before enabling discounted billing. Disabling cache fills must never erase fractional balances or receipts.

### Controls

Proposed `FF_AI_CACHE_MODE=off|observe|read|fill` and per-operation allowlist. Default off. `observe` records potential reuse without a cache charge or extra inference. `read` permits priced acquisitions of ready entries and authorized receipt replays; a miss never silently buys a fill. `fill` also permits normal player-funded generation. The portal independently enforces these rules. Retain rate and concurrency limits, current Quest entitlement, and existing self-host behaviour. If billing is unavailable, do not give away an unpurchased result, retry inference or silently switch the payer.

## 8. Implementation work packages

All paths marked **new** are proposals. Work in order. For each numbered item: add the stated failing test first, run the focused command and verify the intended failure, implement only that contract, rerun to green, then exercise the listed caller. Keep migrations, deployment and live paid calls behind separate approval. No commits or pushes are implied.

### Phase A — Correct the inputs and establish a baseline

1. **Reproduce package field loss.** Extend `js/server/quest-request-authority.test.js`, `js/server/wish-first.test.js`, `js/server/fast-eval.test.js` and `portal/functions/public-routes.test.js`. Send two distinct wishes, Discover, Define and a seeded remix through the actual projection and composers. Assert exact selected wish, method, notes, techs and legal crisis IDs, not just success status. Include spoofed mission/grounding and missing required intent.
2. **Repair projection.** Modify `js/server/quest-world-context.mjs`, `js/server/quest-request-authority.mjs`, `js/lean-coinvent-context.js`, `js/server/fast-eval.mjs`, `js/server/wish-first.mjs` and both `resolve-context` handlers only as needed. Derive authored fields from the resolved release; preserve legitimate private inputs separately. Never widen all modes' player allowlist. Cover `portal/server.mjs:3570` and `portal/functions/public-routes.mjs:160`.
3. **Inventory actual dispatches.** Add a fake-provider counter in new `js/server/ai-cache-flow.test.js` around the integration boundary in `server.mjs`. Exercise Wish prefetch → chip → images, Workbench seed → assessment → art, both Idea Sparks callers, briefing and missing summary. Record separate text, assessment and image counts; identify actual UI buttons and any dormant path. Do not infer usage from HTTP polls.

Run: `node --test js/server/quest-request-authority.test.js js/server/wish-first.test.js js/server/fast-eval.test.js js/lean-coinvent-context.test.js portal/functions/public-routes.test.js js/server/ai-cache-flow.test.js`

**Exit:** Correct bound and unbound prompts, retained private input, no world spoofing, baseline counts from real call paths. No cache enabled.

### Phase B — Pure identity and private progression

4. **Define typed operations.** Create `js/server/ai-cache-policy.mjs` and `js/server/ai-cache-policy.test.js`. Implement operation allowlist, root resolution, deterministic initial-world reconstruction, parent verification and canonical key construction. Reuse `js/data.js`, `js/board/board-state.js`, `js/server/ai-search.mjs` and the existing prompt builders. Unit-test stable key ordering and every material field independently. Verify no request/session identifiers reach a descriptor.
5. **Implement the deal reducer.** Create `js/ai-deal-state.js` and `js/ai-deal-state.test.js`. Use pure transitions `open`, `beginMore`, `accept`, `fail`, `invalidateOwner`, `restore`. Store a pending owner and predecessor separately from accepted state. Register the root test in `package.json`; existing board/server/portal globs cover tests in those directories. Add syntax checks for new runtime modules once.
6. **Freeze positions.** Add pure position tests in `js/sim/mp-session.test.js` or a new `js/sim/ai-cache-position.test.js`; bind positions at game start in `js/sim/mp-session.js` and `js/rooms/room-manager.mjs`. Cover random first player, disconnected seats, hotseat switch away and back, actor versus view and reused action IDs. Never shift surviving positions.
7. **Add baseline-safe observation.** Extend `js/usage-metrics.mjs` and `js/usage-metrics.test.js` with an allowlist of operation, verdict, reason, elapsed time and content-free counters. Distinguish eligibility, private bypass, duplicate UI joins, first fills, true reuse and separate image/assessment work. No raw selection or personal text in logs.

Run: `node --test js/server/ai-cache-policy.test.js js/ai-deal-state.test.js js/sim/*.test.js js/rooms/*.test.js js/usage-metrics.test.js`

**Exit:** The table in §1 passes as executable fixtures. A seat-3 first request creates no lower-seat work. Observation cannot change a provider request or debit.

### Phase C — Build and prove the Cloud store

8. **Add the schema and transactional store.** Create `js/server/db/024_shared_ai_cache.sql`, `js/server/ai-cache-store.mjs`, `js/server/ai-cache-store.test.js` and `portal/functions/ai-cache-postgres.test.js`. Implement claim, read, renew, conditional publish, cooldown, stale recovery and block. Test idempotency, transaction rollback, concurrent fingerprint conflict, stale owners and invalidation. Follow `portal/functions/billing-postgres.test.js` for isolated schemas and independent connections. A mock-only pass is insufficient.
9. **Add internal endpoints.** Create `portal/functions/ai-cache-routes.mjs` and its `.test.js`. Register exact routes in `portal/functions/cloud-api.mjs` and a thin adapter in `portal/server.mjs`. Reuse the same store and verification logic. Test missing service identity, revoked access, wrong Quest, expired grants, invalid predecessors, read-only mode and bounded body handling. Confirm that browser CORS and portal inference remain disabled for these routes.
10. **Store images separately.** Create `js/server/ai-cache-assets.mjs` and its `.test.js`; use existing S3 dependencies, not the Quest package reader as a writable bucket. Update `neon.ts`, `neon.staging.ts`, `neon.portal.ts` and `portal/functions/deployment-config.test.js` for isolated private storage and required service config. Check live branch scope before any later provisioning. Do not publish or read production objects in tests.
11. **Add the game adapter.** Create `js/server/ai-cache-client.mjs` and its `.test.js`. Pin trusted portal origin, disable redirects, impose byte/time bounds, sanitize errors, reject malformed success responses. Verify lost response, retry of same publication and storage expiry. Status must never become a new claim.

Run: `node --test js/server/ai-cache-*.test.js portal/functions/ai-cache-*.test.js portal/functions/cloud-api.test.js portal/functions/deployment-config.test.js`

**Exit:** Run the Postgres test with `FF_TEST_POSTGRES_URL` supplied securely for an approved disposable database. Check it did **not skip**. Race two independent clients and prove one winning publication; exercise a separate private test bucket and confirm upload, read-back, missing-object handling and orphan identification without touching Quest storage.

### Phase D — Integrate full-price generation, half-price reuse and the execution coordinator

12. **Implement §7 in both billing paths.** Add the half-unit ledger migration, private settlement evidence and receipt uniqueness before enabling writes. Test normal generation and repeat acquisition in `portal/functions/billing-postgres.test.js` and `portal/functions/ai-cache-postgres.test.js`. Share the pricing/debit helper across `portal/functions/billing-routes.mjs` and `portal/server.mjs`. Update `js/server/ai-quota.mjs`, `js/server/db.mjs` and `js/server/cloud-quota-client.mjs` for exact available balances and durable settlement linkage. Exercise concurrent debits, stale holds, rate changes, unknown usage, top-ups and replay after reservation expiry. Verify `portal/functions/account-routes.mjs`, `portal/app.js` and game account displays show exact balances and distinguish the actual generation and reuse charges. Keep existing rates and gameplay rules unchanged.
13. **Add a single coordinator.** Create `js/server/ai-cache-coordinator.mjs` and its `.test.js`. Inject authority, store, admission, accounting and provider adapters. Exercise the state machine in §§5–7 with deferred promises and a controlled clock. Never mutate the authorized request after keying. Preserve the existing `authorizedQuestBodies` check; a freshly built request must pass the same trusted authorization boundary.
14. **Integrate HTTP and room paths.** Refactor the relevant parts of `server.mjs:533,3185,3403,3625` without altering chat streaming, voice, Jev or `withCloudQuota` defaults for other routes. Authenticate room-bound HTTP requests before provider dispatch; exercise `js/rooms/room-manager.test.js`, `js/rooms/room-package.test.js` and a loopback game HTTP test. Maintain gameplay AP/room limits and cancellation semantics separately from provider billing. Do not add a second rate or AP charge for polling.
15. **Lock down publication.** In `js/server/fast-eval.mjs:1107–1122`, `js/server/wish-first.mjs`, `js/idea-cards.js` and `server.mjs`, expose a server-only validation outcome before local fallback substitution. Check expected cardinality, allowed technology/lens/crisis IDs, required mechanism fields and safe text. Whitelist stored fields. `source: ai` alone is insufficient. Invalid output cannot trigger shared art.

Run: `node --test js/server/ai-cache-*.test.js js/server/unified-ai-routing.test.js js/rooms/*.test.js portal/functions/billing-*.test.js portal/functions/ai-cache-*.test.js`

**Exit:** In a fake-provider race the producer alone reserves and dispatches, pays the normal settled charge once and stores that price. Each distinct successful follower pays half once. Polling, failed acquisitions and replay add no charge. Verify actual ledger deltas, not just HTTP responses, in both portal paths.

### Phase E — First visible slice: Superheroes and briefing

16. **Split chip selection from typing.** Modify `js/wish-first-ui.js`, `js/game.js:1243–1304,10266` and `js/wish-first-ui.test.js`. Keep ordered references with wishes, restore the correct request on retry and scope browser prefetch by revision/context. Validate that text entered by the player, even if identical to a chip, is private. Clicking A must not compute matches or art for B or C.
17. **Publish and retrieve card art.** Update `server.mjs:2485`, `js/superpowers.js`, `js/server/wish-first.mjs`, `js/game.js:12017` and `js/board/wish-first-apply.test.js`. Rebuild each scene from the canonical card. Carry the reference on handover, not just `card.imageUrl`. Test every returned card, both render styles, missing hero assets, partial failure, and `js/superhero-comic.test.js` export compatibility.
18. **Handle common content.** Update `js/briefing-ui.js`, `js/brief-beats.js`, `js/quest-summary.js`, `js/game.js:10071` and the separate summary caller in `js/multiplayer/ui.js`. Prove authored media short-circuits, the next-beat prefetch joins a concurrent request, and all seats reuse one generated beat per style. Do not introduce new generation triggers.

Run: `node --test js/wish-first-ui.test.js js/superpowers.test.js js/superhero-comic.test.js js/board/wish-first-apply.test.js js/briefing-ui.test.js js/brief-beats.test.js js/quest-summary.test.js js/server/ai-cache-flow.test.js`

**Exit:** With empty browser caches and a restarted game process, a second solo player receives identical suggestions, matches and illustration bytes with zero provider calls for those operations. Both private wishes still reach their own correct prompts.

### Phase F — Workbench, Sparks and multiplayer

19. **Start with Quick Invent.** Modify `js/board/pathway-workshop.js:6674–6795`, `js/board/workbench-methods.js:1394`, `js/game.js:2680–2707` and `js/board/pathway-workshop.test.js`. Separate `itemRef` from timestamped UI IDs. Preserve result order and references through re-sanitization. Keep `assessWorkbenchDraft` live and independently measured. Exercise problem-first, technology-first, pending More and resumed editing.
20. **Wire both Idea Sparks paths.** Update `js/game.js:11947`, `js/board/pathway-workshop.js:3608`, `js/idea-cards.js` and `js/idea-cards.test.js`. Include the series/page in local in-flight and deck caches. Honor explicit Refresh, distinguish restore from a new deal, and bypass live search or custom guidance. Verify every image callback uses the immutable source item.
21. **Follow the Double Diamond.** Carry references through Discover, Define, selected brief and seed generation. Resolve authored selections using `extractDiscoveryClues` and `synthesizeHmwCandidates` from `js/board/workbench-methods.js` where deterministic. Inspect `resolveDiscoveryContext`, `resolveEffectiveRemixSeed` and `selectedUseCasesForTech`. Test edits to each field and prevent stale references from surviving changes.
22. **Add SIT and SCAMPER only for proven parents.** Preserve exact ordered lenses and seed dependency. `js/server/fast-eval.mjs:823` and `js/board/workbench-methods.js:1415` currently cap at four. Do not silently cache a truncated multi-letter request: bypass unsupported counts until all consumers support them. Distinguish a selected shared invention from a user-composed Pathway.
23. **Complete actor isolation.** Wire `js/multiplayer/client.js`, `js/multiplayer/room-bridge.js`, `js/multiplayer/hotseat-bridge.js`, `js/multiplayer/ui.js`, `js/game.js` and `js/rooms/room-manager.mjs`. Test two rooms, three seats, private Workbench over HTTP, existing WebSocket actions, reconnect, turn change, view-only inspection, cloned sessions, stale callbacks and a newly started Quest. Never expose private Workbench state to spectators.

Run: `node --test js/board/*.test.js js/idea-cards.test.js js/multiplayer/*.test.js js/rooms/*.test.js js/server/ai-cache-*.test.js`

**Exit:** Independent solo games and equal positions across rooms reuse each page. Different positions get distinct normalized sets. Additional assessment calls are measured separately. No identity falls back to another seat.

### Phase G — Persistence, operations and release

24. **Round-trip private progress.** Modify `js/board/pathway-workshop.js:481–545,714`, `js/game.js:5151`, `js/cloud/continue.js`, `js/server/run-state.mjs:188,362,436,604`, `js/server/run-package-binding.mjs` where necessary and `portal/functions/player-routes.test.js`. Namespace local Workbench records by run, owner and seat. Carry compact references for clues, proposals, wishes, cards, accepted series and selected art. Preserve legacy private drafts. Test ASCII and multibyte saves against the actual 400,000-byte cap.
25. **Keep references through board operations.** Extend `js/board/pathway-model.js:1027,1561,1702`, `js/board/workbench-methods.js`, `js/board/board-state.js:611` and the restoration art path in `js/board/pathway-workshop.js:2511`. Test place, disassemble, restore, edit, room wire and Continue. Strip transport URLs and private refs from public exports. Rehydrate authorized assets by reference; never regenerate solely because a data URL was stripped. Include these persistence gates **before** broadly enabling phases E or F.
26. **Add operational controls.** Provide an operator command under `scripts/ai-cache-maintenance.mjs` with a separate test. Include aggregate counts, scoped blocking, stuck-attempt inspection, orphan reporting and receipt reconciliation. No deletion job or public delete endpoint. Update `docs/warmer-sun-cloud.md` and `docs/deployment-and-environments.md` with pricing, half-credit balances, top-ups, denial behaviour and rollback. Never include credentials or signed URLs.
27. **Check build and delivery.** Register any uncovered tests and syntax checks exactly once in `package.json`. Bump all independently cached browser imports for changed modules, including `js/main.js` → `game.js` and `index.html` → `main.js`; avoid split singleton imports. Confirm exact bumped URLs respond with HTTP 200 on a credential-free local server. Run the full gate below and record skips separately.

Run: `node --test js/cloud/continue.test.js js/cloud/continue-scheduling.test.js js/server/*.test.js portal/functions/player-routes.test.js js/board/*.test.js scripts/ai-cache-maintenance.test.mjs`

**Exit:** Continue and reconnect do not repeat or skip pages. Stale content can be removed safely. The system works with cache features off and rolls back without deleting user work.

## 9. Acceptance and rollout

### Provider-call acceptance tests

Use two isolated browser profiles and an instrumented fake provider with distinguishable test fixtures. Assert calls at the provider boundary, not the number of HTTP requests. Run cold, warm, after process restart and with concurrent clients. The figures below are expected outcomes, not measured savings.

| Scenario | Required result |
|---|---|
| Three-card Quick Invent, two solo games, same inputs | First deal: one suggestion generation and three art generations. Second: zero suggestion and zero art generations. Any feasibility requests are additional and reported separately. |
| Alice asks for More, Bob reopens, Bob later asks for More | Alice creates page 2 once. Bob first sees page 1, then reuses page 2. A retry cannot create page 3. |
| Two simultaneous cold opens for the same slot | One provider attempt per successful artifact under normal operation. Both clients receive the same refs. The owner pays full price; a distinct successful waiter pays half. Cancellation before acquisition costs the waiter nothing. |
| Original charge 7 credits, two later consumers, changed tariff | Verify debits of 7, 3.5 and 3.5. A duplicate delivery is not a fourth charge. No rate change or later hit alters the stored 7. |
| Partial reuse | Reuse a 7-credit set and generate one new 20-credit illustration. Verify 3.5 and 20 as separate charges. Do not discount a fresh provider call. |
| Exact balance, insufficient balance and racing requests | A 3.5-credit balance can buy a 3.5-credit hit without a normal generation hold. A smaller balance cannot. Two simultaneous distinct purchases cannot overspend. Concurrent identical purchases commit once. |
| Lost acquisition response, Continue, top-up, stale reservation and rollback | Restore paid delivery without another charge. Preserve half-credit precision, outstanding holds and receipt identity across all paths. Unconfirmed original settlement cannot publish a priced version. |
| Two seats fill different slots at the same time | Independent claims. Inject identical candidate mechanisms; only one may publish. A later retry with different content can succeed. No losing-set illustrations. |
| Same selection in a second room | Reuse the corresponding positions, without the previous room's tokens, identities or progress. |
| Wish chips and a four-card match | One wish generation; only the selected chip incurs one match generation and four images. A second solo game reuses that entire branch. Unselected branches have no matches or images. |
| Typed wish, custom note or modified seed | No shared lookup on private text, no shared insertion, no use of the old cross-user art map. Verify a unique canary is absent from cache records, object keys and cache telemetry. |
| Different style, unchanged idea | Text reused; only requested style-specific art is generated. A changed reference image invalidates the corresponding render. |
| One missing picture, expired read URL, temporarily unavailable storage | Repair only a confirmed missing picture. Refresh credentials without inference. Do not treat an outage as a miss. |
| Invalid output, fallback, expired lease, late producer, ambiguous publish | No cached fallback or stale overwrite; reconcile uncertain work. No second inference due solely to a dropped HTTP response. |
| Access revoked after fill, denied package, forged reference or wrong seat | No protected content returned, no fill and no new debit. Valid current access is necessary even on warm reads. |
| Continue, old revision and new Quest revision | Resume the exact authorized old items; new games use the new family. A blocked version is not served. |
| Jev, tutorial, local import, unconfigured self-host | Existing restrictions and local behaviour remain intact. No shared write or covert change of engine. |

### Full verification gate

```sh
npm run check:syntax
npm run check:portal-spa
npm run test
git diff --check
```

Also run the new standalone tests if not already registered. Verify the browser paths above in actual solo, hotseat and Friends play; inspect redacted network events, provider counters, private object reads and billing balances. A passing unit suite does not prove real database races, branch storage isolation, hosted identity, browser rendering or billing. Report each independently. Test migrations and object operations on an approved isolated Neon branch with synthetic content, never by pointing the suite at production. No real model calls without a separately approved limit.

### Release order and rollback

1. Ship the context correction and contract tests independently. Establish eligibility and actual inference counts in observe mode. Label repeated eligible descriptors as **potential** hits only.
2. Deploy additive schema, private bucket and internal routes to an approved isolated branch. Test account access, full and half-price settlement, transaction races, exact top-up arithmetic and object read-back. Keep production disabled until every ledger reader and writer is compatible.
3. Complete private save/restore and stale-owner tests for each lane before enabling it. Canary `wish-sparks`, then selected `wish-match` and all of its art. Verify a second clean browser and restarted server need no inference for the same branch.
4. Enable common briefing and summary operations, then initial solo Quick Invent and both Sparks callers. Enable multiplayer only after proving actual actor binding and no cross-seat leakage. Expand to Discover, Define and remixes individually.
5. Compare eligible requests, ready hits, joined requests, successful fills, provider attempts, conflicts, cooldowns, text tokens, image generations, uncached assessments, latency and storage traffic. Report full-price credits, reuse credits and player credits saved separately from provider spend. For paid reuses, billed credits and saved credits must match exactly. Count one avoided generation per distinct reuse, not per poll, receipt replay or repaint.
6. Stop new acquisitions and fills for the affected lane on a privacy, stale-answer, billing or duplicate-dispatch defect. Block compromised versions and descendants. Retain authorized paid replays where safe. Disable the entire cache if authorization is suspect. Do not drop tables, purge the bucket, reset progress or revert to ledger code that ignores half credits.

### Release boundary

The pricing policy is settled: **normal charge for generation, half the stored original charge for each new cached use, no repeat charge for delivery of the same purchase.** Enforce it per result, including every illustration. Preserve the shared seat/page model and keep player-authored content private. Long-term background storage housekeeping is a later project, not a launch dependency.
