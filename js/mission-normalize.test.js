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
import { normalizeMission } from "./mission-normalize.js";
import { createRunWorld, prepareRunWorld } from "./sim/run-world.js";

const bank = {
  schema: "future-forge.predictions/v2", id: "bank-a", title: "Synthetic calendar",
  predictions: [{ id: "test-row", year: 2026, headline: "Synthetic", detail: "Not a real prediction." }],
};
const packageRef = { packageId: "package-a", questId: "quest-a", revision: `sha256:${"ab".repeat(32)}` };
function mission(trust = "official") {
  return { id: "quest-a", globalId: "water", source: trust === "official" ? "remote" : "imported", access: "account", predictionBankId: bank.id, packageRef,
    runWorld: createRunWorld({ bank, packageRef, questId: "quest-a", trust }) };
}

describe("shared browser mission normalization", () => {
  it("survives catalog and selected-start normalization with an unrelated ambient bank", () => {
    const raw = mission();
    const catalog = normalizeMission(raw, "water");
    const selected = normalizeMission(catalog, catalog.globalId);
    const started = prepareRunWorld(selected, { loadedBank: { id: "unrelated" }, year: 2026 });
    assert.equal(started.ok, true);
    assert.equal(started.world.bank.id, bank.id);
    assert.deepEqual(selected.packageRef, packageRef);
    assert.deepEqual(selected.runWorld.packageRef, packageRef);
    assert.equal(selected.predictionBankId, bank.id);
    assert.equal(selected.access, "account");
    selected.runWorld.bank.predictions[0].year = 2040;
    selected.packageRef.packageId = "mutated";
    assert.equal(raw.runWorld.bank.predictions[0].year, 2026);
    assert.equal(catalog.runWorld.bank.predictions[0].year, 2026);
    assert.equal(raw.packageRef.packageId, "package-a");
  });

  it("deep-clones a valid legacy run world without promoting it", () => {
    const raw = { id: "legacy", runWorld: createRunWorld({ bank, questId: "legacy", trust: "legacy" }) };
    const normalized = normalizeMission(raw, "water");
    assert.equal(normalized.runWorld.bank.id, bank.id);
    assert.equal(normalized.runWorld.trust, "legacy");
    normalized.runWorld.bank.predictions[0].year = 2040;
    assert.equal(raw.runWorld.bank.predictions[0].year, 2026);
  });

  it("does not promote an imported package to official", () => {
    const normalized = normalizeMission(mission("local-import"), "water");
    const restored = prepareRunWorld(normalized, { restoring: true, loadedBank: { id: "other" } });
    assert.equal(normalized.source, "imported");
    assert.equal(restored.ok, true);
    assert.equal(restored.world.trust, "local-import");
  });

  it("retains literal malformed refs but rejects their world instead of downgrading to legacy", () => {
    const raw = mission();
    raw.packageRef = { ...packageRef, revision: ` ${packageRef.revision}` };
    const normalized = normalizeMission(raw, "water");
    assert.deepEqual(normalized.packageRef, raw.packageRef);
    assert.equal(normalized.runWorld, undefined);
    assert.equal(prepareRunWorld(normalized, { loadedBank: bank }).ok, false);
  });

  it("does not retain invalid or mismatched packaged banks", () => {
    for (const badBank of [null, { id: "wrong", predictions: [] }, { ...bank, id: "another-bank" }]) {
      const raw = mission();
      raw.runWorld.bank = badBank;
      const normalized = normalizeMission(raw, "water");
      assert.equal(normalized.runWorld, undefined);
      assert.equal(normalized.predictionBankId, bank.id);
      assert.equal(prepareRunWorld(normalized, { loadedBank: bank }).ok, false);
    }
  });

  it("retains seedId and seedId-bound considerationDeck for curated quests only", () => {
    const deck = {
      schema: "future-forge.considerations/v1",
      questId: "water-paddy-step-wells",
      predictionBankId: "future-forge-default",
      considerations: [
        {
          id: "c1",
          revealFrom: 2026,
          revealUntil: 2028,
          headline: "Runoff records affect crop credit.",
          shift: "Local lenders may ask for water monitoring records.",
          connection: "Paddy Step Wells farmers face seasonal debt stress.",
          question: "Who keeps monitoring records during heavy rains?",
          sourceIds: ["trend:solar-grid-scale:solar-meets-current-demand-2030"],
        },
      ],
    };
    const curated = normalizeMission(
      {
        id: "gen-water-0-0-d13",
        seedId: "water-paddy-step-wells",
        globalId: "water",
        source: "curated",
        title: "Fertilizer runoff fouling the Paddy Step Wells",
        considerationDeck: deck,
      },
      "water"
    );
    assert.equal(curated.seedId, "water-paddy-step-wells");
    assert.equal(curated.considerationDeck?.questId, "water-paddy-step-wells");

    const aiGen = normalizeMission(
      {
        id: "gen-water-ai-123",
        seedId: "water-paddy-step-wells",
        globalId: "water",
        source: "generated",
        title: "Fresh AI quest",
        considerationDeck: deck,
      },
      "water"
    );
    assert.equal(aiGen.seedId, undefined);
    assert.equal(aiGen.considerationDeck, undefined);
  });
});
