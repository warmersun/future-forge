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
 * Scan a designated folder for Future Forge quest tile JSON files.
 * Used by the game server (GET /api/quests) and unit tests.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { validateConsiderationDeck } from "./authored-considerations.js";
import { considerationQuestId } from "./server/package-paths.mjs";
import { resolveLocalPackage } from "./server/quest-package-resolver.mjs";
import { getWorldForesightBank } from "./sim/world-foresight.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

/**
 * Resolve quests directory (env FF_QUESTS_DIR or <repo>/quests).
 * @param {string} [root=ROOT]
 */
export function resolveQuestsDir(root = ROOT) {
  const env = process.env.FF_QUESTS_DIR;
  if (env && String(env).trim()) {
    return path.isAbsolute(env) ? env : path.join(root, env);
  }
  return path.join(root, "quests");
}

/**
 * Ensure folder exists (creates empty dir + does not write README).
 * @param {string} dir
 */
export function ensureQuestsDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* ignore */
  }
  return dir;
}

// Only the conventional quests/ layout opts into sibling reads. Use the same
// exact member names as packages; never follow links out of considerations/.
function readSidecar(root, file) {
  const folder = fs.lstatSync(path.join(root, "considerations"), { throwIfNoEntry: false });
  if (!folder) return undefined;
  if (!folder.isDirectory()) throw new Error("unsafe_considerations_directory");
  const target = path.join(root, file);
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile()) throw new Error("unsafe_consideration_file");
  const bytes = fs.readFileSync(target, { flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function localDeck(root, name, questId, inline, errors) {
  const sidecar = `considerations/${questId}.json`;
  let file = name;
  let raw = inline;
  if (root && considerationQuestId(sidecar) === questId) {
    try {
      const sibling = readSidecar(root, sidecar);
      if (sibling !== undefined) {
        if (inline !== undefined) throw new Error("duplicate_consideration_deck");
        file = sidecar;
        raw = sibling;
      }
    } catch (e) {
      errors.push({ file: sidecar, error: e instanceof SyntaxError ? "invalid_json" : e.code || e.message });
      return null;
    }
  }
  if (raw === undefined) return null;
  const checked = validateConsiderationDeck(raw, {
    questId, bankId: "future-forge-default", bank: getWorldForesightBank(),
  });
  if (!checked.ok) errors.push({ file, error: "invalid_consideration_deck", details: checked.errors });
  return checked.deck;
}

/**
 * @param {string} [dir]
 * @returns {Promise<{
 *   dir: string,
 *   quests: object[],
 *   errors: { file: string, error: string, details?: string[] }[],
 * }>}
 */
export async function scanQuestsFolder(dir = resolveQuestsDir(), opts = {}) {
  ensureQuestsDir(dir);
  const questsDir = path.resolve(dir);
  const sidecarRoot = path.basename(questsDir) === "quests" ? path.dirname(questsDir) : null;
  const { parseQuestTileJson, validateQuestDocument, catalogRecordFromValidated } =
    await import(pathToFileURL(path.join(ROOT, "js/quest-tile.js")).href);

  /** @type {object[]} */
  const quests = [];
  /** @type {{ file: string, error: string, details?: string[] }[]} */
  const errors = [];

  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    return {
      dir,
      quests: [],
      errors: [{ file: dir, error: e.message || "read_failed" }],
    };
  }

  const jsonFiles = names
    .filter((n) => n.toLowerCase().endsWith(".json") && !n.startsWith("."))
    .sort((a, b) => a.localeCompare(b));

  for (const name of jsonFiles) {
    const filePath = path.join(dir, name);
    let st;
    try {
      st = fs.statSync(filePath);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;

    let raw;
    try {
      raw = fs.readFileSync(filePath, "utf8");
    } catch (e) {
      errors.push({ file: name, error: e.message || "read_failed" });
      continue;
    }

    const parsed = parseQuestTileJson(raw);
    if (!parsed.ok) {
      errors.push({ file: name, error: parsed.error || "invalid_json" });
      continue;
    }

    // Validate the base quest independently: an optional local deck must not
    // hide it, and a delivery copy cannot supply or veto a package's deck.
    const tile = parsed.value;
    const inline = tile.considerationDeck ?? tile.mission?.considerationDeck;
    if (tile.kind !== "module") {
      delete tile.considerationDeck;
      delete tile.mission?.considerationDeck;
    }
    const v = validateQuestDocument(tile);
    if (!v.ok) {
      errors.push({
        file: name,
        error: v.error || "validation_failed",
        details: v.details,
      });
      continue;
    }

    const release = v.mission && opts.packageRegistry?.questRelease(v.tile.id);
    let deck;
    let resolved;
    if (v.mission?.predictionBankId || release) {
      const packageRef = release ? {
        packageId: release.packageId,
        revision: release.revision,
        questId: v.tile.id,
      } : null;
      resolved = packageRef ? resolveLocalPackage(opts.packageRegistry, packageRef) : null;
      if (!resolved?.ok || resolved.bank?.id !== v.mission.predictionBankId) {
        errors.push({ file: name, error: resolved?.code || "package_dependency_missing" });
        continue;
      }
      deck = resolved.record.mission.considerationDeck;
    } else if (v.mission) {
      // A generated or normalized ID is not an authored filename.
      const root = tile.id === v.tile.id ? sidecarRoot : null;
      deck = localDeck(root, name, v.tile.id, inline, errors);
    }
    if (deck) {
      v.tile.considerationDeck = deck;
      v.mission.considerationDeck = deck;
    }
    const rec = catalogRecordFromValidated(v, { file: name, source: "hosted" });
    if (!rec) continue;
    if (resolved) {
      const { packageRef } = resolved;
      rec.packageRef = packageRef;
      rec.trust = "local-import";
      rec.mission.packageRef = packageRef;
      rec.mission.runWorld = { packageRef, bank: resolved.bank, trust: "local-import", questId: rec.id };
    }
    quests.push(rec);
  }

  return { dir, quests, errors };
}
