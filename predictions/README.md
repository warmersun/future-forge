# Predictions banks

A `future-forge.predictions/v2` bank can include `trends[]` for capabilities and their dated milestones and Use Cases, and `predictions[]` for future societal, labor, economic, market, or governance forecasts. Supply at least one entry across the two arrays.

Bank capability trends appear alongside the built-in catalog on Lanes 1–2 and in Capability outlook. The emTech **Predictions** tab shows forecasts as read-only cards. The HUD year dialog, outcome foresight, and AI world clock draw on both arrays.

| File | Role |
|------|------|
| `default.json` | Shipped calendar based on a curated 2026 snapshot |
| `examples/musk-abundance.json` | Musk's AI and humanoid milestones and forecasts about work and abundance |
| `situational-awareness-q3-2026.json` | Hardware, AI, and robotics tracks alongside market and governance forecasts from a Q3 2026 outlook |

## Load a different bank

Validate the file, then start the server with `FF_PREDICTIONS_FILE` set to its path or HTTPS URL.

```bash
npm run validate:predictions -- predictions/examples/musk-abundance.json
FF_PREDICTIONS_FILE=predictions/examples/musk-abundance.json npm start
```

A side-load replaces the default bank. If the file is missing or invalid, the server reports errors and loads the default. Use `GET /api/predictions?refresh=1` to reload server data. Every self-contained Quest instead uses the bank selected by its `predictionBankId`. [Loading and schema reference](../docs/predictions-bank.md) · [Authoring skill](../skills/future-forge-predictions/SKILL.md)
