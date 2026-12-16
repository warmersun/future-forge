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
  QUEST_TILE_SCHEMA,
  parseQuestTileJson,
  validateQuestTile,
  validateQuestModule,
  validateQuestDocument,
  catalogRecordFromValidated,
  slugId,
  humanizeMeterKey,
  resourceOverrideLabel,
  parseResourceOverrides,
  normalizeMissionPressure,
  isStructuredPressure,
  crisisRolesLabel,
  parseLearningModuleFields,
  parseAccessField,
  learningProgressLabel,
  learningProgressBarHtml,
} from "./quest-tile.js";

const TECHS = ["gene-sequencing", "solar", "ai", "iot", "networks", "drones"];
const GLOBALS = ["infectious", "climate", "water"];

function baseTile(over = {}) {
  return {
    schema: QUEST_TILE_SCHEMA,
    kind: "quest",
    id: "spotlight-gene-seq-test",
    title: "Fever samples waiting",
    summary: "Clinic backlog",
    globalId: "infectious",
    placement: { mode: "replace-daily" },
    spotlight: {
      techId: "gene-sequencing",
      advanceTitle: "Same-shift clinic sequencing",
      advanceSummary: "Rugged sequencers got faster.",
      asOf: "2026-07",
      encourageCopy: "Invent with gene sequencing.",
    },
    research: {
      topic: "portable sequencing",
      bullets: ["note"],
      sources: [{ title: "Example", url: "https://example.com", accessed: "2026-07-27" }],
    },
    mission: {
      id: "spotlight-gene-seq-test",
      globalId: "infectious",
      title: "Fever samples waiting",
      place: "Crossing Clinic 7 (fictive)",
      startYear: 2026,
      collapseYear: 2032,
      yearsPerTurn: 2,
      pressure: {
        local: { label: "Outbreak", pressure: 2, pressureRise: 1, winMax: 1 },
        global: { label: "Capacity", pressure: 3, pressureRise: 1, winMax: 1 },
        support: { label: "Fear", pressure: 1, pressureRise: 1, winMax: 1 },
      },
      scene: "Samples stack up while fear spreads at the border clinic.",
      briefMd:
        "## The place\n\nA **fictive** clinic waits on samples.\n\n## The bigger problem\n\nTruth still lives in a capital lab.\n\n## Your brief\n\nInvent a workflow that uses sequencing *here*.",
      stakeholder: "Dr. Okonkwo",
      suggested: ["gene-sequencing"],
      visionTheme: "care-city",
    },
    ...over,
  };
}

describe("quest-tile", () => {
  it("humanizeMeterKey spaces camelCase", () => {
    assert.equal(humanizeMeterKey("HeatStress"), "Heat Stress");
    assert.equal(humanizeMeterKey("Dirty air"), "Dirty air");
  });

  it("parseQuestTileJson accepts object and string", () => {
    const t = baseTile();
    assert.equal(parseQuestTileJson(t).ok, true);
    assert.equal(parseQuestTileJson(JSON.stringify(t)).ok, true);
    assert.equal(parseQuestTileJson("{").ok, false);
  });

  it("rejects malformed bank identifiers rather than repairing them", () => {
    for (const predictionBankId of [42, "", " bank-a", "bank-a ", "BANK-A", "../bank-a", "a".repeat(81)]) {
      const result = validateQuestTile(baseTile({ predictionBankId }));
      assert.equal(result.ok, false, JSON.stringify(predictionBankId));
      assert.ok(result.details.includes("predictionBankId_invalid"));
    }
  });

  it("defaults missing encourageCopy to an outcome, not a tech riddle", () => {
    const t = baseTile();
    delete t.spotlight.encourageCopy;
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.match(r.mission.spotlight.encourageCopy, /Invent a way this place/i);
    assert.ok(!/Build your invention around/i.test(r.mission.spotlight.encourageCopy));
  });

  it("validates a good spotlight tile", () => {
    const r = validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.mission.source, "imported");
    assert.equal(r.mission.suggested.length, 1);
    assert.equal(r.mission.suggested[0], "gene-sequencing");
    assert.equal(r.mission.spotlight.techId, "gene-sequencing");
    assert.ok(r.mission.briefMd.includes("## The place"));
  });

  it("accepts a theme-word summary, a named technology, a legacy heading, and a brief with no job", () => {
    const theme = baseTile();
    theme.summary = "Infectious diseases. This is about how far sequencing has to go.";
    const themeR = validateQuestTile(theme, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(themeR.ok, true, JSON.stringify(themeR.details));

    const named = baseTile();
    named.spotlight.encourageCopy = "Gene sequencing can name the fever during this shift.";
    const namedR = validateQuestTile(named, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(namedR.ok, true, JSON.stringify(namedR.details));

    const legacy = baseTile();
    legacy.mission.briefMd =
      "## The place\n\nClinic.\n\n## What's strained\n\nLabs are far.\n\n## What just became possible\n\nSequencers got cheaper.";
    const legacyR = validateQuestTile(legacy, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(legacyR.ok, true, JSON.stringify(legacyR.details));
  });

  it("rejects bad schema and packs", () => {
    assert.equal(
      validateQuestTile(baseTile({ schema: "x" }), { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ kind: "quest-pack" }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).error,
      "packs_not_supported"
    );
  });

  it("rejects missing brief, bad tech, multi suggested", () => {
    const noBrief = baseTile();
    noBrief.mission.briefMd = "";
    assert.equal(
      validateQuestTile(noBrief, { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );

    const badTech = baseTile();
    badTech.spotlight.techId = "nope";
    badTech.mission.suggested = ["nope"];
    assert.equal(
      validateQuestTile(badTech, { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );

    const notFirst = baseTile();
    notFirst.mission.suggested = ["solar", "gene-sequencing"];
    const nf = validateQuestTile(notFirst, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(nf.ok, false);
    assert.ok(nf.details.includes("suggested_spotlight_not_first"), JSON.stringify(nf.details));

    const tooMany = baseTile();
    tooMany.mission.suggested = ["gene-sequencing", "solar", "iot", "ai", "networks", "drones"];
    const tm = validateQuestTile(tooMany, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(tm.ok, false);
    assert.ok(tm.details.includes("suggested_too_many"), JSON.stringify(tm.details));

    const unknown = baseTile();
    unknown.mission.suggested = ["gene-sequencing", "nope"];
    const un = validateQuestTile(unknown, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(un.ok, false);
    assert.ok(un.details.includes("suggested_bad_id:nope"), JSON.stringify(un.details));
  });

  it("keeps spotlight-first supporting techs on the shelf", () => {
    const multi = baseTile();
    multi.mission.suggested = ["gene-sequencing", "iot", "gene-sequencing", "networks"];
    const r = validateQuestTile(multi, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.mission.suggested, ["gene-sequencing", "iot", "networks"]);
  });

  it("rejects unsafe brief content", () => {
    const t = baseTile();
    t.mission.briefMd = "Hello <script>alert(1)</script>";
    assert.equal(validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS }).ok, false);
  });

  it("defaults placement to replace-daily", () => {
    const t = baseTile({ placement: undefined });
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.tile.placement.mode, "replace-daily");
  });

  it("accepts optional resources and copies them onto mission", () => {
    const r = validateQuestTile(
      baseTile({
        resources: { startingBudget: 9, startingWill: 5 },
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.mission.resources, {
      startingBudget: 9,
      startingWill: 5,
    });
    assert.equal(r.mission.resources.apMax, undefined);
  });

  it("accepts full resources overrides", () => {
    const r = validateQuestTile(
      baseTile({
        resources: { apMax: 4, startingBudget: 8, startingWill: 5 },
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.mission.resources, {
      apMax: 4,
      startingBudget: 8,
      startingWill: 5,
    });
  });

  it("omits resources when absent or empty", () => {
    const noRes = validateQuestTile(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(noRes.ok, true);
    assert.equal(noRes.mission.resources, undefined);

    const empty = validateQuestTile(baseTile({ resources: {} }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(empty.ok, true);
    assert.equal(empty.mission.resources, undefined);
  });

  it("accepts resources nested under mission when top-level absent", () => {
    const t = baseTile();
    t.mission.resources = { apMax: 2 };
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.deepEqual(r.mission.resources, { apMax: 2 });
  });

  it("rejects invalid resource values", () => {
    const neg = validateQuestTile(
      baseTile({ resources: { startingBudget: -1 } }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(neg.ok, false);
    assert.ok(neg.details.some((d) => d.includes("bad_resource_startingBudget")));

    const str = validateQuestTile(
      baseTile({ resources: { apMax: "3" } }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(str.ok, false);

    const float = validateQuestTile(
      baseTile({ resources: { startingWill: 2.5 } }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(float.ok, false);

    const arr = validateQuestTile(baseTile({ resources: [] }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(arr.ok, false);
    assert.ok(arr.details.includes("resources_not_object"));
  });

  it("resourceOverrideLabel shows only non-default fields", () => {
    assert.equal(resourceOverrideLabel(null), null);
    assert.equal(resourceOverrideLabel({}), null);
    assert.equal(
      resourceOverrideLabel({
        apMax: 3,
        startingBudget: 5,
        startingWill: 3,
      }),
      null
    );
    assert.equal(
      resourceOverrideLabel({ startingBudget: 9, startingWill: 5 }),
      "Budget 9 · Goodwill 5"
    );
    assert.equal(
      resourceOverrideLabel({ apMax: 4, startingBudget: 8, startingWill: 5 }),
      "Moves 4 · Budget 8 · Goodwill 5"
    );
  });

  it("parseResourceOverrides allows zero", () => {
    const r = parseResourceOverrides({ startingBudget: 0, startingWill: 0 });
    assert.equal(r.ok, true);
    assert.deepEqual(r.value, { startingBudget: 0, startingWill: 0 });
  });

  it("accepts optional named local rules and omits when unused", () => {
    const t = baseTile();
    t.mission.rules = [
      {
        id: "override-lock",
        kind: "policy",
        label: "Override lock",
        body: "Risk office grayed human overrides.",
        effects: ["eval-required", "backlash"],
      },
    ];
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true, JSON.stringify(r.details));
    assert.equal(r.mission.rules.length, 1);
    assert.equal(r.mission.rules[0].id, "override-lock");
    const bare = validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(bare.ok, true);
    assert.equal(bare.mission.rules, undefined);
  });

  it("rejects empty or unknown-effect rules", () => {
    const empty = baseTile();
    empty.mission.rules = [];
    assert.equal(
      validateQuestTile(empty, { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );
    const bad = baseTile();
    bad.mission.rules = [
      { id: "x", kind: "ban", label: "Pause", effects: ["tax-holiday"] },
    ];
    assert.equal(
      validateQuestTile(bad, { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );
  });

  it("accepts structured pressure with subset of roles", () => {
    const t = baseTile();
    t.mission.pressure = {
      local: { label: "Outbreak", pressure: 2, pressureRise: 1, winMax: 1 },
      support: { label: "Fear", pressure: 1, pressureRise: 1, winMax: 1 },
    };
    delete t.mission.pressureRise;
    delete t.mission.winMax;
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.deepEqual(r.mission.crisisRoles, ["local", "support"]);
    assert.deepEqual(r.mission.pressure, { Outbreak: 2, Fear: 1 });
    assert.deepEqual(r.mission.pressureRise, { Outbreak: 1, Fear: 1 });
    assert.deepEqual(r.mission.winMax, { Outbreak: 1, Fear: 1 });
    assert.equal(r.mission.pressureDesc.Outbreak, "");
    assert.equal(r.mission.pressureDesc.Fear, "");
    assert.equal(Object.keys(r.mission.pressure).length, 2);
  });

  it("rejects legacy flat pressure on quest tiles", () => {
    const t = baseTile();
    t.mission.pressure = { Outbreak: 2, Capacity: 3, Fear: 1 };
    t.mission.pressureRise = { Outbreak: 1, Capacity: 1, Fear: 1 };
    t.mission.winMax = { Outbreak: 1, Capacity: 1, Fear: 1 };
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, false);
    assert.ok(r.details.includes("pressure_must_be_structured"));
  });

  it("rejects structured pressure with bad values", () => {
    const bad = baseTile();
    bad.mission.pressure = {
      local: { label: "Outbreak", pressure: -1, pressureRise: 1, winMax: 1 },
    };
    assert.equal(
      validateQuestTile(bad, { techIds: TECHS, globalIds: GLOBALS }).ok,
      false
    );
  });

  it("full three-role structured pressure has no subset badge roles omit", () => {
    const r = validateQuestTile(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.mission.crisisRoles, ["local", "global", "support"]);
    assert.equal(crisisRolesLabel(r.mission.crisisRoles), null);
  });

  it("isStructuredPressure detects role map", () => {
    assert.equal(
      isStructuredPressure({
        local: { label: "A", pressure: 1 },
      }),
      true
    );
    assert.equal(isStructuredPressure({ Outbreak: 2 }), false);
  });

  it("normalizeMissionPressure expands structured and legacy", () => {
    const s = normalizeMissionPressure({
      local: { label: "Floods", pressure: 3, pressureRise: 1, winMax: 1 },
      global: { label: "Trust", pressure: 2, pressureRise: 0, winMax: 1 },
    });
    assert.equal(s.ok, true);
    assert.deepEqual(s.crisisRoles, ["local", "global"]);
    assert.equal(s.pressure.Floods, 3);
    assert.equal(s.pressure.Trust, 2);
    assert.equal(s.pressureDesc.Floods, "");
    assert.equal(s.pressureDesc.Trust, "");

    const withDesc = normalizeMissionPressure({
      local: {
        label: "Floods",
        description: "The quay goes under every spring tide.",
        pressure: 3,
        pressureRise: 1,
        winMax: 1,
      },
    });
    assert.equal(withDesc.ok, true);
    assert.equal(
      withDesc.pressureDesc.Floods,
      "The quay goes under every spring tide."
    );

    const emptyDesc = normalizeMissionPressure({
      local: { label: "Floods", description: "", pressure: 2 },
    });
    assert.equal(emptyDesc.ok, true);
    assert.equal(emptyDesc.pressureDesc.Floods, "");

    const badDesc = normalizeMissionPressure({
      local: { label: "Floods", description: 12, pressure: 2 },
    });
    assert.equal(badDesc.ok, false);
    assert.ok(badDesc.details.includes("pressure_local_bad_description"));

    const long = "x".repeat(500);
    const clipped = normalizeMissionPressure({
      local: { label: "Floods", description: long, pressure: 2 },
    });
    assert.equal(clipped.ok, true);
    assert.equal(clipped.pressureDesc.Floods.length, 400);

    const leg = normalizeMissionPressure(
      { Outbreak: 2 },
      { Outbreak: 1 },
      { Outbreak: 1 }
    );
    assert.equal(leg.ok, true);
    assert.equal(leg.crisisRoles, null);
    assert.equal(leg.pressure.Outbreak, 2);
    assert.equal(leg.pressureDesc.Outbreak, "");
  });

  it("crisisRolesLabel only for non-default subsets", () => {
    assert.equal(crisisRolesLabel(null), null);
    assert.equal(crisisRolesLabel(["local", "global", "support"]), null);
    assert.equal(crisisRolesLabel(["local"]), "Local");
    assert.equal(crisisRolesLabel(["support", "local"]), "Local · Support");
    assert.equal(crisisRolesLabel(["livelihood", "fulfillment", "buyIn"]), null);
    assert.equal(crisisRolesLabel(["livelihood", "buyIn"]), "Livelihood · Buy-in");
  });

  it("accepts a personal quest and rejects a mixed or incomplete one", () => {
    const personal = baseTile({
      focus: "personal",
      character: {
        name: "Mara Chen",
        role: "night-shift picker",
        standing: "worker",
        skills: "She knows the aisle and can show a new picker the route.",
        interests: "She wants to teach the floor, not watch a robot do it.",
        situation: "Three months of rent. The pilot belongs to her supervisor.",
      },
      mission: {
        ...baseTile().mission,
        stakeholder: "",
        briefMd:
          "## The person\n\nMara Chen picks the night shift.\n\n## The place\n\nNorthline fulfillment, aisle 4.\n\n## What's changing\n\nGoods-to-person robots are arriving on her aisle.\n\n## Your job\n\nDecide what Mara should do.",
        pressure: {
          livelihood: { label: "Runway", description: "Rent and food.", pressure: 3, pressureRise: 1, winMax: 1 },
          fulfillment: { label: "Fit", description: "The work matches her.", pressure: 2, pressureRise: 0, winMax: 1 },
          buyIn: { label: "The company", description: "Her supervisor owns the pilot.", pressure: 2, pressureRise: 0, winMax: 1 },
        },
      },
    });
    const ok = validateQuestTile(personal, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(ok.ok, true, ok.details?.join(","));
    assert.equal(ok.mission.focus, "personal");
    assert.equal(ok.mission.character.standing, "worker");
    assert.equal(ok.mission.stakeholder, "Mara Chen, night-shift picker");
    assert.deepEqual(ok.mission.crisisRoles, ["livelihood", "fulfillment", "buyIn"]);
    assert.equal(ok.tile.focus, "personal");
    assert.equal(validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS }).mission.focus, undefined);

    const missing = validateQuestTile(
      baseTile({ focus: "personal", mission: { ...baseTile().mission, pressure: personal.mission.pressure } }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(missing.ok, false);
    assert.ok(missing.details.includes("character_required"));

    const mixed = validateQuestTile(
      baseTile({
        focus: "personal",
        character: personal.character,
        mission: {
          ...baseTile().mission,
          pressure: {
            ...personal.mission.pressure,
            local: { label: "Outbreak", pressure: 3, pressureRise: 1, winMax: 1 },
          },
        },
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(mixed.ok, false);
    assert.ok(mixed.details.includes("pressure_mixed_focus"));

    const castOnWorld = validateQuestTile(
      baseTile({ character: personal.character }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(castOnWorld.ok, false);
    assert.ok(castOnWorld.details.includes("character_unexpected"));
  });

  it("accepts optional grounding string on tile or mission", () => {
    const top = validateQuestTile(
      baseTile({
        grounding:
          "## Technology\nGene sequencing\n\n## Capabilities\nSame-shift reads.",
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(top.ok, true);
    assert.match(top.mission.grounding, /Gene sequencing/);
    assert.match(top.tile.grounding, /Gene sequencing/);

    const nested = baseTile();
    nested.mission.grounding = "Milestone: portable sequencers 2026.";
    const r = validateQuestTile(nested, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.mission.grounding, "Milestone: portable sequencers 2026.");
  });

  it("omits grounding when absent or blank", () => {
    const none = validateQuestTile(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(none.ok, true);
    assert.equal(none.mission.grounding, undefined);

    const blank = validateQuestTile(baseTile({ grounding: "   " }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(blank.ok, true);
    assert.equal(blank.mission.grounding, undefined);
  });

  it("rejects non-string grounding", () => {
    const r = validateQuestTile(baseTile({ grounding: { tech: "ai" } }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, false);
    assert.ok(r.details.includes("grounding_not_string"));
  });

  it("accepts learning module fields", () => {
    const r = validateQuestTile(
      baseTile({
        isLearningModule: true,
        aiTutorContext: "Introduce sensors before models.",
        module: "Sensors before models",
        lesson: 2,
        totalLessons: 5,
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.equal(r.mission.isLearningModule, true);
    assert.equal(r.mission.aiTutorContext, "Introduce sensors before models.");
    assert.equal(r.mission.module, "Sensors before models");
    assert.equal(r.mission.lesson, 2);
    assert.equal(r.mission.totalLessons, 5);
    assert.equal(r.tile.isLearningModule, true);
  });

  it("rejects invalid learning module types", () => {
    assert.equal(
      validateQuestTile(baseTile({ isLearningModule: "yes" }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ aiTutorContext: { a: 1 } }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ module: 3 }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ module: "" }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ module: "   " }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ lesson: 0 }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ totalLessons: 2.5 }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
  });

  it("learningProgressLabel formats progress", () => {
    assert.equal(learningProgressLabel(null), null);
    assert.equal(
      learningProgressLabel({
        lesson: 2,
        totalLessons: 5,
        module: "Sensors before models",
      }),
      "Sensors before models · Lesson 2/5"
    );
    assert.equal(
      learningProgressLabel({
        lesson: 1,
        totalLessons: 3,
        module: "Open-weight AI",
      }),
      "Open-weight AI · Lesson 1/3"
    );
    assert.equal(learningProgressLabel({ module: "Open-weight AI" }), "Open-weight AI");
    assert.equal(
      learningProgressLabel({ lesson: 1, totalLessons: 3 }),
      "Lesson 1/3"
    );
  });

  it("learningProgressBarHtml builds title + segments", () => {
    assert.equal(learningProgressBarHtml(null), "");
    const html = learningProgressBarHtml({
      module: "Automator",
      lesson: 1,
      totalLessons: 2,
      completedCount: 0,
    });
    assert.match(html, /Automator/);
    assert.match(html, /lesson-progress-bar/);
    assert.match(html, /is-current/);
    assert.equal((html.match(/lesson-progress-seg/g) || []).length, 2);
    assert.doesNotMatch(html, /Lesson 1\/2/);

    const half = learningProgressBarHtml({
      module: "Automator",
      totalLessons: 2,
      completedCount: 1,
      currentLesson: 2,
    });
    assert.match(half, /is-filled/);
    assert.match(half, /1 of 2 lessons completed/);

    const done = learningProgressBarHtml({
      module: "Automator",
      totalLessons: 2,
      completedCount: 2,
    });
    assert.match(done, /is-complete/);
    assert.match(done, /all 2 lessons completed/);

    // No fake "1 of 1" bar from lesson index alone (missing totalLessons)
    const titleOnly = learningProgressBarHtml({
      module: "Automator",
      lesson: 1,
    });
    assert.match(titleOnly, /Automator/);
    assert.doesNotMatch(titleOnly, /lesson-progress-bar/);
    assert.doesNotMatch(titleOnly, /lesson-progress-seg/);
  });

  it("parseLearningModuleFields ignores false isLearningModule", () => {
    const r = parseLearningModuleFields({ isLearningModule: false }, {});
    assert.equal(r.ok, true);
    assert.equal(r.value.isLearningModule, undefined);
  });

  it("parseAccessField defaults learning to account, else open", () => {
    assert.equal(parseAccessField({}, {}, { isLearningModule: true }).value, "account");
    assert.equal(parseAccessField({}, {}, { isLearningModule: false }).value, "open");
    assert.equal(parseAccessField({ access: "paid" }, {}).value, "paid");
    assert.equal(parseAccessField({ access: "nope" }, {}).ok, false);
  });

  it("validateQuestTile stamps access on learning tiles", () => {
    const r = validateQuestTile(
      baseTile({ isLearningModule: true, aiTutorContext: "seq" }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.equal(r.tile.access, "account");
    assert.equal(r.mission.access, "account");
  });

  it("accepts optional sponsor text fields", () => {
    const r = validateQuestTile(
      baseTile({
        sponsorName: "Acme Robotics",
        sponsorBanner: "Open edge kit — invent locally",
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.equal(r.mission.sponsorName, "Acme Robotics");
    assert.equal(r.mission.sponsorBanner, "Open edge kit — invent locally");
    assert.equal(r.tile.sponsorName, "Acme Robotics");
  });

  it("rejects non-string sponsor fields", () => {
    assert.equal(
      validateQuestTile(baseTile({ sponsorName: 12 }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
    assert.equal(
      validateQuestTile(baseTile({ sponsorBanner: { url: "x" } }), {
        techIds: TECHS,
        globalIds: GLOBALS,
      }).ok,
      false
    );
  });

  it("omits blank sponsor fields", () => {
    const r = validateQuestTile(baseTile({ sponsorName: "  " }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, true);
    assert.equal(r.mission.sponsorName, undefined);
  });

  const sampleTrend = {
    id: "gene-seq-cost-per-genome",
    techId: "gene-sequencing",
    name: "Cost per human genome",
    summary: "Halving curve for sequencing cost.",
    capability: "Affordable WGS",
    trendSummary: "Sequencing cost fell toward clinical affordability.",
    unit: "USD / genome",
    compounding: { kind: "halving", periodYears: 1.5 },
    anchor: { date: "2015-01-01", value: 4000 },
    milestones: [
      {
        label: "$1,000 genome",
        date: "2014",
        value: 1000,
        status: "reached",
        useCases: [
          {
            title: "Clinic pathogen read",
            blurb: "Sequence clinic samples locally.",
            world: "atoms",
          },
        ],
      },
    ],
  };

  it("accepts optional trends and spotlightTrends", () => {
    const r = validateQuestTile(
      baseTile({
        trends: [sampleTrend],
        spotlightTrends: ["gene-seq-cost-per-genome", "catalog-only-id"],
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.equal(r.mission.trends.length, 1);
    assert.equal(r.mission.trends[0].id, "gene-seq-cost-per-genome");
    assert.deepEqual(r.mission.spotlightTrends, [
      "gene-seq-cost-per-genome",
      "catalog-only-id",
    ]);
    assert.equal(r.tile.trends.length, 1);
  });

  it("accepts trends nested under mission", () => {
    const tile = baseTile();
    tile.mission.trends = [sampleTrend];
    tile.mission.spotlightTrends = ["gene-seq-cost-per-genome"];
    const r = validateQuestTile(tile, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.mission.trends[0].techId, "gene-sequencing");
  });

  it("rejects bad trend techId and too many trends", () => {
    const bad = validateQuestTile(
      baseTile({
        trends: [{ ...sampleTrend, techId: "not-a-tech" }],
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(bad.ok, false);

    const many = validateQuestTile(
      baseTile({
        trends: Array.from({ length: 9 }, (_, i) => ({
          ...sampleTrend,
          id: `trend-${i}`,
        })),
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(many.ok, false);
    assert.ok(many.details.includes("too_many_trends"));
  });

  it("copies summary onto the runtime mission", () => {
    const r = validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.mission.summary, "Clinic backlog");
  });

  it("rejects a playable tile with no summary", () => {
    const r = validateQuestTile(baseTile({ summary: "" }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, false);
    assert.ok(r.details.includes("missing_summary"));
  });

  it("omits briefBeats when absent; copies a valid authored set", () => {
    const plain = validateQuestTile(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(plain.ok, true);
    assert.equal(plain.mission.briefBeats, undefined);

    const withBeats = baseTile({
      briefBeats: [
        {
          id: "place-1",
          role: "place",
          title: "The place",
          bodyMd: "Nurse Amina seals a swab.",
          imageUrl: "assets/quests/spotlight-gene-seq/place-1.jpg",
        },
        {
          id: "strain-1",
          role: "strain",
          title: "What's strained",
          bodyMd: "The cooler fills while the truck is gone.",
        },
        {
          id: "job-1",
          role: "job",
          title: "Your job",
          bodyMd: "Invent the local workflow.",
        },
      ],
    });
    const r = validateQuestTile(withBeats, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, true);
    assert.equal(r.mission.briefBeats.length, 3);
    assert.equal(r.mission.briefBeats[0].id, "place-1");
    assert.equal(
      r.mission.briefBeats[0].imageUrl,
      "assets/quests/spotlight-gene-seq/place-1.jpg"
    );
    assert.equal(r.tile.briefBeats.length, 3);
  });

  it("copies a safe title image and rejects an unsafe one", () => {
    const ok = validateQuestTile(
      baseTile({ titleImageUrl: "assets/quests/companion-moonshots-304/title.jpg" }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.mission.titleImageUrl, "assets/quests/companion-moonshots-304/title.jpg");
    assert.equal(ok.tile.titleImageUrl, "assets/quests/companion-moonshots-304/title.jpg");
    const plain = validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(plain.mission.titleImageUrl, undefined);
    const bad = validateQuestTile(baseTile({ titleImageUrl: "javascript:alert(1)" }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(bad.ok, false);
    assert.ok(bad.details.includes("titleImageUrl_unsafe"));
  });

  it("rejects invalid briefBeats (too few)", () => {
    const t = baseTile({
      briefBeats: [
        { id: "place-1", title: "The place", bodyMd: "A clinic waits." },
      ],
    });
    const r = validateQuestTile(t, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(r.ok, false);
    assert.ok(r.details.some((d) => /briefBeats/.test(d)));
  });
});

function baseModule(over = {}) {
  return {
    schema: QUEST_TILE_SCHEMA,
    kind: "module",
    id: "module-sensors-before-models",
    title: "Sensors before models",
    summary: "Invent local sensor workflows before you scale a model.",
    globalId: "infectious",
    module: "Sensors before models",
    totalLessons: 2,
    lessons: ["spotlight-gene-seq-test", "spotlight-gene-seq-lesson-2"],
    spotlight: { techId: "gene-sequencing", asOf: "2026-07" },
    overviewMd: "## What you invent across this path\n\nStart with sensors.",
    coverImageUrl: "assets/quests/spotlight-gene-seq/place-1.jpg",
    ...over,
  };
}

describe("quest module wrapper", () => {
  it("validates a module and rejects quest-pack", () => {
    const r = validateQuestModule(baseModule(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, true);
    assert.equal(r.kind, "module");
    assert.equal(r.mission, null);
    assert.equal(r.tile.kind, "module");
    assert.equal(r.tile.lessons.length, 2);
    assert.equal(r.tile.module, "Sensors before models");
    assert.equal(r.tile.access, "account");

    const pack = validateQuestDocument(
      { ...baseModule(), kind: "quest-pack" },
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(pack.ok, false);
    assert.equal(pack.error, "packs_not_supported");
  });

  it("validateQuestDocument dispatches module vs quest", () => {
    const mod = validateQuestDocument(baseModule(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(mod.ok, true);
    assert.equal(mod.tile.kind, "module");

    const quest = validateQuestDocument(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(quest.ok, true);
    assert.equal(quest.mission.suggested[0], "gene-sequencing");
  });

  it("rejects empty lessons, bad cover, missing summary", () => {
    const empty = validateQuestModule(baseModule({ lessons: [] }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(empty.ok, false);

    const cover = validateQuestModule(
      baseModule({ coverImageUrl: "javascript:alert(1)" }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(cover.ok, false);
    assert.ok(cover.details.some((d) => d === "coverImageUrl_unsafe"));

    const noSum = validateQuestModule(baseModule({ summary: "" }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(noSum.ok, false);
  });

  it("slugifies lesson ids on the module wrapper", () => {
    const r = validateQuestModule(
      baseModule({
        lessons: ["Spotlight Gene Seq Test", "spotlight-gene-seq-lesson-2"],
      }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.tile.lessons, [
      "spotlight-gene-seq-test",
      "spotlight-gene-seq-lesson-2",
    ]);
    assert.equal(slugId("Spotlight Gene Seq Test"), "spotlight-gene-seq-test");
  });

  it("catalogRecordFromValidated builds module and quest records", () => {
    const mod = validateQuestModule(baseModule({ sponsorName: "Acme" }), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    const rec = catalogRecordFromValidated(mod, { file: "mod.json", source: "hosted" });
    assert.equal(rec.kind, "module");
    assert.equal(rec.mission, null);
    assert.equal(rec.sponsorName, "Acme");
    assert.equal(rec.lessons.length, 2);
    assert.equal(rec.file, "mod.json");

    const quest = validateQuestTile(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    const qrec = catalogRecordFromValidated(quest, { source: "remote" });
    assert.equal(qrec.kind, "quest");
    assert.equal(qrec.mission.source, "remote");
    assert.equal(qrec.id, "spotlight-gene-seq-test");
    assert.equal(qrec.predictionBankId, undefined);

    const bound = baseTile({ predictionBankId: "kiln-ferry-bank" });
    const boundV = validateQuestTile(bound, { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(boundV.ok, true, JSON.stringify(boundV.details));
    assert.equal(boundV.mission.predictionBankId, "kiln-ferry-bank");
    assert.equal(boundV.tile.predictionBankId, "kiln-ferry-bank");
    const boundRec = catalogRecordFromValidated(boundV);
    assert.equal(boundRec.predictionBankId, "kiln-ferry-bank");
    assert.equal(boundRec.tile.predictionBankId, "kiln-ferry-bank");
    assert.equal(boundRec.mission.predictionBankId, "kiln-ferry-bank");
  });
});

describe("quest-tile suggestedWhy", () => {
  it("keeps an authored why-here for the spotlight id only and drops other ids", () => {
    const tile = baseTile();
    tile.mission.suggestedWhy = {
      "gene-sequencing": "  A bench sequencer can name the fever before the queue forms — eases Outbreak.  ",
      ai: "not suggested here but a valid id",
      nope: "unknown id",
      solar: 42,
    };
    const v = validateQuestTile(tile);
    assert.equal(v.ok, true, JSON.stringify(v.details));
    assert.deepEqual(v.mission.suggestedWhy, {
      "gene-sequencing": "A bench sequencer can name the fever before the queue forms — eases Outbreak.",
    });
  });

  it("omits the field when absent and rejects a non-object", () => {
    const ok = validateQuestTile(baseTile());
    assert.equal(ok.ok, true);
    assert.equal("suggestedWhy" in ok.mission, false);
    const bad = baseTile();
    bad.mission.suggestedWhy = ["gene-sequencing"];
    const v = validateQuestTile(bad);
    assert.equal(v.ok, false);
    assert.ok(v.details.includes("suggestedWhy_not_object"), JSON.stringify(v.details));
  });
});

describe("quest author license", () => {
  const authorLicense =
    "Copyright © 2026 Ada Lovelace. All rights reserved. This quest is licensed under CC BY-SA 4.0.";
  const author = {
    name: "Ada Lovelace",
    copyright: "Copyright © 2026 Ada Lovelace",
  };

  it("keeps an author's license and copyright on a quest", () => {
    assert.ok(authorLicense.length > 80);
    const r = validateQuestDocument(
      baseTile({ license: authorLicense, author }),
      { techIds: TECHS, globalIds: GLOBALS },
    );
    assert.equal(r.ok, true, JSON.stringify(r.details));
    assert.equal(r.tile.license, authorLicense);
    assert.deepEqual(r.tile.author, author);
    assert.notEqual(r.tile.license, "GPL-3.0-or-later");
  });

  it("keeps an author's license and copyright on a module", () => {
    const r = validateQuestDocument(
      baseModule({ license: authorLicense, author }),
      { techIds: TECHS, globalIds: GLOBALS },
    );
    assert.equal(r.ok, true, JSON.stringify(r.details));
    assert.equal(r.tile.license, authorLicense);
    assert.deepEqual(r.tile.author, author);
  });

  it("accepts an omitted ontology and rejects an empty or unknown one", () => {
    const ok = validateQuestTile(baseTile(), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(ok.ok, true);
    assert.equal(ok.mission.ontology, undefined);
    const empty = validateQuestTile(baseTile({ ontology: [] }), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(empty.ok, false);
    assert.ok(empty.details.includes("ontology_empty"));
    const unknown = validateQuestTile(
      baseTile({ ontology: [{ techId: "not-a-tech", milestones: [] }] }),
      { techIds: TECHS, globalIds: GLOBALS }
    );
    assert.equal(unknown.ok, false);
    assert.ok(unknown.details.some((d) => d.startsWith("ontology_unknown_tech:")));
    const kept = validateQuestTile(baseTile({
      ontology: [{
        techId: "drones",
        capability: "Map runoff",
        milestones: [{ year: 2026, label: "Field drones", status: "reached", useCases: [{ title: "Map sluices" }] }],
      }],
    }), { techIds: TECHS, globalIds: GLOBALS });
    assert.equal(kept.ok, true, JSON.stringify(kept.details));
    assert.equal(kept.mission.ontology[0].techId, "drones");
    assert.equal(kept.mission.ontology[0].milestones[0].status, "reached");
    assert.equal(kept.tile.ontology[0].milestones[0].useCases[0].title, "Map sluices");
  });

  it("leaves an omitted license empty", () => {
    const r = validateQuestDocument(baseTile(), {
      techIds: TECHS,
      globalIds: GLOBALS,
    });
    assert.equal(r.ok, true, JSON.stringify(r.details));
    assert.equal(r.tile.license, "");
    assert.equal(r.tile.author, null);
  });
});
