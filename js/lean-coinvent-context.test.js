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
  leanCoInventContext,
  inventDraftFieldsForContext,
} from "./lean-coinvent-context.js";

const leftoverSnap = {
  year: 2025,
  place: "Old Place",
  grounding: null,
  missionTitle: "Payout before the ice truck leaves",
  missionScene: "Mira dumps meltwater.",
  inventionName: "LeftoverName",
  inventionHow: "board-wide how should not win",
  inventionImpact: "A leftover everyday-life paragraph.",
  selectedTechIds: ["ai"],
  techsForIds: (ids) => ids.map((id) => ({ id, name: id })),
  selectedTechs: () => [{ id: "ai", name: "AI" }],
  challenge: { title: "Payout", problem: "Mira dumps meltwater." },
};

describe("leanCoInventContext personal quests", () => {
  const character = {
    name: "Mara",
    role: "Night clerk",
    standing: "worker",
    skills: "Closes the books.",
    interests: "Wants the night shift to stay human.",
    situation: "Two months of rent.",
    extra: "do not send",
  };

  it("sends focus and the person on score, timing, and pose", () => {
    const snap = { ...leftoverSnap, focus: "personal", character };
    for (const mode of ["score-pathway", "assess-feasibility", "pose-challenge"]) {
      const ctx = leanCoInventContext(
        mode,
        mode === "pose-challenge"
          ? { challengeAngle: "stakeholder", pathway: { inventions: [] } }
          : { inventionHow: "Keeps a night ledger." },
        snap
      );
      assert.equal(ctx.focus, "personal");
      assert.equal(ctx.character.name, "Mara");
      assert.equal(ctx.character.standing, "worker");
      assert.equal(ctx.character.situation, "Two months of rent.");
      assert.equal(ctx.character.extra, undefined);
    }
  });

  it("omits focus and character on a world quest", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      { inventionHow: "A crane.", focus: "world", character },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "focus"), false);
    assert.equal(Object.hasOwn(ctx, "character"), false);
  });
});

describe("leanCoInventContext assess-feasibility", () => {
  it("preserves compact package identity without sending a bank body", () => {
    const packageRef = { packageId: "dock", revision: `sha256:${"ab".repeat(32)}`, questId: "dock" };
    for (const mode of ["chat", "assess-feasibility", "score-pathway", "pose-challenge"]) {
      const context = leanCoInventContext(mode, {}, {
        ...leftoverSnap, packageRef, runId: "11111111-1111-4111-8111-111111111111",
        predictionsBank: { id: "bank", predictions: [{ id: "row", detail: "full bank body" }] },
      });
      assert.deepEqual(context.packageRef, packageRef);
      assert.equal(context.runId, "11111111-1111-4111-8111-111111111111");
      assert.equal(context.predictionsBank, undefined);
    }
  });

  it("omits inventionName even when extra sends null and snap has a leftover name", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "stablecoin wallet gives instant settlement",
        inventionName: null,
        selectedTechIds: ["crypto"],
        year: 2026,
        place: "Saltpier Market (fictive)",
      },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "inventionName"), false);
    assert.ok(!JSON.stringify(ctx).includes("LeftoverName"));
    assert.equal(ctx.inventionHow, "stablecoin wallet gives instant settlement");
    assert.deepEqual(ctx.selectedTechIds, ["crypto"]);
    assert.equal(ctx.year, 2026);
  });

  it("does not inherit snap.inventionImpact when the caller omits impact", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "Pilot corridor sensors.",
        selectedTechIds: ["iot"],
        year: 2026,
      },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "inventionImpact"), false);
    assert.ok(!JSON.stringify(ctx).includes("everyday-life"));
  });

  it("omits empty explicit impact and keeps a non-empty explicit impact", () => {
    const empty = leanCoInventContext(
      "assess-feasibility",
      { inventionHow: "x", inventionImpact: "", selectedTechIds: ["ai"] },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(empty, "inventionImpact"), false);

    const kept = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "x",
        inventionImpact: "Same-day stall payout.",
        selectedTechIds: ["ai"],
      },
      leftoverSnap
    );
    assert.equal(kept.inventionImpact, "Same-day stall payout.");
  });
});

describe("leanCoInventContext sourceConstraint", () => {
  it("keeps a non-empty limit beside grounding on assess-feasibility", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "A bench demo names the parcel.",
        selectedTechIds: ["ai"],
        grounding: "Honest limits: a bench is not a shift.",
        sourceConstraint: "Opinion, disputed. Question: What stays with people?",
      },
      leftoverSnap
    );
    assert.equal(ctx.grounding, "Honest limits: a bench is not a shift.");
    assert.equal(ctx.sourceConstraint, "Opinion, disputed. Question: What stays with people?");
    assert.equal(ctx.grounding.includes("disputed"), false);
  });

  it("omits an empty source limit", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      { inventionHow: "x", selectedTechIds: ["ai"], sourceConstraint: "  " },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "sourceConstraint"), false);
  });
});

describe("leanCoInventContext other lean modes", () => {
  it("strips inventionName from score-pathway extra spread", () => {
    const ctx = leanCoInventContext(
      "score-pathway",
      {
        inventionName: "SecretName",
        pathway: { howText: "The pair radios the crest.", inventions: [] },
      },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "inventionName"), false);
    assert.ok(!JSON.stringify(ctx).includes("SecretName"));
    assert.equal(ctx.pathway.howText, "The pair radios the crest.");
  });

  it("keeps local rules on score-pathway context", () => {
    const rules = [
      {
        id: "piece-rate",
        kind: "policy",
        label: "Piece-rate follows robot pace",
        body: "The unit rate learns from robot clean runs.",
        status: "active",
      },
    ];
    const ctx = leanCoInventContext(
      "score-pathway",
      { pathway: { howText: "x", inventions: [] }, rules },
      leftoverSnap
    );
    assert.equal(ctx.rules[0].id, "piece-rate");
    assert.equal(ctx.rules[0].label, "Piece-rate follows robot pace");
  });

  it("pose/judge default branch does not re-add snap.inventionName", () => {
    const ctx = leanCoInventContext(
      "pose-challenge",
      { challengeAngle: "moloch", pathway: { inventions: [] } },
      leftoverSnap
    );
    assert.equal(Object.hasOwn(ctx, "inventionName"), false);
    assert.ok(!JSON.stringify(ctx).includes("LeftoverName"));
  });
});

describe("inventDraftFieldsForContext", () => {
  it("omits name/how/impact keys in the Workshop instead of sending null", () => {
    const draft = inventDraftFieldsForContext({
      pathwayInvent: true,
      inventionName: "Nope",
      inventionHow: "legacy how",
      inventionImpact: "legacy impact",
    });
    assert.deepEqual(draft, {});
    assert.equal(Object.hasOwn(draft, "inventionName"), false);
    assert.equal(Object.hasOwn(draft, "inventionHow"), false);
    assert.equal(Object.hasOwn(draft, "inventionImpact"), false);
  });

  it("keeps draft fields for the essay surface", () => {
    const legacy = inventDraftFieldsForContext({
      pathwayInvent: false,
      inventionName: "TideGate",
      inventionHow: "Sensors radio the crest.",
      inventionImpact: "Crews leave before the tide.",
    });
    assert.equal(legacy.inventionName, "TideGate");
    assert.equal(legacy.inventionHow, "Sensors radio the crest.");
    assert.equal(legacy.inventionImpact, "Crews leave before the tide.");
  });
});

describe("leanCoInventContext idea-sparks sees the problem", () => {
  it("passes stakeholder and up to three crisis meters, clipped", () => {
    const ctx = leanCoInventContext(
      "idea-sparks",
      { focusTechId: "iot" },
      {
        ...leftoverSnap,
        stakeholder: "  Priya, parent coalition ",
        crisisMeters: [
          { label: "AsthmaDays", role: "local", level: 3, goal: 1, description: "x".repeat(400) },
          { label: "ParentTrust", role: "global", level: 2, goal: 1 },
          { label: "CorridorPM", role: "support", level: 3 },
          { label: "Extra", level: 1 },
          { nope: true },
        ],
      }
    );
    assert.equal(ctx.focusTechId, "iot");
    assert.equal(ctx.stakeholder, "Priya, parent coalition");
    assert.equal(ctx.crisisMeters.length, 3);
    assert.equal(ctx.crisisMeters[0].description.length, 240);
    assert.equal(ctx.crisisMeters[2].goal, 1);
    assert.equal("inventionName" in ctx, false);
  });

  it("omits the fields when the snapshot has none", () => {
    const ctx = leanCoInventContext("idea-sparks", { focusTechId: "iot" }, leftoverSnap);
    assert.equal("stakeholder" in ctx, false);
    assert.equal("crisisMeters" in ctx, false);
  });
});

describe("leanCoInventContext ordinary inventions", () => {
  it("assess-plain is only year, place, and how", () => {
    const ctx = leanCoInventContext(
      "assess-plain",
      { inventionHow: "Build a farm", grounding: "FORGED", selectedTechIds: ["ai"] },
      leftoverSnap
    );
    assert.deepEqual(ctx, {
      year: 2025,
      place: "Old Place",
      inventionHow: "Build a farm",
    });
  });
});

describe("leanCoInventContext arguments", () => {
  it("fact-check sends the claim and assessments", () => {
    const ctx = leanCoInventContext(
      "fact-check-argument",
      {
        claim: "The inspection grant already covers the night shift.",
        assessments: { timings: [{ tileId: "a", level: "red" }], pathways: [] },
        year: 2026,
        place: "Kiln Ferry",
        grounding: "Inspection is granted.",
      },
      leftoverSnap
    );
    assert.match(ctx.claim, /night shift/);
    assert.equal(ctx.assessments.timings[0].level, "red");
    assert.equal(ctx.grounding, "Inspection is granted.");
    assert.equal(ctx.focusTechId, undefined);
    assert.equal(ctx.claim.includes("LeftoverName"), false);
  });

  it("assess-feasibility keeps accepted arguments beside grounding", () => {
    const ctx = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "Sensors.",
        selectedTechIds: ["ai"],
        grounding: "Inspection is granted.",
        acceptedArguments: [{ id: "arg", claim: "Night crews already walk the quay." }],
        priorTiming: { level: "yellow", reason: "Pilot." },
        rules: [{ id: "ban", label: "Land ban", body: "No new land clusters." }],
      },
      { ...leftoverSnap, briefMd: "Land clusters are banned in this place." }
    );
    assert.equal(ctx.acceptedArguments[0].id, "arg");
    assert.equal(ctx.grounding.includes("Night crews"), false);
    assert.equal(ctx.priorTiming.level, "yellow");
    assert.match(ctx.briefMd, /Land clusters are banned/);
    assert.equal(ctx.rules[0].id, "ban");
  });

  it("score-pathway sends the quest brief", () => {
    const ctx = leanCoInventContext(
      "score-pathway",
      { grounding: "Inspection is granted." },
      { ...leftoverSnap, briefMd: "The night shift cannot add staff." }
    );
    assert.match(ctx.briefMd, /cannot add staff/);
  });

  it("forwards backcastCandidates on assess-feasibility and preserves empty techIds in problemFirst workbench-lens", () => {
    const candidates = { catalogTechIds: ["gene-sequencing"], tracks: [] };
    const assessCtx = leanCoInventContext(
      "assess-feasibility",
      {
        inventionHow: "Portable clinic swab sequencer reads samples in four hours.",
        selectedTechIds: [],
        backcastCandidates: candidates,
      },
      leftoverSnap
    );
    assert.deepEqual(assessCtx.backcastCandidates, candidates);
    assert.deepEqual(assessCtx.selectedTechIds, []);

    const wbCtx = leanCoInventContext(
      "workbench-lens",
      { method: "seed", problemFirst: true, techIds: [], focusTechId: null },
      leftoverSnap
    );
    assert.deepEqual(wbCtx.techIds, []);
  });
});

describe("leanCoInventContext Considerations and futurist-consider", () => {
  it("retains 100 distinct IDs including long milestone suffixes, independently of recent prose", () => {
    const prefix = `trend:${"t".repeat(80)}:${"m".repeat(72)}`;
    const ids = [...Array.from({ length: 98 }, (_, i) => `p-${i}`), `${prefix}a`, `${prefix}b`];
    const raw = [null, ids[0], ...ids, "overflow"];
    for (const mode of ["score-pathway", "assess-feasibility", "assess-pathway-feasibility", "pose-challenge"]) {
      const ctx = leanCoInventContext(mode, {}, { ...leftoverSnap, considerationIds: raw });
      assert.deepEqual(ctx.considerationIds, ids, mode);
    }
    const priorConsiderations = ids.map((entryId) => ({ entryId, connection: "A reminder." }));
    const ctx = leanCoInventContext("futurist-consider", { priorConsiderations }, leftoverSnap);
    assert.deepEqual(ctx.considerationIds, ids);
    assert.equal(ctx.priorConsiderations.length, 24);
    assert.equal(ctx.priorConsiderations.at(-1).entryId, ids.at(-1));
    assert.equal(ctx.priorConsiderations.at(-1).entryId.length, 160);
  });

  it("sends a prior comparison only for score-pathway, without reasons or extra state", () => {
    const previousImpact = { year: 2023, crisisDelta: { local: 0, global: -1 }, reason: "ignore" };
    const extra = { previousImpact, crisisRoles: [{ role: "local" }] };
    assert.deepEqual(leanCoInventContext("score-pathway", extra, leftoverSnap).previousImpact,
      { year: 2023, crisisDelta: { local: 0 } });
    assert.equal(leanCoInventContext("pose-challenge", extra, leftoverSnap).previousImpact, undefined);
    assert.equal(leanCoInventContext("score-pathway", { ...extra, year: 2023 }, leftoverSnap).previousImpact, undefined);
  });

  it("forwards deduplicated considerationIds across assessment and ideation modes and omits when empty", () => {
    const snap = {
      ...leftoverSnap,
      considerationIds: ["cons-a", "cons-a", "cons-b", ""],
      considerationScenarios: [
        { entryId: "cons-a", scenario: { headline: "New hours", shift: "Shops may open later.", supportIds: ["cons-b"] } },
        { entryId: "orphan", scenario: { headline: "Another", shift: "Unrelated." } },
      ],
    };
    for (const mode of [
      "score-pathway",
      "assess-feasibility",
      "assess-pathway-feasibility",
      "pose-challenge",
      "idea-sparks",
      "workbench-lens",
    ]) {
      const ctx = leanCoInventContext(mode, {}, snap);
      assert.deepEqual(ctx.considerationIds, ["cons-a", "cons-b"], mode);
      assert.deepEqual(ctx.considerationScenarios, snap.considerationScenarios.slice(0, 1), mode);
      const empty = leanCoInventContext(mode, { considerationIds: [] }, snap);
      assert.equal(Object.hasOwn(empty, "considerationIds"), false, mode);
      assert.equal(Object.hasOwn(empty, "considerationScenarios"), false, mode);
    }
  });

  it("shapes futurist-consider with boardPathways, boardTechIds, priorConsiderations, trigger, and personal context", () => {
    const packageRef = {
      packageId: "dock",
      revision: `sha256:${"ab".repeat(32)}`,
      questId: "dock",
    };
    const ctx = leanCoInventContext(
      "futurist-consider",
      {
        trigger: "auto",
        inventionName: "ShouldBeStripped",
        considerationIds: ["pred-1"],
        priorConsiderations: [
          {
            entryId: "pred-1",
            year: 2027,
            headline: "Remote work surge",
            connection: "Shifts demand away from downtown.",
            question: "What if commuters stay local?",
          },
        ],
        boardPathways: [
          {
            id: "pw-1",
            howText: "Solar microgrid powers cold storage.",
            techIds: ["solar", "batteries"],
            wiredCrisisIds: ["c-1", "c-2", "x".repeat(200), "overflow"],
            wiredCrises: ["Food waste", "Blackouts", "y".repeat(200), "overflow"],
            ingredients: [{ techId: "solar", title: "Solar", howText: "Roof panels." }],
          },
        ],
        boardTechIds: ["solar", "batteries", "solar"],
      },
      {
        ...leftoverSnap,
        briefMd: "The town needs steady power.",
        packageRef,
        predictionsBank: { id: "bank", predictions: [{ id: "pred-1", detail: "huge" }] },
        focus: "personal",
        character: { name: "Nora", role: "Nurse", standing: "worker" },
      }
    );
    assert.equal(Object.hasOwn(ctx, "inventionName"), false);
    assert.equal(ctx.predictionsBank, undefined);
    assert.deepEqual(ctx.packageRef, packageRef);
    assert.deepEqual(ctx.considerationIds, ["pred-1"]);
    assert.deepEqual(ctx.boardTechIds, ["solar", "batteries"]);
    assert.equal(ctx.boardPathways.length, 1);
    assert.equal(ctx.boardPathways[0].howText, "Solar microgrid powers cold storage.");
    assert.deepEqual(ctx.boardPathways[0].wiredCrisisIds, ["c-1", "c-2", "x".repeat(80)]);
    assert.deepEqual(ctx.boardPathways[0].wiredCrises, ["Food waste", "Blackouts", "y".repeat(120)]);
    assert.equal(ctx.priorConsiderations.length, 1);
    assert.equal(ctx.priorConsiderations[0].entryId, "pred-1");
    assert.equal(ctx.trigger, "auto");
    assert.equal(ctx.focus, "personal");
    assert.equal(ctx.character.name, "Nora");
    assert.match(ctx.briefMd, /steady power/);
  });
});
