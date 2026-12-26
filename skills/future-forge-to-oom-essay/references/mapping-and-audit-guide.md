# Mapping, Coverage Audit & Scenario Schema Guide

Reference guide for `future-forge-to-oom-essay`: five connected questions, changing options, private card accounting and the standalone scenario schema.

---

## 1. Clustering 8 to 12 Considerations into 5 Escalating Beats

For a revision, start with the accepted edition’s scene and option keys. For a new essay, select five questions from the manuscript. For each transition record: prior choice → additional constraint → consequence of both together → revised choice. If the sections can be shuffled without changing the reasoning, strengthen the causal connection between them before proposing a different sequence. Use this private working row for each scene, not as reader-facing headings:

| Scene key | What the actor expects | New development and evidence | Consequence of both together | Earlier option and revised note | What remains unresolved |
|---|---|---|---|---|---|

Write the consequence in ordinary language before giving the option a short status. The note should make sense without the colour. A working verdict says what the actor would do now. The next question tests a limitation of that action. Keep the opening decision visible even when a scene moves to a customer, supplier or colleague.

Keep conditional forecast wording honest. Never convert `revealFrom` / `revealUntil` windows into promised release dates or attribute your implication to the underlying evidence source.

---

## 2. Multi-Option Extraction (Never Binary A vs. B)

For a rewrite, retain the existing options, their first appearances and comparison keys. Revise the explanation for each state. For a new deck, derive **6 to 7 concrete options or levers** from the actors, `scenario.initialOptions` and Consideration tensions:

1. Start Beat 1 with **2 to 3 realistic options** already visible to the protagonist (never just "do it" vs. "don't").
2. Introduce **1 to 2 new options per beat** (Beats 2 to 5) directly motivated by the new constraint that beat uncovered. Include waiting only if it is a real alternative for this actor.
3. Supply four coherent mixes rather than fake opposites. Classify each option as `plan`, `tension`, `neutral` or `muted` and explain why. For each mix, identify a plausible condition under which a different mix would be better. The closing choice should answer the opening question and name the work, money, time or responsibility the actor gives up. If the descriptions could trade places without becoming false, replace labels with concrete differences in responsibility, cost or opportunity.

---

## 3. Card accounting and edition coverage

Use one private row per source ID. Record the consequence, not just a keyword match.

```markdown
| Card ID | Interacts with | What changes for whom | Disposition and reason | Manuscript location | Web location |
|---|---|---|---|---|---|
```

Use `central`, `combined`, `expansion`, `interactive only`, `supporting material` or `set aside`. For combined cards, confirm the passage preserves each distinct implication. For web-only content, name the view and control that reveals it. Mark an unrequested edition `not in scope`. Reconcile the unique IDs against the deck and count actual coverage separately for each requested edition. When full inclusion is required, resolve omissions before handoff.

---

## 4. Zero-Leakage Ban List

Strip every internal Future Forge, schema, and pipeline label from reader-facing prose, UI labels, tooltips, captions, references, and HTML/CSS/JS comments:

- `Future Forge`
- `quest` (word boundary)
- `seedId`
- `scenarioSlug`
- `future-forge.scenario-considerations`
- `predictionBankId`
- `revealFrom` / `revealUntil`
- `sourceIds`
- `trend:<id>`
- `Co-Inventor`
- `collapseYear`
- `pressure meter`
- `oom-research`

---

## 5. Quest-Free Schema Reference (`future-forge.scenario-considerations/v1`)

Used by Path B when authoring or consuming Considerations without a playable Quest. Store strictly at `./output/considerations/<scenario-slug>/considerations.json` (never inside `assets/considerations/` or `considerations/`).

| Top-level field | Type / constraint | Purpose |
|---|---|---|
| `schema` | const `"future-forge.scenario-considerations/v1"` | Identifies Quest-free deck format |
| `scenarioSlug` | slug `^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$` | Stable identifier matching folder name |
| `title` | plain text, `<= 120` chars | Plain-English scenario title (aim `<= 30` chars for essays) |
| `horizon` | `[startYear, endYear]` integers (`2020..2300`) | Inclusive planning window (default `[2026, 2035]`) |
| `predictionBankId` | slug | Must match `.id` of the chosen `future-forge.predictions/v2` bank |
| `scenario` | `{ actor, setting, stakes, assumptions[], initialOptions?[] }` | Concrete brief; `assumptions` requires `>= 2` strings; `initialOptions` optional nonempty string array |
| `considerations` | array of `1..100` cards (target `8..12`) | Each card carries `id`, `revealFrom`, `revealUntil`, `headline` (`<= 120`), `shift` (`<= 360`), `connection` (`<= 600`), `question` (`<= 360`), `sourceIds` (`1..3` exact `predictions[].id` or predicted `trend:<trendId>:<milestoneId>` with `sourceYear <= revealFrom + 3`) |

### Validate Before Translating
```bash
node skills/future-forge-considerations/scripts/validate-scenario-considerations.mjs \
  ./output/considerations/<scenario-slug>/considerations.json
```

Pass an explicit bank JSON path as a second argument if using a custom bank outside `predictions/`.
