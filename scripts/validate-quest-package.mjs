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

/**
 * Validate banks, scenario grants and Consideration decks in a source tree or extracted package.
 * Usage: node scripts/validate-quest-package.mjs <srcdir>
 *
 * Prints one JSON object: { ok, errors, warnings, bindings }.
 * Exit 0 when the world bindings are closed. Exit 1 on a binding error.
 * V1 may carry an inline default-bank deck but no sidecars.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { allTechIds } = await import(pathToFileURL(path.join(root, "js/data.js")).href);
const { predictionBankIdOf, validatePackageBanks } = await import(
  pathToFileURL(path.join(root, "js/quest-package.js")).href
);

const src = process.argv[2];
if (!src) {
  console.error("Usage: node scripts/validate-quest-package.mjs <srcdir>");
  process.exit(2);
}
const abs = path.resolve(src);
if (!fs.existsSync(abs)) {
  console.error(`not a directory: ${abs}`);
  process.exit(2);
}

function readJsonDir(folder) {
  const dir = path.join(abs, folder);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .map((entry) => {
      if (folder === "considerations" && (!entry.isFile() || !entry.name.endsWith(".json"))) {
        throw new Error(`${folder}/${entry.name}: expected considerations/<playable-quest-id>.json`);
      }
      return entry.name;
    })
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        const bytes = fs.readFileSync(path.join(dir, name));
        const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        return { name, doc: JSON.parse(json) };
      } catch {
        throw new Error(`${folder}/${name}: expected readable UTF-8 JSON`);
      }
    });
}

function validateTree() {
  const quests = readJsonDir("quests").map((row) => ({
    id: row.doc?.id,
    kind: row.doc?.kind || "quest",
    file: `quests/${row.name}`,
    tile: row.doc,
  }));
  const bankRows = readJsonDir("predictions");
  const banks = Object.fromEntries(bankRows.map((row) => [row.name, row.doc]));
  const sidecars = readJsonDir("considerations");
  const considerations = Object.fromEntries(sidecars.map(({ name, doc }) => [path.basename(name, ".json"), doc]));
  const requireBanks = sidecars.length > 0 || bankRows.length > 0 || quests.some((q) => predictionBankIdOf(q.tile));
  if (!requireBanks) {
    // V1 has no packaged calendar. Bind only inline decks to the repository
    // default for this check, without changing the file or publishing a binding.
    const inline = quests.filter((q) => q.kind !== "module" && Object.hasOwn(q.tile ?? {}, "considerationDeck"));
    if (inline.length) {
      const bankId = "future-forge-default";
      banks[`${bankId}.json`] = JSON.parse(fs.readFileSync(path.join(root, "predictions/default.json"), "utf8"));
      for (const q of inline) q.tile = { ...q.tile, predictionBankId: bankId };
    }
  }
  const result = validatePackageBanks({ quests, banks, considerations, techIds: allTechIds(), requireBanks });
  return requireBanks ? result : { ...result, bindings: [] };
}

let result;
try {
  result = validateTree();
} catch (error) {
  result = { ok: false, errors: [{ code: "package_dependency_missing", message: error.message }], warnings: [], bindings: [] };
}
const payload = {
  ok: result.ok,
  errors: result.errors,
  warnings: result.warnings,
  bindings: result.bindings,
};
process.stdout.write(`${JSON.stringify(payload)}\n`);
process.exit(result.ok ? 0 : 1);
