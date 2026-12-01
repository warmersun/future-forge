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
import { cloneBoard, boardHolds, preferIncomingPathwayBoard } from "../board/board-state.js";
import {
  boardPathwayPanel,
  boardPathwayReevaluating,
  boardWorstPathwayTiming,
  listInventionPathways,
  resolveIslandHow,
  concernsReachedFromPathway,
} from "./evaluate.js";
import {
  createPathwayBoard,
  addTechTrack,
  dealMilestone,
  createPathway,
  mintStagedDraftsToPathway,
  plugWire,
  removePathway,
  setPathwayHow,
  setPathwayTiming,
  summonChallenger,
  setChallengerAnswer,
  resolveChallengerLamp,
} from "./pathway-model.js";

describe("pathway board seams", () => {
  it("clones the canonical pathway board", () => {
    let board = createPathwayBoard();
    board = addTechTrack(board, "drones");
    board.questYear = 2026;
    const cloned = cloneBoard(board);
    assert.equal(cloned.schema, "future-forge.pathway-board/v2");
    assert.equal(cloned.techTracks.drones.techId, "drones");
    assert.equal(cloned.questYear, 2026);
    assert.notEqual(cloned.techTracks, board.techTracks);
  });

  it("groups pathways by their ingredients", () => {
    let board = createPathwayBoard();
    board = dealMilestone(board, "drones", {
      id: "ms-d",
      year: 2026,
      label: "Now",
      status: "reached",
      useCases: [{ id: "uc-d", title: "Map", blurb: "Map the sluice.", world: "atoms" }],
    });
    const made = createPathway(board, { techId: "drones", title: "Mapper", howText: "Fly the map.", useCaseIds: ["uc-d"] });
    const groups = listInventionPathways(made.board);
    assert.equal(groups.length, 1);
    assert.equal(groups[0][0].techId, "drones");
    assert.match(resolveIslandHow(made.board, groups[0]).text, /Fly the map/);
  });

  it("only waits for pending scores on the current wired pathway", () => {
    const made = createPathway(createPathwayBoard(), {
      howText: "Test the canal pump.", timingLevel: "green", timingPct: 85,
    });
    made.board.crises.local = { id: "local", role: "local", lamp: "yellow" };
    const { board } = plugWire(made.board, made.pathwayId, "local");
    assert.equal(boardPathwayReevaluating(board), true);
    assert.equal(boardPathwayPanel(board).timing.pending, true);

    const edited = setPathwayHow(board, made.pathwayId, "Check the intake first.");
    const removed = removePathway(board, made.pathwayId);
    for (const current of [edited, removed]) {
      assert.ok(Object.values(current.pathwayImpacts).some((impact) => impact.pending));
      assert.equal(boardPathwayReevaluating(current), false);
      assert.equal(boardPathwayPanel(current).timing.pending, false);
    }
  });

  it("ranks a red forecast above a lower yellow percentage and breaks red ties by percentage", () => {
    const made = mintStagedDraftsToPathway(createPathwayBoard(), [
      { timingLevel: "yellow", timingPct: 44 },
      { timingLevel: "yellow", timingPct: 44 },
    ]);
    assert.equal(boardWorstPathwayTiming(made.board).pending, true);
    const settled = setPathwayTiming(made.board, made.pathwayId, {
      level: "yellow",
      pct: 19,
      reason: "Combined stretch.",
      pending: false,
    });
    assert.equal(boardWorstPathwayTiming(settled).pct, 19);
    assert.equal(boardWorstPathwayTiming(settled).pending, false);
    const forecast = createPathway(settled, { linkedMilestoneYear: 2030 });
    assert.deepEqual(boardWorstPathwayTiming(forecast.board), {
      level: "red", pct: 20, pending: false, count: 1, rdFactor: 1,
    });
    const beyond = createPathway(forecast.board, { beyondForecasts: true });
    assert.equal(boardWorstPathwayTiming(beyond.board).pct, 18);
  });

  it("reads roadblocks from wires and prefers the higher rev", () => {
    let board = createPathwayBoard();
    board = dealMilestone(board, "drones", {
      id: "ms-d",
      year: 2026,
      status: "reached",
      label: "Now",
      useCases: [{ id: "uc-d", title: "Map", blurb: "Map.", world: "atoms" }],
    });
    const made = createPathway(board, { techId: "drones", title: "Mapper", howText: "Fly.", useCaseIds: ["uc-d"] });
    made.board.crises["crisis-local"] = { id: "crisis-local", role: "local", name: "Clean Water", lamp: "yellow" };
    const plugged = plugWire(made.board, made.pathwayId, "crisis-local");
    const summoned = summonChallenger(plugged.board, { wireId: plugged.wireId, angle: "stakeholder", question: "Who pays?" });
    const groups = listInventionPathways(summoned.board);
    const concerns = concernsReachedFromPathway(summoned.board, groups[0]);
    assert.equal(concerns[0].angle, "stakeholder");
    assert.equal(boardHolds(summoned.board), false);
    const answered = setChallengerAnswer(summoned.board, summoned.id, { answerQuality: "glance", playerAnswer: "The co-op pays." });
    answered.challengers[summoned.id].lamp = resolveChallengerLamp(answered.challengers[summoned.id], answered.pathways[made.pathwayId], "yellow");
    answered.crises["crisis-local"].lamp = "green";
    answered.questYear = 2026;
    for (const impact of Object.values(answered.pathwayImpacts || {})) {
      impact.pending = false;
    }
    assert.equal(boardHolds(answered), true);

    const older = { ...answered, rev: 1 };
    const newer = { ...answered, rev: 4 };
    assert.equal(preferIncomingPathwayBoard(older, newer), true);
    assert.equal(preferIncomingPathwayBoard(newer, older), false);
  });
});
