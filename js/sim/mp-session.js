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
 * Multiplayer coopetition session (DOM-free).
 * Shared place + personal invents + turn-based seat order.
 * Rev 6 rules: open table, layer emTech, Scale updates place, no same-turn retry.
 */

import { GAME, techById } from "../data.js";
import { cloneMission, friendsFeatureFlags, missionForFriendsPlay } from "./state.js";
import {
  applyPressureDrop,
  applyPressureRiseYears,
  clonePressure,
  totalPressure,
} from "./pressure.js";
import {
  isMpPlaceCollapsed,
  isMpQuestOver,
  isWin,
  mpEarliestInventYear,
} from "./collapse.js";
import {
  aiMoveCost,
  availableCapacity,
  techCost,
  deployActionCost,
  scaleActionCost,
  pathwayEaseGrant,
  pathwayEaseGrantFromImpacts,
  clonePathwayEasePaid,
  readSyncRdCount,
} from "./economy.js";
import {
  computeDeployDrop,
  rollDeploySuccess,
  freezeStagedDropPool,
} from "./deploy.js";
import { rankSurvivors } from "./mp-rank.js";
import { seedScenarioMilestones } from "../board/pathway-model.js?v=futurist-2";
import { foresightBankForRun } from "./run-world.js";
import { bulletinHighlight, foresightForYear } from "./world-foresight.js";
import {
  applyInventPhaseEvent,
  deriveInventPhase,
  isInventContentFrozen,
  isPathwayBoardFrozen,
} from "./invent-phase.js";
import {
  seedLiveRules,
  liveRulesOrSeed,
  writeLobbyRule,
  setRuleStatus,
  removeLobbyRule,
} from "./policy-rules.js";
import {
  stackBillingDelta,
  isBoardEntryPlaced,
  placedTechEconomy,
  seedCrisisBoard,
  createEmptyBoard,
  cloneBoard,
  boardForWire,
} from "../board/board-state.js?v=plain-1";

import { convergenceRows, isPathwayBoard, projectToTiles } from "../board/pathway-model.js?v=futurist-2";

const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
/** Same cap as select_tech / Workshop stackCap default. */
const MP_STACK_CAP = 6;

/**
 * A helper may submit a stale board. Preserve ingredients paid for by other seats.
 * @returns {{ ok: true, board: object } | { ok: false, error: string }}
 */
function restoreHelperPreservedInventions(prevBoard, incoming, prevStack, actorId) {
  if (isPathwayBoard(prevBoard) && isPathwayBoard(incoming) &&
      (Object.keys(prevBoard.pathways).length || Object.keys(incoming.pathways).length)) {
    const ownerTech = new Set(prevStack.filter((entry) => entry.addedBy !== actorId).map((entry) => entry.techId));
    const incomingIngredients = new Map(Object.values(incoming.pathways)
      .flatMap((pathway) => pathway.ingredients.map((ingredient) => [ingredient.id, ingredient])));
    let changed = false;
    for (const previous of Object.values(prevBoard.pathways)) {
      const missing = [];
      for (const ingredient of previous.ingredients) {
        if (!ownerTech.has(ingredient.techId)) continue;
        const proposed = incomingIngredients.get(ingredient.id);
        if (proposed && proposed.techId !== ingredient.techId) {
          return { ok: false, error: "not_your_layer" };
        }
        if (!proposed) missing.push(ingredient);
      }
      if (!missing.length) continue;
      const pathway = incoming.pathways[previous.id];
      const ingredients = [...(pathway?.ingredients || []), ...missing];
      incoming.pathways[previous.id] = {
        ...(pathway || previous),
        ingredients,
        customHow: ingredients.length === previous.ingredients.length && !pathway
          ? previous.customHow : "",
        convergences: convergenceRows(ingredients),
      };
      for (const ingredient of missing) {
        if (prevBoard.techTracks[ingredient.techId]) {
          incoming.techTracks[ingredient.techId] ??= prevBoard.techTracks[ingredient.techId];
        }
        for (const id of ingredient.useCaseIds || []) {
          if (prevBoard.useCases[id]) incoming.useCases[id] ??= prevBoard.useCases[id];
        }
        for (const id of ingredient.argumentIds || []) {
          if (prevBoard.arguments[id]) incoming.arguments[id] ??= prevBoard.arguments[id];
        }
      }
      for (const id of incoming.pathways[previous.id].argumentIds || []) {
        if (prevBoard.arguments[id]) incoming.arguments[id] ??= prevBoard.arguments[id];
      }
      for (const [id, wire] of Object.entries(prevBoard.wires)) {
        if (wire.pathwayId === previous.id) incoming.wires[id] ??= wire;
      }
      changed = true;
    }
    if (changed) {
      incoming.seq = Math.max(incoming.seq || 1, prevBoard.seq || 1);
      incoming.rev = Math.max(incoming.rev || 0, prevBoard.rev || 0) + 1;
    }
    return { ok: true, board: projectToTiles(incoming) };
  }
  // Accept older board snapshots during hydration of an in-flight room.
  const tiles = { ...(incoming?.tiles || {}) };
  let changed = false;
  const placed = new Set(
    Object.values(tiles)
      .filter(
        (t) => t?.kind === "invention" && t.techId && isBoardEntryPlaced(t)
      )
      .map((t) => t.techId)
  );
  for (const entry of prevStack || []) {
    if (!entry?.techId || entry.addedBy === actorId) continue;
    if (placed.has(entry.techId)) continue;
    const src = Object.values(prevBoard?.tiles || {}).find(
      (t) =>
        t?.kind === "invention" &&
        t.techId === entry.techId &&
        isBoardEntryPlaced(t)
    );
    if (!src) continue;
    if (tiles[src.id] && tiles[src.id].techId !== src.techId) {
      return { ok: false, error: "not_your_layer" };
    }
    tiles[src.id] = { ...src };
    placed.add(entry.techId);
    changed = true;
  }
  if (!changed) return { ok: true, board: incoming };
  return { ok: true, board: { ...incoming, tiles } };
}

/**
 * @param {string[]|{id:string,displayName:string,isHost?:boolean}[]} namesOrSeats
 * @param {object} [opts]
 */
export function createMpLobby(namesOrSeats = ["Alex", "Bea"], opts = {}) {
  let seats;
  if (
    Array.isArray(namesOrSeats) &&
    namesOrSeats.length &&
    typeof namesOrSeats[0] === "object" &&
    namesOrSeats[0]?.id
  ) {
    seats = namesOrSeats.slice(0, MAX_PLAYERS).map((s, i) => ({
      id: String(s.id),
      displayName: String(s.displayName || `Player ${i + 1}`).slice(0, 24),
      isHost: Boolean(s.isHost) || i === 0,
    }));
    // ensure exactly one host flag if none
    if (!seats.some((s) => s.isHost) && seats[0]) seats[0].isHost = true;
  } else {
    const list = (namesOrSeats.length ? namesOrSeats : ["Alex", "Bea"])
      .map((n) => String(n || "").trim())
      .filter(Boolean)
      .slice(0, MAX_PLAYERS);
    while (list.length < MIN_PLAYERS) list.push(`Player ${list.length + 1}`);
    seats = list.map((n, i) => ({
      id: `seat-${i}`,
      displayName: n.slice(0, 24),
      isHost: i === 0,
    }));
  }

  const host = seats.find((s) => s.isHost) || seats[0];

  return {
    schemaVersion: 2,
    mode: opts.mode || "hotseat",
    seats,
    seatOrder: seats.map((s) => s.id),
    activeIndex: Math.max(0, seats.findIndex((s) => s.id === host?.id)),
    firstPlayerId: host?.id || seats[0]?.id,
    round: 1,
    place: null,
    invents: {},
    questMeta: null,
    settings: {
      apMax: opts.apMax ?? GAME.apMax ?? 3,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      turnBased: true,
      personalInventions: true,
      sharedPlace: true,
      openTable: true,
      layerEmTechOnOthers: true,
      actorPaysCosts: true,
      waitEndsTurn: false,
      deployStages: true,
      multiplayer: true,
      ...opts.settings,
    },
    version: 0,
    ranking: null,
    log: [],
  };
}

/** Public JSON-safe snapshot of an mp session (no functions). */
export function publicMpState(session) {
  if (!session) return null;
  return {
    schemaVersion: session.schemaVersion,
    mode: session.mode,
    seats: (session.seats || []).map((s) => ({ ...s })),
    seatOrder: [...(session.seatOrder || [])],
    activeIndex: session.activeIndex,
    /** Canonical active seat — clients must not recompute from activeIndex alone */
    activeSeatId: activeSeatId(session),
    firstPlayerId: session.firstPlayerId,
    round: session.round,
    place: session.place
      ? {
          ...session.place,
          mission: cloneMission(session.place.mission),
          pressure: clonePressure(session.place.pressure),
          rules: liveRulesOrSeed(
            session.place.rules,
            session.place.mission?.rules,
            session.place.year ?? session.place.mission?.startYear
          ),
        }
      : null,
    invents: Object.fromEntries(
      Object.entries(session.invents || {}).map(([k, f]) => [
        k,
        {
          ...f,
          stack: (f.stack || []).map((x) => ({ ...x })),
          pathwayBoard: f.pathwayBoard ? boardForWire(f.pathwayBoard) : f.pathwayBoard,
        },
      ])
    ),
    questMeta: session.questMeta
      ? {
          mission: cloneMission(session.questMeta.mission),
          globalId: session.questMeta.globalId,
        }
      : null,
    settings: { ...(session.settings || {}) },
    version: session.version,
    ranking: session.ranking
      ? {
          ...session.ranking,
          rows: (session.ranking.rows || []).map((r) => ({ ...r })),
        }
      : null,
    questExit: session.questExit
      ? {
          votes: { ...(session.questExit.votes || {}) },
          resolved: Boolean(session.questExit.resolved),
          ...(() => {
            const t = questExitTally(session);
            return { yes: t.yes, total: t.total, reached: t.reached };
          })(),
        }
      : null,
    openTable: getOpenTable(session),
  };
}

export function activeSeatId(session) {
  const order = session.seatOrder || [];
  if (!order.length) return null;
  const i = Math.max(0, Math.min(session.activeIndex || 0, order.length - 1));
  return order[i];
}

export function activeSeat(session) {
  const id = activeSeatId(session);
  return session.seats?.find((s) => s.id === id) || null;
}

/** Active seat's personal invent (not the scenario Challenge). */
export function activeInvent(session) {
  const id = activeSeatId(session);
  return id ? session.invents?.[id] || null : null;
}


/** Attach scenario data for the next/current Quest (crisis episode). */
export function setMpQuest(session, mission, globalId) {
  return {
    ...session,
    questMeta: {
      mission: missionForFriendsPlay(mission),
      globalId: globalId || mission?.globalId || null,
    },
  };
}


/**
 * Designate first player before start. seatId | "host" | "random"
 */
export function setFirstPlayer(session, choice = "host") {
  const seats = session.seats || [];
  if (!seats.length) return session;
  let id = seats[0].id;
  if (choice === "host") {
    id = seats.find((s) => s.isHost)?.id || seats[0].id;
  } else if (choice === "random") {
    id = seats[Math.floor(Math.random() * seats.length)].id;
  } else if (seats.some((s) => s.id === choice)) {
    id = choice;
  }
  const order = [...(session.seatOrder || seats.map((s) => s.id))];
  const idx = order.indexOf(id);
  return {
    ...session,
    firstPlayerId: id,
    activeIndex: idx >= 0 ? idx : 0,
  };
}

/**
 * Personal invent calendar year (Wait advances this, not shared place.year alone).
 * @param {object|null|undefined} invent
 * @param {object|null|undefined} place
 */
export function inventYear(invent, place = null) {
  if (invent?.year != null && Number.isFinite(Number(invent.year))) return Number(invent.year);
  // Do not fall back to place.year for missing invent calendars — place.year is the
  // scenario baseline / legacy field, not "this invent already waited".
  return place?.mission?.startYear ?? GAME.startYear ?? 2026;
}

export function inventWaits(invent, place = null) {
  if (invent?.waits != null) return invent.waits;
  return place?.waits ?? 0;
}


/** Create a personal invent seat for one player in a Challenge. */
function createInvent(seat, settings, mission = null) {
  const res = mission?.resources || {};
  const apMax = res.apMax ?? settings.apMax ?? GAME.apMax ?? 3;
  const startYear = mission?.startYear ?? GAME.startYear ?? 2026;
  const budgetCap = res.startingBudget ?? GAME.startingBudget ?? 5;
  const willCap = res.startingWill ?? GAME.startingWill ?? 3;
  return {
    seatId: seat.id,
    displayName: seat.displayName,
    ap: apMax,
    apMax,
    budget: budgetCap,
    budgetCap,
    will: willCap,
    willCap,
    willSpent: 0,
    rdCount: 0,
    pathwayEasePaid: {},
    apSpentThisTurn: 0,
    /** Personal invent calendar — Wait / +1 yr / +2 yrs advances this, not place.year */
    year: startYear,
    waits: 0,
    inventionName: "",
    inventionHow: "",
    inventionImpact: "",
    /** Personal pathway board */
    pathwayBoard: mission
      ? seedScenarioMilestones(seedCrisisBoard(mission), mission, foresightBankForRun({ mission }), startYear)
      : createEmptyBoard(),
    concernsSummoned: false,
    pathwayHeld: false,
    /** @type {{ techId: string, addedBy: string, free?: boolean }[]} */
    stack: [],
    abandoned: false,
    turnPhase: "act", // act | scrutiny | …
    /** Lifecycle: invent | concerns | resolved | abandoned (+ legacy aliases) */
    inventPhase: "invent",
    /** True after challenge fail until reopen or re-enter challenge (content frozen) */
    challengeLocked: false,
    challengePassed: false,
    challengeVerdict: null,
    challengeClearMode: null, // defend | fix | sidestep | null
    challengeAnswer: "",
    hadChallengeAttempt: false,
    lastChallengeVerdict: null,
    /** Live challenge UI for spectators (angle + speech + optional scrutiny snapshot) */
    challengeAngle: null,
    challengeSpeech: "",
    challengeQuestion: "",
    /** Live defense draft / judging flags for follow-along */
    challengeJudging: false,
    challengeMoveMode: null,
    /** @type {object|null} public scrutiny combat state for follow-along */
    scrutinyPublic: null,
    /** Challenge feedback HTML (sidestep / defend result) for spectators */
    challengeFeedback: "",
    deployStage: "none", // none | pilot_ok | scaled | new_normal
    pilotFailedThisTurn: false,
    scaleFailedThisTurn: false,
    /** True if this invent jumped its personal year during the current seat-round (cleared on table wrap). */
    waitedThisRound: false,
    stagedDropPool: 0,
    impactDropTotal: 0,
    successfulScales: 0,
    landedSolvingScale: false,
    contributionBudgetSpent: 0,
    contributionApSpent: 0,
    contributionWillSpent: 0,
    lastNews: "",
    /** Lightweight Imagine sync — only a revision number, never image bytes */
    visionRev: 0,
    visionSessionId: "",
  };
}

/** Start a Quest (crisis episode) with fresh personal invents. */
export function startMpQuest(session) {
  const mission = missionForFriendsPlay(session.questMeta?.mission);
  if (!mission) return { ok: false, error: "mission_required", session };
  if ((session.seats || []).length < MIN_PLAYERS) {
    return { ok: false, error: "min_players", session };
  }

  const invents = {};
  for (const seat of session.seats) {
    invents[seat.id] = createInvent(seat, session.settings, mission);
  }

  // Ensure activeIndex points at firstPlayer
  let next = setFirstPlayer(session, session.firstPlayerId || "host");
  // place.year is the scenario baseline (present). Personal invent calendars live on invents.
  const place = {
    mission: cloneMission(mission),
    globalId: session.questMeta.globalId || mission.globalId || null,
    year: mission.startYear ?? GAME.startYear ?? 2026,
    waits: 0,
    turn: 0,
    pressure: clonePressure(mission.pressure || {}),
    lastNews: "Quest started — invent, clear hard questions, and hold the pathway.",
    rules: seedLiveRules(mission.rules, mission.startYear ?? GAME.startYear ?? 2026),
    /** Cleared each new Quest — year foresight for HUD reopen */
    lastYearBulletin: null,
    status: "playing", // playing | won | collapsed | abandoned_by_vote
    collapseYear: mission.collapseYear ?? 2036,
    solverSeatId: null,
  };

  // Refill active invent AP (already full)
  next = {
    ...next,
    invents,
    place,
    /** Majority leave-Quest votes (strict majority of connected seats when resolved in room) */
    questExit: { votes: {}, resolved: false },
    version: (session.version || 0) + 1,
    round: 1,
    ranking: null,
    log: [{ type: "quest_start", year: place.year }],
  };
  return { ok: true, session: next };
}


/**
 * Strict majority: yes > total/2 (ties fail). total is number of voters in denominator.
 * @param {number} yes
 * @param {number} total
 */
export function questExitMajorityReached(yes, total) {
  const y = Math.max(0, Math.floor(Number(yes) || 0));
  const t = Math.max(0, Math.floor(Number(total) || 0));
  if (t <= 0) return false;
  return y > t / 2;
}

/**
 * Count leave-Quest votes.
 * @param {object} session
 * @param {{ eligibleIds?: string[]|Set<string> }} [opts] — if set, only these seats count in m
 */
export function questExitTally(session, opts = {}) {
  const votes = session?.questExit?.votes || {};
  const order = session?.seatOrder || Object.keys(session?.invents || {});
  let eligible = order;
  if (opts.eligibleIds) {
    const set =
      opts.eligibleIds instanceof Set
        ? opts.eligibleIds
        : new Set(opts.eligibleIds);
    eligible = order.filter((id) => set.has(id));
  }
  const yes = eligible.filter((id) => votes[id]).length;
  const total = eligible.length;
  return {
    yes,
    total,
    reached: questExitMajorityReached(yes, total),
    votes: { ...votes },
  };
}

function tileIdsOfKind(board, kind) {
  return Object.values(board?.tiles || {})
    .filter((t) => t.kind === kind)
    .map((t) => t.id)
    .sort();
}

function sameIdList(a, b) {
  if (a.length !== b.length) return false;
  return a.every((id, i) => id === b[i]);
}

/**
 * Helpers may add/move invention tiles on another invent.
 * They may not summon, drop, or rewrite challenger tiles.
 * @param {object|null|undefined} prev
 * @param {object} next
 */
function concernReplyKey(board) {
  return Object.values(board?.tiles || {})
    .filter((t) => t.kind === "concern")
    .map((t) => `${t.id}\0${t.playerAnswer || ""}\0${t.answerQuality || ""}`)
    .sort()
    .join("|");
}

function helperChallengeGate(prev, next) {
  if (Boolean(next?.concernsSummoned) !== Boolean(prev?.concernsSummoned)) {
    return { ok: false, error: "owner_only_challenge" };
  }
  if (!sameIdList(tileIdsOfKind(prev, "concern"), tileIdsOfKind(next, "concern"))) {
    return { ok: false, error: "owner_only_challenge" };
  }
  if (concernReplyKey(prev) !== concernReplyKey(next)) {
    return { ok: false, error: "owner_only_challenge" };
  }
  if (!sameIdList(tileIdsOfKind(prev, "crisis"), tileIdsOfKind(next, "crisis"))) {
    return { ok: false, error: "cannot_change_crisis" };
  }
  return { ok: true };
}

function cloneInvent(f) {
  if (!f) return null;
  return {
    ...f,
    stack: (f.stack || []).map((x) => ({ ...x })),
    pathwayBoard: f.pathwayBoard ? boardForWire(f.pathwayBoard) : createEmptyBoard(),
    pathwayEasePaid: clonePathwayEasePaid(f.pathwayEasePaid),
  };
}

function cloneSession(session) {
  const invents = {};
  for (const [k, v] of Object.entries(session.invents || {})) {
    invents[k] = cloneInvent(v);
  }
  return {
    ...session,
    seats: (session.seats || []).map((s) => ({ ...s })),
    seatOrder: [...(session.seatOrder || [])],
    invents,
    place: session.place
      ? {
          ...session.place,
          mission: cloneMission(session.place.mission),
          pressure: clonePressure(session.place.pressure),
          rules: liveRulesOrSeed(
            session.place.rules,
            session.place.mission?.rules,
            session.place.year ?? session.place.mission?.startYear
          ),
        }
      : null,
    questMeta: session.questMeta
      ? {
          mission: cloneMission(session.questMeta.mission),
          globalId: session.questMeta.globalId,
        }
      : null,
    settings: { ...(session.settings || {}) },
    log: [...(session.log || [])],
    ranking: session.ranking
      ? {
          ...session.ranking,
          rows: (session.ranking.rows || []).map((r) => ({ ...r })),
        }
      : null,
    questExit: session.questExit
      ? {
          votes: { ...(session.questExit.votes || {}) },
          resolved: Boolean(session.questExit.resolved),
        }
      : { votes: {}, resolved: false },
  };
}

function stackTechIds(invent) {
  return (invent.stack || []).map((x) => x.techId);
}

function stackTechs(invent) {
  return stackTechIds(invent)
    .map((id) => techById(id))
    .filter(Boolean);
}

function domainsOf(techs) {
  return [...new Set(techs.map((t) => t.domain).filter(Boolean))];
}

function countBoardRdPathways(board) {
  if (!board || typeof board !== "object" || !board.pathways) return null;
  return Object.values(board.pathways).filter((p) => p && p.rdBoost).length;
}

/**
 * Total Budget & Goodwill currently allocated by a seat across all invents' stacks + own R&D boosts.
 * Removing/unlayering a tech or removing an R&D pathway frees 100% of its capacity immediately.
 */
function seatAllocatedCapacity(session, seatId) {
  const seat = session?.invents?.[seatId];
  let budget = Math.max(0, Math.floor(Number(seat?.rdCount) || 0));
  let will = Math.max(0, Math.floor(Number(seat?.willSpent) || 0));
  for (const inv of Object.values(session?.invents || {})) {
    const seen = new Set();
    for (const entry of inv?.stack || []) {
      if (!entry?.techId || entry.addedBy !== seatId || entry.free) continue;
      if (seen.has(entry.techId)) continue;
      seen.add(entry.techId);
      const cost = techCost(techById(entry.techId));
      budget += cost.budget;
      will += cost.will;
    }
  }
  return { budget, will };
}

function ensureSeatCapacityCaps(session, seatId) {
  const seat = session?.invents?.[seatId];
  if (!seat) return { budget: 0, will: 0 };
  const used = seatAllocatedCapacity(session, seatId);
  const res = session?.place?.mission?.resources || {};
  if (seat.budgetCap == null) {
    seat.budgetCap =
      (Number(seat.budget ?? res.startingBudget ?? GAME.startingBudget ?? 5) || 0) + used.budget;
  }
  if (seat.willCap == null) {
    seat.willCap =
      (Number(seat.will ?? res.startingWill ?? GAME.startingWill ?? 3) || 0) + used.will;
  }
  return used;
}

function syncSeatCapacity(session, seatId) {
  const seat = session?.invents?.[seatId];
  if (!seat) return { used: { budget: 0, will: 0 }, avail: { budget: 0, will: 0 } };
  ensureSeatCapacityCaps(session, seatId);
  const used = seatAllocatedCapacity(session, seatId);
  const avail = availableCapacity(
    { budget: seat.budgetCap, will: seat.willCap },
    used
  );
  seat.budget = avail.budget;
  seat.will = avail.will;
  return { used, avail };
}

/**
 * Whether a seat should receive the next seat-turn.
 * - invent.connected === false → player left / disconnected mid-game (always skip)
 * - preferConnectedIds (when provided) → only those ids are eligible
 * @param {object} session
 * @param {string} seatId
 * @param {Set<string>|null} preferSet
 */
function seatEligibleForHandoff(session, seatId, preferSet) {
  const f = session.invents?.[seatId];
  // Sticky offline mark set when the player disconnects during play
  if (f && f.connected === false) return false;
  if (preferSet && preferSet.size > 0) return preferSet.has(seatId);
  return true;
}

/**
 * Advance to the next seat. Skips offline / left seats.
 * Optionally also restrict to `preferConnectedIds` (live socket presence).
 * Falls back to simple +1 only if every seat is ineligible.
 * @param {object} session
 * @param {{ preferConnectedIds?: string[]|Set<string> }} [opts]
 */
function passToNext(session, opts = {}) {
  const n = session.seatOrder.length;
  if (!n) return session;
  const prev = session.activeIndex || 0;
  const prefer = opts.preferConnectedIds
    ? new Set(
        opts.preferConnectedIds instanceof Set
          ? opts.preferConnectedIds
          : opts.preferConnectedIds
      )
    : null;

  let nextIdx = (prev + 1) % n;
  let tries = 0;
  while (
    tries < n &&
    !seatEligibleForHandoff(session, session.seatOrder[nextIdx], prefer)
  ) {
    nextIdx = (nextIdx + 1) % n;
    tries++;
  }
  // Everyone offline / left — still advance one seat so the sim is not frozen
  if (tries >= n) nextIdx = (prev + 1) % n;

  const wrapped = nextIdx <= prev && session.place?.status === "playing";
  const next = cloneSession(session);
  next.activeIndex = nextIdx;
  if (wrapped) {
    next.round = (next.round || 1) + 1;
    // Full seat-round completed → shared place.year +1.
    // Invent calendars +1 only if that invent did *not* jump ahead this round.
    const yearBefore = next.place?.year ?? GAME.startYear ?? 2026;
    const yearAfter = yearBefore + 1;
    if (next.place) {
      next.place.year = yearAfter;
      const rise =
        next.place.mission?.pressureRise ||
        next.questMeta?.mission?.pressureRise ||
        {};
      next.place.pressure = applyPressureRiseYears(next.place.pressure || {}, rise, 1);
      // Keep each seat's pressure baseline in lockstep so a later pathway
      // rescore cannot wipe the wrap rise (display = base + deltas).
      for (const id of next.seatOrder || Object.keys(next.invents || {})) {
        const f = next.invents[id];
        if (!f?.pathwayBoard?.pressureBase) continue;
        const board = cloneBoard(f.pathwayBoard);
        board.pressureBase = applyPressureRiseYears(board.pressureBase, rise, 1);
        f.pathwayBoard = board;
      }
      if (isMpPlaceCollapsed(next, { forgeYear: inventYear })) {
        next.place.status = "collapsed";
        next.place.lastNews = "Shared crisis meters broke the place. Nobody wins.";
      }
    }
    for (const id of next.seatOrder || Object.keys(next.invents || {})) {
      const f = next.invents[id];
      if (!f) continue;
      if (f.waitedThisRound) {
        f.waitedThisRound = false;
        continue;
      }
      if (f.year != null && Number.isFinite(Number(f.year))) f.year = Number(f.year) + 1;
      else f.year = yearAfter;
      f.waitedThisRound = false;
    }
    const stackIds = [];
    for (const f of Object.values(next.invents || {})) {
      for (const x of f.stack || []) if (x.techId) stackIds.push(x.techId);
    }
    const mission = next.questMeta?.mission;
    const highlights = foresightForYear(yearAfter, {
      techIds: stackIds,
      globalId: next.place?.globalId || next.questMeta?.globalId,
      seed: `${next.place?.mission?.id || "mp"}:r${next.round}:y${yearAfter}`,
      bank: foresightBankForRun({ mission }),
      questTrends: mission?.trends,
    });
    next.place.lastYearBulletin = {
      fromYear: yearBefore,
      toYear: yearAfter,
      highlights: highlights.map(bulletinHighlight),
    };
    next.place.lastNews = `Year ${yearAfter} arrived — new round started.`;
    next._lastYearTickEvent = {
      type: "year_tick",
      fromYear: yearBefore,
      toYear: yearAfter,
      bulletin: next.place.lastYearBulletin,
      round: next.round,
    };
  }

  const sid = next.seatOrder[nextIdx];
  const invent = next.invents[sid];
  if (invent) {
    invent.ap = invent.apMax;
    invent.apSpentThisTurn = 0;
    invent.pilotFailedThisTurn = false;
    invent.scaleFailedThisTurn = false;
  }
  next.place.turn = (next.place.turn || 0) + 1;
  next.version = (session.version || 0) + 1;
  next.log = [
    ...(session.log || []),
    { type: "seat_turn_start", seatId: sid, round: next.round },
  ];
  if (!next._lastYearTickEvent) delete next._lastYearTickEvent;
  return next;
}

function finishEndTurn(session, opts = {}) {
  return passToNext(session, opts);
}

/**
 * Apply multiplayer action for the active seat (or seatId if matches active).
 * @param {object} session
 * @param {{ type: string, payload?: object }} action
 * @param {string|null} [seatId]
 * @param {object} [opts]
 * @param {() => number} [opts.rng]
 */
export function applyMpAction(session, action, seatId = null, opts = {}) {
  if (!session?.place) return { ok: false, error: "not_started", session };
  if (isMpQuestOver(session.place)) {
    return { ok: false, error: "run_over", session };
  }

  const type = action?.type;
  const payload = action?.payload || {};

  // —— Leave-Challenge vote: any seated player, not only the active seat ——
  if (type === "vote_leave_quest" || type === "unvote_leave_quest") {
    const voterId = seatId || activeSeatId(session);
    if (!voterId || !session.invents?.[voterId]) {
      return { ok: false, error: "no_seat", session };
    }
    if (session.place.status !== "playing") {
      return { ok: false, error: "run_over", session };
    }
    if (session.questExit?.resolved) {
      return { ok: false, error: "quest_exit_resolved", session };
    }
    let s = cloneSession(session);
    if (!s.questExit) s.questExit = { votes: {}, resolved: false };
    const votes = { ...(s.questExit.votes || {}) };
    if (type === "vote_leave_quest") votes[voterId] = true;
    else delete votes[voterId];
    s.questExit = { ...s.questExit, votes, resolved: false };

    const eligibleIds = opts.eligibleIds || s.seatOrder || Object.keys(s.invents || {});
    const tally = questExitTally(s, { eligibleIds });
    const events = [
      {
        type: type === "vote_leave_quest" ? "vote_leave_quest" : "unvote_leave_quest",
        seatId: voterId,
        yes: tally.yes,
        total: tally.total,
        reached: tally.reached,
      },
    ];
    if (tally.reached) {
      s.questExit.resolved = true;
      s.place.status = "abandoned_by_vote";
      s.place.lastNews = `Table voted to leave the Quest (${tally.yes}/${tally.total}).`;
      // Soft ranking of impact so far (no full glory); host picks next Quest
      s.ranking = rankSurvivors(s);
      events.push({
        type: "quest_abandoned_by_vote",
        yes: tally.yes,
        total: tally.total,
        placeStatus: "abandoned_by_vote",
      });
    }
    s.version = (session.version || 0) + 1;
    s.log = [...(session.log || []), events[events.length - 1]];
    return { ok: true, session: s, events };
  }

  // —— Vision sync: invent owner may publish anytime (not only active seat) ——
  // Active helpers can also bump when working a target invent on their turn.
  if (type === "sync_vision") {
    const actorId = seatId || activeSeatId(session);
    if (!actorId || !session.invents?.[actorId]) {
      return { ok: false, error: "no_seat", session };
    }
    const targetSeatId = payload.targetSeatId || actorId;
    const target = session.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    const activeIdEarly = activeSeatId(session);
    const ownsTarget = targetSeatId === actorId;
    const isActive = actorId === activeIdEarly;
    if (!ownsTarget && !isActive) {
      return {
        ok: false,
        error: "not_active_seat",
        session,
        activeSeatId: activeIdEarly,
      };
    }
    let s = cloneSession(session);
    const t = s.invents[targetSeatId];
    if (payload.sessionId != null) {
      t.visionSessionId = String(payload.sessionId).slice(0, 120);
    }
    t.visionRev = (t.visionRev || 0) + 1;
    const events = [
      {
        type: "vision_sync",
        seatId: actorId,
        targetSeatId,
        visionRev: t.visionRev,
        visionSessionId: t.visionSessionId || "",
      },
    ];
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  const activeId = activeSeatId(session);
  if (!activeId) return { ok: false, error: "no_seat", session };
  if (seatId != null && seatId !== activeId) {
    return { ok: false, error: "not_active_seat", session, activeSeatId: activeId };
  }

  const rng = opts.rng || Math.random;
  let s = cloneSession(session);
  const actor = s.invents[activeId];
  if (!actor) return { ok: false, error: "no_forge", session };

  const apOn = true;
  const bwOn = true;
  const maxBudget = GAME.maxBudget ?? 10;
  const maxWill = GAME.maxWill ?? 5;
  const events = [];

  for (const sid of Object.keys(s.invents || {})) {
    ensureSeatCapacityCaps(s, sid);
  }

  const spendAp = (invent, n) => {
    if (!apOn || n <= 0) return true;
    if ((invent.ap ?? 0) < n) return false;
    invent.ap -= n;
    invent.apSpentThisTurn = (invent.apSpentThisTurn || 0) + n;
    return true;
  };

  // —— Writes (own invent, or another's invent still in invent phase) — always free (0 Moves) ——
  if (type === "buffer_write" || type === "write_commit") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    const field = payload.field;
    if (!["inventionName", "inventionHow", "inventionImpact"].includes(field)) {
      return { ok: false, error: "bad_field", session };
    }
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    if (target.abandoned) return { ok: false, error: "target_abandoned", session };
    // Frozen except invent phase (fail → challenge_locked stays frozen until reopen)
    if (isInventContentFrozen(target)) {
      return { ok: false, error: "invent_locked", session };
    }
    const max = field === "inventionName" ? 120 : 4000;
    target[field] = String(payload.value ?? "").slice(0, max);
    if (type === "write_commit" && payload.changed && targetSeatId !== activeId) {
      actor.contributionApSpent = (actor.contributionApSpent || 0) + 1;
    }
    events.push({ type, field, seatId: activeId, targetSeatId });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Pathway board commit ——
  if (type === "board_commit") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    if (target.abandoned) return { ok: false, error: "target_abandoned", session };
    if (isPathwayBoardFrozen(target)) {
      return { ok: false, error: "invent_locked", session };
    }
    // Active seat may layer idea tiles on any unfrozen invent (old emTech help).
    // Only the invent owner may summon / change challenger tiles.
    if (targetSeatId !== activeId && payload.pathwayBoard) {
      const gate = helperChallengeGate(target.pathwayBoard, payload.pathwayBoard);
      if (!gate.ok) return { ok: false, error: gate.error, session };
    }
    if (payload.pathwayBoard && typeof payload.pathwayBoard === "object") {
      let incomingBoard = boardForWire(payload.pathwayBoard);
      const prevStack = target.stack || [];
      const prevIds = prevStack.map((x) => x.techId);
      const prevById = new Map(prevStack.map((x) => [x.techId, x]));
      if (targetSeatId !== activeId) {
        const preserved = restoreHelperPreservedInventions(
          target.pathwayBoard,
          incomingBoard,
          prevStack,
          activeId
        );
        if (!preserved.ok) {
          return { ok: false, error: preserved.error, session };
        }
        incomingBoard = preserved.board;
      }
      const delta = stackBillingDelta(target.pathwayBoard, incomingBoard);
      const placedIds = delta.placedIds;
      const removedIds = delta.removedIds;

      if (placedIds.length > MP_STACK_CAP) {
        return { ok: false, error: "stack_full", session };
      }
      // Helpers may only lift layers they added (same rule as deselect_tech)
      if (targetSeatId !== activeId) {
        for (const techId of removedIds) {
          const entry = prevById.get(techId);
          if (entry?.addedBy !== activeId) {
            return { ok: false, error: "not_your_layer", session };
          }
        }
      }

      const prevEcon = placedTechEconomy(target.pathwayBoard);
      const nextEcon = placedTechEconomy(incomingBoard);
      const freeSet = new Set(nextEcon.collectorOnly || []);
      const billIds = delta.newlyPaid.filter(
        (id) => !prevIds.includes(id) || prevEcon.collectorOnly.includes(id)
      );
      const addedCosts = [];
      for (const techId of billIds) {
        const tech = techById(techId);
        if (!tech) return { ok: false, error: "unknown_tech", session };
        addedCosts.push({
          techId,
          cost: techCost(tech),
        });
      }
      for (const techId of delta.freeAdds) {
        if (!techById(techId)) return { ok: false, error: "unknown_tech", session };
      }

      // Compute post-removal capacity first so swapping a Pathway frees 100% immediately
      const affectedSeats = new Set([activeId, targetSeatId]);
      for (const techId of removedIds) {
        const prevEntry = prevById.get(techId);
        if (prevEntry?.addedBy) affectedSeats.add(prevEntry.addedBy);
      }
      const nextStack = placedIds.map((techId) => {
        const prev = prevById.get(techId);
        if (prev && !billIds.includes(techId)) {
          return { ...prev, ...(freeSet.has(techId) ? { free: true } : { free: false }) };
        }
        return { techId, addedBy: activeId, free: freeSet.has(techId) };
      });
      const prevRdCount = countBoardRdPathways(incomingBoard);
      const prevStackSnapshot = target.stack;
      const prevRdSnapshot = target.rdCount;
      target.stack = nextStack;
      if (prevRdCount != null && targetSeatId === activeId) {
        target.rdCount = prevRdCount;
      }
      const projectedUsed = seatAllocatedCapacity(s, activeId);
      const needAp = addedCosts.length;
      if (needAp > 0 && (actor.ap ?? 0) < needAp) {
        target.stack = prevStackSnapshot;
        target.rdCount = prevRdSnapshot;
        return { ok: false, error: "no_ap", session };
      }
      if (bwOn && projectedUsed.budget > (actor.budgetCap ?? 0)) {
        target.stack = prevStackSnapshot;
        target.rdCount = prevRdSnapshot;
        return { ok: false, error: "no_budget", session };
      }
      if (bwOn && projectedUsed.will > (actor.willCap ?? 0)) {
        target.stack = prevStackSnapshot;
        target.rdCount = prevRdSnapshot;
        return { ok: false, error: "no_will", session };
      }

      for (const { techId, cost } of addedCosts) {
        if (!spendAp(actor, 1)) {
          target.stack = prevStackSnapshot;
          target.rdCount = prevRdSnapshot;
          return { ok: false, error: "no_ap", session };
        }
        if (targetSeatId !== activeId) {
          actor.contributionApSpent = (actor.contributionApSpent || 0) + 1;
          actor.contributionBudgetSpent =
            (actor.contributionBudgetSpent || 0) + (cost.budget || 0);
          actor.contributionWillSpent =
            (actor.contributionWillSpent || 0) + (cost.will || 0);
        }
        events.push({
          type: targetSeatId === activeId ? "tech_added" : "tech_layered",
          techId,
          targetSeatId,
          addedBy: activeId,
          cost,
        });
      }

      for (const techId of delta.freeAdds) {
        events.push({
          type: targetSeatId === activeId ? "tech_added" : "tech_layered",
          techId,
          targetSeatId,
          addedBy: activeId,
          cost: { budget: 0, will: 0, free: true },
        });
      }

      for (const techId of removedIds) {
        const prevEntry = prevById.get(techId);
        const freed =
          prevEntry && !prevEntry.free ? techCost(techById(techId)) : { budget: 0, will: 0 };
        events.push({
          type: "tech_removed",
          techId,
          targetSeatId,
          ...(freed.budget ? { budgetRefund: freed.budget } : {}),
          ...(freed.will ? { willRefund: freed.will } : {}),
        });
      }

      for (const sid of affectedSeats) {
        syncSeatCapacity(s, sid);
      }

      target.pathwayBoard = incomingBoard;
      target.concernsSummoned = Boolean(target.pathwayBoard.concernsSummoned);
      const hasInventTile = Object.values(target.pathwayBoard.tiles || {}).some(
        (t) => t && t.kind === "invention"
      );
      if (hasInventTile) {
        actor.apSpentThisTurn = Math.max(actor.apSpentThisTurn || 0, 1);
      }
      // Derive prose for consumers that still read inventionHow
      try {
        const tiles = Object.values(target.pathwayBoard.tiles || {});
        const inventions = tiles.filter((t) => t.kind === "invention");
        target.inventionName =
          inventions
            .map((t) => t.name)
            .filter(Boolean)
            .slice(0, 3)
            .join(" · ") || target.inventionName;
        target.inventionHow = inventions
          .map((t) => [t.name, t.howText].filter(Boolean).join(": "))
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 4000);
      } catch {
        /* ignore */
      }
      if (bwOn) {
        const grant = pathwayEaseGrantFromImpacts(
          target.pathwayBoard.pathwayImpacts,
          target.pathwayEasePaid
        );
        target.pathwayEasePaid = grant.paid;
        if (grant.amount > 0) {
          target.budgetCap = Math.min(maxBudget, (target.budgetCap ?? GAME.startingBudget ?? 5) + grant.amount);
          syncSeatCapacity(s, targetSeatId);
          events.push({
            type: "pathway_income",
            amount: grant.amount,
            roles: grant.roles,
            seatId: targetSeatId,
            budget: target.budget,
            budgetCap: target.budgetCap,
          });
        }
      }
    }
    events.push({ type: "board_commit", seatId: activeId, targetSeatId });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  if (type === "pathway_income") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    if (!bwOn) {
      events.push({ type: "pathway_income", amount: 0, seatId: activeId, skipped: true });
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }
    const used = pathwayEaseGrant({
      paid: actor.pathwayEasePaid,
      crisisDelta: action.payload?.crisisDelta,
      skip: Boolean(action.payload?.skip),
    });
    actor.pathwayEasePaid = used.paid;
    if (used.amount > 0) {
      actor.budgetCap = Math.min(maxBudget, (actor.budgetCap ?? GAME.startingBudget ?? 5) + used.amount);
      syncSeatCapacity(s, activeId);
    }
    events.push({
      type: "pathway_income",
      amount: used.amount,
      roles: used.roles,
      seatId: activeId,
      budget: actor.budget,
      budgetCap: actor.budgetCap,
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  if (type === "challenge_income") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    if (!bwOn) {
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }
    const verdict = action.payload?.verdict;
    if (verdict === "pass" || verdict === "partial") {
      actor.willCap = Math.min(maxWill, (actor.willCap ?? GAME.startingWill ?? 3) + 1);
      syncSeatCapacity(s, activeId);
      events.push({
        type: "challenge_income",
        kind: "success",
        seatId: activeId,
        will: actor.will,
        willCap: actor.willCap,
      });
    }
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Move pay / refund + R&D allocation ——
  if (type === "pay_ap") {
    const mode = payload.mode;
    const rawAmt = Number(payload.amount);
    let n = Number.isFinite(rawAmt) ? Math.max(0, Math.floor(rawAmt)) : 1;
    if (mode) {
      n = aiMoveCost(mode);
    }
    if (n > 0 && !spendAp(actor, n)) return { ok: false, error: "no_ap", session };
    events.push({ type: "pay_ap", amount: n, seatId: activeId, mode: mode || null });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }
  if (type === "mint_rd") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    syncSeatCapacity(s, activeId);
    if ((actor.ap ?? 0) < 1) return { ok: false, error: "no_ap", session };
    if (bwOn && (actor.budget ?? 0) < 1) return { ok: false, error: "no_budget", session };
    if (!spendAp(actor, 1)) return { ok: false, error: "no_ap", session };
    actor.rdCount = (actor.rdCount || 0) + 1;
    syncSeatCapacity(s, activeId);
    events.push({
      type: "mint_rd",
      seatId: activeId,
      ap: actor.ap,
      budget: actor.budget,
      budgetCap: actor.budgetCap,
      rdCount: actor.rdCount,
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }
  if (type === "remove_rd" || type === "sync_rd_count") {
    const count =
      type === "sync_rd_count"
        ? readSyncRdCount(payload)
        : Math.max(0, (actor.rdCount || 0) - Math.max(1, Math.floor(Number(payload.amount) || 1)));
    actor.rdCount = count;
    syncSeatCapacity(s, activeId);
    events.push({ type, seatId: activeId, rdCount: actor.rdCount, budget: actor.budget });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }
  if (type === "pay_budget") {
    // Legacy compatibility: allocate R&D/budget capacity cleanly
    const n = Math.max(0, Math.floor(Number(payload.amount) || 1));
    syncSeatCapacity(s, activeId);
    if (n > 0 && (actor.budget ?? 0) < n) {
      return { ok: false, error: "no_budget", session };
    }
    if (n > 0) {
      actor.rdCount = (actor.rdCount || 0) + n;
      syncSeatCapacity(s, activeId);
    }
    events.push({
      type: "pay_budget",
      amount: n,
      seatId: activeId,
      budget: actor.budget,
      budgetCap: actor.budgetCap,
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }
  if (type === "refund_ap") {
    const n = Math.max(0, Math.floor(Number(payload.amount) || 1));
    actor.ap = Math.min(actor.apMax || 3, (actor.ap || 0) + n);
    actor.apSpentThisTurn = Math.max(0, (actor.apSpentThisTurn || 0) - n);
    events.push({ type: "refund_ap", amount: n, seatId: activeId });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Lobby: 1 Move + 1 Goodwill (0 Budget) → local rules ——
  if (type === "lobby") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    const payload = action.payload || {};
    if (!s.place) s.place = {};
    let rules = liveRulesOrSeed(
      s.place.rules,
      s.place.mission?.rules,
      inventYear(actor, s.place)
    );
    let ruleEvent = null;
    if (payload.write && typeof payload.write === "object") {
      const written = writeLobbyRule(rules, {
        ...payload.write,
        year: inventYear(actor, s.place),
      });
      if (!written.ok) return { ok: false, error: written.error, session };
      rules = written.rules;
      ruleEvent = { op: "write", rule: written.rule };
    } else if (payload.suspend) {
      const st = setRuleStatus(rules, payload.suspend, "suspended");
      if (!st.ok) return { ok: false, error: st.error, session };
      rules = st.rules;
      ruleEvent = { op: "suspend", rule: st.rule };
    } else if (payload.restore) {
      const st = setRuleStatus(rules, payload.restore, "active");
      if (!st.ok) return { ok: false, error: st.error, session };
      rules = st.rules;
      ruleEvent = { op: "restore", rule: st.rule };
    } else if (payload.remove) {
      const gone = removeLobbyRule(rules, payload.remove);
      if (!gone.ok) return { ok: false, error: gone.error, session };
      rules = gone.rules;
      ruleEvent = { op: "remove", rule: gone.rule };
    }
    if ((actor.ap ?? 0) < 1) return { ok: false, error: "no_ap", session };
    if (bwOn) {
      syncSeatCapacity(s, activeId);
      if ((actor.will ?? 0) < 1) return { ok: false, error: "no_will", session };
    }
    if (!spendAp(actor, 1)) return { ok: false, error: "no_ap", session };
    if (bwOn) {
      actor.willSpent = (actor.willSpent || 0) + 1;
      syncSeatCapacity(s, activeId);
    }
    s.place.rules = rules;
    actor.lastNews =
      ruleEvent?.op === "write"
        ? `Passed ${ruleEvent.rule?.label || "a rule"} — Goodwill ${actor.will}/${actor.willCap}.`
        : ruleEvent?.op === "remove"
          ? `Removed ${ruleEvent.rule?.label || "a rule"} — Goodwill ${actor.will}/${actor.willCap}.`
          : `Lobbied town rules — Goodwill ${actor.will}/${actor.willCap}.`;
    events.push({
      type: "lobby",
      seatId: activeId,
      will: actor.will,
      willCap: actor.willCap,
      willSpent: actor.willSpent,
      budget: actor.budget,
      budgetCap: actor.budgetCap,
      ap: actor.ap,
      ...(ruleEvent || {}),
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Abandon ——
  if (type === "abandon") {
    if (actor.abandoned) return { ok: false, error: "already_abandoned", session };
    if (actor.deployStage === "scaled" || actor.deployStage === "new_normal") {
      return { ok: false, error: "already_scaled", session };
    }
    const ab = applyInventPhaseEvent(actor, "abandon");
    Object.assign(actor, ab.patch || {});
    actor.abandoned = true;
    actor.turnPhase = "act";
    actor.lastNews = "Abandoned own invention — can layer emTech on others.";
    events.push({ type: "abandon", seatId: activeId });
    s.version = (session.version || 0) + 1;
    s.log = [...(s.log || []), { type: "abandon", seatId: activeId }];
    return { ok: true, session: s, events };
  }

  // —— Layer / select tech ——
  if (type === "select_tech" || type === "layer_tech") {
    const techId = payload.techId;
    if (!techId) return { ok: false, error: "missing_tech", session };
    const targetSeatId =
      type === "layer_tech"
        ? payload.targetSeatId
        : payload.targetSeatId || activeId;
    if (!targetSeatId || !s.invents[targetSeatId]) {
      return { ok: false, error: "bad_target", session };
    }
    const target = s.invents[targetSeatId];
    if (target.abandoned && targetSeatId === activeId) {
      return { ok: false, error: "abandoned", session };
    }
    // Can layer on abandoned others' invents? Yes — stack still exists for history/help mid-race if they had stack before abandon. If abandoned empty, still allow layers for contribution path on active invents only.
    if (target.abandoned && targetSeatId !== activeId) {
      return { ok: false, error: "target_abandoned", session };
    }
    if (target.deployStage === "scaled" || target.deployStage === "new_normal") {
      return { ok: false, error: "target_already_scaled", session };
    }
    // Content frozen except invent phase (includes challenge_locked after fail)
    if (isInventContentFrozen(target)) {
      return { ok: false, error: "invent_locked", session };
    }
    if (targetSeatId !== activeId && actor.abandoned === false) {
      // non-abandoned can still layer on others (rules allow)
    }
    if (targetSeatId !== activeId) {
      // additive only on others — must use layer path (select_tech with other target is OK)
    } else if (actor.abandoned) {
      return { ok: false, error: "abandoned", session };
    }

    const ids = stackTechIds(target);
    const tech = payload.tech || techById(techId);
    if (!tech) return { ok: false, error: "unknown_tech", session };
    const cost = techCost(tech);

    if (ids.includes(techId)) {
      if (!payload.bill) return { ok: false, error: "already_on_stack", session };
      const existing = (target.stack || []).find((x) => x.techId === techId);
      if (existing && !existing.free) {
        return { ok: true, session, events: [] };
      }
      if (!spendAp(actor, 1)) return { ok: false, error: "no_ap", session };
      syncSeatCapacity(s, activeId);
      if (bwOn) {
        if ((actor.budget ?? 0) < cost.budget) return { ok: false, error: "no_budget", session };
        if ((actor.will ?? 0) < cost.will) return { ok: false, error: "no_will", session };
      }
      target.stack = (target.stack || []).map((x) =>
        x.techId === techId ? { techId, addedBy: activeId, free: false } : x
      );
      syncSeatCapacity(s, activeId);
      if (targetSeatId !== activeId) {
        actor.contributionApSpent = (actor.contributionApSpent || 0) + 1;
        actor.contributionBudgetSpent =
          (actor.contributionBudgetSpent || 0) + (cost.budget || 0);
        actor.contributionWillSpent =
          (actor.contributionWillSpent || 0) + (cost.will || 0);
      }
      events.push({
        type: targetSeatId === activeId ? "tech_added" : "tech_layered",
        techId,
        targetSeatId,
        addedBy: activeId,
        cost,
      });
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }
    if (ids.length >= MP_STACK_CAP) return { ok: false, error: "stack_full", session };

    if (payload.free) {
      target.stack = [...(target.stack || []), { techId, addedBy: activeId, free: true }];
      events.push({
        type: targetSeatId === activeId ? "tech_added" : "tech_layered",
        techId,
        targetSeatId,
        addedBy: activeId,
        cost: { budget: 0, will: 0, free: true },
      });
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }

    syncSeatCapacity(s, activeId);
    if ((actor.ap ?? 0) < 1) return { ok: false, error: "no_ap", session };
    if (bwOn) {
      if ((actor.budget ?? 0) < cost.budget) return { ok: false, error: "no_budget", session };
      if ((actor.will ?? 0) < cost.will) return { ok: false, error: "no_will", session };
    }
    if (!spendAp(actor, 1)) return { ok: false, error: "no_ap", session };

    target.stack = [...(target.stack || []), { techId, addedBy: activeId, free: false }];
    syncSeatCapacity(s, activeId);

    if (targetSeatId !== activeId) {
      actor.contributionApSpent = (actor.contributionApSpent || 0) + 1;
      actor.contributionBudgetSpent =
        (actor.contributionBudgetSpent || 0) + (cost.budget || 0);
      actor.contributionWillSpent =
        (actor.contributionWillSpent || 0) + (cost.will || 0);
    }

    events.push({
      type: targetSeatId === activeId ? "tech_added" : "tech_layered",
      techId,
      targetSeatId,
      addedBy: activeId,
      cost,
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  if (type === "deselect_tech" || type === "unlayer_tech") {
    const techId = payload.techId;
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "bad_target", session };

    const entry = (target.stack || []).find((x) => x.techId === techId);
    if (!entry) return { ok: false, error: "not_on_stack", session };

    if (targetSeatId === activeId) {
      if (actor.abandoned) return { ok: false, error: "abandoned", session };
    } else {
      if (entry.addedBy !== activeId) {
        return { ok: false, error: "not_your_layer", session };
      }
    }
    if (isInventContentFrozen(target)) {
      return { ok: false, error: "invent_locked", session };
    }

    const ownerSeatId = entry.addedBy || activeId;
    const ownerSeat = s.invents[ownerSeatId];
    const beforeBudget = ownerSeat?.budget ?? 0;
    const beforeWill = ownerSeat?.will ?? 0;
    target.stack = target.stack.filter((x) => x.techId !== techId);
    syncSeatCapacity(s, ownerSeatId);
    const budgetRefund = Math.max(0, (ownerSeat?.budget ?? 0) - beforeBudget);
    const willRefund = Math.max(0, (ownerSeat?.will ?? 0) - beforeWill);
    events.push({
      type: "tech_removed",
      techId,
      targetSeatId,
      ...(budgetRefund ? { budgetRefund } : {}),
      ...(willRefund ? { willRefund } : {}),
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Challenge (mandatory before pilot) — owner only; summoning/entering is free (0 Moves) ——
  if (type === "enter_challenge") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    const phase = deriveInventPhase(actor);
    if (
      phase === "deploy_ready" ||
      phase === "scale_ready" ||
      phase === "fielded" ||
      actor.challengePassed
    ) {
      return { ok: false, error: "already_past_challenge", session };
    }
    if (phase !== "invent" && phase !== "challenge_locked" && phase !== "challenge") {
      return { ok: false, error: "cannot_enter_challenge", session };
    }
    const ent = applyInventPhaseEvent(actor, "enter_challenge");
    Object.assign(actor, ent.patch || {});
    actor.challengeSpeech = "";
    actor.challengeQuestion = "";
    actor.scrutinyPublic = null;
    actor.challengeFeedback = "";
    events.push({
      type: "enter_challenge",
      seatId: activeId,
      inventPhase: "challenge",
      fromPhase: phase,
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  /**
   * Broadcast live challenge UI so other clients can follow on the Challenge screen.
   * Active seat only; no AP cost.
   */
  if (type === "sync_challenge_view") {
    if (actor.turnPhase !== "scrutiny" && !payload.force) {
      return { ok: false, error: "not_in_challenge", session };
    }
    // Ensure invent stays locked while challenge UI is live
    if (actor.turnPhase !== "scrutiny") actor.turnPhase = "scrutiny";
    if (payload.angle != null) actor.challengeAngle = payload.angle;
    if (payload.speech != null) actor.challengeSpeech = String(payload.speech).slice(0, 4000);
    if (payload.question != null)
      actor.challengeQuestion = String(payload.question).slice(0, 800);
    // Live defense draft so spectators can read while the active player types
    if (payload.answer != null) {
      actor.challengeAnswer = String(payload.answer).slice(0, 4000);
    }
    if (payload.judging != null) actor.challengeJudging = Boolean(payload.judging);
    if (payload.moveMode != null) {
      actor.challengeMoveMode = String(payload.moveMode).slice(0, 32);
    }
    if (payload.scrutiny != null) {
      try {
        // Store only plain data so WS broadcast never fails to JSON.stringify
        const plain = JSON.parse(JSON.stringify(payload.scrutiny));
        actor.scrutinyPublic = plain;
      } catch {
        actor.scrutinyPublic = null;
      }
    }
    if (payload.feedback != null) actor.challengeFeedback = String(payload.feedback).slice(0, 2000);
    if (payload.verdict != null) actor.challengeVerdict = payload.verdict;
    events.push({ type: "challenge_view_sync", seatId: activeId });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // sync_vision handled above (owner may publish off-turn)

  if (type === "submit_challenge") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    if (actor.turnPhase !== "scrutiny" && !payload.force) {
      // allow submit if they enter+submit in one action via force after enter
      return { ok: false, error: "not_in_challenge", session };
    }
    const answer = String(payload.answer ?? actor.challengeAnswer ?? "").trim();
    actor.challengeAnswer = answer;
    actor.hadChallengeAttempt = true;

    // Local lightweight judge for hotseat / tests (AI can override via payload.verdict)
    let verdict = payload.verdict;
    if (!verdict) {
      const words = answer.split(/\s+/).filter(Boolean).length;
      if (words >= 40) verdict = "pass";
      else if (words >= 15) verdict = "partial";
      else verdict = "fail";
    }

    actor.lastChallengeVerdict = verdict;
    actor.challengeVerdict = verdict;
    actor.hadChallengeAttempt = true;

    const clearMode =
      payload.clearMode === "sidestep" || payload.sidestep
        ? "sidestep"
        : payload.clearMode || "defend";

    if (verdict === "pass" || verdict === "partial") {
      const passEv =
        clearMode === "sidestep"
          ? applyInventPhaseEvent(actor, "challenge_sidestep")
          : applyInventPhaseEvent(actor, "challenge_pass", { clearMode });
      Object.assign(actor, passEv.patch || {});
      actor.scrutinyPublic = null;
      if (bwOn) {
        actor.willCap = Math.min(maxWill, (actor.willCap ?? GAME.startingWill ?? 3) + 1);
        syncSeatCapacity(s, activeId);
      }
      // Freeze drop pool at challenge success for later Scale application
      const techs = stackTechs(actor);
      const dropInfo = computeDeployDrop({
        techs,
        inventionHow: actor.inventionHow,
        inventionImpact: actor.inventionImpact,
        challengeVerdict: verdict,
        challengeAnswer: answer,
        suggested: s.place.mission?.suggested || [],
        pairs: [],
        domains: domainsOf(techs),
      });
      const frozen = freezeStagedDropPool(dropInfo.drop);
      actor.stagedDropPool = frozen.stagedDropPool;
      events.push({
        type: "challenge_pass",
        verdict,
        clearMode,
        inventPhase: "deploy_ready",
        dropPool: actor.stagedDropPool,
      });
    } else {
      // Fail → challenge_locked (positive-only Goodwill: fail does not shrink Goodwill)
      const failEv = applyInventPhaseEvent(actor, "challenge_fail");
      Object.assign(actor, failEv.patch || {});
      actor.scrutinyPublic = null;
      events.push({
        type: "challenge_fail",
        verdict,
        inventPhase: "challenge_locked",
      });
      actor.lastNews =
        "Challenge failed — invent stays locked. Face the challenge again, or Reopen invent to rework.";
    }
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Pilot (on viewed invent; actor pays). No place update. ——
  if (type === "attempt_pilot") {
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    if (target.abandoned) return { ok: false, error: "target_abandoned", session };
    // Own invent abandoned → cannot pilot it; may still pilot others' deploy-ready invents
    if (targetSeatId === activeId && actor.abandoned) {
      return { ok: false, error: "abandoned", session };
    }
    if (!target.challengePassed) return { ok: false, error: "challenge_required", session };
    if (
      target.deployStage === "pilot_ok" ||
      target.deployStage === "scaled" ||
      target.deployStage === "new_normal"
    ) {
      return { ok: false, error: "pilot_already_done", session };
    }
    // Per-actor retry lock (who is paying the attempt)
    if (actor.pilotFailedThisTurn) {
      return { ok: false, error: "retry_next_turn", session };
    }

    const techs = stackTechs(target);
    const cost = deployActionCost(techs);
    const apCost = Number.isFinite(cost.ap) ? Math.max(0, cost.ap) : 1;
    if (!spendAp(actor, apCost)) {
      return { ok: false, error: "no_ap", session };
    }
    if (targetSeatId !== activeId && apCost > 0) {
      actor.contributionApSpent = (actor.contributionApSpent || 0) + apCost;
    }

    const level = payload.feasibilityLevel || "yellow";
    const roll = rollDeploySuccess(level, rng);
    const targetName = target.displayName || targetSeatId;
    if (!roll.ok) {
      actor.pilotFailedThisTurn = true;
      actor.lastNews = `Pilot failed on ${targetName} (rolled ${roll.roll} vs ${roll.pct}%). Retry next seat-turn.`;
      events.push({ type: "pilot_fail", ...roll, targetSeatId, seatId: activeId });
      s.version = (session.version || 0) + 1;
      s.place.lastNews = `${actor.displayName}'s Pilot failed${
        targetSeatId !== activeId ? ` on ${targetName}` : ""
      }.`;
      return { ok: true, session: s, events };
    }

    const pilotOk = applyInventPhaseEvent(target, "pilot_ok");
    Object.assign(target, pilotOk.patch || {});
    target.lastNews =
      targetSeatId === activeId
        ? "Pilot succeeded — Scale ready (updates the place)."
        : `Pilot succeeded (by ${actor.displayName}) — Scale ready.`;
    // Refresh pool from *target* invent in case stack grew after challenge
    const dropInfo = computeDeployDrop({
      techs,
      inventionHow: target.inventionHow,
      inventionImpact: target.inventionImpact,
      challengeVerdict: target.challengeVerdict,
      challengeAnswer: target.challengeAnswer,
      suggested: s.place.mission?.suggested || [],
      pairs: [],
      domains: domainsOf(techs),
    });
    target.stagedDropPool = Math.max(target.stagedDropPool || 0, dropInfo.drop);
    events.push({
      type: "pilot_ok",
      ...roll,
      dropPool: target.stagedDropPool,
      targetSeatId,
      seatId: activeId,
      inventPhase: "scale_ready",
    });
    s.place.lastNews =
      targetSeatId === activeId
        ? `${actor.displayName} piloted successfully — ready to Scale.`
        : `${actor.displayName} piloted ${targetName}'s invent — ready to Scale.`;
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— Scale (on viewed invent; actor pays; updates shared place on success) ——
  if (type === "attempt_scale") {
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    if (target.abandoned) return { ok: false, error: "target_abandoned", session };
    if (targetSeatId === activeId && actor.abandoned) {
      return { ok: false, error: "abandoned", session };
    }
    if (target.deployStage !== "pilot_ok") {
      return { ok: false, error: "pilot_required", session };
    }
    if (target.deployStage === "scaled" || target.deployStage === "new_normal") {
      return { ok: false, error: "already_scaled", session };
    }
    if (actor.scaleFailedThisTurn) {
      return { ok: false, error: "retry_next_turn", session };
    }
    if (isMpQuestOver(s.place)) {
      return { ok: false, error: "race_over", session };
    }

    const techsForCost = stackTechs(target);
    const cost = scaleActionCost(techsForCost);
    const apCost = Number.isFinite(cost.ap) ? Math.max(0, cost.ap) : 1;
    if (!spendAp(actor, apCost)) {
      return { ok: false, error: "no_ap", session };
    }
    if (targetSeatId !== activeId && apCost > 0) {
      actor.contributionApSpent = (actor.contributionApSpent || 0) + apCost;
    }

    const targetName = target.displayName || targetSeatId;
    // Scale rolls on scale-ish feasibility; default yellow
    const level = payload.feasibilityLevel || payload.scaleLevel || "yellow";
    const roll = rollDeploySuccess(level, rng);
    if (!roll.ok) {
      actor.scaleFailedThisTurn = true;
      actor.lastNews = `Scale failed on ${targetName} (rolled ${roll.roll} vs ${roll.pct}%). Retry next seat-turn.`;
      events.push({ type: "scale_fail", ...roll, targetSeatId, seatId: activeId });
      s.place.lastNews = `${actor.displayName}'s Scale failed${
        targetSeatId !== activeId ? ` on ${targetName}` : ""
      } — Quest unchanged.`;
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }

    // Apply FULL drop pool from *target* invent (Pilot was personal readiness)
    const pool = Math.max(1, target.stagedDropPool || 1);
    const drop = pool;
    const nnExtra = 0;
    const before = totalPressure(s.place.pressure);
    s.place.pressure = applyPressureDrop(s.place.pressure, drop);
    const after = totalPressure(s.place.pressure);
    const actual = Math.max(0, before - after);

    // Scale → New normal completes this invent's deploy arc (fielded)
    const scaleOk = applyInventPhaseEvent(target, "scale_ok", {
      deployStage: "new_normal",
    });
    Object.assign(target, scaleOk.patch || {});
    target.successfulScales = (target.successfulScales || 0) + 1;
    target.impactDropTotal = (target.impactDropTotal || 0) + actual;
    target.scaledBySeatId = activeId;
    // Credit impact to actor for ranking when they fielded the Scale
    if (targetSeatId !== activeId) {
      actor.impactDropTotal = (actor.impactDropTotal || 0) + actual;
      actor.successfulScales = (actor.successfulScales || 0) + 1;
    }
    target.lastNews = `Scaled → New normal! Removed ${actual} pressure from the Quest.`;
    actor.lastNews =
      targetSeatId === activeId
        ? target.lastNews
        : `Scaled ${targetName}'s invent → New normal — removed ${actual} pressure.`;

    const winMax = s.place.mission?.winMax || {};
    const solved = isWin(s.place.pressure, winMax);

    // Full solve → race over. Partial → invent is fielded (new_normal) but race continues
    // so other players can still Pilot/Scale their invents (or help remaining invents).
    // Always include post-drop pressure so clients can update crisis HUD without
    // waiting on a separate snapshot race (Deploy screen meters must move).
    const pressureAfter = clonePressure(s.place.pressure);

    if (solved) {
      target.landedSolvingScale = true;
      if (targetSeatId !== activeId) actor.landedSolvingScale = true;
      s.place.status = "won";
      // Who fielded the solving Scale — next-Quest chooser (not rank #1 alone)
      s.place.solverSeatId = activeId;
      s.place.lastNews = `${actor.displayName} Scaled${
        targetSeatId !== activeId ? ` ${targetName}'s invent` : ""
      } → New normal and held the Quest. Quest complete.`;
      s.ranking = rankSurvivors(s);
      events.push({
        type: "scale_ok",
        drop: actual,
        pool,
        nnExtra,
        solved: true,
        raceOver: true,
        deployStage: "new_normal",
        targetSeatId,
        seatId: activeId,
        solverSeatId: activeId,
        pressure: pressureAfter,
        ...roll,
      });
      events.push({
        type: "quest_won",
        seatId: activeId,
        targetSeatId,
        solved: true,
        placeStatus: "won",
        solverSeatId: activeId,
        pressure: pressureAfter,
      });
    } else {
      s.place.status = "playing";
      s.place.lastNews = `${actor.displayName} Scaled${
        targetSeatId !== activeId ? ` ${targetName}'s invent` : ""
      } → New normal (partial). Quest improved — others may still Scale.`;
      events.push({
        type: "scale_ok",
        drop: actual,
        pool,
        nnExtra,
        solved: false,
        raceOver: false,
        deployStage: "new_normal",
        targetSeatId,
        seatId: activeId,
        pressure: pressureAfter,
        ...roll,
      });
    }

    s.version = (session.version || 0) + 1;
    s.log = [
      ...(s.log || []),
      {
        type: "scale_ok",
        seatId: activeId,
        targetSeatId,
        drop: actual,
        solved,
        raceOver: solved,
      },
    ];
    return { ok: true, session: s, events };
  }

  /**
   * Owner reopens invent after Challenge / Pilot ("Back to invent").
   * Unlocks story + stack for owner edits and helper layering; clears Challenge pass
   * and Pilot progress so the invent must re-face Challenge before fielding again.
   * Scaled invents cannot be reopened.
   */
  if (type === "reopen_invent") {
    if (actor.abandoned) return { ok: false, error: "abandoned", session };
    const targetSeatId = payload.targetSeatId || activeId;
    const target = s.invents[targetSeatId];
    if (!target) return { ok: false, error: "no_target", session };
    // Only the invent owner, on their seat-turn
    if (targetSeatId !== activeId) {
      return { ok: false, error: "owner_only", session };
    }
    if (target.abandoned) return { ok: false, error: "abandoned", session };
    if (target.deployStage === "scaled" || target.deployStage === "new_normal") {
      return { ok: false, error: "already_scaled", session };
    }
    // Already fully open invent phase — no-op (do not treat challenge_locked as invent)
    if (deriveInventPhase(target) === "invent") {
      return { ok: true, session: s, events: [] };
    }

    const re = applyInventPhaseEvent(target, "reopen_invent");
    if (!re.ok) return { ok: false, error: re.error || "cannot_reopen", session };
    Object.assign(target, re.patch || {});
    target.scrutinyPublic = null;
    target.challengeAngle = null;
    target.challengeSpeech = "";
    target.challengeQuestion = "";
    target.challengeJudging = false;
    target.challengeMoveMode = null;
    target.challengeFeedback = "";
    target.challengeAnswer = "";
    target.stagedDropPool = 0;
    target.pilotFailedThisTurn = false;
    target.scaleFailedThisTurn = false;
    // Keep stack + prose; keep hadChallengeAttempt / lastChallengeVerdict as history
    actor.apSpentThisTurn = (actor.apSpentThisTurn || 0) + 1; // counts as engagement for end_turn
    target.lastNews =
      "Invent reopened for rework — Challenge and Pilot progress cleared. Face the challenge again when ready.";
    s.place.lastNews = `${actor.displayName} reopened their invent for rework.`;
    events.push({
      type: "reopen_invent",
      seatId: activeId,
      targetSeatId,
      inventPhase: "invent",
    });
    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  // —— End turn (always allowed — no noop gate; passes to next connected seat) ——
  if (type === "end_turn") {
    // Incomplete Face Challenge: invent stays mid-challenge (frozen) for next seat-turn
    if (actor.turnPhase === "scrutiny" && !actor.challengePassed && !actor.abandoned) {
      actor.inventPhase = "challenge";
      actor.challengeLocked = false;
      actor.challengePassed = false;
    }
    const prevActive = activeId;
    events.push({ type: "end_turn", seatId: prevActive });
    s = finishEndTurn(s, {
      preferConnectedIds: payload.preferConnectedIds || opts.preferConnectedIds,
    });
    const nextId = activeSeatId(s);
    if (nextId) {
      events.push({
        type: "seat_turn_start",
        seatId: nextId,
        round: s.round,
        prevSeatId: prevActive,
      });
    }
    if (s._lastYearTickEvent) {
      events.push(s._lastYearTickEvent);
      delete s._lastYearTickEvent;
    }
    s.log = [...(session.log || []), { type: "end_turn", seatId: prevActive }];
    return { ok: true, session: s, events };
  }

  // —— Wait / Advance personal invent year (+1 yr or +2 yrs) ——
  // Advances ONLY the active player's personal invent calendar.
  // Does NOT end the seat-turn and does NOT refill Moves (only End turn passes to the next seat).
  // Allowed multiple times per turn; table wrap skips +1 on seats that already jumped that round.
  if (type === "wait") {
    if (actor.turnPhase === "scrutiny") {
      return { ok: false, error: "wait_blocked_phase", session };
    }
    const mission = s.place.mission || {};
    const rawYears = Number(payload.years);
    const step =
      Number.isInteger(rawYears) && rawYears >= 1 && rawYears <= 4
        ? rawYears
        : mission.yearsPerTurn || GAME.yearsPerTurn || 2;
    const waiterId = activeId;
    const startY = mission.startYear ?? s.place.year ?? GAME.startYear ?? 2026;
    for (const id of s.seatOrder || Object.keys(s.invents || {})) {
      const f = s.invents[id];
      if (f && f.year == null) f.year = startY;
      if (f && f.waits == null) f.waits = 0;
    }
    const prevYear = inventYear(actor, s.place);
    actor.year = prevYear + step;
    actor.waits = (inventWaits(actor, s.place) || 0) + 1;
    s.place.waits = (s.place.waits || 0) + 1;
    actor.waitedThisRound = true;
    s.place.lastNews = `${actor.displayName} advanced their invent to ${actor.year} (+${step} yr${step === 1 ? "" : "s"}). Other invents keep their own year; shared crisis meters unchanged.`;

    events.push({
      type: "wait",
      year: actor.year,
      prevYear,
      years: step,
      seatId: waiterId,
      placeYear: s.place.year ?? startY,
      pressureUnchanged: true,
    });

    if (isMpPlaceCollapsed(s, { forgeYear: inventYear })) {
      const failY = s.place.collapseYear || mission.collapseYear || 2099;
      const earliest = mpEarliestInventYear(s, { forgeYear: inventYear });
      s.place.status = "collapsed";
      s.place.lastNews =
        earliest != null && earliest >= failY
          ? `Every invent calendar reached fail year ${failY}. The place collapsed — no ranking.`
          : "Shared crisis meters broke the place. Nobody wins.";
      s.ranking = null;
      events.push({
        type: "collapsed",
        reason:
          earliest != null && earliest >= failY ? "all_invent_years" : "pressure",
        earliestInventYear: earliest,
        waiterYear: actor.year,
        seatId: waiterId,
      });
      s.version = (session.version || 0) + 1;
      return { ok: true, session: s, events };
    }

    s.version = (session.version || 0) + 1;
    return { ok: true, session: s, events };
  }

  return { ok: false, error: `unknown_action:${type}`, session };
}

export function getOpenTable(session) {
  if (!session?.invents) return [];
  return (session.seatOrder || []).map((id) => {
    const f = session.invents[id];
    const seat = session.seats.find((x) => x.id === id);
    return {
      seatId: id,
      displayName: seat?.displayName || f?.displayName || id,
      active: id === activeSeatId(session),
      year: inventYear(f, session.place),
      waits: inventWaits(f, session.place),
      inventionName: f?.inventionName || "",
      inventionHow: f?.inventionHow || "",
      inventionImpact: f?.inventionImpact || "",
      stack: (f?.stack || []).map((x) => ({
        ...x,
        tech: techById(x.techId),
      })),
      abandoned: Boolean(f?.abandoned),
      deployStage: f?.deployStage || "none",
      inventPhase: deriveInventPhase(f),
      challengeLocked: Boolean(f?.challengeLocked),
      challengePassed: Boolean(f?.challengePassed),
      challengeClearMode: f?.challengeClearMode || null,
      challengeVerdict: f?.challengeVerdict || null,
      budget: f?.budget ?? 0,
      budgetCap: f?.budgetCap ?? f?.budget ?? 5,
      will: f?.will ?? 0,
      willCap: f?.willCap ?? f?.will ?? 3,
      willSpent: f?.willSpent || 0,
      rdCount: f?.rdCount || 0,
      ap: f?.ap ?? 0,
      apMax: f?.apMax ?? 3,
      impactDropTotal: f?.impactDropTotal || 0,
      contributionBudgetSpent: f?.contributionBudgetSpent || 0,
    };
  });
}

export { MIN_PLAYERS, MAX_PLAYERS, friendsFeatureFlags };
