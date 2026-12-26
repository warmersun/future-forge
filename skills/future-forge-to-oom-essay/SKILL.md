---
name: future-forge-to-oom-essay
license: MIT
description: Use when turning a Future Forge deck into an interactive Considerations essay or revising its content without redesigning the reader.
---

# Future Forge to OOM Considerations Essay Bridge

Use this skill when turning **Future Forge Considerations** — whether attached to a playable Quest **or** written standalone from a scenario or area of interest — into a standalone, reader-facing **interactive layered non-fiction essay**.

- **Future Forge owns:** Quests (when present: `js/scenario-seeds.js` or tile JSON), prediction banks (`predictions/default.json` and siblings), and authored Consideration decks (`future-forge-considerations` → Quest decks OR Quest-free `future-forge.scenario-considerations/v1` decks).
- **OOM owns:** Essay craft (`oom-non-fiction`), the locked-in **Live Option Field** interactive format, 1-meaning-per-color grammar, documentary photos, and desktop/mobile QA (`oom-considerations-essay`).
- **This skill owns:** Reasoning across the cards, a private accounting of every card and a clean handoff without source edits or leaked Quest/schema vocabulary.

**Reference (read before translating):** `references/mapping-and-audit-guide.md` — 5-beat clustering rubric, N-option extraction guide, card accounting and edition coverage template, zero-leakage ban list, and the Quest-free `future-forge.scenario-considerations/v1` schema reference.

---

## 1. Resolve Inputs (Strictly Read-Only on Source Data)

Resolve whether this is a new essay or a content revision first. For a revision, use the original edition the user wants to keep, even if a newer prototype exists. Save a separate version and verify the original is intact. Follow any working-folder audit to the actual reader, deck and evidence, not just the staging files. Keep the same decision, actor, time horizon, alternatives and interactive structure. Improve the reasoning inside that structure; changing the subject to a supporting example or replacing the reader is a redesign. A revised interactive essay requires a working web edition, not a PDF. Treat manuscript review as internal unless the user explicitly requests a prose checkpoint. Approval for publication or later skill changes is a separate decision.

Resolve the absolute input and output paths before changing directories. Run validators from a Future Forge checkout. Choose **Path A** or **Path B**:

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

## 2. Develop the decision before mapping the interface

1. State what a competent practitioner would do today, why that is reasonable and what is scarce. Challenge a weak scenario premise rather than caricaturing the profession to make the conclusion easy.
2. Pair independently plausible developments. Ask what happens under each alone, what changes when both hold, who bears the consequence and which earlier choice now looks different. Remove one development: if the conclusion is identical, the pair has not yet explained an interaction. Seek the strongest objection and the condition that would reverse the conclusion.
3. For a new essay, order the questions by what the reader discovers. For a revision, map each development to the existing scene and the option it changes. Trace distant forecasts through the intervening decisions to a consequence the actor would actually face. If the link is speculative, state the condition; if it makes no difference, leave the detail out of the main narrative.
4. Keep a single decision running through the essay. Write the opening choice, then each scene’s new fact, its effect on an earlier option and the actor’s provisional response. Test the response against the next fact. A new subject area belongs only if the reader can follow how it changes the same decision. For an example that needs its own rules, actors or calculations, retain only the detail that changes the original choice.
5. Read the draft without the interface. Can a practitioner retell the consequence, explain why it follows and name a choice they would reconsider? If they mainly remember the illustrative incident, shorten it and restore the original decision. Use `oom-non-fiction` for this pass.

### Adapt the manuscript for the web

| Future Forge input | Essay output |
|---|---|
| Quest flavor title or scenario `title` | **Use a plain-English, zero-mystery decision title** (`<= 30` chars; e.g., `Take the AI Buyout or Stay?`, `Fixing Mixed-Plastic Sorting`). Keep the accepted title on revisions. Match `<title>`, `.brand-wordmark`, `<h1>` and the manuscript title when present. |
| Quest place/actor **or** `scenario.{actor,setting,stakes}` | Follow the actor’s choices and consequences through the scenes. Distinguish documented events from fictional illustrations at the transition. |
| Considerations and their interactions | Fit the manuscript’s questions to five web scenes. Each new constraint should change the reader’s assessment of a plausible option. Derive the sequence from this decision, not another essay’s subject matter. |
| Conditional forecast `shift` + `connection` | Keep claims honest and conditional where uncertainty is real; never convert a forecast window into a guaranteed date or put your inference in a cited source's mouth. |
| `scenario.initialOptions` + levers & tensions across all cards | Show why an initial option looks sensible. Hand off the new information, how it changes the case for that option, and what each final combination gives up. The comparison itself lets the reader reconsider the choice; no poll or invented budget is needed. |

### Zero-Leakage Rule (Mandatory)
Reader-facing prose, UI labels, tooltips, captions, references, and comments must contain **zero** internal Future Forge or pipeline terms:

- Ban: `Future Forge`, `quest`, `seedId`, `scenarioSlug`, `future-forge.scenario-considerations`, `predictionBankId`, `revealFrom`, `revealUntil`, `sourceIds`, `trend:`, `Co-Inventor`, `collapseYear`, `pressure meter`, `oom-research`.

### Account for every card privately
Use the mapping guide to record each source ID, what it contributes and where it appears or why it was set aside. Distinguish cards accounted for from cards actually represented in each edition. If the user requires complete inclusion, preserve secondary implications in linked notes, optional expansions or an appendix and verify each requested edition. Never count a private audit row as published coverage.

---

## 3. Output Path & Handoff to `oom-considerations-essay`

For a new essay, use the tree below. For a comparison, use a separate revision directory beside the original:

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
For an explicit prose-only request, use `oom-non-fiction` and stop at the requested manuscript. Otherwise load `oom-considerations-essay` to build, test and open the interactive edition. It owns the Live Option Field, portable HTML and desktop/mobile QA. For a revision, hand it the accepted reader and the copy changes keyed to existing scenes, options and final combinations. Preserve all seven options and four combinations when that is the approved design. Pass the source or calculation for each figure, and distinguish fixed observations from conditional examples. Treat the split file tree above as working sources, not the final reader handoff.

Run its hygiene checker with Future Forge leakage bans enabled:

```bash
python3 /home/sic/dev/oom-skills/skills/oom-considerations-essay/scripts/check_hygiene.py \
  ./output/considerations/<topic-slug> \
  --extra-forbidden "Future Forge|\bquest\b|Co-Inventor|pressure meter|scenarioSlug|future-forge\.scenario-considerations"
```

### Using a prior essay as a template for a different subject
Reuse the interaction pattern, not the other subject’s choices, figures or conclusions. Derive those from the new decision. Do not apply this fresh-start rule to a rewrite of the same essay.
If the web skill is unavailable, use the accepted reader as the template, or a verified classic sibling for a new essay. Preserve the expanding option cards, live legend, photo sequence, jump and return, filmstrip, four comparisons and mobile drawer. Test the actual local edition on desktop and mobile. Report a missing dependency rather than silently switching formats.
