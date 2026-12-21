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
 * Player-facing 4-lane Visual Ontology Workshop.
 * - Lanes 1–2 and Alchemy Fusion never call a model.
 * - Typing in textareas never triggers innerHTML wipes or per-keystroke LLM calls.
 * - score-pathway runs once per unique plugged Pathway fingerprint (and skips early forecast wires).
 * - Custom inventions and edited pathways run real timing feasibility & card art pipelines.
 */

import { buildWorkshopToolSnapshot } from "./workshop-tool-snapshot.js";
import { pageWorkshopSection, WORKSHOP_DRAFT_FIELDS, WORKSHOP_SYMBOLIC_REFS } from "../workshop-tools.js";
import { layerCapabilityTrends, valueAtYear } from "../capability-trend.js";
import { TECHS, GAME, detectClaimStretch } from "../data.js";
import {
  resolveTechTrack,
  scenarioMilestones,
  selectPlayableMilestones,
  trendRateSummary,
  buildBackcastCandidates,
  matchIdeaToOntology,
  GENERAL_CAPABILITY_ID,
  buildModalUseCases,
} from "../ontology/index.js";
import { collectorMilestonesForTech } from "../ontology/collector-ontology.js";
import {
  ideaImageId,
  ideaItemRef,
  sharedIdeaCards,
  ideasOrFallback,
  localIdeaSparks,
  rotateLocalIdeaSparks,
  localPlainTiming,
} from "../idea-cards.js?v=deals-1";
import { localPose } from "../challenge-pose.js";
import { paintCollectorPicker } from "../collector-cards.js";
import {
  appendCaptainLog,
  formatAppliedTo,
  formatPathwayScoreLog,
  formatTimingLog,
  ideaIdentityText,
} from "../captain-log.js?v=crisis-role-3";
import { techCost, formatHeavyTechCost } from "../sim/economy.js";
import { applyPressureRiseYears } from "../sim/pressure.js";
import {
  seedCrisisBoard,
  placedTechEconomy,
  remainingConcernAngles,
  ensureConcernRoster,
  boardHolds as boardHoldsNow,
} from "../board/board-state.js?v=deals-1";
import {
  heuristicPathwayScore,
  normalizePathwayScore,
  blendPathwayScore,
  clampPathwayScore,
  timingLevelToPct,
} from "../board/evaluate.js?v=deals-1";
import { scopeCrisisScore } from "./crisis-delta.js?v=crisis-role-3";
import { mountTrendChart, destroyTrendChart } from "../trend-chart.js?v=explorer-1";
import {
  milestonesForCapability,
  renderOntologyBoard,
  resolveChainHighlight,
  syncOntologyWireGeometry,
} from "./board-render.js?v=deals-1";
import {
  isPathwayBoard,
  ideaProvenance,
  detachIdeaSource,
  addTechTrack,
  removeTechTrack,
  setChartOpen,
  dealUseCase as dealUseCaseOn,
  dealMilestone as dealMilestoneOn,
  undealMilestone as undealMilestoneOn,
  removeUseCase,
  addCustomUseCase,
  createPathway,
  mintStagedDraftsToPathway,
  fuseDraftIntoPathway,
  removePathway,
  findUnusedItems,
  pruneUnusedItems,
  fusePathways,
  unfuseIngredient,
  detachIngredientFromPathway,
  setPathwayHow,
  setPathwayTiming,
  setIngredientTiming,
  setIngredientArt,
  applyBackcastLink,
  commitProposedIngredientTech,
  ingredientTechStatus,
  ingredientHasUncommittedTech,
  selectedIngredientUseCaseIds,
  addDynamicConvergence,
  setPathwayConvergenceError,
  plugWire,
  unplugWire,
  setPinnedRules,
  attachRd,
  attachIngredientRd,
  countRdPathways,
  rollRdFactor,
  formatRdFactor,
  attachArgument,
  settleArgument,
  removeArgument,
  acceptedArgumentsForIngredient,
  argumentsForPathway,
  acceptedArgumentsForPathway,
  acceptedArgumentsAffectingIngredient,
  settledPathwayAssessments,
  summonChallenger,
  setChallengerAnswer,
  resolveChallengerLamp,
  migrateToPathwayBoard,
  seedScenarioMilestones,
  projectToTiles,
  effectiveTiming,
  effectiveIngredientTiming,
  needsWholePathwayAssessment,
  pathwayContentFingerprint,
  composePathwayHow,
  pathwayDesignFingerprint,
  challengerDesignChanged,
  needsBridgeWarning,
  refreshCrisisLamps,
  isUseCaseEarly,
  isImpactRolePending,
} from "./pathway-model.js?v=deals-1";
import {
  DOUBLE_DIAMOND_STAGES,
  WORKBENCH_METHODS,
  stepsForWorkbenchFlow,
  SIT_LENSES,
  SCAMPER_LENSES,
  CHALLENGER_LENS_MAP,
  buildConvergenceCanvas,
  extractScarcityPrompts,
  extractDiscoveryClues,
  synthesizeHmwCandidates,
  recommendedScamperForSeed,
  buildStarterDraftFromUseCases,
  buildStarterDraftFromSeed,
  buildLensPrompt,
  ingredientToWorkbenchIdea,
  draftToIngredientPartials,
  evaluateStagedDrafts,
  sanitizeWorkbenchDrafts,
  localWorkbenchLensDrafts,
  formatLensBadge,
  normalizeWorkbenchWorld,
} from "./workbench-methods.js?v=deals-1";

const TUTORIAL_SUGGESTED_REPLY =
  "The growers' committee signs the flight calendar and the co-op pays for the packs. Nobody pays to drink.";

function mapConcernAnswerQuality(data) {
  const q = String(data?.quality || "").toLowerCase();
  if (q === "hit" || q === "glance" || q === "miss") return q;
  const v = String(data?.verdict || "").toLowerCase();
  if (v === "pass" || v === "hit") return "hit";
  if (v === "partial" || v === "glance") return "glance";
  if (v === "fail" || v === "miss") return "miss";
  return null;
}

function fallbackTimingReason(level, fallbackText, techId, questYear) {
  const y = Number.isFinite(Number(questYear)) ? Number(questYear) : GAME.startYear;
  if (!techId) {
    const plain = localPlainTiming(fallbackText);
    if (plain?.level === level && plain.reason) return plain.reason;
  } else {
    const techObj = TECHS.find((row) => row.id === techId);
    const stretch = detectClaimStretch(fallbackText || "", techObj ? [techObj] : [], y);
    const localReason = String(stretch?.reason || stretch?.note || "").trim();
    if (stretch?.level === level && localReason) return localReason;
  }
  if (level === "red") {
    return `Claims stretch beyond capabilities demonstrated by ${y}.`;
  }
  if (level === "yellow") {
    return `Claims look partly stretched or under-specified for ${y}.`;
  }
  return `Claims fit capabilities demonstrated by ${y}.`;
}

const FEASIBILITY_FAIL_REASON = "Feasibility check failed. Try again in a moment.";

function feasibilityPayloadFailed(data) {
  return Boolean(data && typeof data === "object" && (data.error || data.source === "error"));
}

function failedFeasibilityResult() {
  return {
    failed: true,
    timingLevel: null,
    timingPct: null,
    timingReason: FEASIBILITY_FAIL_REASON,
  };
}

function settledTimingSnapshot(row) {
  if (!row || row.timingPending || row.timingFailed || row.needsTimingAssess) return null;
  const level = row.timingLevel;
  if (level !== "green" && level !== "yellow" && level !== "red") return null;
  return {
    timingLevel: level,
    timingPct: row.timingPct ?? null,
    timingReason: String(row.timingReason || ""),
  };
}

function parseFeasibilityResult(data, fallbackText, techId, questYear, requireVerdict = false) {
  if (feasibilityPayloadFailed(data)) return failedFeasibilityResult(data);
  if (data && typeof data === "object" && !data.error) {
    const t = data.timing && typeof data.timing === "object" ? data.timing : data;
    const rawLevel = String(
      t.timingLevel || t.level || t.verdict || data.timingLevel || data.level || ""
    ).toLowerCase();
    let level =
      rawLevel === "green" || rawLevel === "ok" || rawLevel === "honest"
        ? "green"
        : rawLevel === "red" ||
            rawLevel === "vapor" ||
            rawLevel === "reject" ||
            rawLevel === "nonsense"
          ? "red"
          : rawLevel === "yellow" || rawLevel === "stretch"
            ? "yellow"
            : null;
    const rawPct = Number(
      t.feasibilityPct ?? t.timingPct ?? t.pct ?? data.feasibilityPct ?? data.timingPct
    );
    const hasExplicitPct = Number.isFinite(rawPct);
    if (level || hasExplicitPct) {
      const pct = hasExplicitPct
        ? Math.max(5, Math.min(98, Math.round(rawPct)))
        : timingLevelToPct(level);
      if (!level) level = pct >= 68 ? "green" : pct >= 40 ? "yellow" : "red";
      const rawReason = String(
        t.timingReason ||
          t.reason ||
          t.rationale ||
          t.explanation ||
          t.timingNote ||
          t.note ||
          data.timingReason ||
          data.reason ||
          data.rationale ||
          data.timingNote ||
          ""
      ).trim();
      const reason = (
        rawReason || fallbackTimingReason(level, fallbackText, techId, questYear)
      ).slice(0, 400);
      return { timingLevel: level, timingPct: pct, timingReason: reason };
    }
  }
  if (requireVerdict) return failedFeasibilityResult();
  if (!techId) {
    const plain = localPlainTiming(fallbackText);
    const level = plain?.level || "green";
    return {
      timingLevel: level,
      timingPct: timingLevelToPct(level),
      timingReason: String(
        plain?.reason || fallbackTimingReason(level, fallbackText, null, questYear)
      ).slice(0, 400),
    };
  }
  const techObj = TECHS.find((row) => row.id === techId);
  const stretch = detectClaimStretch(fallbackText || "", techObj ? [techObj] : [], questYear);
  const level = stretch?.level === "red" || stretch?.level === "yellow" ? stretch.level : "green";
  const reason = String(
    stretch?.reason || stretch?.note || fallbackTimingReason(level, fallbackText, techId, questYear)
  )
    .trim()
    .slice(0, 400);
  return {
    timingLevel: level,
    timingPct: timingLevelToPct(level),
    timingReason: reason,
  };
}

export function createPathwayWorkshop(api) {
  const sparkBatches = new Map();
  /** @type {Map<string, object>} */
  const charts = new Map();
  /** @type {Set<string>} */
  const expandedDescTechs = new Set();
  /** @type {Map<string, string>} */
  const selectedTrendByTech = new Map();
  /** @type {Map<string, boolean>} */
  const chartOverride = new Map();
  /** @type {Map<string, Map<string, number>>} */
  const scoringPathwayRoles = new Map();
  /** @type {Set<string>} */
  const polishingPathwayIds = new Set();

  function addScoringRoles(pathwayId, roles) {
    if (!pathwayId || !Array.isArray(roles) || !roles.length) return;
    let map = scoringPathwayRoles.get(pathwayId);
    if (!map) {
      map = new Map();
      scoringPathwayRoles.set(pathwayId, map);
    }
    for (const role of roles) {
      map.set(role, (map.get(role) || 0) + 1);
    }
  }

  function removeScoringRoles(pathwayId, roles) {
    const map = scoringPathwayRoles.get(pathwayId);
    if (!map) return;
    for (const role of roles || []) {
      const nextCount = (map.get(role) || 0) - 1;
      if (nextCount > 0) map.set(role, nextCount);
      else map.delete(role);
    }
    if (map.size === 0) scoringPathwayRoles.delete(pathwayId);
  }

  function isScoringPathway(pathwayId) {
    return Boolean(scoringPathwayRoles.get(pathwayId)?.size);
  }

  function isScoringPathwayRole(pathwayId, role) {
    return Boolean(scoringPathwayRoles.get(pathwayId)?.get(role));
  }

  const collapsedCards = new Set();

  function collapseKeyFor(kind, id) {
    const k = String(kind || "").trim();
    const v = String(id || "").trim();
    return k && v ? `${k}:${v}` : "";
  }

  function isCardCollapsed(keyOrKind, maybeId) {
    const key = maybeId !== undefined ? collapseKeyFor(keyOrKind, maybeId) : String(keyOrKind || "");
    return Boolean(key && collapsedCards.has(key));
  }

  function expandCard(kind, id) {
    const key = collapseKeyFor(kind, id);
    if (!key) return false;
    return collapsedCards.delete(key);
  }

  function clearCardCollapse(kind, id) {
    const key = collapseKeyFor(kind, id);
    if (key) collapsedCards.delete(key);
  }

  function toggleCardCollapse(key) {
    const clean = String(key || "").trim();
    if (!clean) return false;
    if (collapsedCards.has(clean)) collapsedCards.delete(clean);
    else collapsedCards.add(clean);
    paint();
    return collapsedCards.has(clean);
  }

  let focusedTechId = null;
  let focusedPathwayId = null;
  let traceSelection = null;
  let lastHighlight = null;
  let editingPathwayId = null;
  let wishFirstBanner = null;
  let applyingWishFirst = false;
  let editHowBuffer = "";
  let selectedUseCaseIds = [];
  let techModalOpen = false;
  let techModalPreview = false;
  let techModalView = "catalog";
  let techModalBrowseMode = null;
  let techModalHeroDomain = null;
  let techModalFamilyId = null;
  let techModalTechId = null;
  let techModalTab = "capabilities";
  /** Use Case row expanded in the emTech detail list (one at a time). */
  let expandedUseCaseId = null;
  /** Use Case row to scroll into view after the next paint (chart dot click). */
  let pendingUseCaseScroll = null;
  let customUseOpen = false;
  let writeOpen = false;
  let draftHow = "";
  let createBusy = false;
  let summonBusy = false;
  let summoningState = null;
  let draftingRoadblockId = null;
  let argumentModalOpen = false;
  let argumentTargetKind = "pathway";
  let argumentTargetPathwayId = null;
  let argumentTargetIngredientId = null;
  let argumentTargetDraftId = null;
  let argumentClaim = "";
  let argumentBusy = false;
  let openChallengerId = null;
  let roadblockDraft = "";
  let wired = false;
  let resizeObs = null;
  let wireRaf = 0;
  let boardDialogOpener = null;
  const nestedDialogOpeners = new Map();
  const inertDialogBackground = new Set();
  let collectionCards = null;
  let collectionLoad = null;
  let collectorFilterTech = "all";
  const scoreFollowup = new WeakMap();

  // Board polarity & Lane 3 Innovation Workbench (strictly solo/local — never written to board or synced over MP)
  let boardFlow = "tech-first";
  let showTechHints = false;
  let workbenchOpen = false;
  let wbStarted = false;
  let wbFlow = "quick";
  let wbStep = "picker";
  let wbAddTechOpen = false;
  let wbConvFamilyId = null;
  let wbDiamond = "problem";
  let wbIdeateTechId = null;
  let wbIdeasFilter = "active";
  let wbLastSavedAt = 0;
  let wbConvCollapsed = false;
  let wbSelectedClueIds = [];
  let wbCluesTouched = false;
  let wbCustomClues = [];
  let wbDiscoveryInput = "";
  let wbAiHmwOptions = [];
  let wbDismissedHmwKeys = [];
  let wbHmwBrief = "";
  let wbHmwBriefRef = null;
  let wbHmwLocked = false;
  let wbMethod = "seed";
  let wbScarcityFocus = "";
  let wbScarcityTyped = false;
  let wbSitLens = "subtraction";
  let wbScamperLetters = ["S", "C", "R"];
  let wbRemixSeed = null;
  let wbDraftTitle = "";
  let wbDraftText = "";
  let wbDraftTechId = null;
  let wbDraftAutoKey = null;
  let wbDraftDismissedKey = null;
  let wbDraftUserEdited = false;
  const WORKBENCH_IDEA_CAP = 24;
  let wbDrafts = [];
  let wbStagedIds = [];
  let wbTargetPathwayId = null;
  let wbLastAdded = null;
  let wbLensBusy = false;
  let wbBusyKind = null;
  let wbRailExpandedTechId = null;

  // A handset may change seats without remounting the Workshop. Invalidate
  // in-flight deliveries even when the incoming board reuses local card IDs.
  const cacheScope = () => api.getDraftScope?.() ?? api.getCacheScope?.() ?? "";
  const seatEditors = new Map();
  let draftSession = api.getDraftSession?.();
  let wbScope = cacheScope();
  let deliveryController = new AbortController();
  const ownsEditor = () => draftSession === api.getDraftSession?.() && wbScope === cacheScope();
  const currentDelivery = (signal) => !signal.aborted && ownsEditor();

  function syncWorkbenchScope() {
    const session = api.getDraftSession?.();
    if (wbScope === cacheScope() && session === draftSession) return;
    // Keep unsent text off the wire and out of localStorage. Hotseat must
    // support a full round trip even when browser storage is unavailable.
    if (session !== draftSession || !api.isMultiplayer?.()) {
      seatEditors.clear();
    } else if (wbScope) {
      seatEditors.set(wbScope, {
        snapshot: { ...buildCompactWorkbenchState(), selectedUseCaseIds: [...selectedUseCaseIds],
          ideas: wbDrafts.map(d => ({ ...d, artPending: false })) },
        title: wbDraftTitle, text: wbDraftText, edited: wbDraftUserEdited, tech: wbDraftTechId,
        discovery: wbDiscoveryInput, scarcityTyped: wbScarcityTyped,
      });
    }
    sparkBatches.clear();
    selectedUseCaseIds = [];
    restoreLocalWorkbench(board());
  }

  function browserStorage() {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage || null;
    } catch {
      return null;
    }
  }

  function wbStorageKey() {
    const m = api.getMission?.();
    const id = String(m?.id || m?.title || "").trim();
    if (wbScope.startsWith("memory:")) return "";
    if (wbScope) return `ff.workbench.v2:${JSON.stringify([wbScope, id])}`;
    if (api.getCacheScope && api.isMultiplayer?.()) return "";
    return id ? `ff.workbench.v1:${id}` : "";
  }

  function buildCompactWorkbenchState() {
    const compactIdeas = wbDrafts.slice(0, WORKBENCH_IDEA_CAP).map((d) => ({
      ...d,
      artPending: false,
      artUrl:
        d.itemRef || (typeof d.artUrl === "string" && d.artUrl.startsWith("data:"))
          ? null
          : d.artUrl || null,
      ...(Array.isArray(d.arguments)
        ? { arguments: d.arguments.filter((a) => a && !a.pending) }
        : {}),
    }));
    const rawRunId = api.getRunId?.();
    const runId = typeof rawRunId === "string" && rawRunId ? rawRunId : null;
    return {
      boardFlow,
      showTechHints,
      started: wbStarted,
      flow: wbFlow,
      step: wbStep,
      ideateTechId: wbIdeateTechId,
      ideasFilter: wbIdeasFilter,
      selectedUseCaseIds: selectedIds().slice(0, 24),
      convCollapsed: wbConvCollapsed,
      diamond: wbDiamond,
      selectedClueIds: wbSelectedClueIds.slice(0, 12),
      cluesTouched: wbCluesTouched,
      customClues: wbCustomClues.slice(0, 12),
      aiHmwOptions: wbAiHmwOptions.slice(0, 6),
      dismissedHmwKeys: wbDismissedHmwKeys.slice(0, 24),
      hmwBrief: wbHmwBrief,
      ...(wbHmwBriefRef ? { hmwBriefRef: wbHmwBriefRef } : {}),
      hmwLocked: wbHmwLocked,
      scarcityFocus: wbScarcityFocus,
      activeMethod: wbMethod,
      sitLens: wbSitLens,
      scamperLetters: [...wbScamperLetters],
      targetPathwayId: wbTargetPathwayId,
      ideas: compactIdeas,
      ...(runId ? { runId } : {}),
      savedAt: wbLastSavedAt || Date.now(),
    };
  }

  function exportWorkbenchState() {
    syncWorkbenchScope();
    return buildCompactWorkbenchState();
  }

  function persistLocalWorkbench(opts = {}) {
    if (!ownsEditor()) return;
    wbLastSavedAt = Date.now();
    const storage = browserStorage();
    const key = wbStorageKey();
    if (storage && key) {
      try {
        storage.setItem(key, JSON.stringify(buildCompactWorkbenchState()));
      } catch {
        /* storage optional */
      }
    }
    if (!opts?.silentCloud) {
      api.onWorkbenchChange?.();
    }
  }

  function clearLocalWorkbenchStorage() {
    const storage = browserStorage();
    if (!storage) return;
    const key = wbStorageKey();
    if (!key) return;
    try {
      storage.removeItem(key);
    } catch {
      /* storage optional */
    }
  }

  function resetWorkbenchMemory(clearStorage = false) {
    const outgoing = deliveryController;
    pendingArt.clear();
    applyingWishFirst = false;
    wbScarcityTyped = false;
    deliveryController = new AbortController();
    if (clearStorage || draftSession !== api.getDraftSession?.()) seatEditors.clear();
    draftSession = api.getDraftSession?.();
    wbScope = cacheScope();
    const wasBusy = wbLensBusy || createBusy;
    createBusy = false;
    boardFlow = "tech-first";
    showTechHints = false;
    workbenchOpen = false;
    wbStarted = false;
    wbFlow = "quick";
    wbStep = "picker";
    wbAddTechOpen = false;
    wbConvFamilyId = null;
    wbDiamond = "problem";
    wbIdeateTechId = null;
    wbIdeasFilter = "active";
    wbLastSavedAt = 0;
    wbConvCollapsed = false;
    wbSelectedClueIds = [];
    wbCluesTouched = false;
    wbCustomClues = [];
    wbDiscoveryInput = "";
    wbAiHmwOptions = [];
    wbDismissedHmwKeys = [];
    wbHmwBrief = "";
    wbHmwBriefRef = null;
    wbHmwLocked = false;
    wbMethod = "seed";
    wbScarcityFocus = "";
    wbSitLens = "subtraction";
    wbScamperLetters = ["S", "C", "R"];
    wbRemixSeed = null;
    wbDraftTitle = "";
    wbDraftText = "";
    wbDraftTechId = null;
    wbDraftAutoKey = null;
    wbDraftDismissedKey = null;
    wbDraftUserEdited = false;
    wbDrafts = [];
    wbStagedIds = [];
    wbTargetPathwayId = null;
    wbLastAdded = null;
    wbLensBusy = false;
    wbBusyKind = null;
    wbRailExpandedTechId = null;
    if (clearStorage) clearLocalWorkbenchStorage();
    outgoing.abort();
    if (wasBusy) api.setAiBusy?.(false);
  }

  function readLocalWorkbenchSnapshot() {
    const storage = browserStorage();
    if (!storage) return null;
    const key = wbStorageKey();
    if (!key) return null;
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const runId = api.getRunId?.();
      if (typeof runId === "string" && runId && parsed?.runId && parsed.runId !== runId) return null;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function applyWorkbenchSnapshot(parsed, currentBoard = null) {
    if (!parsed || typeof parsed !== "object") return false;
    if (parsed.boardFlow === "problem-first" || parsed.boardFlow === "tech-first") {
      boardFlow = parsed.boardFlow;
    }
    showTechHints = Boolean(parsed.showTechHints);
    const rawTechId =
      typeof parsed.ideateTechId === "string"
        ? parsed.ideateTechId
        : Array.isArray(parsed.techPair) && parsed.techPair[0]
          ? String(parsed.techPair[0])
          : Array.isArray(parsed.convPair) && parsed.convPair[0]
            ? String(parsed.convPair[0])
            : "";
    wbIdeateTechId = rawTechId && techById(rawTechId) ? rawTechId : null;
    if (["active", "all", "plain", "unbound"].includes(parsed.ideasFilter)) {
      wbIdeasFilter = parsed.ideasFilter;
    }
    wbConvCollapsed = Boolean(parsed.convCollapsed);
    if (["quick", "double-diamond", "sit", "scamper"].includes(parsed.flow)) {
      wbFlow = parsed.flow;
    }
    if (["picker", "discover", "define", "ideate", "deliver"].includes(parsed.step)) {
      wbStep = parsed.step;
    }
    wbStarted = Boolean(parsed.started || (wbStep && wbStep !== "picker"));
    if (parsed.diamond === "problem" || parsed.diamond === "solution") {
      wbDiamond = parsed.diamond;
    }
    if (Array.isArray(parsed.selectedUseCaseIds)) {
      const cleanUcs = parsed.selectedUseCaseIds.map(String).filter(Boolean).slice(0, 24);
      selectedUseCaseIds = currentBoard?.useCases
        ? cleanUcs.filter((id) => Boolean(currentBoard.useCases?.[id]))
        : cleanUcs;
    }
    if (Array.isArray(parsed.selectedClueIds)) {
      wbSelectedClueIds = parsed.selectedClueIds.map(String).slice(0, 12);
    }
    wbCluesTouched = Boolean(parsed.cluesTouched);
    if (Array.isArray(parsed.customClues)) {
      wbCustomClues = parsed.customClues
        .filter((c) => c && typeof c === "object" && c.id && c.title)
        .slice(0, 12).map(c => ({ ...c, kind: "insight" }));
    }
    if (Array.isArray(parsed.aiHmwOptions)) {
      wbAiHmwOptions = parsed.aiHmwOptions
        .filter((o) => o && typeof o === "object" && o.howText)
        .slice(0, 6);
    }
    if (Array.isArray(parsed.dismissedHmwKeys)) {
      wbDismissedHmwKeys = parsed.dismissedHmwKeys.map(String).filter(Boolean).slice(0, 24);
    }
    if (typeof parsed.hmwBrief === "string") {
      wbHmwBrief = parsed.hmwBrief.slice(0, 280);
      const ref = parsed.hmwBriefRef;
      wbHmwBriefRef = wbHmwBrief && parsed.hmwBrief === wbHmwBrief
        ? (typeof ref === "string" ? ref : ideaItemRef(ref)) : null;
    }
    wbHmwLocked = Boolean(parsed.hmwLocked);
    if (typeof parsed.scarcityFocus === "string") {
      wbScarcityFocus = parsed.scarcityFocus.slice(0, 140);
      wbScarcityTyped = Boolean(wbScarcityFocus); // legacy free text has no proof of selection
    }
    if (["seed", "sit", "scamper"].includes(parsed.activeMethod)) {
      wbMethod = parsed.activeMethod;
    } else {
      wbMethod = "seed";
    }
    if (SIT_LENSES.some((l) => l.id === parsed.sitLens)) {
      wbSitLens = parsed.sitLens;
    }
    if (Array.isArray(parsed.scamperLetters)) {
      const clean = parsed.scamperLetters
        .map((l) => String(l).toUpperCase())
        .filter((id) => SCAMPER_LENSES.some((l) => l.id === id))
        .slice(0, 3);
      if (clean.length) wbScamperLetters = clean;
    }
    if (typeof parsed.targetPathwayId === "string" && parsed.targetPathwayId) {
      wbTargetPathwayId = parsed.targetPathwayId;
    }
    const storedList = Array.isArray(parsed.ideas)
      ? parsed.ideas
      : Array.isArray(parsed.drafts)
        ? parsed.drafts
        : [];
    if (storedList.length) {
      wbDrafts = storedList
        .filter((d) => d && typeof d === "object" && d.id && d.title && d.howText)
        .slice(0, WORKBENCH_IDEA_CAP);
      if (wbDrafts.length) wbStarted = true;
    }
    if (Number.isFinite(Number(parsed.savedAt)) && Number(parsed.savedAt) > 0) {
      wbLastSavedAt = Math.trunc(Number(parsed.savedAt));
    }
    return true;
  }

  function restoreLocalWorkbench(currentBoard = null) {
    resetWorkbenchMemory(false);
    const editor = seatEditors.get(wbScope);
    const parsed = editor?.snapshot || readLocalWorkbenchSnapshot();
    if (parsed) applyWorkbenchSnapshot(parsed, currentBoard);
    if (editor) {
      seatEditors.delete(wbScope);
      wbDraftTitle = editor.title;
      wbDraftText = editor.text;
      wbDraftUserEdited = editor.edited;
      wbDraftTechId = editor.tech;
      wbDiscoveryInput = editor.discovery;
      wbScarcityTyped = editor.scarcityTyped;
    }
  }

  function countUnusedSparks() {
    let total = 0;
    for (const batch of sparkBatches.values()) {
      total += (batch?.ideas || []).length;
    }
    return total;
  }

  function formatUnusedParts({ techCount, useCaseCount, pathwayCount, sparkCount }) {
    const parts = [];
    if (techCount) parts.push(`${techCount} ${techCount === 1 ? "tech" : "techs"}`);
    if (useCaseCount) parts.push(`${useCaseCount} ${useCaseCount === 1 ? "use case" : "use cases"}`);
    if (pathwayCount) parts.push(`${pathwayCount} ${pathwayCount === 1 ? "pathway" : "pathways"}`);
    if (sparkCount) parts.push(`${sparkCount} ${sparkCount === 1 ? "idea" : "ideas"}`);
    return parts.join(", ");
  }

  function unusedSummaryFor(current, activeFocus) {
    const u = findUnusedItems(current, {
      focusedTechId: activeFocus,
      workbenchIdeas: wbDrafts,
    });
    const sparkCount = countUnusedSparks();
    const techCount = u.techIds.length;
    const useCaseCount = u.useCaseIds.length;
    const pathwayCount = u.pathwayIds.length;
    const count = techCount + useCaseCount + pathwayCount + sparkCount;
    const parts = formatUnusedParts({ techCount, useCaseCount, pathwayCount, sparkCount });
    return {
      ...u,
      techCount,
      useCaseCount,
      pathwayCount,
      sparkCount,
      count,
      parts,
      tooltip: parts ? `Remove unconnected items: ${parts}` : "Nothing unconnected to clear",
    };
  }

  function hasConcreteRemixTarget(current) {
    return (
      wbDrafts.length > 0 ||
      Object.keys(current?.pathways || {}).length > 0
    );
  }

  function resolveEffectiveRemixSeed(current, useCases, pathways, activeFocus) {
    const fallbackTechId = boardFlow === "problem-first" ? null : activeFocus;
    if (wbRemixSeed && wbRemixSeed.howText) {
      const k = wbRemixSeed.kind;
      if (k === "draft" && wbDrafts.some((d) => d.id === wbRemixSeed.id)) {
        return wbRemixSeed;
      }
      if (k === "pathway" && pathways.some((p) => p.id === wbRemixSeed.id)) {
        return wbRemixSeed;
      }
      if (k === "roadblock") {
        const pwAlive = !wbRemixSeed.pathwayId || pathways.some((p) => p.id === wbRemixSeed.pathwayId);
        if (pwAlive) return wbRemixSeed;
      }
      wbRemixSeed = null;
    }
    if (wbDrafts.length) {
      const top = wbDrafts[0];
      return {
        kind: "draft",
        id: top.id,
        title: top.title,
        howText: top.howText,
        techId: top.techId || (ingredientHasUncommittedTech(top) ? null : fallbackTechId),
        techStatus: ingredientTechStatus(top),
        world: top.world || "bits",
      };
    }
    const focusPw =
      pathways.find((p) => p.id === focusedPathwayId) || pathways[0] || null;
    if (focusPw) {
      const ing = focusPw.ingredients?.[0];
      return {
        kind: "pathway",
        id: focusPw.id,
        title: focusPw.title,
        howText: focusPw.howText || "",
        techId: ing?.techId || (ingredientHasUncommittedTech(ing) ? null : fallbackTechId),
        techStatus: ingredientTechStatus(ing),
        world: ing?.world || "bits",
      };
    }
    return null;
  }

  function buildSeedChoices(useCases, pathways) {
    const out = [];
    for (const d of wbDrafts) {
      out.push({ key: `draft:${d.id}`, kind: "draft", id: d.id, label: `Idea · ${d.title}` });
    }
    for (const pw of pathways) {
      out.push({ key: `pathway:${pw.id}`, kind: "pathway", id: pw.id, label: `Pathway · ${pw.title}` });
    }
    return out;
  }

  function syncWorkbenchDraftPrefill(opts = {}) {
    const force = Boolean(opts.force);
    if (!force && wbDraftUserEdited) return false;
    const current = board();
    if (!isPathwayBoard(current)) return false;

    if (wbMethod === "sit" || wbMethod === "scamper") {
      const pathwaysList = Object.values(current.pathways || {}).map((pw) => ({
        ...pw,
        title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + ") || "Pathway",
        howText: composePathwayHow(pw),
      }));
      const seed = resolveEffectiveRemixSeed(
        current,
        Object.values(current.useCases || {}),
        pathwaysList,
        focusedTechId
      );
      if (!seed || !seed.howText) {
        if (wbDraftAutoKey && wbDraftAutoKey.startsWith("seed:")) {
          wbDraftTitle = "";
          wbDraftText = "";
          wbDraftAutoKey = null;
        }
        return false;
      }
      const key = `seed:${seed.kind}:${seed.id}`;
      if (!force && (key === wbDraftAutoKey || key === wbDraftDismissedKey)) return false;
      const starter = buildStarterDraftFromSeed(seed);
      wbDraftTitle = starter.title;
      wbDraftText = starter.text;
      wbDraftAutoKey = key;
      wbDraftDismissedKey = null;
      wbDraftUserEdited = false;
      return true;
    }

    // Default: "seed" (Quick Invent / Double Diamond -> Develop)
    const activeTechId = resolveActiveIdeateTechId(current, focusedTechId);
    const selectedUcs = selectedUseCasesForTech(current, activeTechId);
    if (!selectedUcs.length) {
      if (wbDraftAutoKey && wbDraftAutoKey.startsWith("usecases:")) {
        wbDraftTitle = "";
        wbDraftText = "";
        wbDraftAutoKey = null;
      }
      return false;
    }
    const key = `usecases:${selectedUcs.map((u) => u.id).join(",")}`;
    if (!force && (key === wbDraftAutoKey || key === wbDraftDismissedKey)) return false;
    const starter = buildStarterDraftFromUseCases(selectedUcs);
    wbDraftTitle = starter.title;
    wbDraftText = starter.text;
    wbDraftAutoKey = key;
    wbDraftDismissedKey = null;
    wbDraftUserEdited = false;
    return true;
  }

  function ideaBucketOf(idea) {
    if (!idea || typeof idea !== "object") return "unbound";
    if (idea.techId) return String(idea.techId);
    if (idea.techStatus === "plain" || idea.world === "plain") return "plain";
    return "unbound";
  }

  function resolveActiveIdeateTechId(current, activeFocus = focusedTechId) {
    if (boardFlow === "problem-first") {
      return wbIdeateTechId && techById(wbIdeateTechId) ? wbIdeateTechId : null;
    }
    if (wbIdeateTechId && techById(wbIdeateTechId)) return wbIdeateTechId;
    const fallback = activeFocus || Object.keys(current?.techTracks || {})[0] || null;
    return fallback && techById(fallback) ? fallback : null;
  }

  function selectedUseCasesForTech(current, activeTechId) {
    const allSelected = selectedIds()
      .map((id) => current?.useCases?.[id])
      .filter(Boolean);
    if (activeTechId) {
      return allSelected.filter((uc) => uc.techId === activeTechId);
    }
    return allSelected.filter((uc) => !uc.techId);
  }

  function computeIdeaBreakdown(ideas, currentTracks = {}) {
    const countByTech = {};
    let plainCount = 0;
    let unboundCount = 0;
    for (const idea of ideas) {
      const bucket = ideaBucketOf(idea);
      if (bucket === "plain") plainCount += 1;
      else if (bucket === "unbound") unboundCount += 1;
      else countByTech[bucket] = (countByTech[bucket] || 0) + 1;
    }
    const orderedTechIds = [
      ...Object.keys(currentTracks || {}).filter((id) => countByTech[id] > 0),
      ...Object.keys(countByTech).filter((id) => !currentTracks?.[id]),
    ];
    const items = orderedTechIds.map((techId) => {
      const meta = techById(techId);
      return {
        key: techId,
        kind: "tech",
        techId,
        icon: meta?.icon || "",
        name: meta?.name || techId,
        count: countByTech[techId],
      };
    });
    if (plainCount > 0) {
      items.push({
        key: "plain",
        kind: "plain",
        techId: null,
        icon: "🛠️",
        name: "Non-emTech",
        count: plainCount,
      });
    }
    if (unboundCount > 0) {
      items.push({
        key: "unbound",
        kind: "unbound",
        techId: null,
        icon: "🧭",
        name: "Unassigned",
        count: unboundCount,
      });
    }
    return {
      total: ideas.length,
      countByTech,
      plainCount,
      unboundCount,
      items,
    };
  }

  function resolveEffectiveIdeasFilter(rawFilter, activeTechId, counts) {
    if (rawFilter === "all") return "all";
    if (rawFilter === "plain") return counts.plainCount > 0 ? "plain" : "active";
    if (rawFilter === "unbound") return counts.unboundCount > 0 ? "unbound" : "active";
    if (!activeTechId && counts.unboundCount === 0 && counts.total > 0) {
      return "all";
    }
    return "active";
  }

  function matchesIdeasFilter(idea, filterKey, activeTechId) {
    if (filterKey === "all") return true;
    const bucket = ideaBucketOf(idea);
    if (filterKey === "plain") return bucket === "plain";
    if (filterKey === "unbound") return bucket === "unbound";
    if (activeTechId) {
      return bucket === activeTechId || (!idea.techId && idea.proposedTechId === activeTechId);
    }
    return bucket === "unbound";
  }

  function complementaryPartnersForPathway(pw, currentTracks = {}) {
    if (!pw || (pw.convergences || []).length > 0) return [];
    const committedTechIds = [
      ...new Set((pw.ingredients || []).map((i) => i?.techId).filter(Boolean)),
    ];
    if (committedTechIds.length !== 1) return [];
    const baseId = committedTechIds[0];
    const baseTech = techById(baseId);
    if (!baseTech) return [];
    const pairIds = Array.isArray(baseTech.pairs) ? baseTech.pairs : [];
    const seen = new Set([baseId]);
    const scored = [];
    for (const pid of pairIds) {
      if (seen.has(pid)) continue;
      const meta = techById(pid);
      if (!meta) continue;
      seen.add(pid);
      scored.push({
        id: meta.id,
        name: meta.name,
        icon: meta.icon || "",
        world: meta.polarity || "bits",
        inPlay: Boolean(currentTracks?.[meta.id]),
        knownSynergy: true,
      });
    }
    scored.sort((a, b) => Number(b.inPlay) - Number(a.inPlay));
    if (scored.length < 3) {
      for (const tid of Object.keys(currentTracks || {})) {
        if (seen.has(tid)) continue;
        const meta = techById(tid);
        if (!meta) continue;
        seen.add(tid);
        scored.push({
          id: meta.id,
          name: meta.name,
          icon: meta.icon || "",
          world: meta.polarity || "bits",
          inPlay: true,
          knownSynergy: false,
        });
        if (scored.length >= 3) break;
      }
    }
    return scored.slice(0, 3);
  }

  function resolveDiscoveryContext(current, mission, crises) {
    const baseClues = extractDiscoveryClues(mission, crises, current?.rules || []);
    const allClues = [...wbCustomClues, ...baseClues];
    const validIds = new Set(allClues.map((c) => c.id));
    const effectiveSelectedIds = wbCluesTouched
      ? wbSelectedClueIds.filter((id) => validIds.has(id))
      : baseClues.slice(0, 2).map((c) => c.id);
    const selectedSet = new Set(effectiveSelectedIds);
    const cluesView = allClues.map((c) => ({
      ...c,
      selected: selectedSet.has(c.id),
      removable: wbCustomClues.some((u) => u.id === c.id),
    }));
    const selectedClues = cluesView.filter((c) => c.selected);
    const synth = synthesizeHmwCandidates(mission, crises, selectedClues);
    const dismissedSet = new Set(wbDismissedHmwKeys);
    const hmwCandidates = [];
    const seen = new Set();
    let hiddenSynthCount = 0;
    for (const item of [...wbAiHmwOptions, ...synth]) {
      const key = String(item?.howText || "").trim().toLowerCase();
      const idKey = item?.id ? `id:${item.id}` : "";
      if (!key || seen.has(key)) continue;
      if (dismissedSet.has(key) || (idKey && dismissedSet.has(idKey))) {
        if (!String(item?.id || "").startsWith("hmw-ai-")) hiddenSynthCount += 1;
        continue;
      }
      seen.add(key);
      hmwCandidates.push(item);
      if (hmwCandidates.length >= 6) break;
    }
    return {
      clues: cluesView,
      selectedClues,
      selectedIds: effectiveSelectedIds,
      hmwCandidates,
      dismissedHmwCount: hiddenSynthCount,
    };
  }

  function resolveTargetPathway(pathways) {
    if (!Array.isArray(pathways) || !pathways.length) {
      return { id: null, num: 0, title: "" };
    }
    const idx =
      pathways.findIndex((p) => p.id === wbTargetPathwayId) >= 0
        ? pathways.findIndex((p) => p.id === wbTargetPathwayId)
        : pathways.findIndex((p) => p.id === focusedPathwayId) >= 0
          ? pathways.findIndex((p) => p.id === focusedPathwayId)
          : pathways.length - 1;
    const chosen = pathways[idx];
    return {
      id: chosen.id,
      num: idx + 1,
      title: chosen.title || `Pathway #${idx + 1}`,
    };
  }

  function workbenchViewFor(current, activeFocus, mission, crises, useCases, pathways, y) {
    const place = api.getPlace?.() || mission?.place || "";
    const scarcityChips = extractScarcityPrompts(mission, crises);
    const discovery = resolveDiscoveryContext(current, mission, crises);
    const liveDraftIds = new Set(wbDrafts.map((d) => d.id));
    wbStagedIds = wbStagedIds.filter((id) => liveDraftIds.has(id));
    const stagedSet = new Set(wbStagedIds);
    const stagedDrafts = wbStagedIds
      .map((id) => wbDrafts.find((d) => d.id === id))
      .filter(Boolean);

    const canRemix = hasConcreteRemixTarget(current);
    if ((wbMethod === "sit" || wbMethod === "scamper") && !canRemix) {
      wbMethod = "seed";
      wbFlow = "quick";
      wbRemixSeed = null;
    }
    const effectiveSeed = resolveEffectiveRemixSeed(current, useCases, pathways, activeFocus);
    const isProblemFirst = boardFlow === "problem-first";
    const activeIdeateTechId = resolveActiveIdeateTechId(current, activeFocus);
    const ideateTechIds = activeIdeateTechId ? [activeIdeateTechId] : [];
    const activeIdeateTech = activeIdeateTechId ? techById(activeIdeateTechId) : null;
    const selectedUcs = selectedUseCasesForTech(current, activeIdeateTechId);
    const effectiveHmw = wbHmwBrief.trim();
    const fallbackScarcity = wbScarcityFocus || crises[0]?.name || "";
    const convergence = buildConvergenceCanvas(
      current?.techTracks || {},
      mission,
      ideateTechIds,
      {
        place,
        scarcity: fallbackScarcity,
        hmwBrief: effectiveHmw,
        year: y,
        hideSuggested: isProblemFirst && !showTechHints,
      }
    );
    const prompt = buildLensPrompt(wbMethod, {
      place,
      year: y,
      problemFirst: isProblemFirst,
      hmwBrief: effectiveHmw,
      scarcity: fallbackScarcity,
      useCaseTitles: selectedUcs.map((u) => u.title),
      techName: activeIdeateTech?.name || "",
      sitLens: wbSitLens,
      scamperLetters: wbScamperLetters,
      seedTitle: effectiveSeed?.title || "",
      seedText: effectiveSeed?.howText || "",
      challengerAngle: effectiveSeed?.challengerAngle || null,
      challengerQuestion: effectiveSeed?.challengerQuestion || "",
      decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
    });
    const budgetEnabled = api.budgetWillEnabled?.() !== false;
    const enforce = enforceWorlds();
    const preflight = evaluateStagedDrafts(stagedDrafts, current, y, {
      budgetWillEnabled: budgetEnabled,
      enforceWorlds: enforce,
    });

    const ideasView = wbDrafts.map((d) => {
      const check = evaluateStagedDrafts([d], current, y, {
        budgetWillEnabled: budgetEnabled,
        enforceWorlds: enforce,
      });
      const eff = effectiveIngredientTiming(d, current?.useCases, y);
      const promo = draftPromotionStatus(d, current, y);
      const earlyMilestoneLocked = selectedIngredientUseCaseIds(d, current?.useCases).some((id) =>
        isUseCaseEarly(current?.useCases?.[id], y)
      );
      const techMeta = d.techId ? techById(d.techId) : null;
      const ucTitles = (Array.isArray(d.useCaseIds) ? d.useCaseIds : [])
        .map((uid) => current?.useCases?.[uid]?.title)
        .filter(Boolean);
      return {
        ...d,
        techName: techMeta?.name || null,
        techIcon: techMeta?.icon || "",
        useCaseTitles: ucTitles,
        staged: stagedSet.has(d.id),
        mintCostLabel: check.cost.label,
        mintCost: check.cost,
        hasSynergy: (check.convergences || []).length > 0,
        earlyForecast: check.horizon.early ? check.horizon.year : null,
        earlyMilestoneLocked,
        arguments: Array.isArray(d.arguments) ? d.arguments : [],
        effTimingLevel: eff.timingLevel,
        effTimingPct: eff.timingPct,
        effTimingReason: eff.timingReason,
        effTimingPending: eff.pending,
        effTimingFailed: Boolean(eff.failed),
        effTimingError: eff.timingError || null,
        promoteBlocked: promo.blocked,
        promoteFailed: Boolean(promo.failed),
        promotePending: promo.pending,
        promoteBlockedReason: promo.reason,
        decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
      };
    });

    const breakdown = computeIdeaBreakdown(ideasView, current?.techTracks || {});
    const filterTechId =
      wbMethod === "sit" || wbMethod === "scamper"
        ? effectiveSeed?.techId || activeIdeateTechId
        : activeIdeateTechId;
    const effectiveIdeasFilter = resolveEffectiveIdeasFilter(wbIdeasFilter, filterTechId, breakdown);
    const visibleIdeas = ideasView.filter((d) =>
      matchesIdeasFilter(d, effectiveIdeasFilter, filterTechId)
    );
    const pathwayPartnersById = {};
    for (const pw of pathways) {
      const partners = complementaryPartnersForPathway(pw, current?.techTracks || {});
      if (partners.length) pathwayPartnersById[pw.id] = partners;
    }

    const targetPw = resolveTargetPathway(pathways);
    const liveLastAdded =
      wbLastAdded && pathways.some((p) => p.id === wbLastAdded.pathwayId)
        ? wbLastAdded
        : null;

    return {
      open: workbenchOpen,
      started: wbStarted,
      flow: wbFlow,
      step: wbStep,
      addTechOpen: wbAddTechOpen,
      convOpen: wbAddTechOpen,
      techPairOpen: wbAddTechOpen,
      convFamilyId: wbConvFamilyId,
      lastAdded: liveLastAdded,
      boardFlow,
      showTechHints,
      activeTechId: activeIdeateTechId,
      filterTechId,
      selectedTechIds: ideateTechIds,
      ideasFilter: effectiveIdeasFilter,
      ideaCounts: {
        total: breakdown.total,
        countByTech: breakdown.countByTech,
        plainCount: breakdown.plainCount,
        unboundCount: breakdown.unboundCount,
      },
      ideaBreakdown: breakdown.items,
      pathwayPartnersById,
      convergence,
      convCollapsed: wbConvCollapsed,
      diamond: wbDiamond === "problem" ? "problem" : "solution",
      stages: DOUBLE_DIAMOND_STAGES,
      discoveryClues: discovery.clues,
      selectedClueCount: discovery.selectedClues.length,
      discoveryInput: wbDiscoveryInput,
      hmwCandidates: discovery.hmwCandidates,
      dismissedHmwCount: discovery.dismissedHmwCount,
      hmwBrief: wbHmwBrief,
      hmwLocked: Boolean(wbHmwLocked && effectiveHmw),
      method: wbMethod,
      methods: WORKBENCH_METHODS,
      scarcityFocus: wbScarcityFocus,
      scarcityChips,
      sitLenses: SIT_LENSES,
      sitLens: wbSitLens,
      scamperLenses: SCAMPER_LENSES,
      scamperLetters: [...wbScamperLetters],
      canRemix,
      remixSeed: effectiveSeed,
      seedChoices: buildSeedChoices(useCases, pathways),
      prompt,
      draftTitle: wbDraftTitle,
      draftText: wbDraftText,
      ideas: ideasView,
      visibleIdeas,
      ideaCount: ideasView.length,
      visibleIdeaCount: visibleIdeas.length,
      drafts: ideasView,
      draftCount: ideasView.length,
      stagedDrafts,
      stagedCount: stagedDrafts.length,
      targetPathwayId: targetPw.id,
      targetPathwayNum: targetPw.num,
      targetPathwayTitle: targetPw.title,
      preflight,
      busy: wbLensBusy,
      busyKind: wbBusyKind,
      railExpandedTechId: wbRailExpandedTechId,
      challengerGuide: effectiveSeed?.challengerAngle
        ? CHALLENGER_LENS_MAP[effectiveSeed.challengerAngle] || null
        : null,
    };
  }

  function board() {
    return api.getBoard?.() || null;
  }

  function year() {
    return Number(api.getYear?.()) || 2026;
  }

  function usesAnnualScoring() {
    return !GAME.decisionsApiOnly && !api.isTutorial?.() && !api.isMultiplayer?.();
  }

  function futuristToolbar() {
    if (api.isTutorial?.() || api.isMultiplayer?.()) return null;
    return api.getFuturistToolbarState?.();
  }

  // A change in timing may also change the impact key. Compare only the same
  // player design, never a revised invention or a different Pathway.
  function priorEffect(snapshot, pathway, design, y, roles) {
    let prior = null;
    for (const impact of Object.values(snapshot.pathwayImpacts || {})) {
      if (impact?.pathwayId !== pathway.id || impact.design !== design || impact.earlyBlocked ||
          !(impact.assessedYear < y) || (prior && impact.assessedYear <= prior.year)) continue;
      const crisisDelta = {};
      for (const role of roles) {
        const value = impact.crisisDelta?.[role];
        if (Number.isFinite(value)) crisisDelta[role] = value;
      }
      if (Object.keys(crisisDelta).length) prior = { year: impact.assessedYear, crisisDelta };
    }
    return prior;
  }

  function rootEl() {
    const fromApi = api.$?.("#ontology-board");
    if (fromApi) return fromApi;
    if (typeof document === "undefined") return null;
    return document.querySelector("#ontology-board");
  }

  function techById(id) {
    return TECHS.find((t) => t.id === id) || null;
  }

  function trendsForTech(techId, bank = api.getPredictionsBank?.()) {
    const mission = api.getMission?.();
    const spotlight = new Set(mission?.spotlightTrends || []);
    return layerCapabilityTrends({
      catalog: api.getTrends?.(techId) || [],
      bankTrends: bank?.trends,
      questTrends: mission?.trends,
    })
      .filter((trend) => !techId || trend.techId === techId)
      .sort((a, b) => Number(spotlight.has(b.id)) - Number(spotlight.has(a.id)));
  }

  function backcastTrends(techId) {
    const bank = api.getPredictionsBank?.();
    return techId
      ? trendsForTech(techId, bank)
      : TECHS.flatMap((tech) => trendsForTech(tech.id, bank));
  }

  function trackFor(techId, bank = api.getPredictionsBank?.()) {
    const quest = api.getMission?.();
    const supplementalMilestones = quest?.trends?.length
      ? scenarioMilestones(quest, bank, year())
          .filter((item) => item.supplemental && item.techId === techId)
          .map((item) => item.milestone)
      : [];
    return resolveTechTrack(techId, {
      quest,
      supplementalMilestones,
      trends: trendsForTech(techId, bank),
      bankAttribution: bank?.attribution,
      collectorCards: collectionCards || [],
    });
  }

  function enforceWorlds() {
    if (typeof api.enforceWorlds === "function") return api.enforceWorlds() !== false;
    return GAME.enforceWorldDocking !== false;
  }

  function currentWiresView(current, y) {
    if (!current) return [];
    return Object.values(current.wires || {}).map((wire) => {
      const pathway = current.pathways?.[wire.pathwayId];
      const timing = pathway ? effectiveTiming(pathway, current.useCases, y) : null;
      const crisis = current.crises?.[wire.crisisId];
      const fp = pathway ? pathwayContentFingerprint(pathway, current) : "";
      const impact = current.pathwayImpacts?.[fp];
      const role = crisis?.role || "local";
      const previousDelta = impact?.previousImpact?.crisisDelta?.[role];
      const outOfDate = impact?.assessedYear != null && impact.assessedYear !== y;
      const timingUnavailable = Boolean(timing?.error || timing?.failed);
      const staleEffect = timingUnavailable && pathway
        ? priorEffect(current, pathway, pathwayDesignFingerprint(pathway, current), y, [role])
        : null;
      const awaitingTech = pathway?.ingredients?.some(ingredientHasUncommittedTech);
      const pending =
        !impact?.error &&
        !timingUnavailable && (outOfDate || isImpactRolePending(impact, role) || isScoringPathwayRole(wire.pathwayId, role)) &&
        !timing?.early && !awaitingTech;
      const summoning =
        !GAME.decisionsApiOnly && summoningState && summoningState.wireId === wire.id
          ? summoningState
          : null;
      return {
        ...wire,
        pending,
        timingUnavailable,
        error: timingUnavailable ? null : impact?.error || null,
        previousDelta: !timingUnavailable && !timing?.early && !awaitingTech && !impact?.error && !pending &&
          Number.isFinite(previousDelta) && previousDelta !== impact?.crisisDelta?.[role] ? previousDelta : null,
        staleDelta: timingUnavailable ? staleEffect?.crisisDelta?.[role]
          : impact?.error && outOfDate ? impact.crisisDelta?.[role] : null,
        summoning,
        state: timing?.early ? "early" : "solid",
        year: timing?.early ? Number(String(timing.timingReason).match(/~(\d+)/)?.[1]) : null,
        pathwayTitle:
          pathway?.ingredients?.map((i) => i.title).slice(0, 2).join(" · ") || "Pathway",
        lamp: timingUnavailable || timing?.early || impact?.error ? "red" : crisis?.lamp || "red",
        delta: timingUnavailable || timing?.early || awaitingTech || impact?.error ? 0 : impact?.crisisDelta?.[role] ?? crisis?.delta,
        reason: timingUnavailable ? timing.timingError || timing.timingReason : impact?.error
          ? impact.error
          : timing?.early
            ? timing.timingReason
            : awaitingTech
              ? "Commit the pathway’s required technology to score this connection."
              : impact?.crisisReasons?.[role] || crisis?.reason || "",
        challengers: GAME.decisionsApiOnly
          ? []
          : Object.values(current.challengers || {}).filter(
              (ch) => ch.wireId === wire.id
            ),
      };
    });
  }

  function milestoneHasMissingUseCases(current, milestone) {
    return (milestone?.useCases || []).some((uc) => uc.id && !current.useCases?.[uc.id]);
  }

  function milestoneHasLinkedUseCases(current, techId, milestoneId) {
    return Object.values(current.pathways || {}).some((pw) =>
      pw.ingredients.some((ing) => (ing.useCaseIds || []).some((id) => {
        const uc = current.useCases?.[id];
        return uc?.techId === techId && uc.milestoneId === milestoneId;
      }))
    );
  }

  function viewOf(current) {
    const y = year();
    const predictionsBank = api.getPredictionsBank?.();
    const mission = api.getMission?.() || {};
    const pressure = api.getPressure?.() || {};
    const winMax = mission.winMax || {};
    const suggested = new Set(mission.suggested || []);
    const why = mission.suggestedWhy || {};
    const onBoardSet = new Set(Object.keys(current?.techTracks || {}));

    const activeFocus = focusedTechId || Object.keys(current?.techTracks || {})[0] || null;
    const neededMilestoneIds = new Set();
    const neededByMilestone = new Map();
    const gapsByTech = new Map();
    const noteNeededMs = (msId, pwTitle) => {
      if (!msId) return;
      neededMilestoneIds.add(msId);
      if (!neededByMilestone.has(msId)) neededByMilestone.set(msId, []);
      const list = neededByMilestone.get(msId);
      if (pwTitle && !list.includes(pwTitle)) list.push(pwTitle);
    };
    for (const pw of Object.values(current?.pathways || {})) {
      const pwTitle =
        pw.ingredients.map((i) => i.title).slice(0, 2).join(" + ") || "Pathway";
      for (const ing of pw.ingredients || []) {
        const effTechId = ing.techId || ing.proposedTechId || null;
        if (ing.linkedMilestoneId) noteNeededMs(ing.linkedMilestoneId, pwTitle);
        for (const ucId of ing.useCaseIds || []) {
          const uc = current?.useCases?.[ucId];
          if (uc?.milestoneId) noteNeededMs(uc.milestoneId, pwTitle);
        }
        if (ing.beyondForecasts && effTechId) {
          if (!gapsByTech.has(effTechId)) gapsByTech.set(effTechId, []);
          gapsByTech.get(effTechId).push({
            pathwayId: pw.id,
            pathwayTitle: pwTitle,
            reason:
              ing.gapReason ||
              ing.timingReason ||
              "Capability demand exceeds known forecasts or honest limits.",
          });
        }
      }
    }

    const trackRows = Object.values(current?.techTracks || {})
      .sort((a, b) => (a.addedOrder || 0) - (b.addedOrder || 0))
      .map((row) => {
        const resolved = trackFor(row.techId, predictionsBank);
        const dealt = new Set(row.activeMilestoneIds || []);
        const allTrends = resolved?.trends?.length ? resolved.trends : trendsForTech(row.techId, predictionsBank);
        const pickedTrendId = selectedTrendByTech.get(row.techId);
        const activeTrend =
          allTrends.find((t) => t.id === pickedTrendId) || allTrends[0] || null;
        const allMilestones = (resolved?.milestones || []).map((m) => ({
          ...m,
          dealt: dealt.has(m.id),
          needed: neededMilestoneIds.has(m.id),
          neededBy: neededByMilestone.get(m.id) || [],
        }));
        const playableMilestones = selectPlayableMilestones(
          allMilestones,
          y,
          dealt,
          { activeCapabilityId: activeTrend?.id }
        );
        const chartVisible = chartOverride.has(row.techId)
          ? chartOverride.get(row.techId)
          : row.techId === activeFocus;
        const capabilityText =
          (resolved?.hasQuestOverride
            ? resolved?.capability
            : activeTrend?.capability) ||
          resolved?.capability ||
          "";
        const trendSummaryText =
          (resolved?.hasQuestOverride
            ? resolved?.trendSummary
            : activeTrend?.trendSummary || trendRateSummary(activeTrend)) ||
          resolved?.trendSummary ||
          "";
        return {
          techId: row.techId,
          name: resolved?.name || row.techId,
          icon: resolved?.icon || techById(row.techId)?.icon || "",
          world: resolved?.world || "bits",
          capability: capabilityText,
          trendSummary: trendSummaryText,
          chartOpen: Boolean(chartVisible),
          trends: allTrends,
          activeTrend,
          descExpanded: expandedDescTechs.has(row.techId),
          milestones: playableMilestones,
          capabilityGaps: gapsByTech.get(row.techId) || [],
        };
      });

    const useCases = Object.values(current?.useCases || {}).map((uc) => ({
      ...uc,
      techName: techById(uc.techId)?.name || uc.techId || "Custom",
    }));

    const pathways = Object.values(current?.pathways || {})
      .sort((a, b) => (a.createdOrder || 0) - (b.createdOrder || 0))
      .map((pw) => {
        const timing = effectiveTiming(pw, current.useCases, y);
        const plugCheck = pathwayPlugStatus(pw, current, y);
        const enrichedIngredients = (pw.ingredients || []).map((ing) => {
          const eff = effectiveIngredientTiming(ing, current.useCases, y);
          const earlyMilestoneLocked = selectedIngredientUseCaseIds(ing, current.useCases).some(
            (id) => isUseCaseEarly(current.useCases?.[id], y)
          );
          const base = {
            ...ing,
            effTimingLevel: eff.timingLevel,
            effTimingPct: eff.timingPct,
            effTimingReason: eff.timingReason,
            effTimingPending: eff.pending,
            effTimingFailed: Boolean(eff.failed),
            effTimingError: eff.timingError || null,
            effEarly: eff.early,
            effBeyondForecasts: eff.beyondForecasts,
            earlyMilestoneLocked,
            arguments: (ing.argumentIds || [])
              .map((id) => current.arguments?.[id])
              .filter(Boolean),
            decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
          };
          if (ing.techStatus === "proposed" && ing.proposedTechId) {
            const pt = techById(ing.proposedTechId);
            const costStr =
              pt && api.budgetWillEnabled?.() !== false
                ? formatHeavyTechCost(techCost(pt))
                : "";
            return {
              ...base,
              proposedTechName: pt?.name || ing.proposedTechId,
              proposedCostLabel: costStr ? `1 Move · ${costStr}` : "1 Move",
            };
          }
          return base;
        });
        return {
          id: pw.id,
          title:
            pw.ingredients.map((ing) => ing.title).slice(0, 2).join(" + ") +
              (pw.ingredients.length > 2 ? ` +${pw.ingredients.length - 2}` : "") ||
            "Pathway",
          ingredients: enrichedIngredients,
          convergences: pw.convergences || [],
          convergenceError: pw.convergenceError || null,
          howText:
            editingPathwayId === pw.id ? editHowBuffer : composePathwayHow(pw),
          hasCustomHow: Boolean(String(pw.customHow || "").trim()),
          timingLevel: timing.failed ? null : timing.early ? "red" : timing.timingLevel,
          timingPct: timing.timingPct,
          timingReason: timing.timingReason,
          timingError: timing.timingError || null,
          timingPending: timing.pending,
          timingFailed: Boolean(timing.failed),
          isWholePathwayTiming: Boolean(timing.isWholePathway),
          plugBlocked: plugCheck.blocked,
          plugPending: plugCheck.pending,
          plugBlockedReason: plugCheck.reason,
          decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
          scoring: isScoringPathway(pw.id),
          polishing: polishingPathwayIds.has(pw.id),
          bridge: needsBridgeWarning(pw, enforceWorlds()),
          rdBoost: pw.rdBoost,
          arguments: argumentsForPathway(current, pw),
          fuseTargets: Object.values(current.pathways)
            .filter((other) => other.id !== pw.id)
            .map((other) => ({
              id: other.id,
              title:
                other.ingredients.map((i) => i.title).slice(0, 2).join(" + ") ||
                other.id,
            })),
        };
      });

    const crises = Object.values(current?.crises || {}).map((c) => {
      const key = c.meterKey || c.name || c.role;
      return {
        ...c,
        level: pressure[key] != null ? pressure[key] : null,
        goal: winMax[key] != null ? winMax[key] : null,
      };
    });

    const wires = currentWiresView(current, y);
    const open = openChallengerId ? current?.challengers?.[openChallengerId] : null;
    const activeBatch = activeFocus ? sparkBatches.get(activeFocus) : null;
    const sparks = activeBatch?.ideas || [];
    const sparkSlots = sparks.length
      ? Array.isArray(activeBatch?.slots) && activeBatch.slots.length
        ? activeBatch.slots
        : sparks.map((idea) => ({ kind: "spark", ideaId: idea.id }))
      : [];
    const unused = unusedSummaryFor(current, activeFocus);
    const workbench = workbenchViewFor(
      current,
      activeFocus,
      mission,
      crises,
      useCases,
      pathways,
      y
    );

    const techModalTrack = (() => {
      if (!techModalOpen || techModalView !== "detail" || !techModalTechId) return null;
      const resolved = trackFor(techModalTechId, predictionsBank);
      if (!resolved) return null;
      const row = current?.techTracks?.[techModalTechId] || null;
      const dealt = new Set(row?.activeMilestoneIds || []);
      const boardUcIds = new Set(Object.keys(current?.useCases || {}));
      const linkedUcIds = new Set();
      for (const pw of Object.values(current?.pathways || {})) {
        for (const ing of pw.ingredients || []) {
          for (const ucId of ing.useCaseIds || []) linkedUcIds.add(ucId);
        }
      }
      const allTrends = resolved?.trends?.length
        ? resolved.trends
        : trendsForTech(techModalTechId, predictionsBank);
      const allMilestones = (resolved?.milestones || [])
        .map((m) => ({
          ...m,
          dealt: dealt.has(m.id),
          missingUseCases: dealt.has(m.id) && milestoneHasMissingUseCases(current, m),
          linkedUseCases: dealt.has(m.id) && milestoneHasLinkedUseCases(current, techModalTechId, m.id),
          needed: neededMilestoneIds.has(m.id),
          neededBy: neededByMilestone.get(m.id) || [],
        }))
        .sort(
          (a, b) =>
            Number(a.year) - Number(b.year) ||
            String(a.id).localeCompare(String(b.id))
        );
      const hasGeneral = allMilestones.some(
        (m) => !m.isHistoryAnchor && !m.capabilityId && (m.useCases || []).length > 0
      );
      const pickedTrendId = selectedTrendByTech.get(techModalTechId);
      const activeCapId =
        pickedTrendId === GENERAL_CAPABILITY_ID && hasGeneral
          ? GENERAL_CAPABILITY_ID
          : allTrends.some((t) => t.id === pickedTrendId)
            ? pickedTrendId
            : resolved.hasQuestOverride && hasGeneral
              ? GENERAL_CAPABILITY_ID
              : allTrends.length
                ? allTrends[0].id
                : GENERAL_CAPABILITY_ID;
      const activeTrend =
        activeCapId === GENERAL_CAPABILITY_ID
          ? null
          : allTrends.find((t) => t.id === activeCapId) || null;
      const modalUseCases = buildModalUseCases(
        allMilestones,
        activeCapId,
        y,
        boardUcIds,
        linkedUcIds
      );
      const capabilityText =
        (activeTrend?.capability ||
          (resolved?.hasQuestOverride ? resolved?.capability : "")) ||
        resolved?.capability ||
        "";
      const trendSummaryText =
        (activeTrend
          ? activeTrend.trendSummary || trendRateSummary(activeTrend)
          : resolved?.trendSummary) ||
        resolved?.trendSummary ||
        "";
      return {
        techId: techModalTechId,
        name: resolved?.name || techModalTechId,
        icon: resolved?.icon || techById(techModalTechId)?.icon || "",
        world: resolved?.world || "bits",
        capability: capabilityText,
        trendSummary: trendSummaryText,
        chartOpen: true,
        hasQuestOverride: resolved.hasQuestOverride,
        hasGeneral,
        activeCapId,
        trends: allTrends,
        activeTrend,
        descExpanded: true,
        milestones: allMilestones,
        modalUseCases,
        boardUseCaseIds: [...boardUcIds],
        capabilityGaps: gapsByTech.get(techModalTechId) || [],
      };
    })();

    return {
      year: y,
      boardFlow,
      showTechHints,
      isTutorial: Boolean(api.isTutorial?.()),
      isMultiplayer: Boolean(api.isMultiplayer?.()),
      movesLeft: api.getMovesLeft ? api.getMovesLeft() : null,
      focusedTechId: activeFocus,
      focusedPathwayId,
      trace: traceSelection,
      editingPathwayId,
      collapsedCards: [...collapsedCards],
      tracks: trackRows,
      useCases,
      pathways,
      crises,
      wires,
      rules: current?.rules || [],
      budgetWillEnabled: api.budgetWillEnabled?.() !== false,
      sparks,
      sparkSlots,
      unused,
      workbench,
      createBusy,
      summoning: summoningState,
      pickerOpen: Boolean(techModalOpen),
      techModal: {
        open: Boolean(techModalOpen),
        preview: techModalPreview,
        view: techModalView,
        browseMode: techModalBrowseMode || (api.isWishFirstActive?.() ? "heroes" : "families"),
        heroDomain: techModalHeroDomain,
        familyId: techModalFamilyId,
        techId: techModalTechId,
        tab: techModalTab,
        track: techModalTrack,
        expandedUseCaseId,
        predictionsBankId: predictionsBank?.id || "",
        predictionsBankTitle: predictionsBank?.title,
        predictionsBankAttribution: predictionsBank?.attribution?.name || "",
        predictions: (predictionsBank?.predictions || [])
          .filter((row) => row.techIds?.includes(techModalTechId)),
      },
      customUseOpen,
      writeOpen,
      draftHow,
      argumentModalOpen,
      argumentTargetKind,
      argumentTargetPathwayId,
      argumentTargetIngredientId,
      argumentTargetDraftId,
      argumentTargetLabel: (() => {
        if (argumentTargetKind === "draft") {
          const d = wbDrafts.find((x) => x.id === argumentTargetDraftId);
          return d?.title || "Idea";
        }
        if (argumentTargetKind === "ingredient") {
          const pw = current?.pathways?.[argumentTargetPathwayId];
          const ing = (pw?.ingredients || []).find((x) => x.id === argumentTargetIngredientId);
          return ing?.title || "Idea";
        }
        const pw = pathways.find((p) => p.id === argumentTargetPathwayId) || pathways[0];
        return pw?.title || "Pathway";
      })(),
      argumentClaim,
      argumentBusy,
      decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
      coInventorSupported: !GAME.decisionsApiOnly && Boolean(api.openCoInventor),
      futurist: futuristToolbar(),
      showSuperpowers: Boolean(api.isWishFirstActive?.()),
      wishFirstBanner: wishFirstBanner && !wishFirstBanner.dismissed ? { ...wishFirstBanner } : null,
      selectedUseCaseIds,
      enforceWorlds: enforceWorlds(),
      catalog: TECHS.map((tech) => {
        const costLabel = api.budgetWillEnabled?.()
          ? formatHeavyTechCost(techCost(tech))
          : "";
        return {
          id: tech.id,
          name: tech.name,
          icon: tech.icon || "",
          domain: tech.domain || "other",
          world: tech.polarity || "bits",
          onBoard: onBoardSet.has(tech.id),
          recommended: suggested.has(tech.id) || tech.id === mission.spotlight?.techId,
          why: why[tech.id] || tech.summary || "",
          genericSummary: tech.summary || "",
          costLabel,
        };
      }).sort((a, b) => Number(b.recommended) - Number(a.recommended)),
      openChallenger:
        !GAME.decisionsApiOnly && open
          ? { ...open, draft: roadblockDraft, drafting: draftingRoadblockId === open.id }
          : null,
    };
  }

  function scheduleWireSync() {
    if (typeof window === "undefined") return;
    if (wireRaf) cancelAnimationFrame(wireRaf);
    wireRaf = requestAnimationFrame(() => {
      wireRaf = 0;
      const root = rootEl();
      const current = board();
      if (!root || !isPathwayBoard(current)) return;
      syncOntologyWireGeometry(root, {
        wires: currentWiresView(current, year()),
        highlight: lastHighlight,
      });
    });
  }

  function syncWires() {
    const root = rootEl();
    const current = board();
    if (!root || !isPathwayBoard(current)) return;
    syncOntologyWireGeometry(root, {
      wires: currentWiresView(current, year()),
      highlight: lastHighlight,
    });
    scheduleWireSync();
  }

  function scrollLaneIntoView(laneKey) {
    const root = rootEl();
    const laneEl = root?.querySelector?.(`#ontology-lane-${laneKey}`);
    if (!laneEl) return;
    const scroller = root.querySelector?.("[data-lanes-scroll]");
    if (scroller && scroller.scrollWidth > scroller.clientWidth + 4) {
      const targetLeft = Math.max(0, laneEl.offsetLeft - 8);
      scroller.scrollTo?.({ left: targetLeft, behavior: "smooth" });
      return;
    }
    const lanes = root.querySelector?.(".ontology-lanes");
    if (lanes && lanes.scrollWidth > lanes.clientWidth + 4) {
      const targetLeft = Math.max(0, laneEl.offsetLeft - 8);
      lanes.scrollTo?.({ left: targetLeft, behavior: "smooth" });
    }
  }

  const modalSelector = '.ontology-modal-scrim > [role="dialog"][aria-modal="true"]';
  const dialogTabStops = 'a[href], button, input, select, textarea, summary, [tabindex]';

  function activeBoardDialog(root) {
    return [...root.querySelectorAll(modalSelector)].at(-1);
  }

  function controlLocator(scope, control) {
    if (!control || control === scope || !scope.contains(control)) return null;
    const tag = control.localName;
    const attributes = control.getAttributeNames()
      .filter((name) => name.startsWith("data-") || ["id", "name", "href", "aria-label"].includes(name))
      .map((name) => [name, control.getAttribute(name)]);
    const matches = (container) => [...container.querySelectorAll(tag)]
      .filter((candidate) => attributes.every(([name, value]) => candidate.getAttribute(name) === value));
    const index = matches(scope).indexOf(control);
    return (container) => matches(container)[index];
  }

  function syncDialogInert(dialog, root) {
    const background = new Set();
    const scope = root?.closest?.("#screen-workshop") || root;
    for (let el = dialog; el && el !== scope; el = el.parentElement) {
      for (const sibling of el.parentElement?.children || []) {
        if (sibling !== el) background.add(sibling);
      }
    }
    for (const el of inertDialogBackground) {
      if (background.has(el)) continue;
      el.inert = false;
      inertDialogBackground.delete(el);
    }
    for (const el of background) {
      if (el.inert) continue;
      el.inert = true;
      inertDialogBackground.add(el);
    }
  }

  function restoreDialogFocus(root, previousDialog, previousFocus, findFocusedControl) {
    const dialog = activeBoardDialog(root);
    if (!dialog && !previousDialog) return;
    syncDialogInert(dialog, root);
    if (!dialog) {
      const opener = boardDialogOpener?.(root);
      (opener?.getClientRects().length ? opener : root).focus({ preventScroll: true });
      boardDialogOpener = null;
      nestedDialogOpeners.clear();
      return;
    }
    if (!previousDialog) {
      boardDialogOpener = findFocusedControl || (() =>
        previousFocus?.isConnected && previousFocus !== root.ownerDocument.body ? previousFocus : root
      );
    } else if (dialog.id !== previousDialog.id && root.querySelector(`#${previousDialog.id}`)) {
      nestedDialogOpeners.set(dialog.id, findFocusedControl);
    }
    const sameDialogScreen = dialog.id === previousDialog?.id &&
      dialog.dataset?.dialogScreen === previousDialog?.dataset?.dialogScreen;
    const nestedOpener = previousDialog && dialog.id !== previousDialog.id
      ? nestedDialogOpeners.get(previousDialog.id)
      : null;
    if (nestedOpener) nestedDialogOpeners.delete(previousDialog.id);
    const control = sameDialogScreen ? findFocusedControl?.(dialog) : nestedOpener?.(dialog);
    const focusTarget = control?.getClientRects?.().length && !control.disabled ? control : dialog;
    focusTarget.focus?.({ preventScroll: true });
    if (focusTarget === control && typeof previousFocus?.selectionStart === "number") {
      control.setSelectionRange?.(previousFocus.selectionStart, previousFocus.selectionEnd, previousFocus.selectionDirection);
    }
  }

  let workshopToolHighlight = null;

  function paint() {
    syncWorkbenchScope();
    const root = rootEl();
    if (!root) return;
    wireDom();
    const current = board();
    const prevScrollTop = root.scrollTop || 0;
    const prevStageScrollLeft = root.querySelector?.("[data-lanes-scroll]")?.scrollLeft || 0;
    const prevLaneScrollLeft = root.querySelector?.(".ontology-lanes")?.scrollLeft || 0;
    const previousDialog = activeBoardDialog(root);
    const previousFocus = root.ownerDocument?.activeElement;
    const findFocusedControl = controlLocator(previousDialog || root, previousFocus);
    const scrollByScreen = new Map([...root.querySelectorAll(".ff-fullscreen-modal")].map((dialog) => [
      `${dialog.id}:${dialog.dataset.dialogScreen || ""}`,
      dialog.querySelector(".ff-fullscreen-body").scrollTop,
    ]));
    const paneScroll = new Map([...root.querySelectorAll(".ff-fullscreen-modal [data-scroll-key]")].map((pane) => [
      `${pane.closest(".ff-fullscreen-modal")?.id || ""}:${pane.getAttribute("data-scroll-key")}`,
      pane.scrollTop,
    ]));

    const view = isPathwayBoard(current) ? viewOf(current) : viewOf(null);
    lastHighlight = resolveChainHighlight(view);
    if (traceSelection && !lastHighlight) {
      traceSelection = null;
    }
    root.innerHTML = renderOntologyBoard(view);
    if (workshopToolHighlight && !paintToolHighlight(root)) workshopToolHighlight = null;

    restoreDialogFocus(root, previousDialog, previousFocus, findFocusedControl);
    for (const dialog of root.querySelectorAll(".ff-fullscreen-modal")) {
      const scrollTop = scrollByScreen.get(`${dialog.id}:${dialog.dataset.dialogScreen || ""}`);
      if (scrollTop) dialog.querySelector(".ff-fullscreen-body").scrollTop = scrollTop;
      for (const pane of dialog.querySelectorAll("[data-scroll-key]")) {
        const top = paneScroll.get(`${dialog.id}:${pane.getAttribute("data-scroll-key")}`);
        if (top) pane.scrollTop = top;
      }
    }
    if (pendingUseCaseScroll) {
      const ucId = pendingUseCaseScroll;
      pendingUseCaseScroll = null;
      const row = [...root.querySelectorAll("[data-uc-row]")]
        .find((el) => el.getAttribute("data-uc-row") === ucId);
      row?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
    if (prevScrollTop) root.scrollTop = prevScrollTop;
    const scrollerEl = root.querySelector?.("[data-lanes-scroll]");
    if (scrollerEl && prevStageScrollLeft) scrollerEl.scrollLeft = prevStageScrollLeft;
    const lanesEl = root.querySelector?.(".ontology-lanes");
    if (lanesEl && prevLaneScrollLeft) lanesEl.scrollLeft = prevLaneScrollLeft;
    if (lanesEl?.addEventListener) {
      lanesEl.addEventListener("scroll", scheduleWireSync, { passive: true });
    }
    const scrollStage = root.querySelector?.("[data-lanes-stage]");
    if (scrollStage && typeof ResizeObserver !== "undefined") {
      resizeObs?.disconnect?.();
      resizeObs = new ResizeObserver(() => scheduleWireSync());
      resizeObs.observe(scrollStage);
    }

    mountCharts(view);
    syncOntologyWireGeometry(root, { wires: view.wires, highlight: lastHighlight });
    scheduleWireSync();
    api.onWorkshopToolContextChange?.();
  }

  function mountCharts(view) {
    for (const chart of charts.values()) destroyTrendChart(chart);
    charts.clear();
    const root = rootEl();
    if (!root?.querySelectorAll) return;
    const y = year();
    for (const canvas of root.querySelectorAll("canvas[data-trend-tech]")) {
      const techId = canvas.getAttribute("data-trend-tech");
      const trackView = view.techModal.track;
      const trend = trackView?.activeTrend;
      if (!trend || trend.hasCurve === false || !trend.compounding || !trend.anchor) {
        continue;
      }
      const playableMilestones = (trackView?.milestones || []).filter(
        (m) => m.capabilityId === trend.id && !m.isHistoryAnchor
      );
      const neededMsList = playableMilestones.filter(
        (m) => m.needed && m.capabilityId === trend.id
      );
      let neededThreshold = null;
      if (neededMsList.length) {
        const sortedNeeded = [...neededMsList].sort((a, b) => Number(b.year) - Number(a.year));
        const targetMs = sortedNeeded[0];
        const msYear = Number(targetMs?.year);
        const directTrendMs = (trend.milestones || []).find(
          (tm) => Number(tm.year) === msYear && Number(tm.value) > 0
        );
        const yVal =
          (Number.isFinite(Number(targetMs?.value)) && Number(targetMs.value) > 0
            ? Number(targetMs.value)
            : null) ||
          (directTrendMs ? Number(directTrendMs.value) : null) ||
          (Number.isFinite(msYear) ? valueAtYear(trend, msYear) : null);
        if (Number.isFinite(yVal) && yVal > 0) {
          const isForecast = targetMs.status !== "reached";
          neededThreshold = {
            value: yVal,
            year: msYear,
            label: `🎯 Needed (${isForecast ? "~" : ""}${msYear})`,
          };
        }
      }
      const chart = mountTrendChart(canvas, trend, {
        yearNow: y,
        nowLabel: `NOW ${y}`,
        playableMilestones,
        ...(neededThreshold ? { neededThreshold } : {}),
        onClickMilestone: (milestoneId) => {
          inspectMilestoneUseCase(techId, milestoneId);
        },
      });
      if (chart) charts.set(techId, chart);
    }
  }

  function syncDerivedProse(projected) {
    if (!api.setDerivedProse) return;
    const list = Object.values(projected?.pathways || {});
    const titles = list
      .flatMap((p) => (p.ingredients || []).map((i) => i.title))
      .filter(Boolean);
    const hows = list.map((p) => composePathwayHow(p)).filter(Boolean);
    api.setDerivedProse({
      inventionName: titles.slice(0, 3).join(" + "),
      inventionHow: hows.join("\n\n"),
      inventionImpact: "",
    });
  }

  function missionWinMax() {
    const fromApi = api.getWinMax?.();
    if (fromApi && Object.keys(fromApi).length) return fromApi;
    return api.getMission?.()?.winMax || {};
  }

  let lastSyncedRdCount = null;

  function draftRdCount() {
    return wbDrafts.filter((d) => d && d.rdBoost).length;
  }

  function syncTotalRdCount(projectedBoard = board()) {
    const total = countRdPathways(projectedBoard) + draftRdCount();
    if (lastSyncedRdCount !== total) {
      lastSyncedRdCount = total;
      api.syncRdCount?.(total);
    }
  }

  function unsettledInventionTiming() {
    return {
      timingLevel: null,
      timingPct: null,
      timingReason: "",
      timingReasonCode: null,
      timingError: null,
      timingPending: true,
      needsTimingAssess: false,
    };
  }

  function draftPromotionStatus(idea, current, y) {
    if (!idea) return { ok: false, blocked: true, pending: false, reason: "Idea not found." };
    const eff = effectiveIngredientTiming(idea, current?.useCases, y);
    if (eff.pending) {
      return {
        ok: false,
        blocked: true,
        pending: true,
        reason: "Checking idea feasibility…",
      };
    }
    if (eff.error) {
      return {
        ok: false,
        blocked: true,
        pending: false,
        reason: eff.timingError || "Assessment unavailable — retry before adding to a Pathway.",
      };
    }
    if (eff.failed) {
      return {
        ok: false,
        blocked: true,
        pending: false,
        failed: true,
        reason: eff.timingReason || FEASIBILITY_FAIL_REASON,
      };
    }
    if (eff.timingLevel === "red") {
      return {
        ok: false,
        blocked: true,
        pending: false,
        reason:
          eff.timingReason ||
          "Red idea cannot enter a Pathway — discard & rewrite, Remix, Roll R&D, or Look Ahead.",
      };
    }
    return { ok: true, blocked: false, pending: false, reason: "" };
  }

  function pathwayPlugStatus(pathway, current, y) {
    if (!pathway) {
      return { ok: false, blocked: true, pending: false, reason: "Pathway not found." };
    }
    const timing = effectiveTiming(pathway, current?.useCases, y);
    if (timing.pending) {
      return {
        ok: false,
        blocked: true,
        pending: true,
        reason: "Checking whole-pathway feasibility before plugging into a Crisis…",
      };
    }
    if (timing.error) {
      return {
        ok: false,
        blocked: true,
        pending: false,
        reason: timing.timingError || "Whole-pathway assessment unavailable — retry first.",
      };
    }
    if (timing.failed) {
      return {
        ok: false,
        blocked: true,
        pending: false,
        reason: timing.timingReason || FEASIBILITY_FAIL_REASON,
      };
    }
    if (timing.timingLevel === "red" || timing.early || timing.beyondForecasts) {
      return {
        ok: false,
        blocked: true,
        pending: false,
        reason: GAME.decisionsApiOnly
          ? "Whole-pathway feasibility is red — edit the mechanism, adjust ideas, roll R&D on a weak idea, or file a fact-checked argument first."
          : "Whole-pathway feasibility is red — edit or weave the mechanism, adjust ideas, roll R&D on a weak idea, or file a fact-checked argument first.",
      };
    }
    return { ok: true, blocked: false, pending: false, reason: "" };
  }

  function fallbackWholePathwayTiming(pw, y) {
    const howText = composePathwayHow(pw);
    const bridge = needsBridgeWarning(pw, enforceWorlds());
    const techIds = new Set((pw?.ingredients || []).map((ing) => ing.techId).filter(Boolean));
    const techs = TECHS.filter((row) => techIds.has(row.id));
    const stretch = detectClaimStretch(howText, techs, y);
    let level =
      stretch?.level === "red" || stretch?.level === "yellow" ? stretch.level : "green";
    const hasRdLift = (pw?.ingredients || []).some((ing) => Number(ing?.rdBoost?.factor) > 1);
    if (bridge && level !== "red") level = "yellow";
    else if (hasRdLift && level === "yellow") level = "green";
    const pct = level === "green" ? 80 : level === "yellow" ? 56 : 24;
    const reason =
      level === "red"
        ? String(stretch?.reason || "").trim() ||
          "The combined mechanism is not realistic for this year."
        : bridge && level !== "green"
          ? "Bits and Atoms ideas are combined without a clear human or physical handoff step."
          : hasRdLift && level === "green" && stretch?.level === "yellow"
            ? "Extra R&D on a part lets the combined mechanism hold for this year."
            : String(stretch?.reason || "").trim() ||
              "The combined pathway is judged from its mechanism as a whole.";
    return { level, pct, reason };
  }

  function commit(next, opts = {}) {
    if (!isPathwayBoard(next)) return false;
    const follow = scoreFollowup.get(next);
    const refreshed = refreshCrisisLamps(next, missionWinMax());
    next = refreshed.board;
    next.questYear = year();
    const prev = board();
    const prevEcon = placedTechEconomy(prev);
    const prevRdCount = countRdPathways(prev) + draftRdCount();
    const projected = projectToTiles(next);
    projected.questYear = year();
    if (opts.bill) {
      const afford = affordProjectedBoard(prev, projected);
      if (afford && afford.ok === false) {
        api.flashUnaffordableTech?.(afford.techId, afford.error);
        paint();
        return false;
      }
    }
    api.setBoard?.(projected);
    if (opts.bill && api.reconcileStackFromBoard) {
      const econ = placedTechEconomy(projected);
      const rec = api.reconcileStackFromBoard(econ.all, prevEcon);
      if (rec && rec.ok === false) {
        api.setBoard?.(prev);
        api.flashUnaffordableTech?.(rec.techId, rec.error);
        paint();
        return false;
      }
    }
    const nextRdCount = countRdPathways(projected) + draftRdCount();
    selectedUseCaseIds = selectedUseCaseIds.filter((id) => projected.useCases[id]);
    if (nextRdCount !== prevRdCount || lastSyncedRdCount !== nextRdCount) {
      lastSyncedRdCount = nextRdCount;
      api.syncRdCount?.(nextRdCount);
    }
    const display = refreshed.displayPressure || {};
    if (Object.keys(display).length) api.setPressure?.(display);
    syncDerivedProse(projected);
    api.commitBoard?.(projected);
    for (const crisisDelta of follow?.ease || []) {
      if (crisisDelta && Object.keys(crisisDelta).length) {
        api.grantPathwayEase?.({ crisisDelta });
      }
    }
    if (!opts.silent) api.onBoardPainted?.();
    paint();
    return true;
  }

  function gateTech(current, techId, collectorCardId) {
    if (!techId || !api.canPlaceInvention) return { ok: true };
    const already = Object.values(current.pathways || {}).some((pw) =>
      pw.ingredients.some((ing) => ing.techId === techId)
    );
    if (already && !collectorCardId) return { ok: true };
    const free =
      collectorCardId &&
      !Object.values(current.pathways || {}).some((pw) =>
        pw.ingredients.some((ing) => ing.collectorCardId === collectorCardId)
      );
    return (
      api.canPlaceInvention({
        id: "pending",
        kind: "invention",
        techId,
        onBoard: false,
        origin: free ? "collector" : "pathway",
        collectorCardId: free ? collectorCardId : null,
      }) || { ok: true }
    );
  }

  /** Price every new tech in one mint together. Two that each fit alone can still fail as a pair. */
  function gateNewTechs(current, partials) {
    const tiles = [];
    const checked = new Set();
    for (const p of partials || []) {
      if (!p?.techId || checked.has(p.techId)) continue;
      checked.add(p.techId);
      const already = Object.values(current.pathways || {}).some((pw) =>
        (pw.ingredients || []).some((ing) => ing.techId === p.techId)
      );
      if (already && !p.collectorCardId) continue;
      const free =
        p.collectorCardId &&
        !Object.values(current.pathways || {}).some((pw) =>
          (pw.ingredients || []).some((ing) => ing.collectorCardId === p.collectorCardId)
        );
      tiles.push({
        id: "pending",
        kind: "invention",
        techId: p.techId,
        onBoard: false,
        origin: free ? "collector" : "pathway",
        collectorCardId: free ? p.collectorCardId : null,
      });
    }
    if (!tiles.length) return { ok: true };
    if (api.canPlaceInventions) return api.canPlaceInventions(tiles) || { ok: true };
    for (const tile of tiles) {
      const gate = api.canPlaceInvention?.(tile);
      if (gate && gate.ok === false) return { ...gate, techId: tile.techId };
    }
    return { ok: true };
  }

  /**
   * Summed new-tech cost and stack slots for the projected field.
   * Skipped when a paid tech leaves the board — that refund can fund the add,
   * and reconcile rolls the charge back if the remainder still fails.
   */
  function affordProjectedBoard(prevBoard, nextBoard) {
    if (!api.canPlaceInventions) return { ok: true };
    const prevEcon = placedTechEconomy(prevBoard);
    const nextEcon = placedTechEconomy(nextBoard);
    const prevPaid = new Set(prevEcon.paid);
    const nextPaid = new Set(nextEcon.paid);
    if (prevEcon.paid.some((id) => !nextPaid.has(id))) return { ok: true };
    const prevAll = new Set(prevEcon.all);
    const tiles = [];
    for (const id of nextEcon.all) {
      if (prevPaid.has(id)) continue;
      if (nextPaid.has(id)) {
        tiles.push({
          id: "pending",
          kind: "invention",
          techId: id,
          onBoard: false,
          origin: "pathway",
        });
        continue;
      }
      if (!prevAll.has(id) && nextEcon.collectorOnly.includes(id)) {
        tiles.push({
          id: "pending",
          kind: "invention",
          techId: id,
          onBoard: false,
          origin: "collector",
          collectorCardId: "batch",
        });
      }
    }
    if (!tiles.length) return { ok: true };
    return api.canPlaceInventions(tiles) || { ok: true };
  }

  function seedFromMission(mission) {
    resetWorkshopToolScope();
    sparkBatches.clear();
    expandedDescTechs.clear();
    selectedTrendByTech.clear();
    chartOverride.clear();
    scoringPathwayRoles.clear();
    polishingPathwayIds.clear();
    collapsedCards.clear();
    summoningState = null;
    draftingRoadblockId = null;
    traceSelection = null;
    lastHighlight = null;
    selectedUseCaseIds = [];
    editingPathwayId = null;
    wishFirstBanner = null;
    openChallengerId = null;
    argumentModalOpen = false;
    techModalOpen = false;
    techModalView = "catalog";
    techModalFamilyId = null;
    techModalTechId = null;
    techModalTab = "capabilities";
    expandedUseCaseId = null;
    customUseOpen = false;
    writeOpen = false;
    draftHow = "";
    resetWorkbenchMemory(true);

    let next = seedCrisisBoard(mission);
    next.activeConsiderationIds = [];
    next = setPinnedRules(next, api.getRules?.() || mission?.rules || []);
    const starterIds = api.isTutorial?.()
      ? ["drones"]
      : [
          mission?.spotlight?.techId,
          ...(Array.isArray(mission?.suggested) ? mission.suggested.slice(0, 1) : []),
        ].filter(Boolean);
    const uniqueStarter = [...new Set(starterIds)].slice(0, 1);
    for (const techId of uniqueStarter) {
      next = addTechTrack(next, techId);
      focusedTechId = techId;
    }
    next = seedScenarioMilestones(next, mission, api.getPredictionsBank?.(), year());
    if (api.isTutorial?.()) {
      const firstCrisis = Object.values(next.crises || {})[0];
      if (firstCrisis) {
        firstCrisis.name = "Clean Water";
        next.crises = { [firstCrisis.id]: firstCrisis };
        for (const [tid, t] of Object.entries(next.tiles || {})) {
          if (t?.kind === "crisis" && tid !== firstCrisis.id) delete next.tiles[tid];
          else if (tid === firstCrisis.id) t.name = "Clean Water";
        }
      }
      next.concernRoster = ["stakeholder"];
      next.concernTargetCount = 1;
    } else {
      next = ensureConcernRoster(next);
    }
    next.questYear = year();
    commit(next, { silent: true });
  }

  function restoreFromBoard(incomingBoard, opts = {}) {
    resetWorkshopToolScope();
    sparkBatches.clear();
    expandedDescTechs.clear();
    selectedTrendByTech.clear();
    chartOverride.clear();
    scoringPathwayRoles.clear();
    polishingPathwayIds.clear();
    collapsedCards.clear();
    summoningState = null;
    draftingRoadblockId = null;
    traceSelection = null;
    lastHighlight = null;
    selectedUseCaseIds = [];
    focusedPathwayId = null;
    editingPathwayId = null;
    wishFirstBanner = null;
    editHowBuffer = "";
    openChallengerId = null;
    roadblockDraft = "";
    argumentModalOpen = false;
    techModalOpen = false;
    techModalView = "catalog";
    techModalFamilyId = null;
    techModalTechId = null;
    techModalTab = "capabilities";
    expandedUseCaseId = null;
    customUseOpen = false;
    writeOpen = false;
    draftHow = "";
    const current = isPathwayBoard(incomingBoard) ? incomingBoard : board();
    resetWorkbenchMemory(false);
    const localSnap = readLocalWorkbenchSnapshot();
    const cloudWb = opts.workbench && typeof opts.workbench === "object" ? opts.workbench : null;
    if (cloudWb) {
      const localNewer =
        localSnap &&
        Number(localSnap?.savedAt || 0) > Number(cloudWb.savedAt || 0) &&
        ((localSnap.ideas?.length || 0) > 0 || (cloudWb.ideas?.length || 0) === 0);
      applyWorkbenchSnapshot(localNewer ? localSnap : cloudWb, current);
    } else if (localSnap) {
      applyWorkbenchSnapshot(localSnap, current);
    }
    const knownIds = new Set(wbDrafts.map((idea) => idea.id));
    const savedIdeas = (opts.savedIdeas || []).map((row) => {
      const id = `idea-restored-${row.id}`;
      const idea = ingredientToWorkbenchIdea({
        ...row,
        title: row.name,
        world: row.polarity === "curve" ? "plain" : row.polarity,
        timingPct: row.feasibilityPct,
      }, { id });
      if (idea && row.origin === "sparks") idea.author = "ai";
      return idea;
    }).filter((idea) => idea && !knownIds.has(idea.id));
    if (savedIdeas.length) {
      wbDrafts = [...wbDrafts, ...savedIdeas].slice(0, WORKBENCH_IDEA_CAP);
      wbStarted = true;
    }
    if (cloudWb || savedIdeas.length) {
      persistLocalWorkbench({ silentCloud: true });
    }

    const trackIds = Object.keys(current?.techTracks || {});
    for (const tid of trackIds) {
      trackFor(tid);
    }
    const wanted = opts.focusedTechId ? String(opts.focusedTechId) : null;
    if (wanted && current?.techTracks?.[wanted]) {
      focusedTechId = wanted;
    } else if (trackIds.length) {
      focusedTechId = trackIds[0];
    } else {
      focusedTechId = wanted || null;
    }
    paint();

    if ((api.fetchIdeaImage || api.sharedArt) && isPathwayBoard(current)) {
      const y = year();
      const place = api.getPlace?.() || "";
      for (const pw of Object.values(current.pathways || {})) {
        for (const ing of pw.ingredients || []) {
          if (!ing || ing.artUrl || !canPaintCard(ing)) continue;
          if (!ing.artId && !ing.imagePrompt && !ing.howText && !ing.title) continue;
          const artId =
            ing.artId ||
            ideaImageId({
              techId: ing.techId || "plain",
              ideaId: ing.id,
              place,
              year: y,
            });
          fetchArtForIngredient(pw.id, ing.id, {
            techId: ing.techId || "plain",
            ideaId: ing.id,
            artId,
            place,
            year: y,
            imagePrompt: ing.imagePrompt || ing.howText?.slice(0, 400) || ing.title,
            kind: ing.techId ? undefined : "plain",
          });
        }
      }
      if (!GAME.decisionsApiOnly && wbDrafts.length) {
        const draftsNeedingArt = wbDrafts.filter(
          (d) => d && !d.artUrl && (d.artId || d.imagePrompt || d.howText || d.title)
        );
        if (draftsNeedingArt.length) {
          void fetchArtForWorkbenchIdeas(draftsNeedingArt);
        }
      }
    }

    if (isPathwayBoard(current)) {
      const y = year();
      const needsAssess = [];
      for (const pw of Object.values(current.pathways || {})) {
        for (const ing of pw.ingredients || []) {
          if (!ing || !String(ing.howText || "").trim()) continue;
          const early = (ing.useCaseIds || []).some((id) =>
            isUseCaseEarly(current.useCases?.[id], y)
          );
          if (early) continue;
          const missingReason = !String(ing.timingReason || "").trim();
          if (ing.timingPending || missingReason) {
            needsAssess.push([pw.id, ing.id]);
          }
        }
      }
      if (needsAssess.length) {
        void (async () => {
          for (const [pwId, ingId] of needsAssess) {
            try {
              await assessIngredientFeasibility(pwId, ingId, { skipScore: true });
            } catch (e) {
              console.warn("[assess-feasibility]", e);
            }
          }
        })();
      }
    }
  }

  function openTechCatalog(familyId = null) {
    techModalPreview = false;
    techModalOpen = true;
    techModalView = "catalog";
    techModalHeroDomain = null;
    techModalFamilyId = familyId ? String(familyId) : null;
    paint();
    return true;
  }

  function openTechDetail(techId, tab = "capabilities", { preview = false } = {}) {
    const id = String(techId || "").trim();
    if (!id) return false;
    if (!preview) {
      focusedTechId = id;
    }
    chartOverride.clear();
    trackFor(id);
    if (techModalTechId !== id) expandedUseCaseId = null;
    techModalOpen = true;
    techModalPreview = preview;
    techModalView = "detail";
    techModalTechId = id;
    techModalTab =
      tab === "learn" || tab === "predictions" ? tab : "capabilities";
    recordActivity(`Opened ${techById(id)?.name || id} (${techModalTab})`);
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    if (!preview && !current.techTracks?.[id]) {
      logAction({
        title: `Added ${techById(id)?.name || id}`,
        detail: "On Lane 1.",
      });
      commit(addTechTrack(current, id), { bill: false });
      return true;
    }
    paint();
    return true;
  }

  function closeTechModal() {
    techModalOpen = false;
    techModalPreview = false;
    paint();
    return true;
  }

  function focusTech(id, opts = {}) {
    techModalPreview = false;
    const techId = String(id || "");
    if (!techId) return;
    focusedTechId = techId;
    if (boardFlow !== "problem-first") wbIdeateTechId = techId;
    expandCard("tech", techId);
    traceSelection = { type: "tech", id: techId };
    chartOverride.clear();
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    if (opts.openDetail === false) {
      techModalOpen = false;
    } else {
      techModalOpen = true;
      techModalView = "detail";
      techModalTechId = techId;
      techModalTab = "capabilities";
    }
    commit(addTechTrack(current, techId), { bill: false });
  }

  function quickAddTech(id) {
    const techId = String(id || "").trim();
    if (!techId || !techById(techId)) return false;
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    if (current.techTracks?.[techId]) {
      const usedByUc = Object.values(current.useCases || {}).some((uc) => uc.techId === techId);
      const usedByPw = Object.values(current.pathways || {}).some((pw) =>
        (pw.ingredients || []).some((ing) => ing.techId === techId || ing.proposedTechId === techId)
      );
      const usedByWb = wbDrafts.some(
        (d) => d.techId === techId || d.proposedTechId === techId
      );
      if (usedByUc || usedByPw || usedByWb) {
        api.flashToast?.(
          usedByWb && !usedByUc && !usedByPw
            ? "This technology is used by an unassigned idea in your Ideation Workbench."
            : "This technology is already used on your board."
        );
        return false;
      }
      if (wbIdeateTechId === techId) wbIdeateTechId = null;
      if (traceSelection?.type === "tech" && traceSelection.id === techId) {
        traceSelection = null;
      }
      const next = removeTechTrack(current, techId);
      if (focusedTechId === techId) {
        focusedTechId = Object.keys(next.techTracks || {})[0] || null;
      }
      persistLocalWorkbench();
      commit(next, { bill: false });
      return true;
    }
    focusedTechId = techId;
    if (boardFlow !== "problem-first") wbIdeateTechId = techId;
    if (wishFirstBanner && !wishFirstBanner.dismissed && techId !== wishFirstBanner.techId) {
      wishFirstBanner = { ...wishFirstBanner, dismissed: true };
    }
    traceSelection = { type: "tech", id: techId };
    recordActivity(`Added ${techById(techId)?.name || techId} to Lane 1`);
    persistLocalWorkbench();
    commit(addTechTrack(current, techId), { bill: false });
    return true;
  }

  function openWorkbenchForTech(id) {
    const techId = String(id || "").trim();
    if (!techId || !techById(techId)) return false;
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    const needsAdd = !current.techTracks?.[techId];
    focusedTechId = techId;
    wbIdeateTechId = techId;
    wbIdeasFilter = "active";
    traceSelection = { type: "tech", id: techId };
    techModalOpen = false;
    techModalPreview = false;
    expandCard("tech", techId);
    if (needsAdd) {
      commit(addTechTrack(current, techId), { bill: false });
    }
    if (!wbStarted && wbDrafts.length === 0) {
      return openWorkbenchPicker();
    }
    wbStarted = true;
    workbenchOpen = true;
    wbAddTechOpen = false;
    if (wbMethod === "sit" || wbMethod === "scamper") {
      wbMethod = "seed";
      wbFlow = wbFlow === "double-diamond" ? "double-diamond" : "quick";
    }
    wbStep = "ideate";
    wbDiamond = "solution";
    wbDraftDismissedKey = null;
    syncWorkbenchDraftPrefill();
    persistLocalWorkbench();
    paint();
    return true;
  }

  function useCaseIsLinked(current, useCaseId) {
    return Object.values(current?.pathways || {}).some((pw) =>
      pw.ingredients.some((ing) => (ing.useCaseIds || []).includes(useCaseId))
    );
  }

  function inspectMilestoneUseCase(techId, milestoneId) {
    if (!milestoneId) return false;
    const resolved = trackFor(techId);
    const ms = (resolved?.milestones || []).find((m) => m.id === milestoneId);
    const firstUcId = ms?.useCases?.[0]?.id || null;
    if (!firstUcId) return false;
    expandedUseCaseId = firstUcId;
    pendingUseCaseScroll = firstUcId;
    paint();
    return true;
  }

  function toggleModalUseCase(techId, milestoneId, useCaseId) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const ucId = String(useCaseId || "").trim();
    if (!ucId) return false;
    if (current.useCases?.[ucId]) {
      if (useCaseIsLinked(current, ucId)) {
        api.flashToast?.("This Use Case is used by a Pathway.");
        return false;
      }
      focusedTechId = techId;
      selectedUseCaseIds = selectedUseCaseIds.filter((x) => x !== ucId);
      if (traceSelection?.type === "usecase" && traceSelection.id === ucId) {
        traceSelection = null;
      }
      commit(removeUseCase(current, ucId), { bill: false });
      return true;
    }
    const resolved = trackFor(techId);
    const milestones = resolved?.milestones || [];
    const milestone =
      milestones.find((m) => m.id === milestoneId) ||
      milestones.find((m) => (m.useCases || []).some((u) => u.id === ucId));
    const useCase = (milestone?.useCases || []).find((u) => u.id === ucId);
    if (!milestone || !useCase) return false;
    focusedTechId = techId;
    traceSelection = { type: "usecase", id: ucId };
    recordActivity(`Picked ${techById(techId)?.name || techId} use case: ${useCase.title}`);
    logAction({
      title: "Picked a use case",
      detail: `${techById(techId)?.name || techId}: ${useCase.title}`,
    });
    commit(dealUseCaseOn(current, techId, milestone, useCase), { bill: false });
    return true;
  }

  function dealMilestone(techId, milestoneId) {
    const resolved = trackFor(techId);
    const milestone = (resolved?.milestones || []).find((m) => m.id === milestoneId);
    if (!milestone) return false;
    let current = board();
    if (!isPathwayBoard(current)) return false;
    const alreadyDealt = (current.techTracks?.[techId]?.activeMilestoneIds || []).includes(milestoneId);
    focusedTechId = techId;
    if (alreadyDealt && traceSelection?.type === "milestone" && traceSelection.id === milestoneId) {
      traceSelection = null;
      paint();
      return true;
    }
    traceSelection = { type: "milestone", id: milestoneId };
    recordActivity(`Picked ${techById(techId)?.name || techId} milestone: ${milestone.label}`);
    if (!alreadyDealt) {
      logAction({
        title: "Picked a milestone",
        detail: `${techById(techId)?.name || techId}: ${milestone.label}`,
      });
    }
    commit(dealMilestoneOn(current, techId, milestone), { bill: false });
    return true;
  }

  function toggleMilestone(techId, milestoneId) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const active = current.techTracks?.[techId]?.activeMilestoneIds || [];
    if (active.includes(milestoneId)) {
      const milestone = trackFor(techId)?.milestones?.find((m) => m.id === milestoneId);
      if (milestoneHasMissingUseCases(current, milestone)) {
        focusedTechId = techId;
        traceSelection = { type: "milestone", id: milestoneId };
        return commit(dealMilestoneOn(current, techId, milestone), { bill: false });
      }
      if (milestoneHasLinkedUseCases(current, techId, milestoneId)) {
        api.flashToast?.("This milestone supplies a Use Case to a Pathway.");
        return false;
      }
      focusedTechId = techId;
      if (traceSelection?.type === "milestone" && traceSelection.id === milestoneId) {
        traceSelection = null;
      }
      commit(undealMilestoneOn(current, techId, milestoneId), { bill: false });
      return true;
    }
    return dealMilestone(techId, milestoneId);
  }

  function setUseCaseSelected(id, selected) {
    const uc = board()?.useCases?.[id];
    if (!uc || selectedUseCaseIds.includes(id) === selected) return Boolean(uc);
    if (selected && uc.techId) {
      focusedTechId = uc.techId;
      wbIdeateTechId = uc.techId;
      wbIdeasFilter = "active";
    }
    selectedUseCaseIds = selected
      ? [...selectedUseCaseIds, id]
      : selectedUseCaseIds.filter((value) => value !== id);
    const traced = selected ? id : selectedUseCaseIds.at(-1);
    traceSelection = traced ? { type: "usecase", id: traced } : null;
    wbDraftDismissedKey = null;
    if (workbenchOpen && wbStep === "ideate" && wbMethod === "seed") {
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    return true;
  }

  function selectedIds() {
    return selectedUseCaseIds.filter((id) => board()?.useCases?.[id]);
  }

  function canPaintCard(card) {
    if (card?.sharedArt && !card.itemRef) return false;
    return Boolean(card?.itemRef
      ? api.sharedArt && !GAME.decisionsApiOnly && api.canEditBoard?.() !== false
      : api.fetchIdeaImage);
  }

  // A card can be placed while its picture is still loading. Join that one
  // image, never a different seat's request or a raw prompt on lookup failure.
  const pendingArt = new Map();
  function cardArt(card, opts, signal) {
    if (!currentDelivery(signal) || !canPaintCard(card)) return null;
    if (!card.itemRef) return api.fetchIdeaImage(opts);
    const ref = ideaItemRef(card.itemRef);
    if (!ref) return null;
    const key = JSON.stringify(ref);
    if (pendingArt.has(key)) return pendingArt.get(key);
    const task = Promise.resolve(api.sharedArt(ref, signal)).finally(() => {
      if (pendingArt.get(key) === task) pendingArt.delete(key);
    });
    pendingArt.set(key, task);
    return task;
  }

  async function fetchArtForIngredient(pathwayId, ingredientId, opts, signal = deliveryController.signal) {
    const find = () => board()?.pathways?.[pathwayId]?.ingredients?.find(i => i.id === ingredientId);
    const original = find();
    if (!original || !canPaintCard(original) || !currentDelivery(signal)) return;
    let url = null;
    try {
      url = await cardArt(original, opts, signal);
    } catch { /* leave this picture available for retry */ }
    const live = find();
    if (!currentDelivery(signal) || !live || original.howText !== live.howText ||
        original.itemRef?.setRef !== live.itemRef?.setRef || original.itemRef?.index !== live.itemRef?.index) return;
    commit(setIngredientArt(board(), pathwayId, ingredientId, url || null, false, opts?.artId), {
      bill: false, silent: true,
    });
  }

  async function assessIngredientFeasibility(pathwayId, ingredientId, opts = {}) {
    const current = board();
    const pw = current?.pathways?.[pathwayId];
    const ing = pw?.ingredients?.find((row) => row.id === ingredientId);
    if (!ing) return;
    const assessedHow = String(ing.howText || "");
    const y = year();
    const run = workshopToolRun;
    const selectedUcs = selectedIngredientUseCaseIds(ing, current.useCases);
    const earlyUc = selectedUcs.some((id) =>
      isUseCaseEarly(current.useCases?.[id], y)
    );
    if (earlyUc) {
      const earlyReason = "Relies on a forecast milestone still ahead of this quest year.";
      const committed = commit(
        setIngredientTiming(current, pathwayId, ingredientId, {
          timingLevel: "red",
          timingPct: 20,
          timingReason: earlyReason,
          timingPending: false,
          timingFailed: false,
          needsTimingAssess: true,
        }),
        { bill: false }
      );
      if (committed && timingIsNew(ing.timingLevel, ing.timingReason, "red", earlyReason)) {
        logIdeaTiming(ing, "red", earlyReason, pw);
      }
      return;
    }

    const priorSettled = settledTimingSnapshot(ing);
    let result = null;
    let aiBackcast = null;
    let timingError = null;
    let timingReasonCode = null;
    const status = ingredientTechStatus(ing);
    const isPlainHuman = !ing.techId && status === "plain";
    const wantBackcast =
      !opts.keepBackcastLink && !isPlainHuman &&
      (ingredientHasUncommittedTech(ing) ||
        (!selectedUcs.length &&
          (boardFlow === "problem-first" || ing.backcastUseCaseId !== undefined || ing.linkedMilestoneId)));
    const assessmentTechId = ing.techId || (opts.keepBackcastLink ? ing.proposedTechId : null);
    const backcastContext = wantBackcast || opts.keepBackcastLink ? {
      howText: assessedHow,
      title: ing.title,
      techId: assessmentTechId,
      milestoneId: opts.keepBackcastLink ? ing.linkedMilestoneId : null,
      world: ing.world,
      quest: api.getMission?.() || null,
      bankAttribution: api.getPredictionsBank?.()?.attribution,
      trends: backcastTrends(assessmentTechId),
      collectorCards: collectionCards || [],
      year: y,
    } : null;
    const backcastCandidates = backcastContext
      ? buildBackcastCandidates(backcastContext)
      : null;
    const fallbackTechId = assessmentTechId || backcastCandidates?.tracks[0]?.techId || null;

    if (api.coInvent) {
      const cases = acceptedArgumentsAffectingIngredient(current, pw, ing);
      try {
        const data = await api.coInvent(
          isPlainHuman ? "assess-plain" : "assess-feasibility",
          isPlainHuman ? "[Filter nonsense]" : "[Assess tile timing]",
          isPlainHuman
            ? {
                inventionHow: assessedHow,
                year: y,
                place: api.getPlace?.() || "",
                ...(cases.length ? { acceptedArguments: cases } : {}),
              }
            : {
                inventionHow: assessedHow,
                selectedTechIds: assessmentTechId ? [assessmentTechId] : [],
                year: y,
                place: api.getPlace?.() || "",
                grounding: api.getGrounding?.() || null,
                ...(backcastCandidates ? { backcastCandidates } : {}),
                ...(cases.length ? { acceptedArguments: cases } : {}),
              }
        );
        if ((GAME.decisionsApiOnly || opts.annual) && (!data || data.error || data.source === "error")) {
          timingError = String(data?.message || data?.error || "Assessment unavailable — retry").slice(0, 220);
        } else {
          aiBackcast = data?.backcast || null;
          timingReasonCode = data?.timing?.reasonCode || null;
          result = parseFeasibilityResult(
            data,
            assessedHow,
            assessmentTechId || aiBackcast?.techId || fallbackTechId,
            y, opts.annual
          );
        }
      } catch (e) {
        if (GAME.decisionsApiOnly || e?.name === "TimeoutError" || opts.annual) {
          timingError = String(e?.message || "Assessment unavailable — retry").slice(0, 220);
        } else {
          result = failedFeasibilityResult(null);
        }
      }
    } else if (GAME.decisionsApiOnly) {
      timingError = "Assessment unavailable — retry";
    } else {
      result = parseFeasibilityResult(null, assessedHow, fallbackTechId, y);
    }
    if (opts.annual && result?.failed) timingError = "Assessment unavailable — retry";

    const latest = board();
    if (!isPathwayBoard(latest) || run !== workshopToolRun || year() !== y) return;
    const livePathwayId = latest.pathways?.[pathwayId]?.ingredients?.some((r) => r.id === ingredientId)
      ? pathwayId
      : Object.keys(latest.pathways || {}).find((pid) =>
          (latest.pathways[pid]?.ingredients || []).some((r) => r.id === ingredientId)
        );
    if (!livePathwayId) return;
    const liveIng = latest.pathways[livePathwayId].ingredients.find((r) => r.id === ingredientId);
    if (!liveIng || String(liveIng.howText || "") !== assessedHow || liveIng.techId !== ing.techId) return;
    if (timingError) {
      const failed = setIngredientTiming(latest, livePathwayId, ingredientId, {
        timingLevel: null,
        timingReason: "",
        timingReasonCode: null,
        timingError,
        timingPending: false,
        timingFailed: false,
        needsTimingAssess: true,
      });
      appendCaptainLog({
        kind: "assessment",
        title: "Timing assessment unavailable",
        detail: timingError,
        ideas: [{ text: liveIng.title || assessedHow, tech: liveIng.techId || "" }],
        tone: "red",
      });
      commit(failed, { bill: false });
      return;
    }
    if (result?.failed) {
      const failReason = result.timingReason || FEASIBILITY_FAIL_REASON;
      const patch = priorSettled
        ? { ...priorSettled, timingPending: false, timingFailed: false, timingError: null, needsTimingAssess: false }
        : {
            timingLevel: null,
            timingPct: null,
            timingReason: failReason,
            timingPending: false,
            timingFailed: true,
            timingError: null,
            needsTimingAssess: true,
          };
      commit(setIngredientTiming(latest, livePathwayId, ingredientId, patch), { bill: false });
      api.flashToast?.(failReason);
      return;
    }
    const prevLevel = liveIng.timingLevel;
    let updated = setIngredientTiming(latest, livePathwayId, ingredientId, {
      ...result,
      timingReasonCode,
      timingError: null,
      timingPending: false,
      timingFailed: false,
      needsTimingAssess: false,
    });
    appendCaptainLog({
      kind: "assessment",
      ...formatTimingLog(result.timingLevel, result.timingReason),
      ideas: [{ text: liveIng.title || assessedHow, tech: liveIng.techId || "" }],
    });
    if (wantBackcast) {
      const matched = matchIdeaToOntology({
        ...backcastContext,
        timingLevel: result.timingLevel,
        timingReason: result.timingReason,
        aiBackcast,
      });
      const linked = applyBackcastLink(updated, {
        pathwayId: livePathwayId,
        ingredientId,
        techId: matched.techId,
        milestone: matched.milestone,
        useCase: matched.useCase,
        beyondForecasts: matched.beyondForecasts,
        gapReason: matched.gapReason,
        year: y,
      });
      updated = linked.board;
      if (matched.techId && !focusedTechId) focusedTechId = matched.techId;
    }
    const isWired = Object.values(updated.wires || {}).some((w) => w.pathwayId === livePathwayId);
    if (!commit(updated, { bill: false })) return;
    const livePwNow = board()?.pathways?.[livePathwayId];
    if (timingIsNew(prevLevel, liveIng.timingReason, result.timingLevel, result.timingReason)) {
      const settledIng =
        livePwNow?.ingredients?.find((row) => row.id === ingredientId) || liveIng;
      logIdeaTiming(settledIng, result.timingLevel, result.timingReason, livePwNow);
    }
    if (
      !opts.skipPathwayAssess &&
      livePwNow &&
      needsWholePathwayAssessment(livePwNow) &&
      !(livePwNow.ingredients || []).some((r) => r.timingPending || r.timingError)
    ) {
      await assessPathwayFeasibility(livePathwayId, { skipScore: opts.skipScore });
      return;
    }
    if (
      isWired &&
      !opts.skipScore &&
      !(prevLevel === result.timingLevel && isScoringPathway(livePathwayId))
    ) {
      commit(await scoreWired(board()), { bill: false });
    }
  }

  async function assessWorkbenchDraft(draftId, opts = {}) {
    const signal = deliveryController.signal;
    const current = board();
    const draft = wbDrafts.find((d) => d.id === draftId);
    if (!draft) return null;
    const assessedHow = String(draft.howText || "");
    const y = year();
    const run = workshopToolRun;
    const selectedUcs = selectedIngredientUseCaseIds(draft, current?.useCases);
    const earlyUc = selectedUcs.some((id) => isUseCaseEarly(current?.useCases?.[id], y));
    if (earlyUc) {
      draft.timingLevel = "red";
      draft.timingPct = 20;
      draft.timingReason = "Relies on a forecast milestone still ahead of this quest year.";
      draft.timingReasonCode = null;
      draft.timingError = null;
      draft.timingPending = false;
      draft.timingFailed = false;
      draft.needsTimingAssess = true;
      persistLocalWorkbench();
      paint();
      return draft;
    }

    const status = ingredientTechStatus(draft);
    const isPlainHuman = !draft.techId && status === "plain";
    const wantBackcast =
      !opts.skipBackcast &&
      !opts.keepBackcastLink &&
      !isPlainHuman &&
      (ingredientHasUncommittedTech(draft) ||
        (!selectedUcs.length &&
          (boardFlow === "problem-first" ||
            draft.backcastUseCaseId !== undefined ||
            draft.linkedMilestoneId)));
    const assessmentTechId = draft.techId || (opts.keepBackcastLink ? draft.proposedTechId : null);
    const backcastContext =
      wantBackcast || opts.keepBackcastLink
        ? {
            howText: assessedHow,
            title: draft.title,
            techId: assessmentTechId,
            milestoneId: opts.keepBackcastLink ? draft.linkedMilestoneId : null,
            world: draft.world,
            quest: api.getMission?.() || null,
            bankAttribution: api.getPredictionsBank?.()?.attribution,
            trends: backcastTrends(assessmentTechId),
            collectorCards: collectionCards || [],
            year: y,
          }
        : null;
    const backcastCandidates = backcastContext ? buildBackcastCandidates(backcastContext) : null;
    const fallbackTechId = assessmentTechId || backcastCandidates?.tracks[0]?.techId || null;

    if (!api.coInvent) {
      if (GAME.decisionsApiOnly) {
        draft.timingLevel = null;
        draft.timingPct = 0;
        draft.timingReason = "";
        draft.timingReasonCode = null;
        draft.timingError = "Assessment unavailable — retry";
        draft.timingPending = false;
        draft.needsTimingAssess = true;
        appendCaptainLog({
          kind: "assessment",
          title: "Idea assessment unavailable",
          detail: draft.timingError,
          ideas: [{ text: draft.title || assessedHow, tech: draft.techId || "" }],
          tone: "red",
        });
        persistLocalWorkbench();
        paint();
        return draft;
      }
      const result = parseFeasibilityResult(null, assessedHow, fallbackTechId, y);
      draft.timingLevel = result.timingLevel;
      draft.timingPct = result.timingPct;
      draft.timingReason = result.timingReason;
      draft.timingError = null;
      draft.timingPending = false;
      draft.timingFailed = false;
      draft.needsTimingAssess = false;
      if (wantBackcast) {
        const matched = matchIdeaToOntology({
          ...backcastContext,
          timingLevel: result.timingLevel,
          timingReason: result.timingReason,
          aiBackcast: null,
        });
        draft.backcastMatch = matched;
        if (!draft.techId && matched.techId) {
          draft.proposedTechId = matched.techId;
          draft.techStatus = "proposed";
        }
        if (matched.milestone) {
          draft.linkedMilestoneId = matched.milestone.id || null;
          draft.linkedMilestoneYear = matched.milestone.year ?? null;
          draft.linkedMilestoneStatus = matched.milestone.status || null;
          draft.linkedMilestoneLabel = matched.milestone.label || "";
        }
        draft.beyondForecasts = Boolean(matched.beyondForecasts);
        draft.gapReason = matched.gapReason || "";
      }
      persistLocalWorkbench();
      paint();
      return draft;
    }

    const priorSettled = settledTimingSnapshot(draft);
    const priorTiming =
      opts.priorTiming ||
      (draft.timingLevel && !draft.timingPending && !draft.timingError
        ? { level: draft.timingLevel, year: draft.assessedYear || y }
        : null);
    draft.timingPending = true;
    draft.timingError = null;
    persistLocalWorkbench();
    paint();

    let result = null;
    let aiBackcast = null;
    let timingError = null;
    let timingReasonCode = null;
    const draftCases = (Array.isArray(draft.arguments) ? draft.arguments : [])
      .filter((a) => a && a.verdict === "accept" && a.claim)
      .map((a) => a.claim);
    // Only an untouched, newly delivered card (or retry of its first check).
    // Never share backcasts, arguments, later judgments or a player's wording.
    const source = opts.initialCard && draft.itemRef && api.sharedAssessment &&
      !isPlainHuman && !backcastCandidates && !opts.annual && !priorTiming && !priorSettled &&
      !draft.assessedYear && !draft.arguments?.length && !draft.rdBoost && !draft.secondaryTechId &&
      !current?.activeConsiderationIds?.length && !GAME.decisionsApiOnly && !api.isTutorial?.()
      ? draft.itemRef : null;
    const stillOriginal = () => currentDelivery(signal) && run === workshopToolRun && year() === y &&
      wbDrafts.includes(draft) && draft.itemRef === source && draft.howText === assessedHow &&
      draft.techId === assessmentTechId && !draft.arguments?.length && !draft.rdBoost &&
      !board()?.activeConsiderationIds?.length;
    try {
      let data = null;
      if (source) {
        data = await api.sharedAssessment(ideaItemRef(source), signal);
        if (!stillOriginal()) return null;
        // Only an explicit pre-purchase bypass permits a private call.
        if (data !== null && !data?.timing?.level) throw new Error("Assessment unavailable — retry");
      }
      if (data === null) data = await api.coInvent(
        isPlainHuman ? "assess-plain" : "assess-feasibility",
        isPlainHuman ? "[Filter nonsense]" : "[Assess idea feasibility]",
        isPlainHuman
          ? {
              inventionHow: assessedHow,
              year: y,
              place: api.getPlace?.() || "",
              ...(draftCases.length ? { acceptedArguments: draftCases } : {}),
            }
          : {
              inventionHow: assessedHow,
              selectedTechIds: assessmentTechId ? [assessmentTechId] : [],
              year: y,
              place: api.getPlace?.() || "",
              grounding: api.getGrounding?.() || null,
              ...(priorTiming ? { priorTiming } : {}),
              ...(backcastCandidates ? { backcastCandidates } : {}),
              ...(draftCases.length ? { acceptedArguments: draftCases } : {}),
            }
      );
      if ((GAME.decisionsApiOnly || opts.annual) && (!data || data.error || data.source === "error")) {
        timingError = String(data?.message || data?.error || "Assessment unavailable — retry").slice(0, 220);
      } else {
        aiBackcast = data?.backcast || null;
        timingReasonCode = data?.timing?.reasonCode || null;
        result = parseFeasibilityResult(
          data,
          assessedHow,
          assessmentTechId || aiBackcast?.techId || fallbackTechId,
          y, opts.annual
        );
      }
    } catch (e) {
      if (source || GAME.decisionsApiOnly || e?.name === "TimeoutError" || opts.annual) {
        timingError = String(e?.message || "Assessment unavailable — retry").slice(0, 220);
      } else {
        result = failedFeasibilityResult(null);
      }
    }
    if (opts.annual && result?.failed) timingError = "Assessment unavailable — retry";

    if (source && !stillOriginal()) return null;
    if (!currentDelivery(signal) || run !== workshopToolRun || year() !== y) return null;
    const liveDraft = wbDrafts.find((d) => d.id === draftId);
    if (!liveDraft || String(liveDraft.howText || "") !== assessedHow) return null;
    if (timingError) {
      liveDraft.timingLevel = null;
      liveDraft.timingPct = 0;
      liveDraft.timingReason = "";
      liveDraft.timingReasonCode = null;
      liveDraft.timingError = timingError;
      liveDraft.timingPending = false;
      liveDraft.timingFailed = false;
      liveDraft.needsTimingAssess = true;
      appendCaptainLog({
        kind: "assessment",
        title: "Idea assessment unavailable",
        detail: timingError,
        ideas: [{ text: liveDraft.title || assessedHow, tech: liveDraft.techId || "" }],
        tone: "red",
      });
      persistLocalWorkbench();
      paint();
      return liveDraft;
    }
    if (result?.failed) {
      const failReason = result.timingReason || FEASIBILITY_FAIL_REASON;
      if (priorSettled) {
        liveDraft.timingLevel = priorSettled.timingLevel;
        liveDraft.timingPct = priorSettled.timingPct;
        liveDraft.timingReason = priorSettled.timingReason;
        liveDraft.timingFailed = false;
        liveDraft.needsTimingAssess = false;
      } else {
        liveDraft.timingLevel = null;
        liveDraft.timingPct = null;
        liveDraft.timingReason = failReason;
        liveDraft.timingFailed = true;
        liveDraft.needsTimingAssess = true;
      }
      liveDraft.timingError = null;
      liveDraft.timingPending = false;
      persistLocalWorkbench();
      paint();
      api.flashToast?.(failReason);
      return liveDraft;
    }
    liveDraft.timingLevel = result.timingLevel;
    liveDraft.timingPct = result.timingPct;
    liveDraft.timingReason = result.timingReason;
    liveDraft.timingReasonCode = timingReasonCode;
    liveDraft.timingError = null;
    liveDraft.timingPending = false;
    liveDraft.timingFailed = false;
    liveDraft.needsTimingAssess = false;
    liveDraft.assessedYear = y;
    if (GAME.decisionsApiOnly) {
      logIdeaTiming(liveDraft, result.timingLevel, result.timingReason, null);
    }
    if (wantBackcast) {
      const matched = matchIdeaToOntology({
        ...backcastContext,
        timingLevel: result.timingLevel,
        timingReason: result.timingReason,
        aiBackcast,
      });
      liveDraft.backcastMatch = matched;
      if (!liveDraft.techId && matched.techId) {
        liveDraft.proposedTechId = matched.techId;
        liveDraft.techStatus = "proposed";
      }
      if (matched.milestone) {
        liveDraft.linkedMilestoneId = matched.milestone.id || null;
        liveDraft.linkedMilestoneYear = matched.milestone.year ?? null;
        liveDraft.linkedMilestoneStatus = matched.milestone.status || null;
        liveDraft.linkedMilestoneLabel = matched.milestone.label || "";
      }
      liveDraft.beyondForecasts = Boolean(matched.beyondForecasts);
      liveDraft.gapReason = matched.gapReason || "";
    }
    persistLocalWorkbench();
    paint();
    return liveDraft;
  }

  async function assessPathwayFeasibility(pathwayId, opts = {}) {
    const current = board();
    const pw = current?.pathways?.[pathwayId];
    if (!isPathwayBoard(current) || !pw) return null;
    if (!needsWholePathwayAssessment(pw)) {
      if (pw.pathwayTiming) {
        commit(setPathwayTiming(current, pathwayId, null), { bill: false });
      }
      return null;
    }
    if ((pw.ingredients || []).some((ing) => ing.timingPending || ing.timingError)) {
      return null;
    }
    const y = year();
    const run = workshopToolRun;
    const fp = pathwayContentFingerprint(pw, current);

    if (!api.coInvent) {
      if (GAME.decisionsApiOnly) {
        const errText = "Assessment unavailable — retry";
        commit(
          setPathwayTiming(current, pathwayId, {
            level: null,
            pct: 0,
            reason: "",
            reasonCode: null,
            error: errText,
            pending: false,
            failed: false,
            fingerprint: fp,
          }),
          { bill: false }
        );
        appendCaptainLog({
          kind: "assessment",
          title: "Pathway feasibility unavailable",
          detail: errText,
          ideas: (pw.ingredients || []).map((i) => ({ text: i.title || i.howText, tech: i.techId || "" })),
          tone: "red",
        });
        return null;
      }
      const fallback = fallbackWholePathwayTiming(pw, y);
      const settled = setPathwayTiming(current, pathwayId, {
        level: fallback.level,
        pct: fallback.pct,
        reason: fallback.reason,
        error: null,
        pending: false,
        failed: false,
        fingerprint: fp,
      });
      if (!commit(settled, { bill: false })) return null;
      const settledPw = board()?.pathways?.[pathwayId];
      if (timingIsNew(pw.pathwayTiming?.level, pw.pathwayTiming?.reason, fallback.level, fallback.reason)) {
        logPathwayTiming(settledPw, fallback.level, fallback.reason);
      }
      const isWired = Object.values(settled.wires || {}).some((w) => w.pathwayId === pathwayId);
      if (isWired && !opts.skipScore) {
        commit(await scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) }), {
          bill: false,
        });
      }
      return fallback;
    }

    const prior =
      opts.priorTiming ||
      (pw.pathwayTiming && !pw.pathwayTiming.pending && !pw.pathwayTiming.error && pw.pathwayTiming.level
        ? { level: pw.pathwayTiming.level, year: pw.pathwayTiming.assessedYear || y }
        : null);
    const priorPathwayTiming =
      pw.pathwayTiming &&
      !pw.pathwayTiming.pending &&
      !pw.pathwayTiming.failed &&
      !pw.pathwayTiming.error &&
      (pw.pathwayTiming.level === "green" ||
        pw.pathwayTiming.level === "yellow" ||
        pw.pathwayTiming.level === "red")
        ? {
            level: pw.pathwayTiming.level,
            pct: pw.pathwayTiming.pct ?? null,
            reason: pw.pathwayTiming.reason || "",
            fingerprint: pw.pathwayTiming.fingerprint || "",
          }
        : null;

    if (!opts.skipPending || GAME.decisionsApiOnly) {
      if (
        !commit(
          setPathwayTiming(current, pathwayId, {
            pending: true,
            failed: false,
            error: null,
            fingerprint: fp,
          }),
          { bill: false }
        )
      ) {
        return null;
      }
    } else {
      const fallback = fallbackWholePathwayTiming(pw, y);
      if (
        !commit(
          setPathwayTiming(current, pathwayId, {
            level: fallback.level,
            pct: fallback.pct,
            reason: fallback.reason,
            error: null,
            pending: false,
            failed: false,
            fingerprint: fp,
          }),
          { bill: false }
        )
      ) {
        return null;
      }
    }

    const ingList = (pw.ingredients || []).map((ing) => {
      const eff = effectiveIngredientTiming(ing, current.useCases, y);
      return {
        id: ing.id,
        title: ing.title,
        techId: ing.techId || ing.proposedTechId || null,
        world: ing.world,
        howText: ing.howText || "",
        timingLevel: eff.timingLevel,
        timingPct: eff.timingPct,
        timingReason: eff.timingReason || "",
        ...(ing.rdBoost ? { rdBoost: ing.rdBoost } : {}),
      };
    });
    const selectedTechIds = Array.from(
      new Set(ingList.map((i) => i.techId).filter(Boolean))
    );
    const cases = acceptedArgumentsForPathway(current, pw);
    const howText = composePathwayHow(pw);

    let result = null;
    let timingError = null;
    let reasonCode = null;
    try {
      const data = await api.coInvent(
        "assess-pathway-feasibility",
        "[Assess whole-pathway feasibility]",
        {
          pathway: {
            howText,
            hasCustomHow: Boolean(String(pw.customHow || "").trim()),
            needsBridge: needsBridgeWarning(pw, enforceWorlds()),
            ingredients: ingList,
            convergences: pw.convergences || [],
          },
          selectedTechIds,
          year: y,
          place: api.getPlace?.() || "",
          grounding: api.getGrounding?.() || null,
          ...(cases.length ? { acceptedArguments: cases } : {}),
          ...(prior ? { priorTiming: prior } : {}),
        }
      );
      if ((GAME.decisionsApiOnly || opts.annual) && (!data || data.error || data.source === "error")) {
        timingError = String(data?.message || data?.error || "Assessment unavailable — retry").slice(0, 220);
      } else if (!GAME.decisionsApiOnly && feasibilityPayloadFailed(data)) {
        result = failedFeasibilityResult(data);
      } else if (data && typeof data === "object" && (data.timing || data.level || data.timingLevel)) {
        reasonCode = data?.timing?.reasonCode || null;
        const parsed = parseFeasibilityResult(data, howText, selectedTechIds[0] || null, y, opts.annual);
        result = parsed?.failed
          ? parsed
          : {
              level: parsed.timingLevel,
              pct: parsed.timingPct,
              reason: parsed.timingReason,
            };
      } else if (GAME.decisionsApiOnly || opts.annual) {
        timingError = "Assessment unavailable — retry";
      } else {
        result = fallbackWholePathwayTiming(pw, y);
      }
    } catch (e) {
      if (GAME.decisionsApiOnly || e?.name === "TimeoutError" || opts.annual) {
        timingError = String(e?.message || "Assessment unavailable — retry").slice(0, 220);
      } else {
        result = failedFeasibilityResult(null);
      }
    }
    if (opts.annual && result?.failed) timingError = "Assessment unavailable — retry";

    const latest = board();
    if (!isPathwayBoard(latest) || run !== workshopToolRun || year() !== y) return null;
    const livePw = latest.pathways?.[pathwayId];
    if (!livePw || !needsWholePathwayAssessment(livePw)) return null;
    if (livePw.pathwayTiming?.fingerprint && livePw.pathwayTiming.fingerprint !== fp) return null;

    if (timingError) {
      const failed = setPathwayTiming(latest, pathwayId, {
        level: null,
        pct: 0,
        reason: "",
        reasonCode: null,
        error: timingError,
        pending: false,
        failed: false,
        fingerprint: fp,
      });
      appendCaptainLog({
        kind: "assessment",
        title: "Pathway feasibility unavailable",
        detail: timingError,
        ideas: (livePw.ingredients || []).map((i) => ({ text: i.title || i.howText, tech: i.techId || "" })),
        tone: "red",
      });
      commit(failed, { bill: false });
      return null;
    }

    if (result?.failed) {
      const failReason = result.timingReason || FEASIBILITY_FAIL_REASON;
      const patch = priorPathwayTiming
        ? { ...priorPathwayTiming, pending: false, failed: false, error: null }
        : {
            level: null,
            pct: null,
            reason: failReason,
            pending: false,
            failed: true,
            error: null,
            fingerprint: fp,
          };
      commit(setPathwayTiming(latest, pathwayId, patch), { bill: false });
      api.flashToast?.(failReason);
      return null;
    }

    const updated = setPathwayTiming(latest, pathwayId, {
      level: result.level,
      pct: result.pct,
      reason: result.reason,
      reasonCode,
      error: null,
      pending: false,
      failed: false,
      fingerprint: fp,
    });
    const isWired = Object.values(updated.wires || {}).some((w) => w.pathwayId === pathwayId);
    if (!commit(updated, { bill: false })) return null;
    if (timingIsNew(priorPathwayTiming?.level, priorPathwayTiming?.reason, result.level, result.reason)) {
      logPathwayTiming(board()?.pathways?.[pathwayId], result.level, result.reason);
    }
    if (isWired && !opts.skipScore) {
      commit(await scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) }), {
        bill: false,
      });
    }
    return result;
  }

  async function askForIdeas(opts = {}) {
    syncWorkbenchScope();
    if (GAME.decisionsApiOnly || wbLensBusy || api.canEditBoard?.() === false) return;
    const signal = deliveryController.signal;
    const activeTech =
      focusedTechId || Object.keys(board()?.techTracks || {})[0] || null;
    if (!activeTech || createBusy) return;
    focusedTechId = activeTech;
    const tech = techById(activeTech);
    if (!tech) return;
    const isRefresh = Boolean(opts.refresh);
    const previous = sparkBatches.get(activeTech);
    const prevTitles = previous?.titles || [];
    createBusy = true;
    api.setAiBusy?.(true);
    paint();
    try {
      const y = year();
      const place = api.getPlace?.() || "";
      const mission = api.getMission?.() || null;
      const selectedUcs = selectedIds()
        .map((id) => board()?.useCases?.[id])
        .filter(Boolean);
      const useCaseHint = selectedUcs.length
        ? selectedUcs.map((u) => `${u.title}: ${u.blurb}`).join("; ")
        : "";
      const ctx = {
        focusTechId: activeTech,
        year: y,
        place,
        refresh: isRefresh,
        avoidTitles: prevTitles,
        stakeholder: mission?.stakeholder || "",
        ...(useCaseHint ? { guidance: `Build on these unlocked use cases: ${useCaseHint}` } : {}),
      };
      const active = () => currentDelivery(signal) && year() === y && api.canEditBoard?.() !== false;
      if (!active()) return;
      let ideas = [];
      let receipt = null;
      if (mayShareSuggestions() && !useCaseHint && !opts.guidance && !opts.search) {
        try {
          // Keep selector ordering identical to the separate IdeaDeck caller:
          // both use one run/seat cursor, not competing local page counters.
          const data = await api.sharedDeal({ operation: "idea-sparks",
            selection: { focusTechId: activeTech, techIds: [activeTech] },
            more: isRefresh || Boolean(previous?.receipt && previous.ideas.length), signal });
          if (!active()) return;
          if (data?.privateDelivery) {
            ideas = ideasOrFallback(data.ideas, tech, ctx);
          } else if (data !== null) {
            ideas = sharedIdeaCards(data);
            const { family, page, setRef } = data.content;
            receipt = { family, page, setRef };
          }
        } catch {
          if (active()) api.flashToast?.("Could not load ideas. Please try again.");
          return;
        }
      }
      if (!ideas.length && api.coInvent) {
        try {
          const data = await api.coInvent(
            "idea-sparks",
            isRefresh ? "[Refresh ideas]" : "[Ask for ideas]",
            ctx
          );
          ideas = ideasOrFallback(data?.ideas, tech, ctx);
        } catch {
          ideas =
            isRefresh || prevTitles.length
              ? rotateLocalIdeaSparks(tech, ctx, prevTitles)
              : localIdeaSparks(tech, ctx);
        }
      } else if (!ideas.length) {
        ideas =
          isRefresh || prevTitles.length
            ? rotateLocalIdeaSparks(tech, ctx, prevTitles)
            : localIdeaSparks(tech, ctx);
      }

      if (!active()) return;
      if (ideas.some(canPaintCard)) {
        await Promise.all(
          ideas.map(async (idea) => {
            try {
              const artId = ideaImageId({ techId: activeTech, ideaId: idea.id, place, year: y });
              idea.artId = artId;
              const artUrl = await cardArt(idea, {
                techId: activeTech,
                ideaId: idea.id,
                artId,
                place,
                year: y,
                imagePrompt: idea.imagePrompt || idea.title,
              }, signal);
              if (active() && artUrl) idea.artUrl = artUrl;
            } catch {
              /* art optional */
            }
          })
        );
      }

      if (!active()) return;
      const seenTitles = Array.from(
        new Set([...prevTitles, ...ideas.map((idea) => idea.title)])
      ).slice(-18);
      sparkBatches.set(activeTech, {
        receipt,
        ids: ideas.map((idea) => idea.id),
        titles: seenTitles,
        ideas,
        slots: ideas.map((idea) => ({ kind: "spark", ideaId: idea.id })),
      });
      api.onHowInput?.();
    } finally {
      if (currentDelivery(signal)) {
        createBusy = false;
        api.setAiBusy?.(false);
        api.onCreateIdle?.();
        paint();
      }
    }
  }

  function dismissSpark(ideaId, techId = null) {
    const activeTech =
      techId || focusedTechId || Object.keys(board()?.techTracks || {})[0] || null;
    if (!activeTech || !ideaId) return false;
    const batch = sparkBatches.get(activeTech);
    if (!batch?.ideas?.length) return false;
    const nextIdeas = batch.ideas.filter((row) => row.id !== ideaId);
    if (nextIdeas.length === batch.ideas.length) return false;
    const nextSlots = (batch.slots || []).filter(
      (s) => !(s.kind === "spark" && s.ideaId === ideaId)
    );
    sparkBatches.set(activeTech, {
      receipt: batch.receipt,
      ids: nextIdeas.map((row) => row.id),
      titles: batch.titles || [],
      ideas: nextIdeas,
      slots: nextIdeas.length ? nextSlots : [],
    });
    paint();
    return true;
  }

  function clearSparks(techId = null) {
    const activeTech =
      techId || focusedTechId || Object.keys(board()?.techTracks || {})[0] || null;
    if (!activeTech) return false;
    const batch = sparkBatches.get(activeTech);
    if (!batch?.ideas?.length && !batch?.ids?.length) return false;
    sparkBatches.set(activeTech, {
      ids: [],
      titles: batch.titles || [],
      ideas: [],
      slots: [],
    });
    paint();
    return true;
  }

  function placeSpark(ideaId) {
    syncWorkbenchScope();
    if (api.canEditBoard?.() === false) return false;
    const activeTech =
      focusedTechId || Object.keys(board()?.techTracks || {})[0] || null;
    const batch = sparkBatches.get(activeTech);
    const idea =
      (batch?.ideas || []).find((row) => row.id === ideaId) || batch?.ideas?.[0];
    if (!idea || !activeTech) return false;
    const current = board();
    const ids = selectedIds();
    const fromTech = Object.values(current.useCases || {})
      .filter((uc) => uc.techId === activeTech)
      .map((uc) => uc.id);
    const useCaseIds = ids.length ? ids : fromTech.slice(0, 2);
    const first = current.useCases?.[useCaseIds[0]];
    const cardId = first?.collectorCardId || null;
    const gate = gateTech(current, activeTech, cardId);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(activeTech, gate.error);
      return false;
    }
    const y = year();
    const place = api.getPlace?.() || "";
    const howText = idea.howText || idea.insertText || idea.blurb || "";
    const early = useCaseIds.some((id) => isUseCaseEarly(current.useCases?.[id], y));
    const artId = idea.artId || ideaImageId({ techId: activeTech, ideaId: idea.id, place, year: y });
    const imagePrompt = idea.imagePrompt || idea.title;
    const needArt = canPaintCard(idea) && !idea.artUrl;
    const created = createPathway(current, {
      ...ideaProvenance(idea),
      techId: activeTech,
      title: idea.title,
      howText,
      useCaseIds,
      world: first?.world || techById(activeTech)?.polarity || "bits",
      collectorCardId: cardId,
      artUrl: idea.artUrl || null,
      artId,
      imagePrompt,
      artPending: needArt,
      timingLevel: early ? "red" : "yellow",
      timingPct: early ? 20 : 72,
      timingPending: !early,
      timingReason: early
        ? "Relies on a forecast milestone still ahead of this quest year."
        : "",
    });
    if (early) {
      const ing = created.board.pathways[created.pathwayId]?.ingredients?.[0];
      if (ing) ing.needsTimingAssess = true;
    }
    const prevBatch = batch
      ? {
          receipt: batch.receipt,
          ids: [...(batch.ids || [])],
          titles: [...(batch.titles || [])],
          ideas: [...(batch.ideas || [])],
          slots: (batch.slots || []).map((s) => ({ ...s })),
        }
      : null;
    if (batch) {
      const remaining = (batch.ideas || []).filter((row) => row.id !== idea.id);
      const prevSlots =
        Array.isArray(batch.slots) && batch.slots.length
          ? batch.slots
          : (batch.ideas || []).map((row) => ({ kind: "spark", ideaId: row.id }));
      const nextSlots = remaining.length
        ? prevSlots.map((s) =>
            s.kind === "spark" && s.ideaId === idea.id
              ? { kind: "pathway", pathwayId: created.pathwayId }
              : s
          )
        : [];
      sparkBatches.set(activeTech, {
        receipt: batch.receipt,
        ids: remaining.map((row) => row.id),
        titles: batch.titles || [],
        ideas: remaining,
        slots: nextSlots,
      });
    }
    focusedPathwayId = created.pathwayId;
    traceSelection = { type: "pathway", id: created.pathwayId };
    selectedUseCaseIds = [];
    const ok = commit(created.board, { bill: true });
    if (!ok && prevBatch) {
      sparkBatches.set(activeTech, prevBatch);
      traceSelection = null;
      paint();
      return false;
    }
    if (ok) {
      logAction({
        title: "Placed",
        ideas: logIdeas(board()?.pathways?.[created.pathwayId]?.ingredients),
        detail: "On the board.",
      });
      if (!early) {
        assessIngredientFeasibility(created.pathwayId, created.ingredientId).catch((e) =>
          console.warn("[assess-feasibility]", e)
        );
      }
      if (needArt) {
        fetchArtForIngredient(created.pathwayId, created.ingredientId, {
          techId: activeTech,
          ideaId: idea.id,
          artId,
          place,
          year: y,
          imagePrompt,
        });
      }
    }
    return ok;
  }

  function wordClip(raw, maxLen = 46) {
    const clean = String(raw || "").replace(/\s+/g, " ").trim();
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen);
    const space = cut.lastIndexOf(" ");
    return `${(space > 16 ? cut.slice(0, space) : cut).replace(/[,;:\-–—]+$/, "")}…`;
  }

  function writePathway() {
    const root = rootEl();
    const liveInput = root?.querySelector?.("[data-role='draft-how']");
    if (liveInput && typeof liveInput.value === "string") {
      draftHow = liveInput.value;
    }
    const text = String(draftHow || "").trim();
    if (text.length < 12) {
      api.flashToast?.("Write at least one full sentence explaining how it works here.");
      return false;
    }
    const current = board();
    const ids = selectedIds();
    const firstUc = current.useCases?.[ids[0]];
    const problemFirst = boardFlow === "problem-first";
    const techId = firstUc?.techId || (problemFirst ? null : focusedTechId) || null;
    const unbound = problemFirst && !techId && !ids.length;
    if (!unbound && !techId && !ids.length) {
      return addHuman(text);
    }
    const cardId = firstUc?.collectorCardId || null;
    const gate = gateTech(current, techId, cardId);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(techId, gate.error);
      return false;
    }
    const y = year();
    const early = ids.some((id) => isUseCaseEarly(current.useCases[id], y));
    const needArt = Boolean(api.fetchIdeaImage);
    const created = createPathway(current, {
      techId,
      techStatus: unbound ? "unbound" : undefined,
      title: wordClip(text.split(/[.!?]/)[0].trim(), 48) || "Local invention",
      howText: text,
      useCaseIds: ids,
      world: firstUc?.world || techById(techId)?.polarity || (unbound ? "split" : "bits"),
      collectorCardId: cardId,
      imagePrompt: text.slice(0, 400),
      artPending: needArt,
      timingLevel: "yellow",
      timingPct: 72,
      timingPending: !early,
      timingReason: "",
    });
    if (early) {
      const ing = created.board.pathways[created.pathwayId]?.ingredients?.[0];
      if (ing) ing.needsTimingAssess = true;
    }
    draftHow = "";
    writeOpen = false;
    selectedUseCaseIds = [];
    focusedPathwayId = created.pathwayId;
    traceSelection = { type: "pathway", id: created.pathwayId };
    const ok = commit(created.board, { bill: !unbound });
    if (ok) {
      logAction({
        title: "Placed",
        ideas: logIdeas(board()?.pathways?.[created.pathwayId]?.ingredients),
        detail: "On the board.",
      });
      if (!early) {
        assessIngredientFeasibility(created.pathwayId, created.ingredientId).catch((e) =>
          console.warn("[assess-feasibility]", e)
        );
      }
      if (needArt) {
        const place = api.getPlace?.() || "";
        const ideaId = `mint-${created.ingredientId}`;
        const artId = ideaImageId({ techId: techId || "plain", ideaId, place, year: y });
        fetchArtForIngredient(created.pathwayId, created.ingredientId, {
          techId: techId || "plain",
          ideaId,
          artId,
          place,
          year: y,
          imagePrompt: text.slice(0, 400),
          kind: "mint",
        });
      }
    }
    return ok;
  }

  function addHuman(text) {
    const provided = String(text || "").trim();
    const how =
      provided ||
      "Local volunteers and stewards coordinate the daily handoff and check results in person.";
    const needArt = Boolean(api.fetchIdeaImage);
    const created = createPathway(board(), {
      techId: null,
      title: provided ? provided.split(/[.!?]/)[0].trim().slice(0, 56) : "Human workflow step",
      howText: how,
      world: "plain",
      imagePrompt: how.slice(0, 400),
      artPending: needArt,
      timingLevel: provided ? "yellow" : "green",
      timingPct: provided ? 75 : 88,
      timingPending: Boolean(provided),
      timingReason: provided ? "" : localPlainTiming(how).reason,
    });
    draftHow = "";
    writeOpen = false;
    focusedPathwayId = created.pathwayId;
    traceSelection = { type: "pathway", id: created.pathwayId };
    if (!provided && !workbenchOpen) {
      editingPathwayId = created.pathwayId;
      editHowBuffer = how;
    }
    const ok = commit(created.board, { bill: false });
    if (ok) {
      if (provided) {
        assessIngredientFeasibility(created.pathwayId, created.ingredientId).catch((e) =>
          console.warn("[assess-plain]", e)
        );
      }
      if (needArt) {
        const y = year();
        const place = api.getPlace?.() || "";
        const ideaId = `plain-${created.ingredientId}`;
        const artId = ideaImageId({ techId: "plain", ideaId, place, year: y });
        fetchArtForIngredient(created.pathwayId, created.ingredientId, {
          techId: "plain",
          ideaId,
          artId,
          place,
          year: y,
          imagePrompt: how.slice(0, 400),
          kind: "plain",
        });
      }
    }
    return ok;
  }

  async function savePathwayHow(pathwayId, proposedText, opts = {}) {
    const root = rootEl();
    const ta = root?.querySelector?.(`[data-role="pathway-how-input"][data-pathway-id="${pathwayId}"]`);
    const text = String(proposedText ?? (ta ? ta.value : editHowBuffer || "")).trim();
    if (text.length < 8) {
      api.flashToast?.("Keep at least one plain sentence describing how the pathway works.");
      return;
    }
    editingPathwayId = null;
    editHowBuffer = "";
    if (wishFirstBanner && !wishFirstBanner.dismissed) {
      wishFirstBanner = { ...wishFirstBanner, dismissed: true };
    }
    let next = setPathwayHow(board(), pathwayId, text, {
      preserveIngredients: proposedText !== undefined,
    });
    const pw = next.pathways?.[pathwayId];
    logAction({
      title: "Pathway description updated",
      ideas: logIdeas(pw?.ingredients),
      description: text,
    });
    if (pw?.ingredients?.length === 1 && !pw.customHow) {
      next = setIngredientTiming(next, pathwayId, pw.ingredients[0].id, {
        timingPending: true,
        timingError: null,
      });
      commit(next, { bill: false });
      await assessIngredientFeasibility(pathwayId, pw.ingredients[0].id);
      return;
    }
    if (!commit(next, { bill: false })) return;
    if (needsWholePathwayAssessment(board()?.pathways?.[pathwayId])) {
      await assessPathwayFeasibility(pathwayId, { skipPending: Boolean(opts.skipPending) });
      return;
    }
    const isWired = Object.values(board()?.wires || {}).some((w) => w.pathwayId === pathwayId);
    if (isWired) {
      const scored = await scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) });
      commit(scored, { bill: false });
    }
  }

  function noteConvergenceFailure(pathwayId, message) {
    const text = String(message || "Convergence check unavailable — retry").slice(0, 220);
    api.flashToast?.(text);
    const live = board();
    if (!isPathwayBoard(live) || !live.pathways?.[pathwayId]) return;
    commit(setPathwayConvergenceError(live, pathwayId, text), { bill: false });
  }

  function clearConvergenceFailure(pathwayId) {
    const live = board();
    if (!live?.pathways?.[pathwayId]?.convergenceError) return;
    commit(setPathwayConvergenceError(live, pathwayId, null), { bill: false });
  }

  async function checkAiConvergence(pathwayId) {
    const current = board();
    const pw = current?.pathways?.[pathwayId];
    if (!pw || (pw.convergences || []).length > 0) return;
    const techIngs = (pw.ingredients || []).filter((i) => i.techId);
    if (techIngs.length < 2) return;
    const placed = techIngs.at(-1);
    const neighbors = techIngs.slice(0, -1).filter((n) => n.techId !== placed.techId);
    if (!neighbors.length) return;
    if (!api.coInvent) {
      if (GAME.decisionsApiOnly) noteConvergenceFailure(pathwayId, "Assessment unavailable — retry");
      return;
    }
    try {
      const data = await api.coInvent("evaluate-convergence", "[Evaluate convergence]", {
        year: year(),
        place: api.getPlace?.() || "",
        placed: { id: placed.id, techId: placed.techId, howText: placed.howText || "" },
        neighbors: neighbors.map((n) => ({ id: n.id, techId: n.techId, howText: n.howText || "" })),
      });
      if (GAME.decisionsApiOnly && (!data || data.error || data.source === "error")) {
        noteConvergenceFailure(pathwayId, data?.message || data?.error);
        return;
      }
      const hit = Array.isArray(data?.convergences) ? data.convergences[0] : null;
      if (!hit) {
        clearConvergenceFailure(pathwayId);
        return;
      }
      const live = board();
      if (!isPathwayBoard(live) || !live.pathways?.[pathwayId]) return;
      const updated = addDynamicConvergence(live, pathwayId, {
        key: `${placed.id}|${hit.neighborId || neighbors[0].id}`,
        factor: hit.factor,
        reason: hit.reason,
      });
      const neighbor = neighbors.find((row) => row.id === hit.neighborId) || neighbors[0];
      logAssessment({
        title: "Convergence",
        ideas: logIdeas([placed, neighbor]),
        detail: String(hit.reason || "").trim(),
        tone: "green",
      });
      commit(updated, { bill: false });
    } catch (e) {
      if (GAME.decisionsApiOnly) {
        noteConvergenceFailure(pathwayId, e?.message);
        appendCaptainLog({
          kind: "assessment",
          title: "Convergence check unavailable",
          detail: String(e?.message || "Assessment unavailable — retry"),
          tone: "red",
        });
      }
    }
  }

  function fuse(targetId, sourceId) {
    const result = fusePathways(board(), targetId, sourceId);
    if (!result.ok) return false;
    focusedPathwayId = result.pathwayId;
    expandCard("pathway", result.pathwayId);
    expandCard("wb-pathway", result.pathwayId);
    clearCardCollapse("pathway", sourceId);
    clearCardCollapse("wb-pathway", sourceId);
    traceSelection = { type: "pathway", id: result.pathwayId };
    editingPathwayId = null;
    const isWired = Object.values(result.board.wires || {}).some(
      (w) => w.pathwayId === result.pathwayId
    );
    const ok = commit(result.board, { bill: false });
    if (ok) {
      const pw = result.board.pathways?.[result.pathwayId];
      logAction({
        title: "Pathway updated",
        ideas: logIdeas(pw?.ingredients),
        description: pathwayLogText(pw),
      });
      if (pw && !(pw.convergences || []).length) {
        void checkAiConvergence(result.pathwayId);
      }
      if (pw && needsWholePathwayAssessment(pw)) {
        void assessPathwayFeasibility(result.pathwayId).catch((e) =>
          console.warn("[assess-pathway-feasibility]", e)
        );
      } else if (isWired) {
        scoreWired(board(), { forcePathwayIds: new Set([result.pathwayId]) })
          .then((scored) => commit(scored, { bill: false }))
          .catch((e) => console.warn(e));
      }
    }
    return ok;
  }

  function unfuse(pathwayId, ingredientId) {
    const lifted = board()?.pathways?.[pathwayId]?.ingredients?.find((row) => row.id === ingredientId);
    const result = unfuseIngredient(board(), pathwayId, ingredientId);
    if (!result.ok) return false;
    const ok = commit(result.board, { bill: false });
    if (ok) {
      logAction({
        title: "Lifted",
        ideas: logIdeas([lifted]),
        detail: "Off this pathway.",
      });
    }
    if (ok && result.board.pathways?.[pathwayId]) {
      const remPw = result.board.pathways[pathwayId];
      if (needsWholePathwayAssessment(remPw)) {
        void assessPathwayFeasibility(pathwayId).catch((e) =>
          console.warn("[assess-pathway-feasibility]", e)
        );
      } else {
        const stillWired = Object.values(result.board.wires || {}).some(
          (w) => w.pathwayId === pathwayId
        );
        if (stillWired) {
          scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) })
            .then((scored) => commit(scored, { bill: false }))
            .catch((e) => console.warn(e));
        }
      }
    }
    return ok;
  }

  /**
   * Score plugged pathways, then apply those scores onto the live board.
   * Edits made during the round trip stay; a removed wire is not paid.
   */
  async function scoreWired(current, opts = {}) {
    if (!isPathwayBoard(current)) return current;
    const liveAtStart = board();
    const startRev = isPathwayBoard(liveAtStart) ? liveAtStart.rev : null;
    const snap = structuredClone(current);
    const y = year();
    const forceIds = opts.forcePathwayIds || new Set();
    const run = workshopToolRun;
    const annual = usesAnnualScoring();
    const wiresByPathway = new Map();
    for (const wire of Object.values(snap.wires || {})) {
      if (!wiresByPathway.has(wire.pathwayId)) wiresByPathway.set(wire.pathwayId, []);
      wiresByPathway.get(wire.pathwayId).push(wire);
    }

    const mission = api.getMission?.() || null;
    const rules = api.getRules?.() || snap.rules || [];
    const globalObj = api.getGlobal?.() || null;
    const globalId = mission?.globalId || globalObj?.id || null;
    const results = [];

    for (const [pathwayId, pwWires] of wiresByPathway.entries()) {
      if (run !== workshopToolRun || year() !== y) return board();
      const pathway = snap.pathways?.[pathwayId];
      if (!pathway || pathway.ingredients.some(ingredientHasUncommittedTech)) continue;
      const timing = effectiveTiming(pathway, snap.useCases, y);
      const fp = pathwayContentFingerprint(pathway, snap);
      if (timing.error || timing.pending || timing.failed) continue;
      const targetCrises = pwWires
        .map((w) => snap.crises?.[w.crisisId])
        .filter(Boolean);
      if (!targetCrises.length) continue;
      const roles = [...new Set(targetCrises.map((c) => c.role || "local"))];
      const inventionIds = pathway.ingredients.map((ing) => ing.id);

      if (timing.early) {
        const reason = timing.timingReason;
        results.push({
          kind: "early",
          pathwayId,
          fingerprint: fp,
          inventionIds,
          scoredRoles: roles,
          impact: {
            pathwayId,
            inventionIds,
            crisisDelta: Object.fromEntries(roles.map((r) => [r, 0])),
            crisisReasons: Object.fromEntries(roles.map((r) => [r, reason])),
            concerns: {},
            earlyBlocked: true,
            pendingRoles: {},
            pending: false,
          },
        });
        continue;
      }

      const cached = snap.pathwayImpacts?.[fp];
      const stale = annual && cached && (cached.assessedYear == null ? opts.calendarAdvance : cached.assessedYear !== y);
      if (cached?.error && !forceIds.has(pathwayId) && !opts.calendarAdvance) continue;
      const forcePathway = forceIds.has(pathwayId) || stale || Boolean(cached?.error);
      const pwChallengers = Object.values(snap.challengers || {}).filter(
        (ch) => ch.pathwayId === pathwayId
      );
      const needsConcernScore = pwChallengers.some(
        (ch) => !cached?.concerns?.[ch.angle] && challengerDesignChanged(ch, pathway, snap)
      );
      const canReuseCachedRoles = Boolean(cached && !cached.earlyBlocked && !forcePathway);
      const missingRoles = canReuseCachedRoles
        ? roles.filter(
            (r) =>
              isImpactRolePending(cached, r) ||
              !cached.crisisDelta ||
              !Object.prototype.hasOwnProperty.call(cached.crisisDelta, r)
          )
        : [...roles];

      if (missingRoles.length === 0 && !needsConcernScore) {
        results.push({
          kind: "cached",
          pathwayId,
          fingerprint: fp,
          inventionIds,
          scoredRoles: [],
          score: cached,
          impact: {
            ...cached,
            pendingRoles: {},
            pending: false,
          },
        });
        continue;
      }

      const rolesToScore = missingRoles.length > 0 ? missingRoles : roles;
      const design = pathwayDesignFingerprint(pathway, snap);
      const previousImpact = annual ? priorEffect(snap, pathway, design, y, rolesToScore) : null;
      const crisesToScore =
        missingRoles.length > 0
          ? targetCrises.filter((c) => missingRoles.includes(c.role || "local"))
          : targetCrises;
      const includeConcerns = Boolean(
        pwChallengers.length && (forcePathway || needsConcernScore)
      );

      const howCombined = composePathwayHow(pathway);
      const inventions = pathway.ingredients.map((ing) => ({
        id: ing.id,
        kind: "invention",
        techId: ing.techId,
        howText: ing.howText || howCombined,
        year: y,
        timingLevel:
          timing.timingLevel === "red" ? "red" : ing.timingLevel || "green",
        feasibilityPct: timing.timingPct ?? ing.timingPct ?? 82,
        polarity: ing.world === "plain" ? "curve" : ing.world,
      }));
      const heurOpts = { mission, rules, crisisRoles: rolesToScore };
      const heur = heuristicPathwayScore(inventions, y, heurOpts);
      let score = GAME.decisionsApiOnly ? null : heur;
      let scoreError = null;

      if (api.coInvent) {
        addScoringRoles(pathwayId, rolesToScore);
        paint();
        try {
          const concernsPayload =
            !GAME.decisionsApiOnly && includeConcerns
              ? pwChallengers.map((ch) => ({
                  angle: ch.angle,
                  challengeSpeech: ch.speech || "",
                  challengeQuestion: ch.question || "",
                  playerAnswer: ch.playerAnswer || "",
                  answerQuality: ch.answerQuality || "",
                  inventChanged: challengerDesignChanged(ch, pathway, snap),
                  posedHowText: ch.posedHowText || "",
                }))
              : [];
          const acceptedArgs = acceptedArgumentsForPathway(snap, pathway);
          const ai = await api.coInvent("score-pathway", howCombined, {
            pathway: {
              fingerprint: fp,
              howText: howCombined,
              inventions: inventions.map((n) => ({
                techId: n.techId,
                year: n.year,
                howText: n.howText,
                feasibilityPct: n.feasibilityPct,
                timingLevel: n.timingLevel || null,
              })),
            },
            year: y,
            place: api.getPlace?.() || "",
            missionTitle: api.getMissionTitle?.() || "",
            globalId,
            rules,
            scene: String(mission?.scene || "").slice(0, 600),
            grounding: api.getGrounding?.() || null,
            pressureBase: snap.pressureBase || {},
            winMax: mission?.winMax || missionWinMax(),
            crisisRoles: crisesToScore.map((c) => ({
              role: c.role || "local",
              name: c.name,
              meterKey: c.meterKey || c.name,
              description: String(c.description || "").slice(0, 400),
            })),
            ...(previousImpact ? { previousImpact } : {}),
            ...(concernsPayload.length ? { concerns: concernsPayload } : {}),
            ...(acceptedArgs.length ? { acceptedArguments: acceptedArgs } : {}),
          });
          if (GAME.decisionsApiOnly) {
            if (!ai || ai.error || ai.source === "error" || !ai.crisisDelta) {
              scoreError = String(ai?.message || ai?.error || "Assessment unavailable — retry").slice(0, 220);
            } else {
              const scoped = scopeCrisisScore(
                normalizePathwayScore(ai, rolesToScore),
                rolesToScore
              );
              score = {
                ...scoped,
                crisisReasonCodes: ai.crisisReasonCodes || {},
                concerns: {},
              };
            }
          } else if (annual && (ai?.error || ai?.source === "error" ||
              ((opts.calendarAdvance || previousImpact) && !rolesToScore.every((role) => Number.isFinite(ai?.crisisDelta?.[role]))))) {
            scoreError = "Assessment unavailable — retry";
          } else if (ai && (ai.crisisDelta || ai.concerns)) {
            score = clampPathwayScore(
              blendPathwayScore(
                normalizePathwayScore(ai, rolesToScore),
                heur,
                rolesToScore
              ),
              inventions,
              heurOpts
            );
            if (ai.concerns && !score.concerns) score.concerns = ai.concerns;
          }
        } catch (e) {
          if (GAME.decisionsApiOnly || annual) {
            scoreError = String(e?.message || "Assessment unavailable — retry").slice(0, 220);
          } else {
            score = heur;
          }
        } finally {
          if (run === workshopToolRun) removeScoringRoles(pathwayId, rolesToScore);
        }
      } else if (GAME.decisionsApiOnly) {
        scoreError = "Assessment unavailable — retry";
      }

      if (scoreError) {
        results.push({
          kind: "error",
          pathwayId,
          fingerprint: fp,
          inventionIds,
          roles: rolesToScore,
          error: scoreError,
          previousImpact,
          design,
        });
        continue;
      }

      results.push({
        kind: "fresh",
        pathwayId,
        fingerprint: fp,
        inventionIds,
        previousImpact,
        design,
        scoredRoles: missingRoles.length > 0 ? [...missingRoles] : [],
        scoredConcerns: !GAME.decisionsApiOnly && includeConcerns,
        forceReset: forcePathway || Boolean(cached?.earlyBlocked) || Boolean(cached?.error),
        score,
      });
    }

    if (run !== workshopToolRun || year() !== y) return board();
    const liveNow = board();
    const landing =
      isPathwayBoard(liveNow) && liveNow.rev !== startRev
        ? structuredClone(liveNow)
        : structuredClone(current);
    const ease = [];
    let applied = false;
    for (const result of results) {
      const pathway = landing.pathways?.[result.pathwayId];
      if (!pathway || pathway.ingredients.some(ingredientHasUncommittedTech) || year() !== y) continue;
      if (pathwayContentFingerprint(pathway, landing) !== result.fingerprint) continue;
      const stillWired = Object.values(landing.wires || {}).some(
        (wire) => wire.pathwayId === result.pathwayId
      );
      if (!stillWired) continue;
      const prev = landing.pathwayImpacts?.[result.fingerprint];

      if (result.kind === "early") {
        landing.pathwayImpacts[result.fingerprint] = result.impact;
        applied = true;
        logPathwayScoreEntry(pathway, result.impact, result.scoredRoles);
        continue;
      }

      if (result.kind === "error") {
        const pendingRoles = {};
        for (const r of result.roles || []) pendingRoles[r] = true;
        landing.pathwayImpacts[result.fingerprint] = {
          ...(prev && !prev.earlyBlocked ? prev : {}),
          pathwayId: result.pathwayId,
          inventionIds: result.inventionIds,
          ...(result.previousImpact ? {
            assessedYear: result.previousImpact.year,
            design: result.design,
            crisisDelta: result.previousImpact.crisisDelta,
          } : {}),
          error: result.error,
          pendingRoles,
          pending: false,
        };
        appendCaptainLog({
          kind: "assessment",
          title: "Pathway score unavailable",
          detail: result.error,
          ideas: (pathway.ingredients || []).map((i) => ({ text: i.title || i.howText, tech: i.techId || "" })),
          tone: "red",
        });
        applied = true;
        continue;
      }

      if (result.kind === "cached") {
        const keepLive = prev && !prev.pending && !prev.earlyBlocked && !prev.error;
        if (!keepLive) {
          landing.pathwayImpacts[result.fingerprint] = result.impact;
        }
        continue;
      }

      // Fresh incremental merge: preserve already-scored crisis roles unless forceReset
      const newlySettledRoles = (result.scoredRoles || []).filter(
        (role) => !Object.hasOwn(result.previousImpact?.crisisDelta || {}, role) && (
          !prev ||
          prev.earlyBlocked ||
          isImpactRolePending(prev, role) ||
          !prev.crisisDelta ||
          !Object.prototype.hasOwnProperty.call(prev.crisisDelta, role))
      );
      const baseDelta =
        !result.forceReset && prev && !prev.earlyBlocked && prev.crisisDelta
          ? { ...prev.crisisDelta }
          : {};
      const baseReasons =
        !result.forceReset && prev && !prev.earlyBlocked && prev.crisisReasons
          ? { ...prev.crisisReasons }
          : {};
      const baseConcerns =
        !result.forceReset && prev && !prev.earlyBlocked && prev.concerns
          ? { ...prev.concerns }
          : {};
      for (const role of result.scoredRoles || []) {
        if (
          result.score?.crisisDelta &&
          Object.prototype.hasOwnProperty.call(result.score.crisisDelta, role)
        ) {
          baseDelta[role] = result.score.crisisDelta[role];
        }
        if (
          result.score?.crisisReasons &&
          Object.prototype.hasOwnProperty.call(result.score.crisisReasons, role)
        ) {
          baseReasons[role] = result.score.crisisReasons[role];
        }
      }
      const mergedConcerns = result.scoredConcerns
        ? { ...baseConcerns, ...(result.score?.concerns || {}) }
        : baseConcerns;
      const nextPendingRoles =
        !result.forceReset && prev?.pendingRoles && typeof prev.pendingRoles === "object"
          ? { ...prev.pendingRoles }
          : {};
      for (const role of result.scoredRoles || []) {
        delete nextPendingRoles[role];
      }
      const mergedImpact = {
        pathwayId: result.pathwayId,
        inventionIds: result.inventionIds,
        ...(annual ? { assessedYear: y, design: result.design } : {}),
        ...(result.previousImpact ? { previousImpact: result.previousImpact } :
          !result.forceReset && prev?.previousImpact ? { previousImpact: prev.previousImpact } : {}),
        crisisDelta: baseDelta,
        crisisReasons: baseReasons,
        crisisReasonCodes: {
          ...(!result.forceReset && prev?.crisisReasonCodes ? prev.crisisReasonCodes : {}),
          ...(result.score?.crisisReasonCodes || {}),
        },
        concerns: mergedConcerns,
        error: null,
        pendingRoles: nextPendingRoles,
        pending: Object.keys(nextPendingRoles).length > 0,
        ...(result.score?.stance === "employer" ||
        result.score?.stance === "independent" ||
        result.score?.stance === "hybrid"
          ? { stance: result.score.stance }
          : prev?.stance
            ? { stance: prev.stance }
            : {}),
      };
      landing.pathwayImpacts[result.fingerprint] = mergedImpact;
      applied = true;
      const scoredRoles = result.scoredRoles || [];
      logPathwayScoreEntry(
        pathway,
        {
          previousImpact: result.previousImpact,
          crisisDelta: Object.fromEntries(
            scoredRoles
              .filter((role) => Object.prototype.hasOwnProperty.call(baseDelta, role))
              .map((role) => [role, baseDelta[role]])
          ),
          crisisReasons: Object.fromEntries(
            scoredRoles
              .filter((role) => baseReasons[role])
              .map((role) => [role, baseReasons[role]])
          ),
          concerns: result.scoredConcerns ? mergedConcerns : {},
        },
        scoredRoles
      );

      if (newlySettledRoles.length) {
        appendCaptainLog({
          kind: "assessment",
          ...formatPathwayScoreLog(mergedImpact, { crisisRoles: newlySettledRoles }),
          ideas: (pathway.ingredients || []).map((i) => ({ text: i.title || i.howText, tech: i.techId || "" })),
        });
        const connected = new Set();
        for (const wire of Object.values(landing.wires || {})) {
          if (wire.pathwayId !== result.pathwayId) continue;
          connected.add(landing.crises?.[wire.crisisId]?.role || "local");
        }
        const crisisDelta = {};
        for (const role of newlySettledRoles) {
          if (!connected.has(role)) continue;
          const n = Number(baseDelta[role]);
          if (Number.isFinite(n) && n < 0) crisisDelta[role] = n;
        }
        if (Object.keys(crisisDelta).length) ease.push(crisisDelta);
      }

      if (result.scoredConcerns || result.forceReset) {
        for (const ch of Object.values(landing.challengers || {})) {
          if (ch.pathwayId !== result.pathwayId) continue;
          const cRow = mergedConcerns?.[ch.angle];
          const concernLamp = typeof cRow === "string" ? cRow : cRow?.level;
          ch.lamp = resolveChallengerLamp(ch, pathway, concernLamp, landing);
          if (cRow?.reason && !ch.playerAnswer) {
            ch.answerFeedback = String(cRow.reason).slice(0, 400);
          }
        }
      }
    }
    if (applied) landing.rev = (Number(landing.rev) || 0) + 1;
    if (ease.length) scoreFollowup.set(landing, { ease });
    return landing;
  }

  async function plug(pathwayId, crisisId) {
    const current = board();
    const pw = current?.pathways?.[pathwayId];
    if (!pw || !current?.crises?.[crisisId]) return false;
    const plugCheck = pathwayPlugStatus(pw, current, year());
    if (plugCheck.blocked) {
      api.flashToast?.(plugCheck.reason);
      return false;
    }
    const result = plugWire(current, pathwayId, crisisId);
    if (!result.ok) return false;
    if (wishFirstBanner && !wishFirstBanner.dismissed) {
      wishFirstBanner = { ...wishFirstBanner, dismissed: true };
    }
    focusedPathwayId = pathwayId;
    expandCard("crisis", crisisId);
    traceSelection = { type: "pathway", id: pathwayId };
    recordActivity(`Plugged ${pathwayId} into ${board()?.crises?.[crisisId]?.name || crisisId}`);
    logAction({
      title: "Connected",
      ideas: logIdeas(pw.ingredients),
      detail: formatAppliedTo([current.crises[crisisId]?.name || crisisId], []),
    });
    commit(result.board, { bill: false, silent: true });
    const scored = await scoreWired(board());
    return commit(scored, { bill: false });
  }

  async function unplug(wireId) {
    const current = board();
    const wire = current?.wires?.[wireId];
    const pw = wire ? current?.pathways?.[wire.pathwayId] : null;
    const crisisName = wire ? current?.crises?.[wire.crisisId]?.name : "";
    if (traceSelection?.type === "wire" && traceSelection.id === wireId) {
      traceSelection = null;
    }
    const next = unplugWire(current, wireId);
    const ok = commit(next, { bill: false });
    if (ok) {
      logAction({
        title: "Disconnected",
        ideas: logIdeas(pw?.ingredients),
        detail: crisisName
          ? `No longer applied to crisis ${crisisName}.`
          : "No longer applied to that crisis.",
      });
    }
    return ok;
  }

  async function summonNextChallenger() {
    if (GAME.decisionsApiOnly) return;
    if (api.canSummonChallengers && !api.canSummonChallengers()) {
      api.flashToast?.("Only this invent's owner can summon challengers.");
      return;
    }
    let current = board();
    const wires = Object.values(current?.wires || {});
    if (!wires.length) {
      api.flashToast?.("Plug a Pathway into a Crisis in Lane 4 first.");
      return;
    }
    if (!Array.isArray(current.concernRoster) || !current.concernRoster.length) {
      current = ensureConcernRoster(current);
    }
    const roster =
      Array.isArray(current.concernRoster) && current.concernRoster.length
        ? current.concernRoster
        : ["stakeholder"];
    const used = new Set(Object.values(current.challengers || {}).map((ch) => ch.angle));
    const angle = roster.find((a) => !used.has(a));
    if (!angle) {
      const openRed = Object.values(current.challengers || {}).find((c) => c.lamp === "red");
      if (openRed) {
        openChallengerId = openRed.id;
        roadblockDraft = openRed.playerAnswer || "";
        paint();
      }
      return;
    }
    const occupiedWireIds = new Set(
      Object.values(current.challengers || {}).map((ch) => ch.wireId)
    );
    const targetWire = wires.find((w) => !occupiedWireIds.has(w.id)) || wires[0];
    await summonRoadblock(targetWire.id, angle);
  }

  async function summonRoadblock(wireId, angle = "stakeholder") {
    if (summonBusy) return;
    summonBusy = true;
    const startWire = board()?.wires?.[wireId];
    if (startWire?.crisisId) expandCard("crisis", startWire.crisisId);
    summoningState = {
      angle,
      wireId,
      pathwayId: startWire?.pathwayId || null,
      crisisId: startWire?.crisisId || null,
    };
    api.setAiBusy?.(true, { summon: true });
    paint();
    try {
      const current = board();
      const wire = current?.wires?.[wireId];
      const pathway = wire ? current?.pathways?.[wire.pathwayId] : null;
      const place = api.getPlace?.() || "";
      const authored = api.getCriticPrompt?.(angle) || null;
      const local = localPose(angle, {
        place,
        authoredQuestion: authored?.question || "",
        authoredConnection: authored?.connection || "",
      });

      const posePromise = (async () => {
        let speech = local.speech;
        let question = local.question;
        if (api.coInvent && pathway) {
          try {
            const howText = composePathwayHow(pathway);
            const data = await api.coInvent("pose-challenge", "[Pose challenge]", {
              challengeAngle: angle,
              pathway: {
                howText,
                inventions: pathway.ingredients.map((n) => ({
                  techId: n.techId,
                  howText: String(n.howText || "").slice(0, 800),
                  timingLevel: n.timingLevel || null,
                })),
              },
            });
            speech =
              String(data?.challengeSpeech || data?.speech || data?.message || "").trim() ||
              local.speech;
            question =
              String(data?.challengeQuestion || data?.question || "").trim() ||
              local.question;
          } catch {
            /* local pose stands */
          }
        }
        return { speech, question };
      })();

      if (api.playChallengerReel && !api.isTutorial?.()) {
        try {
          await api.playChallengerReel({ angle, until: posePromise });
        } catch {
          /* non-fatal */
        }
      }
      const posed = await posePromise;
      const live = board();
      const result = summonChallenger(live, {
        wireId,
        angle,
        speech: posed.speech,
        question: posed.question,
      });
      if (!result.ok) {
        return;
      }
      const roster = Array.isArray(result.board.concernRoster)
        ? [...result.board.concernRoster]
        : [];
      if (!roster.includes(angle)) roster.push(angle);
      result.board.concernRoster = roster;
      result.board.concernTargetCount = Math.max(
        Number(result.board.concernTargetCount) || 1,
        roster.length
      );
      openChallengerId = result.id;
      roadblockDraft = "";
      commit(result.board, { bill: false });
      logAction({
        title: `Challenger · ${angle}`,
        concern: [posed.speech, posed.question].filter(Boolean).join("\n\n"),
      });
    } finally {
      summonBusy = false;
      summoningState = null;
      api.setAiBusy?.(false);
      api.onCreateIdle?.();
      paint();
    }
  }

  async function draftRoadblockAi(id) {
    if (GAME.decisionsApiOnly) {
      api.flashToast?.("AI drafts are off in decisions-only mode.");
      return;
    }
    if (draftingRoadblockId) return;
    const current = board();
    const ch = current?.challengers?.[id];
    const pathway = ch ? current?.pathways?.[ch.pathwayId] : null;
    if (!ch || !pathway) return;
    if (api.coInvent) {
      draftingRoadblockId = id;
      api.setAiBusy?.(true);
      paint();
      try {
        const prompt = `Draft a concise 2-sentence defense answering ${ch.angle}'s question ("${ch.question || ch.speech}") for this local pathway: ${composePathwayHow(pathway)}`;
        const data = await api.coInvent("chat", prompt, {
          year: year(),
          place: api.getPlace?.() || "",
          selectedTechIds: pathway.ingredients.map((i) => i.techId).filter(Boolean),
        });
        const draft = String(data?.message || data?.text || "").trim();
        if (draft) {
          roadblockDraft = draft.slice(0, 1200);
        }
      } catch {
        api.flashToast?.("Could not draft a reply right now.");
      } finally {
        draftingRoadblockId = null;
        api.setAiBusy?.(false);
        paint();
      }
    }
  }

  async function submitRoadblock(id, text, opts = {}) {
    if (GAME.decisionsApiOnly) {
      api.flashToast?.("Challenger judging is off in decisions-only mode.");
      return;
    }
    if (api.canAnswerConcern && !api.canAnswerConcern()) {
      api.flashToast?.("Only this invent's owner can answer the challenger.");
      return;
    }
    const root = rootEl();
    const liveArea = root?.querySelector?.("[data-role='roadblock-text']");
    const answer = String(text ?? (liveArea ? liveArea.value : roadblockDraft) ?? "").trim();
    if (answer.length < 12) {
      api.flashToast?.(
        "Write a bit more — name who acts, who pays, or what hard limit you respect."
      );
      return;
    }
    if (!opts.freeAp) {
      const pay = api.spendChallengeAp?.();
      if (pay && pay.ok === false) {
        api.flashToast?.(pay.reason || "No Moves left — advance the year or end your turn.");
        return;
      }
    }
    let pendingBoard = setChallengerAnswer(board(), id, {
      playerAnswer: answer,
      answerPending: true,
    });
    commit(pendingBoard, { bill: false, silent: true });

    const ch0 = pendingBoard.challengers?.[id];
    const wasCleared = Boolean(ch0?.willGranted || (ch0?.lamp && ch0.lamp !== "red"));
    const pw0 = ch0 ? pendingBoard.pathways?.[ch0.pathwayId] : null;
    let quality = "glance";
    let feedback = "";
    if (api.coInvent && ch0) {
      try {
        const data = await api.coInvent("judge-challenge", answer, {
          challengerId: id,
          challengeAngle: ch0.angle,
          challengeSpeech: ch0.speech || "",
          challengeQuestion: ch0.question || "",
          playerAnswer: answer,
          pathway: pw0
            ? {
                anyTouch: true,
                howText: composePathwayHow(pw0).slice(0, 1600),
                inventions: pw0.ingredients.map((n) => ({
                  techId: n.techId,
                  howText: String(n.howText || "").slice(0, 400),
                  timingLevel: n.timingLevel || null,
                })),
              }
            : { anyTouch: true, howText: "", inventions: [] },
        });
        const mapped = mapConcernAnswerQuality(data);
        quality = mapped || (answer.length >= 40 ? "glance" : "miss");
        feedback = String(data?.message || data?.lesson || data?.feedback || "").slice(
          0,
          400
        );
      } catch {
        quality = answer.length >= 40 ? "glance" : "miss";
        feedback = "Saved your defense locally while the judge was unreachable.";
      }
    }

    let next = setChallengerAnswer(board(), id, {
      playerAnswer: answer,
      answerQuality: quality,
      answerFeedback: feedback,
      answerPending: false,
    });
    const ch = next.challengers[id];
    const pathway = next.pathways[ch.pathwayId];
    ch.lamp = resolveChallengerLamp(ch, pathway, ch.lamp, next);
    const newlyCleared = !wasCleared && ch.lamp !== "red";
    if (newlyCleared) ch.willGranted = true;
    if (ch.lamp !== "red") {
      openChallengerId = null;
      roadblockDraft = "";
    } else {
      roadblockDraft = answer;
    }
    commit(next, { bill: false });
    if (newlyCleared) {
      api.grantRoadblockWill?.({
        challengerId: id,
        verdict: quality === "hit" ? "pass" : "partial",
      });
    }
    logAction({
      title: `Answered ${ch?.angle || "challenger"}`,
      reply: answer,
    });
    const judgedTone = quality === "hit" ? "green" : quality === "miss" ? "red" : "yellow";
    logAssessment({
      title: `${ch?.angle || "Challenger"} · ${quality}`,
      detail: feedback || "Judged.",
      tone: judgedTone,
    });
  }

  async function polishHow(pathwayId) {
    if (GAME.decisionsApiOnly) return;
    if (polishingPathwayIds.has(pathwayId)) return;
    const current = board();
    const pathway = current?.pathways?.[pathwayId];
    if (!pathway) return;
    const baseHow =
      editingPathwayId === pathwayId && editHowBuffer.trim()
        ? editHowBuffer.trim()
        : composePathwayHow(pathway);
    let text = baseHow;
    expandCard("pathway", pathwayId);
    expandCard("wb-pathway", pathwayId);
    polishingPathwayIds.add(pathwayId);
    api.setAiBusy?.(true);
    paint();
    try {
      if (api.coInvent) {
        try {
          const techIds = pathway.ingredients.map((i) => i.techId).filter(Boolean);
          const data = await api.coInvent("draft-how", baseHow, {
            selectedTechIds: techIds,
            inventionHow: baseHow,
            year: year(),
            place: api.getPlace?.() || "",
            pathwayInvent: true,
          });
          const proposed = String(
            data?.proposals?.inventionHow || data?.howText || data?.text || ""
          ).trim();
          if (proposed.length >= 12) text = proposed;
        } catch {
          /* keep deterministic how */
        }
      }
    } finally {
      polishingPathwayIds.delete(pathwayId);
      api.setAiBusy?.(false);
    }
    editingPathwayId = null;
    editHowBuffer = "";
    const live = board() || current;
    const next = setPathwayHow(live, pathwayId, text);
    const pw = next.pathways?.[pathwayId];
    logAction({
      title: "Pathway description updated",
      ideas: logIdeas(pw?.ingredients),
      description: text,
    });
    if (pw?.ingredients?.length === 1 && !pw.customHow) {
      const pendingNext = setIngredientTiming(next, pathwayId, pw.ingredients[0].id, {
        timingPending: true,
        timingError: null,
      });
      if (!commit(pendingNext, { bill: false })) return;
      await assessIngredientFeasibility(pathwayId, pw.ingredients[0].id);
      return;
    }
    if (!commit(next, { bill: false })) return;
    if (needsWholePathwayAssessment(board()?.pathways?.[pathwayId])) {
      await assessPathwayFeasibility(pathwayId);
      return;
    }
    const isWired = Object.values(board()?.wires || {}).some((w) => w.pathwayId === pathwayId);
    if (isWired) {
      commit(await scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) }), {
        bill: false,
      });
    }
  }

  function rollRdOnDraft(draftId) {
    const id = String(draftId || "");
    const draft = wbDrafts.find((d) => d.id === id);
    if (!draft) return false;
    if (draft.rdBoost) {
      api.flashToast?.("R&D boost is already active on this idea.");
      return false;
    }
    if (draft.timingPending || draft.timingError) {
      api.flashToast?.("Settle this idea’s feasibility check before rolling R&D.");
      return false;
    }
    const pay = api.spendRdMint?.();
    if (pay && pay.ok === false) {
      api.flashToast?.(pay.reason || "Not enough Budget or Moves for R&D.");
      return false;
    }
    const factor = rollRdFactor();
    draft.rdBoost = {
      id: `rd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      factor,
      label: "R&D",
    };
    syncTotalRdCount(board());
    api.flashToast?.(`🧪 R&D rolled ${formatRdFactor(factor)} on "${draft.title}"!`);
    appendCaptainLog({
      kind: "action",
      title: `Rolled R&D ${formatRdFactor(factor)}`,
      detail: `Applied to idea "${draft.title}".`,
    });
    persistLocalWorkbench();
    paint();
    return true;
  }

  async function rollRdOnIngredient(explicitPathwayId, explicitIngredientId) {
    const current = board();
    const pathwayId =
      explicitPathwayId || focusedPathwayId || Object.keys(current?.pathways || {})[0];
    const pw = pathwayId ? current?.pathways?.[pathwayId] : null;
    if (!pw) {
      api.flashToast?.("Create an invention or pathway in Lane 3 first.");
      return false;
    }
    const ing =
      (explicitIngredientId && pw.ingredients.find((r) => r.id === explicitIngredientId)) ||
      pw.ingredients.find((r) => !r.rdBoost) ||
      pw.ingredients[0];
    if (!ing) return false;
    if (ing.rdBoost) {
      api.flashToast?.("R&D boost is already active on this idea.");
      return false;
    }
    if (ing.timingPending || ing.timingError) {
      api.flashToast?.("Settle this idea’s feasibility check before rolling R&D.");
      return false;
    }
    const pay = api.spendRdMint?.();
    if (pay && pay.ok === false) {
      api.flashToast?.(pay.reason || "Not enough Budget or Moves for R&D.");
      return false;
    }
    const factor = rollRdFactor();
    const next = attachIngredientRd(current, pathwayId, ing.id, { factor, label: "R&D" });
    api.flashToast?.(`🧪 R&D rolled ${formatRdFactor(factor)} on "${ing.title}"!`);
    appendCaptainLog({
      kind: "action",
      title: `Rolled R&D ${formatRdFactor(factor)}`,
      detail: `Applied to "${ing.title}".`,
    });
    if (!commit(next, { bill: false })) return false;
    const livePw = board()?.pathways?.[pathwayId];
    if (livePw && needsWholePathwayAssessment(livePw)) {
      await assessPathwayFeasibility(pathwayId);
      return true;
    }
    const isWired = Object.values(board()?.wires || {}).some((w) => w.pathwayId === pathwayId);
    if (isWired) {
      commit(await scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) }), {
        bill: false,
      });
    }
    return true;
  }

  async function rollRdOnPathway(explicitPathwayId) {
    return rollRdOnIngredient(explicitPathwayId, null);
  }

  function refundArgumentSpend(pay) {
    if (!pay || pay.ok === false || pay.amount === 0) return;
    api.refundArgumentAp?.(pay);
  }

  async function submitArgument(targetOrPathwayId, rawClaim, extra = {}) {
    if (argumentBusy) return null;
    const isSpec =
      targetOrPathwayId &&
      typeof targetOrPathwayId === "object" &&
      !Array.isArray(targetOrPathwayId);
    const kind = String(
      (isSpec ? targetOrPathwayId.kind : extra.kind) || "pathway"
    );
    const claim = String(
      (isSpec && targetOrPathwayId.claim !== undefined ? targetOrPathwayId.claim : rawClaim) || ""
    ).trim();

    if (kind === "draft") {
      const draftId = String(
        (isSpec ? targetOrPathwayId.draftId : extra.draftId) || argumentTargetDraftId || ""
      ).trim();
      const draft = wbDrafts.find((d) => d.id === draftId);
      if (!draft) {
        api.flashToast?.("Choose an idea in Develop ideas before filing an argument.");
        return null;
      }
      if (draft.timingPending || draft.timingError || !draft.timingLevel) {
        api.flashToast?.("Wait for this idea’s feasibility check to finish first.");
        return null;
      }
      const earlyLocked = selectedIngredientUseCaseIds(draft, board()?.useCases).some((id) =>
        isUseCaseEarly(board()?.useCases?.[id], year())
      );
      if (earlyLocked) {
        api.flashToast?.("Unlink the future-year milestone or advance the year instead.");
        return null;
      }
      if (claim.length < 12) {
        api.flashToast?.("State a concrete demonstrated fact (at least one full sentence).");
        return null;
      }
      const pay = api.spendArgumentAp?.();
      if (pay && pay.ok === false) {
        api.flashToast?.(pay.reason || "No Moves left — advance the year or end your turn.");
        return null;
      }
      argumentBusy = true;
      argumentModalOpen = false;
      const argId = `arg-${Date.now().toString(36)}`;
      draft.arguments = Array.isArray(draft.arguments) ? draft.arguments : [];
      draft.arguments.push({
        id: argId,
        claim: claim.slice(0, 400),
        verdict: "pending",
        reason: "",
        pending: true,
      });
      persistLocalWorkbench();
      paint();
      logAction({
        title: "Filed an argument",
        detail: claim,
      });

      const assessments = {
        timings: [
          {
            tileId: draft.id,
            techId: draft.techId || draft.proposedTechId || null,
            howText: String(draft.howText || draft.title || "").slice(0, 400),
            level: draft.timingLevel,
            reason: String(draft.timingReason || "").slice(0, 400),
          },
        ],
        pathways: [],
      };

      try {
        let verdict = null;
        let reason = "";
        if (api.coInvent) {
          const data = await api.coInvent("fact-check-argument", "[Fact-check argument]", {
            claim,
            assessments,
            year: year(),
            place: api.getPlace?.() || "",
            grounding: api.getGrounding?.() || null,
          });
          if (GAME.decisionsApiOnly && (!data || data.error || data.source === "error")) {
            throw new Error(data?.message || data?.error || "Assessment unavailable — retry");
          }
          const v = String(data?.verdict || "").toLowerCase();
          if (v === "accept" || v === "reject") verdict = v;
          reason = String(data?.reason || data?.message || "").slice(0, 280);
        } else if (GAME.decisionsApiOnly) {
          throw new Error("Assessment unavailable — retry");
        } else {
          verdict = "accept";
          reason = "Accepted in offline mode.";
        }
        const liveDraft = wbDrafts.find((d) => d.id === draftId);
        if (!verdict) {
          if (liveDraft && Array.isArray(liveDraft.arguments)) {
            liveDraft.arguments = liveDraft.arguments.filter((a) => a.id !== argId);
          }
          persistLocalWorkbench();
          paint();
          refundArgumentSpend(pay);
          api.flashToast?.("Fact-check could not verify — argument removed.");
          return null;
        }
        if (liveDraft && Array.isArray(liveDraft.arguments)) {
          const entry = liveDraft.arguments.find((a) => a.id === argId);
          if (entry) {
            entry.verdict = verdict;
            entry.reason = reason;
            entry.pending = false;
          }
        }
        api.flashToast?.(
          verdict === "accept"
            ? `⚖️ Argument accepted: ${reason || "attached to idea."}`
            : `⚖️ Argument rejected: ${reason || "claim not verified."}`
        );
        logAssessment({
          title: verdict === "accept" ? "Argument accepted" : "Argument rejected",
          detail: reason,
          tone: verdict === "accept" ? "green" : "red",
        });
        persistLocalWorkbench();
        paint();
        if (verdict === "accept" && liveDraft) {
          await assessWorkbenchDraft(draftId, { keepBackcastLink: true });
        }
        return { id: argId, verdict, reason };
      } catch {
        const liveDraft = wbDrafts.find((d) => d.id === draftId);
        if (liveDraft && Array.isArray(liveDraft.arguments)) {
          liveDraft.arguments = liveDraft.arguments.filter((a) => a.id !== argId);
        }
        persistLocalWorkbench();
        paint();
        refundArgumentSpend(pay);
        api.flashToast?.("Fact-check failed — argument removed.");
        return null;
      } finally {
        argumentBusy = false;
      }
    }

    const targetPathwayId =
      String((isSpec ? targetOrPathwayId.pathwayId : targetOrPathwayId) || "").trim() ||
      focusedPathwayId ||
      Object.keys(board()?.pathways || {})[0];
    const targetIngredientId =
      kind === "ingredient"
        ? String(
            (isSpec ? targetOrPathwayId.ingredientId : extra.ingredientId) ||
              argumentTargetIngredientId ||
              ""
          ).trim()
        : null;
    const pw = targetPathwayId ? board()?.pathways?.[targetPathwayId] : null;
    if (!targetPathwayId || !pw) {
      api.flashToast?.("Create a Pathway in Lane 3 before filing an argument.");
      return null;
    }
    const ing = targetIngredientId
      ? (pw.ingredients || []).find((row) => row.id === targetIngredientId)
      : null;
    if (kind === "ingredient") {
      if (!ing) {
        api.flashToast?.("Choose an idea before filing an argument.");
        return null;
      }
      if (ing.timingPending || ing.timingError || !ing.timingLevel) {
        api.flashToast?.("Wait for this idea’s feasibility check to finish first.");
        return null;
      }
      const earlyLocked = selectedIngredientUseCaseIds(ing, board()?.useCases).some((id) =>
        isUseCaseEarly(board()?.useCases?.[id], year())
      );
      if (earlyLocked) {
        api.flashToast?.("Unlink the future-year milestone or advance the year instead.");
        return null;
      }
    }
    if (claim.length < 12) {
      api.flashToast?.("State a concrete demonstrated fact (at least one full sentence).");
      return null;
    }
    if (kind !== "ingredient") {
      const pwEff = effectiveTiming(pw, board()?.useCases, year());
      if (
        (needsWholePathwayAssessment(pw) && (pw.pathwayTiming?.pending || pw.pathwayTiming?.error)) ||
        pwEff.error ||
        pwEff.timingError
      ) {
        api.flashToast?.("Wait for this pathway’s feasibility check to finish first.");
        return null;
      }
    }
    const assessments = settledPathwayAssessments(
      board(),
      targetPathwayId,
      targetIngredientId ? { focusIngredientId: targetIngredientId } : {}
    );
    if (!assessments.timings.length && !assessments.pathways.length) {
      api.flashToast?.(
        "Wait for a timing check or plug this Pathway into a Crisis before filing an argument."
      );
      return null;
    }
    const pay = api.spendArgumentAp?.();
    if (pay && pay.ok === false) {
      api.flashToast?.(pay.reason || "No Moves left — advance the year or end your turn.");
      return null;
    }
    argumentBusy = true;
    argumentModalOpen = false;
    const argId = `arg-${Date.now().toString(36)}`;
    let next = attachArgument(
      board(),
      targetPathwayId,
      {
        id: argId,
        claim,
        verdict: "pending",
        pending: true,
      },
      targetIngredientId ? { ingredientId: targetIngredientId } : {}
    );
    commit(next, { bill: false });
    logAction({
      title: "Filed an argument",
      detail: claim,
    });

    try {
      let verdict = null;
      let reason = "";
      if (api.coInvent) {
        const data = await api.coInvent("fact-check-argument", "[Fact-check argument]", {
          claim,
          assessments,
          year: year(),
          place: api.getPlace?.() || "",
          grounding: api.getGrounding?.() || null,
        });
        if (GAME.decisionsApiOnly && (!data || data.error || data.source === "error")) {
          throw new Error(data?.message || data?.error || "Assessment unavailable — retry");
        }
        const v = String(data?.verdict || "").toLowerCase();
        if (v === "accept" || v === "reject") verdict = v;
        reason = String(data?.reason || data?.message || "").slice(0, 280);
      } else if (GAME.decisionsApiOnly) {
        throw new Error("Assessment unavailable — retry");
      } else {
        verdict = "accept";
        reason = "Accepted in offline mode.";
      }
      if (!verdict) {
        commit(removeArgument(board(), argId), { bill: false });
        refundArgumentSpend(pay);
        api.flashToast?.("Fact-check could not verify — argument removed.");
        return null;
      }
      let settled = settleArgument(board(), argId, verdict, reason);
      api.flashToast?.(
        verdict === "accept"
          ? `⚖️ Argument accepted: ${reason || (targetIngredientId ? "attached to idea." : "attached to pathway.")}`
          : `⚖️ Argument rejected: ${reason || "claim not verified."}`
      );
      logAssessment({
        title: verdict === "accept" ? "Argument accepted" : "Argument rejected",
        detail: reason,
        tone: verdict === "accept" ? "green" : "red",
      });
      if (!commit(settled, { bill: false })) return null;
      if (verdict === "accept") {
        const pwNow = board()?.pathways?.[targetPathwayId];
        if (targetIngredientId && pwNow?.ingredients?.some((r) => r.id === targetIngredientId)) {
          await assessIngredientFeasibility(targetPathwayId, targetIngredientId, {
            skipScore: true,
            skipPathwayAssess: true,
          });
        } else if (pwNow && !needsWholePathwayAssessment(pwNow)) {
          for (const row of pwNow?.ingredients || []) {
            if (row.timingLevel && row.timingLevel !== "green") {
              await assessIngredientFeasibility(targetPathwayId, row.id, {
                skipScore: true,
                skipPathwayAssess: true,
              });
            }
          }
        }
        const pwAfter = board()?.pathways?.[targetPathwayId];
        if (pwAfter && needsWholePathwayAssessment(pwAfter)) {
          await assessPathwayFeasibility(targetPathwayId, { skipScore: true });
        }
        const isWired = Object.values(board()?.wires || {}).some(
          (w) => w.pathwayId === targetPathwayId
        );
        if (isWired) {
          commit(await scoreWired(board(), { forcePathwayIds: new Set([targetPathwayId]) }), {
            bill: false,
          });
        }
      }
      return { id: argId, verdict, reason };
    } catch {
      commit(removeArgument(board(), argId), { bill: false });
      refundArgumentSpend(pay);
      api.flashToast?.("Fact-check failed — argument removed.");
      return null;
    } finally {
      argumentBusy = false;
    }
  }

  async function submitArgumentForm(form) {
    const fd = new FormData(form);
    const kind = String(fd.get("targetKind") || argumentTargetKind || "pathway");
    const claim = fd.get("claim");
    if (kind === "draft") {
      return submitArgument({
        kind: "draft",
        draftId: fd.get("draftId") || argumentTargetDraftId,
        claim,
      });
    }
    if (kind === "ingredient") {
      return submitArgument({
        kind: "ingredient",
        pathwayId: fd.get("pathwayId") || argumentTargetPathwayId,
        ingredientId: fd.get("ingredientId") || argumentTargetIngredientId,
        claim,
      });
    }
    return submitArgument(fd.get("pathwayId") || argumentTargetPathwayId, claim);
  }

  async function showCollection() {
    if (!api.isSignedIn?.()) {
      api.flashToast?.("Sign in to access your Collector Cards.");
      return;
    }
    const dlg = typeof document !== "undefined" ? document.querySelector("#collector-cards") : null;
    if (!dlg) return;
    if (
      typeof document !== "undefined" &&
      document.body &&
      dlg.parentElement &&
      dlg.parentElement !== document.body &&
      typeof document.body.appendChild === "function"
    ) {
      document.body.appendChild(dlg);
    }
    if (dlg.dataset && !dlg.dataset.backdropClose && typeof dlg.addEventListener === "function") {
      dlg.dataset.backdropClose = "1";
      dlg.addEventListener("click", (ev) => {
        if (ev.target === dlg && typeof dlg.close === "function") dlg.close();
      });
    }
    if (typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
    const list = document.querySelector("#collector-cards-list");
    const filters = document.querySelector("#collector-cards-filters");
    const empty = document.querySelector("#collector-cards-empty");
    if (!collectionCards) {
      if (filters) filters.hidden = true;
      if (empty) empty.hidden = true;
      if (list && !collectionLoad) list.textContent = "Loading…";
      if (!collectionLoad) {
        collectionLoad = Promise.resolve()
          .then(() => api.listCollectorCards?.() || [])
          .finally(() => {
            collectionLoad = null;
          });
      }
      try {
        const fetched = await collectionLoad;
        if (!api.isSignedIn?.()) {
          if (typeof dlg.close === "function") dlg.close();
          collectionCards = null;
          return;
        }
        collectionCards = Array.isArray(fetched) ? fetched : [];
      } catch {
        collectionCards = null;
        if (list) list.textContent = "";
        if (empty) {
          empty.hidden = false;
          empty.textContent = "Could not load your collection.";
        }
        return;
      }
    }
    const renderPickerContent = () => {
      paintCollectorPicker({
        list: document.querySelector("#collector-cards-list"),
        filters: document.querySelector("#collector-cards-filters"),
        empty: document.querySelector("#collector-cards-empty"),
        cards: collectionCards || [],
        techId: collectorFilterTech,
        onFilter: (nextTech) => {
          collectorFilterTech = nextTech || "all";
          renderPickerContent();
        },
        onPick: (card) => {
          if (typeof dlg.close === "function") dlg.close();
          adoptCollector(card);
        },
      });
    };
    renderPickerContent();
  }

  function adoptCollector(card) {
    if (!card?.techId) return;
    const current = board();
    const world = techById(card.techId)?.polarity || "bits";
    const milestones = collectorMilestonesForTech([card], card.techId, { world });
    const milestone = milestones[0];
    if (!milestone) return;
    if (!Array.isArray(collectionCards)) collectionCards = [];
    if (!collectionCards.some((c) => c?.id === card.id)) collectionCards.push(card);
    let next = addTechTrack(
      isPathwayBoard(current) ? current : migrateToPathwayBoard(current || {}),
      card.techId
    );
    next = dealMilestoneOn(next, card.techId, milestone);
    focusedTechId = card.techId;
    traceSelection = { type: "tech", id: card.techId };
    techModalOpen = false;
    trackFor(card.techId);
    commit(next, { bill: false });
    api.flashToast?.(
      `Added collector card: ${card.title || card.techName || techById(card.techId)?.name || card.techId}`
    );
  }

  function dropClearedSelection(pruned, removed) {
    const removedTechSet = new Set(removed.techIds);
    const removedUcSet = new Set(removed.useCaseIds);
    const removedPwSet = new Set(removed.pathwayIds);
    selectedUseCaseIds = selectedUseCaseIds.filter((id) => !removedUcSet.has(id));
    if (focusedPathwayId && removedPwSet.has(focusedPathwayId)) focusedPathwayId = null;
    if (editingPathwayId && removedPwSet.has(editingPathwayId)) {
      editingPathwayId = null;
      editHowBuffer = "";
    }
    for (const tid of removed.techIds) chartOverride.delete(tid);
    if (focusedTechId && removedTechSet.has(focusedTechId)) {
      focusedTechId = Object.keys(pruned.techTracks || {})[0] || null;
    }
    if (!traceSelection) return;
    const drop =
      (traceSelection.type === "tech" && removedTechSet.has(traceSelection.id)) ||
      (traceSelection.type === "usecase" && removedUcSet.has(traceSelection.id)) ||
      (traceSelection.type === "pathway" && removedPwSet.has(traceSelection.id));
    if (drop) traceSelection = null;
  }

  function wipeSparkBatches() {
    for (const batch of sparkBatches.values()) {
      if (!batch) continue;
      batch.ideas = [];
      batch.ids = [];
      batch.titles = [];
    }
  }

  // ── Lane 3 Innovation Workbench actions (strictly solo/local until Pathway commit) ──

  function setBoardFlow(flow) {
    const next = flow === "problem-first" ? "problem-first" : "tech-first";
    if (boardFlow === next) return false;
    boardFlow = next;
    if (next === "problem-first") {
      wbIdeateTechId = null;
    }
    wbIdeasFilter = "active";
    wbAddTechOpen = false;
    recordActivity(`Switched to ${next === "problem-first" ? "Problem-first" : "Tech-first"} view`);
    persistLocalWorkbench();
    paint();
    return true;
  }

  function toggleBoardFlow() {
    return setBoardFlow(boardFlow === "problem-first" ? "tech-first" : "problem-first");
  }

  function toggleTechHints() {
    showTechHints = !showTechHints;
    persistLocalWorkbench();
    paint();
    return showTechHints;
  }

  function pickIdeateTech(techId, opts = {}) {
    const raw = String(techId ?? "").trim();
    if (!raw || raw === "__unbound__") {
      wbIdeateTechId = null;
      wbIdeasFilter = "active";
      wbAddTechOpen = false;
      wbDraftDismissedKey = null;
      if (workbenchOpen && wbStep === "ideate" && wbMethod === "seed") {
        syncWorkbenchDraftPrefill();
      }
      persistLocalWorkbench();
      paint();
      return true;
    }
    if (!techById(raw)) return false;
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    wbIdeateTechId = raw;
    focusedTechId = raw;
    wbIdeasFilter = "active";
    wbAddTechOpen = false;
    wbDraftDismissedKey = null;
    if (opts.addToBoard && !current.techTracks?.[raw]) {
      commit(addTechTrack(current, raw), { bill: false });
    }
    if (workbenchOpen && wbStep === "ideate" && wbMethod === "seed") {
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function pickConvergenceTech(techId) {
    return pickIdeateTech(techId, { addToBoard: true });
  }

  function clearConvergencePair() {
    if (!wbIdeateTechId) return false;
    wbIdeateTechId = null;
    wbIdeasFilter = "active";
    persistLocalWorkbench();
    paint();
    return true;
  }

  function setWorkbenchIdeasFilter(filterKey) {
    const key = String(filterKey || "active").trim();
    if (!["active", "all", "plain", "unbound"].includes(key)) return false;
    wbIdeasFilter = key;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function toggleWorkbenchAddTech() {
    wbAddTechOpen = !wbAddTechOpen;
    paint();
    return wbAddTechOpen;
  }

  function pairPathwayWithTech(techId, pathwayId = null) {
    const id = String(techId || "").trim();
    if (!id || !techById(id)) return false;
    let current = board();
    if (!isPathwayBoard(current)) current = migrateToPathwayBoard(current || {});
    if (!current.techTracks?.[id]) {
      commit(addTechTrack(current, id), { bill: false });
    }
    wbIdeateTechId = id;
    focusedTechId = id;
    wbIdeasFilter = "active";
    wbAddTechOpen = false;
    if (pathwayId && board()?.pathways?.[pathwayId]) {
      wbTargetPathwayId = pathwayId;
      focusedPathwayId = pathwayId;
    }
    wbStarted = true;
    workbenchOpen = true;
    wbMethod = "seed";
    if (wbFlow === "sit" || wbFlow === "scamper") wbFlow = "quick";
    wbStep = "ideate";
    wbDiamond = "solution";
    wbDraftDismissedKey = null;
    syncWorkbenchDraftPrefill();
    persistLocalWorkbench();
    paint();
    return true;
  }

  function toggleConvergenceCollapse() {
    wbConvCollapsed = !wbConvCollapsed;
    persistLocalWorkbench();
    paint();
    return wbConvCollapsed;
  }

  function openWorkbenchForCrisis(crisisId) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const cid = String(crisisId || "");
    const crisis = current.crises?.[cid];
    wbStarted = true;
    workbenchOpen = true;
    wbFlow = "double-diamond";
    wbMethod = "seed";
    wbStep = "discover";
    wbDiamond = "problem";
    wbAddTechOpen = false;
    if (crisis) {
      const clueId = `clue:crisis:${crisis.id}`;
      wbCluesTouched = true;
      if (!wbSelectedClueIds.includes(clueId)) {
        wbSelectedClueIds = [clueId, ...wbSelectedClueIds].slice(0, 12);
      }
      if (crisis.name) wbScarcityTyped = false;
      wbScarcityFocus = crisis.name || wbScarcityFocus;
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function commitProposedTech(pathwayId, ingredientId, overrideTechId = null) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const pw = current.pathways?.[pathwayId];
    const ing = pw?.ingredients?.find((r) => r.id === ingredientId);
    if (!ing) return false;
    const targetTechId = String(overrideTechId || ing.proposedTechId || "");
    if (!targetTechId || !techById(targetTechId)) return false;

    const gate = gateTech(current, targetTechId, ing.collectorCardId || null);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(targetTechId, gate.error);
      return false;
    }
    const res = commitProposedIngredientTech(current, pathwayId, ingredientId, targetTechId);
    if (!res.ok) return false;
    focusedTechId = targetTechId;
    focusedPathwayId = pathwayId;
    const ok = commit(res.board, { bill: true });
    if (!ok) return false;
    if (ing.timingPending) {
      assessIngredientFeasibility(pathwayId, ingredientId, {
        keepBackcastLink: Boolean(ing.linkedMilestoneId && ing.needsTimingAssess),
      }).catch((e) => console.warn(e));
      return true;
    }
    const isWired = Object.values(res.board.wires || {}).some((w) => w.pathwayId === pathwayId);
    if (isWired) {
      scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) })
        .then((scored) => commit(scored, { bill: false }))
        .catch((e) => console.warn(e));
    }
    return true;
  }

  function openWorkbench(opts = {}) {
    const canRemix = hasConcreteRemixTarget(board());
    workbenchOpen = true;
    wbAddTechOpen = false;
    if (
      opts.step &&
      ["picker", "discover", "define", "ideate", "deliver"].includes(opts.step)
    ) {
      wbStep = opts.step;
      if (opts.flow && ["quick", "double-diamond", "sit", "scamper"].includes(opts.flow)) {
        if ((opts.flow === "sit" || opts.flow === "scamper") && !canRemix) {
          wbFlow = "quick";
          wbMethod = "seed";
        } else {
          wbFlow = opts.flow;
          if (opts.flow === "sit" || opts.flow === "scamper") wbMethod = opts.flow;
        }
      }
      wbDiamond =
        wbStep === "discover" || wbStep === "define" ? "problem" : "solution";
    } else if (opts.diamond === "problem") {
      wbFlow = "double-diamond";
      wbMethod = "seed";
      wbDiamond = "problem";
      wbStep = wbHmwLocked ? "define" : "discover";
    } else if (opts.method && ["seed", "sit", "scamper"].includes(opts.method)) {
      const targetMethod =
        (opts.method === "sit" || opts.method === "scamper") && !canRemix
          ? "seed"
          : opts.method;
      wbMethod = targetMethod;
      wbFlow =
        targetMethod === "sit"
          ? "sit"
          : targetMethod === "scamper"
            ? "scamper"
            : wbFlow === "double-diamond"
              ? "double-diamond"
              : "quick";
      wbDiamond = "solution";
      wbStep = "ideate";
    } else if (opts.diamond === "solution") {
      wbDiamond = "solution";
      wbStep = wbStep === "deliver" ? "deliver" : "ideate";
    } else {
      wbStep = "picker";
      wbDiamond = "problem";
    }
    if (wbStep !== "picker") wbStarted = true;
    if ((wbMethod === "sit" || wbMethod === "scamper") && !canRemix) {
      wbMethod = "seed";
      wbFlow = "quick";
    }
    if (wbStep === "ideate") {
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function openWorkbenchPicker() {
    workbenchOpen = true;
    wbStep = "picker";
    wbAddTechOpen = false;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function openWorkbenchFromLane() {
    const current = board();
    const selUcs = selectedIds()
      .map((id) => current?.useCases?.[id])
      .filter(Boolean);
    if (selUcs.length > 0 && selUcs[0]?.techId) {
      const ucTech = selUcs[0].techId;
      const curActive = resolveActiveIdeateTechId(current, focusedTechId);
      if (curActive !== ucTech) {
        wbIdeateTechId = ucTech;
        focusedTechId = ucTech;
        wbIdeasFilter = "active";
      }
    }
    if (!wbStarted && wbDrafts.length === 0) {
      return openWorkbenchPicker();
    }
    wbStarted = true;
    workbenchOpen = true;
    wbAddTechOpen = false;
    if (wbStep !== "discover" && wbStep !== "define" && wbStep !== "ideate") {
      wbStep = "ideate";
    }
    wbDiamond = wbStep === "discover" || wbStep === "define" ? "problem" : "solution";
    if ((wbMethod === "sit" || wbMethod === "scamper") && !hasConcreteRemixTarget(current)) {
      wbMethod = "seed";
      wbFlow = "quick";
    }
    if (wbStep === "ideate") {
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function openPathwayDetail(pathwayId) {
    const id = String(pathwayId || "").trim();
    if (!id || !board()?.pathways?.[id]) return false;
    focusedPathwayId = id;
    wbTargetPathwayId = id;
    wbStarted = true;
    workbenchOpen = true;
    wbStep = "deliver";
    wbDiamond = "solution";
    wbAddTechOpen = false;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function chooseWorkbenchFlow(flowId) {
    const id = String(flowId || "");
    if (!["quick", "double-diamond", "sit", "scamper"].includes(id)) return false;
    if ((id === "sit" || id === "scamper") && !hasConcreteRemixTarget(board())) {
      api.flashToast?.(
        `Create a concrete Idea first to remix with ${id === "sit" ? "SIT" : "SCAMPER"}.`
      );
      return false;
    }
    wbStarted = true;
    workbenchOpen = true;
    wbFlow = id;
    wbMethod = id === "sit" ? "sit" : id === "scamper" ? "scamper" : "seed";
    wbStep = id === "double-diamond" ? "discover" : "ideate";
    wbDiamond = wbStep === "discover" ? "problem" : "solution";
    wbAddTechOpen = false;
    if (wbStep === "ideate") {
      syncWorkbenchDraftPrefill({ force: id === "sit" || id === "scamper" });
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function setWorkbenchStep(stepId) {
    const id = String(stepId || "");
    if (!["picker", "discover", "define", "ideate", "deliver"].includes(id)) return false;
    if (id === "deliver" && Object.keys(board()?.pathways || {}).length === 0) {
      api.flashToast?.("Start at least one Pathway from an idea before delivering & scoring.");
      return false;
    }
    if ((id === "discover" || id === "define") && wbFlow !== "double-diamond") {
      wbFlow = "double-diamond";
      wbMethod = "seed";
    }
    if (id !== "picker") wbStarted = true;
    workbenchOpen = true;
    wbStep = id;
    wbDiamond = id === "discover" || id === "define" ? "problem" : "solution";
    wbAddTechOpen = false;
    if (wbStep === "ideate") {
      if ((wbMethod === "sit" || wbMethod === "scamper") && !hasConcreteRemixTarget(board())) {
        wbMethod = "seed";
        wbFlow = "quick";
      }
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function selectRoadblock(id) {
    const current = board();
    const roadblock = current?.challengers?.[id];
    if (!roadblock) return false;
    openChallengerId = id;
    const crisisId = roadblock.crisisId || current?.wires?.[roadblock.wireId]?.crisisId;
    if (crisisId) expandCard("crisis", crisisId);
    roadblockDraft = roadblock.playerAnswer || "";
    recordActivity(`Opened ${roadblock.angle || "roadblock"} question`);
    return true;
  }

  function closeWorkbench() {
    workbenchOpen = false;
    wbAddTechOpen = false;
    paint();
    return true;
  }

  function toggleWorkbench() {
    return workbenchOpen ? closeWorkbench() : openWorkbenchFromLane();
  }

  function setWorkbenchDiamond(diamond) {
    if (diamond !== "problem" && diamond !== "solution") return false;
    wbDiamond = diamond;
    if (diamond === "problem") {
      wbFlow = "double-diamond";
      wbMethod = "seed";
      wbStep = wbStep === "define" ? "define" : "discover";
    } else if (wbStep === "picker" || wbStep === "discover" || wbStep === "define") {
      wbStep = "ideate";
      syncWorkbenchDraftPrefill();
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function setWorkbenchMethod(method) {
    if (!["seed", "sit", "scamper"].includes(method)) return false;
    if ((method === "sit" || method === "scamper") && !hasConcreteRemixTarget(board())) {
      api.flashToast?.(
        `Create a concrete Idea first to remix with ${method === "sit" ? "SIT" : "SCAMPER"}.`
      );
      return false;
    }
    wbMethod = method;
    wbFlow =
      method === "sit"
        ? "sit"
        : method === "scamper"
          ? "scamper"
          : wbFlow === "double-diamond"
            ? "double-diamond"
            : "quick";
    wbDiamond = "solution";
    wbStep = "ideate";
    syncWorkbenchDraftPrefill({ force: method === "sit" || method === "scamper" });
    persistLocalWorkbench();
    paint();
    return true;
  }

  function pickWorkbenchScarcity(label) {
    const clean = String(label || "").trim().slice(0, 140);
    wbScarcityTyped = false;
    wbScarcityFocus = wbScarcityFocus === clean ? "" : clean;
    persistLocalWorkbench();
    paint();
    return wbScarcityFocus;
  }

  function toggleDiscoveryClue(clueId) {
    const id = String(clueId || "").trim();
    if (!id) return false;
    const current = board();
    const mission = api.getMission?.() || {};
    const crises = Object.values(current?.crises || {});
    if (!wbCluesTouched) {
      const defaults = resolveDiscoveryContext(current, mission, crises).selectedIds;
      wbSelectedClueIds = [...defaults];
      wbCluesTouched = true;
    }
    if (wbSelectedClueIds.includes(id)) {
      wbSelectedClueIds = wbSelectedClueIds.filter((x) => x !== id);
    } else {
      wbSelectedClueIds = [...wbSelectedClueIds, id];
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function addPlayerDiscoveryInsight(rawText) {
    const root = rootEl();
    const liveEl = root?.querySelector?.("[data-role='wb-discovery-input']");
    if (liveEl && typeof liveEl.value === "string") wbDiscoveryInput = liveEl.value;
    const text = String(rawText ?? wbDiscoveryInput ?? "").trim();
    if (text.length < 6) {
      api.flashToast?.("Write a short observation about what is stuck, scarce, or mistrusted here.");
      return null;
    }
    const current = board();
    const mission = api.getMission?.() || {};
    const crises = Object.values(current?.crises || {});
    if (!wbCluesTouched) {
      wbSelectedClueIds = [...resolveDiscoveryContext(current, mission, crises).selectedIds];
      wbCluesTouched = true;
    }
    const id = `clue:player-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const title = wordClip(text.split(/[.!?]/)[0].trim(), 64) || "Field insight";
    const clue = {
      id,
      kind: "insight",
      author: "player",
      badge: "✍️ Your Insight",
      title,
      cleanTitle: title,
      detail: text.slice(0, 240),
    };
    wbCustomClues = [clue, ...wbCustomClues].slice(0, 12);
    if (!wbSelectedClueIds.includes(id)) {
      wbSelectedClueIds = [id, ...wbSelectedClueIds];
    }
    wbDiscoveryInput = "";
    persistLocalWorkbench();
    paint();
    return clue;
  }

  function removeCustomClue(clueId) {
    const id = String(clueId || "");
    const before = wbCustomClues.length;
    wbCustomClues = wbCustomClues.filter((c) => c.id !== id);
    wbSelectedClueIds = wbSelectedClueIds.filter((x) => x !== id);
    if (wbCustomClues.length === before) return false;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function mayShareSuggestions() {
    return api.sharedDeal && !GAME.decisionsApiOnly && !api.isTutorial?.();
  }

  // An authored clue ID is meaningful only for the actual authored row.
  // Never turn a custom note (including a local fallback) into an ID selector.
  function clueSelectors(discovery) {
    const refs = discovery.selectedClues.map(c => c.removable ? ideaItemRef(c.itemRef) : c.id);
    return refs.length <= 6 && refs.every(Boolean) && new Set(refs.map(r => JSON.stringify(r))).size === refs.length
      ? refs : null;
  }

  function lensSelection(ctx, { discovery, seed, selectedUcs = [] }) {
    const { method, lenses, techIds } = ctx;
    const selection = { method, flow: boardFlow, techIds, lenses };
    const crises = Object.values(board().crises || {});
    if (lenses.length > 4 || ctx.scarcity !== (crises[0]?.name || "") ||
        (method !== "discover" && wbScarcityTyped && wbScarcityFocus)) return null;
    // The server builds its own exclusions for More. Never pass personal
    // titles, private generations, or an unverified predecessor as exclusions.
    if (method === "discover") {
      return wbCustomClues.slice(0, 10).every(c => ideaItemRef(c.itemRef)) ? selection : null;
    }
    if (method === "define") {
      if (!wbAiHmwOptions.every(o => ideaItemRef(o.itemRef))) return null;
      const clueRefs = clueSelectors(discovery);
      return clueRefs ? { ...selection, clueRefs } : null;
    }
    if (wbDraftUserEdited || wbDrafts.slice(0, 12).some(d => !ideaItemRef(d.itemRef))) return null;
    if (ctx.hmwBrief) {
      if (!wbHmwBriefRef) return null;
      selection.briefRef = wbHmwBriefRef;
      if (typeof wbHmwBriefRef === "string") {
        const frame = resolveDiscoveryContext(board(), api.getMission?.() || {}, crises);
        const clueRefs = clueSelectors(frame);
        if (!clueRefs || !frame.hmwCandidates.some(row => row.id === wbHmwBriefRef && row.howText === ctx.hmwBrief)) return null;
        selection.clueRefs = clueRefs;
      }
    }
    if (method === "seed") {
      if (!techIds.length && !ctx.problemFirst) return null;
    } else {
      if (seed?.kind !== "draft" || ctx.challengerAngle || ctx.challengerQuestion) return null;
      const draft = wbDrafts.find(d => d.id === seed.id);
      const seedRef = ideaItemRef(draft?.itemRef);
      if (!seedRef || draft.author !== "ai" || draft.title !== seed.title || draft.howText !== seed.howText ||
          (draft.techId && draft.techId !== techIds[0])) return null;
      selection.seedRef = seedRef;
    }
    if (selectedUcs.length) {
      if (!techIds.length || selectedUcs.length > 12) return null;
      const track = trackFor(techIds[0]);
      selection.useCases = [];
      for (const uc of selectedUcs) {
        if (uc.techId !== techIds[0] || uc.collectorCardId || !uc.milestoneId || uc.id.length > 120) return null;
        const ms = track.milestones.find(row => row.id === uc.milestoneId);
        const original = ms?.useCases?.find(row => row.id === uc.id);
        if (!original || original.title.slice(0, 80) !== uc.title) return null;
        selection.useCases.push({ id: uc.id, techId: uc.techId, milestoneId: uc.milestoneId });
      }
    }
    return selection;
  }

  async function requestLens(ctx, prompt, signal, inputs = {}) {
    if (!currentDelivery(signal) || api.canEditBoard?.() === false) return [];
    const selection = mayShareSuggestions() && lensSelection(ctx, inputs);
    if (selection) {
      // Each button is a deliberate deal. With no accepted predecessor the
      // private cursor opens page one; failed attempts don't advance it.
      try {
        const data = await api.sharedDeal({ operation: `workbench-lens/${ctx.method}`, selection, more: true, signal });
        if (!currentDelivery(signal) || api.canEditBoard?.() === false) return [];
        if (data?.privateDelivery) return sanitizeWorkbenchDrafts(data.ideas, ctx);
        if (data !== null) {
          const count = ["sit", "scamper"].includes(ctx.method) ? ctx.lenses.length : 3;
          return sharedIdeaCards(data, rows => sanitizeWorkbenchDrafts(rows, ctx), count);
        }
      } catch {
        if (currentDelivery(signal)) api.flashToast?.("Could not load suggestions. Please try again.");
        return [];
      }
    }
    let cards = [];
    if (api.coInvent) {
      try {
        const data = await api.coInvent("workbench-lens", prompt, ctx);
        cards = sanitizeWorkbenchDrafts(data?.ideas, ctx);
      } catch { /* private/local play retains its existing fallback */ }
    }
    return cards.length ? cards : localWorkbenchLensDrafts(ctx);
  }

  function finishLens(signal) {
    if (!currentDelivery(signal)) return;
    wbLensBusy = false;
    wbBusyKind = null;
    api.setAiBusy?.(false);
    api.onCreateIdle?.();
    paint();
  }

  async function dealDiscoveryInsightsAi() {
    syncWorkbenchScope();
    if (wbLensBusy || createBusy || api.canEditBoard?.() === false) return [];
    const signal = deliveryController.signal;
    const current = board();
    if (!isPathwayBoard(current)) return [];
    const mission = api.getMission?.() || {};
    const place = api.getPlace?.() || mission.place || "";
    const y = year();
    const crises = Object.values(current.crises || {});
    const ctx = {
      method: "discover",
      lenses: ["discover"],
      techIds: [],
      scarcity: crises[0]?.name || "",
      stakeholder: mission.stakeholder || "",
      avoidTitles: wbCustomClues.map((c) => c.title).slice(0, 10),
      year: y,
      place,
    };
    wbLensBusy = true;
    wbBusyKind = "discover";
    api.setAiBusy?.(true);
    paint();
    try {
      const cards = await requestLens(ctx, "[Workbench discover]", signal);
      if (!cards.length || !currentDelivery(signal) || year() !== y) return [];
      const stamp = Date.now().toString(36);
      const created = cards.map((c, idx) => ({
        id: `clue:ai-${stamp}-${idx}`,
        kind: "insight",
        author: "ai",
        badge: c.lensLabel || "🔍 Hidden Tension",
        title: c.title,
        cleanTitle: c.title,
        detail: c.howText,
        ...ideaProvenance(c),
      }));
      if (!wbCluesTouched) {
        wbSelectedClueIds = [...resolveDiscoveryContext(current, mission, crises).selectedIds];
        wbCluesTouched = true;
      }
      wbCustomClues = [...created, ...wbCustomClues].slice(0, 12);
      if (created[0] && !wbSelectedClueIds.includes(created[0].id)) {
        wbSelectedClueIds = [created[0].id, ...wbSelectedClueIds];
      }
      persistLocalWorkbench();
      return created;
    } finally {
      finishLens(signal);
    }
  }

  // Only the selected button supplies provenance. Typing the same words, or
  // selecting a local suggestion derived from personal notes, remains private.
  function frameRef(id, text) {
    if (!id) return null;
    const current = board();
    const discovery = resolveDiscoveryContext(current, api.getMission?.() || {}, Object.values(current.crises || {}));
    const chosen = discovery.hmwCandidates.find(row => row.id === id && row.howText === text);
    if (!chosen) return null;
    return id.startsWith("hmw-ai-") ? ideaItemRef(chosen.itemRef) : id;
  }

  function pickHmwCandidate(text, id) {
    const clean = String(text || "").trim().slice(0, 280);
    if (!clean) return false;
    const ref = frameRef(id, clean);
    const alreadyChosen = wbHmwBrief.trim().toLowerCase() === clean.toLowerCase() &&
      (!ref || JSON.stringify(ref) === JSON.stringify(wbHmwBriefRef));
    wbHmwBriefRef = alreadyChosen ? null : ref;
    if (alreadyChosen) {
      wbHmwBrief = "";
      wbHmwLocked = false;
    } else {
      wbHmwBrief = clean;
    }
    persistLocalWorkbench();
    paint();
    return !alreadyChosen;
  }

  function removeHmwOption(id, text) {
    const cleanId = String(id || "").trim();
    const cleanText = String(text || "").trim();
    const normText = cleanText.toLowerCase();
    if (!cleanId && !normText) return false;

    wbAiHmwOptions = wbAiHmwOptions.filter((o) => {
      if (cleanId && o.id === cleanId) return false;
      if (normText && String(o.howText || "").trim().toLowerCase() === normText) return false;
      return true;
    });
    if (normText && !wbDismissedHmwKeys.includes(normText)) {
      wbDismissedHmwKeys = [normText, ...wbDismissedHmwKeys].slice(0, 24);
    } else if (!normText && cleanId && !cleanId.startsWith("hmw-ai-")) {
      const idKey = `id:${cleanId}`;
      if (!wbDismissedHmwKeys.includes(idKey)) {
        wbDismissedHmwKeys = [idKey, ...wbDismissedHmwKeys].slice(0, 24);
      }
    }
    if (normText && wbHmwBrief.trim().toLowerCase() === normText) {
      wbHmwBriefRef = null;
      wbHmwBrief = "";
      wbHmwLocked = false;
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function restoreDismissedHmw() {
    if (!wbDismissedHmwKeys.length) return false;
    wbDismissedHmwKeys = [];
    persistLocalWorkbench();
    paint();
    return true;
  }

  async function dealHmwOptionsAi() {
    syncWorkbenchScope();
    if (wbLensBusy || createBusy || api.canEditBoard?.() === false) return [];
    const signal = deliveryController.signal;
    const current = board();
    if (!isPathwayBoard(current)) return [];
    const mission = api.getMission?.() || {};
    const place = api.getPlace?.() || mission.place || "";
    const y = year();
    const crises = Object.values(current.crises || {});
    const discovery = resolveDiscoveryContext(current, mission, crises);
    const ctx = {
      method: "define",
      lenses: ["define"],
      techIds: [],
      scarcity: wbScarcityFocus || crises[0]?.name || "",
      stakeholder: mission.stakeholder || "",
      discoveryNotes: discovery.selectedClues.map((c) => `${c.title}: ${c.detail}`),
      avoidTitles: wbAiHmwOptions.map((o) => o.howText).slice(0, 8),
      year: y,
      place,
    };
    wbLensBusy = true;
    wbBusyKind = "define";
    api.setAiBusy?.(true);
    paint();
    try {
      const cards = await requestLens(ctx, "[Workbench define]", signal, { discovery });
      if (!cards.length || !currentDelivery(signal) || year() !== y) return [];
      const stamp = Date.now().toString(36);
      const added = cards.map((c, idx) => ({
        id: `hmw-ai-${stamp}-${idx}`,
        tag: c.title || "AI Framed Brief",
        howText: c.howText.slice(0, c.itemRef ? 280 : 240),
        ...ideaProvenance(c),
      }));
      const addedKeys = new Set(added.map((a) => a.howText.trim().toLowerCase()));
      wbDismissedHmwKeys = wbDismissedHmwKeys.filter((k) => !addedKeys.has(k));
      wbAiHmwOptions = [...added, ...wbAiHmwOptions].slice(0, 6);
      if (!wbHmwBrief.trim() && added[0]?.howText) {
        wbHmwBrief = added[0].howText;
        wbHmwBriefRef = ideaItemRef(added[0].itemRef);
      }
      persistLocalWorkbench();
      return added;
    } finally {
      finishLens(signal);
    }
  }

  function lockHmwAndIdeate(rawText) {
    const root = rootEl();
    const liveEl = root?.querySelector?.("[data-role='wb-hmw-input']");
    if (rawText != null) wbHmwBriefRef = null;
    if (liveEl && typeof liveEl.value === "string") {
      if (liveEl.value !== wbHmwBrief) wbHmwBriefRef = null;
      wbHmwBrief = liveEl.value.slice(0, 280);
    }
    let brief = String(rawText ?? wbHmwBrief ?? "").trim();
    if (!brief) {
      const current = board();
      const mission = api.getMission?.() || {};
      const crises = Object.values(current?.crises || {});
      const top = resolveDiscoveryContext(current, mission, crises).hmwCandidates[0];
      brief = top?.howText.trim() || "";
      wbHmwBriefRef = frameRef(top?.id, brief);
    }
    if (!brief) return false;
    wbHmwBrief = brief.slice(0, 280);
    wbHmwLocked = true;
    wbDiamond = "solution";
    wbStep = "ideate";
    syncWorkbenchDraftPrefill();
    persistLocalWorkbench();
    paint();
    return true;
  }

  function clearHmwBrief() {
    wbHmwBriefRef = null;
    wbHmwBrief = "";
    wbHmwLocked = false;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function selectSitLens(lensId) {
    if (!SIT_LENSES.some((l) => l.id === lensId)) return false;
    wbSitLens = lensId;
    wbDiamond = "solution";
    persistLocalWorkbench();
    paint();
    return true;
  }

  function toggleScamperLetter(letter) {
    const id = String(letter || "").toUpperCase();
    if (!SCAMPER_LENSES.some((l) => l.id === id)) return false;
    if (wbScamperLetters.includes(id)) {
      if (wbScamperLetters.length > 1) {
        wbScamperLetters = wbScamperLetters.filter((l) => l !== id);
      }
    } else if (wbScamperLetters.length >= 3) {
      wbScamperLetters = [...wbScamperLetters.slice(1), id];
    } else {
      wbScamperLetters = [...wbScamperLetters, id];
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function pickTop3Scamper() {
    const current = board();
    const seed = resolveEffectiveRemixSeed(
      current,
      Object.values(current?.useCases || {}),
      Object.values(current?.pathways || {}).map((pw) => ({
        ...pw,
        title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + "),
        howText: composePathwayHow(pw),
      })),
      focusedTechId
    );
    const targetPw = current?.pathways?.[wbTargetPathwayId || focusedPathwayId];
    const hasBridgeGap = targetPw
      ? needsBridgeWarning(targetPw, enforceWorlds())
      : false;
    wbScamperLetters = recommendedScamperForSeed({
      challengerAngle: seed?.challengerAngle || null,
      seedText: seed?.howText || "",
      world: seed?.world || "",
      hasBridgeGap,
    });
    persistLocalWorkbench();
    paint();
    return [...wbScamperLetters];
  }

  function selectRemixSeedByKey(key) {
    const raw = String(key || "");
    const [kind, ...rest] = raw.split(":");
    const targetId = rest.join(":");
    const current = board();
    const fallbackTechId = boardFlow === "problem-first" ? null : focusedTechId;
    if (kind === "draft") {
      const d = wbDrafts.find((row) => row.id === targetId);
      if (!d) return false;
      wbRemixSeed = {
        kind: "draft",
        id: d.id,
        title: d.title,
        howText: d.howText,
        techId: d.techId || (ingredientHasUncommittedTech(d) ? null : fallbackTechId),
        techStatus: ingredientTechStatus(d),
        world: d.world || "bits",
      };
    } else if (kind === "pathway") {
      const pw = current?.pathways?.[targetId];
      if (!pw) return false;
      const ing = pw.ingredients?.[0];
      wbRemixSeed = {
        kind: "pathway",
        id: pw.id,
        title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + ") || "Pathway",
        howText: composePathwayHow(pw),
        techId: ing?.techId || (ingredientHasUncommittedTech(ing) ? null : fallbackTechId),
        techStatus: ingredientTechStatus(ing),
        world: ing?.world || "bits",
      };
    } else {
      return false;
    }
    if (wbMethod === "sit" || wbMethod === "scamper") {
      syncWorkbenchDraftPrefill({ force: true });
    }
    paint();
    return true;
  }

  function remixInWorkbench(sourceKind, sourceId, targetMethod = "sit") {
    const method = targetMethod === "scamper" ? "scamper" : "sit";
    if (!selectRemixSeedByKey(`${sourceKind}:${sourceId}`)) return false;
    wbStarted = true;
    workbenchOpen = true;
    wbFlow = method;
    wbStep = "ideate";
    wbDiamond = "solution";
    wbMethod = method;
    wbAddTechOpen = false;
    if (method === "scamper") {
      wbScamperLetters = recommendedScamperForSeed({ seedText: wbRemixSeed?.howText || "" });
    }
    syncWorkbenchDraftPrefill({ force: true });
    persistLocalWorkbench();
    paint();
    return true;
  }

  function remixRoadblockInWorkbench(challengerId) {
    const current = board();
    const ch = current?.challengers?.[challengerId];
    if (!ch) return false;
    const pw = current?.pathways?.[ch.pathwayId];
    const ing = pw?.ingredients?.[0];
    const angle = String(ch.angle || "stakeholder").toLowerCase();
    const guide = CHALLENGER_LENS_MAP[angle] || CHALLENGER_LENS_MAP.stakeholder;
    wbRemixSeed = {
      kind: "roadblock",
      id: ch.id,
      pathwayId: ch.pathwayId,
      title:
        pw?.ingredients?.map((i) => i.title).slice(0, 2).join(" + ") || "Blocked Pathway",
      howText: pw ? composePathwayHow(pw) : "",
      techId: ing?.techId || (boardFlow === "problem-first" || ingredientHasUncommittedTech(ing) ? null : focusedTechId),
      techStatus: ingredientTechStatus(ing),
      world: ing?.world || "bits",
      challengerAngle: angle,
      challengerQuestion: ch.question || ch.speech || "",
    };
    wbScamperLetters = [...guide.scamper];
    wbSitLens = guide.sit;
    wbStarted = true;
    wbFlow = "scamper";
    wbMethod = "scamper";
    wbStep = "ideate";
    wbDiamond = "solution";
    wbAddTechOpen = false;
    openChallengerId = null;
    workbenchOpen = true;
    syncWorkbenchDraftPrefill({ force: true });
    persistLocalWorkbench();
    paint();
    return true;
  }

  function addPlayerWorkbenchDraft(opts = {}) {
    const root = rootEl();
    const liveTitle = root?.querySelector?.("[data-role='wb-draft-title']");
    const liveText = root?.querySelector?.("[data-role='wb-draft-text']");
    if (liveTitle && typeof liveTitle.value === "string") wbDraftTitle = liveTitle.value;
    if (liveText && typeof liveText.value === "string") wbDraftText = liveText.value;

    const text = String(opts.howText ?? wbDraftText ?? "").trim();
    if (text.length < 10) {
      api.flashToast?.(
        opts.emptyHint || "Write at least one concrete sentence describing how this idea works."
      );
      return null;
    }

    const current = board();
    const isProblemFirst = boardFlow === "problem-first";
    const activeTechId = resolveActiveIdeateTechId(current, focusedTechId);
    const techSelectedUcs = selectedUseCasesForTech(current, activeTechId);
    const ids = selectedIds();
    const draftTechId = opts.techId === undefined ? wbDraftTechId : null;
    const preferredTechId = draftTechId ?? opts.techId;
    let techId = preferredTechId ?? null;
    let secondaryTechId = opts.secondaryTechId !== undefined ? opts.secondaryTechId : null;
    let world = opts.world || null;
    let lens = wbMethod;
    let lensLabel = "✍️ Your Idea";
    let useCaseIds = Array.isArray(opts.useCaseIds) ? [...opts.useCaseIds] : [];
    let collectorCardId = null;

    let techStatus = null;
    if ((wbMethod === "sit" || wbMethod === "scamper") && preferredTechId === undefined) {
      const seed = resolveEffectiveRemixSeed(
        current, Object.values(current?.useCases || {}), Object.values(current?.pathways || {}),
        focusedTechId
      );
      const unbound = isProblemFirst || ingredientHasUncommittedTech(seed);
      techId = seed?.techId || activeTechId || (unbound ? null : focusedTechId);
      world = seed?.world || null;
      lens = wbMethod === "sit" ? wbSitLens : wbScamperLetters[0] || "S";
      lensLabel = `${formatLensBadge(wbMethod, lens)} · Yours`;
      techStatus = techId ? "committed" : unbound ? "unbound" : "plain";
    } else if (preferredTechId === undefined) {
      if (activeTechId) {
        techId = activeTechId;
        useCaseIds = techSelectedUcs.map((u) => u.id);
        world = techSelectedUcs[0]?.world || techById(techId)?.polarity || null;
        collectorCardId = techSelectedUcs[0]?.collectorCardId || null;
        techStatus = "committed";
      } else if (isProblemFirst) {
        techId = null;
        world = "split";
        useCaseIds = techSelectedUcs.map((u) => u.id);
        techStatus = "unbound";
      } else {
        techId = null;
        world = "plain";
        techStatus = "plain";
      }
      lens = "seed";
      lensLabel = techStatus === "unbound" ? "🧭 Problem Idea · Yours" : "💡 Seed · Yours";
    } else {
      if (draftTechId) {
        useCaseIds = ids.filter((id) => current?.useCases?.[id]?.techId === draftTechId);
        const linkedUseCase = current?.useCases?.[useCaseIds[0]];
        world = linkedUseCase?.world || world;
        collectorCardId = linkedUseCase?.collectorCardId || null;
      }
      techStatus =
        opts.techStatus ||
        (techId ? "committed" : opts.world === "plain" ? "plain" : "unbound");
    }

    const rawTitle = String(opts.title ?? wbDraftTitle ?? "").trim();
    const title =
      rawTitle.slice(0, 72) ||
      wordClip(text.split(/[.!?]/)[0].trim(), 52) ||
      "Local idea";

    const ideaId = `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const initialArtUrl = opts.artUrl || null;
    const source = applyingWishFirst && opts.skipAutoAssess ? ideaProvenance(opts) : {};
    const needArt = Boolean(canPaintCard(source) && !GAME.decisionsApiOnly && !initialArtUrl);
    const author = opts.author === "ai" ? "ai" : "player";
    const y = year();
    const localTiming =
      author === "ai" && !GAME.decisionsApiOnly
        ? parseFeasibilityResult(null, text, techId || null, y)
        : null;
    const initialTiming =
      author === "ai" && localTiming
        ? {
            timingLevel: localTiming.timingLevel,
            timingPct: localTiming.timingPct,
            timingReason: localTiming.timingReason,
            timingReasonCode: null,
            timingError: null,
            timingPending: false,
            needsTimingAssess: Boolean(api.coInvent),
          }
        : unsettledInventionTiming();
    const idea = {
      id: ideaId,
      method: opts.method || wbMethod,
      lens,
      lensLabel: opts.lensLabel || lensLabel,
      author,
      title,
      howText: text.slice(0, 1200),
      techId,
      techStatus,
      secondaryTechId: secondaryTechId && secondaryTechId !== techId ? secondaryTechId : null,
      useCaseIds,
      world: normalizeWorkbenchWorld(world, techId),
      eases: String(opts.eases ?? wbScarcityFocus ?? "").slice(0, 60),
      imagePrompt: text.slice(0, 400),
      artUrl: initialArtUrl,
      ...source,
      artId: null,
      artPending: needArt,
      ...initialTiming,
      rdBoost: null,
      collectorCardId,
      seedLabel: wbRemixSeed?.title ? `From ${wbRemixSeed.title}` : "",
    };

    wbDrafts = [idea, ...wbDrafts].slice(0, WORKBENCH_IDEA_CAP);
    wbStarted = true;
    const savedBucket = ideaBucketOf(idea);
    if (wbIdeasFilter !== "all") {
      if (savedBucket === "plain") wbIdeasFilter = "plain";
      else if (savedBucket === "unbound") wbIdeasFilter = activeTechId ? "unbound" : "active";
      else if (wbIdeasFilter === "plain" || wbIdeasFilter === "unbound") wbIdeasFilter = "active";
    }
    wbDraftDismissedKey = wbDraftAutoKey;
    wbDraftTitle = "";
    wbDraftText = "";
    wbDraftTechId = null;
    wbDraftAutoKey = null;
    wbDraftUserEdited = false;
    wbDiamond = "solution";
    persistLocalWorkbench();
    paint();
    // Callers that await their own check (Wish-First) pass skipAutoAssess so a
    // second in-flight response cannot overwrite the draft they already acted on.
    if (author !== "ai" && !opts.skipAutoAssess) {
      void assessWorkbenchDraft(idea.id).catch((e) => console.warn("[assess-idea]", e));
    }
    if (needArt) {
      void fetchArtForWorkbenchIdeas([idea]);
    }
    return idea;
  }

  async function fetchArtForWorkbenchIdeas(ideas) {
    if (!Array.isArray(ideas) || !ideas.length) return;
    const signal = deliveryController.signal;
    const place = api.getPlace?.() || "";
    const y = year();
    for (const row of ideas) {
      if (!currentDelivery(signal)) return;
      if (!row || row.artUrl || !canPaintCard(row)) continue;
      const target = wbDrafts.find((d) => d.id === row.id);
      if (!target || target !== row || !canPaintCard(target)) continue;
      const source = target.itemRef;
      const artId =
        target.artId ||
        ideaImageId({
          techId: target.techId || "plain",
          ideaId: target.id,
          place,
          year: y,
        });
      target.artId = artId;
      target.artPending = true;
      try {
        const url = await cardArt(target, {
          techId: target.techId || "plain",
          secondaryTechId: target.secondaryTechId || null,
          ideaId: target.id,
          artId,
          place,
          year: y,
          imagePrompt: target.imagePrompt || target.howText?.slice(0, 400) || target.title,
          kind: target.techId ? undefined : "plain",
        }, signal);
        const live = wbDrafts.find((d) => d.id === row.id);
        if (currentDelivery(signal) && live === target && live.itemRef === source) {
          live.artUrl = url || null;
          live.artId = artId;
          live.artPending = false;
          persistLocalWorkbench();
          paint();
        }
      } catch {
        const live = wbDrafts.find((d) => d.id === row.id);
        if (currentDelivery(signal) && live === target && live.itemRef === source) {
          live.artPending = false;
          paint();
        }
      }
    }
  }

  function addHumanBridgeToPathway(pathwayId) {
    const current = board();
    if (!isPathwayBoard(current) || !current.pathways?.[pathwayId]) return false;
    const place = api.getPlace?.() || "this place";
    const mission = api.getMission?.() || {};
    const steward =
      String(mission.stakeholder || "Local operators").split(",")[0].trim() || "Local operators";
    const how = `${steward} confirms digital readings in ${place} and executes the physical valve, route, or ledger handoff in person so no software glitch acts unchecked.`;
    const y = year();
    const fused = fuseDraftIntoPathway(current, pathwayId, [
      {
        techId: null,
        title: `${steward} handoff`,
        howText: how,
        world: "plain",
        imagePrompt: how.slice(0, 400),
        artPending: Boolean(api.fetchIdeaImage),
        timingLevel: "green",
        timingPct: 88,
        timingPending: false,
        timingReason: "Ordinary human verification and handoff step — ready to run today.",
      },
    ]);
    if (!fused.ok) return false;
    focusedPathwayId = pathwayId;
    wbTargetPathwayId = pathwayId;
    expandCard("wb-pathway", pathwayId);
    traceSelection = { type: "pathway", id: pathwayId };
    const ok = commit(fused.board, { bill: false });
    if (!ok) return false;
    runPostMintPipelines(pathwayId, fused.ingredientIds, fused.board, y, { skipFeasibility: true });
    api.flashToast?.("Added a 0$ Non-emTech Bridge step to pathway.");
    return true;
  }

  /**
   * Save the player's typed idea as a non-emTech invention: ordinary work that
   * needs no emerging technology (e.g. "build more farms to feed people").
   */
  function addNonEmTechDraft() {
    return addPlayerWorkbenchDraft({
      method: "seed",
      lensLabel: "🛠️ Non-emTech Invention",
      techId: null,
      secondaryTechId: null,
      techStatus: "plain",
      world: "plain",
      emptyHint:
        "Write an ordinary invention first — no emerging tech needed (e.g. “Build more farms to feed people”).",
    });
  }

  async function dealWorkbenchAiDrafts(scope = "focused") {
    syncWorkbenchScope();
    if (wbLensBusy || createBusy || api.canEditBoard?.() === false) return [];
    const signal = deliveryController.signal;
    const current = board();
    if (!isPathwayBoard(current)) return [];
    const mission = api.getMission?.() || {};
    const place = api.getPlace?.() || mission.place || "";
    const y = year();
    const crises = Object.values(current.crises || {});
    const pathways = Object.values(current.pathways || {}).map((pw) => ({
      ...pw,
      title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + "),
      howText: composePathwayHow(pw),
    }));
    const useCases = Object.values(current.useCases || {});

    const activeFocus = focusedTechId || Object.keys(current.techTracks || {})[0] || null;
    const isProblemFirst = boardFlow === "problem-first";
    const activeTechId = resolveActiveIdeateTechId(current, activeFocus);
    const selectedUcs = selectedUseCasesForTech(current, activeTechId);
    const canRemix = hasConcreteRemixTarget(current);
    if ((wbMethod === "sit" || wbMethod === "scamper") && !canRemix) {
      wbMethod = "seed";
      wbFlow = "quick";
      wbRemixSeed = null;
    }
    const effectiveSeed = resolveEffectiveRemixSeed(current, useCases, pathways, activeFocus);

    let lenses = [];
    let techIds = [];
    const isRemix = wbMethod === "sit" || wbMethod === "scamper";
    const unboundRemix = isRemix && ingredientHasUncommittedTech(effectiveSeed) &&
      !effectiveSeed.techId && !activeTechId;
    const remixTechId = effectiveSeed?.techId || activeTechId ||
      (isProblemFirst || unboundRemix ? null : activeFocus);
    if (wbMethod === "sit") {
      lenses = scope === "all" ? SIT_LENSES.map((l) => l.id) : [wbSitLens];
      techIds = [remixTechId].filter(Boolean);
    } else if (wbMethod === "scamper") {
      lenses = wbScamperLetters.length ? [...wbScamperLetters] : ["S"];
      techIds = [remixTechId].filter(Boolean);
    } else {
      lenses = ["seed"];
      techIds = activeTechId ? [activeTechId] : [];
    }

    const ctx = {
      method: wbMethod,
      problemFirst: isProblemFirst,
      unboundRemix,
      lenses,
      techIds,
      focusTechId: techIds[0] || (isProblemFirst || unboundRemix ? null : activeFocus),
      hmwBrief: wbHmwBrief.trim() || null,
      scarcity: wbScarcityFocus || crises[0]?.name || "",
      eases: wbScarcityFocus || crises[0]?.name || "",
      seedTitle: effectiveSeed?.title || "",
      seedText: effectiveSeed?.howText || "",
      useCaseHint: selectedUcs.map((u) => u.title).join("; "),
      useCaseIds: wbMethod === "seed" ? selectedUcs.map((u) => u.id) : [],
      challengerAngle: effectiveSeed?.challengerAngle || null,
      challengerQuestion: effectiveSeed?.challengerQuestion || null,
      stakeholder: mission.stakeholder || "",
      avoidTitles: wbDrafts.map((d) => d.title).slice(0, 12),
      year: y,
      place,
    };

    wbLensBusy = true;
    wbBusyKind = "ideas";
    api.setAiBusy?.(true);
    paint();
    try {
      const drafts = await requestLens(ctx, `[Workbench ${ctx.method}: ${lenses.join(", ")}]`, signal,
        { seed: effectiveSeed, selectedUcs });
      if (!drafts.length || !currentDelivery(signal) || year() !== y) return [];
      const stamp = Date.now().toString(36);
      const needArt = !GAME.decisionsApiOnly && drafts.some(canPaintCard);
      const stamped = drafts.map((d, idx) => ({
        ...d,
        id: `${d.id}-${stamp}-${idx}`,
        artUrl: d.artUrl || null,
        artId: d.artId || null,
        artPending: needArt && !d.artUrl,
        ...unsettledInventionTiming(),
        rdBoost: null,
      }));
      wbDrafts = [...stamped, ...wbDrafts].slice(0, WORKBENCH_IDEA_CAP);
      wbStarted = true;
      if (wbIdeasFilter === "plain" || wbIdeasFilter === "unbound") {
        wbIdeasFilter = "active";
      }
      wbDiamond = "solution";
      persistLocalWorkbench();
      for (const row of stamped) {
        if (!currentDelivery(signal) || year() !== y || api.canEditBoard?.() === false) return [];
        const keepUnbound = row.techStatus === "unbound" && !row.techId;
        await assessWorkbenchDraft(row.id, { skipBackcast: keepUnbound, initialCard: true });
      }
      if (!currentDelivery(signal)) return [];
      if (needArt) {
        void fetchArtForWorkbenchIdeas(stamped);
      }
      return stamped;
    } finally {
      finishLens(signal);
    }
  }

  function toggleStageDraft(draftId) {
    const id = String(draftId || "");
    if (!wbDrafts.some((d) => d.id === id)) return false;
    if (wbStagedIds.includes(id)) {
      wbStagedIds = wbStagedIds.filter((x) => x !== id);
    } else {
      wbStagedIds = [...wbStagedIds, id];
    }
    persistLocalWorkbench();
    paint();
    return true;
  }

  function stageDraft(draftId) {
    const id = String(draftId || "");
    if (!wbDrafts.some((d) => d.id === id)) return false;
    if (!wbStagedIds.includes(id)) {
      wbStagedIds = [...wbStagedIds, id];
      persistLocalWorkbench();
      paint();
    }
    return true;
  }

  function deleteWorkbenchDraft(draftId) {
    const id = String(draftId || "");
    const before = wbDrafts.length;
    wbDrafts = wbDrafts.filter((d) => d.id !== id);
    wbStagedIds = wbStagedIds.filter((x) => x !== id);
    clearCardCollapse("wb-idea", id);
    if (wbDrafts.length === before) return false;
    if (wbRemixSeed?.kind === "draft" && wbRemixSeed.id === id) {
      wbRemixSeed = null;
    }
    if ((wbMethod === "sit" || wbMethod === "scamper") && !hasConcreteRemixTarget(board())) {
      wbMethod = "seed";
      wbFlow = "quick";
      if (wbStep === "ideate") syncWorkbenchDraftPrefill();
    } else if ((wbMethod === "sit" || wbMethod === "scamper") && wbStep === "ideate") {
      syncWorkbenchDraftPrefill();
    }
    syncTotalRdCount(board());
    persistLocalWorkbench();
    paint();
    return true;
  }

  function clearWorkbenchDrafts(opts = {}) {
    if (!wbDrafts.length && !wbStagedIds.length) return false;
    if (opts?.scoped) {
      const current = board();
      const activeFocus = focusedTechId || Object.keys(current?.techTracks || {})[0] || null;
      const activeTechId = resolveActiveIdeateTechId(current, activeFocus);
      const effectiveSeed = resolveEffectiveRemixSeed(
        current,
        Object.values(current?.useCases || {}),
        Object.values(current?.pathways || {}).map((pw) => ({
          ...pw,
          title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + ") || "Pathway",
          howText: composePathwayHow(pw),
        })),
        activeFocus
      );
      const filterTechId =
        wbMethod === "sit" || wbMethod === "scamper"
          ? effectiveSeed?.techId || activeTechId
          : activeTechId;
      const breakdown = computeIdeaBreakdown(wbDrafts, current?.techTracks || {});
      const effectiveFilter = resolveEffectiveIdeasFilter(wbIdeasFilter, filterTechId, breakdown);
      if (effectiveFilter !== "all") {
        const removedIds = new Set(
          wbDrafts
            .filter((d) => matchesIdeasFilter(d, effectiveFilter, filterTechId))
            .map((d) => d.id)
        );
        if (!removedIds.size) return false;
        for (const id of removedIds) clearCardCollapse("wb-idea", id);
        wbDrafts = wbDrafts.filter((d) => !removedIds.has(d.id));
        wbStagedIds = wbStagedIds.filter((id) => !removedIds.has(id));
        if (wbRemixSeed?.kind === "draft" && removedIds.has(wbRemixSeed.id)) {
          wbRemixSeed = null;
        }
        if ((wbMethod === "sit" || wbMethod === "scamper") && !hasConcreteRemixTarget(board())) {
          wbMethod = "seed";
          wbFlow = "quick";
          if (wbStep === "ideate") syncWorkbenchDraftPrefill();
        } else if ((wbMethod === "sit" || wbMethod === "scamper") && wbStep === "ideate") {
          syncWorkbenchDraftPrefill();
        }
        syncTotalRdCount(board());
        persistLocalWorkbench();
        paint();
        return true;
      }
    }
    for (const d of wbDrafts) clearCardCollapse("wb-idea", d.id);
    wbDrafts = [];
    wbStagedIds = [];
    if (wbRemixSeed?.kind === "draft") wbRemixSeed = null;
    if ((wbMethod === "sit" || wbMethod === "scamper") && !hasConcreteRemixTarget(board())) {
      wbMethod = "seed";
      wbFlow = "quick";
      if (wbStep === "ideate") syncWorkbenchDraftPrefill();
    } else if ((wbMethod === "sit" || wbMethod === "scamper") && wbStep === "ideate") {
      syncWorkbenchDraftPrefill();
    }
    syncTotalRdCount(board());
    persistLocalWorkbench();
    paint();
    return true;
  }

  function selectTargetPathway(pathwayId) {
    const id = String(pathwayId || "");
    const current = board();
    if (!id || !current?.pathways?.[id]) return false;
    wbTargetPathwayId = id;
    focusedPathwayId = id;
    persistLocalWorkbench();
    paint();
    return true;
  }

  function preparePartialsFromIdea(idea, current, y) {
    return draftToIngredientPartials(idea).map((p) => {
      const early = (p.useCaseIds || []).some((ucId) =>
        isUseCaseEarly(current.useCases?.[ucId], y)
      );
      const alreadySettled =
        !early &&
        !p.timingError &&
        (p.timingLevel === "green" || p.timingLevel === "yellow" || p.timingLevel === "red");
      return {
        ...p,
        artPending: Boolean(canPaintCard(p) && !GAME.decisionsApiOnly && !p.artUrl),
        timingLevel: early ? "red" : alreadySettled ? p.timingLevel : "yellow",
        timingPct: early ? 20 : alreadySettled && p.timingPct != null ? p.timingPct : 76,
        timingReason: early ? "" : alreadySettled ? p.timingReason || "" : "",
        timingPending: !early && !alreadySettled,
        needsTimingAssess: early || p.needsTimingAssess,
      };
    });
  }

  function applyDraftBackcastMatches(mintedBoard, pathwayId, ingredientIds, drafts, y) {
    let next = mintedBoard;
    const ingIds = Array.isArray(ingredientIds) ? ingredientIds : [];
    let cursor = 0;
    for (const draft of drafts || []) {
      const count =
        draft?.techId && draft?.secondaryTechId && draft.secondaryTechId !== draft.techId ? 2 : 1;
      const ingId = ingIds[cursor];
      cursor += count;
      const matched = draft?.backcastMatch;
      if (!ingId || !matched) continue;
      const linked = applyBackcastLink(next, {
        pathwayId,
        ingredientId: ingId,
        techId: matched.techId,
        milestone: matched.milestone,
        useCase: matched.useCase,
        beyondForecasts: matched.beyondForecasts,
        gapReason: matched.gapReason,
        year: y,
      });
      next = linked.board;
      if (matched.techId && !focusedTechId) focusedTechId = matched.techId;
    }
    return next;
  }

  function runPostMintPipelines(pathwayId, ingredientIds, mintedBoard, y, opts = {}) {
    const pw = mintedBoard?.pathways?.[pathwayId];
    if (!pw) return;
    const place = api.getPlace?.() || "";
    const toAssess = [];
    const toPaint = [];
    for (const ingId of ingredientIds || []) {
      const ing = pw.ingredients.find((r) => r.id === ingId);
      if (!ing) continue;
      const early = (ing.useCaseIds || []).some((ucId) =>
        isUseCaseEarly(mintedBoard.useCases?.[ucId], y)
      );
      if (!early && !opts.skipFeasibility && (ing.timingPending !== false || ing.needsTimingAssess)) {
        toAssess.push(ing.id);
      }
      if (canPaintCard(ing) && !GAME.decisionsApiOnly && !ing.artUrl) {
        const ideaId = `mint-${ing.id}`;
        const artId =
          ing.artId ||
          ideaImageId({
            techId: ing.techId || "plain",
            ideaId,
            place,
            year: y,
          });
        toPaint.push({
          ingId: ing.id,
          opts: {
            techId: ing.techId || "plain",
            ideaId,
            artId,
            place,
            year: y,
            imagePrompt: ing.imagePrompt || ing.howText?.slice(0, 400) || ing.title,
            kind: ing.techId ? "mint" : "plain",
          },
        });
      }
    }
    if (toPaint.length) {
      const signal = deliveryController.signal;
      void (async () => {
        for (const item of toPaint) {
          await fetchArtForIngredient(pathwayId, item.ingId, item.opts, signal);
        }
      })();
    }
    if (toAssess.length) {
      void (async () => {
        for (const ingId of toAssess) {
          try {
            await assessIngredientFeasibility(pathwayId, ingId, { skipPathwayAssess: true });
          } catch (e) {
            console.warn("[assess-feasibility]", e);
          }
        }
        const livePw = board()?.pathways?.[pathwayId];
        if (livePw && needsWholePathwayAssessment(livePw)) {
          try {
            await assessPathwayFeasibility(pathwayId);
          } catch (e) {
            console.warn("[assess-pathway-feasibility]", e);
          }
        }
      })();
    } else if (needsWholePathwayAssessment(pw)) {
      void assessPathwayFeasibility(pathwayId).catch((e) =>
        console.warn("[assess-pathway-feasibility]", e)
      );
    }
  }

  /**
   * Move ONE Idea card out of `Ideas` to start a brand-new Pathway in Deliver.
   */
  function startPathwayFromIdea(ideaId) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const id = String(ideaId || "");
    const idea = wbDrafts.find((d) => d.id === id);
    if (!idea) return false;

    const y = year();
    const promo = draftPromotionStatus(idea, current, y);
    if (promo.blocked) {
      api.flashToast?.(promo.reason);
      return false;
    }

    const partials = preparePartialsFromIdea(idea, current, y);

    const gate = gateNewTechs(current, partials);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(gate.techId, gate.error);
      return false;
    }

    const minted = mintStagedDraftsToPathway(current, partials);
    if (!minted.ok) return false;
    const mintedBoard = applyDraftBackcastMatches(
      minted.board,
      minted.pathwayId,
      minted.ingredientIds,
      [idea],
      y
    );

    const prevDrafts = [...wbDrafts];
    const prevStaged = [...wbStagedIds];
    const prevLastAdded = wbLastAdded;
    wbDrafts = wbDrafts.filter((d) => d.id !== id);
    wbStagedIds = wbStagedIds.filter((x) => x !== id);
    focusedPathwayId = minted.pathwayId;
    wbTargetPathwayId = minted.pathwayId;
    wbLastAdded = { pathwayId: minted.pathwayId, title: idea.title || "Idea" };
    traceSelection = { type: "pathway", id: minted.pathwayId };
    if (!applyingWishFirst && wishFirstBanner && !wishFirstBanner.dismissed) {
      wishFirstBanner = { ...wishFirstBanner, dismissed: true };
    }

    const ok = commit(mintedBoard, { bill: true });
    if (!ok) {
      wbDrafts = prevDrafts;
      wbStagedIds = prevStaged;
      wbLastAdded = prevLastAdded;
      paint();
      return false;
    }

    persistLocalWorkbench();
    runPostMintPipelines(minted.pathwayId, minted.ingredientIds, mintedBoard, y);
    const pw = mintedBoard.pathways?.[minted.pathwayId];
    logAction({
      title: (pw?.ingredients || []).length >= 2 ? "Pathway created" : "Placed",
      ideas: logIdeas(pw?.ingredients),
      description: (pw?.ingredients || []).length >= 2 ? pathwayLogText(pw) : "",
      detail: (pw?.ingredients || []).length >= 2 ? "" : "On the board.",
    });
    if (pw && (pw.ingredients || []).length >= 2 && !(pw.convergences || []).length) {
      void checkAiConvergence(minted.pathwayId);
    }
    return true;
  }

  /**
   * Move ONE Idea card out of `Ideas` directly into an existing Pathway (or start a new Pathway
   * if no Pathways exist yet) — zero intermediate dummy pathways!
   */
  function addIdeaToPathway(ideaId, explicitPathwayId = null) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const orderedIds = Object.values(current.pathways || {})
      .sort((a, b) => (a.createdOrder || 0) - (b.createdOrder || 0))
      .map((p) => p.id);
    const targetId =
      (explicitPathwayId && current.pathways?.[explicitPathwayId] ? explicitPathwayId : null) ||
      (wbTargetPathwayId && current.pathways?.[wbTargetPathwayId] ? wbTargetPathwayId : null) ||
      (focusedPathwayId && current.pathways?.[focusedPathwayId] ? focusedPathwayId : null) ||
      orderedIds.at(-1) ||
      null;
    if (!targetId) {
      return startPathwayFromIdea(ideaId);
    }
    return fuseStagedIntoPathway(targetId, ideaId);
  }

  function ideasTrayHasRoom(extraCount) {
    return wbDrafts.length + extraCount <= WORKBENCH_IDEA_CAP;
  }

  function toastIdeasTrayFull(extraCount) {
    const room = Math.max(0, WORKBENCH_IDEA_CAP - wbDrafts.length);
    if (extraCount <= 1) {
      api.flashToast?.("Ideas tray is full. Remove an idea before returning this one.");
      return;
    }
    if (room <= 0) {
      api.flashToast?.("Ideas tray is full. Remove some ideas before taking this pathway apart.");
      return;
    }
    api.flashToast?.(
      `Ideas tray only has room for ${room} more. Remove some ideas before taking this pathway apart.`
    );
  }

  function notePathwayIngredientsChanged(pathwayId) {
    if (editingPathwayId !== pathwayId) return;
    const pw = board()?.pathways?.[pathwayId];
    if (!pw) {
      editingPathwayId = null;
      editHowBuffer = "";
    } else {
      editHowBuffer = composePathwayHow(pw);
    }
    paint();
  }

  /**
   * Detach ONE ingredient from a Pathway and return it intact (with its artwork & timing)
   * back to the `Ideas` tray. If the Pathway becomes empty, removes it cleanly and refunds unused Budget.
   */
  function returnIngredientToIdeas(pathwayId, ingredientId) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const det = detachIngredientFromPathway(current, pathwayId, ingredientId);
    if (!det.ok || !det.ingredient) return false;
    const restored = ingredientToWorkbenchIdea(det.ingredient, {
      boardArguments: current.arguments,
    });
    if (!restored) return false;
    if (!ideasTrayHasRoom(1)) {
      toastIdeasTrayFull(1);
      return false;
    }

    if (wbLastAdded?.pathwayId === pathwayId) wbLastAdded = null;
    if (det.pathwayRemoved) {
      clearCardCollapse("pathway", pathwayId);
      clearCardCollapse("wb-pathway", pathwayId);
      if (focusedPathwayId === pathwayId) focusedPathwayId = null;
      if (wbTargetPathwayId === pathwayId) wbTargetPathwayId = null;
      if (editingPathwayId === pathwayId) {
        editingPathwayId = null;
        editHowBuffer = "";
      }
      if (traceSelection?.type === "pathway" && traceSelection.id === pathwayId) {
        traceSelection = null;
      }
    }

    const ok = commit(det.board, { bill: true });
    if (!ok) return false;
    logAction({
      title: "Lifted",
      ideas: logIdeas([det.ingredient]),
      detail: "Back in the ideas tray.",
    });

    const needArt = canPaintCard(restored) && !restored.artUrl;
    if (needArt) restored.artPending = true;
    wbDrafts = [restored, ...wbDrafts];
    if (
      det.pathwayRemoved &&
      wbStep === "deliver" &&
      Object.keys(board()?.pathways || {}).length === 0
    ) {
      wbStep = "ideate";
    }
    syncTotalRdCount(board());
    if (!det.pathwayRemoved) notePathwayIngredientsChanged(pathwayId);
    persistLocalWorkbench();
    paint();
    if (needArt) {
      void fetchArtForWorkbenchIdeas([restored]);
    }
    if (!det.pathwayRemoved) {
      const remPw = board()?.pathways?.[pathwayId];
      if (remPw && needsWholePathwayAssessment(remPw)) {
        void assessPathwayFeasibility(pathwayId).catch((e) =>
          console.warn("[assess-pathway-feasibility]", e)
        );
      } else {
        const stillWired = Object.values(det.board.wires || {}).some(
          (w) => w.pathwayId === pathwayId
        );
        if (stillWired) {
          scoreWired(board(), { forcePathwayIds: new Set([pathwayId]) })
            .then((scored) => commit(scored, { bill: false }))
            .catch((e) => console.warn(e));
        }
      }
    }
    return true;
  }

  /**
   * Disassemble an entire Pathway, returning ALL of its ingredients as reusable illustrated
   * Idea cards back to the `Ideas` tray and refunding any unused emTech Budget.
   */
  function breakPathwayIntoIdeas(pathwayId) {
    const current = board();
    const pw = current?.pathways?.[pathwayId];
    if (!isPathwayBoard(current) || !pw) return false;
    const restoredList = (pw.ingredients || [])
      .map((ing) => ingredientToWorkbenchIdea(ing, { boardArguments: current.arguments }))
      .filter(Boolean);
    if (!restoredList.length) return false;
    if (!ideasTrayHasRoom(restoredList.length)) {
      toastIdeasTrayFull(restoredList.length);
      return false;
    }

    const next = removePathway(current, pathwayId);
    clearCardCollapse("pathway", pathwayId);
    clearCardCollapse("wb-pathway", pathwayId);
    if (wbLastAdded?.pathwayId === pathwayId) wbLastAdded = null;
    if (focusedPathwayId === pathwayId) focusedPathwayId = null;
    if (wbTargetPathwayId === pathwayId) wbTargetPathwayId = null;
    if (editingPathwayId === pathwayId) {
      editingPathwayId = null;
      editHowBuffer = "";
    }
    if (traceSelection?.type === "pathway" && traceSelection.id === pathwayId) {
      traceSelection = null;
    }

    const ok = commit(next, { bill: true });
    if (!ok) return false;
    logAction({
      title: "Pathway broken into ideas",
      ideas: logIdeas(pw.ingredients),
      description: pathwayLogText(pw),
    });

    const toPaint = [];
    for (const card of restoredList) {
      if (canPaintCard(card) && !card.artUrl) {
        card.artPending = true;
        toPaint.push(card);
      }
    }
    wbDrafts = [...restoredList, ...wbDrafts];
    workbenchOpen = true;
    wbDiamond = "solution";
    wbStep = "ideate";
    persistLocalWorkbench();
    paint();
    if (toPaint.length) {
      void fetchArtForWorkbenchIdeas(toPaint);
    }
    api.flashToast?.(
      `Returned ${restoredList.length} ${restoredList.length === 1 ? "idea" : "ideas"} to Ideas — ready to build new Pathways.`
    );
    return true;
  }

  /**
   * Move an ingredient directly out of `fromPathwayId` into `targetPathwayId` (or `"new"` to
   * start a separate Pathway) in a single atomic commit.
   */
  function moveIngredientBetweenPathways(fromPathwayId, ingredientId, targetPathwayIdOrNew) {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const srcPw = current.pathways?.[fromPathwayId];
    if (!srcPw) return false;
    if (targetPathwayIdOrNew === fromPathwayId) return false;
    if (targetPathwayIdOrNew === "new" && (srcPw.ingredients || []).length <= 1) {
      return false;
    }

    const det = detachIngredientFromPathway(current, fromPathwayId, ingredientId);
    if (!det.ok || !det.ingredient) return false;

    const ing = det.ingredient;
    const partial = {
      ...ideaProvenance(ing),
      id: ing.id,
      techId: ing.techId,
      useCaseIds: [...(ing.useCaseIds || [])],
      title: ing.title,
      howText: ing.howText,
      world: ing.world,
      artUrl: ing.artUrl || null,
      artId: ing.artId || null,
      imagePrompt: ing.imagePrompt || "",
      artPending: Boolean(ing.artPending),
      timingLevel: ing.timingLevel || null,
      timingPct: ing.timingPct ?? null,
      timingReason: ing.timingReason || "",
      timingPending: Boolean(ing.timingPending),
      needsTimingAssess: Boolean(ing.needsTimingAssess),
      collectorCardId: ing.collectorCardId || null,
    };

    let destRes = null;
    if (targetPathwayIdOrNew === "new" || !det.board.pathways?.[targetPathwayIdOrNew]) {
      destRes = mintStagedDraftsToPathway(det.board, [partial]);
    } else {
      destRes = fuseDraftIntoPathway(det.board, targetPathwayIdOrNew, [partial]);
    }
    if (!destRes?.ok) return false;

    focusedPathwayId = destRes.pathwayId;
    wbTargetPathwayId = destRes.pathwayId;
    expandCard("wb-pathway", destRes.pathwayId);
    traceSelection = { type: "pathway", id: destRes.pathwayId };

    const ok = commit(destRes.board, { bill: false });
    if (!ok) return false;

    notePathwayIngredientsChanged(fromPathwayId);
    notePathwayIngredientsChanged(destRes.pathwayId);

    const destPw = destRes.board.pathways?.[destRes.pathwayId];
    logAction({
      title: targetPathwayIdOrNew === "new" ? "Pathway created" : "Pathway updated",
      ideas: logIdeas([ing]),
      description: pathwayLogText(destPw),
    });
    if (destPw && (destPw.ingredients || []).length >= 2 && !(destPw.convergences || []).length) {
      void checkAiConvergence(destRes.pathwayId);
    }

    const yMove = year();
    runPostMintPipelines(destRes.pathwayId, [ing.id], board(), yMove);
    if (board()?.pathways?.[fromPathwayId]) {
      runPostMintPipelines(fromPathwayId, [], board(), yMove);
    }

    const forceSet = new Set();
    for (const w of Object.values(board()?.wires || {})) {
      if (w.pathwayId !== fromPathwayId && w.pathwayId !== destRes.pathwayId) continue;
      const pw = board()?.pathways?.[w.pathwayId];
      if (pw && needsWholePathwayAssessment(pw)) continue;
      forceSet.add(w.pathwayId);
    }
    if (forceSet.size) {
      scoreWired(board(), { forcePathwayIds: forceSet })
        .then((scored) => commit(scored, { bill: false }))
        .catch((e) => console.warn(e));
    }
    persistLocalWorkbench();
    return true;
  }

  function mintWorkbenchIdea(ideaId) {
    return startPathwayFromIdea(ideaId);
  }

  function mintStagedDrafts() {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const staged = wbStagedIds
      .map((id) => wbDrafts.find((d) => d.id === id))
      .filter(Boolean);
    if (!staged.length) {
      api.flashToast?.("Select at least one Idea first.");
      return false;
    }

    const y = year();
    for (const d of staged) {
      const promo = draftPromotionStatus(d, current, y);
      if (promo.blocked) {
        api.flashToast?.(promo.reason);
        return false;
      }
    }
    const partials = staged.flatMap((d) => preparePartialsFromIdea(d, current, y));

    const gate = gateNewTechs(current, partials);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(gate.techId, gate.error);
      return false;
    }

    const minted = mintStagedDraftsToPathway(current, partials);
    if (!minted.ok) return false;
    const mintedBoard = applyDraftBackcastMatches(
      minted.board,
      minted.pathwayId,
      minted.ingredientIds,
      staged,
      y
    );

    const consumedSet = new Set(wbStagedIds);
    const prevDrafts = [...wbDrafts];
    const prevStaged = [...wbStagedIds];
    wbDrafts = wbDrafts.filter((d) => !consumedSet.has(d.id));
    wbStagedIds = [];
    focusedPathwayId = minted.pathwayId;
    wbTargetPathwayId = minted.pathwayId;
    traceSelection = { type: "pathway", id: minted.pathwayId };

    const ok = commit(mintedBoard, { bill: true });
    if (!ok) {
      wbDrafts = prevDrafts;
      wbStagedIds = prevStaged;
      paint();
      return false;
    }

    persistLocalWorkbench();
    runPostMintPipelines(minted.pathwayId, minted.ingredientIds, mintedBoard, y);
    const pw = mintedBoard.pathways?.[minted.pathwayId];
    logAction({
      title: (pw?.ingredients || []).length >= 2 ? "Pathway created" : "Placed",
      ideas: logIdeas(pw?.ingredients),
      description: (pw?.ingredients || []).length >= 2 ? pathwayLogText(pw) : "",
      detail: (pw?.ingredients || []).length >= 2 ? "" : "On the board.",
    });
    if (pw && (pw.ingredients || []).length >= 2 && !(pw.convergences || []).length) {
      void checkAiConvergence(minted.pathwayId);
    }
    return true;
  }

  function fuseStagedIntoPathway(pathwayId, explicitDraftId = null) {
    const current = board();
    if (!isPathwayBoard(current) || !current.pathways?.[pathwayId]) return false;
    const toFuseIds = explicitDraftId ? [explicitDraftId] : [...wbStagedIds];
    const drafts = toFuseIds
      .map((id) => wbDrafts.find((d) => d.id === id))
      .filter(Boolean);
    if (!drafts.length) return false;

    const y = year();
    for (const d of drafts) {
      const promo = draftPromotionStatus(d, current, y);
      if (promo.blocked) {
        api.flashToast?.(promo.reason);
        return false;
      }
    }
    const partials = drafts.flatMap((d) => preparePartialsFromIdea(d, current, y));

    const gate = gateNewTechs(current, partials);
    if (gate && gate.ok === false) {
      api.flashUnaffordableTech?.(gate.techId, gate.error);
      return false;
    }

    const fused = fuseDraftIntoPathway(current, pathwayId, partials);
    if (!fused.ok) return false;
    const fusedBoard = applyDraftBackcastMatches(
      fused.board,
      pathwayId,
      fused.ingredientIds,
      drafts,
      y
    );

    const consumedSet = new Set(toFuseIds);
    const prevDrafts = [...wbDrafts];
    const prevStaged = [...wbStagedIds];
    const prevLastAdded = wbLastAdded;
    wbDrafts = wbDrafts.filter((d) => !consumedSet.has(d.id));
    wbStagedIds = wbStagedIds.filter((id) => !consumedSet.has(id));
    for (const cid of consumedSet) clearCardCollapse("wb-idea", cid);
    focusedPathwayId = pathwayId;
    wbTargetPathwayId = pathwayId;
    wbLastAdded = {
      pathwayId,
      title: drafts[drafts.length - 1]?.title || "Idea",
    };
    expandCard("wb-pathway", pathwayId);
    traceSelection = { type: "pathway", id: pathwayId };
    const ok = commit(fusedBoard, { bill: true });
    if (!ok) {
      wbDrafts = prevDrafts;
      wbStagedIds = prevStaged;
      wbLastAdded = prevLastAdded;
      paint();
      return false;
    }

    notePathwayIngredientsChanged(pathwayId);
    persistLocalWorkbench();
    runPostMintPipelines(pathwayId, fused.ingredientIds, fusedBoard, y);
    const pw = fusedBoard.pathways?.[pathwayId];
    logAction({
      title: "Pathway updated",
      ideas: logIdeas(drafts),
      description: pathwayLogText(pw),
    });
    if (pw && (pw.ingredients || []).length >= 2 && !(pw.convergences || []).length) {
      void checkAiConvergence(pathwayId);
    }
    return true;
  }

  function pruneUnused() {
    const current = board();
    if (!isPathwayBoard(current)) return false;
    const activeFocus = focusedTechId || Object.keys(current.techTracks || {})[0] || null;
    const summary = unusedSummaryFor(current, activeFocus);
    if (summary.count === 0) {
      api.flashToast?.("Everything on the board is already connected.");
      return false;
    }
    const { board: pruned, removed } = pruneUnusedItems(current, {
      focusedTechId: activeFocus,
      workbenchIdeas: wbDrafts,
    });
    if (removed.count > 0) {
      const ok = commit(pruned, { bill: removed.pathwayIds.length > 0, silent: true });
      if (!ok) return false;
      logAction({
        title: "Cleared unused",
        detail: summary.parts ? `Cleared ${summary.parts}.` : "Cleared unused cards.",
      });
    }
    wipeSparkBatches();
    dropClearedSelection(pruned, removed);
    api.flashToast?.(`Cleared ${summary.parts}.`);
    paint();
    if (removed.count > 0) api.onBoardPainted?.();
    return true;
  }

  function jumpYear(years) {
    const n = Number(years) === 2 ? 2 : 1;
    if (typeof api.advanceYear === "function") {
      api.advanceYear(n);
      return;
    }
    const id = n === 2 ? "#btn-wait" : "#btn-end-turn";
    const btn = api.$?.(id) || (typeof document !== "undefined" ? document.querySelector(id) : null);
    btn?.click?.();
  }

  function onClick(event) {
    const target = event.target;
    if (target?.getAttribute?.("data-action") === "close-picker") {
      closeTechModal();
      return;
    }
    if (target?.getAttribute?.("data-action") === "close-roadblock-scrim") {
      openChallengerId = null;
      paint();
      return;
    }
    if (target?.getAttribute?.("data-action") === "close-argument-scrim") {
      argumentModalOpen = false;
      paint();
      return;
    }

    const root = rootEl();
    const btn = target?.closest?.("[data-action]");
    if (!btn || !root?.contains(btn)) {
      if (!root?.contains(target)) return;
      if (
        typeof window !== "undefined" &&
        String(window.getSelection?.() || "").trim().length > 0
      ) {
        return;
      }
      if (
        target?.closest?.(
          "button, a, input, textarea, select, label, summary, details, canvas, .ontology-modal-scrim, .ontology-composer, .ontology-spark-card, .ontology-sparks-head, .ontology-workbench, .ontology-rules, .ontology-rules-card, .ontology-topbar, .ontology-trace-bar"
        )
      ) {
        return;
      }
      const toggleTrace = (type, nodeId) => {
        if (!nodeId) return;
        traceSelection =
          traceSelection?.type === type && traceSelection.id === nodeId
            ? null
            : { type, id: nodeId };
      };
      const wireRead = target?.closest?.(".ontology-wire-read[data-wire-id]");
      if (wireRead) {
        toggleTrace("wire", wireRead.getAttribute("data-wire-id"));
        paint();
        return;
      }
      const pwCard = target?.closest?.(".ontology-pathway[data-pathway-id]");
      if (pwCard) {
        const pwId = pwCard.getAttribute("data-pathway-id");
        focusedPathwayId = pwId;
        toggleTrace("pathway", pwId);
        paint();
        return;
      }
      const crisisCard = target?.closest?.(".ontology-crisis[data-crisis-id]");
      if (crisisCard) {
        toggleTrace("crisis", crisisCard.getAttribute("data-crisis-id"));
        paint();
        return;
      }
      const useCard = target?.closest?.(".ontology-use[data-usecase-id]");
      if (useCard) {
        toggleTrace("usecase", useCard.getAttribute("data-usecase-id"));
        paint();
        return;
      }
      const techCard = target?.closest?.(".ontology-tech[data-tech-id]");
      if (techCard) {
        const tId = techCard.getAttribute("data-tech-id");
        if (focusedTechId !== tId) {
          focusedTechId = tId;
          chartOverride.clear();
        }
        toggleTrace("tech", tId);
        paint();
        return;
      }
      if (traceSelection && target?.closest?.("[data-lanes-stage]")) {
        traceSelection = null;
        paint();
      }
      return;
    }
    const action = btn.getAttribute("data-action");
    const techId = btn.getAttribute("data-tech-id");
    const id = btn.getAttribute("data-id");

    if (action === "clear-trace") {
      traceSelection = null;
    } else if (action === "toggle-card-collapse") {
      toggleCardCollapse(btn.getAttribute("data-collapse-key"));
      return;
    } else if (action === "close-picker") {
      if (target === btn) closeTechModal();
      return;
    } else if (action === "close-tech-modal") {
      closeTechModal();
      return;
    } else if (action === "toggle-picker" || action === "open-tech-catalog") {
      openTechCatalog();
      return;
    } else if (action === "open-tech-detail") {
      openTechDetail(techId || id);
      return;
    } else if (action === "expand-tech-family") {
      const fid = btn.getAttribute("data-family-id");
      techModalFamilyId = techModalFamilyId === fid ? null : fid;
    } else if (action === "set-tech-browse-mode") {
      techModalBrowseMode = btn.getAttribute("data-mode") === "heroes" ? "heroes" : "families";
      techModalFamilyId = null;
      techModalHeroDomain = null;
    } else if (action === "expand-tech-hero") {
      const dom = btn.getAttribute("data-hero-domain");
      techModalHeroDomain = techModalHeroDomain === dom ? null : dom;
    } else if (action === "tech-modal-tab") {
      const nextTab = btn.getAttribute("data-tab");
      techModalTab =
        nextTab === "learn" || nextTab === "predictions" ? nextTab : "capabilities";
    } else if (action === "select-capability") {
      const capId = btn.getAttribute("data-capability-id");
      if (techId && capId) {
        if (selectedTrendByTech.get(techId) !== capId) expandedUseCaseId = null;
        selectedTrendByTech.set(techId, capId);
      }
    } else if (action === "expand-modal-usecase") {
      const ucId = btn.getAttribute("data-usecase-id");
      expandedUseCaseId = ucId && expandedUseCaseId !== ucId ? ucId : null;
    } else if (action === "toggle-modal-usecase") {
      toggleModalUseCase(
        techId,
        btn.getAttribute("data-milestone-id"),
        btn.getAttribute("data-usecase-id")
      );
      return;
    } else if (action === "inspect-milestone") {
      inspectMilestoneUseCase(techId, btn.getAttribute("data-milestone-id"));
      return;
    } else if (action === "filter-picker-domain") {
      techModalFamilyId = btn.getAttribute("data-domain") || null;
    } else if (action === "pick-tech") {
      focusTech(techId || id, { openDetail: true });
      return;
    } else if (action === "quick-add-tech") {
      quickAddTech(techId || id);
      return;
    } else if (action === "invent-with-tech") {
      openWorkbenchForTech(techId || id || focusedTechId);
      return;
    } else if (action === "focus-tech") {
      const nextTech = techId || focusedTechId;
      const sameFocused = nextTech && focusedTechId === nextTech;
      if (sameFocused && traceSelection?.type === "tech" && traceSelection.id === nextTech) {
        traceSelection = null;
      } else {
        if (!sameFocused) {
          focusedTechId = nextTech;
          if (boardFlow !== "problem-first") wbIdeateTechId = nextTech;
          chartOverride.clear();
        }
        traceSelection = nextTech ? { type: "tech", id: nextTech } : null;
      }
    } else if (action === "remove-tech") {
      chartOverride.delete(techId);
      clearCardCollapse("tech", techId);
      if (wbIdeateTechId === techId) wbIdeateTechId = null;
      if (traceSelection?.type === "tech" && traceSelection.id === techId) {
        traceSelection = null;
      }
      const next = removeTechTrack(board(), techId);
      if (focusedTechId === techId) {
        focusedTechId = Object.keys(next.techTracks || {})[0] || null;
      }
      if (techModalOpen && techModalView === "detail" && techModalTechId === techId) {
        techModalOpen = false;
      }
      commit(next, { bill: false });
      return;
    } else if (action === "learn-tech") {
      event.stopPropagation();
      openTechDetail(techId, "learn");
      return;
    } else if (action === "toggle-milestone") {
      toggleMilestone(techId, btn.getAttribute("data-milestone-id"));
      return;
    } else if (action === "deal-milestone") {
      dealMilestone(techId, btn.getAttribute("data-milestone-id"));
      return;
    } else if (action === "toggle-chart") {
      expandCard("tech", techId);
      const current = board();
      const activeFocus = focusedTechId || Object.keys(current?.techTracks || {})[0] || null;
      const wasOpen = chartOverride.has(techId)
        ? chartOverride.get(techId)
        : techId === activeFocus;
      chartOverride.set(techId, !wasOpen);
      commit(setChartOpen(current, techId, !wasOpen), { bill: false });
      return;
    } else if (action === "toggle-trend-desc") {
      if (expandedDescTechs.has(techId)) expandedDescTechs.delete(techId);
      else expandedDescTechs.add(techId);
    } else if (action === "toggle-custom-use") {
      customUseOpen = !customUseOpen;
    } else if (action === "remove-use") {
      selectedUseCaseIds = selectedUseCaseIds.filter((x) => x !== id);
      if (traceSelection?.type === "usecase" && traceSelection.id === id) {
        traceSelection = null;
      }
      commit(removeUseCase(board(), id), { bill: false });
      return;
    } else if (action === "toggle-use") {
      setUseCaseSelected(id, !selectedUseCaseIds.includes(id));
    } else if (action === "use-to-invent") {
      const uc = board()?.useCases?.[id];
      if (uc?.techId) focusedTechId = uc.techId;
      if (!selectedUseCaseIds.includes(id)) {
        selectedUseCaseIds = [...selectedUseCaseIds, id];
      }
      traceSelection = { type: "usecase", id };
      paint();
      scrollLaneIntoView("pathway");
      return;
    } else if (action === "toggle-write") {
      writeOpen = !writeOpen;
    } else if (action === "ask-co-inventor") {
      if (GAME.decisionsApiOnly) return;
      if (workbenchOpen && typeof window !== "undefined" && window.innerWidth < 1025) {
        closeWorkbench();
      }
      api.openCoInventor?.();
      return;
    } else if (action === "ask-ideas") {
      askForIdeas({ refresh: false }).catch((e) => console.warn(e));
      return;
    } else if (action === "refresh-ideas") {
      askForIdeas({ refresh: true }).catch((e) => console.warn(e));
      return;
    } else if (action === "place-spark") {
      placeSpark(btn.getAttribute("data-idea-id"));
      return;
    } else if (action === "dismiss-spark") {
      dismissSpark(btn.getAttribute("data-idea-id"));
      return;
    } else if (action === "clear-sparks") {
      clearSparks();
      return;
    } else if (action === "human-step") {
      addHuman("");
      return;
    } else if (action === "write-pathway") {
      writePathway();
      return;
    } else if (action === "remove-pathway") {
      const pwId = btn.getAttribute("data-pathway-id");
      clearCardCollapse("pathway", pwId);
      clearCardCollapse("wb-pathway", pwId);
      if (wbLastAdded?.pathwayId === pwId) wbLastAdded = null;
      if (focusedPathwayId === pwId) focusedPathwayId = null;
      if (editingPathwayId === pwId) editingPathwayId = null;
      if (traceSelection?.type === "pathway" && traceSelection.id === pwId) {
        traceSelection = null;
      }
      commit(removePathway(board(), pwId), { bill: true });
      return;
    } else if (action === "dismiss-wish-first-banner") {
      dismissWishFirstBanner();
      return;
    } else if (action === "edit-pathway-how") {
      const pwId = btn.getAttribute("data-pathway-id");
      const pw = board()?.pathways?.[pwId];
      if (pw) {
        expandCard("pathway", pwId);
        expandCard("wb-pathway", pwId);
        editingPathwayId = pwId;
        editHowBuffer = composePathwayHow(pw);
        focusedPathwayId = pwId;
        wbTargetPathwayId = pwId;
        if (!workbenchOpen || wbStep !== "deliver") {
          openWorkbench({ step: "deliver" });
          const ta = rootEl()?.querySelector?.(
            `[data-role="pathway-how-input"][data-pathway-id="${pwId}"]`
          );
          if (ta && typeof ta.focus === "function") {
            setTimeout(() => {
              try {
                ta.focus();
              } catch {
                /* ignore */
              }
            }, 0);
          }
          return;
        }
      }
    } else if (action === "cancel-edit-how") {
      editingPathwayId = null;
      editHowBuffer = "";
    } else if (action === "save-pathway-how") {
      savePathwayHow(btn.getAttribute("data-pathway-id")).catch((e) => console.warn(e));
      return;
    } else if (action === "fuse-pair") {
      fuse(btn.getAttribute("data-pathway-id"), btn.getAttribute("data-source-id"));
      return;
    } else if (action === "plug-pair") {
      plug(btn.getAttribute("data-pathway-id"), btn.getAttribute("data-crisis-id")).catch((e) =>
        console.warn(e)
      );
      return;
    } else if (action === "unfuse") {
      unfuse(btn.getAttribute("data-pathway-id"), btn.getAttribute("data-ingredient-id"));
      return;
    } else if (action === "polish-how") {
      polishHow(btn.getAttribute("data-pathway-id")).catch((e) => console.warn(e));
      return;
    } else if (action === "retry-timing") {
      const pid = btn.getAttribute("data-pathway-id");
      const pw = board()?.pathways?.[pid];
      if (pw) {
        const erroredIngs = (pw.ingredients || []).filter((ing) => ing.timingError || ing.needsTimingAssess);
        void (async () => {
          try {
            if (erroredIngs.length) {
              for (const ing of erroredIngs) {
                await assessIngredientFeasibility(pid, ing.id, { skipPathwayAssess: true });
              }
            }
            const livePw = board()?.pathways?.[pid];
            if (livePw && needsWholePathwayAssessment(livePw)) {
              await assessPathwayFeasibility(pid);
            } else if (!erroredIngs.length && livePw) {
              for (const ing of livePw.ingredients || []) {
                await assessIngredientFeasibility(pid, ing.id);
              }
            }
          } catch (e) {
            console.warn(e);
          }
        })();
      }
      return;
    } else if (action === "retry-draft-timing") {
      const did = btn.getAttribute("data-draft-id");
      const draft = wbDrafts.find(d => d.id === did);
      if (draft) {
        const initialCard = Boolean(draft.itemRef && draft.timingError && !draft.assessedYear);
        const skipBackcast = initialCard && draft.techStatus === "unbound" && !draft.techId;
        assessWorkbenchDraft(did, { initialCard, skipBackcast }).catch((e) => console.warn(e));
      }
      return;
    } else if (action === "retry-ingredient-timing") {
      const pid = btn.getAttribute("data-pathway-id");
      const iid = btn.getAttribute("data-ingredient-id");
      if (pid && iid) assessIngredientFeasibility(pid, iid).catch((e) => console.warn(e));
      return;
    } else if (action === "retry-convergence") {
      const pid = btn.getAttribute("data-pathway-id");
      if (pid) checkAiConvergence(pid).catch((e) => console.warn(e));
      return;
    } else if (action === "retry-score") {
      const pid = btn.getAttribute("data-pathway-id");
      if (pid && !isScoringPathway(pid)) {
        scoreWired(board(), { forcePathwayIds: new Set([pid]) })
          .then((scored) => commit(scored, { bill: false }))
          .catch((e) => console.warn(e));
      }
      return;
    } else if (action === "unplug") {
      unplug(btn.getAttribute("data-wire-id")).catch((e) => console.warn(e));
      return;
    } else if (action === "open-roadblock") {
      selectRoadblock(btn.getAttribute("data-challenger-id"));
    } else if (action === "close-roadblock") {
      openChallengerId = null;
    } else if (action === "roadblock-draft-ai") {
      draftRoadblockAi(btn.getAttribute("data-challenger-id")).catch((e) => console.warn(e));
      return;
    } else if (action === "roadblock-suggest") {
      if (!api.isTutorial?.()) return;
      roadblockDraft = TUTORIAL_SUGGESTED_REPLY;
      submitRoadblock(btn.getAttribute("data-challenger-id"), TUTORIAL_SUGGESTED_REPLY, {
        freeAp: true,
      }).catch((e) => console.warn(e));
      return;
    } else if (action === "roadblock-submit") {
      submitRoadblock(btn.getAttribute("data-challenger-id")).catch((e) => console.warn(e));
      return;
    } else if (action === "open-year-dialog") {
      const hudYear = api.$?.("#hud-year") || document.querySelector("#hud-year");
      hudYear?.click?.();
      return;
    } else if (action === "year-plus") {
      jumpYear(btn.getAttribute("data-years"));
      return;
    } else if (action === "jump-lane") {
      scrollLaneIntoView(btn.getAttribute("data-lane"));
      return;
    } else if (action === "tool-lobby") {
      btn.closest?.("details.ontology-tools")?.removeAttribute?.("open");
      const lobby = api.$?.("#btn-lobby") || document.querySelector("#btn-lobby");
      lobby?.click?.();
      return;
    } else if (action === "read-rule") {
      const ruleId = btn.getAttribute("data-rule-id");
      if (!ruleId) return;
      if (typeof api.openRule === "function") {
        api.openRule(ruleId);
      } else if (typeof document !== "undefined") {
        const escaped =
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(ruleId)
            : ruleId.replace(/["\\]/g, "\\$&");
        document
          .querySelector?.(`#policy-weather .policy-weather-pill[data-rule-id="${escaped}"]`)
          ?.click?.();
      }
      return;
    } else if (action === "remove-rule") {
      const ruleId = btn.getAttribute("data-rule-id");
      if (!ruleId) return;
      if (typeof api.removeRule === "function") {
        api.removeRule(ruleId);
      } else if (typeof document !== "undefined") {
        const escaped =
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(ruleId)
            : ruleId.replace(/["\\]/g, "\\$&");
        document
          .querySelector?.(`#policy-weather .policy-weather-x[data-rule-id="${escaped}"]`)
          ?.click?.();
      }
      return;
    } else if (action === "tool-rd") {
      btn.closest?.("details.ontology-tools")?.removeAttribute?.("open");
      rollRdOnIngredient(
        btn.getAttribute("data-pathway-id"),
        btn.getAttribute("data-ingredient-id")
      ).catch((e) => console.warn(e));
      return;
    } else if (action === "tool-rd-draft") {
      rollRdOnDraft(btn.getAttribute("data-draft-id"));
      return;
    } else if (action === "tool-rd-ingredient") {
      rollRdOnIngredient(
        btn.getAttribute("data-pathway-id"),
        btn.getAttribute("data-ingredient-id")
      ).catch((e) => console.warn(e));
      return;
    } else if (action === "tool-argument-draft") {
      const draftId = btn.getAttribute("data-draft-id");
      const draft = wbDrafts.find((d) => d.id === draftId);
      if (!draft) return;
      argumentTargetKind = "draft";
      argumentTargetDraftId = draft.id;
      argumentTargetPathwayId = null;
      argumentTargetIngredientId = null;
      argumentClaim = "";
      argumentModalOpen = true;
    } else if (action === "tool-argument-ingredient") {
      const pwId = btn.getAttribute("data-pathway-id") || focusedPathwayId;
      const ingId = btn.getAttribute("data-ingredient-id");
      const pw = pwId ? board()?.pathways?.[pwId] : null;
      if (!pw || !(pw.ingredients || []).some((r) => r.id === ingId)) return;
      argumentTargetKind = "ingredient";
      argumentTargetDraftId = null;
      argumentTargetPathwayId = pwId;
      argumentTargetIngredientId = ingId;
      argumentClaim = "";
      argumentModalOpen = true;
    } else if (action === "tool-argument") {
      btn.closest?.("details.ontology-tools")?.removeAttribute?.("open");
      if (!Object.keys(board()?.pathways || {}).length) {
        api.flashToast?.("Create a Pathway in Lane 3 first.");
        return;
      }
      argumentTargetKind = "pathway";
      argumentTargetDraftId = null;
      argumentTargetPathwayId = btn.getAttribute("data-pathway-id") || focusedPathwayId;
      argumentTargetIngredientId = null;
      argumentClaim = "";
      argumentModalOpen = true;
    } else if (action === "close-argument") {
      argumentModalOpen = false;
    } else if (action === "tool-collection") {
      btn.closest?.("details.ontology-tools")?.removeAttribute?.("open");
      showCollection().catch((e) => console.warn(e));
      return;
    } else if (action === "set-flow") {
      setBoardFlow(btn.getAttribute("data-flow"));
      return;
    } else if (action === "toggle-tech-hints") {
      toggleTechHints();
      return;
    } else if (action === "wb-frame-crisis") {
      openWorkbenchForCrisis(btn.getAttribute("data-crisis-id"));
      return;
    } else if (action === "wb-conv-pick" || action === "wb-add-ideate-tech") {
      pickIdeateTech(btn.getAttribute("data-tech-id"), { addToBoard: true });
      return;
    } else if (action === "wb-toggle-ideate-tech") {
      pickIdeateTech(btn.getAttribute("data-tech-id"));
      return;
    } else if (action === "wb-toggle-ideate-uc") {
      const ucId = btn.getAttribute("data-id");
      if (ucId) {
        setUseCaseSelected(ucId, !selectedUseCaseIds.includes(ucId));
        paint();
      }
      return;
    } else if (action === "wb-set-ideas-filter") {
      setWorkbenchIdeasFilter(btn.getAttribute("data-filter"));
      return;
    } else if (action === "wb-pair-pathway-tech") {
      pairPathwayWithTech(
        btn.getAttribute("data-tech-id"),
        btn.getAttribute("data-pathway-id")
      );
      return;
    } else if (action === "wb-conv-clear") {
      clearConvergencePair();
      return;
    } else if (action === "wb-conv-toggle") {
      toggleConvergenceCollapse();
      return;
    } else if (action === "commit-proposed-tech") {
      commitProposedTech(
        btn.getAttribute("data-pathway-id"),
        btn.getAttribute("data-ingredient-id")
      );
      return;
    } else if (action === "open-workbench-smart") {
      openWorkbenchFromLane();
      return;
    } else if (action === "open-workbench-picker") {
      openWorkbenchPicker();
      return;
    } else if (action === "open-pathway-detail") {
      openPathwayDetail(btn.getAttribute("data-pathway-id"));
      return;
    } else if (action === "wb-choose-flow") {
      chooseWorkbenchFlow(btn.getAttribute("data-flow"));
      return;
    } else if (action === "wb-set-step") {
      setWorkbenchStep(btn.getAttribute("data-step"));
      return;
    } else if (action === "wb-toggle-add-tech" || action === "wb-toggle-conv" || action === "wb-toggle-tech-pair") {
      toggleWorkbenchAddTech();
      return;
    } else if (action === "wb-conv-expand-family") {
      const fid = btn.getAttribute("data-family-id");
      wbConvFamilyId = wbConvFamilyId === fid ? null : fid;
    } else if (action === "toggle-workbench") {
      toggleWorkbench();
      return;
    } else if (action === "wb-set-diamond") {
      setWorkbenchDiamond(btn.getAttribute("data-diamond"));
      return;
    } else if (action === "wb-toggle-clue") {
      toggleDiscoveryClue(btn.getAttribute("data-clue-id"));
      return;
    } else if (action === "wb-add-insight") {
      addPlayerDiscoveryInsight();
      return;
    } else if (action === "wb-remove-clue") {
      removeCustomClue(btn.getAttribute("data-clue-id"));
      return;
    } else if (action === "wb-deal-discover-ai") {
      if (GAME.decisionsApiOnly) return;
      dealDiscoveryInsightsAi().catch((e) => console.warn(e));
      return;
    } else if (action === "wb-pick-hmw") {
      pickHmwCandidate(btn.getAttribute("data-hmw"), btn.getAttribute("data-hmw-id"));
      return;
    } else if (action === "wb-remove-hmw") {
      removeHmwOption(btn.getAttribute("data-hmw-id"), btn.getAttribute("data-hmw"));
      return;
    } else if (action === "wb-restore-hmw") {
      restoreDismissedHmw();
      return;
    } else if (action === "wb-deal-hmw-ai") {
      if (GAME.decisionsApiOnly) return;
      dealHmwOptionsAi().catch((e) => console.warn(e));
      return;
    } else if (action === "wb-lock-hmw") {
      lockHmwAndIdeate();
      return;
    } else if (action === "wb-clear-hmw") {
      clearHmwBrief();
      return;
    } else if (action === "wb-set-method") {
      setWorkbenchMethod(btn.getAttribute("data-method"));
      return;
    } else if (action === "wb-pick-scarcity") {
      pickWorkbenchScarcity(btn.getAttribute("data-label"));
      return;
    } else if (action === "wb-clear-scarcity") {
      wbScarcityFocus = "";
      persistLocalWorkbench();
    } else if (action === "wb-sit-select") {
      selectSitLens(btn.getAttribute("data-lens"));
      return;
    } else if (action === "wb-scamper-toggle") {
      toggleScamperLetter(btn.getAttribute("data-letter"));
      return;
    } else if (action === "wb-scamper-top3") {
      pickTop3Scamper();
      return;
    } else if (action === "wb-add-player-draft") {
      addPlayerWorkbenchDraft();
      return;
    } else if (action === "wb-add-nonemtech-draft") {
      addNonEmTechDraft();
      return;
    } else if (action === "wb-add-human-bridge") {
      addHumanBridgeToPathway(btn.getAttribute("data-pathway-id"));
      return;
    } else if (action === "wb-retry-art") {
      const row = wbDrafts.find(d => d.id === btn.getAttribute("data-idea-id"));
      if (row?.itemRef && !row.artUrl && !row.artPending) {
        void fetchArtForWorkbenchIdeas([row]);
        paint();
      }
      return;
    } else if (action === "wb-start-pathway" || action === "wb-mint-idea") {
      startPathwayFromIdea(btn.getAttribute("data-idea-id") || btn.getAttribute("data-draft-id"));
      return;
    } else if (action === "wb-add-to-pathway") {
      btn.closest?.("details")?.removeAttribute?.("open");
      addIdeaToPathway(
        btn.getAttribute("data-idea-id") || btn.getAttribute("data-draft-id"),
        btn.getAttribute("data-pathway-id") || null
      );
      return;
    } else if (action === "wb-select-pathway") {
      selectTargetPathway(btn.getAttribute("data-pathway-id"));
      return;
    } else if (action === "wb-return-ingredient") {
      returnIngredientToIdeas(
        btn.getAttribute("data-pathway-id"),
        btn.getAttribute("data-ingredient-id")
      );
      return;
    } else if (action === "wb-break-pathway") {
      btn.closest?.("details")?.removeAttribute?.("open");
      breakPathwayIntoIdeas(btn.getAttribute("data-pathway-id"));
      return;
    } else if (action === "wb-deal-ai") {
      if (GAME.decisionsApiOnly) return;
      dealWorkbenchAiDrafts(btn.getAttribute("data-scope") || "focused").catch((e) =>
        console.warn(e)
      );
      return;
    } else if (action === "wb-toggle-stage") {
      toggleStageDraft(btn.getAttribute("data-draft-id"));
      return;
    } else if (action === "wb-delete-draft") {
      deleteWorkbenchDraft(btn.getAttribute("data-draft-id"));
      return;
    } else if (action === "wb-clear-drafts") {
      clearWorkbenchDrafts({ scoped: true });
      return;
    } else if (action === "wb-remix") {
      btn.closest?.("details")?.removeAttribute?.("open");
      remixInWorkbench(
        btn.getAttribute("data-source-kind"),
        btn.getAttribute("data-source-id"),
        btn.getAttribute("data-target-method")
      );
      return;
    } else if (action === "wb-remix-roadblock") {
      remixRoadblockInWorkbench(btn.getAttribute("data-challenger-id"));
      return;
    } else if (action === "wb-mint-staged") {
      mintStagedDrafts();
      return;
    } else if (action === "wb-fuse-staged") {
      fuseStagedIntoPathway(btn.getAttribute("data-pathway-id"));
      return;
    } else if (action === "wb-rail-toggle-tech") {
      const tid = btn.getAttribute("data-tech-id");
      if (tid) {
        focusedTechId = tid;
        wbRailExpandedTechId = wbRailExpandedTechId === tid ? null : tid;
      }
    } else if (action === "prune-unused") {
      pruneUnused();
      return;
    } else if (action === "open-considerations") {
      if (futuristToolbar()?.visible) api.openConsiderations?.();
      return;
    } else if (action === "tool-share") {
      btn.closest?.("details.ontology-tools")?.removeAttribute?.("open");
      if (typeof api.sharePuzzle === "function") api.sharePuzzle();
      else document.querySelector("[data-share-puzzle]")?.click();
      return;
    } else {
      return;
    }
    paint();
  }

  /**
   * Focus-safe input tracking: updates in-memory buffers WITHOUT wiping DOM!
   */
  function onInput(event) {
    const el = event.target;
    const role = el?.getAttribute?.("data-role");
    if (
      role === "pathway-how-input" ||
      role === "roadblock-text" ||
      Object.values(WORKSHOP_DRAFT_FIELDS).some((field) => field.role === role)
    ) {
      // The input handler below synchronizes the live value before voice reads it.
      queueMicrotask(() => api.onWorkshopToolContextChange?.());
    }
    if (role === "draft-how") {
      draftHow = el.value;
      api.onHowInput?.();
    } else if (role === "pathway-how-input") {
      editHowBuffer = el.value;
    } else if (role === "roadblock-text") {
      roadblockDraft = el.value;
    } else if (role === "wb-discovery-input") {
      wbDiscoveryInput = el.value.slice(0, 240);
    } else if (role === "wb-hmw-input") {
      wbHmwBriefRef = null;
      wbHmwBrief = el.value.slice(0, 280);
      persistLocalWorkbench();
    } else if (role === "wb-scarcity-input") {
      wbScarcityTyped = true;
      wbScarcityFocus = el.value.slice(0, 140);
      persistLocalWorkbench();
    } else if (role === "wb-draft-title") {
      wbDraftTitle = el.value.slice(0, 72);
      wbDraftUserEdited = true;
    } else if (role === "wb-draft-text") {
      wbDraftText = el.value.slice(0, 1200);
      wbDraftUserEdited = true;
    } else if (el?.matches?.('#ontology-argument textarea[name="claim"]')) {
      argumentClaim = el.value;
    }
  }

  function onSubmit(event) {
    const customForm = event.target?.closest?.("form[data-action='custom-use']");
    if (customForm) {
      event.preventDefault();
      const fd = new FormData(customForm);
      const title = String(fd.get("title") || "").trim();
      const activeTech =
        String(fd.get("techId") || "").trim() ||
        focusedTechId ||
        Object.keys(board()?.techTracks || {})[0] ||
        "";
      if (!title) return;
      if (activeTech) focusedTechId = activeTech;
      const world = techById(activeTech)?.polarity || "bits";
      const added = addCustomUseCase(board(), {
        techId: activeTech,
        title,
        blurb: title,
        world,
        milestoneYear: year(),
        milestoneStatus: "reached",
      });
      selectedUseCaseIds = [...selectedUseCaseIds, added.id];
      traceSelection = { type: "usecase", id: added.id };
      customUseOpen = false;
      recordActivity(`Added custom use case: ${title}`);
      commit(added.board, { bill: false });
      return;
    }

    const argForm = event.target?.closest?.("form[data-action='submit-argument']");
    if (argForm) {
      event.preventDefault();
      submitArgumentForm(argForm).catch((e) => console.warn(e));
    }
  }

  function onChange(event) {
    const root = rootEl();
    if (event.target?.matches?.('#ontology-argument select[name="pathwayId"]')) {
      argumentTargetPathwayId = event.target.value;
      return;
    }
    const seedSel = event.target?.closest?.("select[data-action='wb-pick-seed']");
    if (seedSel && root?.contains(seedSel)) {
      selectRemixSeedByKey(seedSel.value);
      return;
    }
    const sel = event.target?.closest?.("select[data-action='select-trend']");
    if (!sel || !root?.contains(sel)) return;
    const techId = sel.getAttribute("data-tech-id");
    if (techId && sel.value) {
      if (selectedTrendByTech.get(techId) !== sel.value) expandedUseCaseId = null;
      selectedTrendByTech.set(techId, sel.value);
      paint();
    }
  }

  function wireDom() {
    if (wired) return;
    const root = rootEl();
    if (!root?.addEventListener) return;
    wired = true;
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    root.addEventListener("input", onInput);
    root.addEventListener("submit", onSubmit);
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const dialog = activeBoardDialog(root);
      if (!dialog?.contains(event.target)) return;
      const stops = [...dialog.querySelectorAll(dialogTabStops)].filter((el) =>
        el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length &&
        api.canFocusDialogControl?.(el) !== false
      );
      const current = stops.indexOf(event.target);
      const next = event.shiftKey
        ? (current <= 0 ? stops.length - 1 : current - 1)
        : (current + 1) % stops.length;
      event.preventDefault();
      (stops[next] || dialog).focus();
    });
    if (typeof window !== "undefined") {
      window.addEventListener("resize", scheduleWireSync, { passive: true });
    }
    if (typeof document !== "undefined") {
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (openChallengerId || argumentModalOpen) return;
        if (document.querySelector("#collector-cards")?.open) return;
        if (document.querySelector(".workshop-layout.is-vision-peek")) return;
        if (wbAddTechOpen) {
          wbAddTechOpen = false;
          paint();
          return;
        }
        if (workbenchOpen) {
          closeWorkbench();
          return;
        }
        if (techModalOpen) {
          closeTechModal();
          return;
        }
        if (customUseOpen) {
          customUseOpen = false;
          paint();
          return;
        }
        if (traceSelection) {
          traceSelection = null;
          paint();
        }
      });
    }
    api.onSignedIn?.(() => {
      collectionCards = null;
      collectionLoad = null;
    });
    let activeDrag = null;

    function asElement(node) {
      if (!node) return null;
      return node.nodeType === 3 ? node.parentElement || null : node;
    }

    function parseDragPayload(payload) {
      const s = String(payload || "");
      if (s.startsWith("path:")) return { kind: "path", id: s.slice(5) };
      if (s.startsWith("draft:")) return { kind: "draft", id: s.slice(6) };
      if (s.startsWith("use:")) return { kind: "use", id: s.slice(4) };
      if (s.startsWith("ing:")) {
        const rest = s.slice(4);
        const sep = rest.indexOf(":");
        if (sep > 0) {
          return { kind: "ing", pathwayId: rest.slice(0, sep), id: rest.slice(sep + 1) };
        }
      }
      return null;
    }

    function clearDropHovers(exceptEl = null) {
      root.querySelectorAll?.(".is-drop-hover").forEach((el) => {
        if (el !== exceptEl) el.classList.remove("is-drop-hover");
      });
    }

    function resolveDropTarget(rawTarget, drag) {
      const targetEl = asElement(rawTarget);
      if (!targetEl?.closest) return null;
      if (drag?.kind === "path") {
        const crisisCard = targetEl.closest("[data-crisis-id]");
        if (crisisCard) return crisisCard;
        const problemLane = targetEl.closest("[data-lane='problem']");
        if (problemLane) {
          const allCrisisCards = problemLane.querySelectorAll?.("[data-crisis-id]");
          if (allCrisisCards && allCrisisCards.length === 1) return allCrisisCards[0];
          return null;
        }
        const pwCard = targetEl.closest("[data-pathway-id]");
        if (pwCard && pwCard.getAttribute("data-pathway-id") !== drag.id) {
          return pwCard;
        }
        return null;
      }
      if (drag?.kind === "draft") {
        const pwTarget = targetEl.closest("[data-drop='wb-fuse-pathway']");
        if (pwTarget) return pwTarget;
        const newPwZone = targetEl.closest("[data-drop='wb-new-pathway']");
        if (newPwZone) return newPwZone;
        return targetEl.closest("[data-drop='wb-assemble-canvas'], [data-drop='wb-stage']");
      }
      if (drag?.kind === "ing") {
        const ideasBench = targetEl.closest("[data-drop='wb-ideas-bench']");
        if (ideasBench) return ideasBench;
        const otherPw = targetEl.closest("[data-drop='wb-fuse-pathway']");
        if (otherPw && otherPw.getAttribute("data-pathway-id") !== drag.pathwayId) {
          return otherPw;
        }
        const newPwZone = targetEl.closest("[data-drop='wb-new-pathway']");
        if (newPwZone) return newPwZone;
        return null;
      }
      if (drag?.kind === "use") {
        return targetEl.closest(
          "[data-drop='wb-ideas-bench'], [data-drop='wb-assemble-canvas'], [data-drop='wb-stage'], [data-lane='pathway']"
        );
      }
      return targetEl.closest("[data-drop]");
    }

    function handleDragHover(event) {
      const zone = resolveDropTarget(event.target, activeDrag);
      clearDropHovers(zone);
      if (!zone) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
      zone.classList.add("is-drop-hover");
    }

    root.addEventListener("dragstart", (event) => {
      const targetEl = asElement(event.target);
      if (targetEl?.closest?.("textarea, input, select")) return;
      const card = targetEl?.closest?.(
        "[data-wb-ing-drag], [data-wb-draft-id], [data-usecase-id], [data-pathway-id]"
      );
      if (!card) return;
      let payload = "";
      if (card.getAttribute("data-wb-ing-drag")) {
        const raw = card.getAttribute("data-wb-ing-drag") || "";
        const sep = raw.indexOf(":");
        if (sep <= 0) return;
        const pwId = raw.slice(0, sep);
        const ingId = raw.slice(sep + 1);
        activeDrag = { kind: "ing", pathwayId: pwId, id: ingId };
        payload = `ing:${pwId}:${ingId}`;
      } else if (card.getAttribute("data-wb-draft-id")) {
        const did = card.getAttribute("data-wb-draft-id");
        activeDrag = { kind: "draft", id: did };
        payload = `draft:${did}`;
      } else if (card.getAttribute("data-usecase-id")) {
        const uid = card.getAttribute("data-usecase-id");
        activeDrag = { kind: "use", id: uid };
        payload = `use:${uid}`;
      } else {
        const pid = card.getAttribute("data-pathway-id");
        activeDrag = { kind: "path", id: pid };
        payload = `path:${pid}`;
        root.classList?.add("is-dragging-pathway");
      }
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "all";
        try {
          event.dataTransfer.setData("application/x-future-forge", payload);
        } catch {}
        try {
          event.dataTransfer.setData("text/plain", payload);
        } catch {}
      }
      card.classList.add("is-dragging");
    });
    root.addEventListener("dragend", (event) => {
      activeDrag = null;
      root.classList?.remove("is-dragging-pathway");
      asElement(event.target)?.closest?.(".is-dragging")?.classList.remove("is-dragging");
      root.querySelectorAll?.(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
      clearDropHovers();
    });
    root.addEventListener("dragenter", handleDragHover);
    root.addEventListener("dragover", handleDragHover);
    root.addEventListener("dragleave", (event) => {
      const zone = resolveDropTarget(event.target, activeDrag);
      const related = asElement(event.relatedTarget);
      if (zone && !zone.contains?.(related)) {
        zone.classList.remove("is-drop-hover");
      }
    });
    root.addEventListener("drop", (event) => {
      const dragSnapshot = activeDrag;
      activeDrag = null;
      root.classList?.remove("is-dragging-pathway");
      root.querySelectorAll?.(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
      clearDropHovers();
      const targetEl = asElement(event.target);
      const customPayload = (() => {
        try {
          return event.dataTransfer?.getData("application/x-future-forge") || "";
        } catch {
          return "";
        }
      })();
      const textPayload = (() => {
        try {
          return event.dataTransfer?.getData("text/plain") || "";
        } catch {
          return "";
        }
      })();
      const effectiveDrag =
        dragSnapshot ||
        parseDragPayload(customPayload) ||
        parseDragPayload(textPayload);
      const zone = resolveDropTarget(targetEl, effectiveDrag);
      if (!zone || !effectiveDrag?.id) return;
      event.preventDefault();
      const dropKind = zone.getAttribute("data-drop");
      if (effectiveDrag.kind === "draft") {
        const draftId = effectiveDrag.id;
        if (dropKind === "wb-fuse-pathway") {
          const targetPwId =
            zone.getAttribute("data-pathway-id") ||
            targetEl?.closest?.("[data-pathway-id]")?.getAttribute("data-pathway-id");
          if (targetPwId) addIdeaToPathway(draftId, targetPwId);
        } else if (dropKind === "wb-new-pathway") {
          startPathwayFromIdea(draftId);
        } else if (dropKind === "wb-assemble-canvas") {
          addIdeaToPathway(draftId);
        } else if (dropKind === "wb-stage") {
          stageDraft(draftId);
        }
        return;
      }
      if (effectiveDrag.kind === "ing") {
        if (dropKind === "wb-ideas-bench") {
          returnIngredientToIdeas(effectiveDrag.pathwayId, effectiveDrag.id);
        } else if (dropKind === "wb-fuse-pathway") {
          const targetPwId =
            zone.getAttribute("data-pathway-id") ||
            targetEl?.closest?.("[data-pathway-id]")?.getAttribute("data-pathway-id");
          if (targetPwId && targetPwId !== effectiveDrag.pathwayId) {
            moveIngredientBetweenPathways(effectiveDrag.pathwayId, effectiveDrag.id, targetPwId);
          }
        } else if (dropKind === "wb-new-pathway") {
          moveIngredientBetweenPathways(effectiveDrag.pathwayId, effectiveDrag.id, "new");
        }
        return;
      }
      if (
        effectiveDrag.kind === "use" &&
        (dropKind === "pathway" ||
          dropKind === "wb-ideas-bench" ||
          dropKind === "wb-stage" ||
          dropKind === "wb-assemble-canvas")
      ) {
        const ucId = effectiveDrag.id;
        const uc = board()?.useCases?.[ucId];
        if (!uc) return;
        if (uc.techId) focusedTechId = uc.techId;
        if (workbenchOpen) {
          if (!selectedUseCaseIds.includes(ucId)) {
            selectedUseCaseIds = [...selectedUseCaseIds, ucId];
          }
          wbDiamond = "solution";
          wbMethod = "seed";
          if (wbStep === "picker" || wbStep === "discover" || wbStep === "define") {
            wbStep = "ideate";
          }
          paint();
        } else {
          selectedUseCaseIds = [ucId];
          workbenchOpen = true;
          wbFlow = "quick";
          wbMethod = "seed";
          wbStep = "ideate";
          wbDiamond = "solution";
          persistLocalWorkbench();
          paint();
        }
      } else if (effectiveDrag.kind === "path") {
        const sourceId = effectiveDrag.id;
        const crisisId =
          zone.getAttribute("data-crisis-id") ||
          targetEl?.closest?.("[data-crisis-id]")?.getAttribute("data-crisis-id") ||
          null;
        if (crisisId) {
          plug(sourceId, crisisId).catch((e) => console.warn(e));
        } else if (dropKind === "pathway" || dropKind === "wb-fuse-pathway") {
          const targetId =
            zone.getAttribute("data-pathway-id") ||
            targetEl?.closest?.("[data-pathway-id]")?.getAttribute("data-pathway-id");
          if (targetId && targetId !== sourceId) {
            fuse(targetId, sourceId);
          }
        }
      }
    });
  }

  function afterYearPressureRise(rise, years = 1) {
    const current = board();
    if (!isPathwayBoard(current)) return;
    const next = structuredClone(current);
    // Pre-annual saves have no assessment year. Capture the last known score
    // before commit advances questYear and timing can change the impact key.
    if (usesAnnualScoring()) {
      for (const pw of Object.values(next.pathways || {})) {
        const impact = next.pathwayImpacts?.[pathwayContentFingerprint(pw, next)];
        if (!impact || impact.assessedYear != null || impact.earlyBlocked || impact.error || impact.pending) continue;
        impact.assessedYear = year() - years;
        impact.design = pathwayDesignFingerprint(pw, next);
      }
    }
    if (!next.pressureBase || !Object.keys(next.pressureBase).length) {
      next.pressureBase = { ...(api.getPressure?.() || {}) };
    }
    next.pressureBase = applyPressureRiseYears(next.pressureBase, rise || {}, years);
    commit(next, { bill: false });
  }

  let workshopToolRun = "";
  let workshopToolRevision = 0;
  let previousWorkshopToolData = "";
  const usedWorkshopActions = new Set();
  let workshopActivitySeq = 0;
  let workshopActivity = [];

  function logIdea(ing) {
    if (!ing || typeof ing !== "object") return null;
    const tech = ing.techId ? String(techById(ing.techId)?.name || "") : "";
    const text = ideaIdentityText(ing.title, ing.howText);
    if (!text && !tech) return null;
    return { text: text || "Idea", tech };
  }

  function logIdeas(list) {
    return (Array.isArray(list) ? list : []).map(logIdea).filter(Boolean).slice(0, 12);
  }

  function pathwayLogText(pw) {
    if (!pw) return "";
    const how = String(composePathwayHow(pw) || "").trim();
    if (how) return how;
    return (pw.ingredients || [])
      .map((ing) => String(ing.howText || ing.title || "").trim())
      .filter(Boolean)
      .join(" ");
  }

  function logAction(entry) {
    appendCaptainLog({ kind: "action", tone: "neutral", ...entry });
  }

  function logAssessment(entry) {
    appendCaptainLog({ kind: "assessment", ...entry });
  }

  function timingIsNew(prevLevel, prevReason, level, reason) {
    if (!["red", "yellow", "green"].includes(level)) return false;
    return prevLevel !== level || String(prevReason || "").trim() !== String(reason || "").trim();
  }

  function logIdeaTiming(ing, level, reason, pw) {
    if (!["red", "yellow", "green"].includes(level)) return;
    const row = formatTimingLog(level, reason);
    const multi = (pw?.ingredients || []).length >= 2;
    const idea = logIdea(ing);
    logAssessment({
      title: row.title,
      ideas: idea ? [idea] : [],
      description: multi ? pathwayLogText(pw) : "",
      partOf: multi,
      detail: row.detail,
      tone: row.tone,
    });
  }

  function logPathwayTiming(pw, level, reason) {
    if (!["red", "yellow", "green"].includes(level)) return;
    const row = formatTimingLog(level, reason);
    logAssessment({
      title: row.title,
      ideas: logIdeas(pw?.ingredients),
      description: pathwayLogText(pw),
      detail: row.detail,
      tone: row.tone,
    });
  }

  function logPathwayScoreEntry(pw, score, crisisRoles) {
    const scored = formatPathwayScoreLog(score, { crisisRoles });
    if (!scored.detail) return;
    const changes = [];
    for (const role of crisisRoles) {
      const prior = score.previousImpact?.crisisDelta?.[role];
      const current = score.crisisDelta?.[role];
      if (!Number.isFinite(prior) || !Number.isFinite(current) || prior === current) continue;
      const label = Object.values(board()?.crises || {}).find((c) => c.role === role)?.name || role;
      changes.push(`${label} (${score.previousImpact.year} → ${year()}): ${prior} → ${current}`);
    }
    logAssessment({
      title: scored.title,
      ideas: logIdeas(pw?.ingredients),
      description: pathwayLogText(pw),
      detail: [...changes, scored.detail].join("\n"),
      tone: scored.tone,
    });
  }

  function recordActivity(summary) {
    const text = String(summary || "").trim().slice(0, 180);
    if (!text) return;
    const last = workshopActivity.at(-1);
    if (last && last.summary === text) return;
    workshopActivitySeq += 1;
    workshopActivity = [...workshopActivity.slice(-15), { seq: workshopActivitySeq, summary: text }];
  }

  function resetWorkshopToolScope() {
    workshopToolRun = `workshop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    workshopToolRevision = 0;
    previousWorkshopToolData = "";
    workshopToolHighlight = null;
    usedWorkshopActions.clear();
    workshopActivitySeq = 0;
    workshopActivity = [];
  }

  function getWorkshopToolSnapshot() {
    const current = board();
    if (!isPathwayBoard(current)) return null;
    if (!workshopToolRun) resetWorkshopToolScope();
    const view = viewOf(current);
    const milestones = view.catalog.flatMap(({ id: techId }) => {
      const dealt = current.techTracks[techId]?.activeMilestoneIds || [];
      return (trackFor(techId)?.milestones || []).map((row) => ({
        id: row.id, techId, label: row.label, year: row.year,
        forecast: Number(row.year) > view.year, dealt: dealt.includes(row.id),
        capabilityId: row.capabilityId, status: row.status, detail: row.detail, attribution: row.attribution,
        useCases: row.useCases?.map(({ id, title }) => ({ id, title })),
      }));
    });
    const snapshot = buildWorkshopToolSnapshot({
      runId: workshopToolRun,
      view,
      board: current,
      milestones,
      activity: workshopActivity,
      uiExtra: {
        traceSelection,
        customUseOpen,
        editingPathwayId,
        editHowBuffer,
        roadblockDraft,
      },
    });
    const serialized = JSON.stringify(snapshot.sections);
    if (serialized !== previousWorkshopToolData) {
      previousWorkshopToolData = serialized;
      workshopToolRevision += 1;
    }
    return { ...snapshot, revision: String(workshopToolRevision) };
  }

  const toolError = (error) => ({ ok: false, error });

  function highlightToolTarget(selector, matches = () => true) {
    const root = rootEl();
    if (!root) return false;
    workshopToolHighlight = { selector, matches };
    return paintToolHighlight(root, true);
  }

  function resolveRef(raw, kind, batch) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (s === WORKSHOP_SYMBOLIC_REFS.useCase) return batch.lastUseCaseId || "";
    if (s === WORKSHOP_SYMBOLIC_REFS.idea) return batch.lastIdeaId || "";
    if (s === WORKSHOP_SYMBOLIC_REFS.pathway) return batch.lastPathwayId || "";
    if (s === WORKSHOP_SYMBOLIC_REFS.tech) return batch.lastTechId || "";
    if (s === WORKSHOP_SYMBOLIC_REFS.wire) return batch.lastWireId || "";
    return s;
  }

  function ensureWorkbenchStepForTool(step) {
    if (techModalOpen) closeTechModal();
    if (!workbenchOpen) {
      workbenchOpen = true;
      wbAddTechOpen = false;
      if (step !== "picker") wbStarted = true;
      if (step === "discover" || step === "define") {
        wbFlow = "double-diamond";
        wbDiamond = "problem";
      } else {
        if (!stepsForWorkbenchFlow(wbFlow).some((s) => s.id === step)) wbFlow = "quick";
        wbDiamond = "solution";
      }
      wbStep = step;
      persistLocalWorkbench();
      paint();
      return;
    }
    if (wbStep !== step) {
      if (!stepsForWorkbenchFlow(wbFlow).some((s) => s.id === step)) {
        wbFlow = step === "discover" || step === "define" ? "double-diamond" : "quick";
      }
      setWorkbenchStep(step);
    }
  }

  function prefillByTool(action) {
    const { field, text } = action.args;
    const config = Object.hasOwn(WORKSHOP_DRAFT_FIELDS, field) && WORKSHOP_DRAFT_FIELDS[field];
    if (!config) return toolError("invalid_arguments");
    const value = String(text || "").trim().slice(0, config.limit);
    if (!value) return toolError("invalid_arguments");
    if (field === "hmw" && wbHmwLocked) {
      wbHmwLocked = false;
    }
    ensureWorkbenchStepForTool(config.step);
    if (field === "discovery") wbDiscoveryInput = value;
    else if (field === "hmw") {
      wbHmwBriefRef = null;
      wbHmwBrief = value;
      persistLocalWorkbench();
    } else if (field === "idea_title") {
      wbDraftTitle = value;
      wbDraftUserEdited = true;
      wbDraftAutoKey = null;
    } else if (field === "idea") {
      wbDraftText = value;
      wbDraftUserEdited = true;
      wbDraftAutoKey = null;
    }
    paint();
    const root = rootEl();
    const dialog = root && activeBoardDialog(root);
    const input =
      dialog?.id === "ontology-workbench-modal"
        ? dialog.querySelector(`[data-role="${config.role}"]`)
        : root?.querySelector?.(`[data-role="${config.role}"]`);
    if (input && typeof input.value === "string") {
      input.value = value;
    }
    highlightToolTarget(`[data-role="${config.role}"]`, () => true);
    recordActivity(`Co-inventor updated Workbench ${field} draft`);
    api.flashToast?.(`Co-inventor filled the ${field.replace("_", " ")} draft.`);
    return { ok: true, status: "prefilled", field };
  }

  function selectEmtechByTool(args, batch) {
    const current = board();
    if (!isPathwayBoard(current)) return toolError("workshop_unavailable");
    const act = String(args.action || "");
    if (act === "set_flow") {
      const targetFlow = args.flow === "problem-first" ? "problem-first" : "tech-first";
      setBoardFlow(targetFlow);
      recordActivity(`Switched to ${targetFlow === "problem-first" ? "Problem-first" : "Tech-first"} flow`);
      api.flashToast?.(
        targetFlow === "problem-first"
          ? "Switched to Problem → Tech view."
          : "Switched to Tech → Problem view."
      );
      return { ok: true, status: "flow_changed", flow: targetFlow };
    }
    const techId = resolveRef(args.techId, "tech", batch);
    const tech = techById(techId);
    if (!tech) return toolError("unknown_target");

    if (act === "add" || act === "focus") {
      const existed = Boolean(current.techTracks?.[techId]);
      focusedTechId = techId;
      traceSelection = { type: "tech", id: techId };
      batch.lastTechId = techId;
      if (!existed) {
        commit(addTechTrack(current, techId), { bill: false });
        recordActivity(`Added ${tech.name} to Lane 1`);
        api.flashToast?.(`Added ${tech.name} to Lane 1.`);
      } else {
        paint();
        recordActivity(`Focused ${tech.name}`);
        api.flashToast?.(`Selected ${tech.name}.`);
      }
      highlightToolTarget("article[data-tech-id]", (el) => el.getAttribute("data-tech-id") === techId);
      return {
        ok: true,
        status: existed ? "tech_focused" : "tech_added",
        techId,
        techName: tech.name,
      };
    }

    if (act === "remove") {
      if (!current.techTracks?.[techId]) return toolError("unknown_target");
      commit(removeTechTrack(current, techId), { bill: false });
      if (focusedTechId === techId) {
        focusedTechId = Object.keys(board()?.techTracks || {})[0] || null;
      }
      recordActivity(`Removed ${tech.name} from Lane 1`);
      api.flashToast?.(`Removed ${tech.name}.`);
      return { ok: true, status: "tech_removed", techId, techName: tech.name };
    }

    if (act === "deal_milestone") {
      const msId = String(args.milestoneId || "").trim();
      const milestone = (trackFor(techId)?.milestones || []).find((m) => m.id === msId);
      if (!milestone) return toolError("unknown_target");
      if (!dealMilestone(techId, msId)) return toolError("action_unavailable");
      batch.lastTechId = techId;
      const firstUc = Object.values(board()?.useCases || {}).find(
        (uc) => uc.techId === techId && uc.milestoneId === msId
      );
      if (firstUc?.id) batch.lastUseCaseId = firstUc.id;
      recordActivity(`Picked ${tech.name} milestone: ${milestone.label}`);
      api.flashToast?.(`Picked milestone: ${milestone.label}`);
      if (firstUc?.id) {
        highlightToolTarget("article[data-usecase-id]", (el) => el.getAttribute("data-usecase-id") === firstUc.id);
      } else {
        highlightToolTarget("article[data-tech-id]", (el) => el.getAttribute("data-tech-id") === techId);
      }
      return {
        ok: true,
        status: "milestone_dealt",
        techId,
        milestoneId: msId,
        useCaseId: firstUc?.id || null,
      };
    }

    if (act === "undeal_milestone") {
      const msId = String(args.milestoneId || "").trim();
      if (!(current.techTracks?.[techId]?.activeMilestoneIds || []).includes(msId)) {
        return toolError("unknown_target");
      }
      if (milestoneHasLinkedUseCases(current, techId, msId)) {
        return toolError("action_unavailable");
      }
      commit(undealMilestoneOn(current, techId, msId), { bill: false });
      recordActivity(`Removed milestone ${msId} from ${tech.name}`);
      return { ok: true, status: "milestone_undealt", techId, milestoneId: msId };
    }

    return toolError("invalid_arguments");
  }

  function linkUseCaseToTarget(useCaseId, { ideaId, pathwayId, ingredientId } = {}) {
    if (ideaId) {
      const target = wbDrafts.find((d) => d.id === ideaId);
      if (!target) return false;
      const nextIds = [...new Set([...(target.useCaseIds || []), useCaseId])];
      if (nextIds.length !== (target.useCaseIds || []).length) detachIdeaSource(target);
      target.useCaseIds = nextIds;
      const uc = board()?.useCases?.[useCaseId];
      if (!target.techId && uc?.techId && target.techStatus !== "plain") {
        target.techId = uc.techId;
        target.techStatus = "committed";
        target.world = uc.world || target.world;
      }
      persistLocalWorkbench();
      paint();
      return true;
    }
    if (pathwayId) {
      const current = board();
      const pw = current?.pathways?.[pathwayId];
      if (!pw || !(pw.ingredients || []).length) return false;
      const next = structuredClone(current);
      const nextPw = next.pathways[pathwayId];
      const ing =
        (ingredientId && nextPw.ingredients.find((r) => r.id === ingredientId)) ||
        nextPw.ingredients[0];
      if (!ing) return false;
      if (!ing.useCaseIds?.includes(useCaseId)) detachIdeaSource(ing);
      ing.useCaseIds = [...new Set([...(ing.useCaseIds || []), useCaseId])];
      next.rev = (Number(next.rev) || 0) + 1;
      commit(next, { bill: false });
      return true;
    }
    return false;
  }

  function draftUseCaseByTool(args, batch) {
    const current = board();
    if (!isPathwayBoard(current)) return toolError("workshop_unavailable");
    const techId = args.techId ? resolveRef(args.techId, "tech", batch) : "";
    if (techId && !techById(techId)) return toolError("unknown_target");
    const title = String(args.title || "").trim().slice(0, 80);
    if (!title) return toolError("invalid_arguments");
    const blurb = String(args.blurb || title).trim().slice(0, 280);
    const msYear = Number.isSafeInteger(args.year) ? args.year : year();
    const world = args.world || techById(techId)?.polarity || "bits";
    const added = addCustomUseCase(current, {
      techId,
      title,
      blurb,
      world,
      milestoneYear: msYear,
      milestoneStatus: msYear > year() ? "predicted" : "reached",
    });
    if (techId) {
      focusedTechId = techId;
      batch.lastTechId = techId;
    }
    if (args.select !== false && !selectedUseCaseIds.includes(added.id)) {
      selectedUseCaseIds = [...selectedUseCaseIds, added.id];
    }
    traceSelection = { type: "usecase", id: added.id };
    batch.lastUseCaseId = added.id;
    commit(added.board, { bill: false });

    const connectIdeaId = args.connectToIdeaId
      ? resolveRef(args.connectToIdeaId, "idea", batch)
      : "";
    const connectPathwayId = args.connectToPathwayId
      ? resolveRef(args.connectToPathwayId, "pathway", batch)
      : "";
    if (connectIdeaId) linkUseCaseToTarget(added.id, { ideaId: connectIdeaId });
    if (connectPathwayId) linkUseCaseToTarget(added.id, { pathwayId: connectPathwayId });

    highlightToolTarget("article[data-usecase-id]", (el) => el.getAttribute("data-usecase-id") === added.id);
    recordActivity(`Co-inventor drafted use case: ${title}`);
    api.flashToast?.(`Added use case: ${title}`);
    return {
      ok: true,
      status: "use_case_drafted",
      useCaseId: added.id,
      techId: techId || null,
      title,
    };
  }

  function draftInventionByTool(args, batch) {
    const current = board();
    if (!isPathwayBoard(current)) return toolError("workshop_unavailable");
    const title = String(args.title || "").trim().slice(0, 72);
    const howText = String(args.howText || "").trim().slice(0, 1200);
    if (!title || howText.length < 10) return toolError("invalid_arguments");

    const resolvedUseCaseIds = Array.isArray(args.useCaseIds)
      ? [...new Set(args.useCaseIds.map((id) => resolveRef(id, "useCase", batch)).filter((id) => current.useCases?.[id]))]
      : [];
    const firstUc = resolvedUseCaseIds.length ? current.useCases[resolvedUseCaseIds[0]] : null;

    let techId = null;
    let techStatus = "plain";
    let world = args.world || null;
    let lensLabel = "✨ Co-Inventor Idea";

    if (args.nonEmTech) {
      techId = null;
      techStatus = "plain";
      world = "plain";
      lensLabel = "✨ Co-Inventor · Non-emTech";
    } else if (args.unboundTech) {
      techId = null;
      techStatus = "unbound";
      world = world || "split";
      lensLabel = "🧭 Co-Inventor · Problem Idea";
    } else {
      const rawTech = args.techId ? resolveRef(args.techId, "tech", batch) : firstUc?.techId || "";
      if (args.techId && !techById(rawTech)) return toolError("unknown_target");
      techId = rawTech && techById(rawTech) ? rawTech : null;
      if (techId) {
        techStatus = "committed";
        world = world || firstUc?.world || techById(techId)?.polarity || "bits";
        if (!current.techTracks?.[techId]) {
          commit(addTechTrack(board(), techId), { bill: false });
        }
        focusedTechId = techId;
        batch.lastTechId = techId;
      } else if (boardFlow === "problem-first") {
        techStatus = "unbound";
        world = world || "split";
        lensLabel = "🧭 Co-Inventor · Problem Idea";
      } else {
        techStatus = "plain";
        world = world || "plain";
      }
    }

    const idea = addPlayerWorkbenchDraft({
      title,
      howText,
      techId,
      techStatus,
      world,
      lensLabel,
      method: "seed",
      author: "ai",
    });
    if (!idea) return toolError("action_unavailable");

    if (resolvedUseCaseIds.length) {
      idea.useCaseIds = [...new Set([...(idea.useCaseIds || []), ...resolvedUseCaseIds])];
      if (!idea.collectorCardId && firstUc?.collectorCardId) {
        idea.collectorCardId = firstUc.collectorCardId;
      }
      persistLocalWorkbench();
    }
    batch.lastIdeaId = idea.id;

    if (args.openWorkbench !== false) {
      ensureWorkbenchStepForTool("ideate");
    } else {
      paint();
    }
    highlightToolTarget("[data-wb-draft-id]", (el) => el.getAttribute("data-wb-draft-id") === idea.id);
    recordActivity(`Co-inventor staged Workbench idea: ${idea.title}`);
    api.flashToast?.(`Drafted idea in Workbench: ${idea.title}`);
    return {
      ok: true,
      status: "invention_drafted",
      ideaId: idea.id,
      techId: idea.techId || null,
      title: idea.title,
    };
  }

  function draftPathwayDescriptionByTool(args, batch) {
    const current = board();
    if (!isPathwayBoard(current)) return toolError("workshop_unavailable");
    const pathwayId = resolveRef(args.pathwayId, "pathway", batch);
    if (!pathwayId || !current.pathways?.[pathwayId]) return toolError("unknown_target");
    const text = String(args.howText || "").trim().slice(0, 4000);
    if (text.length < 8) return toolError("invalid_arguments");
    focusedPathwayId = pathwayId;
    batch.lastPathwayId = pathwayId;
    void savePathwayHow(pathwayId, text, { skipPending: true });
    highlightToolTarget("article[data-pathway-id]", (el) => el.getAttribute("data-pathway-id") === pathwayId);
    recordActivity(`Co-inventor updated description for ${pathwayId}`);
    api.flashToast?.("Updated pathway description.");
    return { ok: true, status: "pathway_updated", pathwayId };
  }

  function makeConnectionByTool(args, batch) {
    const current = board();
    if (!isPathwayBoard(current)) return toolError("workshop_unavailable");
    const kind = String(args.kind || "");

    if (kind === "start_pathway") {
      const ideaId = resolveRef(args.ideaId, "idea", batch);
      const idea = wbDrafts.find((d) => d.id === ideaId);
      if (!idea) return toolError("unknown_target");
      const ok = startPathwayFromIdea(ideaId);
      if (!ok) return toolError("action_unavailable");
      const pathwayId = focusedPathwayId;
      batch.lastPathwayId = pathwayId;
      highlightToolTarget("article[data-pathway-id]", (el) => el.getAttribute("data-pathway-id") === pathwayId);
      recordActivity(`Co-inventor started Pathway ${pathwayId} from "${idea.title}"`);
      api.flashToast?.(`Started Pathway from "${idea.title}".`);
      return { ok: true, status: "connected", kind, pathwayId, ideaId };
    }

    if (kind === "add_to_pathway") {
      const ideaId = resolveRef(args.ideaId, "idea", batch);
      const pathwayId = resolveRef(args.pathwayId, "pathway", batch);
      const idea = wbDrafts.find((d) => d.id === ideaId);
      if (!idea || !current.pathways?.[pathwayId]) return toolError("unknown_target");
      const ok = addIdeaToPathway(ideaId, pathwayId);
      if (!ok) return toolError("action_unavailable");
      batch.lastPathwayId = pathwayId;
      highlightToolTarget("article[data-pathway-id]", (el) => el.getAttribute("data-pathway-id") === pathwayId);
      recordActivity(`Co-inventor added "${idea.title}" to Pathway ${pathwayId}`);
      api.flashToast?.(`Added "${idea.title}" to Pathway.`);
      return { ok: true, status: "connected", kind, pathwayId, ideaId };
    }

    if (kind === "plug_pathway") {
      const pathwayId = resolveRef(args.pathwayId, "pathway", batch);
      const crisisId = String(args.crisisId || "").trim();
      if (!current.pathways?.[pathwayId] || !current.crises?.[crisisId]) {
        return toolError("unknown_target");
      }
      const existing = Object.values(current.wires || {}).find(
        (w) => w.pathwayId === pathwayId && w.crisisId === crisisId
      );
      if (existing) {
        batch.lastWireId = existing.id;
        batch.lastPathwayId = pathwayId;
        return { ok: true, status: "connected", kind, pathwayId, crisisId, wireId: existing.id };
      }
      void plug(pathwayId, crisisId);
      const live = board();
      const created = Object.values(live?.wires || {}).find(
        (w) => w.pathwayId === pathwayId && w.crisisId === crisisId
      );
      if (!created) return toolError("action_unavailable");
      batch.lastWireId = created.id;
      batch.lastPathwayId = pathwayId;
      highlightToolTarget("article[data-crisis-id]", (el) => el.getAttribute("data-crisis-id") === crisisId);
      const crisisName = live.crises?.[crisisId]?.name || crisisId;
      recordActivity(`Co-inventor connected ${pathwayId} to ${crisisName}`);
      api.flashToast?.(`Connected Pathway to ${crisisName}.`);
      return { ok: true, status: "connected", kind, pathwayId, crisisId, wireId: created.id };
    }

    if (kind === "unplug_pathway") {
      const wireId = resolveRef(args.wireId, "wire", batch);
      const pathwayId = resolveRef(args.pathwayId, "pathway", batch);
      const crisisId = String(args.crisisId || "").trim();
      const wire =
        (wireId && current.wires?.[wireId]) ||
        Object.values(current.wires || {}).find(
          (w) => w.pathwayId === pathwayId && w.crisisId === crisisId
        );
      if (!wire) return toolError("unknown_target");
      void unplug(wire.id);
      recordActivity(`Co-inventor disconnected wire ${wire.id}`);
      api.flashToast?.("Disconnected pathway wire.");
      return { ok: true, status: "disconnected", kind, wireId: wire.id };
    }

    if (kind === "bind_tech") {
      const techId = resolveRef(args.techId, "tech", batch);
      const tech = techById(techId);
      if (!tech) return toolError("unknown_target");
      const pathwayId = args.pathwayId ? resolveRef(args.pathwayId, "pathway", batch) : "";
      const ideaId = args.ideaId ? resolveRef(args.ideaId, "idea", batch) : "";
      const useCaseId = args.useCaseId ? resolveRef(args.useCaseId, "useCase", batch) : "";

      if (pathwayId) {
        const pw = current.pathways?.[pathwayId];
        if (!pw || !(pw.ingredients || []).length) return toolError("unknown_target");
        const ing =
          (args.ingredientId && pw.ingredients.find((r) => r.id === args.ingredientId)) ||
          pw.ingredients.find((r) => ingredientHasUncommittedTech(r)) ||
          pw.ingredients[0];
        if (!ing) return toolError("unknown_target");
        let ok = false;
        if (ingredientHasUncommittedTech(ing) || !ing.techId) {
          ok = commitProposedTech(pathwayId, ing.id, techId);
        } else {
          const next = addTechTrack(current, techId);
          const nextIng = next.pathways?.[pathwayId]?.ingredients?.find((r) => r.id === ing.id);
          if (nextIng) {
            detachIdeaSource(nextIng);
            nextIng.techId = techId;
            nextIng.techStatus = "committed";
            nextIng.world = tech.polarity || nextIng.world;
            next.rev = (Number(next.rev) || 0) + 1;
            ok = commit(next, { bill: true });
          }
        }
        if (!ok) return toolError("action_unavailable");
        batch.lastTechId = techId;
        batch.lastPathwayId = pathwayId;
        highlightToolTarget("article[data-pathway-id]", (el) => el.getAttribute("data-pathway-id") === pathwayId);
        recordActivity(`Co-inventor bound ${tech.name} to ${pathwayId}`);
        api.flashToast?.(`Connected ${tech.name} to Pathway.`);
        return { ok: true, status: "connected", kind, techId, pathwayId, ingredientId: ing.id };
      }

      if (ideaId) {
        const idea = wbDrafts.find((d) => d.id === ideaId);
        if (!idea) return toolError("unknown_target");
        if (!current.techTracks?.[techId]) {
          commit(addTechTrack(current, techId), { bill: false });
        }
        detachIdeaSource(idea);
        idea.techId = techId;
        idea.techStatus = "committed";
        idea.world = tech.polarity || idea.world;
        focusedTechId = techId;
        batch.lastTechId = techId;
        batch.lastIdeaId = ideaId;
        persistLocalWorkbench();
        paint();
        highlightToolTarget("[data-wb-draft-id]", (el) => el.getAttribute("data-wb-draft-id") === ideaId);
        recordActivity(`Co-inventor bound ${tech.name} to Workbench idea "${idea.title}"`);
        api.flashToast?.(`Connected ${tech.name} to "${idea.title}".`);
        return { ok: true, status: "connected", kind, techId, ideaId };
      }

      if (useCaseId) {
        const uc = current.useCases?.[useCaseId];
        if (!uc) return toolError("unknown_target");
        const next = addTechTrack(current, techId);
        next.useCases[useCaseId].techId = techId;
        next.useCases[useCaseId].world = tech.polarity || next.useCases[useCaseId].world;
        next.rev = (Number(next.rev) || 0) + 1;
        focusedTechId = techId;
        batch.lastTechId = techId;
        batch.lastUseCaseId = useCaseId;
        commit(next, { bill: false });
        highlightToolTarget("article[data-usecase-id]", (el) => el.getAttribute("data-usecase-id") === useCaseId);
        recordActivity(`Co-inventor linked ${tech.name} to use case "${uc.title}"`);
        api.flashToast?.(`Connected ${tech.name} to use case.`);
        return { ok: true, status: "connected", kind, techId, useCaseId };
      }

      return toolError("invalid_arguments");
    }

    if (kind === "link_use_case") {
      const useCaseId = resolveRef(args.useCaseId, "useCase", batch);
      if (!current.useCases?.[useCaseId]) return toolError("unknown_target");
      const ideaId = args.ideaId ? resolveRef(args.ideaId, "idea", batch) : "";
      const pathwayId = args.pathwayId ? resolveRef(args.pathwayId, "pathway", batch) : "";
      if (!ideaId && !pathwayId) return toolError("invalid_arguments");
      const ok = linkUseCaseToTarget(useCaseId, {
        ideaId: ideaId || null,
        pathwayId: pathwayId || null,
        ingredientId: args.ingredientId || null,
      });
      if (!ok) return toolError("unknown_target");
      batch.lastUseCaseId = useCaseId;
      if (ideaId) batch.lastIdeaId = ideaId;
      if (pathwayId) batch.lastPathwayId = pathwayId;
      recordActivity(`Co-inventor linked use case ${useCaseId}`);
      api.flashToast?.("Connected use case.");
      return { ok: true, status: "connected", kind, useCaseId, ideaId: ideaId || null, pathwayId: pathwayId || null };
    }

    return toolError("invalid_arguments");
  }

  function selectByTool({ kind, id, selected }, action, batch) {
    const current = board();
    const root = rootEl();
    const active = root && activeBoardDialog(root);
    if (active && active.id !== "ontology-workbench-modal") return toolError("action_unavailable");
    if (kind === "use_case") {
      const ucId = resolveRef(id, "useCase", batch);
      if (typeof selected !== "boolean" || !setUseCaseSelected(ucId, selected)) return toolError("unknown_target");
      paint();
      return { ok: true, status: "selected" };
    }
    if (kind === "flow") {
      return chooseWorkbenchFlow(id) ? { ok: true, status: "selected" } : toolError("unknown_target");
    }
    if (kind === "step") {
      if (id !== "picker" && !stepsForWorkbenchFlow(wbFlow).some((step) => step.id === id)) {
        return toolError("wrong_step");
      }
      setWorkbenchStep(id);
      return { ok: true, status: "selected" };
    }
    if (!workbenchOpen) {
      if (kind === "discovery_clue") ensureWorkbenchStepForTool("discover");
      else if (kind === "hmw_candidate") ensureWorkbenchStepForTool("define");
      else if (kind === "target_pathway") ensureWorkbenchStepForTool("deliver");
      else ensureWorkbenchStepForTool("ideate");
    }
    const discovery = () => resolveDiscoveryContext(current, api.getMission?.() || {}, Object.values(current.crises || {}));
    switch (kind) {
      case "discovery_clue": {
        if (wbStep !== "discover") ensureWorkbenchStepForTool("discover");
        const clue = discovery().clues.find((item) => item.id === id);
        if (!clue || typeof selected !== "boolean") return toolError("unknown_target");
        if (clue.selected !== selected) toggleDiscoveryClue(id);
        break;
      }
      case "hmw_candidate": {
        if (wbStep !== "define") ensureWorkbenchStepForTool("define");
        const candidate = discovery().hmwCandidates.find((item) => item.id === id);
        if (!candidate) return toolError("unknown_target");
        return prefillByTool({
          ...action,
          name: "prefill_workbench_draft",
          args: { field: "hmw", text: candidate.howText },
        });
      }
      case "remix_seed":
        if (wbStep !== "ideate" || !["sit", "scamper"].includes(wbMethod)) return toolError("wrong_step");
        if (!selectRemixSeedByKey(id)) return toolError("unknown_target");
        break;
      case "sit_lens":
        if (wbStep !== "ideate" || wbMethod !== "sit") return toolError("wrong_step");
        if (!selectSitLens(id)) return toolError("unknown_target");
        break;
      case "scamper_letter": {
        if (wbStep !== "ideate" || wbMethod !== "scamper") return toolError("wrong_step");
        if (typeof selected !== "boolean" || !SCAMPER_LENSES.some((lens) => lens.id === id)) return toolError("unknown_target");
        const has = wbScamperLetters.includes(id);
        if (has !== selected) {
          if (selected && wbScamperLetters.length === 3 || !selected && wbScamperLetters.length === 1) {
            return toolError("selection_limit");
          }
          toggleScamperLetter(id);
        }
        break;
      }
      case "target_pathway": {
        const pwId = resolveRef(id, "pathway", batch);
        if (wbStep !== "deliver") ensureWorkbenchStepForTool("deliver");
        if (!selectTargetPathway(pwId)) return toolError("unknown_target");
        break;
      }
      default:
        return toolError("unknown_target");
    }
    return { ok: true, status: "selected" };
  }

  function paintToolHighlight(root, scroll = false) {
    const { selector, matches } = workshopToolHighlight;
    const scope = activeBoardDialog(root) || root;
    const targets = scope.matches?.(selector) ? [scope] : [...(scope.querySelectorAll?.(selector) || [])];
    const target = targets.find(matches);
    if (!target) return false;
    const details = target.closest?.("details");
    if (details) details.open = true;
    root.querySelectorAll(".is-co-inventor-target").forEach((el) => el.classList.remove("is-co-inventor-target"));
    target.classList.add("is-co-inventor-target");
    if (scroll) target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return true;
  }

  function showByTool({ kind, id, pathwayId }, batch) {
    const root = rootEl();
    const current = board();
    if (!root) return toolError("action_unavailable");
    const dialog = activeBoardDialog(root);
    if (dialog && !["ontology-workbench-modal", "ontology-tech-detail", "ontology-tech-picker"].includes(dialog.id)) {
      return toolError("action_unavailable");
    }
    const resolvedId =
      kind === "use_case"
        ? resolveRef(id, "useCase", batch)
        : ["pathway", "pathway_detail", "edit_pathway"].includes(kind)
          ? resolveRef(id, "pathway", batch)
          : ["idea", "start_pathway", "add_to_pathway"].includes(kind)
            ? resolveRef(id, "idea", batch)
            : ["tech", "tech_detail"].includes(kind)
              ? resolveRef(id, "tech", batch)
              : id;
    const resolvedPathwayId = pathwayId ? resolveRef(pathwayId, "pathway", batch) : "";
    let selector;
    let matches;
    const attr = (key, value = resolvedId) => (el) => el.getAttribute(`data-${key}`) === value;
    const showBoard = () => {
      if (techModalOpen) closeTechModal();
      if (workbenchOpen) closeWorkbench();
    };
    switch (kind) {
      case "lane":
        if (!["tech", "use", "pathway", "problem"].includes(resolvedId)) return toolError("unknown_target");
        showBoard();
        selector = "section[data-lane]";
        matches = attr("lane");
        break;
      case "tech":
      case "tech_detail":
        if (!techById(resolvedId)) return toolError("unknown_target");
        if (kind === "tech_detail" || !current.techTracks?.[resolvedId]) {
          openTechDetail(resolvedId, "capabilities", { preview: true });
          selector = "#ontology-tech-detail";
          matches = () => true;
          break;
        }
        showBoard();
        selector = "article[data-tech-id]";
        matches = attr("tech-id");
        break;
      case "milestone": {
        const milestone = getWorkshopToolSnapshot().sections.milestones.find((row) => row.id === resolvedId);
        if (!milestone) return toolError("unknown_target");
        selectedTrendByTech.set(milestone.techId, milestone.capabilityId || GENERAL_CAPABILITY_ID);
        openTechDetail(milestone.techId, "capabilities", { preview: true });
        selector = '[data-action="toggle-modal-usecase"]';
        matches = attr("milestone-id");
        break;
      }
      case "use_case":
      case "pathway":
      case "crisis": {
        const item = { use_case: ["useCases", "usecase"], pathway: ["pathways", "pathway"],
          crisis: ["crises", "crisis"] }[kind];
        if (!current[item[0]]?.[resolvedId]) return toolError("unknown_target");
        showBoard();
        selector = `article[data-${item[1]}-id]`;
        matches = attr(`${item[1]}-id`);
        break;
      }
      case "roadblock":
        if (!current.challengers?.[resolvedId]) return toolError("unknown_target");
        showBoard();
        selector = '[data-action="open-roadblock"]';
        matches = attr("challenger-id");
        break;
      case "roadblock_detail":
        if (!selectRoadblock(resolvedId)) return toolError("unknown_target");
        paint();
        selector = "#ontology-roadblock";
        matches = () => true;
        break;
      case "pathway_detail":
      case "edit_pathway":
      case "plug": {
        const target = kind === "plug" ? resolvedPathwayId : resolvedId;
        if (!current.pathways?.[target] || (kind === "plug" && !current.crises?.[resolvedId])) return toolError("unknown_target");
        if (techModalOpen) closeTechModal();
        openPathwayDetail(target);
        selector = { pathway_detail: "#ontology-workbench-modal", edit_pathway: '[data-action="edit-pathway-how"]',
          plug: '[data-action="plug-pair"]' }[kind];
        matches = kind === "pathway_detail" ? () => true : kind === "plug" ? attr("crisis-id") : attr("pathway-id");
        break;
      }
      case "idea":
      case "start_pathway":
      case "add_to_pathway":
        if (!wbDrafts.some((draft) => draft.id === resolvedId) ||
            (kind === "add_to_pathway" && !current.pathways?.[resolvedPathwayId])) return toolError("unknown_target");
        if (techModalOpen) closeTechModal();
        setWorkbenchStep("ideate");
        selector = { idea: "[data-wb-draft-id]", start_pathway: '[data-action="wb-start-pathway"]',
          add_to_pathway: '[data-action="wb-add-to-pathway"]' }[kind];
        matches = kind === "idea" ? attr("wb-draft-id") : (el) =>
          attr("idea-id")(el) && (kind !== "add_to_pathway" || attr("pathway-id", resolvedPathwayId)(el));
        break;
      default:
        return toolError("unknown_target");
    }
    workshopToolHighlight = { selector, matches };
    if (!paintToolHighlight(root, true)) {
      workshopToolHighlight = null;
      return toolError("action_unavailable");
    }
    return { ok: true, status: "shown" };
  }

  function inspectWorkshopByTool(args) {
    const snap = getWorkshopToolSnapshot();
    if (!snap?.sections) return toolError("workshop_unavailable");
    const paged = pageWorkshopSection(snap.sections[args.section], args);
    return { ok: true, status: "inspected", ...paged.output };
  }

  function runWorkshopToolActions(actions, { confirmed = false } = {}) {
    const initialSnapshot = getWorkshopToolSnapshot();
    const batch = {
      lastUseCaseId: "",
      lastIdeaId: "",
      lastPathwayId: "",
      lastTechId: "",
      lastWireId: "",
    };
    let mutatedInBatch = false;
    const results = actions.map((action) => {
      if (!initialSnapshot || api.canEditBoard?.() === false) return toolError("workshop_unavailable");
      if (!action?.args || typeof action.args !== "object") return toolError("invalid_arguments");
      if (
        !action.id ||
        action.runId !== initialSnapshot.runId ||
        (!confirmed && !mutatedInBatch && action.revision !== initialSnapshot.revision)
      ) {
        return toolError("stale_workshop");
      }
      const key = confirmed ? `${action.id}:confirmed` : action.id;
      if (usedWorkshopActions.has(key)) return { ok: true, status: "duplicate" };
      usedWorkshopActions.add(key);
      if (usedWorkshopActions.size > 256) {
        usedWorkshopActions.delete(usedWorkshopActions.values().next().value);
      }
      let res;
      switch (action.name) {
        case "select_emtech":
          res = selectEmtechByTool(action.args, batch);
          break;
        case "draft_use_case":
          res = draftUseCaseByTool(action.args, batch);
          break;
        case "draft_invention":
          res = draftInventionByTool(action.args, batch);
          break;
        case "draft_pathway_description":
          res = draftPathwayDescriptionByTool(action.args, batch);
          break;
        case "make_connection":
          res = makeConnectionByTool(action.args, batch);
          break;
        case "prefill_workbench_draft":
          res = prefillByTool(action);
          break;
        case "select_workbench_option":
          res = selectByTool(action.args, action, batch);
          break;
        case "show_workshop_target":
          res = showByTool(action.args, batch);
          break;
        case "inspect_workshop":
          res = inspectWorkshopByTool(action.args);
          break;
        default:
          res = toolError("invalid_arguments");
      }
      if (res?.ok && action.name !== "inspect_workshop") mutatedInBatch = true;
      return res;
    });
    for (const draft of wbDrafts) {
      // An unrelated tool action must not turn a failed shared check into a paid private retry.
      if (draft?.itemRef && draft.timingError) continue;
      if (draft?.author === "ai" && draft.needsTimingAssess && !draft.timingPending) {
        void assessWorkbenchDraft(draft.id).catch((e) => console.warn("[assess-idea]", e));
      }
    }
    return results;
  }

  function dismissWishFirstBanner() {
    if (!wishFirstBanner) return;
    wishFirstBanner = { ...wishFirstBanner, dismissed: true };
    paint();
  }

  /**
   * Apply a Superpower Card chosen in the Wish-First intro:
   *  1. Draft the idea and run one feasibility check before touching Lane 1.
   *  2. On a settled check, keep ONLY the chosen emTech on Lane 1.
   *  3. Promote to a Pathway on Lane 3, wire the target Crisis(es) on Lane 4,
   *     and run real impact scoring.
   * A failed or unavailable check leaves the board and Quick Invent unchanged.
   * If a settled idea cannot be promoted, Lane 1 rolls back to the pre-choice
   * board and the draft stays in Quick Invent.
   */
  async function applyWishFirstChoice({
    techId,
    wish = "",
    draftTitle = "",
    draftHow = "",
    targetCrisisIds = [],
    artUrl = null,
    itemRef = null,
  } = {}) {
    const current = board();
    if (!isPathwayBoard(current)) return { ok: false, error: "Board is not ready." };
    const chosenTechId = String(techId || "").trim();
    if (!chosenTechId || !techById(chosenTechId)) {
      return { ok: false, error: "Unknown technology selected." };
    }
    const howText = String(draftHow || wish || "").trim();
    if (howText.length < 10) {
      return { ok: false, error: "Could not draft a concrete local plan from that wish." };
    }

    applyingWishFirst = true;
    try {
      // 1. Prepare Lane 1 so ONLY the chosen emTech appears, but do not commit it
    // until the feasibility check settles. A failed check must leave the board
    // and Quick Invent as they were, so Try again or a later card cannot stack
    // a second idea or delete the tech track the first draft still points at.
    let cleanBoard = current;
    const usedTechIds = new Set(
      Object.values(cleanBoard.pathways || {})
        .flatMap((pw) => (pw.ingredients || []).map((ing) => ing.techId))
        .filter(Boolean)
    );
    for (const tid of Object.keys(cleanBoard.techTracks || {})) {
      if (tid !== chosenTechId && !usedTechIds.has(tid)) {
        cleanBoard = removeTechTrack(cleanBoard, tid);
      }
    }
    if (!cleanBoard.techTracks?.[chosenTechId]) {
      cleanBoard = addTechTrack(cleanBoard, chosenTechId);
    }
    const focusedBefore = focusedTechId;

    function dropUnplacedWishDraft(draftId) {
      if (!draftId || !wbDrafts.some((d) => d.id === draftId)) return;
      wbDrafts = wbDrafts.filter((d) => d.id !== draftId);
      wbStagedIds = wbStagedIds.filter((x) => x !== draftId);
      persistLocalWorkbench();
      paint();
    }

    function restoreLaneBeforePromotion() {
      focusedTechId = focusedBefore;
      commit(current, { bill: false, silent: true });
    }

    // 2. Draft the idea in Quick Invent linked to chosenTechId.
    // skipAutoAssess: this function awaits the one feasibility check below.
    const draft = addPlayerWorkbenchDraft({
      method: "seed",
      lensLabel: "✨ From Your Wish",
      techId: chosenTechId,
      techStatus: "committed",
      world: techById(chosenTechId)?.polarity || "bits",
      title: String(draftTitle || "").trim(),
      howText,
      artUrl: artUrl || null,
      itemRef,
      skipAutoAssess: true,
    });
    if (!draft) {
      return { ok: false, error: "Could not draft your idea in Quick Invent." };
    }

    // 3. Evaluate feasibility through the real evaluator. One call only.
    await assessWorkbenchDraft(draft.id, { initialCard: true });

    const y = year();
    const assessedDraft = wbDrafts.find((d) => d.id === draft.id);
    if (!assessedDraft) {
      return { ok: false, error: "Draft was cleared before promotion." };
    }

    const promo = draftPromotionStatus(assessedDraft, board(), y);
    const eff = effectiveIngredientTiming(assessedDraft, board()?.useCases, y);
    // Wish-First still places a settled red/early idea so the player can see it.
    // A pending, failed, or unavailable check never reaches Lane 1.
    const placeRedEarly =
      promo.blocked &&
      !promo.pending &&
      !promo.failed &&
      !eff.pending &&
      !eff.failed &&
      !eff.error &&
      eff.timingLevel === "red";
    if (promo.blocked && !placeRedEarly) {
      dropUnplacedWishDraft(draft.id);
      return { ok: false, error: promo.reason || "Could not evaluate your idea right now." };
    }

    focusedTechId = chosenTechId;
    if (!commit(cleanBoard, { bill: false, silent: true })) {
      focusedTechId = focusedBefore;
      dropUnplacedWishDraft(draft.id);
      return { ok: false, error: "Could not update the technology lane." };
    }

    // 4. Promote draft to a real Pathway on Lane 3 (preserving real red/early timing if future).
    const liveBoard = board();
    const liveDraft = wbDrafts.find((d) => d.id === draft.id);
    if (!liveDraft) {
      restoreLaneBeforePromotion();
      return { ok: false, error: "Draft was cleared before promotion." };
    }

    let pathwayId = null;
    if (!promo.blocked) {
      if (startPathwayFromIdea(draft.id)) {
        pathwayId = focusedPathwayId;
      }
    } else if (placeRedEarly) {
      const partials = preparePartialsFromIdea(liveDraft, liveBoard, y);
      const minted = mintStagedDraftsToPathway(liveBoard, partials);
      if (minted.ok) {
        const prevDrafts = [...wbDrafts];
        const prevStaged = [...wbStagedIds];
        const prevFocused = focusedPathwayId;
        const prevTarget = wbTargetPathwayId;
        const prevTrace = traceSelection;
        wbDrafts = wbDrafts.filter((d) => d.id !== draft.id);
        wbStagedIds = wbStagedIds.filter((x) => x !== draft.id);
        focusedPathwayId = minted.pathwayId;
        wbTargetPathwayId = minted.pathwayId;
        traceSelection = { type: "pathway", id: minted.pathwayId };
        const committed = commit(minted.board, { bill: true });
        if (!committed) {
          wbDrafts = prevDrafts;
          wbStagedIds = prevStaged;
          focusedPathwayId = prevFocused;
          wbTargetPathwayId = prevTarget;
          traceSelection = prevTrace;
          restoreLaneBeforePromotion();
          return { ok: false, error: "Could not place your pathway on the board." };
        }
        persistLocalWorkbench();
        runPostMintPipelines(minted.pathwayId, minted.ingredientIds, minted.board, y, {
          skipFeasibility: true,
        });
        pathwayId = minted.pathwayId;
      }
    }

    if (!pathwayId) {
      restoreLaneBeforePromotion();
      return { ok: false, error: promo.reason || "Could not place your pathway on the board." };
    }

    // 5. Link to relevant Crisis(es) on Lane 4 and run real impact evaluation.
    const afterMint = board();
    const validCrisisIds = Object.keys(afterMint?.crises || {});
    const requested = Array.isArray(targetCrisisIds)
      ? targetCrisisIds.map(String).filter((cid) => validCrisisIds.includes(cid))
      : [];
    const targets = requested.length
      ? [...new Set(requested)].slice(0, 2)
      : validCrisisIds.slice(0, 1);

    let wiredBoard = afterMint;
    for (const cid of targets) {
      const res = plugWire(wiredBoard, pathwayId, cid);
      if (res.ok) {
        wiredBoard = res.board;
        expandCard("crisis", cid);
      }
    }
    expandCard("pathway", pathwayId);
    focusedPathwayId = pathwayId;
    traceSelection = { type: "pathway", id: pathwayId };
    commit(wiredBoard, { bill: false, silent: true });

      const scored = await scoreWired(board());
      const finalPw = scored?.pathways?.[pathwayId];
      const finalTiming = finalPw ? effectiveTiming(finalPw, scored?.useCases, y) : null;
      const fp = finalPw ? pathwayContentFingerprint(finalPw, scored) : "";
      const impact = fp ? scored?.pathwayImpacts?.[fp] || null : null;
      const earlyBlocked = Boolean(
        finalTiming?.timingLevel === "red" || finalTiming?.early || finalTiming?.beyondForecasts
      );
      const wiredCrisisIds = new Set(
        Object.values(scored?.wires || {})
          .filter((w) => w.pathwayId === pathwayId)
          .map((w) => w.crisisId)
      );
      const easedCrises = [];
      const blockedCrises = [];
      const unpluggedCrises = [];
      let hasTrustGap = false;
      for (const crisis of Object.values(scored?.crises || {})) {
        const title = String(crisis?.name || crisis?.title || crisis?.label || crisis?.id || "").trim();
        const role = crisis?.role || "local";
        if (wiredCrisisIds.has(crisis?.id)) {
          const delta =
            earlyBlocked || impact?.error
              ? 0
              : Number(impact?.crisisDelta?.[role] ?? crisis?.delta ?? 0);
          if (delta < 0) {
            easedCrises.push(title);
          } else {
            blockedCrises.push(title);
            if (role === "trust" || /trust|public|support/i.test(title)) {
              hasTrustGap = true;
            }
          }
        } else {
          unpluggedCrises.push(title);
          if (role === "trust" || /trust|public|support/i.test(title)) {
            hasTrustGap = true;
          }
        }
      }
      const draftTitleClean = String(draftTitle || finalPw?.ingredients?.[0]?.title || "").trim();
      wishFirstBanner = {
        pathwayId,
        techId: chosenTechId,
        draftTitle: draftTitleClean,
        wish: String(wish || "").trim(),
        earlyBlocked,
        easedCrises,
        blockedCrises,
        unpluggedCrises,
        hasTrustGap,
        dismissed: false,
      };
      commit(scored, { bill: false });
      return {
        ok: true,
        pathwayId,
        techId: chosenTechId,
        targetCrisisIds: targets,
        draftTitle: draftTitleClean,
        outcome: {
          earlyBlocked,
          easedCrises,
          blockedCrises,
          unpluggedCrises,
          hasTrustGap,
        },
      };
    } finally {
      applyingWishFirst = false;
    }
  }

  wireDom();

  return {
    seedFromMission,
    getWorkshopToolSnapshot,
    runWorkshopToolActions,
    restoreFromBoard,
    syncWires,
    exportWorkbenchState,
    cancelSummon: () => {
      summonBusy = false;
    },
    focusTech,
    selectTrace: (sel) => {
      traceSelection = sel && sel.type && sel.id ? { type: sel.type, id: sel.id } : null;
      paint();
    },
    clearTrace: () => {
      traceSelection = null;
      paint();
    },
    getTrace: () => traceSelection,
    toggleCardCollapse,
    isCardCollapsed,
    expandCard: (kind, id) => {
      if (expandCard(kind, id)) {
        paint();
        return true;
      }
      return false;
    },
    paint,
    wireDom,
    dealMilestone,
    askForIdeas,
    placeSpark,
    dismissSpark,
    clearSparks,
    fuse,
    unfuse,
    plug,
    unplug,
    summonHardQuestions: () => summonNextChallenger(),
    summonNextChallenger,
    remainingConcernAngles: () => remainingConcernAngles(board()),
    refreshAfterYearChange: async ({ previousYear } = {}) => {
      const current = board();
      if (!isPathwayBoard(current)) return;
      const y = year();
      const run = workshopToolRun;
      const active = () => year() === y && run === workshopToolRun;
      const annual = usesAnnualScoring();
      const from = Number(previousYear ?? current.questYear);
      const calendarAdvance = annual && from > 0 && from < y;
      const next = structuredClone(current);
      const readyAssess = [];
      const wholePathwayIds = new Set();
      const dueByTech = new Map();
      function capabilityChanged(techId) {
        if (!techId || techId === "plain" || !calendarAdvance) return false;
        if (!dueByTech.has(techId)) {
          const milestones = trackFor(techId)?.milestones || [];
          dueByTech.set(techId, milestones.some((m) => m.year > from && m.year <= y));
        }
        return dueByTech.get(techId);
      }
      for (const pw of Object.values(next.pathways || {})) {
        const whole = needsWholePathwayAssessment(pw);
        if (whole && (calendarAdvance || !pw.pathwayTiming?.error) && (!annual || !pw.pathwayTiming?.level || pw.pathwayTiming.pending ||
            pw.pathwayTiming.failed || (calendarAdvance && pw.pathwayTiming.level !== "green"))) {
          wholePathwayIds.add(pw.id);
        }
        for (const ing of pw.ingredients || []) {
          if (annual && !calendarAdvance && ing.timingError) continue;
          const hasBackcastForecast = ing.linkedMilestoneYear != null;
          const legacyForecast = hasBackcastForecast && ing.needsTimingAssess === undefined;
          const recheck = calendarAdvance && (capabilityChanged(ing.techId) ||
            (hasBackcastForecast && ing.linkedMilestoneYear > from && ing.linkedMilestoneYear <= y) ||
            ing.timingFailed || ing.timingError || ing.timingLevel === "red");
          if (!recheck && !ing.needsTimingAssess && !ing.timingPending && !legacyForecast) continue;
          const stillEarly =
            (ing.useCaseIds || []).some((id) => isUseCaseEarly(current.useCases?.[id], y)) ||
            (hasBackcastForecast && Number(ing.linkedMilestoneYear) > y);
          if (!stillEarly) {
            if (whole) wholePathwayIds.add(pw.id);
            const keepBackcastLink = hasBackcastForecast && (recheck || ing.needsTimingAssess || legacyForecast);
            ing.timingPending = true;
            ing.timingError = null;
            readyAssess.push([pw.id, ing.id, keepBackcastLink]);
          }
        }
      }
      if (readyAssess.length > 0 || Number(current.questYear) !== y) {
        next.questYear = y;
        if (!commit(next, { bill: false })) return;
      }

      // Re-assess saved player ideas in Develop Ideas for the new year (e.g. unblocking red/early ideas).
      const draftIdsToAssess = [];
      for (const d of wbDrafts) {
        if (!d || (annual && !calendarAdvance && d.timingError)) continue;
        const eff = effectiveIngredientTiming(d, board()?.useCases, y);
        const hasBackcastForecast = d.linkedMilestoneYear != null;
        const stillEarly =
          (d.useCaseIds || []).some((id) => isUseCaseEarly(board()?.useCases?.[id], y)) ||
          (hasBackcastForecast && Number(d.linkedMilestoneYear) > y);
        if (
          !stillEarly &&
          (capabilityChanged(d.techId) || eff.timingLevel !== "green" || d.needsTimingAssess || d.timingPending || d.timingError)
        ) {
          draftIdsToAssess.push([d.id, hasBackcastForecast && Boolean(d.needsTimingAssess)]);
        }
      }
      if (draftIdsToAssess.length) {
        persistLocalWorkbench();
        paint();
        for (const [dId, keepLink] of draftIdsToAssess) {
          if (!active()) return;
          await assessWorkbenchDraft(dId, { keepBackcastLink: keepLink, annual: calendarAdvance });
        }
      }

      for (const [pwId, ingId, keepBackcastLink] of readyAssess) {
        if (!active()) return;
        await assessIngredientFeasibility(pwId, ingId, {
          keepBackcastLink,
          skipScore: true,
          annual: calendarAdvance,
          skipPathwayAssess: true,
        });
      }
      for (const pwId of wholePathwayIds) {
        if (!active()) return;
        const livePw = board()?.pathways?.[pwId];
        if (livePw && needsWholePathwayAssessment(livePw) && !livePw.ingredients.some((ing) => ing.timingError || ing.timingFailed)) {
          await assessPathwayFeasibility(pwId, { skipScore: true, annual: calendarAdvance });
        }
      }
      if (!active()) return;
      const scored = await scoreWired(board(), { calendarAdvance });
      if (active()) commit(scored, { bill: false });
    },
    afterRulesChange: () => {
      const current = board();
      if (!isPathwayBoard(current)) return;
      const next = setPinnedRules(current, api.getRules?.() || []);
      if (!commit(next, { bill: false })) return;
      scoreWired(board())
        .then((scored) => commit(scored, { bill: false }))
        .catch((e) => console.warn(e));
    },
    setActiveConsiderations: (ids, opts = {}) => {
      const current = board();
      if (!isPathwayBoard(current)) return false;
      const nextIds = Array.isArray(ids)
        ? [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))]
        : [];
      const prevIds = Array.isArray(current.activeConsiderationIds)
        ? current.activeConsiderationIds.map((id) => String(id || "").trim()).filter(Boolean)
        : [];
      if (
        prevIds.length === nextIds.length &&
        prevIds.every((id, idx) => id === nextIds[idx])
      ) {
        return false;
      }
      const next = structuredClone(current);
      next.activeConsiderationIds = nextIds;
      next.rev = (Number(next.rev) || 0) + 1;
      return commit(next, { bill: false, silent: Boolean(opts.silent) });
    },
    hasAnyInvention: () => {
      const current = board();
      if (!isPathwayBoard(current)) return false;
      return Object.values(current.pathways || {}).some(
        (pw) =>
          pw &&
          ((Array.isArray(pw.ingredients) && pw.ingredients.length > 0) ||
            String(pw.customHow || "").trim().length > 0)
      );
    },
    getBoardSummaryForFuturist: () => {
      const current = board();
      if (!isPathwayBoard(current)) {
        return { boardPathways: [], boardTechIds: [] };
      }
      const wires = Object.values(current.wires || {});
      const techIdSet = new Set();
      for (const tid of Object.keys(current.techTracks || {})) {
        if (tid && tid !== "plain") techIdSet.add(tid);
      }
      for (const uc of Object.values(current.useCases || {})) {
        if (uc?.techId && uc.techId !== "plain") techIdSet.add(uc.techId);
      }
      const boardPathways = Object.values(current.pathways || {})
        .filter((pw) => pw && (pw.ingredients?.length > 0 || String(pw.customHow || "").trim()))
        .slice(0, 8)
        .map((pw) => {
          const pwTechIds = [
            ...new Set(
              (pw.ingredients || [])
                .map((ing) => String(ing?.techId || "").trim())
                .filter((id) => id && id !== "plain")
            ),
          ];
          for (const tid of pwTechIds) techIdSet.add(tid);
          const pwWires = wires.filter((w) => w && w.pathwayId === pw.id);
          const title =
            (pw.ingredients || [])
              .map((ing) => String(ing?.title || "").trim())
              .filter(Boolean)
              .slice(0, 3)
              .join(" + ") || "Pathway";
          return {
            id: pw.id,
            title: title.slice(0, 140),
            howText: String(composePathwayHow(pw) || "").trim().slice(0, 400),
            techIds: pwTechIds,
            ingredients: (pw.ingredients || [])
              .filter(Boolean)
              .slice(0, 8)
              .map((ing) => ({
                ...(ing.techId ? { techId: String(ing.techId).trim() } : {}),
                ...(ing.title ? { title: String(ing.title).trim().slice(0, 80) } : {}),
                howText: String(ing.howText || "").trim().slice(0, 240),
              })),
            wiredCrisisIds: pwWires.map((w) => w.crisisId).filter(Boolean),
            wiredCrises: pwWires
              .map((w) => String(current.crises?.[w.crisisId]?.name || w.crisisId || "").trim())
              .filter(Boolean),
          };
        });
      return {
        boardPathways,
        boardTechIds: [...techIdSet],
      };
    },
    rescoreWiredPathways: async () => {
      const current = board();
      if (!isPathwayBoard(current)) return null;
      if (!Object.keys(current.wires || {}).length) return current;
      const scored = await scoreWired(current, { forcePathwayIds: new Set(Object.keys(current.pathways)) });
      commit(scored, { bill: false });
      return scored;
    },
    syncFuturistToolbar: () => {
      const root = rootEl();
      if (!root) return false;
      const raw = futuristToolbar();
      const btn = root.querySelector?.('[data-action="open-considerations"]');
      if (!raw?.visible) {
        if (btn) paint();
        return false;
      }
      if (!btn) {
        if (isPathwayBoard(board())) paint();
        return true;
      }
      const count = Math.max(0, Number(raw.count) || 0);
      btn.innerHTML = `✦ Considerations${count ? ` <span class="ontology-considerations-count">${count}</span>` : ""}`;
      return true;
    },
    afterYearPressureRise,
    afterWaitPressureRise: (rise) => afterYearPressureRise(rise, 2),
    boardHolds: () => boardHoldsNow(board(), { decisionsApiOnly: GAME.decisionsApiOnly }),
    getFocusedTechId: () => focusedTechId,
    hideTile: () => {
      if (openChallengerId) {
        openChallengerId = null;
        paint();
      }
    },
    setHighlightedTile: () => {},
    clearHighlightedTile: () => {},
    effectiveHowLength: () => String(draftHow || "").trim().length,
    resetCreateMode: () => {
      draftHow = "";
      writeOpen = false;
      paint();
    },
    hasSparkBatch: (techId) =>
      Boolean(sparkBatches.get(techId || focusedTechId)?.ids?.length),
    isSummonBusy: () => summonBusy,
    isCreateBusy: () => createBusy,
    createBusyKind: () => (createBusy ? "ideas" : ""),
    setPathwayIdeaDraft: (text) => {
      draftHow = String(text || "").trim();
      if (!draftHow) return false;
      writeOpen = true;
      paint();
      return true;
    },
    applyPathwayHow: (pathwayId, text) => {
      if (api.canEditBoard?.() === false || !board()?.pathways?.[pathwayId] || text.trim().length < 8) return false;
      void savePathwayHow(pathwayId, text).catch((error) => console.warn(error));
      return true;
    },
    openWorkbenchDraft: (text, techId) => {
      const target = techById(techId);
      if (api.canEditBoard?.() === false || !text.trim() || !target) return false;
      techModalOpen = false;
      wbMethod = "seed";
      wbDraftText = text.trim().slice(0, 1200);
      wbDraftTechId = target.id;
      return openWorkbench({ step: "ideate", flow: "quick" });
    },
    listPathways: () => Object.values(board()?.pathways || {}),
    syncPathwayScores: async () => {
      const current = board();
      if (!isPathwayBoard(current)) return;
      commit(await scoreWired(current), { bill: false });
    },
    exportSparkBatches: () => {
      const out = {};
      for (const [techId, batch] of sparkBatches) {
        if (batch?.ids?.length) {
          out[techId] = { ids: batch.ids, titles: batch.titles || [] };
        }
      }
      return Object.keys(out).length ? out : null;
    },
    importSparkBatches: (raw) => {
      sparkBatches.clear();
      if (!raw || typeof raw !== "object") return;
      for (const [techId, batch] of Object.entries(raw)) {
        if (Array.isArray(batch?.ids) && batch.ids.length) {
          sparkBatches.set(techId, {
            ids: batch.ids,
            titles: batch.titles || [],
            ideas: [],
          });
        }
      }
    },
    showCollection,
    adoptCollector,
    pruneUnused,
    submitArgument,
    setBoardFlow,
    toggleBoardFlow,
    getBoardFlow: () => boardFlow,
    toggleTechHints,
    getShowTechHints: () => showTechHints,
    pickConvergenceTech,
    pickIdeateTech,
    clearConvergencePair,
    setWorkbenchIdeasFilter,
    toggleWorkbenchAddTech,
    pairPathwayWithTech,
    toggleConvergenceCollapse,
    openTechCatalog,
    openTechDetail,
    quickAddTech,
    openWorkbenchForTech,
    closeTechModal,
    toggleMilestone,
    toggleModalUseCase,
    inspectMilestoneUseCase,
    openWorkbenchForCrisis,
    commitProposedTech,
    openWorkbench,
    openWorkbenchFromLane,
    openWorkbenchPicker,
    openPathwayDetail,
    chooseWorkbenchFlow,
    setWorkbenchStep,
    closeWorkbench,
    toggleWorkbench,
    setWorkbenchDiamond,
    toggleDiscoveryClue,
    addPlayerDiscoveryInsight,
    removeCustomClue,
    dealDiscoveryInsightsAi,
    pickHmwCandidate,
    removeHmwOption,
    restoreDismissedHmw,
    dealHmwOptionsAi,
    lockHmwAndIdeate,
    clearHmwBrief,
    setWorkbenchMethod,
    pickWorkbenchScarcity,
    selectSitLens,
    toggleScamperLetter,
    pickTop3Scamper,
    remixInWorkbench,
    remixRoadblockInWorkbench,
    addPlayerWorkbenchDraft,
    addPlayerWorkbenchIdea: addPlayerWorkbenchDraft,
    addNonEmTechDraft,
    addHumanBridgeToPathway,
    dealWorkbenchAiDrafts,
    dealWorkbenchAiIdeas: dealWorkbenchAiDrafts,
    startPathwayFromIdea,
    addIdeaToPathway,
    returnIngredientToIdeas,
    breakPathwayIntoIdeas,
    moveIngredientBetweenPathways,
    selectTargetPathway,
    mintWorkbenchIdea,
    toggleStageDraft,
    deleteWorkbenchDraft,
    deleteWorkbenchIdea: deleteWorkbenchDraft,
    clearWorkbenchDrafts,
    clearWorkbenchIdeas: clearWorkbenchDrafts,
    mintStagedDrafts,
    fuseStagedIntoPathway,
    rollRdOnDraft,
    rollRdOnIngredient,
    assessWorkbenchDraft,
    assessPathwayFeasibility,
    applyWishFirstChoice,
    dismissWishFirstBanner,
    getWorkbenchState: () => {
      const current = board();
      const pathwaysList = Object.values(current?.pathways || {}).map((pw) => ({
        ...pw,
        title: pw.ingredients.map((i) => i.title).slice(0, 2).join(" + ") || "Pathway",
        howText: composePathwayHow(pw),
      }));
      return {
        open: workbenchOpen,
        started: wbStarted,
        flow: wbFlow,
        step: wbStep,
        addTechOpen: wbAddTechOpen,
        convOpen: wbAddTechOpen,
        techPairOpen: wbAddTechOpen,
        convFamilyId: wbConvFamilyId,
        activeTechId: resolveActiveIdeateTechId(current, focusedTechId),
        ideasFilter: wbIdeasFilter,
        diamond: wbDiamond,
        busy: wbLensBusy,
        busyKind: wbBusyKind,
        hmwBrief: wbHmwBrief,
        hmwLocked: wbHmwLocked,
        method: wbMethod,
        scarcityFocus: wbScarcityFocus,
        sitLens: wbSitLens,
        scamperLetters: [...wbScamperLetters],
        targetPathwayId: wbTargetPathwayId,
        draftTitle: wbDraftTitle,
        draftText: wbDraftText,
        canRemix: hasConcreteRemixTarget(current),
        seedChoices: buildSeedChoices(Object.values(current?.useCases || {}), pathwaysList),
        ideas: wbDrafts.map((d) => ({ ...d })),
        drafts: wbDrafts.map((d) => ({ ...d })),
        stagedIds: [...wbStagedIds],
        remixSeed: wbRemixSeed ? { ...wbRemixSeed } : null,
      };
    },
    getTourUiState: () => {
      const current = board();
      const activeFocus =
        focusedTechId || Object.keys(current?.techTracks || {})[0] || null;
      const activeBatch = activeFocus ? sparkBatches.get(activeFocus) : null;
      const sparksList = activeBatch?.ideas || [];
      return {
        pickerOpen: Boolean(techModalOpen),
        techModalView: techModalOpen ? techModalView : null,
        openChallengerId: openChallengerId || null,
        argumentModalOpen: Boolean(argumentModalOpen),
        argumentBusy: Boolean(argumentBusy),
        createBusy: Boolean(createBusy),
        summonBusy: Boolean(summonBusy),
        scoringPending:
          scoringPathwayRoles.size > 0 || polishingPathwayIds.size > 0,
        sparksCount: Array.isArray(sparksList) ? sparksList.length : 0,
        writeOpen: Boolean(writeOpen),
        draftHowLength: String(draftHow || "").trim().length,
        focusedTechId: activeFocus,
        focusedPathwayId: focusedPathwayId || null,
        workbench: {
          open: Boolean(workbenchOpen),
          flow: wbFlow || "quick",
          step: wbStep || "picker",
          diamond: wbDiamond || "solution",
          busy: Boolean(wbLensBusy),
          hmwBrief: String(wbHmwBrief || "").trim(),
          hmwLocked: Boolean(wbHmwLocked),
          ideaCount: Array.isArray(wbDrafts) ? wbDrafts.length : 0,
        },
      };
    },
  };
}
