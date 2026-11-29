# Predictions bank

A `future-forge.predictions/v2` bank contains capability trends and societal forecasts for one game calendar. The default bank loads at server boot. A self-contained Quest uses the bank bound to its exact package, revision, and quest ID.

| Surface | Content |
|---------|---------|
| Ontology Board Lanes 1–2 | Capability milestones and authored Use Cases from catalog, bank, and Quest trends. An identical trend ID is overridden in that order. Baseline milestones, Quest grounding, and Collector Cards also contribute. |
| emTech detail | **Capabilities & Milestones** shows playable trends and milestones. **Predictions** shows matching societal forecasts as read-only cards, grouped around the Quest year. |
| Invent Capability outlook | The same trend layers with related forecasts for the selected technologies. |
| HUD year dialog and outcome foresight | Milestone and Trend highlights prefer eligible bank tracks and fall back to catalog trends. Prediction highlights prefer matching forecasts and can fall back to future capability milestones. |
| AI world clock | Milestones and forecasts from the active bank, grouped by whether their date is due in this Quest. |

## Loading and side-loading

| `FF_PREDICTIONS_FILE` | Bank |
|-----------------------|------|
| unset | `predictions/default.json` |
| Local path or `file:` URL | Absolute or repository-relative file |
| `https://…` | Remote file, fetched with a 12-second timeout |

A side-load replaces the default calendar. An invalid side-load falls back to the default. The built-in capability catalog remains in the board and highlight layers.

`GET /api/predictions` returns `{ ok, source, fallback, count, bank, errors }`. The count is the combined number of trends and predictions. Add `?refresh=1` to re-read the source and reload the browser to activate it there.

For a self-contained Quest, include `predictions/<bank-id>.json` and set the Quest's literal `predictionBankId`. An assumed companion uses that same ID in `premise.bankId` and supplies one to three scoped grants. Use `{ trendId, milestoneId, scope, limits }` for a capability milestone or `{ predictionId, scope, limits }` for a societal forecast. A capability grant places its exact bank milestone and authored Use Cases on each player’s board, including when the Quest overrides the trend ID. The grant becomes available within its scope and limits when due. Invalid or unavailable bound worlds fail resolution. An explicitly side-loaded developer Quest can pin a valid v2 bank for Continue. [Quest packages](quest-package.md)

## AI world clock

The clock ranks rows by technology and theme relevance, then favors recent due rows and nearby future rows. It reserves space for both when the limit permits. `year <= gameYear` is `due` and `year > gameYear` is `not_yet`. A due capability milestone counts as demonstrated for feasibility timing in this calendar. A due societal forecast describes the world's conditions. Quest grounding takes precedence on explicit contradiction, subject to the scope and limits of a due scenario grant.

| AI call | Clock slice |
|---------|-------------|
| Feasibility timing | Up to 12 ranked items, with any selected scenario grants also available |
| Idea sparks | Up to 8, prioritizing the focus technology |
| Text co-inventor and tutor | Up to 12 |
| Voice co-inventor | Up to 6 in instructions and 8 in `get_invent_state` |

Attribution accompanies forecasts when available. Authored milestone status stays `reached` or `predicted` as the game year advances.

## Schema and authoring

Required bank fields are `schema`, `id`, and `title`. Optional `trends` and `predictions` arrays may be omitted or empty if the other contains at least one entry. A nested trend uses the existing capability-trend schema and may omit its own `schema`. A forecast requires `id`, `year` (2024–2040), `headline`, and `detail`. It may also include `techIds`, `globalIds`, `sourceNote`, and `attribution`. Predicted milestones can inherit the bank's attribution. Reached milestones use their own attribution and trend sources. [Field reference](../skills/future-forge-predictions/references/schema.md)

Model dated technical thresholds as milestones in `trends[]` and write concrete Use Cases in the trend. Use `predictions[]` for forward-looking claims about labor, society, governance, markets, or the broader economy. Fold historical context into a relevant track summary or forecast detail. An existing v1 bank must be migrated to load. [Authoring skill](../skills/future-forge-predictions/SKILL.md) · [Example bank](../predictions/examples/musk-abundance.json)

Run `npm run validate:predictions -- <file>` to validate a file. With no file arguments, it checks `predictions/` and `predictions/examples/`.
