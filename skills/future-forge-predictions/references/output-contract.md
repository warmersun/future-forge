# Output contract

Save one valid JSON file named `predictions/<id>.json`. Use the same lowercase ID in the file and any Quest that binds the bank. For a bank with both arrays or only one, follow the field reference. [Schema](schema.md)

A minimal forecast-only bank can look like this.

```json
{
  "schema": "future-forge.predictions/v2",
  "id": "synthetic-port-outlook",
  "title": "Synthetic port staffing outlook",
  "predictions": [
    {
      "id": "port-dispatch-jobs-2030",
      "year": 2030,
      "techIds": ["robots"],
      "globalIds": ["automation"],
      "headline": "Port hiring shifts toward dispatch",
      "detail": "This fictional outlook assumes the regional port hires more dispatch staff as handling becomes more automated."
    }
  ]
}
```

For a trends-only bank, supply `trends` with one or more capability tracks. The shipped excerpt is a worked example. The Musk example uses both arrays. [Trends only](../examples/default-excerpt.json) · [Mixed bank](../examples/musk-abundance.json)

Validate and report the file, source coverage, and any editorial placement of uncertain dates.

```bash
npm run validate:predictions -- predictions/<id>.json
```

Include the bank in the source tree for a self-contained Quest and set `predictionBankId` to its ID. Use the Quest skill to pack and verify the archive. For a server override, set `FF_PREDICTIONS_FILE` to the validated file. [Quest package guide](../../../docs/quest-package.md)
