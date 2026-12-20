# Built-in Quest Considerations

Authored `future-forge.considerations/v1` decks for the 172 curated JavaScript seed Quests live here, organized by theme ID and permanent seed ID:

```text
assets/considerations/<themeId>/<seedId>.json
```

For example:

```text
assets/considerations/water/water-paddy-step-wells.json
```

Optional theme and quest review metadata lives in `assets/considerations/review-status.json` using schema `future-forge.considerations-review/v1`.

Useful commands:

- List or export built-in Quests for authoring: `npm run export:built-in-quests -- --themes=water --out /tmp/water-quests`
- Validate built-in decks: `npm run validate:considerations:built-in`
- Generate coverage and prediction-usage report: `npm run report:considerations`
