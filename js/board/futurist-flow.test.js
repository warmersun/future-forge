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

import { authoredRecord, selectAuthoredConsideration } from "../authored-considerations.js";

// Exercise the real game handlers, substituting only the browser and network boundaries.
const game = readFileSync(new URL("../game.js", import.meta.url), "utf8");
function between(start, end) {
  const a = game.indexOf(start);
  const b = game.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return game.slice(a, b);
}

function session() {
  const cards = [2026, 2027, 2028, 2029].map((year) => ({
    id: `card-${year}`, revealFrom: 2026, revealUntil: year, sourceIds: ["shared"],
    headline: `Card ${year}`, shift: "Work might move.", connection: "Buses might be empty.", question: "Who travels?",
  }));
  const state = { mission: { collapseYear: 2030, considerationDeck: { considerations: cards } },
    year: 2026, screen: "workshop", considerations: [] };
  const scores = [], shown = [], log = [];
  const pathwayWorkshop = {
    setActiveConsiderations(ids) { state.ids = ids; },
    refreshAfterYearChange({ previousYear }) {
      scores.push({ previousYear, year: state.year, ids: [...(state.ids || [])] });
    },
  };
  const env = {
    state, pathwayWorkshop, storyRunGeneration: 1, authoredRecord, selectAuthoredConsideration,
    ensurePathwayWorkshop: () => pathwayWorkshop, collapsed: () => false,
    mpBridge: () => null, hotseatBridge: { isHotseat: () => false }, roomBridge: { isRoom: () => false },
    isConsiderationsModalOpen: () => false,
    dispatchSim(type, { consideration }) {
      assert.equal(type, "add_consideration");
      state.considerations.push(consideration);
      return { ok: true, events: [{ type: "consideration_added", consideration }] };
    },
    renderFuturistCard: (card) => shown.push(card.entryId), appendCaptainLog: row => log.push(row),
    scheduleAiTimingAssess() {}, paintFuturistConsiderations() {}, scheduleCloudRunState() {},
  };
  const handlers = new Function(...Object.keys(env), `
    ${between("function activeConsiderationIds(", "function dismissFuturistCard(")}
    ${between("function summonFuturistConsideration(", "function closeLobbyDialog(")}
    ${between("async function refreshCalendarAssessments(", "function liveRules(")}
    return { ask: summonFuturistConsideration, advance: refreshCalendarAssessments, visible: isFuturistPanelAllowed };
  `)(...Object.values(env));
  return { ...handlers, state, scores, shown, log };
}

describe("Futurist turn ordering", () => {
  it("reveals synchronously before annual scoring even on an empty board, without consuming future slots", async () => {
    const h = session();
    assert.equal(h.visible(), true);
    assert.equal(h.ask().entryId, "card-2026");
    assert.equal(h.ask(), null);
    assert.equal(h.scores.length, 0);
    h.state.year = 2027;
    await h.advance(2026);
    assert.deepEqual(h.scores, [{ previousYear: 2026, year: 2027, ids: ["card-2026", "card-2027"] }]);
    assert.equal(h.ask({ trigger: "auto" }), null);
    h.state.year = 2029;
    await h.advance(2027);
    assert.deepEqual(h.shown, ["card-2026", "card-2027", "card-2029"]);
    assert.equal(h.log.length, 3);
    assert.equal(h.ask(), null);
    assert.doesNotMatch(game, /["']futurist-consider["']/);
  });

  it("hides the feature without a deck, in tutorials and in multiplayer, but still assesses the year", async () => {
    for (const disable of [s => delete s.mission.considerationDeck, s => s.mp = {}, s => s.tutorialRun = true]) {
      const h = session();
      disable(h.state);
      assert.equal(h.visible(), false);
      assert.equal(h.ask(), null);
      h.state.year++;
      await h.advance(2026);
      assert.equal(h.scores.length, 1);
      assert.deepEqual(h.shown, []);
    }
  });
});
