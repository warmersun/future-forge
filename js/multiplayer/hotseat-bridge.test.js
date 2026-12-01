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
  createHotseatBridge,
  inventToSoloDeployStage,
  soloToInventDeployStage,
} from "./hotseat-bridge.js";

const mission = {
  id: "t",
  title: "Test",
  place: "Port",
  globalId: "climate",
  startYear: 2026,
  collapseYear: 2036,
  yearsPerTurn: 2,
  pressure: { Floods: 2, Trust: 1 },
  pressureRise: { Floods: 1, Trust: 0 },
  winMax: { Floods: 0, Trust: 1 },
  scene: "The quay floods again.",
  stakeholder: "Aisha",
  suggested: ["solar", "iot"],
};

describe("hotseat-bridge", () => {
  it("switches worlds without carrying a solo calendar or private reflection", () => {
    const bridge = createHotseatBridge();
    const state = {
      global: { id: "climate" }, selectedTechIds: [],
      pinnedPredictionsBank: { id: "solo-a" },
      runWorld: { bank: { id: "solo-a" } },
      companionReflection: "private solo reflection",
    };
    const picked = { ...mission, runWorld: { bank: { id: "room-b", predictions: [] }, packageRef: null, questId: mission.id } };
    assert.equal(bridge.startFromPick(["Alex", "Bea"], picked, "climate").ok, true);
    bridge.hydrateSoloState(state);
    assert.equal(state.runWorld.bank.id, "room-b");
    assert.equal(state.pinnedPredictionsBank, null);
    assert.equal(state.companionReflection, "");
    state.runWorld.bank.id = "client-mutation";
    bridge.hydrateSoloState(state);
    assert.equal(state.runWorld.bank.id, "room-b");
    assert.equal(bridge.startFromPick(["Alex", "Bea"], mission, "climate").ok, true);
    bridge.hydrateSoloState(state);
    assert.equal(state.runWorld.bank, null);
    assert.equal(state.runWorld.packageRef, null);
  });

  it("maps deploy stages", () => {
    assert.equal(inventToSoloDeployStage("pilot_ok"), "pilot");
    assert.equal(inventToSoloDeployStage("scaled"), "scale");
    assert.equal(inventToSoloDeployStage("new_normal"), "new_normal");
    assert.equal(soloToInventDeployStage("pilot"), "pilot_ok");
    assert.equal(soloToInventDeployStage("scale"), "scaled");
    assert.equal(soloToInventDeployStage("new_normal"), "new_normal");
  });

  it("starts session and hydrates solo state", () => {
    const b = createHotseatBridge();
    const r = b.startFromPick(["Alex", "Bea"], mission, "climate");
    assert.equal(r.ok, true);
    assert.equal(b.getActiveId(), b.getViewId());
    const state = {
      global: { id: "climate", title: "Climate" },
      selectedTechIds: [],
    };
    b.hydrateSoloState(state, { global: state.global });
    assert.equal(state.mission.title, "Test");
    assert.equal(state.inventionName, "");
    assert.equal(state.pressure.Floods, 2);
    assert.equal(state.ap, 3);
    assert.equal(state.year, 2026);
    assert.equal(state.mp.mode, "hotseat");
  });

  it("hydrates place.rules and writes them back on sync", () => {
    const b = createHotseatBridge();
    const r = b.startFromPick(
      ["Alex", "Bea"],
      {
        ...mission,
        rules: [
          { id: "lock", kind: "policy", label: "Override lock" },
        ],
      },
      "climate"
    );
    assert.equal(r.ok, true);
    const state = { global: { id: "climate" }, selectedTechIds: [] };
    b.hydrateSoloState(state, { global: state.global });
    assert.equal(state.rules.some((row) => row.id === "lock"), true);
    state.rules = [];
    b.syncSoloToSession(state);
    assert.deepEqual(b.getSession().place.rules, []);
    const other = { global: { id: "climate" }, selectedTechIds: [] };
    b.hydrateSoloState(other, { global: other.global });
    assert.deepEqual(other.rules, []);
  });

  it("wait advances only active invent year without ending turn; passDevice rotates seat", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    const alex = b.getActiveId();
    const bea = b.getSession().seatOrder[1];
    b.layerTechOnView("iot", { id: "iot", curve: "mature", readyYear: 2026 });
    const apBeforeWait = b.getSession().invents[alex].ap;
    const r = b.waitShared({});
    assert.equal(r.ok, true, r.error);
    const s = b.getSession();
    assert.equal(s.place.year, 2026);
    assert.equal(s.invents[alex].year, 2028);
    assert.equal(s.invents[alex].waits, 1);
    assert.equal(s.invents[alex].ap, apBeforeWait, "time jump does not refill Moves");
    assert.equal(s.invents[bea].year, 2026);
    assert.equal(s.invents[bea].waits, 0);
    // Active seat remains Alex until explicit End turn (passDevice)
    assert.equal(b.getActiveId(), alex);
    const pass = b.passDevice();
    assert.equal(pass.ok, true, pass.error);
    assert.equal(b.getActiveId(), bea);
    const state = { global: { id: "climate" }, selectedTechIds: [] };
    b.hydrateSoloState(state, { global: state.global });
    assert.equal(state.year, 2026);
    assert.equal(state.waits, 0);
    // Viewing Alex still shows their waited invent year for feasibility
    b.setViewSeat(alex);
    b.hydrateSoloState(state, { global: state.global });
    assert.equal(state.year, 2028);
    assert.equal(state.waits, 1);
  });

  it("cycles view and layers tech on other invent", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    const bea = b.getSession().seatOrder[1];
    b.setViewSeat(bea);
    assert.equal(b.viewingOther(), true);
    const r = b.layerTechOnView("solar", { id: "solar", curve: "mature", readyYear: 2026 });
    assert.equal(r.ok, true);
    const stack = b.getSession().invents[bea].stack;
    assert.equal(stack[0].techId, "solar");
    assert.equal(stack[0].addedBy, b.getActiveId());
  });

  it("rejects Wait while viewing another seat's invent", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    const alex = b.getActiveId();
    const bea = b.getSession().seatOrder[1];
    b.layerTechOnView("iot", { id: "iot", curve: "mature", readyYear: 2026 });
    b.setViewSeat(bea);
    assert.equal(b.viewingOther(), true);
    const denied = b.waitShared({});
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "wait_own_invent_only");
    // Active seat's invent year unchanged
    assert.equal(b.getSession().invents[alex].year, 2026);
    // Own invent still allowed
    b.setViewSeat(alex);
    const ok = b.waitShared({});
    assert.equal(ok.ok, true, ok.error);
    assert.equal(b.getSession().invents[alex].year, 2028);
  });

  it("passDevice rotates active seat", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    // spend something so end_turn works
    b.layerTechOnView("iot", { id: "iot", curve: "mature", readyYear: 2026 });
    const a0 = b.getActiveId();
    const r = b.passDevice();
    assert.equal(r.ok, true);
    assert.notEqual(b.getActiveId(), a0);
    assert.equal(b.getViewId(), b.getActiveId());
  });

  it("can contribute story on other invent; challenge only on own", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    const bea = b.getSession().seatOrder[1];
    assert.equal(b.canFaceChallenge(), true);
    b.setViewSeat(bea);
    assert.equal(b.viewingOther(), true);
    assert.equal(b.canContributeStory(), true);
    assert.equal(b.canFaceChallenge(), false);
    assert.equal(b.viewedPhase(), "invent");
  });

  it("freezes helpers in challenge; allows tech help in deploy", () => {
    const b = createHotseatBridge();
    b.startFromPick(["Alex", "Bea"], mission, "climate");
    const alex = b.getActiveId();
    const bea = b.getSession().seatOrder[1];

    // Spend then pass device to Bea
    b.layerTechOnView("iot", { id: "iot", curve: "mature", readyYear: 2026 });
    const pass = b.passDevice();
    assert.equal(pass.ok, true);
    assert.equal(b.getActiveId(), bea);

    // Alex's invent is mid-challenge while Bea is active
    const s = b.getSession();
    s.invents[alex].turnPhase = "scrutiny";
    s.invents[alex].challengePassed = false;
    b.setSession(s);
    b.setViewSeat(alex);
    assert.equal(b.viewingOther(), true);
    assert.equal(b.viewedPhase(), "challenge");
    assert.equal(b.canContributeStory(), false);
    assert.equal(b.canEditStack(), false);
    assert.equal(b.canFaceChallenge(), false);
    assert.equal(b.canHelpDeploy(), false);
    assert.equal(b.canRunDeploy(), false);
    const blocked = b.layerTechOnView("solar", {
      id: "solar",
      curve: "mature",
      readyYear: 2026,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "challenge_locked");

    // Alex passed challenge → invent locked; Bea may Pilot/Scale, not layer
    const s2 = b.getSession();
    s2.invents[alex].turnPhase = "between_stages";
    s2.invents[alex].challengePassed = true;
    s2.invents[alex].deployStage = "none";
    b.setSession(s2);
    b.setViewSeat(alex);
    assert.equal(b.viewedPhase(), "deploy");
    assert.equal(b.canContributeStory(), false);
    assert.equal(b.canEditStack(), false);
    assert.equal(b.canHelpDeploy(), false);
    assert.equal(b.canRunDeploy(), true);
    assert.equal(b.canFaceChallenge(), false); // Bea is not owner (challenge)
    const noLayer = b.layerTechOnView("solar", {
      id: "solar",
      curve: "mature",
      readyYear: 2026,
    });
    assert.equal(noLayer.ok, false);

    // Pass device back to Alex (owner), then reopen invent
    let sess = b.getSession();
    sess.invents[bea].apSpentThisTurn = 1;
    b.setSession(sess);
    assert.equal(b.passDevice().ok, true);
    assert.equal(b.getActiveId(), alex);
    b.setViewSeat(alex);
    const re = b.reopenInvent();
    assert.equal(re.ok, true, re.error);
    assert.equal(b.forgePhase(alex), "invent");
    assert.equal(b.viewedPhase(), "invent");
    assert.equal(b.canRunDeploy(), false);
    assert.equal(b.canFaceChallenge(), true);
    assert.equal(b.canContributeStory(), true);
    assert.equal(b.canEditStack(), true);
  });

  it("replaces leftover solo board entries when forcePathwayBoard is set", () => {
    const b = createHotseatBridge();
    const r = b.startFromPick(["Alex", "Bea"], mission, "climate");
    assert.equal(r.ok, true);
    const leftover = {
      tiles: {
        "crisis-local": { id: "crisis-local", kind: "crisis", q: 0, r: 0 },
        inv: { id: "inv", kind: "invention", techId: "drones", q: 1, r: 0 },
        "concern-moloch": {
          id: "concern-moloch",
          kind: "concern",
          q: 2,
          r: 0,
        },
      },
    };
    const state = {
      global: { id: "climate" },
      selectedTechIds: [],
      pathwayBoard: leftover,
    };
    b.hydrateSoloState(state, { global: state.global });
    assert.ok(state.pathwayBoard.tiles.inv, "in-session prefer keeps leftover mint");
    assert.ok(state.pathwayBoard.tiles["concern-moloch"]);

    b.hydrateSoloState(state, { global: state.global, forcePathwayBoard: true });
    assert.equal(state.pathwayBoard.tiles.inv, undefined);
    assert.equal(state.pathwayBoard.tiles["concern-moloch"], undefined);
  });
});
