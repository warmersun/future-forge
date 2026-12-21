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
import { GAME } from "../data.js";
import { clearCaptainLog, listCaptainLog } from "../captain-log.js?v=crisis-role-3";
import { resolveWorkshopTool } from "../workshop-tools.js";
import { voiceWireContext } from "../voice-context.js";
import { createPathwayWorkshop } from "./pathway-workshop.js";
import { findUnusedItems, pathwayContentFingerprint, boardHolds, setIngredientHow, setPathwayHow } from "./pathway-model.js";
import { boardForWire } from "./board-state.js";
import { resolveTechTrack } from "../ontology/index.js";
import { localCoInvent } from "../server/co-invent-local.mjs";
import { milestonesForCapability, renderOntologyBoard, resolveChainHighlight, formatChainSentence, worldBadge } from "./board-render.js";

function harness(opts = {}) {
  GAME.decisionsApiOnly = Boolean(opts.decisionsApiOnly);
  let board = null;
  let year = opts.year ?? 2026;
  const calls = [];
  const listeners = {};
  const root = {
    innerHTML: "",
    addEventListener(event, listener) { listeners[event] = listener; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return true; },
  };
  const ws = createPathwayWorkshop({
    $: (sel) => (sel === "#ontology-board" ? root : null),
    getBoard: () => board,
    setBoard: (b) => { board = b; },
    getYear: () => year,
    getMission: () => ({ place: "Paddy Step Wells", spotlight: { techId: "drones" }, pressure: { "Clean Water": 3 } }),
    getPlace: () => "Paddy Step Wells",
    getRules: () => [{ id: "sluice", label: "Sluice calendar" }],
    canPlaceInvention: () => ({ ok: true }),
    reconcileStackFromBoard: () => ({ ok: true }),
    coInvent: async (mode) => {
      calls.push(mode);
      if (mode === "idea-sparks") {
        return {
          ideas: [{
            id: "spark-1",
            title: opts.sparkTitle || "Runoff Mapper",
            howText: "A pilot maps every sluice from the air and marks the one dumping silt into the well this week.",
          }],
        };
      }
      if (mode === "assess-feasibility" && opts.timing) return opts.timing;
      return {};
    },
    grantPathwayEase: () => {},
    ...opts.api,
  });
  return {
    ws,
    calls,
    root,
    listeners,
    click(action, attrs = {}) {
      const button = {
        getAttribute: (key) => key === "data-action" ? action : attrs[key] ?? null,
        closest: (selector) => selector === "[data-action]" ? button : null,
      };
      listeners.click({ target: button });
    },
    get board() { return board; },
    set year(n) { year = n; },
    get year() { return year; },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("shared Workshop deliveries", () => {
  const mission = { spotlight: { techId: "drones" }, pressure: { "Clean Water": 3 } };
  function delivery(setRef, lenses = ["seed", "seed", "seed"]) {
    const ideas = lenses.map((lens, i) => ({
      id: `card-${i}`, title: `Canal ${i}`, lens, techId: "drones",
      howText: `How might we locate the leak near sluice ${i}?`,
      insertText: `Report drone sightings of leaks near sluice ${i}.`,
    }));
    return { ideas, content: { v: 1, family: "family", page: 1, setRef,
      items: ideas.map((_, index) => ({ slot: index, itemRef: { setRef, index } })) } };
  }
  function shared(api = {}) {
    const deals = [], art = [], raw = [];
    const h = harness({ api: {
      getCacheScope: () => "run/seat",
      sharedDeal: async (request) => {
        deals.push(request);
        const { method, lenses } = request.selection;
        return delivery(request.operation, ["sit", "scamper"].includes(method) ? lenses : undefined);
      },
      sharedArt: async (ref) => { art.push(ref); return `data:image/png;base64,${ref.index}`; },
      fetchIdeaImage: async (request) => { raw.push(request); return null; },
      ...api,
    } });
    h.ws.seedFromMission(mission);
    return { ...h, h, deals, art, raw };
  }

  it("uses an already generated private answer once for both Sparks and Quick Invent", async () => {
    const { ws, calls, art } = shared({ sharedDeal: async () => ({ source: "ai", privateDelivery: true,
      ideas: delivery("unused").ideas.slice(0, 2) }) });
    await ws.askForIdeas();
    assert.ok(ws.placeSpark("card-0"));
    const rows = await ws.dealWorkbenchAiIdeas();
    assert.equal(rows.length, 2);
    assert.ok(rows.every(row => !row.itemRef));
    assert.deepEqual(art, []);
    assert.equal(calls.some(mode => mode === "idea-sparks" || mode === "workbench-lens"), false);
  });

  it("checks shared drafts one at a time before art and never sends private drafts for reuse", async () => {
    const order = [];
    const pending = Promise.withResolvers();
    const { ws, calls } = shared({
      sharedAssessment: async ref => {
        order.push(`check ${ref.index}`);
        if (!ref.index) await pending.promise;
        return { source: "ai", timing: { level: "green", reason: `Ready ${ref.index}.` } };
      },
      sharedArt: async ref => { order.push(`art ${ref.index}`); return "data:image/png;base64,AA=="; },
    });
    const result = ws.dealWorkbenchAiIdeas();
    await flush();
    assert.deepEqual(order, ["check 0"]);
    pending.resolve();
    const rows = await result;
    await flush();
    assert.deepEqual(order, ["check 0", "check 1", "check 2", "art 0", "art 1", "art 2"]);
    assert.deepEqual(rows.map(r => r.timingLevel), ["green", "green", "green"]);
    assert.deepEqual(calls, []);
    ws.addPlayerWorkbenchIdea({ techId: "drones", howText: rows[0].howText });
    await flush();
    assert.deepEqual(calls, ["assess-feasibility"]);
    assert.equal(order.length, 6);
  });

  it("retries a failed first assessment by reference; only an explicit bypass may call the private evaluator", async () => {
    const attempts = [];
    const { ws, h, calls } = shared({ sharedAssessment: async ref => {
      attempts.push(ref.index);
      if (attempts.length === 1) throw new Error("Unavailable");
      if (ref.index === 1) return null;
      return { source: "ai", timing: { level: "yellow", reason: "Not at scale." } };
    } });
    const rows = await ws.dealWorkbenchAiIdeas();
    assert.ok(rows[0].timingError);
    ws.runWorkshopToolActions([]);
    await flush();
    assert.ok(rows[0].timingError);
    h.click("retry-draft-timing", { "data-draft-id": rows[0].id });
    await flush();
    assert.deepEqual(attempts, [0, 1, 2, 0]);
    assert.equal(rows[0].timingLevel, "yellow");
    assert.deepEqual(calls, ["assess-feasibility"]);
  });

  it("uses references for Quick Invent images when assessment sharing is off and preserves them until an edit", async () => {
    const { h, ws, deals, art, raw } = shared();
    const rows = await ws.dealWorkbenchAiIdeas();
    await flush();
    assert.equal(deals[0]?.operation, "workbench-lens/seed");
    assert.deepEqual(deals[0].selection.techIds, ["drones"]);
    assert.equal(deals[0].selection.flow, "tech-first");
    assert.deepEqual(h.calls, Array(3).fill("assess-feasibility"));
    const refs = delivery(deals[0].operation).content.items.map(i => i.itemRef);
    assert.deepEqual(rows.map(i => i.itemRef), refs);
    assert.deepEqual(art, refs);
    assert.deepEqual(raw, []);
    assert.ok(ws.startPathwayFromIdea(rows[1].id));
    const [pw] = Object.values(h.board.pathways);
    const [ing] = pw.ingredients;
    assert.deepEqual(ing.itemRef, refs[1]);
    assert.deepEqual(h.board.tiles[ing.id].itemRef, refs[1]);
    const snapshot = structuredClone(h.board);
    snapshot.pathways[pw.id].ingredients[0].artUrl = "https://private.invalid/temporary";
    const wire = boardForWire(snapshot);
    assert.equal(wire.pathways[pw.id].ingredients[0].artUrl, null);
    assert.ok(!JSON.stringify(wire).includes("itemRef"));
    assert.ok(!JSON.stringify(wire).includes("private.invalid"));
    const save = boardForWire(snapshot, { privateSave: true });
    assert.equal(save.pathways[pw.id].ingredients[0].artUrl, null);
    assert.deepEqual(save.pathways[pw.id].ingredients[0].itemRef, refs[1]);
    assert.deepEqual(save.tiles[ing.id].itemRef, refs[1]);
    const edited = setIngredientHow(h.board, pw.id, ing.id, "Some personal solution.");
    const reverted = setPathwayHow(edited, pw.id, ing.howText);
    assert.equal(reverted.pathways[pw.id].ingredients[0].itemRef, undefined);
    assert.equal(setPathwayHow(h.board, pw.id, "Another mechanism.").pathways[pw.id].ingredients[0].itemRef, undefined);
    assert.ok(ws.returnIngredientToIdeas(pw.id, ing.id));
    assert.deepEqual(ws.getWorkbenchState().ideas[0].itemRef, refs[1]);
  });

  it("uses ordered shared clues, chosen brief and remix seed; typing identical text stays private", async () => {
    const { ws, deals, listeners, calls } = shared();
    ws.chooseWorkbenchFlow("double-diamond");
    const clues = await ws.dealDiscoveryInsightsAi();
    for (const id of ws.exportWorkbenchState().selectedClueIds) if (id !== clues[0].id) ws.toggleDiscoveryClue(id);
    const options = await ws.dealHmwOptionsAi();
    assert.deepEqual(deals[1]?.selection.clueRefs, [{ setRef: "workbench-lens/discover", index: 0 }]);
    assert.ok(ws.pickHmwCandidate(options[1].howText, options[1].id));
    ws.lockHmwAndIdeate();
    const seeds = await ws.dealWorkbenchAiIdeas();
    assert.deepEqual(deals[2]?.selection.briefRef, { setRef: "workbench-lens/define", index: 1 });
    ws.remixInWorkbench("draft", seeds[2].id, "sit");
    await ws.dealWorkbenchAiIdeas("all");
    assert.deepEqual(deals[3]?.selection.seedRef, seeds[2].itemRef);
    assert.deepEqual(deals[3].selection.lenses, ["subtraction", "division", "multiplication", "addition"]);
    for (const value of ["Private brief", options[1].howText]) {
      listeners.input({ target: { getAttribute: () => "wb-hmw-input", value } });
    }
    await ws.dealWorkbenchAiIdeas();
    assert.equal(deals.length, 4);
    assert.ok(calls.includes("workbench-lens"));
    assert.equal(ws.exportWorkbenchState().hmwBriefRef, undefined);
  });

  it("bypasses sharing for personal exclusions, typed notes, unverified remix sources and custom guidance", async () => {
    const { ws, deals } = shared();
    ws.addPlayerDiscoveryInsight("Personal field notes about farm gates");
    await ws.dealDiscoveryInsightsAi();
    await ws.dealHmwOptionsAi();
    const draft = ws.addPlayerWorkbenchIdea({ techId: "drones", howText: "My own leak detector for the canal." });
    ws.remixInWorkbench("draft", draft.id, "scamper");
    await ws.dealWorkbenchAiIdeas();
    assert.deepEqual(deals, []);
  });

  it("never falls through on a shared failure or malformed delivery, and ignores a stale completion", async () => {
    let resolve;
    const { ws, calls, raw, art } = shared({ sharedDeal: () => new Promise(r => { resolve = r; }) });
    const pending = ws.dealWorkbenchAiIdeas();
    const stale = resolve;
    assert.deepEqual(await ws.dealWorkbenchAiIdeas(), []);
    ws.seedFromMission(mission);
    const current = ws.dealWorkbenchAiIdeas();
    // A subsequent request is the sole owner of busy state.
    stale(delivery("retired"));
    assert.deepEqual(await pending, []);
    assert.equal(ws.getWorkbenchState().busy, true);
    resolve({ ...delivery("bad"), ideas: [] });
    assert.deepEqual(await current, []);
    assert.deepEqual([calls, raw, art], [[], [], []]);
  });

  it("uses deliberate deals for unbound seeds and keeps SCAMPER order; shared errors never spawn a fallback", async () => {
    const attempts = [];
    const { ws, calls, art, raw } = shared({ sharedDeal: async request => {
      attempts.push(request);
      if (attempts.length === 3) throw new Error("purchase denied");
      const rows = delivery(request.operation, request.selection.method === "scamper" ? request.selection.lenses : undefined);
      rows.ideas.forEach(row => { row.techId = null; row.world = "split"; });
      return rows;
    } });
    ws.setBoardFlow("problem-first");
    const ideas = await ws.dealWorkbenchAiIdeas();
    assert.equal(attempts[0]?.selection.flow, "problem-first");
    assert.deepEqual(attempts[0].selection.techIds, []);
    assert.equal(ideas[0].techStatus, "unbound");
    ws.remixInWorkbench("draft", ideas[1].id, "scamper");
    const lenses = ws.getWorkbenchState().scamperLetters;
    const result = await ws.dealWorkbenchAiIdeas();
    await flush();
    assert.deepEqual(attempts[1].selection.seedRef, ideas[1].itemRef);
    assert.deepEqual(attempts[1].selection.lenses, lenses);
    assert.deepEqual(result.map(row => row.lens), lenses);
    const before = ws.getWorkbenchState().ideas;
    assert.deepEqual(await ws.dealWorkbenchAiIdeas(), []);
    assert.equal(attempts[2].more, true);
    assert.deepEqual(ws.getWorkbenchState().ideas, before);
    assert.equal(art.length, ideas.length + lenses.length);
    assert.deepEqual(raw, []);
    assert.ok(!calls.includes("workbench-lens"));
  });

  it("uses authored clue IDs and frames, not typed text or a player-edited scarcity", async () => {
    const { ws, deals, listeners, root } = shared();
    ws.chooseWorkbenchFlow("double-diamond");
    ws.setWorkbenchStep("define");
    const id = root.innerHTML.match(/data-hmw-id="(hmw-[^"]+)"/)[1];
    const text = root.innerHTML.match(/data-hmw="([^"]+)"/)[1];
    assert.ok(ws.pickHmwCandidate(text, id));
    ws.lockHmwAndIdeate();
    await ws.dealWorkbenchAiIdeas();
    assert.equal(deals[0]?.selection.briefRef, id);
    assert.ok(deals[0].selection.clueRefs.every(id => id.startsWith("clue:")));
    listeners.input({ target: { getAttribute: () => "wb-scarcity-input", value: "Clean Water" } });
    await ws.dealWorkbenchAiIdeas();
    assert.equal(deals.length, 1);
  });

  it("only explicit null permits private dispatch; a replaced owner cannot dispatch or finish queued work", async () => {
    let scope = "a", resolve;
    const { ws, calls, art, raw } = shared({ getCacheScope: () => scope,
      sharedDeal: () => new Promise(r => { resolve = r; }) });
    const first = ws.askForIdeas();
    scope = "b";
    ws.paint();
    resolve(null);
    await first;
    assert.deepEqual(calls, []);
    const second = ws.dealWorkbenchAiIdeas();
    resolve(undefined);
    assert.deepEqual(await second, []);
    assert.deepEqual([calls, art, raw], [[], [], []]);
    const third = ws.dealWorkbenchAiIdeas();
    resolve(null);
    await third;
    assert.equal(calls[0], "workbench-lens");
  });

  it("shares only catalog use-case selectors and keeps Sparks guidance private", async () => {
    const { h, ws, deals, calls } = shared();
    const ms = resolveTechTrack("drones").milestones.find(m => m.useCases?.length && m.status === "reached");
    ws.dealMilestone("drones", ms.id);
    const uc = ms.useCases[0];
    h.click("toggle-use", { "data-id": uc.id });
    await ws.askForIdeas();
    assert.deepEqual(calls, ["idea-sparks"]);
    await ws.dealWorkbenchAiIdeas();
    assert.deepEqual(deals[0]?.selection.useCases, [{ id: uc.id, techId: "drones", milestoneId: ms.id }]);
    h.board.useCases[uc.id].title = "Private modification";
    await ws.dealWorkbenchAiIdeas();
    assert.equal(deals.length, 1);
    assert.ok(calls.includes("workbench-lens"));
  });

  it("keeps artwork and seed identity through Continue and lifting, but not edited remix text", async () => {
    const { h, ws, deals, listeners, art, raw, calls } = shared();
    const rows = await ws.dealWorkbenchAiIdeas();
    await flush();
    assert.ok(ws.startPathwayFromIdea(rows[0].id));
    const [pw] = Object.values(h.board.pathways);
    ws.returnIngredientToIdeas(pw.id, pw.ingredients[0].id);
    const workbench = ws.exportWorkbenchState();
    assert.ok(workbench.ideas.every(row => !row.artUrl));
    art.length = 0;
    ws.restoreFromBoard(h.board, { workbench });
    await flush();
    assert.deepEqual(art, workbench.ideas.map(row => row.itemRef));
    assert.deepEqual(raw, []);
    ws.remixInWorkbench("draft", workbench.ideas[0].id, "sit");
    await ws.dealWorkbenchAiIdeas();
    assert.deepEqual(deals[1]?.selection.seedRef, rows[0].itemRef);
    for (const value of ["My revision", rows[0].howText]) {
      listeners.input({ target: { getAttribute: () => "wb-draft-text", value } });
    }
    await ws.dealWorkbenchAiIdeas();
    assert.equal(deals.length, 2);
    assert.ok(calls.includes("workbench-lens"));
  });

  it("isolates private hotseat drafts even without shared AI", async () => {
    let seat = "a";
    let session = 1;
    const { ws, listeners } = shared({ getCacheScope: () => "", isMultiplayer: () => true,
      getDraftScope: () => `memory:${seat}`, getDraftSession: () => session });
    ws.chooseWorkbenchFlow("quick");
    ws.addPlayerDiscoveryInsight("A's private observation about sluices");
    listeners.input({ target: { getAttribute: () => "wb-draft-text", value: "My private draft" } });
    listeners.input({ target: { getAttribute: () => "wb-hmw-input", value: "A's private brief" } });
    assert.equal(ws.getWorkbenchState().draftText, "My private draft");
    seat = "b";
    ws.paint();
    assert.equal(ws.getWorkbenchState().draftText, "");
    assert.equal(ws.getWorkbenchState().hmwBrief, "");
    assert.deepEqual(ws.exportWorkbenchState().customClues, []);
    listeners.input({ target: { getAttribute: () => "wb-draft-text", value: "B's work" } });
    seat = "a";
    ws.paint();
    assert.equal(ws.getWorkbenchState().draftText, "My private draft");
    assert.equal(ws.getWorkbenchState().hmwBrief, "A's private brief");
    assert.equal(ws.exportWorkbenchState().customClues.length, 1);
    assert.doesNotMatch(JSON.stringify(ws.exportWorkbenchState()), /My private draft/);
    seat = "b";
    ws.paint();
    assert.equal(ws.getWorkbenchState().draftText, "B's work");
    session++;
    seat = "a";
    ws.paint();
    assert.equal(ws.getWorkbenchState().draftText, "");
    assert.equal(ws.getWorkbenchState().hmwBrief, "");
  });

  it("moving an ingredient between Pathways keeps its paid art reference", async () => {
    const { h, ws, raw } = shared({ sharedArt: async () => null });
    const rows = await ws.dealWorkbenchAiIdeas();
    await flush();
    assert.ok(ws.startPathwayFromIdea(rows[0].id));
    assert.ok(ws.startPathwayFromIdea(rows[1].id));
    const [a, b] = Object.values(h.board.pathways);
    const ingredient = a.ingredients[0];
    assert.ok(ingredient.itemRef);
    assert.ok(ws.moveIngredientBetweenPathways(a.id, ingredient.id, b.id));
    await flush();
    const moved = h.board.pathways[b.id].ingredients.find(row => row.id === ingredient.id);
    assert.deepEqual(moved.itemRef, ingredient.itemRef);
    assert.deepEqual(raw, []);
  });

  it("repairs only a missing illustration, not its set or assessments", async () => {
    const requested = [];
    const { ws, h, calls, deals, raw } = shared({ sharedArt: async ref => {
      requested.push(ref.index);
      return requested.length === 2 ? null : "data:image/png;base64,AA==";
    } });
    ws.chooseWorkbenchFlow("quick");
    const rows = await ws.dealWorkbenchAiIdeas();
    await flush();
    assert.match(h.root.innerHTML, /data-action="wb-retry-art"/);
    h.click("wb-retry-art", { "data-idea-id": rows[1].id });
    await flush();
    assert.deepEqual(requested, [0, 1, 2, 1]);
    assert.equal(deals.length, 1);
    assert.equal(calls.length, 3);
    assert.deepEqual(raw, []);
    assert.ok(ws.getWorkbenchState().ideas.every(row => row.artUrl));
  });

  it("stops queued assessment and illustration work on a seat switch", async () => {
    let scope = "a", release;
    const started = [];
    const { ws, art } = shared({ getCacheScope: () => scope, coInvent: async mode => {
      started.push(mode);
      return new Promise(r => { release = r; });
    } });
    const pending = ws.dealWorkbenchAiIdeas();
    await flush();
    scope = "b";
    ws.paint();
    release({});
    assert.deepEqual(await pending, []);
    assert.deepEqual(started, ["assess-feasibility"]);
    assert.deepEqual(art, []);
    assert.deepEqual(ws.getWorkbenchState().ideas, []);
  });

  it("keeps previous Sparks on failed refresh and retries art by source when placing a card", async () => {
    const attempts = [];
    const art = [];
    const { h, ws, calls, raw } = shared({ sharedDeal: async req => {
      attempts.push(req);
      if (req.more) throw new Error("temporarily unavailable");
      return delivery("sparks");
    }, sharedArt: async ref => {
      art.push(ref);
      if (ref.index === 2 && art.length === 3) throw new Error("image failed");
      return "data:image/png;base64,AA==";
    } });
    await ws.askForIdeas();
    await ws.askForIdeas({ refresh: true });
    assert.deepEqual(attempts.map(a => a.more), [false, true]);
    assert.deepEqual(attempts[0].selection, { focusTechId: "drones", techIds: ["drones"] });
    assert.deepEqual(calls, []);
    assert.equal(art.length, 3);
    assert.ok(ws.placeSpark("card-2"));
    assert.deepEqual(art[3], art[2]);
    assert.deepEqual(Object.values(h.board.pathways)[0].ingredients[0].itemRef, { setRef: "sparks", index: 2 });
    assert.deepEqual(raw, []);
  });
});

describe("pathway workshop", () => {
  it("writes placed ideas, connections, and settled scores into the captain's log", async () => {
    clearCaptainLog();
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const idea = h.ws.addPlayerWorkbenchIdea({
      techId: "drones",
      howText: "Drones map the sluice after heavy rain and mark the gate that is dumping silt.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    const placed = listCaptainLog({ filter: "action", order: "chrono" });
    assert.ok(placed.some((row) => row.title === "Placed"), "placing an idea is an action");
    const [pathwayId] = Object.keys(h.board.pathways);
    assert.equal(await h.ws.plug(pathwayId, "crisis-local"), true);
    await flush();
    const rows = listCaptainLog({ filter: "all", order: "chrono" });
    assert.ok(rows.some((row) => row.kind === "action" && row.title === "Connected"));
    assert.ok(
      rows.some((row) => row.kind === "assessment"),
      "a settled score is an assessment"
    );
  });

  it("applies a co-inventor explanation at pathway level and scores it alongside the original ingredient", async () => {
    const scores = [];
    const h = harness({
      api: {
        coInvent: async (mode, _message, context) => {
          if (mode === "score-pathway") scores.push(context.pathway);
          return {};
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const original = "Drones map the sluice after heavy rain.";
    const idea = h.ws.addPlayerWorkbenchIdea({ techId: "drones", howText: original });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    const [pathwayId] = Object.keys(h.board.pathways);
    await h.ws.plug(pathwayId, "crisis-local");
    const draft = "A co-op reviews each map and dispatches workers to repair leaking gates.";
    assert.equal(h.ws.applyPathwayHow(pathwayId, draft), true);
    await flush();
    await flush();

    const pathway = h.board.pathways[pathwayId];
    assert.equal(pathway.customHow, draft);
    assert.equal(pathway.ingredients[0].howText, original);
    assert.equal(scores.at(-1).howText, draft);
    assert.equal(scores.at(-1).inventions[0].howText, original);
  });

  it("saves a Workbench draft with its proposed technology despite a conflicting use case", () => {
    const h = harness();
    h.ws.seedFromMission({
      spotlight: { techId: "drones" }, pressure: { "Clean Water": 3 },
    });
    const reached = resolveTechTrack("drones").milestones.find((m) => m.year <= 2026 && m.useCases.length);
    h.ws.dealMilestone("drones", reached.id);
    const [useCaseId] = Object.keys(h.board.useCases);
    assert.ok(useCaseId);
    h.click("toggle-use", { "data-id": useCaseId });
    h.ws.focusTech("battery");
    assert.equal(h.ws.openWorkbenchDraft("A battery runs the pump through evening outages.", "battery"), true);
    const idea = h.ws.addPlayerWorkbenchIdea();
    assert.equal(idea.techId, "battery");
    assert.deepEqual(idea.useCaseIds, []);

    h.ws.pickIdeateTech("drones");
    const next = h.ws.addPlayerWorkbenchIdea({ howText: "A drone surveys the canal gates after each storm." });
    assert.equal(next.techId, "drones");
    assert.deepEqual(next.useCaseIds, [useCaseId]);
  });

  it("restores a saved uncommitted idea into the Innovation Workbench", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    h.ws.restoreFromBoard(h.board, {
      savedIdeas: [{
        id: "old-spark", kind: "invention", origin: "sparks", techId: "drones",
        name: "Canal mapper", howText: "Photograph the sluice after the rain.", artId: "old-art",
      }],
    });
    h.ws.openWorkbench({ step: "ideate", flow: "quick" });
    assert.match(h.root.innerHTML, /Canal mapper/);
    assert.equal(Object.keys(h.board.pathways).length, 0);
  });

  it("writes an unbound board idea, assesses it locally, and awards relief only after commitment", async () => {
    const bills = [];
    const awards = [];
    const h = harness({
      api: {
        reconcileStackFromBoard: (techs) => { bills.push([...techs]); return { ok: true }; },
        grantPathwayEase: (score) => awards.push(score),
        coInvent: async (mode, _message, context) => {
          h.calls.push(mode);
          return localCoInvent({ mode, context });
        },
      },
    });
    h.ws.seedFromMission({ place: "Paddy Step Wells", pressure: { "Clean Water": 3 }, spotlight: { techId: "battery" } });
    h.ws.setBoardFlow("problem-first");
    h.ws.setPathwayIdeaDraft("Drones fly a supervised aerial mapping route to identify irrigation leaks and mark repairs for the well crew.");
    h.click("write-pathway");

    const [pathwayId] = Object.keys(h.board.pathways);
    const ingredient = () => h.board.pathways[pathwayId].ingredients[0];
    assert.equal(ingredient().techStatus, "unbound");
    assert.deepEqual(bills, []);
    await Promise.resolve();
    assert.equal(ingredient().techId, null);
    assert.equal(ingredient().proposedTechId, "drones");
    assert.equal(ingredient().timingLevel, "green");
    assert.ok(ingredient().linkedMilestoneYear <= h.year);

    const [crisisId] = Object.keys(h.board.crises);
    await h.ws.plug(pathwayId, crisisId);
    assert.deepEqual(h.calls, ["assess-feasibility"]);
    assert.equal(h.board.crises[crisisId].delta, 0);
    assert.deepEqual(awards, []);
    assert.match(h.root.innerHTML, /Commit the pathway’s required technology/);
    assert.equal(h.ws.commitProposedTech(pathwayId, ingredient().id), true);
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(bills, [["drones"]]);
    assert.deepEqual(h.calls, ["assess-feasibility", "score-pathway"]);
    assert.ok(h.board.crises[crisisId].delta < 0);
    assert.equal(awards.length, 1);
  });

  it("reassesses at the linked forecast year and preserves the forecast on the idea", async () => {
    const milestone = resolveTechTrack("drones").milestones.find((m) => m.year > 2026);
    const calls = [];
    let reassessmentCandidates;
    const h = harness({
      api: {
        coInvent: async (mode, _message, context) => {
          if (mode !== "assess-feasibility") return {};
          calls.push([context.year, context.selectedTechIds]);
          if (context.year >= milestone.year) {
            reassessmentCandidates = context.backcastCandidates;
          }
          return context.year < milestone.year
            ? { timing: { level: "red", reason: "This payload requires a later heavy cargo drone." },
                backcast: { techId: "drones", milestoneId: milestone.id } }
            : { timing: { level: "green", reason: "Cargo drones can now lift the payload." } };
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    h.ws.setBoardFlow("problem-first");
    h.ws.setPathwayIdeaDraft("Drones lift full water tanks to cut deliveries off the flooded roads.");
    h.click("write-pathway");
    const [pathwayId] = Object.keys(h.board.pathways);
    const ingredient = () => h.board.pathways[pathwayId].ingredients[0];
    await Promise.resolve();
    assert.equal(ingredient().timingLevel, "red");
    assert.equal(ingredient().linkedMilestoneId, milestone.id);
    assert.equal(h.ws.commitProposedTech(pathwayId, ingredient().id), true);

    h.year = milestone.year;
    await h.ws.refreshAfterYearChange();
    assert.deepEqual(calls, [[2026, []], [milestone.year, ["drones"]]]);
    assert.equal(reassessmentCandidates.tracks[0].milestones[0].id, milestone.id);
    assert.equal(ingredient().timingLevel, "green");
    assert.equal(ingredient().linkedMilestoneId, milestone.id);
    assert.equal(ingredient().needsTimingAssess, false);
  });

  it("replaces an inferred forecast when a committed pathway's mechanism is rewritten", async () => {
    const track = resolveTechTrack("drones");
    const future = track.milestones.find((m) => m.year > 2026);
    const reached = track.milestones.find((m) => m.year <= 2026 && m.useCases.length);
    const h = harness({
      api: {
        coInvent: async (mode, _message, context) => {
          if (mode !== "assess-feasibility") return {};
          assert.ok(context.backcastCandidates);
          const isCargo = context.inventionHow.includes("tanks");
          return {
            timing: { level: isCargo ? "red" : "green", reason: "Checked the proposed mechanism." },
            backcast: { techId: "drones", milestoneId: (isCargo ? future : reached).id },
          };
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    h.ws.setBoardFlow("problem-first");
    h.ws.setPathwayIdeaDraft("Drones lift full water tanks to cut deliveries off the flooded roads.");
    h.click("write-pathway");
    const [pathwayId] = Object.keys(h.board.pathways);
    const ingredient = () => h.board.pathways[pathwayId].ingredients[0];
    await Promise.resolve();
    const oldUseCaseId = ingredient().backcastUseCaseId;
    assert.ok(oldUseCaseId);
    assert.equal(h.ws.commitProposedTech(pathwayId, ingredient().id), true);
    h.root.querySelector = (selector) => selector.includes("pathway-how-input")
      ? { value: "Drones map flood damage so the crew knows where to start repairs." }
      : null;
    h.click("save-pathway-how", { "data-pathway-id": pathwayId });
    await Promise.resolve();
    assert.equal(ingredient().linkedMilestoneId, reached.id);
    assert.deepEqual(ingredient().useCaseIds, [ingredient().backcastUseCaseId]);
    assert.ok(!ingredient().useCaseIds.includes(oldUseCaseId));
    assert.equal(ingredient().timingLevel, "green");
  });

  it("uses the chosen crisis for briefs and preserves unbound SIT and SCAMPER seeds", async () => {
    const requests = [];
    const h = harness({
      api: {
        coInvent: async (mode, _message, context) => {
          requests.push(context);
          return localCoInvent({ mode, context });
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3, "Farm Yield": 3 }, spotlight: { techId: "drones" } });
    h.ws.setBoardFlow("problem-first");
    const second = Object.values(h.board.crises)[1];
    h.ws.openWorkbenchForCrisis(second.id);
    await h.ws.dealHmwOptionsAi();
    assert.equal(requests.at(-1).scarcity, second.name);
    assert.ok(h.ws.getWorkbenchState().hmwBrief.includes(second.name));

    h.ws.setWorkbenchMethod("seed");
    const seed = h.ws.addPlayerWorkbenchIdea({ title: "Repair ledger", howText: "Teams keep a signed repair ledger at each neighborhood well." });
    for (const method of ["sit", "scamper"]) {
      assert.equal(h.ws.remixInWorkbench("draft", seed.id, method), true);
      assert.equal(h.ws.getWorkbenchState().remixSeed.techId, null);
      const written = h.ws.addPlayerWorkbenchIdea({ howText: "Teams move the verification step ahead of each repair handoff." });
      assert.equal(written.techStatus, "unbound");
      const generated = await h.ws.dealWorkbenchAiIdeas();
      const lensReqs = requests.filter((context) => Array.isArray(context.techIds));
      assert.deepEqual(lensReqs.at(-1).techIds, []);
      assert.ok(generated.length);
      assert.ok(generated.every((draft) => draft.techId === null && draft.techStatus === "unbound"));
    }
  });

  it("keeps individual ideas single-emTech and pairs emTechs strictly at the Pathway level", async () => {
    let useLocal = true;
    const requests = [];
    const h = harness({
      api: {
        coInvent: async (mode, _message, context) => {
          requests.push(context);
          if (mode === "workbench-lens" && !useLocal) {
            return { ideas: [{ title: "Solar micro-array", howText: "Roof solar panels power local clinic chargers.", techId: "solar" }] };
          }
          return localCoInvent({ mode, context });
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, spotlight: { techId: "battery" } });
    h.ws.setBoardFlow("problem-first");
    h.ws.pickIdeateTech("drones", { addToBoard: true });
    h.ws.setWorkbenchMethod("seed");
    const droneLocal = await h.ws.dealWorkbenchAiIdeas();
    assert.ok(droneLocal.some((draft) => draft.techId === "drones"));
    assert.ok(droneLocal.every((draft) => draft.secondaryTechId === null));

    // Selecting a second tech switches single-select focus rather than pairing on one idea
    h.ws.pickIdeateTech("solar", { addToBoard: true });
    useLocal = false;
    const [solarIdea] = await h.ws.dealWorkbenchAiIdeas();
    assert.equal(solarIdea.techId, "solar");
    assert.equal(solarIdea.secondaryTechId, null);

    // Combine the two single-emTech ideas into one Pathway for Pathway-level pairing
    assert.equal(h.ws.startPathwayFromIdea(droneLocal[0].id), true);
    const [pathwayId] = Object.keys(h.board.pathways);
    assert.equal(h.ws.addIdeaToPathway(solarIdea.id, pathwayId), true);
    const pathway = h.board.pathways[pathwayId];
    assert.deepEqual(pathway.ingredients.map((ing) => ing.techId), ["drones", "solar"]);
    await flush();
    const wholeCalls = requests.filter((context) => context.pathway?.ingredients);
    assert.equal(wholeCalls.length, 1);
    assert.deepEqual(wholeCalls[0].selectedTechIds, ["drones", "solar"]);

    h.ws.setBoardFlow("tech-first");
    h.ws.pickIdeateTech("battery");
    const written = h.ws.addPlayerWorkbenchIdea({ howText: "The well crew meters extra power during each maintenance shift." });
    assert.equal(written.techId, "battery");
    assert.equal(written.secondaryTechId, null);
    await h.ws.dealWorkbenchAiIdeas();
    const lensReqs = requests.filter((context) => Array.isArray(context.techIds));
    assert.deepEqual(lensReqs.at(-1).techIds, ["battery"]);
    assert.equal(lensReqs.at(-1).convergenceTechIds, undefined);
  });

  it("backcasts to a hosted milestone off-stack and plots its threshold only on its own curve", async (t) => {
    const base = {
      techId: "drones",
      hasCurve: true,
      unit: "kg",
      compounding: { kind: "cagr", annualRate: 0.1 },
      anchor: { date: "2026", value: 10 },
      domain: { start: 2024, end: 2035 },
    };
    const cargo = {
      ...base,
      id: "drone-cargo",
      name: "Pallet airlift payload",
      milestones: [{ id: "pallet", label: "Pallet airlift", year: 2031, value: 90, status: "predicted" }],
    };
    const endurance = { ...base, id: "drone-endurance", name: "Drone endurance", unit: "hours", milestones: [] };
    const originalChart = globalThis.Chart;
    let config;
    globalThis.Chart = class {
      constructor(_canvas, chartConfig) { config = chartConfig; }
    };
    t.after(() => { globalThis.Chart = originalChart; });
    let candidates;
    const h = harness({
      api: {
        getTrends: (techId) => techId === "drones" ? [cargo, endurance] : [],
        coInvent: async (_mode, _message, context) => {
          candidates = context.backcastCandidates;
          return { timing: { level: "red", reason: "Pallet airlift requires a heavier payload." } };
        },
      },
    });
    h.root.querySelectorAll = (selector) =>
      selector === "canvas[data-trend-tech]" && h.root.innerHTML.includes('data-trend-tech="drones"')
        ? [{ getAttribute: () => "drones" }]
        : [];
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, spotlight: { techId: "battery" } });
    h.ws.setBoardFlow("problem-first");
    h.ws.setPathwayIdeaDraft("Drones provide pallet airlift to carry sealed water tanks across the ravine.");
    h.click("write-pathway");
    await Promise.resolve();
    const [pathway] = Object.values(h.board.pathways);
    const [ingredient] = pathway.ingredients;
    const hosted = candidates.tracks.find((track) => track.techId === "drones").milestones.find((m) => m.label === "Pallet airlift");
    assert.ok(hosted);
    assert.equal(ingredient.linkedMilestoneId, hosted.id);
    h.ws.focusTech("drones");
    assert.equal(config.options.plugins.annotation.annotations.neededLine.yMin, 90);
    const select = {
      closest: (selector) => selector === "select[data-action='select-trend']" ? select : null,
      getAttribute: () => "drones",
      value: endurance.id,
    };
    h.listeners.change({ target: select });
    assert.equal(config.options.plugins.annotation.annotations.neededLine, undefined);
  });

  it("deals milestones and fuses with no model call, and scores only after a wire", async () => {
    const h = harness();
    h.ws.seedFromMission({ place: "Paddy Step Wells", pressure: { "Clean Water": 3 }, spotlight: { techId: "drones" } });
    assert.equal(h.board.schema, "future-forge.pathway-board/v2");
    assert.ok(h.board.crises && Object.keys(h.board.crises).length >= 1);
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    assert.equal(h.ws.dealMilestone("drones", reached.id), true);
    assert.equal(h.calls.length, 0);
    h.ws.focusTech("drones");
    await h.ws.askForIdeas();
    assert.deepEqual(h.calls, ["idea-sparks"]);
    assert.equal(h.ws.placeSpark("spark-1"), true);
    h.ws.focusTech("battery");
    const battery = resolveTechTrack("battery");
    const batteryReached = battery.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("battery", batteryReached.id);
    await h.ws.askForIdeas();
    const ids = Object.keys(h.board.pathways);
    assert.equal(h.ws.placeSpark("spark-1"), true);
    const made = Object.keys(h.board.pathways);
    const source = made.find((id) => !ids.includes(id));
    const target = ids[0];
    assert.equal(h.ws.fuse(target, source), true);
    assert.equal(Object.keys(h.board.pathways).length, 1);
    assert.ok((h.board.pathways[target].ingredients || []).length >= 2);
    assert.equal(Object.values(h.board.pathwayImpacts || {}).length, 0);
    assert.equal(h.calls.includes("score-pathway"), false);
    await flush();
    const crisisId = Object.keys(h.board.crises)[0];
    await h.ws.plug(target, crisisId);
    assert.equal(h.calls.includes("score-pathway"), true);
    assert.match(h.root.innerHTML, /ontology-lane-tech/);
    assert.match(h.root.innerHTML, /Sluice calendar/);
  });

  it("keeps a forecast predicted and skips the model until the year arrives", async () => {
    const h = harness({ timing: { level: "green", pct: 80, reason: "The forecast is due." } });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const drones = resolveTechTrack("drones");
    const predicted = drones.milestones.find((m) => m.status === "predicted" && m.year > 2026);
    h.ws.focusTech("drones");
    h.ws.dealMilestone("drones", predicted.id);
    const placed = Object.values(h.board.useCases);
    assert.ok(placed.length >= 1);
    assert.ok(placed.every((uc) => uc.milestoneStatus === "predicted"));
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    const pathwayId = Object.keys(h.board.pathways)[0];
    const crisisId = Object.keys(h.board.crises)[0];
    h.calls.length = 0;
    // Early (red) pathway is blocked from plugging into crises until the forecast year arrives.
    assert.equal(await h.ws.plug(pathwayId, crisisId), false);
    assert.equal(h.calls.includes("score-pathway"), false);
    assert.ok(
      Object.values(h.board.useCases)
        .filter((uc) => uc.milestoneId === predicted.id)
        .every((uc) => uc.milestoneStatus === "predicted")
    );
    h.year = predicted.year;
    await h.ws.refreshAfterYearChange();
    assert.ok(
      Object.values(h.board.useCases)
        .filter((uc) => uc.milestoneId === predicted.id)
        .every((uc) => uc.milestoneStatus === "predicted")
    );
    assert.equal(await h.ws.plug(pathwayId, crisisId), true);
    assert.match(h.root.innerHTML, /data-wire-state="solid"/);
    assert.equal(h.calls.includes("score-pathway"), true);
  });

  it("renders a forecast wire as dashed and early", () => {
    const html = renderOntologyBoard({
      year: 2026,
      tracks: [],
      useCases: [],
      pathways: [{ id: "pw-1", title: "Mapper", ingredients: [], convergences: [], howText: "Fly." }],
      crises: [{ id: "crisis-local", name: "Clean Water", role: "local", lamp: "red" }],
      wires: [{ id: "w1", pathwayId: "pw-1", crisisId: "crisis-local", state: "early", reason: "Too early (~2030)", lamp: "red" }],
      rules: [],
    });
    assert.match(html, /data-wire-state="early"/);
    assert.match(html, /Too early \(~2030\)/);
    assert.match(html, /QUEST YEAR:\s*<\/span>2026/);
    assert.match(html, /data-action="tool-share"/);
    assert.match(html, /Share puzzle/);
  });

  it("deduplicates score-pathway across multiple wires and slides QUEST YEAR divider across forecast years", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3, "Farm Yield": 3 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    const predicted = drones.milestones.find((m) => m.status === "predicted" && m.year > 2026);
    h.ws.dealMilestone("drones", reached.id);
    h.ws.openTechDetail("drones");
    assert.match(h.root.innerHTML, /QUEST YEAR: 2026/);
    h.ws.closeTechModal();

    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();
    const pwId = Object.keys(h.board.pathways)[0];
    const crisisIds = Object.keys(h.board.crises);
    assert.ok(crisisIds.length >= 2);
    h.calls.length = 0;

    await h.ws.plug(pwId, crisisIds[0]);
    assert.deepEqual(h.calls, ["score-pathway"]);

    // Plugging the same pathway into a second crisis scores the new role once, then caches both
    h.calls.length = 0;
    await h.ws.plug(pwId, crisisIds[1]);
    assert.deepEqual(h.calls, ["score-pathway"]);

    // Subsequent sync does zero duplicate model calls
    h.calls.length = 0;
    await h.ws.syncPathwayScores();
    assert.deepEqual(h.calls, []);

    // Advancing year past predicted milestone moves QUEST YEAR divider while keeping Forecast badge on expand
    h.year = predicted.year + 1;
    await h.ws.refreshAfterYearChange();
    h.ws.openTechDetail("drones");
    assert.match(h.root.innerHTML, new RegExp(`QUEST YEAR: ${predicted.year + 1}`));
    const predUcId = predicted.useCases[0].id;
    h.click("expand-modal-usecase", { "data-tech-id": "drones", "data-milestone-id": predicted.id, "data-usecase-id": predUcId });
    assert.match(h.root.innerHTML, new RegExp(`Unlocked by <span>~${predicted.year} · `));
    assert.match(h.root.innerHTML, /◌ Forecast/);
  });

  it("renders working indicators for pathway scoring, Weave with AI, and Moloch challenger generation", () => {
    const html = renderOntologyBoard({
      year: 2026,
      tracks: [],
      useCases: [],
      pathways: [
        {
          id: "pw-1",
          title: "Mapper + Pack",
          ingredients: [
            { id: "i1", title: "Mapper", world: "atoms" },
            { id: "i2", title: "Pack", world: "atoms" },
          ],
          convergences: [],
          howText: "Fly.",
          scoring: true,
          polishing: true,
        },
      ],
      crises: [{ id: "crisis-local", name: "Empty Shelf", role: "local", lamp: "yellow" }],
      wires: [
        {
          id: "w1",
          pathwayId: "pw-1",
          crisisId: "crisis-local",
          state: "solid",
          pending: true,
          summoning: { angle: "moloch", wireId: "w1" },
          lamp: "yellow",
        },
      ],
      summoning: { angle: "moloch", wireId: "w1" },
      rules: [],
      workbench: {
        open: true,
        flow: "quick",
        step: "deliver",
        diamond: "solution",
        targetPathwayId: "pw-1",
      },
    });
    assert.match(html, /Scoring pathway against plugged crises/);
    assert.match(html, /Weaving ideas into one mechanism/);
    assert.match(html, /Moloch.*crafting a hard question/);
    assert.match(html, /Moloch.*sharpening a hard question/);
    assert.match(html, /ontology-spinner/);
  });

  it("removes deleted and cleared idea cards inside the Workbench ideate tray", async () => {
    const h = harness();
    h.ws.seedFromMission({ place: "Coldharrow", pressure: { "Empty Shelf": 3 }, spotlight: { techId: "drones" } });
    h.ws.chooseWorkbenchFlow("quick");
    const a = h.ws.addPlayerWorkbenchIdea({
      title: "Canal Sensor Loop",
      howText: "Low-cost acoustic floats check sluice flow every morning.",
      techId: "iot",
      world: "split",
    });
    const b = h.ws.addPlayerWorkbenchIdea({
      title: "Ridge Drone Survey",
      howText: "Fixed-wing drones map runoff channels after each storm.",
      techId: "drones",
      world: "atoms",
    });
    assert.ok(a && b);
    await flush();
    // Default filter shows active emTech (Drones); switching to All shows both IoT and Drones
    assert.match(h.root.innerHTML, new RegExp(`data-action="wb-delete-draft" data-draft-id="${b.id}"`));
    assert.doesNotMatch(h.root.innerHTML, new RegExp(`data-wb-draft-id="${a.id}"`));
    h.ws.setWorkbenchIdeasFilter("all");
    assert.match(h.root.innerHTML, new RegExp(`data-action="wb-delete-draft" data-draft-id="${a.id}"`));
    assert.match(h.root.innerHTML, /data-action="wb-clear-drafts"/);

    // Deleting one idea removes just that card.
    assert.equal(h.ws.deleteWorkbenchIdea(b.id), true);
    assert.doesNotMatch(h.root.innerHTML, new RegExp(`data-wb-draft-id="${b.id}"`));
    assert.match(h.root.innerHTML, new RegExp(`data-wb-draft-id="${a.id}"`));

    // Starting a Pathway moves the idea out; clearing removes all remaining ideas.
    const c = h.ws.addPlayerWorkbenchIdea({
      title: "Solar Pump Schedule",
      howText: "Operators shift pumping to noon solar surplus windows.",
      techId: null,
      world: "plain",
    });
    assert.equal(h.ws.startPathwayFromIdea(a.id), true);
    assert.doesNotMatch(h.root.innerHTML, new RegExp(`data-wb-draft-id="${a.id}"`));
    assert.match(h.root.innerHTML, new RegExp(`data-wb-draft-id="${c.id}"`));

    assert.equal(h.ws.clearWorkbenchIdeas(), true);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 0);
    assert.match(h.root.innerHTML, /All ideas moved into your Pathway below/);
  });

  it("traces exact upstream and downstream chains across all 4 lanes and dims unrelated items", () => {
    const baseView = {
      year: 2026,
      tracks: [
        {
          techId: "drones",
          name: "Drones",
          world: "atoms",
          milestones: [
            { id: "ms-d1", year: 2026, status: "reached", label: "Autonomous scout", dealt: true, useCases: [] },
            { id: "ms-d2", year: 2029, status: "predicted", label: "Heavy cargo", dealt: true, useCases: [] },
          ],
        },
        {
          techId: "battery",
          name: "Battery",
          world: "atoms",
          milestones: [
            { id: "ms-b1", year: 2026, status: "reached", label: "Cheap LFP pack", dealt: true, useCases: [] },
          ],
        },
      ],
      useCases: [
        { id: "uc-d1", techId: "drones", milestoneId: "ms-d1", milestoneYear: 2026, milestoneStatus: "reached", title: "Canal scan", world: "atoms" },
        { id: "uc-d2", techId: "drones", milestoneId: "ms-d1", milestoneYear: 2026, milestoneStatus: "reached", title: "Roof check", world: "atoms" },
        { id: "uc-b1", techId: "battery", milestoneId: "ms-b1", milestoneYear: 2026, milestoneStatus: "reached", title: "Microgrid pack", world: "atoms" },
      ],
      pathways: [
        {
          id: "pw-1",
          title: "Canal Mapper",
          ingredients: [{ id: "i1", techId: "drones", title: "Canal Mapper", world: "atoms", useCaseIds: ["uc-d1"] }],
          convergences: [],
          howText: "Scan canals.",
        },
        {
          id: "pw-2",
          title: "Village Pack",
          ingredients: [{ id: "i2", techId: "battery", title: "Village Pack", world: "atoms", useCaseIds: ["uc-b1"] }],
          convergences: [],
          howText: "Store solar.",
        },
      ],
      crises: [
        { id: "cr-1", name: "Clean Water", role: "local", lamp: "green" },
        { id: "cr-2", name: "Power Outages", role: "global", lamp: "yellow" },
      ],
      wires: [
        { id: "w-1", pathwayId: "pw-1", crisisId: "cr-1", pathwayTitle: "Canal Mapper", state: "solid", lamp: "green", challengers: [] },
        { id: "w-2", pathwayId: "pw-2", crisisId: "cr-2", pathwayTitle: "Village Pack", state: "solid", lamp: "yellow", challengers: [] },
      ],
      rules: [],
    };

    // Selecting Pathway pw-1 isolates ONLY ms-d1 -> uc-d1 -> pw-1 -> w-1 -> cr-1 (not sibling uc-d2 or battery branch).
    const pwHl = resolveChainHighlight({ ...baseView, trace: { type: "pathway", id: "pw-1" } });
    assert.deepEqual([...pwHl.techIds], ["drones"]);
    assert.deepEqual([...pwHl.milestoneIds], ["ms-d1"]);
    assert.deepEqual([...pwHl.useCaseIds], ["uc-d1"]);
    assert.deepEqual([...pwHl.pathwayIds], ["pw-1"]);
    assert.deepEqual([...pwHl.wireIds], ["w-1"]);
    assert.deepEqual([...pwHl.crisisIds], ["cr-1"]);
    assert.equal(pwHl.tier1Edges.has("ms-d1->uc-d1"), true);
    assert.equal(pwHl.tier1Edges.has("ms-d1->uc-d2"), false);
    assert.equal(pwHl.tier2Edges.has("uc-d1->pw-1"), true);
    assert.equal(pwHl.tier2Edges.has("uc-b1->pw-2"), false);

    // Selecting Crisis cr-2 traces all the way back to battery -> ms-b1 -> uc-b1 -> pw-2 -> w-2 -> cr-2.
    const crHl = resolveChainHighlight({ ...baseView, trace: { type: "crisis", id: "cr-2" } });
    assert.deepEqual([...crHl.techIds], ["battery"]);
    assert.deepEqual([...crHl.milestoneIds], ["ms-b1"]);
    assert.deepEqual([...crHl.useCaseIds], ["uc-b1"]);
    assert.deepEqual([...crHl.pathwayIds], ["pw-2"]);
    assert.deepEqual([...crHl.wireIds], ["w-2"]);
    assert.deepEqual([...crHl.crisisIds], ["cr-2"]);

    // Selecting Use Case uc-d1 traces upstream to ms-d1 and downstream to pw-1 -> cr-1.
    const ucHl = resolveChainHighlight({ ...baseView, trace: { type: "usecase", id: "uc-d1" } });
    assert.deepEqual([...ucHl.milestoneIds], ["ms-d1"]);
    assert.deepEqual([...ucHl.pathwayIds], ["pw-1"]);
    assert.deepEqual([...ucHl.crisisIds], ["cr-1"]);

    // Rendered HTML marks active vs dimmed cards, puts active wire in foreground SVG, and renders trace bar.
    const html = renderOntologyBoard({ ...baseView, trace: { type: "pathway", id: "pw-1" } });
    assert.match(html, /ontology-lanes-stage has-chain-highlight/);
    assert.match(html, /ontology-pathway[^"]*is-chain-selected[^"]*" data-pathway-id="pw-1"/);
    assert.match(html, /ontology-pathway[^"]*is-chain-dim[^"]*" data-pathway-id="pw-2"/);
    assert.match(html, /ontology-crisis[^"]*is-chain-linked[^"]*" data-crisis-id="cr-1"/);
    assert.match(html, /ontology-crisis[^"]*is-chain-dim[^"]*" data-crisis-id="cr-2"/);
    assert.match(html, /svg class="ontology-wires is-active-layer"[^>]*>[^<]*<path[^>]*is-highlighted[^>]*data-wire-id="w-1"/);
    assert.match(html, /ontology-trace-bar/);
    assert.match(html, /data-action="clear-trace"/);
    assert.match(html, /trace-tech/);
    assert.match(html, /trace-pw/);
    assert.match(html, /trace-crisis/);

    // Plain-English causal chain sentence covers full chains, forecasts, capabilities, and unplugged crises.
    const fullSentence = formatChainSentence(pwHl, baseView);
    assert.equal(
      fullSentence.text,
      "Drones reached Autonomous scout (2026), enabling Canal scan. We build Canal Mapper to address Clean Water."
    );

    const forecastView = { ...baseView, trace: { type: "milestone", id: "ms-d2" } };
    const forecastSentence = formatChainSentence(resolveChainHighlight(forecastView), forecastView);
    assert.match(forecastSentence.text, /^Drones are forecast to reach Heavy cargo \(~2029\)/);

    const capView = {
      year: 2026,
      tracks: [
        { techId: "solar", name: "Solar Power", capability: "Cheap daytime electricity from sunlight.", milestones: [] },
        { techId: "alt-proteins", name: "Alternative Proteins", capability: "Make protein in any season without farmland.", milestones: [] },
      ],
      useCases: [
        {
          id: "uc-custom",
          techId: "alt-proteins",
          milestoneId: null,
          milestoneYear: 2026,
          milestoneStatus: "reached",
          origin: "custom",
          title: "make something edible from thin air with artificial photosynthesis",
          blurb: "make something edible from thin air with artificial photosynthesis",
          world: "atoms",
        },
      ],
      pathways: [
        {
          id: "pw-custom",
          title: "artificial photosynthesis",
          ingredients: [{ id: "ic-1", techId: "alt-proteins", title: "artificial photosynthesis", world: "atoms", useCaseIds: ["uc-custom"] }],
          convergences: [],
          howText: "Artificial photosynthesis.",
        },
      ],
      crises: [
        { id: "cr-empty", name: "Power Outages", role: "local", lamp: "yellow" },
        { id: "cr-shelf", name: "Empty Shelf", role: "local", lamp: "yellow" },
      ],
      wires: [
        { id: "w-custom", pathwayId: "pw-custom", crisisId: "cr-shelf", pathwayTitle: "artificial photosynthesis", state: "solid", lamp: "yellow", challengers: [] },
      ],
      rules: [],
    };
    const techSentence = formatChainSentence(
      resolveChainHighlight({ ...capView, trace: { type: "tech", id: "solar" } }),
      capView
    );
    assert.equal(
      techSentence.text,
      "Solar Power — tap a milestone (or + Custom) to add use cases."
    );
    const customHl = resolveChainHighlight({ ...capView, trace: { type: "pathway", id: "pw-custom" } });
    assert.equal(customHl.tier1Edges.has("tech:alt-proteins->uc-custom"), true);
    const customSentence = formatChainSentence(customHl, capView);
    assert.equal(
      customSentence.text,
      "Alternative Proteins enable make something edible from thin air with artificial photosynthesis. We build artificial photosynthesis to address Empty Shelf."
    );
    const customHtml = renderOntologyBoard({ ...capView, trace: { type: "pathway", id: "pw-custom" } });
    assert.match(customHtml, /data-port-tech="alt-proteins"/);
    assert.match(customHtml, /data-from-tech="alt-proteins"/);
    const emptyCrisisSentence = formatChainSentence(
      resolveChainHighlight({ ...capView, trace: { type: "crisis", id: "cr-empty" } }),
      capView
    );
    assert.match(emptyCrisisSentence.text, /^Power Outages has no pathways plugged in yet/);
  });

  it("restoreFromBoard clears stale UI state, keeps use cases/wires, and re-fetches stripped artId", async () => {
    const fetched = [];
    let board = null;
    let year = 2026;
    const root = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} };
    const ws = createPathwayWorkshop({
      $: () => root,
      getBoard: () => board,
      setBoard: (b) => { board = b; },
      getYear: () => year,
      getMission: () => ({ place: "Steamholt", pressure: { "Truck Feedstock": 3 } }),
      getPlace: () => "Steamholt",
      getRules: () => [],
      fetchIdeaImage: async (opts) => {
        fetched.push(opts);
        return "https://example.test/cached-art.jpg";
      },
    });
    ws.seedFromMission({ place: "Steamholt", pressure: { "Truck Feedstock": 3 }, spotlight: { techId: "drones" } });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    ws.dealMilestone("drones", reached.id);
    await ws.askForIdeas();
    ws.placeSpark("spark-1");
    const pwId = Object.keys(board.pathways)[0];
    const crisisId = Object.keys(board.crises)[0];
    await ws.plug(pwId, crisisId);

    // Simulate wire round-trip stripping inline artUrl while keeping artId + use cases + wires.
    const saved = structuredClone(board);
    saved.pathways[pwId].ingredients[0].artUrl = null;
    saved.pathways[pwId].ingredients[0].artId = "cached-art-1";
    fetched.length = 0;

    board = saved;
    ws.restoreFromBoard(saved, { focusedTechId: "drones" });
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(Object.keys(board.useCases).length >= 1, true);
    assert.equal(Object.keys(board.wires).length, 1);
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].artId, "cached-art-1");
    assert.equal(board.pathways[pwId].ingredients[0].artUrl, "https://example.test/cached-art.jpg");
    assert.doesNotMatch(root.innerHTML, /use case linked into your next invention/);
  });

  it("showCollection lifts dialog out of hidden containers, recovers from fetch errors, and adopts picked cards", async () => {
    const prevDoc = globalThis.document;
    const makeEl = (tag) => {
      const listeners = {};
      return {
        tagName: tag,
        hidden: false,
        open: false,
        dataset: {},
        children: [],
        textContent: "",
        classList: { toggle() {} },
        parentElement: null,
        appendChild(c) {
          c.parentElement = this;
          this.children.push(c);
          return c;
        },
        replaceChildren() {
          this.children = [];
        },
        addEventListener(ev, fn) {
          (listeners[ev] ||= []).push(fn);
        },
        click() {
          for (const fn of listeners.click || []) fn({ target: this });
        },
        showModal() {
          this.open = true;
        },
        close() {
          this.open = false;
        },
      };
    };
    const body = makeEl("body");
    const hiddenParent = makeEl("div");
    const dlg = makeEl("dialog");
    hiddenParent.appendChild(dlg);
    const list = makeEl("div");
    const filters = makeEl("div");
    const empty = makeEl("p");
    globalThis.document = {
      body,
      addEventListener: () => {},
      createElement: (tag) => makeEl(tag),
      querySelector: (sel) => {
        if (sel === "#collector-cards") return dlg;
        if (sel === "#collector-cards-list") return list;
        if (sel === "#collector-cards-filters") return filters;
        if (sel === "#collector-cards-empty") return empty;
        return null;
      },
    };
    try {
      let board = null;
      let calls = 0;
      const toasts = [];
      const root = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} };
      const ws = createPathwayWorkshop({
        $: () => root,
        getBoard: () => board,
        setBoard: (b) => { board = b; },
        getYear: () => 2026,
        getMission: () => ({ place: "Saltpier", pressure: { Spoilage: 3 } }),
        getPlace: () => "Saltpier",
        getRules: () => [],
        isSignedIn: () => true,
        flashToast: (msg) => toasts.push(msg),
        listCollectorCards: async () => {
          calls += 1;
          if (calls === 1) throw new Error("network_blip");
          return [
            {
              id: "card-real-1",
              techId: "solar",
              techName: "Solar Power",
              title: "Nighttime radiative cooling film",
              description: "Passive roof film cools produce stalls without grid power.",
            },
          ];
        },
      });
      ws.seedFromMission({ place: "Saltpier", pressure: { Spoilage: 3 } });

      // First open fails -> dialog still moved to body, shows error message, does not poison cache.
      await ws.showCollection();
      assert.equal(dlg.parentElement, body);
      assert.equal(dlg.open, true);
      assert.equal(empty.hidden, false);
      assert.match(empty.textContent, /Could not load/);
      dlg.close();

      // Second open retries -> renders card button, picking it closes dialog & deals Lane 1+2.
      await ws.showCollection();
      assert.equal(calls, 2);
      assert.equal(list.children.length, 1);
      list.children[0].click();
      assert.equal(dlg.open, false);
      assert.ok(board.techTracks.solar);
      assert.ok(Object.values(board.useCases).some((uc) => uc.origin === "collector"));
      assert.ok(toasts.some((t) => /Nighttime radiative cooling film/.test(t)));
    } finally {
      globalThis.document = prevDoc;
    }
  });

  it("worldBadge renders crisp inline SVGs for Bits, Atoms, Bridge, and Non-emTech without dot/heart emoji", () => {
    const bits = worldBadge("bits");
    const atoms = worldBadge("atoms");
    const bridge = worldBadge("split");
    const human = worldBadge("plain");
    for (const html of [bits, atoms, bridge, human]) {
      assert.doesNotMatch(html, /[🔵🩷⚪]/);
      assert.match(html, /<svg /);
      assert.match(html, /title="/);
    }
    assert.match(bits, /ontology-world-svg is-bits/);
    assert.match(bits, />Bits<\/span>/);
    assert.match(atoms, /ontology-world-svg is-atoms/);
    assert.match(atoms, />Atoms<\/span>/);
    assert.match(bridge, /ontology-world-bridge-pair/);
    assert.match(bridge, /ontology-world-svg is-bits/);
    assert.match(bridge, /ontology-world-link-svg/);
    assert.match(bridge, /ontology-world-svg is-atoms/);
    assert.match(bridge, />Bridge<\/span>/);
    assert.match(human, /ontology-world-svg is-plain/);
    assert.match(human, />Non-emTech<\/span>/);
  });

  it("pruneUnused clears unconnected techs, use cases, unplugged pathways, and sparks", async () => {
    const h = harness();
    h.ws.seedFromMission({ place: "Paddy Step Wells", pressure: { "Clean Water": 3 }, spotlight: { techId: "drones" } });
    const drones = resolveTechTrack("drones");
    const solar = resolveTechTrack("solar");
    const dronesMs = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    const solarMs = solar.milestones.find((m) => m.status === "reached" && m.year <= 2026);

    h.ws.dealMilestone("drones", dronesMs.id);
    h.ws.focusTech("solar");
    h.ws.dealMilestone("solar", solarMs.id);

    // Ask for ideas on solar (creates 3 unplaced sparks), place spark-1 and plug it into crisis,
    // place spark-2 as an unplugged pathway, and leave spark-3 unplaced.
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();
    const wiredPwId = Object.keys(h.board.pathways)[0];
    const crisisId = Object.keys(h.board.crises)[0];
    await h.ws.plug(wiredPwId, crisisId);
    h.ws.placeSpark("spark-2");
    assert.equal(Object.keys(h.board.pathways).length, 2);
    assert.match(h.root.innerHTML, /data-action="prune-unused"/);
    assert.match(h.root.innerHTML, /Clear unused/);

    // Prune everything unconnected.
    assert.equal(h.ws.pruneUnused(), true);
    assert.deepEqual(Object.keys(h.board.pathways), [wiredPwId]);
    assert.deepEqual(Object.keys(h.board.techTracks), ["solar"]);
    assert.equal(h.ws.hasSparkBatch("solar"), false);
    assert.doesNotMatch(h.root.innerHTML, /data-action="prune-unused"/);
    assert.doesNotMatch(h.root.innerHTML, /Undo clear/);
  });

  it("pruneUnused keeps sparks and the board when the clear is rejected", async () => {
    let rejectClear = false;
    const h = harness({
      api: {
        reconcileStackFromBoard: () =>
          rejectClear ? { ok: false, techId: "solar", error: "short" } : { ok: true },
      },
    });
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const solar = resolveTechTrack("solar");
    const dronesMs = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    const solarMs = solar.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", dronesMs.id);
    h.ws.focusTech("solar");
    h.ws.dealMilestone("solar", solarMs.id);
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();
    const wiredPwId = Object.keys(h.board.pathways)[0];
    await h.ws.plug(wiredPwId, Object.keys(h.board.crises)[0]);
    h.ws.placeSpark("spark-2");
    assert.equal(Object.keys(h.board.pathways).length, 2);
    rejectClear = true;
    assert.equal(h.ws.pruneUnused(), false);
    assert.equal(Object.keys(h.board.pathways).length, 2);
    assert.ok(h.board.techTracks.drones);
    assert.equal(h.ws.hasSparkBatch("solar"), true);
  });

  it("does not pay or drop edits made while score-pathway is in flight", async () => {
    let release = null;
    const ease = [];
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "idea-sparks") {
            return {
              ideas: [{
                id: "spark-1",
                title: "Runoff Mapper",
                howText: "A pilot maps every sluice from the air and marks the one dumping silt into the well this week.",
              }],
            };
          }
          if (mode !== "score-pathway") return {};
          return new Promise((resolve) => {
            release = () =>
              resolve({
                crisisDelta: { local: -1 },
                crisisReasons: { local: "Less silt reaches the well." },
              });
          });
        },
        grantPathwayEase: (opts) => ease.push(opts),
        getMission: () => ({
          place: "Paddy Step Wells",
          pressure: { "Clean Water": 4 },
          winMax: { "Clean Water": 1 },
          spotlight: { techId: "drones" },
        }),
      },
    });
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 4 },
      winMax: { "Clean Water": 1 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const solar = resolveTechTrack("solar");
    const dronesMs = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", dronesMs.id);
    h.ws.focusTech("drones");
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();
    const pathwayId = Object.keys(h.board.pathways)[0];
    const crisisId = Object.keys(h.board.crises)[0];

    const pending = h.ws.plug(pathwayId, crisisId);
    assert.equal(typeof release, "function");
    const solarMs = solar.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.focusTech("solar");
    assert.equal(h.ws.dealMilestone("solar", solarMs.id), true);
    assert.ok(h.board.techTracks.solar);
    release();
    assert.equal(await pending, true);
    assert.ok(h.board.techTracks.solar);
    assert.ok(h.board.wires && Object.keys(h.board.wires).length === 1);
    assert.equal(ease.length, 1);
    assert.ok(Number(ease[0].crisisDelta?.local) < 0);
  });

  it("does not pay pathway ease for a wire removed while score-pathway is in flight", async () => {
    let release = null;
    const ease = [];
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "idea-sparks") {
            return {
              ideas: [{
                id: "spark-1",
                title: "Runoff Mapper",
                howText: "A pilot maps every sluice from the air and marks the one dumping silt into the well this week.",
              }],
            };
          }
          if (mode !== "score-pathway") return {};
          return new Promise((resolve) => {
            release = () =>
              resolve({
                crisisDelta: { local: -1 },
                crisisReasons: { local: "Less silt reaches the well." },
              });
          });
        },
        grantPathwayEase: (opts) => ease.push(opts),
      },
    });
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 4 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const dronesMs = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", dronesMs.id);
    h.ws.focusTech("drones");
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();
    const pathwayId = Object.keys(h.board.pathways)[0];
    const pending = h.ws.plug(pathwayId, Object.keys(h.board.crises)[0]);
    assert.equal(typeof release, "function");
    const wireId = Object.keys(h.board.wires)[0];
    assert.equal(await h.ws.unplug(wireId), true);
    release();
    await pending;
    assert.equal(ease.length, 0);
    assert.equal(Object.keys(h.board.wires).length, 0);
  });

  it("supports the Design Thinking Double-Diamond Workbench: Discover -> Define HMW brief, Develop Ideas (no redundant Convergence tab), modular Pathway assembly, and non-destructive Break Apart", async () => {
    const bills = [];
    const lensCalls = [];
    const paintedPrompts = [];
    let feasibilityCalls = 0;
    const h = harness({
      api: {
        reconcileStackFromBoard: (ids) => {
          bills.push([...ids]);
          return { ok: true };
        },
        fetchIdeaImage: async (opts) => {
          paintedPrompts.push(opts.ideaId);
          return `/assets/generated/${opts.ideaId}.jpg`;
        },
        coInvent: async (mode, _msg, extra) => {
          if (mode === "workbench-lens") {
            lensCalls.push({
              method: extra.method,
              lenses: extra.lenses,
              techIds: extra.techIds,
              hmwBrief: extra.hmwBrief,
            });
            if (extra.method === "sit") {
              return {
                ideas: (extra.lenses || ["subtraction"]).map((lens) => ({
                  id: `ai-sit-${lens}`,
                  lens,
                  title: `SIT ${lens} loop`,
                  howText: `Operators apply ${lens} to run clean water relays locally in Paddy Step Wells.`,
                  techId: extra.techIds?.[0] || "drones",
                  world: "atoms",
                  eases: "Clean Water",
                })),
              };
            }
            return {
              ideas: [
                {
                  id: "ai-seed-1",
                  lens: "seed",
                  title: "Mapped ridge blood drop",
                  howText: "Fixed-wing drones fly mapped corridors to deliver insulated packs within 45 minutes.",
                  techId: "drones",
                  world: "atoms",
                  eases: "Clean Water",
                },
                {
                  id: "ai-seed-2",
                  lens: "seed",
                  title: "Battery swap cradle",
                  howText: "Modular battery swap cradles at the clinic pad turn drones around in two minutes.",
                  techId: "battery",
                  world: "atoms",
                  eases: "Clean Water",
                },
              ],
            };
          }
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            feasibilityCalls += 1;
            return { timing: { level: "green", reason: "Honest today." } };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      id: "wb-test-quest",
      place: "Paddy Step Wells",
      stakeholder: "Dr. Imani Sekule",
      pressure: { "Clean Water": 4 },
      spotlight: { techId: "drones" },
    });

    // Collapsed view renders Workbench open button
    assert.match(h.root.innerHTML, /btn-open-workbench/);

    // 1. Fresh open opens Method Picker; choosing Full Double Diamond opens Discover -> Define -> Develop -> Deliver
    h.ws.openWorkbench();
    assert.match(h.root.innerHTML, /is-workbench-open/);
    assert.match(h.root.innerHTML, /How do you want to invent\?/);
    assert.equal(h.ws.chooseWorkbenchFlow("double-diamond"), true);
    assert.match(h.root.innerHTML, /1 · Discover/);
    assert.match(h.root.innerHTML, /2 · Define HMW/);

    // Player adds a custom Discovery insight, advances to Define HMW, toggles suggested HMW, then locks a brief -> Ideate!
    const insight = h.ws.addPlayerDiscoveryInsight(
      "Cargo must cross washed-out ridges where there are no all-season roads."
    );
    assert.ok(insight);
    h.ws.setWorkbenchStep("define");
    assert.match(h.root.innerHTML, /\+ Select/);
    const firstHmwMatch = h.root.innerHTML.match(/data-action="wb-pick-hmw" data-hmw="([^"]+)"/);
    assert.ok(firstHmwMatch, "renders suggested HMW problem frame");
    const firstHmw = firstHmwMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    assert.equal(h.ws.pickHmwCandidate(firstHmw), true);
    assert.equal(h.ws.getWorkbenchState().hmwBrief, firstHmw);
    assert.match(h.root.innerHTML, /✓ Selected/);
    assert.equal(h.ws.pickHmwCandidate(firstHmw), false, "clicking selected frame deselects it");
    assert.equal(h.ws.getWorkbenchState().hmwBrief, "");
    assert.doesNotMatch(h.root.innerHTML, /✓ Selected/);

    assert.equal(h.ws.lockHmwAndIdeate(), true);
    assert.equal(h.ws.getWorkbenchState().diamond, "solution");
    assert.equal(h.ws.getWorkbenchState().step, "ideate");
    assert.match(h.ws.getWorkbenchState().hmwBrief, /^How might we/i);
    assert.match(h.root.innerHTML, /wb-hmw-banner is-locked/);
    assert.match(h.root.innerHTML, /3 · Develop/);
    assert.match(h.root.innerHTML, /4 · Deliver/);

    // 2. Redundant Convergence ideation tab is gone; focused methods are Seed, SIT, SCAMPER
    assert.doesNotMatch(h.root.innerHTML, /wb-conv-map/);
    assert.doesNotMatch(h.root.innerHTML, /wb-conv-pick/);
    assert.doesNotMatch(h.root.innerHTML, /data-action="wb-toggle-conv"/);
    assert.equal(h.ws.setWorkbenchMethod("convergence"), false);

    // 3. Player saves a 0$ Idea & deals AI Seed Ideas anchored to the locked HMW brief
    const iHuman = h.ws.addPlayerWorkbenchIdea({
      title: "Co-op Sluice Ledger",
      howText: "Local stewards verify every flight log before opening irrigation gates.",
      techId: null,
      world: "plain",
    });
    assert.ok(iHuman);
    const seedIdeas = await h.ws.dealWorkbenchAiIdeas("focused");
    assert.equal(seedIdeas.length, 2);
    assert.equal(lensCalls[0].method, "seed");
    assert.match(lensCalls[0].hmwBrief, /^How might we/i);
    assert.equal(bills.length, 0, "Ideation remains 0$ until an Idea enters a Pathway");

    await new Promise((r) => setTimeout(r, 15));
    assert.ok(paintedPrompts.length >= 3, "all ideas get visualized with images");
    assert.equal(h.ws.getWorkbenchState().ideas.length, 3);

    // 4. Clean modular Pathway Assembly:
    //    - Start Pathway #1 with Idea 1 (moves out of Ideas)
    //    - Add Idea 2 directly into Pathway #1 (NO intermediate 1-part pathway spawned!)
    assert.equal(h.ws.startPathwayFromIdea(seedIdeas[0].id), true);
    assert.equal(Object.keys(h.board.pathways).length, 1);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 2);
    h.ws.setWorkbenchIdeasFilter("all");
    assert.match(h.root.innerHTML, /\+ Add to Pathway #1/);

    assert.equal(h.ws.addIdeaToPathway(seedIdeas[1].id), true);
    assert.equal(Object.keys(h.board.pathways).length, 1, "still ONE clean Pathway, not two");
    assert.equal(h.ws.getWorkbenchState().ideas.length, 1);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.board.pathways[pwId].ingredients.length, 2);
    assert.ok(h.board.techTracks.battery, "Battery auto-added to Lane 1");
    assert.ok(h.board.pathways[pwId].convergences.length >= 1, "Drones × Battery synergy still fires naturally");

    // Let initial feasibility checks settle
    await new Promise((r) => setTimeout(r, 15));
    const feasibilityAfterFirstBuild = feasibilityCalls;
    // Each idea, player-written or AI-dealt, is assessed on its own.
    assert.equal(feasibilityAfterFirstBuild, 3);

    // 5. Detach a single Idea (`returnIngredientToIdeas`) -> returns card to Ideas and refunds unused Battery tech!
    const batteryIngId = h.board.pathways[pwId].ingredients.find((i) => i.techId === "battery").id;
    assert.equal(h.ws.returnIngredientToIdeas(pwId, batteryIngId), true);
    assert.equal(h.board.pathways[pwId].ingredients.length, 1);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 2, "Battery idea returned to Ideas tray");
    assert.deepEqual(bills.at(-1), ["drones"], "Battery refunded when no longer in any Pathway");

    // 6. Break apart the entire Pathway (`breakPathwayIntoIdeas`) -> returns remaining Idea with art & settled timing!
    assert.equal(h.ws.breakPathwayIntoIdeas(pwId), true);
    assert.equal(Object.keys(h.board.pathways).length, 0, "Pathway cleanly disassembled");
    assert.equal(h.ws.getWorkbenchState().ideas.length, 3, "All 3 original Ideas are back in Ideas tray");
    assert.deepEqual(bills.at(-1), [], "All emTech Budget refunded when board has 0 Pathways");

    // 7. Reassemble returned Ideas into a DIFFERENT Pathway (`Battery` + `Human Ledger`) with zero redundant feasibility calls!
    const batteryIdea = h.ws.getWorkbenchState().ideas.find((d) => d.techId === "battery");
    const humanIdea = h.ws.getWorkbenchState().ideas.find((d) => d.techId === null);
    assert.ok(batteryIdea?.artUrl, "returned Idea kept its artwork");
    assert.equal(batteryIdea?.timingLevel, "green", "returned Idea kept its settled feasibility");
    assert.equal(h.ws.startPathwayFromIdea(batteryIdea.id), true);
    assert.equal(h.ws.addIdeaToPathway(humanIdea.id), true);
    const newPwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.board.pathways[newPwId].ingredients.length, 2);
    await new Promise((r) => setTimeout(r, 15));
    // Battery already had settled green timing; only Human step needed assessment -> at most +1 call
    assert.ok(feasibilityCalls <= feasibilityAfterFirstBuild + 1);

    // 8. SIT & Roadblock SCAMPER remix still work seamlessly
    h.ws.remixInWorkbench("pathway", newPwId, "sit");
    const sitAll = await h.ws.dealWorkbenchAiIdeas("all");
    assert.equal(sitAll.length, 4);

    const crisisId = Object.keys(h.board.crises)[0];
    await h.ws.plug(newPwId, crisisId);
    await h.ws.summonNextChallenger();
    const chId = Object.keys(h.board.challengers)[0];
    assert.equal(h.ws.remixRoadblockInWorkbench(chId), true);
    assert.equal(h.ws.getWorkbenchState().diamond, "solution");
    assert.equal(h.ws.getWorkbenchState().method, "scamper");
    assert.match(h.root.innerHTML, /wb-challenger-banner/);

    h.ws.closeWorkbench();
    assert.equal(h.ws.getWorkbenchState().open, false);
  });

  it("refuses to return ideas that would not fit and keeps every card when they do", async () => {
    const toasts = [];
    const h = harness({
      api: { flashToast: (msg) => toasts.push(String(msg)) },
    });
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3 },
      spotlight: { techId: "drones" },
    });
    const first = h.ws.addPlayerWorkbenchIdea({
      title: "Sluice scout",
      howText: "A drone maps the silted sluice before the next irrigation turn.",
      techId: "drones",
      world: "atoms",
    });
    const second = h.ws.addPlayerWorkbenchIdea({
      title: "Gate ledger",
      howText: "Stewards sign the gate log before any flight leaves the pad.",
      techId: null,
      world: "plain",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(first.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.ws.addIdeaToPathway(second.id, pwId), true);
    assert.equal(h.board.pathways[pwId].ingredients.length, 2);

    for (let i = 0; i < 23; i++) {
      const idea = h.ws.addPlayerWorkbenchIdea({
        title: `Spare idea ${i}`,
        howText: `Local stewards keep spare idea ${i} ready beside the well.`,
        techId: null,
        world: "plain",
      });
      assert.ok(idea, `filler ${i}`);
    }
    assert.equal(h.ws.getWorkbenchState().ideas.length, 23);

    toasts.length = 0;
    assert.equal(h.ws.breakPathwayIntoIdeas(pwId), false);
    assert.equal(h.board.pathways[pwId].ingredients.length, 2);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 23);
    assert.match(toasts.at(-1) || "", /room for 1 more/);

    const plainId = h.board.pathways[pwId].ingredients.find((i) => !i.techId).id;
    assert.equal(h.ws.returnIngredientToIdeas(pwId, plainId), true);
    assert.equal(h.board.pathways[pwId].ingredients.length, 1);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 24);
    assert.ok(h.ws.getWorkbenchState().ideas.some((d) => d.title === "Gate ledger"));

    const leftId = h.board.pathways[pwId].ingredients[0].id;
    toasts.length = 0;
    assert.equal(h.ws.returnIngredientToIdeas(pwId, leftId), false);
    assert.equal(h.board.pathways[pwId].ingredients.length, 1);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 24);
    assert.match(toasts.at(-1) || "", /Ideas tray is full/);

    const spare = h.ws.getWorkbenchState().ideas.find((d) => d.title.startsWith("Spare idea"));
    assert.equal(h.ws.deleteWorkbenchIdea(spare.id), true);
    toasts.length = 0;
    assert.equal(h.ws.breakPathwayIntoIdeas(pwId), true);
    assert.equal(h.board.pathways[pwId], undefined);
    assert.equal(h.ws.getWorkbenchState().ideas.length, 24);
    assert.match(toasts.at(-1) || "", /Returned 1 idea/);
    assert.ok(h.ws.getWorkbenchState().ideas.some((d) => d.title === "Sluice scout"));
  });

  it("drops a woven pathway mechanism when an idea is added or returned", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Sablewick",
      pressure: { "Hidden Leaks": 3 },
      spotlight: { techId: "drones" },
    });
    const a = h.ws.addPlayerWorkbenchIdea({
      title: "Morning plume board",
      howText: "Ines ranks the top five methane plumes each clear morning.",
      techId: "drones",
      world: "atoms",
    });
    const b = h.ws.addPlayerWorkbenchIdea({
      title: "Valve seal check",
      howText: "The next clear pass confirms every sealed valve stays tight.",
      techId: null,
      world: "plain",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(a.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    h.ws.openPathwayDetail(pwId);
    h.board.pathways[pwId].customHow = "Woven: trucks go to the largest plumes only.";
    h.ws.paint();
    assert.match(h.root.innerHTML, /Woven: trucks go to the largest plumes only/);

    assert.equal(h.ws.addIdeaToPathway(b.id, pwId), true);
    assert.equal(h.board.pathways[pwId].customHow, "");
    assert.doesNotMatch(h.root.innerHTML, /Woven: trucks go to the largest plumes only/);
    assert.match(
      h.root.innerHTML,
      /<p class="wb-pw-how">Ines ranks the top five methane plumes each clear morning\.[\s\S]*The next clear pass confirms every sealed valve stays tight\.<\/p>/
    );

    h.board.pathways[pwId].customHow = "Woven again after both ideas.";
    h.ws.paint();
    const plainId = h.board.pathways[pwId].ingredients.find((i) => !i.techId).id;
    assert.equal(h.ws.returnIngredientToIdeas(pwId, plainId), true);
    assert.equal(h.board.pathways[pwId].customHow, "");
    assert.doesNotMatch(h.root.innerHTML, /Woven again after both ideas/);
    assert.match(
      h.root.innerHTML,
      /<p class="wb-pw-how">Ines ranks the top five methane plumes each clear morning\.<\/p>/
    );
  });

  it("refuses a two-tech mint when the combined bill does not fit and leaves the board unbilled", async () => {
    const bills = [];
    const flashes = [];
    const h = harness({
      api: {
        canPlaceInventions: (tiles) => {
          const ids = tiles.map((t) => t.techId);
          if (ids.length > 1) return { ok: false, error: "no_budget", techId: ids[1] };
          return { ok: true };
        },
        reconcileStackFromBoard: (ids) => {
          bills.push([...ids]);
          return { ok: true };
        },
        flashUnaffordableTech: (id, error) => flashes.push({ id, error }),
      },
    });
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 4 },
      spotlight: { techId: "drones" },
    });
    const before = Object.keys(h.board.pathways).length;
    const billsBefore = bills.length;
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Drone battery loop",
      howText: "Battery racks keep the mapped drones flying over the wells all afternoon.",
      techId: "drones",
      secondaryTechId: "battery",
    });
    assert.ok(idea);
    await flush();
    assert.equal(h.ws.mintWorkbenchIdea(idea.id), false);
    assert.equal(bills.length, billsBefore);
    assert.equal(Object.keys(h.board.pathways).length, before);
    assert.deepEqual(flashes[0], { id: "battery", error: "no_budget" });
    assert.ok(h.ws.getWorkbenchState().drafts.some((d) => d.id === idea.id));
  });

  it("highlights only the specific hovered Crisis card (not all of Lane 4) during Pathway drag-and-drop", () => {
    const listeners = {};
    const makeEl = (attrs = {}, parent = null) => {
      const cls = new Set();
      const el = {
        attrs: { ...attrs },
        parent,
        classList: {
          add: (c) => cls.add(c),
          remove: (c) => cls.delete(c),
          contains: (c) => cls.has(c),
        },
        getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
        hasAttribute: (k) => k in el.attrs,
        contains: (other) => {
          let cur = other;
          while (cur) {
            if (cur === el) return true;
            cur = cur.parent || null;
          }
          return false;
        },
        closest: (sel) => {
          const checks = sel.split(",").map((s) => s.trim());
          let cur = el;
          while (cur) {
            for (const c of checks) {
              const m = c.match(/^\[([^=\]]+)(?:=['"]?([^'"\]]+)['"]?)?\]$/);
              if (m) {
                const [, attr, val] = m;
                if (val === undefined ? cur.hasAttribute(attr) : cur.getAttribute(attr) === val) {
                  return cur;
                }
              }
            }
            cur = cur.parent || null;
          }
          return null;
        },
      };
      return el;
    };

    const problemLane = makeEl({ "data-lane": "problem", "data-drop": "crisis" });
    const crisis1 = makeEl({ "data-crisis-id": "c-1", "data-drop": "crisis" }, problemLane);
    const crisis2 = makeEl({ "data-crisis-id": "c-2", "data-drop": "crisis" }, problemLane);
    const pwCard = makeEl({ "data-pathway-id": "pw-1", "data-drop": "pathway" });
    problemLane.querySelectorAll = (s) => (s === "[data-crisis-id]" ? [crisis1, crisis2] : []);
    const allEls = [problemLane, crisis1, crisis2, pwCard];

    let board = null;
    const rootCls = new Set();
    const root = {
      innerHTML: "",
      classList: {
        add: (c) => rootCls.add(c),
        remove: (c) => rootCls.delete(c),
        contains: (c) => rootCls.has(c),
      },
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
      querySelector: () => null,
      querySelectorAll: (sel) =>
        sel === ".is-drop-hover" ? allEls.filter((e) => e.classList.contains("is-drop-hover")) : [],
      contains: () => true,
    };

    const ws = createPathwayWorkshop({
      $: (sel) => (sel === "#ontology-board" ? root : null),
      getBoard: () => board,
      setBoard: (b) => { board = b; },
      getYear: () => 2026,
      getMission: () => ({
        place: "Steamholt",
        pressure: { "Wasted Brine": 3, "Truck Feedstock": 2 },
      }),
      getPlace: () => "Steamholt",
      canPlaceInvention: () => ({ ok: true }),
      reconcileStackFromBoard: () => ({ ok: true }),
      grantPathwayEase: () => {},
    });
    ws.seedFromMission({
      place: "Steamholt",
      pressure: { "Wasted Brine": 3, "Truck Feedstock": 2 },
    });
    // Add a real Pathway + read actual seeded Crisis IDs so drop connects a real wire
    const idea = ws.addPlayerWorkbenchIdea({
      title: "Local Relay",
      howText: "Local stewards coordinate dispatch.",
      world: "plain",
    });
    ws.mintWorkbenchIdea(idea.id);
    const realPwId = Object.keys(board.pathways)[0];
    const [realCrisisId1, realCrisisId2] = Object.keys(board.crises);
    const realPwCard = makeEl({ "data-pathway-id": realPwId, "data-drop": "pathway" });
    const realCrisis1 = makeEl({ "data-crisis-id": realCrisisId1, "data-drop": "crisis" }, problemLane);
    const realCrisis2 = makeEl({ "data-crisis-id": realCrisisId2, "data-drop": "crisis" }, problemLane);
    const realCrisis2Child = makeEl({}, realCrisis2);
    problemLane.querySelectorAll = (s) =>
      s === "[data-crisis-id]" ? [realCrisis1, realCrisis2] : [];
    allEls.push(realPwCard, realCrisis1, realCrisis2, realCrisis2Child);

    const dataStore = {};
    const dt = {
      effectAllowed: "none",
      dropEffect: "none",
      setData: (k, v) => { dataStore[k] = v; },
      getData: (k) => dataStore[k] || "",
    };

    // Start dragging Pathway
    listeners.dragstart({ target: realPwCard, dataTransfer: dt });
    assert.equal(rootCls.has("is-dragging-pathway"), true);
    assert.equal(dt.effectAllowed, "all");

    // Dragging over Lane 4 empty gutter must NOT highlight the whole lane
    let prevented = false;
    listeners.dragover({
      target: problemLane,
      dataTransfer: dt,
      preventDefault: () => { prevented = true; },
    });
    assert.equal(prevented, false);
    assert.equal(problemLane.classList.contains("is-drop-hover"), false);

    // Dragging over Crisis 1 highlights ONLY Crisis 1
    prevented = false;
    listeners.dragover({
      target: realCrisis1,
      dataTransfer: dt,
      preventDefault: () => { prevented = true; },
    });
    assert.equal(prevented, true);
    assert.equal(dt.dropEffect, "move");
    assert.equal(realCrisis1.classList.contains("is-drop-hover"), true);
    assert.equal(realCrisis2.classList.contains("is-drop-hover"), false);
    assert.equal(problemLane.classList.contains("is-drop-hover"), false);

    // Moving to Crisis 2 clears Crisis 1 and highlights ONLY Crisis 2
    listeners.dragover({
      target: realCrisis2Child,
      dataTransfer: dt,
      preventDefault: () => {},
    });
    assert.equal(realCrisis1.classList.contains("is-drop-hover"), false);
    assert.equal(realCrisis2.classList.contains("is-drop-hover"), true);
    assert.equal(problemLane.classList.contains("is-drop-hover"), false);

    // Dropping on Crisis 2 (even if browser overwrote text/plain!) MUST plug the wire
    let dropPrevented = false;
    listeners.drop({
      target: realCrisis2Child,
      dataTransfer: { getData: () => "data:image/jpeg;base64,abc" },
      preventDefault: () => { dropPrevented = true; },
    });
    assert.equal(dropPrevented, true);
    assert.equal(rootCls.has("is-dragging-pathway"), false);
    assert.equal(realCrisis2.classList.contains("is-drop-hover"), false);
    const wires = Object.values(board.wires);
    assert.equal(wires.length, 1, "drop must connect Pathway to Crisis 2");
    assert.equal(wires[0].pathwayId, realPwId);
    assert.equal(wires[0].crisisId, realCrisisId2);
  });

  it("wires direct Lane 1 Tech -> Lane 3 Pathway ports and chain edges when a Pathway skips Lane 2 Use Cases", () => {
    const view = {
      year: 2026,
      trace: { type: "pathway", id: "pw-conv" },
      tracks: [
        { techId: "drones", name: "Drones", world: "atoms", milestones: [] },
        { techId: "iot", name: "Internet of Things", world: "split", milestones: [] },
      ],
      useCases: [],
      pathways: [
        {
          id: "pw-conv",
          title: "Drone + IoT sensors",
          howText: "Sensors on drones guide delivery.",
          timingLevel: "green",
          timingPct: 76,
          ingredients: [
            { id: "ing-1", techId: "drones", title: "Drones", world: "atoms", useCaseIds: [] },
            { id: "ing-2", techId: "iot", title: "IoT", world: "split", useCaseIds: [] },
          ],
          convergences: [],
        },
      ],
      crises: [{ id: "cr-1", role: "local", name: "Blood Too Late", lamp: "yellow" }],
      wires: [{ id: "w-1", pathwayId: "pw-conv", crisisId: "cr-1", lamp: "yellow" }],
    };

    const hl = resolveChainHighlight(view);
    assert.ok(hl);
    assert.equal(hl.tier2Edges.has("tech:drones->pw-conv"), true);
    assert.equal(hl.tier2Edges.has("tech:iot->pw-conv"), true);

    const html = renderOntologyBoard(view);
    assert.match(html, /data-port-pw-in="pw-conv"[^>]*data-from-techs="drones,iot"/);
    assert.match(html, /is-tech-port is-lit is-chain-lit" data-port-tech="drones"/);
    assert.match(html, /is-tech-port is-lit is-chain-lit" data-port-tech="iot"/);
    assert.match(html, /is-in is-lit is-chain-lit" data-port-pw-in="pw-conv"/);
  });

  it("scores only the newly plugged crisis when connecting an unchanged Pathway to a second crisis", async () => {
    const scoreCalls = [];
    const easeGrants = [];
    let releaseSecond = null;
    const h = harness({
      api: {
        coInvent: async (mode, _text, ctx) => {
          if (mode === "idea-sparks") {
            return {
              ideas: [
                {
                  id: "spark-1",
                  title: "Clinic Delivery Relay",
                  howText: "Battery drones fly pre-packed blood kits directly to rural clinics.",
                },
              ],
            };
          }
          if (mode === "score-pathway") {
            const roles = (ctx?.crisisRoles || []).map((c) => c.role);
            scoreCalls.push(roles);
            if (scoreCalls.length === 1) {
              return {
                crisisDelta: { local: -1 },
                crisisReasons: { local: "First crisis settled reason." },
              };
            }
            return new Promise((resolve) => {
              const r2 = roles[0] || "global";
              releaseSecond = () =>
                resolve({
                  crisisDelta: { [r2]: -1 },
                  crisisReasons: { [r2]: "Second crisis settled reason." },
                });
            });
          }
          return {};
        },
        grantPathwayEase: (opts) => easeGrants.push(opts),
      },
    });
    h.ws.seedFromMission({
      place: "Brackenfold",
      pressure: { "Blood Too Late": 3, "Cut-Off Districts": 2, "Blood Bank Doubt": 2 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", reached.id);
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();

    const pwId = Object.keys(h.board.pathways)[0];
    const [crisis1Id, crisis2Id] = Object.keys(h.board.crises);
    const role1 = h.board.crises[crisis1Id].role;
    const role2 = h.board.crises[crisis2Id].role;

    // 1. Plug into Crisis 1
    await h.ws.plug(pwId, crisis1Id);
    assert.deepEqual(scoreCalls, [[role1]]);
    assert.equal(easeGrants.length, 1);
    assert.deepEqual(easeGrants[0].crisisDelta, { [role1]: -1 });
    const fp = Object.keys(h.board.pathwayImpacts)[0];
    assert.equal(h.board.pathwayImpacts[fp].crisisReasons[role1], "First crisis settled reason.");

    // 2. Plug same unchanged Pathway into Crisis 2 & inspect live scoring inside Deliver & Scoring
    h.ws.openPathwayDetail(pwId);
    const pendingSecond = h.ws.plug(pwId, crisis2Id);
    assert.equal(typeof releaseSecond, "function");

    // While Crisis 2 is scoring: ONLY Crisis 2 was sent to score-pathway, AND Crisis 1 stays settled (not re-scoring)!
    assert.deepEqual(scoreCalls, [[role1], [role2]]);
    assert.equal(h.board.crises[crisis1Id].delta, -1);
    assert.match(h.root.innerHTML, /First crisis settled reason\./);
    const scoringMatches = [...h.root.innerHTML.matchAll(/Scoring…/g)];
    assert.ok(scoringMatches.length >= 1, "newly connected crisis wire should show Scoring…");

    // Resolve Crisis 2
    releaseSecond();
    await pendingSecond;
    assert.equal(h.board.pathwayImpacts[fp].crisisDelta[role1], -1);
    assert.equal(h.board.pathwayImpacts[fp].crisisDelta[role2], -1);
    assert.equal(h.board.pathwayImpacts[fp].crisisReasons[role1], "First crisis settled reason.");
    assert.equal(h.board.pathwayImpacts[fp].crisisReasons[role2], "Second crisis settled reason.");
    assert.equal(h.board.pathwayImpacts[fp].pending, false);
    assert.equal(easeGrants.length, 2);
    assert.deepEqual(easeGrants[1].crisisDelta, { [role2]: -1 }, "ease is granted only for the newly scored crisis");

    // 3. Unplugging and re-plugging Crisis 2 uses the cached score with ZERO model calls
    const wire2 = Object.values(h.board.wires).find((w) => w.crisisId === crisis2Id);
    await h.ws.unplug(wire2.id);
    await h.ws.plug(pwId, crisis2Id);
    assert.deepEqual(scoreCalls, [[role1], [role2]], "re-plugging an unchanged pathway makes no extra score call");
  });

  it("sends settled timing and pathway assessments to fact-check-argument and rescores on accept", async () => {
    const factChecks = [];
    const scoreArgsSeen = [];
    let apCharges = 0;
    const h = harness({
      api: {
        spendArgumentAp: () => {
          apCharges += 1;
          return { ok: true };
        },
        coInvent: async (mode, _text, ctx) => {
          if (mode === "idea-sparks") {
            return {
              ideas: [
                {
                  id: "spark-1",
                  title: "Flying Car Shuttle",
                  howText: "Flying car, so people do not need a road network.",
                },
              ],
            };
          }
          if (mode === "score-pathway") {
            scoreArgsSeen.push(ctx?.acceptedArguments || []);
            const role = ctx?.crisisRoles?.[0]?.role || "local";
            return {
              crisisDelta: { [role]: (ctx?.acceptedArguments || []).length ? -1 : 0 },
              crisisReasons: {
                [role]: (ctx?.acceptedArguments || []).length
                  ? "Accepted 2026 certification case shifts score."
                  : "Flying cars are not a 2026 way to move blood bags.",
              },
            };
          }
          if (mode === "fact-check-argument") {
            factChecks.push(ctx);
            return {
              verdict: "accept",
              reason: "Commercial light eVTOL air-taxi corridors began certified flights in 2026.",
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Brackenfold",
      pressure: { "Blood Too Late": 3, "Cut-Off Districts": 2 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", reached.id);
    await h.ws.askForIdeas();
    h.ws.placeSpark("spark-1");
    await flush();

    const pwId = Object.keys(h.board.pathways)[0];
    const crisisId = Object.keys(h.board.crises)[0];
    await h.ws.plug(pwId, crisisId);

    const res = await h.ws.submitArgument(
      pwId,
      "Certified commercial eVTOL point-to-point shuttles already operate in 2026."
    );
    assert.equal(apCharges, 1);
    assert.equal(res?.verdict, "accept");
    assert.equal(factChecks.length, 1);
    assert.ok(factChecks[0].assessments, "fact-check-argument must receive assessments");
    assert.ok(factChecks[0].assessments.timings.length >= 1, "settled timing assessment included");
    assert.equal(factChecks[0].assessments.pathways.length, 1, "settled pathway assessment included");
    assert.match(
      Object.values(factChecks[0].assessments.pathways[0].crisisReasons)[0],
      /Flying cars are not a 2026 way/
    );
    // Accepted argument triggers a rescore that includes the accepted claim
    assert.equal(scoreArgsSeen.length, 2);
    assert.deepEqual(scoreArgsSeen[1], [
      "Certified commercial eVTOL point-to-point shuttles already operate in 2026.",
    ]);
  });

  it("unwraps nested timing payloads and never copies HTTP 429 error messages into timingReason", async () => {
    let callIdx = 0;
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            callIdx += 1;
            if (callIdx === 1) {
              return {
                source: "ai",
                timing: {
                  level: "red",
                  reason: "Consumer flying cars are not deployed at routine scale in 2026.",
                },
              };
            }
            return {
              error: "in_flight",
              message: "Previous requests are still finishing.",
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Brackenfold",
      pressure: { "Blood Too Late": 3 },
      spotlight: { techId: "drones" },
    });

    const i1 = h.ws.addPlayerWorkbenchIdea({
      title: "Flying car shuttle",
      howText: "Every villager flies a personal car over the ridge.",
      techId: "drones",
      world: "atoms",
    });
    const i2 = h.ws.addPlayerWorkbenchIdea({
      title: "Hospital pad courier",
      howText: "Nurse checks incoming medical pack on the ward pad.",
      techId: null,
      world: "plain",
    });
    await new Promise((r) => setTimeout(r, 15));
    const draft1 = h.ws.getWorkbenchState().ideas.find((d) => d.id === i1.id);
    assert.equal(draft1.timingLevel, "red");
    assert.match(draft1.timingReason, /Consumer flying cars are not deployed/);
    // Red ideas are blocked from entering a Pathway
    assert.equal(h.ws.startPathwayFromIdea(i1.id), false);

    const draft2 = h.ws.getWorkbenchState().ideas.find((d) => d.id === i2.id);
    assert.equal(draft2.timingFailed, true);
    assert.equal(draft2.timingLevel, null);
    assert.doesNotMatch(draft2.timingReason || "", /Previous requests are still finishing/);
    assert.equal(h.ws.startPathwayFromIdea(i2.id), false);
  });

  it("renders direct add buttons for every existing Pathway (#1, #2, etc.) on each Idea card", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Sablewick",
      pressure: { "Hidden Leaks": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench({ diamond: "solution" });

    const a = h.ws.addPlayerWorkbenchIdea({
      title: "Morning plume board",
      howText: "Ines sorts satellite methane flags every morning.",
      techId: "drones",
      world: "atoms",
    });
    const b = h.ws.addPlayerWorkbenchIdea({
      title: "Giant plume shortlist",
      howText: "Crew ranks the top five methane leaks across the district.",
      techId: "drones",
      world: "atoms",
    });
    const c = h.ws.addPlayerWorkbenchIdea({
      title: "Next-clear fix check",
      howText: "Re-scan sealed wellheads on the next clear satellite pass.",
      techId: null,
      world: "plain",
    });
    await flush();

    assert.equal(h.ws.startPathwayFromIdea(a.id), true);
    assert.equal(h.ws.startPathwayFromIdea(b.id), true);
    const [pw1Id, pw2Id] = Object.keys(h.board.pathways);
    assert.ok(pw1Id && pw2Id);

    // Remaining Idea card must offer direct 1-click buttons for BOTH Pathway #1 and Pathway #2, plus + New
    assert.match(
      h.root.innerHTML,
      new RegExp(`data-action="wb-add-to-pathway" data-idea-id="${c.id}" data-pathway-id="${pw1Id}"[^>]*>\\+ Pathway #1<`)
    );
    assert.match(
      h.root.innerHTML,
      new RegExp(`data-action="wb-add-to-pathway" data-idea-id="${c.id}" data-pathway-id="${pw2Id}"[^>]*>\\+ Pathway #2<`)
    );
    assert.match(h.root.innerHTML, /\+ New/);

    // Clicking + Pathway #1 adds directly to Pathway #1 while leaving Pathway #2 at 1 idea
    assert.equal(h.ws.addIdeaToPathway(c.id, pw1Id), true);
    assert.equal(h.board.pathways[pw1Id].ingredients.length, 2);
    assert.equal(h.board.pathways[pw2Id].ingredients.length, 1);
  });

  it("scopes Diamond 1 AI working indicators to the clicked column and lets players remove and restore HMW framings", async () => {
    let resolveDefine = null;
    let resolveDiscover = null;
    const h = harness({
      api: {
        coInvent: async (mode, _prompt, ctx) => {
          if (mode === "workbench-lens" && ctx?.method === "define") {
            return await new Promise((r) => {
              resolveDefine = r;
            });
          }
          if (mode === "workbench-lens" && ctx?.method === "discover") {
            return await new Promise((r) => {
              resolveDiscover = r;
            });
          }
          return { ideas: [] };
        },
      },
    });

    h.ws.seedFromMission({
      place: "Sablewick",
      stakeholder: "Ines Karaman, who runs Sablewick's only leak-repair crew",
      pressure: { "Hidden Leaks": 3, "Trapped Heat": 3, "Nobody Answers": 2 },
      spotlight: { techId: "drones" },
    });
    h.ws.chooseWorkbenchFlow("double-diamond");

    // 1) In Discover: Click Unpack Hidden Tensions (AI) -> indicator appears in Discover
    const discoverPromise = h.ws.dealDiscoveryInsightsAi();
    assert.equal(h.ws.getWorkbenchState().busy, true);
    assert.equal(h.ws.getWorkbenchState().busyKind, "discover");
    const discoverHtml = h.root.innerHTML;
    assert.match(discoverHtml, /Unpacking…/);
    assert.match(discoverHtml, /Unpacking hidden ground tensions…/);
    assert.doesNotMatch(discoverHtml, /Drafting…/);

    resolveDiscover({
      ideas: [
        {
          title: "Unpaved access bottleneck",
          howText: "Mud washes out the north road for three months every winter.",
        },
      ],
    });
    await discoverPromise;
    assert.equal(h.ws.getWorkbenchState().busy, false);
    assert.equal(h.ws.getWorkbenchState().busyKind, null);

    // 2) In Define: Click Draft HMW Options (AI) -> indicator appears in Define
    h.ws.setWorkbenchStep("define");
    const definePromise = h.ws.dealHmwOptionsAi();
    assert.equal(h.ws.getWorkbenchState().busy, true);
    assert.equal(h.ws.getWorkbenchState().busyKind, "define");
    const defineHtml = h.root.innerHTML;
    assert.match(defineHtml, /class="ontology-link-btn wb-hmw-ai-btn is-busy"[^>]*>[\s\S]*Drafting…/);
    assert.match(defineHtml, /Drafting "How Might We…" problem frames…/);
    assert.doesNotMatch(defineHtml, /Unpacking…/);

    resolveDefine({
      ideas: [
        {
          title: "False tip filter",
          howText: "How might we help Ines skip false rumors before burning a full truck day?",
        },
        {
          title: "Silent wellhead accountability",
          howText: "How might we get operators to claim leaking pads without triggering silence?",
        },
      ],
    });
    const addedHmw = await definePromise;
    assert.equal(addedHmw.length, 2);
    assert.equal(h.ws.getWorkbenchState().busy, false);
    assert.equal(h.ws.getWorkbenchState().busyKind, null);

    // 3) Every HMW card exposes a removable × button; removing the selected HMW clears the brief
    assert.match(h.root.innerHTML, /data-action="wb-remove-hmw"/);
    const selectedText = addedHmw[0].howText;
    assert.equal(h.ws.getWorkbenchState().hmwBrief, selectedText);

    assert.equal(h.ws.removeHmwOption(addedHmw[0].id, selectedText), true);
    assert.equal(h.ws.getWorkbenchState().hmwBrief, "");
    assert.doesNotMatch(h.root.innerHTML, /skip false rumors before burning a full truck day/);

    // Remove remaining HMW options until empty -> Restore defaults appears and restores defaults
    let guard = 0;
    while (h.root.innerHTML.includes('data-action="wb-remove-hmw"') && guard < 12) {
      guard += 1;
      const m = h.root.innerHTML.match(
        /data-action="wb-remove-hmw" data-hmw-id="([^"]*)" data-hmw="([^"]*)"/
      );
      assert.ok(m, "expected removable HMW button attributes");
      const unesc = (s) =>
        s.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
      assert.equal(h.ws.removeHmwOption(unesc(m[1]), unesc(m[2])), true);
    }
    assert.doesNotMatch(h.root.innerHTML, /data-action="wb-remove-hmw"/);
    assert.match(h.root.innerHTML, /data-action="wb-restore-hmw"[^>]*>Restore defaults</);

    assert.equal(h.ws.restoreDismissedHmw(), true);
    assert.match(h.root.innerHTML, /data-action="wb-remove-hmw"/);
  });

  it("always shows the full Pathway mechanism description on Workbench Pathway cards without requiring Edit mechanism", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Sablewick",
      pressure: { "Hidden Leaks": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench({ diamond: "solution" });

    const a = h.ws.addPlayerWorkbenchIdea({
      title: "Morning plume board",
      howText:
        "Each clear morning Ines opens free public satellite methane alerts and ranks the top five plumes so her two trucks stop wasting full days on rumors.",
      techId: "drones",
      world: "atoms",
    });
    const b = h.ws.addPlayerWorkbenchIdea({
      title: "Valve seal check",
      howText:
        "After a crew seals a wellhead, the next clear pass checks whether the plume vanished before marking the repair complete.",
      techId: null,
      world: "plain",
    });
    await flush();

    assert.equal(h.ws.startPathwayFromIdea(a.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.ok(pwId);
    h.ws.openPathwayDetail(pwId);

    // Full mechanism text must be visible directly inside .wb-pw-how without clicking Edit mechanism
    assert.match(h.root.innerHTML, /<div class="wb-pw-how-wrap">/);
    assert.match(
      h.root.innerHTML,
      /<p class="wb-pw-how">Each clear morning Ines opens free public satellite methane alerts and ranks the top five plumes so her two trucks stop wasting full days on rumors\.<\/p>/
    );
    assert.doesNotMatch(h.root.innerHTML, /data-role="pathway-how-input"/);

    // Combining a second idea immediately shows both parts in .wb-pw-how
    assert.equal(h.ws.addIdeaToPathway(b.id, pwId), true);
    assert.match(
      h.root.innerHTML,
      /<p class="wb-pw-how">Each clear morning Ines opens free public satellite methane alerts[\s\S]*After a crew seals a wellhead, the next clear pass checks whether the plume vanished before marking the repair complete\.<\/p>/
    );

    // Custom/woven Pathway mechanism shows visibly with the Edited pill without entering edit mode
    h.board.pathways[pwId].customHow =
      "Satellite alerts dispatch Ines's two trucks to the largest plumes first, and the next clear pass confirms every sealed valve stays tight.";
    h.ws.paint();
    assert.match(
      h.root.innerHTML,
      /<span class="wb-pw-how-edited">Edited<\/span>/
    );
    assert.match(
      h.root.innerHTML,
      /<p class="wb-pw-how">Satellite alerts dispatch Ines's two trucks to the largest plumes first, and the next clear pass confirms every sealed valve stays tight\.<\/p>/
    );
  });

  it("renders clean bird's-eye cards on the 4 lanes and full rationale inside Deliver & Scoring", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Brackenfold",
      pressure: { "Blood Too Late": 3, "Cut-Off Districts": 2 },
      spotlight: { techId: "drones" },
    });

    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", reached.id);

    const idea1 = h.ws.addPlayerWorkbenchIdea({
      title: "Ridge blood parachute drop",
      howText: "Fixed-wing drone drops insulated blood pack to hospital pad.",
      techId: "drones",
      world: "atoms",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea1.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    const crisisId = Object.keys(h.board.crises)[0];
    assert.ok(pwId && crisisId);

    // 4-lane view: clean bird's-eye cards without inline dropdowns, prose, or collapse clutter
    h.board.pathways[pwId].ingredients[0].artUrl = "https://example.test/pw-art.jpg";
    h.ws.closeWorkbench();
    assert.match(h.root.innerHTML, /class="ontology-card ontology-tech is-birdseye/);
    assert.match(h.root.innerHTML, /class="ontology-card ontology-pathway is-birdseye/);
    assert.match(h.root.innerHTML, /class="ontology-card ontology-crisis is-birdseye/);
    assert.doesNotMatch(h.root.innerHTML, /<select[^>]*select-trend/);
    assert.doesNotMatch(h.root.innerHTML, /data-action="learn-tech"/);

    // Full feasibility rationale renders visibly inside Deliver & Scoring (openPathwayDetail)
    const longRationale =
      "By 2026, free public satellite methane alerts already exist: UNEP's Methane Alert and Response System (MARS) has been operational since 2023 and flags large plumes globally.";
    h.board.pathways[pwId].ingredients[0].timingLevel = "green";
    h.board.pathways[pwId].ingredients[0].timingPct = 86;
    h.board.pathways[pwId].ingredients[0].timingReason = longRationale;
    h.board.pathways[pwId].ingredients[0].timingPending = false;
    h.ws.openPathwayDetail(pwId);
    assert.match(h.root.innerHTML, /<span class="ontology-timing-label">Honest for this year \(86%\)<\/span>/);
    assert.match(
      h.root.innerHTML,
      /<p class="ontology-timing-reason">By 2026, free public satellite methane alerts already exist: UNEP's Methane Alert and Response System \(MARS\) has been operational since 2023 and flags large plumes globally\.<\/p>/
    );
    h.ws.closeWorkbench();

    // expandCard & toggleCardCollapse track programmatic collapse state
    assert.equal(h.ws.toggleCardCollapse("tech:drones"), true);
    assert.equal(h.ws.isCardCollapsed("tech", "drones"), true);
    assert.equal(h.ws.expandCard("tech", "drones"), true);
    assert.equal(h.ws.isCardCollapsed("tech", "drones"), false);
  });

  it("assesses feasibility for placed sparks and always displays the rationale in Deliver & Scoring", async () => {
    const assessCalls = [];
    let nextResponse = {
      source: "ai",
      timing: {
        level: "green",
        reason:
          "Partner hospital sequencing and DNA synthesis for targeted phage pilots are already demonstrated in 2026.",
      },
    };
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "idea-sparks") {
            return {
              ideas: [
                {
                  id: "spark-1",
                  title: "Partner lab design round for the ward isolate",
                  howText:
                    "Dr Ilen Marsh sends three isolates to the teaching hospital lab to sequence and test phage mixes.",
                },
                {
                  id: "spark-2",
                  title: "Backup ward triage kit",
                  howText:
                    "Hospital team runs a local pilot assay on ward samples before prescribing.",
                },
              ],
            };
          }
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            assessCalls.push(mode);
            return nextResponse;
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Harbor Ward",
      pressure: { "Ward Outbreak": 3 },
      spotlight: { techId: "drones" },
    });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", reached.id);
    await h.ws.askForIdeas();

    assert.equal(h.ws.placeSpark("spark-1"), true);
    const pw1 = Object.keys(h.board.pathways)[0];
    await new Promise((r) => setTimeout(r, 15));
    h.ws.openPathwayDetail(pw1);
    assert.equal(assessCalls.length, 1);
    assert.equal(assessCalls[0], "assess-feasibility");
    assert.match(
      h.root.innerHTML,
      /Partner hospital sequencing and DNA synthesis for targeted phage pilots are already demonstrated in 2026/
    );

    // Player-written ideas are assessed on their own and display their rationale in Develop & Deliver
    const written = h.ws.addPlayerWorkbenchIdea({
      title: "Ward phage pilot",
      howText: "Hospital team runs a local pilot assay on ward samples before prescribing.",
      techId: "drones",
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(assessCalls.length, 2);
    assert.equal(assessCalls[1], "assess-feasibility");
    assert.equal(h.ws.startPathwayFromIdea(written.id), true);
    const pw2Id = Object.keys(h.board.pathways)[1];
    h.ws.openPathwayDetail(pw2Id);
    assert.match(
      h.root.innerHTML,
      /<p class="ontology-timing-reason">Partner hospital sequencing and DNA synthesis for targeted phage pilots are already demonstrated in 2026\.<\/p>/
    );

    // Restoring a legacy board with an unexplained 84% spark backfills its rationale
    const legacy = structuredClone(h.board);
    const pw1Id = Object.keys(legacy.pathways)[0];
    legacy.pathways[pw1Id].ingredients[0].timingLevel = "green";
    legacy.pathways[pw1Id].ingredients[0].timingPct = 84;
    legacy.pathways[pw1Id].ingredients[0].timingReason = "";
    legacy.pathways[pw1Id].ingredients[0].timingPending = false;
    nextResponse = {
      source: "ai",
      timing: {
        level: "green",
        reason: "Restored card rationale confirmed for 2026.",
      },
    };
    const prevCalls = assessCalls.length;
    h.ws.restoreFromBoard(legacy, { focusedTechId: "drones" });
    await new Promise((r) => setTimeout(r, 15));
    h.ws.openPathwayDetail(pw1Id);
    assert.equal(assessCalls.length, prevCalls + 1);
    assert.match(
      h.root.innerHTML,
      /<p class="ontology-timing-reason">Restored card rationale confirmed for 2026\.<\/p>/
    );
  });

  it("promotes Custom Use Case & Town Rules CTAs and auto-tucks unused Use Cases when a Pathway exists", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3 },
      spotlight: { techId: "drones" },
      rules: [{ id: "rule-1", label: "Sluice log", body: "Daily water log" }],
    });
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    h.ws.dealMilestone("drones", reached.id);

    // Prominent Custom Use Case CTA + Town Rules card + + Invent Pathway CTA on 4-lane board
    assert.match(h.root.innerHTML, /ontology-dashed-cta is-custom-use[\s\S]*Define your own use case/);
    assert.match(h.root.innerHTML, /ontology-dashed-cta is-town-rule[\s\S]*Pass \/ Lobby a Town Rule/);
    assert.match(h.root.innerHTML, /id="btn-open-workbench"/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-uc-more/);

    // When a Pathway exists using only the first Use Case, remaining unused Use Cases tuck cleanly
    const ucIds = Object.keys(h.board.useCases);
    assert.ok(ucIds.length >= 2);
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Canal Survey",
      howText: "Drones fly along the main aqueduct.",
      techId: "drones",
      world: "atoms",
      useCaseIds: [ucIds[0]],
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    h.ws.closeWorkbench();
    assert.match(h.root.innerHTML, /<details class="ontology-uc-more">/);
    assert.match(h.root.innerHTML, /more unlocked use case/);
  });

  it("renders 4-card Method Picker and method-specific Workbench steppers", () => {
    const h = harness();
    h.ws.seedFromMission({
      id: "wb-affordance-quest",
      place: "Quillsand",
      stakeholder: "Selin Varo",
      pressure: { "Empty Jars": 3 },
      spotlight: { techId: "drones" },
    });

    h.ws.openWorkbenchPicker();
    const pickerHtml = h.root.innerHTML;
    assert.match(pickerHtml, /Choose a Method/);
    assert.match(pickerHtml, /Quick Invent/);
    assert.match(pickerHtml, /Full Double Diamond/);
    assert.match(pickerHtml, /SIT · Closed World/);
    assert.match(pickerHtml, /SCAMPER · Open Remix/);

    // Quick Invent shows 2 phases (no Discover/Define)
    h.ws.chooseWorkbenchFlow("quick");
    const quickHtml = h.root.innerHTML;
    assert.match(quickHtml, /Develop/);
    assert.match(quickHtml, /Deliver/);
    assert.doesNotMatch(quickHtml, /data-step="discover"/);
    assert.doesNotMatch(quickHtml, /data-step="define"/);

    // Full Double Diamond renders two geometric diamonds with Diverge/Converge facets + pinch knot
    h.ws.chooseWorkbenchFlow("double-diamond");
    const ddHtml = h.root.innerHTML;
    assert.match(ddHtml, /ff-dd-stepper is-double/);
    assert.equal((ddHtml.match(/class="ff-dd-diamond /g) || []).length, 2);
    assert.equal((ddHtml.match(/class="ff-dd-half is-diverge/g) || []).length, 2);
    assert.equal((ddHtml.match(/class="ff-dd-half is-converge/g) || []).length, 2);
    assert.match(ddHtml, /class="ff-dd-pinch"/);
    assert.match(ddHtml, /<svg class="ff-dd-shape"/);
    assert.match(ddHtml, /data-step="discover"/);
    assert.match(ddHtml, /data-step="define"/);
    assert.match(ddHtml, /data-step="ideate"/);
    assert.match(ddHtml, /data-step="deliver"/);
  });

  it("shows a live In Your Pathways strip and confirmation banner on Develop so added ideas never feel lost", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "Midtown Home-Care Corridor",
      pressure: { "Body strain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.chooseWorkbenchFlow("double-diamond");
    h.ws.setWorkbenchStep("ideate");

    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Back-to-back lift warning",
      howText: "Scheduler flags two heavy lifts stacked with no recovery minute.",
      techId: "drones",
      world: "atoms",
    });
    const idea2 = h.ws.addPlayerWorkbenchIdea({
      title: "Buddy team route swap",
      howText: "Steward assigns a two-person crew for stair carries.",
      techId: null,
      world: "plain",
    });
    await flush();

    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.match(h.root.innerHTML, /class="ff-ideate-pathways"/);
    assert.match(h.root.innerHTML, /✓ Added <strong>Back-to-back lift warning<\/strong> to <strong>Pathway #1<\/strong>/);
    assert.match(h.root.innerHTML, /Inspect in Deliver →/);
    assert.doesNotMatch(h.root.innerHTML, /ff-ideate-pathways[\s\S]*Inspect &amp; Score →/);
    assert.match(h.root.innerHTML, /class="ff-ideate-pw-row is-highlight"/);
    assert.ok(h.root.innerHTML.includes(`data-drop="wb-fuse-pathway" data-pathway-id="${pwId}"`));
    assert.match(h.root.innerHTML, /data-action="wb-return-ingredient"/);

    // Adding the last remaining idea into Pathway #1 keeps Pathway #1 visible below and reassures the empty tray
    assert.equal(h.ws.addIdeaToPathway(idea2.id, pwId), true);
    assert.match(h.root.innerHTML, /✓ Added <strong>Buddy team route swap<\/strong> to <strong>Pathway #1<\/strong>/);
    assert.match(h.root.innerHTML, /All ideas moved into your Pathway below/);
    assert.match(h.root.innerHTML, /Buddy team route swap/);
  });

  it("uses the displayed Deliver Pathway for per-idea R&D and the Argument default after restore", async () => {
    let spends = 0;
    const h = harness({ api: { spendRdMint: () => { spends++; return { ok: true }; } } });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    for (const title of ["First Pathway", "Second Pathway"]) {
      const idea = h.ws.addPlayerWorkbenchIdea({
        title, techId: null, world: "plain",
        howText: "Local stewards verify every log before opening the district irrigation gates.",
      });
      await flush();
      assert.ok(h.ws.startPathwayFromIdea(idea.id));
    }
    const [first, second] = Object.keys(h.board.pathways);
    const secondIngId = h.board.pathways[second].ingredients[0].id;
    h.ws.restoreFromBoard(h.board);
    h.ws.openWorkbench();
    h.ws.setWorkbenchStep("deliver");
    assert.ok(
      h.root.innerHTML.includes(
        `data-action="tool-rd-ingredient" data-pathway-id="${second}" data-ingredient-id="${secondIngId}"`
      )
    );
    // Unwired single-idea green pathway does NOT show Deliver-tab pathway argument button
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument" data-pathway-id="${second}"`),
      false
    );
    h.click("tool-rd-ingredient", {
      "data-pathway-id": second,
      "data-ingredient-id": secondIngId,
    });
    await flush();
    assert.equal(spends, 1);
    assert.equal(Boolean(h.board.pathways[first].ingredients[0].rdBoost), false);
    assert.ok(h.board.pathways[second].ingredients[0].rdBoost);
    // Plugging into a crisis or having a yellow whole-pathway verdict shows the Deliver pathway argument button
    const crisisId = Object.keys(h.board.crises)[0];
    await h.ws.plug(second, crisisId);
    await flush();
    h.ws.restoreFromBoard(h.board);
    h.ws.openWorkbench();
    h.ws.setWorkbenchStep("deliver");
    assert.ok(h.root.innerHTML.includes(`data-action="tool-argument" data-pathway-id="${second}"`));
    h.click("tool-argument", { "data-pathway-id": second });
    assert.ok(h.root.innerHTML.includes(`name="pathwayId" value="${second}"`));
    assert.match(h.root.innerHTML, /Second Pathway/);
  });

  it("shows File argument on Yellow/Red ideas in Develop, inherits into Pathways, and gates Deliver pathway-level button", async () => {
    let argumentSpends = 0;
    const assessContexts = [];
    let factCheckVerdict = "accept";
    const h = harness({
      api: {
        spendArgumentAp: () => {
          argumentSpends += 1;
          return { ok: true };
        },
        coInvent: async (mode, _msg, ctx) => {
          if (mode === "assess-feasibility") {
            assessContexts.push(ctx);
            const hasCase = Array.isArray(ctx?.acceptedArguments) && ctx.acceptedArguments.length > 0;
            return {
              timing: hasCase
                ? { level: "green", pct: 84, reason: "Confirmed by verified real-world deployment." }
                : { level: "yellow", pct: 52, reason: "Heavy-lift range looks stretched in 2026." },
            };
          }
          if (mode === "assess-pathway-feasibility") {
            return {
              timing: { level: "yellow", pct: 55, reason: "Handoff between units is thin." },
            };
          }
          if (mode === "fact-check-argument") {
            assert.ok(ctx?.assessments?.timings?.length >= 1, "expected idea timing assessment");
            return {
              verdict: factCheckVerdict,
              reason: "Verified commercial heavy-lift deliveries operate in 2026.",
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Ridge Clinic",
      pressure: { "Cold Chain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench();
    h.ws.chooseWorkbenchFlow("quick");

    // 1) Yellow idea in Develop shows compact "⚖️ File argument" button
    const yellowIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Heavy-lift vaccine drone",
      howText: "Drones haul 25kg insulated vaccine coolers over mountain passes.",
      techId: "drones",
      world: "atoms",
    });
    await flush();
    assert.ok(
      h.root.innerHTML.includes(`data-action="tool-argument-draft" data-draft-id="${yellowIdea.id}"`),
      "expected File argument button on Yellow Develop idea"
    );
    assert.match(h.root.innerHTML, /⚖️ File argument/);

    // 2) Green idea does NOT show File argument button
    const greenIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic logbook",
      howText: "Nurses record daily fridge temperatures on a clipboard.",
      techId: null,
      world: "plain",
    });
    await flush();
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument-draft" data-draft-id="${greenIdea.id}"`),
      false,
      "Green idea should not show File argument button"
    );

    // 3) Future-year milestone locked Red idea does NOT show File argument button
    const forecast = resolveTechTrack("drones").milestones.find(
      (m) => m.year > h.year && m.useCases?.length
    );
    assert.ok(forecast);
    h.ws.toggleMilestone("drones", forecast.id);
    const earlyUcId = Object.keys(h.board.useCases).find(
      (id) => h.board.useCases[id].milestoneId === forecast.id
    );
    h.click("toggle-use", { "data-id": earlyUcId });
    const earlyIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Future swarm drop",
      howText: "Autonomous fleet delivers cargo automatically.",
    });
    h.click("toggle-use", { "data-id": earlyUcId });
    await flush();
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument-draft" data-draft-id="${earlyIdea.id}"`),
      false,
      "Future-year milestone locked Red idea should not show File argument button"
    );

    // 4) Clicking File argument on the Yellow idea opens locked idea modal (no pathway dropdown)
    h.click("tool-argument-draft", { "data-draft-id": yellowIdea.id });
    assert.match(h.root.innerHTML, /id="ontology-argument"/);
    assert.match(h.root.innerHTML, /name="targetKind" value="draft"/);
    assert.match(h.root.innerHTML, /Heavy-lift vaccine drone/);
    assert.match(h.root.innerHTML, /Heavy-lift range looks stretched in 2026\./);
    assert.doesNotMatch(h.root.innerHTML, /<select name="pathwayId"/);

    // 5) Filing an accepted argument spends 1 Move, attaches to draft, and re-assesses it to Green
    const res = await h.ws.submitArgument({
      kind: "draft",
      draftId: yellowIdea.id,
      claim: "Commercial cargo drones already carry 30kg payloads over mountain routes in 2026.",
    });
    assert.equal(res?.verdict, "accept");
    assert.equal(argumentSpends, 1);
    assert.ok(
      assessContexts.some(
        (c) =>
          Array.isArray(c?.acceptedArguments) &&
          c.acceptedArguments.includes(
            "Commercial cargo drones already carry 30kg payloads over mountain routes in 2026."
          )
      ),
      "expected acceptedArguments passed on draft re-assessment"
    );
    const updatedDraft = h.ws.getWorkbenchState().ideas.find((d) => d.id === yellowIdea.id);
    assert.equal(updatedDraft.timingLevel, "green");
    assert.equal(updatedDraft.arguments.length, 1);

    // 6) Promoting idea to a Pathway inherits its argument; Deliver hides pathway button when green & unwired
    assert.equal(h.ws.startPathwayFromIdea(yellowIdea.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.board.pathways[pwId].ingredients[0].argumentIds.length, 1);
    h.ws.setWorkbenchStep("deliver");
    assert.match(h.root.innerHTML, /⚖️✓ Commercial cargo drones/);
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument" data-pathway-id="${pwId}"`),
      false,
      "Green unwired 1-idea Pathway should not show Deliver pathway-level File argument button"
    );

    // 7) Adding a second idea triggers Yellow whole-pathway feasibility -> shows Deliver pathway-level button
    assert.equal(h.ws.addIdeaToPathway(greenIdea.id, pwId), true);
    await flush();
    h.ws.setWorkbenchStep("deliver");
    assert.ok(
      h.root.innerHTML.includes(`data-action="tool-argument" data-pathway-id="${pwId}"`),
      "Yellow whole-pathway feasibility should show Deliver pathway-level File fact-checked argument button"
    );

    // 8) Returning the argued idea back to Develop preserves its argument on the draft
    const ingId = h.board.pathways[pwId].ingredients[0].id;
    assert.equal(h.ws.returnIngredientToIdeas(pwId, ingId), true);
    const returned = h.ws.getWorkbenchState().ideas.find((d) => d.title === "Heavy-lift vaccine drone");
    assert.ok(returned);
    assert.equal(returned.arguments.length, 1);
    assert.equal(returned.arguments[0].verdict, "accept");
  });

  it("shows a failed feasibility check instead of a local green or yellow verdict", async () => {
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "assess-feasibility" || mode === "assess-plain" || mode === "assess-pathway-feasibility") {
            return {
              error: "token_limit",
              source: "error",
              message: "The co-inventor hit a snag. Try again in a moment.",
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Ridge Clinic",
      pressure: { "Cold Chain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench();
    h.ws.chooseWorkbenchFlow("quick");
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Heavy-lift vaccine drone",
      howText: "Drones haul insulated vaccine coolers over mountain passes.",
      techId: "drones",
      world: "atoms",
    });
    await flush();
    const draft = h.ws.getWorkbenchState().ideas.find((d) => d.id === idea.id);
    assert.equal(draft.timingFailed, true);
    assert.equal(draft.timingLevel, null);
    assert.match(h.root.innerHTML, /Feasibility check failed/);
    assert.doesNotMatch(draft.timingReason || "", /token_limit/);
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument-draft" data-draft-id="${idea.id}"`),
      false
    );
    assert.match(h.root.innerHTML, /Check failed/);
  });

  it("keeps a thrown feasibility check from becoming a local stretch verdict", async () => {
    const h = harness({
      api: {
        coInvent: async () => {
          throw new Error("network down");
        },
      },
    });
    h.ws.seedFromMission({
      place: "Ridge Clinic",
      pressure: { "Cold Chain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench();
    h.ws.chooseWorkbenchFlow("quick");
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Heavy-lift vaccine drone",
      howText: "Drones haul insulated vaccine coolers over mountain passes.",
      techId: "drones",
      world: "atoms",
    });
    await flush();
    const draft = h.ws.getWorkbenchState().ideas.find((d) => d.id === idea.id);
    assert.equal(draft.timingFailed, true);
    assert.equal(draft.timingLevel, null);
    assert.notEqual(draft.timingLevel, "green");
    assert.notEqual(draft.timingLevel, "yellow");
  });

  it("sends pathway-level accepted arguments into per-idea reassessment", async () => {
    const assessContexts = [];
    const h = harness({
      api: {
        spendArgumentAp: () => ({ ok: true, amount: 1 }),
        coInvent: async (mode, _msg, ctx) => {
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            assessContexts.push(ctx?.acceptedArguments || []);
            return { timing: { level: "yellow", pct: 52, reason: "Range looks stretched." } };
          }
          if (mode === "assess-pathway-feasibility") {
            return { timing: { level: "yellow", pct: 50, reason: "Handoff is thin." } };
          }
          if (mode === "fact-check-argument") {
            return { verdict: "accept", reason: "Verified." };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Ridge Clinic",
      pressure: { "Cold Chain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench();
    h.ws.chooseWorkbenchFlow("quick");
    const first = h.ws.addPlayerWorkbenchIdea({
      title: "Heavy-lift vaccine drone",
      howText: "Drones haul insulated vaccine coolers over mountain passes.",
      techId: "drones",
      world: "atoms",
    });
    const second = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic logbook",
      howText: "Nurses record fridge temperatures on a clipboard.",
      techId: null,
      world: "plain",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(first.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.ws.addIdeaToPathway(second.id, pwId), true);
    await flush();
    const pathwayClaim = "Regional clinics already run cold-chain storage freezers.";
    h.board.arguments["arg-pw"] = {
      id: "arg-pw",
      pathwayId: pwId,
      claim: pathwayClaim,
      verdict: "accept",
      reason: "Verified.",
      pending: false,
    };
    h.board.pathways[pwId].argumentIds.push("arg-pw");
    const ingId = h.board.pathways[pwId].ingredients[0].id;
    assessContexts.length = 0;
    const res = await h.ws.submitArgument({
      kind: "ingredient",
      pathwayId: pwId,
      ingredientId: ingId,
      claim: "Commercial cargo drones already carry 30kg payloads on mountain routes.",
    });
    assert.equal(res?.verdict, "accept");
    assert.ok(
      assessContexts.some((cases) => cases.includes(pathwayClaim)),
      "expected pathway-level accepted argument on ingredient reassessment"
    );
  });

  it("waits for whole-pathway feasibility before a pathway argument and refunds a failed fact-check", async () => {
    let spends = 0;
    let refunds = 0;
    let factChecks = 0;
    const h = harness({
      api: {
        spendArgumentAp: () => {
          spends += 1;
          return { ok: true, amount: 1 };
        },
        refundArgumentAp: () => {
          refunds += 1;
        },
        coInvent: async (mode) => {
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            return { timing: { level: "yellow", pct: 52, reason: "Range looks stretched." } };
          }
          if (mode === "assess-pathway-feasibility") {
            return { timing: { level: "yellow", pct: 50, reason: "Handoff is thin." } };
          }
          if (mode === "fact-check-argument") {
            factChecks += 1;
            throw new Error("fact-check down");
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Ridge Clinic",
      pressure: { "Cold Chain": 3 },
      spotlight: { techId: "drones" },
    });
    h.ws.openWorkbench();
    h.ws.chooseWorkbenchFlow("quick");
    const first = h.ws.addPlayerWorkbenchIdea({
      title: "Heavy-lift vaccine drone",
      howText: "Drones haul insulated vaccine coolers over mountain passes.",
      techId: "drones",
      world: "atoms",
    });
    const second = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic handoff",
      howText: "A nurse meets each drone and moves the cooler into the fridge.",
      techId: null,
      world: "plain",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(first.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.ws.addIdeaToPathway(second.id, pwId), true);
    await flush();
    h.board.pathways[pwId].pathwayTiming = {
      ...(h.board.pathways[pwId].pathwayTiming || {}),
      level: "yellow",
      pct: 50,
      reason: "Handoff is thin.",
      pending: true,
      failed: false,
    };
    const blocked = await h.ws.submitArgument(
      pwId,
      "Regional clinics already run staffed drone handoffs every morning."
    );
    assert.equal(blocked, null);
    assert.equal(spends, 0);
    assert.equal(factChecks, 0);

    h.board.pathways[pwId].pathwayTiming.pending = false;
    const failed = await h.ws.submitArgument(
      pwId,
      "Regional clinics already run staffed drone handoffs every morning."
    );
    assert.equal(failed, null);
    assert.equal(spends, 1);
    assert.equal(refunds, 1);
    assert.equal(factChecks, 1);
    assert.equal(h.board.pathways[pwId].argumentIds.length, 0);
  });

  it("clears selections on undeal and can restore missing siblings on a linked milestone", async () => {
    const h = harness();
    h.ws.seedFromMission({ spotlight: { techId: "drones" } });
    const milestone = resolveTechTrack("drones").milestones.find(
      (m) => !m.isHistoryAnchor && m.useCases.length >= 2
    );
    const [first, second] = milestone.useCases;
    h.ws.toggleMilestone("drones", milestone.id);
    h.click("toggle-use", { "data-id": second.id });
    assert.match(h.root.innerHTML, /🎯 1 Use Case selected/);
    assert.match(h.root.innerHTML, /<p class="ontology-use-description">/);
    assert.doesNotMatch(h.root.innerHTML, /<details class="ontology-use-description">/);
    h.ws.toggleMilestone("drones", milestone.id);
    assert.doesNotMatch(h.root.innerHTML, /1 Use Case selected/);
    assert.equal(h.board.useCases[second.id], undefined);

    h.ws.toggleMilestone("drones", milestone.id);
    h.click("toggle-use", { "data-id": first.id });
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Canal Survey",
      howText: "Drones fly along the main aqueduct and map the damaged sections.",
    });
    await flush();
    assert.ok(h.ws.startPathwayFromIdea(idea.id));
    h.ws.openTechDetail("drones");
    assert.match(h.root.innerHTML, /Used by a Pathway/);
    assert.equal(h.ws.toggleMilestone("drones", milestone.id), false);
    assert.ok(h.board.useCases[second.id]);

    h.click("remove-use", { "data-id": second.id });
    assert.match(h.root.innerHTML, new RegExp(`data-usecase-id="${second.id}"[^>]*>\\+ Pick<\\/button>`));
    assert.equal(h.ws.toggleMilestone("drones", milestone.id), true);
    assert.ok(h.board.useCases[first.id]);
    assert.ok(h.board.useCases[second.id]);
  });

  it("exposes getTourUiState() and expandCard() with repainting for guided tour targets", async () => {
    let resolveSparks;
    const h = harness({
      api: {
        coInvent: async (mode) => {
          if (mode === "idea-sparks") {
            return await new Promise((resolve) => {
              resolveSparks = resolve;
            });
          }
          if (mode === "assess-feasibility") {
            return { timing: { level: "green", reason: "Ready now." } };
          }
          return {};
        },
      },
    });
    const initial = h.ws.getTourUiState();
    assert.deepEqual(initial, {
      pickerOpen: false,
      techModalView: null,
      openChallengerId: null,
      argumentModalOpen: false,
      argumentBusy: false,
      createBusy: false,
      summonBusy: false,
      scoringPending: false,
      sparksCount: 0,
      writeOpen: false,
      draftHowLength: 0,
      focusedTechId: null,
      focusedPathwayId: null,
      workbench: {
        open: false,
        flow: "quick",
        step: "picker",
        diamond: "problem",
        busy: false,
        hmwBrief: "",
        hmwLocked: false,
        ideaCount: 0,
      },
    });

    h.ws.seedFromMission({
      id: "tour-ui-state-quest",
      place: "Quillsand",
      pressure: { "Empty Jars": 3 },
      spotlight: { techId: "drones" },
    });
    assert.equal(h.ws.getTourUiState().focusedTechId, "drones");

    // Tech catalog -> detail view transition in getTourUiState()
    h.ws.openTechCatalog();
    assert.equal(h.ws.getTourUiState().pickerOpen, true);
    assert.equal(h.ws.getTourUiState().techModalView, "catalog");
    h.ws.openTechDetail("drones");
    assert.equal(h.ws.getTourUiState().pickerOpen, true);
    assert.equal(h.ws.getTourUiState().techModalView, "detail");
    h.ws.closeTechModal();
    assert.equal(h.ws.getTourUiState().pickerOpen, false);
    assert.equal(h.ws.getTourUiState().techModalView, null);

    // Adding a tech when no focus is set falls back to first techTrack
    const hNoFocus = harness();
    hNoFocus.ws.seedFromMission({
      id: "tour-ui-nofocus",
      place: "Quillsand",
      pressure: { "Empty Jars": 3 },
    });
    assert.equal(hNoFocus.ws.getTourUiState().focusedTechId, null);
    const drones = resolveTechTrack("drones");
    const reached = drones.milestones.find((m) => m.status === "reached" && m.year <= 2026);
    assert.equal(hNoFocus.ws.dealMilestone("drones", reached.id), true);
    assert.equal(hNoFocus.ws.getTourUiState().focusedTechId, "drones");

    assert.equal(h.ws.dealMilestone("drones", reached.id), true);
    assert.equal(h.ws.getTourUiState().focusedTechId, "drones");

    // In-flight askForIdeas sets createBusy, then populates sparksCount
    const askPromise = h.ws.askForIdeas();
    assert.equal(h.ws.getTourUiState().createBusy, true);
    resolveSparks({
      ideas: [
        { id: "s-tour-1", title: "Tour Spark 1", howText: "Local clinic drone drops sample boxes." },
        { id: "s-tour-2", title: "Tour Spark 2", howText: "Clinic fridge logs bottle temps." },
        { id: "s-tour-3", title: "Tour Spark 3", howText: "Courier relays morning ice packs." },
      ],
    });
    await askPromise;
    assert.equal(h.ws.getTourUiState().createBusy, false);
    assert.equal(h.ws.getTourUiState().sparksCount, 3);

    // Placing a spark updates sparksCount and focusedPathwayId
    assert.equal(h.ws.placeSpark("s-tour-1"), true);
    const afterPlace = h.ws.getTourUiState();
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(afterPlace.sparksCount, 2);
    assert.equal(afterPlace.focusedPathwayId, pwId);

    // Workbench UI state
    h.ws.openWorkbench({ diamond: "problem" });
    h.ws.pickHmwCandidate("How might we deliver cooled vials before dusk?");
    h.ws.lockHmwAndIdeate();
    h.ws.addPlayerWorkbenchDraft({
      title: "Solar Cooler Pod",
      howText: "Clinic packs insulated pods on routine drone flights.",
    });
    assert.deepEqual(h.ws.getTourUiState().workbench, {
      open: true,
      flow: "double-diamond",
      step: "ideate",
      diamond: "solution",
      busy: false,
      hmwBrief: "How might we deliver cooled vials before dusk?",
      hmwLocked: true,
      ideaCount: 1,
    });
    h.ws.closeWorkbench();
    assert.equal(h.ws.getTourUiState().workbench.open, false);

    // expandCard() tracks collapse state accurately
    assert.equal(h.ws.expandCard("tech", "drones"), false);
    assert.equal(h.ws.toggleCardCollapse("tech:drones"), true);
    assert.equal(h.ws.isCardCollapsed("tech", "drones"), true);
    assert.equal(h.ws.expandCard("tech", "drones"), true);
    assert.equal(h.ws.isCardCollapsed("tech", "drones"), false);
  });

  it("renders all emTech capabilities in full-screen detail modal and toggles milestones on click", () => {
    const qkd = {
      id: "qkd-fiber-distance-km",
      techId: "quantum-internet",
      name: "Fiber quantum key distance",
      capability: "Exchange tamper-evident encryption keys over optical fiber.",
      trendSummary: "Twin-field fiber quantum key links reached 1,002 kilometers.",
      hasCurve: true,
      unit: "km",
      compounding: { kind: "cagr", annualRate: 0.17 },
      anchor: { date: "2018", value: 421 },
      domain: { start: 2014, end: 2030 },
      milestones: [
        {
          id: "qkd-1002",
          label: "1,002 km twin-field fiber QKD",
          date: "2023",
          year: 2023,
          value: 1002,
          status: "reached",
          useCases: [
            { title: "Metro hospital key ring", blurb: "Protect clinical links between regional hospitals.", world: "bits" },
          ],
        },
      ],
    };
    const qrng = {
      id: "quantum-random-number-generation",
      techId: "quantum-internet",
      name: "Hardware quantum random numbers",
      capability: "Generate physical randomness from quantum photon fluctuations.",
      trendSummary: "Commercial quantum entropy cards ship for data center and telecom key seeding.",
      hasCurve: false,
      domain: { start: 2024, end: 2029 },
      milestones: [
        {
          id: "qrng-2026",
          label: "Commercial quantum entropy cards ship",
          date: "2026",
          year: 2026,
          status: "reached",
          useCases: [
            { title: "Hardware key seeding", blurb: "Seed municipal encryption keys from quantum photons.", world: "bits" },
          ],
        },
      ],
    };
    const listeners = {};
    const customRoot = {
      innerHTML: "",
      addEventListener(ev, fn) {
        listeners[ev] = fn;
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return true; },
    };
    const h = harness({
      api: {
        $: (sel) => (sel === "#ontology-board" ? customRoot : null),
        getTrends: (techId) => (techId === "quantum-internet" ? [qkd, qrng] : []),
        getMission: () => ({
          ontology: [{
            techId: "quantum-internet",
            capability: "Quest operators issue verified keys from the dockside relay.",
          }],
        }),
      },
    });
    h.ws.seedFromMission({ place: "Test Town", pressure: { Security: 3 } });
    h.ws.openTechDetail("quantum-internet");
    assert.doesNotMatch(customRoot.innerHTML, /data-action="select-trend"/);
    assert.match(customRoot.innerHTML, /data-action="select-capability"/);
    assert.match(customRoot.innerHTML, /Capabilities \(3\)/);
    assert.match(customRoot.innerHTML, /General &amp; Quest/);
    assert.match(customRoot.innerHTML, /Fiber quantum key distance/);
    assert.match(customRoot.innerHTML, /Hardware quantum random numbers/);
    assert.match(customRoot.innerHTML, /Quest operators issue verified keys from the dockside relay/);

    // Switch capability via card click to QRNG trend
    const capBtn = {
      closest: (sel) => (sel === "[data-action]" ? capBtn : null),
      getAttribute: (k) =>
        k === "data-action"
          ? "select-capability"
          : k === "data-tech-id"
            ? "quantum-internet"
            : k === "data-capability-id"
              ? "quantum-random-number-generation"
              : null,
    };
    listeners.click({ target: capBtn });
    assert.match(customRoot.innerHTML, /Generate physical randomness from quantum photon fluctuations/);
    assert.match(customRoot.innerHTML, /Hardware entropy seeding|Quantum key seeding|random/i);

    // Toggle an individual QRNG use case onto board and back off (activates & cleans up its backing milestone on Lane 1)
    const qrngMatch = customRoot.innerHTML.match(
      /data-action="toggle-modal-usecase" data-tech-id="quantum-internet" data-milestone-id="([^"]*qrng-2026[^"]*)" data-usecase-id="([^"]+)"/
    );
    assert.ok(qrngMatch, "expected rendered qrng-2026 use-case toggle button");
    const [, qrngMsId, qrngUcId] = qrngMatch;
    assert.equal(h.ws.toggleModalUseCase("quantum-internet", qrngMsId, qrngUcId), true);
    assert.equal(h.board.techTracks["quantum-internet"].activeMilestoneIds.includes(qrngMsId), true);
    assert.ok(h.board.useCases[qrngUcId]);
    assert.equal(Object.keys(h.board.useCases).length, 1);
    assert.equal(h.ws.toggleModalUseCase("quantum-internet", qrngMsId, qrngUcId), true);
    assert.equal(h.board.techTracks["quantum-internet"].activeMilestoneIds.includes(qrngMsId), false);
    assert.equal(Object.keys(h.board.useCases).length, 0);
  });

  it("filters milestones by capability and keeps unassigned quest milestones", () => {
    const track = {
      activeTrend: { id: "range" },
      milestones: [
        { id: "quest" },
        { id: "km", capabilityId: "range", value: 25 },
        { id: "wh", capabilityId: "energy", value: 15000000 },
      ],
    };
    assert.deepEqual(milestonesForCapability(track).map((m) => m.id), ["quest", "km"]);
    assert.deepEqual(milestonesForCapability({ ...track, milestones: [track.milestones[2]] }), []);
    assert.deepEqual(milestonesForCapability(track, null).map((m) => m.id), ["quest", "km", "wh"]);
  });

  it("uses 11-family catalog without Learn book buttons, and puts About inside emTech detail modal", () => {
    const html = renderOntologyBoard({
      year: 2026,
      tracks: [],
      useCases: [],
      pathways: [],
      crises: [],
      wires: [],
      rules: [],
      pickerOpen: true,
      techModal: { open: true, view: "catalog", familyId: "networks" },
      catalog: [
        { id: "drones", name: "Drones", domain: "mover", world: "atoms", recommended: true, why: "Helps map storms." },
        { id: "networks", name: "Networks", domain: "mover", world: "bits", recommended: false, why: "Connects sensors." },
        { id: "quantum-internet", name: "Quantum Internet", domain: "mover", world: "bits", recommended: false, why: "QKD links." },
      ],
    });
    const pickerStart = html.indexOf('id="ontology-tech-picker"');
    assert.ok(pickerStart >= 0, "expected emTech picker modal to render");
    const pickerHtml = html.slice(pickerStart);
    assert.match(pickerHtml, /data-action="expand-tech-family" data-family-id="networks"/);
    assert.match(pickerHtml, /data-action="pick-tech" data-tech-id="networks"/);
    assert.match(pickerHtml, /data-action="pick-tech" data-tech-id="drones"/);
    assert.doesNotMatch(pickerHtml, /data-action="learn-tech"/);
    assert.doesNotMatch(pickerHtml, /📖/);
  });

  it("renders Ask Co-Inventor label without microphone emojis in Workbench and opens Co-Inventor on click", () => {
    let opened = 0;
    const listeners = {};
    const customRoot = {
      innerHTML: "",
      addEventListener(type, fn) {
        listeners[type] = fn;
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return true; },
    };
    const h = harness({
      api: {
        $: (sel) => (sel === "#ontology-board" ? customRoot : null),
        openCoInventor: () => { opened += 1; },
      },
    });
    h.ws.seedFromMission({ place: "Paddy Step Wells", pressure: { "Clean Water": 3 }, spotlight: { techId: "drones" } });
    assert.doesNotMatch(customRoot.innerHTML, /🎙️/);

    const makeBtn = (action) => ({
      getAttribute: (k) => (k === "data-action" ? action : null),
      closest: (sel) => (sel === "[data-action]" ? { getAttribute: (k) => (k === "data-action" ? action : null) } : null),
    });

    h.ws.chooseWorkbenchFlow("quick");
    assert.match(customRoot.innerHTML, /data-action="ask-co-inventor"[^>]*>💬 Ask Co-Inventor</);
    assert.doesNotMatch(customRoot.innerHTML, /🎙️/);
    listeners.click({ target: makeBtn("ask-co-inventor") });
    assert.equal(opened, 1);
  });

  it("supports Problem → Tech polarity mirroring, 11-family Convergence pop-over, hidden hints, backcast linking, and synchronous tech commit", async () => {
    let billedTechs = [];
    const listeners = {};
    const customRoot = {
      innerHTML: "",
      addEventListener(type, fn) {
        listeners[type] = fn;
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return true; },
    };
    const h = harness({
      api: {
        $: (sel) => (sel === "#ontology-board" ? customRoot : null),
        getMission: () => ({
          place: "Border Clinic",
          spotlight: { techId: "gene-sequencing" },
          suggested: ["gene-sequencing", "battery"],
          suggestedWhy: {
            "gene-sequencing": "Reads swabs in one shift to ease Outbreak.",
            battery: "Keeps clinic power steady.",
          },
          pressure: { Outbreak: 3 },
        }),
        reconcileStackFromBoard: (all) => {
          billedTechs = [...all];
          return { ok: true };
        },
        coInvent: async (mode, _msg, ctx) => {
          h.calls.push(mode);
          if (mode === "assess-feasibility") {
            assert.ok(ctx.backcastCandidates, "expected grounded backcastCandidates on unbound assessment");
            const gs = resolveTechTrack("gene-sequencing");
            const reached = gs.milestones.find((m) => m.status === "reached" && m.year <= 2026);
            return {
              timing: { level: "green", reason: "Portable sequencers run on site in 2026." },
              backcast: {
                techId: "gene-sequencing",
                milestoneId: reached.id,
                useCaseId: reached.useCases?.[0]?.id || null,
                beyondForecasts: false,
              },
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({
      place: "Border Clinic",
      spotlight: { techId: "gene-sequencing" },
      suggested: ["gene-sequencing", "battery"],
      pressure: { Outbreak: 3 },
    });

    // Default polarity is tech-first
    assert.equal(h.ws.getBoardFlow(), "tech-first");
    assert.ok(
      customRoot.innerHTML.indexOf('id="ontology-lane-tech"') <
        customRoot.innerHTML.indexOf('id="ontology-lane-problem"')
    );

    // Flip to Problem → Tech: mirrors lanes in place (Problem first, Tech last)
    assert.equal(h.ws.setBoardFlow("problem-first"), true);
    assert.equal(h.ws.getBoardFlow(), "problem-first");
    assert.ok(
      customRoot.innerHTML.indexOf('id="ontology-lane-problem"') <
        customRoot.innerHTML.indexOf('id="ontology-lane-pathway"')
    );
    assert.ok(
      customRoot.innerHTML.indexOf('id="ontology-lane-pathway"') <
        customRoot.innerHTML.indexOf('id="ontology-lane-use"')
    );
    assert.ok(
      customRoot.innerHTML.indexOf('id="ontology-lane-use"') <
        customRoot.innerHTML.indexOf('id="ontology-lane-tech"')
    );
    assert.match(customRoot.innerHTML, /Frame &amp; Ideate/);

    // Open Crisis in Workbench -> Discover -> Define -> Lock Brief -> Ideate + Pair Techs pop-over
    const crisisId = Object.keys(h.board.crises)[0];
    assert.equal(h.ws.openWorkbenchForCrisis(crisisId), true);
    assert.equal(h.ws.getWorkbenchState().open, true);
    assert.equal(h.ws.getWorkbenchState().step, "discover");

    h.ws.lockHmwAndIdeate("How might we identify outbreaks in one shift at Border Clinic?");
    assert.equal(h.ws.getWorkbenchState().step, "ideate");
    assert.doesNotMatch(customRoot.innerHTML, /class="wb-conv-panel/);

    // Toggle + Add an emTech pop-over open -> 11 families + hint gating
    const convBtn = {
      getAttribute: (k) => (k === "data-action" ? "wb-toggle-add-tech" : null),
      closest: (sel) => (sel === "[data-action]" ? convBtn : null),
    };
    listeners.click({ target: convBtn });
    assert.match(customRoot.innerHTML, /\+ Add an emTech \(11 Families\)/);
    assert.match(customRoot.innerHTML, /💡 Show tech hints/);
    assert.doesNotMatch(customRoot.innerHTML, /wb-conv-chip[^"]*is-rec/);
    h.ws.toggleTechHints();
    assert.match(customRoot.innerHTML, /wb-conv-chip[^"]*is-rec/);
    h.ws.toggleTechHints();

    // Write a completely tech-free idea -> assesses right away in Develop Ideas, then starts Pathway at 0$
    const freeIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Shift Swab Reader",
      howText: "Clinic nurses sequence nasal swabs on a rugged bedside reader in under four hours.",
    });
    assert.equal(freeIdea.techId, null);
    assert.equal(freeIdea.techStatus, "unbound");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(h.ws.startPathwayFromIdea(freeIdea.id), true);
    assert.deepEqual(billedTechs, [], "starting a tech-free pathway must not spend Moves/Budget");

    // Let async assessIngredientFeasibility finish
    await new Promise((r) => setTimeout(r, 20));
    const pwId = Object.keys(h.board.pathways)[0];
    const ing = h.board.pathways[pwId].ingredients[0];
    assert.equal(ing.techId, null, "async backcast never bills or promotes techId silently");
    assert.equal(ing.proposedTechId, "gene-sequencing");
    assert.equal(ing.techStatus, "proposed");
    assert.ok(h.board.techTracks["gene-sequencing"], "backcast adds emTech track to Lane 4");
    assert.ok(Object.keys(h.board.useCases).length >= 1, "backcast populates linked Use Case in Lane 3");
    assert.deepEqual(billedTechs, [], "still 0 async spend before player clicks Commit");

    // Close workbench to inspect mirrored 4-lane circuit: 🎯 badge + reversed trace sentence + Commit button
    h.ws.closeWorkbench();
    assert.match(customRoot.innerHTML, /🎯/);
    assert.match(customRoot.innerHTML, /data-action="commit-proposed-tech"/);
    const traceHtml = formatChainSentence(
      resolveChainHighlight({
        trace: { type: "pathway", id: pwId },
        tracks: [{ techId: "gene-sequencing", name: "Gene Sequencing", milestones: [{ id: ing.linkedMilestoneId, year: 2026, status: "reached", label: ing.linkedMilestoneLabel }] }],
        useCases: Object.values(h.board.useCases),
        pathways: [{ id: pwId, title: "Shift Swab Reader", ingredients: [ing] }],
        crises: Object.values(h.board.crises),
        wires: [{ id: "w-1", pathwayId: pwId, crisisId }],
      }),
      {
        year: 2026,
        boardFlow: "problem-first",
        tracks: [{ techId: "gene-sequencing", name: "Gene Sequencing", milestones: [{ id: ing.linkedMilestoneId, year: 2026, status: "reached", label: ing.linkedMilestoneLabel }] }],
        useCases: Object.values(h.board.useCases),
        pathways: [{ id: pwId, title: "Shift Swab Reader", ingredients: [ing] }],
        crises: Object.values(h.board.crises),
      }
    );
    assert.match(traceHtml.text, /^To address Outbreak, we build Shift Swab Reader/);
    assert.match(traceHtml.text, /unlocked by Gene Sequencing/);

    // 1-click Commit promotes techId and bills synchronously
    assert.equal(h.ws.commitProposedTech(pwId, ing.id), true);
    assert.equal(h.board.pathways[pwId].ingredients[0].techId, "gene-sequencing");
    assert.equal(h.board.pathways[pwId].ingredients[0].techStatus, "committed");
    assert.deepEqual(billedTechs, ["gene-sequencing"]);
  });

  it("shows only matching forecasts in a read-only Predictions tab and deals authored trend milestones", () => {
    let bank = null;
    const h = harness({ api: { getPredictionsBank: () => bank } });
    h.ws.seedFromMission({ place: "Dust Ridge", spotlight: { techId: "ai" } });
    h.year = 2028;
    h.ws.openTechDetail("ai");
    assert.doesNotMatch(h.root.innerHTML, /data-tab="predictions"/);

    const use = { title: "Staff-reviewed form drafts", blurb: "Draft forms for review.", world: "bits" };
    bank = {
      id: "scenario", title: "Scenario bank",
      trends: [{
        id: "form-drafting", techId: "ai", name: "Form drafting",
        capability: "Automated drafts for staff",
        milestones: [{ id: "batch", year: 2029, label: "Drafts whole batches", status: "predicted", useCases: [use] }],
      }],
      predictions: [
        { id: "sta", year: 2027, techIds: ["ai"], headline: "Office shifts change", detail: "A social forecast.",
          attribution: { name: "Research & Analysis" }, sourceNote: "Section I" },
        { id: "stb", year: 2030, techIds: ["ai"], headline: "Clerical hiring falls", detail: "Another social forecast." },
        { id: "stc", year: 2031, techIds: ["solar"], headline: "Solar employment expands", detail: "Unrelated here." },
      ],
    };
    h.ws.paint();
    assert.match(h.root.innerHTML, /data-tab="predictions"[^>]*>🔮 Predictions \(2\)/);
    // Side-loaded bank capability carries an attribution tag in the rail.
    assert.match(h.root.innerHTML, /class="ff-src-tag"[^>]*>🔮 Scenario bank</);
    assert.match(h.root.innerHTML, /class="ff-cap-attr">🔮 From <strong>Scenario bank<\/strong>/);
    // Predictions preview collapses to a one-line link into the Predictions tab.
    assert.match(h.root.innerHTML, /class="ff-ms-predictions-link"[^>]*>🔮 2 predictions from Scenario bank →/);
    assert.doesNotMatch(h.root.innerHTML, /ff-tech-predictions-preview/);
    assert.match(h.root.innerHTML, /Staff-reviewed form drafts/);
    // Rows are collapsed until clicked; clicking the Use Case row expands to show its unlocking milestone without picking.
    assert.doesNotMatch(h.root.innerHTML, /Unlocked by/);
    const batchId = "ms-ai-trend-form-drafting-batch";
    const ucMatch = h.root.innerHTML.match(/data-action="expand-modal-usecase"[^>]*data-usecase-id="([^"]+)"/);
    assert.ok(ucMatch);
    const ucId = ucMatch[1];
    h.click("expand-modal-usecase", { "data-tech-id": "ai", "data-milestone-id": batchId, "data-usecase-id": ucId });
    assert.match(h.root.innerHTML, /Unlocked by <span>~2029 · Drafts whole batches<\/span>/);
    assert.match(h.root.innerHTML, /Source: Scenario bank/);
    assert.match(h.root.innerHTML, new RegExp(`data-uc-row="${ucId}"[\\s\\S]*?aria-expanded="true"`));
    assert.deepEqual(h.board.useCases, {});
    h.click("expand-modal-usecase", { "data-tech-id": "ai", "data-milestone-id": batchId, "data-usecase-id": ucId });
    assert.doesNotMatch(h.root.innerHTML, /Unlocked by/);

    // The shipped default bank counts as built-in: no attribution tag.
    bank = { ...bank, id: "future-forge-default", title: "Future Forge curated foresight" };
    h.ws.paint();
    assert.match(h.root.innerHTML, /Form drafting/);
    assert.doesNotMatch(h.root.innerHTML, /ff-src-tag|ff-cap-attr|🔮 From/);
    bank = { ...bank, id: "scenario", title: "Scenario bank" };

    h.ws.openTechDetail("ai", "predictions");
    const tab = h.root.innerHTML.split('class="ff-tech-predictions-view"')[1];
    assert.match(tab, /Office shifts change[\s\S]*📅 QUEST YEAR: 2028[\s\S]*Clerical hiring falls/);
    assert.match(tab, /Source: Research &amp; Analysis · Section I/);
    assert.doesNotMatch(tab, /Solar employment expands|Pick milestone|toggle-milestone|Unlocks:/);
    assert.equal(h.ws.toggleMilestone("ai", "ms-ai-bank-sta"), false);
    assert.deepEqual(h.board.useCases, {});

    h.ws.openTechDetail("ai", "capabilities");
    const milestoneId = "ms-ai-trend-form-drafting-batch";
    assert.equal(h.ws.toggleMilestone("ai", milestoneId), true);
    assert.ok(h.board.techTracks.ai.activeMilestoneIds.includes(milestoneId));
    assert.ok(Object.values(h.board.useCases).some((item) => item.title === use.title));
  });

  it("keeps the exact granted milestone when the quest overrides its capability trend", () => {
    const bank = { id: "scenario", trends: [{
      id: "packing", techId: "robots", name: "Bank packing",
      milestones: [{ id: "cartons", date: "2029", label: "Bank cartons", status: "predicted",
        useCases: [{ title: "Bank packing case", blurb: "Pack mixed cartons.", world: "atoms" }] }],
    }] };
    const mission = {
      place: "Dust Ridge",
      companion: { exploration: { premise: { mode: "assumed", bankId: bank.id, grants: [
        { trendId: "packing", milestoneId: "cartons", scope: "Cartons", limits: "Supervised packing" },
      ] } } },
      trends: [{ ...bank.trends[0], name: "Quest packing",
        milestones: [{ ...bank.trends[0].milestones[0], label: "Quest cartons", useCases: [] }] }],
    };
    const h = harness({ api: { getPredictionsBank: () => bank, getMission: () => mission } });
    h.ws.seedFromMission(mission);
    assert.deepEqual(h.board.techTracks.robots.activeMilestoneIds, ["ms-robots-grant-packing-cartons"]);
    assert.equal(Object.values(h.board.useCases)[0].title, "Bank packing case");
    h.ws.openTechDetail("robots");
    assert.match(h.root.innerHTML, /Quest packing/);
    h.click("select-capability", { "data-tech-id": "robots", "data-capability-id": "__general__" });
    assert.match(h.root.innerHTML, /Bank packing case/);
  });

  it("seeds an assumed milestone grant and its use cases onto the board", () => {
    const bank = {
      id: "scenario", trends: [{
        id: "packing", techId: "robots", name: "Packing",
        milestones: [{ id: "cartons", date: "2029", label: "Handles mixed cartons", status: "predicted",
          useCases: [{ title: "Mixed-carton packing", blurb: "Pack mixed cartons.", world: "atoms" }] }],
      }],
    };
    const h = harness({ api: { getPredictionsBank: () => bank } });
    h.ws.seedFromMission({ place: "Dust Ridge", companion: { exploration: { premise: {
      mode: "assumed", bankId: bank.id, grants: [{
        trendId: "packing", milestoneId: "cartons", scope: "Cartons", limits: "Supervised packing",
      }],
    } } } });
    const id = "ms-robots-trend-packing-cartons";
    assert.ok(h.board.techTracks.robots.activeMilestoneIds.includes(id));
    assert.equal(Object.values(h.board.useCases).find((item) => item.milestoneId === id).milestoneYear, 2029);
  });
});

describe("co-inventor workshop actions", () => {
  function offer(h, name, args, id = "call") {
    const context = { pathwayInvent: true, workshop: h.ws.getWorkshopToolSnapshot() };
    return resolveWorkshopTool(name, args, context, id).action;
  }

  it("pages inspect_workshop from the live board when the voice snapshot is compact", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const full = h.ws.getWorkshopToolSnapshot();
    const wire = voiceWireContext({ pathwayInvent: true, workshop: full });
    assert.equal(wire.workshop.sections, undefined);
    const action = resolveWorkshopTool(
      "inspect_workshop",
      { section: "milestones", target: "drones" },
      { pathwayInvent: true, workshop: wire.workshop },
      "inspect-live"
    ).action;
    const [result] = h.ws.runWorkshopToolActions([action]);
    assert.equal(result.ok, true);
    assert.equal(result.status, "inspected");
    assert.ok(result.rows.length > 0);
    assert.ok(result.rows.length <= 12);
    assert.ok(result.rows.every((row) => row.techId === "drones"));
    assert.ok(result.rows.every((row) => !row.detail || row.detail.length <= 420));
    if (result.total > 12) assert.equal(result.nextCursor, 12);
  });

  it("exposes early milestone provenance and selects dealt use cases without changing the board", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const forecast = resolveTechTrack("drones").milestones.find((m) => m.year > h.year && m.useCases.length);
    assert.ok(forecast);
    h.ws.dealMilestone("drones", forecast.id);
    const { sections } = h.ws.getWorkshopToolSnapshot();
    const early = sections.use_cases.find(({ milestoneId }) => milestoneId === forecast.id);
    assert.equal(early.early, true);
    const before = h.board;
    const args = { kind: "use_case", id: early.id, selected: true };
    const action = offer(h, "select_workbench_option", args);
    assert.deepEqual(h.ws.runWorkshopToolActions([action]), [{ ok: true, status: "selected" }]);
    assert.equal(h.board, before);
    assert.deepEqual(h.ws.getWorkshopToolSnapshot().sections.overview.selectedUseCaseIds, [early.id]);
    assert.equal(h.ws.runWorkshopToolActions([action])[0].ok, false);
    assert.equal(h.ws.runWorkshopToolActions([offer(h, "select_workbench_option", args, "again")])[0].ok, true);
    assert.deepEqual(h.ws.getWorkshopToolSnapshot().sections.overview.selectedUseCaseIds, [early.id]);
  });

  it("prefills the live field directly, overwrites on request, and invalidates stale proposals after the quest changes", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    h.ws.chooseWorkbenchFlow("quick");
    const input = { value: "", getAttribute: () => "wb-draft-text", classList: { add() {} } };
    const dialog = { id: "ontology-workbench-modal", querySelector: () => input };
    h.root.querySelectorAll = (selector) => selector.includes('aria-modal') ? [dialog] : [];
    const draft = offer(h, "prefill_workbench_draft", { field: "idea", text: "Map runoff where fields drain into a well." });
    assert.equal(h.ws.runWorkshopToolActions([draft])[0].status, "prefilled");
    assert.equal(input.value, draft.args.text);
    assert.deepEqual(h.ws.getWorkbenchState().ideas, []);
    const later = offer(h, "prefill_workbench_draft", { field: "idea", text: "Flag the broken sluices for repair." }, "later");
    assert.equal(h.ws.runWorkshopToolActions([later])[0].status, "prefilled");
    assert.equal(input.value, later.args.text);
    h.root.querySelectorAll = () => [];
    h.ws.seedFromMission({ pressure: { "Clean Water": 4 } });
    assert.equal(h.ws.runWorkshopToolActions([later])[0].error, "stale_workshop");
  });

  it("executes full 4-lane co-inventor chain: add emTech, draft use case, stage Workbench invention, promote to Pathway, describe, and plug into Crisis", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const crisisId = Object.keys(h.board.crises)[0];
    const snap = h.ws.getWorkshopToolSnapshot();
    const ctx = { pathwayInvent: true, workshop: snap };

    const actions = [
      resolveWorkshopTool("select_emtech", { action: "add", techId: "battery" }, ctx, "c1").action,
      resolveWorkshopTool("draft_use_case", {
        title: "All-day paddy runoff patrols",
        blurb: "Long-endurance battery pack keeps small monitoring drones flying across all lower paddies.",
        techId: "battery",
      }, ctx, "c2").action,
      resolveWorkshopTool("draft_invention", {
        title: "Battery Runoff Patrol",
        howText: "Battery packs keep lightweight drones flying long enough to map every sluice after heavy rain as a pilot.",
        techId: "battery",
        useCaseIds: ["$last_use_case"],
      }, ctx, "c3").action,
      resolveWorkshopTool("make_connection", {
        kind: "start_pathway",
        ideaId: "$last_idea",
      }, ctx, "c4").action,
      resolveWorkshopTool("draft_pathway_description", {
        pathwayId: "$last_pathway",
        howText: "Battery-backed drones fly after each storm to map fertilizer runoff so keepers can close sluices before wells foul.",
      }, ctx, "c5").action,
      resolveWorkshopTool("make_connection", {
        kind: "plug_pathway",
        pathwayId: "$last_pathway",
        crisisId,
      }, ctx, "c6").action,
    ];

    const results = h.ws.runWorkshopToolActions(actions);
    assert.equal(results.every((r) => r.ok), true, JSON.stringify(results));
    assert.equal(results[0].status, "tech_added");
    assert.equal(results[1].status, "use_case_drafted");
    assert.equal(results[2].status, "invention_drafted");
    assert.equal(results[3].status, "connected");
    assert.equal(results[4].status, "pathway_updated");
    assert.equal(results[5].status, "connected");

    assert.ok(h.board.techTracks.battery);
    const uc = h.board.useCases[results[1].useCaseId];
    assert.equal(uc.title, "All-day paddy runoff patrols");
    assert.equal(uc.origin, "custom");
    const pw = h.board.pathways[results[3].pathwayId];
    assert.ok(pw);
    assert.equal(pw.ingredients[0].useCaseIds.includes(uc.id), true);
    assert.match(pw.customHow, /Battery-backed drones/);
    assert.ok(Object.values(h.board.wires).some((w) => w.pathwayId === pw.id && w.crisisId === crisisId));
    const afterSnap = h.ws.getWorkshopToolSnapshot();
    assert.ok(afterSnap.sections.activity.length > 0);
  });

  it("supports problem-first unbound invention drafting, flow switching, and later emTech binding", () => {
    const h = harness();
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const ctx = { pathwayInvent: true, workshop: h.ws.getWorkshopToolSnapshot() };
    const actions = [
      resolveWorkshopTool("select_emtech", { action: "set_flow", flow: "problem-first" }, ctx, "p1").action,
      resolveWorkshopTool("draft_invention", {
        title: "Early Nitrate Alert",
        howText: "Automatically warn well keepers whenever nitrate runoff spikes in lower sluices before drinking water is fouled.",
        unboundTech: true,
      }, ctx, "p2").action,
      resolveWorkshopTool("make_connection", {
        kind: "start_pathway",
        ideaId: "$last_idea",
      }, ctx, "p3").action,
      resolveWorkshopTool("make_connection", {
        kind: "bind_tech",
        techId: "iot",
        pathwayId: "$last_pathway",
      }, ctx, "p4").action,
    ];
    const results = h.ws.runWorkshopToolActions(actions);
    assert.equal(results.every((r) => r.ok), true, JSON.stringify(results));
    assert.equal(h.ws.getBoardFlow(), "problem-first");
    const pw = h.board.pathways[results[2].pathwayId];
    assert.equal(pw.ingredients[0].techId, "iot");
    assert.equal(pw.ingredients[0].techStatus, "committed");
    assert.ok(h.board.techTracks.iot);
  });

  it("never docks AI Co-Inventor inside the Workbench, assesses player ideas immediately, blocks red ideas & red pathways, and passes per-idea R&D into whole-pathway assessment", async () => {
    let rdSpends = 0;
    const syncedRdCounts = [];
    const pathwayEvalPayloads = [];
    let nextPathwayVerdict = {
      level: "red",
      pct: 28,
      reason: "The two ideas do not share a concrete operational handoff yet.",
    };
    const h = harness({
      api: {
        spendRdMint: () => {
          rdSpends += 1;
          return { ok: true };
        },
        syncRdCount: (count) => syncedRdCounts.push(count),
        coInvent: async (mode, _msg, ctx) => {
          h.calls.push(mode);
          if (mode === "workbench-lens") {
            return {
              ideas: [
                {
                  id: "ai-idea-1",
                  title: "Operator Checklist Tablet",
                  howText: "Shift crew reviews furnace alerts on a rugged local tablet before opening valves.",
                  techId: "iot",
                  world: "split",
                },
              ],
            };
          }
          if (mode === "assess-feasibility") {
            if (/solves everything/i.test(ctx.inventionHow || "")) {
              return {
                timing: {
                  level: "red",
                  pct: 25,
                  reason: "General superintelligence solving everything is not demonstrated in 2026.",
                },
              };
            }
            return {
              timing: {
                level: "yellow",
                pct: 52,
                reason: "Workstation rig works locally but needs clear cooling and power limits.",
              },
            };
          }
          if (mode === "assess-pathway-feasibility") {
            pathwayEvalPayloads.push(ctx.pathway);
            return { timing: { ...nextPathwayVerdict } };
          }
          return {};
        },
      },
    });

    h.ws.seedFromMission({
      place: "Port Talbot, Wales",
      pressure: { "Furnace Stability": 3 },
      spotlight: { techId: "iot" },
    });
    h.ws.chooseWorkbenchFlow("quick");

    // 1. Workbench NEVER renders top-docked AI Co-Inventor container
    assert.doesNotMatch(h.root.innerHTML, /data-workbench-chat/);

    // 2. AI-generated ideas are assessed on their own before they can enter a pathway
    const [aiIdea] = await h.ws.dealWorkbenchAiIdeas("focused");
    assert.equal(aiIdea.timingLevel, "yellow");
    assert.equal(aiIdea.timingPending, false);
    assert.equal(h.calls.includes("assess-feasibility"), true);

    // 3. Player-written ideas are assessed immediately in Develop Ideas; red ideas are blocked
    const redIdea = h.ws.addPlayerWorkbenchIdea({
      title: "AI solves everything",
      howText: "AI solves everything across the furnace automatically.",
      techId: "ai",
    });
    const yellowIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Strong local workstation",
      howText: "A rugged control-room PC runs local thermal models on site.",
      techId: "computing",
    });
    await flush();
    await flush();

    h.ws.setWorkbenchIdeasFilter("all");
    assert.match(h.root.innerHTML, /General superintelligence solving everything is not demonstrated/);
    assert.match(h.root.innerHTML, /Blocked \(Red\)/);
    assert.equal(h.ws.startPathwayFromIdea(redIdea.id), false, "red idea blocked from entering pathway");

    // 4. Rolling per-idea R&D on a draft charges budget and discarding it frees budget
    const origRandom = Math.random;
    Math.random = () => 0.99; // rolls 2x factor
    try {
      assert.equal(h.ws.rollRdOnDraft(redIdea.id), true);
      assert.equal(rdSpends, 1);
      assert.equal(syncedRdCounts.at(-1), 1);
      // 25% * 2 = 50% (yellow) -> unblocked!
      assert.equal(h.ws.deleteWorkbenchIdea(redIdea.id), true);
      assert.equal(syncedRdCounts.at(-1), 0, "discarding R&D draft frees reversible budget");
    } finally {
      Math.random = origRandom;
    }

    // 5. Promote yellowIdea + aiIdea into one Pathway -> triggers whole-pathway feasibility
    assert.equal(h.ws.startPathwayFromIdea(yellowIdea.id), true);
    const [pwId] = Object.keys(h.board.pathways);
    assert.equal(h.ws.addIdeaToPathway(aiIdea.id, pwId), true);
    await flush();
    await flush();

    assert.equal(pathwayEvalPayloads.length, 1);
    assert.equal(pathwayEvalPayloads[0].ingredients.length, 2);

    // Deliver & Score shows each idea's own assessment AND whole-pathway feasibility, with NO pathway-level R&D button
    h.ws.openPathwayDetail(pwId);
    assert.match(h.root.innerHTML, /Pathway Feasibility/);
    assert.match(h.root.innerHTML, /The two ideas do not share a concrete operational handoff yet/);
    assert.match(h.root.innerHTML, /Workstation rig works locally/);
    assert.match(h.root.innerHTML, /needs clear cooling and power limits/);
    assert.doesNotMatch(h.root.innerHTML, /data-action="tool-rd"/);
    assert.match(h.root.innerHTML, /data-action="tool-rd-ingredient"/);

    // 6. Red whole-pathway feasibility blocks plugging into Target Crises
    const crisisId = Object.keys(h.board.crises)[0];
    assert.equal(await h.ws.plug(pwId, crisisId), false, "red pathway cannot plug into crises");
    assert.match(h.root.innerHTML, /ff-deliver-plug-blocked/);

    // 7. Rolling R&D on the yellow ingredient re-assesses whole pathway with rdBoost context & unblocks crisis plugging
    nextPathwayVerdict = {
      level: "green",
      pct: 84,
      reason: "R&D-hardened workstation feeds verified alerts to the shift tablet cleanly.",
    };
    const yellowIngId = h.board.pathways[pwId].ingredients[0].id;
    Math.random = () => 0.99; // 2x
    try {
      assert.equal(await h.ws.rollRdOnIngredient(pwId, yellowIngId), true);
    } finally {
      Math.random = origRandom;
    }
    assert.equal(pathwayEvalPayloads.length, 2);
    assert.equal(pathwayEvalPayloads[1].ingredients[0].rdBoost.factor, 2);
    assert.equal(await h.ws.plug(pwId, crisisId), true, "green whole-pathway unlocks crisis plugging");
  });

  it("under decisionsApiOnly: hides AI deal/co-inventor controls, skips challengers, uses Jev tags directly, and fails closed on draft & pathway errors", async () => {
    let failDraft = true;
    let failPathway = true;
    const pathwayPayloads = [];
    const h = harness({
      decisionsApiOnly: true,
      api: {
        openCoInventor: () => {},
        spendRdMint: () => ({ ok: true }),
        coInvent: async (mode, _msg, ctx) => {
          h.calls.push(mode);
          if (mode === "assess-feasibility") {
            if (failDraft) {
              return { source: "error", error: "decisions_api_unavailable", message: "Assessment unavailable — retry" };
            }
            if (/solves everything/i.test(ctx?.inventionHow || "")) {
              return { source: "typesafe", timing: { level: "red", pct: 20, reasonCode: "not_possible", reason: "Not possible" } };
            }
            return { source: "typesafe", timing: { level: "green", pct: 86, reasonCode: "possible_in_year", reason: "Possible in this year" } };
          }
          if (mode === "assess-pathway-feasibility") {
            pathwayPayloads.push(ctx?.pathway);
            if (failPathway) {
              return { source: "error", error: "decisions_api_unavailable", message: "Assessment unavailable — retry" };
            }
            return {
              source: "typesafe",
              timing: {
                level: "green",
                pct: 86,
                reasonCode: "coherent_in_year",
                reason: "Combined pathway is feasible in this year",
              },
            };
          }
          if (mode === "evaluate-convergence") {
            return { source: "typesafe", pairs: [] };
          }
          if (mode === "score-pathway") {
            return {
              source: "typesafe",
              crisisDelta: { local: -2 },
              crisisReasons: { local: "Strong relief" },
              crisisReasonCodes: { local: "strong_relief" },
              concerns: {},
            };
          }
          return {};
        },
      },
    });
    try {
      clearCaptainLog();
      h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, winMax: { "Clean Water": 1 } });
      h.ws.chooseWorkbenchFlow("quick");
      // Workbench AI buttons, top-docked chat, and Ask Co-Inventor are absent
      assert.equal(h.root.innerHTML.includes('data-action="ask-co-inventor"'), false);
      assert.equal(h.root.innerHTML.includes('data-action="wb-deal-ai"'), false);
      assert.equal(h.root.innerHTML.includes("data-workbench-chat"), false);

      // Fail-closed timing error on custom idea in Develop Ideas blocks starting a Pathway
      const idea = h.ws.addPlayerWorkbenchIdea({
        techId: "solar",
        howText: "Solar PV powers village pump filters.",
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.ok(idea.timingError);
      assert.equal(h.ws.startPathwayFromIdea(idea.id), false, "errored draft must block pathway start");
      assert.ok(h.root.innerHTML.includes('data-action="retry-draft-timing"'));

      // Retry draft succeeds with predefined Jev tags, allowing pathway start
      failDraft = false;
      h.click("retry-draft-timing", { "data-draft-id": idea.id });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(idea.timingError, null);
      assert.equal(idea.timingReason, "Possible in this year");

      // Red Jev draft is blocked from entering a pathway
      const redIdea = h.ws.addPlayerWorkbenchIdea({
        techId: "ai",
        howText: "AI solves everything across the village automatically.",
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(redIdea.timingLevel, "red");
      assert.equal(h.ws.startPathwayFromIdea(redIdea.id), false, "red Jev idea must stay blocked");

      // Second green idea + first idea combine into a pathway -> triggers Jev assess-pathway-feasibility
      const pumpIdea = h.ws.addPlayerWorkbenchIdea({
        techId: "battery",
        howText: "LFP battery banks store daytime solar output for night pumping.",
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
      const pwId = Object.keys(h.board.pathways)[0];
      assert.ok(pwId);
      assert.equal(h.ws.addIdeaToPathway(pumpIdea.id, pwId), true);
      await new Promise((r) => setTimeout(r, 20));

      // Whole-pathway Jev failure fails closed, shows retry-timing, and blocks crisis plugging
      assert.ok(h.board.pathways[pwId].pathwayTiming?.error);
      assert.ok(h.root.innerHTML.includes('data-action="retry-timing"'));
      const crisisId = Object.keys(h.board.crises)[0];
      assert.equal(await h.ws.plug(pwId, crisisId), false, "errored whole-pathway must block plugging");

      // Retry whole-pathway assessment succeeds -> unlocks crisis plugging & holds without challengers
      failPathway = false;
      h.click("retry-timing", { "data-pathway-id": pwId });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(h.board.pathways[pwId].pathwayTiming?.error, null);
      assert.equal(h.board.pathways[pwId].pathwayTiming?.level, "green");
      assert.equal(pathwayPayloads.length, 2);

      assert.equal(await h.ws.plug(pwId, crisisId), true);
      assert.equal(h.ws.boardHolds(), true);

      // Captain's Log records both player actions and settled Jev assessments
      const actions = listCaptainLog({ filter: "action" });
      const assessments = listCaptainLog({ filter: "assessment" });
      assert.ok(actions.length >= 2, `expected >= 2 logged actions, got ${actions.length}`);
      assert.ok(assessments.length >= 2, `expected >= 2 logged assessments, got ${assessments.length}`);
      assert.ok(assessments.some((e) => e.detail.includes("Possible in this year")));
      assert.ok(assessments.some((e) => e.detail.includes("Combined pathway is feasible in this year")));
      assert.ok(assessments.some((e) => e.detail.includes("Strong relief")));

      // Opening Workbench Deliver omits AI chat dock, pathway-level R&D, and AI image placeholder boxes
      h.click("open-pathway-detail", { "data-pathway-id": pwId });
      assert.equal(h.root.innerHTML.includes("data-workbench-chat"), false);
      assert.equal(h.root.innerHTML.includes('data-action="tool-rd"'), false);
      assert.equal(h.root.innerHTML.includes('data-action="tool-rd-ingredient"'), true);
      assert.equal(h.root.innerHTML.includes("wb-inv-art-box"), false);
      assert.equal(h.root.innerHTML.includes("wb-idea-thumb"), false);
      assert.equal(h.root.innerHTML.includes("ontology-art-strip"), false);

      // Summon challenger is a no-op under decisionsApiOnly
      await h.ws.summonNextChallenger();
      assert.equal(Object.keys(h.board.challengers || {}).length, 0);
      assert.equal(h.calls.includes("pose-challenge"), false);
      assert.equal(h.calls.includes("idea-sparks"), false);
    } finally {
      GAME.decisionsApiOnly = true;
    }
  });

  it("under decisionsApiOnly: roadblock AI does not draft or judge, and a failed convergence check stays visible", async () => {
    const toasts = [];
    const h = harness({
      decisionsApiOnly: true,
      api: {
        flashToast: (message) => toasts.push(String(message)),
        coInvent: async (mode) => {
          h.calls.push(mode);
          if (mode === "evaluate-convergence") {
            return {
              source: "error",
              error: "decisions_api_unavailable",
              message: "Convergence check unavailable — retry",
            };
          }
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            return {
              source: "typesafe",
              timing: { level: "green", reasonCode: "possible_in_year", reason: "Possible in this year" },
            };
          }
          if (mode === "assess-pathway-feasibility") {
            return {
              source: "typesafe",
              timing: {
                level: "green",
                reasonCode: "coherent_in_year",
                reason: "Combined pathway is feasible in this year",
              },
            };
          }
          return {
            source: "error",
            error: "decisions_api_mode_disabled",
            message: `Mode "${mode}" is disabled under FF_DECISIONS_API_ONLY.`,
          };
        },
      },
    });
    try {
      clearCaptainLog();
      h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, winMax: { "Clean Water": 1 } });
      const solar = h.ws.addPlayerWorkbenchIdea({
        techId: "solar",
        howText: "Solar PV powers the village pump filters.",
      });
      const nuclear = h.ws.addPlayerWorkbenchIdea({
        techId: "nuclear",
        howText: "A sealed nuclear battery keeps the night pumps running.",
      });
      await flush();
      assert.equal(h.ws.startPathwayFromIdea(solar.id), true);
      assert.equal(h.ws.addIdeaToPathway(nuclear.id), true);
      await new Promise((r) => setTimeout(r, 30));
      const pwId = Object.keys(h.board.pathways)[0];
      assert.ok(h.calls.includes("evaluate-convergence"));
      assert.match(h.board.pathways[pwId].convergenceError, /Convergence check unavailable/);
      assert.match(h.root.innerHTML, /data-action="retry-convergence"/);
      assert.equal(h.calls.includes("chat"), false);
      assert.equal(h.calls.includes("judge-challenge"), false);

      h.board.challengers = {
        ch1: {
          id: "ch1",
          angle: "stakeholder",
          pathwayId: pwId,
          wireId: "wire-1",
          speech: "Who pays?",
          question: "Who pays for year one?",
          lamp: "red",
        },
      };
      h.click("roadblock-draft-ai", { "data-challenger-id": "ch1" });
      h.click("roadblock-submit", { "data-challenger-id": "ch1" });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(h.calls.includes("chat"), false);
      assert.equal(h.calls.includes("judge-challenge"), false);
      assert.equal(h.board.challengers.ch1.answerQuality ?? null, null);
      assert.equal(h.root.innerHTML.includes("disabled under FF_DECISIONS_API_ONLY"), false);
      assert.ok(toasts.some((t) => /AI drafts are off/.test(t)));
      assert.ok(toasts.some((t) => /Challenger judging is off/.test(t)));
    } finally {
      GAME.decisionsApiOnly = true;
    }
  });

  it("lets players add proof on a Yellow/Red Develop idea, re-assesses it to Green, and carries the accepted case into Deliver and back on Break Apart", async () => {
    const seenFeasibilityContexts = [];
    const h = harness({
      api: {
        coInvent: async (mode, _msg, ctx) => {
          if (mode === "assess-feasibility") {
            seenFeasibilityContexts.push(ctx);
            const hasProof = Array.isArray(ctx?.acceptedArguments) && ctx.acceptedArguments.length > 0;
            return {
              source: "typesafe",
              timing: hasProof
                ? { level: "green", reasonCode: "possible_in_year", reason: "Possible in 2026" }
                : {
                    level: "red",
                    reasonCode: "too_early",
                    reason: "Too early — relies on 'First SMR fleets online' (2032)",
                  },
            };
          }
          if (mode === "fact-check-argument") {
            return {
              source: "typesafe",
              verdict: "accept",
              reasonCode: "accepted_verified",
              reason: "Accepted player case — applied to this invent",
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Grid Outages": 3 } });
    h.ws.openWorkbench();
    h.ws.setWorkbenchStep("ideate");

    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Compact Microreactor",
      techId: "nuclear",
      world: "atoms",
      howText: "Factory-built microreactor powers the coastal clinic microgrid.",
    });
    await flush();

    // Red idea in Develop is blocked from starting a Pathway AND shows ⚖️ Add proof right on the Develop card
    assert.ok(
      h.root.innerHTML.includes(`data-action="tool-argument-draft" data-draft-id="${idea.id}"`)
    );
    assert.equal(h.ws.startPathwayFromIdea(idea.id), false);

    // Click Add proof in Develop and submit a concrete factual case
    h.click("tool-argument-draft", { "data-draft-id": idea.id });
    assert.match(h.root.innerHTML, /Add factual case \/ proof/);
    assert.match(h.root.innerHTML, /name="targetKind" value="draft"/);

    const res = await h.ws.submitArgument(
      { kind: "draft", draftId: idea.id },
      "A licensed 5 MW commercial microreactor pilot already operates at a remote industrial site in 2026."
    );
    await flush();
    assert.equal(res?.verdict, "accept");
    assert.equal(seenFeasibilityContexts.length, 2);
    assert.equal(seenFeasibilityContexts[1].acceptedArguments?.length, 1);

    // Re-assessed draft turned Green -> can now start Pathway and inherits the accepted case into Deliver
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.board.pathways[pwId].ingredients[0].argumentIds.length, 1);
    h.ws.setWorkbenchStep("deliver");
    assert.match(h.root.innerHTML, /licensed 5 MW commercial microreactor/);

    // Breaking apart preserves the accepted case back on the Develop card
    h.click("wb-break-pathway", { "data-pathway-id": pwId });
    await flush();
    assert.equal(Object.keys(h.board.pathways).length, 0);
    assert.match(h.root.innerHTML, /licensed 5 MW commercial microreactor/);
  });

  it("reassesses one idea with its own proof and pathway proof, not a sibling's case", async () => {
    const seen = [];
    const h = harness({
      api: {
        coInvent: async (mode, _msg, ctx) => {
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            seen.push(ctx?.acceptedArguments || []);
            return {
              source: "typesafe",
              timing: { level: "yellow", reasonCode: "partial", reason: "Partial stretch" },
            };
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const first = h.ws.addPlayerWorkbenchIdea({
      title: "Storage bank",
      techId: "battery",
      world: "atoms",
      howText: "A 40 kWh LFP bank covers the clinic through the night.",
    });
    const second = h.ws.addPlayerWorkbenchIdea({
      title: "Roof array",
      techId: "solar",
      world: "atoms",
      howText: "Rooftop PV covers the clinic roof and feeds the bank.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(first.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.ws.addIdeaToPathway(second.id, pwId), true);
    const [ingA, ingB] = h.board.pathways[pwId].ingredients;
    h.board.arguments["arg-sib"] = {
      id: "arg-sib",
      pathwayId: pwId,
      ingredientId: ingB.id,
      claim: "Commercial PV inverters are standard hardware in 2026.",
      verdict: "accept",
      reason: "ok",
      pending: false,
    };
    ingB.argumentIds = ["arg-sib"];
    h.board.arguments["arg-pw"] = {
      id: "arg-pw",
      pathwayId: pwId,
      claim: "Combined storage-plus-PV plants are operating in 2026.",
      verdict: "accept",
      reason: "ok",
      pending: false,
    };
    h.board.pathways[pwId].argumentIds = ["arg-pw"];
    await flush();
    await flush();
    seen.length = 0;
    h.click("retry-ingredient-timing", {
      "data-pathway-id": pwId,
      "data-ingredient-id": ingA.id,
    });
    await flush();
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0], ["Combined storage-plus-PV plants are operating in 2026."]);
  });

  it("refuses an ingredient case while that idea's feasibility is in error, and refunds a failed check", async () => {
    const toasts = [];
    let charges = 0;
    let refunds = 0;
    let factChecks = 0;
    const h = harness({
      api: {
        flashToast: (msg) => toasts.push(String(msg || "")),
        spendArgumentAp: () => {
          charges += 1;
          return { ok: true, amount: 1 };
        },
        refundArgumentAp: () => {
          refunds += 1;
        },
        coInvent: async (mode) => {
          if (mode === "assess-feasibility" || mode === "assess-plain") {
            return {
              source: "typesafe",
              timing: { level: "yellow", reasonCode: "partial", reason: "Partial stretch" },
            };
          }
          if (mode === "fact-check-argument") {
            factChecks += 1;
            throw new Error("Assessment unavailable — retry");
          }
          return {};
        },
      },
    });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 } });
    const settled = h.ws.addPlayerWorkbenchIdea({
      title: "Storage bank",
      techId: "battery",
      world: "atoms",
      howText: "A 40 kWh LFP bank covers the clinic through the night.",
    });
    const waiting = h.ws.addPlayerWorkbenchIdea({
      title: "Roof array",
      techId: "solar",
      world: "atoms",
      howText: "Rooftop PV covers the clinic roof and feeds the bank.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(settled.id), true);
    const pwId = Object.keys(h.board.pathways)[0];
    assert.equal(h.ws.addIdeaToPathway(waiting.id, pwId), true);
    const errored = h.board.pathways[pwId].ingredients[1];
    errored.timingLevel = null;
    errored.timingError = "Assessment unavailable — retry";
    errored.timingPending = false;

    const blocked = await h.ws.submitArgument(
      { kind: "ingredient", pathwayId: pwId, ingredientId: errored.id },
      "Commercial rooftop PV already feeds clinic microgrids in 2026."
    );
    assert.equal(blocked, null);
    assert.equal(charges, 0);
    assert.equal(factChecks, 0);
    assert.ok(toasts.some((t) => /feasibility check/.test(t)));

    const settledIng = h.board.pathways[pwId].ingredients[0];
    const failed = await h.ws.submitArgument(
      { kind: "ingredient", pathwayId: pwId, ingredientId: settledIng.id },
      "Utility LFP packs already ship under $100/kWh in 2026."
    );
    assert.equal(failed, null);
    assert.equal(charges, 1);
    assert.equal(factChecks, 1);
    assert.equal(refunds, 1);
    assert.equal(
      (h.board.pathways[pwId].ingredients[0].argumentIds || []).includes(undefined),
      false
    );
    assert.equal(
      Object.values(h.board.arguments || {}).some((a) => /LFP packs/.test(a.claim || "")),
      false
    );

    errored.timingLevel = "yellow";
    errored.timingError = null;
    h.board.pathways[pwId].customHow = "Combined storage and rooftop workflow.";
    h.board.pathways[pwId].pathwayTiming = {
      level: "yellow",
      error: "Assessment unavailable — retry",
      pending: false,
    };
    h.ws.restoreFromBoard(h.board);
    h.ws.openWorkbench();
    h.ws.setWorkbenchStep("deliver");
    assert.equal(
      h.root.innerHTML.includes(`data-action="tool-argument" data-pathway-id="${pwId}"`),
      false
    );
  });

  it("shows Use Cases in the emTech modal right pane, scopes capabilities cleanly, lets players pick individual Use Cases, and streamlines Lane 2 cards", async () => {
    const bank = {
      id: "future-forge-default",
      title: "Default foresight",
      trends: [
        {
          id: "ai-flops",
          techId: "ai",
          name: "Frontier training compute",
          capability: "Scale of frontier model training",
          trendSummary: "Compounds rapidly.",
          milestones: [
            {
              id: "m-2020",
              date: "2020",
              label: "GPT-3 scale",
              status: "reached",
              useCases: [{ title: "General text drafting", blurb: "Draft summaries and emails.", world: "bits" }],
            },
            {
              id: "m-2026",
              date: "2026",
              label: "2026 frontier",
              status: "reached",
              useCases: [{ title: "Multimodal copilots", blurb: "Work across docs and images.", world: "bits" }],
            },
            {
              id: "m-2028",
              date: "2028",
              label: "Next-order training",
              status: "predicted",
              useCases: [{ title: "Scientific sim partners", blurb: "Verify long plans.", world: "bits" }],
            },
          ],
        },
        {
          id: "ai-other",
          techId: "ai",
          name: "Clinical AI validation",
          capability: "Hospital diagnostics",
          trendSummary: "Clinical checks.",
          milestones: [
            {
              id: "c-2025",
              date: "2025",
              label: "Triage pilots",
              status: "reached",
              useCases: [{ title: "Radiology triage", blurb: "Flag urgent scans.", world: "bits" }],
            },
          ],
        },
      ],
    };

    const mission = {
      place: "Riverport",
      pressure: { "Clean Water": 3 },
      ontology: [
        {
          techId: "ai",
          capability: "Local civic assistants",
          milestones: [
            {
              id: "ms-ai-quest-2026",
              year: 2026,
              label: "City launches local AI pilot",
              status: "reached",
              useCases: [{ title: "Civic intake desk", blurb: "Translate resident requests.", world: "bits" }],
            },
          ],
        },
      ],
    };

    const h = harness({ api: { getPredictionsBank: () => bank, getMission: () => mission } });
    h.ws.seedFromMission(mission);
    h.ws.openTechDetail("ai", "capabilities");

    // Quest override puts General & Quest first and selected by default (showing only quest + catalog use cases, not trend use cases)
    assert.match(h.root.innerHTML, /<h4>Use Cases<\/h4>/);
    assert.match(h.root.innerHTML, /General &amp; Quest/);
    assert.match(h.root.innerHTML, /Civic intake desk/);
    assert.doesNotMatch(h.root.innerHTML, /General text drafting/);
    assert.doesNotMatch(h.root.innerHTML, /Radiology triage/);

    // Switch to Frontier training compute: shows ONLY that trend's cumulative Use Cases (2020 + 2026 above QUEST YEAR, ~2028 below)
    h.click("select-capability", { "data-tech-id": "ai", "data-capability-id": "ai-flops" });
    assert.match(h.root.innerHTML, /General text drafting[\s\S]*Multimodal copilots[\s\S]*QUEST YEAR: 2026[\s\S]*~2028[\s\S]*Scientific sim partners/);
    assert.doesNotMatch(h.root.innerHTML, /Civic intake desk/);
    assert.doesNotMatch(h.root.innerHTML, /Radiology triage/);

    // Clicking a chart/timeline milestone dot expands its Use Case without picking it
    const m2020 = "ms-ai-trend-ai-flops-m-2020";
    const m2028 = "ms-ai-trend-ai-flops-m-2028";
    assert.equal(h.ws.inspectMilestoneUseCase("ai", m2028), true);
    assert.match(h.root.innerHTML, /Unlocked by <span>~2028 · Next-order training<\/span>/);
    assert.deepEqual(h.board.useCases, {});

    // Picking ONE Use Case (General text drafting) adds ONLY that Use Case to Lane 2 and ONLY its backing milestone (m2020) to Lane 1
    const uc2020Match = h.root.innerHTML.match(
      new RegExp(`data-action="toggle-modal-usecase" data-tech-id="ai" data-milestone-id="${m2020}" data-usecase-id="([^"]+)"`)
    );
    assert.ok(uc2020Match);
    const uc2020Id = uc2020Match[1];
    assert.equal(h.ws.toggleModalUseCase("ai", m2020, uc2020Id), true);
    assert.deepEqual(h.board.techTracks.ai.activeMilestoneIds, [m2020]);
    assert.deepEqual(Object.keys(h.board.useCases), [uc2020Id]);

    // Close modal and check streamlined Lane 2 card: Title + Description, NO redundant source header, world badge footer, or Use -> CTA
    h.ws.closeTechModal();
    assert.match(h.root.innerHTML, /<strong>General text drafting<\/strong>/);
    assert.match(h.root.innerHTML, /<p class="ontology-use-description">Draft summaries and emails\.<\/p>/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-use-source/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-use-cta/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-use-foot/);

    // Link that Use Case to a Pathway -> un-picking it is blocked; unlinking or un-picking an unlinked Use Case cleans up its Lane 1 milestone
    h.click("toggle-use", { "data-id": uc2020Id });
    const idea = h.ws.addPlayerWorkbenchIdea({
      title: "Drafting desk",
      howText: "Local AI drafts summaries and emails for clinic coordinators.",
    });
    await flush();
    assert.ok(h.ws.startPathwayFromIdea(idea.id));
    assert.equal(h.ws.toggleModalUseCase("ai", m2020, uc2020Id), false);
    assert.ok(h.board.useCases[uc2020Id]);

    // Pick a second, unlinked forecast Use Case (m2028) -> adds m2028 to Lane 1 and Too early tag to Lane 2; un-picking removes both cleanly
    h.ws.openTechDetail("ai", "capabilities");
    const uc2028Match = h.root.innerHTML.match(
      new RegExp(`data-action="toggle-modal-usecase" data-tech-id="ai" data-milestone-id="${m2028}" data-usecase-id="([^"]+)"`)
    );
    assert.ok(uc2028Match);
    const uc2028Id = uc2028Match[1];
    assert.equal(h.ws.toggleModalUseCase("ai", m2028, uc2028Id), true);
    assert.deepEqual([...h.board.techTracks.ai.activeMilestoneIds].sort(), [m2020, m2028].sort());
    h.ws.closeTechModal();
    assert.match(h.root.innerHTML, /Too early \(~2028\)/);

    assert.equal(h.ws.toggleModalUseCase("ai", m2028, uc2028Id), true);
    assert.deepEqual(h.board.techTracks.ai.activeMilestoneIds, [m2020]);
    assert.equal(h.board.useCases[uc2028Id], undefined);
  });

  it("auto-prefills Develop Ideas from selected Use Cases (concatenating multiple) and gates SIT/SCAMPER to concrete Ideas or Pathways", () => {
    const toasts = [];
    const h = harness({
      api: { flashToast: (msg) => toasts.push(String(msg)) },
    });
    h.ws.seedFromMission({
      place: "North Stack Night School",
      pressure: { Learning: 3 },
      spotlight: { techId: "ai" },
    });

    // Deal reached Use Cases on AI (2 Use Cases on the same emTech for single-emTech idea concatenation)
    const aiMs = resolveTechTrack("ai").milestones.find((m) => m.status === "reached" && m.useCases.length >= 2)
      || resolveTechTrack("ai").milestones.find((m) => m.useCases.length >= 2);
    assert.ok(aiMs);
    h.ws.dealMilestone("ai", aiMs.id);
    const allUcs = Object.values(h.board.useCases).filter((u) => u.techId === "ai");
    const [ucA, ucB] = allUcs;
    assert.ok(ucA && ucB);

    // 1. With 0 concrete Ideas/Pathways, Method Picker disables SIT & SCAMPER and blocks direct selection
    h.ws.openWorkbenchPicker();
    assert.equal(h.ws.getWorkbenchState().canRemix, false);
    assert.match(h.root.innerHTML, /data-flow="sit"[^>]*disabled/);
    assert.match(h.root.innerHTML, /data-flow="scamper"[^>]*disabled/);
    assert.match(h.root.innerHTML, /Create a concrete Idea first to remix/);
    assert.equal(h.ws.chooseWorkbenchFlow("sit"), false);
    assert.equal(h.ws.chooseWorkbenchFlow("scamper"), false);
    assert.ok(toasts.some((m) => /Create a concrete Idea first/i.test(m)));

    // 2. Selecting 1 Use Case and opening Quick Invent auto-prefills title + text with HOW guidance
    h.click("toggle-use", { "data-id": ucA.id });
    assert.equal(h.ws.chooseWorkbenchFlow("quick"), true);
    const wb1 = h.ws.getWorkbenchState();
    assert.equal(wb1.draftTitle, ucA.title);
    assert.ok(wb1.draftText.includes(ucA.blurb.replace(/\.$/, "")));
    assert.match(h.root.innerHTML, /Explain the HOW/);

    // 3. Selecting a second Use Case concatenates both into the pre-filled starter draft
    h.click("toggle-use", { "data-id": ucB.id });
    const wb2 = h.ws.getWorkbenchState();
    assert.equal(wb2.draftTitle, `${ucA.title} + ${ucB.title}`);
    assert.ok(wb2.draftText.includes(ucA.blurb.replace(/\.$/, "")));
    assert.ok(wb2.draftText.includes(ucB.blurb.replace(/\.$/, "")));

    // 4. Saving the concrete Idea clears the box and unlocks SIT & SCAMPER (excluding raw Use Cases from seeds)
    const saved = h.ws.addPlayerWorkbenchIdea({
      title: "USB Study Sticks",
      howText: "Pre-loaded study USB sticks run offline on secondhand laptops during evening class.",
    });
    assert.ok(saved);
    assert.equal(h.ws.getWorkbenchState().draftText, "");
    assert.equal(h.ws.getWorkbenchState().canRemix, true);
    assert.ok(
      h.ws.getWorkbenchState().seedChoices.every((c) => c.kind !== "usecase"),
      "raw Use Cases must not appear in SIT/SCAMPER remix seeds"
    );

    // 5. Opening SIT shows the seed's full text preview AND auto-prefills the compose box with it
    assert.equal(h.ws.chooseWorkbenchFlow("sit"), true);
    const wbSit = h.ws.getWorkbenchState();
    assert.equal(wbSit.method, "sit");
    assert.equal(wbSit.draftTitle, "USB Study Sticks");
    assert.equal(
      wbSit.draftText,
      "Pre-loaded study USB sticks run offline on secondhand laptops during evening class."
    );
    assert.match(
      h.root.innerHTML,
      /<p class="wb-seed-preview">Pre-loaded study USB sticks run offline on secondhand laptops during evening class\.<\/p>/
    );

    // 6. Deleting the last concrete Idea while in SIT cleanly falls back to Quick Invent (seed)
    assert.equal(h.ws.deleteWorkbenchIdea(saved.id), true);
    assert.equal(h.ws.getWorkbenchState().canRemix, false);
    assert.equal(h.ws.getWorkbenchState().method, "seed");
  });

  it("allows bypassing Lane 2 Use Cases via Tech Catalog + Add, Tech Detail Invent CTA, Lane 1 Invent CTA, and Ideate emTech chips", async () => {
    const assessCalls = [];
    const h = harness({
      api: {
        coInvent: async (mode, _msg, ctx) => {
          h.calls.push(mode);
          if (mode === "assess-feasibility") {
            assessCalls.push(ctx);
            return { timing: { level: "green", reason: "Solar microgrids deploy directly in 2026." } };
          }
          return localCoInvent({ mode, context: ctx });
        },
      },
    });
    h.ws.seedFromMission({
      place: "Sunridge",
      pressure: { "Power Outages": 3 },
      spotlight: { techId: "drones" },
    });

    // 1. Tech Catalog renders full-width pick-tech cards with an inline "✓ On board" badge when active (no awkward side "+ Add" slab)
    h.ws.openTechCatalog();
    h.click("expand-tech-family", { "data-family-id": "energy" });
    assert.match(h.root.innerHTML, /data-action="pick-tech" data-tech-id="solar"/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-picker-add-btn/);
    assert.equal(h.ws.quickAddTech("solar"), true);
    assert.ok(h.board.techTracks.solar, "solar added straight to Lane 1");
    assert.match(h.root.innerHTML, /id="ontology-tech-picker"/, "stays in catalog after quickAddTech");
    assert.match(h.root.innerHTML, /data-tech-id="solar"[\s\S]*?ontology-on-board-pill[^>]*>✓ On board</);
    // Clicking again removes unused tech cleanly
    assert.equal(h.ws.quickAddTech("solar"), true);
    assert.equal(h.board.techTracks.solar, undefined);

    // 2. Tech Detail modal offers "Invent with <Tech> →" which opens Workbench Method Picker with that tech focused
    h.ws.openTechDetail("solar", "capabilities");
    assert.match(h.root.innerHTML, /data-action="invent-with-tech" data-tech-id="solar"/);
    assert.match(h.root.innerHTML, /Invent with Solar Power →/);
    h.click("invent-with-tech", { "data-tech-id": "solar" });
    assert.equal(h.ws.getWorkbenchState().open, true);
    assert.equal(h.ws.getWorkbenchState().step, "picker");
    assert.equal(h.root.innerHTML.includes('id="ontology-tech-detail"'), false);

    // 3. Closing Workbench shows Lane 1 Invent -> CTA, optional Lane 2 copy, and tech-neutral Lane 3 Ideation Workbench card
    h.ws.closeWorkbench();
    assert.match(h.root.innerHTML, /data-action="invent-with-tech" data-tech-id="solar"/);
    assert.match(h.root.innerHTML, /Unlock building blocks <span class="ontology-optional-pill">Optional<\/span>/);
    assert.match(h.root.innerHTML, /💡 Ideation Workbench/);
    assert.doesNotMatch(h.root.innerHTML, /✨ Invent with Solar Power →/);

    // 4. Inside Ideate, Lane 1 emTech chips are strictly single-select with + Add emTech (no Pair from all techs)
    assert.equal(h.ws.quickAddTech("battery"), true);
    assert.ok(h.board.techTracks.battery);
    h.ws.openWorkbenchForTech("solar");
    assert.equal(h.ws.chooseWorkbenchFlow("quick"), true);
    assert.match(h.root.innerHTML, /Using emTech:/);
    assert.match(h.root.innerHTML, /data-action="wb-toggle-ideate-tech" data-tech-id="solar"/);
    assert.match(h.root.innerHTML, /data-action="wb-toggle-ideate-tech" data-tech-id="battery"/);
    assert.match(h.root.innerHTML, /data-action="wb-toggle-add-tech"/);
    assert.doesNotMatch(h.root.innerHTML, /Pair from all techs/);
    assert.doesNotMatch(h.root.innerHTML, /data-action="wb-toggle-conv"/);

    // Clicking Battery switches single-select focus to Battery (never 2-tech pairing on one idea)
    h.click("wb-toggle-ideate-tech", { "data-tech-id": "battery" });
    const batteryIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic battery bank",
      howText: "Modular clinic battery banks hold overnight charge across Sunridge ridges.",
    });
    assert.equal(batteryIdea.techId, "battery");
    assert.equal(batteryIdea.secondaryTechId, null);

    // Switch back to Solar, write a single-tech Solar idea, and verify Ideas filter to Solar
    h.click("wb-toggle-ideate-tech", { "data-tech-id": "solar" });
    assert.doesNotMatch(h.root.innerHTML, /Clinic battery bank/, "Battery idea hidden while filtered to Solar");
    const directIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic Solar Bank",
      howText: "Rooftop solar panels feed clinic vaccine fridges directly during grid blackouts.",
    });
    assert.equal(directIdea.techId, "solar");
    assert.equal(directIdea.secondaryTechId, null);
    assert.deepEqual(directIdea.useCaseIds, []);
    await flush();

    // Assessed against Solar directly without backcast auto-populating Lane 2
    assert.equal(assessCalls.at(-1).backcastCandidates, undefined);
    assert.deepEqual(assessCalls.at(-1).selectedTechIds, ["solar"]);
    assert.equal(h.ws.startPathwayFromIdea(directIdea.id), true);
    await flush();

    assert.deepEqual(h.board.useCases, {}, "Lane 2 remains empty when bypassed");
    assert.deepEqual(h.board.techTracks.solar.activeMilestoneIds, [], "no milestone auto-dealt");
    h.ws.closeWorkbench();

    // Direct Lane 1 -> Lane 3 port wiring and unused-item retention
    const pwId = Object.keys(h.board.pathways)[0];
    assert.match(h.root.innerHTML, new RegExp(`data-port-pw-in="${pwId}"[^>]*data-from-techs="solar"`));
    assert.match(h.root.innerHTML, /is-tech-port is-lit[^"]*" data-port-tech="solar"/);
    assert.equal(findUnusedItems(h.board, { focusedTechId: "solar" }).techIds.includes("solar"), false);
  });

  it("shows persistent Lane 3 Workbench summary card, smart-resumes Workbench, filters/deduplicates Ideas, nests Use Cases, and pairs at Pathway level", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "St. Jude Memory Clinic, Columbus",
      pressure: { "Missed Early Cases": 3 },
      spotlight: { techId: "ai" },
    });
    assert.equal(h.ws.quickAddTech("computing"), true);

    // Deal a milestone on AI so Lane 2 has Use Cases for AI
    const aiMs = resolveTechTrack("ai").milestones.find((m) => (m.useCases || []).length > 0);
    assert.ok(aiMs);
    h.ws.dealMilestone("ai", aiMs.id);
    const aiUc = Object.values(h.board.useCases).find((u) => u.techId === "ai");
    assert.ok(aiUc);

    // 1. First click on Lane 3 Ideation Workbench opens Method Picker
    h.click("open-workbench-smart");
    assert.equal(h.ws.getWorkbenchState().open, true);
    assert.equal(h.ws.getWorkbenchState().step, "picker");
    assert.match(h.root.innerHTML, /Close ×/);
    assert.doesNotMatch(h.root.innerHTML, />Done<\/button>/);

    // 2. Choose Quick Invent -> Using emTech + nested Use case row under AI; Deliver & Score stays disabled until a Pathway exists
    assert.equal(h.ws.chooseWorkbenchFlow("quick"), true);
    assert.match(h.root.innerHTML, /data-step="deliver"[^>]*disabled/);
    assert.equal(h.ws.setWorkbenchStep("deliver"), false);
    assert.equal(h.ws.getWorkbenchState().step, "ideate");
    h.click("wb-toggle-ideate-tech", { "data-tech-id": "ai" });
    assert.match(h.root.innerHTML, /Use case <span class="wb-opt-hint">\(optional\)<\/span>:/);
    assert.match(h.root.innerHTML, new RegExp(`data-action="wb-toggle-ideate-uc" data-id="${aiUc.id}"`));
    h.click("wb-toggle-ideate-uc", { "data-id": aiUc.id });

    // Save an AI idea with a Use Case and no separate title -> duplicate body suppressed, emTech & UC badges shown
    const aiIdea = h.ws.addPlayerWorkbenchIdea({
      title: "",
      howText: "Speech biomarkers on clinic tablet",
    });
    assert.equal(aiIdea.techId, "ai");
    assert.deepEqual(aiIdea.useCaseIds, [aiUc.id]);
    assert.match(h.root.innerHTML, /wb-idea-tech-badge/);
    assert.match(h.root.innerHTML, /wb-idea-uc-tag/);
    assert.doesNotMatch(h.root.innerHTML, /<p class="wb-draft-how">Speech biomarkers on clinic tablet/);

    // Switch to Computing -> AI idea is filtered out; save a Computing idea and a Non-emTech idea
    h.click("wb-toggle-ideate-tech", { "data-tech-id": "computing" });
    assert.doesNotMatch(h.root.innerHTML, /wb-draft-title">Speech biomarkers on clinic tablet/);
    const compIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Local clinic NPU box",
      howText: "A desk-sized NPU box runs speech models on-site without cloud uploads.",
    });
    assert.equal(compIdea.techId, "computing");
    assert.match(h.root.innerHTML, /Local clinic NPU box/);
    assert.match(h.root.innerHTML, /<p class="wb-draft-how">A desk-sized NPU box/);

    // Save a Non-emTech invention -> auto-switches filter to Non-emTech so it is immediately visible
    const plainIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Nurse recall checklist",
      howText: "Nurses call high-risk patients six months after baseline screening.",
      techId: null,
      techStatus: "plain",
      world: "plain",
    });
    assert.equal(h.ws.getWorkbenchState().ideasFilter, "plain");
    assert.match(h.root.innerHTML, /Nurse recall checklist/);

    // 3. Close Workbench -> Lane 3 shows persistent summary card with 3 unassigned ideas, per-emTech breakdown, and highlighted waiting state
    h.ws.closeWorkbench();
    assert.match(h.root.innerHTML, /has-ideas-waiting/);
    assert.match(h.root.innerHTML, /3 unassigned ideas →/);
    assert.match(h.root.innerHTML, /ontology-wb-pill[^>]*>[\s\S]*?Computing <strong>1<\/strong>/);
    assert.match(h.root.innerHTML, /Non-emTech <strong>1<\/strong>/);
    assert.match(h.root.innerHTML, /No Pathways assembled yet/);

    // 4. Reopening from Lane 3 resumes directly into Develop Ideas (skipping Method Picker)
    h.click("open-workbench-smart");
    assert.equal(h.ws.getWorkbenchState().open, true);
    assert.equal(h.ws.getWorkbenchState().step, "ideate");

    // 5. Clicking Lane 1 "Invent ->" on Computing after session started jumps directly to Develop Ideas with Computing selected
    h.ws.closeWorkbench();
    h.click("invent-with-tech", { "data-tech-id": "computing" });
    assert.equal(h.ws.getWorkbenchState().step, "ideate");
    assert.equal(h.ws.getWorkbenchState().activeTechId, "computing");

    // 6. Scoped Clear shown only removes Computing ideas, preserving AI and Non-emTech ideas
    h.click("wb-clear-drafts");
    assert.equal(h.ws.getWorkbenchState().ideas.length, 2);
    assert.ok(h.ws.getWorkbenchState().ideas.some((d) => d.id === aiIdea.id));
    assert.ok(h.ws.getWorkbenchState().ideas.some((d) => d.id === plainIdea.id));

    // 7. Starting a 1-tech Pathway enables Deliver & Score and shows Pathway-level complementary synergy partner chips
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(aiIdea.id), true);
    assert.doesNotMatch(h.root.innerHTML, /data-step="deliver"[^>]*disabled/);
    assert.equal(h.ws.setWorkbenchStep("deliver"), true);
    assert.equal(h.ws.getWorkbenchState().step, "deliver");
    const [pwId] = Object.keys(h.board.pathways);
    assert.match(h.root.innerHTML, /⚡ Pair for Convergence/);
    assert.match(h.root.innerHTML, /data-action="wb-pair-pathway-tech"/);
    h.click("wb-pair-pathway-tech", { "data-tech-id": "computing", "data-pathway-id": pwId });
    assert.equal(h.ws.getWorkbenchState().activeTechId, "computing");
    assert.equal(h.ws.getWorkbenchState().step, "ideate");
    assert.equal(h.ws.getWorkbenchState().targetPathwayId, pwId);
  });

  it("wires Lane 1 emTechs and Lane 2 Use Cases to unassigned Ideation Workbench ideas and protects them from Clear unused", async () => {
    const h = harness();
    h.ws.seedFromMission({
      place: "St. Jude Memory Clinic, Columbus",
      pressure: { "Missed Early Cases": 3 },
      spotlight: { techId: "materials" },
    });
    assert.equal(h.ws.quickAddTech("ai"), true);
    assert.equal(h.ws.quickAddTech("solar"), true);

    // 1. Create an unassigned idea with Material Science (direct, no Use Case)
    h.ws.openWorkbenchForTech("materials");
    assert.equal(h.ws.chooseWorkbenchFlow("quick"), true);
    const matIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Nano-porous saliva strip",
      howText: "A cheap nano-porous strip binds early amyloid markers during a 5-minute checkup.",
    });
    assert.equal(matIdea.techId, "materials");

    // 2. Create a second idea using Super Intelligence (ai) and add it to a Pathway
    h.click("wb-toggle-ideate-tech", { "data-tech-id": "ai" });
    const aiIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Clinic speech screener",
      howText: "Local AI models flag subtle speech pauses during routine annual checkups.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(aiIdea.id), true);
    h.ws.closeWorkbench();

    // 3. Lane 1 Materials port & Lane 3 Ideation Workbench input port are wired directly
    assert.match(
      h.root.innerHTML,
      /data-port-wb-in="workbench"[^>]*data-from-techs="materials"/,
      "Workbench card exposes direct incoming link from Material Science"
    );
    assert.match(
      h.root.innerHTML,
      /is-tech-port is-lit[^"]*" data-port-tech="materials"/,
      "Material Science Lane 1 tech port lights up for unassigned Workbench idea"
    );

    // 4. Clear unused removes only truly unused Solar Power — Material Science is kept!
    assert.equal(h.ws.pruneUnused(), true);
    assert.ok(h.board.techTracks.materials, "Material Science must not be pruned while it has an unassigned Workbench idea");
    assert.ok(h.board.techTracks.ai, "Super Intelligence kept by Pathway");
    assert.equal(h.board.techTracks.solar, undefined, "Unused Solar Power pruned cleanly");

    // 5. Also verify Use Case -> Workbench linkage when an unassigned idea is created from a Lane 2 Use Case
    const matMs = resolveTechTrack("materials").milestones.find((m) => (m.useCases || []).length > 0);
    assert.ok(matMs);
    h.ws.dealMilestone("materials", matMs.id);
    const matUc = Object.values(h.board.useCases).find((u) => u.techId === "materials");
    assert.ok(matUc);
    h.click("toggle-use", { "data-id": matUc.id });
    h.click("open-workbench-smart");
    const matUcIdea = h.ws.addPlayerWorkbenchIdea({
      title: "Strip coating assay",
      howText: "Engineered coating stabilizes biomarker binding at room temperature.",
    });
    assert.deepEqual(matUcIdea.useCaseIds, [matUc.id]);
    h.ws.closeWorkbench();

    assert.match(
      h.root.innerHTML,
      new RegExp(`data-port-wb-in="workbench"[^>]*data-from-ucs="${matUc.id}"`),
      "Workbench card exposes incoming link from Lane 2 Use Case"
    );
    assert.match(
      h.root.innerHTML,
      new RegExp(`ontology-port is-out is-lit[^"]*" data-port-uc-out="${matUc.id}"`),
      "Use Case output port lights up when feeding an unassigned Workbench idea"
    );
    // Clear unused also preserves the Use Case linked to the unassigned Workbench idea
    h.ws.pruneUnused();
    assert.ok(h.board.useCases[matUc.id], "Use Case referenced by unassigned Workbench idea must survive Clear unused");
  });

  it("restores all emTechs, milestones, Use Cases, Pathways, unassigned Workbench ideas, and all connection ports on Continue without localStorage", async () => {
    const wbChanges = [];
    const h1 = harness({
      api: {
        onWorkbenchChange: () => wbChanges.push(true),
      },
    });
    h1.ws.seedFromMission({
      id: "continue-roundtrip-quest",
      place: "St. Jude Memory Clinic, Columbus",
      pressure: { "Missed Early Cases": 3 },
      spotlight: { techId: "materials" },
    });
    assert.equal(h1.ws.quickAddTech("ai"), true);
    const matMs = resolveTechTrack("materials").milestones.find((m) => (m.useCases || []).length > 0);
    assert.ok(matMs);
    h1.ws.dealMilestone("materials", matMs.id);
    const matUc = Object.values(h1.board.useCases).find((u) => u.techId === "materials");
    assert.ok(matUc);
    h1.click("toggle-use", { "data-id": matUc.id });

    // Create an unassigned Material Science idea linked to the Use Case, plus an AI Pathway plugged into Crisis
    h1.ws.openWorkbenchForTech("materials");
    assert.equal(h1.ws.chooseWorkbenchFlow("quick"), true);
    const unassigned = h1.ws.addPlayerWorkbenchIdea({
      title: "Saliva sensor patch",
      howText: "Nano-porous material patch captures early markers during check-in.",
    });
    assert.equal(unassigned.techId, "materials");
    assert.deepEqual(unassigned.useCaseIds, [matUc.id]);
    assert.ok(wbChanges.length > 0, "Workbench mutations notify cloud save callback");

    h1.click("wb-toggle-ideate-tech", { "data-tech-id": "ai" });
    const aiIdea = h1.ws.addPlayerWorkbenchIdea({
      title: "Speech cadence screener",
      howText: "Local AI checks speech pauses during routine clinic checkups.",
    });
    await flush();
    assert.equal(h1.ws.startPathwayFromIdea(aiIdea.id), true);
    const [pwId] = Object.keys(h1.board.pathways);
    const [crisisId] = Object.keys(h1.board.crises);
    await h1.ws.plug(pwId, crisisId);
    h1.ws.closeWorkbench();

    // Simulate cloud snapshot export -> restore onto a brand-new workshop instance (zero localStorage!)
    const exportedBoard = structuredClone(h1.board);
    const exportedWorkbench = h1.ws.exportWorkbenchState();
    assert.equal(exportedWorkbench.ideas.length, 1);
    assert.deepEqual(exportedWorkbench.selectedUseCaseIds, [matUc.id]);

    let restoredBoard = exportedBoard;
    const h2 = harness({
      api: {
        getBoard: () => restoredBoard,
        setBoard: (b) => { restoredBoard = b; },
      },
    });
    h2.ws.restoreFromBoard(restoredBoard, {
      focusedTechId: "materials",
      workbench: exportedWorkbench,
    });
    h2.ws.syncWires();

    // Every single lane entity and port connection is restored
    assert.ok(restoredBoard.techTracks.materials && restoredBoard.techTracks.ai);
    assert.ok(restoredBoard.useCases[matUc.id]);
    assert.ok(restoredBoard.pathways[pwId]);
    assert.equal(Object.keys(restoredBoard.wires).length, 1);
    assert.equal(h2.ws.getWorkbenchState().ideas.length, 1);
    assert.equal(h2.ws.getWorkbenchState().ideas[0].id, unassigned.id);

    const html = h2.root.innerHTML;
    // Tier 1: Milestone -> Use Case ports
    assert.match(html, new RegExp(`data-port-ms="${matMs.id}"`));
    assert.match(html, new RegExp(`data-port-uc-in="${matUc.id}"[^>]*data-from-ms="${matMs.id}"`));
    // Tier 2 (Workbench): Use Case -> Ideation Workbench card ports + summary pill
    assert.match(html, new RegExp(`data-port-uc-out="${matUc.id}"`));
    assert.match(html, new RegExp(`data-port-wb-in="workbench"[^>]*data-from-ucs="${matUc.id}"`));
    assert.match(html, /1 unassigned idea →/);
    // Tier 2 (Pathway): Direct AI emTech -> Pathway ports
    assert.match(html, new RegExp(`data-port-tech="ai"`));
    assert.match(html, new RegExp(`data-port-pw-in="${pwId}"[^>]*data-from-techs="ai"`));
    // Tier 3: Pathway -> Crisis ports & wire readout
    assert.match(html, new RegExp(`data-port-pw-out="${pwId}"`));
    assert.match(html, new RegExp(`data-port-crisis-in="${crisisId}"`));
    // Restored selected Use Case remains selected in Lane 2
    assert.match(html, new RegExp(`data-action="toggle-use" data-id="${matUc.id}" aria-pressed="true"`));
  });

  it("keeps manual insights score-neutral and compares annual effects once, including after a timeout", async () => {
    clearCaptainLog();
    const scores = [];
    const awards = [];
    let offline = false;
    const h = harness({ api: {
      grantPathwayEase: (row) => awards.push(row),
      coInvent: async (mode, _, context) => {
        if (mode !== "score-pathway") return { level: "green", pct: 85, reason: "Ready." };
        scores.push(context);
        if (offline) throw new DOMException("Assessment timed out", "TimeoutError");
        const delta = context.year === 2026 ? -2 : -1;
        return { crisisDelta: { local: delta }, crisisReasons: { local: "Fewer canals still need mapping." } };
      },
    } });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, spotlight: { techId: "drones" } });
    const idea = h.ws.addPlayerWorkbenchIdea({ techId: "drones", howText: "Drones map the sluice after heavy rain and flag leaks." });
    await flush();
    h.ws.startPathwayFromIdea(idea.id);
    const [id] = Object.keys(h.board.pathways);
    await h.ws.plug(id, "crisis-local");
    const impact = () => h.board.pathwayImpacts[pathwayContentFingerprint(h.board.pathways[id], h.board)];
    const initial = impact();
    const held = boardHolds(h.board, h.year, { decisionsApiOnly: true });
    assert.equal(held, true);
    h.ws.setActiveConsiderations(["mesh-offline-2027"]);
    await h.ws.syncPathwayScores();
    assert.deepEqual(impact(), initial);
    assert.equal(boardHolds(h.board, h.year, { decisionsApiOnly: true }), held);
    assert.equal(scores.length, 1);
    h.year = 2027;
    h.ws.afterYearPressureRise({ "Clean Water": 1 }, 1);
    offline = true;
    await h.ws.refreshAfterYearChange({ previousYear: 2026 });
    assert.equal(scores.length, 2);
    assert.match(impact().error, /timed out/i);
    assert.match(h.root.innerHTML, /out of date/i);
    assert.equal(boardHolds(h.board, h.year, { decisionsApiOnly: true }), false);
    offline = false;
    h.click("retry-score", { "data-pathway-id": id });
    await flush();
    assert.equal(scores.length, 3);
    assert.deepEqual(scores[2].previousImpact, { year: 2026, crisisDelta: { local: -2 } });
    assert.equal(impact().assessedYear, 2027);
    assert.match(h.root.innerHTML, /-2 → -1/);
    assert.ok(listCaptainLog({ filter: "all" }).some((row) =>
      row.detail.includes("-2 → -1") && row.detail.includes("Fewer canals")));
    assert.equal(awards.length, 1);
    await h.ws.refreshAfterYearChange();
    assert.equal(scores.length, 3);
    h.year = 2029;
    h.ws.afterYearPressureRise({}, 2);
    await h.ws.refreshAfterYearChange({ previousYear: 2027 });
    assert.equal(scores.length, 4);
    assert.doesNotMatch(h.root.innerHTML, /-2 → -1/);
  });

  it("keeps the old effect visible but stale after a failed annual timing check, including a legacy save", async () => {
    let timingCalls = 0;
    let scores = 0;
    let fail = false;
    const h = harness({ api: {
      coInvent: async (mode) => {
        if (mode === "score-pathway") {
          scores++;
          return { crisisDelta: { local: -2 }, crisisReasons: { local: "The warning reaches the canal crew." } };
        }
        timingCalls++;
        return fail ? {} : { level: "green", pct: 85, reason: "Ready." };
      },
    } });
    h.ws.seedFromMission({ pressure: { "Clean Water": 3 }, spotlight: { techId: "drones" } });
    const idea = h.ws.addPlayerWorkbenchIdea({ techId: "drones", howText: "Drones map leaks in canals and alert the crew." });
    await flush();
    h.ws.startPathwayFromIdea(idea.id);
    const [id] = Object.keys(h.board.pathways);
    await h.ws.plug(id, "crisis-local");
    const previous = h.board.pathwayImpacts[pathwayContentFingerprint(h.board.pathways[id], h.board)];
    delete previous.design;
    delete previous.assessedYear;
    h.board.pathways[id].ingredients[0].needsTimingAssess = true;
    fail = true;
    h.year = 2028;
    h.ws.afterYearPressureRise({}, 2);
    await h.ws.refreshAfterYearChange({ previousYear: 2026 });
    assert.match(h.root.innerHTML, /Previous effect -2 is out of date/);
    assert.match(h.root.innerHTML, /data-action="retry-timing"/);
    assert.equal(scores, 1);
    const calls = timingCalls;
    await h.ws.refreshAfterYearChange();
    assert.equal(timingCalls, calls, "Continue does not retry a failed check");
    fail = false;
    h.click("retry-timing", { "data-pathway-id": id });
    await flush();
    assert.equal(scores, 2);
    assert.doesNotMatch(h.root.innerHTML, /out of date/);
  });

  it("exposes Futurist helpers: hasAnyInvention, getBoardSummaryForFuturist, setActiveConsiderations, and rescoreWiredPathways without billing AP", async () => {
    let reconcileCalls = 0;
    let scoreCalls = 0;
    const h = harness({
      api: {
        reconcileStackFromBoard: () => {
          reconcileCalls += 1;
          return { ok: true };
        },
        coInvent: async (mode) => {
          if (mode === "score-pathway") {
            scoreCalls += 1;
            return {
              crisisDelta: { local: scoreCalls === 1 ? -1 : -2 },
              crisisReasons: { local: `Score pass #${scoreCalls}` },
            };
          }
          if (mode === "assess-feasibility" || mode === "assess-pathway-feasibility") {
            return { level: "green", pct: 85, reason: "Feasible now." };
          }
          return {};
        },
      },
    });

    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      spotlight: { techId: "drones" },
      pressure: { "Clean Water": 3 },
    });

    assert.equal(h.ws.hasAnyInvention(), false);
    const emptySummary = h.ws.getBoardSummaryForFuturist();
    assert.deepEqual(emptySummary.boardPathways, []);
    assert.deepEqual(emptySummary.boardTechIds, ["drones"]);

    // rescoreWiredPathways on unwired board does not call score-pathway
    await h.ws.rescoreWiredPathways();
    assert.equal(scoreCalls, 0);

    // Add an invention pathway and wire it to the crisis
    const idea = h.ws.addPlayerWorkbenchIdea({
      techId: "drones",
      title: "Sluice Mapper",
      howText: "Autonomous drones map silt plumes across village canals after each monsoon.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    assert.equal(h.ws.hasAnyInvention(), true);

    const [pwId] = Object.keys(h.board.pathways);
    const [crisisId] = Object.keys(h.board.crises);
    assert.equal(await h.ws.plug(pwId, crisisId), true);
    await flush();
    assert.equal(scoreCalls, 1);

    const wiredSummary = h.ws.getBoardSummaryForFuturist();
    assert.equal(wiredSummary.boardPathways.length, 1);
    assert.equal(wiredSummary.boardPathways[0].id, pwId);
    assert.deepEqual(wiredSummary.boardPathways[0].techIds, ["drones"]);
    assert.deepEqual(wiredSummary.boardPathways[0].wiredCrisisIds, [crisisId]);
    assert.deepEqual(wiredSummary.boardPathways[0].wiredCrises, ["Clean Water"]);
    assert.ok(wiredSummary.boardTechIds.includes("drones"));

    // Syncing active considerations updates board without billing, and is idempotent
    const revBefore = h.board.rev;
    const reconcileBefore = reconcileCalls;
    assert.equal(h.ws.setActiveConsiderations(["pred-remote-work", "pred-remote-work", "  "]), true);
    assert.deepEqual(h.board.activeConsiderationIds, ["pred-remote-work"]);
    assert.ok(h.board.rev > revBefore, "rev bumps when activeConsiderationIds changes");
    assert.equal(reconcileCalls, reconcileBefore, "setActiveConsiderations must not bill AP/stack");
    assert.equal(h.ws.setActiveConsiderations(["pred-remote-work"]), false, "unchanged list is a no-op");

    // An explicit forced rescore remains available, but adding insights is not a reroll.
    await h.ws.rescoreWiredPathways();
    assert.equal(scoreCalls, 2, "explicitly requesting a rescore refreshes a wired pathway");
    assert.equal(reconcileCalls, reconcileBefore, "rescoreWiredPathways must not bill AP/stack");
  });

  it("shows the authored deck count without blocking, including free solo play; hides without a deck, in tutorials and multiplayer", () => {
    let toolbarState = { visible: true, count: 0 };
    let openCalls = 0;
    const h = harness({
      api: {
        getFuturistToolbarState: () => toolbarState,
        openConsiderations: () => {
          openCalls += 1;
        },
      },
    });

    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      spotlight: { techId: "drones" },
      pressure: { "Clean Water": 3 },
    });

    assert.match(h.root.innerHTML, /data-action="open-considerations"/);
    assert.match(h.root.innerHTML, /Considerations/);
    assert.doesNotMatch(h.root.innerHTML, /ontology-considerations-count/);

    h.click("open-considerations");
    assert.equal(openCalls, 1, "clicking topbar button invokes openConsiderations()");

    toolbarState = { visible: true, count: 2 };
    h.ws.paint();
    assert.match(h.root.innerHTML, /ontology-considerations-count">2</);
    assert.doesNotMatch(h.root.innerHTML, /data-futurist-board-banner|ontology-considerations-busy/);
    h.click("open-considerations");
    assert.equal(openCalls, 2);

    toolbarState = { visible: false, count: 0 };
    h.ws.paint();
    assert.doesNotMatch(h.root.innerHTML, /data-action="open-considerations"/);
    h.click("open-considerations");
    assert.equal(openCalls, 2, "a stale click cannot open an absent deck");

    // Reading a deck does not require the conversational provider.
    const hJev = harness({
      decisionsApiOnly: true,
      api: {
        getFuturistToolbarState: () => ({ visible: true, count: 2, busy: false }),
      },
    });
    hJev.ws.seedFromMission({
      place: "Paddy Step Wells",
      spotlight: { techId: "drones" },
      pressure: { "Clean Water": 3 },
    });
    assert.match(hJev.root.innerHTML, /data-action="open-considerations"/);
    GAME.decisionsApiOnly = false;

    // Hidden in tutorial and multiplayer
    const hTut = harness({
      api: {
        isTutorial: () => true,
        getFuturistToolbarState: () => ({ visible: true, count: 1, busy: false }),
      },
    });
    hTut.ws.seedFromMission({
      place: "Paddy Step Wells",
      spotlight: { techId: "drones" },
      pressure: { "Clean Water": 3 },
    });
    assert.doesNotMatch(hTut.root.innerHTML, /data-action="open-considerations"/);

    const hMp = harness({
      api: {
        isMultiplayer: () => true,
        getFuturistToolbarState: () => ({ visible: true, count: 1, busy: false }),
      },
    });
    hMp.ws.seedFromMission({
      place: "Paddy Step Wells",
      spotlight: { techId: "drones" },
      pressure: { "Clean Water": 3 },
    });
    assert.doesNotMatch(hMp.root.innerHTML, /data-action="open-considerations"/);
  });

  it("renders Town Rules with read-full-text and remove actions, preserves full 400-char body, and updates after removal", () => {
    const longBody = "B".repeat(380);
    let live = [
      {
        id: "ban-1",
        kind: "ban",
        label: "No diesel pumps",
        body: longBody,
        source: "lobby",
        status: "active",
      },
      {
        id: "reg-1",
        kind: "regulation",
        label: "Daily sluice log",
        body: "Operators publish water-table readings every morning.",
        source: "quest",
        status: "active",
      },
    ];
    const opened = [];
    const removed = [];
    const h = harness({
      api: {
        getRules: () => live,
        openRule: (id) => opened.push(id),
        removeRule: (id) => {
          removed.push(id);
          live = live.filter((r) => r.id !== id);
          h.ws.afterRulesChange();
        },
      },
    });
    h.ws.wireDom();
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3 },
      spotlight: { techId: "drones" },
    });

    // Full 380-char body is preserved on the board (not truncated at 280)
    const banRule = h.board.rules.find((r) => r.id === "ban-1");
    assert.equal(banRule?.body.length, 380);
    assert.equal(banRule?.source, "lobby");
    assert.equal(banRule?.status, "active");

    // Chips show kind + label, expose read-rule and remove-rule actions with data-rule-id
    assert.match(
      h.root.innerHTML,
      /data-action="read-rule" data-rule-id="ban-1"[\s\S]*ontology-rule-kind">Ban<\/span>[\s\S]*No diesel pumps/
    );
    assert.match(
      h.root.innerHTML,
      /data-action="remove-rule" data-rule-id="ban-1"/
    );
    assert.match(
      h.root.innerHTML,
      /data-action="read-rule" data-rule-id="reg-1"[\s\S]*ontology-rule-kind">Regulation<\/span>[\s\S]*Daily sluice log/
    );
    assert.match(h.root.innerHTML, /2 active/);

    // Clicking a rule opens its full-text reader instead of the add-only dialog
    h.click("read-rule", { "data-rule-id": "ban-1" });
    assert.deepEqual(opened, ["ban-1"]);

    // Clicking remove removes the rule and repaints Town Rules
    h.click("remove-rule", { "data-rule-id": "ban-1" });
    assert.deepEqual(removed, ["ban-1"]);
    assert.equal(h.board.rules.length, 1);
    assert.doesNotMatch(h.root.innerHTML, /data-rule-id="ban-1"/);
    assert.match(h.root.innerHTML, /data-rule-id="reg-1"/);
    assert.match(h.root.innerHTML, /1 active/);
  });

  it("grants +1 Goodwill capacity once when a 4-lane roadblock is cleared", async () => {
    const willGrants = [];
    let verdict = "miss";
    const h = harness({
      api: {
        grantRoadblockWill: (opts) => willGrants.push(opts),
        coInvent: async (mode) => {
          if (mode === "pose-challenge") {
            return { speech: "Who pays for upkeep?", question: "Name the local funding source." };
          }
          if (mode === "judge-challenge") {
            return { verdict, message: verdict === "miss" ? "Too vague." : "Solid funding plan." };
          }
          return {};
        },
      },
    });
    let draftText = "";
    h.root.querySelector = (sel) =>
      sel === "[data-role='roadblock-text']" ? { value: draftText } : null;
    h.ws.wireDom();
    h.ws.seedFromMission({
      place: "Paddy Step Wells",
      pressure: { "Clean Water": 3 },
      spotlight: { techId: "drones" },
    });
    const idea = h.ws.addPlayerWorkbenchIdea({
      techId: "drones",
      howText: "Drones inspect the sluice each morning and flag silt leaks.",
    });
    await flush();
    assert.equal(h.ws.startPathwayFromIdea(idea.id), true);
    const [pathwayId] = Object.keys(h.board.pathways);
    assert.equal(await h.ws.plug(pathwayId, "crisis-local"), true);
    await h.ws.summonNextChallenger();
    const [challengerId] = Object.keys(h.board.challengers);
    assert.ok(challengerId);

    // Miss stays red and grants no Goodwill
    draftText = "We will probably figure out funding later once it runs.";
    h.click("roadblock-submit", { "data-challenger-id": challengerId });
    await flush();
    await flush();
    assert.equal(willGrants.length, 0);

    // Passing clears the roadblock and grants +1 Goodwill once
    verdict = "pass";
    draftText = "The town water board funds upkeep from its existing sluice maintenance budget.";
    h.click("roadblock-submit", { "data-challenger-id": challengerId });
    await flush();
    await flush();
    assert.equal(willGrants.length, 1);
    assert.equal(willGrants[0].challengerId, challengerId);
    assert.equal(willGrants[0].verdict, "pass");

    // Re-answering the already-cleared roadblock does not grant a second time
    draftText = "The water board also publishes an open quarterly maintenance ledger.";
    h.click("roadblock-submit", { "data-challenger-id": challengerId });
    await flush();
    await flush();
    assert.equal(willGrants.length, 1);
  });
});
