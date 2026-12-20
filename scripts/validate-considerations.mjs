#!/usr/bin/env node
/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

Future Forge is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with Future Forge. If not, see <https://www.gnu.org/licenses/>.
*/

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { selectAuthoredConsideration, validateConsiderationDeck } from "../js/authored-considerations.js";
import { allTechIds, GAME } from "../js/data.js";
import { validatePredictionsBank } from "../js/sim/world-foresight.js";

const usage = "Usage: node scripts/validate-considerations.mjs [source-root] [--require-all] [--pack-v2]";
const args = process.argv.slice(2);
const requireAll = args.includes("--require-all");
const packV2 = args.includes("--pack-v2");
const roots = args.filter(arg => arg !== "--require-all" && arg !== "--pack-v2");
if (roots.length > 1 || roots[0]?.startsWith("-")) {
  console.error(usage);
  process.exit(roots[0] === "--help" ? 0 : 2);
}
const root = roots.length ? path.resolve(roots[0]) : fileURLToPath(new URL("../", import.meta.url));
let failures = 0;
function fail(message) {
  console.error(`FAIL ${message}`);
  failures++;
}

// Keep the filename separate from document identity. In the repository a lesson's
// filename can differ from its id and default.json is a calendar role, not an id.
function readFolder(folder) {
  const dir = path.join(root, folder);
  const docs = new Map();
  if (!fs.existsSync(dir)) return docs;
  for (const name of fs.readdirSync(dir).sort()) {
    const file = `${folder}/${name}`;
    if (!name.endsWith(".json")) {
      if (folder === "considerations" && fs.statSync(path.join(dir, name)).isDirectory()) {
        fail(`${file}: expected a flat considerations/<questId>.json`);
      }
      continue;
    }
    try {
      const bytes = fs.readFileSync(path.join(dir, name));
      docs.set(name, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    } catch (error) {
      fail(`${file}: invalid UTF-8 JSON: ${error.message}`);
      // Keep malformed sidecars present for ownership and gap accounting.
      if (folder === "considerations") docs.set(name, undefined);
    }
  }
  return docs;
}

function checkCoverage(deck, mission, file) {
  // Match the quest-tile clock defaults; reject invalid ranges before walking them.
  const startYear = mission?.startYear ?? GAME.startYear;
  const collapseYear = mission?.collapseYear ?? GAME.startYear + 8;
  if (!Number.isInteger(startYear) || !Number.isInteger(collapseYear) ||
      startYear < 2020 || collapseYear > 2301 || startYear >= collapseYear) {
    fail(`${file}: invalid mission startYear / collapseYear (${startYear} / ${collapseYear})`);
    return;
  }
  const last = collapseYear - 1;
  for (const card of deck.considerations) {
    if (card.revealUntil < startYear || card.revealFrom > last) {
      fail(`${file}: unreachable card ${card.id} outside ${startYear}–${last}`);
    }
  }
  // Exercise the runtime reservation rule. One safe opening Ask, then one unseen
  // card per destination year. Expiry ties are interchangeable for coverage.
  const seenIds = new Set();
  for (let year = startYear; year <= last; year++) {
    const trigger = year === startYear ? "manual" : "auto";
    const card = selectAuthoredConsideration(deck, { year, collapseYear, seenIds, trigger, random: () => 0 });
    if (card) seenIds.add(card.id);
    else fail(`${file}: no ${trigger === "manual" ? "manual Ask" : "annual reveal"} available in ${year}`);
  }
  return `manual ${startYear}, annual ${last === startYear ? "none" : `${startYear + 1}–${last}`}`;
}

function validateTree() {
  const quests = readFolder("quests");
  const predictions = readFolder("predictions");
  const sidecars = readFolder("considerations");
  if (!quests.size) fail(`no Quest JSON files found in ${path.join(root, "quests")}`);
  const banks = new Map();
  const techIds = allTechIds();
  for (const [name, doc] of predictions) {
    const file = `predictions/${name}`;
    const { bank, errors } = validatePredictionsBank(doc, techIds);
    if (!bank) {
      fail(`${file}: ${errors.join("; ")}`);
      continue;
    }
    if (doc.id !== bank.id) fail(`${file}: expected exact bank id ${bank.id}`);
    if (banks.has(bank.id)) fail(`${file}: duplicate bank id ${bank.id}`);
    if (packV2 && name !== `${bank.id}.json`) fail(`${file}: expected predictions/${bank.id}.json`);
    banks.set(bank.id, bank);
  }

  const ids = new Set();
  let playable = 0, valid = 0, missing = 0;
  for (const [name, tile] of quests) {
    const file = `quests/${name}`;
    const id = tile?.id;
    if (typeof id !== "string" || !id.trim()) {
      fail(`${file}: missing quest id`);
      continue;
    }
    if (ids.has(id)) {
      fail(`${file}: duplicate quest id ${id}`);
      continue;
    }
    ids.add(id);
    if (packV2 && name !== `${id}.json`) fail(`${file}: expected quests/${id}.json`);
    const inline = Object.hasOwn(tile, "considerationDeck");
    const sidecar = sidecars.has(`${id}.json`);
    if (Object.hasOwn(tile.mission ?? {}, "considerationDeck")) {
      fail(`${file}: move mission.considerationDeck to the top level`);
    }
    const boundId = Object.hasOwn(tile, "predictionBankId") ? tile.predictionBankId : tile.mission?.predictionBankId;
    if (tile.kind === "module") {
      if (inline || sidecar) fail(`${file}: module wrapper ${id} cannot have a deck`);
      if (boundId !== undefined) fail(`${file}: module wrapper cannot set predictionBankId`);
      continue;
    }
    playable++;
    if (packV2 && !tile.predictionBankId) fail(`${file}: v2 requires an explicit top-level predictionBankId`);
    if (inline && sidecar) {
      fail(`${file}: duplicate inline and sidecar considerationDeck for ${id}`);
      continue;
    }
    if (!inline && !sidecar) {
      if (packV2 && boundId && !banks.has(boundId)) fail(`${file}: missing bank ${boundId}`);
      missing++;
      const message = `MISSING deck for ${id} (${file})`;
      if (requireAll) fail(message);
      else console.log(message);
      continue;
    }
    const source = inline ? `${file}: considerationDeck` : `considerations/${id}.json`;
    const raw = inline ? tile.considerationDeck : sidecars.get(`${id}.json`);
    if (raw === undefined) continue; // Read error already reported.
    const bankId = boundId === undefined ? predictions.get("default.json")?.id : boundId;
    const bank = banks.get(bankId);
    if (!bank) {
      fail(`${source}: missing bank ${bankId ?? "predictions/default.json"}`);
      continue;
    }
    const { deck, errors } = validateConsiderationDeck(raw, { questId: id, bank, bankId });
    if (!deck) {
      fail(`${source}: ${errors.join("; ")}`);
      continue;
    }
    const before = failures;
    const coverage = checkCoverage(deck, tile.mission, source);
    if (failures === before) {
      valid++;
      console.log(`OK ${id} (${bank.id}): ${deck.considerations.length} cards; ${coverage}`);
    }
  }
  for (const name of sidecars.keys()) {
    if (!ids.has(name.slice(0, -5))) fail(`orphan considerations/${name}: no matching quest id`);
  }
  console.log(`Playable Quests: ${playable}; ${valid} valid decks; ${missing} missing; errors: ${failures}`);
}

try {
  validateTree();
} catch (error) {
  fail(error.message);
}
process.exitCode = failures ? 1 : 0;
