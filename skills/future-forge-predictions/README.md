# Future Forge predictions-bank authoring skill

Use this skill to research a dated outlook and write a portable `future-forge.predictions/v2` calendar for Future Forge. Capability tracks contain milestones with Use Cases. Forecasts describe future societal, labor, market, economic, or governance outcomes.

| Reference | Purpose |
|-----------|---------|
| [SKILL.md](SKILL.md) | Authoring workflow |
| [Schema](references/schema.md) | Bank and forecast fields |
| [Output contract](references/output-contract.md) | Validation and distribution |
| [Research](references/research.md) | Evidence, dates, and attribution |
| [Musk example](examples/musk-abundance.json) | AI and robotics tracks alongside societal forecasts |
| [Default excerpt](examples/default-excerpt.json) | Capability trends in a bank with no separate forecasts |

Validate with `npm run validate:predictions -- predictions/<id>.json`. A self-contained Quest places the bank under `predictions/` and binds it by ID. A server-level override uses `FF_PREDICTIONS_FILE`. [Runtime guide](../../docs/predictions-bank.md)

The skill and example banks are MIT licensed. The Future Forge application is GNU GPL version 3 or later.
