# Mapping, Coverage Audit & Scenario Schema Guide

Reference guide for `future-forge-to-oom-essay`: clustering Considerations into 5 escalating beats, extracting a multi-option Live Option Field, auditing 100% coverage, and working with Quest-free Scenario Consideration decks (`future-forge.scenario-considerations/v1`).

---

## 1. Clustering 8 to 12 Considerations into 5 Escalating Beats

Never drop a card from the source deck and never list cards as a flat timeline dump. Group them into **5 interlocking beats** where each answer raises the next question:

| Beat | Core question lens | Typical cards that belong here |
|---|---|---|
| **1. Immediate pull** | Why does the obvious fix look compelling today, and what catches it on first contact? | Faster tools, buyer/user grading checks, transport/access shifts |
| **2. Floor & human cost** | What breaks in daily upkeep, repairs, certification, staffing, or safety? | Spare parts, local repair vs. imported cores, worker health/dust/burnout, training overhead |
| **3. Upstream shift** | How do markets, rules, supply chains, or new entrants move the target faster than local fixes? | New materials/products outpacing tests, brand/producer fees, audit ledgers, policy compliance |
| **4. Visibility & feedback** | What changes when monitoring, maps, privacy, or public accountability reveal what used to stay hidden? | Satellites, flood/risk models, privacy-protecting sensors, blame vs. funding dynamics |
| **5. Structural trap** | What starves practical action over the long run (budget splits, equity gaps, or hype)? | Private cream-skimming vs. public obligation, rising operating bills, breakthrough hype delaying upkeep |

Keep conditional forecast wording honest. Never convert `revealFrom` / `revealUntil` windows into promised release dates or attribute your implication to the underlying evidence source.

---

## 2. Multi-Option Extraction (Never Binary A vs. B)

Derive **6 to 7 concrete options or levers** from the Quest's actors, `scenario.initialOptions`, and Consideration tensions:

1. Start Beat 1 with **2 to 3 realistic options** already visible to the protagonist (never just "do it" vs. "don't").
2. Introduce **1 to 2 new options per beat** (Beats 2 to 5) directly motivated by the new constraint that beat uncovered. Include one realistic "wait / do nothing" option in Beat 5 when hype or inertia is a real temptation in the deck.
3. Combine all options into **4 coherent Beat 6 mixes** (not fake opposites). Each mix must explicitly tag **every** option on the left as `plan` (In plan), `tension` (Ruled out), `neutral` (Partial/Targeted/Pilot), or `muted` (Deferred/Paused).

---

## 3. Required 100% Coverage Audit Table

Before running visual QA, fill in this private audit table checking **both** the Markdown essay and `site/index.html` for every card `id` in the Consideration JSON:

```markdown
| # | Consideration ID | Beat | MD location | site/index.html location | Status |
|---|---|---|---|---|---|
| 1 | `example-card-id-1` | Beat 1 | L18, L29 | Beat 1 (L162), Option 1 | 100% |
| 2 | `example-card-id-2` | Beat 2 | L43, L54 | Beat 2 (L203), Option 3 | 100% |
...
```

Every card must map accurately (12/12 on curated Quest decks; N/N on Scenario decks).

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
