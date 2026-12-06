/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GAME } from "../data.js";
import { createPathwayWorkshop } from "./pathway-workshop.js";

describe("pathway-workshop applyWishFirstChoice & superpower continuity", () => {
  it("clears unrelated pre-seeded tech, drafts in Quick Invent, links to emTech & crises, evaluates, and renders orientation banner + superpower subtitle", async () => {
    GAME.decisionsApiOnly = false;
    let board = null;
    const calls = [];
    const root = {
      innerHTML: "",
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return true; },
    };

    const mission = {
      id: "m-paddy-wf",
      place: "Paddy Step Wells",
      suggested: ["iot"], // pre-seeded default tech that should be cleared if player picks synbio!
      pressure: { "Water Contamination": 3, "Child Illness": 2 },
    };

    const ws = createPathwayWorkshop({
      $: (sel) => (sel === "#ontology-board" ? root : null),
      getBoard: () => board,
      setBoard: (b) => { board = b; },
      getYear: () => 2026,
      getMission: () => mission,
      getPlace: () => mission.place,
      getRules: () => [],
      isWishFirstActive: () => true,
      canPlaceInvention: () => ({ ok: true }),
      canPlaceInventions: () => ({ ok: true }),
      reconcileStackFromBoard: () => ({ ok: true }),
      grantPathwayEase: () => {},
      coInvent: async (mode) => {
        calls.push(mode);
        if (mode === "assess-feasibility" || mode === "assess-pathway-feasibility") {
          return {
            source: "ai",
            timing: { level: "green", reason: "Microbial seed coatings are already piloted in rice fields." },
          };
        }
        if (mode === "score-pathway") {
          return {
            source: "ai",
            crisisDelta: { local: -1 },
            impactReason: "Cuts chemical runoff entering the step wells.",
          };
        }
        return {};
      },
    });

    ws.seedFromMission(mission);
    assert.ok(board.techTracks.iot, "seedFromMission starts with suggested iot track");

    const crisisIds = Object.keys(board.crises);
    const res = await ws.applyWishFirstChoice({
      techId: "synbio",
      wish: "I wish rice grew strong without chemical fertilizer runoff",
      draftTitle: "Self-feeding paddy microbes",
      draftHow: "Coat local paddy seeds with nitrogen-fixing microbes so farmers use far less fertilizer and runoff drops.",
      targetCrisisIds: [crisisIds[0]],
    });

    assert.equal(res.ok, true);
    assert.equal(res.techId, "synbio");
    // Unrelated pre-seeded IoT track must be removed so ONLY their chosen tech is on Lane 1
    assert.equal(board.techTracks.iot, undefined);
    assert.ok(board.techTracks.synbio, "chosen synbio track must be on Lane 1");

    // Pathway exists on Lane 3 linked to synbio and wired to crisis on Lane 4
    const pathways = Object.values(board.pathways || {});
    assert.equal(pathways.length, 1);
    assert.equal(pathways[0].ingredients[0].techId, "synbio");
    const wires = Object.values(board.wires || {});
    assert.equal(wires.length, 1);
    assert.equal(wires[0].crisisId, crisisIds[0]);

    // Real evaluators ran
    assert.ok(calls.includes("assess-feasibility"), "feasibility evaluator should run");
    assert.ok(calls.includes("score-pathway"), "crisis scoring evaluator should run");

    // Orientation banner & superpower subtitle rendered on 4-lane board
    assert.match(root.innerHTML, /wish-first-reveal-banner/);
    assert.match(root.innerHTML, /Edit my idea/);
    assert.match(root.innerHTML, /ontology-tech-superpower/);
    assert.match(root.innerHTML, /Helpful Living Microbes/);

    // Dismissing banner removes it cleanly
    ws.dismissWishFirstBanner();
    assert.doesNotMatch(root.innerHTML, /wish-first-reveal-banner/);
  });

  function workshopHarness({ coInvent, canPlaceInventions } = {}) {
    const root = {
      innerHTML: "",
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return true; },
    };
    const mission = {
      id: "m-paddy-wf-guard",
      place: "Paddy Step Wells",
      suggested: ["iot"],
      pressure: { "Water Contamination": 3, "Child Illness": 2 },
    };
    let board = null;
    const ws = createPathwayWorkshop({
      $: (sel) => (sel === "#ontology-board" ? root : null),
      getBoard: () => board,
      setBoard: (b) => { board = b; },
      getYear: () => 2026,
      getMission: () => mission,
      getPlace: () => mission.place,
      getRules: () => [],
      isWishFirstActive: () => true,
      canPlaceInvention: () => ({ ok: true }),
      canPlaceInventions: canPlaceInventions || (() => ({ ok: true })),
      reconcileStackFromBoard: () => ({ ok: true }),
      grantPathwayEase: () => {},
      coInvent,
    });
    ws.seedFromMission(mission);
    const choice = {
      techId: "synbio",
      wish: "I wish rice grew strong without chemical fertilizer runoff",
      draftTitle: "Self-feeding paddy microbes",
      draftHow: "Coat local paddy seeds with nitrogen-fixing microbes so farmers use far less fertilizer and runoff drops.",
      targetCrisisIds: Object.keys(board.crises).slice(0, 1),
    };
    return {
      root,
      ws,
      choice,
      pathways: () => Object.values(board?.pathways || {}),
    };
  }

  it("keeps a failed feasibility check in Quick Invent instead of minting a yellow pathway", async () => {
    GAME.decisionsApiOnly = false;
    const calls = [];
    const harness = workshopHarness({
      coInvent: async (mode) => {
        calls.push(mode);
        if (mode === "assess-feasibility") return { error: "model down", source: "error" };
        return {};
      },
    });

    const res = await harness.ws.applyWishFirstChoice(harness.choice);

    assert.equal(res.ok, false);
    assert.match(res.error, /Feasibility check failed/);
    assert.equal(harness.pathways().length, 0);
    assert.doesNotMatch(harness.root.innerHTML, /wish-first-reveal-banner/);
    assert.equal(calls.includes("score-pathway"), false);
    const ideas = harness.ws.exportWorkbenchState().ideas;
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].timingFailed, true);
    assert.equal(ideas[0].timingLevel, null);
  });

  it("refuses an unavailable assessment instead of closing the intro as a success", async () => {
    GAME.decisionsApiOnly = true;
    try {
      const harness = workshopHarness({
        coInvent: async (mode) => {
          if (mode === "assess-feasibility") return { error: "no evaluator", source: "error" };
          return {};
        },
      });

      const res = await harness.ws.applyWishFirstChoice(harness.choice);

      assert.equal(res.ok, false);
      assert.equal(res.error, "no evaluator");
      assert.equal(harness.pathways().length, 0);
      assert.doesNotMatch(harness.root.innerHTML, /wish-first-reveal-banner/);
      const ideas = harness.ws.exportWorkbenchState().ideas;
      assert.equal(ideas.length, 1);
      assert.equal(ideas[0].timingError, "no evaluator");
    } finally {
      GAME.decisionsApiOnly = false;
    }
  });

  it("still places a settled red idea and keeps its red timing", async () => {
    GAME.decisionsApiOnly = false;
    const harness = workshopHarness({
      coInvent: async (mode) => {
        if (mode === "assess-feasibility") {
          return {
            source: "ai",
            timing: { level: "red", reason: "Field-scale nitrogen coatings are still years out." },
          };
        }
        if (mode === "score-pathway") {
          return { source: "ai", crisisDelta: { local: 0 }, impactReason: "Too early to move the crisis." };
        }
        return {};
      },
    });

    const res = await harness.ws.applyWishFirstChoice(harness.choice);

    assert.equal(res.ok, true);
    const pathways = harness.pathways();
    assert.equal(pathways.length, 1);
    assert.equal(pathways[0].ingredients[0].timingLevel, "red");
    assert.equal(pathways[0].ingredients[0].timingPending, false);
    assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
    assert.match(harness.root.innerHTML, /too early for 2026/);
  });

  it("restores the draft when a red idea is unaffordable and does not claim success", async () => {
    GAME.decisionsApiOnly = false;
    const harness = workshopHarness({
      canPlaceInventions: () => ({ ok: false, techId: "synbio", error: "Not enough Budget." }),
      coInvent: async (mode) => {
        if (mode === "assess-feasibility") {
          return {
            source: "ai",
            timing: { level: "red", reason: "Field-scale nitrogen coatings are still years out." },
          };
        }
        if (mode === "score-pathway") {
          return { source: "ai", crisisDelta: { local: 0 }, impactReason: "Should not score." };
        }
        return {};
      },
    });

    const res = await harness.ws.applyWishFirstChoice(harness.choice);

    assert.equal(res.ok, false);
    assert.match(res.error, /Could not place your pathway/);
    assert.equal(harness.pathways().length, 0);
    assert.doesNotMatch(harness.root.innerHTML, /wish-first-reveal-banner/);
    const ideas = harness.ws.exportWorkbenchState().ideas;
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].title, "Self-feeding paddy microbes");
    assert.equal(ideas[0].timingLevel, "red");
  });
});
