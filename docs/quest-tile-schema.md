# Quest tile schema (`future-forge.quest-tile/v1`)

Portable **Spotlight Quest** files for Future Forge.

| Channel | How tiles get in |
|---------|------------------|
| **Sponsored / Learning** | Official catalog on **warmersun.com** (`/quests/catalog.json`); the server downloads them |
| **Library** | Local `quests/` folder or browser **Import Quest…** |

## Pedagogy

1. Research a **real recent emTech advance**.
2. Write a **fictive** local crisis shaped so that technology’s new capability is a natural invent target.
3. Set **`suggested`** to the spotlight tech id first, then 0–4 supporting emTechs (convergence partners for act two), each with a `suggestedWhy`.
4. Put the long learner-facing text in **`mission.briefMd`** (Markdown). The invent screen **steps** that brief one short paragraph at a time (optional authored `briefBeats` for tighter captions).

## Browser import

**JSON only.** Validate with:

```bash
npm run validate:quest -- path/to/quest.json
```

## Minimal shape

See `test/fixtures/quests/spotlight-gene-seq.json`.

Required:

| Field | Notes |
|-------|--------|
| `schema` | `"future-forge.quest-tile/v1"` |
| `kind` | `"quest"` (playable) or `"module"` (learning-path wrapper). Packs not supported |
| `globalId` | Must match a theme in `js/data.js` `GLOBALS` |
| `spotlight.techId` | Must match `TECHS` id |
| `mission.suggested` | Spotlight-first array, 1–5 valid unique tech ids: `[spotlight.techId, …supporting]`. The spotlight must be index 0 (`suggested_spotlight_not_first`); unknown ids fail (`suggested_bad_id:<id>`); more than 5 fails (`suggested_too_many`). These are the technologies recommended in the picker. |
| `mission.suggestedWhy` | Optional `{ [techId]: string }`. One everyday-words sentence (≤120 chars) per suggested id: what that family could do in *this* place and which crisis meter label it eases. The technology picker can show this as a Quest-fit hint. When absent, the picker uses the technology summary. Unknown ids and non-strings are dropped; a non-object is a validation error. |
| `mission.briefMd` | Non-empty Markdown brief |
| `title`, `summary` | `summary` is required (≤420 chars). The **instance** of the global problem, as short as clarity allows. Shown whole on the invent banner and every catalog card. Naming the applicable emTech is allowed. |
| `mission.title`, `mission.place`, `mission.scene` | Scene = plain-text design-challenge lede (≤500 chars; craft in `skills/future-forge-quest/references/scene-prose.md` / `js/scene-prose.js`) |

Optional: `placement.mode` (legacy: `replace-daily` | `alongside` | `library-only` — daily/focus UI removed; imports always go to the Library catalog), `access`, `research`, `author`, `tags`, `resources`, `grounding`, `briefBeats`, learning-module fields, sponsor fields below.

### Access (`access`)

Per-tile Cloud gate. A string, one of `open`, `account`, or `paid`. Any other string fails validation (`access_invalid`). A non-string fails (`access_not_string`). The field may sit on the tile or under `mission`.

| Value | Hosted catalog |
|-------|----------------|
| `open` | No account. This is the default when the field is omitted and the tile is not a learning module. |
| `account` | A signed-in learner. This is the default when the field is omitted on a learning module (`isLearningModule: true`), and on a remote learning tile that leaves `access` unset. |
| `paid` | The Content plan. That subscription is coming later ($48 USD/month or $480 USD/year, with a 3-day free trial). Today the public site still serves catalog content with a sign-in. |

A companion tile requires an explicit `access`. See Optional `companion` below. Sponsored tiles that should stay free of the Content plan set `access: "account"` and `entitlement: "catalog.free"`.

### What reaches the player and the AI (and what does not)

| Field | Player surface | AI surface | Clip |
|-------|----------------|------------|------|
| `summary` | Invent banner lede, catalog / Friends cards | `fill-quest-summary` exemplar only | whole, ≤420 |
| `mission.briefMd` | Briefing walkthrough (one card per paragraph, merged to 8), then full brief | Conversational co-inventor `challenge.problem` as plain text | **first 2800 chars** |
| `mission.scene` | Co-inventor opening line; Future Vision fallback | Imagine locale lock; fast-eval `mission.scene` | 600 (fast-eval) |
| `grounding` | — | Every fast-eval call (score, assess, sparks, pose, judge) and the co-inventor | **first 3000 chars** in fast-eval; 50k in chat |
| `pressure[role].description` | Crisis detail | Idea sparks (240), score-pathway (400) | put the meaning in the first sentence |
| `mission.suggestedWhy[id]` | Quest-fit hint in the technology picker | — | 120 |
| `spotlight.encourageCopy` | Under the Spotlight chip; synthesized **Your job** card when the brief has none | — | 280 |
| `spotlight.advanceTitle` / `advanceSummary` / `asOf` | Chip tooltip (`advanceSummary`) | **Tutor mode only** (`isLearningModule`): the tutor names the advance after the learner has the story | 200 / 600 / 32 |
| `aiTutorContext` | — | Conversational tutor only (not fast-eval) | 50k |
| `rules` | HUD weather | Fast-eval `mission.rules` | body 280 |
| `research`, `visionTheme`, `placement.*`, `tags`, `author`, `license`, `version` | — | — | stored, not shown or read |
| `companion` | Stage before play, catalog From-line, workshop premise | `sourceConstraint` ≤500 beside `grounding`; claim and grants in `sourceInquiry` | see below |

`research` is citation metadata for humans reading the file. Capability truth the AI must respect goes in `grounding`.

### Optional `companion`

Omit the key and the quest is ordinary. One source and one move. The invitation is the question the player sees before play. `sponsorName` stays funding credit. A speaker, show, author, or publication is never stored as `sponsorName`. The object is rejected on `kind: "module"`.

`medium`: `podcast` | `post` | `article` | `video` | `talk` | `paper` | `other`. A podcast requires `source.show`, `source.title`, `source.url`, `source.cue` (`H:MM:SS` or `M:SS`), and `source.speaker`. Other media require `source.title`, `source.url`, and `source.author` or `source.publication`. URLs are `https` only.

| Move | `evidence.status` | Also required |
|------|-------------------|---------------|
| `milestone` | `demonstrated`, `inferred`, `disputed` | — |
| `trend` | `inferred`, `proposed`, `disputed` | `evidence.scope` ≤160 |
| `idea` | `proposed`, `inferred`, `disputed` | — |
| `opinion` | `proposed`, `inferred`, `disputed` | — |
| `prediction` | `prediction` only | `evidence.horizon` ≤40 |

Also required: `claim` ≤280, `evidence.limits` 40–400, `evidence.reviewed` (`YYYY-MM-DD`), `invitation` ≤280, and an explicit tile `access`. Optional `quote` ≤240 requires `interpretation` ≤280 and a `claim` that differs from the quote. `collaboration` is `independent` (the default when omitted) or `co-produced` (requires `partnerName`).

Optional `exploration` (version integer `1`) adds `focus`, `bridge`, `premise` (`assumed` or `evidence-grounded`), `pressureLinks`, four critic `challenges`, and `reflectionPrompt`. An assumed premise names `bankId` and one to three grants (`predictionId`, `scope`, `limits`). The bank row supplies the year and the capability. `exploration` is not on the public catalog slice. Authoring detail and lint codes: `skills/future-forge-quest/references/companion.md`. Worked tile: `test/fixtures/quests/companion-moonshots-304.json`. Bank fixture: `test/fixtures/predictions/companion-dock-test.json`.

### Craft lint

`npm run validate:quest -- <file>` prints `WARN <code>` lines after `OK:` for craft rules the schema cannot enforce (tech named in player text, legacy brief headings, word counts, pressure defaults, spotlight affordability, capacity bounds, immediate clock collapse, missing grounding, template placeholders, …). `--strict` turns warnings into a failing exit. Library tiles should be `--strict` clean.

### Optional `briefBeats` (authored walkthrough)

The UI derives a stepped briefing from `briefMd` headings and paragraphs and swaps a still on Future Vision with each caption. **Omit this key** for that default. Author 3–8 beats when captions should be tighter than the essay, you want shipped stills (`imageUrl`), or live prompts (`imagePrompt`).

| Field | Notes |
|-------|--------|
| `id` | Unique slug ≤40 |
| `role` | Optional: `job` \| `place` \| `strain` \| `hint` \| `other` |
| `title` | Player kicker ≤60 |
| `bodyMd` | Caption ≤500 chars; no new facts vs `briefMd` |
| `imageUrl` | Optional `https://…` or bundled `assets/…jpg\|png\|webp`. Walk shows it immediately (no Imagine) |
| `imagePrompt` | Optional ≤400; used only when `imageUrl` is omitted |

Invalid arrays fail `validate:quest`. `briefMd` stays required. Authoring guide: `skills/future-forge-quest/references/brief-beats.md`.

### Optional sponsor attribution (display only)

For sponsored Quests. **Text only** — no images. Does not change scoring, feasibility, win conditions, or AI prompts.

| Field | Type | Notes |
|-------|------|--------|
| `sponsorName` | string | Organization or product line shown as “Sponsored by …” |
| `sponsorBanner` | string | Optional short **tagline** under the label (plain text, not a URL/image) |

Sponsors should put capability truth in **`grounding`** along the chain (product category, milestones, unlocks → applications). A named product may evidence a **product-category milestone**; unlocks stay category-level. Players must still invent a local **application**; **simply naming a sponsored product is not a valid solution**.

```json
"sponsorName": "Acme Robotics",
"sponsorBanner": "Open edge autonomy kit — invent the local application",
"grounding": "## Technology\n…"
```

Shows on invent banner and as a **Sponsored · …** chip on selection UIs.

### Optional learning module + AI tutor mode

Marks a Quest as part of a learning path and switches the solo **AI Co-Inventor** into **tutor mode**. Full module packs, unlocking, and auto-sequencing are **not** in this version — only flags, hidden tutor notes, ordered lessons, and **local** completion progress (browser `localStorage`; segment bar UI).

| Field | Type | Notes |
|-------|------|--------|
| `isLearningModule` | boolean | When `true`, invent starts on the visual briefing; opening Co-Inventor uses the **tutor** system prompt |
| `aiTutorContext` | string | **Hidden** curriculum notes for the AI only — never shown wholesale in the player UI. May include Markdown **resource links** and **illustration** URLs for the tutor to re-emit in chat |
| `module` | non-empty string | Module **title** for display and catalog grouping (max 80 chars) |
| `lesson` | integer ≥ 1 | Lesson index for display |
| `totalLessons` | integer ≥ 1 | Denominator for “Lesson X/Y” |

All fields optional. Tile top-level or under `mission` (same as `grounding`).

When `isLearningModule` is true:

- Tutor prompt: one current idea per reply as a short teaching paragraph (analogy + one mechanism), full sentences, no default quizzes, answer the question they asked, explain high-school-unfamiliar terms on first use; guide inventing without dumping full solutions.
- `aiTutorContext` is injected into the AI payload as authoritative teaching notes (with `grounding` still used for capability truth when present).
- Tutor chat bubbles render safe Markdown: **clickable https links** and **inline https images** (`[title](url)`, `![alt](url)`). Authors stock readings/diagrams in `aiTutorContext`. The tutor **answers first**, then offers at most one matching lesson page when the next SEQUENCE idea or a misconception needs the textbook (not a first-turn dump, not a URL with no spoken answer).
- Progress fields, when present, drive a **module title + segment bar** on the invent screen and Learning catalog (one segment per lesson; filled segments = completed on this device). Selection chips show **Learn · {module title}**.
- Learning quests start on the **visual briefing** (Future Vision walk). A **tutor session** is ready when they open Co-Inventor (Tutoring badge). Learner can **End tutoring** / **Resume tutoring**; the AI may set `endTutoring: true` when the invent gate is met.

When `isLearningModule` is absent or false, Co-Inventor stays in normal invention-assistant mode (assistant chat still supports the same Markdown rendering).

### Optional `kind: "module"` (path wrapper)

A **module** is not a playable Quest. It groups lesson tiles in the catalog: one card, **summary panel first**, then drill into lessons. Sponsored modules show under **Sponsored** (not also Learning). Local `quests/` copies still land in Library until published to the remote catalog.

| Field | Notes |
|-------|--------|
| `kind` | `"module"` |
| `id`, `title`, `summary` | Path title + plain-language job (2–3 short sentences, ≤420 chars) |
| `globalId` | Theme id |
| `module` | Same title string as the lesson files |
| `lessons` | Lesson quest ids, display order |
| `totalLessons` | Optional; defaults to `lessons.length` |
| `overviewMd` | Optional Markdown path overview |
| `coverImageUrl` | Optional `https://…` or `assets/…` still |
| `sponsorName` / `sponsorBanner` | Optional; same text-only rules |

No `mission` / pressure / `briefMd`. Each listed lesson remains a full `kind: "quest"` tile. `kind: "quest-pack"` is still rejected.

Developer inspect on a lesson shows **Briefing beats** (authored stills + captions, or derived from `briefMd`) after Player brief.

```json
"isLearningModule": true,
"aiTutorContext": "Lesson goal: local sensors before full AI stack.\nRESOURCES:\n- [Sensor primer](https://example.org/sensors)\nILLUSTRATIONS:\n- ![Power budget sketch](https://example.org/power.png)\nCheck they name power and trust constraints before suggesting models.",
"module": "Sensors before models",
"lesson": 2,
"totalLessons": 5
```

### Optional `grounding` (AI source of truth)

Free-text (Markdown OK) that supplies **authoritative context** for this Quest. When present, Future Forge passes it to AI paths that need capability truth — **co-inventor** (chat, spark, stack, drafts, art-of-the-possible, SIT/SCAMPER, fill other side), **claim-timing assess**, and **challenge pose / coach / draft / judge** — which should treat it as source-of-truth along the grounding chain (product category, capabilities, trends/predictions, milestones, unlocked use cases → inventable applications).

- Optional — omit for unchanged AI behavior.
- Type: string. Non-strings are rejected by validation.
- No product length limit (a large safety ceiling may still apply in code).
- **Guidance only — not schema-enforced.** Full authoring guide: `skills/future-forge-quest/references/grounding-template.md`.

Causal chain:

```
emTech → product category → capabilities → trends → predictions
  → milestones → use cases → applications
```

emTech alone is usually too broad; scope unlocks and applications to a **product category** the emTech enables. Learner invent = **apply** those use cases in the fictive place.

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

Example:

```json
"grounding": "## Technology\n- **emTech:** gene-sequencing\n- **Product category:** Portable / clinic-rugged same-shift pathogen sequencers\n\n## Capabilities\nSame-shift provisional pathogen reads on rugged desktop sequencers when workflow, power, and trained staff exist.\n\n## Trends & predictions\nTime-to-read and ruggedness improve; reagent cost falls. Forecast (not lock): same-shift reads become more routine at small posts through the late 2020s where power and training hold.\n\n## Milestone\nField and clinic sequencing cost/time improvements (~2024–2026) make on-site reads realistic for small posts.\n\n## Unlocks Use Case(s)\nLocal sample-to-read workflows; triage and isolation decisions without waiting on a capital lab truck.\n\n## Applications\nClinic sample-to-isolation protocols; shift-handoff pathogen boards — invent the local system.\n\n## Honest limits\nPower and cold chain after dusk; thin staffing; pilot language only for 2026."
```

May sit at tile top level or under `mission`; both are accepted. Copied onto the runtime mission as `mission.grounding`.

### Optional capability trends (Wait charts)

Quests may attach **plottable** exponential series for the Wait overlay, and spotlight some of them.

| Field | Type | Notes |
|-------|------|--------|
| `trends` | array of capability-trend objects | Max 8; each validated as `future-forge.capability-trend/v2` (nested `schema` optional). Overrides catalog rows with the same `id`. |
| `spotlightTrends` | string[] | Trend ids to badge as spotlighted. May refer to catalog ids **or** embedded `trends[]` ids (dangling catalog refs OK at validate time). |

See `docs/capability-trend-schema.md`. Markdown `grounding` remains AI source-of-truth prose — it is **not** a substitute for chart data.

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

### Crisis meters (`mission.pressure`) — required structured form

Quest tiles **must** use **structured** crisis meters (flat maps are rejected by `validate:quest`). Dictionary of up to three perspectives. **Only present keys are active** on the HUD and in win/collapse checks. Omit a key to leave that perspective off the board (easier / focused learning modules).

| Key | Perspective |
|-----|-------------|
| `local` | Local mitigation / harm on the ground |
| `global` | Systemic / global-scale pressure |
| `support` | Support, trust, legitimacy, public fear |

A personal quest sets `focus: "personal"` and uses a different set. Do not mix the sets (`pressure_mixed_focus`).

| Key | Perspective |
|-----|-------------|
| `livelihood` | Personal runway. At 5 they cannot cover necessities. New tiles: 3, rise 1, hold at 1. |
| `fulfillment` | Match to skills and interests. New tiles: 2, rise 0, hold at 1. |
| `buyIn` | Whether an in-house move can get a yes, given `character.standing`. New tiles: 2, rise 0, hold at 1. |

`character` is required when `focus` is `personal`: `name`, `role`, `standing` (`worker` \| `lead` \| `manager`), `skills`, `interests`, `situation`. Authoring recipe: `skills/future-forge-quest/references/personal.md`.

Each active entry:

| Field | Notes |
|-------|--------|
| `label` | Short HUD name (e.g. `"Outbreak"`) |
| `description` | Optional. 1–3 everyday sentences of what this meter means *here* (same voice as brief **What’s strained**). Omitted / empty defaults to `""` — old tiles stay valid. Soft-clipped at ~400 chars. Shown on crisis tile details and passed to AI eval when non-empty. |
| `pressure` | Starting level 0–5. **New tiles:** local **3**, global **2**, support **2**. |
| `pressureRise` | Rise **per calendar year** (0–3). End turn applies it once; Wait applies it `yearsPerTurn` times. **New tiles:** local **1**, global **1**, support **0**. |
| `winMax` | Goal: hold at or under this after deploy (0–5; typically **1**) |

Local is more urgent than global. Support rise 0: time does not grind trust. Untreated local 3↑1 hits 5 in 2028.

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

This Quest shows **only Outbreak and Fear** on the crisis HUD — no third meter. Win only requires those two goals.

When the structured form uses a **subset** of the three roles, selection UI shows a **Crisis · Local · Support** chip so learners see which perspectives are on the board before play.

Internal scenario seeds still store ordered `pressureKeys` labels (`[local, global, support]`); `buildLocalScenarioVariants` maps them into this structured shape at runtime.

### Optional `resources` (starting Moves, Budget, and Goodwill)

Override solo (and Friends invent) starting guardrails for this Quest only (omit by default). Omitted fields keep the global defaults from `js/data.js` `GAME` (`apMax: 3` Moves, `startingBudget: 5`, `startingWill: 3` Goodwill).

Budget and Goodwill are **100% reversible town capacities** allocated across active pathways and R&D boosts (removing a pathway returns 100% immediately). A scored pathway that eases a crisis role expands Budget capacity (+1, max 10); Lobby (1 Move, 0 Budget) and clearing roadblocks expand Goodwill capacity (+1, max 5). Thinking and AI brainstorming are always free (0 Moves).

| Field | Notes |
|-------|--------|
| `apMax` | Moves per year/turn (integer ≥ 1; default 3) |
| `startingBudget` | Starting Budget capacity (integer 0–10; default 5) |
| `startingWill` | Starting Goodwill capacity (integer 0–5; default 3) |

All three fields are optional. Only present keys override. Negative values, non-numbers, and non-integers are rejected by validation.

```json
"resources": {
  "apMax": 4,
  "startingBudget": 8,
  "startingWill": 5
}
```

Partial example (easier budget/will, default AP):

```json
"resources": {
  "startingBudget": 9,
  "startingWill": 5
}
```

When any value differs from the global default, selection UI (theme pick, daily/focus, External list, import library, Friends mission pick) shows a **Start · …** chip so learners see the adjusted start before they start.

### Optional `rules` (local policy weather)

Omit when unused. 1–3 named local rules already on the books (a lock, quota, or ban the scene is living under). Lobby can write more during play. A rule **does not drop crisis meters**.

| Field | Notes |
|-------|--------|
| `id` | Unique slug |
| `kind` | `regulation` \| `law` \| `policy` \| `ban` |
| `label` | Short HUD name |
| `body` | Optional. What the rule does here |
| `effects` | Optional: `share-required`, `eval-required`, `backlash` |

## Markdown subset (rendered in the Library / Quest UI)

Headings `#`–`###`, paragraphs, `**bold**`, `*italic*`, lists, `https?` links. No raw HTML, images, or scripts.

## License and copyright

`license` and `author` are the author's own terms. Any license is allowed, including one that is not the GNU GPL, or all rights reserved. The Future Forge program is GPL version 3 or later. That license does not apply to a quest tile, a quest package, or the lesson pages in a package. Playing the quest, or shipping it beside the program, does not relicense it.

`license` is stored as written, up to 2000 characters. `author` is stored as given and is the place for the copyright notice. Neither field is shown to the player or read by the AI.

Example tiles in this repo that say `"license": "MIT"` stay MIT. The portable authoring skill under `skills/future-forge-quest/` is MIT. Those are examples of an author-chosen license, not a requirement.
