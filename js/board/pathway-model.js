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
 * Pathway board document (future-forge.pathway-board/v2).
 * DOM-free. Fusion, wires, and forecast timing do not call a model.
 * Committed pathways, wires and roadblocks are the source of truth.
 */

import { TECHS } from "../data.js";
import { ideaItemRef } from "../idea-cards.js?v=deals-1";
import { semanticDigest } from "../semantic-digest.js";
import { scenarioMilestones } from "../ontology/index.js";
import { collectorInventionIsFree } from "../ontology/collector-ontology.js";
import { crisisMeterLevel } from "../sim/collapse.js";

export const PATHWAY_BOARD_SCHEMA = "future-forge.pathway-board/v2";
export const CONVERGENCE_FACTOR = 1.25;
export const RD_FACTORS = [0.75, 1, 1.5, 2];

const WORLDS = new Set(["bits", "atoms", "split", "plain"]);

export function rollRdFactor(rng = Math.random) {
  const i = Math.floor(Number(rng()) * RD_FACTORS.length);
  return RD_FACTORS[Math.max(0, Math.min(RD_FACTORS.length - 1, i))] ?? 1;
}

export function formatRdFactor(factor) {
  const n = Number(factor);
  if (!Number.isFinite(n)) return "1×";
  return `${Math.round(n * 100) / 100}×`;
}

export function isPathwayBoard(board) {
  return Boolean(board && board.schema === PATHWAY_BOARD_SCHEMA);
}

export function createPathwayBoard(opts = {}) {
  return {
    schema: PATHWAY_BOARD_SCHEMA,
    seq: 1,
    rev: 1,
    techTracks: {},
    useCases: {},
    pathways: {},
    wires: {},
    crises: {},
    challengers: {},
    arguments: {},
    concernsRoster: [],
    concernsSummoned: false,
    pathwayImpacts: {},
    paidEaseRoles: {},
    rules: Array.isArray(opts.rules) ? opts.rules.map((r) => ({ ...r })) : [],
    activeConsiderationIds: Array.isArray(opts.activeConsiderationIds)
      ? [...new Set(opts.activeConsiderationIds.map((id) => String(id || "").trim()).filter(Boolean))]
      : [],
  };
}

function clone(board) {
  return structuredClone(board);
}

// Projection never copies an envelope or authorization data onto the board.
export function ideaProvenance(row) {
  const itemRef = ideaItemRef(row?.itemRef);
  if (!itemRef) return row?.sharedArt ? { sharedArt: true } : {};
  // Only Workbench solutions may become a shared SIT/SCAMPER seed. Sparks
  // and Wish First also have receipt art, but are not remix parents.
  const workbenchItem = row.workbenchItem === true ||
    (row.author === "ai" && ["seed", "sit", "scamper"].includes(row.method));
  return workbenchItem ? { itemRef, workbenchItem: true } : { itemRef };
}

export function detachIdeaSource(row) {
  if (!row.itemRef && !row.sharedArt) return;
  delete row.itemRef;
  delete row.sharedArt;
  delete row.workbenchItem;
  row.artUrl = null;
  row.artPending = false;
  row.artId = null;
}

function bump(board) {
  board.rev = (Number(board.rev) || 0) + 1;
  return board;
}

function nextId(board, prefix) {
  const n = Number(board.seq) || 1;
  board.seq = n + 1;
  return `${prefix}-${n}`;
}

export function isUseCaseEarly(uc, questYear) {
  return Number(uc?.milestoneYear) > Number(questYear);
}

export function forecastWireState(uc, questYear) {
  return isUseCaseEarly(uc, questYear) ? "early" : "solid";
}

export function composePathwayHow(pathway) {
  const custom = String(pathway?.customHow || "").trim();
  if (custom) return custom;
  return (pathway?.ingredients || [])
    .map((ing) => String(ing.howText || "").trim())
    .filter(Boolean)
    .join("\n\n");
}

function clearWovenHow(pathway) {
  // Woven text names one ingredient set, so a changed set falls back to each idea.
  if (!pathway) return;
  pathway.customHow = "";
  pathway.pathwayTiming = null;
}

export function needsWholePathwayAssessment(pathway) {
  if (!pathway || typeof pathway !== "object") return false;
  return (pathway.ingredients?.length || 0) >= 2 || Boolean(String(pathway.customHow || "").trim());
}

export function needsBridgeWarning(pathway, enforceWorlds = true) {
  if (!enforceWorlds) return false;
  const worlds = (pathway?.ingredients || []).map((ing) => ing.world);
  const bits = worlds.includes("bits");
  const atoms = worlds.includes("atoms");
  const bridge = worlds.includes("split") || worlds.includes("plain");
  return Boolean(bits && atoms && !bridge);
}

function worldOf(value, fallback = "bits") {
  return WORLDS.has(value) ? value : fallback;
}

function pctToTimingLevel(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return "yellow";
  if (n >= 68) return "green";
  if (n >= 40) return "yellow";
  return "red";
}

function levelToDefaultPct(level) {
  if (level === "green") return 82;
  if (level === "red") return 22;
  return 55;
}

/**
 * Compute an individual idea/ingredient's effective feasibility, accounting for
 * fail-closed errors, future forecast milestones, beyond-forecasts caps, and per-idea R&D boosts.
 */
export function effectiveIngredientTiming(ing, useCases, questYear) {
  if (!ing || typeof ing !== "object") {
    return {
      timingLevel: "yellow",
      timingPct: 55,
      timingReason: "",
      early: false,
      beyondForecasts: false,
      pending: false,
      error: false,
      timingError: null,
      rdBoost: null,
    };
  }
  const rdBoost = ing.rdBoost && Number.isFinite(Number(ing.rdBoost.factor)) ? ing.rdBoost : null;
  if (ing.timingError) {
    const errText = String(ing.timingError || "Assessment unavailable — retry");
    return {
      timingLevel: "red",
      timingPct: 0,
      timingReason: errText,
      early: false,
      beyondForecasts: false,
      pending: false,
      error: true,
      timingError: errText,
      rdBoost,
    };
  }
  if (ing.timingPending) {
    return {
      timingLevel: ing.timingLevel || "yellow",
      timingPct: Number.isFinite(Number(ing.timingPct)) ? Number(ing.timingPct) : 55,
      timingReason: String(ing.timingReason || "").trim(),
      early: false,
      beyondForecasts: false,
      pending: true,
      error: false,
      timingError: null,
      rdBoost,
    };
  }

  let earlyYear = null;
  for (const id of ing.useCaseIds || []) {
    const uc = useCases?.[id];
    if (isUseCaseEarly(uc, questYear)) {
      const my = Number(uc.milestoneYear);
      if (earlyYear == null || my < earlyYear) earlyYear = my;
    }
  }
  if (
    ing.linkedMilestoneYear != null &&
    Number(ing.linkedMilestoneYear) > Number(questYear)
  ) {
    const my = Number(ing.linkedMilestoneYear);
    if (earlyYear == null || my < earlyYear) earlyYear = my;
  }

  let early = earlyYear != null;
  let beyondForecasts = Boolean(ing.beyondForecasts);
  let level = ing.timingLevel || "yellow";
  let pct = Number.isFinite(Number(ing.timingPct))
    ? Number(ing.timingPct)
    : levelToDefaultPct(level);
  let reason = String(ing.timingReason || "").trim();

  if (beyondForecasts) {
    level = "red";
    pct = 18;
    reason =
      String(ing.gapReason || ing.timingReason || "").trim() ||
      "Beyond known forecasts or honest limits for this technology.";
  } else if (early) {
    level = "red";
    pct = 20;
    reason = `Too early in ${questYear} — relies on ~${earlyYear} forecast`;
  } else if (ing.timingFailed) {
    return {
      timingLevel: null,
      timingPct: null,
      timingReason:
        String(ing.timingReason || "").trim() ||
        "Feasibility check failed. Try again in a moment.",
      early: false,
      beyondForecasts: false,
      pending: false,
      failed: true,
      error: false,
      timingError: null,
      rdBoost,
    };
  }

  if (rdBoost) {
    const factor = Number(rdBoost.factor);
    pct = Math.max(5, Math.min(99, Math.round(pct * factor)));
    level = pctToTimingLevel(pct);
    if (factor > 1 && level !== "red") {
      early = false;
      beyondForecasts = false;
    }
  } else {
    pct = Math.max(5, Math.min(99, Math.round(pct)));
  }

  return {
    timingLevel: level,
    timingPct: pct,
    timingReason: reason,
    early,
    beyondForecasts,
    pending: false,
    error: false,
    timingError: null,
    rdBoost,
  };
}

export function ingredientTechStatus(ing) {
  if (!ing || typeof ing !== "object") return "plain";
  const explicit = String(ing.techStatus || "");
  if (
    explicit === "committed" ||
    explicit === "unbound" ||
    explicit === "proposed" ||
    explicit === "plain"
  ) {
    return explicit;
  }
  return ing.techId ? "committed" : "plain";
}

export function ingredientHasUncommittedTech(ing) {
  const status = ingredientTechStatus(ing);
  return status === "unbound" || status === "proposed";
}

export function selectedIngredientUseCaseIds(ing, useCases) {
  const ids = ing.useCaseIds || [];
  // Older boards put the inferred use case directly in useCaseIds.
  const inferredId = ing.backcastUseCaseId === undefined && ing.linkedMilestoneId
    ? ids.find((id) => useCases?.[id]?.milestoneId === ing.linkedMilestoneId)
    : ing.backcastUseCaseId;
  return ids.filter((id) => id !== inferredId);
}

/**
 * Effective whole-pathway feasibility timing.
 * - Unedited 1-idea pathways mirror that idea's effectiveIngredientTiming (including per-idea R&D).
 * - Multi-idea or edited-mechanism pathways use `pathway.pathwayTiming` (the whole-pathway verdict)
 *   when present, with Convergence (×1.25) and legacy pathway R&D applied on top.
 * - Until that pathway verdict exists, the combination stays pending. Ingredient colors are not folded together.
 * - Fail-closed errors on any ingredient or on `pathwayTiming.error` surface explicitly for retry.
 */
export function effectiveTiming(pathway, useCases, questYear) {
  const ings = pathway?.ingredients || [];
  const ingTimings = ings.map((ing) => ({
    ing,
    eff: effectiveIngredientTiming(ing, useCases, questYear),
  }));

  const erroredHit = ingTimings.find(({ eff }) => eff.error);
  if (erroredHit) {
    return {
      timingLevel: "red",
      timingPct: 0,
      early: false,
      beyondForecasts: false,
      pending: false,
      error: true,
      timingError: erroredHit.eff.timingError,
      timingReason: erroredHit.eff.timingError,
    };
  }
  const beyondHit = ingTimings.find(({ eff }) => eff.beyondForecasts && eff.timingLevel === "red");
  if (beyondHit) {
    return {
      timingLevel: "red",
      timingPct: beyondHit.eff.timingPct,
      early: false,
      beyondForecasts: true,
      pending: false,
      timingReason: beyondHit.eff.timingReason,
    };
  }
  const earlyHit = ingTimings.find(({ eff }) => eff.early && eff.timingLevel === "red");
  if (earlyHit) {
    return {
      timingLevel: "red",
      timingPct: earlyHit.eff.timingPct,
      early: true,
      beyondForecasts: false,
      pending: false,
      timingReason: earlyHit.eff.timingReason,
    };
  }

  const anyIngPending = ingTimings.some(({ eff }) => eff.pending);
  const rdFactor = Number(pathway?.rdBoost?.factor);
  const hasRd = Number.isFinite(rdFactor) && rdFactor !== 1;
  const hasConv = Array.isArray(pathway?.convergences) && pathway.convergences.length > 0;

  const pwTiming = pathway?.pathwayTiming;
  if (needsWholePathwayAssessment(pathway) && pwTiming && typeof pwTiming === "object") {
    if (pwTiming.error) {
      const errText = String(pwTiming.error || "Assessment unavailable — retry");
      return {
        timingLevel: "red",
        timingPct: 0,
        early: false,
        beyondForecasts: false,
        pending: false,
        error: true,
        timingError: errText,
        timingReason: errText,
        isWholePathway: true,
      };
    }
    const pending = Boolean(pwTiming.pending) || anyIngPending;
    if (pending) {
      return {
        timingLevel: "yellow",
        timingPct: Number.isFinite(Number(pwTiming.pct)) ? Math.round(Number(pwTiming.pct)) : 55,
        early: false,
        beyondForecasts: false,
        pending: true,
        timingReason: "",
        isWholePathway: true,
      };
    }
    if (pwTiming.failed) {
      return {
        timingLevel: null,
        timingPct: null,
        early: false,
        beyondForecasts: false,
        pending: false,
        failed: true,
        timingReason:
          String(pwTiming.reason || "").trim() ||
          "Feasibility check failed. Try again in a moment.",
        isWholePathway: true,
      };
    }
    let level =
      pwTiming.level === "green" || pwTiming.level === "yellow" || pwTiming.level === "red"
        ? pwTiming.level
        : "yellow";
    let pct = Number.isFinite(Number(pwTiming.pct))
      ? Number(pwTiming.pct)
      : levelToDefaultPct(level);
    if (hasConv) pct *= CONVERGENCE_FACTOR;
    if (hasRd) pct *= rdFactor;
    pct = Math.max(5, Math.min(99, Math.round(pct)));
    if ((hasConv || hasRd) && level !== "red") {
      level = pctToTimingLevel(pct);
    } else if (hasRd && rdFactor < 1 && pct < 40) {
      level = "red";
    } else if ((hasConv || (hasRd && rdFactor > 1)) && level === "red" && pct >= 45) {
      level = pctToTimingLevel(pct);
    }
    return {
      timingLevel: level,
      timingPct: pct,
      early: false,
      beyondForecasts: false,
      pending: false,
      timingReason: String(pwTiming.reason || "").trim(),
      isWholePathway: true,
    };
  }

  if (ingTimings.length === 1 && !String(pathway?.customHow || "").trim()) {
    const solo = ingTimings[0].eff;
    if (solo.failed) {
      return {
        timingLevel: null,
        timingPct: null,
        early: false,
        beyondForecasts: false,
        pending: false,
        failed: true,
        timingReason: solo.timingReason,
        isWholePathway: false,
      };
    }
    let level = solo.timingLevel || "yellow";
    let pct = solo.timingPct;
    if (pct != null) {
      if (hasConv) pct *= CONVERGENCE_FACTOR;
      if (hasRd) pct *= rdFactor;
      pct = Math.max(5, Math.min(99, Math.round(pct)));
      if ((hasConv || hasRd) && level !== "red") {
        level = pctToTimingLevel(pct);
      } else if (hasRd && rdFactor < 1 && pct < 40) {
        level = "red";
      } else if ((hasConv || (hasRd && rdFactor > 1)) && level === "red" && pct >= 45) {
        level = pctToTimingLevel(pct);
      }
    }
    return {
      timingLevel: solo.pending && level !== "red" ? "yellow" : level,
      timingPct: pct,
      early: false,
      beyondForecasts: false,
      pending: solo.pending,
      timingReason: solo.timingReason,
      isWholePathway: false,
    };
  }

  if (needsWholePathwayAssessment(pathway)) {
    return {
      timingLevel: "yellow",
      timingPct: 55,
      early: false,
      beyondForecasts: false,
      pending: true,
      timingReason: "",
      isWholePathway: true,
    };
  }

  return {
    timingLevel: "yellow",
    timingPct: null,
    early: false,
    beyondForecasts: false,
    pending: anyIngPending,
    timingReason: "",
    isWholePathway: false,
  };
}

export function acceptedArgumentsForIngredient(board, ingredient) {
  if (!ingredient) return [];
  const out = [];
  const seen = new Set();
  for (const id of ingredient.argumentIds || []) {
    const a = board?.arguments?.[id];
    if (a && a.verdict === "accept" && a.claim && !seen.has(a.claim)) {
      seen.add(a.claim);
      out.push(a.claim);
    }
  }
  for (const a of ingredient.arguments || []) {
    if (a && a.verdict === "accept" && a.claim && !seen.has(a.claim)) {
      seen.add(a.claim);
      out.push(a.claim);
    }
  }
  return out;
}

/**
 * Accepted cases that may move this ingredient's own feasibility:
 * the ingredient's cases plus pathway-wide cases. Sibling ingredients' cases stay out.
 */
export function acceptedArgumentsAffectingIngredient(board, pathway, ingredient) {
  if (!board || !ingredient) return [];
  const out = [];
  const seen = new Set();
  const push = (claim) => {
    const text = String(claim || "").trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };
  for (const claim of acceptedArgumentsForIngredient(board, ingredient)) push(claim);
  for (const id of pathway?.argumentIds || []) {
    const a = board.arguments?.[id];
    if (a?.verdict === "accept") push(a.claim);
  }
  return out;
}

function ensureIdList(owner, key) {
  if (!owner) return [];
  if (!Array.isArray(owner[key])) owner[key] = [];
  return owner[key];
}

export function argumentsForPathway(board, pathway) {
  if (!board || !pathway) return [];
  const out = [];
  const seen = new Set();
  for (const ing of pathway.ingredients || []) {
    for (const id of ing?.argumentIds || []) {
      if (seen.has(id)) continue;
      const a = board.arguments?.[id];
      if (!a) continue;
      seen.add(id);
      out.push({ ...a, inheritedFromIngredientId: ing.id, inheritedFromTitle: ing.title || "" });
    }
  }
  for (const id of pathway.argumentIds || []) {
    if (seen.has(id)) continue;
    const a = board.arguments?.[id];
    if (!a) continue;
    seen.add(id);
    out.push({ ...a });
  }
  return out;
}

export function acceptedArgumentsForPathway(board, pathway) {
  if (!board || !pathway) return [];
  const out = [];
  const seen = new Set();
  for (const a of argumentsForPathway(board, pathway)) {
    if (a && a.verdict === "accept" && a.claim && !seen.has(a.claim)) {
      seen.add(a.claim);
      out.push(a.claim);
    }
  }
  return out;
}

/**
 * Collect settled ingredient timing judgments and settled pathway crisis-score
 * reasons for `fact-check-argument`, putting `focusPathwayId` first so the
 * pathway the player is arguing for is never truncated out.
 *
 * @param {object|null|undefined} board
 * @param {string|null} [focusPathwayId]
 * @param {{ focusIngredientId?: string|null }} [opts]
 * @returns {{ timings: object[], pathways: object[] }}
 */
export function settledPathwayAssessments(board, focusPathwayId = null, opts = {}) {
  if (!isPathwayBoard(board)) return { timings: [], pathways: [] };
  const focusIngredientId = opts?.focusIngredientId || null;
  const allPathways = Object.values(board.pathways || {});
  allPathways.sort((a, b) => {
    if (focusPathwayId) {
      if (a.id === focusPathwayId && b.id !== focusPathwayId) return -1;
      if (b.id === focusPathwayId && a.id !== focusPathwayId) return 1;
    }
    return (Number(a.createdOrder) || 0) - (Number(b.createdOrder) || 0);
  });

  const timings = [];
  const pathways = [];
  const seenFp = new Set();

  for (const pw of allPathways) {
    const howFallback = composePathwayHow(pw);
    const orderedIngs = [...(pw.ingredients || [])];
    if (focusIngredientId) {
      orderedIngs.sort((a, b) => {
        if (a.id === focusIngredientId && b.id !== focusIngredientId) return -1;
        if (b.id === focusIngredientId && a.id !== focusIngredientId) return 1;
        return 0;
      });
    }
    const pushPwTiming = () => {
      const pwTiming = pw.pathwayTiming;
      if (
        pwTiming &&
        !pwTiming.pending &&
        !pwTiming.error &&
        (pwTiming.level === "red" || pwTiming.level === "yellow" || pwTiming.level === "green")
      ) {
        timings.push({
          tileId: pw.id,
          techId: null,
          howText: String(howFallback || "").slice(0, 400),
          level: pwTiming.level,
          reason: String(pwTiming.reason || "").slice(0, 400),
        });
      }
    };
    if (!focusIngredientId) pushPwTiming();
    for (const ing of orderedIngs) {
      if (ing.timingPending || ing.timingError) continue;
      const level = ing.timingLevel;
      if (level !== "red" && level !== "yellow" && level !== "green") continue;
      timings.push({
        tileId: ing.id,
        techId: ing.techId || null,
        howText: String(ing.howText || howFallback || "").slice(0, 400),
        level,
        reason: String(ing.timingReason || "").slice(0, 400),
      });
    }
    if (focusIngredientId) pushPwTiming();

    const fp = pathwayContentFingerprint(pw, board);
    if (seenFp.has(fp)) continue;
    seenFp.add(fp);
    const impact = board.pathwayImpacts?.[fp];
    if (!impact) continue;
    const crisisReasons = {};
    for (const [role, reason] of Object.entries(impact.crisisReasons || {})) {
      if (isImpactRolePending(impact, role)) continue;
      const text = String(reason || "").trim();
      if (text) crisisReasons[role] = text.slice(0, 280);
    }
    if (!Object.keys(crisisReasons).length) continue;
    pathways.push({
      fingerprint: fp,
      inventionIds: (pw.ingredients || []).map((ing) => ing.id),
      crisisReasons,
    });
  }

  return {
    timings: timings.slice(0, 8),
    pathways: pathways.slice(0, 4),
  };
}

// Only the player's choices belong here. In particular, a timing assessment can
// add or replace an inferred use case without the player editing the invention.
const DESIGN_VERSION = "pathway-design-v1";

export function pathwayDesignFingerprint(pathway, board = null) {
  const parts = (pathway?.ingredients || [])
    .map((ing) => [
      ing.id,
      ing.techId || "",
      String(ing.howText || "").trim(),
      selectedIngredientUseCaseIds(ing, board?.useCases).sort(),
    ])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const claims = acceptedArgumentsForPathway(board, pathway).sort();
  const digest = semanticDigest(DESIGN_VERSION, [
    parts,
    String(pathway?.customHow || "").trim(),
    claims,
  ]);
  return `${DESIGN_VERSION}:${digest}`;
}

function hasDesignFingerprint(ch) {
  return String(ch?.posedAgainstFingerprint || "").startsWith(`${DESIGN_VERSION}:sha256:`);
}

export function challengerDesignChanged(ch, pathway, board = null) {
  if (!pathway) return false;
  // A caller without the board cannot resolve claim verdicts or legacy inferred
  // use cases. Don't mistake that missing context for the player removing them.
  const missingContext = !board && (pathway.argumentIds?.length || pathway.ingredients?.some(
    (ing) => ing.argumentIds?.length || (ing.backcastUseCaseId === undefined && ing.linkedMilestoneId)
  ));
  if (hasDesignFingerprint(ch) && !missingContext) {
    return ch.posedAgainstFingerprint !== pathwayDesignFingerprint(pathway, board);
  }
  // Old impact digests included assessments and cannot establish a revision.
  const how = String(ch?.posedHowText || "").trim();
  return Boolean(how) && how !== composePathwayHow(pathway);
}

function pathwayImpactPayload(pathway, board) {
  const parts = (pathway?.ingredients || [])
    .map((ing) => [
      ing.id,
      ing.techId || "",
      String(ing.howText || "").trim(),
      ing.timingLevel || "",
      ing.rdBoost?.factor || null,
      ing.useCaseIds || [],
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const acceptedClaims = board
    ? acceptedArgumentsForPathway(board, pathway)
    : [
        ...(pathway?.argumentIds || []),
        ...(pathway?.ingredients || []).flatMap((ing) => ing?.argumentIds || []),
      ];
  return [
    parts,
    String(pathway?.customHow || ""),
    acceptedClaims,
    pathway?.rdBoost?.factor || null,
    pathway?.pathwayTiming?.level || "",
  ];
}

export function pathwayContentFingerprint(pathway, board = null) {
  return semanticDigest("pathway-content-v1", pathwayImpactPayload(pathway, board));
}

// Continue calls this before replacing the saved forecast IDs with the live set.
// Only move an exact match for the saved design, timing and active forecasts.
function migrateSavedFingerprints(board) {
  const ids = Array.isArray(board.activeConsiderationIds)
    ? [...new Set(board.activeConsiderationIds.map((id) => String(id || "").trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
    : [];
  if (ids.length && board.pathwayImpacts) {
    for (const pathway of Object.values(board.pathways)) {
      const payload = pathwayImpactPayload(pathway, board);
      const oldKey = semanticDigest("pathway-content-v1", [...payload, ids]);
      if (!board.pathwayImpacts[oldKey]) continue;
      const key = semanticDigest("pathway-content-v1", payload);
      // A dated result already uses the new cache; never replace it with an
      // older, undated score if a previous design or forecast set recurs.
      if (board.pathwayImpacts[key]?.assessedYear == null) {
        board.pathwayImpacts[key] = board.pathwayImpacts[oldKey];
      }
      delete board.pathwayImpacts[oldKey];
    }
  }
  for (const ch of Object.values(board.challengers || {})) {
    const pathway = board.pathways[ch.pathwayId];
    if (!pathway || hasDesignFingerprint(ch)) continue;
    // Preserve demonstrable text edits. Otherwise start tracking further edits
    // from the restored design, not the old timing-dependent digest.
    if (!challengerDesignChanged(ch, pathway, board)) {
      ch.posedAgainstFingerprint = pathwayDesignFingerprint(pathway, board);
    }
  }
  return board;
}

export function addTechTrack(board, techId) {
  const next = clone(board);
  const id = String(techId || "");
  if (!id) return next;
  if (!next.techTracks[id]) {
    const maxOrder = Object.values(next.techTracks).reduce(
      (m, t) => Math.max(m, Number(t?.addedOrder) || 0),
      0
    );
    next.techTracks[id] = {
      techId: id,
      addedOrder: maxOrder + 1,
      chartOpen: false,
      activeMilestoneIds: [],
      collectorCardIds: [],
    };
  }
  return bump(next);
}

export function removeTechTrack(board, techId) {
  const next = clone(board);
  const id = String(techId || "");
  if (!next.techTracks[id]) return next;
  delete next.techTracks[id];
  const usedUcIds = new Set();
  for (const pw of Object.values(next.pathways || {})) {
    for (const ing of pw.ingredients || []) {
      for (const ucId of ing.useCaseIds || []) usedUcIds.add(ucId);
    }
  }
  for (const [ucId, uc] of Object.entries(next.useCases || {})) {
    if (uc.techId === id && !usedUcIds.has(ucId)) {
      delete next.useCases[ucId];
    }
  }
  return bump(next);
}

export function setChartOpen(board, techId, open) {
  const next = addTechTrack(board, techId);
  next.techTracks[techId].chartOpen = Boolean(open);
  return next;
}

/**
 * Deal a single use case from a milestone into Lane 2 and activate its backing
 * milestone on Lane 1. Copies milestone status; never rewrites it.
 */
export function dealUseCase(board, techId, milestone, useCase) {
  const next = addTechTrack(board, techId);
  const ms = milestone || {};
  const uc = useCase || {};
  const msId = String(ms.id || "");
  const track = next.techTracks[techId];
  if (msId && !track.activeMilestoneIds.includes(msId)) track.activeMilestoneIds.push(msId);
  if (ms.collectorCardId && !track.collectorCardIds.includes(ms.collectorCardId)) {
    track.collectorCardIds.push(ms.collectorCardId);
  }
  const id = String(uc.id || nextId(next, "uc"));
  if (!next.useCases[id]) {
    next.useCases[id] = {
      id,
      techId,
      milestoneId: msId || null,
      milestoneLabel: String(ms.label || "").slice(0, 120),
      milestoneYear: Number(ms.year) || 2026,
      milestoneStatus: ms.status === "reached" ? "reached" : "predicted",
      title: String(uc.title || "Use case").slice(0, 80),
      blurb: String(uc.blurb || "").slice(0, 280),
      world: worldOf(uc.world, "bits"),
      origin: uc.origin || ms.origin || "catalog",
      collectorCardId: ms.collectorCardId || null,
    };
  }
  return bump(next);
}

/**
 * Deal a milestone's use cases into Lane 2. Copies status; never rewrites it.
 */
export function dealMilestone(board, techId, milestone) {
  const next = addTechTrack(board, techId);
  const ms = milestone || {};
  const msId = String(ms.id || "");
  const track = next.techTracks[techId];
  if (msId && !track.activeMilestoneIds.includes(msId)) track.activeMilestoneIds.push(msId);
  if (ms.collectorCardId && !track.collectorCardIds.includes(ms.collectorCardId)) {
    track.collectorCardIds.push(ms.collectorCardId);
  }
  for (const uc of ms.useCases || []) {
    const id = String(uc.id || nextId(next, "uc"));
    if (next.useCases[id]) continue;
    next.useCases[id] = {
      id,
      techId,
      milestoneId: msId,
      milestoneLabel: String(ms.label || "").slice(0, 120),
      milestoneYear: Number(ms.year) || 2026,
      milestoneStatus: ms.status === "reached" ? "reached" : "predicted",
      title: String(uc.title || "Use case").slice(0, 80),
      blurb: String(uc.blurb || "").slice(0, 280),
      world: worldOf(uc.world, "bits"),
      origin: uc.origin || "catalog",
      collectorCardId: ms.collectorCardId || null,
    };
  }
  return bump(next);
}

/** Deal the same exact bank grant on every freshly seeded board. */
export function seedScenarioMilestones(board, mission, bank, year) {
  const milestones = scenarioMilestones(mission, bank, year);
  if (!milestones.length) return board;
  return milestones.reduce((next, { techId, milestone }) =>
    dealMilestone(next, techId, milestone), migrateToPathwayBoard(board));
}

/**
 * Un-deal a milestone from Lane 1 & remove its unused Use Cases from Lane 2.
 * Preserves any Use Case already attached to a Pathway ingredient.
 */
export function undealMilestone(board, techId, milestoneId) {
  const next = clone(board);
  const track = next.techTracks?.[techId];
  const msId = String(milestoneId || "");
  if (!track || !msId) return next;

  const usedUcIds = new Set();
  for (const pw of Object.values(next.pathways || {})) {
    for (const ing of pw.ingredients || []) {
      for (const ucId of ing.useCaseIds || []) usedUcIds.add(ucId);
    }
  }

  let keptAny = false;
  for (const [ucId, uc] of Object.entries(next.useCases || {})) {
    if (uc.techId === techId && uc.milestoneId === msId) {
      if (usedUcIds.has(ucId)) {
        keptAny = true;
      } else {
        delete next.useCases[ucId];
      }
    }
  }
  if (!keptAny) {
    track.activeMilestoneIds = (track.activeMilestoneIds || []).filter((id) => id !== msId);
  }
  return bump(next);
}

export function removeUseCase(board, useCaseId) {
  const next = clone(board);
  const uc = next.useCases?.[useCaseId];
  if (!uc) return next;
  delete next.useCases[useCaseId];
  for (const pw of Object.values(next.pathways || {})) {
    for (const ing of pw.ingredients || []) {
      if (Array.isArray(ing.useCaseIds)) {
        ing.useCaseIds = ing.useCaseIds.filter((id) => id !== useCaseId);
      }
      if (ing.backcastUseCaseId === useCaseId) ing.backcastUseCaseId = null;
    }
  }
  if (uc.techId && uc.milestoneId && next.techTracks[uc.techId]) {
    const stillHasSibling = Object.values(next.useCases).some(
      (other) => other.techId === uc.techId && other.milestoneId === uc.milestoneId
    );
    if (!stillHasSibling) {
      next.techTracks[uc.techId].activeMilestoneIds = (
        next.techTracks[uc.techId].activeMilestoneIds || []
      ).filter((id) => id !== uc.milestoneId);
    }
  }
  return bump(next);
}

export function addCustomUseCase(board, partial = {}) {
  const next = partial.techId ? addTechTrack(board, partial.techId) : clone(board);
  let id = nextId(next, "uc-custom");
  while (next.useCases?.[id]) id = nextId(next, "uc-custom");
  next.useCases[id] = {
    id,
    techId: String(partial.techId || ""),
    milestoneId: partial.milestoneId || null,
    milestoneLabel: String(partial.milestoneLabel || "Custom").slice(0, 120),
    milestoneYear: Number(partial.milestoneYear) || Number(partial.year) || 2026,
    milestoneStatus: partial.milestoneStatus === "predicted" ? "predicted" : "reached",
    title: String(partial.title || "Custom use case").slice(0, 80),
    blurb: String(partial.blurb || partial.title || "").slice(0, 280),
    world: worldOf(partial.world, "bits"),
    origin: "custom",
    collectorCardId: null,
  };
  return { board: bump(next), id };
}

function ingredientFrom(next, partial, useCases, pathwayId = null) {
  const id = partial.id || nextId(next, "ing");
  const ids = (partial.useCaseIds || []).map(String);
  const first = useCases[ids[0]];
  const techId = partial.techId !== undefined ? partial.techId : first?.techId ?? null;
  const explicitStatus = String(partial.techStatus || "");
  const techStatus =
    explicitStatus === "committed" ||
    explicitStatus === "unbound" ||
    explicitStatus === "proposed" ||
    explicitStatus === "plain"
      ? explicitStatus
      : techId
        ? "committed"
        : partial.needsTech
          ? "unbound"
          : "plain";
  const defaultWorld =
    techId || techStatus === "unbound" || techStatus === "proposed" ? "bits" : "plain";
  const argumentIds = [];
  for (const argId of Array.isArray(partial.argumentIds) ? partial.argumentIds : []) {
    const cleanId = String(argId || "");
    if (!cleanId || argumentIds.includes(cleanId)) continue;
    argumentIds.push(cleanId);
    if (next.arguments?.[cleanId]) {
      if (pathwayId) next.arguments[cleanId].pathwayId = pathwayId;
      next.arguments[cleanId].ingredientId = id;
    }
  }
  if (Array.isArray(partial.arguments) && partial.arguments.length) {
    next.arguments ||= {};
    for (const rawArg of partial.arguments) {
      if (!rawArg || !rawArg.claim) continue;
      const argId = String(rawArg.id || nextId(next, "arg"));
      next.arguments[argId] = {
        id: argId,
        pathwayId: pathwayId || rawArg.pathwayId || null,
        ingredientId: id,
        claim: String(rawArg.claim || "").slice(0, 400),
        verdict:
          rawArg.verdict === "accept"
            ? "accept"
            : rawArg.verdict === "pending"
              ? "pending"
              : "reject",
        reason: String(rawArg.reason || "").slice(0, 280),
        pending: Boolean(rawArg.pending || rawArg.verdict === "pending"),
      };
      if (!argumentIds.includes(argId)) argumentIds.push(argId);
    }
  }
  return {
    id,
    techId,
    techStatus,
    proposedTechId:
      partial.proposedTechId && !techId ? String(partial.proposedTechId) : null,
    useCaseIds: ids,
    backcastUseCaseId: partial.backcastUseCaseId,
    needsTimingAssess: partial.needsTimingAssess,
    title: String(partial.title || first?.title || "Invention").slice(0, 80),
    howText: String(partial.howText || first?.blurb || "").slice(0, 4000),
    world: worldOf(partial.world || first?.world, defaultWorld),
    artUrl: partial.artUrl || null,
    ...ideaProvenance(partial),
    artId: partial.artId ? String(partial.artId).slice(0, 140) : null,
    imagePrompt: partial.imagePrompt ? String(partial.imagePrompt).slice(0, 400) : "",
    artPending: Boolean(partial.artPending),
    timingPct: partial.timingPct ?? null,
    timingLevel: partial.timingLevel || null,
    timingReason: partial.timingReason || "",
    timingPending: Boolean(partial.timingPending),
    linkedMilestoneId: partial.linkedMilestoneId ? String(partial.linkedMilestoneId) : null,
    linkedMilestoneYear:
      partial.linkedMilestoneYear != null && Number.isFinite(Number(partial.linkedMilestoneYear))
        ? Number(partial.linkedMilestoneYear)
        : null,
    linkedMilestoneStatus:
      partial.linkedMilestoneStatus === "reached" || partial.linkedMilestoneStatus === "predicted"
        ? partial.linkedMilestoneStatus
        : null,
    linkedMilestoneLabel: partial.linkedMilestoneLabel
      ? String(partial.linkedMilestoneLabel).slice(0, 140)
      : "",
    beyondForecasts: Boolean(partial.beyondForecasts),
    gapReason: partial.gapReason ? String(partial.gapReason).slice(0, 400) : "",
    rdBoost:
      partial.rdBoost && Number.isFinite(Number(partial.rdBoost.factor))
        ? {
            id: String(partial.rdBoost.id || nextId(next, "rd")),
            factor: Number(partial.rdBoost.factor),
            label: String(partial.rdBoost.label || "R&D").slice(0, 80),
          }
        : null,
    argumentIds,
    collectorCardId: partial.collectorCardId || first?.collectorCardId || null,
  };
}

export function createPathway(board, partial = {}) {
  const next = clone(board);
  const id = partial.id || nextId(next, "pw");
  const maxOrder = Object.values(next.pathways).reduce(
    (m, p) => Math.max(m, Number(p?.createdOrder) || 0),
    0
  );
  const ingredient = ingredientFrom(next, partial, next.useCases, id);
  next.pathways[id] = {
    id,
    createdOrder: maxOrder + 1,
    ingredients: [ingredient],
    customHow: "",
    pathwayTiming: null,
    convergences: [],
    rdBoost: null,
    argumentIds: [],
  };
  return { board: bump(next), pathwayId: id, ingredientId: ingredient.id };
}

function ensureTrackInPlace(next, techId) {
  const id = String(techId || "");
  if (!id || next.techTracks[id]) return;
  const maxOrder = Object.values(next.techTracks).reduce(
    (m, t) => Math.max(m, Number(t?.addedOrder) || 0),
    0
  );
  next.techTracks[id] = {
    techId: id,
    addedOrder: maxOrder + 1,
    chartOpen: false,
    activeMilestoneIds: [],
    collectorCardIds: [],
  };
}

/**
 * Atomically mint 1 or more staged Workbench ingredient partials into a single
 * Pathway (single-ingredient or pre-fused multi-ingredient). Auto-adds any newly
 * introduced emTech tracks to Lane 1 and computes Convergence synergies.
 *
 * @param {object} board
 * @param {object[]} partials
 * @param {{ id?: string, customHow?: string }} [opts]
 */
export function mintStagedDraftsToPathway(board, partials = [], opts = {}) {
  const list = Array.isArray(partials) ? partials.filter(Boolean) : [];
  if (!list.length) {
    return { board: clone(board), ok: false, pathwayId: null, ingredientIds: [] };
  }
  const next = clone(board);
  const id = opts.id || nextId(next, "pw");
  const maxOrder = Object.values(next.pathways).reduce(
    (m, p) => Math.max(m, Number(p?.createdOrder) || 0),
    0
  );
  const ingredients = list.map((p) => {
    const ing = ingredientFrom(next, p, next.useCases, id);
    if (ing.techId) ensureTrackInPlace(next, ing.techId);
    for (const argId of ing.argumentIds || []) {
      if (next.arguments?.[argId]) next.arguments[argId].pathwayId = id;
    }
    return ing;
  });
  next.pathways[id] = {
    id,
    createdOrder: maxOrder + 1,
    ingredients,
    customHow: String(opts.customHow || "").slice(0, 4000),
    pathwayTiming: null,
    convergences: convergenceRows(ingredients),
    rdBoost: null,
    argumentIds: [],
  };
  return {
    board: bump(next),
    ok: true,
    pathwayId: id,
    ingredientIds: ingredients.map((ing) => ing.id),
  };
}

/**
 * Fuse 1 or more staged Workbench ingredient partials directly into an existing Pathway.
 * Auto-adds any newly introduced emTech tracks to Lane 1 and recomputes Convergences.
 *
 * @param {object} board
 * @param {string} pathwayId
 * @param {object[]} partials
 */
export function fuseDraftIntoPathway(board, pathwayId, partials = []) {
  const list = Array.isArray(partials) ? partials.filter(Boolean) : [];
  const next = clone(board);
  const target = next.pathways?.[pathwayId];
  if (!target || !list.length) {
    return { board: next, ok: false, pathwayId: null, ingredientIds: [] };
  }
  const added = list.map((p) => {
    const ing = ingredientFrom(next, p, next.useCases, pathwayId);
    if (ing.techId) ensureTrackInPlace(next, ing.techId);
    for (const argId of ing.argumentIds || []) {
      if (next.arguments?.[argId]) next.arguments[argId].pathwayId = pathwayId;
    }
    return ing;
  });
  target.ingredients = [...target.ingredients, ...added];
  clearWovenHow(target);
  target.convergences = convergenceRows(target.ingredients);
  return {
    board: bump(next),
    ok: true,
    pathwayId,
    ingredientIds: added.map((ing) => ing.id),
  };
}

export function removePathway(board, pathwayId) {
  const next = clone(board);
  if (!next.pathways?.[pathwayId]) return next;
  delete next.pathways[pathwayId];
  for (const [wireId, wire] of Object.entries(next.wires || {})) {
    if (wire.pathwayId === pathwayId) delete next.wires[wireId];
  }
  for (const [chId, ch] of Object.entries(next.challengers || {})) {
    if (ch.pathwayId === pathwayId) delete next.challengers[chId];
  }
  for (const [argId, arg] of Object.entries(next.arguments || {})) {
    if (arg.pathwayId === pathwayId) delete next.arguments[argId];
  }
  return refreshCrisisLamps(bump(next)).board;
}

/**
 * Identify items that were explored/considered but are not connected to the active causal chain:
 * - When at least one Pathway is wired to a Crisis: unplugged pathways, use cases not feeding
 *   a wired pathway, and tech tracks not feeding a wired pathway are unused.
 * - When Pathways exist but none are wired yet: all pathways stay; use cases and tech tracks
 *   not feeding any pathway are unused (keeping focusedTechId if no tech is referenced yet).
 * - When no Pathways exist yet: all dealt use cases stay; extra tech tracks with zero dealt
 *   use cases are unused (keeping focusedTechId or the first tech when nothing has use cases).
 *
 * @param {object|null|undefined} board
 * @param {{ focusedTechId?: string|null }} [opts]
 */
export function findUnusedItems(board, opts = {}) {
  if (!isPathwayBoard(board)) {
    return { techIds: [], useCaseIds: [], pathwayIds: [], count: 0 };
  }
  const wires = Object.values(board.wires || {});
  const pathways = Object.values(board.pathways || {});
  const useCases = Object.values(board.useCases || {});
  const techIds = Object.keys(board.techTracks || {});

  const keepPathwayIds =
    wires.length > 0
      ? new Set(wires.map((w) => w.pathwayId).filter((id) => Boolean(board.pathways?.[id])))
      : new Set(pathways.map((p) => p.id));

  const unusedPathwayIds = pathways
    .filter((p) => !keepPathwayIds.has(p.id))
    .map((p) => p.id);

  const wbIdeas = Array.isArray(opts.workbenchIdeas) ? opts.workbenchIdeas : [];

  const keepUseCaseIds = new Set();
  if (keepPathwayIds.size > 0) {
    for (const pwId of keepPathwayIds) {
      const pw = board.pathways?.[pwId];
      for (const ing of pw?.ingredients || []) {
        for (const ucId of ing.useCaseIds || []) {
          if (board.useCases?.[ucId]) keepUseCaseIds.add(ucId);
        }
      }
    }
  } else {
    for (const uc of useCases) keepUseCaseIds.add(uc.id);
  }
  for (const idea of wbIdeas) {
    for (const ucId of idea?.useCaseIds || []) {
      if (board.useCases?.[ucId]) keepUseCaseIds.add(ucId);
    }
  }

  const unusedUseCaseIds = useCases
    .filter((uc) => !keepUseCaseIds.has(uc.id))
    .map((uc) => uc.id);

  const keepTechIds = new Set();
  for (const pwId of keepPathwayIds) {
    const pw = board.pathways?.[pwId];
    for (const ing of pw?.ingredients || []) {
      if (ing.techId && board.techTracks?.[ing.techId]) keepTechIds.add(ing.techId);
      if (ing.proposedTechId && board.techTracks?.[ing.proposedTechId]) {
        keepTechIds.add(ing.proposedTechId);
      }
    }
  }
  for (const idea of wbIdeas) {
    if (idea?.techId && board.techTracks?.[idea.techId]) keepTechIds.add(idea.techId);
    if (idea?.proposedTechId && board.techTracks?.[idea.proposedTechId]) {
      keepTechIds.add(idea.proposedTechId);
    }
  }
  for (const ucId of keepUseCaseIds) {
    const uc = board.useCases?.[ucId];
    if (uc?.techId && board.techTracks?.[uc.techId]) keepTechIds.add(uc.techId);
  }
  // Never leave an unwired/early board with zero techs just because nothing has been wired yet.
  if (keepTechIds.size === 0 && wires.length === 0 && techIds.length > 0) {
    const fallback =
      opts.focusedTechId && board.techTracks?.[opts.focusedTechId]
        ? opts.focusedTechId
        : techIds[0];
    if (fallback) keepTechIds.add(fallback);
  }

  const unusedTechIds = techIds.filter((id) => !keepTechIds.has(id));
  const count = unusedTechIds.length + unusedUseCaseIds.length + unusedPathwayIds.length;
  return {
    techIds: unusedTechIds,
    useCaseIds: unusedUseCaseIds,
    pathwayIds: unusedPathwayIds,
    count,
  };
}

/**
 * Remove all unconnected items identified by `findUnusedItems`.
 * @param {object} board
 * @param {{ focusedTechId?: string|null }} [opts]
 */
export function pruneUnusedItems(board, opts = {}) {
  const unused = findUnusedItems(board, opts);
  if (!isPathwayBoard(board) || unused.count === 0) {
    return { board, removed: unused };
  }
  let next = clone(board);
  for (const pwId of unused.pathwayIds) {
    next = removePathway(next, pwId);
  }
  for (const ucId of unused.useCaseIds) {
    next = removeUseCase(next, ucId);
  }
  for (const techId of unused.techIds) {
    next = removeTechTrack(next, techId);
  }
  // Clean up orphan milestone flags on surviving tech tracks that no longer have dealt use cases.
  for (const track of Object.values(next.techTracks || {})) {
    if (!Array.isArray(track.activeMilestoneIds) || !track.activeMilestoneIds.length) continue;
    const liveMsIds = new Set(
      Object.values(next.useCases || {})
        .filter((uc) => uc.techId === track.techId && uc.milestoneId)
        .map((uc) => uc.milestoneId)
    );
    track.activeMilestoneIds = track.activeMilestoneIds.filter((id) => liveMsIds.has(id));
  }
  return { board: bump(next), removed: unused };
}

/**
 * True when two ingredients belong to genuinely synergistic emTech families
 * (via TECHS.pairs) or bridge distinct domains through a converter.
 */
export function pairConverges(a, b) {
  if (!a || !b || (a.id && b.id && a.id === b.id)) return false;
  if (!a.techId || !b.techId || a.techId === b.techId) return false;
  const techA = TECHS.find((t) => t.id === a.techId);
  const techB = TECHS.find((t) => t.id === b.techId);
  if (techA?.pairs?.includes(b.techId) || techB?.pairs?.includes(a.techId)) {
    return true;
  }
  if ((a.world === "split" && b.world !== "plain") || (b.world === "split" && a.world !== "plain")) {
    return true;
  }
  return false;
}

export function convergenceRows(ingredients) {
  const rows = [];
  const seenTechPairs = new Set();
  for (let i = 0; i < ingredients.length; i++) {
    for (let j = i + 1; j < ingredients.length; j++) {
      const a = ingredients[i];
      const b = ingredients[j];
      if (!pairConverges(a, b)) continue;
      const techPairKey = [a.techId, b.techId].sort().join("|");
      if (seenTechPairs.has(techPairKey)) continue;
      seenTechPairs.add(techPairKey);
      const techA = TECHS.find((t) => t.id === a.techId);
      const techB = TECHS.find((t) => t.id === b.techId);
      const nameA = techA?.name || a.title;
      const nameB = techB?.name || b.title;
      const pairKey = [a.id, b.id].sort().join("|");
      rows.push({
        pairKey,
        aId: a.id,
        bId: b.id,
        title: `${nameA} × ${nameB}`,
        reason: `Better ${nameA.toLowerCase()} makes ${nameB.toLowerCase()} more capable here, and demand from ${nameB.toLowerCase()} pulls ${nameA.toLowerCase()} forward.`,
        factor: CONVERGENCE_FACTOR,
      });
    }
  }
  return rows;
}

export function setPathwayConvergences(board, pathwayId, rows) {
  const next = clone(board);
  const pw = next.pathways?.[pathwayId];
  if (!pw) return next;
  pw.convergences = Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
  return bump(next);
}

export function fusePathways(board, targetId, sourceId) {
  const next = clone(board);
  const target = next.pathways[targetId];
  const source = next.pathways[sourceId];
  if (!target || !source || targetId === sourceId) return { board: next, ok: false };
  target.ingredients = [...target.ingredients, ...source.ingredients];
  target.convergences = convergenceRows(target.ingredients);
  clearWovenHow(target);
  if (!target.rdBoost && source.rdBoost) target.rdBoost = source.rdBoost;
  if (!next.arguments || typeof next.arguments !== "object") next.arguments = {};
  const targetArgIds = ensureIdList(target, "argumentIds");
  for (const argId of Array.isArray(source.argumentIds) ? source.argumentIds : []) {
    if (!targetArgIds.includes(argId)) targetArgIds.push(argId);
    if (next.arguments[argId]) next.arguments[argId].pathwayId = targetId;
  }
  for (const ing of source.ingredients || []) {
    for (const argId of ing?.argumentIds || []) {
      if (next.arguments[argId]) next.arguments[argId].pathwayId = targetId;
    }
  }
  delete next.pathways[sourceId];

  const existingTargets = new Set(
    Object.values(next.wires)
      .filter((w) => w.pathwayId === targetId)
      .map((w) => w.crisisId)
  );
  for (const [wireId, wire] of Object.entries(next.wires)) {
    if (wire.pathwayId !== sourceId) continue;
    if (existingTargets.has(wire.crisisId)) {
      delete next.wires[wireId];
    } else {
      next.wires[wireId] = { ...wire, pathwayId: targetId };
      existingTargets.add(wire.crisisId);
    }
  }
  for (const ch of Object.values(next.challengers)) {
    if (ch.pathwayId === sourceId) ch.pathwayId = targetId;
  }
  return { board: bump(next), ok: true, pathwayId: targetId };
}

export function unfuseIngredient(board, pathwayId, ingredientId) {
  const next = clone(board);
  const pathway = next.pathways[pathwayId];
  if (!pathway) return { board: next, ok: false };
  const index = pathway.ingredients.findIndex((ing) => ing.id === ingredientId);
  if (index < 0) return { board: next, ok: false };
  const [ing] = pathway.ingredients.splice(index, 1);
  clearWovenHow(pathway);
  pathway.convergences = convergenceRows(pathway.ingredients);
  const spawnedId = nextId(next, "pw");
  const maxOrder = Object.values(next.pathways).reduce(
    (m, p) => Math.max(m, Number(p?.createdOrder) || 0),
    0
  );
  next.pathways[spawnedId] = {
    id: spawnedId,
    createdOrder: maxOrder + 1,
    ingredients: [ing],
    customHow: "",
    pathwayTiming: null,
    convergences: [],
    rdBoost: null,
    argumentIds: [],
  };
  for (const argId of ing?.argumentIds || []) {
    if (next.arguments?.[argId]) next.arguments[argId].pathwayId = spawnedId;
  }
  if (!pathway.ingredients.length) {
    delete next.pathways[pathwayId];
    for (const [wireId, wire] of Object.entries(next.wires)) {
      if (wire.pathwayId === pathwayId) delete next.wires[wireId];
    }
    for (const [chId, ch] of Object.entries(next.challengers)) {
      if (ch.pathwayId === pathwayId) delete next.challengers[chId];
    }
  }
  return { board: bump(next), ok: true, pathwayId: spawnedId, ingredient: ing };
}

/**
 * Remove a single ingredient from a Pathway WITHOUT spawning a stray 1-part Pathway
 * on the board (used when returning an Idea card to the Workbench Ideas tray or moving
 * an Idea directly into another Pathway). If no ingredients remain, removes the Pathway
 * and its wires cleanly.
 *
 * @param {object} board
 * @param {string} pathwayId
 * @param {string} ingredientId
 */
export function detachIngredientFromPathway(board, pathwayId, ingredientId) {
  const next = clone(board);
  const pathway = next.pathways?.[pathwayId];
  if (!pathway) return { board: next, ok: false, ingredient: null, pathwayRemoved: false };
  const index = pathway.ingredients.findIndex((ing) => ing.id === ingredientId);
  if (index < 0) return { board: next, ok: false, ingredient: null, pathwayRemoved: false };
  const [ing] = pathway.ingredients.splice(index, 1);
  if (!pathway.ingredients.length) {
    delete next.pathways[pathwayId];
    for (const [wireId, wire] of Object.entries(next.wires || {})) {
      if (wire.pathwayId === pathwayId) delete next.wires[wireId];
    }
    for (const [chId, ch] of Object.entries(next.challengers || {})) {
      if (ch.pathwayId === pathwayId) delete next.challengers[chId];
    }
    for (const [argId, arg] of Object.entries(next.arguments || {})) {
      if (arg.pathwayId === pathwayId) delete next.arguments[argId];
    }
    return {
      board: refreshCrisisLamps(bump(next)).board,
      ok: true,
      ingredient: ing,
      pathwayRemoved: true,
    };
  }
  clearWovenHow(pathway);
  pathway.convergences = convergenceRows(pathway.ingredients);
  for (const argId of ing?.argumentIds || []) {
    if (!pathway.argumentIds?.includes(argId)) {
      delete next.arguments?.[argId];
    }
  }
  return {
    board: refreshCrisisLamps(bump(next)).board,
    ok: true,
    ingredient: ing,
    pathwayRemoved: false,
  };
}

export function setPathwayHow(board, pathwayId, text, { preserveIngredients = false } = {}) {
  const next = clone(board);
  const pathway = next.pathways[pathwayId];
  if (!pathway) return next;
  const trimmed = String(text || "").slice(0, 4000);
  if (!preserveIngredients && pathway.ingredients.length === 1 && !pathway.customHow) {
    detachIdeaSource(pathway.ingredients[0]);
    pathway.ingredients[0].howText = trimmed;
  } else {
    pathway.customHow = trimmed;
  }
  pathway.pathwayTiming = null;
  return bump(next);
}

export function setPathwayTiming(board, pathwayId, patch = {}) {
  const next = clone(board);
  const pathway = next.pathways?.[pathwayId];
  if (!pathway) return next;
  if (patch === null) {
    pathway.pathwayTiming = null;
    return bump(next);
  }
  const prev =
    pathway.pathwayTiming && typeof pathway.pathwayTiming === "object"
      ? pathway.pathwayTiming
      : {};
  pathway.pathwayTiming = {
    level: patch.level !== undefined ? patch.level : prev.level ?? null,
    pct: patch.pct !== undefined ? patch.pct : prev.pct ?? null,
    reason:
      patch.reason !== undefined
        ? String(patch.reason || "").slice(0, 400)
        : String(prev.reason || "").slice(0, 400),
    reasonCode:
      patch.reasonCode !== undefined
        ? patch.reasonCode
          ? String(patch.reasonCode).slice(0, 64)
          : null
        : prev.reasonCode ?? null,
    error:
      patch.error !== undefined
        ? patch.error
          ? String(patch.error).slice(0, 240)
          : null
        : prev.error ?? null,
    pending: patch.pending !== undefined ? Boolean(patch.pending) : Boolean(prev.pending),
    failed: patch.failed !== undefined ? Boolean(patch.failed) : Boolean(prev.failed),
    fingerprint:
      patch.fingerprint !== undefined ? String(patch.fingerprint || "") : prev.fingerprint || "",
  };
  return bump(next);
}

export function setIngredientHow(board, pathwayId, ingredientId, text) {
  const next = clone(board);
  const ing = next.pathways[pathwayId]?.ingredients?.find((row) => row.id === ingredientId);
  if (!ing) return next;
  detachIdeaSource(ing);
  ing.howText = String(text || "").slice(0, 4000);
  return bump(next);
}

export function setIngredientTiming(board, pathwayId, ingredientId, patch = {}) {
  const next = clone(board);
  const ing = next.pathways[pathwayId]?.ingredients?.find((row) => row.id === ingredientId);
  if (!ing) return next;
  if (patch.timingLevel !== undefined) ing.timingLevel = patch.timingLevel;
  if (patch.timingPct !== undefined) ing.timingPct = patch.timingPct;
  if (patch.timingReason !== undefined) ing.timingReason = String(patch.timingReason || "").slice(0, 400);
  if (patch.timingReasonCode !== undefined) ing.timingReasonCode = patch.timingReasonCode ? String(patch.timingReasonCode).slice(0, 64) : null;
  if (patch.timingError !== undefined) ing.timingError = patch.timingError ? String(patch.timingError).slice(0, 240) : null;
  if (patch.timingPending !== undefined) ing.timingPending = Boolean(patch.timingPending);
  if (patch.timingFailed !== undefined) ing.timingFailed = Boolean(patch.timingFailed);
  if (patch.needsTimingAssess !== undefined) ing.needsTimingAssess = Boolean(patch.needsTimingAssess);
  if (patch.beyondForecasts !== undefined) ing.beyondForecasts = Boolean(patch.beyondForecasts);
  if (patch.gapReason !== undefined) ing.gapReason = String(patch.gapReason || "").slice(0, 400);
  return bump(next);
}

/**
 * Link an assessed Pathway ingredient rightward to its grounded Use Case,
 * Capability Milestone, and emTech Track (0$ browse cost).
 * Never silently bills Moves/Budget: if the ingredient was authored tech-free
 * ("unbound" / "proposed"), records `proposedTechId` and keeps `techId: null`
 * until the player explicitly commits via `commitProposedIngredientTech`.
 */
export function applyBackcastLink(board, opts = {}) {
  const next = clone(board);
  const pathway = next.pathways?.[opts.pathwayId];
  const ing = pathway?.ingredients?.find((row) => row.id === opts.ingredientId);
  if (!pathway || !ing) return { board: next, ok: false, useCaseId: null };

  const techId = String(ing.techId || opts.techId || "");
  if (techId) ensureTrackInPlace(next, techId);

  if (ingredientHasUncommittedTech(ing)) {
    ing.proposedTechId = techId || null;
    ing.techStatus = techId ? "proposed" : "unbound";
    const techObj = TECHS.find((t) => t.id === techId);
    if (techObj?.polarity && ing.world !== "plain") {
      ing.world = worldOf(techObj.polarity, ing.world);
    }
  }

  let linkedUseCaseId = null;
  const ms = opts.milestone || null;
  const uc = opts.useCase || null;

  ing.useCaseIds = selectedIngredientUseCaseIds(ing, next.useCases);
  ing.backcastUseCaseId = null;
  ing.linkedMilestoneId = null;
  ing.linkedMilestoneYear = null;
  ing.linkedMilestoneStatus = null;
  ing.linkedMilestoneLabel = "";
  ing.needsTimingAssess = false;
  if (opts.beyondForecasts) {
    ing.beyondForecasts = true;
    ing.gapReason = String(opts.gapReason || ing.timingReason || "").slice(0, 400);
  } else {
    ing.beyondForecasts = false;
    ing.gapReason = "";
    if (ms && ms.id) {
      const msId = String(ms.id);
      const msYear = Number(ms.year) || 2026;
      const msStatus = ms.status === "reached" ? "reached" : "predicted";
      ing.linkedMilestoneId = msId;
      ing.linkedMilestoneYear = msYear;
      ing.linkedMilestoneStatus = msStatus;
      ing.linkedMilestoneLabel = String(ms.label || "").slice(0, 140);
      ing.needsTimingAssess = msYear > (Number(opts.year ?? board.questYear) || 2026);
      if (techId && next.techTracks[techId]) {
        const track = next.techTracks[techId];
        if (!track.activeMilestoneIds.includes(msId)) {
          track.activeMilestoneIds.push(msId);
        }
      }
    }
    if (uc && (uc.id || uc.title)) {
      let ucId = String(uc.id || "");
      if (ucId && next.useCases[ucId]) {
        linkedUseCaseId = ucId;
      } else {
        if (!ucId) ucId = nextId(next, "uc-bc");
        while (next.useCases[ucId]) ucId = nextId(next, "uc-bc");
        const msYear = Number(uc.milestoneYear ?? ms?.year) || 2026;
        const msStatus =
          (uc.milestoneStatus ?? ms?.status) === "reached" ? "reached" : "predicted";
        next.useCases[ucId] = {
          id: ucId,
          techId: techId || String(uc.techId || ""),
          milestoneId: uc.milestoneId || ms?.id || null,
          milestoneLabel: String(uc.milestoneLabel || ms?.label || "").slice(0, 120),
          milestoneYear: msYear,
          milestoneStatus: msStatus,
          title: String(uc.title || "Required use case").slice(0, 80),
          blurb: String(uc.blurb || uc.title || "").slice(0, 280),
          world: worldOf(uc.world || ing.world, "bits"),
          origin: uc.origin || "backcast",
          collectorCardId: uc.collectorCardId || ms?.collectorCardId || null,
        };
        linkedUseCaseId = ucId;
      }
      if (linkedUseCaseId && !ing.useCaseIds.includes(linkedUseCaseId)) {
        ing.backcastUseCaseId = linkedUseCaseId;
        ing.useCaseIds.push(linkedUseCaseId);
      }
    }
  }

  return { board: bump(next), ok: true, useCaseId: linkedUseCaseId, techId };
}

/**
 * Explicitly promote a proposed backcast emTech to a committed `techId`
 * (caller bills Moves / Budget / Goodwill synchronously).
 */
export function commitProposedIngredientTech(board, pathwayId, ingredientId, overrideTechId = null) {
  const next = clone(board);
  const pathway = next.pathways?.[pathwayId];
  const ing = pathway?.ingredients?.find((row) => row.id === ingredientId);
  if (!pathway || !ing) return { board: next, ok: false, techId: null };

  const targetTechId = String(overrideTechId || ing.proposedTechId || "");
  if (!targetTechId) return { board: next, ok: false, techId: null };

  ensureTrackInPlace(next, targetTechId);
  detachIdeaSource(ing);
  ing.techId = targetTechId;
  ing.proposedTechId = null;
  ing.techStatus = "committed";
  const techObj = TECHS.find((t) => t.id === targetTechId);
  if (techObj?.polarity) ing.world = worldOf(techObj.polarity, ing.world);
  pathway.convergences = convergenceRows(pathway.ingredients);
  return { board: bump(next), ok: true, techId: targetTechId };
}

export function setIngredientArt(
  board,
  pathwayId,
  ingredientId,
  artUrl,
  artPending = false,
  artId = undefined
) {
  const next = clone(board);
  const ing = next.pathways[pathwayId]?.ingredients?.find((row) => row.id === ingredientId);
  if (!ing) return next;
  if (artUrl !== undefined) ing.artUrl = artUrl;
  if (artId !== undefined) ing.artId = artId ? String(artId).slice(0, 140) : null;
  ing.artPending = Boolean(artPending);
  return bump(next);
}

export function isImpactRolePending(impact, role) {
  if (!impact || !impact.pending) return false;
  if (impact.pendingRoles && typeof impact.pendingRoles === "object") {
    return Boolean(impact.pendingRoles[role]);
  }
  return true;
}

export function plugWire(board, pathwayId, crisisId) {
  const next = clone(board);
  if (!next.pathways[pathwayId] || !next.crises[crisisId]) return { board: next, ok: false };
  const existing = Object.values(next.wires).find(
    (wire) => wire.pathwayId === pathwayId && wire.crisisId === crisisId
  );
  if (existing) return { board: next, ok: true, wireId: existing.id, already: true };
  const id = nextId(next, "wire");
  next.wires[id] = { id, pathwayId, crisisId };
  const role = next.crises[crisisId]?.role || "local";
  const impactKey = pathwayContentFingerprint(next.pathways[pathwayId], next);
  const prev = next.pathwayImpacts[impactKey];
  const alreadyScoredRole = Boolean(
    prev &&
      !prev.earlyBlocked &&
      !isImpactRolePending(prev, role) &&
      prev.crisisDelta &&
      Object.prototype.hasOwnProperty.call(prev.crisisDelta, role)
  );
  if (!alreadyScoredRole) {
    const pendingRoles =
      prev?.pendingRoles && typeof prev.pendingRoles === "object"
        ? { ...prev.pendingRoles }
        : prev?.pending
          ? Object.fromEntries(
              Object.values(next.wires || {})
                .filter((w) => w.pathwayId === pathwayId)
                .map((w) => [next.crises?.[w.crisisId]?.role || "local", true])
            )
          : {};
    pendingRoles[role] = true;
    next.pathwayImpacts[impactKey] = {
      ...(prev || {}),
      pathwayId,
      pendingRoles,
      pending: true,
    };
  }
  return { board: bump(next), ok: true, wireId: id, already: false };
}

export function unplugWire(board, wireId) {
  const next = clone(board);
  const wire = next.wires[wireId];
  if (!wire) return next;
  const removedRole = next.crises?.[wire.crisisId]?.role || "local";
  delete next.wires[wireId];
  for (const [id, ch] of Object.entries(next.challengers)) {
    if (ch.wireId === wireId) delete next.challengers[id];
  }
  const pathway = next.pathways?.[wire.pathwayId];
  if (pathway) {
    const fp = pathwayContentFingerprint(pathway, next);
    const impact = next.pathwayImpacts?.[fp];
    if (impact?.pendingRoles && impact.pendingRoles[removedRole]) {
      const stillNeedsRole = Object.values(next.wires || {}).some(
        (w) =>
          w.pathwayId === wire.pathwayId &&
          (next.crises?.[w.crisisId]?.role || "local") === removedRole
      );
      if (!stillNeedsRole) {
        const nextPendingRoles = { ...impact.pendingRoles };
        delete nextPendingRoles[removedRole];
        impact.pendingRoles = nextPendingRoles;
        impact.pending = Object.keys(nextPendingRoles).length > 0;
      }
    }
  }
  return refreshCrisisLamps(bump(next)).board;
}

export function seedCrises(board, crises) {
  const next = isPathwayBoard(board) ? clone(board) : createPathwayBoard();
  if (!isPathwayBoard(board) && board?.tiles) next.tiles = structuredClone(board.tiles);
  for (const row of crises || []) {
    const id = String(row.id || `crisis-${row.role || "local"}`);
    const lamp = row.lamp || "red";
    next.crises[id] = {
      id,
      role: row.role || "local",
      meterKey: row.meterKey || row.name || row.role,
      name: row.name || row.role || "Crisis",
      description: String(row.description || "").slice(0, 400),
      lamp,
      initialLamp: lamp,
    };
  }
  return bump(next);
}

export function countRdPathways(board) {
  if (!board || typeof board !== "object" || !board.pathways) return 0;
  let total = 0;
  for (const p of Object.values(board.pathways)) {
    if (!p) continue;
    if (p.rdBoost) total += 1;
    for (const ing of p.ingredients || []) {
      if (ing && ing.rdBoost) total += 1;
    }
  }
  return total;
}

export function attachIngredientRd(board, pathwayId, ingredientId, boost = {}) {
  const next = clone(board);
  const pathway = next.pathways?.[pathwayId];
  const ing = pathway?.ingredients?.find((row) => row.id === ingredientId);
  if (!pathway || !ing) return next;
  // Strictly once per idea/ingredient — do not allow spam re-rolling.
  if (ing.rdBoost && !boost?.force) return next;
  const factor =
    boost?.factor != null && Number.isFinite(Number(boost.factor))
      ? Number(boost.factor)
      : rollRdFactor(boost?.rng);
  ing.rdBoost = {
    id: boost?.id || nextId(next, "rd"),
    factor,
    label: String(boost?.label || "R&D").slice(0, 80),
  };
  if (needsWholePathwayAssessment(pathway)) {
    pathway.pathwayTiming = null;
  }
  return bump(next);
}

export function attachRd(board, pathwayId, boost = {}) {
  const next = clone(board);
  const pathway = next.pathways[pathwayId];
  if (!pathway) return next;
  // Strictly once per Pathway — do not allow spam re-rolling.
  if (pathway.rdBoost && !boost?.force) return next;
  const factor =
    boost?.factor != null && Number.isFinite(Number(boost.factor))
      ? Number(boost.factor)
      : rollRdFactor(boost?.rng);
  pathway.rdBoost = {
    id: boost?.id || nextId(next, "rd"),
    factor,
    label: String(boost?.label || "R&D").slice(0, 80),
  };
  return bump(next);
}

export function attachArgument(board, pathwayId, argument, opts = {}) {
  const next = clone(board);
  const pathway = next.pathways[pathwayId];
  if (!pathway || !argument) return next;
  const ingredientId = opts?.ingredientId || argument.ingredientId || null;
  const ing = ingredientId
    ? (pathway.ingredients || []).find((row) => row.id === ingredientId)
    : null;
  if (ingredientId && !ing) return next;
  const id = argument.id || nextId(next, "arg");
  next.arguments ||= {};
  next.arguments[id] = {
    id,
    pathwayId,
    ...(ing ? { ingredientId: ing.id } : {}),
    claim: String(argument.claim || "").slice(0, 400),
    verdict:
      argument.verdict === "accept"
        ? "accept"
        : argument.verdict === "pending"
          ? "pending"
          : "reject",
    reason: String(argument.reason || "").slice(0, 280),
    pending: Boolean(argument.pending || argument.verdict === "pending"),
  };
  if (ing) {
    const ingArgIds = ensureIdList(ing, "argumentIds");
    if (!ingArgIds.includes(id)) ingArgIds.push(id);
  } else {
    const pathwayArgIds = ensureIdList(pathway, "argumentIds");
    if (!pathwayArgIds.includes(id)) pathwayArgIds.push(id);
  }
  return bump(next);
}

export function settleArgument(board, argumentId, verdict, reason = "") {
  const next = clone(board);
  const arg = next.arguments?.[argumentId];
  if (!arg) return next;
  arg.verdict = verdict === "accept" ? "accept" : "reject";
  arg.reason = String(reason || "").slice(0, 280);
  arg.pending = false;
  return bump(next);
}

export function removeArgument(board, argumentId) {
  const next = clone(board);
  const arg = next.arguments?.[argumentId];
  if (!arg) return next;
  const pw = next.pathways?.[arg.pathwayId];
  if (pw) {
    if (Array.isArray(pw.argumentIds)) {
      pw.argumentIds = pw.argumentIds.filter((id) => id !== argumentId);
    }
    for (const ing of pw.ingredients || []) {
      if (Array.isArray(ing.argumentIds)) {
        ing.argumentIds = ing.argumentIds.filter((id) => id !== argumentId);
      }
    }
  }
  for (const p of Object.values(next.pathways || {})) {
    for (const ing of p?.ingredients || []) {
      if (Array.isArray(ing.argumentIds)) {
        ing.argumentIds = ing.argumentIds.filter((id) => id !== argumentId);
      }
    }
  }
  delete next.arguments[argumentId];
  return bump(next);
}

export function summonChallenger(board, partial = {}) {
  const next = clone(board);
  const wire = next.wires[partial.wireId];
  if (!wire) return { board: next, ok: false };
  const id = partial.id || nextId(next, "ch");
  const pathway = next.pathways[wire.pathwayId];
  next.challengers[id] = {
    id,
    angle: partial.angle || "stakeholder",
    wireId: wire.id,
    pathwayId: wire.pathwayId,
    speech: String(partial.speech || "").slice(0, 600),
    question: String(partial.question || "").slice(0, 400),
    lamp: "red",
    posePending: Boolean(partial.posePending),
    playerAnswer: "",
    answerQuality: null,
    answerFeedback: "",
    answerPending: false,
    posedHowText: pathway ? composePathwayHow(pathway) : "",
    posedAgainstFingerprint: pathway ? pathwayDesignFingerprint(pathway, next) : "",
  };
  next.concernsSummoned = true;
  if (!next.concernsRoster.includes(next.challengers[id].angle)) {
    next.concernsRoster.push(next.challengers[id].angle);
  }
  return { board: bump(next), ok: true, id };
}

export function setChallengerAnswer(board, challengerId, patch = {}) {
  const next = clone(board);
  const ch = next.challengers[challengerId];
  if (!ch) return next;
  if (patch.playerAnswer != null) ch.playerAnswer = String(patch.playerAnswer).slice(0, 2000);
  if (patch.answerQuality !== undefined) ch.answerQuality = patch.answerQuality;
  if (patch.answerFeedback != null) ch.answerFeedback = String(patch.answerFeedback).slice(0, 400);
  if (patch.answerPending != null) ch.answerPending = Boolean(patch.answerPending);
  if (patch.lamp) ch.lamp = patch.lamp;
  return bump(next);
}

/**
 * A roadblock clears by a written glance/hit, or by a changed pathway whose
 * re-score lamp for that angle is yellow or green.
 */
export function resolveChallengerLamp(ch, pathway, concernLamp, board = null) {
  const quality = String(ch?.answerQuality || "");
  if (quality === "hit") return "green";
  if (quality === "glance") return "yellow";
  const changed = challengerDesignChanged(ch, pathway, board);
  if (changed && (concernLamp === "yellow" || concernLamp === "green")) return concernLamp;
  if (quality === "miss" && !changed) return "red";
  return ch?.lamp === "yellow" || ch?.lamp === "green" ? ch.lamp : "red";
}

export function applyChallengerLamps(board, lampsByAngle = {}) {
  const next = clone(board);
  for (const ch of Object.values(next.challengers)) {
    const pathway = next.pathways[ch.pathwayId];
    ch.lamp = resolveChallengerLamp(ch, pathway, lampsByAngle[ch.angle], next);
  }
  return bump(next);
}

function clampMeter(n) {
  return Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
}

function meterBandToLamp(band) {
  if (band === "cool") return "green";
  if (band === "warm") return "yellow";
  return "red";
}

function wiresOnCrisis(board, crisisId) {
  return Object.values(board?.wires || {}).filter(
    (wire) => wire && wire.crisisId === crisisId && board.pathways?.[wire.pathwayId]
  );
}

function primaryDeltaReason(rows) {
  const settled = (rows || []).filter((row) => String(row?.reason || "").trim());
  if (!settled.length) return "";
  settled.sort(
    (a, b) => Math.abs(Number(b.delta) || 0) - Math.abs(Number(a.delta) || 0)
  );
  return String(settled[0].reason || "").slice(0, 280);
}

/**
 * Lamp each crisis from ambient pressure plus every wired pathway's settled delta.
 * A crisis with no live wire is red. Pending scores contribute 0.
 * @param {object} board
 * @param {Record<string, number>} [winMax]
 * @returns {{ board: object, displayPressure: Record<string, number> }}
 */
export function refreshCrisisLamps(board, winMax = {}) {
  const next = clone(board);
  const displayPressure = {};
  for (const [key, value] of Object.entries(next.pressureBase || {})) {
    displayPressure[key] = clampMeter(value);
  }
  for (const crisis of Object.values(next.crises || {})) {
    const key = crisis.meterKey || crisis.name || crisis.role;
    const role = crisis.role || "local";
    const wires = wiresOnCrisis(next, crisis.id);
    if (!wires.length) {
      crisis.delta = null;
      crisis.reason = "";
      crisis.lamp = "red";
      continue;
    }
    let sum = 0;
    const reasons = [];
    const seenPathway = new Set();
    for (const wire of wires) {
      if (seenPathway.has(wire.pathwayId)) continue;
      seenPathway.add(wire.pathwayId);
      const pathway = next.pathways[wire.pathwayId];
      if (pathway?.ingredients?.some(ingredientHasUncommittedTech)) continue;
      const fp = pathwayContentFingerprint(pathway, next);
      const impact = next.pathwayImpacts?.[fp];
      if (!impact || isImpactRolePending(impact, role)) continue;
      const delta = Number(impact.crisisDelta?.[role]);
      const n = Number.isFinite(delta) ? delta : 0;
      sum += n;
      const reason = impact.crisisReasons?.[role];
      if (reason) reasons.push({ delta: n, reason });
    }
    const base = Number(next.pressureBase?.[key] ?? 0);
    const level = clampMeter(base + sum);
    if (key) displayPressure[key] = level;
    crisis.delta = sum;
    crisis.reason = primaryDeltaReason(reasons);
    crisis.lamp = meterBandToLamp(crisisMeterLevel(level, winMax?.[key]));
  }
  return { board: next, displayPressure };
}

function buyInWaived(board) {
  if (board?.focus !== "personal") return false;
  const crises = Object.values(board?.crises || {});
  if (!crises.some((crisis) => crisis?.role === "buyIn")) return false;
  const wired = new Set();
  for (const crisis of crises) {
    if (crisis?.role === "buyIn") continue;
    for (const wire of wiresOnCrisis(board, crisis.id)) wired.add(wire.pathwayId);
  }
  if (!wired.size) return false;
  for (const pathwayId of wired) {
    const pathway = board.pathways?.[pathwayId];
    const fp = pathwayContentFingerprint(pathway, board);
    if (board.pathwayImpacts?.[fp]?.stance !== "independent") return false;
  }
  return true;
}

export function boardHolds(board, questYear, opts = {}) {
  if (!isPathwayBoard(board)) return false;
  const skipChallengers = Boolean(opts?.decisionsApiOnly);
  if (!skipChallengers && !board.concernsSummoned) return false;
  const crises = Object.values(board.crises || {});
  if (!crises.length) return false;
  const waiveBuyIn = buyInWaived(board);
  const wiredPathwayIds = new Set();
  for (const crisis of crises) {
    if (waiveBuyIn && crisis.role === "buyIn") continue;
    const wires = wiresOnCrisis(board, crisis.id);
    if (!wires.length) return false;
    if (crisis.lamp !== "yellow" && crisis.lamp !== "green") return false;
    for (const wire of wires) {
      wiredPathwayIds.add(wire.pathwayId);
      const pathway = board.pathways[wire.pathwayId];
      const fp = pathwayContentFingerprint(pathway, board);
      const impact = board.pathwayImpacts?.[fp];
      if (!impact || impact.error || isImpactRolePending(impact, crisis.role || "local")) return false;
      if (questYear != null && impact.assessedYear != null && Number(impact.assessedYear) !== Number(questYear)) {
        return false;
      }
    }
  }
  for (const pathwayId of wiredPathwayIds) {
    const pw = board.pathways[pathwayId];
    if ((pw?.ingredients || []).some((ing) => ingredientHasUncommittedTech(ing))) return false;
    const timing = effectiveTiming(pw, board.useCases, questYear);
    if (
      timing.timingLevel === "red" ||
      timing.early ||
      timing.beyondForecasts ||
      timing.pending ||
      timing.failed ||
      timing.error
    ) {
      return false;
    }
  }
  if (skipChallengers) return true;
  const challengers = Object.values(board.challengers || {});
  if (!challengers.length) return false;
  return challengers.every(
    (ch) => !ch.answerPending && !ch.posePending && (ch.lamp === "yellow" || ch.lamp === "green")
  );
}

export function applyScoreToCrisis(board, crisisId, score, winMax = {}) {
  const next = clone(board);
  const crisis = next.crises?.[crisisId];
  if (!crisis) return next;
  const role = crisis.role || "local";
  const raw = Number(score?.crisisDelta?.[role] ?? score?.delta ?? 0);
  const delta = Number.isFinite(raw) ? raw : 0;
  const reason = String(score?.crisisReasons?.[role] || score?.reason || "").slice(0, 280);
  const seen = new Set();
  for (const wire of wiresOnCrisis(next, crisisId)) {
    if (seen.has(wire.pathwayId)) continue;
    seen.add(wire.pathwayId);
    const pathway = next.pathways[wire.pathwayId];
    if (pathway?.ingredients?.some(ingredientHasUncommittedTech)) continue;
    const fp = pathwayContentFingerprint(pathway, next);
    const prev = next.pathwayImpacts?.[fp] || {};
    const nextPendingRoles =
      prev.pendingRoles && typeof prev.pendingRoles === "object" ? { ...prev.pendingRoles } : {};
    delete nextPendingRoles[role];
    next.pathwayImpacts[fp] = {
      ...prev,
      pathwayId: pathway.id,
      pendingRoles: nextPendingRoles,
      pending: Object.keys(nextPendingRoles).length > 0,
      crisisDelta: { ...(prev.crisisDelta || {}), [role]: delta },
      crisisReasons: { ...(prev.crisisReasons || {}), [role]: reason },
      ...(score?.stance === "employer" || score?.stance === "independent" || score?.stance === "hybrid"
        ? { stance: score.stance }
        : prev.stance
          ? { stance: prev.stance }
          : {}),
    };
  }
  return refreshCrisisLamps(bump(next), winMax).board;
}

/**
 * Pinned town rules for the top of Lane 4.
 * @param {object[]} rules
 */
export function setPinnedRules(board, rules) {
  const next = isPathwayBoard(board) ? clone(board) : createPathwayBoard();
  next.rules = (rules || [])
    .filter((rule) => rule && rule.status !== "removed")
    .map((rule) => ({
      id: rule.id,
      label: String(rule.label || rule.text || "").slice(0, 140),
      body: String(rule.body || "").slice(0, 400),
      kind: rule.kind || "policy",
      ...(rule.status ? { status: rule.status } : {}),
      ...(rule.source ? { source: rule.source } : {}),
    }));
  return bump(next);
}

// Historical coordinates are read only while converting saved runs.
const LEGACY_NEIGHBOR_OFFSETS = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];

function adjacentSavedTiles(tiles, { q, r }) {
  if (q == null || r == null) return [];
  return LEGACY_NEIGHBOR_OFFSETS.map(([dq, dr]) => tiles.get(`${q + dq},${r + dr}`)).filter(Boolean);
}

function savedInventionGroups(tiles, occupied) {
  const placed = Object.values(tiles).filter(
    (t) => t && t.kind === "invention" && t.q != null && t.r != null
  );
  const seen = new Set();
  const islands = [];
  for (const start of placed) {
    if (seen.has(start.id)) continue;
    const island = [];
    const queue = [start];
    seen.add(start.id);
    while (queue.length) {
      const cur = queue.shift();
      island.push(cur);
      for (const other of adjacentSavedTiles(occupied, cur)) {
        if (!other || other.kind !== "invention" || seen.has(other.id)) continue;
        seen.add(other.id);
        queue.push(other);
      }
    }
    islands.push(island);
  }
  return islands;
}

/**
 * Convert a pre-redesign save to pathways and wires.
 */
export function migrateToPathwayBoard(legacy) {
  if (isPathwayBoard(legacy) && legacy.pathways) return migrateSavedFingerprints(clone(legacy));
  const next = createPathwayBoard();
  const tiles = legacy?.tiles || {};
  const occupied = new Map(Object.values(tiles)
    .filter((tile) => tile?.q != null && tile.r != null)
    .map((tile) => [`${tile.q},${tile.r}`, tile]));
  next.pressureBase = structuredClone(legacy?.pressureBase || {});
  next.concernTargetCount = legacy?.concernTargetCount ?? 1;
  next.concernRoster = Array.isArray(legacy?.concernRoster) ? [...legacy.concernRoster] : null;
  next.concernsSummoned = Boolean(legacy?.concernsSummoned);
  next.paidEaseRoles = structuredClone(legacy?.pathwayEaseAwards || {});
  for (const t of Object.values(tiles)) {
    if (t?.kind !== "crisis") continue;
    const lamp = t.lamp || "red";
    next.crises[t.id] = {
      id: t.id,
      role: t.role || "local",
      meterKey: t.meterKey || t.name,
      name: t.name || t.role,
      description: String(t.description || "").slice(0, 400),
      lamp,
      initialLamp: lamp,
    };
  }
  const groups = savedInventionGroups(tiles, occupied);
  groups.forEach((group, index) => {
    const id = `pw-migrated-${index + 1}`;
    const ingredients = group.map((tile) => {
      if (tile.techId && !next.techTracks[tile.techId]) {
        next.techTracks[tile.techId] = {
          techId: tile.techId,
          addedOrder: Object.keys(next.techTracks).length + 1,
          chartOpen: false,
          activeMilestoneIds: [],
          collectorCardIds: tile.collectorCardId ? [tile.collectorCardId] : [],
        };
      }
      return {
        id: tile.id,
        techId: tile.techId || null,
        useCaseIds: [],
        title: String(tile.name || tile.techId || "Invention").slice(0, 80),
        howText: String(tile.howText || "").slice(0, 4000),
        world: worldOf(tile.polarity === "curve" ? "plain" : tile.polarity, tile.techId ? "bits" : "plain"),
        artUrl: tile.artUrl || null,
        ...ideaProvenance(tile),
        artId: tile.artId || null,
        imagePrompt: String(tile.imagePrompt || "").slice(0, 400),
        artPending: false,
        timingPct: tile.feasibilityPct ?? tile.timingPct ?? null,
        timingLevel: tile.timingLevel || null,
        timingReason: tile.timingReason || "",
        timingPending: Boolean(tile.timingPending),
        collectorCardId: tile.collectorCardId || null,
      };
    });
    next.pathways[id] = {
      id,
      createdOrder: index + 1,
      ingredients,
      customHow: String(legacy.islandHow?.[group.map((tile) => tile.id).sort().join("|")]?.text || ""),
      convergences: convergenceRows(ingredients),
      rdBoost: null,
      argumentIds: [],
    };
    for (const tile of group) {
      for (const other of adjacentSavedTiles(occupied, tile)) {
        if (other?.kind !== "crisis") continue;
        const wireId = `wire-${id}-${other.id}`;
        next.wires[wireId] = { id: wireId, pathwayId: id, crisisId: other.id };
      }
    }
  });
  for (const t of Object.values(tiles)) {
    if (t?.kind !== "concern") continue;
    const adjacent = new Set(adjacentSavedTiles(occupied, t).map((tile) => tile.id));
    const wires = Object.values(next.wires);
    const wire = wires.find((row) => next.pathways[row.pathwayId].ingredients.some((ing) => adjacent.has(ing.id))) || wires[0];
    if (!wire) continue;
    next.challengers[t.id] = {
      id: t.id,
      angle: t.angle || "stakeholder",
      wireId: wire.id,
      pathwayId: wire.pathwayId,
      speech: String(t.speech || t.challengeSpeech || "").slice(0, 600),
      question: String(t.question || t.challengeQuestion || "").slice(0, 400),
      lamp: t.lamp || "red",
      posePending: Boolean(t.posePending),
      playerAnswer: String(t.playerAnswer || ""),
      answerQuality: t.answerQuality || null,
      answerFeedback: String(t.answerFeedback || ""),
      answerPending: Boolean(t.answerPending),
      posedHowText: String(t.posedHowText || ""),
      posedAgainstFingerprint: String(t.posedAgainstFingerprint || t.posedHowText || ""),
    };
  }
  return migrateSavedFingerprints(bump(next));
}

export function setPathwayConvergenceError(board, pathwayId, message) {
  const next = clone(board);
  const pw = next.pathways?.[pathwayId];
  if (!pw) return next;
  pw.convergenceError = message ? String(message).slice(0, 220) : null;
  return bump(next);
}

export function addDynamicConvergence(board, pathwayId, row = {}) {
  const next = clone(board);
  const pw = next.pathways?.[pathwayId];
  if (!pw) return next;
  pw.convergenceError = null;
  const key = String(row.key || `${row.a || ""}|${row.b || ""}`);
  if ((pw.convergences || []).some((c) => c.key === key)) return next;
  pw.convergences = [
    ...(pw.convergences || []),
    {
      key,
      factor: Number(row.factor) || CONVERGENCE_FACTOR,
      reason: String(row.reason || "Combined capabilities reinforce each other.").slice(0, 240),
    },
  ];
  return bump(next);
}

/**
 * Project board entries for stack billing, Future Vision, and outcome summaries.
 */
export function projectToTiles(board) {
  if (!isPathwayBoard(board)) return board;
  const next = clone(board);
  const tiles = { ...(next.tiles || {}) };
  for (const [id, tile] of Object.entries(tiles)) {
    if (tile?.kind === "invention" || tile?.kind === "concern") delete tiles[id];
  }
  const qYear = Number(next.questYear) || 2026;
  const wiredPathways = new Set(Object.values(next.wires || {}).map((w) => w.pathwayId));
  for (const pathway of Object.values(next.pathways)) {
    const isApplied = wiredPathways.has(pathway.id);
    const pwTiming = effectiveTiming(pathway, next.useCases, qYear);
    const convMult =
      (Array.isArray(pathway.convergences) && pathway.convergences.length ? CONVERGENCE_FACTOR : 1) *
      (Number.isFinite(Number(pathway.rdBoost?.factor)) ? Number(pathway.rdBoost.factor) : 1);
    pathway.ingredients.forEach((ing, idx) => {
      const free = Boolean(
        ing.collectorCardId && collectorInventionIsFree(next, ing.collectorCardId, ing.id)
      );
      const ingEarly = (ing.useCaseIds || []).some((ucId) =>
        isUseCaseEarly(next.useCases?.[ucId], qYear)
      );
      tiles[ing.id] = {
        id: ing.id,
        kind: "invention",
        onBoard: true,
        techId: ing.techId,
        polarity: ing.world === "plain" ? "curve" : ing.world,
        name: ing.title,
        howText: ing.howText,
        artUrl: ing.artUrl || null,
        ...ideaProvenance(ing),
        artId: ing.artId || null,
        timingLevel: ingEarly ? "red" : ing.timingLevel,
        timingReason: ingEarly ? pwTiming.timingReason : ing.timingReason,
        feasibilityPct: ingEarly ? 20 : ing.timingPct,
        timingPending: Boolean(ing.timingPending),
        ...(idx === 0 && convMult !== 1 ? { convergenceFactor: convMult } : {}),
        collectorCardId: free ? ing.collectorCardId : null,
        origin: free ? "collector" : "pathway",
        applied: isApplied,
        year: qYear,
      };
    });
  }
  for (const crisis of Object.values(next.crises)) {
    const { q, r, ...prev } = tiles[crisis.id] || {};
    tiles[crisis.id] = {
      ...(prev || {}),
      id: crisis.id,
      kind: "crisis",
      onBoard: true,
      role: crisis.role,
      name: crisis.name,
      meterKey: crisis.meterKey,
      description: crisis.description,
      lamp: crisis.lamp,
      polarity: "curve",
    };
  }
  for (const ch of Object.values(next.challengers)) {
    tiles[ch.id] = {
      id: ch.id,
      kind: "concern",
      angle: ch.angle,
      onBoard: true,
      lamp: ch.lamp,
      speech: ch.speech,
      question: ch.question,
      playerAnswer: ch.playerAnswer,
      answerQuality: ch.answerQuality,
      answerFeedback: ch.answerFeedback,
      answerPending: ch.answerPending,
      posePending: ch.posePending,
      polarity: "curve",
      name: ch.angle,
    };
  }
  next.tiles = tiles;
  next.concernsSummoned = Boolean(next.concernsSummoned);
  return next;
}

export function ingredientGroups(board) {
  if (!isPathwayBoard(board)) return null;
  return Object.values(board.pathways || {})
    .sort((a, b) => (a.createdOrder || 0) - (b.createdOrder || 0))
    .map((pathway) =>
      pathway.ingredients.map((ing) => ({
        id: ing.id,
        kind: "invention",
        techId: ing.techId,
        name: ing.title,
        howText: ing.howText,
        polarity: ing.world === "plain" ? "curve" : ing.world,
        timingLevel: ing.timingLevel,
        timingReason: ing.timingReason,
        feasibilityPct: ing.timingPct,
        artUrl: ing.artUrl,
        collectorCardId: ing.collectorCardId,
        onBoard: true,
        pathwayId: pathway.id,
      }))
    );
}

export function pathwayForIngredientIds(board, inventions) {
  if (!isPathwayBoard(board)) return null;
  const ids = new Set((inventions || []).map((row) => row?.id).filter(Boolean));
  if (!ids.size) return null;
  return (
    Object.values(board.pathways || {}).find((pathway) => {
      const mine = pathway.ingredients.map((ing) => ing.id);
      return mine.length === ids.size && mine.every((id) => ids.has(id));
    }) || null
  );
}
