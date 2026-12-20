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
 * Generate a Considerations coverage and prediction-bank usage report for
 * built-in curated Quests.
 *
 * Usage:
 *   node scripts/report-considerations-coverage.mjs
 *   node scripts/report-considerations-coverage.mjs --themes=water,education
 *   node scripts/report-considerations-coverage.mjs --include-packaged
 *   node scripts/report-considerations-coverage.mjs --json --out /tmp/coverage.json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLOBALS } from "../js/data.js";
import { auditBuiltInConsiderations } from "./built-in-considerations-audit.mjs";

const DEFAULT_ROOT = fileURLToPath(new URL("../", import.meta.url));
const usage = [
  "Usage: node scripts/report-considerations-coverage.mjs [options]",
  "  --root <dir>              Repository root (defaults to this checkout)",
  "  --themes=<a,b>            Filter to one or more theme IDs",
  "  --include-packaged        Also count default-bank prediction usage in quests/",
  "  --json                    Emit JSON report instead of Markdown",
  "  --out <file>              Write report to file instead of stdout",
  "  --help                    Show this help message",
].join("\n");

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  let json = false;
  let includePackaged = false;
  let help = false;
  let outFile = null;
  const themes = [];
  let sawThemes = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--json") json = true;
    else if (arg === "--include-packaged") includePackaged = true;
    else if (arg.startsWith("--root=")) root = path.resolve(arg.slice("--root=".length));
    else if (arg === "--root") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) return { error: "--root requires a directory path" };
      root = path.resolve(next);
      i++;
    } else if (arg.startsWith("--out=")) outFile = path.resolve(arg.slice("--out=".length));
    else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) return { error: "--out requires a file path" };
      outFile = path.resolve(next);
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
  return { root, json, includePackaged, outFile, themeFilter };
}

function mdCell(text) {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatMarkdown(audit) {
  const { totals, themes, predictionUsage, errors } = audit;
  const lines = [];
  lines.push("# Built-in Considerations Coverage Report");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Themes covered: **${totals.themesWithDecks} / ${totals.themesTotal}** (${totals.themesComplete} complete)`);
  lines.push(`- Quests with valid decks: **${totals.validDecks} / ${totals.questsTotal}** (${totals.missingDecks} missing, ${totals.invalidDecks} invalid)`);
  lines.push(`- Total authored cards: **${totals.totalCards} / ${totals.targetCards}** (target ${totals.targetPerQuest} per Quest)`);
  lines.push(`- Decks meeting ${totals.targetPerQuest}-card target: **${totals.meetsTargetCount} / ${totals.questsTotal}**`);
  lines.push(`- Complete annual coverage (${totals.startYear}–${totals.maxCollapseYear - 1}; collapse ${totals.collapseYears.join("/")}): **${totals.completeAnnualCount} / ${totals.questsTotal}**`);
  lines.push(`- Validation errors / orphans: **${totals.errorCount}** (${totals.orphanCount} orphan(s))`);
  lines.push("");
  lines.push("## Theme Coverage");
  lines.push("");
  lines.push("| Theme | ID | Quests | Decks | Cards | Annual coverage | Evidence | Review |");
  lines.push("|---|---|---:|---:|---:|---|---|---|");
  for (const t of themes) {
    lines.push(
      `| ${mdCell(t.themeTitle)} | \`${t.themeId}\` | ${t.questCount} | ${t.deckCount} | ${t.cards} | ${t.annualCoverage} | ${t.evidence} | ${t.review} |`
    );
  }
  lines.push("");
  lines.push(`## Prediction Bank Usage (\`${predictionUsage.bankId || "missing"}\`)`);
  lines.push("");
  lines.push(
    `- Eligible forecasts: **${predictionUsage.totalEligible}** (${predictionUsage.predictionsCount} predictions, ${predictionUsage.predictedMilestonesCount} predicted milestones)`
  );
  lines.push(
    `- Referenced: **${predictionUsage.referencedCount}** · Never referenced: **${predictionUsage.neverReferencedCount}**` +
      (predictionUsage.includePackaged
        ? ` (includes ${predictionUsage.packagedDecksCounted} packaged default-bank deck(s))`
        : "")
  );
  lines.push("");
  lines.push("### Most Referenced Predictions");
  lines.push("");
  if (!predictionUsage.mostReferenced.length) {
    lines.push("No predictions are referenced yet.");
  } else {
    lines.push("| ID | Kind | Year | Cards | Primary | Quests | Themes | Headline |");
    lines.push("|---|---|---:|---:|---:|---:|---:|---|");
    for (const r of predictionUsage.mostReferenced) {
      lines.push(
        `| \`${r.entryId}\` | ${r.kind} | ${r.year} | ${r.cardCount} | ${r.primaryCount} | ${r.questCount} | ${r.themeCount} | ${mdCell(r.headline)} |`
      );
    }
  }
  lines.push("");
  lines.push("### Never Referenced Predictions");
  lines.push("");
  if (!predictionUsage.neverReferenced.length) {
    lines.push("All eligible forecasts are referenced at least once.");
  } else {
    lines.push("| ID | Kind | Year | Headline |");
    lines.push("|---|---|---:|---|");
    for (const r of predictionUsage.neverReferenced) {
      lines.push(`| \`${r.entryId}\` | ${r.kind} | ${r.year} | ${mdCell(r.headline)} |`);
    }
  }
  if (errors.length) {
    lines.push("");
    lines.push("## Validation Errors");
    lines.push("");
    for (const err of errors) {
      lines.push(`- ${err}`);
    }
  }
  lines.push("");
  return lines.join("\n");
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
  const audit = auditBuiltInConsiderations({
    root: opts.root,
    themeFilter: opts.themeFilter,
    includePackaged: opts.includePackaged,
  });
  const output = opts.json
    ? `${JSON.stringify(
        {
          schema: "future-forge.considerations-coverage/v1",
          generatedAt: new Date().toISOString(),
          bankId: audit.bankId,
          totals: audit.totals,
          themes: audit.themes,
          quests: audit.quests,
          predictionUsage: audit.predictionUsage,
          orphans: audit.orphans,
          errors: audit.errors,
        },
        null,
        2
      )}\n`
    : formatMarkdown(audit);

  if (opts.outFile) {
    fs.mkdirSync(path.dirname(opts.outFile), { recursive: true });
    fs.writeFileSync(opts.outFile, output);
    console.log(`Wrote coverage report to ${opts.outFile}`);
  } else {
    process.stdout.write(output);
  }
}

main();
