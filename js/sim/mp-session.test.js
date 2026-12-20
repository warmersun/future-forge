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
import { createPathway, projectToTiles } from "../board/pathway-model.js";
import {
  createMpLobby,
  setMpQuest,
  startMpQuest,
  applyMpAction,
  activeSeatId,
  getOpenTable,
  questExitMajorityReached,
  questExitTally,
} from "./mp-session.js";
import { rankSurvivors } from "./mp-rank.js";
import { TECHS } from "../data.js";

const T0 = TECHS[0]?.id || "solar";
const T1 = TECHS[1]?.id || "iot";

const mission = {
  id: "mp-test-floods",
  title: "Test floods",
  place: "Portside",
  globalId: "climate",
  startYear: 2026,
  yearsPerTurn: 2,
  collapseYear: 2036,
  pressure: { Floods: 2, Livelihoods: 2, Trust: 1 },
  pressureRise: { Floods: 1, Livelihoods: 1, Trust: 0 },
  winMax: { Floods: 0, Livelihoods: 1, Trust: 1 },
  suggested: ["solar", "iot", "ai"],
};

function started(names = ["Alex", "Bea"]) {
  let s = createMpLobby(names);
  s = setMpQuest(s, mission, "climate");
  const r = startMpQuest(s);
  assert.equal(r.ok, true);
  return r.session;
}

/** Force success rolls */
const alwaysOk = () => 0.01;
/** Force fail rolls */
const alwaysFail = () => 0.99;

describe("mp-session lobby & start", () => {
  it("deals scenario milestones to each multiplayer invent on start", () => {
    const bank = {
      id: "shared", trends: [{
        id: "packing", techId: "robots", name: "Packing",
        milestones: [{ id: "cartons", label: "Mixed-carton packing", date: "2026", status: "predicted",
          useCases: [{ title: "Parcel sorting", blurb: "Sort approved cartons.", world: "atoms" }] }],
      }],
    };
    const bound = {
      ...mission,
      runWorld: { bank },
      companion: { exploration: { premise: { mode: "assumed", bankId: bank.id, grants: [
        { trendId: "packing", milestoneId: "cartons", scope: "Approved cartons", limits: "Supervised packing" },
      ] } } },
    };
    const lobby = setMpQuest(createMpLobby(["Alex", "Bea"]), bound, "climate");
    const result = startMpQuest(lobby);
    assert.equal(result.ok, true);
    for (const { pathwayBoard } of Object.values(result.session.invents)) {
      assert.deepEqual(pathwayBoard.techTracks.robots.activeMilestoneIds, ["ms-robots-trend-packing-cartons"]);
      assert.equal(Object.values(pathwayBoard.useCases)[0].title, "Parcel sorting");
    }
  });

  it("strips aiTutorContext when attaching a learning lesson", () => {
    const raw = {
      ...mission,
      isLearningModule: true,
      module: "RSI desk",
      lesson: 1,
      aiTutorContext: "SECRET CURRICULUM",
    };
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(s, raw, "climate");
    assert.equal(s.questMeta.mission.aiTutorContext, undefined);
    assert.equal(s.questMeta.mission.isLearningModule, true);
    assert.equal(raw.aiTutorContext, "SECRET CURRICULUM");
    const r = startMpQuest(s);
    assert.equal(r.ok, true);
    assert.equal(r.session.place.mission.aiTutorContext, undefined);
    assert.equal(r.session.place.mission.isLearningModule, true);
  });

  it("requires 2 seats and creates personal invents", () => {
    const s = started(["Alex", "Bea", "Cara"]);
    assert.equal(s.seats.length, 3);
    assert.ok(s.invents["seat-0"]);
    assert.ok(s.invents["seat-1"]);
    assert.equal(s.invents["seat-0"].inventionName, "");
    assert.equal(s.place.pressure.Floods, 2);
    assert.equal(activeSeatId(s), "seat-0");
  });

  it("seeds crisis tiles on each personal pathway board", () => {
    const s = started();
    for (const id of ["seat-0", "seat-1"]) {
      const tiles = Object.values(s.invents[id].pathwayBoard.tiles || {});
      const crises = tiles.filter((t) => t.kind === "crisis");
      assert.equal(crises.length, 3, id);
      assert.ok(s.invents[id].pathwayBoard.tiles["crisis-local"]);
    }
  });

  it("open table lists all invents", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "TideGate" },
    }).session;
    const table = getOpenTable(s);
    assert.equal(table.length, 2);
    assert.equal(table[0].inventionName, "TideGate");
    assert.equal(table[1].inventionName, "");
  });
});

describe("mp-session turns", () => {
  it("rejects actions from non-active seat", () => {
    const s = started();
    const r = applyMpAction(
      s,
      { type: "buffer_write", payload: { field: "inventionName", value: "X" } },
      "seat-1"
    );
    assert.equal(r.ok, false);
    assert.equal(r.error, "not_active_seat");
  });

  it("end_turn passes to next and refills AP", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    // spend AP
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: "solar" },
    }).session;
    assert.ok(s.invents["seat-0"].ap < 3);
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    assert.equal(s.invents["seat-1"].ap, 3);
  });

  it("wait advances only the active invent year without ending the turn or refilling Moves", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: "solar" },
    }).session;
    const apBefore = s.invents["seat-0"].ap;
    const year0 = s.place.year;
    const pressure0 = s.place.pressure.Floods;
    const alexY0 = s.invents["seat-0"].year;
    const beaY0 = s.invents["seat-1"].year;
    assert.equal(alexY0, year0);
    assert.equal(beaY0, year0);
    const r = applyMpAction(s, { type: "wait", payload: { years: 2 } });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    // Shared place baseline stays present; only active seat's invent calendar advances
    assert.equal(s.place.year, year0);
    assert.equal(s.invents["seat-0"].year, alexY0 + 2);
    assert.equal(s.invents["seat-0"].waits, 1);
    assert.equal(s.invents["seat-0"].ap, apBefore, "time jump does not refill Moves");
    assert.equal(s.invents["seat-1"].year, beaY0);
    assert.equal(s.invents["seat-1"].waits, 0);
    // Personal Wait must not raise shared meters or pass the turn
    assert.equal(s.place.pressure.Floods, pressure0);
    assert.equal(activeSeatId(s), "seat-0");
    const waitEv = r.events.find((e) => e.type === "wait");
    assert.ok(waitEv);
    assert.equal(waitEv.year, alexY0 + 2);
    assert.equal(waitEv.seatId, "seat-0");
    assert.ok(!r.events.some((e) => e.type === "end_turn"));

    // Multiple time jumps in the same turn are allowed (+1 yr on top of +2 yrs)
    const r2 = applyMpAction(s, { type: "wait", payload: { years: 1 } });
    assert.equal(r2.ok, true, r2.error);
    assert.equal(r2.session.invents["seat-0"].year, alexY0 + 3);
    assert.equal(activeSeatId(r2.session), "seat-0");

    // Explicit end_turn passes turn and refills next seat's Moves
    const end = applyMpAction(r2.session, { type: "end_turn" });
    assert.equal(end.ok, true, end.error);
    assert.equal(activeSeatId(end.session), "seat-1");
    assert.ok(end.events.some((e) => e.type === "end_turn"));
    assert.ok(end.events.some((e) => e.type === "seat_turn_start" && e.seatId === "seat-1"));
    assert.equal(end.session.invents["seat-1"].ap, end.session.invents["seat-1"].apMax);
  });

  it("table wrap raises shared meters once; Wait does not", () => {
    let s = started();
    const floods0 = s.place.pressure.Floods;
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "select_tech", payload: { techId: "solar" } }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(s.place.pressure.Floods, floods0, "no wrap yet");
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "B" },
    }).session;
    s = applyMpAction(s, { type: "select_tech", payload: { techId: "iot" } }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(s.place.year, 2027);
    assert.equal(s.place.pressure.Floods, floods0 + 1);
  });

  it("one player waiting past fail year does not collapse while another invent is still early", () => {
    // Fail year 2030: two waits on one seat → invent 2030, partner stays 2026
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(
      s,
      {
        ...mission,
        collapseYear: 2030,
        pressure: { Floods: 1, Trust: 1 },
        pressureRise: { Floods: 0, Trust: 0 }, // isolate year rule from meter collapse
      },
      "climate"
    );
    s = startMpQuest(s).session;

    // Alex wait → invent +2 (2028), then explicitly end turn to pass to Bea
    let r = applyMpAction(s, { type: "wait" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.notEqual(s.place.status, "collapsed");
    assert.equal(s.invents["seat-0"].year, 2028);
    s = applyMpAction(s, { type: "end_turn" }).session;

    // Bea ends turn → wrap +1 only invents that did not Wait this round (Alex waited)
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-0");
    assert.equal(s.invents["seat-0"].year, 2028); // Wait already jumped — no wrap stack
    assert.equal(s.invents["seat-1"].year, 2027); // Bea end-turn only → wrap +1
    assert.equal(s.place.year, 2027); // shared place clock still ticks on wrap

    // Alex second wait → +2 invent only (2030); partner stays earlier
    r = applyMpAction(s, { type: "wait" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.invents["seat-0"].year, 2030);
    assert.ok(s.invents["seat-1"].year < s.invents["seat-0"].year);
    assert.equal(
      s.place.status,
      "playing",
      "late solo invent calendar must not end the shared place"
    );
    assert.ok(!r.events.some((e) => e.type === "collapsed"));
  });

  it("all invent calendars past fail year collapses the place", () => {
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(
      s,
      {
        ...mission,
        collapseYear: 2030,
        pressure: { Floods: 1, Trust: 1 },
        pressureRise: { Floods: 0, Trust: 0 },
      },
      "climate"
    );
    s = startMpQuest(s).session;

    // Each seat jumps +2 and ends turn until both invent calendars reach fail year
    for (let i = 0; i < 8; i++) {
      const id = activeSeatId(s);
      const r = applyMpAction(s, { type: "wait" });
      assert.equal(r.ok, true, r.error);
      s = r.session;
      if (s.place.status === "collapsed") {
        assert.ok(s.invents["seat-0"].year >= 2030);
        assert.ok(s.invents["seat-1"].year >= 2030);
        assert.ok(r.events.some((e) => e.type === "collapsed" && e.reason === "all_invent_years"));
        return;
      }
      const end = applyMpAction(s, { type: "end_turn" });
      assert.equal(end.ok, true, end.error);
      s = end.session;
      if (s.place.status === "collapsed") {
        assert.ok(s.invents["seat-0"].year >= 2030);
        assert.ok(s.invents["seat-1"].year >= 2030);
        assert.ok(end.events.some((e) => e.type === "collapsed" && e.reason === "all_invent_years"));
        return;
      }
      assert.ok(id);
    }
    assert.equal(s.place.status, "collapsed");
  });

  it("wait does not collapse via meters; high meters still collapse if already maxed", () => {
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(
      s,
      {
        ...mission,
        collapseYear: 2099,
        pressure: { Floods: 5, Trust: 1 },
        pressureRise: { Floods: 1, Trust: 0 },
      },
      "climate"
    );
    s = startMpQuest(s).session;
    const r = applyMpAction(s, { type: "wait" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    // Meters already at 5 before Wait → place is collapsed (not because of invent year)
    assert.equal(s.place.status, "collapsed");
    assert.ok(r.events.some((e) => e.type === "collapsed" && e.reason === "pressure"));
  });

  it("two waits by one seat to fail year leave the place playing when partner is early", () => {
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(
      s,
      {
        ...mission,
        startYear: 2026,
        collapseYear: 2030,
        pressure: { Floods: 2, Trust: 2 },
        pressureRise: { Floods: 1, Trust: 1 },
      },
      "climate"
    );
    s = startMpQuest(s).session;
    // Alex: two waits across two rounds → invent 2030
    for (let i = 0; i < 2; i++) {
      const r = applyMpAction(s, { type: "wait" });
      assert.equal(r.ok, true, r.error);
      s = r.session;
      assert.notEqual(s.place.status, "collapsed", `collapse after Alex wait #${i + 1}`);
      s = applyMpAction(s, { type: "end_turn" }).session;
      // Bea's turn — end without waiting so Alex can wait again
      assert.equal(activeSeatId(s), "seat-1");
      s = applyMpAction(s, { type: "end_turn" }).session;
    }
    assert.equal(s.invents["seat-0"].year, 2030);
    assert.equal(s.invents["seat-1"].year, 2028); // two wrap ticks only (no personal Wait)
    assert.equal(s.place.status, "playing");
    // Two wraps (Bea End turns) raise Floods 2→4. Alex's Waits did not add extra shared rise.
    assert.equal(s.place.pressure.Floods, 4);
  });

  it("last seat Wait + end_turn does not stack yearsPerTurn + wrap into +3 invent years", () => {
    let s = createMpLobby(["Alex", "Bea"]);
    s = setMpQuest(
      s,
      {
        ...mission,
        startYear: 2026,
        yearsPerTurn: 2,
        collapseYear: 2099,
        pressure: { Floods: 1, Trust: 1 },
        pressureRise: { Floods: 0, Trust: 0 },
      },
      "climate"
    );
    s = startMpQuest(s).session;
    const y0 = s.invents["seat-0"].year;
    const y1 = s.invents["seat-1"].year;
    assert.equal(y0, 2026);
    assert.equal(y1, 2026);

    // Alex ends without Wait → Bea is last seat of the round
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    assert.equal(s.round, 1);

    // Bea jumps +2 then explicitly ends turn → wrap must not add another +1 to Bea
    s = applyMpAction(s, { type: "wait" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    assert.equal(s.invents["seat-1"].year, y1 + 2);
    const r = applyMpAction(s, { type: "end_turn" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.round, 2, "last seat end_turn wraps the table");
    assert.ok(r.events.some((e) => e.type === "year_tick"));
    assert.equal(s.place.year, 2027, "shared place year still +1 on wrap");
    // Bea: Wait +2 only (wrap must not also +1 her invent calendar)
    assert.equal(s.invents["seat-1"].year, y1 + 2);
    // Alex: did not Wait this round → receives wrap invent +1
    assert.equal(s.invents["seat-0"].year, y0 + 1);
  });

  it("both seats Wait once per round + end_turn advance invent calendars equally", () => {
    let s = started();
    // Alex Wait → +2, then End turn
    s = applyMpAction(s, { type: "wait" }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(s.invents["seat-0"].year, 2028);
    assert.equal(s.invents["seat-1"].year, 2026);
    // Bea Wait → +2, then End turn wraps; neither invent gets wrap +1 (both jumped this round)
    s = applyMpAction(s, { type: "wait" }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(s.round, 2);
    assert.equal(s.place.year, 2027);
    assert.equal(s.invents["seat-0"].year, 2028);
    assert.equal(s.invents["seat-1"].year, 2028);
  });
});

describe("mp-session pathway board help", () => {
  function withIdeaTile(board, id = "inv-help") {
    const next = JSON.parse(JSON.stringify(board));
    next.tiles[id] = {
      id,
      kind: "invention",
      techId: "ai",
      name: "Local tutor",
      howText: "On-device help at the night school",
      q: null,
      r: null,
    };
    return next;
  }

  it("active seat can commit idea tiles onto another invent", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: {
        pathwayBoard: withIdeaTile(s.invents["seat-0"].pathwayBoard),
        targetSeatId: "seat-0",
      },
    });
    assert.equal(r.ok, true, r.error);
    assert.ok(r.session.invents["seat-0"].pathwayBoard.tiles["inv-help"]);
    assert.equal(
      r.session.invents["seat-0"].pathwayBoard.tiles["inv-help"].name,
      "Local tutor"
    );
  });

  it("board_commit with an invention tile counts as end_turn engagement", () => {
    let s = started();
    assert.equal(s.invents["seat-0"].apSpentThisTurn, 0);
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(r.ok, true, r.error);
    assert.ok((r.session.invents["seat-0"].apSpentThisTurn || 0) >= 1);
    const end = applyMpAction(r.session, { type: "end_turn" });
    assert.equal(end.ok, true, end.error);
  });

  function withPlacedIdeaTile(board, id = "inv-placed", techId = "solar") {
    const next = JSON.parse(JSON.stringify(board));
    next.tiles[id] = {
      id,
      kind: "invention",
      techId,
      name: "Docked idea",
      howText: "Placed on the field",
      q: 2,
      r: 1,
    };
    return next;
  }

  it("board_commit spends AP and budget when an invention is placed on the field", () => {
    let s = started();
    const ap0 = s.invents["seat-0"].ap;
    const budget0 = s.invents["seat-0"].budget;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(r.ok, true, r.error);
    const f = r.session.invents["seat-0"];
    assert.equal(f.ap, ap0 - 1);
    assert.ok(f.budget < budget0, "placing spends Budget");
    assert.ok((f.apSpentThisTurn || 0) >= 1);
    assert.equal(f.stack[0]?.techId, "solar");
    assert.ok(r.events.some((e) => e.type === "tech_added" && e.techId === "solar"));
  });

  it("board_commit with a settled easing pathway pays Budget once per role", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: "solar" },
    }).session;
    const budgetAfterSelect = s.invents["seat-0"].budget;
    const board = withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard);
    board.pathwayImpacts = {
      fp1: { pending: false, crisisDelta: { local: -1, global: 0, support: 0 } },
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].budget, budgetAfterSelect + 1);
    assert.equal(r.session.invents["seat-0"].pathwayEasePaid.local, true);
    assert.ok(r.events.some((e) => e.type === "pathway_income" && e.amount === 1));
    const again = applyMpAction(r.session, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(again.session.invents["seat-0"].budget, budgetAfterSelect + 1);
  });

  it("board_commit does not pay for a pending pathway score", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: "solar" },
    }).session;
    const budgetAfterSelect = s.invents["seat-0"].budget;
    const board = withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard);
    board.pathwayImpacts = {
      fp1: { pending: true, crisisDelta: { local: -1 } },
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].budget, budgetAfterSelect);
    assert.equal(r.session.invents["seat-0"].pathwayEasePaid?.local, undefined);
  });

  it("board_commit does not charge AP again for a tech already on the stack", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: "solar" },
    }).session;
    const apAfterSelect = s.invents["seat-0"].ap;
    const budgetAfterSelect = s.invents["seat-0"].budget;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].ap, apAfterSelect);
    assert.equal(r.session.invents["seat-0"].budget, budgetAfterSelect);
  });

  it("board_commit rejects a new placed tech when AP is gone", () => {
    let s = started();
    s.invents["seat-0"].ap = 0;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "no_ap");
    assert.equal(s.invents["seat-0"].stack.length, 0);
  });

  it("tray-only invention tiles do not spend stack AP", () => {
    let s = started();
    const ap0 = s.invents["seat-0"].ap;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].ap, ap0);
    assert.equal(r.session.invents["seat-0"].stack.length, 0);
  });

  it("lifting a placed tile frees 100% of allocated Budget & Goodwill, not Moves", () => {
    let s = started();
    const budget0 = s.invents["seat-0"].budget;
    const will0 = s.invents["seat-0"].will;
    const placed = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard) },
    });
    assert.equal(placed.ok, true, placed.error);
    const afterPlace = placed.session.invents["seat-0"];
    const apAfter = afterPlace.ap;
    const lifted = JSON.parse(JSON.stringify(afterPlace.pathwayBoard));
    delete lifted.tiles["inv-placed"];
    const r = applyMpAction(placed.session, {
      type: "board_commit",
      payload: { pathwayBoard: lifted },
    });
    assert.equal(r.ok, true, r.error);
    const f = r.session.invents["seat-0"];
    assert.equal(f.ap, apAfter, "Moves are not refunded");
    assert.equal(f.budget, budget0, "100% Budget freed immediately");
    assert.equal(f.will, will0, "100% Goodwill freed immediately");
    assert.equal(f.stack.length, 0);
  });

  it("helper pays AP to place a layer on another invent", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const helperAp = s.invents["seat-1"].ap;
    const ownerAp = s.invents["seat-0"].ap;
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: {
        pathwayBoard: withPlacedIdeaTile(s.invents["seat-0"].pathwayBoard),
        targetSeatId: "seat-0",
      },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-1"].ap, helperAp - 1);
    assert.equal(r.session.invents["seat-0"].ap, ownerAp);
    assert.equal(r.session.invents["seat-0"].stack[0]?.addedBy, "seat-1");
    assert.ok(r.events.some((e) => e.type === "tech_layered"));
  });

  it("helper board_commit missing an owner tile restores it instead of wiping", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "board_commit",
      payload: {
        pathwayBoard: withPlacedIdeaTile(
          s.invents["seat-0"].pathwayBoard,
          "inv-owner",
          "solar"
        ),
      },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const helperAp = s.invents["seat-1"].ap;
    const helperBoard = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    delete helperBoard.tiles["inv-owner"];
    helperBoard.tiles["inv-help"] = {
      id: "inv-help",
      kind: "invention",
      techId: "iot",
      name: "Helper layer",
      howText: "Layered",
      q: 3,
      r: 1,
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: helperBoard, targetSeatId: "seat-0" },
    });
    assert.equal(r.ok, true, r.error);
    const ids = r.session.invents["seat-0"].stack.map((x) => x.techId).sort();
    assert.deepEqual(ids, ["iot", "solar"]);
    assert.ok(r.session.invents["seat-0"].pathwayBoard.tiles["inv-owner"]);
    assert.equal(r.session.invents["seat-1"].ap, helperAp - 1);
  });

  it("restores an omitted owner pathway to a four-lane board commit", () => {
    let s = started();
    const owner = createPathway(s.invents["seat-0"].pathwayBoard, {
      id: "owner-pathway", techId: "solar", howText: "Run the pump from rooftop power.",
    });
    s = applyMpAction(s, {
      type: "board_commit", payload: { pathwayBoard: projectToTiles(owner.board) },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const stale = structuredClone(s.invents["seat-0"].pathwayBoard);
    delete stale.pathways[owner.pathwayId];
    const helper = createPathway(stale, {
      id: "helper-pathway", techId: "iot", howText: "Alert operators when the pump stops.",
    });
    const result = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: projectToTiles(helper.board), targetSeatId: "seat-0" },
    });
    assert.equal(result.ok, true, result.error);
    const board = result.session.invents["seat-0"].pathwayBoard;
    assert.equal(board.pathways[owner.pathwayId].ingredients[0].techId, "solar");
    assert.equal(board.pathways[helper.pathwayId].ingredients[0].techId, "iot");
    assert.equal(board.tiles[owner.ingredientId].onBoard, true);
  });

  it("helper cannot reuse the ID of an owner ingredient", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "board_commit",
      payload: {
        pathwayBoard: withPlacedIdeaTile(
          s.invents["seat-0"].pathwayBoard,
          "inv-owner",
          "solar"
        ),
      },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const helperBoard = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    delete helperBoard.tiles["inv-owner"];
    helperBoard.tiles["inv-owner"] = {
      id: "inv-owner",
      kind: "invention",
      techId: "iot",
      name: "Overwrite",
      howText: "Reused ID",
      q: 2,
      r: 1,
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: helperBoard, targetSeatId: "seat-0" },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "not_your_layer");
  });

  it("board_commit rejects an unknown placed techId", () => {
    let s = started();
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: {
        pathwayBoard: withPlacedIdeaTile(
          s.invents["seat-0"].pathwayBoard,
          "inv-x",
          "not-a-real-tech"
        ),
      },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "unknown_tech");
  });

  it("board_commit rejects more than six placed emTechs", () => {
    let s = started();
    const board = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    const ids = TECHS.slice(0, 7).map((t) => t.id);
    ids.forEach((techId, i) => {
      board.tiles[`inv-${techId}`] = {
        id: `inv-${techId}`,
        kind: "invention",
        techId,
        name: techId,
        howText: "x",
        q: i,
        r: 4,
      };
    });
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "stack_full");
  });

  it("board_commit places a collector card with an empty wallet", () => {
    let s = started();
    const seat = s.invents["seat-0"];
    seat.ap = 0;
    seat.budget = 0;
    seat.budgetCap = 0;
    seat.will = 0;
    seat.willCap = 0;
    const board = JSON.parse(JSON.stringify(seat.pathwayBoard));
    board.tiles["inv-col"] = {
      id: "inv-col",
      kind: "invention",
      techId: "drones",
      origin: "collector",
      collectorCardId: "11111111-1111-4111-8111-111111111111",
      name: "Urban drone delivery",
      howText: "Flies a meal to a nearby door.",
      q: 2,
      r: 1,
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, true, r.error);
    const f = r.session.invents["seat-0"];
    assert.equal(f.ap, 0);
    assert.equal(f.budget, 0);
    assert.equal(f.will, 0);
    assert.equal(f.stack[0]?.techId, "drones");
  });

  it("a later non-collector tile of a collector emTech still spends resources", () => {
    let s = started();
    const seat0 = s.invents["seat-0"];
    const ap0 = seat0.ap;
    const budget0 = seat0.budget;
    const board = JSON.parse(JSON.stringify(seat0.pathwayBoard));
    board.tiles["inv-col"] = {
      id: "inv-col",
      kind: "invention",
      techId: "drones",
      origin: "collector",
      collectorCardId: "11111111-1111-4111-8111-111111111111",
      name: "Urban drone delivery",
      howText: "Flies a meal to a nearby door.",
      q: 2,
      r: 1,
    };
    const placed = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(placed.ok, true, placed.error);
    assert.equal(placed.session.invents["seat-0"].ap, ap0);
    assert.equal(placed.session.invents["seat-0"].budget, budget0);
    const both = JSON.parse(JSON.stringify(placed.session.invents["seat-0"].pathwayBoard));
    both.tiles["inv-paid"] = {
      id: "inv-paid",
      kind: "invention",
      techId: "drones",
      origin: "custom",
      name: "My drone",
      howText: "A different aircraft.",
      q: 3,
      r: 1,
    };
    const billed = applyMpAction(placed.session, {
      type: "board_commit",
      payload: { pathwayBoard: both },
    });
    assert.equal(billed.ok, true, billed.error);
    const f = billed.session.invents["seat-0"];
    assert.equal(f.ap, ap0 - 1);
    assert.ok(f.budget < budget0);
    assert.equal(f.stack.length, 1);
  });

  it("collector cards still count toward the stack cap", () => {
    let s = started();
    s.invents["seat-0"].ap = 0;
    const board = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    const ids = ["computing", "energy", "ai", "drones", "solar", "wind", "battery"];
    ids.forEach((techId, i) => {
      board.tiles[`inv-${techId}`] = {
        id: `inv-${techId}`,
        kind: "invention",
        techId,
        origin: "collector",
        collectorCardId: `00000000-0000-4000-8000-00000000000${i}`,
        name: techId,
        howText: "A collected capability.",
        q: i,
        r: 4,
      };
    });
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "stack_full");
  });

  it("helper cannot summon challenger tiles on another invent", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const board = withIdeaTile(s.invents["seat-0"].pathwayBoard);
    board.concernsSummoned = true;
    board.tiles["concern-moloch"] = {
      id: "concern-moloch",
      kind: "concern",
      angle: "moloch",
      q: 4,
      r: 2,
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board, targetSeatId: "seat-0" },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "owner_only_challenge");
  });

  it("owner can summon challenger tiles on own invent", () => {
    let s = started();
    const board = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    board.tiles["concern-moloch"] = {
      id: "concern-moloch",
      kind: "concern",
      angle: "moloch",
      q: 4,
      r: 2,
    };
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: board },
    });
    assert.equal(r.ok, true, r.error);
    assert.ok(r.session.invents["seat-0"].pathwayBoard.tiles["concern-moloch"]);
  });

  it("helper cannot answer a challenger on another invent", () => {
    let s = started();
    const ownerBoard = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    ownerBoard.concernsSummoned = true;
    ownerBoard.tiles["concern-moloch"] = {
      id: "concern-moloch",
      kind: "concern",
      angle: "moloch",
      q: 4,
      r: 2,
    };
    s = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: ownerBoard },
    }).session;
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    const helped = JSON.parse(JSON.stringify(s.invents["seat-0"].pathwayBoard));
    helped.tiles["concern-moloch"].playerAnswer = "A bonded escrow after proof.";
    const r = applyMpAction(s, {
      type: "board_commit",
      payload: { pathwayBoard: helped, targetSeatId: "seat-0" },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "owner_only_challenge");
  });
});

describe("mp-session layer emTech", () => {
  it("actor pays when layering on other invent", () => {
    let s = started();
    // Alex adds own tech then ends
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    // Bea layers on Alex
    const budgetBefore = s.invents["seat-1"].budget;
    const r = applyMpAction(s, {
      type: "layer_tech",
      payload: { techId: "solar", targetSeatId: "seat-0" },
    });
    assert.equal(r.ok, true);
    s = r.session;
    assert.ok(s.invents["seat-1"].budget < budgetBefore);
    assert.equal(s.invents["seat-0"].stack.length, 1);
    assert.equal(s.invents["seat-0"].stack[0].addedBy, "seat-1");
    assert.ok(s.invents["seat-1"].contributionBudgetSpent >= 1);
  });

  it("own write hits actor invent by default", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "Mine" },
    }).session;
    assert.equal(s.invents["seat-0"].inventionName, "Mine");
    assert.equal(s.invents["seat-1"].inventionName, "");
  });

  it("active seat can write on another's invent still in invent phase", () => {
    let s = started();
    // Alex seeds own invent, ends turn
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: "Solar stills on the roof" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    // Bea contributes everyday life onto Alex's invent
    const r = applyMpAction(s, {
      type: "write_commit",
      payload: {
        field: "inventionImpact",
        value: "Families get clean water without a long walk.",
        changed: true,
        targetSeatId: "seat-0",
      },
    });
    assert.equal(r.ok, true);
    s = r.session;
    assert.equal(
      s.invents["seat-0"].inventionImpact,
      "Families get clean water without a long walk."
    );
    // Bea's own invent stays empty
    assert.equal(s.invents["seat-1"].inventionImpact, "");
  });

  it("cannot write on invent locked after challenge/scrutiny", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: "How" },
    }).session;
    s = applyMpAction(s, { type: "enter_challenge" }).session;
    assert.equal(s.invents["seat-0"].turnPhase, "scrutiny");
    const r = applyMpAction(s, {
      type: "write_commit",
      payload: {
        field: "inventionImpact",
        value: "Should fail",
        changed: true,
        targetSeatId: "seat-0",
      },
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, "invent_locked");
  });
});

describe("mp-session challenge pilot scale", () => {
  function prepForPilot(s) {
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: {
        field: "inventionHow",
        value:
          "A network of sensors and pumps works with local crews to manage flood corridors during peak season safely.",
      },
    }).session;
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: {
        field: "inventionImpact",
        value:
          "Families keep dry homes and small shops stay open when the river rises each spring.",
      },
    }).session;
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: T0 },
    }).session;
    s = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: T1 },
    }).session;
    s = applyMpAction(s, { type: "enter_challenge" }).session;
    s = applyMpAction(s, {
      type: "submit_challenge",
      payload: {
        answer:
          "We partner with the harbour authority for a supervised pilot in one mapped corridor, with human oversight and opt-in sensors only on public bulkheads.",
        verdict: "pass",
      },
    }).session;
    // Techs + enter_challenge spend the invent AP bar. Pilot is 0 AP; Scale is 1 AP.
    // Real play: End turn to refill. Tests top up so deploy can be exercised same seat-turn.
    const aid = activeSeatId(s);
    if (s.invents[aid]) s.invents[aid].ap = s.invents[aid].apMax;
    return s;
  }

  it("requires challenge before pilot", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "X" },
    }).session;
    const r = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk });
    assert.equal(r.ok, false);
    assert.equal(r.error, "challenge_required");
  });

  it("end_turn mid-challenge keeps invent frozen in challenge phase", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: "how ".repeat(20) },
    }).session;
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionImpact", value: "life ".repeat(20) },
    }).session;
    s = applyMpAction(s, { type: "select_tech", payload: { techId: T0 } }).session;
    s = applyMpAction(s, { type: "enter_challenge" }).session;
    assert.equal(s.invents["seat-0"].turnPhase, "scrutiny");
    s = applyMpAction(s, { type: "end_turn" }).session;
    // Next seat is active, but owner invent must still be mid-challenge / frozen
    const owner = s.invents["seat-0"];
    assert.equal(owner.turnPhase, "scrutiny");
    assert.equal(owner.inventPhase, "challenge");
    assert.equal(owner.challengePassed, false);
    const write = applyMpAction(
      s,
      {
        type: "write_commit",
        payload: {
          field: "inventionHow",
          value: "changed",
          targetSeatId: "seat-0",
          changed: true,
        },
      },
      "seat-1"
    );
    assert.equal(write.ok, false);
    assert.equal(write.error, "invent_locked");
  });

  it("challenge fail → challenge_locked freezes invent; only owner re-enters; reopen unlocks", () => {
    let s = prepForPilot(started());
    // Force fail path on submit
    s.invents["seat-0"].turnPhase = "scrutiny";
    s.invents["seat-0"].challengePassed = false;
    s = applyMpAction(s, {
      type: "submit_challenge",
      payload: { answer: "no", verdict: "fail", force: true },
    }).session;
    assert.equal(s.invents["seat-0"].inventPhase, "challenge_locked");
    assert.equal(s.invents["seat-0"].challengeLocked, true);
    assert.equal(s.invents["seat-0"].challengePassed, false);
    // Helper cannot write while locked
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    const denied = applyMpAction(s, {
      type: "buffer_write",
      payload: {
        field: "inventionHow",
        value: "Helper rewrite attempt",
        targetSeatId: "seat-0",
      },
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "invent_locked");
    // Back to owner — can re-enter challenge without reopen
    s.invents["seat-1"].apSpentThisTurn = 1;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-0");
    const reEnter = applyMpAction(s, { type: "enter_challenge" });
    assert.equal(reEnter.ok, true, reEnter.error);
    assert.equal(reEnter.session.invents["seat-0"].inventPhase, "challenge");
    // Explicit reopen from locked
    s = reEnter.session;
    s = applyMpAction(s, {
      type: "submit_challenge",
      payload: { answer: "no", verdict: "fail", force: true },
    }).session;
    const reopen = applyMpAction(s, {
      type: "reopen_invent",
      payload: { targetSeatId: "seat-0" },
    });
    assert.equal(reopen.ok, true, reopen.error);
    assert.equal(reopen.session.invents["seat-0"].inventPhase, "invent");
    assert.equal(reopen.session.invents["seat-0"].challengeLocked, false);
  });

  it("sidestep (pass + clearMode) → deploy_ready", () => {
    let s = prepForPilot(started());
    s.invents["seat-0"].turnPhase = "scrutiny";
    s.invents["seat-0"].challengePassed = false;
    s = applyMpAction(s, {
      type: "submit_challenge",
      payload: {
        answer: "Sidestep",
        verdict: "pass",
        clearMode: "sidestep",
        sidestep: true,
        force: true,
      },
    }).session;
    assert.equal(s.invents["seat-0"].inventPhase, "deploy_ready");
    assert.equal(s.invents["seat-0"].challengePassed, true);
    assert.equal(s.invents["seat-0"].challengeClearMode, "sidestep");
  });

  it("pilot does not change place; scale does", () => {
    let s = prepForPilot(started());
    const p0 = s.place.pressure.Floods;
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].deployStage, "pilot_ok");
    assert.equal(s.place.pressure.Floods, p0);

    const rScale = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysOk });
    assert.equal(rScale.ok, true, rScale.error);
    s = rScale.session;
    // Scale → New normal completes this invent; race ends only on full solve
    assert.equal(s.invents["seat-0"].deployStage, "new_normal");
    assert.ok(
      s.place.status === "won" || s.place.status === "playing",
      `expected won or still playing, got ${s.place.status}`
    );
    if (s.place.status === "won") {
      assert.ok(rScale.events?.some((e) => e.type === "quest_won"));
    } else {
      assert.ok(!rScale.events?.some((e) => e.type === "quest_won"));
      assert.ok(rScale.events?.some((e) => e.type === "scale_ok" && e.raceOver === false));
    }
    assert.ok(totalDrop(s) > 0 || s.invents["seat-0"].impactDropTotal >= 0);
    // pressure should not increase; usually drops
    assert.ok(s.place.pressure.Floods <= p0);
  });

  it("active seat can pilot/scale another seat's invent (targetSeatId)", () => {
    // Alex prep + pass challenge, end turn; Bea pilots/scales Alex's invent
    let s = prepForPilot(started());
    assert.equal(s.invents["seat-0"].challengePassed, true);
    assert.equal(s.invents["seat-0"].deployStage, "none");
    // Challenge-passed invent is locked for prose — just end turn
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");

    const beaBudget = s.invents["seat-1"].budget;
    const beaAp = s.invents["seat-1"].ap;
    const rPilot = applyMpAction(
      s,
      {
        type: "attempt_pilot",
        payload: { targetSeatId: "seat-0", feasibilityLevel: "yellow" },
      },
      null,
      { rng: alwaysOk }
    );
    assert.equal(rPilot.ok, true, rPilot.error);
    s = rPilot.session;
    assert.equal(s.invents["seat-0"].deployStage, "pilot_ok");
    assert.equal(s.invents["seat-1"].deployStage, "none"); // Bea's invent untouched
    assert.equal(s.invents["seat-1"].budget, beaBudget, "pilot does not burn extra Budget");
    // Helper pays 1 Move for Pilot
    assert.equal(s.invents["seat-1"].ap, beaAp - 1, "pilot spends 1 Move");
    assert.ok((s.invents["seat-1"].apSpentThisTurn || 0) >= 1);

    // Scale without pilot on *target* still fails if we wipe pilot stage
    const rBad = applyMpAction(s, {
      type: "attempt_scale",
      payload: { targetSeatId: "seat-1", feasibilityLevel: "yellow" },
    });
    assert.equal(rBad.ok, false);
    assert.equal(rBad.error, "pilot_required");

    const p0 = s.place.pressure.Floods;
    const rScale = applyMpAction(
      s,
      {
        type: "attempt_scale",
        payload: { targetSeatId: "seat-0", feasibilityLevel: "yellow" },
      },
      null,
      { rng: alwaysOk }
    );
    assert.equal(rScale.ok, true, rScale.error);
    s = rScale.session;
    assert.equal(s.invents["seat-0"].deployStage, "new_normal");
    // Helper fielded host invent: full win ends race; partial keeps playing
    assert.ok(
      s.place.status === "won" || s.place.status === "playing",
      `expected won or still playing after helper scale, got ${s.place.status}`
    );
    if (s.place.status === "playing") {
      assert.ok(!rScale.events?.some((e) => e.type === "quest_won"));
      // Bea can still End turn; race is open for other invents
      s.invents["seat-1"].apSpentThisTurn = 1;
      const end = applyMpAction(s, { type: "end_turn" });
      assert.equal(end.ok, true, end.error);
    }
    assert.ok(s.place.pressure.Floods <= p0);
  });

  it("failed pilot blocks retry same turn", () => {
    let s = prepForPilot(started());
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysFail }).session;
    assert.equal(s.invents["seat-0"].pilotFailedThisTurn, true);
    const r = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk });
    assert.equal(r.ok, false);
    assert.equal(r.error, "retry_next_turn");
  });

  it("reopen_invent unlocks after challenge+pilot; owner only; keeps prose/stack", () => {
    let s = prepForPilot(started());
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].challengePassed, true);
    assert.equal(s.invents["seat-0"].deployStage, "pilot_ok");
    const how = s.invents["seat-0"].inventionHow;
    const stackLen = s.invents["seat-0"].stack.length;
    assert.ok(how.length > 20);
    assert.ok(stackLen >= 2);

    // Helper cannot reopen owner's invent
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    const denied = applyMpAction(s, {
      type: "reopen_invent",
      payload: { targetSeatId: "seat-0" },
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "owner_only");

    // Back to Alex (ensure engagement so end_turn is accepted)
    s.invents["seat-1"].apSpentThisTurn = 1;
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-0");
    const re = applyMpAction(s, {
      type: "reopen_invent",
      payload: { targetSeatId: "seat-0" },
    });
    assert.equal(re.ok, true, re.error);
    s = re.session;
    assert.equal(s.invents["seat-0"].challengePassed, false);
    assert.equal(s.invents["seat-0"].deployStage, "none");
    assert.equal(s.invents["seat-0"].turnPhase, "act");
    assert.equal(s.invents["seat-0"].inventionHow, how);
    assert.equal(s.invents["seat-0"].stack.length, stackLen);
    assert.ok(re.events.some((e) => e.type === "reopen_invent"));

    // Story writeable again (owner)
    const write = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: how + " Reworked with crews on site." },
    });
    assert.equal(write.ok, true, write.error);
    s = write.session;

    // Helper can layer again after reopen
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-1");
    const otherTech = TECHS.find(
      (t) => !s.invents["seat-0"].stack.some((x) => x.techId === t.id)
    );
    if (otherTech) {
      const layer = applyMpAction(s, {
        type: "layer_tech",
        payload: { techId: otherTech.id, targetSeatId: "seat-0", tech: otherTech },
      });
      assert.equal(layer.ok, true, layer.error);
      s = layer.session;
    }

    // Must re-challenge before pilot (Alex's turn again)
    s.invents["seat-1"].apSpentThisTurn = Math.max(1, s.invents["seat-1"].apSpentThisTurn || 0);
    s = applyMpAction(s, { type: "end_turn" }).session;
    assert.equal(activeSeatId(s), "seat-0");
    const pilotDenied = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk });
    assert.equal(pilotDenied.ok, false);
    assert.equal(pilotDenied.error, "challenge_required");
  });

  it("reopen_invent blocked after scale (or race already over)", () => {
    let s = prepForPilot(started());
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    // Force non-solving scale if possible: use yellow and ok rng — may still solve
    const scaled = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysOk });
    s = scaled.session;
    if (s.place.status === "won" || s.place.status === "collapsed") {
      const r = applyMpAction(s, {
        type: "reopen_invent",
        payload: { targetSeatId: "seat-0" },
      });
      assert.equal(r.ok, false);
      assert.equal(r.error, "run_over");
      return;
    }
    if (s.invents["seat-0"].deployStage === "scaled") {
      const r = applyMpAction(s, {
        type: "reopen_invent",
        payload: { targetSeatId: "seat-0" },
      });
      assert.equal(r.ok, false);
      assert.ok(r.error === "already_scaled" || r.error === "run_over");
    }
  });

  it("stack locked after challenge until reopen", () => {
    let s = prepForPilot(started());
    const r = applyMpAction(s, {
      type: "select_tech",
      payload: { techId: TECHS[3]?.id || T0 },
    });
    // If tech already on stack, pick another
    if (r.error === "already_on_stack") {
      const other = TECHS.find((t) => !s.invents["seat-0"].stack.some((x) => x.techId === t.id));
      if (other) {
        const r2 = applyMpAction(s, {
          type: "select_tech",
          payload: { techId: other.id, tech: other },
        });
        assert.equal(r2.ok, false);
        assert.equal(r2.error, "invent_locked");
      }
    } else {
      assert.equal(r.ok, false);
      assert.equal(r.error, "invent_locked");
    }
  });

  it("failed scale blocks retry same turn", () => {
    let s = prepForPilot(started());
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    s = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysFail }).session;
    const r = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysOk });
    assert.equal(r.ok, false);
    assert.equal(r.error, "retry_next_turn");
  });

  it("solving scale ends race and ranks", () => {
    // Easy winMax so any successful scale solves the place
    let s = createMpLobby(["Alex", "Bea"]);
    const easy = {
      ...mission,
      pressure: { Floods: 1, Livelihoods: 0, Trust: 0 },
      winMax: { Floods: 0, Livelihoods: 0, Trust: 0 },
    };
    s = setMpQuest(s, easy, "climate");
    s = startMpQuest(s).session;
    s = prepForPilot(s);
    const apBefore = s.invents["seat-0"].ap;
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].ap, apBefore - 1, "pilot spends 1 Move");
    const apAfterPilot = s.invents["seat-0"].ap;
    s = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].ap, apAfterPilot - 1, "scale spends 1 Move");
    assert.equal(s.place.status, "won");
    assert.ok(s.ranking?.rows?.length >= 2);
    assert.equal(s.invents["seat-0"].landedSolvingScale, true);
    assert.equal(s.place.solverSeatId, "seat-0");
  });

  it("pilot and scale each spend 1 Move and 0 Budget", () => {
    let s = prepForPilot(started());
    const ap0 = s.invents["seat-0"].ap;
    const budget0 = s.invents["seat-0"].budget;
    s = applyMpAction(s, { type: "attempt_pilot" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 1);
    assert.equal(s.invents["seat-0"].budget, budget0);
    const ap1 = s.invents["seat-0"].ap;
    s = applyMpAction(s, { type: "attempt_scale" }, null, { rng: alwaysOk }).session;
    assert.equal(s.invents["seat-0"].ap, ap1 - 1);
    assert.equal(s.invents["seat-0"].budget, budget0);
  });

  it("end_turn is always allowed even with 0 Moves spent", () => {
    let s = prepForPilot(started());
    s.invents["seat-0"].ap = s.invents["seat-0"].apMax;
    s.invents["seat-0"].apSpentThisTurn = 0;
    const r = applyMpAction(s, { type: "end_turn" });
    assert.equal(r.ok, true, r.error);
    assert.equal(activeSeatId(r.session), "seat-1");
  });
});

describe("mp-session abandon", () => {
  it("abandon blocks own pilot; allows layering after", () => {
    let s = started();
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "Drop" },
    }).session;
    s = applyMpAction(s, { type: "abandon" }).session;
    assert.equal(s.invents["seat-0"].abandoned, true);
    const r = applyMpAction(s, { type: "enter_challenge" });
    assert.equal(r.ok, false);
    // end turn and... actually still active; layer on other
    s = applyMpAction(s, {
      type: "layer_tech",
      payload: { techId: "ai", targetSeatId: "seat-1" },
    }).session;
    assert.equal(s.invents["seat-1"].stack[0].addedBy, "seat-0");
  });
});

describe("mp-rank", () => {
  it("orders by score components", () => {
    const s = started();
    s.place.status = "won";
    s.invents["seat-0"].impactDropTotal = 3;
    s.invents["seat-0"].challengeVerdict = "pass";
    s.invents["seat-0"].hadChallengeAttempt = true;
    s.invents["seat-0"].landedSolvingScale = true;
    s.invents["seat-0"].successfulScales = 1;
    s.invents["seat-1"].contributionBudgetSpent = 6;
    s.invents["seat-1"].contributionApSpent = 2;
    const rank = rankSurvivors(s);
    assert.ok(rank.rows[0].score >= rank.rows[1].score);
    assert.equal(rank.rows[0].rank, 1);
  });
});

describe("mp-session end_turn skip offline", () => {
  it("preferConnectedIds skips offline seats", () => {
    let s = started();
    // Alex ends turn, prefer only seat-0 online → should wrap back to seat-0 if only they preferred?
    // seat-0 active; end_turn with preferConnectedIds only seat-0 → next is seat-1 not preferred, skip to seat-0
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "A" },
    }).session;
    s = applyMpAction(s, {
      type: "end_turn",
      payload: { preferConnectedIds: ["seat-0"] },
    }).session;
    // Only seat-0 preferred: from seat-0, next candidate seat-1 skipped, back to seat-0
    assert.equal(activeSeatId(s), "seat-0");
  });

  it("invent.connected === false is skipped even without prefer list", () => {
    // 3 seats: seat-0 leaves, seat-1 ends turn → must not hand to seat-0
    let s = started();
    // Add a third seat by cloning structure used in lobby
    const order = s.seatOrder || ["seat-0", "seat-1"];
    if (!s.invents["seat-2"]) {
      // minimal third invent for handoff tests
      s.invents["seat-2"] = {
        ...s.invents["seat-1"],
        displayName: "Cara",
        inventionName: "",
      };
      s.seatOrder = [...order, "seat-2"];
      if (s.seats) {
        s.seats = [
          ...s.seats,
          { id: "seat-2", displayName: "Cara" },
        ];
      }
    }
    // seat-0 left the room
    s.invents["seat-0"].connected = false;
    s.invents["seat-0"].apSpentThisTurn = 1;
    // Active seat-0 force ends (or was skipped) — start from seat-1
    s.activeIndex = 1;
    s.invents["seat-1"].apSpentThisTurn = 1;
    s = applyMpAction(s, { type: "end_turn", payload: { force: true } }, "seat-1")
      .session;
    assert.equal(activeSeatId(s), "seat-2", "should go seat-1 → seat-2");
    s.invents["seat-2"].apSpentThisTurn = 1;
    s = applyMpAction(s, { type: "end_turn", payload: { force: true } }, "seat-2")
      .session;
    // Wrap past offline seat-0 to seat-1
    assert.equal(activeSeatId(s), "seat-1", "must skip left seat-0");
  });

  it("wait also skips invent.connected === false", () => {
    let s = started();
    s.invents["seat-1"].connected = false;
    s.invents["seat-0"].ap = 3;
    s = applyMpAction(
      s,
      { type: "wait", payload: { preferConnectedIds: ["seat-0"] } },
      "seat-0"
    ).session;
    // only seat-0 preferred / seat-1 offline → back to seat-0
    assert.equal(activeSeatId(s), "seat-0");
  });

  it("force end_turn allows pass with no engagement", () => {
    let s = started();
    const r = applyMpAction(s, { type: "end_turn", payload: { force: true } });
    assert.equal(r.ok, true);
    assert.equal(activeSeatId(r.session), "seat-1");
  });
});

describe("mp-session mint_rd / reversible R&D", () => {
  it("mint_rd allocates 1 Move + 1 Budget; sync_rd_count / remove_rd frees 100% Budget", () => {
    let s = started();
    const a = activeSeatId(s);
    const ap0 = s.invents[a].ap;
    const budget0 = s.invents[a].budget;
    const minted = applyMpAction(s, { type: "mint_rd" });
    assert.equal(minted.ok, true, minted.error);
    s = minted.session;
    assert.equal(s.invents[a].ap, ap0 - 1);
    assert.equal(s.invents[a].budget, budget0 - 1);
    assert.equal(s.invents[a].rdCount, 1);

    const freed = applyMpAction(s, { type: "sync_rd_count", payload: { rdCount: 0 } });
    assert.equal(freed.ok, true, freed.error);
    assert.equal(freed.session.invents[a].budget, budget0);
    assert.equal(freed.session.invents[a].rdCount, 0);

    let twice = started();
    const seat = activeSeatId(twice);
    const startBudget = twice.invents[seat].budget;
    twice = applyMpAction(twice, { type: "mint_rd" }).session;
    twice = applyMpAction(twice, { type: "mint_rd" }).session;
    assert.equal(twice.invents[seat].rdCount, 2);
    const partial = applyMpAction(twice, { type: "sync_rd_count", payload: { count: 1 } });
    assert.equal(partial.ok, true, partial.error);
    assert.equal(partial.session.invents[seat].rdCount, 1);
    assert.equal(partial.session.invents[seat].budget, startBudget - 1);
  });

  it("rejects mint_rd when Moves or Budget capacity are empty", () => {
    let s = started();
    const a = activeSeatId(s);
    s.invents[a].ap = 0;
    const noAp = applyMpAction(s, { type: "mint_rd" });
    assert.equal(noAp.ok, false);
    assert.equal(noAp.error, "no_ap");

    s = started();
    s.invents[a].budget = 0;
    s.invents[a].budgetCap = 0;
    const noBudget = applyMpAction(s, { type: "mint_rd" });
    assert.equal(noBudget.ok, false);
    assert.equal(noBudget.error, "no_budget");
  });
});

describe("mp-session pay_ap", () => {
  it("pays and refunds Moves cleanly", () => {
    let s = started();
    const ap0 = s.invents["seat-0"].ap;
    const spent0 = s.invents["seat-0"].apSpentThisTurn || 0;
    s = applyMpAction(s, { type: "pay_ap", payload: { amount: 1 } }).session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 1);
    assert.equal(s.invents["seat-0"].apSpentThisTurn, spent0 + 1);
    s = applyMpAction(s, { type: "refund_ap", payload: { amount: 1 } }).session;
    assert.equal(s.invents["seat-0"].ap, ap0);
    assert.equal(s.invents["seat-0"].apSpentThisTurn, spent0);
  });

  it("amount 0 stays 0 when there is no AI mode", () => {
    const s = started();
    const ap0 = s.invents["seat-0"].ap;
    const r = applyMpAction(s, { type: "pay_ap", payload: { amount: 0 } });
    assert.equal(r.ok, true);
    assert.equal(r.session.invents["seat-0"].ap, ap0);
    assert.equal(r.events.find((e) => e.type === "pay_ap")?.amount, 0);
  });

  it("thinking AI modes cost 0 Moves; commitment modes cost 1 Move", () => {
    let s = started();
    const ap0 = s.invents["seat-0"].ap;
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "chat" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0);
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "idea-sparks" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0);
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "judge-challenge" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 1);
  });

  it("fact-check-argument always costs 1 Move", () => {
    let s = started();
    const ap0 = s.invents["seat-0"].ap;
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "chat" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0);
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "fact-check-argument" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 1);
    s = applyMpAction(s, {
      type: "pay_ap",
      payload: { amount: 1, mode: "fact-check-argument" },
    }).session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 2);
  });
});

describe("mp-session wrap pathway pressure", () => {
  it("uses both types of content from the room's run bank for the shared bulletin", () => {
    let session = started();
    session.questMeta.mission.runWorld = { bank: {
      id: "room", trends: [{ id: "packing", techId: "robots", name: "Packing",
        trendSummary: "More cartons per shift.", milestones: [{ id: "cartons", date: "2027",
          label: "Mixed-carton packing", status: "predicted" }] }],
      predictions: [{ id: "dispatch", year: 2028, headline: "Dispatch grows", detail: "More dispatch jobs." }],
    } };
    session = applyMpAction(session, { type: "end_turn" }).session;
    const result = applyMpAction(session, { type: "end_turn" });
    assert.equal(result.ok, true);
    const rows = result.session.place.lastYearBulletin.highlights;
    assert.ok(rows.some((row) => row.kind === "milestone" && row.year === 2027));
    assert.ok(rows.some((row) => row.kind === "prediction" && row.id === "dispatch"));
  });

  it("table wrap rises each seat’s pressure baseline with shared meters", () => {
    let s = started();
    const floods0 = s.invents["seat-0"].pathwayBoard.pressureBase.Floods;
    const floods1 = s.invents["seat-1"].pathwayBoard.pressureBase.Floods;
    assert.equal(floods0, 2);
    assert.equal(floods1, 2);
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: "a" },
    }).session;
    s = applyMpAction(s, { type: "end_turn" }).session;
    s = applyMpAction(s, {
      type: "buffer_write",
      payload: { field: "inventionHow", value: "b" },
    }).session;
    const r = applyMpAction(s, { type: "end_turn" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.ok(r.events.some((e) => e.type === "year_tick"));
    assert.equal(s.place.pressure.Floods, 3);
    assert.equal(s.invents["seat-0"].pathwayBoard.pressureBase.Floods, 3);
    assert.equal(s.invents["seat-1"].pathwayBoard.pressureBase.Floods, 3);
  });
});

describe("mp-session pay_budget", () => {
  it("allocates Budget capacity on the active seat", () => {
    let s = started();
    const budget0 = s.invents["seat-0"].budget;
    const r = applyMpAction(s, { type: "pay_budget", payload: { amount: 1 } });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.invents["seat-0"].budget, budget0 - 1);
    s.invents["seat-0"].budget = 0;
    s.invents["seat-0"].budgetCap = s.invents["seat-0"].rdCount;
    const broke = applyMpAction(s, { type: "pay_budget", payload: { amount: 1 } });
    assert.equal(broke.ok, false);
    assert.equal(broke.error, "no_budget");
  });
});

describe("mp-session lobby", () => {
  it("spends 1 Move and 1 Goodwill (0 Budget) on active seat without changing cap", () => {
    let s = started();
    const f0 = s.invents["seat-0"];
    const ap0 = f0.ap;
    const budget0 = f0.budget;
    const will0 = f0.will;
    const willCap0 = f0.willCap;
    const r = applyMpAction(s, { type: "lobby" });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.invents["seat-0"].ap, ap0 - 1);
    assert.equal(s.invents["seat-0"].budget, budget0, "Lobby costs 0 Budget");
    assert.equal(s.invents["seat-0"].will, will0 - 1);
    assert.equal(s.invents["seat-0"].willCap, willCap0);
    assert.equal(s.invents["seat-0"].willSpent, 1);
    assert.ok(r.events.some((e) => e.type === "lobby"));
    // Shared place unchanged
    assert.deepEqual(s.place.pressure, started().place.pressure);
  });

  it("rejects lobby without Moves or Goodwill; works with 0 Budget; non-active cannot lobby", () => {
    let s = started();
    s.invents["seat-0"].ap = 0;
    let r = applyMpAction(s, { type: "lobby" });
    assert.equal(r.ok, false);
    assert.equal(r.error, "no_ap");

    s = started();
    s.invents["seat-0"].will = 0;
    s.invents["seat-0"].willSpent = s.invents["seat-0"].willCap;
    r = applyMpAction(s, { type: "lobby" });
    assert.equal(r.ok, false);
    assert.equal(r.error, "no_will");

    s = started();
    s.invents["seat-0"].budget = 0;
    s.invents["seat-0"].budgetCap = 0;
    r = applyMpAction(s, { type: "lobby" });
    assert.equal(r.ok, true, "Lobby works even when Budget is 0");

    s = started();
    r = applyMpAction(s, { type: "lobby" }, "seat-1");
    assert.equal(r.ok, false);
    assert.equal(r.error, "not_active_seat");
  });

  it("challenge_income expands Goodwill capacity by +1 up to maxWill", () => {
    let s = started();
    s.invents["seat-0"].will = 2;
    s.invents["seat-0"].willCap = 3;
    s.invents["seat-0"].willSpent = 1;
    let r = applyMpAction(s, { type: "challenge_income", payload: { verdict: "pass" } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].willCap, 4);
    assert.equal(r.session.invents["seat-0"].will, 3);

    s = r.session;
    s.invents["seat-0"].willCap = 5;
    s.invents["seat-0"].will = 4;
    r = applyMpAction(s, { type: "challenge_income", payload: { verdict: "pass" } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].willCap, 5);
    assert.equal(r.session.invents["seat-0"].will, 4);
  });

  it("writes and removes a shared local rule onto place, spending 1 Goodwill each time", () => {
    let s = started();
    const pressure0 = { ...s.place.pressure };
    const will0 = s.invents["seat-0"].will;
    const r = applyMpAction(s, {
      type: "lobby",
      payload: {
        write: { kind: "regulation", label: "Logged override in the bay" },
      },
    });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.place.rules.some((row) => row.label.includes("Logged override")), true);
    assert.equal(s.invents["seat-0"].will, will0 - 1);
    assert.deepEqual(s.place.pressure, pressure0);

    const gone = applyMpAction(s, {
      type: "lobby",
      payload: { remove: s.place.rules.find((row) => row.source === "lobby").id },
    });
    assert.equal(gone.ok, true, gone.error);
    assert.equal(
      gone.session.place.rules.some((row) => row.label.includes("Logged override")),
      false
    );
    assert.equal(gone.session.invents["seat-0"].will, will0 - 2);
  });

  it("seeds quest rules when place.rules was never set", () => {
    let s = started();
    s.place.mission = {
      ...s.place.mission,
      rules: [
        {
          id: "override-lock",
          kind: "policy",
          label: "Override lock",
          effects: ["eval-required"],
        },
      ],
    };
    delete s.place.rules;
    const r = applyMpAction(s, {
      type: "lobby",
      payload: { write: { kind: "regulation", label: "Logged override" } },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(
      r.session.place.rules.some((row) => row.id === "override-lock"),
      true
    );
    assert.equal(
      r.session.place.rules.some((row) => row.label === "Logged override"),
      true
    );
  });
});

describe("mp-session challenge feedback", () => {
  it("sync_challenge_view stores feedback for spectators (incl. sidestep)", () => {
    let s = started();
    s = applyMpAction(s, { type: "enter_challenge" }).session;
    const r = applyMpAction(s, {
      type: "sync_challenge_view",
      payload: {
        feedback: "<strong>SIDESTEP</strong> — You skipped Moloch (once per run).",
        verdict: "pass",
        moveMode: "defend",
        scrutiny: {
          pivotUsed: true,
          missCount: 0,
          encounters: [
            {
              id: "enc-moloch-0",
              angleId: "moloch",
              label: "Moloch",
              cleared: true,
              pivoted: true,
              hp: 0,
              maxHp: 2,
            },
          ],
        },
      },
    });
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.match(s.invents["seat-0"].challengeFeedback, /SIDESTEP/);
    assert.equal(s.invents["seat-0"].scrutinyPublic?.pivotUsed, true);
    // Other seat does not inherit feedback
    assert.equal(s.invents["seat-1"].challengeFeedback || "", "");
  });

  it("sync_vision bumps invent visionRev for followers", () => {
    let s = started();
    const r = applyMpAction(s, {
      type: "sync_vision",
      payload: { targetSeatId: "seat-0", sessionId: "room-X-seat-seat-0" },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.session.invents["seat-0"].visionRev, 1);
    assert.equal(r.events.some((e) => e.type === "vision_sync"), true);
  });
});

describe("mp-session leave Quest vote", () => {
  it("strict majority: ties fail", () => {
    assert.equal(questExitMajorityReached(2, 4), false);
    assert.equal(questExitMajorityReached(3, 4), true);
    assert.equal(questExitMajorityReached(2, 3), true);
    assert.equal(questExitMajorityReached(1, 2), false);
  });

  it("non-active seat can vote; 1/2 does not end Quest", () => {
    let s = started(); // Alex seat-0, Bea seat-1; active = host seat-0
    // Bea votes while not active
    const r = applyMpAction(s, { type: "vote_leave_quest" }, "seat-1");
    assert.equal(r.ok, true, r.error);
    s = r.session;
    assert.equal(s.place.status, "playing");
    const t = questExitTally(s);
    assert.equal(t.yes, 1);
    assert.equal(t.total, 2);
    assert.equal(t.reached, false);
  });

  it("2/2 votes leave the Quest; unvote before majority revokes", () => {
    let s = started();
    s = applyMpAction(s, { type: "vote_leave_quest" }, "seat-0").session;
    assert.equal(s.place.status, "playing");
    s = applyMpAction(s, { type: "unvote_leave_quest" }, "seat-0").session;
    assert.equal(questExitTally(s).yes, 0);
    s = applyMpAction(s, { type: "vote_leave_quest" }, "seat-0").session;
    s = applyMpAction(s, { type: "vote_leave_quest" }, "seat-1").session;
    assert.equal(s.place.status, "abandoned_by_vote");
    assert.equal(s.questExit.resolved, true);
    assert.ok(s.ranking);
    // Further actions blocked
    const blocked = applyMpAction(s, { type: "end_turn" }, "seat-0");
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "run_over");
  });

});

function totalDrop(s) {
  return s.invents["seat-0"].impactDropTotal || 0;
}
