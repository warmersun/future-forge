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
 * Inventory and export built-in curated JavaScript seed Quests as readable
 * JSON documents constructed via the game's own localScenariosForGlobal() and
 * normalizeMission() functions.
 *
 * Usage:
 *   node scripts/export-built-in-quests.mjs --list [--themes=water,education] [--json]
 *   node scripts/export-built-in-quests.mjs --seed=water-paddy-step-wells
 *   node scripts/export-built-in-quests.mjs --themes=water --out /tmp/water-quests
 *   node scripts/export-built-in-quests.mjs --out /tmp/all-built-in-quests
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CURATED_COLLAPSE_YEARS,
  CURATED_MAX_COLLAPSE_YEAR,
  CURATED_TARGET_CONSIDERATIONS,
  curatedConsiderationPath,
  GAME,
  GLOBALS,
  localScenariosForGlobal,
} from "../js/data.js";
import { normalizeMission } from "../js/mission-normalize.js";
import { briefForGlobal } from "../js/problem-briefs.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const usage = [
  "Usage: node scripts/export-built-in-quests.mjs [options]",
  "  --list, --inventory       List built-in curated Quests (human table or --json)",
  "  --themes=<a,b>            Filter to one or more theme IDs",
  "  --seed=<seedId>           Filter to a single permanent seedId",
  "  --out <dir>               Write manifest, per-Quest JSONs, and theme bundles",
  "  --json                    Emit JSON output to stdout",
  "  --help                    Show this help message",
].join("\n");

function parseArgs(argv) {
  let list = false;
  let json = false;
  let help = false;
  let outDir = null;
  let seedFilter = null;
  const themes = [];
  let sawThemes = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--list" || arg === "--inventory") list = true;
    else if (arg === "--json") json = true;
    else if (arg.startsWith("--out=")) outDir = arg.slice("--out=".length).trim();
    else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) return { error: "--out requires a directory path" };
      outDir = next;
      i++;
    } else if (arg.startsWith("--seed=")) {
      seedFilter = arg.slice("--seed=".length).trim();
    } else if (arg === "--seed") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) return { error: "--seed requires a seedId" };
      seedFilter = next;
      i++;
    } else if (arg.startsWith("--themes=")) {
      sawThemes = true;
      themes.push(...arg.slice("--themes=".length).split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg === "--themes") {
      sawThemes = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) return { error: "--themes requires one or more theme IDs" };
      themes.push(...next.split(",").map((s) => s.trim()).filter(Boolean));
      i++;
    } else {
      return { error: `Unknown argument: ${arg}` };
    }
  }
  if (help) return { help: true };
  if (sawThemes && !themes.length) return { error: "--themes was set with no theme IDs" };
  const themeFilter = sawThemes ? [...new Set(themes)] : null;
  if (themeFilter) {
    const known = new Set(GLOBALS.filter((g) => g.id !== "other").map((g) => g.id));
    const unknown = themeFilter.filter((id) => !known.has(id));
    if (unknown.length) return { error: `Unknown theme ID(s): ${unknown.join(", ")}` };
  }
  return { list, json, outDir: outDir ? path.resolve(outDir) : null, seedFilter, themeFilter };
}

function readDefaultBankId() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "predictions/default.json"), "utf8"));
  if (typeof raw?.id !== "string" || !raw.id.trim()) {
    throw new Error("predictions/default.json is missing a valid internal id");
  }
  return raw.id;
}

function buildExports({ themeFilter, seedFilter }) {
  const defaultBankId = readDefaultBankId();
  const themes = GLOBALS.filter(
    (g) => g.id !== "other" && (!themeFilter || themeFilter.includes(g.id))
  );
  const bundles = [];
  const quests = [];

  for (const g of themes) {
    const themeBrief = briefForGlobal(g) || null;
    const rawVariants = localScenariosForGlobal(g, { count: 4, salt: 0 });
    const exportedQuests = [];
    for (let i = 0; i < rawVariants.length; i++) {
      const m = normalizeMission(rawVariants[i], g.id);
      if (!m.seedId) {
        throw new Error(`Curated scenario ${g.id}[${i}] (${m.title}) is missing permanent seedId`);
      }
      if (seedFilter && m.seedId !== seedFilter) continue;
      const considerationDeckPath = curatedConsiderationPath(g.id, m.seedId);
      const doc = {
        schema: "future-forge.built-in-quest-export/v1",
        id: m.seedId,
        seedId: m.seedId,
        variantId: m.id,
        themeId: g.id,
        themeTitle: g.title,
        themeKind: g.kind,
        predictionBankId: defaultBankId,
        considerationDeckPath,
        clock: {
          startYear: m.startYear ?? GAME.startYear,
          defaultCollapseYear: m.collapseYear,
          supportedCollapseYears: [...CURATED_COLLAPSE_YEARS],
          playableYearRange: [m.startYear ?? GAME.startYear, CURATED_MAX_COLLAPSE_YEAR - 1],
          yearsPerTurn: m.yearsPerTurn ?? GAME.yearsPerTurn,
          targetConsiderations: CURATED_TARGET_CONSIDERATIONS,
        },
        mission: {
          title: m.title,
          place: m.place,
          summary: m.summary || "",
          scene: m.scene,
          briefMd: m.briefMd,
          stakeholder: m.stakeholder,
          startYear: m.startYear ?? GAME.startYear,
          collapseYear: CURATED_MAX_COLLAPSE_YEAR,
          defaultCollapseYear: m.collapseYear,
          yearsPerTurn: m.yearsPerTurn ?? GAME.yearsPerTurn,
          pressure: m.pressure,
          pressureRise: m.pressureRise,
          winMax: m.winMax,
          pressureDesc: m.pressureDesc,
          crisisRoles: m.crisisRoles || ["local", "global", "support"],
          suggested: m.suggested,
          ...(m.suggestedWhy ? { suggestedWhy: m.suggestedWhy } : {}),
          visionTheme: m.visionTheme,
          ...(Array.isArray(m.rules) && m.rules.length ? { rules: m.rules } : {}),
        },
      };
      exportedQuests.push(doc);
      quests.push(doc);
    }
    if (exportedQuests.length) {
      bundles.push({
        schema: "future-forge.built-in-theme-bundle/v1",
        themeId: g.id,
        themeTitle: g.title,
        themeKind: g.kind,
        themeBlurb: g.blurb,
        themeBrief,
        predictionBankId: defaultBankId,
        clock: {
          startYear: GAME.startYear,
          supportedCollapseYears: [...CURATED_COLLAPSE_YEARS],
          playableYearRange: [GAME.startYear, CURATED_MAX_COLLAPSE_YEAR - 1],
          yearsPerTurn: GAME.yearsPerTurn,
          targetConsiderations: CURATED_TARGET_CONSIDERATIONS,
        },
        quests: exportedQuests,
      });
    }
  }

  return { defaultBankId, bundles, quests };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage);
    return;
  }
  if (opts.error) {
    console.error(opts.error);
    console.error(usage);
    process.exit(2);
  }

  const { defaultBankId, bundles, quests } = buildExports(opts);
  if (opts.seedFilter && !quests.length) {
    console.error(`Unknown curated seedId: ${opts.seedFilter}`);
    process.exit(2);
  }

  if (opts.outDir) {
    fs.mkdirSync(opts.outDir, { recursive: true });
    for (const bundle of bundles) {
      const themeDir = path.join(opts.outDir, bundle.themeId);
      fs.mkdirSync(themeDir, { recursive: true });
      fs.writeFileSync(
        path.join(themeDir, "theme-bundle.json"),
        `${JSON.stringify(bundle, null, 2)}\n`
      );
      for (const q of bundle.quests) {
        fs.writeFileSync(
          path.join(themeDir, `${q.seedId}.json`),
          `${JSON.stringify(q, null, 2)}\n`
        );
      }
    }
    const manifest = {
      schema: "future-forge.built-in-quest-manifest/v1",
      generatedAt: new Date().toISOString(),
      defaultBankId,
      totalThemes: bundles.length,
      totalQuests: quests.length,
      clock: {
        startYear: GAME.startYear,
        supportedCollapseYears: [...CURATED_COLLAPSE_YEARS],
        playableYearRange: [GAME.startYear, CURATED_MAX_COLLAPSE_YEAR - 1],
        yearsPerTurn: GAME.yearsPerTurn,
        targetConsiderations: CURATED_TARGET_CONSIDERATIONS,
      },
      themes: bundles.map((b) => ({
        themeId: b.themeId,
        themeTitle: b.themeTitle,
        bundlePath: `${b.themeId}/theme-bundle.json`,
        quests: b.quests.map((q) => ({
          seedId: q.seedId,
          variantId: q.variantId,
          title: q.mission.title,
          defaultCollapseYear: q.clock.defaultCollapseYear,
          exportPath: `${b.themeId}/${q.seedId}.json`,
          considerationDeckPath: q.considerationDeckPath,
        })),
      })),
    };
    fs.writeFileSync(
      path.join(opts.outDir, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`
    );
    console.log(
      `Exported ${quests.length} built-in Quest(s) across ${bundles.length} theme(s) to ${opts.outDir}`
    );
    return;
  }

  if (opts.list) {
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            defaultBankId,
            totalThemes: bundles.length,
            totalQuests: quests.length,
            quests: quests.map((q) => ({
              themeId: q.themeId,
              themeTitle: q.themeTitle,
              seedId: q.seedId,
              variantId: q.variantId,
              title: q.mission.title,
              place: q.mission.place,
              defaultCollapseYear: q.clock.defaultCollapseYear,
              considerationDeckPath: q.considerationDeckPath,
            })),
          },
          null,
          2
        )
      );
      return;
    }
    console.log(
      `Built-in curated Quests: ${quests.length} across ${bundles.length} theme(s) (bank: ${defaultBankId})`
    );
    for (const q of quests) {
      console.log(
        `  ${q.themeId.padEnd(16)} ${q.seedId.padEnd(56)} [${q.clock.defaultCollapseYear}] ${q.mission.title} -> ${q.considerationDeckPath}`
      );
    }
    return;
  }

  if (opts.seedFilter && quests.length === 1) {
    console.log(JSON.stringify(quests[0], null, 2));
    return;
  }

  console.log(JSON.stringify({ defaultBankId, totalThemes: bundles.length, totalQuests: quests.length, themes: bundles }, null, 2));
}

main();
