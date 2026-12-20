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

// Exercise the real game handlers, substituting only the browser and network boundaries.
const game = readFileSync(new URL("../game.js", import.meta.url), "utf8");
function between(start, end) {
  const a = game.indexOf(start);
  const b = game.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return game.slice(a, b);
}

function session() {
  const state = { mission: {}, year: 2028, screen: "workshop", considerations: [] };
  const requests = [], scores = [], notices = [], cards = [], timers = new Set();
  let locked = false;
  const pathwayWorkshop = {
    refreshAfterYearChange({ previousYear }) {
      scores.push({ previousYear, year: state.year, ids: [...(state.ids || [])] });
    },
  };
  const env = {
    state, pathwayWorkshop, storyRunGeneration: 1,
    ensurePathwayWorkshop: () => pathwayWorkshop,
    isFuturistPanelAllowed: () => true,
    shouldAutoTriggerFuturist: () => true,
    countRemainingConsiderationCandidates: () => 3,
    isConsiderationsModalOpen: () => false,
    setFuturistBlockingWait: (v) => { locked = v; },
    trackPuzzleAi: (work) => work(),
    apiCoInventRequest: (mode, _, extra) => new Promise((resolve) => {
      requests.push({ mode, ...extra, answer: (entryId) => resolve({ consideration: { entryId } }) });
    }),
    setTimeout(fn, ms) {
      assert.equal(ms, 45000);
      timers.add(fn);
      return fn;
    },
    clearTimeout: (fn) => timers.delete(fn),
    dispatchSim(type, { consideration }) {
      assert.equal(type, "add_consideration");
      if (state.considerations.some((c) => c.entryId === consideration.entryId)) return { ok: true, events: [] };
      state.considerations.push(consideration);
      return { ok: true, events: [{ type: "consideration_added", consideration }] };
    },
    syncConsiderationsToBoard() { state.ids = state.considerations.map((c) => c.entryId); },
    renderFuturistCard: (card) => cards.push(card.entryId),
    flashToast: (message) => notices.push(message),
    $: () => null,
    scheduleAiTimingAssess() {}, paintFuturistConsiderations() {}, appendCaptainLog() {}, scheduleCloudRunState() {},
  };
  const handlers = new Function(...Object.keys(env), `
    let futuristGen = 0, futuristBusy = false, futuristController = null;
    ${between("const TIMED_WORKSHOP_MODES", "async function apiCoInventRequest(")}
    ${between("function invalidateFuturistScan(", "function closeLobbyDialog(")}
    ${between("async function refreshCalendarAssessments(", "function liveRules(")}
    return { ask: summonFuturistConsideration, advance: refreshCalendarAssessments, cancel: invalidateFuturistScan };
  `)(...Object.values(env));
  return { ...handlers, state, requests, scores, notices, cards, timers, locked: () => locked };
}

describe("Futurist turn ordering", () => {
  it("grounds the next assessment without rescoring or displaying a duplicate on manual Ask", async () => {
    const h = session();
    for (let i = 0; i < 2; i++) {
      const ask = h.ask();
      h.requests[i].answer("remote-work");
      await ask;
    }
    assert.deepEqual(h.cards, ["remote-work"]);
    assert.deepEqual(h.state.ids, ["remote-work"]);
    assert.deepEqual(h.scores, []);
    assert.equal(h.timers.size, 0);
    await h.advance(2027, false);
    assert.deepEqual(h.scores, [{ previousYear: 2027, year: 2028, ids: ["remote-work"] }]);
  });

  it("waits for the scan and assesses the destination year only once", async () => {
    const h = session();
    const step = h.advance(2026);
    assert.equal(h.locked(), true);
    assert.equal(await h.ask(), null);
    assert.deepEqual(h.scores, []);
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].trigger, "auto");
    h.requests[0].answer("shuttles");
    await step;
    assert.deepEqual(h.scores, [{ previousYear: 2026, year: 2028, ids: ["shuttles"] }]);
    assert.equal(h.locked(), false);
  });

  it("times out an uncooperative transport, unlocks, and ignores late answers without retrying", async () => {
    const h = session();
    const step = h.advance(2027);
    for (const fire of h.timers) fire();
    await step;
    assert.equal(h.timers.size, 0);
    assert.equal(h.requests[0].signal.aborted, true);
    assert.match(h.notices[0], /timed out/);
    assert.equal(h.locked(), false);
    assert.deepEqual(h.scores, [{ previousYear: 2027, year: 2028, ids: [] }]);
    assert.equal(h.requests.length, 1);
    const retry = h.ask();
    h.requests[0].answer("late");
    h.requests[1].answer("fresh");
    await retry;
    assert.deepEqual(h.cards, ["fresh"]);
    assert.equal(h.scores.length, 1);
  });

  it("does not settle or unlock a replacement Quest's request", async () => {
    const h = session();
    const step = h.advance(2027);
    h.cancel();
    h.state.mission = {};
    const next = h.ask();
    await step;
    assert.equal(h.locked(), true);
    assert.equal(h.requests[0].signal.aborted, true);
    h.requests[0].answer("obsolete");
    h.requests[1].answer("new");
    await next;
    assert.deepEqual(h.cards, ["new"]);
    assert.deepEqual(h.notices, []);
    assert.deepEqual(h.scores, []);
    assert.equal(h.locked(), false);
  });
});
