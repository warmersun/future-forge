#!/usr/bin/env node
/**
 * Zero-dependency validator for Quest-free Future Forge Scenario Considerations.
 * Usage:
 *   node skills/future-forge-considerations/scripts/validate-scenario-considerations.mjs <deck.json> [prediction-bank.json]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const BAD_TEXT_RE = /[\u0000-\u001f\u007f]|<\/?[a-zA-Z][^>]*>/;
const SOURCE_TRIM_RE = /^\S(?:.*\S)?$/;
const YEAR_RE = /\b(20\d{2}|21\d{2}|22\d{2}|2300)\b/;

function isNonEmptyPlainText(value, maxLen = Infinity) {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= maxLen &&
    /\S/.test(value) &&
    !BAD_TEXT_RE.test(value)
  );
}

function isYear(value) {
  return Number.isInteger(value) && value >= 2020 && value <= 2300;
}

function extractYear(value) {
  if (Number.isInteger(value)) return isYear(value) ? value : null;
  if (typeof value === "string") {
    const m = value.match(YEAR_RE);
    if (m) {
      const y = Number(m[1]);
      return isYear(y) ? y : null;
    }
  }
  return null;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function discoverBank(bankId) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, "../../..");
  const roots = [process.cwd(), repoRoot];
  const relDirs = ["predictions", path.join("predictions", "examples")];
  const seen = new Set();

  for (const root of roots) {
    for (const rel of relDirs) {
      const dir = path.join(root, rel);
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        const full = path.join(dir, entry.name);
        if (seen.has(full)) continue;
        seen.add(full);
        try {
          const data = readJson(full);
          if (data && data.id === bankId && (Array.isArray(data.predictions) || Array.isArray(data.trends))) {
            return { path: full, data };
          }
        } catch {
          // Ignore unrelated or malformed JSON during discovery.
        }
      }
    }
  }
  return null;
}

function indexBankEvidence(bank) {
  const index = new Map();
  const predictions = Array.isArray(bank.predictions) ? bank.predictions : [];
  for (const p of predictions) {
    if (p && typeof p.id === "string" && p.id.length > 0) {
      index.set(p.id, {
        year: extractYear(p.year),
        kind: "prediction"
      });
    }
  }

  const trends = Array.isArray(bank.trends) ? bank.trends : [];
  for (const t of trends) {
    if (!t || typeof t.id !== "string" || !Array.isArray(t.milestones)) continue;
    for (const m of t.milestones) {
      if (!m || typeof m.id !== "string") continue;
      const key = `trend:${t.id}:${m.id}`;
      index.set(key, {
        year: extractYear(m.date),
        status: m.status,
        kind: "milestone"
      });
    }
  }
  return index;
}

function main() {
  const [deckArg, bankArg] = process.argv.slice(2);
  if (!deckArg) {
    console.error("Usage: validate-scenario-considerations.mjs <scenario-considerations.json> [prediction-bank.json]");
    process.exit(1);
  }

  const deckPath = path.resolve(deckArg);
  if (!fs.existsSync(deckPath)) {
    console.error(`ERROR: Deck file not found: ${deckPath}`);
    process.exit(1);
  }

  let deck;
  try {
    deck = readJson(deckPath);
  } catch (err) {
    console.error(`ERROR: Failed to parse deck JSON (${deckPath}): ${err.message}`);
    process.exit(1);
  }

  const errors = [];
  if (!deck || typeof deck !== "object" || Array.isArray(deck)) {
    console.error("ERROR: Deck root must be a JSON object.");
    process.exit(1);
  }

  const allowedTop = new Set([
    "schema",
    "scenarioSlug",
    "title",
    "horizon",
    "predictionBankId",
    "scenario",
    "considerations"
  ]);
  for (const k of Object.keys(deck)) {
    if (!allowedTop.has(k)) {
      errors.push(`Unexpected top-level field: ${k}`);
    }
  }

  if (deck.schema !== "future-forge.scenario-considerations/v1") {
    errors.push(`schema must be "future-forge.scenario-considerations/v1" (got ${JSON.stringify(deck.schema)})`);
  }
  if (typeof deck.scenarioSlug !== "string" || !SLUG_RE.test(deck.scenarioSlug)) {
    errors.push(`scenarioSlug must match slug pattern (got ${JSON.stringify(deck.scenarioSlug)})`);
  }
  if (!isNonEmptyPlainText(deck.title, 120)) {
    errors.push("title must be nonempty plain text (<= 120 chars, no HTML/control chars)");
  }

  let startYear = null;
  let endYear = null;
  if (
    !Array.isArray(deck.horizon) ||
    deck.horizon.length !== 2 ||
    !isYear(deck.horizon[0]) ||
    !isYear(deck.horizon[1]) ||
    deck.horizon[0] > deck.horizon[1]
  ) {
    errors.push("horizon must be a 2-element integer array [startYear, endYear] with 2020 <= startYear <= endYear <= 2300");
  } else {
    [startYear, endYear] = deck.horizon;
  }

  if (typeof deck.predictionBankId !== "string" || !SLUG_RE.test(deck.predictionBankId)) {
    errors.push(`predictionBankId must match slug pattern (got ${JSON.stringify(deck.predictionBankId)})`);
  }

  // Scenario brief object
  if (!deck.scenario || typeof deck.scenario !== "object" || Array.isArray(deck.scenario)) {
    errors.push("scenario must be an object with actor, setting, stakes, and assumptions");
  } else {
    for (const field of ["actor", "setting", "stakes"]) {
      if (!isNonEmptyPlainText(deck.scenario[field], 600)) {
        errors.push(`scenario.${field} must be nonempty plain text (<= 600 chars)`);
      }
    }
    if (
      !Array.isArray(deck.scenario.assumptions) ||
      deck.scenario.assumptions.length < 2 ||
      !deck.scenario.assumptions.every((a) => isNonEmptyPlainText(a, 400))
    ) {
      errors.push("scenario.assumptions must be an array of at least 2 nonempty plain-text strings");
    }
    if (deck.scenario.initialOptions !== undefined) {
      if (
        !Array.isArray(deck.scenario.initialOptions) ||
        deck.scenario.initialOptions.length < 1 ||
        !deck.scenario.initialOptions.every((o) => isNonEmptyPlainText(o, 240))
      ) {
        errors.push("scenario.initialOptions, when provided, must be a nonempty array of plain-text strings");
      }
    }
  }

  // Resolve prediction bank
  let bankData = null;
  let bankPath = null;
  if (bankArg) {
    const resolved = path.resolve(bankArg);
    if (!fs.existsSync(resolved)) {
      errors.push(`Prediction bank file not found: ${resolved}`);
    } else {
      try {
        bankData = readJson(resolved);
        bankPath = resolved;
      } catch (err) {
        errors.push(`Failed to parse prediction bank JSON (${resolved}): ${err.message}`);
      }
    }
  } else if (typeof deck.predictionBankId === "string" && SLUG_RE.test(deck.predictionBankId)) {
    const found = discoverBank(deck.predictionBankId);
    if (!found) {
      errors.push(`Could not auto-discover prediction bank with id "${deck.predictionBankId}" under predictions/`);
    } else {
      bankData = found.data;
      bankPath = found.path;
    }
  }

  let evidenceIndex = null;
  if (bankData) {
    if (bankData.id !== deck.predictionBankId) {
      errors.push(`Prediction bank id mismatch: bank has "${bankData.id}", deck expects "${deck.predictionBankId}"`);
    }
    evidenceIndex = indexBankEvidence(bankData);
  }

  // Considerations array
  if (!Array.isArray(deck.considerations) || deck.considerations.length < 1 || deck.considerations.length > 100) {
    errors.push("considerations must be an array containing 1 to 100 cards");
  } else {
    const seenIds = new Set();
    const requiredCard = ["id", "revealFrom", "revealUntil", "headline", "shift", "connection", "question", "sourceIds"];
    const allowedCard = new Set(requiredCard);

    deck.considerations.forEach((card, idx) => {
      const label = `considerations[${idx}]${card && card.id ? ` (${card.id})` : ""}`;
      if (!card || typeof card !== "object" || Array.isArray(card)) {
        errors.push(`${label} must be an object`);
        return;
      }
      for (const k of Object.keys(card)) {
        if (!allowedCard.has(k)) {
          errors.push(`${label}: unexpected field "${k}"`);
        }
      }
      for (const req of requiredCard) {
        if (!(req in card)) {
          errors.push(`${label}: missing required field "${req}"`);
        }
      }

      if (typeof card.id !== "string" || !SLUG_RE.test(card.id)) {
        errors.push(`${label}: id must match slug pattern`);
      } else if (seenIds.has(card.id)) {
        errors.push(`${label}: duplicate card id "${card.id}"`);
      } else {
        seenIds.add(card.id);
      }

      if (!isYear(card.revealFrom) || !isYear(card.revealUntil)) {
        errors.push(`${label}: revealFrom and revealUntil must be integer years in 2020..2300`);
      } else {
        if (card.revealFrom > card.revealUntil) {
          errors.push(`${label}: revealFrom (${card.revealFrom}) must be <= revealUntil (${card.revealUntil})`);
        }
        if (startYear !== null && endYear !== null) {
          if (card.revealFrom < startYear || card.revealUntil > endYear) {
            errors.push(`${label}: window ${card.revealFrom}-${card.revealUntil} falls outside horizon ${startYear}-${endYear}`);
          }
        }
      }

      const limits = { headline: 120, shift: 360, connection: 600, question: 360 };
      for (const [field, maxLen] of Object.entries(limits)) {
        if (!isNonEmptyPlainText(card[field], maxLen)) {
          errors.push(`${label}: ${field} must be nonempty plain text (<= ${maxLen} chars, no HTML/control chars)`);
        }
      }

      if (!Array.isArray(card.sourceIds) || card.sourceIds.length < 1 || card.sourceIds.length > 3) {
        errors.push(`${label}: sourceIds must be an array of 1 to 3 strings`);
      } else {
        const seenSrc = new Set();
        for (const sid of card.sourceIds) {
          if (typeof sid !== "string" || sid.length > 160 || !SOURCE_TRIM_RE.test(sid) || BAD_TEXT_RE.test(sid)) {
            errors.push(`${label}: invalid sourceId format ${JSON.stringify(sid)}`);
            continue;
          }
          if (seenSrc.has(sid)) {
            errors.push(`${label}: duplicate sourceId "${sid}"`);
            continue;
          }
          seenSrc.add(sid);

          if (evidenceIndex) {
            const entry = evidenceIndex.get(sid);
            if (!entry) {
              errors.push(`${label}: sourceId "${sid}" not found in bank "${bankData.id}"`);
              continue;
            }
            if (entry.kind === "milestone" && entry.status !== "predicted") {
              errors.push(`${label}: milestone "${sid}" has status "${entry.status}" (expected "predicted")`);
            }
            if (entry.year === null) {
              errors.push(`${label}: sourceId "${sid}" has no valid 4-digit year in bank`);
            } else if (isYear(card.revealFrom) && entry.year > card.revealFrom + 3) {
              errors.push(`${label}: sourceId "${sid}" year ${entry.year} exceeds revealFrom + 3 (${card.revealFrom + 3})`);
            }
          }
        }
      }
    });
  }

  if (errors.length > 0) {
    console.error(`FAIL: ${deckPath} (${errors.length} error${errors.length === 1 ? "" : "s"})`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log(
    `OK: ${deck.scenarioSlug} (${deck.considerations.length} cards, bank ${deck.predictionBankId} [${path.basename(bankPath)}], horizon ${startYear}-${endYear})`
  );
}

main();
