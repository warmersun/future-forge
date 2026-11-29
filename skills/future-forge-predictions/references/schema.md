# `future-forge.predictions/v2` schema

One JSON object with these top-level fields.

| Field | Required | Format |
|-------|----------|--------|
| `schema` | Yes | Exactly `"future-forge.predictions/v2"` |
| `id` | Yes | Stable bank ID, up to 80 characters. Use a lowercase slug for a packaged bank. |
| `title` | Yes | Display title, up to 120 characters |
| `attribution` | Optional | Default forecast attribution |
| `trends` | Optional | Capability tracks with unique IDs |
| `predictions` | Optional | Up to 500 societal forecasts with unique row IDs |

Provide at least one entry across `trends` and `predictions`. Either array may be empty or omitted.

## Capability tracks

Use the unchanged `future-forge.capability-trend/v2` format. The nested `schema` field is optional. Use `reached` for documented milestones and `predicted` for projected ones. Write Use Cases on the track or its milestones. When a companion grants a milestone, add a stable `id` to the milestone and reference both IDs in the grant. [Capability trend schema](../../future-forge-trends/references/schema.md)

A predicted milestone uses its own attribution string or the bank's default name. A reached milestone uses only its own attribution and the trend's sources.

## Societal forecasts

| Field | Required | Format |
|-------|----------|--------|
| `id` | Yes | Stable row ID, up to 80 characters |
| `year` | Yes | Integer from 2024 to 2040, representing a future year relative to the outlook |
| `headline` | Yes | Up to 120 characters |
| `detail` | Yes | Up to 600 characters |
| `techIds` | Optional | Array of canonical technology IDs |
| `globalIds` | Optional | Array of applicable crisis/theme IDs |
| `sourceNote` | Optional | Date placement or source locator, up to 200 characters |
| `attribution` | Optional | Row-level override of bank attribution |

Attribution is an object with `name` (80 characters), optional HTTPS `url` (400), `date` (20), and `quote` (400). A string is shorthand for the name. Use a short verbatim quote when the source supports it.
