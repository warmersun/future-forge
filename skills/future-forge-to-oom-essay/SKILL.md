---
name: future-forge-to-oom-essay
license: MIT
description: >
  Bridge a Future Forge Consideration deck (either bound to a playable Quest OR a
  standalone Quest-free Scenario / Interest deck) into a plain-English interactive
  layered non-fiction essay using oom-considerations-essay (or prose-only oom-non-fiction).
  Resolves Quest or Scenario inputs read-only, maps 100% of Consideration cards across
  5 escalating beats and an N-option Live Option Field, strips all internal metadata,
  and delegates visual design, hygiene, and browser QA to oom-considerations-essay.
---

# Future Forge to OOM Considerations Essay Bridge

Use this skill when turning **Future Forge Considerations** — whether attached to a playable Quest **or** written standalone from a scenario or area of interest — into a standalone, reader-facing **interactive layered non-fiction essay**.

- **Future Forge owns:** Quests (when present: `js/scenario-seeds.js` or tile JSON), prediction banks (`predictions/default.json` and siblings), and authored Consideration decks (`future-forge-considerations` → Quest decks OR Quest-free `future-forge.scenario-considerations/v1` decks).
- **OOM owns:** Essay craft (`oom-non-fiction`), the locked-in **Live Option Field** interactive format, 1-meaning-per-color grammar, documentary photos, and desktop/mobile QA (`oom-considerations-essay`).
- **This skill owns:** The clean translation between the two — zero edits to Future Forge source data, 100% Consideration coverage, and zero leaked Quest/schema vocabulary.

**Reference (read before translating):** `references/mapping-and-audit-guide.md` — 5-beat clustering rubric, N-option extraction guide, 100% coverage audit table template, zero-leakage ban list, and the Quest-free `future-forge.scenario-considerations/v1` schema reference.

---

## 1. Resolve Inputs (Strictly Read-Only on Source Data)

Run from a Future Forge checkout. Choose **Path A** or **Path B**:

### Path A — Playable Quest + Consideration Deck
1. **Locate the Quest** (read-only; never edit `js/scenario-seeds.js`, `js/data.js`, `predictions/`, or `assets/considerations/`):
   ```bash
   # Built-in curated Quest:
   node scripts/export-built-in-quests.mjs --seed=<seedId>
   # Or inspect a standalone tile JSON under quests/
   ```
2. **Locate and validate the Consideration deck:**
   - Built-in Quest: `assets/considerations/<themeId>/<seedId>.json`
   - Standalone v2 Quest: `considerations/<questId>.json` (or inline `considerationDeck`)
   ```bash
   node scripts/validate-considerations.mjs .
   ```
   - **If no Consideration deck exists yet**, stop and direct the user to run `future-forge-considerations` (Playable Quest Mode) first rather than inventing ungrounded cards inside this bridge.

### Path B — Quest-Free Scenario or Area of Interest
1. **If a Scenario Considerations deck already exists** (`./output/considerations/<scenario-slug>/considerations.json`, `schema: "future-forge.scenario-considerations/v1"`), validate it:
   ```bash
   node skills/future-forge-considerations/scripts/validate-scenario-considerations.mjs \
     ./output/considerations/<scenario-slug>/considerations.json
   ```
2. **If only a raw scenario or interest prompt was given**, run `future-forge-considerations` **Section 6: Scenario or Interest Mode (No Quest Required)** first against a Future Forge prediction bank, write and validate `./output/considerations/<scenario-slug>/considerations.json`, and then continue to Section 2 below.

### Supporting Context & Real-World Sources (Both Paths)
- Read any matching problem note under `problems/`.
- Search and verify real-world studies, laws, reports, and historical parallels to populate the essay's `References` section.

---

## 2. Translation Contract (Future Forge → OOM)

| Future Forge input | Essay output |
|---|---|
| Quest flavor title or scenario `title` | **Use a plain-English, zero-mystery decision title** (`<= 30` chars; e.g., `Take the AI Buyout or Stay?`, `Fixing Mixed-Plastic Sorting`). Match `<title>`, `.brand-wordmark`, `<h1>`, and `.md` `# H1`. |
| Quest place/actor **or** `scenario.{actor,setting,stakes}` | Ground the opening sentence, Beats 1–5, and 5 documentary photo briefs in that specific place and person. Add a concise fictional-composite note at the top of `References` when characters are composite. |
| All cards in Consideration deck (typically 8–12) | Group into **5 escalating beats** (never drop a card):<br>1. Immediate operational pull & buyer/user reality<br>2. Floor upkeep, local repairs, & human/safety cost<br>3. Upstream market, packaging, or policy shift<br>4. Visibility, monitoring, privacy, & blame dynamics<br>5. Structural budget, equity, & future-hype trap |
| Conditional forecast `shift` + `connection` | Keep claims honest and conditional where uncertainty is real; never convert a forecast window into a guaranteed date or put your inference in a cited source's mouth. |
| `scenario.initialOptions` + levers & tensions across all cards | Extract **6–7 concrete candidate options** (never binary A vs. B) that enter progressively across Beats 1–5, plus **4 coherent mixes** for Beat 6. |

### Zero-Leakage Rule (Mandatory)
Reader-facing prose, UI labels, tooltips, captions, references, and comments must contain **zero** internal Future Forge or pipeline terms:

- Ban: `Future Forge`, `quest`, `seedId`, `scenarioSlug`, `future-forge.scenario-considerations`, `predictionBankId`, `revealFrom`, `revealUntil`, `sourceIds`, `trend:`, `Co-Inventor`, `collapseYear`, `pressure meter`, `oom-research`.

### 100% Coverage Audit (Mandatory Before Visual QA)
Before finalizing, build a private audit table mapping **every** Consideration `id` in the source JSON to its exact beat and line/section in **both** the Markdown essay and `site/index.html`. Every card must be represented cleanly (12/12 on standard curated Quest decks; N/N on Scenario decks).

---

## 3. Output Path & Handoff to `oom-considerations-essay`

Write deliverables under:

```text
./output/considerations/<topic-slug>/
  <essay-slug>.md
  site/
    index.html
    styles.css
    app.js
    assets/scenes/
      01-<slug>.jpg
      02-<slug>.jpg
      03-<slug>.jpg
      04-<slug>.jpg
      05-<slug>.jpg
```

*(Never overwrite source decks or unrelated `output/considerations/` folders.)*

### Load `oom-considerations-essay` to Build & Verify
When `oom-skills` is mounted, load `oom-considerations-essay` (or `oom-non-fiction` if the user explicitly requested prose only) and follow its full layout, Live Option Field, 1-meaning-per-color grammar, monochrome Tufte micro-bars, 5-photo generation, and desktop/mobile QA gate.

Run its hygiene checker with Future Forge leakage bans enabled:

```bash
python3 /home/sic/dev/oom-skills/skills/oom-considerations-essay/scripts/check_hygiene.py \
  ./output/considerations/<topic-slug> \
  --extra-forbidden "Future Forge|\bquest\b|Co-Inventor|pressure meter|scenarioSlug|future-forge\.scenario-considerations"
```

### Minimal Fallback (if `oom-skills` is not mounted)
If a harness does not have `oom-skills` available:
- Copy the locked-in pattern from an existing sibling under `output/considerations/` (matching `mixed-plastic-sorting-lines/site/styles.css`).
- Preserve: single-column N-option bounded card tray, 1-line live legend (`Helps / Hits a catch / Background` ↔ `In plan / Ruled out / Partial or paused`), green = positive, burnt umber = catch/ruled out, charcoal/slate = chrome & all micro-bars, cobalt = interactive actions/hover only, `Viewing` (`disabled`) vs. `Scene N ↗` + 1-click return, 5 zero-text 16:9 photos + Beat 6 filmstrip, `2×2` 4-mix grid, and `1440×900` (`bottom <= 880px`, no internal scrollbar) + `390×844` QA.
