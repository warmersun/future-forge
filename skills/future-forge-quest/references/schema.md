# Quest tile schema (`future-forge.quest-tile/v1`)

Canonical name: **`future-forge.quest-tile/v1`**

In the game repo, full docs also live at `docs/quest-tile-schema.md`. This skill reference is enough to author a valid tile.

Authoring recipes for **learning modules** and **sponsors**: `learning-and-sponsor.md`.

Validate (shape errors fail; craft lint prints `WARN <code>` lines after `OK:`; `--strict` fails on any warning):

```bash
npm run validate:quest -- path/to/quest.json --strict
```

## What reaches the player and the AI

Write for the surface, not the file. These are the real clips (`js/game.js`, `js/server/fast-eval.mjs`, `js/brief-beats.js`, `js/tech-why.js`).

| Field | Player surface | AI surface | Clip |
|-------|----------------|------------|------|
| `summary` | Invent banner lede, catalog / Friends cards | `fill-quest-summary` exemplar only | whole, ≤420 |
| `mission.briefMd` | Briefing walkthrough (one card per paragraph, merged to 8), then full brief | Conversational co-inventor `challenge.problem` as plain text | **first 2800 chars** |
| `mission.scene` | Co-inventor opening line; Future Vision fallback | Imagine locale lock; fast-eval `mission.scene` | 600 (fast-eval) |
| `grounding` | — | Every fast-eval call (score, assess, sparks, pose, judge, convergence) and the co-inventor | **first 3000 chars** in fast-eval; 50k in chat |
| `pressure[role].description` | Crisis detail | Idea sparks (240), score-pathway (400) | meaning in the first sentence |
| `mission.suggestedWhy[id]` | Quest-fit hint in the technology picker | — | 120 |
| `spotlight.encourageCopy` | Under the Spotlight chip; synthesized **Your job** card when the brief has none | — | 280 |
| `spotlight.advanceTitle` / `advanceSummary` / `asOf` | Chip tooltip (`advanceSummary`); `whyHere` fallback | **Tutor mode only** (`isLearningModule`): the tutor names the advance after the learner has the story | 200 / 600 / 32 |
| `aiTutorContext` | — | Conversational tutor only (never fast-eval) | 50k |
| `rules` | HUD weather | Fast-eval `mission.rules` | body 280 |
| `resources` | **Start ·** chip; starting Moves / Budget / Goodwill capacity | — | — |
| `trends` / `spotlightTrends` | Look Ahead charts | — | 8 series |
| `companion` | Stage before play, catalog From-line, workshop premise | `sourceConstraint` beside `grounding` (≤500); claim and grants in `sourceInquiry` | pair table in `companion.md` |

**Stored, not shown or read:** `research` (incl. `showToPlayer`), `visionTheme`, `placement.activeFrom` / `activeTo` / `priority`, `tags`, `author`, `license`, `version`. `research` is citation metadata for humans reading the file. Capability truth the AI must respect goes in `grounding`.

## Required

| Field | Notes |
|-------|--------|
| `schema` | `"future-forge.quest-tile/v1"` |
| `kind` | `"quest"` (playable) or `"module"` (learning-path wrapper; not playable). A multi-lesson path ships as one `.ffquest`: the wrapper plus the lesson quests it lists. The kind string `quest-pack` is invalid |
| `globalId` | Valid theme id from game `GLOBALS` / theme list. Use `other` only when the place fits none of the named themes |
| `spotlight.techId` | One valid tech id (`references/tech-ids.md` or `js/data.js` `TECHS`) |
| `mission.suggested` | **Spotlight-first array, 1–5 valid unique tech ids**: `[spotlight.techId, …supporting]`. These are the technologies recommended in the picker. Supporting ids are convergence partners (one aimed at the global meter for act two). Errors: `suggested_spotlight_not_first`, `suggested_too_many` (>5), `suggested_bad_id:<id>`. Duplicates fold. Supporting techs stay offstage in player prose like the spotlight |
| `mission.suggestedWhy` | `{ [techId]: string }` — **one entry per suggested id**, one everyday-words sentence (≤120 chars): what the family could do *here* and which crisis meter label it eases. The technology picker can show this as a Quest-fit hint. Include the meter label verbatim to pass the authoring lint. Family name allowed; no product names. Unknown ids / non-strings dropped; a non-object is rejected (`suggestedWhy_not_object`). Lint: `suggestedWhy_missing:<id>`, `suggestedWhy_no_meter_label:<id>` |
| `mission.briefMd` | Non-empty Markdown (see `brief-template.md`); **The place** and **The bigger problem** required. **Your job** optional. The UI steps paragraphs (see `brief-beats.md`) |
| `title`, `summary`, `spotlight.encourageCopy` | `summary` is the instance, as short as clarity allows (≤420 chars, shown **whole**). `title` is the situation or the place. `encourageCopy` is the outcome. Do **not** name the spotlight or a supporting tech or a sponsor product. See `scene-prose.md` |
| `mission.title`, `mission.place`, `mission.scene` | Scene ≤500 chars; it is the co-inventor's opening line and the Imagine locale lock, so it must stand alone; craft in `scene-prose.md`; everyday words |
| `mission.pressure` | **Structured** crisis meters (below) — flat maps are **rejected** |

Also set: `id`, `title`, `spotlight` fields, years, stakeholder as in the output contract. `research` is citation metadata (never read by the game); `placement` and `visionTheme` are legacy and inert.

## Package-local calendar (v2 envelope)

Top-level `predictionBankId` is optional for ordinary loose/v1 Quests and required for every playable v2 member. It is an exact lowercase bank ID, not a path or URL; include `predictions/<bank-id>.json`. An assumed companion's `premise.bankId` must match it. A module wrapper has no bank binding. Use a `future-forge.predictions/v2` bank inside the `future-forge.quest-package/v2` envelope. The bank can contain capability tracks with authored Use Cases and future societal forecasts. A grant targets either a trend and milestone ID pair or a prediction ID. [Companion grants](companion.md)

Share a bank only when the complete calendar is deliberately shared. Required dependencies must be local; a loose package-bound Quest requires its archive. `packageRef` and `runWorld` are runtime projections, not author-authored alternatives to `predictionBankId`. See `docs/quest-package.md`.

## Personal quests

Set `focus` to `"personal"` when the quest is one person's work, not a local face of a global problem. Then `character` is required and `mission.pressure` uses `livelihood`, `fulfillment`, and `buyIn` only. Full recipe: [personal.md](personal.md). Omitting `focus` keeps the world meters below.

## Crisis meters — `mission.pressure` (required structured)

Dictionary of up to three perspectives. **Only present keys appear on the HUD** and in win/collapse checks. Omit a role for focused / easier quests.

| Key | Perspective |
|-----|-------------|
| `local` | Local harm / mitigation on the ground |
| `global` | Systemic / driver pressure |
| `support` | Trust, legitimacy, public fear |

Each active entry:

| Field | Notes |
|-------|--------|
| `label` | Short HUD name (plain English, 1–3 words, Title Case) |
| `description` | Optional, recommended. 1–3 everyday sentences of what this meter means in this place. Shown in the crisis detail; the AI sees the first 240 chars (idea sparks) / 400 (score-pathway), so the meaning goes in the first sentence. Lint: `pressure_missing_description:<role>` |
| `pressure` | Starting level 0–5. **New tiles:** local **3**, global **2**, support **2**. |
| `pressureRise` | Rise **per calendar year** 0–3. End turn ×1; Wait × `yearsPerTurn`. **New tiles:** local **1**, global **1**, support **0** (time does not grind trust). |
| `winMax` | Hold at or under this after deploy 0–5 (typically **1**) |

Local is more urgent than global (lint `pressure_local_not_hotter`); support rise stays 0 unless trust is meant to rot (lint `pressure_support_rises`). Untreated local 3↑1 hits 5 in 2028. Lint `clock_immediate_collapse` catches meters that start ≥ 5 or hit 5 on turn 1.

```json
"pressure": {
      "local": {
        "label": "Outbreak",
        "description": "The fever pattern is real and invisible while swabs wait on the weekly lab truck.",
        "pressure": 3,
        "pressureRise": 1,
        "winMax": 1
      },
  "support": {
    "label": "Fear",
    "pressure": 2,
    "pressureRise": 0,
    "winMax": 1
  }
}
```

**Do not** use flat maps like `"Outbreak": 2` or separate top-level `pressureRise` / `winMax`.

`description` is **optional and recommended**. Place-specific strain, not the generic local/global/support lecture. Old tiles without it remain valid.

Subset of roles → selection UI shows a **Crisis · Local · Support** chip.

## Optional `resources` (starting Moves, Budget, and Goodwill)

Override town defaults for this Quest only (omit by default). Omitted keys keep game defaults: **3 Moves / year (`apMax: 3`)**, **5 Budget (`startingBudget: 5`, max 10)**, and **3 Goodwill (`startingWill: 3`, max 5)**.

- **Moves (`apMax`):** Refilled on solo year advance (`+1 yr` / `+2 yrs`) or multi-user `End turn →`. Thinking, AI ideation/coaching, browsing, wiring, summoning roadblocks, and removing pathways are always free (0 Moves). Only committing a new emTech, Lobby, R&D boost (once per Pathway), submitting a Roadblock defense, or filing a fact-checked argument uses 1 Move.
- **Budget & Goodwill (`startingBudget`, `startingWill`):** 100% reversible town capacity allocated across active pathways and R&D boosts — removing a pathway immediately returns 100% of its Budget & Goodwill. Easing a crisis role expands Budget capacity (+1, max 10); Lobby (1 Move, 0 Budget) and clearing roadblocks expand Goodwill capacity (+1, max 5).

| Field | Type |
|-------|------|
| `apMax` | integer ≥ 1 (UI label: **Moves**) |
| `startingBudget` | integer 0–10 (UI label: **Budget**) |
| `startingWill` | integer 0–5 (UI label: **Goodwill**) |

```json
"resources": {
  "apMax": 4,
  "startingBudget": 6,
  "startingWill": 4
}
```

Selection UI shows **Start · …** when values differ from defaults (e.g., `Start · Moves 4 · Budget 6 · Goodwill 4`). Tile top-level or under `mission`.

## Optional `rules` (local policy weather)

Omit when unused. 1–3 named local rules already on the books in this place (a contract, lock, quota, or ban the scene is living under). Lobby can write more during play; a rule **does not drop crisis meters**.

| Field | Notes |
|-------|--------|
| `id` | Unique slug ≤48 |
| `kind` | `regulation` \| `law` \| `policy` \| `ban` (`contract` aliases to `policy`) |
| `label` | Short HUD name ≤80 |
| `body` | Optional. 1–3 everyday sentences of what the rule does *here* ≤400 |
| `effects` | Optional array of `share-required`, `eval-required`, `backlash`. Unknown ids fail validation. |

```json
"rules": [
  {
    "id": "override-lock",
    "kind": "policy",
    "label": "Override lock",
    "body": "Risk office grayed human overrides after extra laparotomies drove the liability score.",
    "effects": ["eval-required", "backlash"]
  }
]
```

Tile top-level or under `mission`. Empty array rejected — omit the key.

Side effect: any authored rule marks the Quest as having its own policy weather, which switches off the default theme backlash on the `automation` / `rogue-si` themes (`js/sim/policy-rules.js`). Author a rule because the place lives under it, not to tune backlash.

## Optional `trends` / `spotlightTrends` (Wait charts)

Plottable exponential series for the Wait overlay. Full schema: game `docs/capability-trend-schema.md` or skill **`future-forge-trends`**.

| Field | Notes |
|-------|--------|
| `trends` | Array (max 8) of capability-trend objects (`techId`, `name`, `summary`, `capability`, `unit`, `compounding`, `anchor`, `milestones`, …). Nested `schema` optional. Overrides catalog by `id`. |
| `spotlightTrends` | String ids to badge. May refer to catalog or embedded ids (dangling catalog refs OK at validate time). |

Markdown **`grounding`** stays AI SoT prose — it is **not** a substitute for chart data. Prefer authoring plottable tiles with `future-forge-trends`, then either publish to warmersun or embed here.

```json
"trends": [
  {
    "id": "gene-seq-cost-per-genome",
    "techId": "gene-sequencing",
    "name": "Cost per human genome",
    "summary": "…",
    "capability": "Affordable whole-genome sequencing",
    "unit": "USD / genome",
    "compounding": { "kind": "halving", "periodYears": 1.5 },
    "anchor": { "date": "2015-01-01", "value": 4000 },
    "milestones": [
      { "label": "$1,000 genome", "date": "2014", "value": 1000, "status": "reached" }
    ]
  }
],
"spotlightTrends": ["gene-seq-cost-per-genome"]
```

## Optional `ontology` (lanes 1–2, no model call)

Omit the key and the board still fills lanes 1–2 from `grounding` plus the catalog. When present, `ontology` is an array of `{ techId, capability?, trendSummary?, milestones[] }`. Each milestone is `{ year, label, status: "reached"|"predicted", useCases[] }`. `techId` must be a catalog id. An empty array is invalid (`ontology_empty`). An unknown id is `ontology_unknown_tech:<id>`. A predicted milestone stays predicted when the quest year passes it. The wire only changes from dashed to solid.

## Optional `grounding` (AI source of truth)

Free-text / Markdown for **authoritative capability context**. When present, Future Forge injects it into co-inventor, claim-timing assess, challenge pose/coach/judge, art-of-the-possible, etc. Prefer over generic model assumptions.

**Only the first 3000 characters reach fast-eval** (score, assess, sparks, pose, judge, convergence — `js/server/fast-eval.mjs` `GROUNDING_CAP`). Keep grounding tight, and make sure `## Honest limits` starts inside that window: the limits are the only lines that can turn a timing light red. Lint: `grounding_missing`, `grounding_limits_past_clip:<offset>`, `grounding_limits_missing`, `grounding_unknown_heading:<h>`.

**Guidance only — not schema-enforced.** Full writing guide: **`grounding-template.md`**.

Causal chain (meaning, not required field order):

```
emTech → product category → capabilities → trends → predictions
  → milestones → use cases → applications
```

emTech alone is usually too broad; **product category** is the focus unit. Unlocks and applications sit under that category. Learner invent = **apply** those use cases locally.

Recommended structure (omit thin sections; may merge Trends+Predictions or Unlocks+Applications):

```markdown
## Technology
- **emTech:** …
- **Product category:** …

## Capabilities
…

## Trends & predictions
…

## Milestone
…

## Unlocks Use Case(s)
…

## Applications
…

## Honest limits
…
```

- Type: string. Non-strings rejected.
- Tile top-level or under `mission`.
- Soft safety ceiling ~50k chars (conversational chat only; fast-eval reads 3000).
- Tutor-only material (discourse maps, debate framings, SEQUENCE) belongs in `aiTutorContext`, not here.
- Sponsors may name a product under Milestone as category evidence; invent still targets category-level applications (see `learning-and-sponsor.md`).

## Optional learning module + AI tutor mode

| Field | Type | Notes |
|-------|------|--------|
| `isLearningModule` | boolean | `true` → solo invent starts on the visual briefing; Co-Inventor uses the **tutor** system prompt when opened. **A learning module with no `access` field defaults to `access: "account"`** (sign-in required on the hosted catalog) |
| `aiTutorContext` | string | **Hidden** curriculum notes for the AI only — never shown wholesale to the player. Reaches the conversational tutor only (never fast-eval). May include Markdown **resource links** and **illustration** URLs for the tutor to re-emit in chat (see `learning-and-sponsor.md`) |
| `module` | non-empty string | Module **title** (display + catalog group key; max 80 chars) |
| `lesson` | integer ≥ 1 | Lesson index (display). **Set together with `totalLessons`** — a lone `lesson` paints no progress bar (lint `learning_lesson_without_total`) |
| `totalLessons` | integer ≥ 1 | Denominator for `Lesson X/Y`; must agree with the module wrapper |
| `spotlight.advanceTitle` / `advanceSummary` / `asOf` | strings | On learning quests the tutor receives these as `spotlightAdvance` and names the real advance, its family, and its curve **after** the learner has the story. Fill them honestly |

Progress UI label format: **`Open-weight AI · Lesson 1/3`** (module title first). Selection chip: **Learn · Open-weight AI · Lesson 1/3**.

Tutor style (enforced by server prompt when `isLearningModule` is true):

- One current idea per reply as a short teaching paragraph (analogy + one mechanism); full sentences.
- Do not quiz the learner; let them ask questions (learner-driven). Answer the question they asked — SEQUENCE does not block a later idea.
- Explain concepts/terms a typical high-school senior may not know on first use.
- Scaffold inventing; do not dump full solutions.
- Use `aiTutorContext` as hidden teaching plan; use `grounding` for capability truth (product-category chain; see `grounding-template.md`).
- Player-facing tutor messages support safe Markdown: **clickable https links** and **inline https images** (`[title](url)`, `![alt](url)`). Stock materials in `aiTutorContext`. **Explain first**, then at most one matching lesson page — never a URL alone, never a page rewrite, never send the learner away to invent.
- No full module unlock/sequencing yet — progress is display-only.
- On learning quests the tutor names the spotlight advance (from `spotlight.advanceTitle/advanceSummary/asOf`) once the learner has the story — never before, never as the answer to invent.

```json
"isLearningModule": true,
"aiTutorContext": "LESSON GOAL: …\nSEQUENCE: 1) …\nRESOURCES:\n- [Primer](https://example.org/primer)\nILLUSTRATIONS:\n- ![Stack diagram](https://example.org/diagram.png)\nNever paste this wholesale to the player.",
"module": "Open-weight AI for classrooms",
"lesson": 1,
"totalLessons": 3
```

## Optional `briefBeats` (authored walkthrough)

Omit when unused. The engine already derives a walkthrough from `briefMd`. Author beats for tighter captions, shipped stills (`imageUrl`), or live prompts (`imagePrompt`). Full rules: **`brief-beats.md`**.

| Field | Notes |
|-------|--------|
| `briefBeats` | Array, 3–8 objects. Tile top-level or under `mission`. Invalid arrays **fail** validation. |

Each beat:

| Field | Notes |
|-------|--------|
| `id` | Unique slug ≤40 |
| `role` | Optional: `job` \| `place` \| `strain` \| `hint` \| `other` |
| `title` | Player kicker ≤60 |
| `bodyMd` | Caption ≤500 chars; no new facts vs `briefMd` |
| `imageUrl` | Optional `https://…` or `assets/…` still (`jpg`/`png`/`webp`). Walk shows it immediately — no Imagine wait |
| `imagePrompt` | Optional ≤400; live generate only when `imageUrl` is omitted |

`briefMd` remains required. Captions must not contradict the essay.

## Optional sponsor attribution (display only)

| Field | Type | Notes |
|-------|------|--------|
| `sponsorName` | string | Shown as “Sponsored by …” |
| `sponsorBanner` | string | Plain-text **tagline** only — **not** an image URL |

- Display-only: no scoring, feasibility, or AI behavior change.
- Put capability truth in **`grounding`** (product category chain; product may evidence Milestone).
- Players invent an **application** of unlocked use cases; **naming a sponsored product is not a valid solution**.

```json
"sponsorName": "Moonshot.ai",
"sponsorBanner": "Kimi K3 open weights — invent the local application"
```

Selection chip: **Sponsored · {name}**.

## Other common fields

| Field | Notes |
|-------|--------|
| `mission.startYear`, `collapseYear`, `yearsPerTurn` | Calendar (HUD fail year, Wait size, economy clock). `startYear` may be any year the place needs; 2026 in examples is the usual present |
| `mission.stakeholder` | Named role; shown on the invent banner and pre-fills the how-it-works scaffold; sent to idea sparks |
| `research` | Citation metadata for humans: `topic`, `bullets`, `sources` (`https` objects `{ title, url, accessed }`). **Nothing in the game reads it**, including `showToPlayer`. Omit `sources` rather than emit `[]` (lint `research_sources_empty`, `research_sources_missing`, `research_source_not_https`, `research_source_placeholder`) |
| `placement.mode` | Legacy, inert (`replace-daily` \| `alongside` \| `library-only`); imports always land in the Library |
| `titleImageUrl` | Optional `https://…` or `assets/…jpg\|png\|webp`. The companion stage uses it as the full-bleed background behind the claim. Omit it and the stage uses the theme postcard |
| `author`, `tags`, `license`, `createdAt`, `version`, `mission.visionTheme` | Stored, never shown or read |

`license` and `author` are the author's choice. Any license is allowed, including a license that is not the GNU GPL, or all rights reserved. Put the copyright notice in `author`. `license` is kept up to 2000 characters. The Future Forge program is GPL version 3 or later, and that license does not apply to the tile, the package, or lesson pages in the package. `"MIT"` in examples is one allowed choice, not a requirement.

## Field placement

Optional fields (`resources`, `rules`, `grounding`, learning fields, sponsor fields, `briefBeats`, `titleImageUrl`) may sit at **tile top level** or under **`mission`**. Validation accepts both; runtime copies onto the mission.

## Craft lint (warnings; `--strict` fails)

| Field | Codes |
|-------|-------|
| Player text (`title`, `summary`, `scene`, `encourageCopy`, `briefMd`, beats) | `do_not_say:<field>:<word>`, `template_placeholder:<field>` |
| `briefMd` | `brief_missing_section:place`, `brief_missing_section:strain`, `brief_cards_over_cap:<n>`, `brief_ai_clip:<chars>` |
| `pressure` | `pressure_support_rises`, `pressure_local_not_hotter`, `pressure_missing_description:<role>` |
| `resources` & clock | `resources_over_cap`, `resources_spotlight_unaffordable:<techId>`, `clock_immediate_collapse:<role|years>` |
| `grounding` | `grounding_missing`, `grounding_limits_past_clip:<offset>`, `grounding_limits_missing`, `grounding_unknown_heading:<h>` |
| `research` | `research_sources_empty`, `research_sources_missing`, `research_source_not_https:<url>`, `research_source_placeholder:<url>` |
| `suggestedWhy` | `suggestedWhy_missing:<id>`, `suggestedWhy_no_meter_label:<id>` |
| Learning | `learning_lesson_without_total`, `learning_no_tutor_context` |
| `companion` | `companion_author_as_sponsor`, `companion_source_not_in_research`, `companion_invitation_not_in_quest`, `companion_limits_thin`, `companion_exploration_missing`. Field rules: `companion.md` |

Ship with zero warnings, or name each remaining warning and why in the hand-off.

## Invalid / rejected patterns

- Flat pressure maps or separate `pressureRise` / `winMax` objects at mission root for new tiles  
- `suggested` without the spotlight at index 0, more than 5 ids, or unknown ids  
- Non-string `grounding` / `aiTutorContext` / sponsor fields  
- Non-boolean `isLearningModule`  
- Non-string or empty `module` (must be a non-empty title string)
- Non-positive-integer `lesson` / `totalLessons`  
- `kind: "quest-pack"` (invalid kind; a multi-lesson path is `kind: "module"` inside one `.ffquest`, not a second packaging format)
- `briefBeats` that is not a 3–8 array of valid beat objects (omit the key instead)

## Optional `kind: "module"` (path wrapper)

Not playable. Groups lesson quests in the catalog. First panel is the path **summary**, then drill into lessons. Sponsored wrappers show under **Sponsored**.

| Field | Notes |
|-------|--------|
| `kind` | `"module"` |
| `id`, `title`, `summary` | Path title + instance or outcome (2–3 short sentences, ≤420 chars; no product riddle) |
| `globalId` | Valid theme id, including `other` when no named theme fits |
| `module` | Same title string as the lesson files (defaults to `title`) |
| `lessons` | Array of lesson quest `id`s, display order, ≥1 (slugified like quest `id`s; join key for the catalog) |
| `totalLessons` | Optional; defaults to `lessons.length` |
| `overviewMd` | Optional Markdown: what you invent across the path |
| `coverImageUrl` | Optional `https://…` or `assets/…jpg\|png\|webp` |
| `spotlight` | Optional; if present, `techId` must be valid |
| `sponsorName` / `sponsorBanner` | Optional; same rules as quest tiles |

No `mission` / `pressure` / `briefMd`. Each listed lesson is still a full `kind: "quest"` file.  
