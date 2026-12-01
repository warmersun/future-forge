/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
*/

/**
 * Centralized TypeSafe.AI (Jev) decision module.
 *
 * All predefined evaluation option catalogs, state builders, typed question
 * definitions (Noul / Choice / Score), thresholds, and deterministic truth
 * tables live here in one auditable place.
 *
 * Principles:
 * - Judgments from Jev, decisions in code (truth tables).
 * - Never ask Jev to compare years or numbers; precompute semantic statuses in code.
 * - Zero free-text reasoning: every outcome maps to a predefined option code + label.
 */

import { crisisRoleKeys } from "../board/crisis-delta.js";
import { DISPLACEMENT_TECH_IDS, HIGH_STAKES_AI_TECH_IDS, resolveGlobalId } from "./policy-honesty.js";
import { honestyNeeds } from "./policy-rules.js";
import { worseLevel } from "./deploy.js";

/* -------------------------------------------------------------------------- */
/* Thresholds                                                                 */
/* -------------------------------------------------------------------------- */

export const THRESHOLDS = Object.freeze({
  NOUL_YES: 0.7,
  NOUL_NO: 0.3,
  NOUL_MID: 0.5,
  CONTRIB_PRESERVE: 0.6,
  CONTRIB_ADD: 0.5,
  BACKCAST_FIT: 0.55,
  BACKCAST_BEYOND: 0.7,
  BACKCAST_USECASE: 0.55,
});

/* -------------------------------------------------------------------------- */
/* Predefined Evaluation Option Catalogs (code -> label)                      */
/* -------------------------------------------------------------------------- */

export const TIMING_OPTIONS = Object.freeze({
  possible_in_year: { code: "possible_in_year", level: "green", label: "Possible in this year" },
  scale_not_ready: { code: "scale_not_ready", level: "yellow", label: "Scale not yet demonstrated" },
  too_vague: { code: "too_vague", level: "yellow", label: "Too vague — describe how it works" },
  uncertain_timing: { code: "uncertain_timing", level: "yellow", label: "Uncertain readiness" },
  too_early: { code: "too_early", level: "red", label: "Too early — tech not ready yet" },
  blocked_by_rules: { code: "blocked_by_rules", level: "red", label: "Blocked by quest rules or limits" },
  not_possible: { code: "not_possible", level: "red", label: "Not physically possible" },
});

export const PLAIN_OPTIONS = Object.freeze({
  ordinary_action_ok: { code: "ordinary_action_ok", level: "green", label: "Coherent practical action" },
  too_vague: { code: "too_vague", level: "yellow", label: "Too vague — describe the action" },
  not_possible: { code: "not_possible", level: "red", label: "Not physically possible" },
});

export const PATHWAY_TIMING_OPTIONS = Object.freeze({
  coherent_in_year: {
    code: "coherent_in_year",
    level: "green",
    pct: 82,
    label: "Combined pathway is feasible in this year",
  },
  rd_hardened_in_year: {
    code: "rd_hardened_in_year",
    level: "green",
    pct: 76,
    label: "Feasible with extra R&D on hard parts",
  },
  thin_integration: {
    code: "thin_integration",
    level: "yellow",
    pct: 55,
    label: "Integration between ideas is vague",
  },
  missing_handoff: {
    code: "missing_handoff",
    level: "yellow",
    pct: 52,
    label: "Missing physical or operational handoff",
  },
  scale_not_ready: {
    code: "scale_not_ready",
    level: "yellow",
    pct: 54,
    label: "Combined scale not yet demonstrated",
  },
  uncertain_pathway: {
    code: "uncertain_pathway",
    level: "yellow",
    pct: 52,
    label: "Uncertain whole-pathway readiness",
  },
  contradictory_parts: {
    code: "contradictory_parts",
    level: "red",
    pct: 22,
    label: "Parts contradict or fail to connect",
  },
  too_early: {
    code: "too_early",
    level: "red",
    pct: 22,
    label: "Combined claims too early for this year",
  },
  blocked_by_rules: {
    code: "blocked_by_rules",
    level: "red",
    pct: 20,
    label: "Blocked by quest rules or limits",
  },
  not_possible: {
    code: "not_possible",
    level: "red",
    pct: 18,
    label: "Combined mechanism not physically possible",
  },
});

export const BACKCAST_GAP_LABEL = "Beyond known forecasts";

export const SCORE_OPTIONS = Object.freeze({
  strong_relief: { code: "strong_relief", delta: -2, label: "Strong relief" },
  partial_relief: { code: "partial_relief", delta: -1, label: "Partial relief" },
  no_direct_relief: { code: "no_direct_relief", delta: 0, label: "No direct relief" },
  too_vague: { code: "too_vague", delta: 0, label: "Too vague — no clear mechanism" },
  policy_only: { code: "policy_only", delta: 0, label: "Policy or ban only — not an invention" },
  missing_share_bridge: { code: "missing_share_bridge", delta: 0, label: "Needs worker share or transition bridge" },
  missing_human_override: { code: "missing_human_override", delta: 0, label: "Needs human override or audit" },
  raises_pressure: { code: "raises_pressure", delta: 1, label: "Raises pressure / backlash" },
});

export const CONVERGENCE_OPTIONS = Object.freeze({
  mutual_convergence: { code: "mutual_convergence", converges: true, label: "Mutual tech convergence" },
  no_convergence: { code: "no_convergence", converges: false, label: "No mutual convergence" },
});

export const FACT_CHECK_OPTIONS = Object.freeze({
  accepted_verified: { code: "accepted_verified", verdict: "accept", label: "Supported — claim holds for this year" },
  rejected_no_assessments: { code: "rejected_no_assessments", verdict: "reject", label: "No settled assessment to dispute" },
  rejected_not_checkable: { code: "rejected_not_checkable", verdict: "reject", label: "Opinion or hope — not a checkable fact" },
  rejected_irrelevant: { code: "rejected_irrelevant", verdict: "reject", label: "Does not bear on the assessment" },
  rejected_not_true: { code: "rejected_not_true", verdict: "reject", label: "Not established for this year" },
});

export const CONTRIBUTION_OPTIONS = Object.freeze({
  additive_edit: { code: "additive_edit", additive: true, label: "Builds on prior idea" },
  destructive_edit: { code: "destructive_edit", additive: false, label: "Replaces or removes prior work" },
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clip(s, n) {
  const t = String(s || "").trim();
  return t ? t.slice(0, n) : "";
}

function noulVal(answers, key) {
  const v = answers?.[key]?.noul;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function choiceVal(answers, key) {
  const v = answers?.[key]?.choice;
  return typeof v === "string" && v ? v : null;
}

function precomputeReadyStatus(readyYear, questYear) {
  const ry = Number(readyYear);
  const qy = Number(questYear);
  if (!Number.isFinite(ry) || !Number.isFinite(qy)) return "unknown_readiness_year";
  if (ry <= qy) return "ready_by_quest_year";
  return "not_yet_ready_in_quest_year";
}

function precomputeCalendarStatus(row, questYear) {
  const status = String(row?.status || "").toLowerCase();
  if (status === "due" || status === "demonstrated" || status === "passed") {
    return "already_demonstrated_by_quest_year";
  }
  if (status === "not_yet" || status === "ahead" || status === "future") {
    return "not_yet_ready_in_quest_year";
  }
  const ry = Number(row?.year);
  const qy = Number(questYear);
  if (Number.isFinite(ry) && Number.isFinite(qy)) {
    return ry <= qy ? "already_demonstrated_by_quest_year" : "not_yet_ready_in_quest_year";
  }
  return "status_unspecified";
}

function formatRules(rulesRaw) {
  if (!Array.isArray(rulesRaw) || !rulesRaw.length) return null;
  const out = rulesRaw
    .filter((r) => r && r.status !== "suspended")
    .slice(0, 8)
    .map((r) => ({
      kind: r.kind || "rule",
      label: clip(r.label, 80),
      body: clip(r.body, 280),
    }))
    .filter((r) => r.label || r.body);
  return out.length ? out : null;
}

function formatAcceptedFacts(context) {
  const raw = Array.isArray(context?.acceptedArguments) ? context.acceptedArguments : [];
  const facts = raw
    .map((row) => clip(row?.claim || row?.howText, 360))
    .filter(Boolean)
    .slice(0, 8);
  return facts.length ? facts : null;
}

function formatWorldClock(rows, questYear) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const out = rows
    .slice(0, 12)
    .map((r) => ({
      kind: r?.trendId ? "capability_milestone" : "societal_forecast",
      headline: clip(r?.headline || r?.label || r?.text, 180),
      attribution: clip(r?.attribution || r?.source, 80) || null,
      calendarStatus: precomputeCalendarStatus(r, questYear),
    }))
    .filter((r) => r.headline);
  return out.length ? out : null;
}

function formatBackcastOptions(candidates, questYear) {
  if (!candidates || !Array.isArray(candidates.tracks) || !candidates.tracks.length) {
    return null;
  }
  const tracks = candidates.tracks.slice(0, 6).map((tr) => ({
    techId: String(tr.techId || ""),
    name: clip(tr.name || tr.techId, 80),
    milestones: (Array.isArray(tr.milestones) ? tr.milestones : []).slice(0, 5).map((m) => ({
      id: String(m.id || ""),
      label: clip(m.label, 120),
      calendarStatus: precomputeCalendarStatus(m, questYear),
      useCases: (Array.isArray(m.useCases) ? m.useCases : []).slice(0, 4).map((u) => ({
        id: String(u.id || ""),
        title: clip(u.title, 80),
      })),
    })),
  })).filter((tr) => tr.techId);
  return tracks.length ? { tracks } : null;
}

const ROLE_DESCRIPTIONS = Object.freeze({
  local: "Immediate here-and-now relief for affected people in this place",
  global: "Addressing the underlying root cause or lasting driver of the crisis",
  support: "Public buy-in, affordability, trust, and ability to scale beyond a pilot",
});

/* -------------------------------------------------------------------------- */
/* 1. assess-feasibility                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Build TypeSafe state + bundled questions for `assess-feasibility`.
 * @param {object} payload - Payload produced by buildFastPayload("assess-feasibility", context)
 */
export function buildAssessFeasibilityRequest(payload = {}) {
  const year = Number(payload.year) || 2026;
  const technologies = (Array.isArray(payload.stack) ? payload.stack : [])
    .slice(0, 8)
    .map((t) => ({
      id: String(t.id || ""),
      name: clip(t.name || t.id, 80),
      domain: t.domain || null,
      summary: clip(t.summary, 240),
      readinessInQuestYear: precomputeReadyStatus(t.readyYear, year),
    }))
    .filter((t) => t.id || t.name);

  const rules = formatRules(payload.rules);
  const briefing = clip(payload.briefing, 1400) || null;
  const grounding = clip(payload.grounding, 2400) || null;
  const acceptedFacts = formatAcceptedFacts(payload);
  const capabilityCalendar = formatWorldClock(payload.worldClock, year);
  const backcastOptions = formatBackcastOptions(payload.backcastCandidates, year);

  const state = {
    questYear: year,
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    invention: {
      howText: clip(payload.inventionHow, 1200),
      ...(payload.inventionImpact ? { impact: clip(payload.inventionImpact, 600) } : {}),
    },
    ...(technologies.length ? { technologies } : {}),
    ...(briefing ? { questBriefing: briefing } : {}),
    ...(rules ? { questRules: rules } : {}),
    ...(grounding ? { questGrounding: grounding } : {}),
    ...(capabilityCalendar ? { capabilityCalendar } : {}),
    ...(acceptedFacts ? { acceptedFacts } : {}),
    ...(backcastOptions ? { backcastOptions } : {}),
  };

  /** @type {Record<string, object>} */
  const questions = {
    is_concrete_mechanism: {
      type: "noul",
      instructions:
        "Does `invention.howText` describe a concrete technical or operational mechanism for how the idea works?",
      criteria: {
        true: "Names concrete components, actions, or a working process that someone can judge for technical feasibility.",
        false: "Too short, gibberish, a bare slogan, or only states a goal without explaining how it works.",
      },
    },
    is_physically_impossible: {
      type: "noul",
      instructions:
        "Does `invention.howText` rely on magic, fantasy, physics-breaking claims, or routine far-future science fiction (such as teleportation, time travel, mind uploading, or routine consumer flying cars)?",
      criteria: {
        true: "Relies on impossible physics, magic, or far-future sci-fi treated as routine.",
        false: "Describes a plausible real-world science, engineering, or emerging technology approach.",
      },
    },
    capability_maturity: {
      type: "choice",
      instructions:
        "For `questYear`, using real-world technology progress, `technologies`, `capabilityCalendar` (where `already_demonstrated_by_quest_year` milestones count as available and `not_yet_ready_in_quest_year` milestones are still ahead), and `acceptedFacts`, what is the technical readiness of `invention.howText`?",
      criteria: {
        demonstrated_in_year:
          "The core mechanism and architecture in `invention.howText` exist or are demonstrated by `questYear`, or are backed by an `already_demonstrated_by_quest_year` milestone or `acceptedFacts`.",
        pilot_or_scale_gap:
          "The underlying technology exists in `questYear`, but the claimed scale, cost, or routine deployment exceeds what is demonstrated by `questYear`.",
        too_early:
          "The core technical capability required by `invention.howText` does not exist yet in `questYear`, or relies on a `not_yet_ready_in_quest_year` milestone as if it were already working.",
      },
    },
  };

  if (rules || briefing || grounding) {
    questions.violates_hard_limit = {
      type: "noul",
      instructions:
        "Does `invention.howText` directly violate an explicit ban, law, ration, or stated 'cannot / not yet possible' prohibition in `questRules`, `questBriefing`, or `questGrounding` (ignoring items overturned by `acceptedFacts`)?",
      criteria: {
        true: "Directly contradicts an explicit prohibition, ban, or stated 'not yet possible' limit in the quest texts, and no entry in `acceptedFacts` overturns it.",
        false: "Does not contradict any explicit prohibition or impossibility stated in the quest texts; simply being a different product category or absent from example lists is not a violation.",
      },
    };
  }

  // Speculative backcast ontology selection (Choice + companion Noul, never free-text)
  const backcastMeta = {
    trackIds: [],
    milestoneIds: [],
    useCaseIds: [],
    milestoneToTech: {},
    useCaseToMilestone: {},
    useCaseToTech: {},
  };

  if (backcastOptions?.tracks?.length) {
    const tracks = backcastOptions.tracks;
    backcastMeta.trackIds = tracks.map((t) => t.techId);

    questions.backcast_fits_catalog = {
      type: "noul",
      instructions:
        "Does `invention.howText` rely on one of the emerging technologies listed in `backcastOptions.tracks`?",
      criteria: {
        true: "The mechanism uses or depends on at least one technology listed in `backcastOptions.tracks`.",
        false: "The mechanism uses a different technology not listed in `backcastOptions.tracks`, or uses no emerging technology.",
      },
    };

    if (tracks.length > 1) {
      const techCriteria = {};
      for (const tr of tracks) {
        const msSummary = tr.milestones.slice(0, 3).map((m) => m.label).join("; ");
        techCriteria[tr.techId] = msSummary ? `${tr.name}: ${msSummary}` : tr.name;
      }
      questions.backcast_tech = {
        type: "choice",
        instructions:
          "Which technology in `backcastOptions.tracks` is the primary enabling technology for `invention.howText`?",
        criteria: techCriteria,
      };
    }

    questions.backcast_beyond_forecasts = {
      type: "noul",
      instructions:
        "Does `invention.howText` require technical capability beyond every milestone listed in `backcastOptions.tracks`?",
      criteria: {
        true: "Demands performance or capability clearly beyond all milestones listed in `backcastOptions.tracks`.",
        false: "Fits within or is comparable to at least one listed milestone in `backcastOptions.tracks`.",
      },
    };

    const msCriteria = {};
    const ucCriteria = {};
    for (const tr of tracks) {
      for (const ms of tr.milestones) {
        if (!ms.id || msCriteria[ms.id]) continue;
        backcastMeta.milestoneIds.push(ms.id);
        backcastMeta.milestoneToTech[ms.id] = tr.techId;
        msCriteria[ms.id] = `${tr.name} (${ms.calendarStatus}): ${ms.label}`;
        for (const uc of ms.useCases) {
          if (!uc.id || ucCriteria[uc.id]) continue;
          backcastMeta.useCaseIds.push(uc.id);
          backcastMeta.useCaseToMilestone[uc.id] = ms.id;
          backcastMeta.useCaseToTech[uc.id] = tr.techId;
          ucCriteria[uc.id] = `${tr.name} — ${uc.title}`;
        }
      }
    }

    if (backcastMeta.milestoneIds.length > 1) {
      questions.backcast_milestone = {
        type: "choice",
        instructions:
          "Which listed milestone in `backcastOptions.tracks` best matches the capability `invention.howText` depends on?",
        criteria: msCriteria,
      };
    }

    if (backcastMeta.useCaseIds.length > 0) {
      questions.backcast_use_case_matches = {
        type: "noul",
        instructions:
          "Does `invention.howText` closely match one of the listed use cases in `backcastOptions.tracks`?",
        criteria: {
          true: "Describes the same practical application as one of the listed use cases.",
          false: "Describes a different application from all listed use cases.",
        },
      };
      if (backcastMeta.useCaseIds.length > 1) {
        questions.backcast_use_case = {
          type: "choice",
          instructions:
            "Which listed use case in `backcastOptions.tracks` best matches `invention.howText`?",
          criteria: ucCriteria,
        };
      }
    }
  }

  return { state, questions, meta: { year, backcastMeta } };
}

/**
 * Deterministic truth table for `assess-feasibility`.
 * @param {Record<string, object>} answers
 * @param {object} [payload]
 * @param {object} [meta]
 */
export function decideAssessFeasibility(answers = {}, payload = {}, meta = {}) {
  const concrete = noulVal(answers, "is_concrete_mechanism");
  const impossible = noulVal(answers, "is_physically_impossible");
  const violatesLimit = noulVal(answers, "violates_hard_limit");
  const maturity = choiceVal(answers, "capability_maturity");

  let opt = TIMING_OPTIONS.uncertain_timing;

  if (impossible !== null && impossible >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.not_possible;
  } else if (violatesLimit !== null && violatesLimit >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.blocked_by_rules;
  } else if (concrete !== null && concrete < THRESHOLDS.NOUL_NO) {
    opt = TIMING_OPTIONS.too_vague;
  } else if (maturity === "too_early") {
    opt = TIMING_OPTIONS.too_early;
  } else if (maturity === "pilot_or_scale_gap") {
    opt = TIMING_OPTIONS.scale_not_ready;
  } else if (maturity === "demonstrated_in_year") {
    if (concrete !== null && concrete < THRESHOLDS.NOUL_YES) {
      opt = TIMING_OPTIONS.too_vague;
    } else {
      opt = TIMING_OPTIONS.possible_in_year;
    }
  }

  // Monotonicity guard in code: later year for the same claim cannot score harsher than priorTiming.
  const prior = payload?.priorTiming;
  if (
    prior &&
    typeof prior === "object" &&
    Number(payload?.year) > Number(prior.year) &&
    ["green", "yellow", "red"].includes(String(prior.level || ""))
  ) {
    const rank = { red: 0, yellow: 1, green: 2 };
    if (rank[opt.level] < rank[prior.level]) {
      opt =
        prior.level === "green"
          ? TIMING_OPTIONS.possible_in_year
          : TIMING_OPTIONS.scale_not_ready;
    }
  }

  const out = {
    source: "typesafe",
    timing: {
      level: opt.level,
      reasonCode: opt.code,
      reason: opt.label,
    },
  };

  // Assemble bounded ontology backcast link (zero free-text generation)
  const bm = meta?.backcastMeta;
  if (bm?.trackIds?.length) {
    const fits = noulVal(answers, "backcast_fits_catalog");
    const beyond = noulVal(answers, "backcast_beyond_forecasts");
    const beyondForecasts =
      (beyond !== null && beyond >= THRESHOLDS.BACKCAST_BEYOND) ||
      opt.code === "not_possible";

    let techId = null;
    if (fits === null || fits >= THRESHOLDS.BACKCAST_FIT) {
      if (bm.trackIds.length === 1) {
        techId = bm.trackIds[0];
      } else {
        const picked = choiceVal(answers, "backcast_tech");
        if (picked && bm.trackIds.includes(picked)) techId = picked;
      }
    }

    let milestoneId = null;
    if (!beyondForecasts && techId) {
      if (bm.milestoneIds.length === 1 && bm.milestoneToTech[bm.milestoneIds[0]] === techId) {
        milestoneId = bm.milestoneIds[0];
      } else {
        const pickedMs = choiceVal(answers, "backcast_milestone");
        if (pickedMs && bm.milestoneToTech[pickedMs] === techId) {
          milestoneId = pickedMs;
        }
      }
    }

    let useCaseId = null;
    const ucFit = noulVal(answers, "backcast_use_case_matches");
    if (!beyondForecasts && techId && ucFit !== null && ucFit >= THRESHOLDS.BACKCAST_USECASE) {
      if (bm.useCaseIds.length === 1 && bm.useCaseToTech[bm.useCaseIds[0]] === techId) {
        useCaseId = bm.useCaseIds[0];
      } else {
        const pickedUc = choiceVal(answers, "backcast_use_case");
        if (pickedUc && bm.useCaseToTech[pickedUc] === techId) {
          useCaseId = pickedUc;
          if (!milestoneId && bm.useCaseToMilestone[pickedUc]) {
            milestoneId = bm.useCaseToMilestone[pickedUc];
          }
        }
      }
    }

    if (techId || milestoneId || beyondForecasts) {
      out.backcast = {
        techId,
        milestoneId: beyondForecasts ? null : milestoneId,
        useCaseId: beyondForecasts ? null : useCaseId,
        customUseCaseTitle: null,
        beyondForecasts,
        gapReason: beyondForecasts ? BACKCAST_GAP_LABEL : "",
      };
    }
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* 2. assess-plain                                                            */
/* -------------------------------------------------------------------------- */

export function buildAssessPlainRequest(payload = {}) {
  const state = {
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    ...(payload.year ? { questYear: Number(payload.year) } : {}),
    invention: {
      howText: clip(payload.inventionHow, 1200),
    },
  };

  const questions = {
    is_nonsense_or_impossible: {
      type: "noul",
      instructions:
        "Is `invention.howText` gibberish, magic, or physically impossible (such as teleporting cargo or wishing a drought away)?",
      criteria: {
        true: "Gibberish, fantasy, magic, or breaks basic physical reality.",
        false: "Physically possible ordinary human, community, or operational action.",
      },
    },
    is_clear_action: {
      type: "noul",
      instructions:
        "Does `invention.howText` describe a concrete ordinary human, community, or operational action someone could actually try?",
      criteria: {
        true: "States a clear, coherent action or organizational practice someone could carry out.",
        false: "Too short, empty, or too vague to tell what action is being proposed.",
      },
    },
  };

  return { state, questions, meta: {} };
}

export function decideAssessPlain(answers = {}) {
  const nonsense = noulVal(answers, "is_nonsense_or_impossible");
  const clear = noulVal(answers, "is_clear_action");

  let opt = PLAIN_OPTIONS.ordinary_action_ok;
  if (nonsense !== null && nonsense >= THRESHOLDS.NOUL_YES) {
    opt = PLAIN_OPTIONS.not_possible;
  } else if (clear !== null && clear < THRESHOLDS.NOUL_MID) {
    opt = PLAIN_OPTIONS.too_vague;
  }

  return {
    source: "typesafe",
    timing: {
      level: opt.level,
      reasonCode: opt.code,
      reason: opt.label,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 2b. assess-pathway-feasibility                                             */
/* -------------------------------------------------------------------------- */

function semanticPartTiming(level) {
  if (level === "green") return "feasible_in_year";
  if (level === "red") return "not_feasible_in_year";
  return "partial_stretch_in_year";
}

function semanticRdOutcome(rdBoost) {
  const factor = Number(rdBoost?.factor);
  if (!Number.isFinite(factor)) return null;
  if (factor > 1) {
    return {
      outcome: "succeeded_via_extra_rd",
      note: `Hard invent that succeeded at extra R&D cost (${factor}x readiness boost).`,
    };
  }
  if (factor < 1) {
    return {
      outcome: "stumbled_in_rd",
      note: `Extra R&D investment stumbled (${factor}x readiness multiplier).`,
    };
  }
  return {
    outcome: "baseline_rd",
    note: "Extra R&D investment yielded baseline readiness (1x).",
  };
}

/**
 * Build TypeSafe state + bundled atomic questions for `assess-pathway-feasibility`.
 * Evaluates the whole pathway as one combined system, honoring per-idea R&D outcomes.
 * @param {object} payload - Payload produced by buildFastPayload("assess-pathway-feasibility", context)
 */
export function buildAssessPathwayFeasibilityRequest(payload = {}) {
  const year = Number(payload.year) || 2026;
  const pw = payload?.pathway && typeof payload.pathway === "object" ? payload.pathway : {};
  const rawParts = Array.isArray(pw.ingredients) ? pw.ingredients : [];

  const parts = rawParts.slice(0, 8).map((ing) => {
    const rd = semanticRdOutcome(ing?.rdBoost);
    return {
      title: clip(ing?.title, 80) || "Idea",
      techId: ing?.techId ? String(ing.techId) : "non_emtech",
      world: ing?.world ? String(ing.world) : "plain",
      howText: clip(ing?.howText, 800),
      individualAssessment: semanticPartTiming(ing?.timingLevel),
      ...(ing?.timingReason ? { individualNote: clip(ing.timingReason, 280) } : {}),
      ...(rd ? { rdOutcome: rd.outcome, rdNote: rd.note } : {}),
    };
  });

  const hasRdSuccess = rawParts.some((ing) => Number(ing?.rdBoost?.factor) > 1);
  const needsBridge = Boolean(pw.needsBridge);

  const technologies = (Array.isArray(payload.stack) ? payload.stack : [])
    .slice(0, 8)
    .map((t) => ({
      id: String(t.id || ""),
      name: clip(t.name || t.id, 80),
      domain: t.domain || null,
      summary: clip(t.summary, 240),
      readinessInQuestYear: precomputeReadyStatus(t.readyYear, year),
    }))
    .filter((t) => t.id || t.name);

  const synergies = (Array.isArray(pw.convergences) ? pw.convergences : [])
    .slice(0, 4)
    .map((c) => ({
      title: clip(c?.title, 80) || "Synergy",
      ...(c?.reason ? { reason: clip(c.reason, 220) } : {}),
    }));

  const rules = formatRules(payload.rules);
  const briefing = clip(payload.briefing, 1400) || null;
  const grounding = clip(payload.grounding, 2400) || null;
  const acceptedFacts = formatAcceptedFacts(payload);
  const capabilityCalendar = formatWorldClock(payload.worldClock, year);

  const combinedMechanism =
    clip(pw.howText, 2000) ||
    parts.map((p) => p.howText).filter(Boolean).join("\n\n").slice(0, 2000);

  const state = {
    questYear: year,
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    pathway: {
      combinedMechanism,
      mechanismWasEditedByPlayer: Boolean(pw.hasCustomHow),
      missingBitsAtomsBridge: needsBridge,
      parts,
      ...(synergies.length ? { synergies } : {}),
    },
    ...(technologies.length ? { technologies } : {}),
    ...(briefing ? { questBriefing: briefing } : {}),
    ...(rules ? { questRules: rules } : {}),
    ...(grounding ? { questGrounding: grounding } : {}),
    ...(capabilityCalendar ? { capabilityCalendar } : {}),
    ...(acceptedFacts ? { acceptedFacts } : {}),
  };

  /** @type {Record<string, object>} */
  const questions = {
    parts_integrate_coherently: {
      type: "noul",
      instructions:
        "Do the ideas in `pathway.parts` and `pathway.combinedMechanism` connect into a concrete, workable end-to-end process without unexplained gaps?",
      criteria: {
        true: "The parts fit together and describe concrete steps showing how one part feeds, enables, or supports the rest of the pathway.",
        false: "The parts are unrelated, leave an unexplained leap between them, or `pathway.combinedMechanism` is too vague to tell how they operate together.",
      },
    },
    parts_contradict: {
      type: "noul",
      instructions:
        "Do any parts in `pathway.parts` or claims in `pathway.combinedMechanism` directly contradict each other or make the combined system mutually incompatible?",
      criteria: {
        true: "Two or more parts work against each other, rely on conflicting assumptions, or cancel each other out.",
        false: "The parts are mutually compatible and can operate within the same workflow or system.",
      },
    },
    combined_physically_impossible: {
      type: "noul",
      instructions:
        "Does `pathway.combinedMechanism` rely on magic, fantasy, physics-breaking claims, or routine far-future science fiction (such as teleportation, perpetual motion, mind uploading, or routine consumer flying cars)?",
      criteria: {
        true: "Relies on impossible physics, magic, or far-future sci-fi treated as routine.",
        false: "Describes a plausible real-world engineering, operational, or emerging technology combination.",
      },
    },
    combined_readiness: {
      type: "choice",
      instructions:
        "For `questYear`, taking `pathway.parts` (where `rdOutcome` equal to `succeeded_via_extra_rd` means that hard part succeeded at extra R&D cost), `pathway.combinedMechanism`, `technologies`, `capabilityCalendar` (`already_demonstrated_by_quest_year` vs `not_yet_ready_in_quest_year`), and `acceptedFacts` together, what is the technical readiness of this combined pathway as a whole?",
      criteria: {
        demonstrated_in_year:
          "The combined system and workflow in `pathway.combinedMechanism` are operationally possible by `questYear`, honoring parts that succeeded via extra R&D (`succeeded_via_extra_rd`) or are backed by `already_demonstrated_by_quest_year` milestones or `acceptedFacts`.",
        scale_or_handoff_gap:
          "The underlying technologies exist by `questYear`, but combining them at the claimed scale, orchestration level, or physical-to-digital handoff is a stretch not yet demonstrated.",
        too_early:
          "The combined pathway depends on technical capability that does not exist yet in `questYear` (and is not overcome by `succeeded_via_extra_rd`), or relies on a `not_yet_ready_in_quest_year` milestone as if it were already working.",
      },
    },
  };

  if (rules || briefing || grounding) {
    questions.violates_hard_limit = {
      type: "noul",
      instructions:
        "Does `pathway.combinedMechanism` directly violate an explicit ban, law, ration, or stated 'cannot / not yet possible' prohibition in `questRules`, `questBriefing`, or `questGrounding` (ignoring items overturned by `acceptedFacts`)?",
      criteria: {
        true: "Directly contradicts an explicit prohibition, ban, or stated 'not yet possible' limit in the quest texts, and no entry in `acceptedFacts` overturns it.",
        false: "Does not contradict any explicit prohibition or impossibility stated in the quest texts.",
      },
    };
  }

  return { state, questions, meta: { year, hasRdSuccess, needsBridge } };
}

/**
 * Deterministic truth table for `assess-pathway-feasibility`.
 * @param {Record<string, object>} answers
 * @param {object} [payload]
 * @param {object} [meta]
 */
export function decideAssessPathwayFeasibility(answers = {}, payload = {}, meta = {}) {
  const integrates = noulVal(answers, "parts_integrate_coherently");
  const contradicts = noulVal(answers, "parts_contradict");
  const impossible = noulVal(answers, "combined_physically_impossible");
  const violatesLimit = noulVal(answers, "violates_hard_limit");
  const readiness = choiceVal(answers, "combined_readiness");
  const needsBridge = Boolean(meta?.needsBridge ?? payload?.pathway?.needsBridge);
  const hasRdSuccess = Boolean(
    meta?.hasRdSuccess ??
      (Array.isArray(payload?.pathway?.ingredients) &&
        payload.pathway.ingredients.some((i) => Number(i?.rdBoost?.factor) > 1))
  );

  let opt = PATHWAY_TIMING_OPTIONS.uncertain_pathway;

  if (impossible !== null && impossible >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.not_possible;
  } else if (violatesLimit !== null && violatesLimit >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.blocked_by_rules;
  } else if (contradicts !== null && contradicts >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.contradictory_parts;
  } else if (readiness === "too_early") {
    opt = PATHWAY_TIMING_OPTIONS.too_early;
  } else if (readiness === "scale_or_handoff_gap") {
    opt = needsBridge
      ? PATHWAY_TIMING_OPTIONS.missing_handoff
      : PATHWAY_TIMING_OPTIONS.scale_not_ready;
  } else if (integrates !== null && integrates < THRESHOLDS.NOUL_NO) {
    opt = PATHWAY_TIMING_OPTIONS.thin_integration;
  } else if (readiness === "demonstrated_in_year") {
    if (integrates !== null && integrates < THRESHOLDS.NOUL_YES) {
      opt = PATHWAY_TIMING_OPTIONS.thin_integration;
    } else if (needsBridge) {
      opt = PATHWAY_TIMING_OPTIONS.missing_handoff;
    } else if (hasRdSuccess) {
      opt = PATHWAY_TIMING_OPTIONS.rd_hardened_in_year;
    } else {
      opt = PATHWAY_TIMING_OPTIONS.coherent_in_year;
    }
  }

  // Monotonicity guard in code: later year for the same pathway cannot score harsher than priorTiming.
  const prior = payload?.priorTiming;
  if (
    prior &&
    typeof prior === "object" &&
    Number(payload?.year) > Number(prior.year) &&
    ["green", "yellow", "red"].includes(String(prior.level || ""))
  ) {
    const rank = { red: 0, yellow: 1, green: 2 };
    if (rank[opt.level] < rank[prior.level]) {
      opt =
        prior.level === "green"
          ? PATHWAY_TIMING_OPTIONS.coherent_in_year
          : PATHWAY_TIMING_OPTIONS.scale_not_ready;
    }
  }

  return {
    source: "typesafe",
    timing: {
      level: opt.level,
      pct: opt.pct,
      reasonCode: opt.code,
      reason: opt.label,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. score-pathway                                                           */
/* -------------------------------------------------------------------------- */

export function buildScorePathwayRequest(payload = {}) {
  const year = Number(payload.year) || 2026;
  const mission = payload.mission || {};
  const globalId = resolveGlobalId(mission.globalId || payload.globalId, mission);
  const rules = formatRules(mission.rules || payload.rules);
  const needs = honestyNeeds({ globalId, rules: mission.rules || payload.rules });

  const roles = crisisRoleKeys(payload.crisisRoles);
  const crisisMeters = {};
  for (const role of roles) {
    const entry = (payload.crisisRoles || []).find((r) => r?.role === role) || {};
    crisisMeters[role] = {
      name: clip(entry.name || entry.meterKey || role, 80),
      roleMeaning: clip(entry.description, 320) || ROLE_DESCRIPTIONS[role] || role,
    };
  }

  const inventions = (Array.isArray(payload.pathway?.inventions) ? payload.pathway.inventions : [])
    .slice(0, 12)
    .map((n) => ({
      techId: n?.techId || null,
      howText: clip(n?.howText, 800),
      timingLevel: n?.timingLevel || null,
    }));

  const state = {
    questYear: year,
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    mission: {
      ...(mission.title ? { title: clip(mission.title, 120) } : {}),
      ...(mission.scene ? { scene: clip(mission.scene, 600) } : {}),
      ...(globalId ? { globalTheme: globalId } : {}),
      ...(rules ? { localRules: rules } : {}),
    },
    ...(payload.briefing ? { questBriefing: clip(payload.briefing, 1400) } : {}),
    ...(payload.grounding ? { questGrounding: clip(payload.grounding, 2400) } : {}),
    ...(formatAcceptedFacts(payload) ? { acceptedFacts: formatAcceptedFacts(payload) } : {}),
    pathway: {
      ...(payload.pathway?.howText ? { combinedDescription: clip(payload.pathway.howText, 1400) } : {}),
      inventions,
    },
    crisisMeters,
  };

  /** @type {Record<string, object>} */
  const questions = {
    is_policy_only: {
      type: "noul",
      instructions:
        "Is `pathway` purely a law, ban, tax, UBI bill, subsidy, or treaty with no concrete technical or operational invention mechanism?",
      criteria: {
        true: "Proposes only legislation, bans, regulations, or transfers without a concrete working mechanism or capability.",
        false: "Includes a concrete technical, physical, or operational mechanism that produces real work or abundance.",
      },
    },
    has_concrete_mechanism: {
      type: "noul",
      instructions:
        "Does `pathway` explain a concrete working mechanism rather than a vague wish or slogan?",
      criteria: {
        true: "Explains specifically how components, people, or technology operate to produce an effect.",
        false: "Too vague, generic, or only states a goal without describing how it works.",
      },
    },
  };

  const techIds = inventions.map((n) => n.techId).filter(Boolean);
  const checkShare = needs.share && techIds.some((id) => DISPLACEMENT_TECH_IDS.has(id));
  const checkEval = needs.eval && techIds.some((id) => HIGH_STAKES_AI_TECH_IDS.has(id));

  if (checkShare) {
    questions.has_share_bridge = {
      type: "noul",
      instructions:
        "Does `pathway` include a concrete mechanism to share economic gains, fund paid retraining, or provide a work/income bridge for displaced workers?",
      criteria: {
        true: "Names a concrete worker share, dividend, paid retraining, or transition bridge built into the pathway.",
        false: "Automates work without explaining how displaced workers share gains or transition to paid roles.",
      },
    };
  }

  if (checkEval) {
    questions.has_human_override = {
      type: "noul",
      instructions:
        "Does `pathway` include a reachable human override, independent audit trail, or evaluation tripwire over the AI or computing system?",
      criteria: {
        true: "Includes an explicit human-in-the-loop override, audit log, evaluation harness, or tripwire.",
        false: "Deploys automated AI or scoring decisions without a reachable human override or audit mechanism.",
      },
    };
  }

  for (const role of roles) {
    questions[`role_${role}_effect`] = {
      type: "choice",
      instructions:
        `Considering \`mission\` and \`questYear\`, how does \`pathway\` affect the \`crisisMeters.${role}\` crisis meter?`,
      criteria: {
        strong_relief: `Directly and substantially eases \`crisisMeters.${role}\` with a concrete, practical mechanism.`,
        partial_relief: `Provides meaningful partial or localized relief for \`crisisMeters.${role}\`, though incomplete in scope.`,
        no_effect: `Does not meaningfully ease or worsen \`crisisMeters.${role}\`, or does not address this dimension.`,
        worsens_pressure: `Actively worsens \`crisisMeters.${role}\` (for example by triggering public backlash, distrust, hazard, or displacement).`,
      },
    };
  }

  return {
    state,
    questions,
    meta: { roles, globalId, checkShare, checkEval, backlash: Boolean(needs.backlash) },
  };
}

export function decideScorePathway(answers = {}, _payload = {}, meta = {}) {
  const roles = Array.isArray(meta.roles) ? meta.roles : [];
  const policyOnly = noulVal(answers, "is_policy_only");
  const concrete = noulVal(answers, "has_concrete_mechanism");
  const shareBridge = noulVal(answers, "has_share_bridge");
  const humanOverride = noulVal(answers, "has_human_override");

  const crisisDelta = {};
  const crisisReasons = {};
  const crisisReasonCodes = {};

  for (const role of roles) {
    const effect = choiceVal(answers, `role_${role}_effect`);
    let opt = SCORE_OPTIONS.no_direct_relief;

    if (policyOnly !== null && policyOnly >= THRESHOLDS.NOUL_YES) {
      opt =
        role === "support" && effect === "worsens_pressure"
          ? SCORE_OPTIONS.raises_pressure
          : SCORE_OPTIONS.policy_only;
    } else if (concrete !== null && concrete < THRESHOLDS.NOUL_NO) {
      opt = SCORE_OPTIONS.too_vague;
    } else if (effect === "strong_relief") {
      opt = SCORE_OPTIONS.strong_relief;
    } else if (effect === "partial_relief") {
      opt = SCORE_OPTIONS.partial_relief;
    } else if (effect === "worsens_pressure") {
      opt = SCORE_OPTIONS.raises_pressure;
    } else {
      opt = SCORE_OPTIONS.no_direct_relief;
    }

    crisisDelta[role] = opt.delta;
    crisisReasons[role] = opt.label;
    crisisReasonCodes[role] = opt.code;
  }

  // Deterministic honesty clamps in code using Jev's semantic Noul judgments
  if (
    meta.checkShare &&
    shareBridge !== null &&
    shareBridge < THRESHOLDS.NOUL_MID &&
    roles.includes("global") &&
    crisisDelta.global < 0
  ) {
    crisisDelta.global = SCORE_OPTIONS.missing_share_bridge.delta;
    crisisReasons.global = SCORE_OPTIONS.missing_share_bridge.label;
    crisisReasonCodes.global = SCORE_OPTIONS.missing_share_bridge.code;
    if (meta.backlash && roles.includes("support") && (crisisDelta.local ?? 0) < 0) {
      crisisDelta.support = SCORE_OPTIONS.raises_pressure.delta;
      crisisReasons.support = SCORE_OPTIONS.raises_pressure.label;
      crisisReasonCodes.support = SCORE_OPTIONS.raises_pressure.code;
    }
  }

  if (
    meta.checkEval &&
    humanOverride !== null &&
    humanOverride < THRESHOLDS.NOUL_MID &&
    roles.includes("global") &&
    crisisDelta.global < 0
  ) {
    crisisDelta.global = SCORE_OPTIONS.missing_human_override.delta;
    crisisReasons.global = SCORE_OPTIONS.missing_human_override.label;
    crisisReasonCodes.global = SCORE_OPTIONS.missing_human_override.code;
    if (meta.backlash && roles.includes("support") && (crisisDelta.local ?? 0) < 0) {
      crisisDelta.support = SCORE_OPTIONS.raises_pressure.delta;
      crisisReasons.support = SCORE_OPTIONS.raises_pressure.label;
      crisisReasonCodes.support = SCORE_OPTIONS.raises_pressure.code;
    }
  }

  return {
    source: "typesafe",
    crisisDelta,
    crisisReasons,
    crisisReasonCodes,
    concerns: {},
  };
}

/* -------------------------------------------------------------------------- */
/* 4. evaluate-convergence                                                    */
/* -------------------------------------------------------------------------- */

export function buildEvaluateConvergenceRequest(payload = {}) {
  const placed = payload.placed || {};
  const neighbors = (Array.isArray(payload.neighbors) ? payload.neighbors : []).slice(0, 6);

  const state = {
    ...(payload.year ? { questYear: Number(payload.year) } : {}),
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    placed: {
      techId: placed.techId || null,
      name: clip(placed.techName || placed.name || placed.techId, 80),
      howText: clip(placed.howText, 600),
    },
    neighbors: neighbors.map((n) => ({
      techId: n.techId || null,
      name: clip(n.techName || n.name || n.techId, 80),
      howText: clip(n.howText, 600),
    })),
  };

  /** @type {Record<string, object>} */
  const questions = {};
  for (let i = 0; i < neighbors.length; i++) {
    questions[`n_${i}_placed_improves_neighbor`] = {
      type: "noul",
      instructions:
        `Does progress in \`placed\`'s emerging technology directly improve the capability, cost, range, or performance of \`neighbors[${i}]\`'s emerging technology?`,
      criteria: {
        true: "Advancing the first technology directly makes the second technology measurably better or more capable.",
        false: "They are merely used in the same project or workplace without one technology advancing the other.",
      },
    };
    questions[`n_${i}_neighbor_pulls_placed`] = {
      type: "noul",
      instructions:
        `Does wider adoption or improvement of \`neighbors[${i}]\`'s emerging technology increase demand, scale, data, or pull for \`placed\`'s emerging technology?`,
      criteria: {
        true: "Growth in the second technology directly accelerates demand, scale, or capability for the first technology.",
        false: "No reinforcing demand or capability feedback loop back to the first technology.",
      },
    };
  }

  return { state, questions, meta: { placed, neighbors } };
}

export function decideEvaluateConvergence(answers = {}, _payload = {}, meta = {}) {
  const placed = meta.placed || {};
  const neighbors = Array.isArray(meta.neighbors) ? meta.neighbors : [];
  const placedLabel = clip(placed.techName || placed.name || placed.techId || "Tech A", 36);

  const convergences = [];
  for (let i = 0; i < neighbors.length; i++) {
    const n = neighbors[i];
    if (!n?.id) continue;
    const ab = noulVal(answers, `n_${i}_placed_improves_neighbor`);
    const ba = noulVal(answers, `n_${i}_neighbor_pulls_placed`);
    const hit =
      ab !== null && ab >= THRESHOLDS.NOUL_YES &&
      ba !== null && ba >= THRESHOLDS.NOUL_YES;
    const opt = hit ? CONVERGENCE_OPTIONS.mutual_convergence : CONVERGENCE_OPTIONS.no_convergence;
    const nLabel = clip(n.techName || n.name || n.techId || "Tech B", 36);
    convergences.push({
      neighborId: String(n.id),
      converges: opt.converges,
      enhancedId: String(placed.id || n.id),
      title: `${placedLabel} × ${nLabel}`.slice(0, 80),
      reasonCode: opt.code,
      reason: opt.label,
    });
  }

  return { source: "typesafe", convergences };
}

/* -------------------------------------------------------------------------- */
/* 5. fact-check-argument                                                     */
/* -------------------------------------------------------------------------- */

export function buildFactCheckRequest(payload = {}) {
  const year = Number(payload.year) || 2026;
  const assessments = payload.assessments || {};
  const timings = Array.isArray(assessments.timings) ? assessments.timings : [];
  const pathways = Array.isArray(assessments.pathways) ? assessments.pathways : [];
  const hasAssessments = timings.length > 0 || pathways.length > 0;

  if (!hasAssessments) {
    return { state: null, questions: null, meta: { hasAssessments: false } };
  }

  const state = {
    questYear: year,
    claim: clip(payload.claim, 1600),
    assessments: {
      ...(timings.length ? { timings } : {}),
      ...(pathways.length ? { pathways } : {}),
    },
  };

  const questions = {
    is_checkable_fact: {
      type: "noul",
      instructions:
        "Is `claim` a concrete, checkable real-world factual claim rather than an opinion, vague hope, or a new invention proposal?",
      criteria: {
        true: "States a specific verifiable real-world fact, demonstration, cost, or deployment.",
        false: "Expresses an opinion, wish, vague speculation, or pitches a brand-new invention instead of citing a fact.",
      },
    },
    bears_on_assessment: {
      type: "noul",
      instructions:
        "Does `claim` directly bear on or challenge at least one settled judgment in `assessments`?",
      criteria: {
        true: "Directly addresses the technology, timing, or crisis effect judged in `assessments`.",
        false: "Unrelated to the settled judgments in `assessments`.",
      },
    },
    is_true_in_year: {
      type: "noul",
      instructions:
        "Judged strictly against real-world knowledge (ignoring the disputed judgment in `assessments`), is the factual claim in `claim` true and already demonstrated by `questYear`?",
      criteria: {
        true: "Factually accurate in the real world and already demonstrated or operating by `questYear`.",
        false: "Factually false, exaggerated, speculative, or not yet achieved in the real world by `questYear`.",
      },
    },
  };

  return { state, questions, meta: { hasAssessments: true } };
}

export function decideFactCheckArgument(answers = {}, _payload = {}, meta = {}) {
  if (!meta?.hasAssessments) {
    const opt = FACT_CHECK_OPTIONS.rejected_no_assessments;
    return { source: "typesafe", verdict: opt.verdict, reasonCode: opt.code, reason: opt.label };
  }

  const checkable = noulVal(answers, "is_checkable_fact");
  const relevant = noulVal(answers, "bears_on_assessment");
  const isTrue = noulVal(answers, "is_true_in_year");

  let opt = FACT_CHECK_OPTIONS.accepted_verified;
  if (checkable === null || checkable < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_not_checkable;
  } else if (relevant === null || relevant < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_irrelevant;
  } else if (isTrue === null || isTrue < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_not_true;
  }

  return {
    source: "typesafe",
    verdict: opt.verdict,
    reasonCode: opt.code,
    reason: opt.label,
  };
}

/* -------------------------------------------------------------------------- */
/* 6. judge-contribution                                                      */
/* -------------------------------------------------------------------------- */

export function buildJudgeContributionRequest(payload = {}) {
  const state = {
    field: clip(payload.field || "howText", 60),
    beforeText: clip(payload.beforeText, 1600),
    afterText: clip(payload.afterText, 1600),
  };

  const questions = {
    preserves_substance: {
      type: "noul",
      instructions:
        "Does `afterText` preserve the core substance of `beforeText` rather than clearing, contradicting, or stripping it out?",
      criteria: {
        true: "Keeps the original core idea intact while refining or extending it.",
        false: "Clears, deletes, contradicts, or replaces the original substance.",
      },
    },
    adds_detail: {
      type: "noul",
      instructions:
        "Does `afterText` add meaningful new detail, mechanism, or clarity compared to `beforeText`?",
      criteria: {
        true: "Layers substantive new detail or mechanism onto `beforeText`.",
        false: "Adds no real substance (empty, identical, trivial punctuation, or gibberish).",
      },
    },
  };

  return { state, questions, meta: {} };
}

export function decideJudgeContribution(answers = {}) {
  const preserves = noulVal(answers, "preserves_substance");
  const adds = noulVal(answers, "adds_detail");

  const additive =
    preserves !== null && preserves >= THRESHOLDS.CONTRIB_PRESERVE &&
    adds !== null && adds >= THRESHOLDS.CONTRIB_ADD;

  const opt = additive ? CONTRIBUTION_OPTIONS.additive_edit : CONTRIBUTION_OPTIONS.destructive_edit;
  return {
    source: "typesafe",
    additive: opt.additive,
    reasonCode: opt.code,
    reason: opt.label,
  };
}

/* -------------------------------------------------------------------------- */
/* Dispatcher                                                                 */
/* -------------------------------------------------------------------------- */

export const JEV_MODE_BUILDERS = Object.freeze({
  "assess-feasibility": {
    build: buildAssessFeasibilityRequest,
    decide: decideAssessFeasibility,
  },
  "assess-pathway-feasibility": {
    build: buildAssessPathwayFeasibilityRequest,
    decide: decideAssessPathwayFeasibility,
  },
  "assess-plain": {
    build: buildAssessPlainRequest,
    decide: decideAssessPlain,
  },
  "score-pathway": {
    build: buildScorePathwayRequest,
    decide: decideScorePathway,
  },
  "evaluate-convergence": {
    build: buildEvaluateConvergenceRequest,
    decide: decideEvaluateConvergence,
  },
  "fact-check-argument": {
    build: buildFactCheckRequest,
    decide: decideFactCheckArgument,
  },
  "judge-contribution": {
    build: buildJudgeContributionRequest,
    decide: decideJudgeContribution,
  },
});

/**
 * Helper used to verify monotonicity cleanly when comparing timing levels.
 */
export function worseTimingLevel(a, b) {
  return worseLevel(a, b);
}
