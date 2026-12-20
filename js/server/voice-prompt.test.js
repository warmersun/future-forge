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
  PROMPT_SECTIONS,
  KEYTERM_MAX,
  KEYTERM_LEN,
  buildVoiceInstructions,
  buildVoiceKeyterms,
  buildSessionUpdate,
  instructionSectionHeadings,
  SNAPSHOT_TECH_MAX,
  inventStateSnapshot,
  listVoiceConcerns,
  voiceToolSchemas,
  worldClockVoiceBlock,
  activeConsiderationsVoiceBlock,
} from "./voice-prompt.mjs";
import { setWorldForesightBank } from "../sim/world-foresight.js";

const techs = [
  { id: "synbio", name: "Synthetic Biology", domain: "lifeforce" },
  { id: "ai", name: "AI", domain: "automator" },
  { id: "iot", name: "IoT", domain: "portal" },
];

const pathwayCtx = {
  pathwayInvent: true,
  tutorMode: false,
  year: 2028,
  place: "Rotterdam",
  challenge: { title: "Hold the seawall", problem: "Storm surge eats the quay." },
  selectedTechIds: ["synbio"],
  availableTechs: techs,
  pressure: { Floods: 4, Trust: 2 },
  pathwayBoard: {
    pathways: [{ howText: "Living kelp baffles cut the wake.", inventionIds: ["t1"] }],
  },
};

const legacyCtx = {
  pathwayInvent: false,
  tutorMode: true,
  year: 2027,
  place: "Accra",
  challenge: { title: "Cool the clinic" },
  selectedTechIds: ["iot"],
  availableTechs: techs,
  inventionHow: "A shaded courtyard with a cheap heat pump.",
  inventionImpact: "Nurses stop losing vaccines to afternoon heat.",
  inventionName: "Shade pump",
  pressure: [{ label: "Heat", level: 3 }],
};

describe("buildVoiceInstructions", () => {
  it("uses the documented H2 order", () => {
    const text = buildVoiceInstructions(pathwayCtx);
    assert.deepEqual(instructionSectionHeadings(text), PROMPT_SECTIONS);
  });

  it("includes pathway facts and forbids draft_life", () => {
    const text = buildVoiceInstructions(pathwayCtx);
    assert.match(text, /Rotterdam/);
    assert.match(text, /2028/);
    assert.match(text, /Hold the seawall/);
    assert.match(text, /Living kelp baffles/);
    assert.match(text, /target mint/);
    assert.match(text, /target pathway/);
    assert.doesNotMatch(text, /draft_life/);
    assert.doesNotMatch(text, /daily life/i);
    assert.doesNotMatch(text, /essay/);
    assert.match(text, /four-lane board/i);
    assert.doesNotMatch(text, /Shade pump/);
  });

  it("names a judged convergence and stays quiet when the board has none", () => {
    const plain = buildVoiceInstructions(pathwayCtx);
    assert.doesNotMatch(plain, /Convergences already/);
    assert.doesNotMatch(plain, /daily life/i);
    assert.doesNotMatch(plain, /essay/);
    assert.deepEqual(inventStateSnapshot(pathwayCtx).convergences, []);

    const ctx = {
      ...pathwayCtx,
      pathwayBoard: {
        ...pathwayCtx.pathwayBoard,
        convergences: [
          {
            tileIds: ["a", "b"],
            techIds: ["materials", "quantum"],
            techNames: ["Materials science", "Quantum simulation"],
            title: "Materials science and quantum simulation",
            reason: "Better coatings pull demand back onto quantum queues.",
            factor: 1.25,
          },
        ],
      },
    };
    const text = buildVoiceInstructions(ctx);
    assert.match(text, /Convergences already on the board/);
    assert.match(text, /Materials science and Quantum simulation/);
    assert.match(text, /Materials science and quantum simulation/);
    assert.match(text, /quantum queues/);
    assert.match(text, /Do not claim a convergence that is not listed/);
    assert.doesNotMatch(text, /daily life/i);
    assert.doesNotMatch(text, /essay/);
    const snap = inventStateSnapshot(ctx);
    assert.equal(snap.convergences.length, 1);
    assert.deepEqual(snap.convergences[0].techNames, [
      "Materials science",
      "Quantum simulation",
    ]);
    assert.equal(snap.convergences[0].title, "Materials science and quantum simulation");
    assert.match(snap.convergences[0].reason, /quantum queues/);
    assert.equal(snap.convergences[0].factor, 1.25);
  });

  it("names placed challenger concern tiles and stays quiet about ones not on the board", () => {
    const plain = buildVoiceInstructions(pathwayCtx);
    assert.match(plain, /No roadblocks have been raised yet/);
    assert.doesNotMatch(plain, /Moloch/);
    assert.deepEqual(inventStateSnapshot(pathwayCtx).concerns, []);
    assert.deepEqual(listVoiceConcerns(pathwayCtx), []);

    const ctx = {
      ...pathwayCtx,
      pathwayBoard: {
        ...pathwayCtx.pathwayBoard,
        givens: [
          {
            id: "crisis-local",
            kind: "crisis",
            name: "Floods",
            role: "local",
            lamp: "red",
            q: 0,
            r: 0,
          },
          {
            id: "concern-moloch",
            kind: "concern",
            name: "Moloch",
            angle: "moloch",
            lamp: "red",
            q: 0,
            r: 4,
            challengeSpeech: "Freeriders eat the pilot.",
            challengeQuestion: "Who defects?",
            playerAnswer: "A bonded escrow pays only after proof.",
          },
          {
            id: "concern-nature",
            kind: "concern",
            angle: "nature",
            lamp: "yellow",
            q: null,
            r: null,
            challengeSpeech: "Not placed yet.",
          },
        ],
      },
    };
    const text = buildVoiceInstructions(ctx);
    assert.match(text, /Challenger concern tiles on the board/);
    assert.match(text, /Moloch, light red/);
    assert.match(text, /Freeriders eat the pilot/);
    assert.match(text, /Question: Who defects\?/);
    assert.match(text, /Written answer: A bonded escrow pays only after proof/);
    assert.match(text, /Do not claim a challenger that is not listed/);
    assert.doesNotMatch(text, /Not placed yet/);
    assert.doesNotMatch(text, /Mother Nature/);
    assert.doesNotMatch(text, /Floods, light/);
    const snap = inventStateSnapshot(ctx);
    assert.equal(snap.concerns.length, 1);
    assert.equal(snap.concerns[0].id, "concern-moloch");
    assert.equal(snap.concerns[0].angle, "moloch");
    assert.equal(snap.concerns[0].lamp, "red");
    assert.match(snap.concerns[0].speech, /Freeriders/);
    assert.equal(snap.concerns[0].question, "Who defects?");
    assert.match(snap.concerns[0].answer, /escrow/);

    const pending = buildVoiceInstructions({ ...ctx, metricsPending: true });
    assert.match(pending, /Moloch/);
    assert.match(pending, /Who defects\?/);
    assert.doesNotMatch(pending, /light red/);
    assert.match(pending, /Do not quote concern light colors/);
    assert.equal(inventStateSnapshot({ ...ctx, metricsPending: true }).concerns[0].lamp, null);
  });

  it("omits crisis-meter levels while metrics are being re-checked", () => {
    const text = buildVoiceInstructions({ ...pathwayCtx, metricsPending: true });
    assert.match(text, /being re-checked/);
    assert.doesNotMatch(text, /Floods 4/);
    assert.doesNotMatch(text, /Trust 2/);
    const settled = buildVoiceInstructions(pathwayCtx);
    assert.match(settled, /Floods 4/);
  });

  it("bakes legacy how/life and tutor end_tutoring", () => {
    const text = buildVoiceInstructions(legacyCtx);
    assert.match(text, /Accra/);
    assert.match(text, /shaded courtyard/);
    assert.match(text, /Nurses stop losing/);
    assert.match(text, /end_tutoring/);
    assert.match(text, /tutor/i);
    assert.doesNotMatch(text, /Do not call `draft_life`/);
  });

  it("lists lesson media ids and keeps speech free of URLs", () => {
    const text = buildVoiceInstructions({
      ...legacyCtx,
      aiTutorContext:
        "SEQUENCE: offer [Page 07](https://warmersun.com/lessons/p07.html).\nILLUSTRATIONS:\n- ![Software that can pay](https://warmersun.com/lessons/i07.png)",
    });
    assert.match(text, /show_lesson_media/);
    assert.match(text, /img1/);
    assert.match(text, /link1/);
    assert.match(text, /Software that can pay/);
    assert.match(text, /Spoken word only/);
    assert.doesNotMatch(text, /https?:\/\//);
  });
});

describe("buildVoiceKeyterms", () => {
  it("includes place, crises, challengers, and tech names with caps", () => {
    const terms = buildVoiceKeyterms({
      ...pathwayCtx,
      pathwayBoard: {
        ...pathwayCtx.pathwayBoard,
        givens: [
          {
            id: "concern-moloch",
            kind: "concern",
            name: "Moloch",
            angle: "moloch",
            q: 1,
            r: 0,
          },
        ],
      },
    });
    assert.ok(terms.includes("Rotterdam"));
    assert.ok(terms.includes("Floods"));
    assert.ok(terms.includes("Moloch"));
    assert.ok(terms.includes("Synthetic Biology"));
    assert.ok(terms.includes("synbio"));
    assert.ok(terms.length <= KEYTERM_MAX);
    assert.ok(terms.every((t) => t.length <= KEYTERM_LEN));
  });

  it("dedupes and caps at KEYTERM_MAX", () => {
    const many = Array.from({ length: 80 }, (_, i) => ({
      id: `t${i}`,
      name: `Tech Name Number ${i} extra words here`,
    }));
    const terms = buildVoiceKeyterms({
      place: "X",
      availableTechs: many,
      selectedTechIds: many.map((t) => t.id),
    });
    assert.ok(terms.length <= KEYTERM_MAX);
    const lower = terms.map((t) => t.toLowerCase());
    assert.equal(new Set(lower).size, lower.length);
  });
});

describe("inventStateSnapshot / session.update", () => {
  it("omits essay how in the Workshop and lists available techs", () => {
    const snap = inventStateSnapshot({
      ...pathwayCtx,
      inventionHow: "should not appear",
    });
    assert.equal(snap.pathwayInvent, true);
    assert.equal(snap.how, "");
    assert.equal(snap.pathways[0].howText.includes("kelp"), true);
    assert.equal(snap.availableTechs.length, 3);
    assert.equal(snap.metricsPending, false);
    assert.equal(snap.pressure.some((p) => p.label === "Floods" && p.level === 4), true);
  });

  it("omits meter levels from the snapshot while metricsPending", () => {
    const snap = inventStateSnapshot({ ...pathwayCtx, metricsPending: true });
    assert.equal(snap.metricsPending, true);
    assert.deepEqual(snap.pressure, []);
  });

  it("caps a huge availableTechs list", () => {
    const many = Array.from({ length: SNAPSHOT_TECH_MAX + 40 }, (_, i) => ({
      id: `t${i}`,
      name: `Tech ${i}`,
    }));
    const snap = inventStateSnapshot({ ...pathwayCtx, availableTechs: many });
    assert.equal(snap.availableTechs.length, SNAPSHOT_TECH_MAX);
  });

  it("includes a spotlight note when the quest has one", () => {
    const text = buildVoiceInstructions({
      ...pathwayCtx,
      spotlightTechId: "synbio",
      guidance: "Pilot the kelp baffles first.",
    });
    assert.match(text, /Spotlight emTech id: synbio/);
    assert.match(text, /Pilot the kelp baffles first/);
  });

  it("speaks the world clock and adds it to the snapshot once a bank is loaded", () => {
    assert.equal(worldClockVoiceBlock(pathwayCtx), "");
    assert.deepEqual(inventStateSnapshot(pathwayCtx).worldClock, []);
    setWorldForesightBank({
      schema: "future-forge.predictions/v2",
      id: "voice-test",
      title: "Voice test",
      predictions: [
        {
          id: "kelp-farms",
          year: 2027,
          techIds: ["synbio"],
          headline: "Engineered kelp farms in trials",
          detail: "Trials run in the North Sea.",

        },
        {
          id: "robot-surgeons",
          year: 2029,
          techIds: ["robots"],
          headline: "Robots out-operate surgeons",
          detail: "Prediction: …",

          attribution: { name: "Elon Musk" },
        },
      ],
    });
    const text = buildVoiceInstructions(pathwayCtx);
    assert.match(text, /Due in this Quest: Engineered kelp farms in trials\./);
    assert.match(text, /Still ahead, forecasts only: Robots out-operate surgeons \(Elon Musk\) in 2029\./);
    assert.equal(text.includes("http"), false);
    const snap = inventStateSnapshot(pathwayCtx);
    assert.deepEqual(
      snap.worldClock.map((r) => [r.id, r.status]),
      [
        ["kelp-farms", "due"],
        ["robot-surgeons", "not_yet"],
      ]
    );
    assert.equal(activeConsiderationsVoiceBlock(pathwayCtx), "");
    assert.deepEqual(snap.activeConsiderations, []);

    const ctxWithCons = {
      ...pathwayCtx,
      considerationIds: ["robot-surgeons", "forged-consideration"],
      considerationScenarios: [{ entryId: "robot-surgeons", scenario: {
        headline: "Surgery closer to home", shift: "Patients may travel less.", supportIds: [] } }],
    };
    const consBlock = activeConsiderationsVoiceBlock(ctxWithCons);
    assert.match(consBlock, /Active Considerations already brought into focus/);
    assert.match(consBlock, /Robots out-operate surgeons \(forecast for 2029, Elon Musk\)/);
    assert.match(consBlock, /prepare for forecasts, never as if those conditions were already true/);
    assert.match(activeConsiderationsVoiceBlock({ ...ctxWithCons, year: 2029 }),
      /Robots out-operate surgeons \(due in 2029, Elon Musk\)/);
    assert.equal(consBlock.includes("forged"), false);
    assert.match(consBlock, /unverified scenarios.*Patients may travel less/);
    const instructionsWithCons = buildVoiceInstructions(ctxWithCons);
    assert.equal(instructionsWithCons.includes("Robots out-operate surgeons (forecast for 2029, Elon Musk)"), true);
    const snapWithCons = inventStateSnapshot(ctxWithCons);
    assert.equal(snapWithCons.activeConsiderations.length, 1);
    assert.equal(snapWithCons.activeConsiderations[0].id, "robot-surgeons");
    assert.equal(
      snapWithCons.worldClock.some((r) => r.id === "robot-surgeons" && r.fromConsideration === true),
      true
    );
  });

  it("session.update pins voice, VAD, tools, and transcribe", () => {
    const msg = buildSessionUpdate(pathwayCtx, { voice: "eve" });
    assert.equal(msg.type, "session.update");
    assert.equal(msg.session.voice, "eve");
    assert.equal(buildSessionUpdate(pathwayCtx, { voice: "ARA" }).session.voice, "ara");
    assert.equal(buildSessionUpdate(pathwayCtx, { voice: "nope" }).session.voice, "eve");
    assert.equal(msg.session.reasoning.effort, "none");
    assert.equal(msg.session.turn_detection.type, "server_vad");
    assert.equal(msg.session.resumption, undefined);
    assert.equal(msg.session.audio.input.transcription.model, "grok-transcribe");
    const names = msg.session.tools.map((t) => t.name);
    assert.deepEqual(names, [
      "get_invent_state",
      "suggest_techs",
      "draft_how",
      "show_lesson_media",
      "end_tutoring",
    ]);
    assert.equal(voiceToolSchemas(pathwayCtx).length, 5);
    assert.equal(
      voiceToolSchemas(legacyCtx).some((tool) => tool.name === "draft_life"),
      true
    );
    assert.equal(msg.session.tools.some((tool) => tool.name === "draft_life"), false);
  });

  it("embeds live 4-lane session state, recent activity, and full workshop tools in voice session.update", async () => {
    const { WORKSHOP_TOOL_VERSION, WORKSHOP_TOOL_SCHEMAS } = await import("../workshop-tools.js");
    const { voiceContextFingerprint } = await import("../voice-context.js");
    const makeWorkshop = (boardFlow, activity) => ({
      version: WORKSHOP_TOOL_VERSION,
      runId: "voice-4lane",
      revision: "2",
      sections: {
        overview: {
          year: 2028,
          movesLeft: 3,
          boardFlow,
          evaluationPending: false,
          activeDialog: "workbench",
          focusedTechId: "synbio",
        },
        tech: [{ id: "synbio", name: "Synthetic Biology", world: "atoms", onBoard: true, recommended: true, dealtMilestones: ["ms-1"] }],
        use_cases: [{ id: "uc-1", title: "Bio-kelp wave break", techId: "synbio", selected: true, early: false, year: 2027 }],
        ideas: [{ id: "idea-1", title: "Kelp Baffle", how: "Floating kelp frames dampen storm surge.", techId: "synbio", techStatus: "committed" }],
        pathways: [],
        ingredients: [],
        crises: [{ id: "c-1", name: "Floods", pressure: 4, goal: 1, lamp: null }],
        connections: [],
        roadblocks: [],
        rules: [],
        workbench: { open: true, flow: "quick", step: "ideate", method: "seed", fields: { idea_title: "Kelp Baffle", idea: "Floating kelp" } },
        activity,
      },
    });
    const ctx1 = {
      ...pathwayCtx,
      workshop: makeWorkshop("problem-first", [{ seq: 1, summary: "Switched to Problem-first view" }]),
    };
    const msg = buildSessionUpdate(ctx1, { voice: "eve" });
    assert.deepEqual(msg.session.tools, WORKSHOP_TOOL_SCHEMAS);
    assert.match(msg.session.instructions, /Problem-first/);
    assert.match(msg.session.instructions, /Bio-kelp wave break/);
    assert.match(msg.session.instructions, /Kelp Baffle/);
    assert.match(msg.session.instructions, /Switched to Problem-first view/);

    const ctx2 = {
      ...pathwayCtx,
      workshop: makeWorkshop("tech-first", [{ seq: 2, summary: "Switched to Tech-first view" }]),
    };
    assert.notEqual(voiceContextFingerprint(ctx1), voiceContextFingerprint(ctx2));
  });
});
