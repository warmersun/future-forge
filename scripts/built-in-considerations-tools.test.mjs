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

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const exportCli = fileURLToPath(new URL("./export-built-in-quests.mjs", import.meta.url));
const reportCli = fileURLToPath(new URL("./report-considerations-coverage.mjs", import.meta.url));
const defaultBankFile = fileURLToPath(new URL("../predictions/default.json", import.meta.url));

function runNode(script, args = []) {
  const res = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

describe("export-built-in-quests.mjs", () => {
  it("lists all 172 quests across 43 themes as JSON", () => {
    const res = runNode(exportCli, ["--list", "--json"]);
    assert.equal(res.status, 0, res.stderr);
    const data = JSON.parse(res.stdout);
    assert.equal(data.defaultBankId, "future-forge-default");
    assert.equal(data.totalThemes, 43);
    assert.equal(data.totalQuests, 172);
    assert.equal(new Set(data.quests.map((q) => q.seedId)).size, 172);
  });

  it("exports readable per-quest JSONs, theme bundle, and manifest for a theme", (t) => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "ff-export-"));
    t.after(() => fs.rmSync(out, { recursive: true, force: true }));
    const res = runNode(exportCli, ["--themes=water", "--out", out]);
    assert.equal(res.status, 0, res.stderr);

    const manifest = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    assert.equal(manifest.totalThemes, 1);
    assert.equal(manifest.totalQuests, 4);

    const bundle = JSON.parse(fs.readFileSync(path.join(out, "water/theme-bundle.json"), "utf8"));
    assert.equal(bundle.themeId, "water");
    assert.equal(bundle.quests.length, 4);
    assert.ok(bundle.themeBrief?.currentState);

    const paddy = JSON.parse(
      fs.readFileSync(path.join(out, "water/water-paddy-step-wells.json"), "utf8")
    );
    assert.equal(paddy.seedId, "water-paddy-step-wells");
    assert.equal(paddy.predictionBankId, "future-forge-default");
    assert.deepEqual(paddy.clock.supportedCollapseYears, [2032, 2034, 2036]);
    assert.ok(paddy.mission.briefMd);
    assert.ok(paddy.mission.pressure);
    assert.ok(paddy.mission.suggestedWhy);
  });

  it("prints a single exported quest with --seed", () => {
    const res = runNode(exportCli, ["--seed=water-paddy-step-wells"]);
    assert.equal(res.status, 0, res.stderr);
    const q = JSON.parse(res.stdout);
    assert.equal(q.seedId, "water-paddy-step-wells");
    assert.equal(q.themeId, "water");
  });
});

describe("report-considerations-coverage.mjs", () => {
  it("reports theme status, review status, and prediction usage in Markdown and JSON", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ff-report-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, "predictions"), { recursive: true });
    fs.copyFileSync(defaultBankFile, path.join(root, "predictions/default.json"));

    const writeJson = (rel, value) => {
      const full = path.join(root, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, JSON.stringify(value, null, 2));
    };

    const waterSeeds = [
      "water-paddy-step-wells",
      "water-riverfront-water-utility",
      "water-mekong-delta-coast",
      "water-chaco-rural-aqueduct-district",
    ];
    const bank = JSON.parse(fs.readFileSync(defaultBankFile, "utf8"));
    const primarySource = bank.predictions[0].id;
    const secondarySource = bank.trends[0].milestones.find((m) => m.status === "predicted");
    const secondaryId = `trend:${bank.trends[0].id}:${secondarySource.id}`;

    for (const seedId of waterSeeds) {
      const cards = [];
      for (let i = 0; i < 12; i++) {
        const year = i < 10 ? 2026 + i : 2035;
        cards.push({
          id: `card-${i + 1}`,
          revealFrom: year,
          revealUntil: year,
          headline: `Local shift ${i + 1}`,
          shift: `External change ${i + 1}.`,
          connection: `Specific assumption in ${seedId} (${i + 1}).`,
          question: `What changes first in ${seedId}?`,
          sourceIds: i % 2 === 0 ? [primarySource] : [secondaryId, primarySource],
        });
      }
      writeJson(`assets/considerations/water/${seedId}.json`, {
        schema: "future-forge.considerations/v1",
        questId: seedId,
        predictionBankId: bank.id,
        considerations: cards,
      });
    }

    writeJson("assets/considerations/review-status.json", {
      schema: "future-forge.considerations-review/v1",
      themes: { water: { status: "approved" } },
    });

    const mdRes = runNode(reportCli, ["--root", root, "--themes=water,education"]);
    assert.equal(mdRes.status, 0, mdRes.stderr);
    assert.match(mdRes.stdout, /\| Theme \| ID \| Quests \| Decks \| Cards \| Annual coverage \| Evidence \| Review \|/);
    assert.match(mdRes.stdout, /\| Clean Water \| `water` \| 4 \| 4 \| 48 \| Complete \| Valid \| Approved \|/);
    assert.match(mdRes.stdout, /\| Lack of Education \| `education` \| 4 \| 0 \| 0 \| None \| — \| — \|/);
    assert.match(mdRes.stdout, /Most Referenced Predictions/);
    assert.match(mdRes.stdout, /Never Referenced Predictions/);

    const jsonRes = runNode(reportCli, ["--root", root, "--themes=water,education", "--json"]);
    assert.equal(jsonRes.status, 0, jsonRes.stderr);
    const report = JSON.parse(jsonRes.stdout);
    assert.equal(report.totals.validDecks, 4);
    assert.equal(report.totals.missingDecks, 4);
    assert.equal(report.totals.totalCards, 48);
    assert.equal(report.predictionUsage.referencedCount, 2);
    assert.equal(report.predictionUsage.neverReferencedCount, 61);
    assert.equal(report.predictionUsage.mostReferenced[0].entryId, primarySource);
    assert.equal(report.predictionUsage.mostReferenced[0].cardCount, 48);
  });
});
