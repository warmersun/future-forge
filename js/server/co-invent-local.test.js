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

/**
 * Offline co-inventor lives in one module for the game server and the portal.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PATHWAY_INVENT_HINT,
  TUTOR_HINT,
  isTutorMode,
  localCoInvent,
  sanitizeHowTechId,
} from "./co-invent-local.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("local score-pathway crisis-role scoping", () => {
  const roleCases = [
    [], ["local"], ["global"], ["support"],
    ["local", "global"], ["local", "support"], ["global", "support"],
    ["local", "global", "support"],
  ];
  const pathway = {
    inventions: [{
      techId: "iot",
      howText: "A sensor alerts the dock crew before flood water reaches the parcel shelf.",
      timingLevel: "green",
    }],
  };
  const concerns = [{ angle: "moloch", playerAnswer: "The crew shares maintenance." }, { angle: "nature" }];
  const score = (context) => localCoInvent({ mode: "score-pathway", context });

  for (const roles of roleCases) {
    it(`keeps exactly ${JSON.stringify(roles)} without leaking fallback support relief`, () => {
      for (const crisisRoles of [roles, roles.map((role) => ({ role }))]) {
        const out = score({ pathway, concerns, crisisRoles });
        const expected = { local: -1, global: 0, support: -1 };
        assert.deepEqual(out.crisisDelta, Object.fromEntries(roles.map((role) => [role, expected[role]])));
        assert.deepEqual(Object.keys(out.crisisReasons), roles);
        for (const role of roles) assert.ok(out.crisisReasons[role].length > 0, role);
        assert.equal(out.source, "local");
        assert.equal(out.concerns.moloch.level, "yellow");
        assert.equal(out.concerns.nature.level, "red");
      }
    });
  }

  it("does not ease a miss without an explicit design change, or an unanswered concern", () => {
    const miss = { angle: "stakeholder", playerAnswer: "Someone pays.", answerQuality: "miss" };
    for (const inventChanged of [false, undefined, "false", true]) {
      const out = score({
        pathway, year: 2030, crisisRoles: ["local"],
        concerns: [{ ...miss, inventChanged }, { angle: "nature", inventChanged }],
      });
      assert.equal(out.concerns.stakeholder.level, inventChanged === true ? "yellow" : "red");
      assert.equal(out.concerns.nature.level, "red");
    }
  });

  it("gives listed zero-delta meters reasons without claiming relief", () => {
    const out = score({
      crisisRoles: ["local", "global", "support"],
      pathway: { inventions: [{ techId: "ai", timingLevel: "yellow", howText: "An idea." }] },
    });
    assert.deepEqual(out.crisisDelta, { local: 0, global: 0, support: 0 });
    for (const reason of Object.values(out.crisisReasons)) {
      assert.ok(reason.length > 0);
      assert.doesNotMatch(reason, /\b(eases|can ease)\b/i);
    }
  });

  it("fails closed for missing or invalid context roles", () => {
    for (const crisisRoles of [undefined, null, "local", {}, [null, {}, "invented"]]) {
      const out = score({ pathway, concerns, crisisRoles });
      assert.deepEqual(out.crisisDelta, {});
      assert.deepEqual(out.crisisReasons, {});
      assert.equal(out.concerns.moloch.level, "yellow");
    }
  });

  it("drops hostile-stack support penalties when support is absent", () => {
    const out = score({
      crisisRoles: [{ role: "local" }],
      pathway: { inventions: [{ techId: "computing", timingLevel: "red", howText: "A reactor powers the dock all day while the crew sorts parcels." }] },
    });
    assert.deepEqual(out.crisisDelta, { local: -1 });
    assert.deepEqual(out.crisisReasons, { local: "The how-text names a possible near-term mechanism, but the result still needs a real test." });
  });

  it("applies pure-policy clamps before removing absent roles and their reasons", () => {
    for (const roles of roleCases) {
      const out = score({
        crisisRoles: roles.map((role) => ({ role })),
        concerns,
        pathway: { inventions: [{ techId: "ai", timingLevel: "green", howText: "Pass a universal basic income bill to pay every resident enough to live." }] },
      });
      assert.deepEqual(out.crisisDelta, Object.fromEntries(roles.map((role) => [role, 0])));
      assert.deepEqual(Object.keys(out.crisisReasons), roles);
      for (const reason of Object.values(out.crisisReasons)) assert.ok(reason.length > 0);
      if (roles.includes("local")) assert.match(out.crisisReasons.local, /law or ban is not an invent/);
      assert.equal(out.concerns.moloch.level, "yellow");
    }
  });

  for (const globalId of ["automation", "rogue-si"]) {
    it(`preserves ${globalId} policy constraints only on listed roles`, () => {
      for (const roles of roleCases) {
        const out = score({
          globalId,
          crisisRoles: roles,
          pathway: { inventions: [{ techId: "ai", timingLevel: "green", howText: "A model schedules every parcel and replaces the crew at the sorting dock." }] },
        });
        const expected = { local: -1, global: 0, support: 1 };
        assert.deepEqual(out.crisisDelta, Object.fromEntries(roles.map((role) => [role, expected[role]])));
        assert.deepEqual(Object.keys(out.crisisReasons), roles);
        if (roles.includes("global")) {
          assert.match(out.crisisReasons.global, globalId === "automation" ? /surplus/ : /last call/);
        }
        if (roles.includes("support")) assert.ok(out.crisisReasons.support.length > 0);
      }
    });
  }
});

describe("co-invent local engine", () => {
  it("is imported by both servers instead of copied", () => {
    for (const rel of ["server.mjs", "portal/server.mjs"]) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      assert.equal(src.includes("function localCoInvent"), false, rel);
      assert.equal(src.includes("const PATHWAY_INVENT_HINT"), false, rel);
      assert.match(src, /co-invent-local\.mjs/, rel);
      assert.match(src, /sanitizeHowTechId/, rel);
    }
  });

  it("filters plain timing without a calendar", () => {
    const green = localCoInvent({
      mode: "assess-plain",
      messages: [],
      context: { inventionHow: "Build a farm", year: 2026, place: "Kiln Ferry" },
    });
    assert.equal(green.timing.level, "green");
    const yellow = localCoInvent({
      mode: "assess-plain",
      context: { inventionHow: "Farm" },
    });
    assert.equal(yellow.timing.level, "yellow");
    const red = localCoInvent({
      mode: "assess-plain",
      context: { inventionHow: "Teleport the harvest" },
    });
    assert.equal(red.timing.level, "red");
    assert.equal("worldClock" in green, false);
    assert.equal("stack" in green, false);
  });

  it("answers an empty chat from the local fallback", () => {
    const out = localCoInvent({
      mode: "chat",
      messages: [{ role: "user", content: "hello" }],
      context: {},
    });
    assert.equal(out.source, "local");
    assert.match(out.message, /Suggest stack/);
    assert.deepEqual(out.proposals.addTechIds, []);
  });

  it("lets the tutor offer a side-loaded localhost lesson", () => {
    assert.match(TUTOR_HINT, /http on localhost/);
    assert.doesNotMatch(TUTOR_HINT, /https only/);
    for (const rel of ["server.mjs", "portal/server.mjs"]) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      assert.match(src, /http on localhost for a side-loaded lesson/, rel);
      assert.doesNotMatch(src, /https only/, rel);
    }
  });

  it("keeps tutoring off when the learner turned it off", () => {
    assert.equal(isTutorMode({ tutorMode: false, isLearningModule: true }), false);
    assert.equal(isTutorMode({ tutorMode: true }), true);
    assert.equal(isTutorMode({ isLearningModule: true }), true);
  });

  it("names convergences in the shared pathway hint", () => {
    assert.match(PATHWAY_INVENT_HINT, /pathwayBoard\.convergences/);
    assert.match(PATHWAY_INVENT_HINT, /Do not claim a convergence that is not listed/);
  });

  it("draft-how names mint unless exactly one pathway is placed", () => {
    assert.match(PATHWAY_INVENT_HINT, /proposals\.howTarget/);
    const several = localCoInvent({
      mode: "draft-how",
      messages: [],
      context: {
        pathwayInvent: true,
        pathwayBoard: { pathways: [{}, {}] },
        availableTechs: [{ id: "ai", name: "AI", summary: "Models." }],
        selectedTechIds: ["ai"],
      },
    });
    assert.equal(several.proposals.howTarget, "mint");
    assert.equal(several.proposals.howTechId, "ai");
    const one = localCoInvent({
      mode: "draft-how",
      messages: [],
      context: {
        pathwayInvent: true,
        pathwayBoard: { pathways: [{}] },
        availableTechs: [{ id: "ai", name: "AI", summary: "Models." }],
        selectedTechIds: ["ai"],
      },
    });
    assert.equal(one.proposals.howTarget, "pathway");
    assert.equal(one.proposals.howTechId, null);
  });

  it("free-chat how drafts use the same pathway howTarget rule", () => {
    const several = localCoInvent({
      mode: "chat",
      messages: [{ role: "user", content: "how does this system work" }],
      context: {
        pathwayInvent: true,
        pathwayBoard: { pathways: [{}, {}] },
        availableTechs: [{ id: "ai", name: "AI", summary: "Models." }],
        selectedTechIds: ["ai"],
      },
    });
    assert.equal(several.proposals.howTarget, "mint");
    assert.equal(several.proposals.howTechId, "ai");
    assert.ok(several.proposals.inventionHow);
    const one = localCoInvent({
      mode: "chat",
      messages: [{ role: "user", content: "how does this system work" }],
      context: {
        pathwayInvent: true,
        pathwayBoard: { pathways: [{}] },
        availableTechs: [{ id: "ai", name: "AI", summary: "Models." }],
        selectedTechIds: ["ai"],
      },
    });
    assert.equal(one.proposals.howTarget, "pathway");
  });

  it("fact-check rejects every case when the live check is off", () => {
    const grounding =
      "Visible-parcel inspection and sorting instructions are granted from 2026.";
    const copied = localCoInvent({
      mode: "fact-check-argument",
      context: { claim: grounding, grounding },
    });
    assert.equal(copied.verdict, "reject");
    assert.match(copied.reason, /Live fact-check is off/);
    const novel = localCoInvent({
      mode: "fact-check-argument",
      context: {
        claim: "Robots already load every parcel on this shift without a person nearby.",
        grounding,
      },
    });
    assert.equal(novel.verdict, "reject");
    assert.match(novel.reason, /Live fact-check is off/);
  });

  it("drops howTechId that is not in the catalog", () => {
    assert.equal(sanitizeHowTechId("ai", ["ai", "iot"]), "ai");
    assert.equal(sanitizeHowTechId("laser-shark", ["ai", "iot"]), null);
    assert.equal(sanitizeHowTechId("  ", ["ai"]), null);
    assert.equal(sanitizeHowTechId(null, ["ai"]), null);
  });

  it("does not pass off a technical milestone as an offline social inference", () => {
    const bank = JSON.parse(fs.readFileSync(path.join(root, "predictions/default.json"), "utf8"));
    bank.predictions = [];
    const result = localCoInvent({ mode: "futurist-consider", context: {
      year: 2026, predictionsBank: bank, predictionsBankId: bank.id,
    } });
    assert.equal(result.consideration, null);
    assert.equal(result.exhausted, false);
    assert.ok(result.totalRemaining > 0);
  });

  it("handles futurist-consider locally with cross-domain selection and exhaustion", () => {
    const bank = {
      schema: "future-forge.predictions/v2",
      id: "local-futurist-bank",
      title: "Local Futurist Test",
      predictions: [
        {
          id: "societal-shift",
          year: 2027,
          headline: "Four-day workweeks spread",
          detail: "Employers adopt shorter weeks.",
          attribution: { name: "Test Futurist" },
        },
        {
          id: "far-future",
          year: 2035,
          headline: "Far future shift",
          detail: "Outside the +3 horizon.",
        },
      ],
    };
    const first = localCoInvent({
      mode: "futurist-consider",
      context: {
        year: 2027,
        place: "Harbor Town",
        trigger: "manual",
        boardTechIds: ["ai"],
        predictionsBank: bank,
        predictionsBankId: bank.id,
      },
    });
    assert.equal(first.source, "local");
    assert.equal(first.exhausted, false);
    assert.equal(first.totalRemaining, 0);
    assert.equal(first.consideration.entryId, "societal-shift");
    assert.equal(first.consideration.headline, "Four-day workweeks spread");
    assert.equal(first.consideration.attribution, "Test Futurist");
    assert.equal(first.consideration.introducedYear, 2027);
    assert.ok(first.consideration.connection.length > 0);
    assert.ok(first.consideration.question.length > 0);

    const second = localCoInvent({
      mode: "futurist-consider",
      context: {
        year: 2027,
        place: "Harbor Town",
        considerationIds: ["societal-shift"],
        predictionsBank: bank,
        predictionsBankId: bank.id,
      },
    });
    assert.equal(second.source, "local");
    assert.equal(second.consideration, null);
    assert.equal(second.exhausted, true);
    assert.equal(second.totalRemaining, 0);
  });
});
