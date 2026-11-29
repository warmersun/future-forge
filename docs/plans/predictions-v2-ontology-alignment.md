# Predictions v2 & Ontology Alignment — Implementation Plan

**Goal:** Bring `predictions` into full ontological alignment with `trends` (`emTech → Capability → Milestones → Use Cases → Pathway`) by distinguishing technological **predicted milestones** (which belong inside `trends[]` alongside unlocked `useCases`) from **predictions** (future societal, economic, labor, governance, and macro statements in `predictions[]`), cutting over cleanly to `future-forge.predictions/v2`.

**Architecture:** Keep `future-forge.capability-trend/v2` strictly untouched. Upgrade predictions banks (`future-forge.predictions/v2`) to carry two optional top-level content arrays (at least one non-empty overall):
1. **`trends[]`** — nested `future-forge.capability-trend/v2` capability tracks (`schema` optional when nested), carrying spotted trajectories, `reached` and `predicted` capability milestones, and explicit `useCases` that layer alongside built-in catalog trends on Lanes 1–2 of the 4-Lane Ontology Board.
2. **`predictions[]`** — strictly future societal, economic, labor, governance, or macro forecasts (`kind` and `claimBand` removed), displayed read-only in the emTech modal's `🔮 Predictions` tab (without a `"Pick milestone"` button) while continuing to feed the AI World Clock, HUD Year Popup, and End-of-Quest *"Foresight for your stack"* summary alongside `trends[]`.

**Tech Stack:** Existing ES modules (`js/`), Node.js (`server.mjs`, `portal/`), Python package tooling (`scripts/quest-package.py`), Markdown skills (`skills/`), and `node:test`.

---

## 1. Locked Design Decisions

1. **`future-forge.capability-trend/v2` stays strictly untouched:**
   - Do not add new wrapper fields to the trend schema. Attribution for `trends[]` nested inside a predictions bank relies on bank-level `attribution` (as fallback for predicted milestones without their own attribution), existing `milestones[i].attribution` strings, and `trend.sources`.
   - Do not attribute historical `reached` milestones to a forecast speaker.

2. **`future-forge.predictions/v2` document & row shape:**
   - Bump `schema` to `"future-forge.predictions/v2"` and drop `v1` support cleanly across runtime, validators, skills, and repo data files.
   - Top-level keys: `schema`, `id`, `title`, `attribution?`, `trends?`, `predictions?`.
   - Either `trends` or `predictions` may be omitted or `[]`, provided `(trends?.length || 0) + (predictions?.length || 0) >= 1`.
   - Each `predictions[]` item drops `kind` and `claimBand` and keeps `{ id, year, headline, detail, techIds?, globalIds?, sourceNote?, attribution? }`.
   - `predictions[]` contains **only future forecasts** (societal, economic, labor, governance, market, or macro claims). Past or present market/societal observations (e.g., 2025–2026 capex or supply-shortage facts) are folded into the supporting `detail` or `summary` prose of related future predictions or capability trends rather than stored as standalone `predictions[]` rows.

3. **Companion Quest Scenario Grants (`companion.exploration.premise.grants`):**
   - Each grant (`1–3` when `premise.mode === "assumed"`) may target **either**:
     - a capability milestone in `bank.trends[]`: `{ trendId, milestoneId, scope, limits }` (putting its capability milestone + unlocked `useCases` onto Lanes 1–2), **or**
     - a societal/economic forecast in `bank.predictions[]`: `{ predictionId, scope, limits }`.
   - Mixing both target shapes in one grant object or referencing missing IDs fails validation.

4. **4-Lane Ontology Board & emTech Modal:**
   - **Trend layering:** Active `bank.trends[]` adds alongside built-in catalog trends (`catalog → bank.trends → quest.trends`, overriding only when sharing the exact same trend `id`). Untouched technologies retain their built-in capability trends.
   - **No synthetic Lane 1/2 cards from `predictions[]`:** Remove `bank.predictions[]` from `mergeExternalMilestones` and retire sentence-chopping `deriveExternalUseCases` for predictions. Lanes 1–2 are populated strictly by `trends[]` (`catalog` + `bank.trends` + `quest.trends`), baseline `PACKS`, Quest ontology/grounding, and Collector Cards.
   - **Read-only `🔮 Predictions` tab:** In the emTech detail modal (`js/board/board-render.js`), keep the `🔮 Predictions` tab for `bank.predictions[]` matching `techId` (grouped across the `📅 QUEST YEAR` divider into in-play vs. ahead), and **remove** the `"Pick milestone"` / deal-to-Lane-2 button and copy.

5. **AI World Clock, Year Popup & End-of-Quest Summary:**
   - **AI World Clock (`worldClockForYear`):** Combines capability milestones from active `bank.trends[]` and forecasts from `bank.predictions[]`, marking items `due` (`year <= gameYear`) vs. `not_yet` (`year > gameYear`) as binding world truth for feasibility judging (`assess-feasibility`) and Co-Inventor / Tutor / Voice context.
   - **HUD Year Popup (`foresightForYear`) & End-of-Quest *"Foresight for your stack"* (`foresightForStack`):** Pull *Milestone* and *Trend* highlights from active `trends[]` (preferring `bank.trends[]`, falling back to built-in trends) and *Prediction* highlights from `bank.predictions[]` (falling back to future predicted milestones when a bank has no matching `predictions[]`).

---

## 2. Target Schema (`future-forge.predictions/v2`)

```json
{
  "schema": "future-forge.predictions/v2",
  "id": "musk-abundance",
  "title": "Elon Musk: AI, robots, and abundance",
  "attribution": {
    "name": "Elon Musk"
  },
  "trends": [
    {
      "id": "musk-humanoid-dexterity-scale",
      "techId": "robots",
      "axis": "quality",
      "name": "General-purpose humanoid dexterity and scale",
      "capability": "Autonomous humanoid manipulation from factory tasks to fine surgical procedures",
      "summary": "General-purpose humanoid robots progress from supervised factory handling toward fine clinical dexterity and mass manufacturing.",
      "trendSummary": "Humanoid robots advance from early factory pilots to surgical precision and billion-unit scale.",
      "milestones": [
        {
          "id": "optimus-surgeon-2029",
          "label": "Optimus outperforms top human surgeons",
          "date": "2029",
          "status": "predicted",
          "detail": "Prediction: humanoid surgical robots surpass the best human surgeons within roughly three years.",
          "useCases": [
            {
              "title": "Autonomous specialty surgery bay",
              "blurb": "Run high-precision surgical procedures in regional hospitals without specialist surgeon shortages.",
              "world": "atoms"
            }
          ]
        }
      ]
    }
  ],
  "predictions": [
    {
      "id": "musk-universal-high-income-2036",
      "year": 2036,
      "techIds": ["ai", "robots"],
      "globalIds": ["automation", "poverty"],
      "headline": "Universal high income makes work optional",
      "detail": "Prediction: abundant AI and robotic labor drive down the cost of goods and services until universal high income becomes sustainable and paid work is optional.",
      "sourceNote": "Framed as the coming decade alongside ten-year humanoid and economy-doubling claims; placed at 2036."
    }
  ]
}
```

---

## 3. Codebase Seams

| Area | Files | Planned Change |
|---|---|---|
| **Bank validation & selectors** | `js/sim/world-foresight.js`, `js/predictions-bank.mjs`, `scripts/validate-predictions.mjs` | Validate `future-forge.predictions/v2` (`trends[]` via `validateCapabilityTrend` + `predictions[]` without `kind`/`claimBand`). Update `worldClockForYear`, `foresightForYear`, and `foresightForStack` to read `bank.trends[]`, fallback trends, and `bank.predictions[]`. |
| **Companion grants & packages** | `js/companion.js`, `js/companion-context.js`, `js/quest-package.js`, `scripts/validate-quest-package.mjs`, `js/sim/run-world.js` | Support `{ trendId, milestoneId, scope, limits }` alongside `{ predictionId, scope, limits }`. Remove `kind`/`claimBand` from resolved grant & inquiry snapshots. |
| **Trend merging & Ontology Board** | `js/capability-trend.js`, `js/ontology/catalog-ontology.js`, `js/ontology/index.js`, `js/board/pathway-workshop.js`, `js/board/board-render.js` | Add `bankTrends` layer (`catalog → bankTrends → questTrends`) in `mergeTrendsForStack` and workshop `trendsForTech`. Stop feeding `bank.predictions[]` into `mergeExternalMilestones`. Render `bank.predictions[]` read-only in the `🔮 Predictions` modal tab without `"Pick milestone"`. |
| **Capability Explorer & Game UI** | `js/capability-explorer-model.js`, `js/capability-explorer.js`, `js/game.js`, `js/sim/actions.js`, `js/sim/mp-session.js` | Include `bank.trends[]` in explorer trends; remove `claimBand` readout in `capability-explorer.js`; pass active trends into `foresightForYear` and `foresightForStack`. |
| **AI prompt & server plumbing** | `js/server/fast-eval.mjs`, `js/server/voice-prompt.mjs`, `js/server/quest-world-context.mjs`, `portal/server.mjs` | Pass complete `v2` bank (`trends[]` + `predictions[]`) into `worldClockForYear` and `sanitizeSourceInquiry`; remove `claimBand`/`kind` dependencies. |
| **Data banks & fixtures** | `predictions/default.json`, `predictions/examples/musk-abundance.json`, `predictions/situational-awareness-q3-2026.json`, `skills/future-forge-predictions/examples/*.json`, `test/fixtures/**` | Migrate all banks and fixtures to `future-forge.predictions/v2`. |
| **Skills & docs** | `skills/future-forge-predictions/**`, `skills/future-forge-companion/SKILL.md`, `skills/future-forge-quest/references/{companion,schema}.md`, `docs/predictions-bank.md`, `predictions/README.md`, `docs/future-forge.md`, `docs/hu/future-forge.hu.md` | Document `v2` schema, `trends[]` vs `predictions[]` ontology split, and dual grant targets. |

---

## 4. Phased Execution Plan

### Phase 1: `future-forge.predictions/v2` Validator & Selectors (`world-foresight.js`)
1. Write failing unit tests in `js/sim/world-foresight.test.js` and `js/predictions-bank.test.js` for:
   - `schema: "future-forge.predictions/v2"` (rejecting `v1`),
   - banks with only `trends[]`, only `predictions[]`, and both (rejecting when both are empty),
   - nested `trends[]` validated via `validateCapabilityTrend` with duplicate `trend.id` rejection,
   - `predictions[]` rejecting `kind` / `claimBand` as unknown keys (warnings) or clean `ROW_KEYS` enforcement without requiring them,
   - `worldClockForYear`, `foresightForYear`, and `foresightForStack` drawing across `bank.trends[]`, optional fallback `trends[]`, and `bank.predictions[]`.
2. Implement `validatePredictionsBank` and updated selectors in `js/sim/world-foresight.js`, update `js/predictions-bank.mjs`, and update `scripts/validate-predictions.mjs` CLI summary output.

### Phase 2: Companion Scenario Grants & Quest Package Binding
1. Write failing tests in `js/companion.test.js`, `js/companion-context.test.js`, `js/sim/run-world.test.js`, and `test/quest-package.test.mjs` covering:
   - `{ trendId, milestoneId, scope, limits }` grants resolved against `bank.trends[]`,
   - `{ predictionId, scope, limits }` grants resolved against `bank.predictions[]`,
   - validation errors on ambiguous grants (both `trendId` and `predictionId`), missing `milestone.id`, or unresolved IDs.
2. Update `js/companion.js`, `js/companion-context.js`, `js/quest-package.js`, and `scripts/validate-quest-package.mjs`.
3. Update server/portal world-clock and inquiry callers (`js/server/fast-eval.mjs`, `js/server/voice-prompt.mjs`, `js/server/quest-world-context.mjs`, `portal/server.mjs`, plus their unit tests).

### Phase 3: 4-Lane Ontology Board, Read-Only `🔮 Predictions` Tab & Explorer
1. Write failing tests in `js/capability-trend.test.js`, `js/ontology/catalog-ontology.test.js`, `js/ontology/index.test.js`, `js/board/pathway-workshop.test.js`, `js/capability-explorer-model.test.js`, and `js/capability-explorer.test.js`:
   - `mergeTrendsForStack` merges `catalog → bankTrends → questTrends` (adding distinct IDs alongside built-in trends; bank overrides catalog on matching `id`; quest overrides both),
   - `bank.trends[]` capabilities, milestones, curves, and `useCases` appear in `📈 Capabilities & Milestones` and deal onto Lane 2,
   - `bank.predictions[]` does **not** create Lane 1 milestones or synthetic Lane 2 use cases,
   - `🔮 Predictions` tab in `board-render.js` displays matching `bank.predictions[]` across the `📅 QUEST YEAR` divider with **no** `"Pick milestone"` button.
2. Implement changes across `js/capability-trend.js`, `js/ontology/catalog-ontology.js`, `js/ontology/index.js`, `js/board/pathway-workshop.js`, `js/board/board-render.js`, `js/capability-explorer-model.js`, `js/capability-explorer.js`, `js/game.js`, `js/sim/actions.js`, and `js/sim/mp-session.js`.

### Phase 4: Migrate Shipped Banks & Test Fixtures to `v2`
1. Migrate test fixtures (`test/fixtures/predictions/companion-dock-test.json`, `test/fixtures/packages/self-contained-worlds/predictions/*.json`, and inline test banks across `js/**/*.test.js` and `portal/**/*.test.js`).
2. Migrate `predictions/examples/musk-abundance.json` and `skills/future-forge-predictions/examples/musk-abundance.json`:
   - Convert AI & robotics capability claims into nested `trends[]` with predicted milestones and unlocked `useCases`; keep societal/economic abundance claims in `predictions[]`.
3. Migrate `predictions/default.json` and `skills/future-forge-predictions/examples/default-excerpt.json`:
   - Organize technological capability milestones & limits into nested `trends[]` with concrete `useCases`; retain future societal/civic/governance forecasts in `predictions[]`.
4. Migrate `predictions/situational-awareness-q3-2026.json`:
   - Consolidate hardware scaling, AI chip design, AI research automation, agentic work, and robotics capabilities (2025–2026 `reached` + 2027–2029 `predicted` milestones + `useCases`) into `trends[]`; keep `> 2026` economic, revenue, market, and governance forecasts in `predictions[]`, folding 2025–2026 market stats into supporting `detail` / `summary` copy.
5. Run `npm run validate:predictions` across all migrated files until clean.

### Phase 5: Update Authoring Skills, Documentation & Full Verification
1. Rewrite `skills/future-forge-predictions/SKILL.md`, `README.md`, `references/schema.md`, `references/output-contract.md`, and `references/research.md` around `future-forge.predictions/v2` (referencing `skills/future-forge-trends/` for nested `trends[]` rules rather than duplicating them, and defining clear criteria separating technological capability milestones from societal/economic `predictions[]`).
2. Update `skills/future-forge-companion/SKILL.md`, `skills/future-forge-quest/references/companion.md`, `skills/future-forge-quest/references/schema.md`, `docs/predictions-bank.md`, `predictions/README.md`, `docs/future-forge.md`, and `docs/hu/future-forge.hu.md`.
3. Bump asset/module cache query strings where front-end modules changed (`index.html`, `second-pane.html`).
4. Run full verification:
   - `npm run validate:predictions -- predictions/default.json predictions/examples/musk-abundance.json predictions/situational-awareness-q3-2026.json skills/future-forge-predictions/examples/default-excerpt.json skills/future-forge-predictions/examples/musk-abundance.json`
   - `npm run validate:quest -- quests/spotlight-gene-seq.json --strict`
   - `npm test`
   - `npm run check:syntax`
   - `npm run check:portal-spa`
   - `git diff --check`
