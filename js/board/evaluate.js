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

import { semanticDigest } from "../semantic-digest.js";

import { clampPathwayScore } from "../sim/policy-honesty.js?v=crisis-role-3";

export { clampPathwayScore };

import { worseLevel } from "../sim/deploy.js";

import { ingredientGroups, isImpactRolePending, pathwayContentFingerprint as modelFingerprint, pathwayForIngredientIds, composePathwayHow, effectiveTiming } from "../board/pathway-model.js?v=futurist-2";

import { TILE_KIND, isBoardEntryPlaced, PATHWAY_TEXT_MAX } from "./board-state.js?v=plain-1";

import { crisisRoleKeys, emptyCrisisDelta, emptyCrisisReasons, clipCrisisReason, crisisDeltaValues, crisisDeltaReasons, parseStance, applyIndependentBuyInClamp, PERSONAL_CRISIS_ROLES } from "./crisis-delta.js?v=crisis-role-3";

function formatSignedDelta(n) {
  const v = Math.round(Number(n) || 0);
  if (v > 0) return `+${v}`;
  return String(v);
}

/** Tech-id island label (no invention name). */
export function pathwayScoreLabel(inventions) {
  const names = (inventions || [])
    .map((t) => t?.techId)
    .filter(Boolean)
    .slice(0, 3);
  return names.join(" · ") || "a local pathway";
}

/**
 * Ingredients grouped by committed pathway.
 * @param {object|null|undefined} board
 * @returns {object[][]}
 */
export function listInventionPathways(board) {
  return ingredientGroups(board) || [];
}

/**
 * Pathway explanation, using ingredient descriptions when no combined text is saved.
 */
export function resolveIslandHow(board, inventions) {
  const pathway = pathwayForIngredientIds(board, inventions);
  const stored = Boolean(pathway?.customHow?.trim());
  return {
    text: pathway ? composePathwayHow(pathway) : "",
    source: stored ? "user" : "concat",
    stored,
  };
}

/**
 * Outcome and leaderboard write-up with one block per pathway.
 * @param {object} board
 * @param {{ place?: string, year?: number, techTitle?: (id: string) => string }} [opts]
 */
export function summarizePathwayForBoard(board, opts = {}) {
  const place = String(opts.place || "").trim();
  const yearNum = Number(opts.year);
  const titleFn = typeof opts.techTitle === "function" ? opts.techTitle : null;
  const pathways = listInventionPathways(board);
  const lines = [];
  if (place || Number.isFinite(yearNum)) {
    const bits = [];
    if (place) bits.push(place);
    if (Number.isFinite(yearNum)) bits.push(`held in ${Math.trunc(yearNum)}`);
    lines.push(bits.join(" · "));
    lines.push("");
  }
  /** @type {string[]} */
  const stack = [];
  const inventions = [];
  for (const invs of pathways) {
    const techLabels = [];
    for (const t of invs) {
      inventions.push(t);
      if (t.techId && !stack.includes(t.techId)) stack.push(t.techId);
      if (!t.techId) continue;
      const raw = String(t.techId);
      const label = titleFn ? titleFn(raw) || raw : raw;
      if (label && !techLabels.includes(label)) techLabels.push(label);
    }
    const how = resolveIslandHow(board, invs).text;
    if (techLabels.length) lines.push(techLabels.join(" · "));
    if (how) lines.push(how);
    lines.push("");
  }
  const text = lines.join("\n").trim().slice(0, PATHWAY_TEXT_MAX);
  return { text, stack, inventions };
}

function visionGivenSlice(tile) {
  if (!tile) return null;
  if (tile.kind !== TILE_KIND.crisis && tile.kind !== TILE_KIND.concern) return null;
  if (!isBoardEntryPlaced(tile)) return null;
  const row = {
    id: String(tile.id || "").slice(0, 80),
    kind: tile.kind,
    name: String(tile.name || "").slice(0, 80),
  };
  if (tile.kind === TILE_KIND.crisis) {
    row.role = tile.role || null;
    const lamp = String(tile.lamp || "").toLowerCase();
    row.lamp = lamp === "red" || lamp === "green" || lamp === "yellow" ? lamp : "yellow";
  }
  if (tile.kind === TILE_KIND.concern) row.angle = tile.angle || null;
  return row;
}

/**
 * Faces in Future Vision follow the local crisis lamp only.
 * No local crisis on this quest → ordinary (neutral) faces.
 * @returns {"happy"|"sad"|"concerned"|"neutral"}
 */
export function visionPeopleMood(board) {
  let local = null;
  for (const t of Object.values(board?.tiles || {})) {
    if (t?.kind !== TILE_KIND.crisis) continue;
    if (!isBoardEntryPlaced(t)) continue;
    if (t.role === "local") {
      local = t;
      break;
    }
  }
  if (!local) return "neutral";
  const lamp = String(local.lamp || "").toLowerCase();
  if (lamp === "green") return "happy";
  if (lamp === "red") return "sad";
  return "concerned";
}

/**
 * Imagine payload with one entry per pathway.
 * howText is the stored pathway essay, or the joined tile how-texts when none is saved.
 * A tile with no emTech is listed under its own id and name.
 * `status` is "applied" when the pathway has a connection to a crisis or roadblock.
 * @param {object|null|undefined} board
 * @param {(techId: string) => { id?: string, name?: string, summary?: string, vision?: { narrative?: string } } | null} [techById]
 * @returns {{ howText: string, techs: object[], status: "idea"|"applied", touching: object[] }[]}
 */
export function visionPathwaysFromBoard(board, techById) {
  const lookup = typeof techById === "function" ? techById : () => null;
  return listInventionPathways(board).map((invs) => {
    const seen = new Set();
    const techs = [];
    for (const tile of invs) {
      if (!tile?.techId) {
        const id = String(tile?.id || "").slice(0, 80);
        const name = String(tile?.name || "").slice(0, 80);
        if ((!id && !name) || (id && seen.has(id))) continue;
        if (id) seen.add(id);
        techs.push({
          id,
          name: name || id,
          summary: "",
          narrative: "",
        });
        continue;
      }
      const tech = lookup(tile?.techId);
      const id = String(tech?.id || tile?.techId || "").slice(0, 80);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      techs.push({
        id,
        name: String(tech?.name || tile?.name || id).slice(0, 80),
        summary: String(tech?.summary || "").slice(0, 160),
        narrative: String(tech?.vision?.narrative || "").slice(0, 240),
      });
    }
    const seedId = invs[0]?.id;
    const touching = (seedId ? givensReachedFromInvention(board, seedId) : [])
      .map((gid) => visionGivenSlice(board?.tiles?.[gid]))
      .filter(Boolean);
    return {
      howText: resolveIslandHow(board, invs).text,
      techs,
      status: touching.length ? "applied" : "idea",
      touching,
    };
  });
}

/**
 * Every placed crisis/concern for Imagine, with whether any island applies to it.
 * @param {object|null|undefined} board
 * @param {object[]} [pathways]
 */
export function visionGivensFromBoard(board, pathways) {
  const appliedIds = new Set();
  const list = Array.isArray(pathways)
    ? pathways
    : visionPathwaysFromBoard(board);
  for (const p of list) {
    for (const g of p.touching || []) {
      if (g?.id) appliedIds.add(String(g.id));
    }
  }
  const out = [];
  for (const t of Object.values(board?.tiles || {})) {
    const row = visionGivenSlice(t);
    if (!row) continue;
    out.push({ ...row, applied: appliedIds.has(row.id) });
  }
  return out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Content fingerprint for one invention pathway (ids + tech/how/timing + stored inventHow).
 * @param {object[]} inventions
 * @param {object|null|undefined} [board]
 * @returns {string}
 */
export function pathwayContentFingerprint(inventions, board) {
  const pathway = pathwayForIngredientIds(board, inventions);
  return pathway ? modelFingerprint(pathway, board) : "";
}

/** Shown when a Miss cannot raise a critic whose pathway is unchanged. */
const CONCERN_MISS_UNCHANGED_REASON =
  "A miss does not answer this while the pathway is unchanged.";

/**
 * Offline heuristic score for a pathway (no AI).
 * Mild −1 on roles with mature how-text.
 * Concerns stay red until a written answer exists (never green offline).
 * A Miss stays red unless this pathway changed since the critic was posed.
 * Docking / mature how-text is not itself an address.
 * @param {object[]} inventions
 * @param {number} year
 * @param {object} [opts]
 * @param {string[]} [opts.concernAngles]
 * @param {Record<string, string|null|undefined>} [opts.concernAnswers]
 * @param {Record<string, string|null|undefined>} [opts.concernQualities]
 * @param {Record<string, boolean|null|undefined>} [opts.concernChanged]
 */
export function heuristicPathwayScore(inventions, year, opts = {}) {
  const howLen = inventions
    .map((n) => String(n.howText || "").trim())
    .join("\n")
    .length;
  const howBlob = inventions
    .map((n) => String(n.howText || "").trim())
    .join("\n");
  const mature = inventions.some((n) => ideaMature(n, year));
  const redTiming = inventions.some(
    (n) =>
      n.timingLevel === "red" ||
      (n.feasibilityPct != null && Number(n.feasibilityPct) < 35)
  );
  const hostile =
    /\b(nuclear|reactor|warhead|weapon|surveil|mass.?surveillance)\b/i.test(
      howBlob
    );
  const roles = crisisRoleKeys(opts.crisisRoles ?? opts.mission?.crisisRoles);
  const delta = emptyCrisisDelta(roles);
  const crisisReasons = emptyCrisisReasons(roles);
  if (mature && howLen >= 40) {
    if (roles.includes("local")) {
      delta.local = -1;
      crisisReasons.local =
        "The how-text names a here-and-now mechanism that can ease this meter.";
    }
    if (roles.includes("support")) {
      delta.support = -1;
      crisisReasons.support =
        "The how-text is specific enough that people could actually field it.";
    }
  } else if (howLen >= 20 && roles.includes("local")) {
    delta.local = -1;
    crisisReasons.local =
      "There is a local mechanism on the page, but it is still thin.";
  }
  // Invent can make a meter worse (red timing, or a hostile stack).
  if ((redTiming || hostile) && roles.includes("support")) {
    delta.support = Math.max(delta.support, 1);
    crisisReasons.support = redTiming
      ? "A claim is not honest this year, so public buy-in gets harder."
      : "The stack includes something people will not want next door.";
  }
  if (roles.includes("local") && !crisisReasons.local) {
    crisisReasons.local =
      "Nothing in the how-text eases the harm people feel today.";
  }
  if (roles.includes("global") && !crisisReasons.global) {
    crisisReasons.global =
      "Nothing here names a lasting driver of the problem.";
  }
  if (roles.includes("support") && !crisisReasons.support) {
    crisisReasons.support =
      "Nothing here earns public buy-in or a path beyond a pilot.";
  }
  const personal = roles.some((role) => PERSONAL_CRISIS_ROLES.includes(role));
  if (personal) {
    if ((mature && howLen >= 40) || howLen >= 20) {
      if (roles.includes("livelihood")) {
        delta.livelihood = -1;
        crisisReasons.livelihood = mature && howLen >= 40
          ? "The how-text names a concrete move that can bring in pay."
          : "There is a move on the page, but the pay is still thin.";
      }
    } else if (roles.includes("livelihood")) {
      crisisReasons.livelihood = "Nothing here shows pay arriving in time.";
    }
    if (roles.includes("fulfillment") && !crisisReasons.fulfillment) {
      crisisReasons.fulfillment = "Fit to this person's skills was not checked offline.";
    }
    if (roles.includes("buyIn") && !crisisReasons.buyIn) {
      crisisReasons.buyIn = "Buy-in stays until a scored move says whether the employer has to agree.";
    }
  }
  const answers =
    opts.concernAnswers && typeof opts.concernAnswers === "object"
      ? opts.concernAnswers
      : {};
  const qualities =
    opts.concernQualities && typeof opts.concernQualities === "object"
      ? opts.concernQualities
      : {};
  const changed =
    opts.concernChanged && typeof opts.concernChanged === "object"
      ? opts.concernChanged
      : {};
  const concerns = {};
  for (const angle of opts.concernAngles || []) {
    const hasAnswer = Boolean(String(answers[angle] || "").trim());
    const quality = String(qualities[angle] || "").toLowerCase();
    const inventChanged = Boolean(changed[angle]);
    const missBlocks = quality === "miss" && !inventChanged;
    const eased = hasAnswer && !missBlocks;
    concerns[angle] = {
      level: eased ? "yellow" : "red",
      reason: missBlocks
        ? CONCERN_MISS_UNCHANGED_REASON
        : eased
          ? "Written answer is on file — confirm the pathway honestly holds it."
          : "Still unanswered — docking is not enough.",
    };
  }
  return clampPathwayScore(
    {
      crisisDelta: delta,
      crisisReasons,
      concerns,
      ...(personal ? { stance: "employer" } : {}),
    },
    inventions,
    opts
  );
}

/**
 * Normalize AI / local score-pathway payload.
 * @param {unknown} raw
 */
export function normalizePathwayScore(raw, roles) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cd = src.crisisDelta || src.deltas || {};
  const crisisDelta = crisisDeltaValues(cd, roles);
  const crisisReasons = crisisDeltaReasons(cd, src.crisisReasons, roles);
  const concerns = {};
  const rawC = src.concerns && typeof src.concerns === "object" ? src.concerns : {};
  for (const [angle, row] of Object.entries(rawC)) {
    const level = String(row?.level || "").toLowerCase();
    if (level !== "red" && level !== "yellow" && level !== "green") continue;
    concerns[angle] = {
      level,
      reason: String(row?.reason || "").slice(0, 280),
    };
  }
  const stance = parseStance(src.stance);
  const score = { crisisDelta, crisisReasons, concerns, ...(stance ? { stance } : {}) };
  return applyIndependentBuyInClamp(score, roles);
}

/**
 * Merge an AI score with the local heuristic. Never pair an AI delta with a
 * heuristic sentence written for a different signed value.
 * @param {object} ai — from normalizePathwayScore
 * @param {object} local — from heuristicPathwayScore
 */
export function blendPathwayScore(ai, local, roles = Object.keys(ai?.crisisDelta || local?.crisisDelta || {})) {
  const keys = crisisRoleKeys(roles);
  const cd = crisisDeltaValues(ai?.crisisDelta, keys);
  const aiReasons = crisisDeltaReasons(ai?.crisisDelta, ai?.crisisReasons, keys);
  const localDelta = crisisDeltaValues(local?.crisisDelta, keys);
  const localReasons = crisisDeltaReasons(local?.crisisDelta, local?.crisisReasons, keys);
  const cdEmpty = keys.every((role) => cd[role] === 0);
  const hasReasons = keys.some((role) =>
    String(aiReasons[role] || "").trim()
  );
  const hasConcerns = Object.keys(ai?.concerns || {}).length > 0;
  const stance = parseStance(ai?.stance) || parseStance(local?.stance);
  if (cdEmpty && !hasConcerns && !hasReasons) {
    return applyIndependentBuyInClamp({
      crisisDelta: localDelta,
      crisisReasons: { ...localReasons },
      concerns: { ...(local?.concerns || {}), ...(ai?.concerns || {}) },
      ...(stance ? { stance } : {}),
    }, keys);
  }
  const crisisReasons = emptyCrisisReasons(keys);
  for (const role of keys) {
    const aiR = String(aiReasons[role] || "").trim();
    if (aiR) {
      crisisReasons[role] = clipCrisisReason(aiR);
    } else if (cd[role] === localDelta[role]) {
      crisisReasons[role] = clipCrisisReason(localReasons[role]);
    }
  }
  return applyIndependentBuyInClamp({
    crisisDelta: cd,
    crisisReasons,
    concerns: { ...(local?.concerns || {}), ...(ai?.concerns || {}) },
    ...(stance ? { stance } : {}),
  }, keys);
}

/**
 * Coverage + Bonds + Timing for the invent panel. Overall is the worst of the three.
 * @param {object|null|undefined} board
 */
function pathwayPanelFromWires(board) {
  const crises = Object.values(board.crises || {});
  const challengers = Object.values(board.challengers || {});
  const givens = [
    ...crises.map((c) => ({ ...c, kind: "crisis", lamp: c.lamp || "red" })),
    ...challengers.map((c) => ({ ...c, kind: "concern", lamp: c.lamp || "red" })),
  ];
  const reds = givens.filter((t) => t.lamp === "red").length;
  const yellows = givens.filter((t) => t.lamp === "yellow").length;
  const greens = givens.filter((t) => t.lamp === "green").length;
  const coverage =
    reds === 0 && givens.length
      ? {
          level: greens === givens.length ? "green" : "yellow",
          note: greens === givens.length ? "All lights green" : "No red lights — some still yellow",
        }
      : {
          level: "red",
          note: reds ? `${reds} light(s) still red` : "No crisis on the board",
        };
  const wired = new Set(Object.values(board.wires || {}).map((w) => w.crisisId));
  const uncovered = crises.filter((c) => !wired.has(c.id));
  const bonds = !crises.length
    ? { level: "red", note: "No crisis on the board", uncovered: 0, uncoveredIds: [] }
    : uncovered.length === 0
      ? { level: "green", note: "Every crisis is plugged in", uncovered: 0, uncoveredIds: [] }
      : {
          level: wired.size ? "yellow" : "red",
          note: wired.size ? "Some crises are still unplugged" : "Plug a pathway into each crisis",
          uncovered: uncovered.length,
          uncoveredIds: uncovered.map((c) => c.id),
        };
  const wiredIds = new Set(Object.values(board.wires || {}).map((wire) => wire.pathwayId));
  const wiredPathways = Object.values(board.pathways || {}).filter((pathway) => wiredIds.has(pathway.id));
  const timing = worstPathwayTiming(board, wiredPathways, "yellow");
  timing.pending ||= hasPendingWiredImpact(board);
  const timingLevel = timing.pending ? "yellow" : timing.level || "yellow";
  const overall = worseLevel(worseLevel(coverage.level, bonds.level), timingLevel);
  return { coverage, bonds, timing, timingLevel, overall, reds, yellows, greens, givens };
}

export function boardPathwayPanel(board) {
  return pathwayPanelFromWires(board || {});
}

function pathwayReachesGiven(board, inventions, givenId) {
  const seedId = inventions?.[0]?.id;
  if (!seedId) return false;
  return givensReachedFromInvention(board, seedId).includes(givenId);
}

/**
 * Settled (and pending) crisis-delta rows for one crisis meter.
 * One row per reaching invent island.
 * @returns {Array<{ fingerprint: string, label: string, delta: number, reason: string, pending: boolean }>}
 */
export function reasonsForCrisisTile(board, crisisTile) {
  const tile =
    crisisTile && typeof crisisTile === "object"
      ? crisisTile
      : board?.tiles?.[crisisTile];
  if (!tile || tile.kind !== TILE_KIND.crisis || !isBoardEntryPlaced(tile)) return [];
  const role = tile.role || "local";
  const out = [];
  for (const inventions of listInventionPathways(board)) {
    if (!pathwayReachesGiven(board, inventions, tile.id)) continue;
    const fingerprint = pathwayContentFingerprint(inventions, board);
    const impact = board?.pathwayImpacts?.[fingerprint];
    const pending = !impact || isImpactRolePending(impact, role);
    const delta = pending ? 0 : crisisDeltaValues(impact.crisisDelta)[role] || 0;
    const reason = pending
      ? ""
      : clipCrisisReason(impact.crisisReasons?.[role]);
    out.push({
      fingerprint,
      label: pathwayScoreLabel(inventions),
      delta,
      reason,
      pending,
    });
  }
  return out;
}

/**
 * Pick at most `limit` settle chips: worst |crisis delta| first, then other
 * crises, then harshest concern (red > yellow > green).
 * @param {Array<{ kind: string, absDelta?: number, concernRank?: number }>} items
 * @param {number} [limit]
 */
/**
 * Settled island that should own lamp / HUD copy: largest |delta|, then one
 * that actually has a reason.
 * @param {Array<{ delta?: number, reason?: string, pending?: boolean }>} rows
 * @returns {{ primary: object|null, reason: string, reachingSettled: number }}
 */
function pickPrimaryCrisisReason(rows) {
  const settled = (rows || []).filter((r) => !r.pending);
  if (!settled.length) {
    return { primary: null, reason: "", reachingSettled: 0 };
  }
  const abs = (r) => Math.abs(Number(r.delta) || 0);
  const maxAbs = Math.max(...settled.map(abs));
  const amongMax = settled.filter((r) => abs(r) === maxAbs);
  const primary =
    amongMax.find((r) => String(r.reason || "").trim()) || amongMax[0];
  const reason =
    clipCrisisReason(primary?.reason) ||
    clipCrisisReason(
      settled.find((r) => String(r.reason || "").trim())?.reason
    );
  return { primary, reason, reachingSettled: settled.length };
}

/**
 * HUD tooltip suffix: net + first island why. Empty if nothing settled.
 * @param {object|null|undefined} board
 * @param {string} meterKey
 */
export function crisisMeterTooltipBits(board, meterKey) {
  const key = String(meterKey || "");
  if (!key) return "";
  let tile = null;
  for (const t of Object.values(board?.tiles || {})) {
    if (t?.kind !== TILE_KIND.crisis || !isBoardEntryPlaced(t)) continue;
    if (String(t.meterKey || t.name) === key) {
      tile = t;
      break;
    }
  }
  if (!tile) return "";
  const rows = reasonsForCrisisTile(board, tile).filter((r) => !r.pending);
  if (!rows.length) return "";
  const net = rows.reduce((s, r) => s + (Number(r.delta) || 0), 0);
  const pick = pickPrimaryCrisisReason(rows);
  const first = pick.primary || rows[0];
  const countBit =
    rows.length > 1
      ? `Net ${formatSignedDelta(net)} from ${rows.length} pathways. `
      : `This pathway: ${formatSignedDelta(first.delta)}. `;
  const why = first?.reason
    ? `${first.label}: ${formatSignedDelta(first.delta)} — ${first.reason}`
    : "";
  return `${countBit}${why}`.trim();
}

/**
 * Idea is honest for the calendar year if its claimed year ≤ currentYear
 * and feasibility is not explicitly red (pct >= 35 or null).
 * @param {object} actor — invention tile
 * @param {number} currentYear
 */
function ideaMature(actor, currentYear) {
  if (!actor || actor.kind !== TILE_KIND.invention) return false;
  const y = Number(actor.year) || 2026;
  if (y > Number(currentYear)) return false;
  if (actor.feasibilityPct != null && Number(actor.feasibilityPct) < TIMING_RED_BELOW) {
    return false;
  }
  if (actor.timingLevel === "red") return false;
  return true;
}

/** AI / heuristic timing level → pct for the honesty bar. */
const TIMING_LEVEL_PCT = {
  red: 20,
  yellow: 50,
  green: 85,
};

/** pct < this is red (25% product of two yellows is red). */
const TIMING_RED_BELOW = 35;

/**
 * @param {"red"|"yellow"|"green"|string} level
 * @returns {number}
 */
export function timingLevelToPct(level) {
  const k = String(level || "").toLowerCase();
  return TIMING_LEVEL_PCT[k] ?? 50;
}

/**
 * Offline guess: complementary worlds (split converter) or distinct emTechs.
 * @param {object} a
 * @param {object} b
 */
export function heuristicConverges(a, b) {
  if (!a || !b || a.id === b.id) return false;
  if (a.kind !== TILE_KIND.invention || b.kind !== TILE_KIND.invention) {
    return false;
  }
  const pa = String(a.polarity || "");
  const pb = String(b.polarity || "");
  if (pa === "split" || pb === "split") return true;
  const ta = String(a.techId || "");
  const tb = String(b.techId || "");
  return Boolean(ta && tb && ta !== tb);
}

function worstPathwayTiming(board, pathways, emptyLevel) {
  let worst = null;
  let pending = false;
  for (const pathway of pathways) {
    const row = effectiveTiming(pathway, board.useCases, board.questYear ?? 2026);
    pending ||= Boolean(row.pending) || pathway.ingredients.some((ing) => ing.timingPending);
    const level = row.timingLevel;
    if (!worst || (level === worst.level
      ? (row.timingPct ?? Infinity) < (worst.pct ?? Infinity)
      : worseLevel(level, worst.level) === level)) {
      worst = {
        pct: row.timingPct,
        level,
        count: pathway.ingredients.length,
        rdFactor: pathway.rdBoost?.factor || 1,
      };
    }
  }
  return { ...(worst || { pct: null, level: emptyLevel, count: 0, rdFactor: 1 }), pending };
}

/** Rank by timing severity, using the lower percentage to break ties. */
export function boardWorstPathwayTiming(board) {
  return worstPathwayTiming(board, Object.values(board?.pathways || {}), "red");
}

function hasPendingWiredImpact(board) {
  return Object.values(board?.wires || {}).some((wire) => {
    const pathway = board.pathways?.[wire.pathwayId];
    const crisis = board.crises?.[wire.crisisId];
    if (!pathway || !crisis) return false;
    const impact = board.pathwayImpacts?.[modelFingerprint(pathway, board)];
    return isImpactRolePending(impact, crisis.role || "local");
  });
}

/**
 * True while the Pathway panel should spin: a given lamp is re-scoring
 * or a bonded pathway is still re-checking timing.
 * @param {object|null|undefined} board
 */
export function boardPathwayReevaluating(board) {
  return boardWorstPathwayTiming(board).pending ||
    hasPendingWiredImpact(board) ||
    Object.values(board?.challengers || {}).some((row) => row.posePending || row.answerPending) ||
    Object.values(board?.arguments || {}).some((row) => row.pending);
}

/**
 * Cache key for per-tile timing assess (no name).
 * @param {object} tile
 * @param {number} year
 */
export function tileTimingCacheKey(tile, year, sourceKey = "", board = null) {
  const parts = [
    tile?.id || "",
    Number(year) || 0,
    String(tile?.techId || ""),
    String(tile?.howText || "").trim(),
  ];
  if (board && tile?.id) {
    const pathway = Object.values(board.pathways || {}).find((pw) => pw.ingredients.some((ing) => ing.id === tile.id));
    const ing = pathway?.ingredients?.find((row) => row.id === tile.id);
    const argIds = [
      ...new Set([...(pathway?.argumentIds || []), ...(ing?.argumentIds || tile?.argumentIds || [])]),
    ];
    parts.push(argIds.map((id) => [id, board.arguments?.[id]?.claim || ""]));
  }
  const source = String(sourceKey || "");
  if (source) parts.push(source);
  return semanticDigest("tile-timing-v1", parts);
}

/**
 * Given ids adjacent to any tile in the invention component of tileId.
 * @param {object|null|undefined} board
 * @param {string} tileId
 * @returns {string[]}
 */
function givensReachedFromInvention(board, ingredientId) {
  const path = Object.values(board?.pathways || {}).find((pw) =>
    pw.ingredients.some((ingredient) => ingredient.id === ingredientId)
  );
  if (!path) return [];
  return [...new Set([
    ...Object.values(board.wires || {}).filter((row) => row.pathwayId === path.id).map((row) => row.crisisId),
    ...Object.values(board.challengers || {}).filter((row) => row.pathwayId === path.id).map((row) => row.id),
  ])];
}

/**
 * Concern tiles docked onto this invention pathway.
 * @param {object|null|undefined} board
 * @param {object[]} inventions
 * @returns {object[]}
 */
export function concernsReachedFromPathway(board, inventions) {
  const pathway = pathwayForIngredientIds(board, inventions);
  return Object.values(board?.challengers || {})
    .filter((ch) => ch.pathwayId === pathway?.id && ch.angle);
}
