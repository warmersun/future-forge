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

import { GAME, clampChallengerCount } from "../data.js";

import { crisisRoleKeys, crisisDeltaValues, crisisDeltaReasons } from "./crisis-delta.js?v=crisis-role-3";

import { createPathwayBoard, isPathwayBoard, ideaProvenance, projectToTiles, boardHolds as pathwayBoardHolds, CONVERGENCE_FACTOR } from "./pathway-model.js?v=deals-1";

export function isBoardEntryPlaced(entry) {
  return entry?.onBoard ?? (entry?.q != null && entry?.r != null);
}

export const TILE_KIND = {
  invention: "invention",
  crisis: "crisis",
  concern: "concern",
  rd: "rd",
  argument: "argument",
};

/** Free invention-to-invention acceleration (smaller than a lucky 2× R&D). */
const CONCERN_ANGLES = ["nature", "moloch", "ethicist", "stakeholder"];

/** All authored crisis tiles, not merely the meters reached by an invention. */
function boardCrisisRoles(board) {
  return crisisRoleKeys(Object.values(board?.tiles || {})
    .filter((tile) => tile?.kind === TILE_KIND.crisis));
}

const CRISIS_ROLE_DEFAULT_NAMES = {
  local: "Here and now",
  global: "Root cause",
  support: "Public support",
  livelihood: "Runway",
  fulfillment: "Fit",
  buyIn: "The company",
};

/**
 * Empty board document.
 * @returns {object}
 */
export function createEmptyBoard() {
  return {
    ...createPathwayBoard(),
    tiles: {},
    concernTargetCount: clampChallengerCount(GAME.challengerCount),
    concernRoster: null,
    pressureBase: null,
    activeConsiderationIds: [],
  };
}

function cloneSourceInquiry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const key = String(raw.key || "").slice(0, 8000);
  const focus = String(raw.focus || "").slice(0, 280);
  const connection = String(raw.connection || "").slice(0, 280);
  const question = String(raw.question || "").slice(0, 400);
  if (!key && !focus && !connection && !question) return undefined;
  return {
    ...(key ? { key } : {}),
    ...(focus ? { focus } : {}),
    ...(connection ? { connection } : {}),
    ...(question ? { question } : {}),
  };
}

function cloneTile(tile) {
  const copy = { ...tile };
  const snap = cloneSourceInquiry(tile?.sourceInquiry);
  if (snap) copy.sourceInquiry = snap;
  else delete copy.sourceInquiry;
  return copy;
}

function cloneIslandHow(src) {
  if (!src || typeof src !== "object") return {};
  return Object.fromEntries(
    Object.entries(src)
      .filter(([k, v]) => k && v && String(v.text || "").trim())
      .map(([k, v]) => [
        String(k),
        {
          text: String(v.text).slice(0, 8000),
          source: v.source === "ai" ? "ai" : "user",
        },
      ])
  );
}

/**
 * Deep-ish clone of a board (tiles are plain objects).
 * @param {object|null|undefined} board
 */
export function cloneBoard(board) {
  if (!board) return createEmptyBoard();
  if (isPathwayBoard(board)) return structuredClone(board);
  const base = board.pressureBase;
  const impacts = board.pathwayImpacts || {};
  const roles = boardCrisisRoles(board);
  const next = {
    tiles: Object.fromEntries(
      Object.entries(board.tiles || {}).map(([id, t]) => [id, cloneTile(t)])
    ),
    concernsSummoned: Boolean(board.concernsSummoned),
    concernTargetCount: clampChallengerCount(
      board.concernTargetCount ?? GAME.challengerCount
    ),
    concernRoster: Array.isArray(board.concernRoster)
      ? board.concernRoster.map(String)
      : null,
    evalSeq: Number(board.evalSeq) || 0,
    pressureBase:
      base && typeof base === "object"
        ? Object.fromEntries(
            Object.entries(base).map(([k, v]) => [k, Number(v) || 0])
          )
        : null,
    pathwayImpacts: Object.fromEntries(
      Object.entries(impacts).map(([fp, row]) => [
        fp,
        {
          inventionIds: Array.isArray(row?.inventionIds)
            ? row.inventionIds.map(String)
            : [],
          crisisDelta: crisisDeltaValues(row?.crisisDelta, roles),
          crisisReasons: crisisDeltaReasons(
            row?.crisisDelta,
            row?.crisisReasons,
            roles
          ),
          concerns:
            row?.concerns && typeof row.concerns === "object"
              ? Object.fromEntries(
                  Object.entries(row.concerns).map(([a, c]) => [
                    a,
                    {
                      level: String(c?.level || "red"),
                      reason: String(c?.reason || "").slice(0, 280),
                    },
                  ])
                )
              : {},
          pending: Boolean(row?.pending),
          concernsPending: Boolean(row?.concernsPending),
          ...(row?.concernKey != null
            ? { concernKey: String(row.concernKey) }
            : {}),
        },
      ])
    ),
    pathwayEaseAwards: { ...(board.pathwayEaseAwards || {}) },
    convergences: cloneConvergences(board.convergences),
    islandHow: cloneIslandHow(board.islandHow),
    rulesWeatherKey: String(board.rulesWeatherKey ?? ""),
    sourceInquiryKey: String(board.sourceInquiryKey ?? ""),
    activeConsiderationIds: Array.isArray(board.activeConsiderationIds)
      ? board.activeConsiderationIds.map(String)
      : [],
  };
  return next;
}

/**
 * @param {object|null|undefined} src
 */
function cloneConvergences(src) {
  const out = {};
  if (!src || typeof src !== "object") return out;
  for (const [k, row] of Object.entries(src)) {
    if (!row || typeof row !== "object") continue;
    out[k] = {
      enhancedId: String(row.enhancedId || ""),
      factor: Number(row.factor) || CONVERGENCE_FACTOR,
      title: String(row.title || "").slice(0, 80),
      reason: String(row.reason || "").slice(0, 400),
      ...(row.stale ? { stale: true } : {}),
    };
  }
  return out;
}

const CONVERGENCE_AI_CAP = 8;

/**
 * Judged pairs for the co-inventor and voice. Empty when none are stored.
 * @param {object|null|undefined} board
 * @param {(techId: string) => string} [techNameOf]
 */
export function convergencesForAi(board, techNameOf = () => "") {
  const out = [];
  for (const pathway of Object.values(board?.pathways || {})) {
    for (const row of pathway.convergences || []) {
      const ingredientIds = [row.aId, row.bId].filter(Boolean).length === 2
        ? [row.aId, row.bId] : String(row.pairKey || row.key || "").split("|");
      const ingredients = ingredientIds.map((id) => pathway.ingredients.find((ing) => ing.id === id));
      const techIds = ingredients.map((ing) => ing?.techId || null);
      out.push({
        tileIds: ingredientIds,
        techIds,
        techNames: ingredients.map((ing) => techNameOf(ing?.techId) || ing?.title || "Pathway ingredient"),
        title: row.title || "Synergy",
        reason: row.reason || "",
        factor: Number(row.factor) || CONVERGENCE_FACTOR,
      });
      if (out.length >= CONVERGENCE_AI_CAP) return out;
    }
  }
  return out;
}

/**
 * Format a multiplier for HUD / tile face (0.75 → "0.75×").
 * @param {number} factor
 */
export function formatFactor(factor) {
  const n = Number(factor);
  if (!Number.isFinite(n)) return "1×";
  const rounded = Math.round(n * 100) / 100;
  const s = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return `${s}×`;
}

/**
 * Seed crisis meter tiles from a mission (active roles only).
 * Place and named person are NOT tiles.
 * @param {object} mission
 * @param {object} [opts]
 * @param {number} [opts.startQ]
 * @param {number} [opts.startR]
 */
export function seedCrisisBoard(mission, opts = {}) {
  const board = createEmptyBoard();
  const roles = Array.isArray(mission?.crisisRoles)
    ? mission.crisisRoles
    : mission?.crisisRoles == null
      ? inferRolesFromPressure(mission?.pressure)
      : [];
  const keys = Object.keys(mission?.pressure || {});

  roles.forEach((role, i) => {
    const id = `crisis-${role}`;
    const name =
      (keys[i] != null ? keys[i] : null) ||
      CRISIS_ROLE_DEFAULT_NAMES[role] ||
      role;
    board.crises[id] = {
      id,
      name,
      role,
      meterKey: name,
      lamp: "yellow",
      initialLamp: "yellow",
      lampPending: false,
      lampEvalKey: null,
      artUrl: null,
      imagePrompt: null,
      description: String(mission?.pressureDesc?.[name] || "").slice(0, 400),
    };
  });
  const pressure = mission?.pressure || {};
  board.pressureBase = Object.fromEntries(
    Object.entries(pressure).map(([k, v]) => [
      k,
      Math.max(0, Math.min(5, Math.round(Number(v) || 0))),
    ])
  );
  if (mission?.focus === "personal") board.focus = "personal";
  board.pathwayImpacts = {};
  board.concernTargetCount = clampChallengerCount(
    opts.challengerCount ?? mission?.challengerCount ?? GAME.challengerCount
  );
  board.concernRoster = null;
  board.concernsSummoned = false;
  return projectToTiles(board);
}

/**
 * @param {Record<string, number>|null|undefined} pressure
 * @returns {string[]}
 */
function inferRolesFromPressure(pressure) {
  const n = Object.keys(pressure || {}).length;
  if (n <= 0) return ["local", "global", "support"];
  if (n === 1) return ["local"];
  if (n === 2) return ["local", "support"];
  return ["local", "global", "support"];
}

/**
 * Angles that already have concern tiles on this board.
 * @param {object} board
 * @returns {string[]}
 */
export function concernAnglesOnBoard(board) {
  const out = [];
  for (const t of Object.values(board?.tiles || {})) {
    if (t.kind !== TILE_KIND.concern || !t.angle) continue;
    if (!out.includes(t.angle)) out.push(t.angle);
  }
  return out;
}

/**
 * Target how many challengers this board must face.
 * @param {object} board
 */
function concernTargetCount(board) {
  return clampChallengerCount(
    board?.concernTargetCount ?? GAME.challengerCount
  );
}

/**
 * Shuffle-sample N distinct angles from CONCERN_ANGLES.
 * @param {number} count
 * @param {() => number} [rng] — Math.random-compatible
 * @returns {string[]}
 */
function sampleConcernRoster(count, rng = Math.random) {
  const n = clampChallengerCount(count);
  const pool = CONCERN_ANGLES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, n);
}

/**
 * Ensure board has a frozen concernRoster of length concernTargetCount.
 * Idempotent once roster is set.
 * @param {object} board
 * @param {number} [count]
 * @param {() => number} [rng]
 */
export function ensureConcernRoster(board, count = null, rng = Math.random) {
  const next = cloneBoard(board);
  const target = clampChallengerCount(
    count ?? next.concernTargetCount ?? GAME.challengerCount
  );
  next.concernTargetCount = target;
  if (Array.isArray(next.concernRoster) && next.concernRoster.length === target) {
    // Drop unknown / dupes while keeping order
    const seen = new Set();
    next.concernRoster = next.concernRoster.filter((a) => {
      if (!CONCERN_ANGLES.includes(a) || seen.has(a)) return false;
      seen.add(a);
      return true;
    });
    if (next.concernRoster.length === target) return next;
  }
  next.concernRoster = sampleConcernRoster(target, rng);
  return next;
}

/**
 * Concern angles in the session roster that are not yet placed.
 * If roster not created yet, returns [] (call ensureConcernRoster before summoning).
 * @param {object} board
 * @returns {string[]}
 */
export function remainingConcernAngles(board) {
  const on = new Set(concernAnglesOnBoard(board));
  const roster = Array.isArray(board?.concernRoster)
    ? board.concernRoster
    : null;
  if (!roster || !roster.length) return [];
  return roster.filter((a) => CONCERN_ANGLES.includes(a) && !on.has(a));
}

/**
 * Tech ids with at least one invention tile placed on the pathway board.
 * Tray tiles (null q/r) do not count.
 * @param {object} board
 * @returns {string[]}
 */
export function techIdsFromBoard(board) {
  return placedTechEconomy(board).all;
}

/**
 * A collector card plays as an invention tile and does not spend stack resources.
 * @param {object|null|undefined} tile
 */
function isCollectorTile(tile) {
  if (!tile || typeof tile !== "object") return false;
  if (tile.origin === "collector") return true;
  return Boolean(tile.collectorCardId);
}

/**
 * Placed invention techs. A tech is paid when any non-collector tile of it is on the field.
 * Collector-only techs occupy a stack slot and do not bill.
 * @param {object|null|undefined} board
 * @returns {{ all: string[], paid: string[], collectorOnly: string[] }}
 */
export function placedTechEconomy(board) {
  const paid = new Set();
  const seen = new Set();
  const all = [];
  for (const t of Object.values(board?.tiles || {})) {
    if (t?.kind !== TILE_KIND.invention || !t.techId) continue;
    if (!isBoardEntryPlaced(t)) continue;
    if (!seen.has(t.techId)) {
      seen.add(t.techId);
      all.push(t.techId);
    }
    if (!isCollectorTile(t)) paid.add(t.techId);
  }
  return {
    all,
    paid: all.filter((id) => paid.has(id)),
    collectorOnly: all.filter((id) => !paid.has(id)),
  };
}

/**
 * Stack membership change plus which techs newly require a resource charge.
 * A collector card that introduces an emTech is a free add. A later non-collector
 * tile of that emTech is newly paid even though the slot already exists.
 * @param {object|null|undefined} prevBoard
 * @param {object|null|undefined} nextBoard
 */
export function stackBillingDelta(prevBoard, nextBoard) {
  const prev = placedTechEconomy(prevBoard);
  const next = placedTechEconomy(nextBoard);
  const prevSet = new Set(prev.all);
  const nextSet = new Set(next.all);
  const prevPaid = new Set(prev.paid);
  const newlyPaid = next.paid.filter((id) => !prevPaid.has(id));
  const bill = new Set(newlyPaid);
  return {
    placedIds: next.all,
    addedIds: next.all.filter((id) => !prevSet.has(id)),
    removedIds: prev.all.filter((id) => !nextSet.has(id)),
    newlyPaid,
    freeAdds: next.all.filter((id) => !prevSet.has(id) && !bill.has(id)),
  };
}

/**
 * Tray → field plan. `charge` is AP/Budget/Will. `newSlot` counts toward the stack cap.
 * A collector tile never charges. It does not mark its emTech as paid.
 * @param {object|null|undefined} tile
 * @param {object|null|undefined} board
 * @param {string[]} [selectedTechIds]
 * @returns {{ charge: boolean, newSlot: boolean }}
 */
export function stackPlacementPlan(tile, board, selectedTechIds) {
  if (!tile?.techId || isBoardEntryPlaced(tile)) {
    return { charge: false, newSlot: false };
  }
  const econ = placedTechEconomy(board);
  const selected = (selectedTechIds || []).includes(tile.techId);
  const onField = econ.all.includes(tile.techId);
  if (isCollectorTile(tile)) {
    return { charge: false, newSlot: !onField && !selected };
  }
  const alreadyPaid =
    econ.paid.includes(tile.techId) ||
    (selected && !econ.collectorOnly.includes(tile.techId));
  return {
    charge: !alreadyPaid,
    newSlot: !onField && !selected,
  };
}

/**
 * Afford several new tray tiles as one delta.
 * Later tiles see earlier accepts, so one tech is not charged or slotted twice,
 * and two techs that each fit alone can still fail together.
 * @param {object[]} tiles
 * @param {{
 *   selectedTechIds?: string[],
 *   board?: object|null,
 *   stackCap?: number,
 *   apEnabled?: boolean,
 *   budgetWillEnabled?: boolean,
 *   spendableAp?: number,
 *   spendableBudget?: number,
 *   spendableWill?: number,
 *   costFor?: (techId: string) => { budget?: number, will?: number }|null,
 * }} ctx
 * @returns {{ ok: true } | { ok: false, error?: string, techId?: string }}
 */
export function stackBatchPlacementGate(tiles, ctx = {}) {
  const selected = new Set(ctx.selectedTechIds || []);
  const econ = placedTechEconomy(ctx.board);
  const onField = new Set(econ.all);
  const paid = new Set(econ.paid);
  const collectorOnly = new Set(econ.collectorOnly);
  const charged = new Set();
  let ap = Number(ctx.spendableAp) || 0;
  let budget = Number(ctx.spendableBudget) || 0;
  let will = Number(ctx.spendableWill) || 0;
  const cap = Number(ctx.stackCap) > 0 ? Number(ctx.stackCap) : 6;
  const apOn = Boolean(ctx.apEnabled);
  const bwOn = Boolean(ctx.budgetWillEnabled);

  for (const tile of tiles || []) {
    if (!tile?.techId || isBoardEntryPlaced(tile)) continue;
    const id = tile.techId;
    const collector = isCollectorTile(tile);
    const alreadySelected = selected.has(id);
    const alreadyOn = onField.has(id);
    const newSlot = !alreadyOn && !alreadySelected;
    if (newSlot && selected.size >= cap) {
      return { ok: false, error: "stack full", techId: id };
    }
    const alreadyPaid =
      paid.has(id) || charged.has(id) || (alreadySelected && !collectorOnly.has(id));
    const charge = !collector && !alreadyPaid;
    if (charge) {
      const cost = ctx.costFor?.(id);
      if (!cost) return { ok: false, techId: id };
      if (apOn && ap < 1) return { ok: false, error: "no_ap", techId: id };
      if (bwOn) {
        const needBudget = Number(cost.budget) || 0;
        const needWill = Number(cost.will) || 0;
        if (budget < needBudget) return { ok: false, error: "no_budget", techId: id };
        if (will < needWill) return { ok: false, error: "no_will", techId: id };
        budget -= needBudget;
        will -= needWill;
      }
      if (apOn) ap -= 1;
      charged.add(id);
      paid.add(id);
      collectorOnly.delete(id);
    }
    if (newSlot) {
      selected.add(id);
      onField.add(id);
      if (collector) collectorOnly.add(id);
    }
  }
  return { ok: true };
}

/**
 * Tech ids on invention tiles that sit in a yellow/green given's pathway.
 * Tray tiles and isolated (undocked) inventions do not count.
 * Call on a held quest: those pathways are the invents that passed the
 * challenge and held.
 * @param {object} board
 * @returns {string[]}
 */
export function creditedTechIdsFromBoard(board) {
  const ids = new Set();
  for (const wire of Object.values(board?.wires || {})) {
    const crisis = board.crises?.[wire.crisisId];
    if (crisis?.lamp !== "yellow" && crisis?.lamp !== "green") continue;
    for (const ingredient of board.pathways?.[wire.pathwayId]?.ingredients || []) {
      if (ingredient.techId) ids.add(ingredient.techId);
    }
  }
  return [...ids];
}

/** Cap for leaderboard / outcome pathway write-ups. */
export const PATHWAY_TEXT_MAX = 4000;

/**
 * Win: concerns summoned AND every active given lamp is yellow or green.
 * @param {object} board
 */
export function boardHolds(board, opts = {}) {
  if (isPathwayBoard(board)) return pathwayBoardHolds(board, board.questYear ?? 2026, opts);
  if (!board?.concernsSummoned) return false;
  const givens = Object.values(board.tiles || {}).filter(
    (t) => t.kind === TILE_KIND.crisis || t.kind === TILE_KIND.concern
  );
  if (!givens.length) return false;
  return givens.every((t) => t.lamp === "yellow" || t.lamp === "green");
}

/**
 * True when incoming should replace a local pathway board on MP hydrate.
 * Keeps a richer local board (minted idea tiles, seeded meters) when the
 * snapshot is a stale subset — Ask-for-ideas races the next WS patch.
 * @param {object|null|undefined} local
 * @param {object|null|undefined} incoming
 * @param {{ forceIncoming?: boolean, keepLocal?: boolean }} [opts]
 */
/** True when art is an inline data URL (too large for room WebSockets). */
function isInlineArtUrl(url) {
  return String(url || "").startsWith("data:");
}

/**
 * Room/public projections never carry private item references. Continue
 * explicitly retains the reference, but never a temporary URL or image bytes.
 * @param {object|null|undefined} board
 * @param {{privateSave?: boolean}} [opts]
 */
export function boardForWire(board, { privateSave = false } = {}) {
  const next = cloneBoard(board);
  function projectArt(row) {
    if (!row || typeof row !== "object") return;
    if (row.itemRef || row.sharedArt) {
      row.artUrl = null;
      row.artPending = false;
      const ref = privateSave === true && ideaProvenance(row).itemRef;
      if (ref) row.itemRef = ref;
      else {
        delete row.itemRef;
        delete row.workbenchItem;
        // A public card has no receipt. Never repair it with a raw prompt.
        row.sharedArt = true;
      }
    } else if (isInlineArtUrl(row.artUrl)) row.artUrl = null;
  }
  // Lane 3 Innovation Workbench drafts and lens states are strictly solo/private;
  // only committed pathways and wires sync across seats.
  if ("workbench" in next) delete next.workbench;
  if ("workbenchDrafts" in next) delete next.workbenchDrafts;
  for (const t of Object.values(next.tiles || {})) {
    projectArt(t);
  }
  if (next.pathways && typeof next.pathways === "object") {
    for (const pw of Object.values(next.pathways)) {
      for (const ing of pw?.ingredients || []) {
        projectArt(ing);
      }
    }
  }
  return next;
}

/**
 * Restore local artUrl/artId onto an incoming board when the wire stripped them.
 * @param {object|null|undefined} incoming
 * @param {object|null|undefined} local
 */
export function mergeBoardArt(incoming, local) {
  if (!incoming || typeof incoming !== "object") return incoming;
  const next = cloneBoard(incoming);
  const loc = local?.tiles || {};
  for (const [id, t] of Object.entries(next.tiles || {})) {
    if (!t) continue;
    const prev = loc[id];
    if (!prev) continue;
    if ((!t.artUrl || isInlineArtUrl(t.artUrl)) && prev.artUrl) {
      t.artUrl = prev.artUrl;
    }
    if (!t.artId && prev.artId) t.artId = prev.artId;
    const inHasTiming =
      t.timingLevel === "red" ||
      t.timingLevel === "yellow" ||
      t.timingLevel === "green";
    const locHasTiming =
      prev.timingLevel === "red" ||
      prev.timingLevel === "yellow" ||
      prev.timingLevel === "green";
    if (!inHasTiming && locHasTiming) {
      t.timingLevel = prev.timingLevel;
      t.timingReason = prev.timingReason || t.timingReason || null;
      t.feasibilityPct =
        prev.feasibilityPct != null ? prev.feasibilityPct : t.feasibilityPct;
      t.timingForKey = prev.timingForKey || t.timingForKey || null;
    }
    if (prev.timingPending && !t.timingPending) t.timingPending = true;
  }
  return next;
}

export function preferIncomingPathwayBoard(local, incoming, opts = {}) {
  if (!incoming || typeof incoming !== "object") return false;
  if (opts.forceIncoming) return true;
  if (!local || typeof local !== "object") return true;
  if (opts.keepLocal) return false;
  if (isPathwayBoard(local) && isPathwayBoard(incoming)) {
    const inRev = Number(incoming.rev) || 0;
    const locRev = Number(local.rev) || 0;
    if (inRev !== locRev) return inRev > locRev;
  }
  const localTiles = local.tiles || {};
  const incomingTiles = incoming.tiles || {};
  const localIds = Object.keys(localTiles);
  const incomingIds = Object.keys(incomingTiles);
  if (!localIds.length) return true;
  // Same tile id in the tray snapshot must not unplace a local field drop.
  for (const id of localIds) {
    const lt = localTiles[id];
    const it = incomingTiles[id];
    const localPlaced = isBoardEntryPlaced(lt);
    const incomingPlaced = isBoardEntryPlaced(it);
    if (localPlaced && !incomingPlaced) return false;
  }
  const localSet = new Set(localIds);
  let incomingHasNew = false;
  for (const id of incomingIds) {
    if (!localSet.has(id)) {
      incomingHasNew = true;
      break;
    }
  }
  if (incomingHasNew) return true;
  return incomingIds.length >= localIds.length;
}
