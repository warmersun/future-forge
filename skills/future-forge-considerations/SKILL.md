---
name: future-forge-considerations
license: MIT
description: Use when authoring or reviewing Future Forge Consideration decks for playable Quests or standalone scenarios.
---

# Future Forge Considerations author

## Overview

A Consideration is **a possible change in how people live, work, pay or decide** that puts an assumption in a new light. The forecast is the evidence; the implication is yours. Do the reasoning once at authoring time.

This skill supports **two modes**:

1. **Playable Quest Mode (Sections 1–5):** write a validated `future-forge.considerations/v1` deck bound to one playable Quest. Play retrieves unseen cards, never generates them live.
2. **Scenario or Interest Mode (Section 6, no Quest required):** write a standalone `future-forge.scenario-considerations/v1` deck grounded in any Future Forge prediction bank for a real-world scenario, role, decision, or topic of interest.

## When to use

Use this for new Quest decks, filling Quest gaps, reviewing a collection, rebinding after a calendar or Quest change, **or** exploring what dated forecasts could shift around a standalone scenario or area of interest without building a Quest. For a new playable scenario use the [Quest skill](../future-forge-quest/SKILL.md); for new evidence use the [predictions skill](../future-forge-predictions/SKILL.md). To turn a completed Consideration deck (Quest **or** Scenario) into a standalone interactive layered non-fiction essay, use [future-forge-to-oom-essay](../future-forge-to-oom-essay/SKILL.md). Do not rewrite either input to make a card pass.

## 1. Inventory the requested scope

Work from a Future Forge checkout. Let `SRC` be the source root containing `quests/`, `predictions/` and, when present, `considerations/`. Use `SRC=.` for this repository. Run commands from the checkout, even for an external source root.

```sh
SRC=.
node scripts/validate-considerations.mjs "$SRC"
```

- **One Quest:** find the JSON document by its top-level `id`, not its filename. Confirm the requested Quest, its bank and any existing deck. Leave unrelated decks alone.
- **Many Quests:** inventory the selected tile IDs, filenames, bank IDs, playable years, existing decks and gaps. Skip `kind: "module"` wrappers, not their lessons. Treat each lesson as its own Quest. For a gap-fill, preserve completed decks. Keep a per-Quest checklist and process in batches; share a bank index but not stock prose. Reconcile the final list with the original scope.
- **Ownership:** prefer a separate `considerations/<questId>.json` file. Use the tile ID even if the Quest filename differs. Alternatively put the entire deck in the tile's top-level `considerationDeck`, never on `mission`. Never define both. Do not edit a built archive or projected delivery copy.

### Built-in curated Quests (JavaScript seeds)

The 172 built-in Quests (43 themes × 4 Quests) live in `js/scenario-seeds.js` and are identified by permanent `seedId` values — never by rotated `gen-*` variant IDs.

```sh
# Inventory or export readable JSON instead of reading js/data.js by hand:
node scripts/export-built-in-quests.mjs --list --themes=water
node scripts/export-built-in-quests.mjs --themes=water --out /tmp/water-quests
node scripts/export-built-in-quests.mjs --seed=water-paddy-step-wells
```

- **Strict authoring boundary:** do **not** edit `js/scenario-seeds.js`, `js/data.js`, `predictions/default.json`, or the validator. Only write decks under `assets/considerations/<themeId>/<seedId>.json`.
- **Ownership & binding:** write one deck per curated seed at `assets/considerations/<themeId>/<seedId>.json`. Set `questId` to the permanent `seedId` and `predictionBankId` to `predictions/default.json`'s internal `id` (`future-forge-default`).
- **Per-theme research, per-Quest decks:** read and reason across all four Quests in a theme together, but tailor every card to one Quest's specific place, actors and assumptions. Reject any card that could be pasted into another Quest without breaking the sentence.
- **Calendar & target count:** curated Quests start in `2026` and can rotate across collapse years `2032`, `2034` and `2036` (playable range `2026–2035`). Cover all three clocks and target **12 Considerations per Quest**. If `predictions/default.json` does not support 12 distinct, grounded implications, report the gap instead of writing filler.

## 2. Read the full Quest and calendar

1. Read the **whole tile**, including the brief, scene, characters, stakes, pressure descriptions, rules, grounding, honest limits, resources, clock, suggested technologies, companion premise and grants, lesson or personal context where present. Note what the people depend on today. Name specific assumptions about who has time, who pays first, who is trusted, who can participate and what is scarce. Respect the Quest's actual constraints; do not infer its problem from the spotlight or title alone.
2. Resolve the Quest's `predictionBankId` against the bank document's actual `id`. For an unbound repository tile, read `predictions/default.json` and use its **internal ID**, not `default`. Never substitute a different bank for a missing explicit binding. Read the complete selected bank, not just rows tagged with the spotlight technology.
3. Index dated `predictions[]` by exact `id` and `trends[].milestones[]` with `status: "predicted"` by `trend:<trendId>:<milestoneId>`. Track year, scope, conditions, limits and attribution. Prefer stable explicit milestone IDs. For legacy entries use the exact `entryId` from `listBankConsiderationEntries` in [the evidence reader](../../js/sim/considerations.js) after bank validation. Never invent IDs or cite an entire trend, a reached milestone, an assumed grant or an undated observation as a forecast.
4. For each assumption, consider both direct and cross-domain evidence. Trace the link: **forecast or threshold → what could become easier or scarcer → whose routine or bargaining power might change → why that matters here**. A single forecast can support several genuinely different implications. If the evidence cannot support the requested coverage, report the missing years and what is unsupported instead of padding the deck.

## 3. Write for the learner

Start with the possible social change, not the technology. Name a person or group and an observable difference in everyday life. Use plain, conditional language. Include opportunities as well as disruptions. Keep the original claim, date and attribution in the bank for the evidence disclosure. Do not put your inference in the source's mouth.

- `headline` (120 characters): the change a learner would notice.
- `shift` (360): what could change outside the learner's control and why.
- `connection` (600): the precise local assumption at stake and who could feel the difference. Make it specific enough that swapping in a different Quest would break the sentence.
- `question` (360): one open question about the changed circumstances. It requires no reply. Leave solutions to the Co-Inventor.

**Counterfactual check:** Would this still make sense if the learner did nothing? Reject claims that depend on their board, choices, progress or success. Reject a technology recap, a new product or service proposal, a prescription, an experiment to run, and advice disguised as “What if you built …?” A milestone date is not a guarantee of adoption. A card grants no capability and settles no score.

## 4. Schedule and encode

Follow the [closed JSON schema](../../docs/considerations.schema.json) and [shared validator and selector](../../js/authored-considerations.js). The deck has exactly `schema: "future-forge.considerations/v1"`, `questId`, `predictionBankId` and `considerations` (1–100 cards). Use lowercase alphanumeric slugs with internal hyphens, 1–80 characters, for the Quest, bank and unique card IDs. Preserve stable card IDs across copy edits. All card fields are required; use nonempty plain text without HTML, controls or extra metadata.

Example **single card**, using the [synthetic dock bank](../../test/fixtures/predictions/companion-dock-test.json), not a complete deck:

```json
{
  "id": "second-opinion",
  "revealFrom": 2030,
  "revealUntil": 2032,
  "headline": "A damaged parcel might wait overnight for a second opinion.",
  "shift": "If dispatch draws experienced sorters away, fewer people may be on hand at night to settle disputed damage claims.",
  "connection": "A photo might flag a dent, but the dock still relies on a sorter to decide whether the contents can travel. A delay could cost a sender the morning sailing.",
  "question": "Whose deliveries are most sensitive to a night's delay?",
  "sourceIds": ["dock-staffing", "trend:dock-inspection:dock-inspection-2026"]
}
```

- Use 1–3 distinct exact `sourceIds` per card (each at most 160 characters), primary first. Every source year must be **no later than `revealFrom + 3`**. The latest source sets the earliest horizon for the combined implication. An early reveal invites anticipation, not a claim that the change already happened. Forecasts remain conditional even after their dates.
- Set inclusive integer windows `revealFrom` ≤ `revealUntil` within 2020–2300. Plan within `mission.startYear` through `mission.collapseYear - 1`. Every card must have a playable year. Do not count collapse itself.
- Reserve **one manual Ask at the start** plus **one different annual card for each year from start + 1 through collapseYear - 1**. Supply extra options for further Asks and replay where justified. Overlap windows while the wording stays plausible. Counting cards is not enough: manual draws protect future coverage, automatic draws prefer earliest expiry and ties may vary. No card may depend on seeing another first.

## 5. Validate, review and hand off

```sh
node scripts/validate-considerations.mjs "$SRC"
# Only when every playable Quest in this root is meant to have a deck:
node scripts/validate-considerations.mjs "$SRC" --require-all
# For built-in curated Quests (all themes or one theme batch):
node scripts/validate-considerations.mjs --built-in --themes=water --require-all
node scripts/report-considerations-coverage.mjs --themes=water
```

Normal mode reports missing decks without failing; `--require-all` makes each gap an error. Fix invalid ownership, bindings, evidence, windows and uncovered draws. Re-read every card against its sources, both ends of its window and the Quest. Check the set for:

- Repetitive generic AI or automation takes.
- Technology recaps masquerading as Considerations.
- Co-Inventor suggestions or hints disguised as questions.
- Unsupported leaps between a forecast and its supposed consequence.
- Excessively pessimistic framing or missing beneficial developments.
- Paste-anywhere cards that would still fit a different Quest unchanged.

The CLI cannot judge those.

**For v2 packaging**, stage a separate source tree. Name each tile `quests/<questId>.json`, set explicit top-level `predictionBankId` on each playable tile and include the complete bank as `predictions/<bankId>.json` matching its internal `id`, even when copied from `default.json`. Include `considerations/<questId>.json` unless the deck is inline. A wrapper has neither a bank nor a deck. Preserve lessons, assets and premise bindings. Sidecars require v2; an ordinary loose tile needs an inline deck to carry it by itself.

```sh
# Set STAGE to the v2 source root; OUT is the requested archive path outside it.
node scripts/validate-considerations.mjs "$STAGE" --pack-v2
node scripts/validate-quest-package.mjs "$STAGE"
# Only when an archive is requested:
python3 scripts/quest-package.py pack "$STAGE" -o "$OUT"
python3 scripts/quest-package.py verify "$OUT"
```

Report the Quest IDs, files, bank IDs, card counts, manual and annual coverage, outstanding gaps and actual validation results. A successful source check is not package verification or a playtest. Do not publish or deploy without authorization.

---

## 6. Scenario or Interest Mode (No Quest Required)

Use this mode when the user gives a real-world scenario, role, decision, or area of interest (for example *"Canadian credit unions adopting local AI"* or *"leaving a senior engineering job for field robotics"*) without a playable Quest tile.

### Step 1 — Draft a 5-line Scenario Brief
Before reading forecasts, state:
1. **Actor & setting** — who faces this choice and where.
2. **Horizon & stakes** — planning window (default `2026–2035`) and what breaks if they get it wrong.
3. **Today's hidden assumptions** — state at least two dependencies a capable actor could reasonably rely on. For a professional role, separate the visible task from the outcome the person is trusted to deliver, and name how they find out when they are wrong. Reject premises that equate observable output with professional value without evidence.
4. **Initial options on the table** — 2 or more realistic paths (never force a binary A vs. B).
5. **Prediction bank** — pick an existing `future-forge.predictions/v2` bank (`predictions/default.json` by default, or `predictions/situational-awareness-q3-2026.json`, `predictions/mostaque-beyond-tomorrow-2026.json`, `predictions/examples/musk-abundance.json`, or a user-supplied file).

### Step 2 — Sweep the full prediction bank
Read both `predictions[]` and `trends[].milestones[]` with `status: "predicted"` across the chosen bank, looking at **direct and cross-domain** entries. Trace the exact causal chain: **dated forecast → what gets easier, cheaper, or scarcer → whose routine or bargaining power changes → which assumption in this scenario shifts**.

Before selecting cards, test whether the same capability also reaches customers, suppliers, colleagues or competitors. Trace what they could now do without the actor, which information or practice the actor might lose, and which new opportunities become viable. Keep only implications with a credible local mechanism: a forecast about one industry does not by itself establish adoption, prices or employment elsewhere. Keep each card intelligible in isolation.

**Test the set before writing.** Pick a choice that looks sensible under one forecast. Which other change would make that same choice more costly, less useful or newly attractive? Follow the work beyond its first visible result: who handles exceptions, pays for upkeep or learns to do the work next time? If every card supports the same answer, look for a credible counterexample in the bank. Don’t invent one to balance the deck.

### Step 3 — Author 8–12 Scenario Considerations
Apply the exact Section 3 learner-facing craft and counterfactual check to every card:
- Start with the observable human/social change, not a tech recap.
- Use plain, conditional language; include opportunities as well as disruptions.
- Keep `headline <= 120`, `shift <= 360`, `connection <= 600`, `question <= 360`, and `sourceIds` `1..3` exact bank IDs with `sourceYear <= revealFrom + 3`.
- Reject disguised advice (*"What if you built..."*) and paste-anywhere takes that ignore the scenario's specific actor, setting, and assumptions.

### Step 4 — Encode & store safely (outside Quest directories)
Write the deck to **`./output/considerations/<scenario-slug>/considerations.json`** using `schema: "future-forge.scenario-considerations/v1"`. **Never** write Quest-free files into `assets/considerations/` or `considerations/`, which `scripts/validate-considerations.mjs` binds to playable Quests.

```json
{
  "schema": "future-forge.scenario-considerations/v1",
  "scenarioSlug": "regional-credit-union-ai-runtime",
  "title": "Rent Cloud AI or Run Local?",
  "horizon": [2026, 2035],
  "predictionBankId": "future-forge-default",
  "scenario": {
    "actor": "Risk and architecture leads at a Canadian federal credit union",
    "setting": "Board approval for member-facing and internal AI workflows",
    "stakes": "Data custody, regulatory compliance, uptime, and operating cost",
    "assumptions": [
      "A Canada region billing label keeps inference processing inside Canada.",
      "Moving model weights on-premise eliminates vendor and leak risk."
    ],
    "initialOptions": [
      "Rent global cloud AI APIs",
      "Verified Canadian in-region or vault rental",
      "Run open-weight AI in-house"
    ]
  },
  "considerations": [
    {
      "id": "example-card",
      "revealFrom": 2027,
      "revealUntil": 2030,
      "headline": "Plain observable change around the scenario.",
      "shift": "What changes outside the actor's control and why.",
      "connection": "Which specific assumption above is put in a new light.",
      "question": "One open question about the shifted assumption.",
      "sourceIds": ["trend:applied-ai-agents:supervised-autonomy-default-2027"]
    }
  ]
}
```

### Step 5 — Validate & optional essay handoff
Run the standalone validator (pass an explicit bank path as the 2nd argument if using a custom bank outside `predictions/`):

```sh
node skills/future-forge-considerations/scripts/validate-scenario-considerations.mjs \
  ./output/considerations/<scenario-slug>/considerations.json
```

When turning the validated Scenario Considerations deck into an interactive layered non-fiction essay, hand off directly to [future-forge-to-oom-essay](../future-forge-to-oom-essay/SKILL.md) (Path B). Pass the original decision and horizon, plus the card IDs behind the strongest interaction and the condition that could reverse it. Keep these notes outside the JSON. When only essay copy is being revised, leave the deck, source bank and validator unchanged.
