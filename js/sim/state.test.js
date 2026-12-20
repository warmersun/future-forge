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
import {
  createSimState,
  cloneSimState,
  cloneMission,
  missionForFriendsPlay,
  cloudRunKind,
} from "./state.js";
import { applyAction, simSliceFromState, applySimSliceToState } from "./actions.js";

const learning = {
  id: "lesson-1",
  title: "Check the next run",
  place: "Hearthline",
  globalId: "rsi",
  startYear: 2026,
  collapseYear: 2034,
  pressure: { Trust: 2 },
  pressureRise: { Trust: 1 },
  winMax: { Trust: 1 },
  suggested: ["ai"],
  isLearningModule: true,
  module: "RSI desk",
  lesson: 1,
  totalLessons: 4,
  aiTutorContext: "SECRET CURRICULUM — never broadcast",
};

describe("missionForFriendsPlay", () => {
  it("drops hidden tutor curriculum and keeps lesson labels", () => {
    const out = missionForFriendsPlay(learning);
    assert.equal(out.aiTutorContext, undefined);
    assert.equal(out.isLearningModule, true);
    assert.equal(out.module, "RSI desk");
    assert.equal(out.lesson, 1);
    assert.equal(out.id, "lesson-1");
    assert.equal(learning.aiTutorContext, "SECRET CURRICULUM — never broadcast");
  });

  it("does not add tutor notes that cloneMission would copy", () => {
    const cloned = cloneMission(learning);
    assert.equal(cloned.aiTutorContext, "SECRET CURRICULUM — never broadcast");
    assert.equal(missionForFriendsPlay(cloned).aiTutorContext, undefined);
  });

  it("refuses a personal quest so friends play stays on world tiles", () => {
    assert.equal(missionForFriendsPlay({ ...learning, focus: "personal" }), null);
    assert.equal(missionForFriendsPlay(null), null);
  });
});

describe("cloudRunKind", () => {
  it("prefers friends over learning-module", () => {
    assert.equal(
      cloudRunKind({ multiparty: true, isLearningModule: true }),
      "friends"
    );
    assert.equal(cloudRunKind({ isLearningModule: true }), "lesson");
    assert.equal(cloudRunKind({}), "theme");
    assert.equal(cloudRunKind({ multiparty: true }), "friends");
  });
});

describe("considerations in SimState & actions", () => {
  const sample = {
    id: "cons-1",
    entryId: "alt-protein-parity-2029",
    kind: "prediction",
    trendId: null,
    techIds: ["alt-proteins"],
    globalIds: ["poverty"],
    year: 2029,
    introducedYear: 2026,
    headline: "Alt proteins hit more price parity",
    detail: "Plant and fermentation proteins reach parity.",
    attribution: "Curated",
    connection: "Shifts local supply economics.",
    question: "What if food cost drops faster than expected?",
    trigger: "auto",
  };

  it("initializes considerations: [] and activeConsiderationIds: [] and deep-clones them", () => {
    const sim = createSimState(learning);
    assert.deepEqual(sim.considerations, []);
    assert.deepEqual(sim.pathwayBoard.activeConsiderationIds, []);
    sim.considerations.push({ ...sample, techIds: [...sample.techIds] });
    const cloned = cloneSimState(sim);
    cloned.considerations[0].techIds.push("mutated");
    assert.deepEqual(sim.considerations[0].techIds, ["alt-proteins"]);
  });

  it("add_consideration costs 0 Moves/Budget/Will, is idempotent on entryId, and survives slice round-trip", () => {
    const state = createSimState(learning);
    state.ap = 0;
    state.budget = 0;
    state.will = 0;

    const first = applyAction(
      simSliceFromState(state),
      { type: "add_consideration", payload: { consideration: sample } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(first.ok, true);
    assert.equal(first.sim.ap, 0);
    assert.equal(first.sim.budget, 0);
    assert.equal(first.sim.will, 0);
    assert.equal(first.sim.considerations.length, 1);
    assert.equal(first.events.length, 1);
    assert.equal(first.events[0].type, "consideration_added");
    assert.equal(first.events[0].consideration.entryId, sample.entryId);

    applySimSliceToState(state, first.sim);
    assert.equal(state.considerations.length, 1);
    assert.equal(state.considerations[0].entryId, sample.entryId);

    // Idempotent on entryId
    const dup = applyAction(
      simSliceFromState(state),
      { type: "add_consideration", payload: { consideration: { ...sample, headline: "Different" } } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(dup.ok, true);
    assert.deepEqual(dup.events, []);
    assert.equal(dup.sim.considerations.length, 1);
    assert.equal(dup.sim.considerations[0].headline, sample.headline);

    // Rejects invalid consideration payload
    const bad = applyAction(simSliceFromState(state), {
      type: "add_consideration",
      payload: { consideration: { entryId: "", headline: "" } },
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, "invalid_consideration");
  });
});
