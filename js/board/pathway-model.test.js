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
  addTechTrack,
  addCustomUseCase,
  dealMilestone,
  createPathway,
  mintStagedDraftsToPathway,
  fuseDraftIntoPathway,
  fusePathways,
  unfuseIngredient,
  detachIngredientFromPathway,
  composePathwayHow,
  needsBridgeWarning,
  plugWire,
  seedCrises,
  summonChallenger,
  setChallengerAnswer,
  challengerDesignChanged,
  resolveChallengerLamp,
  applyChallengerLamps,
  applyScoreToCrisis,
  refreshCrisisLamps,
  pathwayContentFingerprint,
  pathwayDesignFingerprint,
  boardHolds,
  setIngredientHow,
  setPathwayHow,
  setIngredientTiming,
  effectiveTiming,
  effectiveIngredientTiming,
  setPathwayTiming,
  attachIngredientRd,
  countRdPathways,
  removeArgument,
  argumentsForPathway,
  forecastWireState,
  applyBackcastLink,
  commitProposedIngredientTech,
  ingredientHasUncommittedTech,
  migrateToPathwayBoard,
  projectToTiles,
  createPathwayBoard,
  isUseCaseEarly,
  removeTechTrack,
  removeUseCase,
  removePathway,
  findUnusedItems,
  pruneUnusedItems,
  attachRd,
  attachArgument,
  settleArgument,
  acceptedArgumentsForPathway,
  acceptedArgumentsForIngredient,
  acceptedArgumentsAffectingIngredient,
  pairConverges,
} from "./pathway-model.js";

import { boardForWire } from "../board/board-state.js";
import { semanticDigest } from "../semantic-digest.js";

const milestone = {
  id: "ms-drones-2026",
  year: 2026,
  status: "reached",
  label: "Mapped corridors",
  useCases: [
    { id: "uc-map", title: "Sluice mapping", blurb: "Photograph every sluice.", world: "atoms" },
  ],
};

const forecast = {
  id: "ms-drones-2030",
  year: 2030,
  status: "predicted",
  label: "Shared town map",
  useCases: [
    { id: "uc-fleet", title: "Shared flood map", blurb: "Several craft, one map.", world: "atoms" },
  ],
};

describe("pathway board", () => {
  it("keeps a predicted use case predicted when the quest year passes it", () => {
    let board = addTechTrack(createPathwayBoard(), "drones");
    board = dealMilestone(board, "drones", forecast);
    const uc = board.useCases["uc-fleet"];
    assert.equal(uc.milestoneStatus, "predicted");
    assert.equal(forecastWireState(uc, 2026), "early");
    assert.equal(isUseCaseEarly(uc, 2026), true);
    assert.equal(forecastWireState(uc, 2030), "solid");
    assert.equal(uc.milestoneStatus, "predicted");
  });

  it("fuses and unfuses with no score call and a deterministic how-text", () => {
    let board = dealMilestone(addTechTrack(createPathwayBoard(), "drones"), "drones", milestone);
    board = dealMilestone(addTechTrack(board, "battery"), "battery", {
      id: "ms-battery-2026",
      year: 2026,
      status: "reached",
      useCases: [
        { id: "uc-pack", title: "Flight pack", blurb: "A swap pack keeps the flight up.", world: "atoms" },
      ],
    });
    const a = createPathway(board, {
      techId: "drones",
      useCaseIds: ["uc-map"],
      title: "Runoff Mapper",
      howText: "A mapped drone photographs every sluice.",
      world: "atoms",
    });
    const b = createPathway(a.board, {
      techId: "battery",
      useCaseIds: ["uc-pack"],
      title: "Flight Pack",
      howText: "A swap pack keeps that flight in the air.",
      world: "atoms",
    });
    assert.equal(Object.keys(b.board.pathwayImpacts).length, 0);
    b.board.pathways[a.pathwayId].customHow = "Only the mapped drone.";
    const fused = fusePathways(b.board, a.pathwayId, b.pathwayId);
    assert.equal(fused.ok, true);
    const pathway = fused.board.pathways[a.pathwayId];
    assert.equal(pathway.ingredients.length, 2);
    assert.ok(pathway.convergences.length >= 1);
    assert.equal(pathway.customHow, "");
    assert.match(composePathwayHow(pathway), /sluice/);
    assert.match(composePathwayHow(pathway), /swap pack/);
    assert.doesNotMatch(composePathwayHow(pathway), /Only the mapped drone/);
    const ing = pathway.ingredients[1];
    pathway.customHow = "Woven pair.";
    const back = unfuseIngredient(fused.board, a.pathwayId, ing.id);
    const remain = back.board.pathways[a.pathwayId];
    assert.ok(remain);
    assert.equal(remain.customHow, "");
    assert.doesNotMatch(composePathwayHow(remain), /Woven pair/);
    assert.equal(back.ok, true);
    assert.equal(back.ingredient.artUrl, ing.artUrl);
    assert.equal(back.board.pathways[back.pathwayId].ingredients.length, 1);
    assert.equal(Object.keys(back.board.wires).length, 0);
  });

  it("warns on a bits/atoms fusion and stays quiet when a human step is present", () => {
    const pathway = {
      ingredients: [
        { world: "bits" },
        { world: "atoms" },
      ],
    };
    assert.equal(needsBridgeWarning(pathway, true), true);
    assert.equal(needsBridgeWarning(pathway, false), false);
    assert.equal(
      needsBridgeWarning({ ingredients: [...pathway.ingredients, { world: "plain" }] }, true),
      false
    );
  });

  it("does not score until a pathway is plugged, then a challenger can clear both ways", () => {
    let board = seedCrises(createPathwayBoard(), [
      { id: "crisis-local", role: "local", name: "Clean Water", lamp: "red" },
    ]);
    board = dealMilestone(board, "drones", milestone);
    const made = createPathway(board, {
      useCaseIds: ["uc-map"],
      title: "Runoff Mapper",
      howText: "Photographs every sluice on a mapped corridor this year.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    board = made.board;
    assert.equal(Object.keys(board.pathwayImpacts).length, 0);
    const plugged = plugWire(board, made.pathwayId, "crisis-local");
    assert.equal(plugged.ok, true);
    assert.equal(Object.values(plugged.board.pathwayImpacts)[0].pending, true);
    const summoned = summonChallenger(plugged.board, {
      wireId: plugged.wireId,
      angle: "stakeholder",
      speech: "Who pays for the flights?",
      question: "Name who signs and who pays.",
    });
    let ch = summoned.board.challengers[summoned.id];
    assert.equal(resolveChallengerLamp(ch, summoned.board.pathways[made.pathwayId], "red"), "red");
    const written = setChallengerAnswer(summoned.board, summoned.id, {
      playerAnswer: "The co-op pays and Sita signs.",
      answerQuality: "glance",
    });
    ch = written.challengers[summoned.id];
    assert.equal(resolveChallengerLamp(ch, written.pathways[made.pathwayId], "red"), "yellow");

    const spatial = applyChallengerLamps(
      setChallengerAnswer(summoned.board, summoned.id, { answerQuality: null }),
      {}
    );
    spatial.pathways[made.pathwayId].ingredients[0].howText = "A changed mechanism with a named payer.";
    const cleared = applyChallengerLamps(spatial, { stakeholder: "green" });
    assert.equal(cleared.challengers[summoned.id].lamp, "green");
  });

  function challengedPathway() {
    const base = seedCrises(createPathwayBoard(), [{ id: "water", role: "local" }]);
    const made = createPathway(base, {
      techId: "drones", howText: "Map the sluices.", timingLevel: "yellow", useCaseIds: ["map"],
    });
    const plugged = plugWire(made.board, made.pathwayId, "water");
    const { board, id } = summonChallenger(plugged.board, { wireId: plugged.wireId });
    return { board, id, pathwayId: made.pathwayId, ingredientId: made.ingredientId };
  }

  it("keeps missed and unanswered challenges red through retiming, backcasts and world changes", () => {
    const { board, id, pathwayId, ingredientId } = challengedPathway();
    const ch = board.challengers[id];
    const impactKey = pathwayContentFingerprint(board.pathways[pathwayId], board);
    assert.equal(ch.posedAgainstFingerprint, pathwayDesignFingerprint(board.pathways[pathwayId], board));
    let next = setIngredientTiming(board, pathwayId, ingredientId, {
      timingLevel: "green", timingPct: 95, timingReason: "Ready this year.",
    });
    next = setPathwayTiming(next, pathwayId, { level: "green", pct: 95 });
    next = applyBackcastLink(next, {
      pathwayId, ingredientId, milestone: { id: "flight", year: 2029 },
      useCase: { id: "inferred", title: "Survey by air" },
    }).board;
    next.questYear = 2030;
    next.activeConsiderationIds = ["flight-costs-fall"];
    next.pathways[pathwayId].ingredients[0].rdBoost = { factor: 2 };
    next.pathways[pathwayId].rdBoost = { factor: 1.5 };
    next = applyScoreToCrisis(next, "water", { delta: -1 });
    const pw = next.pathways[pathwayId];
    assert.notEqual(pathwayContentFingerprint(pw, next), impactKey);
    assert.equal(challengerDesignChanged(ch, pw, next), false);
    for (const answerQuality of [null, "miss"]) {
      const attempted = setChallengerAnswer(next, id, {
        answerQuality, playerAnswer: answerQuality ? "Someone pays." : "",
      });
      for (const stakeholder of ["green", "yellow"]) {
        const scored = applyChallengerLamps(attempted, { stakeholder });
        assert.equal(scored.challengers[id].lamp, "red");
      }
    }
    assert.equal(resolveChallengerLamp({ ...ch, answerQuality: "hit" }, pw, "red", next), "green");
  });

  it("recognizes edits under custom how, chosen use cases, technology and accepted claims", () => {
    const { board, id, pathwayId, ingredientId } = challengedPathway();
    const ch = { ...board.challengers[id], answerQuality: "miss" };
    const woven = setPathwayHow(board, pathwayId, "The co-op pays.", { preserveIngredients: true });
    const edited = setIngredientHow(woven, pathwayId, ingredientId, "Map only on request.");
    assert.notEqual(pathwayDesignFingerprint(woven.pathways[pathwayId], woven),
      pathwayDesignFingerprint(edited.pathways[pathwayId], edited));
    const pending = attachArgument(board, pathwayId, {
      id: "grant", claim: "A grant covers the flights.", verdict: "pending",
    }, { ingredientId });
    assert.equal(challengerDesignChanged(ch, pending.pathways[pathwayId], pending), false);
    const rejected = settleArgument(pending, "grant", "reject");
    assert.equal(challengerDesignChanged(ch, rejected.pathways[pathwayId], rejected), false);
    const accepted = settleArgument(pending, "grant", "accept");
    const posed = summonChallenger(accepted, { wireId: ch.wireId, angle: "nature" });
    assert.equal(challengerDesignChanged(posed.board.challengers[posed.id], accepted.pathways[pathwayId]), false);
    const selected = structuredClone(board);
    selected.pathways[pathwayId].ingredients[0].useCaseIds.push("survey");
    const switched = structuredClone(board);
    switched.pathways[pathwayId].ingredients[0].techId = "iot";
    for (const revised of [woven, selected, switched, accepted]) {
      const pw = revised.pathways[pathwayId];
      assert.equal(challengerDesignChanged(ch, pw, revised), true);
      assert.equal(resolveChallengerLamp(ch, pw, "green", revised), "green");
    }
  });

  it("restores old active-forecast impacts and safely rebaselines legacy challenges", () => {
    const { board, id, pathwayId, ingredientId } = challengedPathway();
    const pw = board.pathways[pathwayId];
    const fp = pathwayContentFingerprint(pw, board);
    board.activeConsiderationIds = [" b ", "a", "b"];
    const oldKey = semanticDigest("pathway-content-v1", [
      [[ingredientId, "drones", "Map the sluices.", "yellow", null, ["map"]]],
      "", [], null, "", ["a", "b"],
    ]);
    const impact = { pathwayId, crisisDelta: { local: -1 }, pending: false };
    board.pathwayImpacts[oldKey] = impact;
    const ch = board.challengers[id];
    ch.posedAgainstFingerprint = oldKey;
    ch.answerQuality = "miss";
    assert.equal(challengerDesignChanged(ch, pw, board), false);
    assert.equal(challengerDesignChanged({ ...ch, posedHowText: "" }, pw, board), false);
    const restored = migrateToPathwayBoard(board);
    assert.deepEqual(restored.pathwayImpacts[fp], impact);
    assert.equal(restored.pathwayImpacts[oldKey], undefined);
    assert.equal(board.pathwayImpacts[oldKey], impact);
    assert.deepEqual(migrateToPathwayBoard(restored), restored);
    const dated = structuredClone(board);
    dated.pathwayImpacts[fp] = { ...impact, assessedYear: 2030 };
    assert.deepEqual(migrateToPathwayBoard(dated).pathwayImpacts[fp], dated.pathwayImpacts[fp]);
    const retimed = setIngredientTiming(restored, pathwayId, ingredientId, { timingLevel: "green" });
    assert.equal(applyChallengerLamps(retimed, { stakeholder: "green" }).challengers[id].lamp, "red");
    const revised = attachArgument(retimed, pathwayId, { claim: "The co-op pays.", verdict: "accept" });
    assert.equal(applyChallengerLamps(revised, { stakeholder: "green" }).challengers[id].lamp, "green");
    const edited = setIngredientHow(board, pathwayId, ingredientId, "Map on demand.");
    const migrated = migrateToPathwayBoard(edited);
    assert.equal(migrated.pathwayImpacts[pathwayContentFingerprint(edited.pathways[pathwayId], edited)], undefined);
    assert.equal(challengerDesignChanged(migrated.challengers[id], migrated.pathways[pathwayId], migrated), true);
  });

  it("holds only when crises, timing, and roadblocks are clear", () => {
    let board = seedCrises(createPathwayBoard(), [
      { id: "crisis-local", role: "local", name: "Clean Water", lamp: "green" },
    ]);
    board = dealMilestone(board, "drones", milestone);
    const made = createPathway(board, {
      useCaseIds: ["uc-map"],
      howText: "Mapped photos of every sluice.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    const plugged = plugWire(made.board, made.pathwayId, "crisis-local");
    const summoned = summonChallenger(plugged.board, {
      wireId: plugged.wireId,
      angle: "stakeholder",
    });
    assert.equal(boardHolds(summoned.board, 2026), false);
    const answered = setChallengerAnswer(summoned.board, summoned.id, {
      answerQuality: "hit",
      lamp: "green",
    });
    answered.pressureBase = { "Clean Water": 3 };
    assert.equal(boardHolds(answered, 2026), false);
    const scored = applyScoreToCrisis(
      answered,
      "crisis-local",
      { delta: -2, reason: "Cuts silt." },
      { "Clean Water": 1 }
    );
    assert.equal(scored.crises["crisis-local"].lamp, "green");
    assert.equal(boardHolds(scored, 2026), true);
    assert.equal(boardHolds(scored, 2027), true, "unmarked assessments remain year-independent");
    const impact = scored.pathwayImpacts[pathwayContentFingerprint(scored.pathways[made.pathwayId], scored)];
    impact.assessedYear = "2026";
    assert.equal(boardHolds(scored, 2026), true);
    assert.equal(boardHolds(scored, 2027), false, "last year's assessment cannot win this year");
    assert.equal(boardHolds(scored), true, "no year supplied");
    impact.assessedYear = 2027;
    assert.equal(boardHolds(scored, 2027), true);
    delete impact.assessedYear;
    const early = dealMilestone(scored, "drones", forecast);
    const late = createPathway(early, { useCaseIds: ["uc-fleet"], timingLevel: "green", world: "atoms" });
    const lateWire = plugWire(late.board, late.pathwayId, "crisis-local");
    const timing = effectiveTiming(lateWire.board.pathways[late.pathwayId], lateWire.board.useCases, 2026);
    assert.equal(timing.early, true);
    assert.match(timing.timingReason, /Too early in 2026/);
    assert.equal(boardHolds(lateWire.board, 2026), false);
  });

  it("waives buy-in on an independent personal move and requires it for an in-house move", () => {
    const winMax = { Runway: 1, Fit: 1, "The company": 1 };
    let board = seedCrises(createPathwayBoard(), [
      { id: "crisis-livelihood", role: "livelihood", name: "Runway", meterKey: "Runway", lamp: "red" },
      { id: "crisis-fulfillment", role: "fulfillment", name: "Fit", meterKey: "Fit", lamp: "red" },
      { id: "crisis-buyIn", role: "buyIn", name: "The company", meterKey: "The company", lamp: "red" },
    ]);
    board.focus = "personal";
    board.pressureBase = { Runway: 3, Fit: 2, "The company": 2 };
    board = dealMilestone(board, "drones", milestone);
    const made = createPathway(board, {
      useCaseIds: ["uc-map"],
      howText: "She runs a weekend repair table for the schools.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    const life = plugWire(made.board, made.pathwayId, "crisis-livelihood");
    const both = plugWire(life.board, made.pathwayId, "crisis-fulfillment");
    const summoned = summonChallenger(both.board, {
      wireId: Object.values(both.board.wires)[0].id,
      angle: "stakeholder",
    });
    const answered = setChallengerAnswer(summoned.board, summoned.id, {
      answerQuality: "hit",
      lamp: "green",
    });
    answered.focus = "personal";
    const employer = applyScoreToCrisis(
      applyScoreToCrisis(answered, "crisis-livelihood", {
        crisisDelta: { livelihood: -2 },
        crisisReasons: { livelihood: "The weekend table covers rent." },
        stance: "employer",
      }, winMax),
      "crisis-fulfillment",
      {
        crisisDelta: { fulfillment: -1 },
        crisisReasons: { fulfillment: "She already teaches new pickers." },
        stance: "employer",
      },
      winMax
    );
    assert.equal(boardHolds(employer, 2026), false);
    const independent = applyScoreToCrisis(
      applyScoreToCrisis(answered, "crisis-livelihood", {
        crisisDelta: { livelihood: -2 },
        crisisReasons: { livelihood: "The weekend table covers rent." },
        stance: "independent",
      }, winMax),
      "crisis-fulfillment",
      {
        crisisDelta: { fulfillment: -1 },
        crisisReasons: { fulfillment: "She already teaches new pickers." },
        stance: "independent",
      },
      winMax
    );
    assert.equal(boardHolds(independent, 2026), true);
    assert.equal(independent.crises["crisis-buyIn"].lamp, "red");
  });

  it("migrates adjacent inventions from an older save into a pathway and a crisis wire", () => {
    const legacy = {
      tiles: {
        "crisis-local": {
          id: "crisis-local",
          kind: "crisis",
          role: "local",
          name: "Clean Water",
          q: 0,
          r: 0,
          lamp: "yellow",
        },
        inv: {
          id: "inv",
          kind: "invention",
          techId: "drones",
          name: "Mapper",
          howText: "Photographs sluices.",
          polarity: "atoms",
          q: 1,
          r: 0,
        },
      },
      concernsSummoned: false,
    };
    const board = migrateToPathwayBoard(legacy);
    assert.equal(board.schema, "future-forge.pathway-board/v2");
    assert.equal(Object.keys(board.pathways).length, 1);
    assert.equal(Object.values(board.pathways)[0].ingredients[0].howText, "Photographs sluices.");
    assert.equal(Object.keys(board.wires).length, 1);
    assert.equal(board.crises["crisis-local"].name, "Clean Water");
    const projected = projectToTiles(board);
    assert.equal(projected.tiles.inv.kind, "invention");
    assert.equal(projected.tiles.inv.techId, "drones");
    assert.equal(projected.tiles.inv.onBoard, true);
    assert.equal("q" in projected.tiles.inv, false);
  });

  it("checks real TECHS.pairs convergence and multiplies effectiveTiming with R&D", () => {
    assert.equal(pairConverges({ techId: "drones", world: "atoms" }, { techId: "battery", world: "atoms" }), true);
    assert.equal(pairConverges({ techId: "nuclear", world: "atoms" }, { techId: "ar", world: "bits" }), false);

    let board = createPathwayBoard();
    const a = createPathway(board, { techId: "drones", title: "Scout", timingPct: 70, timingLevel: "yellow", world: "atoms" });
    const b = createPathway(a.board, { techId: "battery", title: "Pack", timingPct: 70, timingLevel: "yellow", world: "atoms" });
    const fused = fusePathways(b.board, a.pathwayId, b.pathwayId);
    assert.equal(fused.board.pathways[a.pathwayId].convergences.length, 1);

    const awaiting = effectiveTiming(fused.board.pathways[a.pathwayId], fused.board.useCases, 2026);
    assert.equal(awaiting.pending, true);
    assert.equal(awaiting.isWholePathway, true);

    // Pathway verdict 49% × 1.25 convergence = 61% (yellow); then 1.5× legacy R&D = 92% (green).
    const withVerdict = setPathwayTiming(fused.board, a.pathwayId, {
      level: "yellow",
      pct: 49,
      reason: "Combined scout and pack.",
      pending: false,
    });
    const convTiming = effectiveTiming(withVerdict.pathways[a.pathwayId], withVerdict.useCases, 2026);
    assert.equal(convTiming.timingPct, 61);
    assert.equal(convTiming.timingLevel, "yellow");

    const boosted = attachRd(withVerdict, a.pathwayId, { factor: 1.5 });
    const rdTiming = effectiveTiming(boosted.pathways[a.pathwayId], boosted.useCases, 2026);
    assert.equal(rdTiming.timingPct, 92);
    assert.equal(rdTiming.timingLevel, "green");
  });

  it("removes tech tracks, use cases, and pathways cleanly and settles fact-checked arguments", () => {
    let board = seedCrises(createPathwayBoard(), [
      { id: "crisis-local", role: "local", name: "Clean Water", lamp: "red" },
    ]);
    board = addTechTrack(board, "drones");
    board = dealMilestone(board, "drones", milestone);
    assert.ok(board.useCases["uc-map"]);

    const made = createPathway(board, { techId: "drones", useCaseIds: ["uc-map"], howText: "Map silt." });
    const plugged = plugWire(made.board, made.pathwayId, "crisis-local");
    let b = applyScoreToCrisis(plugged.board, "crisis-local", { delta: -2, reason: "Cuts silt." });
    assert.equal(b.crises["crisis-local"].lamp, "green");
    b = attachArgument(b, made.pathwayId, { id: "arg-1", claim: "BVLOS farm flights approved in 2025.", verdict: "pending", pending: true });
    assert.equal(acceptedArgumentsForPathway(b, b.pathways[made.pathwayId]).length, 0);
    b = settleArgument(b, "arg-1", "accept", "Verified FAA Part 108 pilot.");
    assert.equal(acceptedArgumentsForPathway(b, b.pathways[made.pathwayId]).length, 1);

    b = removeUseCase(b, "uc-map");
    assert.equal(b.useCases["uc-map"], undefined);
    assert.deepEqual(b.pathways[made.pathwayId].ingredients[0].useCaseIds, []);

    b = removePathway(b, made.pathwayId);
    assert.equal(Object.keys(b.pathways).length, 0);
    assert.equal(Object.keys(b.wires).length, 0);
    assert.equal(b.crises["crisis-local"].lamp, "red");

    b = removeTechTrack(b, "drones");
    assert.equal(b.techTracks.drones, undefined);
  });

  it("findUnusedItems and pruneUnusedItems clear unconnected branches in both unwired and wired states", () => {
    let b = seedCrises(createPathwayBoard(), [
      { id: "crisis-local", role: "local", name: "Clean Water", lamp: "red" },
    ]);
    b = addTechTrack(b, "drones");
    // Fresh board with a single focused tech has nothing unused.
    assert.equal(findUnusedItems(b, { focusedTechId: "drones" }).count, 0);

    // Add a second tech + deal milestones on both.
    b = addTechTrack(b, "solar");
    b = dealMilestone(b, "drones", {
      id: "ms-drones-2026",
      year: 2026,
      status: "reached",
      label: "Autonomous scout",
      useCases: [
        { id: "uc-d1", title: "Map canal", blurb: "Map canal", world: "atoms" },
        { id: "uc-d2", title: "Deliver vial", blurb: "Deliver vial", world: "atoms" },
      ],
    });
    b = dealMilestone(b, "solar", {
      id: "ms-solar-2026",
      year: 2026,
      status: "reached",
      label: "Cheap PV",
      useCases: [
        { id: "uc-s1", title: "Pump water", blurb: "Pump water", world: "atoms" },
      ],
    });

    // Build two pathways: one from drones (uc-d1), one from solar (uc-s1). Neither plugged yet.
    const pwA = createPathway(b, { techId: "drones", useCaseIds: ["uc-d1"], title: "Canal drone", howText: "Map canal." });
    const pwB = createPathway(pwA.board, { techId: "solar", useCaseIds: ["uc-s1"], title: "Solar pump", howText: "Pump water." });

    // Unwired stage: both pathways stay, only uc-d2 is unused.
    const unwiredUnused = findUnusedItems(pwB.board, { focusedTechId: "drones" });
    assert.deepEqual(unwiredUnused.pathwayIds, []);
    assert.deepEqual(unwiredUnused.techIds, []);
    assert.deepEqual(unwiredUnused.useCaseIds, ["uc-d2"]);

    // Plug pwA into crisis-local; leave pwB unplugged.
    const wired = plugWire(pwB.board, pwA.pathwayId, "crisis-local").board;
    const wiredUnused = findUnusedItems(wired, { focusedTechId: "solar" });
    assert.deepEqual(wiredUnused.pathwayIds, [pwB.pathwayId]);
    assert.deepEqual(wiredUnused.useCaseIds.sort(), ["uc-d2", "uc-s1"]);
    assert.deepEqual(wiredUnused.techIds, ["solar"]);

    const pruned = pruneUnusedItems(wired, { focusedTechId: "solar" });
    assert.equal(pruned.removed.count, 4);
    assert.deepEqual(Object.keys(pruned.board.pathways), [pwA.pathwayId]);
    assert.deepEqual(Object.keys(pruned.board.useCases), ["uc-d1"]);
    assert.deepEqual(Object.keys(pruned.board.techTracks), ["drones"]);
    assert.equal(Object.keys(pruned.board.wires).length, 1);
    assert.equal(findUnusedItems(pruned.board).count, 0);
  });

  it("sums wired deltas against pressure and leaves an unwired crisis red", () => {
    let board = seedCrises(createPathwayBoard(), [
      { id: "crisis-local", role: "local", name: "Clean Water", meterKey: "Clean Water", lamp: "yellow" },
      { id: "crisis-global", role: "global", name: "Aquifer", meterKey: "Aquifer", lamp: "yellow" },
    ]);
    board.pressureBase = { "Clean Water": 4, Aquifer: 4 };
    const winMax = { "Clean Water": 1, Aquifer: 1 };
    const eased = createPathway(board, {
      title: "Silt net",
      howText: "A net catches the silt before the well.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    const worse = createPathway(eased.board, {
      title: "Extra pumps",
      howText: "More pumps pull the aquifer down.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    const first = plugWire(worse.board, eased.pathwayId, "crisis-local");
    const both = plugWire(first.board, worse.pathwayId, "crisis-local");
    const next = both.board;
    const easeFp = pathwayContentFingerprint(next.pathways[eased.pathwayId], next);
    const worseFp = pathwayContentFingerprint(next.pathways[worse.pathwayId], next);
    next.pathwayImpacts[easeFp] = {
      pathwayId: eased.pathwayId,
      pending: false,
      crisisDelta: { local: -2 },
      crisisReasons: { local: "Catches silt." },
    };
    next.pathwayImpacts[worseFp] = {
      pathwayId: worse.pathwayId,
      pending: false,
      crisisDelta: { local: 1 },
      crisisReasons: { local: "Draws the aquifer." },
    };
    const lit = refreshCrisisLamps(next, winMax).board;
    assert.equal(lit.crises["crisis-local"].delta, -1);
    assert.equal(lit.crises["crisis-local"].lamp, "yellow");
    assert.equal(lit.crises["crisis-global"].lamp, "red");
    assert.equal(lit.crises["crisis-global"].delta, null);
    assert.equal(boardHolds(lit, 2026), false);

    const modest = createPathway(board, {
      title: "One filter",
      howText: "One cloth filter on the inlet.",
      timingLevel: "green",
      timingPct: 85,
      world: "atoms",
    });
    modest.board.pressureBase = { "Clean Water": 5, Aquifer: 5 };
    const modestWire = plugWire(modest.board, modest.pathwayId, "crisis-local");
    const modestLit = applyScoreToCrisis(
      modestWire.board,
      "crisis-local",
      { delta: -1, reason: "A little less silt." },
      winMax
    );
    assert.equal(modestLit.crises["crisis-local"].lamp, "red");
    assert.equal(modestLit.crises["crisis-global"].lamp, "red");
  });

  it("atomically mints multi-draft pathways, auto-adds missing tech tracks, computes convergence, and strips private workbench state on the wire", () => {
    const start = addTechTrack(createPathwayBoard(), "drones");
    const minted = mintStagedDraftsToPathway(start, [
      {
        techId: "drones",
        title: "Mapped scout",
        howText: "Drones inspect sluices.",
        world: "atoms",
      },
      {
        techId: "battery",
        title: "Swap packs",
        howText: "Rapid battery swaps keep drones flying.",
        world: "atoms",
      },
    ]);
    assert.equal(minted.ok, true);
    assert.equal(minted.ingredientIds.length, 2);
    assert.ok(minted.board.techTracks.battery, "auto-adds missing Convergence tech to Lane 1");
    const pw = minted.board.pathways[minted.pathwayId];
    assert.equal(pw.ingredients.length, 2);
    assert.ok(pw.convergences.length >= 1, "computes Drones × Battery convergence");

    const fused = fuseDraftIntoPathway(minted.board, minted.pathwayId, [
      {
        techId: null,
        title: "Co-op schedule",
        howText: "Stewards sign off before flights.",
        world: "plain",
      },
    ]);
    assert.equal(fused.ok, true);
    assert.equal(fused.board.pathways[minted.pathwayId].ingredients.length, 3);

    const dirty = {
      ...fused.board,
      workbench: { drafts: [{ id: "d-private", title: "Private scratch" }] },
      workbenchDrafts: [{ id: "d-private" }],
    };
    const wire = boardForWire(dirty);
    assert.equal("workbench" in wire, false);
    assert.equal("workbenchDrafts" in wire, false);
    assert.ok(wire.pathways[minted.pathwayId], "committed pathways still sync");

    // Detaching one ingredient keeps remaining pathway intact without spawning a stray pathway
    const ingToDetach = fused.board.pathways[minted.pathwayId].ingredients[1].id;
    const det1 = detachIngredientFromPathway(fused.board, minted.pathwayId, ingToDetach);
    assert.equal(det1.ok, true);
    assert.equal(det1.pathwayRemoved, false);
    assert.equal(det1.ingredient.techId, "battery");
    assert.equal(Object.keys(det1.board.pathways).length, 1);
    assert.equal(det1.board.pathways[minted.pathwayId].ingredients.length, 2);

    // Detaching until empty removes the pathway and any wires cleanly
    const remIds = det1.board.pathways[minted.pathwayId].ingredients.map((i) => i.id);
    const det2 = detachIngredientFromPathway(det1.board, minted.pathwayId, remIds[0]);
    const det3 = detachIngredientFromPathway(det2.board, minted.pathwayId, remIds[1]);
    assert.equal(det3.ok, true);
    assert.equal(det3.pathwayRemoved, true);
    assert.equal(Object.keys(det3.board.pathways).length, 0);
  });

  it("clears a woven mechanism when an idea is added or removed", () => {
    const start = addTechTrack(createPathwayBoard(), "drones");
    const minted = mintStagedDraftsToPathway(start, [
      {
        techId: "drones",
        title: "Mapped scout",
        howText: "Drones inspect sluices.",
        world: "atoms",
      },
      {
        techId: "battery",
        title: "Swap packs",
        howText: "Rapid battery swaps keep drones flying.",
        world: "atoms",
      },
    ]);
    const pwId = minted.pathwayId;
    minted.board.pathways[pwId].customHow = "Woven: only drones and swap packs.";

    const fused = fuseDraftIntoPathway(minted.board, pwId, [
      {
        techId: null,
        title: "Co-op schedule",
        howText: "Stewards sign off before flights.",
        world: "plain",
      },
    ]);
    const added = fused.board.pathways[pwId];
    assert.equal(added.customHow, "");
    const addedHow = composePathwayHow(added);
    assert.match(addedHow, /Stewards sign off/);
    assert.match(addedHow, /Drones inspect sluices/);
    assert.doesNotMatch(addedHow, /Woven/);

    added.customHow = "Woven after the third idea.";
    const dropId = added.ingredients.find((i) => i.title === "Swap packs").id;
    const det = detachIngredientFromPathway(fused.board, pwId, dropId);
    const kept = det.board.pathways[pwId];
    assert.equal(det.pathwayRemoved, false);
    assert.equal(kept.customHow, "");
    const keptHow = composePathwayHow(kept);
    assert.match(keptHow, /Drones inspect sluices/);
    assert.match(keptHow, /Stewards sign off/);
    assert.doesNotMatch(keptHow, /Rapid battery swaps/);
    assert.doesNotMatch(keptHow, /Woven/);
  });

  it("waits for a whole-pathway verdict instead of folding ingredient colors", () => {
    const start = addTechTrack(createPathwayBoard(), "drones");
    const minted = mintStagedDraftsToPathway(start, [
      {
        techId: "drones",
        title: "Scout drone",
        howText: "Standard quadcopter maps ward roof.",
        timingLevel: "green",
        timingPct: 85,
        timingReason: "Commercial quadcopters are widely demonstrated in 2026.",
        world: "atoms",
      },
      {
        techId: "battery",
        title: "Fusion microcell",
        howText: "Pocket fusion cell runs for a decade.",
        timingLevel: "red",
        timingPct: 20,
        timingReason: "Pocket fusion cells are not demonstrated in 2026.",
        world: "atoms",
      },
    ]);
    const timing = effectiveTiming(minted.board.pathways[minted.pathwayId], minted.board.useCases, 2026);
    assert.equal(timing.pending, true);
    assert.equal(timing.isWholePathway, true);
    assert.equal(timing.timingReason, "");
  });

  it("applies proposed backcast links at 0 cost, blocks boardHolds until committed, and flags beyondForecasts", () => {
    let b = seedCrises(createPathwayBoard(), [
      { id: "c-local", role: "local", meterKey: "Outbreak", name: "Outbreak", lamp: "red" },
    ]);
    b.pressureBase = { Outbreak: 3 };
    const created = createPathway(b, {
      techId: null,
      techStatus: "unbound",
      world: "split",
      title: "Field Swab Reader",
      howText: "Border clinic nurses run portable pathogen sequencing on site.",
      timingLevel: "green",
      timingPct: 84,
      timingPending: false,
    });
    b = created.board;
    const linked = applyBackcastLink(b, {
      pathwayId: created.pathwayId,
      ingredientId: created.ingredientId,
      techId: "gene-sequencing",
      milestone: {
        id: "ms-gs-2026",
        year: 2026,
        status: "reached",
        label: "Portable field sequencers",
      },
      useCase: {
        id: "uc-gs-triage",
        title: "Same-shift swab triage",
        blurb: "Read swabs in clinic.",
        world: "atoms",
      },
    });
    assert.equal(linked.ok, true);
    b = linked.board;
    const ing = b.pathways[created.pathwayId].ingredients[0];
    assert.equal(ing.techId, null, "never silently promotes techId asynchronously");
    assert.equal(ing.proposedTechId, "gene-sequencing");
    assert.equal(ing.techStatus, "proposed");
    assert.equal(ingredientHasUncommittedTech(ing), true);
    assert.ok(b.techTracks["gene-sequencing"]);
    assert.ok(b.useCases["uc-gs-triage"]);

    // Plug, score green, clear challenger -> still cannot hold while tech is uncommitted
    const wired = plugWire(b, created.pathwayId, "c-local");
    b = applyScoreToCrisis(wired.board, "c-local", { delta: -2, reason: "Eases outbreak." }, { Outbreak: 1 });
    const ch = summonChallenger(b, { wireId: wired.wireId, angle: "stakeholder" });
    b = setChallengerAnswer(ch.board, ch.id, { answerQuality: "hit", lamp: "green" });
    assert.equal(boardHolds(b, 2026), false, "uncommitted proposed tech must block hold");

    const committed = commitProposedIngredientTech(b, created.pathwayId, created.ingredientId);
    assert.equal(committed.ok, true);
    b = committed.board;
    assert.equal(b.pathways[created.pathwayId].ingredients[0].techId, "gene-sequencing");
    assert.equal(b.pathways[created.pathwayId].ingredients[0].techStatus, "committed");
    // Re-score under the committed fingerprint (as pathway-workshop.commitProposedTech does)
    b = applyScoreToCrisis(b, "c-local", { delta: -2, reason: "Eases outbreak." }, { Outbreak: 1 });
    assert.equal(boardHolds(b, 2026), true, "committed green pathway holds");

    // Beyond forecasts caps effectiveTiming to red and blocks hold
    const gap = applyBackcastLink(b, {
      pathwayId: created.pathwayId,
      ingredientId: created.ingredientId,
      techId: "gene-sequencing",
      beyondForecasts: true,
      gapReason: "Instant zero-power DNA synthesis exceeds honest limits.",
    });
    const t = effectiveTiming(gap.board.pathways[created.pathwayId], gap.board.useCases, 2026);
    assert.equal(t.timingLevel, "red");
    assert.equal(t.beyondForecasts, true);
    assert.equal(boardHolds(gap.board, 2026), false);
  });

  it("holds without challengers under decisionsApiOnly and fails closed on timingError", () => {
    let b = seedCrises(createPathwayBoard(), [
      { id: "c-local", role: "local", name: "Shortage", meterKey: "Shortage", lamp: "red" },
    ]);
    b.pressureBase = { Shortage: 3 };
    const created = createPathway(b, {
      techId: "solar",
      title: "Clinic Microgrid",
      howText: "Solar panels and LFP packs run clinic refrigerators.",
      timingLevel: "green",
      timingPct: 86,
      timingReason: "Possible in this year",
    });
    b = created.board;
    const wired = plugWire(b, created.pathwayId, "c-local");
    b = applyScoreToCrisis(wired.board, "c-local", { delta: -2, reason: "Strong relief" }, { Shortage: 1 });

    // Without challengers: legacy mode does not hold, decisionsApiOnly holds
    assert.equal(boardHolds(b, 2026), false);
    assert.equal(boardHolds(b, 2026, { decisionsApiOnly: true }), true);

    // Fail-closed: timingError blocks hold
    const errored = setIngredientTiming(b, created.pathwayId, created.ingredientId, {
      timingLevel: null,
      timingError: "Assessment unavailable — retry",
    });
    assert.equal(boardHolds(errored, 2026, { decisionsApiOnly: true }), false);
  });

  it("applies per-ingredient R&D boosts, whole-pathway verdicts with convergence, and fail-closed pathwayTiming errors", () => {
    const start = seedCrises(addTechTrack(createPathwayBoard(), "drones"), [
      { id: "c-local", role: "local", name: "Shortage", meterKey: "Shortage", lamp: "red" },
    ]);
    start.pressureBase = { Shortage: 3 };
    const minted = mintStagedDraftsToPathway(start, [
      {
        techId: "drones",
        title: "Ridge mapper",
        howText: "Fixed-wing drone maps sluices.",
        timingLevel: "yellow",
        timingPct: 50,
        timingReason: "Range is a stretch.",
        world: "atoms",
      },
      {
        techId: "battery",
        title: "Swap packs",
        howText: "Rapid battery swaps keep drones flying.",
        timingLevel: "green",
        timingPct: 82,
        timingReason: "Ready today.",
        world: "atoms",
      },
    ]);
    const pwId = minted.pathwayId;
    const ing1Id = minted.ingredientIds[0];

    // Per-ingredient R&D lifts only that ingredient and counts toward total R&D
    let b = attachIngredientRd(minted.board, pwId, ing1Id, { factor: 1.5 });
    assert.equal(countRdPathways(b), 1);
    const eff1 = effectiveIngredientTiming(b.pathways[pwId].ingredients[0], b.useCases, 2026);
    assert.equal(eff1.timingPct, 75);
    assert.equal(eff1.timingLevel, "green");

    // Beyond-forecasts (18%) stays red even on 2x R&D (36% < 40%)
    const beyondEff = effectiveIngredientTiming(
      { beyondForecasts: true, gapReason: "Sci-fi", rdBoost: { factor: 2 } },
      {},
      2026
    );
    assert.equal(beyondEff.timingPct, 36);
    assert.equal(beyondEff.timingLevel, "red");

    // Whole-pathway timing uses pathwayTiming as base and applies Convergence (x1.25) on top
    b = setPathwayTiming(b, pwId, {
      level: "yellow",
      pct: 60,
      reason: "Combined operation needs clear battery swap logistics.",
      pending: false,
    });
    const pwTiming = effectiveTiming(b.pathways[pwId], b.useCases, 2026);
    assert.equal(pwTiming.isWholePathway, true);
    assert.equal(pwTiming.timingPct, 75); // 60 * 1.25 convergence
    assert.equal(pwTiming.timingLevel, "green");
    assert.equal(pwTiming.timingReason, "Combined operation needs clear battery swap logistics.");
    // Fail-closed: whole-pathway timing error blocks boardHolds under decisionsApiOnly
    const wired = plugWire(b, pwId, "c-local");
    let scored = applyScoreToCrisis(wired.board, "c-local", { delta: -2, reason: "Strong relief" }, { Shortage: 1 });
    assert.equal(boardHolds(scored, 2026, { decisionsApiOnly: true }), true);
    scored = setPathwayTiming(scored, pwId, {
      level: null,
      pct: 0,
      reason: "",
      error: "Assessment unavailable — retry",
      pending: false,
    });
    const errTiming = effectiveTiming(scored.pathways[pwId], scored.useCases, 2026);
    assert.equal(errTiming.error, true);
    assert.equal(errTiming.timingError, "Assessment unavailable — retry");
    assert.equal(boardHolds(scored, 2026, { decisionsApiOnly: true }), false);
  });

  it("attaches arguments to individual ingredients, inherits them on pathways, and keeps them on unfuse/fuse", () => {
    let b = createPathwayBoard({ year: 2026 });
    const minted = mintStagedDraftsToPathway(b, [
      {
        techId: "battery",
        title: "LFP Pack",
        howText: "40 kWh LFP storage bank.",
        timingLevel: "yellow",
        arguments: [
          {
            id: "arg-draft-1",
            claim: "Utility LFP battery packs already ship under $100/kWh in 2026.",
            verdict: "accept",
            reason: "Accepted player case",
            pending: false,
          },
        ],
      },
      {
        techId: "solar",
        title: "Solar Array",
        howText: "Rooftop PV array.",
        timingLevel: "green",
      },
    ]);
    b = minted.board;
    const pwId = minted.pathwayId;
    const [ing1Id, ing2Id] = minted.ingredientIds;
    assert.deepEqual(b.pathways[pwId].ingredients[0].argumentIds, ["arg-draft-1"]);
    assert.deepEqual(acceptedArgumentsForPathway(b, b.pathways[pwId]), [
      "Utility LFP battery packs already ship under $100/kWh in 2026.",
    ]);

    // Attaching an argument directly to an ingredient also surfaces on the pathway
    b = attachArgument(b, pwId, {
      id: "arg-ing-2",
      ingredientId: ing2Id,
      claim: "Commercial PV inverters are standard hardware in 2026.",
      verdict: "accept",
      reason: "Accepted player case",
    });
    assert.deepEqual(b.pathways[pwId].ingredients[1].argumentIds, ["arg-ing-2"]);
    assert.equal(acceptedArgumentsForPathway(b, b.pathways[pwId]).length, 2);

    // Unfusing keeps the ingredient's argument attached to its spawned pathway
    const unfused = unfuseIngredient(b, pwId, ing1Id);
    assert.equal(unfused.ok, true);
    assert.deepEqual(
      acceptedArgumentsForPathway(unfused.board, unfused.board.pathways[unfused.pathwayId]),
      ["Utility LFP battery packs already ship under $100/kWh in 2026."]
    );
    assert.deepEqual(acceptedArgumentsForPathway(unfused.board, unfused.board.pathways[pwId]), [
      "Commercial PV inverters are standard hardware in 2026.",
    ]);
  });

  it("scopes ingredient feasibility cases to that idea plus pathway-wide proof", () => {
    let b = createPathwayBoard({ year: 2026 });
    const minted = mintStagedDraftsToPathway(b, [
      { techId: "battery", title: "LFP Pack", howText: "40 kWh LFP storage bank.", timingLevel: "yellow" },
      { techId: "solar", title: "Solar Array", howText: "Rooftop PV array.", timingLevel: "yellow" },
    ]);
    b = minted.board;
    const pwId = minted.pathwayId;
    const [ingA, ingB] = minted.ingredientIds;
    b = attachArgument(b, pwId, {
      id: "arg-sib",
      ingredientId: ingB,
      claim: "Commercial PV inverters are standard hardware in 2026.",
      verdict: "accept",
    });
    b = attachArgument(b, pwId, {
      id: "arg-own",
      ingredientId: ingA,
      claim: "Utility LFP packs already ship under $100/kWh in 2026.",
      verdict: "accept",
    });
    b = attachArgument(b, pwId, {
      id: "arg-pw",
      claim: "Combined storage-plus-PV plants are operating in 2026.",
      verdict: "accept",
    });
    const pw = b.pathways[pwId];
    const pack = pw.ingredients.find((ing) => ing.id === ingA);
    assert.deepEqual(acceptedArgumentsAffectingIngredient(b, pw, pack), [
      "Utility LFP packs already ship under $100/kWh in 2026.",
      "Combined storage-plus-PV plants are operating in 2026.",
    ]);
    assert.deepEqual(acceptedArgumentsForIngredient(b, pack), [
      "Utility LFP packs already ship under $100/kWh in 2026.",
    ]);
  });

  it("initializes missing argument id lists when attaching or fusing", () => {
    let b = createPathwayBoard({ year: 2026 });
    const target = createPathway(b, { techId: "battery", title: "Pack", howText: "Storage bank." });
    b = target.board;
    const source = createPathway(b, { techId: "solar", title: "Array", howText: "Rooftop array." });
    b = source.board;
    delete b.pathways[target.pathwayId].argumentIds;
    b = attachArgument(b, source.pathwayId, {
      id: "arg-src",
      claim: "Commercial PV inverters are standard hardware in 2026.",
      verdict: "accept",
    });
    delete b.pathways[target.pathwayId].argumentIds;
    const fused = fusePathways(b, target.pathwayId, source.pathwayId);
    assert.equal(fused.ok, true);
    assert.deepEqual(fused.board.pathways[target.pathwayId].argumentIds, ["arg-src"]);
  });

  it("keeps a dual-tech idea's accepted case on both minted ingredients", () => {
    const b = createPathwayBoard({ year: 2026 });
    const minted = mintStagedDraftsToPathway(b, [
      {
        techId: "ai",
        title: "Drone AI (AI)",
        howText: "AI routes inspections.",
        arguments: [
          {
            id: "arg-pair",
            claim: "Commercial inspection drones already fly scheduled routes in 2026.",
            verdict: "accept",
            reason: "Accepted player case",
            pending: false,
          },
        ],
      },
      {
        techId: "drones",
        title: "Drones pair",
        howText: "Paired drone craft.",
        arguments: [
          {
            claim: "Commercial inspection drones already fly scheduled routes in 2026.",
            verdict: "accept",
            reason: "Accepted player case",
            pending: false,
          },
        ],
      },
    ]);
    const ings = minted.board.pathways[minted.pathwayId].ingredients;
    assert.equal(ings.length, 2);
    assert.deepEqual(acceptedArgumentsForIngredient(minted.board, ings[0]), [
      "Commercial inspection drones already fly scheduled routes in 2026.",
    ]);
    assert.deepEqual(acceptedArgumentsForIngredient(minted.board, ings[1]), [
      "Commercial inspection drones already fly scheduled routes in 2026.",
    ]);
  });

  it("scopes idea arguments to ingredients, inherits them into Pathways, and preserves them across fuse/unfuse", () => {
    const minted = mintStagedDraftsToPathway(createPathwayBoard({ year: 2026 }), [
      {
        techId: "drones",
        title: "Cold-chain courier",
        howText: "Drones deliver vaccine vials across valleys.",
        timingLevel: "yellow",
        timingPct: 55,
        world: "atoms",
        arguments: [
          {
            id: "arg-draft-1",
            claim: "Commercial medical drones already fly 50 km routes daily in Rwanda.",
            verdict: "accept",
            reason: "Verified.",
            pending: false,
          },
        ],
      },
    ]);
    let b = minted.board;
    const pw1Id = minted.pathwayId;
    const ing1Id = minted.ingredientIds[0];

    // Draft argument materialized onto board.arguments and ingredient.argumentIds
    assert.deepEqual(b.pathways[pw1Id].ingredients[0].argumentIds, ["arg-draft-1"]);
    assert.equal(b.arguments["arg-draft-1"].pathwayId, pw1Id);
    assert.equal(b.arguments["arg-draft-1"].ingredientId, ing1Id);
    assert.deepEqual(acceptedArgumentsForIngredient(b, b.pathways[pw1Id].ingredients[0]), [
      "Commercial medical drones already fly 50 km routes daily in Rwanda.",
    ]);
    assert.deepEqual(acceptedArgumentsForPathway(b, b.pathways[pw1Id]), [
      "Commercial medical drones already fly 50 km routes daily in Rwanda.",
    ]);

    // Attach a second pathway-level argument and verify union
    b = attachArgument(b, pw1Id, {
      id: "arg-pw-1",
      claim: "Regional clinics already run cold-chain storage freezers.",
      verdict: "accept",
      reason: "Verified.",
    });
    assert.equal(argumentsForPathway(b, b.pathways[pw1Id]).length, 2);
    assert.equal(acceptedArgumentsForPathway(b, b.pathways[pw1Id]).length, 2);

    // Attach an ingredient-scoped argument directly via attachArgument(..., { ingredientId })
    b = attachArgument(
      b,
      pw1Id,
      {
        id: "arg-ing-2",
        claim: "Payload pods stay below 4C for 6 hours without active cooling.",
        verdict: "accept",
        reason: "Verified.",
      },
      { ingredientId: ing1Id }
    );
    assert.equal(b.pathways[pw1Id].ingredients[0].argumentIds.includes("arg-ing-2"), true);
    assert.equal(b.pathways[pw1Id].argumentIds.includes("arg-ing-2"), false);

    // Fuse into another pathway and unfuse back out — ingredient arguments follow the ingredient
    const second = createPathway(b, {
      techId: "battery",
      title: "Swap packs",
      howText: "Rapid battery swaps.",
      world: "atoms",
    });
    const fused = fusePathways(second.board, second.pathwayId, pw1Id);
    assert.equal(fused.ok, true);
    assert.equal(fused.board.arguments["arg-draft-1"].pathwayId, second.pathwayId);
    assert.equal(fused.board.arguments["arg-ing-2"].pathwayId, second.pathwayId);

    const unfused = unfuseIngredient(fused.board, second.pathwayId, ing1Id);
    assert.equal(unfused.ok, true);
    assert.equal(unfused.board.arguments["arg-draft-1"].pathwayId, unfused.pathwayId);
    assert.deepEqual(acceptedArgumentsForPathway(unfused.board, unfused.board.pathways[unfused.pathwayId]), [
      "Commercial medical drones already fly 50 km routes daily in Rwanda.",
      "Payload pods stay below 4C for 6 hours without active cooling.",
    ]);

    // removeArgument removes from ingredient.argumentIds too
    const afterRemove = removeArgument(unfused.board, "arg-ing-2");
    assert.equal(afterRemove.arguments["arg-ing-2"], undefined);
    assert.deepEqual(afterRemove.pathways[unfused.pathwayId].ingredients[0].argumentIds, [
      "arg-draft-1",
    ]);
  });

  it("fuses pathway arguments when the target is missing argumentIds", () => {
    const target = createPathway(createPathwayBoard(), {
      techId: "drones",
      title: "Courier",
      howText: "Drones fly vaccine packs.",
      world: "atoms",
    });
    const source = createPathway(target.board, {
      techId: "battery",
      title: "Swap packs",
      howText: "Clinics swap battery packs.",
      world: "atoms",
    });
    const withArg = attachArgument(source.board, source.pathwayId, {
      id: "arg-src",
      claim: "Swap packs are already used at regional clinics.",
      verdict: "accept",
      reason: "Verified.",
    });
    delete withArg.pathways[target.pathwayId].argumentIds;
    const fused = fusePathways(withArg, target.pathwayId, source.pathwayId);
    assert.equal(fused.ok, true);
    assert.ok(fused.board.pathways[target.pathwayId].argumentIds.includes("arg-src"));
    assert.equal(fused.board.arguments["arg-src"].pathwayId, target.pathwayId);
  });

  it("retains techs and use cases referenced by unassigned Workbench ideas in findUnusedItems and pruneUnusedItems", () => {
    let b = createPathwayBoard({ year: 2026 });
    b = addTechTrack(b, "materials");
    b = addTechTrack(b, "ai");
    b = addTechTrack(b, "solar");
    const customUc = addCustomUseCase(b, { techId: "materials", title: "Bio-sensor patch", world: "atoms" });
    b = customUc.board;
    const pw = createPathway(b, {
      techId: "ai",
      title: "AI Triage",
      howText: "Local AI flags early memory shifts.",
      world: "bits",
    });
    b = pw.board;

    const wbIdeas = [
      { id: "idea-mat", techId: "materials", useCaseIds: [customUc.id] },
    ];
    const unused = findUnusedItems(b, { workbenchIdeas: wbIdeas });
    assert.deepEqual(unused.techIds, ["solar"]);
    assert.deepEqual(unused.useCaseIds, []);

    const { board: pruned } = pruneUnusedItems(b, { workbenchIdeas: wbIdeas });
    assert.ok(pruned.techTracks.materials, "materials retained because of unassigned Workbench idea");
    assert.ok(pruned.useCases[customUc.id], "use case retained because of unassigned Workbench idea");
    assert.ok(pruned.techTracks.ai, "ai retained because of Pathway");
    assert.equal(pruned.techTracks.solar, undefined, "truly unused solar tech pruned");
  });

  it("keeps impact keys stable across manual Ask, forecast changes and year alone", () => {
    const base = createPathwayBoard();
    assert.deepEqual(base.activeConsiderationIds, []);
    const made = createPathway(base, {
      techId: "ai",
      title: "AI Triage",
      howText: "Local AI flags early shifts.",
      world: "bits",
    });
    const b = made.board;
    const pw = b.pathways[made.pathwayId];

    const fpEmptyArr = pathwayContentFingerprint(pw, b);
    const bWithoutField = structuredClone(b);
    delete bWithoutField.activeConsiderationIds;
    assert.equal(pathwayContentFingerprint(pw, bWithoutField), fpEmptyArr);
    assert.equal(
      pathwayContentFingerprint(pw, { ...b, activeConsiderationIds: ["", "  "] }),
      fpEmptyArr
    );

    const fpOne = pathwayContentFingerprint(pw, {
      ...b,
      activeConsiderationIds: ["alt-protein-parity-2029"],
    });
    assert.equal(fpOne, fpEmptyArr);

    const fpTwoA = pathwayContentFingerprint(pw, {
      ...b,
      activeConsiderationIds: ["alt-protein-parity-2029", "trend:applied-ai-agents:agentic-workflows-2028"],
    });
    const fpTwoB = pathwayContentFingerprint(pw, {
      ...b,
      activeConsiderationIds: [
        "trend:applied-ai-agents:agentic-workflows-2028",
        "alt-protein-parity-2029",
        "alt-protein-parity-2029",
      ],
    });
    assert.equal(fpTwoA, fpOne);
    assert.equal(fpTwoA, fpTwoB);
    assert.equal(pathwayContentFingerprint(pw, { ...b, questYear: 2030 }), fpEmptyArr);
  });
});
