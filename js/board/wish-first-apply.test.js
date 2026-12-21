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
    let clickHandler = null;
    const root = {
      innerHTML: "",
      addEventListener(ev, fn) {
        if (ev === "click") clickHandler = fn;
      },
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

    // Real evaluators ran once each. A second overlapping feasibility call would
    // overwrite the draft this intro already acted on.
    assert.equal(calls.filter((mode) => mode === "assess-feasibility").length, 1);
    assert.ok(calls.includes("score-pathway"), "crisis scoring evaluator should run");

    // Orientation/handover banner & superpower subtitle rendered on 4-lane board
    assert.match(root.innerHTML, /wish-first-reveal-banner/);
    assert.match(root.innerHTML, /assets\/superheroes\/lifeforce\.png/);
    assert.match(root.innerHTML, /LifeForce handed you Synthetic Biology/);
    assert.match(root.innerHTML, /\+ Add another tech/);
    assert.match(root.innerHTML, /Edit my idea/);
    assert.match(root.innerHTML, /ontology-tech-superpower/);
    assert.match(root.innerHTML, /ontology-tech-hero-chip/);
    assert.match(root.innerHTML, /Helpful Living Microbes/);
    assert.deepEqual(res.outcome.easedCrises, ["Water Contamination"]);
    assert.deepEqual(res.outcome.unpluggedCrises, ["Child Illness"]);

    // Opening + Add tech in Wish-First mode defaults to 6 Superpower Heroes
    ws.openTechCatalog();
    assert.match(root.innerHTML, /6 Superpower Heroes/);
    assert.match(root.innerHTML, /6 Atoms &amp; Bits Superpower Heroes/);
    assert.match(root.innerHTML, /is-hero-domains/);
    ws.closeTechModal();

    // Clicking "Edit my idea" from the 4-lane handover banner opens Workbench Deliver with the mechanism textarea ready
    assert.equal(typeof clickHandler, "function");
    const editBtn = {
      getAttribute: (k) => (k === "data-action" ? "edit-pathway-how" : k === "data-pathway-id" ? res.pathwayId : null),
      closest: (sel) => (sel === "[data-action]" ? editBtn : null),
    };
    clickHandler({ target: editBtn });
    assert.equal(ws.getWorkbenchState().open, true);
    assert.equal(ws.getWorkbenchState().step, "deliver");
    assert.match(root.innerHTML, /data-role="pathway-how-input"/);
    assert.match(root.innerHTML, /Coat local paddy seeds/);
    ws.closeWorkbench();

    // Dismissing banner removes it cleanly
    ws.dismissWishFirstBanner();
    assert.doesNotMatch(root.innerHTML, /wish-first-reveal-banner/);
  });

  function workshopHarness({ coInvent, canPlaceInventions, sharedAssessment } = {}) {
    let clickHandler = null;
    const root = {
      innerHTML: "",
      addEventListener(ev, fn) {
        if (ev === "click") clickHandler = fn;
      },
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
      sharedAssessment,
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
      techIds: () => Object.keys(board?.techTracks || {}).sort(),
      useCaseIds: () => Object.keys(board?.useCases || {}).sort(),
    };
  }

  it("only shares the selected superpower's first check when backed by a wish-match receipt", async () => {
    GAME.decisionsApiOnly = false;
    const ref = { setRef: "powers", index: 1 };
    for (const itemRef of [ref, null]) {
      const calls = [];
      const verdict = { source: "ai", timing: { level: "green", reason: "Ready." } };
      const h = workshopHarness({
        sharedAssessment: async item => { calls.push(item); return verdict; },
        coInvent: async mode => { if (mode === "assess-feasibility") calls.push(mode); return verdict; },
      });
      assert.equal((await h.ws.applyWishFirstChoice({ ...h.choice, itemRef })).ok, true);
      assert.deepEqual(calls, [itemRef || "assess-feasibility"]);
    }
  });

  it("leaves the board and Quick Invent unchanged when feasibility fails, including on retry", async () => {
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
    assert.equal(calls.filter((mode) => mode === "assess-feasibility").length, 1);
    assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
    assert.deepEqual(harness.techIds(), ["iot"]);

    const retry = await harness.ws.applyWishFirstChoice(harness.choice);
    assert.equal(retry.ok, false);
    assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
    assert.deepEqual(harness.techIds(), ["iot"]);
    assert.equal(calls.filter((mode) => mode === "assess-feasibility").length, 2);
  });

  it("a later card after a failed check does not delete a track out from under a leftover draft", async () => {
    GAME.decisionsApiOnly = false;
    let attempt = 0;
    const calls = [];
    const harness = workshopHarness({
      coInvent: async (mode) => {
        calls.push(mode);
        if (mode === "assess-feasibility") {
          attempt += 1;
          if (attempt === 1) return { error: "model down", source: "error" };
          return {
            source: "ai",
            timing: { level: "green", reason: "Sensor kits are already used on these wells." },
          };
        }
        if (mode === "score-pathway") {
          return { source: "ai", crisisDelta: { local: -1 }, impactReason: "Flags unsafe water sooner." };
        }
        return {};
      },
    });

    const failed = await harness.ws.applyWishFirstChoice(harness.choice);
    assert.equal(failed.ok, false);
    assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
    assert.deepEqual(harness.techIds(), ["iot"]);

    const later = await harness.ws.applyWishFirstChoice({
      ...harness.choice,
      techId: "ai",
      draftTitle: "Well-water watch",
      draftHow: "A local sensor reads each well and texts the steward when the water turns unsafe.",
    });

    assert.equal(later.ok, true);
    assert.equal(later.techId, "ai");
    assert.equal(harness.pathways().length, 1);
    assert.equal(harness.pathways()[0].ingredients[0].techId, "ai");
    assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
    assert.deepEqual(harness.techIds(), ["ai"]);
    assert.equal(calls.filter((mode) => mode === "assess-feasibility").length, 2);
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
      assert.equal(harness.ws.exportWorkbenchState().ideas.length, 0);
      assert.deepEqual(harness.techIds(), ["iot"]);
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
    assert.equal(res.outcome.earlyBlocked, true);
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

    const useCasesBefore = harness.useCaseIds();
    const res = await harness.ws.applyWishFirstChoice(harness.choice);

    assert.equal(res.ok, false);
    assert.match(res.error, /Could not place your pathway/);
    assert.equal(harness.pathways().length, 0);
    assert.doesNotMatch(harness.root.innerHTML, /wish-first-reveal-banner/);
    assert.deepEqual(harness.techIds(), ["iot"]);
    assert.deepEqual(harness.useCaseIds(), useCasesBefore);
    const ideas = harness.ws.exportWorkbenchState().ideas;
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].title, "Self-feeding paddy microbes");
    assert.equal(ideas[0].techId, "synbio");
    assert.equal(ideas[0].timingLevel, "red");
  });

  it("rolls Lane 1 back when a settled green idea cannot be promoted", async () => {
    GAME.decisionsApiOnly = false;
    const harness = workshopHarness({
      canPlaceInventions: () => ({ ok: false, techId: "synbio", error: "Not enough Budget." }),
      coInvent: async (mode) => {
        if (mode === "assess-feasibility") {
          return {
            source: "ai",
            timing: { level: "green", reason: "Microbial seed coatings are already piloted in rice fields." },
          };
        }
        return {};
      },
    });

    const useCasesBefore = harness.useCaseIds();
    const res = await harness.ws.applyWishFirstChoice(harness.choice);

    assert.equal(res.ok, false);
    assert.match(res.error, /Could not place your pathway/);
    assert.equal(harness.pathways().length, 0);
    assert.deepEqual(harness.techIds(), ["iot"]);
    assert.deepEqual(harness.useCaseIds(), useCasesBefore);
    const ideas = harness.ws.exportWorkbenchState().ideas;
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].techId, "synbio");
  });

  it("keeps the seeded lane when a second card also fails to promote", async () => {
    GAME.decisionsApiOnly = false;
    const harness = workshopHarness({
      canPlaceInventions: (tiles) => {
        const techId = tiles?.[0]?.techId || "synbio";
        return { ok: false, techId, error: "Not enough Budget." };
      },
      coInvent: async (mode) => {
        if (mode === "assess-feasibility") {
          return {
            source: "ai",
            timing: { level: "green", reason: "This approach is already in local pilots." },
          };
        }
        return {};
      },
    });

    const useCasesBefore = harness.useCaseIds();
    const failed = await harness.ws.applyWishFirstChoice(harness.choice);
    assert.equal(failed.ok, false);
    assert.deepEqual(harness.techIds(), ["iot"]);

    const later = await harness.ws.applyWishFirstChoice({
      ...harness.choice,
      techId: "ai",
      draftTitle: "Well-water watch",
      draftHow: "A local sensor reads each well and texts the steward when the water turns unsafe.",
    });

    assert.equal(later.ok, false);
    assert.equal(harness.pathways().length, 0);
    assert.deepEqual(harness.techIds(), ["iot"]);
    assert.deepEqual(harness.useCaseIds(), useCasesBefore);
    const ideas = harness.ws.exportWorkbenchState().ideas;
    assert.deepEqual(
      ideas.map((idea) => idea.techId).sort(),
      ["ai", "synbio"]
    );
  });

  it("carries a pre-generated superpower card artUrl straight onto the placed pathway ingredient without re-fetching", async () => {
    GAME.decisionsApiOnly = false;
    let fetchArtCalls = 0;
    const harness = workshopHarness({
      fetchIdeaImage: async () => {
        fetchArtCalls += 1;
        return "data:image/png;base64,SHOULD_NOT_REFETCH";
      },
      coInvent: async (mode) => {
        if (mode === "assess-feasibility") {
          return {
            source: "ai",
            timing: { level: "green", reason: "Ready to pilot today." },
          };
        }
        if (mode === "score-pathway") {
          return {
            source: "ai",
            crisisDelta: { local: -1 },
            impactReason: "Eases local water contamination.",
          };
        }
        return {};
      },
    });

    const cardArt = "data:image/jpeg;base64,HERO_CARD_ART";
    const res = await harness.ws.applyWishFirstChoice({
      ...harness.choice,
      artUrl: cardArt,
      itemRef: { setRef: "power-match", index: 2 },
    });

    assert.equal(res.ok, true);
    const pathways = harness.pathways();
    assert.equal(pathways.length, 1);
    assert.equal(pathways[0].ingredients[0].artUrl, cardArt);
    assert.deepEqual(pathways[0].ingredients[0].itemRef, { setRef: "power-match", index: 2 });
    assert.equal(fetchArtCalls, 0);
  });
});
