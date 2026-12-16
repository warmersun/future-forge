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
 * Read-only active session hydration and instructor-safe sanitization for MCP.
 * Mirrors the world/session context built for Co-Inventor & Tutor while stripping
 * hidden teaching directives, invent gates, misconceptions, and grading rubrics.
 */

import { TECHS, techForAi } from "../data.js";
import { isBoardEntryPlaced } from "../board/board-state.js";
import { listInventionPathways, resolveIslandHow } from "../board/evaluate.js";
import { buildSourceInquiry } from "../companion-context.js";
import { sourceConstraintText } from "../companion.js";
import { authoritativeQuestContext } from "./quest-world-context.mjs";
import { worldClockContext } from "./fast-eval.mjs";

export const DEFAULT_TRENDS_BUNDLE_URL = "https://warmersun.com/trends/bundle.json";
const TREND_BUNDLE_TTL_MS = 10 * 60 * 1000;
const TREND_FETCH_TIMEOUT_MS = 5000;

const TECH_BY_ID = new Map(TECHS.map((t) => [t.id, t]));
export const ALL_TECH_IDS = Object.freeze(TECHS.map((t) => t.id));

const HTTPS_URL_RE = /^https:\/\/[^\s<>"]+$/i;
const IMAGE_MD_RE = /!\[([^\]]{1,200})\]\((https:\/\/[^)\s]+)\)/g;
const LINK_MD_RE = /(?<!!)\[([^\]]{1,200})\]\((https:\/\/[^)\s]+)\)/g;

/** @type {Map<string, { at: number, tiles: object[] }>} */
const trendBundleCache = new Map();

function clip(raw, max) {
  const s = typeof raw === "string" ? raw.trim() : "";
  return s ? s.slice(0, max) : "";
}

/**
 * Extract ONLY public reading/illustration links from RESOURCES: and ILLUSTRATIONS:
 * sections of aiTutorContext. Discards LESSON GOAL, SEQUENCE, MISCONCEPTIONS,
 * INVENT GATE, TEACHING STYLE, and all other hidden instructor instructions.
 *
 * @param {unknown} rawTutorContext
 * @returns {Array<{ title: string, url: string, kind: "reading" | "illustration" }>}
 */
export function extractReadingResources(rawTutorContext) {
  if (typeof rawTutorContext !== "string" || !rawTutorContext.trim()) return [];
  const lines = rawTutorContext.split(/\r?\n/);
  /** @type {"none"|"resources"|"illustrations"} */
  let section = "none";
  /** @type {Array<{ title: string, url: string, kind: "reading" | "illustration" }>} */
  const out = [];
  const seen = new Set();

  for (const line of lines) {
    const trimmed = line.trim();
    const header = trimmed.match(/^([A-Z][A-Z0-9 _()-]{1,40}):\s*$/);
    if (header) {
      const name = header[1].toUpperCase();
      if (name === "RESOURCES") section = "resources";
      else if (name === "ILLUSTRATIONS") section = "illustrations";
      else section = "none";
      continue;
    }
    if (section === "none" || !trimmed) continue;

    if (section === "illustrations") {
      for (const m of trimmed.matchAll(IMAGE_MD_RE)) {
        const title = clip(m[1], 180);
        const url = clip(m[2], 1000);
        if (!title || !HTTPS_URL_RE.test(url) || seen.has(url)) continue;
        seen.add(url);
        out.push({ title, url, kind: "illustration" });
      }
    }
    for (const m of trimmed.matchAll(LINK_MD_RE)) {
      const title = clip(m[1], 180);
      const url = clip(m[2], 1000);
      if (!title || !HTTPS_URL_RE.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({
        title,
        url,
        kind: section === "illustrations" ? "illustration" : "reading",
      });
    }
  }
  return out;
}

/**
 * Remove hidden grading rubrics, criteria, and concern keys from companion / sourceInquiry.
 * Preserves public source metadata, evidence limits, scenario premise/grants, and pressure connections.
 *
 * @param {object|null|undefined} companion
 * @param {object|null|undefined} sourceInquiry
 * @param {string} [sourceConstraint]
 */
export function sanitizeCompanionForMcp(companion, sourceInquiry, sourceConstraint = "") {
  const src = sourceInquiry?.source || companion?.source || null;
  const ev = sourceInquiry?.evidence || companion?.evidence || null;
  const premise = sourceInquiry?.premise || null;
  const rawLinks = sourceInquiry?.pressureLinks || companion?.exploration?.pressureLinks || null;

  /** @type {Record<string, { connection: string }> | null} */
  let pressureConnections = null;
  if (rawLinks && typeof rawLinks === "object" && !Array.isArray(rawLinks)) {
    const out = {};
    const linkRoles = ["local", "global", "support", "livelihood", "fulfillment", "buyIn"];
    for (const role of linkRoles) {
      const conn = clip(rawLinks[role]?.connection, 280);
      if (conn) out[role] = { connection: conn };
    }
    if (Object.keys(out).length) pressureConnections = out;
  }

  const cleanSource =
    src && typeof src === "object"
      ? Object.fromEntries(
          [
            ["title", clip(src.title, 200)],
            ["show", clip(src.show, 160)],
            ["speaker", clip(src.speaker, 120)],
            ["author", clip(src.author, 120)],
            ["publication", clip(src.publication, 160)],
            ["url", HTTPS_URL_RE.test(String(src.url || "").trim()) ? clip(src.url, 1000) : ""],
            ["episode", clip(src.episode, 40)],
            ["cue", clip(src.cue, 16)],
          ].filter(([, v]) => Boolean(v))
        )
      : null;

  const cleanEvidence =
    ev && typeof ev === "object"
      ? Object.fromEntries(
          [
            ["status", clip(ev.status, 40)],
            ["limits", clip(ev.limits, 400)],
            ["reviewed", clip(ev.reviewed, 16)],
            ["scope", clip(ev.scope, 160)],
            ["horizon", clip(ev.horizon, 40)],
          ].filter(([, v]) => Boolean(v))
        )
      : null;

  const cleanPremise =
    premise && typeof premise === "object"
      ? {
          mode: clip(premise.mode, 40),
          ...(clip(premise.statement, 500) ? { statement: clip(premise.statement, 500) } : {}),
          ...(clip(premise.bankId, 80) ? { bankId: clip(premise.bankId, 80) } : {}),
          grants: Array.isArray(premise.grants)
            ? premise.grants.map((g) => ({
                ...(g.predictionId ? { predictionId: g.predictionId } : {}),
                ...(g.trendId ? { trendId: g.trendId } : {}),
                ...(g.milestoneId ? { milestoneId: g.milestoneId } : {}),
                year: g.year ?? null,
                status: g.status === "due" ? "due" : "not_yet",
                headline: clip(g.headline, 240),
                detail: clip(g.detail, 600),
                scope: clip(g.scope, 500),
                limits: clip(g.limits, 500),
                techIds: Array.isArray(g.techIds) ? g.techIds : [],
                ...(g.attribution ? { attribution: clip(g.attribution, 160) } : {}),
              }))
            : [],
        }
      : null;

  const constraint = clip(sourceConstraint, 500);
  const hasAnything = Boolean(
    (cleanSource && Object.keys(cleanSource).length) ||
      (cleanEvidence && Object.keys(cleanEvidence).length) ||
      cleanPremise ||
      pressureConnections ||
      constraint
  );
  if (!hasAnything) return null;

  return {
    ...(cleanSource && Object.keys(cleanSource).length ? { source: cleanSource } : {}),
    ...(cleanEvidence && Object.keys(cleanEvidence).length ? { evidence: cleanEvidence } : {}),
    ...(cleanPremise ? { premise: cleanPremise } : {}),
    ...(pressureConnections ? { pressureConnections } : {}),
    ...(constraint ? { sourceConstraint: constraint } : {}),
  };
}

/**
 * Summarize a Pathway Workshop board identically to the Co-Inventor view.
 * @param {object|null|undefined} board
 */
export function summarizeBoardForMcp(board) {
  if (!board || typeof board !== "object" || !board.tiles) return null;
  const tiles = Object.values(board.tiles);
  let pathways = [];
  try {
    pathways = listInventionPathways(board).map((invs) => {
      const resolved = resolveIslandHow(board, invs);
      return {
        inventionIds: invs.map((t) => t.id),
        howText: clip(resolved?.text, 1200),
        howSource: resolved?.source || null,
      };
    });
  } catch {
    pathways = [];
  }

  return {
    concernsSummoned: Boolean(board.concernsSummoned),
    inventions: tiles
      .filter((t) => t && t.kind === "invention")
      .map((t) => ({
        id: t.id,
        techId: t.techId || null,
        polarity: t.polarity || null,
        year: t.year ?? null,
        howText: clip(t.howText, 800),
        onBoard: isBoardEntryPlaced(t),
        feasibilityPct: t.feasibilityPct ?? null,
      })),
    givens: tiles
      .filter((t) => t && (t.kind === "crisis" || t.kind === "concern"))
      .map((t) => {
        const row = {
          id: t.id,
          kind: t.kind,
          name: t.name || null,
          role: t.role || null,
          angle: t.angle || null,
          lamp: t.lamp || null,
          onBoard: isBoardEntryPlaced(t),
        };
        if (t.kind !== "concern") return row;
        return {
          ...row,
          challengeSpeech: clip(t.speech || t.challengeSpeech || t.analysis, 600) || null,
          challengeQuestion: clip(t.question || t.challengeQuestion, 400) || null,
          playerAnswer: clip(t.playerAnswer, 600) || null,
        };
      }),
    pathways,
  };
}

/**
 * Fetch and cache the official v2 capability trend bundle.
 * Returns [] cleanly when disabled or unreachable so MCP calls never fail on CDN outage.
 *
 * @param {{ env?: Record<string, string|undefined>, fetchImpl?: typeof fetch, now?: () => number }} [opts]
 * @returns {Promise<object[]>}
 */
export async function fetchCachedTrendBundle(opts = {}) {
  const env = opts.env || process.env;
  const configured = env.FF_TRENDS_BUNDLE_URL;
  if (configured !== undefined) {
    const trimmed = String(configured).trim();
    if (!trimmed || /^(0|off|false)$/i.test(trimmed)) return [];
  }
  const url = String(configured || DEFAULT_TRENDS_BUNDLE_URL).trim();
  if (!/^https?:\/\//i.test(url)) return [];

  const nowMs = (opts.now || Date.now)();
  const cached = trendBundleCache.get(url);
  if (cached && nowMs - cached.at < TREND_BUNDLE_TTL_MS) {
    return cached.tiles;
  }

  const doFetch = opts.fetchImpl || globalThis.fetch;
  if (typeof doFetch !== "function") return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TREND_FETCH_TIMEOUT_MS);
  try {
    const res = await doFetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return cached?.tiles || [];
    const data = await res.json();
    const rawTiles = Array.isArray(data?.tiles)
      ? data.tiles
      : Array.isArray(data?.trends)
        ? data.trends
        : Array.isArray(data)
          ? data
          : [];
    const tiles = rawTiles.filter((t) => t && typeof t === "object" && t.id);
    trendBundleCache.set(url, { at: nowMs, tiles });
    return tiles;
  } catch {
    return cached?.tiles || [];
  } finally {
    clearTimeout(timer);
  }
}

export function clearTrendBundleCache() {
  trendBundleCache.clear();
}

function buildCrisisRolesFromMission(mission) {
  const pressure = mission?.pressure && typeof mission.pressure === "object" ? mission.pressure : {};
  const keys = Object.keys(pressure);
  const count = keys.length;
  const legacyRoles =
    count === 1 ? ["local"] : count === 2 ? ["local", "support"] : ["local", "global", "support"];
  const roles =
    mission?.crisisRoles == null
      ? legacyRoles
      : Array.isArray(mission.crisisRoles)
        ? mission.crisisRoles
        : [];
  return roles.map((role, index) => {
    const name = keys[index] || "";
    return {
      role,
      name,
      meterKey: name,
      description: clip(mission?.pressureDesc?.[name], 400),
    };
  });
}

/**
 * Hydrate a verified run_state + optional authoritative quest package + capability trends
 * into an instructor-safe internal session representation for all MCP tools/resources.
 *
 * @param {{
 *   state: object|null,
 *   resolvedPackage?: object|null,
 *   trendTiles?: object[],
 * }} params
 */
export function hydrateActiveSessionContext({ state, resolvedPackage = null, trendTiles = [] } = {}) {
  if (!state || typeof state !== "object" || !state.questId) {
    return { hasSession: false };
  }
  const play = state.play && typeof state.play === "object" ? state.play : {};
  const missionStub = play.mission && typeof play.mission === "object" ? play.mission : {};

  let auth = null;
  if (resolvedPackage?.ok && resolvedPackage.record) {
    const built = authoritativeQuestContext(
      {
        year: state.year ?? missionStub.startYear,
        turn: play.turn,
        selectedTechIds: play.selectedTechIds,
        pressure: play.pressure,
        rules: play.rules,
        mode: "chat",
      },
      resolvedPackage
    );
    if (built.ok) auth = built.context;
  }

  const recordMission = resolvedPackage?.record?.mission || resolvedPackage?.record?.tile?.mission || null;
  const startYear = recordMission?.startYear ?? missionStub.startYear ?? 2026;
  const collapseYear = recordMission?.collapseYear ?? missionStub.collapseYear ?? null;
  const year = state.year ?? auth?.year ?? startYear;

  const companionRaw =
    auth?.mission?.companion ||
    recordMission?.companion ||
    missionStub.companion ||
    null;

  const bank =
    auth?.predictionsBank ||
    missionStub.runWorld?.bank ||
    play.predictionsBank ||
    null;
  const bankId =
    auth?.predictionsBankId ||
    missionStub.predictionBankId ||
    bank?.id ||
    "";

  const sourceInquiry =
    auth?.sourceInquiry ||
    (companionRaw
      ? buildSourceInquiry(companionRaw, { bank, year, mode: "chat" })
      : null);

  const sourceConstraint =
    auth?.sourceConstraint || (companionRaw ? sourceConstraintText(companionRaw) : "");

  const worldClock =
    auth?.worldClock ||
    worldClockContext(
      {
        year,
        globalId: auth?.globalId || missionStub.globalId || null,
        selectedTechIds: play.selectedTechIds || [],
        missionTitle: auth?.missionTitle || missionStub.title || "",
        missionScene: auth?.missionScene || missionStub.scene || "",
      },
      {
        predictionsBank: bank,
        predictionsBankId: bankId,
        premise: sourceInquiry?.premise,
      }
    );

  const rawTutorContext =
    auth?.aiTutorContext ||
    recordMission?.aiTutorContext ||
    resolvedPackage?.record?.tile?.aiTutorContext ||
    "";
  const readingResources = extractReadingResources(rawTutorContext);

  const crisisRoles = auth?.crisisRoles || buildCrisisRolesFromMission(missionStub);
  const rules = Array.isArray(play.rules) && play.rules.length
    ? play.rules
    : Array.isArray(auth?.rules)
      ? auth.rules
      : [];

  const questTrends = Array.isArray(auth?.trends)
    ? auth.trends
    : Array.isArray(recordMission?.trends)
      ? recordMission.trends
      : [];

  const spotlight =
    recordMission?.spotlight ||
    resolvedPackage?.record?.tile?.spotlight ||
    null;

  const challenger =
    play.challenger && typeof play.challenger === "object"
      ? {
          angle: clip(play.challenger.angle, 40) || null,
          question: clip(play.challenger.question, 600) || null,
          speech: clip(play.challenger.speech, 1200) || null,
        }
      : null;

  return {
    hasSession: true,
    syncedAt: state.updatedAt ? new Date(state.updatedAt).toISOString() : null,
    questId: String(state.questId),
    focus: auth?.focus || missionStub.focus || "world",
    character: auth?.character || missionStub.character || null,
    globalId: auth?.globalId || missionStub.globalId || null,
    runId: state.runId || null,
    missionTitle: auth?.missionTitle || missionStub.title || state.questId,
    place: auth?.place || missionStub.place || "",
    missionScene: auth?.missionScene || missionStub.scene || "",
    briefMd: auth?.briefMd || "",
    isLearningModule: Boolean(auth?.isLearningModule || missionStub.isLearningModule),
    tutorActive: Boolean(state.tutor || play.tutorSessionActive),
    year,
    startYear,
    collapseYear,
    turn: play.turn ?? null,
    waits: play.waits ?? null,
    resources: {
      ap: play.ap ?? null,
      apMax: play.apMax ?? null,
      budget: play.budget ?? null,
      budgetCap: play.budgetCap ?? null,
      will: play.will ?? null,
      willCap: play.willCap ?? null,
      rdCount: play.rdCount ?? null,
    },
    pressure: play.pressure || auth?.mission?.pressure || missionStub.pressure || null,
    winMax: auth?.winMax || missionStub.winMax || null,
    crisisRoles,
    rules,
    grounding: auth?.grounding || missionStub.grounding || "",
    suggestedTechIds: auth?.challenge?.recommended || missionStub.suggested || [],
    selectedTechIds: Array.isArray(play.selectedTechIds) ? play.selectedTechIds : [],
    freeTechIds: Array.isArray(play.freeTechIds) ? play.freeTechIds : [],
    focusedTechId: play.focusedTechId || null,
    inventionDraft: {
      name: clip(play.inventionName, 200) || null,
      how: clip(play.inventionHow, 4000) || null,
      impact: clip(play.inventionImpact, 4000) || null,
    },
    challenger: challenger && (challenger.angle || challenger.question || challenger.speech)
      ? challenger
      : null,
    pathwayBoard: summarizeBoardForMcp(state.board),
    workbench: play.workbench || null,
    reflection: clip(play.reflection, 2000) || null,
    companion: sanitizeCompanionForMcp(companionRaw, sourceInquiry, sourceConstraint),
    worldClock: worldClock || null,
    predictionsBank: bank || null,
    predictionsBankId: bankId || null,
    questTrends,
    spotlight,
    trendTiles: Array.isArray(trendTiles) ? trendTiles : [],
    readingResources,
    chats: state.chats || { coinventor: [], tutor: [], activeHistoryKey: "coinventor" },
    ideas: play.ideas || null,
    sparkBatches: play.sparkBatches || null,
  };
}

/**
 * Tool 1: get_active_session
 */
export function buildActiveSessionView(hydrated) {
  if (!hydrated?.hasSession) {
    return {
      hasActiveSession: false,
      message:
        "No active Future Forge session is currently synced for this account. Open a Quest in Future Forge while signed in to Warmer Sun Cloud, and your session will sync automatically.",
    };
  }
  const hasDraft = Boolean(
    hydrated.inventionDraft.name || hydrated.inventionDraft.how || hydrated.inventionDraft.impact
  );
  return {
    hasActiveSession: true,
    readOnly: true,
    syncedAt: hydrated.syncedAt,
    quest: {
      questId: hydrated.questId,
      globalId: hydrated.globalId,
      title: hydrated.missionTitle,
      place: hydrated.place,
      year: hydrated.year,
      startYear: hydrated.startYear,
      collapseYear: hydrated.collapseYear,
      turn: hydrated.turn,
      waits: hydrated.waits,
      isLearningModule: hydrated.isLearningModule,
      tutorActive: hydrated.tutorActive,
      sceneSummary: clip(hydrated.missionScene, 1200),
      hasBrief: Boolean(hydrated.briefMd),
      hasGrounding: Boolean(hydrated.grounding),
      readingResourceCount: hydrated.readingResources.length,
    },
    crisis: {
      pressure: hydrated.pressure,
      winMax: hydrated.winMax,
      roles: hydrated.crisisRoles,
    },
    rules: hydrated.rules,
    resources: hydrated.resources,
    capabilities: {
      focusedTechId: hydrated.focusedTechId,
      selectedTechIds: hydrated.selectedTechIds,
      suggestedTechIds: hydrated.suggestedTechIds,
      freeTechIds: hydrated.freeTechIds,
      spotlightTechId: hydrated.spotlight?.techId || null,
    },
    challenger: hydrated.challenger,
    inventionDraft: hasDraft ? hydrated.inventionDraft : null,
    pathwayBoard: hydrated.pathwayBoard,
    workbench: hydrated.workbench,
    reflection: hydrated.reflection,
  };
}

/**
 * Tool 2: get_crisis_and_grounding
 */
export function buildCrisisAndGroundingView(hydrated, opts = {}) {
  if (!hydrated?.hasSession) {
    return buildActiveSessionView(hydrated);
  }
  const includePredictionsBank = opts.includePredictionsBank !== false;
  return {
    hasActiveSession: true,
    readOnly: true,
    syncedAt: hydrated.syncedAt,
    questId: hydrated.questId,
    title: hydrated.missionTitle,
    place: hydrated.place,
    year: hydrated.year,
    startYear: hydrated.startYear,
    collapseYear: hydrated.collapseYear,
    scene: hydrated.missionScene,
    briefMd: hydrated.briefMd || null,
    crisis: {
      pressure: hydrated.pressure,
      winMax: hydrated.winMax,
      roles: hydrated.crisisRoles,
    },
    rules: hydrated.rules,
    grounding: hydrated.grounding || null,
    companion: hydrated.companion,
    worldClock: hydrated.worldClock,
    ...(includePredictionsBank && hydrated.predictionsBank
      ? {
          predictionsBankId: hydrated.predictionsBankId,
          predictionsBank: hydrated.predictionsBank,
        }
      : { predictionsBankId: hydrated.predictionsBankId }),
    readingResources: hydrated.readingResources,
  };
}

function tileMatchesTech(tile, techId) {
  if (!tile || typeof tile !== "object") return false;
  if (tile.techId === techId) return true;
  if (Array.isArray(tile.techIds) && tile.techIds.includes(techId)) return true;
  return false;
}

/**
 * Tool 3: get_capability_details
 */
export function buildCapabilityDetailsView(hydrated, opts = {}) {
  if (!hydrated?.hasSession) {
    return buildActiveSessionView(hydrated);
  }
  const requestedRaw = Array.isArray(opts.techIds) ? opts.techIds : [];
  const requested = [];
  const seen = new Set();
  for (const raw of requestedRaw) {
    const id = String(raw || "").trim();
    if (!id || seen.has(id) || !TECH_BY_ID.has(id)) continue;
    seen.add(id);
    requested.push(id);
    if (requested.length >= 12) break;
  }

  let targetIds = requested;
  let selectionReason = "requested";
  if (!targetIds.length) {
    selectionReason = "active_session";
    const defaults = [
      hydrated.focusedTechId,
      hydrated.spotlight?.techId,
      ...hydrated.selectedTechIds,
      ...hydrated.suggestedTechIds,
    ];
    for (const raw of defaults) {
      const id = String(raw || "").trim();
      if (!id || seen.has(id) || !TECH_BY_ID.has(id)) continue;
      seen.add(id);
      targetIds.push(id);
      if (targetIds.length >= 8) break;
    }
  }

  const allPredictions = Array.isArray(hydrated.predictionsBank?.predictions)
    ? hydrated.predictionsBank.predictions
    : [];
  const bankTrends = Array.isArray(hydrated.predictionsBank?.trends)
    ? hydrated.predictionsBank.trends
    : [];

  const capabilities = targetIds.map((id) => {
    const tech = TECH_BY_ID.get(id);
    const catalog = techForAi(tech, hydrated.year);
    const officialTrends = hydrated.trendTiles.filter((t) => tileMatchesTech(t, id));
    const questTrends = hydrated.questTrends.filter((t) => tileMatchesTech(t, id));
    const relatedPredictions = allPredictions
      .filter((p) => Array.isArray(p?.techIds) && p.techIds.includes(id))
      .slice(0, 12);
    const relatedBankTrends = bankTrends
      .filter((t) => tileMatchesTech(t, id))
      .slice(0, 6);

    return {
      techId: id,
      inSession: {
        focused: hydrated.focusedTechId === id,
        selected: hydrated.selectedTechIds.includes(id),
        suggested: hydrated.suggestedTechIds.includes(id),
        spotlight: hydrated.spotlight?.techId === id,
      },
      catalog,
      officialTrendTiles: officialTrends,
      questTrends,
      relatedPredictions,
      relatedBankTrends,
    };
  });

  const unknownTechIds = requestedRaw
    .map((x) => String(x || "").trim())
    .filter((id) => id && !TECH_BY_ID.has(id));

  return {
    hasActiveSession: true,
    readOnly: true,
    syncedAt: hydrated.syncedAt,
    questId: hydrated.questId,
    year: hydrated.year,
    place: hydrated.place,
    selectionReason,
    capabilities,
    ...(unknownTechIds.length ? { unknownTechIds } : {}),
    availableTechIds: ALL_TECH_IDS,
  };
}

/**
 * Tool 4: get_session_chats
 */
export function buildSessionChatsView(hydrated, opts = {}) {
  if (!hydrated?.hasSession) {
    return buildActiveSessionView(hydrated);
  }
  const laneRaw = String(opts.lane || "all").toLowerCase();
  const lane = laneRaw === "coinventor" || laneRaw === "tutor" ? laneRaw : "all";
  const limitNum = Number(opts.limit);
  const limit = Number.isFinite(limitNum) ? Math.max(1, Math.min(80, Math.trunc(limitNum))) : 20;

  const coinventorAll = Array.isArray(hydrated.chats?.coinventor) ? hydrated.chats.coinventor : [];
  const tutorAll = Array.isArray(hydrated.chats?.tutor) ? hydrated.chats.tutor : [];

  const chats = {};
  if (lane === "all" || lane === "coinventor") {
    chats.coinventor = {
      totalMessages: coinventorAll.length,
      messages: coinventorAll.slice(-limit),
    };
  }
  if (lane === "all" || lane === "tutor") {
    chats.tutor = {
      totalMessages: tutorAll.length,
      messages: tutorAll.slice(-limit),
    };
  }

  return {
    hasActiveSession: true,
    readOnly: true,
    syncedAt: hydrated.syncedAt,
    questId: hydrated.questId,
    activeLane: hydrated.chats?.activeHistoryKey || "coinventor",
    chats,
    workbenchArguments: hydrated.workbench?.arguments || [],
    ideas: hydrated.ideas,
    sparkBatches: hydrated.sparkBatches,
  };
}
