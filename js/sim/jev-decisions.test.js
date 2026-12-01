import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TIMING_OPTIONS,
  PATHWAY_TIMING_OPTIONS,
  PLAIN_OPTIONS,
  SCORE_OPTIONS,
  CONVERGENCE_OPTIONS,
  FACT_CHECK_OPTIONS,
  CONTRIBUTION_OPTIONS,
  BACKCAST_GAP_LABEL,
  buildAssessFeasibilityRequest,
  decideAssessFeasibility,
  buildAssessPathwayFeasibilityRequest,
  decideAssessPathwayFeasibility,
  buildAssessPlainRequest,
  decideAssessPlain,
  buildScorePathwayRequest,
  decideScorePathway,
  buildEvaluateConvergenceRequest,
  decideEvaluateConvergence,
  buildFactCheckRequest,
  decideFactCheckArgument,
  buildJudgeContributionRequest,
  decideJudgeContribution,
} from "./jev-decisions.js";
import {
  resolveDecisionsApiOnly,
  DECISIONS_API_ALLOWED_MODES,
  decisionsModeSkipsCloudQuota,
} from "../data.js";

describe("FF_DECISIONS_API_ONLY config", () => {
  it("defaults to true and turns off only for explicit falsy values", () => {
    assert.equal(resolveDecisionsApiOnly({}), true);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "" }), true);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "1" }), true);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "0" }), false);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "false" }), false);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "off" }), false);
    assert.equal(resolveDecisionsApiOnly({ FF_DECISIONS_API_ONLY: "no" }), false);
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("assess-feasibility"), true);
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("assess-pathway-feasibility"), true);
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("score-pathway"), true);
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("chat"), false);
    assert.equal(DECISIONS_API_ALLOWED_MODES.has("pose-challenge"), false);
    assert.equal(decisionsModeSkipsCloudQuota(true, "assess-feasibility"), true);
    assert.equal(decisionsModeSkipsCloudQuota(true, "assess-pathway-feasibility"), true);
    assert.equal(decisionsModeSkipsCloudQuota(true, "score-pathway"), true);
    assert.equal(decisionsModeSkipsCloudQuota(true, "chat"), false);
    assert.equal(decisionsModeSkipsCloudQuota(false, "assess-feasibility"), false);
  });
});

describe("jev-decisions: assess-feasibility", () => {
  it("precomputes temporal statuses in state instead of asking Jev to compare years", () => {
    const req = buildAssessFeasibilityRequest({
      year: 2028,
      place: "Mesa Clinic",
      inventionHow: "Battery cargo drones fly cold-chain vaccines 15 km from depot to clinic.",
      stack: [
        { id: "drones", name: "Drones", readyYear: 2026, summary: "Autonomous cargo hops" },
        { id: "fusion", name: "Fusion", readyYear: 2040, summary: "Compact fusion" },
      ],
      worldClock: [
        { trendId: "drones", headline: "BVLOS cargo routes routine", year: 2027, status: "due" },
        { trendId: "fusion", headline: "Commercial fusion pilot", year: 2036, status: "not_yet" },
      ],
    });
    assert.equal(req.state.technologies[0].readinessInQuestYear, "ready_by_quest_year");
    assert.equal(req.state.technologies[1].readinessInQuestYear, "not_yet_ready_in_quest_year");
    assert.equal(req.state.capabilityCalendar[0].calendarStatus, "already_demonstrated_by_quest_year");
    assert.equal(req.state.capabilityCalendar[1].calendarStatus, "not_yet_ready_in_quest_year");
    assert.ok(req.questions.is_concrete_mechanism);
    assert.ok(req.questions.is_physically_impossible);
    assert.ok(req.questions.capability_maturity);
  });

  it("maps Jev answers to predefined timing options via truth table", () => {
    const ok = decideAssessFeasibility({
      is_concrete_mechanism: { noul: 0.92 },
      is_physically_impossible: { noul: 0.04 },
      capability_maturity: { choice: "demonstrated_in_year" },
    });
    assert.equal(ok.timing.level, "green");
    assert.equal(ok.timing.reasonCode, TIMING_OPTIONS.possible_in_year.code);
    assert.equal(ok.timing.reason, TIMING_OPTIONS.possible_in_year.label);

    const early = decideAssessFeasibility({
      is_concrete_mechanism: { noul: 0.85 },
      is_physically_impossible: { noul: 0.1 },
      capability_maturity: { choice: "too_early" },
    });
    assert.equal(early.timing.level, "red");
    assert.equal(early.timing.reasonCode, TIMING_OPTIONS.too_early.code);

    const impossible = decideAssessFeasibility({
      is_concrete_mechanism: { noul: 0.8 },
      is_physically_impossible: { noul: 0.91 },
      capability_maturity: { choice: "demonstrated_in_year" },
    });
    assert.equal(impossible.timing.level, "red");
    assert.equal(impossible.timing.reasonCode, TIMING_OPTIONS.not_possible.code);

    const vague = decideAssessFeasibility({
      is_concrete_mechanism: { noul: 0.15 },
      is_physically_impossible: { noul: 0.05 },
      capability_maturity: { choice: "demonstrated_in_year" },
    });
    assert.equal(vague.timing.level, "yellow");
    assert.equal(vague.timing.reasonCode, TIMING_OPTIONS.too_vague.code);
  });

  it("enforces later-year monotonicity in code", () => {
    const out = decideAssessFeasibility(
      {
        is_concrete_mechanism: { noul: 0.9 },
        is_physically_impossible: { noul: 0.05 },
        capability_maturity: { choice: "too_early" },
      },
      { year: 2030, priorTiming: { year: 2028, level: "green" } }
    );
    assert.equal(out.timing.level, "green");
    assert.equal(out.timing.reasonCode, TIMING_OPTIONS.possible_in_year.code);
  });

  it("selects bounded backcast ontology links without free-text titles or prose", () => {
    const req = buildAssessFeasibilityRequest({
      year: 2028,
      inventionHow: "Solar microgrid charges clinic cold-chain freezers overnight.",
      backcastCandidates: {
        catalogTechIds: ["solar", "battery"],
        tracks: [
          {
            techId: "solar",
            name: "Solar",
            milestones: [
              { id: "ms-solar-1", year: 2026, status: "reached", label: "Cheap PV", useCases: [{ id: "uc-pv", title: "Clinic microgrid" }] },
            ],
          },
          {
            techId: "battery",
            name: "Battery",
            milestones: [
              { id: "ms-bat-1", year: 2026, status: "reached", label: "LFP packs", useCases: [{ id: "uc-bat", title: "Night storage" }] },
            ],
          },
        ],
      },
    });
    const out = decideAssessFeasibility(
      {
        is_concrete_mechanism: { noul: 0.9 },
        is_physically_impossible: { noul: 0.02 },
        capability_maturity: { choice: "demonstrated_in_year" },
        backcast_fits_catalog: { noul: 0.91 },
        backcast_tech: { choice: "solar" },
        backcast_beyond_forecasts: { noul: 0.05 },
        backcast_milestone: { choice: "ms-solar-1" },
        backcast_use_case_matches: { noul: 0.88 },
        backcast_use_case: { choice: "uc-pv" },
      },
      {},
      req.meta
    );
    assert.deepEqual(out.backcast, {
      techId: "solar",
      milestoneId: "ms-solar-1",
      useCaseId: "uc-pv",
      customUseCaseTitle: null,
      beyondForecasts: false,
      gapReason: "",
    });

    const gap = decideAssessFeasibility(
      {
        is_concrete_mechanism: { noul: 0.85 },
        is_physically_impossible: { noul: 0.05 },
        capability_maturity: { choice: "too_early" },
        backcast_fits_catalog: { noul: 0.8 },
        backcast_tech: { choice: "solar" },
        backcast_beyond_forecasts: { noul: 0.85 },
      },
      {},
      req.meta
    );
    assert.equal(gap.backcast.beyondForecasts, true);
    assert.equal(gap.backcast.gapReason, BACKCAST_GAP_LABEL);
    assert.equal(gap.backcast.milestoneId, null);
  });
});

describe("jev-decisions: assess-plain", () => {
  it("filters nonsense and vagueness into predefined options", () => {
    const req = buildAssessPlainRequest({ inventionHow: "Neighbors organize a twice-weekly water truck rota." });
    assert.ok(req.questions.is_nonsense_or_impossible);
    assert.ok(req.questions.is_clear_action);

    assert.equal(
      decideAssessPlain({ is_nonsense_or_impossible: { noul: 0.02 }, is_clear_action: { noul: 0.91 } }).timing.reasonCode,
      PLAIN_OPTIONS.ordinary_action_ok.code
    );
    assert.equal(
      decideAssessPlain({ is_nonsense_or_impossible: { noul: 0.93 }, is_clear_action: { noul: 0.2 } }).timing.reasonCode,
      PLAIN_OPTIONS.not_possible.code
    );
    assert.equal(
      decideAssessPlain({ is_nonsense_or_impossible: { noul: 0.1 }, is_clear_action: { noul: 0.25 } }).timing.reasonCode,
      PLAIN_OPTIONS.too_vague.code
    );
  });
});

describe("jev-decisions: assess-pathway-feasibility", () => {
  it("precomputes semantic part assessments, per-idea R&D outcomes, bridge status, and calendar readiness in state", () => {
    const req = buildAssessPathwayFeasibilityRequest({
      year: 2028,
      place: "Port Talbot, Wales",
      pathway: {
        howText: "Local thermal workstation predicts furnace spikes and triggers shift-tablet valve checks.",
        hasCustomHow: true,
        needsBridge: true,
        ingredients: [
          {
            title: "Local thermal workstation",
            techId: "computing",
            world: "bits",
            howText: "On-site workstation runs thermal anomaly models.",
            timingLevel: "yellow",
            timingReason: "Needs cooling limits",
            rdBoost: { factor: 1.5 },
          },
          {
            title: "Valve actuator rig",
            techId: "iot",
            world: "atoms",
            howText: "Sensorized valves throttle blast air.",
            timingLevel: "green",
            timingReason: "Possible in this year",
            rdBoost: { factor: 0.75 },
          },
        ],
        convergences: [{ title: "Computing × IoT", reason: "Edge inference closes the sensor loop." }],
      },
      stack: [
        { id: "computing", name: "Computing", readyYear: 2026, summary: "Edge compute" },
        { id: "iot", name: "IoT", readyYear: 2032, summary: "Autonomous industrial actuators" },
      ],
      rules: [{ kind: "limit", label: "Furnace safety", body: "No unverified automated blast-furnace overrides." }],
    });

    assert.equal(req.state.pathway.mechanismWasEditedByPlayer, true);
    assert.equal(req.state.pathway.missingBitsAtomsBridge, true);
    assert.equal(req.state.pathway.parts.length, 2);
    assert.equal(req.state.pathway.parts[0].individualAssessment, "partial_stretch_in_year");
    assert.equal(req.state.pathway.parts[0].rdOutcome, "succeeded_via_extra_rd");
    assert.equal(req.state.pathway.parts[1].individualAssessment, "feasible_in_year");
    assert.equal(req.state.pathway.parts[1].rdOutcome, "stumbled_in_rd");
    assert.equal(req.state.technologies[0].readinessInQuestYear, "ready_by_quest_year");
    assert.equal(req.state.technologies[1].readinessInQuestYear, "not_yet_ready_in_quest_year");
    assert.ok(req.questions.parts_integrate_coherently);
    assert.ok(req.questions.parts_contradict);
    assert.ok(req.questions.combined_physically_impossible);
    assert.ok(req.questions.combined_readiness);
    assert.ok(req.questions.violates_hard_limit);
    assert.equal(req.meta.hasRdSuccess, true);
    assert.equal(req.meta.needsBridge, true);
  });

  it("maps Jev answers through the whole-pathway truth table, honors per-idea R&D, and enforces monotonicity", () => {
    const baseOk = {
      parts_integrate_coherently: { noul: 0.91 },
      parts_contradict: { noul: 0.04 },
      combined_physically_impossible: { noul: 0.02 },
      violates_hard_limit: { noul: 0.05 },
      combined_readiness: { choice: "demonstrated_in_year" },
    };

    const coherent = decideAssessPathwayFeasibility(baseOk, {}, { hasRdSuccess: false, needsBridge: false });
    assert.equal(coherent.timing.level, "green");
    assert.equal(coherent.timing.reasonCode, PATHWAY_TIMING_OPTIONS.coherent_in_year.code);

    const rdHardened = decideAssessPathwayFeasibility(baseOk, {}, { hasRdSuccess: true, needsBridge: false });
    assert.equal(rdHardened.timing.level, "green");
    assert.equal(rdHardened.timing.reasonCode, PATHWAY_TIMING_OPTIONS.rd_hardened_in_year.code);

    const missingBridge = decideAssessPathwayFeasibility(baseOk, {}, { hasRdSuccess: false, needsBridge: true });
    assert.equal(missingBridge.timing.level, "yellow");
    assert.equal(missingBridge.timing.reasonCode, PATHWAY_TIMING_OPTIONS.missing_handoff.code);

    const thin = decideAssessPathwayFeasibility(
      { ...baseOk, parts_integrate_coherently: { noul: 0.35 } },
      {},
      { hasRdSuccess: false, needsBridge: false }
    );
    assert.equal(thin.timing.level, "yellow");
    assert.equal(thin.timing.reasonCode, PATHWAY_TIMING_OPTIONS.thin_integration.code);

    const scaleGap = decideAssessPathwayFeasibility(
      { ...baseOk, combined_readiness: { choice: "scale_or_handoff_gap" } },
      {},
      { hasRdSuccess: false, needsBridge: false }
    );
    assert.equal(scaleGap.timing.level, "yellow");
    assert.equal(scaleGap.timing.reasonCode, PATHWAY_TIMING_OPTIONS.scale_not_ready.code);

    const contradictory = decideAssessPathwayFeasibility({ ...baseOk, parts_contradict: { noul: 0.88 } });
    assert.equal(contradictory.timing.level, "red");
    assert.equal(contradictory.timing.reasonCode, PATHWAY_TIMING_OPTIONS.contradictory_parts.code);

    const ruledOut = decideAssessPathwayFeasibility({ ...baseOk, violates_hard_limit: { noul: 0.9 } });
    assert.equal(ruledOut.timing.level, "red");
    assert.equal(ruledOut.timing.reasonCode, PATHWAY_TIMING_OPTIONS.blocked_by_rules.code);

    const impossible = decideAssessPathwayFeasibility({ ...baseOk, combined_physically_impossible: { noul: 0.93 } });
    assert.equal(impossible.timing.level, "red");
    assert.equal(impossible.timing.reasonCode, PATHWAY_TIMING_OPTIONS.not_possible.code);

    const tooEarly = decideAssessPathwayFeasibility({ ...baseOk, combined_readiness: { choice: "too_early" } });
    assert.equal(tooEarly.timing.level, "red");
    assert.equal(tooEarly.timing.reasonCode, PATHWAY_TIMING_OPTIONS.too_early.code);

    const monotonic = decideAssessPathwayFeasibility(
      { ...baseOk, combined_readiness: { choice: "too_early" } },
      { year: 2030, priorTiming: { year: 2028, level: "green" } }
    );
    assert.equal(monotonic.timing.level, "green");
    assert.equal(monotonic.timing.reasonCode, PATHWAY_TIMING_OPTIONS.coherent_in_year.code);
  });
});

describe("jev-decisions: score-pathway", () => {
  it("scores listed crisis roles and enforces policy/automation clamps in code", () => {
    const req = buildScorePathwayRequest({
      year: 2028,
      place: "Port Yard",
      mission: { title: "Port Shift", scene: "Automation displaces dock crews.", globalId: "automation" },
      crisisRoles: [
        { role: "local", name: "Backlog" },
        { role: "global", name: "Jobs" },
        { role: "support", name: "Trust" },
      ],
      pathway: {
        howText: "Autonomous dock cranes move containers 24/7.",
        inventions: [{ techId: "robots", howText: "Autonomous dock cranes move containers 24/7.", timingLevel: "green" }],
      },
    });
    assert.ok(req.questions.has_share_bridge);

    const clamped = decideScorePathway(
      {
        is_policy_only: { noul: 0.05 },
        has_concrete_mechanism: { noul: 0.9 },
        has_share_bridge: { noul: 0.12 },
        role_local_effect: { choice: "strong_relief" },
        role_global_effect: { choice: "partial_relief" },
        role_support_effect: { choice: "no_effect" },
      },
      {},
      req.meta
    );
    assert.equal(clamped.crisisDelta.local, -2);
    assert.equal(clamped.crisisReasons.local, SCORE_OPTIONS.strong_relief.label);
    assert.equal(clamped.crisisDelta.global, 0);
    assert.equal(clamped.crisisReasonCodes.global, SCORE_OPTIONS.missing_share_bridge.code);

    const policy = decideScorePathway(
      {
        is_policy_only: { noul: 0.9 },
        has_concrete_mechanism: { noul: 0.2 },
        role_local_effect: { choice: "partial_relief" },
        role_global_effect: { choice: "partial_relief" },
        role_support_effect: { choice: "worsens_pressure" },
      },
      {},
      req.meta
    );
    assert.equal(policy.crisisDelta.local, 0);
    assert.equal(policy.crisisReasonCodes.local, SCORE_OPTIONS.policy_only.code);
    assert.equal(policy.crisisDelta.support, 1);
    assert.equal(policy.crisisReasonCodes.support, SCORE_OPTIONS.raises_pressure.code);
  });
});

describe("jev-decisions: convergence, fact-check, contribution", () => {
  it("requires both directions for mutual convergence and uses deterministic title", () => {
    const req = buildEvaluateConvergenceRequest({
      placed: { id: "i1", techId: "battery", techName: "Battery", howText: "High energy LFP packs" },
      neighbors: [{ id: "i2", techId: "drones", techName: "Drones", howText: "Cargo multicopters" }],
    });
    const yes = decideEvaluateConvergence(
      { n_0_placed_improves_neighbor: { noul: 0.9 }, n_0_neighbor_pulls_placed: { noul: 0.85 } },
      {},
      req.meta
    );
    assert.equal(yes.convergences[0].converges, true);
    assert.equal(yes.convergences[0].title, "Battery × Drones");
    assert.equal(yes.convergences[0].reasonCode, CONVERGENCE_OPTIONS.mutual_convergence.code);

    const oneWay = decideEvaluateConvergence(
      { n_0_placed_improves_neighbor: { noul: 0.9 }, n_0_neighbor_pulls_placed: { noul: 0.2 } },
      {},
      req.meta
    );
    assert.equal(oneWay.convergences[0].converges, false);
    assert.equal(oneWay.convergences[0].reasonCode, CONVERGENCE_OPTIONS.no_convergence.code);
  });

  it("fact-checks arguments with predefined reject/accept reasons and short-circuits empty assessments", () => {
    const emptyReq = buildFactCheckRequest({ year: 2026, claim: "Solar is cheap.", assessments: { timings: [], pathways: [] } });
    assert.equal(emptyReq.questions, null);
    const emptyDec = decideFactCheckArgument({}, {}, emptyReq.meta);
    assert.equal(emptyDec.verdict, "reject");
    assert.equal(emptyDec.reasonCode, FACT_CHECK_OPTIONS.rejected_no_assessments.code);

    const req = buildFactCheckRequest({
      year: 2026,
      claim: "Commercial utility solar LCOE is already under $40/MWh in sunny regions.",
      assessments: { timings: [{ tileId: "t1", techId: "solar", level: "red", reason: "Too early" }], pathways: [] },
    });
    assert.equal(
      decideFactCheckArgument(
        { is_checkable_fact: { noul: 0.9 }, bears_on_assessment: { noul: 0.88 }, is_true_in_year: { noul: 0.92 } },
        {},
        req.meta
      ).verdict,
      "accept"
    );
    assert.equal(
      decideFactCheckArgument(
        { is_checkable_fact: { noul: 0.2 }, bears_on_assessment: { noul: 0.9 }, is_true_in_year: { noul: 0.9 } },
        {},
        req.meta
      ).reasonCode,
      FACT_CHECK_OPTIONS.rejected_not_checkable.code
    );
  });

  it("judges additive vs destructive contributions cleanly", () => {
    const req = buildJudgeContributionRequest({
      field: "howText",
      beforeText: "Solar panels power the clinic.",
      afterText: "Solar panels plus a 40 kWh LFP battery keep clinic vaccine freezers cold overnight.",
    });
    assert.ok(req.questions.preserves_substance);
    assert.equal(
      decideJudgeContribution({ preserves_substance: { noul: 0.9 }, adds_detail: { noul: 0.88 } }).reasonCode,
      CONTRIBUTION_OPTIONS.additive_edit.code
    );
    assert.equal(
      decideJudgeContribution({ preserves_substance: { noul: 0.1 }, adds_detail: { noul: 0.9 } }).reasonCode,
      CONTRIBUTION_OPTIONS.destructive_edit.code
    );
  });
});
