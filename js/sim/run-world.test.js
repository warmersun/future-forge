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
import { readFileSync } from "node:fs";
import { applyAction, simSliceFromState } from "./actions.js";
import { bankForRun, createRunWorld, resetRunWorld, prepareRunWorld } from "./run-world.js";

describe("run world", () => {
  it("starts a resolved package without a matching global bank and refuses missing dependencies", () => {
    const bank = {
      schema: "future-forge.predictions/v2", id: "bank-a", title: "Synthetic calendar",
      predictions: [{ id: "test-row", year: 2026, headline: "Synthetic", detail: "Not a real prediction." }],
    };
    const packageRef = { packageId: "package-a", questId: "quest-a", revision: `sha256:${"ab".repeat(32)}` };
    const mission = {
      id: "quest-a", predictionBankId: bank.id, packageRef,
      runWorld: createRunWorld({ bank, packageRef, questId: "quest-a", trust: "local-import" }),
    };
    const started = prepareRunWorld(mission, { loadedBank: { id: "unrelated" }, year: 2026 });
    assert.equal(started.ok, true);
    assert.equal(started.world.bank.id, "bank-a");
    started.world.bank.predictions[0].year = 2039;
    assert.equal(mission.runWorld.bank.predictions[0].year, 2026);
    const missing = prepareRunWorld({ ...mission, runWorld: { ...mission.runWorld, bank: null } }, { loadedBank: bank });
    assert.equal(missing.ok, false);
    assert.equal(missing.error, "package_dependency_missing");
  });

  it("prepares a trends-only package with a milestone grant and rejects a missing target", () => {
    const read = (file) => JSON.parse(readFileSync(new URL(
      `../../test/fixtures/packages/self-contained-worlds/${file}`, import.meta.url)));
    const bank = read("predictions/harbor-clock-bank.json");
    const tile = read("quests/harbor-clock-test.json");
    const packageRef = { packageId: "worlds", questId: tile.id, revision: `sha256:${"cd".repeat(32)}` };
    const mission = { ...tile, packageRef, runWorld: createRunWorld({ bank, packageRef }) };
    const started = prepareRunWorld(mission, { year: 2026 });
    assert.equal(started.ok, true);
    assert.equal(started.world.bank.predictions, undefined);
    assert.equal(started.premise.grants[0].status, "not_yet");
    assert.equal(prepareRunWorld(mission, { year: 2027 }).premise.grants[0].status, "due");
    const sim = simSliceFromState({ year: 2026, runWorld: started.world, mission, pressure: {} });
    const tick = applyAction(sim, { type: "end_turn" });
    assert.ok(tick.sim.lastYearBulletin.highlights.some((item) =>
      item.id === "trend:harbor-tide-sensors:harbor-tide-due-2027"));

    mission.companion.exploration.premise.grants[0].milestoneId = "missing";
    assert.equal(prepareRunWorld(mission).error, "package_dependency_missing");
  });

  it("does not silently restore an assumed legacy run without its saved bank", () => {
    const mission = { id: "legacy", companion: { exploration: { premise: { mode: "assumed", bankId: "legacy-bank" } } } };
    const result = prepareRunWorld(mission, { restoring: true, loadedBank: { id: "legacy-bank" } });
    assert.equal(result.ok, false);
    assert.equal(result.error, "legacy_world_unresolved");
    assert.match(result.message, /preserve|export/i);
  });

  it("uses the bound bank and ignores a leftover mission bank", () => {
    const state = {
      runWorld: createRunWorld({
        packageRef: { packageId: "a", revision: "sha256:" + "ab".repeat(32), questId: "a" },
        bank: { id: "bank-a", predictions: [{ id: "a-row" }] },
        questId: "a",
      }),
      mission: { pinnedPredictionsBank: { id: "bank-b", predictions: [{ id: "b-row" }] } },
      pinnedPredictionsBank: { id: "bank-c", predictions: [{ id: "c-row" }] },
    };
    assert.equal(bankForRun(state).predictions[0].id, "a-row");
  });

  it("clears private reflection, considerations, and both banks on a mode change", () => {
    const state = {
      runWorld: createRunWorld({ bank: { id: "old", predictions: [] } }),
      pinnedPredictionsBank: { id: "old" },
      considerations: [{ id: "c1", entryId: "c1", year: 2028, headline: "Old" }],
      mission: {
        pinnedPredictionsBank: { id: "old" },
        reflection: "private note",
      },
    };
    resetRunWorld(state);
    assert.equal(state.runWorld.bank, null);
    assert.equal(state.pinnedPredictionsBank, null);
    assert.deepEqual(state.considerations, []);
    assert.equal(state.mission.pinnedPredictionsBank, undefined);
    assert.equal(state.mission.reflection, undefined);
    assert.equal(bankForRun(state), null);
  });
});
