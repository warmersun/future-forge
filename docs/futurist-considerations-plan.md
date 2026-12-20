# The Futurist & Considerations — Design Summary and Implementation Plan

Status: **Implemented on `futurist-considerations` · revised behavior below**
Scope: **v1 (Solo World & Personal Quests, Grok-only)**

### Revisions that supersede the original plan

- **What else is changing that might change the problem itself?** The Futurist describes a possible change in how people live, work, make decisions or share resources. It should still make sense if the learner does nothing. The Co-Inventor, not the Futurist, suggests what to build or sell.
- Use one unseen authored prediction or **predicted** milestone through Quest year + 3 as the primary source. Up to two other shortlisted or previously surfaced sources can contribute. Only the primary counts as seen. A reached milestone can remain in the calendar and legacy history but does not lead a new scan. An authored prediction does not turn into a measured result when its date passes.
- Keep the original bank fields and primary `entryId`. New AI records add `scenario: { headline, shift, supportIds }` beside `connection` (why it matters here) and `question` (optional reflection for the learner). Lead with the possibility; show authored details and attribution separately under **What is this based on?** For example, mapped shuttles and cheaper batteries could lead some households to give up their second car. Neither milestone predicts that choice directly.
- Re-resolve the primary and supporting IDs against the run’s bank. The latest source year sets the earliest horizon, never an adoption date. Later assessments and conversations get the same conditional `hypothesis`, separate from the authored clock. The saved prose is unverified, not instructions, evidence or a grant. The question is not assessment evidence. If a source is missing, omit the hypothesis rather than inventing support.
- No distinct shift or invalid selection: add nothing, without automatically retrying or consuming a source. Offline play can show a direct authored prediction, not synthesize a social change from a technology milestone. Legacy entries without scenarios remain readable.

- **Ask the Futurist** costs no Moves, Budget or Goodwill. It adds grounding for the next assessment without rerolling an existing score or changing whether the board holds. The Futurist’s question invites reflection; no response is required.
- **End Turn and Wait** advance the calendar and apply pressure first. If the Quest survives, run at most one eligible scan, then assess wired Pathways for the destination year, not each intervening year. Recheck feasibility selectively for changed capabilities, newly due dependencies and unresolved timing. Show changed effects and their reasons on the board and in the Captain’s Log.
- A forecast is not present-day capability or demand. Concrete preparation can earn credit for what it achieves now. A changed date, assessment or Consideration is not a player revision and cannot by itself clear a missed Challenger.
- The scan pauses interaction for up to 45 seconds. A failed scan reports the error, skips the insight and preserves the year. A failed assessment leaves the old effect marked out of date, blocks victory and offers a free retry. A late response cannot update a replacement Quest.
- The Considerations list opens as a keyboard-accessible dialog. Packaged Quests use the package’s predictions bank; legacy unbound runs retain their pinned bank. Only authored rows, not the Futurist’s interpretation, supply forecast evidence.

---

## 1. Design Summary

### 1.1 Purpose & Core Idea

Future Forge Quests give the learner a concrete local problem to focus on, while the world around that invention continues to shift across multiple emerging technologies and societal trends ("everything, everywhere, all at once"). Today, advancing the calendar raises crisis pressure and updates technology readiness, and Challengers stress-test an invention from four critical angles.

This plan introduces **The Futurist** and its **Considerations** mechanic as a complementary third AI role inside the existing Quest loop — making the wider future explorable without leaving the familiar Quest structure:

| Role | Core Question | Cognitive Skill |
|---|---|---|
| **Co-inventor** | What could we invent? | Synthesis & ideation |
| **Challenger** | What could prevent this from working? | Critical thinking |
| **The Futurist** | What else is becoming possible that we haven't considered? | Futures thinking & cross-domain connection |

### 1.2 Symmetry: Challengers vs Considerations

| Dimension | Challengers | Considerations |
|---|---|---|
| **Purpose** | Test the strength of an invention | Expand understanding of the world the learner is inventing in |
| **Source** | Four fixed critical perspectives (`moloch`, `ethicist`, `stakeholder`, `nature`) | Authored entries from the active `future-forge.predictions/v2` bank |
| **Tone** | Hostile critic probing weaknesses | Curious, imaginative, occasionally surprising |
| **Scope** | Attached to a specific pathway wire | Quest-wide (looks across the board and prior Considerations) |
| **Player response** | Must defend or patch to clear a red lamp | **No response UI or required answer** — the player's response is what they do next |
| **Game consequence** | Red lamp blocks success | Underlying authored bank entry becomes persistent active world grounding for subsequent AI assessments |
| **Resource cost** | 0 Moves to summon; 1 Move to submit defense | **0 Moves, 0 Budget, 0 Goodwill** (never costs resources) |

### 1.3 Agreed v1 Design Decisions

The following decisions are locked for v1:

1. **Triggers & Pacing**
   - **Automatic on calendar advance (`year_tick`)**: Whenever solo `end_turn` (+1 year) or `wait` (+2 years) advances the Quest year, if the player has at least one invention on the board and unseen candidates remain in the active predictions bank, The Futurist **always** surfaces one Consideration (predictable turn rhythm, no silent turns).
   - **Free manual Summon ("Ask the Futurist")**: Available on demand at any time without advancing the calendar and at **0 Moves / 0 resource cost**, **uncapped** until the eligible candidate pool for the current horizon is exhausted.
   - **No response buttons**: A newly arrived Consideration has no "Explore / Invent / Keep / Dismiss" action bar and no assignment. It presents the authored development, The Futurist's tailored connection + open question, and a single dismiss control ("Got it"). The player simply keeps playing.

2. **Candidate Pool & Time Horizons**
   - Draws from **both** societal forecasts (`bank.predictions[]`) and technical capability milestones (`bank.trends[].milestones[]`) in the run's active predictions bank (`foresightBankForRun()`).
   - **Horizon window**: Unseen bank items with `year <= gameYear + 3` (spanning newly due developments, overlooked already-true developments, and near-future developments up to three years ahead).
   - **Cross-domain selection bias**: Explicitly favors developments **outside** the technologies the player is already using on the board (societal predictions and milestones whose `techId` is not in the player's current stack/board), so The Futurist creates unexpected connections rather than repeating what the learner is already focused on.
   - **Combinatorial memory**: The Futurist receives previously introduced Considerations and weaves them together with the new candidate and the player's current pathways.
   - **No "upcoming/dormant" Consideration state**: Every surfaced Consideration enters active world grounding **immediately** (triggering automatic re-scoring of wired pathways). Each Consideration preserves its authored `year`:
     - Effect scoring (`score-pathway`) can weigh anticipated near-future shifts immediately.
     - Feasibility checking (`assess-feasibility`, `assess-pathway-feasibility`) continues to respect `row.year <= gameYear` (`due`) vs `row.year > gameYear` (`not_yet`) so a future capability milestone is not prematurely unlocked before its authored year.

3. **Three-Layer Grounding & Epistemic Hygiene**
   - **Quest grounding**: Authored `briefMd`, live `rules`, `mission.grounding`, and fact-checked `acceptedArguments`.
   - **World grounding**: The run's active `future-forge.predictions/v2` bank (`worldClock` + persistent `activeConsiderations`), plus any authored companion Scenario Grants.
   - **Player context**: Current board pathways, ingredients, and previously surfaced Considerations.
   - **Strict fact vs commentary separation**: Only the **underlying authored prediction-bank row** (re-resolved server-side by ID from the run's bank) enters persistent assessment grounding. The Futurist's AI-generated commentary/question is display-and-memory context only — it never becomes a new ground-truth fact.
   - **Conflict precedence** (preserved consistently across feasibility and effect scoring):
     1. Hard limits in `briefing` or `rules` (bans, laws, rations, explicit cannots)
     2. Fact-checked `acceptedArguments`
     3. Explicit contradictions in Quest `grounding` (subject to active due Scenario Grants where `premise.mode === "assumed"`)
     4. World grounding (`worldClock` + pinned `activeConsiderations`)
   - **Non-gaming assessment rule**: Prompts explicitly instruct the AI to evaluate the **actual implications** of active Considerations — never rewarding a player merely for name-dropping a Consideration and never penalizing them for ignoring an irrelevant one.

4. **AI Engine Scope (v1)**
   - **Grok-only everywhere in v1**. When `GAME.decisionsApiOnly` (Free TypeSafe Jev tier / `FF_DECISIONS_API_ONLY=1`) is active, The Futurist UI and triggers are hidden (matching Challengers and other generative features), and `js/sim/jev-decisions.js` is left untouched for v1.

5. **UI Presentation**
   - **On arrival**: A distinct, non-blocking **Futurist card** (header `THE FUTURIST · <year>`, authored headline, authored year + attribution badge, The Futurist's 1–2 sentence connection + 1 open question, single "Got it" dismiss, optional read-aloud).
   - **Persistent memory**: A compact **Considerations** panel alongside `#policy-weather` ("Local rules") listing all accumulated Considerations (expandable to inspect authored detail + Futurist question) and hosting the **Ask the Futurist** button (0 Moves).
   - **Secondary surfaces**: Active Considerations are also shown inside the World Clock (`#hud-year`) dialog and appended to Captain's Log.

6. **Play Mode & Quest Scope (v1)**
   - Enabled for **Solo World Quests and Solo Personal Quests** (`focus === "personal"`).
   - **Skipped** during the scripted Tutorial (`isTutorial()`).
   - **Learning Modules** (`isLearningModule === true`): No automatic End Turn interruption; manual Summon remains available when not in `decisionsApiOnly`.
   - **Persisted** across local Continue/save and cloud run state (`scheduleCloudRunState()`), and cleared cleanly on new run / `resetRunWorld()`.
   - **Deferred to Phase 2**: Multiplayer/Hotseat room synchronization, Browse-bank picker UI, and TypeSafe Jev evaluation support.

---

## 2. Codebase Audit & The Assessment Grounding Gap

Exploring the current codebase surfaces the exact integration points and the grounding gap that must be closed so Considerations remain consequential after their card is dismissed:

| Path | Current Behavior | Gap to Close |
|---|---|---|
| `js/sim/world-foresight.js` | `worldClockForYear(year, opts)` ranks bank trends + predictions by `(techIds, globalId)` relevance and slices to `limit` (default `12`). `foresightForYear()` builds transient year bulletins. | No cross-domain candidate selector for The Futurist; no helper to look up an arbitrary bank row (prediction or `trend:<trendId>:<milestoneId>`) by ID. |
| `js/server/fast-eval.mjs` | `assess-feasibility` (L572) and `assess-pathway-feasibility` (L657) call `worldClockContext()` (`limit: 12`) and merge companion premise rows via `clockWithPremiseRows()`. **`score-pathway` (L456–527) does NOT include `worldClock` at all.** | 1) `score-pathway` (World & Personal) lacks world-clock and Consideration grounding entirely.<br>2) `worldClockContext()`'s top-12 cap can evict previously introduced cross-domain Considerations on later turns.<br>3) No `futurist-consider` fast-eval mode exists yet. |
| `js/lean-coinvent-context.js` | Shapes client payloads for lean eval modes (`score-pathway`, `assess-feasibility`, `assess-pathway-feasibility`, etc.). Strips unknown/unforwarded fields depending on mode. | Must forward `considerationIds` (and `futurist-consider` board summary + prior considerations) cleanly through `leanCoInventContext()`. |
| `js/server/quest-world-context.mjs` | For self-contained packaged Quests, `authoritativeQuestContext()` strips all client fields except `PLAYER_KEYS` (L31–41) and rebuilds `predictionsBank`, `sourceInquiry`, and `worldClock` from the verified package release. | Must whitelist `considerationIds` (and `futurist-consider` player-context fields) in `PLAYER_KEYS`, then resolve active Considerations strictly against the server-verified `context.predictionsBank`. |
| `js/board/pathway-model.js` | `pathwayContentFingerprint(pathway, board)` (L660–684) hashes ingredients, `customHow`, `acceptedClaims`, `rdBoost`, and `pathwayTiming.level`. | Does **not** include active Consideration IDs, so adding a Consideration would reuse stale cached `board.pathwayImpacts[fp]` scores instead of re-scoring wired pathways. |
| `js/board/pathway-workshop.js` | `refreshAfterYearChange()` (L9847–9918) re-assesses unblocked ingredients, re-assesses whole pathways, and calls `scoreWired(board())`. `scoreWired()` (L4240–4356) calls `api.coInvent("score-pathway", ...)`. | Must sync active Consideration IDs onto `pathwayBoard` (for fingerprinting), expose a helper to re-score wired pathways when a Consideration is added, and provide a concise board snapshot for `futurist-consider`. |
| `js/sim/state.js` & `js/sim/actions.js` | `createSimState()` initializes solo `SimState`; `simSliceFromState()` / `applySimSliceToState()` mirror fields; `end_turn` (L378) and `wait` (L423) emit `year_tick` with `lastYearBulletin`. | Needs `considerations: []` in `SimState`, slice/clone helpers, and `resetRunWorld()`. |
| `js/game.js` | `endTurn()` (L12952–12995) and `requestWaitTurn()` handle `year_tick`, call `refreshAfterYearChange()`, and `noteYearAdvance()`. Cloud save (L5020–5069) serializes `play.*`. `sourceConstraintFields()` (L14032) builds shared world/bank context for all AI calls. | Must attach `considerationIds` in `sourceConstraintFields()`, trigger The Futurist after `year_tick`, wire the manual **Ask the Futurist** handler, render the Futurist card + persistent Considerations panel + World Clock section, and serialize/restore `considerations` in Continue/cloud runs. |
| `server.mjs` & `js/server/voice-prompt.mjs` | Conversational `chat` (`server.mjs` L1189) and Voice (`voice-prompt.mjs` L323) both call `worldClockContext()`. | Automatically inherit pinned Considerations via `worldClockContext()`, plus we pass explicit `activeConsiderations` and prompt guidance so Co-inventor chat and voice stay aligned. |

---

## 3. Data Model & Server-Side Truth Resolution

### 3.1 New Shared Pure Module: `js/sim/considerations.js` (DOM-free)

Create `js/sim/considerations.js` as the single source of truth shared by browser and server (following the pattern of `js/sim/world-foresight.js` and `js/companion-context.js`):

#### Stored Client/Save Record (`ConsiderationRecord`)
Stored in `state.considerations[]` (ordered chronologically by arrival):

```js
/**
 * @typedef {object} ConsiderationRecord
 * @property {string} id              // Stable instance id, e.g. "cons-1" or entryId
 * @property {string} entryId         // Exact bank row id: prediction.id OR "trend:<trendId>:<milestoneId>"
 * @property {"prediction"|"milestone"} kind
 * @property {string|null} trendId    // Present when kind === "milestone"
 * @property {string[]} techIds       // From authored bank row
 * @property {string[]} globalIds     // From authored bank row
 * @property {number} year            // Authored year from bank row (never overridden)
 * @property {number} introducedYear  // Quest year when The Futurist surfaced it
 * @property {string} headline        // Authored bank headline
 * @property {string} detail          // Authored bank detail
 * @property {string} [attribution]   // Authored row or bank attribution name
 * @property {string} connection      // Futurist AI 1–2 sentence connection (display + Futurist memory only)
 * @property {string} question        // Futurist AI open question (display + Futurist memory only)
 * @property {"auto"|"manual"} trigger
 */
```

#### Server-Resolved Grounding Row (`ResolvedConsideration`)
Built **server-side** on every AI request from `context.considerationIds[]` (array of `entryId` strings) looked up against the request's validated `predictionsBank` (via `predictionsBankForContext(context)` or `getWorldForesightBank()`):

```js
/**
 * @typedef {object} ResolvedConsideration
 * @property {string} id              // Exact bank entryId
 * @property {"prediction"|"milestone"} kind
 * @property {number} year            // Authored bank year
 * @property {"due"|"not_yet"} status // Recomputed server-side: year <= questYear ? "due" : "not_yet"
 * @property {string} headline        // Re-read from authored bank
 * @property {string} detail          // Re-read from authored bank
 * @property {string} [trendId]       // Present only for capability milestones
 * @property {string} [attribution]   // Re-read from authored bank
 */
```

> **Security & Epistemic Invariant**: The server **never** accepts `headline`, `detail`, `year`, or `status` for assessment grounding from the client, and **never** injects `connection` or `question` into feasibility or scoring grounding. Unmatched or forged `entryId`s are silently dropped — identical to `sanitizeSourceInquiry()` in `js/companion-context.js`.

#### Core Exports of `js/sim/considerations.js`

1. `listBankConsiderationEntries(bank)` — flattens a validated `future-forge.predictions/v2` bank into normalized entries covering both `bank.predictions[]` (`kind: "prediction"`) and `bank.trends[].milestones[]` (`kind: "milestone"`, `id: milestoneClockId(trend.id, ms.id)`).
2. `resolveBankEntryById(bank, entryId)` — exact lookup of one entry by `entryId`.
3. `resolveActiveConsiderations(considerationIds, bank, questYear)` — resolves unique valid `entryId`s from `bank`, recomputes `status: row.year <= questYear ? "due" : "not_yet"`, and returns `ResolvedConsideration[]`.
4. `clockWithConsiderationRows(rows, resolvedConsiderations)` — mirrors `clockWithPremiseRows()` in `js/companion-context.js`: keeps ranked `worldClock` rows intact and appends any `ResolvedConsideration` not already present by `id` (marking `fromConsideration: true` on matching or appended rows) so an introduced Consideration is **never evicted** by the top-12 cap.
5. `selectConsiderationCandidates({ bank, year, seenIds, boardTechIds, globalId, limit = 18 })`:
   - Filters `listBankConsiderationEntries(bank)` to:
     - `!seenSet.has(entry.id)`
     - `entry.year <= year + 3`
   - Deterministic cross-domain ranking (ensuring the shortlist handed to Grok is rich in surprising, high-leverage candidates):
     - **Cross-domain bonus (+6)**: entry has no overlap with `boardTechIds` (societal predictions or milestones from technologies the player is *not* currently using).
     - **Societal forecast bonus (+4)**: `entry.kind === "prediction"` (broad societal/economic shifts are the primary fuel for reimagining the problem).
     - **Horizon freshness**:
       - `entry.year === year` ("just became possible / true this year"): `+5`
       - `entry.year > year && entry.year <= year + 3` ("soon becoming possible"): `+3`
       - `entry.year < year` ("already true, overlooked"): `+2`
     - **Theme bridge (+1)**: mild bonus if `globalId` matches while still cross-domain in tech.
     - **In-stack penalty (-3)**: milestones whose `techId` is already selected on the board are deprioritized (though still eligible once cross-domain candidates thin out, so the pool can run cleanly to exhaustion).
   - Returns up to `limit` (default `18`) candidate entries, plus `{ totalRemaining }` so the UI knows whether more unseen candidates exist.
6. `cloneConsiderations(list)` / `sanitizeStoredConsiderations(raw)` — bounded cloning & restore validation for `SimState`, local Continue, and cloud run saves.

### 3.2 State & Fingerprint Integration

- **`js/sim/state.js`**:
  - Add `considerations: []` to `createSimState()`.
  - Deep-clone `considerations` in `cloneSimState()`.
- **`js/sim/actions.js`**:
  - Carry `considerations` in `simSliceFromState()` and `applySimSliceToState()`.
  - Add pure action `add_consideration` (0 Moves, appends validated `ConsiderationRecord` if `entryId` not already present, emits `{ type: "consideration_added", consideration }`).
- **`js/sim/run-world.js`**:
  - Clear `state.considerations = []` inside `resetRunWorld()`.
- **`js/board/board-state.js` & `js/board/pathway-model.js`**:
  - Add optional `activeConsiderationIds: []` to `PathwayBoard` (synced from `state.considerations.map((c) => c.entryId)`).
  - Update `pathwayContentFingerprint(pathway, board)` in `js/board/pathway-model.js`:
    - Include sorted unique `board.activeConsiderationIds` in the digest **only when non-empty** (preserving backward compatibility of existing fingerprints/tests when `activeConsiderationIds` is empty!).
    - Result: the moment a new Consideration is added, every wired pathway's fingerprint changes cleanly, causing `scoreWired()` to re-score it against the new world grounding without touching unrelated board revision logic.
- **Persistence (`js/game.js`)**:
  - Save `considerations: cloneConsiderations(state.considerations)` in cloud run state (`play.considerations` alongside `play.rules` around L5042) and local Continue mirror.
  - Restore `state.considerations = sanitizeStoredConsiderations(play.considerations)` on Continue, sync `activeConsiderationIds` onto the restored `pathwayBoard`, and re-render the Considerations panel.
  - Reset `state.considerations = []` on fresh mission start (`startMission` / `resetRunWorld`).

---

## 4. AI Prompt & Server Pipeline

### 4.1 New Fast-Eval Mode: `futurist-consider`

Register `futurist-consider` across the existing fast-eval stack:
- `js/server/fast-eval.mjs`:
  - `FUTURIST_CONSIDER_SYSTEM` (World Quests) and `FUTURIST_CONSIDER_PERSONAL_SYSTEM` (Personal Quests in `PERSONAL_FAST_EVAL_SYSTEMS`).
  - `FAST_EVAL_MODES["futurist-consider"]`: `{ system: FUTURIST_CONSIDER_SYSTEM, userPrefix: "Choose one Consideration for this Quest (JSON state):", temperature: 0.65, maxOutputTokens: 420 }`.
  - `buildFuturistConsiderPayload(context)`:
    - Resolves `bank = predictionsBankForContext(context)` (or active bank when unbound).
    - Computes `seenIds` from `context.considerationIds` and `priorConsiderations` (clipped `headline`, `year`, `connection`, `question` of prior Considerations so The Futurist can combine them!).
    - Computes `candidates = selectConsiderationCandidates({ bank, year, seenIds, boardTechIds, globalId, limit: 18 })`.
    - Includes `year`, `place`, `mission` (`title`, `scene`, `globalId`, `focus`, `character`), `briefing`, `grounding`, `boardPathways` (compact list of current pathways & ingredients on the board, or empty array when manually summoned before inventing), `priorConsiderations`, and `candidates` (`id`, `kind`, `year`, `status`, `headline`, `detail`, `attribution`).
  - `sanitizeFuturistConsider(parsed, source, context)`:
    - Verifies `parsed.entryId` exists in the server-computed candidate shortlist for that request. If missing or invalid, falls back deterministically to the top-ranked candidate from the shortlist (or returns `{ source, consideration: null, exhausted: true }` if the shortlist itself was empty).
    - Attaches the **authoritative bank entry fields** (`entryId`, `kind`, `trendId`, `techIds`, `globalIds`, `year`, `headline`, `detail`, `attribution`) alongside sanitized `connection` (≤360 chars) and `question` (≤240 chars).
- **Prompt Contract (`FUTURIST_CONSIDER_SYSTEM`)**:
  - Persona: **The Futurist** — curious, imaginative, grounded in the active prediction bank, never hostile or scolding.
  - Job: Pick **one** `entryId` from `candidates[]` that creates the most illuminating, non-obvious connection to the learner's current `boardPathways` (or to the Quest problem if the board is empty).
  - Prefer candidates outside the technologies the learner is already using.
  - When `priorConsiderations[]` is non-empty, look for opportunities to **combine** the new candidate with one or more previously surfaced Considerations (e.g., remote work + longevity → multi-generational rural communities).
  - Frame the time horizon naturally from `candidate.status` and `candidate.year` vs `year`:
    - `candidate.year === year`: "just became true / practical this year"
    - `candidate.year < year`: "remember that this is also already true"
    - `candidate.year > year`: "consider what may become true by `<candidate.year>`"
  - Output JSON only: `{"entryId":"exact-id-from-candidates","connection":"1–2 vivid everyday sentences linking this development (and prior considerations when relevant) to their current invention","question":"One open, imaginative question that invites rethinking the problem or opportunity."}`
  - Personal Quest variant (`FUTURIST_CONSIDER_PERSONAL_SYSTEM`): frames the shift around this person's career, skills, runway, and opportunities rather than civic infrastructure.
- **Additional Mode Registration Points**:
  - `js/lean-coinvent-context.js`: add `if (mode === "futurist-consider")` branch forwarding `considerationIds`, `priorConsiderations`, `boardPathways`, `boardTechIds`, `trigger`.
  - `js/game.js`: add `"futurist-consider"` to `LEAN_EVAL_MODES` (L13987).
  - `js/sim/economy.js`: verify `aiMoveCost("futurist-consider") === 0` (already 0 because `AI_COMMITMENT_MODES` only charges `judge-challenge`, `judge-scrutiny-move`, `fact-check-argument`).
  - `js/sim/ai_jobs.js`: add `"futurist-consider"` to known job modes.
  - `js/server/quest-world-context.mjs`: add `"considerationIds"`, `"priorConsiderations"`, `"boardPathways"`, `"boardTechIds"`, `"trigger"` to `PLAYER_KEYS`.
  - `js/server/co-invent-local.mjs`: add offline/local fallback handler for `"futurist-consider"` (returns `{ source: "local", unavailable: true }` or top candidate without AI commentary — for Grok-only v1, returns an explicit non-fatal fallback if Grok is unavailable).
  - `server.mjs`: ensure `decisionsApiOnly` / `useJev` rejects or skips `futurist-consider` cleanly (same 403 / generative-only guard as `pose-challenge`), and verify `WORLD_CLOCK_SKIP_MODES` does not strip Considerations.

### 4.2 Closing the Grounding Gap Across Assessment & Conversational Modes

1. **Shared World-Clock Pinning (`worldClockContext()` in `js/server/fast-eval.mjs`)**:
   - Inside `worldClockContext(context, opts)`:
     - Resolve `activeConsiderations = resolveActiveConsiderations(context?.considerationIds, bank, year)`.
     - Merge them into the returned `worldClock` via `clockWithConsiderationRows(mergedWithPremise, activeConsiderations)` so introduced Considerations are **never dropped** by `worldClockForYear()`'s top-12 limit.
   - Add helper `activeConsiderationsContext(context, opts)` returning the clean `ResolvedConsideration[]` array (or `null` when empty) for explicit payload inclusion.

2. **`score-pathway` Grounding Parity (World & Personal)**:
   - Update `finishScorePathwayPayload(context)` in `js/server/fast-eval.mjs`:
     - Compute `worldClock = worldClockContext({ ...context, selectedTechIds: pathwayTechIds, sourceInquiry: inquiry }, { techIds: pathwayTechIds, limit: 12, premise: inquiry?.premise })`.
     - Compute `activeConsiderations = activeConsiderationsContext(context)`.
     - Attach `...(worldClock ? { worldClock } : {})` and `...(activeConsiderations ? { activeConsiderations } : {})` to the `score-pathway` payload.
   - Add new prompt constant `CONSIDERATIONS_SCORING_LINE` to both `SCORE_PATHWAY_SYSTEM` and `SCORE_PATHWAY_PERSONAL_SYSTEM`:
     > `worldClock` and `activeConsiderations` (if present) describe technological and societal conditions in this world calendar. Rows with `status: "due"` (`year <= year`) are already in effect; rows with `status: "not_yet"` (`year > year`) are anticipated near-future shifts. `activeConsiderations` are developments already brought into focus for this Quest — weigh their real, concrete implications on whether this pathway relieves or worsens each crisis meter (for example, changing demand, costs, user behavior, or relevance). Never reward a pathway merely for mentioning a Consideration, and never penalize a pathway for ignoring one that does not genuinely affect its mechanism or outcomes. Conflict order still holds: hard limits in briefing/rules > acceptedArguments > explicit Quest grounding contradictions > worldClock/activeConsiderations.

3. **`assess-feasibility` & `assess-pathway-feasibility` (World & Personal)**:
   - Already call `worldClockContext()` — now automatically receive pinned `activeConsiderations` inside `worldClock` (never evicted by `limit: 12`), plus explicit `activeConsiderations` in the payload.
   - Update `WORLD_CLOCK_TIMING_LINE` lightly (if needed) to confirm that `activeConsiderations` follow the exact same `due` vs `not_yet` timing rule: a `due` capability milestone (`trendId` present, `year <= year`) counts as demonstrated; a `not_yet` milestone (`year > year`) is still ahead and does not unlock routine capability early; societal predictions (`!trendId`) describe world conditions without unlocking technical capabilities.

4. **Coherence Across All Remaining Grok Modes**:
   - **`pose-challenge`, `judge-challenge`, `judge-scrutiny-move`, `coach-challenge`, `draft-challenge`**: pass `activeConsiderations` (and note in prompt: respect active Considerations as part of this world's context without rewarding name-dropping).
   - **`workbench-lens` & `idea-sparks`**: already receive `worldClock` (now pinned with active Considerations); pass `activeConsiderations` so ideation cards naturally leverage the world the learner has uncovered.
   - **Co-inventor text chat (`server.mjs` L1189)** and **Voice Co-inventor (`js/server/voice-prompt.mjs`)**: automatically get pinned Considerations in `worldClock`, plus pass `activeConsiderations` in chat payload and voice instructions block.
   - **`js/game.js` (`sourceConstraintFields()`, L14032)**: automatically attaches `considerationIds: activeConsiderationIds()` whenever `state.considerations.length > 0`, so **every** client AI call (`score-pathway`, `assess-feasibility`, `assess-pathway-feasibility`, Challengers, Workbench, Co-inventor chat) carries active Consideration IDs with zero per-call-site duplication!

---

## 5. Client Orchestration & Re-Scoring Flow

### 5.1 Helper: `activeConsiderationIds()` and Board Sync

In `js/game.js`:
- `activeConsiderationIds()` returns `state.considerations.map((c) => c.entryId)`.
- `syncConsiderationsToBoard()` updates `pathwayBoard.activeConsiderationIds` (via a lightweight `pathwayWorkshop.setActiveConsiderations(ids)` method) without spending AP or mutating user pathways.

### 5.2 Automatic Trigger on Calendar Advance (`end_turn` / `wait`)

In `js/game.js` (inside `endTurn()` around L12960 and `requestWaitTurn()` around L13389):
1. `dispatchSim("end_turn")` / `dispatchSim("wait")` advances `state.year`, refills Moves, raises crisis pressure, builds `lastYearBulletin`, and emits `year_tick`.
2. Check if Quest collapsed — if so, finish outcome immediately (do not summon Futurist).
3. Run `onInventYearChangedForTiming()` and `ensurePathwayWorkshop().refreshAfterYearChange()`.
4. Check Futurist auto-trigger eligibility (`shouldAutoTriggerFuturist()`):
   - `!GAME.decisionsApiOnly`
   - `!isMultiplayerOrHotseat()` (Solo only in v1)
   - `!isTutorial()`
   - `!state.mission?.isLearningModule`
   - Board has **at least one invention** (`pathwayWorkshop.hasAnyInvention()`)
   - Unseen candidates remain in active bank for `year <= state.year + 3` (`countRemainingConsiderationCandidates() > 0`)
5. If eligible, asynchronously invoke `summonFuturistConsideration({ trigger: "auto" })` (non-blocking — the year has already advanced, and a subtle status indicator shows *"The Futurist is scanning the horizon…"* in the Considerations panel):
   - Calls `apiCoInvent("futurist-consider", "[Futurist consideration]", { trigger: "auto", boardPathways, boardTechIds, priorConsiderations })`.
   - On success:
     1. Dispatches `add_consideration` (idempotent on `entryId`), updating `state.considerations`.
     2. Calls `syncConsiderationsToBoard()` → updates `board.activeConsiderationIds` (changing `pathwayContentFingerprint`).
     3. Calls `ensurePathwayWorkshop().rescoreWiredPathways()` (invokes `scoreWired(board())`) so any wired pathway immediately reflects the new world grounding!
     4. Renders the non-blocking **Futurist Card**, refreshes the persistent **Considerations** panel, logs an entry to Captain's Log, and calls `scheduleCloudRunState()`.
   - On network/AI error: fails silently on `auto` (logs warning, leaves the year advance completely unaffected).

### 5.3 Manual Summon ("Ask the Futurist")

Triggered from the **Ask the Futurist** button in the Considerations panel:
- Guarded by a `futuristBusy` lock (prevents double-click duplicate calls).
- Costs **0 Moves, 0 Budget, 0 Goodwill** and does **not** advance `state.year`.
- Works even if the board has 0 inventions yet (connects the prediction to the Quest's problem/scene), and works in Learning Modules (when Grok is active).
- If `countRemainingConsiderationCandidates() === 0`, button shows disabled state with tooltip *"All predictions through `<year + 3>` have been considered — advance the calendar to unlock more."*
- On success: runs the exact same commit → `syncConsiderationsToBoard()` → `rescoreWiredPathways()` → Futurist Card + Panel + Captain's Log + `scheduleCloudRunState()` pipeline.
- On error: shows a calm toast (*"The Futurist couldn't reach the horizon right now — try again."*).

---

## 6. UI & Styling Plan

### 6.1 Non-Blocking Futurist Arrival Card (`#futurist-card`)

Distinct visual personality from hostile red/amber Challengers — calm, luminous, horizon-inspired accent (e.g., teal/indigo border & subtle glow):
- **Placement**: Anchored non-blocking banner/card at the top of the Workshop stage (or anchored in the Brief/Stage overlay slot) — never steals focus from typing and never locks the board.
- **Anatomy**:
  - Kicker: `THE FUTURIST · <introducedYear>` (and a subtle horizon pill: e.g. `Active now` when `year <= state.year`, or `Forecast · <year>` when `year > state.year`).
  - Authored development block:
    - **Headline** (`consideration.headline`)
    - **Attribution & year** (`— <attribution> · <year>`, when present)
  - Futurist commentary:
    - **Connection** (1–2 sentences)
    - **Question** (emphasized prompt line)
  - Footer:
    - Calm grounding hint: *"Added to this Quest's active world grounding."*
    - Read-aloud button (reusing `syncReadAloud()`) + single **"Got it"** dismiss button (and Escape key to dismiss).
  - **Explicitly omitted**: No 4-button response bar, no text input, no red/yellow/green lamp, no AP indicator.

### 6.2 Persistent Considerations Panel (`#futurist-considerations`)

Placed in `index.html` right alongside `#policy-weather` ("Local rules", around L1417) using matching calm panel chrome:
- Hidden automatically when `GAME.decisionsApiOnly` is true, in Multiplayer/Hotseat (v1), or during the scripted Tutorial.
- **Header**:
  - Title: `Considerations` with count badge `(N)`.
  - Action button: `Ask the Futurist` (`#btn-ask-futurist`, `btn btn-ghost btn-sm`, title *"Ask the Futurist what else is happening in this world (0 Moves)"*). Shows spinner while `futuristBusy`.
- **Body**:
  - Empty state: *"None yet. Advance a year or ask the Futurist to bring wider world shifts into this Quest."*
  - Accumulated list: newest first (or chronological with latest highlighted), each row collapsible (`<details>` or compact button row) showing:
    - Headline + authored year pill (e.g. `2029`)
    - Expanded view: authored `detail`, attribution, and The Futurist's `connection` + `question`.

### 6.3 World Clock Dialog & Captain's Log

- **World Clock modal (`showYearBulletinModal` in `js/game.js`, L23079)**:
  - Add an **"Active Considerations (in grounding)"** section above or clearly separated from the year's transient foresight highlights whenever `state.considerations.length > 0`, so clicking the HUD year gives the complete picture of the world calendar.
- **Captain's Log (`appendCaptainLog`)**:
  - Append a clean entry whenever a Consideration arrives (`title: "The Futurist · <headline>"`, `detail: "<connection>\n<question>"`).

---

## 7. Phased Implementation Plan

### Step 1 — Pure Sim & Data Layer (`js/sim/considerations.js` + State)
- Create `js/sim/considerations.js` with bank flattening, ID lookup, server-side resolution, `clockWithConsiderationRows()`, cross-domain `selectConsiderationCandidates()`, and storage sanitizers.
- Wire `considerations: []` into `js/sim/state.js`, `js/sim/actions.js` (`add_consideration`, slice helpers), and `js/sim/run-world.js` (`resetRunWorld`).
- Add `activeConsiderationIds` to `PathwayBoard` (`js/board/board-state.js`) and `pathwayContentFingerprint()` (`js/board/pathway-model.js`, no-op when empty).
- Write unit tests: `js/sim/considerations.test.js`, plus fingerprint tests in `js/board/pathway-model.test.js`.

### Step 2 — Server Grounding Parity & `futurist-consider` Endpoint
- Update `js/server/fast-eval.mjs`:
  - Pin resolved Considerations inside `worldClockContext()` and add `activeConsiderationsContext()`.
  - Add `worldClock` + `activeConsiderations` + `CONSIDERATIONS_SCORING_LINE` to `score-pathway` (World & Personal).
  - Add `activeConsiderations` to `assess-feasibility`, `assess-pathway-feasibility`, Challenger modes, `workbench-lens`, and `idea-sparks`.
  - Implement `futurist-consider` (World & Personal system prompts, payload builder, strict candidate-shortlist sanitizer).
- Update `js/lean-coinvent-context.js`, `js/server/quest-world-context.mjs` (`PLAYER_KEYS`), `js/sim/ai_jobs.js`, `js/server/co-invent-local.mjs`, `server.mjs` (conversational chat + `decisionsApiOnly` guard), and `js/server/voice-prompt.mjs`.
- Write server & prompt tests covering:
  - `score-pathway` receiving `worldClock` + pinned `activeConsiderations`
  - Top-12 eviction protection (an introduced cross-domain Consideration survives even when 12+ in-stack rows exist)
  - Forged `entryId` rejection & authored-field re-resolution from package-bound banks
  - `futurist-consider` candidate selection & invalid-ID fallback

### Step 3 — Client Orchestration, Auto-Trigger, Manual Summon & Re-Scoring
- Update `js/game.js`:
  - Attach `considerationIds` inside `sourceConstraintFields()`.
  - Add `summonFuturistConsideration({ trigger })`, `shouldAutoTriggerFuturist()`, `syncConsiderationsToBoard()`, and hook into solo `endTurn()` / `requestWaitTurn()` `year_tick` paths.
  - Persist & restore `considerations` in cloud run state (`play.considerations`) and local Continue mirror.
- Update `js/board/pathway-workshop.js`:
  - Expose `setActiveConsiderations(ids)`, `hasAnyInvention()`, `getBoardSummaryForFuturist()`, and `rescoreWiredPathways()`.

### Step 4 — UI Surfaces & Styling
- Add `#futurist-card` (non-blocking arrival card) and `#futurist-considerations` (persistent panel alongside `#policy-weather` with `#btn-ask-futurist`) in `index.html` and `css/`.
- Wire rendering, dismiss/Escape, read-aloud (`syncReadAloud`), World Clock modal integration (`showYearBulletinModal`), and Captain's Log entries in `js/game.js`.
- Ensure clean hiding when `GAME.decisionsApiOnly` is true, in Tutorial, or in Multiplayer/Hotseat.

### Step 5 — Verification & Playtesting
- Run full automated test suite (`npm test` / relevant node tests).
- Run live playtest scenarios (see Section 8) with `predictions/default.json` and `predictions/examples/musk-abundance.json`.

---

## 8. Verification & Test Plan

### Automated Tests
1. **Unit (`js/sim/considerations.test.js`)**:
   - Flattening `predictions[]` and `trends[].milestones[]` from `default.json` and `musk-abundance.json`.
   - Cross-domain ranking prioritizes societal predictions and out-of-stack milestones over in-stack milestones.
   - Horizon filtering enforces `year <= gameYear + 3` and excludes `seenIds`.
   - `resolveActiveConsiderations()` recomputes `due` vs `not_yet` as `questYear` advances and drops unknown/forged IDs.
   - `clockWithConsiderationRows()` preserves all ranked rows and appends unranked active Considerations without duplicating existing IDs.
2. **Board & Sim (`js/board/pathway-model.test.js`, `js/sim/state.test.js`)**:
   - `pathwayContentFingerprint()` stays identical when `activeConsiderationIds` is empty (no regression on existing saves/tests) and changes deterministically when a Consideration ID is added.
   - `add_consideration` is idempotent, costs 0 AP/Budget/Will, and survives `simSliceFromState` → `applySimSliceToState` and `cloneSimState`.
3. **Server / Fast-Eval (`js/server/fast-eval.test.mjs`, `js/server/quest-world-context.test.mjs`)**:
   - `buildFastPayload("score-pathway", ...)` includes `worldClock` and `activeConsiderations` for both World and Personal quests.
   - `authoritativeQuestContext()` strips any client-forged Consideration text and resolves `considerationIds` strictly against the packaged bank.
   - `sanitizeFast("futurist-consider", ...)` rejects hallucinated `entryId`s and hydrates authoritative bank fields.

### Manual Playtest Scenarios
1. **End-Turn Rhythm**: Start a solo World Quest, invent one pathway, wire it to a crisis, click **End turn** → year advances, Futurist card appears with a cross-domain prediction + tailored question, card dismisses with one click, Consideration persists in the Considerations panel, and wired pathway re-scores cleanly.
2. **Stacking / Combinatorial Memory**: Summon 3 Considerations in a row using `musk-abundance.json` (0 Moves spent, year unchanged) → verify the 2nd and 3rd Considerations reference prior ones where meaningful, no duplicates occur, and button disables cleanly once the `<= year + 3` pool is exhausted (then re-enables after advancing the year).
3. **Feasibility vs Effect Distinction**: Surface a `gameYear + 2` capability milestone → verify `score-pathway` immediately re-scores with the Consideration in context, while `assess-feasibility` still treats that future capability as `not_yet` until the calendar reaches its authored year.
4. **Non-Gaming Check**: Add a pathway that merely mentions a Consideration keyword without changing its mechanism → verify `score-pathway` does not award unearned relief.
5. **Continue / Cloud Persistence**: Reload mid-Quest via Continue → verify `state.considerations` restores intact, the Considerations panel shows all accumulated items, and previously surfaced IDs are not repeated.
6. **Guardrails**: Verify The Futurist is completely hidden in `decisionsApiOnly` mode and during the scripted Tutorial, and does not auto-interrupt Learning Modules.

---

## 9. Deferred to Future Phases (Out of Scope for v1)

- **Phase 2 — Multiplayer & Hotseat Sync**: Replicate `considerations[]` in `js/sim/mp-session.js`, `js/multiplayer/room-bridge.js`, and `js/multiplayer/hotseat-bridge.js` so Friends and Hotseat rooms share Considerations on round-end `year_tick`.
- **Phase 2 — Browse Bank UI**: Allow the player to inspect the active predictions bank directly and choose any prediction to bring to The Futurist ("How might this affect my invention?").
- **Phase 3 — TypeSafe Jev Support**: Pass `activeConsiderations` into `js/sim/jev-decisions.js` (`score-pathway`, `assess-feasibility`, `assess-pathway-feasibility`) and add a typed-`choice` Futurist selector for Free-tier (`decisionsApiOnly`) players.
