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
  TUTORIAL_STEPS,
  TUTORIAL_TEXT,
  resolveTutorialStep,
  deniedSelectors,
  typedMatches,
  typeHint,
  normalizeTyped,
  tutorialCoInventResult,
  tutorialCardSpeakText,
  readTutorialDone,
  markTutorialDone,
} from "./tutorial.js";

function snap(over = {}) {
  return {
    screen: "title",
    globalId: "",
    missionTitle: "",
    paddyId: "gen-water-paddy",
    briefing: { active: false, index: 0, beatCount: 0 },
    briefingSeen: false,
    focusedTechId: null,
    scaffold: { scarce: "", mech: "" },
    concernAnswer: "",
    tiles: [],
    concern: { answered: false, pending: false, answer: "" },
    turn: 0,
    marketNewsOpen: false,
    marketNewsSeen: false,
    marketNewsGaveUp: false,
    summonBusy: false,
    timingPending: false,
    challengeDisabled: false,
    concernsOnBoard: 0,
    tilePopupOpen: false,
    ...over,
  };
}

function idAt(index) {
  return TUTORIAL_STEPS[index]?.id;
}

describe("tutorial text", () => {
  it("normalizes curly quotes and whitespace", () => {
    assert.equal(normalizeTyped("  Clean   well\nwater "), "clean well water");
    assert.equal(typedMatches("Clean  well water", "Clean well water"), true);
    assert.equal(typedMatches("Sita\u2019s growers\u2019 committee signs the sluice calendar. Year one the sensors are paid by the co-op loan; by year five the saved fertilizer pays for them. Nobody pays to drink. Extra.", TUTORIAL_TEXT.answer), true);
    assert.equal(typedMatches("clean well", "Clean well water"), false);
    assert.equal(typeHint("", "Clean well water"), "Type this exactly.");
    assert.equal(typeHint("clean well", "Clean well water"), "Keep typing…");
    assert.equal(typeHint("clean well water", "Clean well water"), "That matches.");
    assert.equal(typeHint("dirty well water", "Clean well water"), "Almost — check the spelling.");
  });

  it("authors pilot how-text long enough for a yellow pathway", () => {
    assert.ok(TUTORIAL_TEXT.mechDrones.length >= 40);
    assert.ok(TUTORIAL_TEXT.mechBattery.length >= 40);
    assert.ok(TUTORIAL_TEXT.answer.length >= 80);
    assert.match(TUTORIAL_TEXT.mechDrones, /\bpilot\b/i);
    assert.match(TUTORIAL_TEXT.mechBattery, /\bpilot\b/i);
    assert.match(TUTORIAL_TEXT.pathwayHow, /\bpilot\b/i);
    assert.equal(/\b(frontier|everyone|city-wide|routine)\b/i.test(TUTORIAL_TEXT.mechDrones), false);
  });
});

describe("tutorial lesson copy", () => {
  it("is a six-beat quest with no typing and no island talk", () => {
    assert.equal(TUTORIAL_STEPS.at(-1).id, "graduation");
    assert.equal(TUTORIAL_STEPS.at(-1).mode, "finish");
    const ids = TUTORIAL_STEPS.map((s) => s.id);
    for (const id of ["deal-drones", "spark-mapper", "add-battery", "spark-pack", "fuse-pack", "plug-water", "clear-roadblock", "declare-holds", "graduation"]) {
      assert.ok(ids.includes(id), id);
    }
    for (const step of TUTORIAL_STEPS) {
      assert.equal(step.type, undefined);
      assert.equal(step.paste, undefined);
      const body = typeof step.body === "function" ? step.body(snap({ screen: "workshop" })) : step.body;
      assert.equal(/\bisland\b/i.test(String(body)), false, step.id);
    }
    const firstBody = resolveTutorialStep(snap({ screen: "workshop" }), 0).step.body;
    assert.match(firstBody, /Done → Back to 4-Lane View/);
  });
});

describe("resolveTutorialStep", () => {
  it("starts on the drones milestone and walks the six beats", () => {
    const workshop = snap({ screen: "workshop" });
    assert.equal(resolveTutorialStep(workshop, 0).step.id, "deal-drones");
    const dealt = resolveTutorialStep(snap({ screen: "workshop", useCaseCount: 2 }), 0);
    assert.equal(dealt.step.id, "spark-mapper");
    const mapped = resolveTutorialStep(snap({ screen: "workshop", useCaseCount: 2, pathwayCount: 1 }), 0);
    assert.equal(mapped.step.id, "add-battery");
    const battery = resolveTutorialStep(snap({
      screen: "workshop",
      useCaseCount: 4,
      pathwayCount: 1,
      batteryUseCount: 2,
    }), 0);
    assert.equal(battery.step.id, "spark-pack");
    const packed = resolveTutorialStep(snap({
      screen: "workshop",
      useCaseCount: 4,
      pathwayCount: 2,
      batteryUseCount: 2,
      hasBattery: true,
    }), 0);
    assert.equal(packed.step.id, "fuse-pack");
    const fused = resolveTutorialStep(snap({
      screen: "workshop",
      useCaseCount: 4,
      pathwayCount: 1,
      batteryUseCount: 2,
      hasBattery: true,
      fused: true,
    }), 0);
    assert.equal(fused.step.id, "plug-water");
    const wired = resolveTutorialStep(snap({
      screen: "workshop",
      useCaseCount: 4,
      pathwayCount: 1,
      batteryUseCount: 2,
      hasBattery: true,
      fused: true,
      wired: true,
    }), 0);
    assert.equal(wired.step.id, "clear-roadblock");
    const clear = resolveTutorialStep(snap({
      screen: "workshop",
      useCaseCount: 4,
      pathwayCount: 1,
      batteryUseCount: 2,
      hasBattery: true,
      fused: true,
      wired: true,
      roadblockClear: true,
    }), 0);
    assert.equal(clear.step.id, "declare-holds");
  });

  it("jumps to graduation on the outcome screen", () => {
    const landed = resolveTutorialStep(snap({ screen: "outcome" }), 0);
    assert.equal(landed.step.id, "graduation");
    assert.equal(landed.step.mode, "finish");
  });

  it("keeps exit controls available after a milestone, first Pathway, or plug", () => {
    const cases = [
      ["deal-drones", { useCaseCount: 2, ui: { pickerOpen: true } }, "close-tech-modal", "spark-mapper"],
      ["spark-mapper", { pathwayCount: 1, wb: { open: true } }, "toggle-workbench", "add-battery"],
      ["add-battery", { batteryUseCount: 2, ui: { pickerOpen: true } }, "close-tech-modal", "spark-pack"],
      ["plug-water", { wired: true, wb: { open: true, step: "deliver" } }, "toggle-workbench", "clear-roadblock"],
    ];
    for (const [id, modalState, closeAction, next] of cases) {
      const index = TUTORIAL_STEPS.findIndex((step) => step.id === id);
      const open = resolveTutorialStep(snap(modalState), index).step;
      assert.equal(open.id, id);
      assert.ok(open.targets.some((t) => t.selector?.includes(closeAction)));
      assert.equal(resolveTutorialStep(snap({ ...modalState, ui: {}, wb: {} }), index).step.id, next);
    }
  });

  it("lets a Flight Pack in a second Pathway return to Ideas for assembly", () => {
    const index = TUTORIAL_STEPS.findIndex((step) => step.id === "spark-pack");
    const recovery = resolveTutorialStep(snap({
      pathwayCount: 2,
      hasBattery: true,
      wb: { open: true, step: "ideate", ideaCount: 0 },
    }), index).step;
    assert.equal(recovery.id, "fuse-pack");
    assert.ok(recovery.targets.some((t) => t.selector?.includes("wb-return-ingredient")));
    assert.ok(recovery.targets.some((t) => t.selector?.includes("wb-add-to-pathway")));
  });
});

describe("tutorial gates", () => {

  it("pins AI modes to local results", () => {
    assert.deepEqual(tutorialCoInventResult("score-pathway"), {});
    assert.deepEqual(tutorialCoInventResult("assess-feasibility"), {});
    const judged = tutorialCoInventResult("judge-challenge");
    assert.equal(judged.quality, "glance");
    assert.match(judged.message, /partial answer/);
    assert.deepEqual(tutorialCoInventResult("pose-challenge"), {});
    assert.deepEqual(tutorialCoInventResult("evaluate-convergence"), { convergences: [] });
    assert.deepEqual(
      tutorialCoInventResult("evaluate-convergence", {
        placed: { techId: "iot" },
        neighbors: [{ id: "n", techId: "drones" }],
      }),
      { convergences: [] }
    );
    const hit = tutorialCoInventResult("evaluate-convergence", {
      placed: { id: "a", techId: "battery" },
      neighbors: [{ id: "b", techId: "drones" }],
    });
    assert.equal(hit.convergences[0].converges, true);
    assert.equal(hit.convergences[0].neighborId, "b");
    assert.equal(tutorialCoInventResult("vision"), undefined);
  });

  it("deals the authored tutorial card for each Workbench seed and handles multi-tech / post-drones states", () => {
    for (const [techId, title] of [["drones", "Runoff Mapper"], ["battery", "Battery Flight Pack"]]) {
      const { ideas } = tutorialCoInventResult("workbench-lens", { method: "seed", focusTechId: techId });
      assert.deepEqual(ideas.map((idea) => [idea.techId, idea.title]), [[techId, title]]);
    }
    const viaTechIds = tutorialCoInventResult("workbench-lens", {
      method: "seed",
      focusTechId: "drones",
      techIds: ["drones", "battery"],
    });
    assert.equal(viaTechIds.ideas[0].techId, "battery");
    const postDrones = tutorialCoInventResult("workbench-lens", {
      method: "seed",
      focusTechId: "drones",
      hasDronesPathway: true,
    });
    assert.equal(postDrones.ideas[0].techId, "battery");
  });

  it("blocks future forecast milestones on milestone-picking steps", () => {
    const deal = resolveTutorialStep(snap({ screen: "workshop", ui: { pickerOpen: true } }), 0).step;
    assert.ok(deniedSelectors(deal).some((s) => s.includes(".is-early")));
    assert.ok(deal.spotlight.some((t) => t.selector?.includes(":not(.is-early)")));
  });

  it("speaks a stable card string the TTS cache can reuse", () => {
    const step = resolveTutorialStep(snap({ screen: "workshop" }), 0).step;
    const once = tutorialCardSpeakText(step);
    assert.equal(tutorialCardSpeakText(step), once);
    assert.match(once, /Open Drones & pick a 2026 milestone/);
    assert.match(once, /Done → Back to 4-Lane View/);
  });

  it("remembers completion in the given storage", () => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    assert.equal(readTutorialDone(storage), false);
    markTutorialDone(storage);
    assert.equal(readTutorialDone(storage), true);
  });
});
