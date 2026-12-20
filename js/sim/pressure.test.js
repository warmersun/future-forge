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
  applyPressureRise,
  applyPressureRiseYears,
  applyPressureDrop,
  previewPressureAfterWait,
  maxPressure,
} from "./pressure.js";
import { computeDeployDrop } from "./deploy.js";
import {
  isWin,
  collapseCause,
  isCollapsed,
  isMpPlaceCollapsed,
  isMpQuestOver,
  crisisMeterLevel,
  crisisHoldNeedLabel,
} from "./collapse.js";
import { scoreRun } from "./scoring.js";
import { applyAction } from "./actions.js";
import {
  techCost,
  deployActionCost,
  scaleActionCost,
  pathwayEaseGrant,
  pathwayEaseGrantFromImpacts,
  isHeavyTechCost,
  formatHeavyTechCost,
} from "./economy.js";
import { GAME, TECHS } from "../data.js";

describe("pressure", () => {
  it("applies full Wait rise (portside-style)", () => {
    const rise = { Floods: 1, Livelihoods: 1, Trust: 0 };
    const next = applyPressureRise({ Floods: 2, Livelihoods: 2, Trust: 1 }, rise);
    assert.deepEqual(next, { Floods: 3, Livelihoods: 3, Trust: 1 });
  });

  it("applyPressureRiseYears is whole years, never half", () => {
    const rise = { Floods: 1, Livelihoods: 1, Trust: 0 };
    const p = { Floods: 2, Livelihoods: 2, Trust: 1 };
    assert.deepEqual(applyPressureRiseYears(p, rise, 1), {
      Floods: 3,
      Livelihoods: 3,
      Trust: 1,
    });
    assert.deepEqual(applyPressureRiseYears(p, rise, 2), {
      Floods: 4,
      Livelihoods: 4,
      Trust: 1,
    });
  });

  it("preview matches Wait years (default 2)", () => {
    const p = { A: 2, B: 0 };
    assert.deepEqual(previewPressureAfterWait(p, { A: 1, B: 1 }), { A: 4, B: 2 });
    assert.deepEqual(previewPressureAfterWait(p, { A: 1, B: 1 }, 1), { A: 3, B: 1 });
  });

  it("drop allocates highest first", () => {
    const next = applyPressureDrop({ Floods: 4, Livelihoods: 2, Trust: 1 }, 3);
    assert.ok(maxPressure(next) < 5);
    assert.ok(next.Floods <= 4);
  });
});

describe("deploy drop", () => {
  it("matches baseline stack formula", () => {
    const techs = [
      { id: "a", domain: "power" },
      { id: "b", domain: "automator" },
      { id: "c", domain: "power" },
    ];
    const { drop, parts } = computeDeployDrop({
      techs,
      domains: ["power", "automator"],
      pairs: [["a", "b"]],
      inventionHow: "word ".repeat(30),
      inventionImpact: "word ".repeat(20),
      challengeVerdict: "pass",
      challengeAnswer: "x".repeat(60),
      suggested: ["a", "b"],
    });
    // 1+min(2,2)=3 stack + domain + synergy + words + pass + answer + suggested = 9
    assert.equal(drop, 9);
    assert.ok(parts.length >= 5);
  });
});

describe("collapse / win", () => {
  it("detects win and collapse", () => {
    assert.equal(isWin({ Floods: 1 }, { Floods: 2 }), true);
    assert.equal(isWin({ Floods: 3 }, { Floods: 2 }), false);
    assert.equal(isCollapsed({ year: 2030, collapseYear: 2032, pressure: { A: 5 } }), true);
    assert.equal(isCollapsed({ year: 2032, collapseYear: 2032, pressure: { A: 1 } }), true);
    assert.equal(
      collapseCause({ Runway: 5, Fit: 2 }, ["livelihood", "fulfillment"], { livelihood: "Runway", fulfillment: "Fit" }),
      "livelihood"
    );
    assert.equal(
      collapseCause({ Fit: 5 }, ["fulfillment", "buyIn"], { fulfillment: "Fit", buyIn: "The company" }, { year: 2027, collapseYear: 2032 }),
      "fulfillment"
    );
    assert.equal(
      collapseCause({ Runway: 3 }, ["livelihood"], { livelihood: "Runway" }, { year: 2032, collapseYear: 2032 }),
      "calendar"
    );
    assert.equal(isMpQuestOver("won"), true);
    assert.equal(isMpQuestOver("partial_locked"), false);
    assert.equal(isMpQuestOver("playing"), false);
    assert.equal(isMpQuestOver({ status: "collapsed" }), true);
  });

  it("crisisMeterLevel is relative to winMax", () => {
    // goal ≤1: 0–1 green, 2–3 yellow, 4–5 red
    assert.equal(crisisMeterLevel(0, 1), "cool");
    assert.equal(crisisMeterLevel(1, 1), "cool");
    assert.equal(crisisMeterLevel(2, 1), "warm");
    assert.equal(crisisMeterLevel(3, 1), "warm");
    assert.equal(crisisMeterLevel(4, 1), "hot");
    assert.equal(crisisMeterLevel(5, 1), "hot");
    // goal ≤0: only 0 is green
    assert.equal(crisisMeterLevel(0, 0), "cool");
    assert.equal(crisisMeterLevel(1, 0), "warm");
    // goal ≤2: 2 is still green
    assert.equal(crisisMeterLevel(2, 2), "cool");
    assert.equal(crisisMeterLevel(3, 2), "warm");
    // no goal → absolute severity
    assert.equal(crisisMeterLevel(1, null), "cool");
    assert.equal(crisisMeterLevel(3, undefined), "warm");
    assert.equal(crisisMeterLevel(4, null), "hot");
  });

  it("crisisHoldNeedLabel is words, not ≤", () => {
    assert.equal(crisisHoldNeedLabel(1), "need 1 or less");
    assert.equal(crisisHoldNeedLabel(0), "need 0 or less");
    assert.equal(crisisHoldNeedLabel(null), "");
    assert.equal(crisisHoldNeedLabel(undefined), "");
    assert.equal(crisisHoldNeedLabel(Number.NaN), "");
  });

  it("mp place year-fail only when all invents are late", () => {
    const base = {
      seatOrder: ["a", "b"],
      place: {
        year: 2026,
        collapseYear: 2030,
        pressure: { Floods: 1 },
        mission: { startYear: 2026, collapseYear: 2030 },
      },
      invents: {
        a: { year: 2030, abandoned: false },
        b: { year: 2026, abandoned: false },
      },
    };
    assert.equal(isMpPlaceCollapsed(base), false);
    // Missing year on partner counts as present (start), not place.year
    base.invents.b = { abandoned: false };
    assert.equal(isMpPlaceCollapsed(base), false);
    base.invents.b = { year: 2030, abandoned: false };
    assert.equal(isMpPlaceCollapsed(base), true);
    // Pressure still ends everyone regardless of years
    base.invents.b.year = 2026;
    base.place.pressure = { Floods: 5 };
    assert.equal(isMpPlaceCollapsed(base), true);
  });
});

describe("scoring", () => {
  it("awards three stars for early honest win", () => {
    const r = scoreRun({
      kind: "win",
      year: 2026,
      startYear: 2026,
      yearsPerTurn: 2,
      waits: 0,
      challengeVerdict: "pass",
      hadChallengeAttempt: true,
      timingLevel: "green",
      inventionHow: "A supervised pilot with human-in-the-loop review.",
      synergyPairCount: 1,
      domainCount: 2,
      suggestedHitCount: 2,
      challengeAnswerWords: 90,
    });
    assert.equal(r.stars, 3);
    assert.equal(r.v, 1);
  });

  it("collapse without attempt is zero stars", () => {
    const r = scoreRun({
      kind: "collapse",
      year: 2034,
      startYear: 2026,
      yearsPerTurn: 2,
      waits: 4,
      hadChallengeAttempt: false,
      challengeVerdict: null,
      timingLevel: "yellow",
      inventionHow: "",
      synergyPairCount: 0,
      domainCount: 1,
      suggestedHitCount: 0,
      challengeAnswerWords: 0,
    });
    assert.equal(r.stars, 0);
  });
});

describe("actions", () => {
  const base = () => ({
    year: 2026,
    turn: 0,
    waits: 0,
    pressure: { Floods: 2, Livelihoods: 2, Trust: 1 },
    ap: 3,
    apMax: 3,
    apSpentThisTurn: 0,
    writeCommitsThisTurn: 0,
    learnOpenedThisTurn: false,
    turnPhase: "act",
    selectedTechIds: [],
    pendingAi: null,
    challengePassed: false,
    challengeVerdict: null,
    hadChallengeAttempt: false,
    lastChallengeVerdict: null,
    budget: 5,
    will: 3,
    techAddedThisTurn: {},
    mission: {
      pressureRise: { Floods: 1, Livelihoods: 1, Trust: 0 },
      collapseYear: 2036,
    },
  });

  it("select_tech spends AP", () => {
    const r = applyAction(base(), { type: "select_tech", payload: { techId: "solar" } }, {
      features: { actionPoints: true },
    });
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, 2);
    assert.deepEqual(r.sim.selectedTechIds, ["solar"]);
  });

  it("select_tech enforces stackCap 3 (Spark)", () => {
    let s = base();
    s.ap = 10;
    const feats = { actionPoints: true, stackCap: 3 };
    for (const id of ["solar", "battery", "iot"]) {
      const r = applyAction(s, { type: "select_tech", payload: { techId: id } }, {
        features: feats,
      });
      assert.equal(r.ok, true, id);
      s = r.sim;
    }
    assert.equal(s.selectedTechIds.length, 3);
    const blocked = applyAction(
      s,
      { type: "select_tech", payload: { techId: "ai" } },
      { features: feats }
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "stack full");
    assert.equal(blocked.sim.selectedTechIds.length, 3);
  });

  it("select_tech allows 6 when stackCap is 6 (Workshop)", () => {
    let s = base();
    s.ap = 12;
    const feats = { actionPoints: true, stackCap: 6 };
    const ids = ["solar", "battery", "iot", "ai", "networks", "drones"];
    for (const id of ids) {
      const r = applyAction(s, { type: "select_tech", payload: { techId: id } }, {
        features: feats,
      });
      assert.equal(r.ok, true, id);
      s = r.sim;
    }
    assert.equal(s.selectedTechIds.length, 6);
    const blocked = applyAction(
      s,
      { type: "select_tech", payload: { techId: "wind" } },
      { features: feats }
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "stack full");
  });

  it("marks the twelve Spark starter techs", () => {
    const starters = TECHS.filter((t) => t.starter).map((t) => t.id).sort();
    assert.deepEqual(starters, [
      "ai",
      "battery",
      "drones",
      "gene-sequencing",
      "iot",
      "materials",
      "networks",
      "print3d",
      "robots",
      "solar",
      "transportation",
      "wind",
    ]);
    assert.equal(TECHS.some((t) => t.id === "quantum" && !t.starter), true);
  });

  it("reserve_ai in scrutiny restores scrutiny phase on resolve (AP stays spent)", () => {
    const s = base();
    s.turnPhase = "scrutiny";
    s.ap = 3;
    s.apSpentThisTurn = 0;
    const reserved = applyAction(
      s,
      {
        type: "reserve_ai",
        payload: { mode: "judge-scrutiny-move", reservedAp: 1, clientActionId: "a1" },
      },
      { features: { actionPoints: true } }
    );
    assert.equal(reserved.ok, true);
    assert.equal(reserved.sim.ap, 2);
    assert.equal(reserved.sim.apSpentThisTurn, 1);
    assert.equal(reserved.sim.turnPhase, "ai_pending");
    assert.equal(reserved.sim.pendingAi.resumePhase, "scrutiny");

    const resolved = applyAction(reserved.sim, { type: "resolve_ai" }, {
      features: { actionPoints: true },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.sim.ap, 2, "AP must stay spent on resolve");
    assert.equal(resolved.sim.apSpentThisTurn, 1);
    assert.equal(resolved.sim.turnPhase, "scrutiny", "must not drop to act after challenge judge");
  });

  it("reject_ai refunds AP and restores resume phase", () => {
    const s = base();
    s.turnPhase = "scrutiny";
    const reserved = applyAction(
      s,
      {
        type: "reserve_ai",
        payload: { mode: "judge-scrutiny-move", reservedAp: 1 },
      },
      { features: { actionPoints: true } }
    );
    const rejected = applyAction(reserved.sim, { type: "reject_ai" }, {
      features: { actionPoints: true },
    });
    assert.equal(rejected.ok, true);
    assert.equal(rejected.sim.ap, 3);
    assert.equal(rejected.sim.apSpentThisTurn, 0);
    assert.equal(rejected.sim.turnPhase, "scrutiny");
  });

  it("enter_challenge, write_commit, and open_learn cost 0 Moves; abandon_scrutiny leaves scrutiny", () => {
    const s = base();
    s.ap = 3;
    s.apSpentThisTurn = 0;
    const learned = applyAction(s, { type: "open_learn" }, { features: { actionPoints: true } });
    assert.equal(learned.ok, true);
    assert.equal(learned.sim.ap, 3);

    const wrote = applyAction(
      learned.sim,
      { type: "write_commit", payload: { changed: true } },
      { features: { actionPoints: true } }
    );
    assert.equal(wrote.ok, true);
    assert.equal(wrote.sim.ap, 3);

    const entered = applyAction(wrote.sim, { type: "enter_challenge" }, {
      features: { actionPoints: true },
    });
    assert.equal(entered.ok, true);
    assert.equal(entered.sim.ap, 3);
    assert.equal(entered.sim.apSpentThisTurn, 0);
    assert.equal(entered.sim.turnPhase, "scrutiny");

    const left = applyAction(entered.sim, { type: "abandon_scrutiny" }, {
      features: { actionPoints: true },
    });
    assert.equal(left.ok, true);
    assert.equal(left.sim.turnPhase, "act");
  });

  it("thinking AI is always free (0 Moves); commitment AI costs 1 Move", () => {
    const s = base();
    s.ap = 3;
    s.apSpentThisTurn = 0;
    const first = applyAction(
      s,
      { type: "reserve_ai", payload: { mode: "chat", reservedAp: 1 } },
      { features: { actionPoints: true } }
    );
    assert.equal(first.ok, true);
    assert.equal(first.sim.ap, 3);
    assert.equal(first.sim.pendingAi.reservedAp, 0);
    const resolved = applyAction(first.sim, { type: "resolve_ai" }, {
      features: { actionPoints: true },
    });
    const second = applyAction(
      resolved.sim,
      { type: "reserve_ai", payload: { mode: "idea-sparks", reservedAp: 1 } },
      { features: { actionPoints: true } }
    );
    assert.equal(second.ok, true);
    assert.equal(second.sim.ap, 3);
    assert.equal(second.sim.pendingAi.reservedAp, 0);
    const judge = applyAction(
      applyAction(second.sim, { type: "resolve_ai" }, { features: { actionPoints: true } }).sim,
      { type: "reserve_ai", payload: { mode: "judge-challenge", reservedAp: 1 } },
      { features: { actionPoints: true } }
    );
    assert.equal(judge.ok, true);
    assert.equal(judge.sim.ap, 2);
    assert.equal(judge.sim.pendingAi.reservedAp, 1);
  });

  it("end_turn is allowed even with 0 Moves spent (no end_turn_noop gate)", () => {
    const s = base();
    s.ap = 3;
    s.apSpentThisTurn = 0;
    const r = applyAction(s, { type: "end_turn" }, { features: { actionPoints: true } });
    assert.equal(r.ok, true);
    assert.equal(r.sim.year, 2027);
    assert.equal(r.sim.ap, 3);
  });

  it("reject_ai refunds a commitment Move and restores apSpentThisTurn", () => {
    const s = base();
    s.ap = 3;
    s.apSpentThisTurn = 0;
    const reserved = applyAction(
      s,
      { type: "reserve_ai", payload: { mode: "fact-check-argument", reservedAp: 1 } },
      { features: { actionPoints: true } }
    );
    assert.equal(reserved.sim.ap, 2);
    assert.equal(reserved.sim.apSpentThisTurn, 1);
    const rejected = applyAction(reserved.sim, { type: "reject_ai" }, {
      features: { actionPoints: true },
    });
    assert.equal(rejected.sim.ap, 3);
    assert.equal(rejected.sim.apSpentThisTurn, 0);
  });

  it("refund_ap restores Moves and decrements apSpentThisTurn", () => {
    const s = base();
    s.ap = 2;
    s.apSpentThisTurn = 1;
    const r = applyAction(s, { type: "refund_ap", payload: { amount: 1 } }, {
      features: { actionPoints: true },
    });
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, 3);
    assert.equal(r.sim.apSpentThisTurn, 0);
  });

  it("end_turn raises pressure one year (year +1 market round)", () => {
    const s = base();
    s.apSpentThisTurn = 1;
    s.ap = 2;
    const r = applyAction(s, { type: "end_turn" }, { features: { actionPoints: true } });
    assert.equal(r.ok, true);
    assert.equal(r.sim.year, 2027);
    assert.equal(r.sim.waits, 0);
    assert.deepEqual(r.sim.pressure, { Floods: 3, Livelihoods: 3, Trust: 1 });
    assert.equal(r.sim.ap, 3);
    assert.equal(r.sim.turn, 1);
    assert.ok((r.events || []).some((e) => e.type === "year_tick"));
  });

  it("select_tech after end_turn does not emit another year_tick", () => {
    let s = base();
    s.apSpentThisTurn = 1;
    s.ap = 2;
    s = applyAction(s, { type: "end_turn" }, { features: { actionPoints: true } }).sim;
    assert.ok(s.lastYearBulletin);
    const r = applyAction(
      s,
      {
        type: "select_tech",
        payload: { techId: "solar", tech: { id: "solar", readyYear: 2026, curve: "mature" } },
      },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true);
    assert.ok(!(r.events || []).some((e) => e.type === "year_tick"));
    assert.equal(r.sim.year, s.year); // year unchanged on tech pick
  });

  it("wait full-ticks crisis and burns AP", () => {
    const r = applyAction(
      base(),
      {
        type: "wait",
        payload: {
          mission: {
            yearsPerTurn: 2,
            pressureRise: { Floods: 1, Livelihoods: 1, Trust: 0 },
            collapseYear: 2036,
          },
        },
      },
      { features: { actionPoints: true }, apMax: GAME.apMax }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.year, 2028);
    assert.equal(r.sim.waits, 1);
    assert.deepEqual(r.sim.pressure, { Floods: 4, Livelihoods: 4, Trust: 1 });
    assert.equal(r.sim.ap, 3);
  });

  it("select_tech spends budget when budgetWill on", () => {
    const tech = { id: "solar", readyYear: 2026, curve: "mature" };
    const s = base();
    s.budget = 5;
    s.will = 3;
    const r = applyAction(
      s,
      { type: "select_tech", payload: { techId: "solar", tech } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.budget, 4);
    assert.equal(r.sim.ap, 2);
  });

  it("select_tech free adds a collector emTech without allocating capacity", () => {
    const s = base();
    s.ap = 0;
    s.budget = 0;
    s.budgetCap = 0;
    s.will = 0;
    s.willCap = 0;
    const tech = { id: "drones", readyYear: 2026, curve: "steep" };
    const r = applyAction(
      s,
      { type: "select_tech", payload: { techId: "drones", tech, free: true } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.ap, 0);
    assert.equal(r.sim.budget, 0);
    assert.deepEqual(r.sim.selectedTechIds, ["drones"]);
    assert.deepEqual(r.sim.freeTechIds, ["drones"]);
  });

  it("select_tech bill charges an emTech that a collector card already added", () => {
    const s = base();
    s.selectedTechIds = ["drones"];
    s.freeTechIds = ["drones"];
    s.ap = 3;
    s.budget = 5;
    s.budgetCap = 5;
    const tech = { id: "drones", readyYear: 2026, curve: "steep" };
    const r = applyAction(
      s,
      { type: "select_tech", payload: { techId: "drones", tech, bill: true } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.ap, 2);
    assert.equal(r.sim.budget, 4);
    assert.deepEqual(r.sim.selectedTechIds, ["drones"]);
    assert.deepEqual(r.sim.freeTechIds, []);
  });

  it("deselect_tech frees 100% of allocated Budget & Goodwill even on a later turn", () => {
    const earlyTech = { id: "fusion", readyYear: 2030, curve: "early" }; // 3 Budget, 1 Goodwill
    const techById = (id) => (id === "fusion" ? earlyTech : null);
    let s = base();
    s.budget = 5;
    s.budgetCap = 5;
    s.will = 3;
    s.willCap = 3;
    const added = applyAction(
      s,
      { type: "select_tech", payload: { techId: "fusion", tech: earlyTech } },
      { features: { actionPoints: true, budgetWill: true }, techById }
    );
    assert.equal(added.ok, true);
    assert.equal(added.sim.budget, 2);
    assert.equal(added.sim.will, 2);
    // Advance a full year before removing
    const nextYear = applyAction(
      added.sim,
      { type: "end_turn" },
      { features: { actionPoints: true, budgetWill: true }, techById }
    );
    assert.equal(nextYear.ok, true);
    const removed = applyAction(
      nextYear.sim,
      { type: "deselect_tech", payload: { techId: "fusion", tech: earlyTech } },
      { features: { actionPoints: true, budgetWill: true }, techById }
    );
    assert.equal(removed.ok, true);
    assert.equal(removed.sim.budget, 5, "100% Budget freed across turns");
    assert.equal(removed.sim.will, 3, "100% Goodwill freed across turns");
  });

  it("lobby costs 1 Move and 1 Goodwill (0 Budget) without changing Goodwill cap", () => {
    const s = base();
    s.budget = 5;
    s.budgetCap = 5;
    s.will = 3;
    s.willCap = 3;
    s.ap = 3;
    const r = applyAction(
      s,
      { type: "lobby" },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.budget, 5, "Lobby costs 0 Budget");
    assert.equal(r.sim.will, 2);
    assert.equal(r.sim.willCap, 3);
    assert.equal(r.sim.willSpent, 1);
    assert.equal(r.sim.ap, 2);

    // Spent Goodwill stays spent even after adding and removing a tech
    const ai = { id: "ai", readyYear: 2026, curve: "steep" }; // 1 Budget, 1 Goodwill
    const added = applyAction(
      r.sim,
      { type: "select_tech", payload: { techId: "ai", tech: ai } },
      { features: { actionPoints: true, budgetWill: true }, techById: () => ai }
    );
    assert.equal(added.ok, true, added.error);
    assert.equal(added.sim.will, 1);
    const removed = applyAction(
      added.sim,
      { type: "deselect_tech", payload: { techId: "ai" } },
      { features: { actionPoints: true, budgetWill: true }, techById: () => ai }
    );
    assert.equal(removed.ok, true, removed.error);
    assert.equal(removed.sim.will, 2, "Removing tech refunds tech Goodwill but keeps lobby spend");
  });

  it("lobby rejects when Goodwill is 0 without spending a Move", () => {
    const s = base();
    s.budget = 5;
    s.budgetCap = 5;
    s.will = 0;
    s.willCap = 3;
    s.willSpent = 3;
    s.ap = 3;
    const r = applyAction(
      s,
      { type: "lobby", payload: { write: { kind: "ban", label: "No idling" } } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, false);
    assert.equal(r.error, "no_will");
    assert.equal(r.sim.ap, 3, "Move not spent on rejected lobby");
  });

  it("lobby can write a local rule without dropping pressure and spends 1 Goodwill", () => {
    const s = base();
    s.budget = 5;
    s.will = 3;
    s.willCap = 3;
    s.ap = 3;
    s.pressure = { Jobs: 3 };
    const r = applyAction(
      s,
      {
        type: "lobby",
        payload: {
          write: {
            kind: "ban",
            label: "No gray override in the trauma bay",
            body: "Ramirez can still fire a two-finger override.",
          },
        },
      },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.rules.length, 1);
    assert.equal(r.sim.rules[0].kind, "ban");
    assert.equal(r.sim.rules[0].source, "lobby");
    assert.equal(r.sim.pressure.Jobs, 3);
    assert.equal(r.sim.will, 2);
    assert.equal(r.sim.willCap, 3);
    assert.equal(r.sim.willSpent, 1);
  });

  it("lobby can remove a local rule without dropping pressure and spends 1 Goodwill", () => {
    const s = base();
    s.budget = 5;
    s.will = 3;
    s.willCap = 3;
    s.ap = 3;
    s.pressure = { Jobs: 3 };
    s.rules = [
      {
        id: "piece-rate",
        kind: "policy",
        label: "Piece-rate follows robot pace",
        body: "The unit rate learns from robot clean runs.",
        source: "quest",
        status: "active",
        year: 2026,
      },
    ];
    const r = applyAction(
      s,
      { type: "lobby", payload: { remove: "piece-rate" } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.rules.length, 0);
    assert.equal(r.sim.pressure.Jobs, 3);
    assert.equal(r.sim.will, 2);
    assert.equal(r.sim.willCap, 3);
    assert.equal(r.sim.willSpent, 1);
    assert.equal(r.events.some((e) => e.op === "remove"), true);
  });

  it("removing the last rule then lobbying does not resurrect quest rules", () => {
    const s = base();
    s.budget = 5;
    s.will = 3;
    s.ap = 3;
    s.mission = {
      ...s.mission,
      rules: [
        {
          id: "override-lock",
          kind: "policy",
          label: "Override lock",
          effects: ["eval-required"],
        },
      ],
    };
    s.rules = [
      {
        id: "override-lock",
        kind: "policy",
        label: "Override lock",
        source: "quest",
        status: "active",
        year: 2026,
        effects: ["eval-required"],
      },
    ];
    const gone = applyAction(
      s,
      { type: "lobby", payload: { remove: "override-lock" } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(gone.ok, true, gone.error);
    assert.equal(gone.sim.rules.length, 0);
    const wrote = applyAction(
      gone.sim,
      {
        type: "lobby",
        payload: { write: { kind: "regulation", label: "Logged override" } },
      },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(wrote.ok, true, wrote.error);
    assert.equal(
      wrote.sim.rules.some((row) => row.id === "override-lock"),
      false
    );
    assert.equal(wrote.sim.rules.length, 1);
    assert.equal(wrote.sim.rules[0].label, "Logged override");
  });

  it("lobby seeds quest rules when the save never had a rules list", () => {
    const s = base();
    s.budget = 5;
    s.will = 3;
    s.ap = 3;
    s.mission = {
      ...s.mission,
      rules: [
        {
          id: "override-lock",
          kind: "policy",
          label: "Override lock",
        },
      ],
    };
    delete s.rules;
    const r = applyAction(
      s,
      {
        type: "lobby",
        payload: { write: { kind: "ban", label: "Harbor curfew" } },
      },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(
      r.sim.rules.some((row) => row.id === "override-lock"),
      true
    );
    assert.equal(
      r.sim.rules.some((row) => row.label === "Harbor curfew"),
      true
    );
  });

  it("mint_rd allocates 1 Move + 1 reversible Budget; remove_rd / sync_rd_count frees it", () => {
    const s = base();
    s.budget = 5;
    s.budgetCap = 5;
    s.ap = 3;
    const r = applyAction(
      s,
      { type: "mint_rd" },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.ap, 2);
    assert.equal(r.sim.budget, 4);
    assert.equal(r.sim.rdCount, 1);

    const freed = applyAction(
      r.sim,
      { type: "sync_rd_count", payload: { rdCount: 0 } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(freed.ok, true);
    assert.equal(freed.sim.budget, 5, "removing R&D frees 100% Budget");
    assert.equal(freed.sim.rdCount, 0);

    const twice = applyAction(
      applyAction(s, { type: "mint_rd" }, { features: { actionPoints: true, budgetWill: true } }).sim,
      { type: "mint_rd" },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(twice.sim.rdCount, 2);
    assert.equal(twice.sim.budget, 3);
    const partial = applyAction(
      twice.sim,
      { type: "sync_rd_count", payload: { count: 1 } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(partial.ok, true);
    assert.equal(partial.sim.rdCount, 1, "workshop count field must not zero a partial removal");
    assert.equal(partial.sim.budget, 4);
    const prefersRd = applyAction(
      twice.sim,
      { type: "sync_rd_count", payload: { rdCount: 2, count: 0 } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(prefersRd.sim.rdCount, 2);

    const noAp = applyAction(
      { ...r.sim, ap: 0 },
      { type: "mint_rd" },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(noAp.ok, false);
    assert.equal(noAp.error, "no_ap");
    const noBudget = applyAction(
      { ...r.sim, budgetCap: 1, budget: 0 },
      { type: "mint_rd" },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(noBudget.ok, false);
    assert.equal(noBudget.error, "no_budget");
  });

  it("challenge_income is positive-only (pass grows Goodwill, fail never shrinks it)", () => {
    const s = base();
    s.will = 3;
    s.willCap = 3;
    const fail = applyAction(
      s,
      { type: "challenge_income", payload: { verdict: "fail" } },
      { features: { budgetWill: true } }
    );
    assert.equal(fail.ok, true);
    assert.equal(fail.sim.will, 3);
    assert.equal(fail.sim.willCap, 3);

    const pass = applyAction(
      fail.sim,
      { type: "challenge_income", payload: { verdict: "pass" } },
      { features: { budgetWill: true } }
    );
    assert.equal(pass.ok, true);
    assert.equal(pass.sim.will, 4);
    assert.equal(pass.sim.willCap, 4);
  });

  it("deploy action spends 1 Move and 0 Budget", () => {
    const s = base();
    s.ap = 2;
    s.budget = 3;
    s.budgetCap = 3;
    s.will = 3;
    const r = applyAction(
      s,
      { type: "deploy", payload: { apCost: 1 } },
      { features: { actionPoints: true, budgetWill: true } }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, 1);
    assert.equal(r.sim.budget, 3);
  });

  it("pathway_income pays +1 Budget per newly eased role, once", () => {
    const s = base();
    s.budget = 2;
    const r = applyAction(
      s,
      { type: "pathway_income", payload: { crisisDelta: { local: -1, support: -1, global: 0 } } },
      { features: { budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.budget, 4);
    assert.deepEqual(r.sim.pathwayEasePaid, { local: true, support: true });
    const ev = (r.events || []).find((e) => e.type === "pathway_income");
    assert.equal(ev.amount, 2);
    const again = applyAction(
      r.sim,
      { type: "pathway_income", payload: { crisisDelta: { local: -2, support: -1 } } },
      { features: { budgetWill: true } }
    );
    assert.equal(again.ok, true);
    assert.equal(again.sim.budget, 4, "already-eased roles do not pay again");
    const global = applyAction(
      again.sim,
      { type: "pathway_income", payload: { crisisDelta: { global: -1 } } },
      { features: { budgetWill: true } }
    );
    assert.equal(global.sim.budget, 5);
    assert.equal(global.sim.pathwayEasePaid.global, true);
  });

  it("pathway_income skip and positive deltas pay nothing", () => {
    const s = base();
    s.budget = 3;
    const skip = applyAction(
      s,
      { type: "pathway_income", payload: { crisisDelta: { local: -1 }, skip: true } },
      { features: { budgetWill: true } }
    );
    assert.equal(skip.sim.budget, 3);
    const backlash = applyAction(
      s,
      { type: "pathway_income", payload: { crisisDelta: { local: 1, support: 0 } } },
      { features: { budgetWill: true } }
    );
    assert.equal(backlash.sim.budget, 3);
  });

  it("pathway_income also pays +1 Budget for personal-quest crisis roles (livelihood, fulfillment, buyIn)", () => {
    const s = base();
    s.budget = 5;
    s.budgetCap = 5;
    const r = applyAction(
      s,
      {
        type: "pathway_income",
        payload: { crisisDelta: { livelihood: -1, fulfillment: -1, buyIn: 0 } },
      },
      { features: { budgetWill: true } }
    );
    assert.equal(r.ok, true, r.error);
    assert.equal(r.sim.budget, 7);
    assert.equal(r.sim.budgetCap, 7);
    assert.deepEqual(r.sim.pathwayEasePaid, { livelihood: true, fulfillment: true });

    const second = applyAction(
      r.sim,
      {
        type: "pathway_income",
        payload: { crisisDelta: { livelihood: -2, buyIn: -1 } },
      },
      { features: { budgetWill: true } }
    );
    assert.equal(second.ok, true, second.error);
    assert.equal(second.sim.budget, 8);
    assert.equal(second.sim.budgetCap, 8);
    assert.deepEqual(second.sim.pathwayEasePaid, {
      livelihood: true,
      fulfillment: true,
      buyIn: true,
    });
  });
});

describe("economy", () => {
  it("techCost does not inflate all steep techs to 2", () => {
    const steep = techCost({ id: "x", readyYear: 2026, curve: "steep" });
    assert.equal(steep.budget, 1);
    assert.equal(steep.will, 0);
  });

  it("heavy tech cost badges appear only for frontier/Goodwill techs", () => {
    assert.equal(isHeavyTechCost({ budget: 1, will: 0 }), false);
    assert.equal(formatHeavyTechCost({ budget: 1, will: 0 }), "");
    assert.equal(isHeavyTechCost({ budget: 1, will: 1 }), true);
    assert.equal(formatHeavyTechCost({ budget: 1, will: 1 }), "1 Budget · 1 Goodwill");
    assert.equal(formatHeavyTechCost({ budget: 3, will: 1 }), "3 Budget · 1 Goodwill");
  });

  it("pilot and scale both cost 1 Move and 0 Budget (no hidden Goodwill thresholds)", () => {
    const pilot = deployActionCost();
    assert.equal(pilot.ap, 1);
    assert.equal(pilot.budget, 0);

    const scale = scaleActionCost();
    assert.equal(scale.ap, 1);
    assert.equal(scale.budget, 0);
    assert.equal(scale.will, 0);
  });

  it("pathwayEaseGrant is once per role and ignores pending impacts", () => {
    const g = pathwayEaseGrant({
      paid: {},
      crisisDelta: { local: { delta: -1 }, global: 0, support: -1 },
    });
    assert.equal(g.amount, 2);
    assert.deepEqual(g.roles, ["local", "support"]);
    const again = pathwayEaseGrant({
      paid: g.paid,
      crisisDelta: { local: -2, support: -1 },
    });
    assert.equal(again.amount, 0);
    const fromBoard = pathwayEaseGrantFromImpacts(
      {
        fp1: { pending: true, crisisDelta: { local: -1 } },
        fp2: { pending: false, crisisDelta: { local: -1, global: -1 } },
      },
      {}
    );
    assert.equal(fromBoard.amount, 2);
    assert.ok(fromBoard.roles.includes("local"));
    assert.ok(fromBoard.roles.includes("global"));
  });
});
