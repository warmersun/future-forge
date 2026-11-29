---
name: future-forge-predictions
license: MIT
description: >
  Research a dated outlook and author a future-forge.predictions/v2 bank
  of capability trends and societal forecasts for a Future Forge Quest
  package or an explicitly requested server override.
---

# Future Forge predictions-bank author

Create one `future-forge.predictions/v2` JSON file. A Quest package binds its own complete bank. Ordinary play uses the server's loaded calendar. The HUD, outcome foresight, and AI world clock use the selected bank.

## Classify the evidence

- Use `trends[]` for what a technology can do and the thresholds it reaches. Group milestones into coherent capability tracks. Use the existing capability trend authoring rules and give playable thresholds concrete Use Cases. [Capability trends skill](../future-forge-trends/SKILL.md)
- Use `predictions[]` for future claims about people, labor, society, markets, economics, or governance. The emTech detail modal shows these forecasts in a read-only tab.
- For a mixed claim, place the technical threshold on its track and the separately stated social consequence in a forecast. Use historical observations about society or markets as context in a related track summary or forecast detail.

## Research and write

1. Establish the source, its as-of date, and the intended Quest calendar. Keep published claims, historical evidence, and authored scenario assumptions identifiable.
2. Read the source for wording, timing, conditions, and scope. Cite precise sources where available, distinguish documented milestones from forecasts, and record why an ambiguous horizon was placed in a particular year.
3. Write each milestone around a capability threshold and its limits. A projected threshold stays `predicted` after its date passes in play. Use explicit milestone IDs for companion grants.
4. Write forecasts in plain language with a concrete outcome and year. Use canonical technology IDs and relevant crisis themes. Include supporting observations where they help explain the forecast.
5. Attribute predictions to the speaker or publication. Use bank-level attribution as a default. Reached milestones use their own sources or attribution.
6. Save and validate the bank. Use the companion and Quest skills for package binding or assumed premises. [Research notes](references/research.md) · [Field reference](references/schema.md) · [Companion skill](../future-forge-companion/SKILL.md)

```bash
npm run validate:predictions -- predictions/<id>.json
```

For a self-contained Quest, include `predictions/<id>.json` and set the Quest's `predictionBankId` to the bank ID. In an assumed companion, `premise.bankId` uses the same ID. Scope and limits belong to the grant. [Output contract](references/output-contract.md)

An explicitly requested server override uses `FF_PREDICTIONS_FILE` and replaces the process default. [Loading guide](../../docs/predictions-bank.md)
