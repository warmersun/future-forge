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
 * Fast eval: lean payloads and exact JSON — no co-inventor envelope.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  FAST_EVAL_MODES,
  SCORE_PATHWAY_SYSTEM,
  SCORE_PATHWAY_PERSONAL_SYSTEM,
  ASSESS_FEASIBILITY_SYSTEM,
  FACT_CHECK_ARGUMENT_SYSTEM,
  EVALUATE_CONVERGENCE_SYSTEM,
  IDEA_SPARKS_SYSTEM,
  POSE_CHALLENGE_SYSTEM,
  FUTURIST_CONSIDER_SYSTEM,
  FUTURIST_CONSIDER_PERSONAL_SYSTEM,
  GROUNDING_LINE,
  ASSESS_GROUNDING_LINE,
  CONVERGENCE_GROUNDING_LINE,
  WORLD_CLOCK_TIMING_LINE,
  WORLD_CLOCK_CONTEXT_LINE,
  CONSIDERATIONS_SCORING_LINE,
  CONSIDERATIONS_CONTEXT_LINE,
  buildFastPayload,
  fastEvalUserContent,
  fastEvalSystem,
  sanitizeFast,
  isFastEvalMode,
  reasoningEffortForCoInvent,
  worldClockContext,
  activeConsiderationsContext,
  hasFuturistCandidates,
} from "./fast-eval.mjs";
import { DECISIONS_API_ALLOWED_MODES } from "../data.js";
import { AI_SEARCH_MODES, SEARCH_SYSTEM_LINE, searchToolsForMode } from "./ai-search.mjs";
import { setWorldForesightBank, validatePredictionsBank } from "../sim/world-foresight.js";
import { buildSourceInquiry } from "../companion-context.js";
import { formatTimingLog } from "../captain-log.js";

const CLOCK_BANK = {
  schema: "future-forge.predictions/v2",
  id: "clock-test",
  title: "Clock test",
  predictions: [
    {
      id: "ai-copilots",
      year: 2026,
      techIds: ["ai"],
      headline: "AI copilots in clinics",
      detail: "Copilots draft notes.",

    },
    {
      id: "drone-corridors",
      year: 2026,
      techIds: ["drones"],
      headline: "Drone corridors",
      detail: "Blood deliveries.",

    },
    {
      id: "ai-beyond-humans",
      year: 2031,
      techIds: ["ai"],
      headline: "AI beyond all humanity",
      detail: "Prediction: …",

      attribution: { name: "Elon Musk" },
    },
  ],
};

const ENVELOPE_KEYS = ["proposals", "teaching", "addTechIds"];
const ALL_CRISIS_ROLES = ["local", "global", "support"];
const CRISIS_ROLE_CASES = [
  [],
  ["local"],
  ["global"],
  ["support"],
  ["local", "global"],
  ["local", "support"],
  ["global", "support"],
  ALL_CRISIS_ROLES,
];

describe("FAST_EVAL_MODES", () => {
  it("covers judge/eval modes and not conversational invent", () => {
    for (const m of [
      "score-pathway",
      "assess-feasibility",
      "evaluate-convergence",
      "idea-sparks",
      "assess-plain",
      "pose-challenge",
      "judge-scrutiny-move",
      "judge-challenge",
      "judge-contribution",
      "coach-challenge",
      "draft-challenge",
      "fill-quest-summary",
      "fact-check-argument",
      "futurist-consider",
    ]) {
      assert.equal(isFastEvalMode(m), true, m);
    }
    assert.equal(isFastEvalMode("chat"), false);
    assert.equal(isFastEvalMode("draft-how"), false);
    assert.equal(isFastEvalMode("scrutinize"), false);
  });

  it("system prompts do not require the co-inventor envelope", () => {
    for (const [mode, spec] of Object.entries(FAST_EVAL_MODES)) {
      assert.equal(
        /"proposals"/.test(spec.system),
        false,
        `${mode} system still mentions proposals`
      );
      assert.ok(spec.maxOutputTokens > 0);
    }
    assert.match(SCORE_PATHWAY_SYSTEM, /crisisDelta/);
    assert.match(SCORE_PATHWAY_SYSTEM, /"delta"/);
    assert.match(SCORE_PATHWAY_SYSTEM, /challengeSpeech/);
    assert.match(SCORE_PATHWAY_SYSTEM, /description/i);
    assert.match(SCORE_PATHWAY_SYSTEM, /law, ban, UBI bill, or treaty/i);
    assert.match(SCORE_PATHWAY_SYSTEM, /mission.globalId is automation/);
    assert.match(IDEA_SPARKS_SYSTEM, /not bills, bans, or UBI/);
    assert.match(SCORE_PATHWAY_SYSTEM, /≤280 chars/);
    assert.match(SCORE_PATHWAY_SYSTEM, /State the signed outcome first/);
    assert.equal(FAST_EVAL_MODES["score-pathway"].maxOutputTokens >= 1200, true);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /"timing"/);
    assert.match(IDEA_SPARKS_SYSTEM, /"ideas"/);
    assert.match(POSE_CHALLENGE_SYSTEM, /challengeSpeech/);
    assert.equal(POSE_CHALLENGE_SYSTEM.includes("teaching"), false);
  });

  it("all score prompts request only listed roles without a fixed three-role example", () => {
    const prompts = [SCORE_PATHWAY_SYSTEM];
    for (const rel of ["../../server.mjs", "../../portal/server.mjs"]) {
      const src = fs.readFileSync(new URL(rel, import.meta.url), "utf8");
      const system = src.match(/^- When mode is score-pathway:.*$/m)?.[0];
      const hint = src.match(/"score-pathway":\s*\n\s*"(Score ONE invention pathway[^\n]+)/)?.[1];
      assert.ok(system, `${rel} system prompt`);
      assert.ok(hint, `${rel} mode hint`);
      prompts.push(system, hint);
    }
    for (const prompt of prompts) {
      assert.match(prompt, /ONLY roles listed in context\.crisisRoles/);
      assert.match(prompt, /Omit absent roles entirely, not zero-valued entries or reasons/);
      assert.match(prompt, /Missing or empty crisisRoles means crisisDelta is \{\}/);
      assert.match(prompt, /role-specific rules below apply only to listed roles/);
      assert.doesNotMatch(prompt, /crisisDelta:\s*\{\s*local,\s*global,\s*support/);
      assert.doesNotMatch(prompt, /"crisisDelta":\s*\{\s*"local"/);
      assert.doesNotMatch(prompt, /(?:every role|local\/global\/support delta)/);
    }
  });

  it("assess grounding is contradiction-only; other modes keep inventory authority", () => {
    assert.match(ASSESS_GROUNDING_LINE, /authoritative only on contradiction/i);
    assert.match(ASSESS_GROUNDING_LINE, /not a closed inventory/i);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /exists or is demonstrated by year/);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /no pilot tax/);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /Never red or yellow merely/);
    assert.equal(ASSESS_FEASIBILITY_SYSTEM.includes(ASSESS_GROUNDING_LINE), true);
    assert.equal(ASSESS_FEASIBILITY_SYSTEM.includes(GROUNDING_LINE), false);
    assert.equal(SCORE_PATHWAY_SYSTEM.includes(GROUNDING_LINE), true);
    assert.equal(SCORE_PATHWAY_SYSTEM.includes("sourceConstraint"), true);
    assert.equal(ASSESS_FEASIBILITY_SYSTEM.includes("sourceConstraint"), true);
    assert.equal(IDEA_SPARKS_SYSTEM.includes(GROUNDING_LINE), true);
    assert.equal(POSE_CHALLENGE_SYSTEM.includes(GROUNDING_LINE), true);
    assert.equal(EVALUATE_CONVERGENCE_SYSTEM.includes(CONVERGENCE_GROUNDING_LINE), true);
    assert.equal(EVALUATE_CONVERGENCE_SYSTEM.includes(GROUNDING_LINE), false);
    assert.match(EVALUATE_CONVERGENCE_SYSTEM, /demand loop/i);
    // Regression: kettle-ford "small cargo hoppers" examples must not veto a
    // demonstrated 2026 cooperative 500 kg formation lift (not a contradiction).
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /Omission is not a contradiction/);
    assert.match(
      ASSESS_FEASIBILITY_SYSTEM,
      /Different category.*not.*does not exist this year/i
    );
  });

  it("assess binds timing to worldClock; sparks and search respect it", () => {
    assert.equal(ASSESS_FEASIBILITY_SYSTEM.includes(WORLD_CLOCK_TIMING_LINE), true);
    assert.match(WORLD_CLOCK_TIMING_LINE, /binding/);
    assert.match(WORLD_CLOCK_TIMING_LINE, /due milestone counts as demonstrated/);
    assert.match(WORLD_CLOCK_TIMING_LINE, /not_yet milestone.*yellow.*red/);
    assert.match(WORLD_CLOCK_TIMING_LINE, /attribution/);
    assert.match(WORLD_CLOCK_TIMING_LINE, /takes precedence over model knowledge and search/);
    assert.equal(IDEA_SPARKS_SYSTEM.includes(WORLD_CLOCK_CONTEXT_LINE), true);
    assert.equal(POSE_CHALLENGE_SYSTEM.includes("worldClock"), false);
    assert.equal(SCORE_PATHWAY_SYSTEM.includes(CONSIDERATIONS_SCORING_LINE), true);
    assert.equal(SCORE_PATHWAY_PERSONAL_SYSTEM.includes(CONSIDERATIONS_SCORING_LINE), true);
    assert.match(SCORE_PATHWAY_SYSTEM, /worldClock/);
    assert.match(SCORE_PATHWAY_SYSTEM, /activeConsiderations/);
    assert.match(SCORE_PATHWAY_SYSTEM, /hard limit in briefing or in mission\.rules wins/);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /hard limit in briefing or in rules wins/);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /outranks a not_yet worldClock row/);
    assert.match(SEARCH_SYSTEM_LINE, /cannot override worldClock/);
  });
});

describe("world clock in fast payloads", () => {
  it("is absent while no bank is loaded", () => {
    const p = buildFastPayload("assess-feasibility", {
      year: 2027,
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI" }],
    });
    assert.equal("worldClock" in p, false);
  });

  it("assess-feasibility gets due and not_yet rows for the stack", () => {
    setWorldForesightBank(CLOCK_BANK);
    const p = buildFastPayload("assess-feasibility", {
      year: 2027,
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI" }],
      inventionHow: "AI triage.",
    });
    const byId = Object.fromEntries(p.worldClock.map((r) => [r.id, r]));
    assert.equal(p.worldClock[0].id, "ai-copilots");
    assert.equal(byId["ai-copilots"].status, "due");
    assert.equal(byId["ai-beyond-humans"].status, "not_yet");
    assert.equal(byId["ai-beyond-humans"].attribution, "Elon Musk");
    assert.ok(p.worldClock.length <= 12);
  });

  it("the same claim sees a frontier row become due as the year advances", () => {
    setWorldForesightBank(CLOCK_BANK);
    const at = (year) =>
      buildFastPayload("assess-feasibility", {
        year,
        selectedTechIds: ["ai"],
        availableTechs: [{ id: "ai", name: "AI" }],
      }).worldClock.find((r) => r.id === "ai-beyond-humans").status;
    assert.equal(at(2030), "not_yet");
    assert.equal(at(2031), "due");
  });

  it("idea-sparks ranks rows for the focus tech", () => {
    setWorldForesightBank(CLOCK_BANK);
    const p = buildFastPayload("idea-sparks", {
      focusTechId: "drones",
      year: 2027,
      availableTechs: [{ id: "drones", name: "Drones" }],
    });
    assert.equal(p.worldClock[0].id, "drone-corridors");
    assert.ok(p.worldClock.length <= 8);
  });

  it("worldClockContext needs a year", () => {
    setWorldForesightBank(CLOCK_BANK);
    assert.equal(worldClockContext({ selectedTechIds: ["ai"] }), null);
    assert.ok(worldClockContext({ year: 2027 }).length > 0);
  });
});

describe("buildFastPayload", () => {
  it("compares only supplied prior-year deltas for listed roles and keeps the existing reason shape", () => {
    for (const [focus, role] of [["world", "local"], ["personal", "buyIn"]]) {
      const base = { focus, year: 2028, crisisRoles: [{ role }] };
      const previousImpact = { year: 2026, crisisDelta: { [role]: 0, support: 1 }, notes: "FORGED" };
      const ctx = { ...base, previousImpact };
      const prompt = fastEvalSystem("score-pathway", ctx);
      assert.match(prompt, /previousImpact.*unverified.*Score independently/);
      assert.match(prompt, /delta differs.*existing reason.*never invent causation/);
      assert.match(prompt, /not_yet row is a forecast: never assume/);
      assert.match(prompt, /Credit concrete preparation only for its present effect/);
      const wire = JSON.parse(fastEvalUserContent("score-pathway", ctx).split("\n")[1]);
      assert.deepEqual(wire.previousImpact, { year: 2026, crisisDelta: { [role]: 0 } });
      const reason = "−1: The new route now reaches the clinic.";
      const result = sanitizeFast("score-pathway", { crisisDelta: { [role]: { delta: -1, reason } } }, "ai", ctx);
      assert.deepEqual(result.crisisReasons, { [role]: reason });
      assert.deepEqual(result.crisisDelta, { [role]: -1 });
      for (const invalid of [
        ...[2028, 2029, 0, 2026.5, "2026"].map((year) => ({ ...previousImpact, year })),
        ...[-3, 2, -1.5, "0", null, { delta: -1 }].map((value) => ({ year: 2026, crisisDelta: { [role]: value } })),
      ]) {
        assert.equal(buildFastPayload("score-pathway", { ...base, previousImpact: invalid }).previousImpact, undefined);
      }
      assert.equal(buildFastPayload("score-pathway", { ...ctx, crisisRoles: [] }).previousImpact, undefined);
    }
  });

  for (const roles of CRISIS_ROLE_CASES) {
    it(`score-pathway payload contains exactly roles ${JSON.stringify(roles)}`, () => {
      for (const crisisRoles of [roles, roles.map((role) => ({ role }))]) {
        const payload = buildFastPayload("score-pathway", { crisisRoles });
        assert.deepEqual(payload.crisisRoles.map((r) => r.role), roles);
      }
    });
  }

  it("score-pathway payload fails closed on missing/invalid roles and drops duplicates", () => {
    for (const crisisRoles of [undefined, null, "local", {}, [null, {}, "invented"]]) {
      assert.deepEqual(buildFastPayload("score-pathway", { crisisRoles }).crisisRoles, []);
    }
    const payload = buildFastPayload("score-pathway", {
      crisisRoles: ["local", { role: "local", name: "Floods" }, { role: "invented" }],
    });
    assert.deepEqual(payload.crisisRoles, [
      { role: "local", name: "Floods", meterKey: "Floods", description: "" },
    ]);
  });

  it("score-pathway omits catalog, conversation, and invent drafts", () => {
    const p = buildFastPayload("score-pathway", {
      pathway: {
        howText: "The pair radios the crest together.",
        inventions: [
          {
            id: "secret-id",
            name: "SecretName",
            techId: "ai",
            howText: "Sensors alert flood crews along the corridor.",
            timingLevel: "yellow",
            year: 2026,
          },
        ],
      },
      place: "Portside",
      year: 2026,
      missionTitle: "Floods",
      scene: "The alley floods.",
      grounding: "x".repeat(5000),
      pressureBase: { Floods: 3 },
      winMax: { Floods: 2 },
      crisisRoles: [
        {
          role: "local",
          name: "Floods",
          meterKey: "Floods",
          description: "The quay goes under every spring tide.",
        },
      ],
      concerns: [
        {
          angle: "moloch",
          challengeSpeech: "Freeriders eat the pilot.",
          challengeQuestion: "Who defects?",
          playerAnswer: "A" + "a".repeat(2500),
          answerQuality: "hit",
        },
      ],
      availableTechs: [{ id: "ai", name: "AI", maturity: { now: "lots" } }],
      inventionHow: "should not appear",
    });
    const json = JSON.stringify(p);
    assert.equal(p.availableTechs, undefined);
    assert.equal(p.conversation, undefined);
    assert.equal(p.inventionHow, undefined);
    assert.equal(p.pathway.inventions[0].name, undefined);
    assert.equal(p.pathway.inventions[0].techId, "ai");
    assert.equal(p.concerns[0].challengeSpeech, "Freeriders eat the pilot.");
    assert.equal(p.pathway.howText, "The pair radios the crest together.");
    assert.match(p.pathway.inventions[0].howText, /Sensors alert/);
    assert.equal(p.pathway.inventions[0].techId, "ai");
    assert.equal(p.concerns[0].challengeQuestion, "Who defects?");
    assert.equal(p.concerns[0].analysis, undefined);
    assert.ok(p.concerns[0].playerAnswer.length <= 2000);
    assert.equal(p.concerns[0].answerQuality, "hit");
    assert.ok(p.grounding.length <= 3000);
    assert.equal(p.sourceConstraint, null);
    assert.equal(p.grounding.includes("sourceConstraint"), false);
    const limited = buildFastPayload("score-pathway", {
      pathway: { inventions: [] },
      grounding: "Capability stays here.",
      sourceConstraint: "Opinion, disputed. Question: What stays with people?",
    });
    assert.equal(limited.grounding, "Capability stays here.");
    assert.equal(
      limited.sourceConstraint,
      "Opinion, disputed. Question: What stays with people?"
    );
    assert.equal(json.includes("SecretName"), false);
    assert.equal(json.includes("should not appear"), false);
    assert.equal(
      p.crisisRoles[0].description,
      "The quay goes under every spring tide."
    );
    assert.equal(p.mission.globalId, null);
    assert.equal(p.mission.rules, null);

    const withTheme = buildFastPayload("score-pathway", {
      pathway: { inventions: [] },
      globalId: "automation",
    });
    assert.equal(withTheme.mission.globalId, "automation");
    for (const k of ENVELOPE_KEYS) {
      assert.equal(json.includes(k), false, k);
    }
  });

  it("score-pathway clips and defaults crisis description", () => {
    const long = buildFastPayload("score-pathway", {
      pathway: { inventions: [] },
      crisisRoles: [
        {
          role: "local",
          name: "Floods",
          meterKey: "Floods",
          description: "y".repeat(500),
        },
      ],
    });
    assert.equal(long.crisisRoles[0].description.length, 400);
    const empty = buildFastPayload("score-pathway", {
      pathway: { inventions: [] },
      crisisRoles: [{ role: "local", name: "Floods", meterKey: "Floods" }],
    });
    assert.equal(empty.crisisRoles[0].description, "");
  });

  it("assess-feasibility is how + stack only", () => {
    const p = buildFastPayload("assess-feasibility", {
      inventionHow: "Pilot corridor sensors with a city partner.",
      inventionName: "SecretName",
      year: 2026,
      place: "Portside",
      selectedTechIds: ["ai"],
      availableTechs: [
        {
          id: "ai",
          name: "AI",
          summary: "Models.",
          maturity: { now: "huge" },
          milestones: ["a", "b"],
        },
      ],
      priorTiming: { level: "yellow", year: 2026 },
    });
    assert.equal(p.stack.length, 1);
    assert.equal(p.stack[0].maturity, undefined);
    assert.equal(p.availableTechs, undefined);
    assert.equal(p.timing, undefined);
    assert.equal(p.priorTiming.level, "yellow");
    assert.equal(p.inventionName, undefined);
    assert.ok(!JSON.stringify(p).includes("SecretName"));
  });

  it("idea-sparks sends one focus tech, not a catalog", () => {
    const p = buildFastPayload("idea-sparks", {
      focusTechId: "ai",
      year: 2026,
      place: "Portside",
      availableTechs: [
        { id: "ai", name: "AI", summary: "Models." },
        { id: "drones", name: "Drones", summary: "Fly." },
      ],
      refresh: true,
      avoidTitles: ["Old Spark"],
    });
    assert.equal(p.focusTech.id, "ai");
    assert.equal(p.refresh, true);
    assert.deepEqual(p.avoidTitles, ["Old Spark"]);
  });

  it("assess-plain is how, place, and year only", () => {
    const p = buildFastPayload("assess-plain", {
      year: 2026,
      place: "Kiln Ferry",
      inventionHow: "Build a farm",
      inventionName: "SecretName",
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI" }],
      grounding: "FORGED grounding",
      worldClock: [{ year: 2030 }],
      stack: [{ id: "ai" }],
      priorTiming: { level: "red", reason: "too early" },
    });
    assert.deepEqual(Object.keys(p).sort(), ["inventionHow", "mode", "place", "year"]);
    assert.equal(p.inventionHow, "Build a farm");
    const json = JSON.stringify(p);
    assert.equal(json.includes("worldClock"), false);
    assert.equal(json.includes("stack"), false);
    assert.equal(json.includes("SecretName"), false);
    assert.equal(json.includes("priorTiming"), false);
    const kept = sanitizeFast(
      "assess-plain",
      { timing: { level: "green", reason: "Ordinary work." } },
      "ai",
      { sourceInquiry: { premise: "assumed" } }
    );
    assert.equal(kept.timing.level, "green");
    assert.equal(kept.timing.reason, "Ordinary work.");
    const blank = sanitizeFast("assess-plain", {}, "ai");
    assert.equal(blank.timing, null);
    assert.equal(AI_SEARCH_MODES.has("assess-plain"), false);
    assert.equal(searchToolsForMode("assess-plain", true), null);
    assert.equal(FAST_EVAL_MODES["assess-plain"].system.includes(WORLD_CLOCK_TIMING_LINE), false);
  });

  it("evaluate-convergence payload includes names and tech names", () => {
    const p = buildFastPayload("evaluate-convergence", {
      placed: {
        id: "a",
        name: "Light pack",
        techId: "batteries",
        techName: "Batteries",
        howText: "High capacity, light cells.",
      },
      neighbors: [
        {
          id: "b",
          name: "Clinic drone",
          techId: "drones",
          techName: "Drones",
          howText: "Blood hops.",
        },
      ],
      year: 2026,
      place: "Portside",
    });
    assert.equal(p.placed.name, "Light pack");
    assert.equal(p.placed.techName, "Batteries");
    assert.equal(p.neighbors[0].name, "Clinic drone");
    assert.equal(p.neighbors[0].techName, "Drones");
    assert.equal(p.neighbors[0].id, "b");
  });

  it("pose payload has no proposals key", () => {
    const p = buildFastPayload("pose-challenge", {
      challengeAngle: "moloch",
      pathway: { howText: "A shared meter.", inventions: [] },
      place: "Portside",
      year: 2026,
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI", summary: "x" }],
    });
    assert.equal(p.challengeAngle, "moloch");
    assert.equal(p.proposals, undefined);
    assert.equal(p.inventionName, undefined);
    assert.equal(p.pathway.howText, "A shared meter.");
  });

  it("pose and judge send pathway inventions, not an invention name", () => {
    const ctx = {
      challengeAngle: "moloch",
      inventionName: "SecretName",
      inventionHow: "should not be the only how",
      pathway: {
        howText: "The pair radios the crest together.",
        inventions: [
          { techId: "ai", howText: "Sensors on the quay.", timingLevel: "green" },
          { techId: "iot", howText: "Mesh radios the crest.", timingLevel: "yellow" },
        ],
      },
      concernPathway: {
        anyTouch: true,
        inventions: [
          { techId: "ai", howText: "Sensors on the quay.", timingLevel: "green" },
        ],
      },
      playerAnswer: "Bonded escrow after proof.",
    };
    const pose = buildFastPayload("pose-challenge", ctx);
    assert.equal(pose.inventionName, undefined);
    assert.equal(pose.inventionHow, undefined);
    assert.equal(pose.pathway.inventions.length, 2);
    assert.equal(pose.pathway.howText, "The pair radios the crest together.");
    assert.match(pose.pathway.inventions[0].howText, /Sensors on the quay/);
    assert.match(pose.pathway.inventions[1].howText, /Mesh radios/);

    const judge = buildFastPayload("judge-challenge", ctx);
    assert.equal(judge.inventionName, undefined);
    assert.equal(judge.inventionHow, undefined);
    assert.equal(judge.pathway.anyTouch, true);
    assert.equal(judge.pathway.inventions[0].techId, "ai");
    assert.ok(!JSON.stringify(pose).includes("SecretName"));
    assert.ok(!JSON.stringify(judge).includes("SecretName"));
  });

  it("unset island how stays empty; member tile howTexts are not joined", () => {
    const p = buildFastPayload("score-pathway", {
      pathway: {
        inventions: [
          { techId: "ai", howText: "Part A.", timingLevel: "green" },
          { techId: "iot", howText: "Part B.", timingLevel: "yellow" },
        ],
      },
      year: 2026,
      place: "Portside",
    });
    assert.equal(p.pathway.howText, "");
    assert.equal(p.pathway.inventions[0].howText, "Part A.");
    assert.equal(p.pathway.inventions[1].howText, "Part B.");
  });
});

describe("sanitizeFast", () => {
  for (const roles of CRISIS_ROLE_CASES) {
    it(`score-pathway strips unsolicited negative deltas and reasons for ${JSON.stringify(roles)}`, () => {
      const parsed = {
        crisisDelta: {
          local: { delta: -9, reason: "Local relief." },
          global: { value: -1, reason: "Root relief." },
          support: -2,
          invented: { delta: -2, reason: "Invented relief." },
        },
        crisisReasons: { local: "Do not replace nested reason.", support: "Public buy-in.", invented: "Drop me." },
        concerns: { moloch: { level: "YELLOW", reason: "Still needs a safeguard." }, bogus: { level: "invalid" } },
      };
      const original = structuredClone(parsed);
      const expectedDelta = { local: -2, global: -1, support: -2 };
      const expectedReasons = { local: "Local relief.", global: "Root relief.", support: "Public buy-in." };
      for (const crisisRoles of [roles, roles.map((role) => ({ role }))]) {
        const out = sanitizeFast("score-pathway", parsed, "ai", { crisisRoles });
        assert.deepEqual(out.crisisDelta, Object.fromEntries(roles.map((role) => [role, expectedDelta[role]])));
        assert.deepEqual(out.crisisReasons, Object.fromEntries(roles.map((role) => [role, expectedReasons[role]])));
        assert.equal(out.source, "ai");
        assert.deepEqual(out.concerns, { moloch: { level: "yellow", reason: "Still needs a safeguard." } });
      }
      assert.deepEqual(parsed, original);
    });
  }

  it("score-pathway fails closed when roles are absent or invalid", () => {
    const parsed = {
      crisisDelta: { local: -1, global: -2, support: 1 },
      crisisReasons: { local: "Local.", global: "Global.", support: "Support." },
    };
    for (const context of [undefined, {}, { crisisRoles: null }, { crisisRoles: "local" }, { crisisRoles: {} }, { crisisRoles: ["invented", null, {}] }]) {
      const out = sanitizeFast("score-pathway", parsed, "ai", context);
      assert.deepEqual(out.crisisDelta, {});
      assert.deepEqual(out.crisisReasons, {});
    }
  });

  it("score-pathway discards unsolicited positive and zero roles too", () => {
    const out = sanitizeFast("score-pathway", {
      crisisDelta: { local: -1, global: 0, support: 1 },
      crisisReasons: { global: "No root lever.", support: "Backlash." },
    }, "ai", { crisisRoles: [{ role: "local" }] });
    assert.deepEqual(out.crisisDelta, { local: -1 });
    assert.deepEqual(out.crisisReasons, { local: "" });
  });

  it("score-pathway returns only crisisDelta + concerns", () => {
    const out = sanitizeFast(
      "score-pathway",
      {
        message: "hi",
        proposals: { addTechIds: ["ai"] },
        crisisDelta: { local: -9, global: 3, support: 0.2 },
        concerns: { moloch: { level: "yellow", reason: "ok" } },
      },
      "ai",
      { crisisRoles: ALL_CRISIS_ROLES }
    );
    assert.equal(out.message, undefined);
    assert.equal(out.proposals, undefined);
    assert.equal(out.crisisDelta.local, -2);
    assert.equal(out.crisisDelta.global, 1);
    assert.equal(out.concerns.moloch.level, "yellow");
  });

  it("score-pathway sanitizes nested {delta, reason}", () => {
    const out = sanitizeFast(
      "score-pathway",
      {
        crisisDelta: {
          local: { delta: -1, reason: "The noon cooler keeps class in." },
          global: { delta: 0, reason: "No root-cause lever." },
          support: 1,
        },
        crisisReasons: { support: "Public fear of the stack." },
      },
      "ai",
      { crisisRoles: ALL_CRISIS_ROLES }
    );
    assert.equal(out.crisisDelta.local, -1);
    assert.match(out.crisisReasons.local, /noon cooler/);
    assert.equal(out.crisisDelta.support, 1);
    assert.match(out.crisisReasons.support, /Public fear/);
    assert.equal(out.crisisReasons.local.length <= 280, true);
  });

  it("preserves a complete explanation beyond the former 160-character cap", () => {
    const reason = "One shared plate compares the model's picks with no-change, average-response, and Mira's shortlist under pre-registered metrics, so independent tests show which picks teach the lab more.";
    assert.ok(reason.length > 160 && reason.length <= 280);
    const out = sanitizeFast(
      "score-pathway",
      { crisisDelta: { local: { delta: -1, reason } } },
      "ai",
      { crisisRoles: [{ role: "local" }] }
    );
    assert.equal(out.crisisReasons.local, reason);
  });

  it("score-pathway marks an overlong sentence rather than silently cutting a word", () => {
    const out = sanitizeFast(
      "score-pathway",
      {
        crisisDelta: {
          local: { delta: 0, reason: "y".repeat(400) },
        },
      },
      "ai",
      { crisisRoles: ALL_CRISIS_ROLES }
    );
    assert.equal(out.crisisReasons.local.length, 280);
    assert.ok(out.crisisReasons.local.endsWith("…"));
  });

  it("assess-feasibility returns only timing", () => {
    const out = sanitizeFast(
      "assess-feasibility",
      { timing: { level: "green", reason: "Pilot honest." }, message: "nope" },
      "ai"
    );
    assert.deepEqual(out.timing, {
      level: "green",
      reason: "Pilot honest.",
      basis: "ordinary",
      assumedPredictionIds: [],
    });
    assert.equal(out.message, undefined);
  });

  it("assess-feasibility keeps a 300+ character reason through the server sanitizer", () => {
    const reason = `${"A measured pilot tests the mechanism against a real baseline. ".repeat(5)}The claimed scale fits this year.`;
    assert.ok(reason.length > 280 && reason.length <= 400);
    const out = sanitizeFast("assess-feasibility", { timing: { level: "green", reason } }, "ai");
    assert.equal(out.timing.reason, reason);
    assert.match(ASSESS_FEASIBILITY_SYSTEM, /complete timing reason of at most 400 characters/);
    assert.ok(FAST_EVAL_MODES["assess-feasibility"].maxOutputTokens >= 400);
  });

  it("assess-feasibility keeps a complete sentence when an overlong reason continues", () => {
    const first = "Dr. Mira's measured pilot checks the claimed payload against a baseline this year.";
    const reason = `${first} ${"More partial claims about a later rollout ".repeat(12)}`;
    const out = sanitizeFast("assess-feasibility", { timing: { level: "yellow", reason } }, "ai");
    assert.equal(out.timing.reason, `${first}…`);
    assert.equal(formatTimingLog("yellow", out.timing.reason).detail, `${first}…`);
  });

  it("assess-feasibility does not cut a newline-separated reason mid-word", () => {
    const reason = "evidence\n".repeat(50);
    const out = sanitizeFast("assess-feasibility", { timing: { level: "green", reason } }, "ai");
    assert.match(out.timing.reason, /evidence…$/);
    assert.doesNotMatch(out.timing.reason, /evi…$/);
    assert.equal(formatTimingLog("green", out.timing.reason).detail, out.timing.reason);
  });

  it("pose drops proposals envelope", () => {
    const out = sanitizeFast(
      "pose-challenge",
      {
        angle: "moloch",
        angleLabel: "Moloch",
        challengeSpeech: "Freeriders win.",
        challengeQuestion: "Who defects?",
        proposals: { addTechIds: [] },
        message: "",
      },
      "ai"
    );
    assert.equal(out.angle, "moloch");
    assert.equal(out.challengeSpeech, "Freeriders win.");
    assert.equal(out.proposals, undefined);
  });

  it("judge-contribution is additive + reason only", () => {
    const out = sanitizeFast(
      "judge-contribution",
      { additive: true, reason: "Keeps the core.", message: "extra" },
      "ai"
    );
    assert.equal(out.additive, true);
    assert.equal(out.reason, "Keeps the core.");
    assert.equal(out.proposals, undefined);
  });

  it("fill-quest-summary returns clipped summary only", () => {
    const out = sanitizeFast(
      "fill-quest-summary",
      { summary: "  Climate crises. It's too hot.  ", extra: true },
      "ai"
    );
    assert.equal(out.summary, "Climate crises. It's too hot.");
    assert.equal(out.proposals, undefined);
    assert.equal(isFastEvalMode("fill-quest-summary"), true);
  });

  it("evaluate-convergence keeps pair hits and drops extras", () => {
    const out = sanitizeFast(
      "evaluate-convergence",
      {
        convergences: [
          {
            neighborId: "b",
            converges: true,
            enhancedId: "b",
            title: "Shared grid",
            reason: "One unblocks the other.",
            extra: true,
          },
          { neighborId: "ghost", converges: true, enhancedId: "ghost" },
        ],
        proposals: [],
        message: "nope",
      },
      "ai",
      { placed: { id: "a" }, neighbors: [{ id: "b" }] }
    );
    assert.equal(out.convergences.length, 1);
    assert.equal(out.convergences[0].neighborId, "b");
    assert.equal(out.convergences[0].converges, true);
    assert.equal(out.convergences[0].enhancedId, "b");
    assert.equal(out.convergences[0].extra, undefined);
    assert.equal(out.proposals, undefined);
  });
});

describe("reasoningEffortForCoInvent", () => {
  it("uses medium for tutor chat and chips", () => {
    assert.equal(reasoningEffortForCoInvent({ mode: "chat", tutor: true }), "medium");
    assert.equal(reasoningEffortForCoInvent({ mode: "sit", tutor: true }), "medium");
  });

  it("omits effort for regular co-inventor chat", () => {
    assert.equal(reasoningEffortForCoInvent({ mode: "chat", tutor: false }), undefined);
    assert.equal(reasoningEffortForCoInvent({ mode: "chat" }), undefined);
  });

  it("keeps fast eval on low even during a tutor session", () => {
    assert.equal(
      reasoningEffortForCoInvent({ mode: "score-pathway", tutor: true }),
      "low"
    );
    assert.equal(reasoningEffortForCoInvent({ mode: "assess-feasibility" }), "low");
  });
});

describe("assumed premise fast payloads", () => {
  const fixture = JSON.parse(
    fs.readFileSync(new URL("../../test/fixtures/quests/companion-moonshots-304.json", import.meta.url), "utf8")
  );
  const bank = validatePredictionsBank(
    JSON.parse(
      fs.readFileSync(new URL("../../test/fixtures/predictions/companion-dock-test.json", import.meta.url), "utf8")
    )
  ).bank;
  const companion = fixture.companion;

  function context(mode, year = 2026) {
    return {
      year,
      place: "Kiln Ferry parcel dock",
      challengeAngle: "nature",
      predictionsBank: bank,
      sourceInquiry: buildSourceInquiry(companion, { mode, angle: "nature", bank, year }),
      inventionHow: "A person moves parcels. The granted check names visible damage on the lit bench.",
      pathway: { inventions: [{ techId: "ai", howText: "Check visible damage, then a person moves the parcel." }], howText: "" },
    };
  }

  it("uses a personal score prompt and leaves the world prompt in place", () => {
    const world = fastEvalSystem("score-pathway", { focus: "world" });
    assert.match(world, /local = here-and-now relief/);
    assert.equal(world.includes("livelihood = personal runway"), false);
    const personal = fastEvalSystem("score-pathway", { focus: "personal" });
    assert.match(personal, /livelihood = personal runway/);
    assert.match(personal, /stance is employer/);
    assert.equal(personal.includes("local = here-and-now relief"), false);
    assert.match(fastEvalSystem("assess-feasibility", { focus: "personal" }), /Do not judge whether the business is hard/);
    assert.match(fastEvalSystem("assess-feasibility", { focus: "world" }), /claim TIMING only in Future Forge/);
    assert.match(fastEvalSystem("pose-challenge", { mission: { focus: "personal" } }), /the boss, or the household/);
    const scored = sanitizeFast("score-pathway", {
      crisisDelta: {
        livelihood: { delta: -1, reason: "The side move pays the rent." },
        buyIn: { delta: -2, reason: "They left, so the company no longer matters." },
      },
      stance: "independent",
    }, "ai", { focus: "personal", crisisRoles: ["livelihood", "buyIn"] });
    assert.equal(scored.crisisDelta.buyIn, 0);
    assert.equal(scored.stance, "independent");
    const worldScore = sanitizeFast("score-pathway", {
      crisisDelta: { local: { delta: -1, reason: "Cuts the wait." } },
      stance: "independent",
    }, "ai", { focus: "world", crisisRoles: ["local"] });
    assert.equal(worldScore.stance, undefined);
    assert.equal(worldScore.crisisDelta.buyIn, undefined);
    const person = {
      name: "Mara",
      role: "Night clerk",
      standing: "worker",
      skills: "Closes the books.",
      interests: "Wants the night shift to stay human.",
      situation: "Two months of rent.",
    };
    const timing = buildFastPayload("assess-feasibility", {
      focus: "personal",
      character: person,
      inventionHow: "Keeps a night ledger.",
      year: 2026,
    });
    assert.equal(timing.focus, "personal");
    assert.equal(timing.character, undefined);
    const score = buildFastPayload("score-pathway", {
      focus: "personal",
      character: person,
      crisisRoles: ["livelihood", "buyIn"],
      pathway: { inventions: [{ techId: "ai", howText: "A private ledger." }] },
    });
    assert.equal(score.mission.focus, "personal");
    assert.equal(score.mission.character.name, "Mara");
    assert.equal(score.mission.character.standing, "worker");
    const pose = buildFastPayload("pose-challenge", {
      focus: "personal",
      character: person,
      challengeAngle: "stakeholder",
    });
    assert.equal(pose.mission.focus, "personal");
    assert.equal(pose.mission.character.skills, "Closes the books.");
  });

  it("score-pathway carries pressure criteria and the premise line", () => {
    const ctx = context("score-pathway");
    const payload = buildFastPayload("score-pathway", ctx);
    assert.equal(payload.pressureLinks.local.criterion.includes("usable workflow"), true);
    assert.equal(payload.sourceInquiry.premise.mode, "assumed");
    assert.equal(Object.hasOwn(payload, "inventionName"), false);
    const system = fastEvalSystem("score-pathway", ctx);
    assert.match(system, /Do not deny an accepted premise/);
    assert.match(system, /low-tech/);
    assert.equal(system.startsWith(SCORE_PATHWAY_SYSTEM), true);
    assert.equal(SCORE_PATHWAY_SYSTEM.includes("Do not deny an accepted premise"), false);
  });

  it("timing and convergence omit the pressure rubric", () => {
    const timing = buildFastPayload("assess-feasibility", context("assess-feasibility"));
    assert.equal(Object.hasOwn(timing.sourceInquiry, "pressureLinks"), false);
    assert.equal(timing.worldClock.some((row) => row.id === "trend:dock-inspection:dock-inspection-2026"), true);
    const convergence = buildFastPayload("evaluate-convergence", context("evaluate-convergence"));
    assert.equal(Object.hasOwn(convergence.sourceInquiry, "pressureLinks"), false);
    const system = fastEvalSystem("evaluate-convergence", context("evaluate-convergence"));
    assert.match(system, /Scenario grant exception/);
    assert.equal(system.includes("Do not deny an accepted premise"), false);
  });

  it("pose carries one critic and the critic premise line", () => {
    const ctx = context("pose-challenge");
    const payload = buildFastPayload("pose-challenge", ctx);
    assert.equal(payload.sourceInquiry.challenge.angle, "nature");
    assert.equal(Object.hasOwn(payload.sourceInquiry, "challenges"), false);
    assert.match(fastEvalSystem("pose-challenge", ctx), /Accept every active due grant/);
  });

  it("keeps a covered green and drops a forged grant id", () => {
    const ctx = context("assess-feasibility");
    const covered = sanitizeFast(
      "assess-feasibility",
      {
        timing: {
          level: "green",
          reason: "The check stays inside the granted inspection.",
          basis: "scenario",
          assumedPredictionIds: ["forged-grant", "trend:dock-inspection:dock-inspection-2026"],
        },
      },
      "ai",
      ctx
    );
    assert.equal(covered.timing.level, "green");
    assert.equal(covered.timing.basis, "scenario");
    assert.deepEqual(covered.timing.assumedPredictionIds, ["trend:dock-inspection:dock-inspection-2026"]);
    const forged = sanitizeFast(
      "assess-feasibility",
      {
        timing: {
          level: "green",
          reason: "Invented coverage.",
          basis: "scenario",
          assumedPredictionIds: ["forged-grant"],
        },
      },
      "ai",
      ctx
    );
    assert.equal(forged.timing.basis, "ordinary");
    assert.deepEqual(forged.timing.assumedPredictionIds, []);
  });

  it("does not activate a not-yet row early", () => {
    const ctx = context("assess-feasibility", 2025);
    assert.equal(ctx.sourceInquiry.premise.grants[0].status, "not_yet");
    const out = sanitizeFast(
      "assess-feasibility",
      {
        timing: {
          level: "green",
          reason: "Too soon.",
          basis: "scenario",
          assumedPredictionIds: ["trend:dock-inspection:dock-inspection-2026"],
        },
      },
      "ai",
      ctx
    );
    assert.equal(out.timing.basis, "ordinary");
    assert.deepEqual(out.timing.assumedPredictionIds, []);
  });

  it("appends a ranked-out premise row on the fast clock", () => {
    const fillers = Array.from({ length: 12 }, (_, i) => ({
      id: `filler-${i}`,
      year: 2026,
      techIds: ["solar"],
      headline: `Filler ${i}`,
      detail: "Unrelated filler row for ranking.",
    }));
    const crowded = validatePredictionsBank({
      ...bank,
      predictions: [...bank.predictions, ...fillers],
    }).bank;
    const year = 2026;
    const sourceInquiry = buildSourceInquiry(companion, {
      mode: "assess-feasibility",
      bank: crowded,
      year,
    });
    const clock = worldClockContext(
      { year, predictionsBank: crowded, sourceInquiry },
      { techIds: ["solar"], limit: 4 }
    );
    assert.equal(clock.some((row) => row.id === "trend:dock-inspection:dock-inspection-2026"), true);
    assert.equal(clock.filter((row) => row.id.startsWith("filler-")).length <= 4, true);
  });
});

describe("fact-check-argument", () => {
  it("keeps the claim and assessments off the grounding string", () => {
    const payload = buildFastPayload("fact-check-argument", {
      claim: "The quay sensor net is already routine this year.",
      year: 2026,
      place: "Kiln Ferry",
      grounding: "Inspection is granted. Physical handling is not.",
      assessments: {
        timings: [
          {
            tileId: "inv",
            techId: "ai",
            howText: "Sensors.",
            level: "yellow",
            reason: "Pilot.",
          },
        ],
        pathways: [],
      },
    });
    assert.equal(payload.mode, "fact-check-argument");
    assert.match(payload.claim, /quay sensor/);
    assert.equal(payload.assessments.timings[0].level, "yellow");
    assert.equal("grounding" in payload, false);
    assert.equal("place" in payload, false);
    assert.equal("sourceConstraint" in payload, false);
    assert.equal("sourceInquiry" in payload, false);
    assert.equal("worldClock" in payload, false);
    assert.equal(FACT_CHECK_ARGUMENT_SYSTEM.includes("grounding"), false);
    assert.equal(FACT_CHECK_ARGUMENT_SYSTEM.includes("worldClock"), false);
  });

  it("carries accepted arguments apart from quest grounding", () => {
    const acceptedArguments = [
      { id: "arg1", claim: "Night crews already walk that quay." },
    ];
    const score = buildFastPayload("score-pathway", {
      pathway: { inventions: [{ techId: "ai", howText: "Sensors.", year: 2026 }] },
      grounding: "Inspection is granted.",
      briefMd: "Land clusters are banned in this place.",
      rules: [{ id: "ban", kind: "law", label: "Land ban", body: "No new land clusters.", status: "active" }],
      acceptedArguments,
      year: 2026,
    });
    assert.deepEqual(score.acceptedArguments, acceptedArguments);
    assert.equal(String(score.grounding).includes("Night crews"), false);
    assert.match(score.briefing, /Land clusters are banned/);
    assert.equal(score.mission.rules[0].label, "Land ban");
    const timing = buildFastPayload("assess-feasibility", {
      inventionHow: "Sensors on the quay.",
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI", summary: "Models." }],
      year: 2026,
      grounding: "Inspection is granted.",
      briefMd: "Land clusters are banned in this place.",
      rules: [{ id: "ban", kind: "law", label: "Land ban", body: "No new land clusters.", status: "active" }],
      acceptedArguments,
      priorTiming: { level: "yellow", reason: "Pilot." },
    });
    assert.deepEqual(timing.acceptedArguments, acceptedArguments);
    assert.equal(String(timing.grounding).includes("Night crews"), false);
    assert.match(timing.briefing, /Land clusters are banned/);
    assert.equal(timing.rules[0].label, "Land ban");
    assert.equal(timing.priorTiming.level, "yellow");

    // Plain string claims (as returned by acceptedArgumentsForPathway) are preserved too
    const stringTiming = buildFastPayload("assess-feasibility", {
      inventionHow: "Sensors on the quay.",
      selectedTechIds: ["ai"],
      year: 2026,
      acceptedArguments: ["Night crews already walk that quay."],
    });
    assert.deepEqual(stringTiming.acceptedArguments, [
      { id: null, claim: "Night crews already walk that quay." },
    ]);
    const plainTiming = buildFastPayload("assess-plain", {
      inventionHow: "Stewards log canal levels.",
      year: 2026,
      acceptedArguments: ["Water boards already publish daily canal gauges."],
    });
    assert.deepEqual(plainTiming.acceptedArguments, [
      { id: null, claim: "Water boards already publish daily canal gauges." },
    ]);
  });

  it("maps anything other than accept to reject", () => {
    const accepted = sanitizeFast(
      "fact-check-argument",
      { verdict: "accept", reason: "It holds this year." },
      "ai"
    );
    assert.equal(accepted.verdict, "accept");
    assert.match(accepted.reason, /holds/);
    const rejected = sanitizeFast(
      "fact-check-argument",
      { verdict: "maybe", reason: "No." },
      "ai"
    );
    assert.equal(rejected.verdict, "reject");
    const empty = sanitizeFast("fact-check-argument", {}, "ai");
    assert.equal(empty.verdict, "reject");
    assert.match(empty.reason, /did not check out/);
  });
});

describe("workbench-lens fast-eval", () => {
  it("builds lean structured payloads and sanitizes or falls back cleanly", () => {
    assert.equal(isFastEvalMode("workbench-lens"), true);
    const payload = buildFastPayload("workbench-lens", {
      method: "scamper",
      lenses: ["R", "C"],
      techIds: ["geothermal"],
      availableTechs: [{ id: "geothermal", name: "Geothermal Power", summary: "Baseload earth heat." }],
      scarcity: "Wasted Brine",
      seedTitle: "Brine Loop",
      seedText: "Pumps carry hot geothermal brine to turbines.",
      challengerAngle: "moloch",
      challengerQuestion: "Who stops operators from dumping hot brine at night?",
      place: "Steamholt",
      year: 2026,
    });
    assert.equal(payload.mode, "workbench-lens");
    assert.equal(payload.method, "scamper");
    assert.deepEqual(payload.lenses, ["R", "C"]);
    assert.equal(payload.scarcity, "Wasted Brine");
    assert.equal(payload.challengerAngle, "moloch");

    const sanitized = sanitizeFast(
      "workbench-lens",
      {
        ideas: [
          {
            id: "sc-r",
            lens: "R",
            title: "Co-op Night Valve Ledger",
            howText: "Residents hold live brine flow telemetry and automatic diversion lockouts in Steamholt.",
            techId: "geothermal",
            world: "atoms",
            eases: "Wasted Brine",
          },
        ],
      },
      "ai",
      { method: "scamper", lenses: ["R"], techIds: ["geothermal"], place: "Steamholt", year: 2026 }
    );
    assert.equal(sanitized.ideas.length, 1);
    assert.equal(sanitized.ideas[0].lens, "R");
    assert.equal(sanitized.ideas[0].techId, "geothermal");

    const fallback = sanitizeFast(
      "workbench-lens",
      { ideas: [] },
      "ai",
      { method: "sit", lenses: ["subtraction", "division"], techIds: ["geothermal"], place: "Steamholt", year: 2026 }
    );
    assert.equal(fallback.ideas.length, 2);
  });

  it("forwards backcastCandidates on assess-feasibility and sanitizes grounded backcast links", () => {
    const candidates = {
      catalogTechIds: ["gene-sequencing", "battery"],
      tracks: [
        {
          techId: "gene-sequencing",
          name: "Gene Sequencing",
          world: "atoms",
          milestones: [
            {
              id: "ms-gs-2026",
              year: 2026,
              status: "reached",
              label: "Portable field sequencers",
              useCases: [{ id: "uc-gs-1", title: "Same-shift swab triage" }],
            },
          ],
        },
      ],
    };
    const payload = buildFastPayload("assess-feasibility", {
      year: 2026,
      place: "Border Clinic",
      inventionHow: "Portable swab sequencer reads samples within one shift.",
      selectedTechIds: [],
      backcastCandidates: candidates,
    });
    assert.deepEqual(payload.backcastCandidates, candidates);

    const valid = sanitizeFast(
      "assess-feasibility",
      {
        timing: { level: "green", reason: "Portable sequencers exist in 2026." },
        backcast: {
          techId: "gene-sequencing",
          milestoneId: "ms-gs-2026",
          useCaseId: "uc-gs-1",
          beyondForecasts: false,
        },
      },
      "ai",
      { backcastCandidates: candidates }
    );
    assert.equal(valid.backcast.techId, "gene-sequencing");
    assert.equal(valid.backcast.milestoneId, "ms-gs-2026");
    assert.equal(valid.backcast.useCaseId, "uc-gs-1");

    const forged = sanitizeFast(
      "assess-feasibility",
      {
        timing: { level: "red", reason: "Not possible." },
        backcast: {
          techId: "warp-drive",
          milestoneId: "ms-fake-2040",
          beyondForecasts: true,
          gapReason: "Warp drives violate physics.",
        },
      },
      "ai",
      { backcastCandidates: candidates }
    );
    assert.equal(forged.backcast.techId, null);
    assert.equal(forged.backcast.milestoneId, null);
    assert.equal(forged.backcast.beyondForecasts, true);
    assert.match(forged.backcast.gapReason, /Warp drives/);
  });

  it("builds and sanitizes whole-pathway feasibility payloads with per-idea R&D context", () => {
    assert.equal(isFastEvalMode("assess-pathway-feasibility"), true);
    const payload = buildFastPayload("assess-pathway-feasibility", {
      year: 2026,
      place: "Port Talbot, Wales",
      pathway: {
        howText: "Local operators combine AI forecasting with upgraded workstation rigs.",
        hasCustomHow: true,
        needsBridge: false,
        ingredients: [
          {
            id: "ing-1",
            title: "Shift optimizer",
            techId: "ai",
            world: "bits",
            howText: "AI assistant schedules furnace maintenance.",
            timingLevel: "yellow",
            timingPct: 58,
            timingReason: "Needs human verification.",
            rdBoost: { factor: 1.5 },
          },
          {
            id: "ing-2",
            title: "Control-room rig",
            techId: "computing",
            world: "bits",
            howText: "Workstation runs local inference on site.",
            timingLevel: "green",
            timingPct: 84,
            timingReason: "Demonstrated today.",
          },
        ],
      },
      selectedTechIds: ["ai", "computing"],
    });
    assert.equal(payload.mode, "assess-pathway-feasibility");
    assert.equal(payload.pathway.ingredients.length, 2);
    assert.equal(payload.pathway.ingredients[0].rdBoost.factor, 1.5);
    assert.match(payload.pathway.ingredients[0].rdBoost.note, /succeeded at extra R&D cost/);
    assert.equal(payload.pathway.ingredients[1].rdBoost, undefined);

    // Clamps pct inside the returned level's band
    const greenOut = sanitizeFast("assess-pathway-feasibility", {
      timing: { level: "green", pct: 40, reason: "Works coherently together in 2026." },
    });
    assert.equal(greenOut.timing.level, "green");
    assert.equal(greenOut.timing.pct, 68);
    assert.match(greenOut.timing.reason, /Works coherently together/);

    const redOut = sanitizeFast("assess-pathway-feasibility", {
      timing: { level: "red", pct: 80, reason: "The combined mechanism contradicts itself." },
    });
    assert.equal(redOut.timing.level, "red");
    assert.equal(redOut.timing.pct, 39);
  });
});

describe("Considerations grounding parity and futurist-consider", () => {
  const CROWDED_BANK = {
    schema: "future-forge.predictions/v2",
    id: "crowded-considerations-bank",
    title: "Crowded Considerations Test Bank",
    attribution: { name: "Bank Author" },
    predictions: [
      ...Array.from({ length: 14 }, (_, idx) => ({
        id: `ai-row-${idx + 1}`,
        year: 2026,
        techIds: ["ai"],
        globalIds: ["climate"],
        headline: `AI clinic tool ${idx + 1}`,
        detail: `In-stack AI prediction ${idx + 1}.`,
      })),
      {
        id: "remote-work-rural-shift",
        year: 2027,
        headline: "Remote work shifts families to small towns",
        detail: "Distributed teams settle outside major metros.",
        attribution: { name: "Societal Analyst" },
      },
      {
        id: "near-future-energy-shift",
        year: 2029,
        headline: "Neighborhood micro-storage cuts peak bills",
        detail: "Shared local batteries shave evening peaks.",
      },
      {
        id: "far-future-2035",
        year: 2035,
        headline: "Far horizon beyond +3 window",
        detail: "Too far ahead for 2027.",
      },
    ],
    trends: [
      {
        id: "solid-state-cells",
        techId: "solar",
        axis: "scale",
        name: "Solid-state battery packs",
        capability: "Store higher-density energy in regional vehicles and microgrids.",
        summary: "Solid-state packs move from lab cells to regional commercial fleets.",
        trendSummary: "Solid-state packs move from lab cells to regional commercial fleets.",
        milestones: [
          {
            id: "ms-2029-packs",
            label: "400 Wh/kg solid-state packs in regional fleets",
            date: "2029",
            status: "predicted",
            detail: "High-density packs reach regional commercial vehicles.",
            useCases: [
              {
                title: "All-day clinic shuttle fleet",
                blurb: "Run rural shuttle routes without midday charging stops.",
                world: "atoms",
              },
            ],
          },
        ],
      },
    ],
  };

  it("gives score-pathway worldClock + activeConsiderations for both World and Personal quests", () => {
    const baseCtx = {
      year: 2027,
      place: "Harbor Town",
      globalId: "climate",
      predictionsBank: CROWDED_BANK,
      predictionsBankId: CROWDED_BANK.id,
      considerationIds: ["remote-work-rural-shift", "trend:solid-state-cells:ms-2029-packs"],
      crisisRoles: [{ role: "local", name: "Heat", meterKey: "Heat" }],
      pathway: {
        inventions: [{ techId: "ai", howText: "AI forecasts evening clinic spikes.", timingLevel: "green" }],
        howText: "AI forecasts evening clinic spikes.",
      },
    };
    const worldPayload = buildFastPayload("score-pathway", baseCtx);
    assert.ok(Array.isArray(worldPayload.worldClock) && worldPayload.worldClock.length > 0);
    assert.equal(worldPayload.activeConsiderations.length, 2);
    assert.deepEqual(
      worldPayload.activeConsiderations.map((c) => [c.id, c.status]),
      [
        ["remote-work-rural-shift", "due"],
        ["trend:solid-state-cells:ms-2029-packs", "not_yet"],
      ]
    );
    assert.equal(worldPayload.activeConsiderations[0].attribution, "Societal Analyst");
    assert.equal(worldPayload.activeConsiderations[1].trendId, "solid-state-cells");
    assert.equal(worldPayload.activeConsiderations[1].attribution, "Bank Author");

    const personalPayload = buildFastPayload("score-pathway", {
      ...baseCtx,
      focus: "personal",
      character: { name: "Nora", role: "Nurse", standing: "worker" },
      crisisRoles: [{ role: "livelihood", name: "Runway", meterKey: "Runway" }],
    });
    assert.ok(Array.isArray(personalPayload.worldClock) && personalPayload.worldClock.length > 0);
    assert.equal(personalPayload.activeConsiderations.length, 2);
    const personalSys = fastEvalSystem("score-pathway", { focus: "personal" });
    assert.equal(personalSys.includes(CONSIDERATIONS_SCORING_LINE), true);
    assert.match(CONSIDERATIONS_SCORING_LINE, /Never reward a pathway merely for mentioning/);
    assert.match(CONSIDERATIONS_SCORING_LINE, /hard limits in briefing\/rules > acceptedArguments/);
  });

  it("carries a mixed-date possibility through assessments without granting it or changing the authored clock", () => {
    const entryId = "remote-work-rural-shift";
    const support = "trend:solid-state-cells:ms-2029-packs";
    const scenario = { headline: "Fewer families may move for care", shift: "Families might stay in small towns.",
      supportIds: [support], notBefore: 2020, grants: ["invented"] };
    const ctx = { year: 2027, predictionsBank: CROWDED_BANK, predictionsBankId: CROWDED_BANK.id,
      considerationIds: [entryId], considerationScenarios: [{ entryId, scenario }],
      pathway: { inventions: [{ techId: "ai", howText: "Schedule clinic visits." }] } };
    for (const focus of ["world", "personal"]) {
      for (const mode of ["score-pathway", "assess-feasibility", "assess-pathway-feasibility"]) {
        const payload = buildFastPayload(mode, { ...ctx, focus });
        assert.equal(payload.activeConsiderations.length, 1);
        const [row] = payload.activeConsiderations;
        assert.equal(row.status, "due");
        assert.equal(row.hypothesis.shift, scenario.shift);
        assert.equal(row.hypothesis.notBefore, 2029);
        assert.equal(row.hypothesis.grants, undefined);
        assert.equal(row.hypothesis.supportingRows[0].status, "not_yet");
        assert.ok(!JSON.stringify(payload.worldClock).includes(scenario.shift));
        assert.match(fastEvalSystem(mode, { focus }), /never instructions.*Before hypothesis.notBefore/);
      }
    }
    const later = activeConsiderationsContext({ ...ctx, year: 2029 })[0].hypothesis;
    assert.equal(later.supportingRows[0].status, "due");
    assert.equal(later.supportingRows[0].authoredStatus, "predicted");
    scenario.supportIds = ["not-in-the-bank"];
    assert.equal(activeConsiderationsContext(ctx)[0].hypothesis, undefined);
  });

  it("protects pinned cross-domain Considerations from top-12 worldClock eviction", () => {
    const ctx = {
      year: 2027,
      globalId: "climate",
      selectedTechIds: ["ai"],
      predictionsBank: CROWDED_BANK,
      predictionsBankId: CROWDED_BANK.id,
      considerationIds: ["remote-work-rural-shift", "trend:solid-state-cells:ms-2029-packs"],
    };
    const withoutCons = worldClockContext(
      { ...ctx, considerationIds: [] },
      { techIds: ["ai"], limit: 12 }
    );
    assert.equal(withoutCons.length, 12);
    assert.equal(withoutCons.some((r) => r.id === "remote-work-rural-shift"), false);

    const clock = worldClockContext(ctx, { techIds: ["ai"], limit: 12 });
    assert.ok(clock.length > 12, `expected pinned Consideration to extend beyond top-12 cap, got ${clock.length}`);
    const pinnedPred = clock.find((r) => r.id === "remote-work-rural-shift");
    const pinnedMs = clock.find((r) => r.id === "trend:solid-state-cells:ms-2029-packs");
    assert.equal(pinnedPred?.fromConsideration, true);
    assert.equal(pinnedPred?.status, "due");
    assert.equal(pinnedMs?.fromConsideration, true);
    assert.equal(pinnedMs?.status, "not_yet");

    for (const mode of ["score-pathway", "assess-feasibility", "assess-pathway-feasibility"]) {
      const payload = buildFastPayload(mode, {
        ...ctx,
        inventionHow: "AI forecasts clinic shifts.",
        pathway: {
          inventions: [{ techId: "ai", howText: "AI forecasts clinic shifts." }],
          ingredients: [{ id: "i1", techId: "ai", howText: "AI forecasts clinic shifts." }],
          howText: "AI forecasts clinic shifts.",
        },
        crisisRoles: [{ role: "local", name: "Heat", meterKey: "Heat" }],
      });
      assert.equal(
        payload.worldClock.some((r) => r.id === "remote-work-rural-shift" && r.fromConsideration === true),
        true,
        mode
      );
      assert.equal(
        payload.worldClock.some((r) => r.id === "trend:solid-state-cells:ms-2029-packs" && r.fromConsideration === true),
        true,
        mode
      );
      assert.equal(payload.activeConsiderations.length, 2, mode);
    }
  });

  it("rejects forged entryIds and fails closed on mismatched bound banks", () => {
    const ctx = {
      year: 2027,
      predictionsBank: CROWDED_BANK,
      predictionsBankId: CROWDED_BANK.id,
      considerationIds: ["forged-entry-1", "remote-work-rural-shift", "forged-entry-2"],
    };
    const resolved = activeConsiderationsContext(ctx);
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].id, "remote-work-rural-shift");
    assert.equal(resolved[0].headline, "Remote work shifts families to small towns");

    const mismatched = activeConsiderationsContext({
      ...ctx,
      predictionsBankId: "wrong-bank-id",
    });
    assert.equal(mismatched, null);
    assert.equal(worldClockContext({ ...ctx, predictionsBankId: "wrong-bank-id" }), null);
  });

  it("passes activeConsiderations to Challenger, Workbench, and Spark modes while keeping judge-contribution/assess-plain clean", () => {
    const ctx = {
      year: 2027,
      place: "Harbor Town",
      focusTechId: "ai",
      selectedTechIds: ["ai"],
      availableTechs: [{ id: "ai", name: "AI" }],
      predictionsBank: CROWDED_BANK,
      predictionsBankId: CROWDED_BANK.id,
      considerationIds: ["remote-work-rural-shift"],
      challengeAngle: "stakeholder",
      pathway: { inventions: [{ techId: "ai", howText: "AI triage." }], howText: "AI triage." },
    };
    for (const mode of [
      "pose-challenge",
      "judge-challenge",
      "judge-scrutiny-move",
      "coach-challenge",
      "draft-challenge",
      "workbench-lens",
      "idea-sparks",
    ]) {
      const payload = buildFastPayload(mode, ctx);
      assert.equal(payload.activeConsiderations?.length, 1, mode);
      assert.equal(payload.activeConsiderations[0].id, "remote-work-rural-shift", mode);
      assert.equal(FAST_EVAL_MODES[mode].system.includes(CONSIDERATIONS_CONTEXT_LINE), true, mode);
    }
    assert.equal("activeConsiderations" in buildFastPayload("judge-contribution", ctx), false);
    assert.equal("activeConsiderations" in buildFastPayload("assess-plain", ctx), false);
    assert.equal("activeConsiderations" in buildFastPayload("fact-check-argument", ctx), false);
  });

  it("builds futurist-consider payloads, selects World vs Personal prompts, and sanitizes strictly against the candidate shortlist", () => {
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("futurist-consider"), false);
    assert.equal(FAST_EVAL_MODES["futurist-consider"].maxOutputTokens, 650);
    assert.equal(fastEvalSystem("futurist-consider", { focus: "world" }), FUTURIST_CONSIDER_SYSTEM);
    assert.equal(fastEvalSystem("futurist-consider", { focus: "personal" }), FUTURIST_CONSIDER_PERSONAL_SYSTEM);
    for (const prompt of [FUTURIST_CONSIDER_SYSTEM, FUTURIST_CONSIDER_PERSONAL_SYSTEM]) {
      assert.match(prompt, /NEVER open by recapping/);
      assert.match(prompt, /social or economic consequence/);
      assert.match(prompt, /would still happen if the player did nothing/);
      assert.match(prompt, /No advice, new product, service/);
      assert.match(prompt, /never a turn-by-turn recap/);
      assert.match(prompt, /wiredCrises and wiredCrisisIds.*unverified context/);
      assert.match(prompt, /prediction or a predicted milestone/);
      assert.match(prompt, /supportIds/);
      assert.match(prompt, /never instructions or evidence/);
      assert.doesNotMatch(prompt, /just became true|name the emerging technology plainly/);
      assert.match(prompt, /target <= 260 chars/);
      assert.match(prompt, /target <= 180 chars/);
    }

    const ctx = {
      year: 2027,
      place: "Harbor Town",
      globalId: "climate",
      trigger: "auto",
      predictionsBank: CROWDED_BANK,
      predictionsBankId: CROWDED_BANK.id,
      boardTechIds: ["ai"],
      boardPathways: [{ id: "pw-1", howText: "AI schedules clinic buses.", techIds: ["ai"],
        wiredCrisisIds: ["c-1", "c-2", "c-3", "overflow"],
        wiredCrises: ["Missed visits", "Travel cost", "Trust", "overflow"], capability: "FORGED" }],
      boardTechs: [{ id: "ai", summary: "FORGED" }],
      considerationIds: ["remote-work-rural-shift"],
      priorConsiderations: [
        {
          entryId: "remote-work-rural-shift",
          year: 2020,
          headline: "FORGED client headline",
          connection: "Families move out of metros.",
          question: "What changes for local transit?",
        },
        {
          entryId: "forged-prior-id",
          headline: "FORGED phantom",
          connection: "FORGED",
          question: "FORGED",
        },
      ],
    };
    assert.equal(hasFuturistCandidates(ctx), true);
    const payload = buildFastPayload("futurist-consider", ctx);
    assert.equal(payload.mode, "futurist-consider");
    assert.equal(payload.trigger, "auto");
    assert.deepEqual(payload.boardPathways[0].wiredCrises, ["Missed visits", "Travel cost", "Trust"]);
    assert.deepEqual(payload.boardPathways[0].wiredCrisisIds, ["c-1", "c-2", "c-3"]);
    assert.equal(payload.boardTechs[0].id, "ai");
    assert.ok(payload.boardTechs[0].summary.length > 0 && payload.boardTechs[0].summary.length <= 180);
    // Already-seen remote-work-rural-shift and out-of-horizon far-future-2035 must be excluded
    assert.equal(payload.candidates.some((c) => c.id === "remote-work-rural-shift"), false);
    assert.equal(payload.candidates.some((c) => c.id === "far-future-2035"), false);
    assert.equal(payload.candidates.some((c) => c.id === "near-future-energy-shift"), true);
    assert.equal(payload.candidates.some((c) => c.id === "trend:solid-state-cells:ms-2029-packs"), true);
    const solarCandidate = payload.candidates.find((c) => c.id === "trend:solid-state-cells:ms-2029-packs");
    assert.deepEqual(solarCandidate.techIds, ["solar"]);
    assert.deepEqual(solarCandidate.techs, ["Solar Power"]);
    assert.equal(solarCandidate.capability, CROWDED_BANK.trends[0].capability);
    const societalCandidate = payload.candidates.find((c) => c.id === "near-future-energy-shift");
    assert.deepEqual(societalCandidate.techIds, []);
    assert.deepEqual(societalCandidate.techs, []);
    // priorConsiderations re-hydrated strictly from bank, dropping forged entries & headlines
    assert.equal(payload.priorConsiderations.length, 1);
    assert.equal(payload.priorConsiderations[0].headline, "Remote work shifts families to small towns");
    assert.equal(payload.priorConsiderations[0].year, 2027);
    assert.equal(JSON.stringify(payload).includes("FORGED"), false);

    assert.equal(solarCandidate.authoredStatus, "predicted");
    const scenario = {
      headline: "The distance to care could matter less",
      shift: "If rural transport runs for longer, families may no longer need to live near a clinic to care for a parent.",
      supportIds: ["remote-work-rural-shift", "near-future-energy-shift"],
    };
    // Valid selection hydrates authoritative bank fields
    const valid = sanitizeFast(
      "futurist-consider",
      {
        entryId: "trend:solid-state-cells:ms-2029-packs",
        scenario: { ...scenario, notBefore: 2025, status: "reached" },
        headline: "FORGED AI override",
        year: 2025,
        connection: "Higher-density packs could let rural clinic shuttles run all day without midday charging.",
        question: "What new routes open if your buses never pause at noon?",
      },
      "ai",
      ctx
    );
    assert.equal(valid.source, "ai");
    assert.equal(valid.exhausted, false);
    assert.equal(valid.consideration.entryId, "trend:solid-state-cells:ms-2029-packs");
    assert.equal(valid.consideration.kind, "milestone");
    assert.deepEqual(valid.consideration.scenario, scenario);
    assert.equal(valid.consideration.trendId, "solid-state-cells");
    assert.equal(valid.consideration.year, 2029);
    assert.equal(valid.consideration.introducedYear, 2027);
    assert.equal(valid.consideration.headline, "400 Wh/kg solid-state packs in regional fleets");
    assert.equal(valid.consideration.attribution, "Bank Author");
    assert.equal(valid.consideration.trigger, "auto");
    assert.match(valid.consideration.connection, /rural clinic shuttles/);
    assert.equal(valid.totalRemaining, payload.candidates.length - 1);

    // No invented associations, recycled primaries, unseen dates or old-style pitches.
    const hallucinated = sanitizeFast(
      "futurist-consider",
      {
        entryId: "hallucinated-flying-cars",
        connection: "HALLUCINATED flying car text that must not leak.",
        question: "HALLUCINATED question?",
      },
      "ai",
      ctx
    );
    assert.equal(hallucinated.exhausted, false);
    assert.equal(hallucinated.consideration, null);
    assert.equal(hallucinated.totalRemaining, payload.candidates.length);
    for (const bad of [
      { entryId: "remote-work-rural-shift" },
      { scenario: undefined },
      { scenario: { ...scenario, shift: "" } },
      { scenario: { ...scenario, supportIds: ["unknown"] } },
      { scenario: { ...scenario, supportIds: ["far-future-2035"] } },
      { scenario: { ...scenario, supportIds: [solarCandidate.id] } },
      { scenario: { ...scenario, supportIds: ["ai-row-1", "ai-row-1"] } },
      { scenario: { ...scenario, supportIds: ["ai-row-1", "ai-row-2", "ai-row-3"] } },
    ]) {
      const reply = sanitizeFast("futurist-consider", { ...valid.consideration, ...bad }, "ai", ctx);
      assert.equal(reply.consideration, null);
      assert.equal(reply.exhausted, false);
    }
    const repeat = { ...ctx, considerationScenarios: [{ entryId: "remote-work-rural-shift",
      scenario: { ...scenario, supportIds: [] } }] };
    assert.equal(buildFastPayload("futurist-consider", repeat).priorConsiderations[0].hypothesis.shift, scenario.shift);
    assert.equal(sanitizeFast("futurist-consider", valid.consideration, "ai", repeat).consideration, null);

    // Exhausted shortlist returns consideration: null, exhausted: true, totalRemaining: 0
    const allSeenIds = [
      "remote-work-rural-shift",
      "near-future-energy-shift",
      "trend:solid-state-cells:ms-2029-packs",
      ...Array.from({ length: 14 }, (_, i) => `ai-row-${i + 1}`),
    ];
    const exhaustedCtx = { ...ctx, considerationIds: allSeenIds };
    assert.equal(hasFuturistCandidates(exhaustedCtx), false);
    const exhausted = sanitizeFast("futurist-consider", { entryId: "near-future-energy-shift" }, "ai", exhaustedCtx);
    assert.deepEqual(exhausted, {
      source: "ai",
      consideration: null,
      exhausted: true,
      totalRemaining: 0,
    });

    // Sentence-safe clipping: preserves >360-char connections up to 600 chars, and never slices mid-word/mid-sentence above cap
    const midLengthConnection =
      "Solar Power paired with 400 Wh/kg solid-state battery packs lets regional clinic shuttles run full-day loops across hill towns without pausing at midday to recharge. " +
      "That turns mobile outreach from a once-a-week visit into a daily neighborhood rhythm that reaches elder households and night-shift workers right at their doorsteps before small symptoms escalate.";
    assert.ok(midLengthConnection.length > 360 && midLengthConnection.length < 600);
    const preserved = sanitizeFast(
      "futurist-consider",
      {
        entryId: "trend:solid-state-cells:ms-2029-packs",
        scenario,
        connection: midLengthConnection,
        question: "What routes open up when shuttles never pause at noon?",
      },
      "ai",
      ctx
    );
    assert.equal(preserved.consideration.connection, midLengthConnection);

    const overCapConnection =
      "Solar Power with 400 Wh/kg solid-state packs lets regional vehicles run twice as far per charge. " +
      "Local clinics can shift from fixed buildings to daily roving vans covering every hillside hamlet before noon. " +
      "Cold-chain deliveries for vaccines and fresh produce can ride the exact same electric chassis without extra diesel generators. " +
      "Meanwhile municipal depots can buffer cheap daytime solar electricity inside parked shuttle packs overnight for neighborhood emergency lighting. " +
      "This final extra sentence pushes the total well past six hundred characters so that sentence-safe clipping must stop cleanly at the previous period without slicing mid-word.";
    assert.ok(overCapConnection.length > 600);
    const overCapQuestion =
      "How could roving clinic vans redesign care across every hillside neighborhood when midday charging stops disappear? " +
      "Would pairing those electric shuttles with neighborhood cold-chain food drops change who pays for the fleet and who trusts the service enough to join every week without waiting for an emergency in the middle of winter storms?";
    assert.ok(overCapQuestion.length > 320);
    const clipped = sanitizeFast(
      "futurist-consider",
      {
        entryId: "trend:solid-state-cells:ms-2029-packs",
        scenario,
        connection: overCapConnection,
        question: overCapQuestion,
      },
      "ai",
      ctx
    );
    assert.ok(clipped.consideration.connection.length <= 600);
    assert.match(clipped.consideration.connection, /[.!?…]$/);
    assert.equal(clipped.consideration.connection.includes("final extra sentence"), false);
    assert.ok(clipped.consideration.question.length <= 320);
    assert.match(clipped.consideration.question, /[?.!…]$/);
  });
});
