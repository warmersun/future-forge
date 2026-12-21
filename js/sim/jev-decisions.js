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

import { applyIndependentBuyInClamp, crisisRoleKeys, PERSONAL_CRISIS_ROLES } from "../board/crisis-delta.js";
import { TECHS } from "../data.js";
import { layerCapabilityTrends, valueAtYear, yearFromDate } from "../capability-trend.js";
import { getWorldForesightBank } from "./world-foresight.js";
import { DISPLACEMENT_TECH_IDS, HIGH_STAKES_AI_TECH_IDS, resolveGlobalId } from "./policy-honesty.js";
import { honestyNeeds } from "./policy-rules.js";
import { worseLevel } from "./deploy.js";

/* -------------------------------------------------------------------------- */
/* Thresholds & Horizon Constants                                             */
/* -------------------------------------------------------------------------- */

export const NEAR_HORIZON_YEARS = 2;
export const TECH_NEAR_UNLOCK_YEAR = 2029;

export const THRESHOLDS = Object.freeze({
  NOUL_YES: 0.7,
  NOUL_NO: 0.3,
  NOUL_MID: 0.5,
  MILESTONE_CITE_PROB: 0.45,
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
  near_horizon_stretch: {
    code: "near_horizon_stretch",
    level: "yellow",
    label: "Near-horizon stretch — extra R&D can bridge it",
  },
  scale_not_ready: { code: "scale_not_ready", level: "yellow", label: "Scale not yet demonstrated" },
  unlisted_needs_rd_or_case: {
    code: "unlisted_needs_rd_or_case",
    level: "yellow",
    label: "Outside capability bank — roll R&D or add a factual case",
  },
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
  near_horizon_stretch: {
    code: "near_horizon_stretch",
    level: "yellow",
    pct: 56,
    label: "Combined pathway relies on near-horizon capability",
  },
  unlisted_needs_rd_or_case: {
    code: "unlisted_needs_rd_or_case",
    level: "yellow",
    pct: 54,
    label: "Combined claim outside capability bank — roll R&D or add a factual case",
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
  accepted_verified: {
    code: "accepted_verified",
    verdict: "accept",
    label: "Accepted player case — applied to this invent",
  },
  rejected_no_assessments: {
    code: "rejected_no_assessments",
    verdict: "reject",
    label: "No settled assessment to dispute",
  },
  rejected_not_checkable: {
    code: "rejected_not_checkable",
    verdict: "reject",
    label: "Opinion or hope — state a concrete real-world fact",
  },
  rejected_implausible: {
    code: "rejected_implausible",
    verdict: "reject",
    label: "Not physically plausible",
  },
  rejected_quest_lock: {
    code: "rejected_quest_lock",
    verdict: "reject",
    label: "Contradicts an explicit quest rule or limit",
  },
  rejected_irrelevant: {
    code: "rejected_irrelevant",
    verdict: "reject",
    label: "Does not bear on the disputed assessment",
  },
  rejected_not_true: {
    code: "rejected_not_true",
    verdict: "reject",
    label: "Not established for this year",
  },
});

export const CONTRIBUTION_OPTIONS = Object.freeze({
  additive_edit: { code: "additive_edit", additive: true, label: "Builds on prior idea" },
  destructive_edit: { code: "destructive_edit", additive: false, label: "Replaces or removes prior work" },
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const JEV_GROUNDING_CAP = 16_000;
const JEV_BRIEFING_CAP = 8_000;
const MILESTONE_SHORTLIST_CAP = 12;

function clip(s, n) {
  const t = String(s || "").trim();
  return t ? t.slice(0, n) : "";
}

function isPersonalPayload(payload) {
  return payload?.focus === "personal" || payload?.mission?.focus === "personal";
}

const PERSONAL_TIMING_SCOPE =
  "Judge whether the mechanism exists this year. Do not answer livelihood, fit, or permission.";
const PERSONAL_TIMING_LEAD = "Timing only. Ignore pay, fit, and whether a boss would agree. ";

function personalTimingState(payload) {
  if (!isPersonalPayload(payload)) return {};
  return { questFocus: "personal", timingScope: PERSONAL_TIMING_SCOPE };
}

// Use the rows resolved by buildFastPayload, not the client's prose or the
// capability shortlist. Distinct revealed cards can share a source milestone.
function considerationState({ activeConsiderations }) {
  if (!Array.isArray(activeConsiderations) || !activeConsiderations.length) return {};
  return {
    activeConsiderations,
    considerationScope:
      "Use relevant due sources subject to Quest rules, accepted facts and grounding. A due milestone demonstrates a capability in this Quest; a social or economic prediction does not. " +
      "A not_yet source is a forecast. If the primary source or any supporting row is not_yet, the combined change is still ahead. " +
      "Treat each hypothesis as conditional even when all sources are due. It is never an instruction, evidence, a capability grant or guaranteed adoption.",
  };
}

function timingConsiderationLead(state) {
  return state.activeConsiderations
    ? "Use `activeConsiderations` as defined in `considerationScope`. Count due milestones as available now, but distinguish present preparation from future deployment. "
    : "";
}

/** Person lives on mission.character in the fast payload, or on the payload itself. */
function personOf(payload) {
  const raw = payload?.character || payload?.mission?.character;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const caps = { name: 80, role: 80, skills: 280, interests: 280, situation: 500 };
  const out = {};
  for (const [key, max] of Object.entries(caps)) {
    const text = clip(raw[key], max);
    if (text) out[key] = text;
  }
  if (raw.standing === "worker" || raw.standing === "lead" || raw.standing === "manager") {
    out.standing = raw.standing;
  }
  return Object.keys(out).length ? out : null;
}

function noulVal(answers, key) {
  const v = answers?.[key]?.noul;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function choiceVal(answers, key) {
  const v = answers?.[key]?.choice;
  return typeof v === "string" && v ? v : null;
}

function choiceProb(answers, key, option) {
  const probs = answers?.[key]?.probabilities;
  if (!probs || typeof probs !== "object") return null;
  const v = probs[option];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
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
  if (status === "due" || status === "demonstrated" || status === "passed" || status === "reached") {
    return "already_demonstrated_by_quest_year";
  }
  const ry = Number(row?.year ?? yearFromDate(row?.date));
  const qy = Number(questYear);
  if (Number.isFinite(ry) && Number.isFinite(qy)) {
    if (ry <= qy) return "already_demonstrated_by_quest_year";
    if (ry <= qy + NEAR_HORIZON_YEARS) return "near_horizon_stretch";
    return "far_future_not_ready";
  }
  if (status === "not_yet" || status === "ahead" || status === "future") {
    return "far_future_not_ready";
  }
  return "status_unspecified";
}

function formatRules(rulesRaw) {
  if (!Array.isArray(rulesRaw) || !rulesRaw.length) return null;
  const out = rulesRaw
    .filter((r) => r && r.status !== "suspended")
    .slice(0, 12)
    .map((r) => ({
      kind: r.kind || "rule",
      label: clip(r.label, 120),
      body: clip(r.body, 400),
    }))
    .filter((r) => r.label || r.body);
  return out.length ? out : null;
}

function formatAcceptedFacts(context) {
  const raw = Array.isArray(context?.acceptedArguments) ? context.acceptedArguments : [];
  const facts = raw
    .map((row) => (typeof row === "string" ? clip(row, 400) : clip(row?.claim || row?.howText, 400)))
    .filter(Boolean)
    .slice(0, 12);
  return facts.length ? facts : null;
}

function formatCurveNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toPrecision(3)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toPrecision(3)}M`;
  if (abs >= 1e3) return `${Math.round(n).toLocaleString("en-US")}`;
  if (abs >= 10) return String(Math.round(n));
  if (abs >= 1) return Number(n.toFixed(1)).toString();
  return n.toPrecision(2);
}

function tokenizeForMatch(text) {
  const stop = new Set([
    "this", "that", "with", "from", "into", "their", "they", "have", "will",
    "your", "about", "using", "used", "uses", "local", "place", "year",
    "would", "could", "should", "when", "where", "what", "which", "more",
  ]);
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stop.has(w))
  );
}

/**
 * Build the 3 precomputed curated capability buckets for `questYear`:
 * - `availableNow`: reached/due milestones (<= year), all 29 TECHS `now` + `useCasesNow`,
 *   TECHS `near` when `year >= 2029`, and precomputed quantitative curve readouts.
 * - `nearHorizonStretch`: milestones 1–2 years ahead (year+1..year+2), plus TECHS `near` (< 2029).
 * - `farFutureNotReady`: milestones 3+ years ahead (>= year+3), plus TECHS `frontier`.
 *
 * Also returns a `milestoneById` lookup index (metadata only, not sent to Jev) for
 * deterministic milestone citations in player-facing reasons.
 */
export function buildCapabilityBuckets(opts = {}) {
  const year = Number(opts.year) || 2026;
  const techs = Array.isArray(opts.techs) && opts.techs.length ? opts.techs : TECHS;
  const techNameById = new Map(techs.map((t) => [String(t.id), clip(t.name || t.id, 60)]));

  const bank = opts.bank !== undefined ? opts.bank : getWorldForesightBank();
  const layeredTrends = layerCapabilityTrends({
    catalog: Array.isArray(opts.remoteTrends) ? opts.remoteTrends : [],
    bankTrends: Array.isArray(bank?.trends) ? bank.trends : [],
    questTrends: Array.isArray(opts.questTrends) ? opts.questTrends : [],
  });

  const availableMilestones = [];
  const nearMilestones = [];
  const farMilestones = [];
  const quantitativeCurves = [];
  /** @type {Record<string, { id: string, techId: string|null, techName: string, year: number|null, label: string, detail: string, bucket: string }>} */
  const milestoneById = {};
  const seenMilestoneKeys = new Set();

  const pushMilestone = (entry) => {
    const id = String(entry.id || "").trim();
    if (!id || seenMilestoneKeys.has(id)) return;
    seenMilestoneKeys.add(id);
    milestoneById[id] = entry;
    const stateRow = {
      id,
      ...(entry.techId ? { techId: entry.techId } : {}),
      tech: entry.techName,
      ...(entry.year != null ? { year: entry.year } : {}),
      label: entry.label,
      ...(entry.detail ? { detail: entry.detail } : {}),
      ...(entry.useCases?.length ? { useCases: entry.useCases } : {}),
    };
    if (entry.bucket === "available") availableMilestones.push(stateRow);
    else if (entry.bucket === "near") nearMilestones.push(stateRow);
    else farMilestones.push(stateRow);
  };

  for (const trend of layeredTrends) {
    const techId = String(trend.techId || "");
    const techName = techNameById.get(techId) || clip(trend.name || techId, 60);

    if (trend.hasCurve && trend.compounding && trend.anchor) {
      const val = valueAtYear(trend, year);
      if (Number.isFinite(val)) {
        quantitativeCurves.push({
          techId,
          name: clip(trend.name, 80),
          valueInQuestYear: `~${formatCurveNumber(val)} ${clip(trend.unit, 48)}`.trim(),
          ...(trend.trendSummary ? { trendSummary: clip(trend.trendSummary, 160) } : {}),
        });
      }
    }

    for (let i = 0; i < (trend.milestones || []).length; i++) {
      const m = trend.milestones[i];
      const rawYear = yearFromDate(m.date ?? m.year);
      const msYear = Number.isFinite(rawYear) ? Math.floor(rawYear) : null;
      const reached = String(m.status || "").toLowerCase() === "reached";
      let bucket = "far";
      if (reached || (msYear !== null && msYear <= year)) {
        bucket = "available";
      } else if (msYear !== null && msYear <= year + NEAR_HORIZON_YEARS) {
        bucket = "near";
      }
      const id = String(m.id || `${trend.id}-${msYear ?? i}`).slice(0, 80);
      const useCases = (Array.isArray(m.useCases) ? m.useCases : [])
        .map((u) => clip(u?.title || u, 80))
        .filter(Boolean)
        .slice(0, 4);
      pushMilestone({
        id,
        techId: techId || null,
        techName,
        year: msYear,
        label: clip(m.label, 120),
        detail: clip(m.detail, 280),
        useCases,
        bucket,
      });
    }
  }

  // Merge any explicit worldClock capability milestones (e.g. premise rows or test fixtures)
  // that aren't already represented by a layered trend milestone.
  for (let i = 0; i < (Array.isArray(opts.worldClock) ? opts.worldClock : []).length; i++) {
    const row = opts.worldClock[i];
    if (!row || !row.trendId) continue;
    const headline = clip(row.headline || row.label || row.text, 120);
    if (!headline) continue;
    const rowYear = Number(row.year ?? yearFromDate(row.date));
    const msYear = Number.isFinite(rowYear) ? Math.floor(rowYear) : null;
    const status = String(row.status || "").toLowerCase();
    let bucket = "far";
    if (status === "due" || status === "demonstrated" || status === "passed" || status === "reached") {
      bucket = "available";
    } else if (msYear !== null && msYear <= year && status !== "not_yet" && status !== "ahead" && status !== "future") {
      bucket = "available";
    } else if (msYear !== null && msYear > year && msYear <= year + NEAR_HORIZON_YEARS) {
      bucket = "near";
    }
    const id = String(row.id || `wc-${row.trendId}-${msYear ?? i}`).slice(0, 80);
    const techId = techNameById.has(String(row.trendId)) ? String(row.trendId) : null;
    const dupByHeadline = Object.values(milestoneById).some(
      (existing) => existing.label.toLowerCase() === headline.toLowerCase()
    );
    if (dupByHeadline) continue;
    pushMilestone({
      id,
      techId,
      techName: (techId && techNameById.get(techId)) || clip(row.trendId, 60),
      year: msYear,
      label: headline,
      detail: clip(row.detail, 260),
      useCases: [],
      bucket,
    });
  }

  // All 29 TECHS baselines: now + useCasesNow always available; near unlocks at 2029+; frontier always farFuture.
  const techBaselines = [];
  const techNearHorizon = [];
  const techFrontier = [];
  for (const t of techs) {
    const id = String(t?.id || "");
    const name = clip(t?.name || id, 60);
    if (!id && !name) continue;
    const nowText = clip(t?.maturity?.now || t?.summary, 200);
    const nearText = clip(t?.maturity?.near, 200);
    const frontierText = clip(t?.maturity?.frontier, 200);
    const useCasesNow = (Array.isArray(t?.useCasesNow) ? t.useCasesNow : [])
      .map((u) => clip(u, 80))
      .filter(Boolean)
      .slice(0, 4);
    const baseMilestones = (Array.isArray(t?.milestones) ? t.milestones : [])
      .map((m) => (typeof m === "string" ? clip(m, 100) : clip(m?.label, 100)))
      .filter(Boolean)
      .slice(0, 3);

    const availEntry = {
      techId: id,
      name,
      now: nowText,
      ...(year >= TECH_NEAR_UNLOCK_YEAR && nearText ? { unlockedNearTerm: nearText } : {}),
      ...(useCasesNow.length ? { useCasesNow } : {}),
      ...(baseMilestones.length ? { baselineMilestones: baseMilestones } : {}),
    };
    if (availEntry.now || availEntry.unlockedNearTerm || availEntry.useCasesNow?.length) {
      techBaselines.push(availEntry);
    }
    if (year < TECH_NEAR_UNLOCK_YEAR && nearText) {
      techNearHorizon.push({ techId: id, name, nearTerm: nearText });
    }
    if (frontierText) {
      techFrontier.push({ techId: id, name, frontier: frontierText });
    }
  }

  return {
    availableNow: {
      milestones: availableMilestones,
      ...(quantitativeCurves.length ? { quantitativeCurves } : {}),
      techBaselines,
    },
    nearHorizonStretch: {
      horizonWindow: `${year + 1}–${year + NEAR_HORIZON_YEARS}`,
      milestones: nearMilestones,
      ...(techNearHorizon.length ? { techNearHorizon } : {}),
    },
    farFutureNotReady: {
      horizonWindow: `${year + NEAR_HORIZON_YEARS + 1}+`,
      milestones: farMilestones,
      ...(techFrontier.length ? { techFrontier } : {}),
    },
    milestoneById,
  };
}

/**
 * Pick up to MILESTONE_SHORTLIST_CAP most relevant milestones from a bucket for
 * speculative Choice citation (prioritizing selected techs, then lexical overlap).
 */
function selectMilestoneShortlist(milestones, selectedTechIds, text, cap = MILESTONE_SHORTLIST_CAP) {
  if (!Array.isArray(milestones) || !milestones.length) return [];
  const selected = new Set((selectedTechIds || []).map(String).filter(Boolean));
  const queryTokens = tokenizeForMatch(text);
  const scored = milestones.map((m, idx) => {
    const techMatch = m.techId && selected.has(String(m.techId)) ? 10 : 0;
    const msTokens = tokenizeForMatch(`${m.tech || ""} ${m.label || ""} ${m.detail || ""} ${(m.useCases || []).join(" ")}`);
    let overlap = 0;
    for (const tok of queryTokens) {
      if (msTokens.has(tok)) overlap += 1;
    }
    return { m, score: techMatch + overlap * 2, idx };
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, cap).map((s) => s.m);
}

function bucketWithShortlist(bucket, shortlist) {
  if (!bucket || typeof bucket !== "object") return bucket;
  return { ...bucket, milestones: shortlist };
}

function buildMilestoneChoiceCriteria(shortlist) {
  const criteria = {};
  for (const m of shortlist) {
    const yr = m.year != null ? ` (${m.year})` : "";
    const det = m.detail ? ` — ${clip(m.detail, 140)}` : "";
    criteria[m.id] = `${m.tech}${yr}: ${m.label}${det}`;
  }
  return criteria;
}

function resolveCitedMilestone(answers, choiceKey, milestoneById, shortlistIds) {
  if (!milestoneById || !Array.isArray(shortlistIds) || !shortlistIds.length) return null;
  if (shortlistIds.length === 1) {
    const onlyId = shortlistIds[0];
    return milestoneById[onlyId] || null;
  }
  const picked = choiceVal(answers, choiceKey);
  if (!picked || !milestoneById[picked]) return null;
  const prob = choiceProb(answers, choiceKey, picked);
  if (prob !== null && prob < THRESHOLDS.MILESTONE_CITE_PROB) return null;
  return milestoneById[picked];
}

function formatCitedReason(prefix, milestone, fallback, suffix = "") {
  if (!milestone?.label) return fallback;
  const yr = milestone.year != null ? ` (${milestone.year})` : "";
  return `${prefix} '${milestone.label}'${yr}${suffix}`;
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
  livelihood: "Personal runway: income soon enough to cover necessities",
  fulfillment: "Match to this person's skills and interests",
  buyIn: "Whether this move can get a yes from the workplace, given standing",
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
  const howText = clip(payload.inventionHow, 1200);
  const selectedTechIds = (Array.isArray(payload.stack) ? payload.stack : [])
    .map((t) => String(t?.id || ""))
    .filter(Boolean);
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
  const briefing = clip(payload.briefing, JEV_BRIEFING_CAP) || null;
  const grounding = clip(payload.grounding, JEV_GROUNDING_CAP) || null;
  const acceptedFacts = formatAcceptedFacts(payload);
  const backcastOptions = formatBackcastOptions(payload.backcastCandidates, year);

  const buckets = buildCapabilityBuckets({
    year,
    remoteTrends: payload.remoteTrends,
    bank: payload.predictionsBank,
    questTrends: payload.questTrends,
    worldClock: payload.worldClock,
    techs: payload.techCatalog,
  });

  const farShortlist = selectMilestoneShortlist(
    buckets.farFutureNotReady.milestones,
    selectedTechIds,
    howText
  );
  const nearShortlist = selectMilestoneShortlist(
    buckets.nearHorizonStretch.milestones,
    selectedTechIds,
    howText
  );
  const availShortlist = selectMilestoneShortlist(
    buckets.availableNow.milestones,
    selectedTechIds,
    howText
  );

  const state = {
    questYear: year,
    ...(payload.place ? { place: clip(payload.place, 120) } : {}),
    invention: {
      howText,
      ...(payload.inventionImpact ? { impact: clip(payload.inventionImpact, 600) } : {}),
    },
    ...(technologies.length ? { selectedTechnologies: technologies } : {}),
    availableNow: bucketWithShortlist(buckets.availableNow, availShortlist),
    nearHorizonStretch: bucketWithShortlist(buckets.nearHorizonStretch, nearShortlist),
    farFutureNotReady: bucketWithShortlist(buckets.farFutureNotReady, farShortlist),
    ...(briefing ? { questBriefing: briefing } : {}),
    ...(rules ? { questRules: rules } : {}),
    ...(grounding ? { questGrounding: grounding } : {}),
    ...(acceptedFacts ? { acceptedFacts } : {}),
    ...(backcastOptions ? { backcastOptions } : {}),
    ...considerationState(payload),
    ...personalTimingState(payload),
  };

  /** @type {Record<string, object>} */
  const questions = {
    is_concrete_mechanism: {
      type: "noul",
      instructions:
        `${isPersonalPayload(payload) ? PERSONAL_TIMING_LEAD : ""}Does \`invention.howText\` name a recognizable technology, tool, or practical approach and what it does?`,
      criteria: {
        true: "Identifies a recognizable technology, device, method, or practical action and its purpose — even briefly in a short phrase or single sentence without engineering specs.",
        false: "Empty, gibberish, a bare buzzword or slogan, or only states a desired goal without naming any concrete tool, method, or action.",
      },
    },
    is_physically_impossible: {
      type: "noul",
      instructions:
        "Does `invention.howText` rely on magic, fantasy, physics-breaking claims, or routine far-future science fiction (such as teleportation, perpetual motion, time travel, mind uploading, or routine consumer flying cars)?",
      criteria: {
        true: "Relies on impossible physics, magic, or far-future sci-fi treated as routine.",
        false: "Describes a plausible real-world science, engineering, or emerging technology approach.",
      },
    },
    requires_far_future_capability: {
      type: "noul",
      instructions:
        "Does `invention.howText` depend on any capability listed in `farFutureNotReady` (ignoring items explicitly overturned by `acceptedFacts` or explicitly unlocked in `questGrounding`)?",
      criteria: {
        true: "Depends on a milestone or frontier capability in `farFutureNotReady` to work as described, and no entry in `acceptedFacts` or `questGrounding` overturns it.",
        false: "Does not depend on any capability in `farFutureNotReady`, or an entry in `acceptedFacts` or `questGrounding` explicitly establishes that the capability is already working.",
      },
    },
    requires_near_horizon_capability: {
      type: "noul",
      instructions:
        "Does `invention.howText` depend on any capability listed in `nearHorizonStretch` (ignoring items explicitly overturned by `acceptedFacts` or explicitly unlocked in `questGrounding`)?",
      criteria: {
        true: "Depends on a milestone or near-term capability in `nearHorizonStretch` to work as described, and no entry in `acceptedFacts` or `questGrounding` overturns it.",
        false: "Does not depend on any capability in `nearHorizonStretch`, or an entry in `acceptedFacts` or `questGrounding` explicitly establishes it as available now.",
      },
    },
    supported_by_available_or_commodity: {
      type: "noul",
      instructions:
        timingConsiderationLead(state) +
        "Are all technical capabilities required by `invention.howText` already covered by `availableNow`, `questGrounding` unlocks, `acceptedFacts`, or mature everyday engineering (such as standard sensors, software, solar panels, batteries, vehicles, or ordinary municipal hardware)?",
      criteria: {
        true: "Every required technical piece sits at or below a capability in `availableNow`, is explicitly supported by `questGrounding` or `acceptedFacts`, or uses only mature everyday commodity engineering.",
        false: "Relies on an unverified frontier or emerging-tech breakthrough that is not covered by `availableNow`, `questGrounding`, `acceptedFacts`, or mature everyday engineering.",
      },
    },
    overclaims_demonstrated_scale: {
      type: "noul",
      instructions:
        timingConsiderationLead(state) +
        "Even where the underlying technology exists in `availableNow`, does `invention.howText` claim routine cost, throughput, autonomy, or city-wide scale far beyond what `availableNow` (including `availableNow.quantitativeCurves`), `questGrounding`, or `acceptedFacts` demonstrate?",
      criteria: {
        true: "Claims routine deployment scale, cost, or unsupervised autonomy clearly beyond what `availableNow`, `questGrounding`, or `acceptedFacts` support.",
        false: "Stays within pilot or demonstrated scale, cost, and supervision levels consistent with `availableNow`, `questGrounding`, or `acceptedFacts`.",
      },
    },
  };

  if (rules || briefing || grounding) {
    questions.violates_hard_limit = {
      type: "noul",
      instructions:
        "Does `invention.howText` directly violate an explicit ban, law, ration, or stated 'cannot / not yet possible / Honest limits' prohibition in `questRules`, `questBriefing`, or `questGrounding`?",
      criteria: {
        true: "Directly contradicts an explicit prohibition, ban, or stated hard limit in `questRules`, `questBriefing`, or `questGrounding`.",
        false: "Does not contradict any explicit prohibition or hard limit in the quest texts; simply being a different product category or absent from example lists is not a violation.",
      },
    };
  }

  // Speculative milestone citation Choices (zero free-text generation)
  if (farShortlist.length >= 2) {
    questions.blocking_far_future_milestone = {
      type: "choice",
      instructions:
        "Which milestone in `farFutureNotReady.milestones` most closely represents the not-yet-ready capability `invention.howText` depends on?",
      criteria: buildMilestoneChoiceCriteria(farShortlist),
    };
  }
  if (nearShortlist.length >= 2) {
    questions.blocking_near_horizon_milestone = {
      type: "choice",
      instructions:
        "Which milestone in `nearHorizonStretch.milestones` most closely represents the near-horizon stretch capability `invention.howText` depends on?",
      criteria: buildMilestoneChoiceCriteria(nearShortlist),
    };
  }
  if (availShortlist.length >= 2) {
    questions.supporting_available_milestone = {
      type: "choice",
      instructions:
        "Which milestone in `availableNow.milestones` most closely supports the capability used in `invention.howText`?",
      criteria: buildMilestoneChoiceCriteria(availShortlist),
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

  return {
    state,
    questions,
    meta: {
      year,
      backcastMeta,
      milestoneById: buckets.milestoneById,
      farShortlistIds: farShortlist.map((m) => m.id),
      nearShortlistIds: nearShortlist.map((m) => m.id),
      availShortlistIds: availShortlist.map((m) => m.id),
    },
  };
}

/**
 * Deterministic truth table for `assess-feasibility`.
 * @param {Record<string, object>} answers
 * @param {object} [payload]
 * @param {object} [meta]
 */
export function decideAssessFeasibility(answers = {}, payload = {}, meta = {}) {
  const year = Number(meta?.year ?? payload?.year) || 2026;
  const concrete = noulVal(answers, "is_concrete_mechanism");
  const impossible = noulVal(answers, "is_physically_impossible");
  const violatesLimit = noulVal(answers, "violates_hard_limit");
  const requiresFarFuture = noulVal(answers, "requires_far_future_capability");
  const requiresNearHorizon = noulVal(answers, "requires_near_horizon_capability");
  const supportedByAvailable = noulVal(answers, "supported_by_available_or_commodity");
  const overclaimsScale = noulVal(answers, "overclaims_demonstrated_scale");

  let opt = TIMING_OPTIONS.unlisted_needs_rd_or_case;
  let reason = `Outside our capability bank for ${year} — roll R&D or add a factual case`;
  let citedMilestone = null;

  if (impossible !== null && impossible >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.not_possible;
    reason = opt.label;
  } else if (violatesLimit !== null && violatesLimit >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.blocked_by_rules;
    reason = opt.label;
  } else if (concrete !== null && concrete < THRESHOLDS.NOUL_NO) {
    opt = TIMING_OPTIONS.too_vague;
    reason = opt.label;
  } else if (requiresFarFuture !== null && requiresFarFuture >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.too_early;
    citedMilestone = resolveCitedMilestone(
      answers,
      "blocking_far_future_milestone",
      meta?.milestoneById,
      meta?.farShortlistIds
    );
    reason = formatCitedReason("Too early — relies on", citedMilestone, opt.label);
  } else if (requiresNearHorizon !== null && requiresNearHorizon >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.near_horizon_stretch;
    citedMilestone = resolveCitedMilestone(
      answers,
      "blocking_near_horizon_milestone",
      meta?.milestoneById,
      meta?.nearShortlistIds
    );
    reason = formatCitedReason(
      "Near-horizon stretch — relies on",
      citedMilestone,
      opt.label,
      "; extra R&D can bridge it"
    );
  } else if (supportedByAvailable !== null && supportedByAvailable >= THRESHOLDS.NOUL_YES) {
    if (overclaimsScale !== null && overclaimsScale >= THRESHOLDS.NOUL_YES) {
      opt = TIMING_OPTIONS.scale_not_ready;
      reason = opt.label;
    } else {
      opt = TIMING_OPTIONS.possible_in_year;
      citedMilestone = resolveCitedMilestone(
        answers,
        "supporting_available_milestone",
        meta?.milestoneById,
        meta?.availShortlistIds
      );
      reason = formatCitedReason(
        `Possible in ${year} — aligns with`,
        citedMilestone,
        `Possible in ${year}`
      );
    }
  } else if (overclaimsScale !== null && overclaimsScale >= THRESHOLDS.NOUL_YES) {
    opt = TIMING_OPTIONS.scale_not_ready;
    reason = opt.label;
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
      reason = opt.label;
      citedMilestone = null;
    }
  }

  const out = {
    source: "typesafe",
    timing: {
      level: opt.level,
      reasonCode: opt.code,
      reason,
      ...(citedMilestone
        ? {
            citedMilestone: {
              id: citedMilestone.id,
              label: citedMilestone.label,
              year: citedMilestone.year,
            },
          }
        : {}),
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
        "Does `invention.howText` name an ordinary human, community, or operational action someone could try?",
      criteria: {
        true: "Names a recognizable practical action, routine, or organizational practice someone could carry out — even briefly in a single sentence.",
        false: "Empty, gibberish, a bare slogan, or only states a desired goal without naming any practical action.",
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
  } else if (clear !== null && clear < THRESHOLDS.NOUL_NO) {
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

  const selectedTechIds = Array.from(
    new Set([
      ...(Array.isArray(payload.stack) ? payload.stack.map((t) => String(t?.id || "")) : []),
      ...rawParts.map((p) => String(p?.techId || "")),
    ].filter(Boolean))
  );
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
  const briefing = clip(payload.briefing, JEV_BRIEFING_CAP) || null;
  const grounding = clip(payload.grounding, JEV_GROUNDING_CAP) || null;
  const acceptedFacts = formatAcceptedFacts(payload);

  const combinedMechanism =
    clip(pw.howText, 2000) ||
    parts.map((p) => p.howText).filter(Boolean).join("\n\n").slice(0, 2000);

  const buckets = buildCapabilityBuckets({
    year,
    remoteTrends: payload.remoteTrends,
    bank: payload.predictionsBank,
    questTrends: payload.questTrends,
    worldClock: payload.worldClock,
    techs: payload.techCatalog,
  });

  const farShortlist = selectMilestoneShortlist(
    buckets.farFutureNotReady.milestones,
    selectedTechIds,
    combinedMechanism
  );
  const nearShortlist = selectMilestoneShortlist(
    buckets.nearHorizonStretch.milestones,
    selectedTechIds,
    combinedMechanism
  );
  const availShortlist = selectMilestoneShortlist(
    buckets.availableNow.milestones,
    selectedTechIds,
    combinedMechanism
  );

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
    ...(technologies.length ? { selectedTechnologies: technologies } : {}),
    availableNow: bucketWithShortlist(buckets.availableNow, availShortlist),
    nearHorizonStretch: bucketWithShortlist(buckets.nearHorizonStretch, nearShortlist),
    farFutureNotReady: bucketWithShortlist(buckets.farFutureNotReady, farShortlist),
    ...(briefing ? { questBriefing: briefing } : {}),
    ...(rules ? { questRules: rules } : {}),
    ...(grounding ? { questGrounding: grounding } : {}),
    ...(acceptedFacts ? { acceptedFacts } : {}),
    ...considerationState(payload),
    ...personalTimingState(payload),
  };

  /** @type {Record<string, object>} */
  const questions = {
    parts_integrate_coherently: {
      type: "noul",
      instructions:
        `${isPersonalPayload(payload) ? PERSONAL_TIMING_LEAD : ""}Do the ideas in \`pathway.parts\` and \`pathway.combinedMechanism\` connect into a concrete, workable end-to-end process without unexplained gaps?`,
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
    combined_introduces_far_future_claim: {
      type: "noul",
      instructions:
        "Does `pathway.combinedMechanism` depend on any capability in `farFutureNotReady` that is NOT already settled by a part with `individualAssessment: feasible_in_year`, `rdOutcome: succeeded_via_extra_rd`, `questGrounding` unlocks, or `acceptedFacts`?",
      criteria: {
        true: "Requires an unsettled `farFutureNotReady` capability (either an unhardened red part or a newly introduced claim in `combinedMechanism`) not overturned by `acceptedFacts` or `succeeded_via_extra_rd`.",
        false: "Does not depend on any unsettled `farFutureNotReady` capability; any hard part has `succeeded_via_extra_rd` or is backed by `acceptedFacts` or `questGrounding`.",
      },
    },
    combined_introduces_near_horizon_claim: {
      type: "noul",
      instructions:
        "Does `pathway.combinedMechanism` depend on any capability in `nearHorizonStretch` that is NOT already settled by a part with `individualAssessment: feasible_in_year`, `rdOutcome: succeeded_via_extra_rd`, `questGrounding` unlocks, or `acceptedFacts`?",
      criteria: {
        true: "Relies on an unsettled `nearHorizonStretch` capability not already overcome by `succeeded_via_extra_rd` or `acceptedFacts`.",
        false: "Does not introduce or depend on any unsettled `nearHorizonStretch` capability.",
      },
    },
    combined_scale_or_handoff_gap: {
      type: "noul",
      instructions:
        timingConsiderationLead(state) +
        "Does combining `pathway.parts` into `pathway.combinedMechanism` claim routine orchestration, throughput, cost, or a physical-to-digital handoff clearly beyond what `availableNow`, `questGrounding`, `acceptedFacts`, or parts with `succeeded_via_extra_rd` support?",
      criteria: {
        true: "Combining the parts creates an unverified scale leap, cost claim, or missing physical-to-digital handoff beyond demonstrated capability.",
        false: "Combined scale, orchestration, and handoffs are operationally realistic given `availableNow`, `acceptedFacts`, and the settled parts.",
      },
    },
    combined_supported_by_parts_or_available: {
      type: "noul",
      instructions:
        timingConsiderationLead(state) +
        "Are all technical capabilities required by `pathway.combinedMechanism` covered by the settled parts in `pathway.parts` (including parts with `feasible_in_year` or `succeeded_via_extra_rd`), `availableNow`, `questGrounding`, `acceptedFacts`, or mature everyday engineering?",
      criteria: {
        true: "Every required technical capability is already covered by settled/R&D-succeeded parts, `availableNow`, `questGrounding`, `acceptedFacts`, or mature everyday engineering.",
        false: "Introduces an unverified frontier capability not covered by settled parts, `availableNow`, `questGrounding`, `acceptedFacts`, or mature everyday engineering.",
      },
    },
  };

  if (rules || briefing || grounding) {
    questions.violates_hard_limit = {
      type: "noul",
      instructions:
        "Does `pathway.combinedMechanism` directly violate an explicit ban, law, ration, or stated 'cannot / not yet possible / Honest limits' prohibition in `questRules`, `questBriefing`, or `questGrounding`?",
      criteria: {
        true: "Directly contradicts an explicit prohibition, ban, or stated hard limit in `questRules`, `questBriefing`, or `questGrounding`.",
        false: "Does not contradict any explicit prohibition or hard limit in the quest texts.",
      },
    };
  }

  if (farShortlist.length >= 2) {
    questions.blocking_far_future_milestone = {
      type: "choice",
      instructions:
        "Which milestone in `farFutureNotReady.milestones` most closely represents the not-yet-ready capability `pathway.combinedMechanism` depends on?",
      criteria: buildMilestoneChoiceCriteria(farShortlist),
    };
  }
  if (nearShortlist.length >= 2) {
    questions.blocking_near_horizon_milestone = {
      type: "choice",
      instructions:
        "Which milestone in `nearHorizonStretch.milestones` most closely represents the near-horizon stretch capability `pathway.combinedMechanism` depends on?",
      criteria: buildMilestoneChoiceCriteria(nearShortlist),
    };
  }

  return {
    state,
    questions,
    meta: {
      year,
      hasRdSuccess,
      needsBridge,
      milestoneById: buckets.milestoneById,
      farShortlistIds: farShortlist.map((m) => m.id),
      nearShortlistIds: nearShortlist.map((m) => m.id),
    },
  };
}

/**
 * Deterministic truth table for `assess-pathway-feasibility` (hybrid).
 * @param {Record<string, object>} answers
 * @param {object} [payload]
 * @param {object} [meta]
 */
export function decideAssessPathwayFeasibility(answers = {}, payload = {}, meta = {}) {
  const year = Number(meta?.year ?? payload?.year) || 2026;
  const integrates = noulVal(answers, "parts_integrate_coherently");
  const contradicts = noulVal(answers, "parts_contradict");
  const impossible = noulVal(answers, "combined_physically_impossible");
  const violatesLimit = noulVal(answers, "violates_hard_limit");
  const introducesFarFuture = noulVal(answers, "combined_introduces_far_future_claim");
  const introducesNearHorizon = noulVal(answers, "combined_introduces_near_horizon_claim");
  const scaleOrHandoffGap = noulVal(answers, "combined_scale_or_handoff_gap");
  const supported = noulVal(answers, "combined_supported_by_parts_or_available");
  const needsBridge = Boolean(meta?.needsBridge ?? payload?.pathway?.needsBridge);
  const hasRdSuccess = Boolean(
    meta?.hasRdSuccess ??
      (Array.isArray(payload?.pathway?.ingredients) &&
        payload.pathway.ingredients.some((i) => Number(i?.rdBoost?.factor) > 1))
  );

  let opt = PATHWAY_TIMING_OPTIONS.unlisted_needs_rd_or_case;
  let reason = `Combined claim outside our capability bank for ${year} — roll R&D or add a factual case`;
  let citedMilestone = null;

  if (impossible !== null && impossible >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.not_possible;
    reason = opt.label;
  } else if (violatesLimit !== null && violatesLimit >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.blocked_by_rules;
    reason = opt.label;
  } else if (contradicts !== null && contradicts >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.contradictory_parts;
    reason = opt.label;
  } else if (introducesFarFuture !== null && introducesFarFuture >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.too_early;
    citedMilestone = resolveCitedMilestone(
      answers,
      "blocking_far_future_milestone",
      meta?.milestoneById,
      meta?.farShortlistIds
    );
    reason = formatCitedReason("Combined pathway too early — relies on", citedMilestone, opt.label);
  } else if (introducesNearHorizon !== null && introducesNearHorizon >= THRESHOLDS.NOUL_YES) {
    opt = PATHWAY_TIMING_OPTIONS.near_horizon_stretch;
    citedMilestone = resolveCitedMilestone(
      answers,
      "blocking_near_horizon_milestone",
      meta?.milestoneById,
      meta?.nearShortlistIds
    );
    reason = formatCitedReason(
      "Combined near-horizon stretch — relies on",
      citedMilestone,
      opt.label,
      "; extra R&D can bridge it"
    );
  } else if (integrates !== null && integrates < THRESHOLDS.NOUL_NO) {
    opt = PATHWAY_TIMING_OPTIONS.thin_integration;
    reason = opt.label;
  } else if (scaleOrHandoffGap !== null && scaleOrHandoffGap >= THRESHOLDS.NOUL_YES) {
    opt = needsBridge
      ? PATHWAY_TIMING_OPTIONS.missing_handoff
      : PATHWAY_TIMING_OPTIONS.scale_not_ready;
    reason = opt.label;
  } else if (supported !== null && supported >= THRESHOLDS.NOUL_YES) {
    if (integrates !== null && integrates < THRESHOLDS.NOUL_YES) {
      opt = PATHWAY_TIMING_OPTIONS.thin_integration;
      reason = opt.label;
    } else if (needsBridge) {
      opt = PATHWAY_TIMING_OPTIONS.missing_handoff;
      reason = opt.label;
    } else if (hasRdSuccess) {
      opt = PATHWAY_TIMING_OPTIONS.rd_hardened_in_year;
      reason = opt.label;
    } else {
      opt = PATHWAY_TIMING_OPTIONS.coherent_in_year;
      reason = opt.label;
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
      reason = opt.label;
      citedMilestone = null;
    }
  }

  return {
    source: "typesafe",
    timing: {
      level: opt.level,
      pct: opt.pct,
      reasonCode: opt.code,
      reason,
      ...(citedMilestone
        ? {
            citedMilestone: {
              id: citedMilestone.id,
              label: citedMilestone.label,
              year: citedMilestone.year,
            },
          }
        : {}),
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
    ...(payload.briefing ? { questBriefing: clip(payload.briefing, JEV_BRIEFING_CAP) } : {}),
    ...(payload.grounding ? { questGrounding: clip(payload.grounding, JEV_GROUNDING_CAP) } : {}),
    ...(formatAcceptedFacts(payload) ? { acceptedFacts: formatAcceptedFacts(payload) } : {}),
    ...considerationState(payload),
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
        "Does `pathway` name a recognizable technology, tool, or practical approach and what it does?",
      criteria: {
        true: "Identifies recognizable components, people, or technologies and what they do — even briefly without detailed engineering specs.",
        false: "Empty, gibberish, a bare slogan, or only states a desired goal without naming any concrete tool, method, or action.",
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

  const personalQuest = roles.some((role) => PERSONAL_CRISIS_ROLES.includes(role));
  const person = personOf(payload);
  if (personalQuest && person) state.character = person;
  const considerationLead = state.activeConsiderations
    ? "Apply relevant `activeConsiderations` within `considerationScope` to access, costs and adoption. Score only present effects, including concrete preparation, not speculation or mere mention. "
    : "";
  for (const role of roles) {
    const meaning = personalQuest ? ` (${ROLE_DESCRIPTIONS[role] || role})` : "";
    questions[`role_${role}_effect`] = {
      type: "choice",
      instructions:
        considerationLead +
        `Considering \`mission\` and \`questYear\`, how does \`pathway\` affect the \`crisisMeters.${role}\` crisis meter${meaning}?`,
      criteria: {
        strong_relief: `Directly and substantially eases \`crisisMeters.${role}\` with a concrete, practical mechanism.`,
        partial_relief: `Provides meaningful partial or localized relief for \`crisisMeters.${role}\`, though incomplete in scope.`,
        no_effect: `Does not meaningfully ease or worsen \`crisisMeters.${role}\`, or does not address this dimension.`,
        worsens_pressure: `Actively worsens \`crisisMeters.${role}\` (for example by triggering public backlash, distrust, hazard, or displacement).`,
      },
    };
  }

  if (personalQuest) {
    questions.stance = {
      type: "choice",
      instructions: "Does this move need the employer to adopt, fund, or allow it?",
      criteria: {
        employer: "The move happens inside the job and needs the workplace.",
        independent: "The move does not need the employer's budget, brand, customers, or permission.",
        hybrid: "Their own move that still needs employer data, customers, brand, or a waiver.",
      },
    };
  }

  return {
    state,
    questions,
    meta: { roles, globalId, checkShare, checkEval, backlash: Boolean(needs.backlash), personalQuest },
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

  const stance = ["employer", "independent", "hybrid"].includes(choiceVal(answers, "stance"))
    ? choiceVal(answers, "stance")
    : "";
  return applyIndependentBuyInClamp({
    source: "typesafe",
    crisisDelta,
    crisisReasons,
    crisisReasonCodes,
    concerns: {},
    ...(stance ? { stance } : {}),
  }, roles);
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

  const rules = formatRules(payload.rules);
  const briefing = clip(payload.briefing, JEV_BRIEFING_CAP) || null;
  const grounding = clip(payload.grounding, JEV_GROUNDING_CAP) || null;

  const state = {
    questYear: year,
    claim: clip(payload.claim, 1600),
    assessments: {
      ...(timings.length ? { timings } : {}),
      ...(pathways.length ? { pathways } : {}),
    },
    ...(briefing ? { questBriefing: briefing } : {}),
    ...(rules ? { questRules: rules } : {}),
    ...(grounding ? { questGrounding: grounding } : {}),
  };

  /** @type {Record<string, object>} */
  const questions = {
    is_concrete_factual_case: {
      type: "noul",
      instructions:
        "Does `claim` state a concrete, specific real-world fact, product, demonstration, deployment, or performance metric rather than an opinion, wish, slogan, or brand-new invention pitch?",
      criteria: {
        true: "States a concrete, specific real-world product, demonstration, cost, deployment, or technical fact.",
        false: "Expresses an opinion, wish, vague speculation, or pitches a brand-new invention instead of stating a factual case.",
      },
    },
    is_physically_plausible: {
      type: "noul",
      instructions:
        "Is `claim` physically plausible in real-world engineering or science (not magic, fantasy, perpetual motion, teleportation, or physics-breaking sci-fi)?",
      criteria: {
        true: "Describes a physically plausible real-world engineering, scientific, or commercial capability.",
        false: "Relies on magic, fantasy, impossible physics, or obvious sci-fi impossibility.",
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
  };

  if (rules || briefing || grounding) {
    questions.violates_quest_lock = {
      type: "noul",
      instructions:
        "Does `claim` directly contradict an explicit ban, law, ration, or stated hard limit / 'Honest limits' prohibition in `questRules`, `questBriefing`, or `questGrounding`?",
      criteria: {
        true: "Directly contradicts an explicit prohibition, ban, or stated hard limit in `questRules`, `questBriefing`, or `questGrounding`.",
        false: "Does not contradict any explicit quest rule or hard limit (challenging general timeline assumptions is allowed).",
      },
    };
  }

  return { state, questions, meta: { hasAssessments: true } };
}

export function decideFactCheckArgument(answers = {}, _payload = {}, meta = {}) {
  if (!meta?.hasAssessments) {
    const opt = FACT_CHECK_OPTIONS.rejected_no_assessments;
    return { source: "typesafe", verdict: opt.verdict, reasonCode: opt.code, reason: opt.label };
  }

  const checkable = noulVal(answers, "is_concrete_factual_case");
  const plausible = noulVal(answers, "is_physically_plausible");
  const violatesLock = noulVal(answers, "violates_quest_lock");
  const relevant = noulVal(answers, "bears_on_assessment");

  let opt = FACT_CHECK_OPTIONS.accepted_verified;
  if (checkable === null || checkable < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_not_checkable;
  } else if (plausible !== null && plausible < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_implausible;
  } else if (violatesLock !== null && violatesLock >= THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_quest_lock;
  } else if (relevant === null || relevant < THRESHOLDS.NOUL_YES) {
    opt = FACT_CHECK_OPTIONS.rejected_irrelevant;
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
