# Local Quest folder (Library)

Drop Future Forge **Quest tile** JSON files here for the in-app **Local Library** (side-loaded Quests).

Official **Warmer Sun Quests** — learning paths, companions, and sponsored tiles — are **not** served from this folder. They download from Warmer Sun:

`https://warmersun.com/quests/catalog.json`

Source of truth: each course repo plus spotlight tiles in `~/dev/warmersun/future-forge/quests/`. `~/dev/warmersun/scripts/publish-quests.sh` combines them and publishes `https://warmersun.com/quests/`.

## How to use (Library / classroom side-load)

1. Author a tile with the skill (`skills/future-forge-quest/`).
2. Validate + craft lint: `npm run validate:quest -- path.json --strict` (shape errors fail; `WARN <code>` lines are craft rules — tech named in player text, legacy brief headings, word counts, pressure defaults, missing grounding, template placeholders, capacity bounds, spotlight affordability, immediate clock collapse; `--strict` fails on any).
3. Copy into this folder (or set `FF_QUESTS_DIR`).
4. Start the server: `npm start` — Library lists local tiles; Import still works in the hub.

## Official sponsored / learning

1. Put the validated JSON in that course's `quests/` directory (spotlight tiles stay in `~/dev/warmersun/future-forge/quests/`).
2. Add `{ "id", "file" }` to that directory's `catalog.json`.
3. From the warmersun repo, run `./scripts/publish-quests.sh`.
4. Future Forge server fetches the catalog (override with `FF_QUESTS_REMOTE_URL`).
5. In the app, open a Sponsored / Learning / Library catalog and tap **↻ Refresh** beside Import Quest… to revalidate (skips the process cache and cache-busts CDN URLs). Without Refresh, the server keeps a ~10-minute in-memory snapshot.

To ship a quest together with its lesson pages, pack them into one `.ffquest` file and use the warmersun stage and deploy scripts. See [`docs/quest-package.md`](../docs/quest-package.md).

| Env | Effect |
|-----|--------|
| `FF_QUESTS_REMOTE_URL` unset | Local `~/dev/warmersun/quests/catalog.json` if present, else `https://warmersun.com/quests/catalog.json` |
| `FF_QUESTS_REMOTE_URL=off` | Disable remote (Sponsored/Learning empty) |
| `FF_QUESTS_REMOTE_URL=/path/to/catalog.json` | Local path (dev/offline) |
| `FF_QUESTS_REMOTE_URL=https://…/catalog.json` | Explicit remote catalog |
| `FF_QUESTS_DIR` | Override this local Library folder |

Capability trends (Wait charts) use a separate catalog — see [`docs/capability-trends-remote.md`](../docs/capability-trends-remote.md) (`FF_TRENDS_REMOTE_URL`).

The year dialog and the AI timing calendar come from one predictions bank, not from Quest tiles — see [`docs/predictions-bank.md`](../docs/predictions-bank.md) (`FF_PREDICTIONS_FILE`).

**Dev note:** When the local warmersun checkout exists, unset `FF_QUESTS_REMOTE_URL` prefers `~/dev/warmersun/quests/catalog.json` (built by `publish-quests.sh`) over the live site. To pull the published catalog, set `FF_QUESTS_REMOTE_URL=https://warmersun.com/quests/catalog.json`. There is one public catalog.

## Rules (local folder)

- Only `*.json` files in **this folder** (not subfolders).
- Must pass `npm run validate:quest -- path.json`; tiles kept here should also be `--strict` lint clean.
- Invalid files are skipped (logged in `/api/quests` as errors).
- **Crisis meters** use structured `mission.pressure` — see `docs/quest-tile-schema.md`. World quests use `local`, `global`, and `support`. A personal quest sets `focus: "personal"` and uses `livelihood`, `fulfillment`, and `buyIn`, plus a `character`. Optional `description` per role is recommended on new tiles; omitted is valid. `resources` stays optional; town defaults apply. `npm run validate:quest -- path.json --strict` warns on capacity bounds, an unaffordable spotlight, and an immediate clock collapse.

## Sample library tiles

- `spotlight-gene-seq.json` — Spotlight gene sequencing
- `spotlight-ai-edge-north-stack-2026.json` — AI edge spotlight (not sponsored)
- `spotlight-ai-hearthline-rsi-check-2026.json` — learning module, single lesson
- `preventing-mirror-life-tideglass.json` — learning module, single lesson

Sponsored learning **modules** (wrapper + lesson files) live in the warmersun catalog. A path wrapper is `kind: "module"`; the field list is Recipe F in `skills/future-forge-quest/references/output-contract.md`.
