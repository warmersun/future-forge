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
 * Future Forge — solo polymath timing practice with AI co-inventor
 */

import {
  GAME,
  configureWorldDocking,
  configureDecisionsApiOnly,
  resolveDecisionsApiOnly,
  DECISIONS_API_ALLOWED_MODES,
  GLOBALS,
  THEME_SHELVES,
  START_HERE_THEME_IDS,
  MISSIONS,
  TECHS,
  DOMAINS,
  VISION_STAGES,
  YEAR_NEWS,
  CHALLENGE_ANGLES,
  globalById,
  missionsForGlobal,
  localScenariosForGlobal,
  SCENARIO_PACK_REV,
  techById,
  domainsInStack,
  detectClaimStretch,
  techForAi,
} from "./data.js";
import { briefForGlobal } from "./problem-briefs.js";
import { VisionRenderer } from "./vision.js?v=deals-2";
import { puzzleSnapshot, openPuzzleShare, puzzleHasPendingEvaluation } from "./puzzle-share.js?v=deals-2";
import { applySplitRatio, bindAllVisionSplits } from "./side-split.js";
import { initWorkshopDocks, resetWorkshopDocks } from "./dock-layout.js";
import {
  bringAssessmentHome,
  bringCoInventorHome,
  initSecondScreen,
} from "./second-screen.js?v=hud-voice-2";
import { claimOverlay } from "./overlay-queue.js";
import { CoInventor, hangupVoice } from "./coinventor.js?v=deals-2";
import { voiceHangsUpOnScreenChange } from "./voice-context.js?v=authored-1";
import { pathwayTilesForHow } from "./coinventor-how-apply.js?v=stream-1";
import {
  leanCoInventContext as buildLeanCoInventContext,
  inventDraftFieldsForContext,
} from "./lean-coinvent-context.js?v=deals-1";
import { bindPackageMediaUrls, mediaRootsFromRemoteUrl } from "./lesson-media.js?v=voice-18";
import {
  pushAiTrace,
  listAiTrace,
  selectAiTrace,
  selectedAiTrace,
  aiTraceDetailBlocks,
  aiTraceCopyText,
  aiTraceBadgeLabel,
  subscribeAiTrace,
  setAiTraceFilter,
  aiTraceFilter,
  aiTraceFilterCounts,
} from "./ai-trace.js";
import {
  appendCaptainLog,
  listCaptainLog,
  visibleLogTitle,
  visibleLogDetail,
  clearCaptainLog,
  subscribeCaptainLog,
  setCaptainLogFilter,
  captainLogFilter,
  captainLogFilterCounts,
  formatTimingLog,
  formatScrutinyLog,
} from "./captain-log.js?v=crisis-role-3";
import { getClientSessionId } from "./client-session.js";
import { applyContinueSnapshot, snapshotForWire, slimMissionForContinue, resolvePackageContinueMission, validateContinueWorld } from "./cloud/continue.js?v=deals-1";
import { questHasLeaderboard } from "./cloud/quest-board.js?v=portal-20";
import {
  publicPortfolio,
  portfolioFromRuns,
  pickRicherPublicPortfolio,
  recordLocalHold,
  readLocalPortfolio,
  seedFullToolkitPreview,
  clearLocalPortfolio,
  portfolioIconSvg,
} from "./sim/portfolio.js";
import {
  apiFetch,
  resolvePortalOrigin,
  isClerkReady,
  isClerkSignedIn,
  isHostedClerkGame,
  openCloudSignIn,
  onClerkSession,
  refreshAccountChip,
  setCloudProfileCache,
  formatClerkLoginLine,
  invalidateClerkSession,
  whenAuthReady,
  resumePendingDeviceHandshake,
} from "./auth.js";
import {
  bindQuestRatingClicks,
  markQuestBriefed,
  ratingControlHtml,
  readBriefedQuestIds,
  refreshQuestRatingHosts,
  setQuestRatingNotifier,
} from "./quest-ratings.js";
import {
  hasTopUpPending,
  markTopUpPending,
  notifyQuotaDepleted,
  paintAiUsageMeters,
  refreshAiUsage,
  usageMeterState,
} from "./ai-usage.js?v=deals-2";
import {
  parseDeepLink,
  hrefWithoutDeepLink,
  sanitizeQuestToken,
  shareOriginFromLocation,
  resolveShareOrigin,
  buildQuestShareUrl,
  questLinkOutcome,
} from "./deep-link.js";
import {
  parseCompanion,
  stageCopy,
  companionAccessLine,
  companionGateDecision,
  markCompanionAccepted,
  clearCompanionAccepted,
  siblingSourceLine,
  companionFromLine,
  sourceConstraintText,
} from "./companion.js";
import { catalogInspectCompanionHtml } from "./quest-dev-inspect.js";
import {
  pinPredictionsBank,
  buildSourceInquiry,
  sourceInquiryKey,
  resolveScenarioPremise,
  provisionalScenarioTiming,
} from "./companion-context.js";
import {
  formatSourceResponse,
  inventionLineForResponse,
} from "./companion-reflection.js";
import { lookupQuestById } from "./quest-lookup.js";
import {
  catalogLessonSkipsPlan,
  catalogTileRequiresContentPlan,
  hostedSessionAllowed,
} from "./cloud/hosted-plan.js?v=quest-sources-1";
import {
  AI_TIERS,
  readAiTierPref,
  resolveAiTier,
  writeAiTierPref,
} from "./cloud/ai-tier.js";
import {
  IdeaDeck,
  ideaCacheKey,
  ideaImageId,
  appendHowText,
  ideasOrFallback,
  sharedIdeaCards,
  localIdeaSparks,
  rotateLocalIdeaSparks,
} from "./idea-cards.js?v=deals-1";
import { localPose } from "./challenge-pose.js";
import { createPathwayWorkshop } from "./board/pathway-workshop.js?v=deals-6";
import {
  isPathwayBoard,
  migrateToPathwayBoard,
  projectToTiles,
  effectiveTiming,
  boardHolds as pathwayBoardHolds,
  isImpactRolePending,
  pathwayContentFingerprint,
} from "./board/pathway-model.js?v=deals-1";
import {
  boardHolds,
  isBoardEntryPlaced,
  techIdsFromBoard,
  placedTechEconomy,
  stackPlacementPlan,
  stackBatchPlacementGate,
  creditedTechIdsFromBoard,
  cloneBoard,
  createEmptyBoard,
  boardForWire,
  remainingConcernAngles,
  concernAnglesOnBoard,
  formatFactor,
  convergencesForAi,
} from "./board/board-state.js?v=deals-1";
import {
  boardWorstPathwayTiming,
  boardPathwayReevaluating,
  boardPathwayPanel,
  listInventionPathways,
  resolveIslandHow,
  summarizePathwayForBoard,
  visionPathwaysFromBoard,
  visionGivensFromBoard,
  visionPeopleMood,
  crisisMeterTooltipBits,
} from "./board/evaluate.js?v=deals-1";
import {
  clonePressure as simClonePressure,
  previewPressureAfterWait,
  applyPressureRiseYears,
  applyPressureDrop,
  maxPressure as simMaxPressure,
  totalPressure as simTotalPressure,
} from "./sim/pressure.js";
import {
  computeDeployDrop,
  freezeStagedDropPool,
  applyStagedDropStep,
  visionStageIdForDeployStage,
  successChancePct,
  rollDeploySuccess,
  worstLevel,
  scaleRollLevel,
  claimTimingFingerprint,
  clampTimingForYearAdvance,
} from "./sim/deploy.js";
import { assessSustainable } from "./sim/sustainable.js?v=crisis-role-3";
import {
  cloneRules,
  seedLiveRules,
  writeLobbyRule,
  setRuleStatus,
  removeLobbyRule,
  parseQuestRules,
  kindLabel as ruleKindLabel,
  MAX_LIVE_RULES,
  RULE_KINDS,
  RULE_KIND_LABELS,
  RULE_LABEL_MAX,
  RULE_BODY_MAX,
  summarizeRulesForAi,
} from "./sim/policy-rules.js";
import {
  isWin as simIsWin,
  isWin,
  collapseCause,
  isCollapsed as simIsCollapsed,
  isMpPlaceCollapsed,
  crisisMeterLevel,
  crisisHoldNeedLabel,
} from "./sim/collapse.js";
import { inventYear } from "./sim/mp-session.js?v=deals-2";
import { cloudRunKind, missionForFriendsPlay } from "./sim/state.js?v=authored-1";
import { bankForRun, emptyRunWorld, prepareRunWorld } from "./sim/run-world.js";
import { normalizeMission } from "./mission-normalize.js?v=authored-1";
import { scoreRun, starLabel } from "./sim/scoring.js";
import {
  applyAction,
  simSliceFromState,
  applySimSliceToState,
} from "./sim/actions.js?v=authored-1";
import {
  considerationScenarios,
  listBankConsiderationEntries,
  cloneConsiderations,
} from "./sim/considerations.js?v=authored-1";
import {
  authoredRecord, restoreAuthoredConsiderations, selectAuthoredConsideration, validateConsiderationDeck,
} from "./authored-considerations.js?v=authored-1";
import {
  considerationQuestId,
  preloadBuiltInConsiderations,
  getCachedBuiltInConsiderationDeck,
  loadBuiltInConsiderationDeck,
} from "./built-in-considerations.js";
import {
  techCost as techCostRaw,
  isHeavyTechCost,
  aiMoveCost,
  legacyWalletCaps,
  deployActionCost,
  scaleActionCost,
  pathwayEaseGrant,
  clonePathwayEasePaid,
} from "./sim/economy.js";
import {
  bulletinHighlight,
  foresightForStack,
  foresightForYear,
  getWorldForesightBank,
  setWorldForesightBank,
} from "./sim/world-foresight.js";
import { resolveExplorerBank } from "./capability-explorer-model.js";
import {
  renderShareCard,
  downloadDataUrl,
  kindLabelForOutcome,
  isUsableVisionUrl,
  visionUrlFromImg,
  loadQuestLibrary,
  importQuestToLibrary,
  removeQuestFromLibrary,
  loadPins,
  savePins,
} from "./meta.js";
import {
  parseQuestTileJson,
  validateQuestDocument,
  catalogRecordFromValidated,
  CAPS,
  resourceOverrideLabel,
  crisisRolesLabel,
  learningProgressBarHtml,
} from "./quest-tile.js?v=authored-1";
import {
  isModuleEntry,
  isLearningEntry,
  isPersonalEntry,
  isLibraryCatalogEntry,
  catalogNeedsAccount as catalogEntryNeedsAccount,
  partitionCatalogQuests as partitionCatalogBuckets,
  groupLearningModules,
  catalogTopLevel,
  newestCatalogCards,
  catalogHubCounts,
  catalogLessonIndex,
  catalogLessonTotal,
  lockedCatalogHubEntry,
  sameModuleLessonOffer,
  catalogAccessKind,
  catalogGroupAccessKinds,
  CATALOG_ACCESS_CHIPS,
} from "./quest-catalog.js?v=quest-sources-1";
import { mergeTrendsForStack } from "./capability-trend.js";
import { createCapabilityExplorer } from "./capability-explorer.js?v=ontology-9";
import {
  mountTrendChart,
  destroyTrendChart,
  formatTrendValue,
} from "./trend-chart.js?v=explorer-1";
import { SCENE_PROSE } from "./scene-prose.js";
import { clipSummary, ensureQuestSummary } from "./quest-summary.js?v=deals-1";
import { renderMarkdownSafe, excerptFromBrief, plainTextFromMarkdown } from "./md-lite.js";
import {
  briefingOwnsRoot,
  isBriefingDismissed,
  lastBriefingPaint,
  paintQuestBriefing,
  paintQuestJob,
  resetQuestBriefing,
  setBriefingDismissed,
  hasQuestBriefing,
  replayQuestBriefing,
} from "./briefing-ui.js?v=deals-2";
import {
  assessmentTabBadgeLevel,
  resolveWorkshopStage,
  shouldHighlightLookAhead,
} from "./workshop-stage.js?v=calm-stage-1";
import { createGuidedTour, queryTourTarget } from "./guided-tour.js";
import {
  createTutorial,
  queryTutorialTarget,
  tutorialCoInventResult,
  readTutorialDone,
  markTutorialDone,
} from "./tutorial.js?v=crisis-intro-2";
import {
  readWishFirstMode,
  writeWishFirstMode,
  superheroForTech,
  superheroDomainsForTechIds,
  buildSuperpowerSceneDescription,
  buildHeroInventionSceneDescription,
} from "./superpowers.js";
import {
  snapshotPathwayInventionsForStory,
  buildSuperheroComicStory,
  renderOutcomeComicHtml,
  renderSuperheroComicPng,
} from "./superhero-comic.js";
import { createWishFirstUi } from "./wish-first-ui.js?v=deals-1";
import { createDealClient, dealActor } from "./ai-deal-client.js?v=deals-7";
import {
  BRIEF_MD_RECIPE,
  resolveBriefBeats,
  briefBeatAuthoredUrl,
  isSafeBriefImageUrl,
  outcomeJobFromMission,
} from "./brief-beats.js";
import {
  attachReadAloud,
  formatHeadingForSpeech,
  refreshAllReadAloud,
  refreshReadAloud,
  stopReadAloud,
  setReadAloudToast,
} from "./read-aloud.js";
import { initFriendsUi } from "./multiplayer/ui.js?v=deals-2";
import { createHotseatBridge } from "./multiplayer/hotseat-bridge.js?v=deals-2";
import { createRoomBridge } from "./multiplayer/room-bridge.js?v=deals-2";
import {
  initTechDrawers,
  updateTechDrawerCount,
  workshopLayoutFor,
  setTechRailCollapsed,
  setTechDrawerOpen,
  setTechRailPeek,
  isTechRailCollapsed,
  isTechRailPeek,
  isTechDrawerMode,
  isTechDrawerOpen,
  isCoInventorTabMode,
  isVisionStackMode,
  revealVisionPanel,
  setTutorVisionCall,
  resetTutorVisionDock,
  CO_TAB_MQ,
} from "./tech-drawer.js";
import {
  LEARN_WHILE_IDEAS_DELAY_MS,
  LEARN_WHILE_IDEAS_LEAD,
  learnTechIds,
  learnButtonMeta,
  dockTransform,
  techLearnCardHtml,
} from "./learn-stack.js";
import { rankSurvivors } from "./sim/mp-rank.js";
import {
  pickChallengeAngles,
  encounterCountForFeasibility,
  resolveForFeasibility,
  buildEncounters,
  activeEncounter,
  allEncountersCleared,
  applyArgueResult,
  applyPatchResult,
  applyPivotResult,
  sidestepCostForEncounter,
  localArgueQuality,
  MISS_BUDGET,
  cloneScrutiny,
} from "./sim/scrutiny.js";
import { deriveInventPhase } from "./sim/invent-phase.js";
import { featuresForPlayMode, forgetLegacySparkKey } from "./sim/play-mode.js";
import { splitTray, whyHere, capabilityLine, pickTechsForCrisis, spotlightAdvanceForAi } from "./tech-why.js";
import { termHtml, bindGlossaryTaps } from "./glossary.js";

/** Hotseat session bridged into solo workshop / challenge / deploy */
const hotseatBridge = createHotseatBridge();
/** Online room bridged into the same solo screens (Challenge is its own screen) */
const roomBridge = createRoomBridge();
/** @type {null | (() => void)} */
let roomUnsub = null;

/** Online friends room (not hotseat / not solo) */
function isOnlineRoomMp() {
  return Boolean(roomBridge.isRoom() || state.mp?.mode === "room");
}

/** Active multiplayer bridge — prefer room over leftover hotseat session */
function mpBridge() {
  if (roomBridge.isRoom()) return roomBridge;
  if (hotseatBridge.isHotseat()) return hotseatBridge;
  return null;
}

/**
 * End-turn button copy (unified "End turn →" in multiplayer rooms & hotseat).
 * @returns {string}
 */
function endTurnButtonLabel() {
  if (
    isOnlineRoomMp() ||
    document.body.classList.contains("mp-room") ||
    state.mp?.mode === "room" ||
    hotseatBridge.isHotseat() ||
    document.body.classList.contains("mp-hotseat") ||
    state.mp?.mode === "hotseat"
  ) {
    return "End turn →";
  }
  return "End turn";
}

/**
 * Keep End turn chrome consistent across online rooms and hotseat.
 */
function applyEndTurnChrome() {
  const room = isOnlineRoomMp() || document.body.classList.contains("mp-room");
  const hotseat = !room && (hotseatBridge.isHotseat() || document.body.classList.contains("mp-hotseat"));
  const mp = room || hotseat;
  const label = endTurnButtonLabel();
  for (const sel of ["#btn-end-turn", "#btn-challenge-end-turn"]) {
    const el = $(sel);
    if (!el) continue;
    if (!el.hidden) el.textContent = label;
    else if (mp) el.textContent = "End turn →";
  }
  const mpEndBtn = $("#btn-mp-workshop-end-turn");
  if (mpEndBtn) {
    if (!mp) {
      mpEndBtn.hidden = true;
      mpEndBtn.setAttribute("hidden", "");
      mpEndBtn.style.display = "none";
      mpEndBtn.classList.remove("is-moves-empty");
    } else {
      mpEndBtn.hidden = false;
      mpEndBtn.removeAttribute("hidden");
      mpEndBtn.style.display = "";
      mpEndBtn.textContent = "End turn →";
      const b = mpBridge();
      const myTurn = !b || Boolean(b.isMyTurn?.());
      const busy = isInventActionBusy() || isChallengeCombatBlocking() || isMpTurnGateBlocking();
      mpEndBtn.disabled = !myTurn || busy;
      mpEndBtn.title = !myTurn
        ? "Not your turn — wait for the active inventor"
        : busy
          ? inventActionBusyReason()
          : "End your turn and pass to the next inventor (refills Moves)";
      const movesEmpty = apEnabled() && myTurn && !busy && getSpendableAp() <= 0;
      mpEndBtn.classList.toggle("is-moves-empty", movesEmpty);
    }
  }
  // Never leave body in both modes
  if (room) {
    document.body.classList.add("mp-room");
    document.body.classList.remove("mp-hotseat");
  }
}

/**
 * Human-readable multiplayer action errors (never show raw sim codes).
 * @param {string} err
 * @returns {string}
 */
function mpFriendlyError(err) {
  const code = String(err || "rejected");
  const map = {
    pilot_required: "Pilot this invention successfully before Scale.",
    challenge_required: "This invent must pass Challenge before Pilot.",
    pilot_already_done: "Pilot is already done — try Scale.",
    already_scaled: "This invent is already Scaled.",
    retry_next_turn: "Already tried this turn — End turn, then retry.",
    not_active_seat: "Not your turn — wait for the active seat.",
    invent_locked: "This invent is locked (Challenge started or finished).",
    owner_only: "Only the invent owner can reopen it for rework.",
    owner_only_challenge:
      "Only this invent's owner can summon challengers.",
    cannot_change_crisis: "Crisis meters stay with the invent owner.",
    not_owner: "You can add ideas on this board, but not take that action.",
    already_past_challenge: "This invent already cleared Challenge — open Deploy or reopen invent.",
    not_in_challenge:
      "Not mid-Challenge — combat actions only while facing a challenger on your invent.",
    cannot_enter_challenge: "Cannot enter Challenge on this invent right now.",
    no_ap: "No Moves left this turn — advance the year or end your turn.",
    no_budget: "Not enough Budget capacity — remove a pathway to free Budget, or ease a crisis.",
    no_will: "Not enough Goodwill — clear a roadblock or remove a frontier tech to free Goodwill.",
    rules_full: "Too many local rules on the books.",
    rule_missing: "That rule is no longer on the books.",
    rule_empty_label: "Name the rule first.",
    rule_bad_kind: "Pick a regulation, law, policy, or ban.",
    no_target: "Could not find that invent.",
    target_abandoned: "That invent was abandoned.",
    abandoned: "You abandoned your invent — help others or jump the year.",
    race_over: "The race is over.",
    run_over: "This run is over.",
    field_locked: "Someone else is editing that field.",
    player_rate_quota: "AI rate limit — wait a minute.",
    player_session_quota: "Session AI quota reached.",
    room_quota: "Room AI budget exhausted.",
    pose_judge_busy: "Another pose/judge is in flight.",
    not_connected: "Not connected to the room.",
    wait_blocked_phase: "Finish or leave Challenge before jumping the year.",
    wait_own_invent_only:
      "Time jumps are for your own invent — switch to your seat tab first.",
  };
  return map[code] || code;
}

/**
 * Multiplayer: Wait advances *your* invent calendar only.
 * Not allowed while viewing / contributing to another seat's invent.
 */
function canWaitOnCurrentInvent() {
  const b = mpBridge();
  if (!b) return { ok: true };
  if (b.isMyTurn && !b.isMyTurn()) {
    return { ok: false, error: "not_active_seat" };
  }
  if (b.viewingOther?.()) {
    return { ok: false, error: "wait_own_invent_only" };
  }
  return { ok: true };
}

function createEmptySuperheroStory() {
  return {
    wish: "",
    openingUrl: "",
    openingCaption: "",
    challengerUrl: "",
    challengerAngle: "",
    challengerCaption: "",
    climaxUrl: "",
    climaxPending: false,
  };
}

const state = {
  screen: "title",
  global: null,
  mission: null,
  /** Validated predictions bank pinned for an assumed-premise run. Null otherwise. */
  pinnedPredictionsBank: null,
  /** One resolved world for this run. Replaces dual bank ownership when set. */
  runWorld: emptyRunWorld(),
  /** Private outcome reflection. Not published. */
  companionReflection: "",
  /** @type {null | object} multiplayer chrome flags (set by hotseatBridge.hydrateSoloState) */
  mp: null,
  /** Server developer mode from GET /api/health (CLI --developer). Off by default. */
  developer: false,
  /** Share origin from GET /api/health, when the server knows its public host. */
  healthShareOrigin: "",
  /** @type {object[]} Merged quests from GET /api/quests (compat) */
  hostedQuests: [],
  /** @type {object[]} Local `quests/` folder — Library side-load */
  localHostedQuests: [],
  /** @type {object[]} Warmer Sun Quests in catalog order */
  remoteQuests: [],
  hostedQuestsDir: "",
  remoteQuestsUrl: null,
  remoteQuestsOk: true,
  hostedQuestsLoaded: false,
  /** @type {object[]} Capability trends from GET /api/trends */
  hostedTrends: [],
  hostedTrendsLoaded: false,
  hostedTrendsOk: true,
  hostedTrendsUrl: null,
  year: GAME.startYear,
  turn: 0,
  waits: 0,
  pressure: {},
  selectedTechIds: [],
  inventionName: "",
  inventionHow: "",
  inventionImpact: "",
  storyFace: "how",
  /** @type {object} Pathway invent board document */
  pathwayBoard: createEmptyBoard(),
  challengePassed: false,
  challengeAngle: null,
  challengeText: "",
  challengeQuestion: "",
  challengeAnswer: "",
  /** Room follow-along: active player defense is being AI-judged */
  challengeJudging: false,
  challengeFeedback: "",
  challengeVerdict: null,
  challengeFails: 0,
  hadChallengeAttempt: false,
  lastChallengeVerdict: null,
  domainFilter: "all",
  /** Per-Quest: the full emTech catalog is expanded under "For this place" */
  trayShowAll: false,
  /** Per-Quest: concept cards already auto-shown (Friend's seven ids) */
  conceptSeen: [],
  /** Hand-holding Paddy Step Wells tutorial is on screen. */
  tutorialRun: false,
  /** This outcome was reached through the tutorial. */
  tutorialGraduated: false,
  vision: null,
  coInventor: null,
  sideTab: "vision",
  /** Challenge side panel: vision | coinventor */
  challengeSideTab: "vision",
  /** Last vision beat for challenge (pose / defend / fix / sidestep) */
  challengeVisionBeat: null,
  lastNews: "",
  waitReport: "",
  outcome: null,
  superheroStory: createEmptySuperheroStory(),
  runReport: null,
  aiBusy: false,
  /** True while Workshop summons challenger tiles (scrutinize + art). */
  challengerSummonPending: false,
  /** @type {{ level: string, reason: string, forKey: string } | null} */
  aiTiming: null,
  /** Timing snapshot at deploy click for scoring */
  timingLevelAtDeploy: null,
  /** @type {Record<string, object[]>} last generated scenarios per theme (max SCENARIO_COUNT) */
  scenarioCache: {},
  /** @type {object[]} scenarios currently shown on mission screen */
  missionChoices: [],
  scenariosLoading: false,
  /** Mission ids the player has already deployed/solved (still replayable) */
  solvedMissionIds: new Set(),
  /** Neon runs.id for the current signed-in play (C1) */
  cloudRunId: null,
  questLogFilter: { outcome: null, kind: null },
  questLogRuns: [],
  dailyBoard: null,
  boardKind: "quest",
  boardQuestId: null,
  cloudContinue: null,
  /**
   * Learning-module tutor session (free co-inventor AP). Only meaningful when
   * mission.isLearningModule. Start true on learning quests; End/Resume or AI endTutoring.
   */
  tutorSessionActive: false,
  /**
   * Learn stack: selected tech ids, most recently selected first.
   * Push on select, remove on deselect; Learn modal shows this order.
   */
  learnOrder: [],
  // Quiet Guardrails: Moves (internal ap/apMax) + reversible Budget & Goodwill capacity
  ap: GAME.apMax ?? 3,
  apMax: GAME.apMax ?? 3,
  apSpentThisTurn: 0,
  turnPhase: "act",
  pendingAi: null,
  lastWriteSnapshot: { name: "", how: "", impact: "" },
  budgetCap: GAME.startingBudget ?? 5,
  willCap: GAME.startingWill ?? 3,
  budget: GAME.startingBudget ?? 5,
  will: GAME.startingWill ?? 3,
  willSpent: 0,
  rdCount: 0,
  freeTechIds: [],
  pathwayEasePaid: {},
  rules: [],
  considerations: [],
  /** G3 multi-encounter scrutiny (null when essay mode) */
  scrutiny: null,
  elegancePivotPenalty: false,
  /** How Challenge was cleared: defend | fix | sidestep | essay | null */
  challengeClearMode: null,
  /** @type {"defend"|"fix"|"sidestep"|null} selected challenge response mode */
  scrutinyMoveMode: null,
  /** True while pose-challenge AI is generating the critic (UI locked) */
  challengePosePending: false,
  /** True while the local challenger-draw reel is spinning (block room hydrate) */
  challengeRevealPending: false,
  /** Online room: watching another player on the Challenge screen (read-only) */
  challengeSpectator: false,
  /** Deploy side panel tab: vision | coinventor */
  deploySideTab: "vision",
  /** Last multiplayer active seat id (for turn-start popup) */
  mpLastActiveSeatId: null,
  /** Suppress turn popup once after join */
  mpTurnNoticePrimed: false,
  // PR7 staged deploy (pilot → scale → new normal)
  deployUnlocked: false,
  /** @type {"none"|"pilot"|"scale"|"new_normal"} last completed stage */
  deployStage: "none",
  stagedDropPool: 0,
  stagedDropRemaining: 0,
  dropPilotApplied: 0,
  dropScaleApplied: 0,
  dropNewNormalApplied: 0,
  stagedDropParts: null,
  deployFieldPaid: false,
  /** @type {{ stage: string, ok: boolean, pct: number, roll: number, level: string }|null} */
  lastDeployRoll: null,
};


/** v16: drop pre-overhaul scenario packs so 4-beat d13 quests and negative-polarity meters load cleanly. */
const STORAGE_SCENARIOS = "future-forge:scenarioCache:v17";
const STORAGE_SOLVED = "future-forge:solvedMissions";
const STORAGE_RUNS = "future-forge:runReports";
const STORAGE_LAST_RUN = "future-forge:lastRun";

/**
 * Friends room / hotseat keep today's full GAME.features.
 * Solo: the single Workshop profile.
 */
function isRoomOrHotseatSession() {
  try {
    if (roomBridge.isRoom()) return true;
    if (hotseatBridge.isHotseat()) return true;
  } catch {
    /* bridges may be mid-teardown */
  }
  const mode = state.mp?.mode;
  return mode === "room" || mode === "hotseat";
}

function features() {
  const base = GAME.features || {};
  if (isRoomOrHotseatSession()) return base;
  return featuresForPlayMode("workshop", base);
}

/** Learning quest with tutor session currently on (free co-inventor chat AP). */
function isLearningTutorSessionActive() {
  if (isRoomOrHotseatSession()) return false;
  return Boolean(state.mission?.isLearningModule) && state.tutorSessionActive === true;
}

/** Tutor chrome is solo-only; friends games invent like any other Quest. */
function coInventorLearningQuest() {
  if (isRoomOrHotseatSession()) return false;
  return Boolean(state.mission?.isLearningModule);
}

function remoteMediaUrlForMission() {
  const id = String(state.mission?.id || "").trim();
  if (id) {
    const listed = (state.remoteQuests || []).find(
      (q) => q && (String(q.id || "") === id || String(q.mission?.id || "") === id)
    );
    if (listed?.remoteUrl) return String(listed.remoteUrl);
  }
  if (state.mission?.remoteUrl) return String(state.mission.remoteUrl);
  if (state.mission?.source === "remote" && state.remoteQuestsUrl) {
    return String(state.remoteQuestsUrl);
  }
  return "";
}

function contentMediaRoots() {
  const remote = remoteMediaUrlForMission();
  if (remote) {
    const roots = mediaRootsFromRemoteUrl(remote);
    if (roots) return roots;
    if (state.mission?.source === "remote") return null;
  }
  try {
    const origin = typeof location !== "undefined" ? location.origin : "";
    if (!origin || origin === "null") return null;
    return {
      lessonRoot: `${origin}/content/lessons/`,
      assetRoot: `${origin}/content/assets/`,
    };
  } catch {
    return null;
  }
}

function coInventorAiTutorContext() {
  if (isRoomOrHotseatSession()) return null;
  const raw = state.mission?.aiTutorContext || null;
  if (!raw) return null;
  const roots = contentMediaRoots();
  if (!roots) return raw;
  return bindPackageMediaUrls(raw, roots);
}

/** Thinking with the co-inventor is always free (0 Moves). */
function coInventorReserveAp() {
  return 0;
}

function coInventorHelpSubtitle({ onChallenge = false, learning = false, tutorOn = false } = {}) {
  if (tutorOn) {
    return "Tutor mode · one idea at a time — ask anything freely";
  }
  if (learning) {
    return "Co-inventor mode · brainstorming is always free — Resume tutoring anytime";
  }
  if (onChallenge) {
    return "Coach, draft, or ask freely — thinking with AI never spends a Move";
  }
  return "Brainstorming, lenses, and drafting are always free";
}

/**
 * End tutor session (learner or AI). Learning quests can Resume.
 * @param {"learner"|"ai"} [who]
 */
function endTutorSession(who = "learner") {
  if (isRoomOrHotseatSession()) return;
  if (!state.mission?.isLearningModule) return;
  if (!state.tutorSessionActive) return;
  state.tutorSessionActive = false;
  // Swaps to co-inventor chat history (tutor transcript stays in the other lane)
  syncCoInventorTutorUi();
  const msg =
    who === "ai"
      ? "Tutoring ended — co-inventor mode is active. **Resume tutoring** anytime on this lesson (your tutor chat is kept)."
      : "Tutoring ended — co-inventor mode is active. **Resume tutoring** anytime; your tutor chat is kept separately.";
  flashToast(who === "ai" ? "Tutor signed off — co-inventor active" : "Tutoring ended — co-inventor active");
  // Local note only on the co-inventor lane (active after switch)
  if (state.coInventor) {
    state.coInventor.pushAssistant(
      {
        message: msg,
        proposals: emptyProps(),
        teaching: [],
      },
      { local: true }
    );
  }
}

/** Resume free tutor session (learning quests only). */
function resumeTutorSession() {
  if (isRoomOrHotseatSession()) return;
  if (!state.mission?.isLearningModule) return;
  if (state.tutorSessionActive) return;
  state.tutorSessionActive = true;
  // Swaps back to tutor chat history
  syncCoInventorTutorUi();
  flashToast("Tutoring resumed");
  // Only seed a resume line if tutor history was empty (avoid spam every toggle)
  if (state.coInventor && state.coInventor.historyLength?.("tutor") === 0) {
    state.coInventor.pushAssistant(
      {
        message:
          "Tutoring is **on** — chat and ideas are always free, one short thought at a time. Ask questions anytime; say when you want to invent on your own.",
        proposals: emptyProps(),
        teaching: [],
      },
      { local: true }
    );
  }
}

function visionPaneAway() {
  return !document.querySelector("#side-vision");
}

function assessmentPaneAway() {
  return Boolean(
    !document.querySelector("#side-assessment") &&
      document.querySelector("#tab-assessment")
  );
}

function workshopTutorCallActive() {
  return Boolean($("#screen-workshop [data-tutor-call]"));
}

function currentAiEngine() {
  return GAME.decisionsApiOnly ? AI_TIERS.JEV : AI_TIERS.GROK;
}

function syncDecisionsApiMode() {
  const on = Boolean(GAME.decisionsApiOnly);
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.decisionsApiOnly = on ? "1" : "0";
  }
  refreshAllReadAloud();
  const foot = $("#invent-foot");
  if (foot) {
    foot.textContent = on
      ? "Invent on the board · plug into crises · hold the pathway before the crisis wins."
      : "Pick emTechs & use cases · invent your pathway · wire it to crises · hold before the crisis wins.";
  }
  if (on && (state.sideTab === "vision" || state.sideTab === "coinventor" || !state.sideTab)) {
    setSideTab("assessment");
  } else if (!on && state.sideTab === "assessment") {
    setSideTab("coinventor");
  } else {
    applyInventSidePanes();
  }
  if (on) renderDecisionsAssessmentOverview();
  paintFuturistConsiderations();
}

function applyAiTierMode(nextTier, opts = {}) {
  const wantJev = nextTier === AI_TIERS.JEV;
  const wasJev = Boolean(GAME.decisionsApiOnly);
  if (opts.persistPref) {
    writeAiTierPref(wantJev ? AI_TIERS.JEV : AI_TIERS.GROK);
  }
  GAME.decisionsApiOnly = wantJev;
  if (!wasJev && wantJev) {
    try {
      hangupVoice();
    } catch {
      /* ignore */
    }
    try {
      stopReadAloud();
    } catch {
      /* ignore */
    }
  }
  syncDecisionsApiMode();
  if (wasJev !== wantJev && state.screen === "workshop") {
    try {
      pathwayWorkshop?.paint?.();
    } catch {
      /* ignore */
    }
  }
  renderAiTierControls();
}

function syncHostedAiTier(plan = hostedPlanState) {
  const resolved = resolveAiTier({
    cloudAi: plan.cloudAi,
    signedIn: isClerkSignedIn(),
    entitled: plan.entitled,
    serverDecisionsApiOnly: Boolean(plan.serverDecisionsApiOnly),
    grokAvailable: plan.grokAvailable !== false,
    jevAvailable: Boolean(plan.jevAvailable),
    userPref: readAiTierPref(),
  });
  plan.tier = resolved.tier;
  plan.canToggle = resolved.canToggle;
  plan.tierReason = resolved.reason;
  applyAiTierMode(resolved.tier);
}

function renderAiTierControls() {
  const isJev = Boolean(GAME.decisionsApiOnly);
  const hosted = hostedPlanState.cloudAi === true;
  const signedIn = isClerkSignedIn();
  const canToggle = Boolean(hostedPlanState.canToggle);
  const showCard =
    (hosted && signedIn) ||
    (hostedPlanState.cloudAi === false &&
      (canToggle || hostedPlanState.serverDecisionsApiOnly || isJev));

  const titleCard = $("#title-ai-tier");
  if (titleCard) {
    titleCard.hidden = !showCard;
    const badge = $("#title-ai-tier-badge");
    const desc = $("#title-ai-tier-desc");
    const toggle = $("#title-ai-tier-toggle");
    if (badge) {
      badge.textContent = isJev ? "Free · Jev" : "Premium · Grok";
      badge.classList.toggle("is-jev", isJev);
      badge.classList.toggle("is-grok", !isJev);
    }
    if (desc) {
      if (hostedPlanState.serverDecisionsApiOnly) {
        desc.textContent = "Server locked to Jev decisions-only mode.";
      } else if (hosted) {
        if (!isJev) {
          desc.textContent = "Full AI co-inventor, voice mode, images & Read out loud.";
        } else if (hostedPlanState.entitled) {
          desc.textContent = "Saving credits with free Jev assessments. Switch back to Grok anytime.";
        } else {
          desc.textContent =
            "Free inventing with Jev assessments. Top up below ($20 for 15,000 points) to unlock Grok AI co-inventor, voice mode & images.";
        }
      } else {
        desc.textContent = isJev
          ? "Self-host · Jev decisions mode."
          : "Self-host · Full Grok AI mode.";
      }
    }
    if (toggle) {
      toggle.hidden = !canToggle;
      toggle.querySelectorAll("[data-ai-tier-choice]").forEach((btn) => {
        const choice = btn.getAttribute("data-ai-tier-choice");
        const active = (choice === "jev") === isJev;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.classList.toggle("is-active", active);
      });
    }
  }
  syncWishFirstToggleUi();

  const wsTier = $("#ws-ai-tier");
  if (wsTier) {
    wsTier.hidden = !showCard;
    const wsBadge = $("#ws-ai-tier-badge");
    const wsSwitch = $("#ws-ai-tier-switch");
    const wsUpgrade = $("#ws-ai-tier-upgrade");
    if (wsBadge) {
      wsBadge.textContent = isJev ? "Free · Jev" : "Grok";
      wsBadge.classList.toggle("is-jev", isJev);
      wsBadge.classList.toggle("is-grok", !isJev);
      wsBadge.title = isJev
        ? "Using TypeSafe Jev (free assessments)"
        : "Using xAI Grok (full AI, voice mode & images)";
    }
    if (wsSwitch) {
      wsSwitch.hidden = !canToggle;
      wsSwitch.textContent = isJev ? "Switch to Grok" : "Use Free (Jev)";
      wsSwitch.title = isJev
        ? "Switch back to Premium Grok (uses AI credits)"
        : "Switch to Free Jev assessments to save credits";
    }
    if (wsUpgrade) {
      const topUpUrl = String(hostedPlanState.topUpUrl || "").trim();
      const showUpgrade = hosted && signedIn && !hostedPlanState.entitled && Boolean(topUpUrl);
      wsUpgrade.hidden = !showUpgrade;
      if (showUpgrade) wsUpgrade.setAttribute("href", topUpUrl);
    }
  }
}

function closeCreditsDepletedModal() {
  const el = document.querySelector("[data-ai-depleted-modal]");
  if (!el) return;
  el.classList.remove("open");
  el.hidden = true;
}

function showCreditsDepletedModal(detail = {}) {
  if (GAME.decisionsApiOnly) return;
  if (typeof document === "undefined" || !document.body) return;
  const topUpUrl = String(
    detail?.topUpUrl || hostedPlanState.topUpUrl || hostedPlanState.subscribeUrl || ""
  ).trim();
  const canUseJev = detail?.jevAvailable !== false && hostedPlanState.jevAvailable !== false;

  let backdrop = document.querySelector("[data-ai-depleted-modal]");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop ai-depleted-backdrop";
    backdrop.setAttribute("data-ai-depleted-modal", "");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "ai-depleted-title");
    backdrop.innerHTML = `<div class="modal ai-depleted-modal">
  <h3 id="ai-depleted-title">Out of AI credits</h3>
  <p class="ai-depleted-body" data-ai-depleted-body></p>
  <div class="modal-actions ai-depleted-actions">
    <a class="btn btn-primary" data-ai-depleted-topup href="" target="_blank" rel="noopener noreferrer">Top up · $20 for 15,000 points</a>
    <button type="button" class="btn btn-secondary" data-ai-depleted-jev>Continue free with Jev</button>
    <button type="button" class="btn btn-ghost" data-ai-depleted-close>Close</button>
  </div>
</div>`;
    backdrop.querySelector("[data-ai-depleted-topup]")?.addEventListener("click", () => {
      const currentUrl = backdrop.querySelector("[data-ai-depleted-topup]")?.getAttribute("href") || "";
      markTopUpPending(
        usageMeterState({ budget: 15000, spent: 15000, held: 0, remaining: 0, topUpUrl: currentUrl }) || {
          remaining: 0,
          budget: 15000,
          spent: 15000,
          resetAt: "",
          topUpUrl: currentUrl,
        }
      );
    });
    backdrop.querySelector("[data-ai-depleted-jev]")?.addEventListener("click", () => {
      hostedPlanState.entitled = false;
      hostedPlanState.canToggle = false;
      closeCreditsDepletedModal();
      applyAiTierMode(AI_TIERS.JEV);
      flashToast("Switched to Free (Jev) mode — your board and progress are intact.");
    });
    backdrop.querySelector("[data-ai-depleted-close]")?.addEventListener("click", closeCreditsDepletedModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeCreditsDepletedModal();
    });
    document.body.appendChild(backdrop);
  }

  const body = backdrop.querySelector("[data-ai-depleted-body]");
  if (body) {
    body.textContent = canUseJev
      ? "Your Grok AI credits are spent. Top up ($20 for 15,000 points) to keep using the AI co-inventor, voice mode, and images — or continue this quest for free with Jev."
      : "Your Grok AI credits are spent. Top up ($20 for 15,000 points) to keep using hosted AI.";
  }
  const topupLink = backdrop.querySelector("[data-ai-depleted-topup]");
  if (topupLink) {
    topupLink.hidden = !topUpUrl;
    if (topUpUrl) topupLink.setAttribute("href", topUpUrl);
  }
  const jevBtn = backdrop.querySelector("[data-ai-depleted-jev]");
  if (jevBtn) jevBtn.hidden = !canUseJev;

  backdrop.hidden = false;
  backdrop.classList.add("open");
}

let wishFirstEnabled = readWishFirstMode();

function isWishFirstActive() {
  return Boolean(
    wishFirstEnabled &&
      !GAME.decisionsApiOnly &&
      !state.tutorialRun &&
      !mpBridge() &&
      !state.mp
  );
}

function isSuperheroVisualsActive() {
  return isWishFirstActive();
}

function syncWishFirstToggleUi() {
  const card = $("#title-wish-first");
  const input = $("#toggle-wish-first");
  const desc = $("#title-wish-first-desc");
  if (!card || !input) return;
  const locked = Boolean(GAME.decisionsApiOnly);
  const checked = !locked && Boolean(wishFirstEnabled);
  input.disabled = locked;
  input.checked = checked;
  input.setAttribute("aria-checked", checked ? "true" : "false");
  input.setAttribute("aria-disabled", locked ? "true" : "false");
  card.classList.toggle("is-locked", locked);
  card.classList.toggle("is-on", checked);
  if (desc) {
    desc.textContent = locked
      ? "Switch to Premium (Grok) mode to unlock Start with a Wish & Superpowers."
      : "Begin with what people need, see the superpowers behind real tech, then take the controls.";
  }
}

function wishFirstCrisesPayload(mission) {
  const boardCrises = Object.values(state.pathwayBoard?.crises || {});
  if (boardCrises.length) {
    return boardCrises.map((c) => ({
      id: c.id,
      name: c.name || c.title || c.id,
      role: c.role || "",
      description: c.description || c.text || "",
    }));
  }
  return Array.isArray(mission?.crises)
    ? mission.crises.map((c, idx) => ({
        id: String(c?.id || `crisis-${idx + 1}`),
        name: c?.name || c?.title || "",
        role: c?.role || "",
        description: c?.description || c?.text || "",
      }))
    : [];
}

let dealOwner = "";
let cloudRunStart;
let usageRefresh;
const aiDeals = createDealClient({
  apiFetch,
  onQuota: notifyQuotaDepleted,
  onChange: scheduleCloudRunState,
  onDelivery() {
    clearTimeout(usageRefresh);
    usageRefresh = setTimeout(() => void refreshAiUsage(apiFetch), 400);
  },
  current() {
    const mission = state.mission;
    const actor = dealActor(roomBridge, hotseatBridge, state.mp);
    const solo = actor.binding?.type === "solo";
    const considerationIds = solo ? activeConsiderationIds() : [];
    const initial = mission && state.year === mission.startYear && !state.waits && !considerationIds.length &&
      JSON.stringify(liveRules()) === JSON.stringify(seedLiveRules(mission.rules, mission.startYear));
    return {
      ...actor, mission, owner: dealOwner,
      disabled: GAME.decisionsApiOnly || state.tutorialRun || !isClerkSignedIn() ||
        mission?.runWorld?.trust === "local-import" || (solo && state.runWorld?.trust === "local-import"),
      initial, pendingRun: solo && !state.cloudRunId ? cloudRunStart : null,
      // Keep invention text, free-form rules, chat and custom banks out of this protocol.
      context: { year: state.year, pressure: state.pressure, considerationIds,
        ...(solo && state.cloudRunId ? { runId: state.cloudRunId } : {}) },
    };
  },
});

async function sharedArt(itemRef, signal) {
  const data = await aiDeals.send({ operation: "card-art", signal,
    selection: { itemRef, superheroMode: isSuperheroVisualsActive() } });
  return data?.imageUrl || null;
}

function missionScope(mission, operation) {
  if (!mission?.id || mission.id !== state.mission?.id ||
      mission.packageRef?.revision !== state.mission.packageRef?.revision) return "";
  return aiDeals.scope(operation);
}

const sharedBriefing = {
  getCacheScope: mission => missionScope(mission, "briefing-still"),
  async fetchSharedBeat({ mission, beatIndex, body }) {
    if (!missionScope(mission, "briefing-still")) return null;
    const data = await aiDeals.send({ operation: "briefing-still",
      selection: { beatIndex, superheroMode: Boolean(body.superheroMode) } });
    if (data) return data;
    // The server explicitly declined this request before any acquisition.
    const res = await apiFetch("/api/idea-image", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.ok ? res.json() : null;
  },
};

async function sharedSummary(mission) {
  if (!missionScope(mission, "fill-quest-summary")) return null;
  return aiDeals.send({ operation: "fill-quest-summary", selection: {} });
}

const wishFirstUi = createWishFirstUi({
  getCacheScope: mission => missionScope(mission, "wish-sparks"),
  getRoot: () => $("#wish-first-stage"),
  fetchSparks: async (mission, { signal } = {}) => {
    const shared = await aiDeals.send({ operation: "wish-sparks", selection: {}, signal });
    if (shared) return shared;
    const data = await apiCoInvent("wish-sparks", "[Wish sparks]", {
      mission,
      crises: wishFirstCrisesPayload(mission),
      global: state.global ? { id: state.global.id, name: state.global.name } : null,
      signal,
    });
    if (data?.error) throw new Error(data.message || data.error);
    return data;
  },
  fetchMatches: async (mission, wish, { signal, wishItemRef } = {}) => {
    if (wishItemRef) {
      const shared = await aiDeals.send({ operation: "wish-match", selection: { wishItemRef }, signal });
      if (shared?.privateDelivery) return { cards: shared.cards, privateMatch: true };
      if (shared) return shared;
    }
    const data = await apiCoInvent("wish-match", wish, {
      mission,
      wish,
      crises: wishFirstCrisesPayload(mission),
      global: state.global ? { id: state.global.id, name: state.global.name } : null,
      availableTechs: TECHS.map((t) => ({ id: t.id, name: t.name })),
      signal,
    });
    if (data?.error) throw new Error(data.message || data.error);
    // A wish-only canary can produce a chip while matches still run privately.
    return { cards: data?.cards, privateMatch: true };
  },
  fetchCardImage: async (card, mission, { signal } = {}) => {
    if (GAME.decisionsApiOnly) return null;
    if (card.itemRef) return sharedArt(card.itemRef, signal);
    const hero = superheroForTech(card?.techId);
    if (!hero) return null;
    const prompt = buildSuperpowerSceneDescription({ card, mission });
    const id = `wf-hero-${ideaImageId({
      techId: card.techId,
      ideaId: `${mission?.id || "q"}-${card.superpowerTitle || card.draftTitle || card.techId}`,
      place: mission?.place || "",
      year: state.year || 2026,
    })}`.slice(0, 80);
    const res = await apiFetch("/api/idea-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        kind: "superpower",
        heroDomain: hero.domain,
        prompt,
        clientSessionId: getClientSessionId(),
      }),
      signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok || !data?.imageUrl) return null;
    return data.imageUrl;
  },
  onChooseSuperpower: async (card, wish) => {
    const ws = ensurePathwayWorkshop();
    const res = await ws.applyWishFirstChoice({
      techId: card.techId,
      wish,
      draftTitle: card.draftTitle,
      draftHow: card.draftHow,
      targetCrisisIds: card.targetCrisisIds,
      artUrl: card.imageUrl || null,
      itemRef: card.itemRef,
    });
    if (!res?.ok) return res || { ok: false, error: "Could not apply your superpower." };
    state.superheroStory.wish = String(wish || "").trim();
    return res;
  },
  onCompleteHandover: (card, _wish, result) => {
    applyInventSidePanes();
    syncWorkshopStage();
    renderHud();
    ensureCoInventor();
    seedWishFirstHandoverChat({ card, result });
    try {
      window.dispatchEvent(new Event("resize"));
    } catch {
      /* ignore */
    }
  },
  onSkip: () => {
    // An empty board repaints on year advance. Don't cover the new card with the intro again.
    state.wishFirstSkipped = true;
    applyInventSidePanes();
    syncWorkshopStage();
    maybeSeedCoInventorWelcome();
    try {
      window.dispatchEvent(new Event("resize"));
    } catch {
      /* ignore */
    }
    focusPostBriefingTarget();
  },
  getHeroImageUrl: (mission) => {
    const liveImg = $("#screen-workshop .vision-canvas-wrap img")?.getAttribute?.("src");
    if (liveImg) return liveImg;
    const beats = resolveBriefBeats(mission || {}, { summary: mission?.summary, title: mission?.title });
    const authored = beats.length ? briefBeatAuthoredUrl(beats[0]) : "";
    return authored && isSafeBriefImageUrl(authored) ? authored : null;
  },
});

function bindAiTierControls() {
  const wishToggle = $("#toggle-wish-first");
  if (wishToggle) {
    wishToggle.addEventListener("change", () => {
      if (GAME.decisionsApiOnly) {
        syncWishFirstToggleUi();
        return;
      }
      wishFirstEnabled = Boolean(wishToggle.checked);
      writeWishFirstMode(wishFirstEnabled);
      syncWishFirstToggleUi();
    });
    syncWishFirstToggleUi();
  }
  $("#title-ai-tier-toggle")?.addEventListener("click", (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest("[data-ai-tier-choice]") : null;
    if (!btn || !hostedPlanState.canToggle) return;
    const choice = btn.getAttribute("data-ai-tier-choice");
    if (choice !== AI_TIERS.GROK && choice !== AI_TIERS.JEV) return;
    applyAiTierMode(choice, { persistPref: true });
    flashToast(
      choice === AI_TIERS.JEV
        ? "Switched to Free (Jev) mode — saving your AI credits."
        : "Switched to Premium (Grok) mode."
    );
  });
  $("#ws-ai-tier-switch")?.addEventListener("click", () => {
    if (!hostedPlanState.canToggle) return;
    const next = GAME.decisionsApiOnly ? AI_TIERS.GROK : AI_TIERS.JEV;
    applyAiTierMode(next, { persistPref: true });
    flashToast(
      next === AI_TIERS.JEV
        ? "Switched to Free (Jev) mode — saving your AI credits."
        : "Switched to Premium (Grok) mode."
    );
  });
  $("#ws-ai-tier-upgrade")?.addEventListener("click", () => {
    const url = String(hostedPlanState.topUpUrl || "").trim();
    if (url) {
      markTopUpPending({ remaining: 0, budget: 15000, spent: 0, resetAt: "", topUpUrl: url });
    }
  });
  if (typeof window !== "undefined") {
    window.addEventListener("ff-ai-quota-depleted", (ev) => {
      refreshAiUsage(apiFetch).catch(() => {});
      showCreditsDepletedModal(ev?.detail || {});
    });
    window.addEventListener("ff-ai-topup-credited", () => {
      closeCreditsDepletedModal();
      writeAiTierPref("auto");
      hostedPlanState.entitled = true;
      syncHostedAiTier();
    });
  }
}

function renderDecisionsAssessmentOverview() {
  const box = $("#assessment-overview");
  if (!box || !GAME.decisionsApiOnly) return;
  const board = state.pathwayBoard;
  if (!board || !isPathwayBoard(board)) {
    box.innerHTML = `<p class="muted sm">Start a Quest to see live pathway assessments.</p>`;
    return;
  }
  const y = Number(state.year) || 2026;
  const holds = pathwayBoardHolds(board, y, { decisionsApiOnly: true });
  const pathways = Object.values(board.pathways || {});
  const crises = Object.values(board.crises || {});
  const wires = Object.values(board.wires || {});
  const pressure = state.pressure || board.pressureBase || {};
  const winMax = state.mission?.winMax || {};

  const crisisRows = crises
    .map((c) => {
      const key = c.meterKey || c.name || c.role;
      const role = c.role || "local";
      const lamp = escapeHtml(c.lamp || "red");
      const level = pressure[key] != null ? Number(pressure[key]) : Number(board.pressureBase?.[key] ?? 0);
      const goal = winMax[key] != null ? Number(winMax[key]) : 1;
      const inbound = wires.filter((w) => w.crisisId === c.id && board.pathways?.[w.pathwayId]);
      const wired = inbound.length > 0;
      let anyPending = false;
      let firstError = null;
      for (const w of inbound) {
        const pw = board.pathways[w.pathwayId];
        const fp = pathwayContentFingerprint(pw, board);
        const impact = board.pathwayImpacts?.[fp];
        if (impact?.error && !firstError) firstError = impact.error;
        else if (!impact || impact.pendingRoles?.[role] || impact.pending) anyPending = true;
      }
      const hasDelta = wired && !anyPending && !firstError && c.delta != null && Number.isFinite(Number(c.delta));
      const deltaNum = hasDelta ? Number(c.delta) : null;
      const deltaStr = deltaNum == null ? "" : deltaNum > 0 ? `+${deltaNum}` : String(deltaNum);
      const deltaCls = deltaNum == null ? "" : deltaNum < 0 ? "is-good" : deltaNum > 0 ? "is-bad" : "is-flat";
      const reason = String(c.reason || "").trim();
      const statusHtml = firstError
        ? `<span class="ff-eval-tag is-error">⚠ ${escapeHtml(firstError)}</span>`
        : anyPending
          ? `<span class="ff-eval-tag is-pending">Scoring…</span>`
          : wired && reason
            ? `<span class="ff-eval-tag ${deltaCls || `is-${lamp}`}">${escapeHtml(reason)}</span>`
            : wired
              ? `<span class="muted sm">Connected</span>`
              : `<span class="muted sm">Not yet wired</span>`;
      return `<div class="ff-assess-row is-${lamp}">
        <div class="ff-assess-row-head">
          <span class="ff-assess-crisis-name"><span class="ontology-lamp is-${lamp}" aria-hidden="true"></span><strong>${escapeHtml(c.name || c.role || "Crisis")}</strong></span>
          <span class="ff-assess-crisis-meta">
            <span class="ontology-meter-tag">${escapeHtml(String(level))}/5 · goal ≤${escapeHtml(String(goal))}</span>
            ${hasDelta ? `<span class="ontology-delta-chip ${deltaCls}">${escapeHtml(deltaStr)}</span>` : ""}
          </span>
        </div>
        ${statusHtml}
      </div>`;
    })
    .join("");

  const pwRows = pathways.length
    ? pathways
        .map((pw) => {
          const t = effectiveTiming(pw, board.useCases, y);
          const fp = pathwayContentFingerprint(pw, board);
          const impact = board.pathwayImpacts?.[fp];
          const title =
            (pw.ingredients || []).map((i) => i.title).slice(0, 2).join(" + ") || "Pathway";
          const tagCls = t.error
            ? "is-error"
            : t.pending
              ? "is-pending"
              : `is-${escapeHtml(t.timingLevel || "yellow")}`;
          const tagText = t.error
            ? t.timingError
            : t.pending
              ? "Checking readiness…"
              : t.timingReason ||
                (t.timingLevel === "green"
                  ? "Possible in this year"
                  : t.timingLevel === "yellow"
                    ? "Uncertain readiness"
                    : "Too early");
          const errHtml = impact?.error
            ? `<div class="ff-assess-err"><span class="ff-eval-tag is-error">⚠ ${escapeHtml(impact.error)}</span></div>`
            : "";
          return `<div class="ff-assess-row">
            <div class="ff-assess-row-head"><strong>${escapeHtml(title)}</strong></div>
            <span class="ff-eval-tag ${tagCls}">${escapeHtml(tagText)}</span>
            ${errHtml}
          </div>`;
        })
        .join("")
    : `<p class="muted sm">No pathways built yet.</p>`;

  box.innerHTML = `<div class="ff-assess-panel">
    <div class="ff-assess-status is-${holds ? "green" : "yellow"}">
      <strong>${holds ? "✓ Pathway holds" : "In progress"}</strong>
      <span class="muted sm">${holds ? "All crises eased and timing passed." : "Wire feasible pathways to every crisis meter."}</span>
    </div>
    <section class="ff-assess-section">
      <h4>Crisis meters</h4>
      ${crisisRows || `<p class="muted sm">No active crises.</p>`}
    </section>
    <section class="ff-assess-section">
      <h4>Pathway timing</h4>
      ${pwRows}
    </section>
  </div>`;
}

function applyInventSidePanes() {
  if (typeof GAME !== "undefined" && GAME.decisionsApiOnly) {
    const panel = document.querySelector("#screen-workshop .vision-panel");
    const stack = panel?.querySelector(".vision-co-stack");
    const vision = document.querySelector("#side-vision");
    const co = document.querySelector("#side-coinventor");
    const handle = panel?.querySelector(".vision-split-handle");
    const trace = document.querySelector("#side-aitrace");
    const log = document.querySelector("#side-log");
    const tilePane = document.querySelector("#side-assessment");
    let tab =
      state.sideTab === "aitrace" && state.developer
        ? "aitrace"
        : state.sideTab === "log"
          ? "log"
          : "assessment";
    state.sideTab = tab;
    panel?.classList.remove("is-vision-split", "is-tutor-split", "is-co-collapsed");
    panel?.classList.add("is-co-tabbed");
    for (const pane of [log, trace, tilePane]) {
      if (stack && pane && pane.parentElement !== stack) {
        stack.insertBefore(pane, handle || null);
        pane.classList.add("vision-stack-top");
      }
    }
    const inBriefing = Boolean(
      document.body?.classList?.contains?.("is-quest-briefing") ||
        document.querySelector("#vision-root.is-briefing")
    );
    if (stack) stack.hidden = false;
    if (vision) vision.hidden = !inBriefing;
    if (co) co.hidden = true;
    if (handle) handle.hidden = true;
    if (trace) trace.hidden = inBriefing || tab !== "aitrace";
    if (log) log.hidden = inBriefing || tab !== "log";
    if (tilePane) tilePane.hidden = inBriefing || tab !== "assessment";
    $$(".side-tab[data-tab]").forEach((btn) => {
      const on = btn.dataset.tab === tab;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.dispatchEvent(new Event("ff-side-layout"));
    return;
  }
  const visionAway = visionPaneAway();
  const coTab = isCoInventorTabMode();
  const tilePane = document.querySelector("#side-assessment");
  const assessmentAway = Boolean(
    coTab && !tilePane && document.querySelector("#tab-assessment")
  );
  let tab =
    state.sideTab === "aitrace"
      ? "aitrace"
      : state.sideTab === "log"
        ? "log"
        : state.sideTab === "coinventor"
          ? "coinventor"
          : state.sideTab === "assessment"
            ? "assessment"
            : "vision";
  if (visionAway && tab === "vision") tab = "coinventor";
  if (!visionAway && tab === "coinventor" && !coTab) tab = "vision";
  if (tab === "assessment" && (!coTab || assessmentAway)) {
    tab = visionAway ? "coinventor" : "vision";
  }
  const panel = document.querySelector("#screen-workshop .vision-panel");
  const tutorCall = workshopTutorCallActive();
  const tutorUsesTab = tutorCall && (coTab || visionAway);
  const tutorWithAssessment = tutorUsesTab && tab === "assessment";
  panel?.querySelectorAll(".side-tab[data-tab]").forEach((btn) => {
    btn.disabled = tutorUsesTab && btn.dataset.tab !== "coinventor" && btn.dataset.tab !== "assessment";
  });
  panel?.querySelectorAll('[data-second-screen="coinventor"], #co-collapse-toggle').forEach((btn) => {
    btn.disabled = tutorCall;
  });
  if (tutorUsesTab && !tutorWithAssessment) tab = "coinventor";
  panel?.classList.remove("is-vision-split", "is-tutor-split");
  panel?.classList.toggle("is-vision-away", visionAway);
  panel?.classList.toggle("is-co-tabbed", Boolean(coTab));
  panel?.classList.toggle("is-tutor-assessment", tutorWithAssessment);
  if (coTab || visionAway) {
    panel?.classList.remove("is-co-collapsed");
  } else if (panel && state.coInventorCollapsed != null) {
    const collapsed = !tutorCall && Boolean(state.coInventorCollapsed);
    panel.classList.toggle("is-co-collapsed", collapsed);
    const button = panel.querySelector("#co-collapse-toggle");
    if (button) {
      button.setAttribute("aria-expanded", String(!collapsed));
      const label = `${collapsed ? "Expand" : "Collapse"} AI co-inventor`;
      button.setAttribute("aria-label", label);
      button.title = label;
    }
  }
  const stack = panel?.querySelector(".vision-co-stack");
  const vision = document.querySelector("#side-vision");
  const co = document.querySelector("#side-coinventor");
  const trace = document.querySelector("#side-aitrace");
  const log = document.querySelector("#side-log");
  // Wide screens keep the co-inventor under every upper tab. Short screens
  // (or when Future vision is on a second display) give it its own tab.
  for (const pane of [log, trace, tilePane]) {
    if (stack && pane && pane.parentElement !== stack) {
      stack.insertBefore(pane, stack.querySelector(".vision-split-handle"));
      pane.classList.add("vision-stack-top");
    }
  }
  if (stack) stack.hidden = false;
  if (vision) vision.hidden = tab !== "vision";
  if (co) co.hidden = (coTab || visionAway) && tab !== "coinventor" && !tutorWithAssessment;
  if (trace) trace.hidden = tab !== "aitrace";
  if (log) log.hidden = tab !== "log";
  if (tilePane) tilePane.hidden = tab !== "assessment";
  document.dispatchEvent(new Event("ff-side-layout"));
}

function seedLearningVisionStill() {
  if (!state.mission) return;
  ensureVision();
  const gid = state.mission.globalId || state.global?.id;
  if (!gid || !state.vision?.seedLocalFrame) return;
  state.vision.seedLocalFrame(problemVisualUrl(gid));
}

function syncCoInventorTutorUi() {
  const learning = coInventorLearningQuest();
  const active = isLearningTutorSessionActive();
  state.coInventor?.setTutorSession?.({
    learningQuest: learning,
    tutorMode: active,
    subtitle: coInventorHelpSubtitle({ learning, tutorOn: active }),
  });
  applyInventSidePanes();
}

function apEnabled() {
  return Boolean(features().actionPoints);
}

function budgetWillEnabled() {
  return Boolean(features().budgetWill);
}

/**
 * Unacked optimistic spends. Snapshot is truth; pending is subtracted until
 * the matching patch lands (or a refill/refund raises the snapshot).
 */
const pendingSpend = { ap: 0, budget: 0, will: 0 };
const lastSnapRes = { ap: null, budget: null, will: null };

function resetPendingSpend() {
  pendingSpend.ap = 0;
  pendingSpend.budget = 0;
  pendingSpend.will = 0;
  lastSnapRes.ap = null;
  lastSnapRes.budget = null;
  lastSnapRes.will = null;
}

function noteSnapshotResources(f) {
  if (!f) return;
  for (const k of ["ap", "budget", "will"]) {
    if (f[k] == null) continue;
    const snap = Number(f[k]);
    if (!Number.isFinite(snap)) continue;
    const prev = lastSnapRes[k];
    if (prev != null && Number.isFinite(prev)) {
      if (snap > prev) {
        if (pendingSpend[k] < 0) {
          pendingSpend[k] = Math.min(0, pendingSpend[k] + (snap - prev));
        } else {
          pendingSpend[k] = 0;
        }
      } else if (snap < prev && pendingSpend[k] > 0) {
        pendingSpend[k] = Math.max(0, pendingSpend[k] - (prev - snap));
      }
    }
    lastSnapRes[k] = snap;
  }
}

function snapshotResource(key, fallback) {
  const f = liveInventSlice();
  if (f && f[key] != null && Number.isFinite(Number(f[key]))) {
    return Number(f[key]);
  }
  return fallback;
}

function liveInventSlice() {
  if (roomBridge.isRoom()) {
    const id = roomBridge.myId?.();
    return (
      (id && roomBridge.invent?.(id)) ||
      (id && roomBridge.client?.()?.snapshot?.mp?.invents?.[id]) ||
      roomBridge.client?.()?.snapshot?.you?.invent ||
      null
    );
  }
  if (hotseatBridge.isHotseat()) {
    const id = hotseatBridge.getActiveId?.();
    return id ? hotseatBridge.invent?.(id) : null;
  }
  return null;
}

/**
 * Authoritative spendable AP for the local player.
 * Rooms may skip full hydrate mid-Challenge; still read live invent AP from the snapshot
 * so Challenge HUD / sidestep checks don't use a stale counter.
 */
function getSpendableAp() {
  try {
    noteSnapshotResources(liveInventSlice());
  } catch {
    /* ignore */
  }
  const base = Number(snapshotResource("ap", state.ap));
  const ap = Math.max(
    0,
    Math.floor((Number.isFinite(base) ? base : 0) - pendingSpend.ap)
  );
  state.ap = ap;
  return ap;
}

/** Authoritative spendable Will for the local player (same sources as AP). */
function getSpendableWill() {
  try {
    noteSnapshotResources(liveInventSlice());
  } catch {
    /* ignore */
  }
  const base = Number(snapshotResource("will", state.will));
  const will = Math.max(
    0,
    Math.floor((Number.isFinite(base) ? base : 0) - pendingSpend.will)
  );
  state.will = will;
  return will;
}

function getSpendableBudget() {
  try {
    noteSnapshotResources(liveInventSlice());
  } catch {
    /* ignore */
  }
  const base = Number(snapshotResource("budget", state.budget));
  const budget = Math.max(
    0,
    Math.floor((Number.isFinite(base) ? base : 0) - pendingSpend.budget)
  );
  state.budget = budget;
  return budget;
}

/**
 * Pull AP/budget/will from the room snapshot without a full invent hydrate.
 * Used mid-Challenge when full hydrate is paused (selfChallengeBusy).
 */
function syncRoomResourcesFromSnapshot() {
  if (!roomBridge.isRoom()) return;
  try {
    const id = roomBridge.myId?.();
    if (!id) return;
    const f =
      roomBridge.invent?.(id) ||
      roomBridge.client?.()?.snapshot?.mp?.invents?.[id] ||
      roomBridge.client?.()?.snapshot?.you?.invent ||
      null;
    if (!f) return;
    noteSnapshotResources(f);
    if (f.apMax != null) state.apMax = Number(f.apMax) || state.apMax;
    if (f.budgetCap != null) state.budgetCap = Number(f.budgetCap);
    if (f.willCap != null) state.willCap = Number(f.willCap);
    if (f.willSpent != null) state.willSpent = Number(f.willSpent) || 0;
    if (f.rdCount != null) state.rdCount = Number(f.rdCount) || 0;
    state.ap = getSpendableAp();
    state.budget = getSpendableBudget();
    state.will = getSpendableWill();
    if (f.apSpentThisTurn != null) {
      const snapSpent = Number(f.apSpentThisTurn) || 0;
      state.apSpentThisTurn =
        pendingSpend.ap > 0
          ? Math.max(snapSpent, state.apSpentThisTurn || 0, snapSpent + pendingSpend.ap)
          : snapSpent;
    }
  } catch {
    /* ignore */
  }
}

/** Paint invent + challenge + deploy resource chips so they never diverge. */
function paintResourceHud() {
  renderHud();
  if (state.screen === "challenge-step") renderChallengeHud();
  if (state.screen === "deploy") renderDeployHud();
}

function scrutinyCombatEnabled() {
  return Boolean(features().scrutinyCombat);
}

function deployStagesEnabled() {
  return Boolean(features().deployStages);
}

/** Max techs on stack — 6 (from the Workshop profile). */
function stackCapLimit() {
  const c = features().stackCap;
  if (typeof c === "number" && c > 0) return Math.floor(c);
  return 6;
}

/** Techs shown in the invent tray. */
function techsForTray() {
  return [...TECHS];
}

/**
 * emTech capacity cost (Budget / Goodwill allocated while on board; 1 Move to commit).
 * @param {object} t
 */
function techCost(t) {
  return techCostRaw(t);
}

/**
 * Can the local player commit this emTech right now?
 * @param {object|null|undefined} t
 * @returns {{ ok: boolean, error?: "no_ap"|"no_budget"|"no_will" }}
 */
function canAffordTech(t) {
  if (!t) return { ok: false };
  if (apEnabled() && getSpendableAp() < 1) return { ok: false, error: "no_ap" };
  if (budgetWillEnabled()) {
    const cost = techCost(t);
    if (getSpendableBudget() < (cost.budget || 0)) return { ok: false, error: "no_budget" };
    if (getSpendableWill() < (cost.will || 0)) return { ok: false, error: "no_will" };
  }
  return { ok: true };
}

/** Toast why an emTech can't be added — does not select it. */
function flashUnaffordableTech(id, error) {
  const t = techById(id);
  const cost = techCost(t);
  const mp = Boolean(mpBridge() || state.mp);
  if (error === "no_ap") {
    flashToast(
      mp
        ? "No Moves left this turn — click End turn → to pass."
        : "No Moves left this year — click +1 yr → to continue.",
      { resource: "ap" }
    );
  } else if (error === "no_budget") {
    flashToast(
      `Need ${cost.budget ?? 1} Budget for ${t?.name || "this"} (${state.budget ?? 0} free). Remove a pathway to free Budget, or ease a crisis.`,
      { resource: "budget" }
    );
  } else if (error === "no_will") {
    flashToast(
      `Need ${cost.will ?? 1} Goodwill for ${t?.name || "this"} (${state.will ?? 0} free). Clear a roadblock or remove a frontier tech to free Goodwill.`,
      { resource: "will" }
    );
  } else if (error === "stack full" || error === "stack_full") {
    flashToast(`Stack full (${stackCapLimit()}). Remove a pathway first.`);
  } else {
    flashToast("Not enough capacity to add this tech.");
  }
}

/** Solo Workshop workshop invent surface is active. */
function isPathwayInventUi() {
  return Boolean(document.querySelector("#ontology-board"));
}

/**
 * Gate placing a tray invention onto the field.
 * Moves of tiles already on the field, or techs already represented on-field, are free.
 * @param {object|null|undefined} tile
 * @returns {{ ok: boolean, error?: string }}
 */
function canPlaceInventionOnStack(tile) {
  const plan = stackPlacementPlan(tile, state.pathwayBoard, state.selectedTechIds);
  if (!plan.charge && !plan.newSlot) return { ok: true };
  if (plan.newSlot && (state.selectedTechIds || []).length >= stackCapLimit()) {
    return { ok: false, error: "stack full" };
  }
  if (!plan.charge) return { ok: true };
  const tech = techById(tile.techId);
  return canAffordTech(tech);
}

/** Several new tiles share one budget, one will pool, and one stack cap. */
function canPlaceInventionsOnStack(tiles) {
  return stackBatchPlacementGate(tiles, {
    selectedTechIds: state.selectedTechIds,
    board: state.pathwayBoard,
    stackCap: stackCapLimit(),
    apEnabled: apEnabled(),
    budgetWillEnabled: budgetWillEnabled(),
    spendableAp: getSpendableAp(),
    spendableBudget: getSpendableBudget(),
    spendableWill: getSpendableWill(),
    costFor: (id) => {
      const tech = techById(id);
      return tech ? techCost(tech) : null;
    },
  });
}

function paintAfterStackReconcile() {
  renderTechList();
  renderSelectedChips();
  renderSynergy();
  renderTiming();
  renderFeasibility();
  renderHud();
  updateLearnButton();
  updateChallengeButton();
  updateVision();
}

/**
 * Align selectedTechIds with placed invention tech ids (charge/refund via select/deselect).
 * @param {string[]} nextIds
 * @returns {{ ok: boolean, error?: string, techId?: string }}
 */
function reconcileStackFromBoard(nextIds, prevEcon) {
  const wanted = [...new Set((nextIds || []).filter(Boolean))];
  const wantedSet = new Set(wanted);
  const prev = [...(state.selectedTechIds || [])];
  const nextEcon = placedTechEconomy(state.pathwayBoard);
  const prevPaid = new Set(prevEcon?.paid || []);
  const prevCollector = new Set(prevEcon?.collectorOnly || []);
  const chargeIds = nextEcon.paid.filter((id) => {
    if (prevPaid.has(id)) return false;
    if (prev.includes(id) && !prevCollector.has(id)) return false;
    return true;
  });
  const chargeSet = new Set(chargeIds);
  const freeIds = nextEcon.collectorOnly.filter((id) => !prev.includes(id));
  if (
    prev.length === wanted.length &&
    prev.every((id) => wantedSet.has(id)) &&
    chargeIds.length === 0
  ) {
    return { ok: true };
  }

  if (roomBridge.isRoom()) {
    const canPay =
      Boolean(roomBridge.isMyTurn?.()) && Boolean(roomBridge.canEditStack?.());
    if (!canPay) {
      state.selectedTechIds = wanted;
      syncLearnOrderWithSelection();
      paintAfterStackReconcile();
      return { ok: true };
    }
    const checkpoint = {
      selectedTechIds: [...prev],
      apSpentThisTurn: state.apSpentThisTurn || 0,
      pending: { ...pendingSpend },
    };
    const restoreCheckpoint = () => {
      pendingSpend.ap = checkpoint.pending.ap;
      pendingSpend.budget = checkpoint.pending.budget;
      pendingSpend.will = checkpoint.pending.will;
      state.apSpentThisTurn = checkpoint.apSpentThisTurn;
      state.selectedTechIds = checkpoint.selectedTechIds;
      getSpendableAp();
      getSpendableBudget();
      getSpendableWill();
    };
    for (const id of prev) {
      if (wantedSet.has(id)) continue;
      // 100% reversible allocated capacity: removing any paid tech frees its full Budget & Goodwill.
      const wasPaid = prevPaid.has(id) || !prevCollector.has(id);
      if (wasPaid && budgetWillEnabled()) {
        const tech = techById(id);
        if (tech) {
          const cost = techCost(tech);
          pendingSpend.budget -= cost.budget || 0;
          pendingSpend.will -= cost.will || 0;
          getSpendableBudget();
          getSpendableWill();
        }
      }
      removeFromLearnOrder(id);
    }
    for (const id of wanted) {
      const charging = chargeSet.has(id);
      const freeing = freeIds.includes(id);
      if (!charging && !freeing) continue;
      if (freeing) {
        if (!prev.includes(id)) pushLearnOrder(id);
        continue;
      }
      const tech = techById(id);
      const afford = canAffordTech(tech);
      if (!afford.ok) {
        restoreCheckpoint();
        flashUnaffordableTech(id, afford.error);
        return { ok: false, error: afford.error, techId: id };
      }
      if (apEnabled()) {
        pendingSpend.ap += 1;
        state.apSpentThisTurn = (state.apSpentThisTurn || 0) + 1;
        getSpendableAp();
      }
      if (budgetWillEnabled() && tech) {
        const cost = techCost(tech);
        pendingSpend.budget += cost.budget || 0;
        pendingSpend.will += cost.will || 0;
        getSpendableBudget();
        getSpendableWill();
      }
      if (!prev.includes(id)) pushLearnOrder(id);
    }
    state.selectedTechIds = wanted;
    paintAfterStackReconcile();
    return { ok: true };
  }

  if (hotseatBridge.isHotseat()) {
    const sessionSnap = hotseatBridge.getSession?.() ?? null;
    const learnSnap = [...(state.learnOrder || [])];
    let mutated = false;
    // A later tech must not keep an earlier charge when this reconcile is discarded.
    const undoHotseat = (error, techId) => {
      if (mutated && sessionSnap) {
        hotseatBridge.setSession(sessionSnap);
        hotseatBridge.hydrateSoloState(state, {
          global: state.global,
          keepLocalPathwayBoard: true,
        });
        state.learnOrder = learnSnap;
        paintAfterStackReconcile();
      }
      flashUnaffordableTech(techId, error);
      return { ok: false, error, techId };
    };
    for (const id of prev) {
      if (wantedSet.has(id)) continue;
      if (!hotseatBridge.canEditStack?.()) continue;
      const r = hotseatBridge.removeTechFromView(id);
      if (r.ok) {
        hotseatBridge.setSession(r.session);
        removeFromLearnOrder(id);
        mutated = true;
      }
    }
    const viewStackIds = () =>
      (hotseatBridge.getSession?.()?.invents?.[hotseatBridge.getViewId?.()]?.stack || []).map(
        (x) => x.techId
      );
    for (const id of wanted) {
      const charging = chargeSet.has(id);
      const freeing = freeIds.includes(id);
      if (!charging && !freeing) continue;
      if (!hotseatBridge.canEditStack?.()) {
        return undoHotseat("stack_locked", id);
      }
      const onView = viewStackIds().includes(id);
      const r = freeing
        ? onView
          ? { ok: true }
          : hotseatBridge.layerTechOnView(id, techById(id), { free: true })
        : hotseatBridge.layerTechOnView(id, techById(id), onView ? { bill: true } : {});
      if (!r.ok) {
        if (r.error === "already_on_stack") continue;
        return undoHotseat(r.error, id);
      }
      if (r.session) hotseatBridge.setSession(r.session);
      if (!prev.includes(id)) pushLearnOrder(id);
      mutated = true;
    }
    hotseatBridge.hydrateSoloState(state, {
      global: state.global,
      keepLocalPathwayBoard: true,
    });
    state.selectedTechIds = wanted;
    paintAfterStackReconcile();
    return { ok: true };
  }

  const simSnap = simSliceFromState(state);
  const learnSnap = [...(state.learnOrder || [])];
  let soloMutated = false;
  const undoSolo = (error, techId) => {
    if (soloMutated) {
      applySimSliceToState(state, simSnap);
      state.learnOrder = learnSnap;
      paintAfterStackReconcile();
    }
    flashUnaffordableTech(techId, error);
    return { ok: false, error, techId };
  };
  for (const id of prev) {
    if (wantedSet.has(id)) continue;
    const r = dispatchSim("deselect_tech", { techId: id });
    if (r.ok) {
      removeFromLearnOrder(id);
      soloMutated = true;
    }
  }
  for (const id of wanted) {
    const charging = chargeSet.has(id);
    const freeing = freeIds.includes(id);
    if (!charging && !freeing) continue;
    const already = (state.selectedTechIds || []).includes(id);
    const r = dispatchSim("select_tech", {
      techId: id,
      tech: techById(id),
      free: freeing,
      bill: charging && already,
    });
    if (!r.ok) return undoSolo(r.error, id);
    if (!state.learnOrder.includes(id)) pushLearnOrder(id);
    soloMutated = true;
  }
  state.aiTiming = null;
  scheduleAiTimingAssess();
  paintAfterStackReconcile();
  return { ok: true };
}

function dispatchSim(type, payload = {}) {
  const result = applyAction(simSliceFromState(state), { type, payload }, {
    catalogTrends: state.hostedTrends,
    features: features(),
    apMax: state.apMax ?? GAME.apMax,
    techById,
  });
  if (result.ok) {
    applySimSliceToState(state, result.sim);
    mpSyncFromSolo();
    // Year tick: store bulletin + pulse HUD year (no auto popup — click year to read)
    const yearEv = (result.events || []).find((e) => e.type === "year_tick");
    if (yearEv?.bulletin) {
      noteYearAdvance(yearEv.bulletin);
    }
  }
  return result;
}

function mpActive() {
  return Boolean(mpBridge());
}

function mpSyncFromSolo() {
  const b = mpBridge();
  if (!b) return;
  b.syncSoloToSession?.(state);
}

/** Prevent patch storms from re-entering full hydrate/render (freezes the tab). */
let mpHydrateBusy = false;
let mpHydrateQueued = false;
let mpVisionRefreshTimer = null;
/** Circuit breaker: if hydrate runs too often, skip vision + heavy work */
let mpHydrateCountWindow = { t: 0, n: 0 };

/**
 * AI timing assess for feasibility light: debounce + in-flight flags.
 * While pending, #feasibility-light keeps lastFeasibilityLightLevel and spins.
 */
let _aiTimingTimer = null;
let _aiTimingGen = 0;
let _aiTimingPending = false;
let _aiTimingInFlight = false;
let _aiTimingActiveGen = null;
// Pending text-dependent work belongs to the viewed invent, not the shared DOM.
const storyEdits = new Map();
let storyRunGeneration = 0;
function resetStoryEdits() {
  storyRunGeneration += 1;
  storyEdits.clear();
  clearTimeout(_aiTimingTimer);
  _aiTimingTimer = null;
  _aiTimingGen += 1;
  _aiTimingPending = false;
  _aiTimingInFlight = false;
  _aiTimingActiveGen = null;
}
function storyEditKey(seatId = mpBridge()?.getViewId?.() || "solo") {
  return JSON.stringify([storyRunGeneration, state.mission?.id || "",
    state.mp?.mode || "solo", state.mp?.code || "", seatId]);
}
function storyEditRecord(key = storyEditKey()) {
  if (!storyEdits.has(key)) storyEdits.set(key, { generation: 0, how: false, vision: false });
  return storyEdits.get(key);
}
function storyFieldFocused() {
  return ["invention-how", "invention-impact", "invention-name"].includes(document.activeElement?.id);
}
function markStoryEdited(howChanged, visionChanged = true) {
  const edit = storyEditRecord();
  edit.generation += 1;
  if (visionChanged) edit.vision = true;
  if (howChanged || _aiTimingTimer || _aiTimingInFlight) {
    edit.how = true;
    if (howChanged) state.aiTiming = null;
    clearTimeout(_aiTimingTimer);
    _aiTimingTimer = null;
    _aiTimingGen += 1;
    _aiTimingPending = false;
    renderTiming();
    renderFeasibility();
    updateChallengeButton();
  }
}
function storyVisionGuard(opts = {}) {
  const key = storyEditKey();
  const generation = storyEditRecord(key).generation;
  return () => {
    if (opts.shouldRun && !opts.shouldRun()) return false;
    if (opts.force) return true;
    if (key !== storyEditKey()) return false;
    if (storyFieldFocused() || storyEditRecord(key).generation !== generation) {
      storyEditRecord(key).vision = true;
      lastRoomVisionKey = "";
      // The edit may already have blurred before this queued request ran.
      // Defer the retry so it cannot interfere with the request being rejected.
      if (!storyFieldFocused()) setTimeout(() => flushStoryEdits(key), 0);
      return false;
    }
    return true;
  };
}
function prepareStoryHydration(bridge) {
  const oldSeat = state.mp?.viewSeatId;
  const newSeat = bridge?.getViewId?.();
  if (!oldSeat || !newSeat || oldSeat === newSeat) return;
  state.coInventor?._invalidateTurn?.("seat");
  const edit = storyEdits.get(storyEditKey(oldSeat));
  if (edit && (_aiTimingTimer || _aiTimingInFlight)) edit.how = true;
  clearTimeout(_aiTimingTimer);
  _aiTimingTimer = null;
  _aiTimingGen += 1;
  _aiTimingPending = false;
  _aiTimingInFlight = false;
  _aiTimingActiveGen = null;
}
function prepareStorySeatSwitch(bridge, seatId) {
  if (seatId === bridge.getViewId?.()) return;
  state.coInventor?._invalidateTurn?.("seat");
  const key = storyEditKey();
  if (bridge.viewingOther?.()) {
    // Unvalidated contributions are deliberately abandoned on switch.
    storyEdits.delete(key);
  } else if (_aiTimingTimer || _aiTimingInFlight) {
    storyEditRecord(key).how = true;
  }
  clearTimeout(_aiTimingTimer);
  _aiTimingTimer = null;
  _aiTimingGen += 1;
  _aiTimingPending = false;
  _aiTimingInFlight = false;
  _aiTimingActiveGen = null;
}
function flushStoryEdits(key = storyEditKey()) {
  if (key !== storyEditKey() || storyFieldFocused()) return;
  const edit = storyEdits.get(key);
  if (!edit) return;
  if (edit.how) {
    edit.how = false;
    scheduleAiTimingAssess();
  }
  if (edit.vision) {
    edit.vision = false;
    updateVision({ debounceMs: 200 });
  }
}
/** Last settled traffic-light color (red|yellow|green) for the panel circle */
let lastFeasibilityLightLevel = "red";
let puzzleAiInFlight = 0;

function puzzleShareWaiting() {
  const vision = state.vision;
  return Boolean(
    puzzleAiInFlight || state.aiBusy || writeCommitInFlight || ideaSparkInflight.size ||
    isAiTimingAssessPending() || isChallengePosePending() || challengeCombatBusy ||
    state.coInventor?.busy || state.coInventor?.turnOwner || state.coInventor?._voicePending ||
    vision?.busy || vision?.queue || vision?.timer || vision?._queueFlush || vision?._followRetry ||
    puzzleHasPendingEvaluation(state.pathwayBoard)
  );
}

function syncPuzzleShareButton() {
  const waiting = puzzleShareWaiting();
  document.querySelectorAll('[data-share-puzzle]').forEach(button => {
    const disabled = !state.mission || waiting;
    const title = waiting ? 'Wait for AI work and evaluations to finish before sharing.' : 'Create a puzzle image to post on social media';
    if (button.disabled !== disabled) button.disabled = disabled;
    if (button.title !== title) button.title = title;
  });
  return waiting;
}

function shareCurrentPuzzle() {
  if (!state.mission) return flashToast('Start a Quest to share a puzzle.');
  if (puzzleShareWaiting()) return flashToast('Wait for AI work and evaluations to finish before sharing.');
  try {
    openPuzzleShare(puzzleSnapshot({
      mission: state.mission, board: state.pathwayBoard, pressure: state.pressure,
      year: state.year, turn: state.turn, techById, lastFeasibilityLightLevel,
      visionUrl: state.vision?.currentUrl || state.vision?.img?.getAttribute('src') || '',
    }));
  } catch (error) {
    console.error("[share puzzle]", error);
    flashToast(error?.message || "Could not open the puzzle share.");
  }
}

async function trackPuzzleAi(work) {
  puzzleAiInFlight++;
  syncPuzzleShareButton();
  try { return await work(); }
  finally { puzzleAiInFlight--; syncPuzzleShareButton(); }
}
/**
 * Last settled Timing dim — used so same claims cannot go harsher after year advance
 * (AI→local handoff or non-deterministic re-assess).
 * @type {{ level: string, fingerprint: string, year: number } | null }
 */
let lastSettledTiming = null;

function mpHydrateAndRender(opts = {}) {
  const b = mpBridge();
  if (!b) return;
  if (mpHydrateBusy) {
    mpHydrateQueued = true;
    return;
  }
  const now = Date.now();
  if (now - mpHydrateCountWindow.t > 1000) {
    mpHydrateCountWindow = { t: now, n: 0 };
  }
  mpHydrateCountWindow.n += 1;
  const storm = mpHydrateCountWindow.n > 12;
  if (storm) {
    console.warn("[mp] hydrate storm — skipping heavy render", mpHydrateCountWindow.n);
    try {
      const drafts = captureFocusedInventDrafts();
      prepareStoryHydration(b);
      b.hydrateSoloState(state, { global: state.global });
      reapplyFocusedInventDrafts(drafts);
      flushStoryEdits();
      syncCapabilityExplorer();
      applyEndTurnChrome();
      if (!opts.skipTurnNotice) maybeNotifyMpTurnStart();
    } catch (e) {
      console.error(e);
    }
    return;
  }
  mpHydrateBusy = true;
  try {
    const drafts = captureFocusedInventDrafts();
    const yearBefore = state.year;
    const viewBefore = state.mp?.viewSeatId;
    prepareStoryHydration(b);
    b.hydrateSoloState(state, {
      global: state.global,
      keepLocalPathwayBoard: Boolean(pathwayWorkshop?.isCreateBusy?.()),
    });
    reapplyFocusedInventDrafts(drafts);
    // Personal invent calendar / seat switch — re-run feasibility timing for this invent year
    if (state.year !== yearBefore || state.mp?.viewSeatId !== viewBefore) {
      // Seat switch: other invent's claims — drop prior settle so we don't clamp across invents
      if (state.mp?.viewSeatId !== viewBefore) lastSettledTiming = null;
      onInventYearChangedForTiming();
    }
    flushStoryEdits();
    renderMpChrome();
    if (state.screen === "workshop") renderWorkshop();
    else if (state.screen === "deploy") {
      renderDeployHud();
      if (state.deployUnlocked) renderDeployBay();
    } else if (state.screen === "challenge-step") {
      // Don't re-pose challenge on every patch — combat HUD only
      if (state.scrutiny || state.challengeText) {
        renderChallengeHud();
      } else {
        renderChallengeStep();
      }
    }
    // Vision: solo/hotseat debounced. Rooms: only via scheduleRoomVisionRefresh
    // on real invent changes (not every hydrate — that cancelled timers forever).
    if (!roomBridge.isRoom()) {
      if (opts.visionImmediate) {
        updateVision({ debounceMs: 200 });
      } else {
        clearTimeout(mpVisionRefreshTimer);
        mpVisionRefreshTimer = setTimeout(() => {
          try {
            updateVision({ debounceMs: 600 });
          } catch (e) {
            console.warn("[vision] deferred refresh", e);
          }
        }, 900);
      }
    }
    if (!opts.skipTurnNotice) maybeNotifyMpTurnStart();
  } finally {
    mpHydrateBusy = false;
    if (mpHydrateQueued) {
      mpHydrateQueued = false;
      // One deferred retry only (not rAF chain — that re-stormed)
      clearTimeout(mpHydrateAndRender._retry);
      mpHydrateAndRender._retry = setTimeout(() => mpHydrateAndRender(opts), 250);
    }
  }
}

/**
 * Upper-left turn indicator only — whose seat-turn it is.
 * Editing/viewing lives on the seat tabs, not here.
 */
function setMpActivePlayerBadges(on, name, _opts = {}) {
  const badges = ["#mp-active-player", "#mp-active-player-ch"]
    .map((sel) => $(sel))
    .filter(Boolean);
  for (const badge of badges) {
    if (!on) {
      badge.hidden = true;
      badge.setAttribute("hidden", "");
      badge.innerHTML = "";
      continue;
    }
    badge.hidden = false;
    badge.removeAttribute("hidden");
    badge.innerHTML = `<strong>${escapeHtml(name || "—")}</strong><span class="mp-active-label"> · turn</span>`;
    badge.title = `${name || "Player"}'s turn`;
  }
}

/**
 * While a contribution (AI draft + additive judge) is in flight, lock invent UI
 * so the player cannot leave mid-evaluation (blur → evaluate path).
 * @type {boolean}
 */
let mpContributionLock = false;
/** @type {string} */
let mpContributionLockReason = "Wait — contribution is being evaluated…";
/** Prevents concurrent commitWriteIfNeeded / double-blur races */
let writeCommitInFlight = false;
/** @type {ReturnType<typeof setTimeout> | null} debounced soft-save from invent inputs */
let writeCommitTimer = null;
/** Idle ms after last keystroke before soft-persisting draft (no AI / no AP write_commit) */
const INVENT_SOFT_SAVE_MS = 900;
/** When true, invent blur handlers skip commit (seat switch already flushed / abandoned draft) */
let suppressInventBlurCommit = false;
/** @type {IdeaDeck|null} */
let ideaDeck = null;
/** @type {string|null} */
let ideaDeckTechId = null;
/** Focused catalog tech (highlight only — not necessarily on the stack). */
/** @type {string|null} */
let focusedTechId = null;
/** @type {ReturnType<typeof createPathwayWorkshop>|null} */
let pathwayWorkshop = null;

// The controller owns presentation only; snapshots always come from the currently
// hydrated invention, never from a captured asynchronous request.
let capabilityExplorer = null;
let capabilityExplorerHost = null;
let capabilityExplorerRun = 0;

function resetCapabilityExplorerRun() {
  capabilityExplorerRun += 1;
  disposeCapabilityExplorer();
}

function suspendCapabilityExplorer() {
  capabilityExplorer?.suspend();
}

function disposeCapabilityExplorer() {
  capabilityExplorer?.destroy();
  capabilityExplorer = null;
  capabilityExplorerHost = null;
}

function syncCapabilityExplorer() {
  if (state.screen !== "workshop" || !state.mission) return;
  const host = $("#invent-capability-explorer");
  if (!host) { disposeCapabilityExplorer(); return; }
  if (capabilityExplorerHost !== host) {
    disposeCapabilityExplorer();
    capabilityExplorerHost = host;
    capabilityExplorer = createCapabilityExplorer(host, {
      defaultCollapsed: true,
      mountTrendChart,
      destroyTrendChart,
      retry: () => refreshHostedTrends({ force: true, silent: true }),
    });
  }
  const ref = state.mission.packageRef || state.runWorld?.packageRef || null;
  const viewIdentity = JSON.stringify([
    capabilityExplorerRun, state.mp?.mode || "solo", state.mp?.code || null,
    state.mission.id, ref?.packageId || null, ref?.questId || null,
    ref?.revision || null, state.mp?.viewSeatId || null,
  ]);
  capabilityExplorer.update({
    mission: state.mission,
    runWorld: state.runWorld,
    pinnedPredictionsBank: state.pinnedPredictionsBank,
    ambientBank: getWorldForesightBank(),
    scenarioPremise: liveScenarioPremise(),
    year: state.year,
    focusedTechId,
    focusedTechName: focusedTechId ? techById(focusedTechId)?.name || "" : "",
    selectedTechIds: state.selectedTechIds,
    catalogTrends: state.hostedTrends,
    catalogStatus: !state.hostedTrendsLoaded ? "loading" : state.hostedTrendsOk ? "ready" : "error",
    status: { catalog: !state.hostedTrendsLoaded ? "loading" : state.hostedTrendsOk ? "ready" : "error" },
    viewIdentity,
  });
}

function activePinnedBank() {
  return bankForRun(state);
}

function activeWorkshopPredictionsBank() {
  return (
    resolveExplorerBank({
      mission: state.mission,
      runWorld: state.runWorld,
      pinnedPredictionsBank: state.pinnedPredictionsBank,
      ambientBank: getWorldForesightBank(),
      scenarioPremise: liveScenarioPremise(),
    }).bank || null
  );
}

function liveScenarioPremise() {
  const companion = state.mission?.companion;
  if (!companion?.exploration) return null;
  const resolved = resolveScenarioPremise(companion, activePinnedBank(), state.year);
  return resolved.ok ? resolved.premise : null;
}

function criticPromptForAngle(angle) {
  const row = state.mission?.companion?.exploration?.challenges?.[angle];
  if (!row || typeof row !== "object") return null;
  const question = String(row.question || "").trim();
  const connection = String(row.connection || "").trim();
  if (!question && !connection) return null;
  return { question, connection };
}

function pressureConnectionForRole(role) {
  const row = state.mission?.companion?.exploration?.pressureLinks?.[role];
  return String(row?.connection || "").trim();
}

/**
 * Local timing. An assumed due grant stays provisional yellow when the
 * ordinary heuristic cannot tell coverage. Ordinary quests stay on detectClaimStretch.
 */
function missionLocalTiming(how, techs, year) {
  const provisional = provisionalScenarioTiming(liveScenarioPremise());
  if (provisional) return provisional;
  return detectClaimStretch(how, techs, year);
}

function foresightOptions(extra = {}) {
  return {
    ...extra,
    bank: activeWorkshopPredictionsBank(),
    trends: state.hostedTrends,
    questTrends: state.mission?.trends,
  };
}

function ensurePathwayWorkshop() {
  if (pathwayWorkshop) return pathwayWorkshop;
  pathwayWorkshop = createPathwayWorkshop({
    $: (sel) => $(sel),
    getBoard: () => state.pathwayBoard || createEmptyBoard(),
    onWorkshopToolContextChange: () => {
      if (workshopToolsActive()) state.coInventor?.noteVoiceContext?.();
    },
    setBoard: (b) => {
      state.pathwayBoard = b;
      if (!restoringMissionBoard) scheduleCloudRunState();
    },
    onWorkbenchChange: () => {
      if (!seedingMissionBoard && !restoringMissionBoard) scheduleCloudRunState();
    },
    getYear: () => state.year,
    getPressure: () => state.pressure,
    setPressure: (p) => {
      state.pressure = p;
      renderHud();
      if (GAME.decisionsApiOnly) renderDecisionsAssessmentOverview();
    },
    getWinMax: () => state.mission?.winMax || {},
    getPressureRise: () => state.mission?.pressureRise || {},
    getCollapseYear: () => state.mission?.collapseYear ?? null,
    getPlace: () => state.mission?.place || "",
    getMissionTitle: () => state.mission?.title || "",
    getMission: () => state.mission || null,
    sharePuzzle: () => shareCurrentPuzzle(),
    getFuturistToolbarState: () => ({
      visible: isFuturistPanelAllowed(),
      count: Array.isArray(state.considerations) ? state.considerations.length : 0,
    }),
    openConsiderations: () => openConsiderationsModal(),
    isTutorial: () => Boolean(state.tutorialRun),
    isWishFirstActive: () => isWishFirstActive(),
    canFocusDialogControl: (el) => tutorialCtl.canFocusDialogControl(el),
    getPredictionsBank: activeWorkshopPredictionsBank,
    getTrends: () => state.hostedTrends || [],
    openLearnTech: (techId) => {
      if (techId) openTechModal(String(techId));
    },
    openCoInventor: () => {
      revealVisionPanel(workshopLayoutFor(null));
      if (isCoInventorTabMode() || visionPaneAway()) setSideTab("coinventor");
      else setCoInventorCollapsed(false);
      ensureCoInventor();
      $("#co-inventor-root")?.querySelector?.("textarea, input")?.focus?.();
    },
    enforceWorlds: () => GAME.enforceWorldDocking !== false,
    getRunWorld: () => state.runWorld,
    getRunId: () => state.cloudRunId || state.runWorld,
    getCacheScope: () => aiDeals.scope(),
    getDraftScope: aiDeals.draftScope,
    getDraftSession: aiDeals.draftSession,
    sharedDeal: aiDeals.send,
    sharedAssessment(itemRef, signal) {
      // Unpackaged, pinned calendars cannot be reconstructed from a seed ID.
      if (!state.mission?.packageRef && activePinnedBank()) return null;
      return aiDeals.send({ operation: "assess-feasibility", selection: { itemRef }, signal });
    },
    sharedArt,
    getRequestIdentity: () => !roomBridge.isRoom() && hotseatBridge.isHotseat()
      ? hotseatBridge.getRequestIdentity() : null,
    /** "What could help here?" — suggested emTechs with plain reasons for a crisis */
    techsForCrisis: (where) => pickTechsForCrisis(state.mission, TECHS, where || {}, 3),
    focusTechFromBoard: (id) => focusTech(id),
    getRules: () => liveRules(),
    openRule: (ruleId) => openLobbyRule(ruleId),
    removeRule: (ruleId) => commitLobby({ remove: ruleId }),
    getGlobal: () => state.global || null,
    getGrounding: () => state.mission?.grounding || null,
    getSourceInquiryKey: () =>
      sourceInquiryKey(state.mission?.companion, activePinnedBank(), state.year, state.runWorld?.packageRef),
    getScenarioPremise: () => liveScenarioPremise(),
    getExplorationFocus: () => String(state.mission?.companion?.exploration?.focus || ""),
    getCriticPrompt: (angle) => criticPromptForAngle(angle),
    getPressureConnection: (role) => pressureConnectionForRole(role),
    setDerivedProse: (prose) => {
      state.inventionName = prose.inventionName || "";
      state.inventionHow = prose.inventionHow || "";
      state.inventionImpact = prose.inventionImpact || "";
      const nameEl = $("#invention-name");
      const howEl = $("#invention-how");
      const impactEl = $("#invention-impact");
      if (nameEl) nameEl.value = state.inventionName;
      if (howEl) howEl.value = state.inventionHow;
      if (impactEl) impactEl.value = state.inventionImpact;
      scheduleCloudRunState();
    },
    /** @deprecated prefer reconcileStackFromBoard — kept for callers that only assign */
    setSelectedTechIds: (ids) => {
      state.selectedTechIds = ids;
    },
    canPlaceInvention: (tile) => canPlaceInventionOnStack(tile),
    canPlaceInventions: (tiles) => canPlaceInventionsOnStack(tiles),
    isSignedIn: () => isClerkSignedIn(),
    onSignedIn: (fn) => onClerkSession(fn),
    listCollectorCards: () => listCollectorCards(),
    reconcileStackFromBoard: (ids, prevEcon) => reconcileStackFromBoard(ids, prevEcon),
    flashUnaffordableTech: (id, error) => flashUnaffordableTech(id, error),
    coInvent: (mode, content, extra) => {
      if (state.tutorialRun) {
        const hasDronesPathway = Object.values(state.pathwayBoard?.pathways || {}).some((pw) =>
          (pw?.ingredients || []).some((ing) => ing?.techId === "drones")
        );
        const canned = tutorialCoInventResult(mode, { ...extra, hasDronesPathway });
        if (canned !== undefined) return canned;
      }
      return apiCoInvent(mode, content, extra);
    },
    fetchIdeaImage: (opts) => {
      // Challenger art stays local during the tutorial. Minted tiles still get a picture.
      if (state.tutorialRun && opts?.kind !== "mint" && opts?.kind !== "plain") {
        return Promise.resolve(null);
      }
      return fetchIdeaImage({
        id: opts.ideaId,
        ideaId: opts.ideaId,
        artId: opts.artId,
        techId: opts.techId,
        secondaryTechId: opts.secondaryTechId || null,
        imagePrompt: opts.imagePrompt,
        title: opts.ideaId,
        place: opts.place,
        year: opts.year,
        kind: opts.kind,
      });
    },
    setAiBusy: (on, opts = {}) => {
      state.aiBusy = Boolean(on);
      if (!on) state.challengerSummonPending = false;
      else if (opts.summon) state.challengerSummonPending = true;
      syncInventActionButtons();
      applyEndTurnChrome?.();
    },
    playChallengerReel: (opts) => playChallengerReel(opts),
    spendIdeaAp: () => ({ ok: true }),
    spendChallengeAp: () => {
      if (!apEnabled()) return { ok: true };
      const pay = spendContributionAp("judge-challenge");
      if (pay?.ok && !pay.roomPaid && state.pendingAi) {
        dispatchSim("resolve_ai");
        renderHud();
      }
      return pay;
    },
    spendFirstSummonAp: () => ({ ok: true }),
    refundFirstSummonAp: () => {},
    apEnabled: () => apEnabled(),
    budgetWillEnabled: () => budgetWillEnabled(),
    isMultiplayer: () => Boolean(mpBridge() || state.mp),
    getMovesLeft: () => (apEnabled() ? getSpendableAp() : null),
    advanceYear: (years) => advanceBoardYear(years),
    spendRdMint: () => spendRdMint(),
    syncRdCount: (count) => syncRdCountFromBoard(count),
    spendArgumentAp: () => {
      if (!apEnabled()) return { ok: true, amount: 0 };
      const pay = spendContributionAp("fact-check-argument");
      // Settle now so the 1 Move sticks and the turn is not left in ai_pending.
      if (pay?.ok && !pay.roomPaid && state.pendingAi) {
        dispatchSim("resolve_ai");
        renderHud();
        mpSyncFromSolo();
      }
      return pay;
    },
    refundArgumentAp: (pay) => {
      if (!apEnabled()) return;
      const amount = Math.max(0, Math.floor(Number(pay?.amount) || 0));
      if (!pay?.ok || amount <= 0) return;
      if (pay.roomPaid && roomBridge.isRoom()) {
        try {
          roomBridge.send({ type: "refund_ap", payload: { amount } });
          state.ap = Math.min(state.apMax || 3, (state.ap || 0) + amount);
          state.apSpentThisTurn = Math.max(0, (state.apSpentThisTurn || 0) - amount);
          renderHud();
        } catch {
          /* ignore */
        }
        return;
      }
      dispatchSim("refund_ap", { amount });
      renderHud();
      mpSyncFromSolo();
    },
    flashToast: (msg, opts) => flashToast(msg, opts),
    canEditBoard: () => mpPathwayEditsAllowed(),
    canSummonChallengers: () => {
      const b = mpBridge();
      if (!b) return true;
      return Boolean(b.canFaceChallenge?.());
    },
    canAnswerConcern: () => {
      const b = mpBridge();
      if (!b) return true;
      return Boolean(b.canFaceChallenge?.());
    },
    grantPathwayEase: (opts) => grantPathwayEase(opts),
    grantRoadblockWill: (opts) => grantRoadblockWill(opts),
    commitBoard: (b) => {
      scheduleCloudRunState();
      try {
        if (roomBridge.isRoom() && roomBridge.isMyTurn?.()) {
          if (!mpPathwayEditsAllowed()) return;
          roomBridge.send({
            type: "board_commit",
            payload: {
              pathwayBoard: boardForWire(b),
              targetSeatId: roomBridge.getViewId?.() || roomBridge.myId?.(),
            },
          });
          const hasInvent = Object.values(b?.tiles || {}).some(
            (t) => t && t.kind === "invention"
          );
          if (hasInvent && (state.apSpentThisTurn || 0) < 1) {
            state.apSpentThisTurn = 1;
            updateEndTurnButton();
          }
        } else if (hotseatBridge.isHotseat()) {
          if (!mpPathwayEditsAllowed()) return;
          // Hotseat syncs via hydrate push on next action; keep invent pathwayBoard live
          const sess = hotseatBridge.getSession?.();
          const view = sess?.invents?.[hotseatBridge.getViewId?.()];
          if (view) {
            view.pathwayBoard = b;
            view.concernsSummoned = Boolean(b?.concernsSummoned);
            try {
              const placedIds = techIdsFromBoard(b);
              const prevById = new Map(
                (view.stack || []).map((x) => [x.techId, x])
              );
              view.stack = placedIds.map(
                (techId) =>
                  prevById.get(techId) || {
                    techId,
                    addedBy: hotseatBridge.getActiveId?.() || "local",
                  }
              );
            } catch {
              /* ignore */
            }
          }
        }
      } catch (e) {
        console.warn("[board_commit]", e);
      }
    },
    /** Create panel finished (ideas / mint / summon): coach-marks may open now. */
    onCreateIdle: () => refreshCoachMarks(),
    /** Scaffold blanks or free text changed: the next-step card may advance to Mint. */
    onHowInput: () => refreshCoachMarks(),
    onBoardPainted: () => {
      syncWorkshopStage();
      renderSelectedChips();
      renderFeasibility();
      updateChallengeButton();
      renderHud();
      if (GAME.decisionsApiOnly) renderDecisionsAssessmentOverview();
      updateLearnButton?.();
      if (!seedingMissionBoard) updateVision({ debounceMs: 800 });
      refreshCoachMarks();
      state.coInventor?.noteVoiceContext?.();
      state.coInventor?.placeVoiceDock?.();
    },
    openLearnWhileIdeas: (techId) => openLearnWhileIdeas(techId),
    finishLearnWhileIdeas: (opts) => finishLearnWhileIdeas(opts),
  });
  hotseatBridge.onRequestIdentityChange(() => pathwayWorkshop?.cancelSummon());
  return pathwayWorkshop;
}

/** Friends/hotseat invents created before workshop seed — plant crisis meters if missing. */
function ensurePathwayBoardSeededFromMission() {
  const tiles = Object.values(state.pathwayBoard?.tiles || {});
  if (tiles.some((t) => t.kind === "crisis") || !state.mission) return;
  try {
    ensurePathwayWorkshop().seedFromMission(state.mission);
  } catch (e) {
    console.warn("[pathway board seed]", e);
  }
}

/** @type {Map<string, object[]>} */
const ideaSparkCache = new Map();
/** @type {Map<string, Promise<object[]>>} */
const ideaSparkInflight = new Map();
/** @type {Map<string, string[]>} picked idea ids per cache key */
const ideaSparkPicked = new Map();
/** True while a spark Ask/Refresh fetch is in flight (not image loads). */
let ideaSparksBusy = false;
let ideaSparkJobSeq = 0;
/** @type {Map<string, number>} cache key → current fetch job id */
const ideaSparkJobCurrent = new Map();

/**
 * Capture invent fields the local player is actively editing so hydrates/re-renders
 * cannot wipe in-progress typing with a slightly older server/session snapshot.
 * @returns {{ inventionName?: string, inventionHow?: string, inventionImpact?: string }}
 */
function captureFocusedInventDrafts() {
  /** @type {{ inventionName?: string, inventionHow?: string, inventionImpact?: string }} */
  const drafts = { viewSeatId: state.mp?.viewSeatId || null };
  const name = $("#invention-name");
  const how = $("#invention-how");
  const impact = $("#invention-impact");
  if (name && document.activeElement === name) drafts.inventionName = name.value;
  if (how && document.activeElement === how) drafts.inventionHow = how.value;
  if (impact && document.activeElement === impact) drafts.inventionImpact = impact.value;
  return drafts;
}

/**
 * True when local draft looks like an in-progress edit of the hydrated value
 * (prefix extension or deletion), not an unrelated invent after a seat switch.
 */
function isLikelyTypingContinuation(hydrated, draft) {
  const s = String(hydrated ?? "");
  const d = String(draft ?? "");
  if (d === s) return true;
  if (!s) return d.length > 0; // typing into empty field
  if (!d) return true; // user cleared the field
  return d.startsWith(s) || s.startsWith(d);
}

/**
 * Reapply focused drafts over hydrated state only when they look like the same edit
 * (avoids pasting invent A into invent B after a seat-tab switch while still focused).
 * @param {{ inventionName?: string, inventionHow?: string, inventionImpact?: string }} drafts
 */
function reapplyFocusedInventDrafts(drafts) {
  if (!drafts || drafts.viewSeatId !== (state.mp?.viewSeatId || null)) return;
  if (
    drafts.inventionName !== undefined &&
    isLikelyTypingContinuation(state.inventionName, drafts.inventionName)
  ) {
    state.inventionName = drafts.inventionName;
  }
  if (
    drafts.inventionHow !== undefined &&
    isLikelyTypingContinuation(state.inventionHow, drafts.inventionHow)
  ) {
    state.inventionHow = drafts.inventionHow;
  }
  if (
    drafts.inventionImpact !== undefined &&
    isLikelyTypingContinuation(state.inventionImpact, drafts.inventionImpact)
  ) {
    state.inventionImpact = drafts.inventionImpact;
  }
}

/**
 * Soft-persist invent prose while typing: buffer to room server / hotseat session.
 * Does not run AI contribution checks or spend write_commit AP — those wait for blur.
 * Contributions to *someone else's* invent stay local until blur + additive AI check.
 */
function softPersistInventDrafts() {
  if (writeCommitInFlight || isMpContributionLocked()) return;
  if (isViewedInventStoryLocked()) return;

  const bridge = mpBridge();
  // Helping another seat: keep draft local until commitWriteIfNeeded (blur) judges it
  if (bridge?.viewingOther?.()) return;

  if (roomBridge.isRoom()) {
    if (!roomBridge.canContributeStory?.()) return;
    const targetSeatId = roomBridge.getViewId();
    const prev = state.lastWriteSnapshot || { name: "", how: "", impact: "" };
    const pairs = [
      ["inventionName", prev.name, state.inventionName || ""],
      ["inventionHow", prev.how, state.inventionHow || ""],
      ["inventionImpact", prev.impact, state.inventionImpact || ""],
    ];
    for (const [field, before, after] of pairs) {
      if (before === after) continue;
      try {
        roomBridge.send({
          type: "buffer_write",
          payload: { field, value: after, targetSeatId },
        });
      } catch {
        /* offline / not joined */
      }
    }
    return;
  }

  if (hotseatBridge.isHotseat()) {
    // Push local prose into session invent without write_commit AP metering
    mpSyncFromSolo();
  }
}

const MP_LOCK_CONTROL_IDS = [
  "#btn-mp-workshop-end-turn",

  "#btn-end-turn",
  "#btn-challenge-end-turn",
  "#btn-wait",
  "#btn-to-challenge",
  "#btn-fill-other",
  "#btn-lobby",
  "#btn-open-coinventor",
  "#btn-abandon",
];

function isMpContributionLocked() {
  return Boolean(mpContributionLock);
}

/**
 * True while invent AI (Fill other side / co-inventor) or contribution eval is in flight.
 * Challenge pose/judge locks use isChallengeCombatBlocking instead.
 */
function isInventActionBusy() {
  return (
    Boolean(state.aiBusy) ||
    writeCommitInFlight ||
    isMpContributionLocked()
  );
}

/**
 * True while the active player waits on Challenge AI (pose speech or defense judge).
 * Spectators are handled via isChallengeWatchOnly.
 */
function isChallengeCombatBlocking() {
  if (typeof isChallengeWatchOnly === "function" && isChallengeWatchOnly()) return false;
  return (
    Boolean(state.challengePosePending) ||
    Boolean(state.challengeRevealPending) ||
    Boolean(challengeCombatBusy)
  );
}

/**
 * Active room player is mid Face-Challenge local work (draw reel or AI pose/judge).
 * Patches must not full-hydrate invent or they wipe local challenge state → desync.
 */
function isRoomSelfChallengeBusy() {
  return (
    roomBridge.isRoom() &&
    roomBridge.isMyTurn() &&
    !state.challengeSpectator &&
    (state.challengePosePending ||
      state.challengeRevealPending ||
      challengeCombatBusy)
  );
}

function inventActionBusyReason() {
  if (isMpContributionLocked()) return mpContributionLockReason;
  if (writeCommitInFlight) return "Still saving invent… wait a moment.";
  if (isChallengeCombatBlocking()) {
    return challengeCombatBusy
      ? "AI is evaluating your defense — wait for the result."
      : "Challenger is still speaking — wait for the attack.";
  }
  if (state.challengerSummonPending) {
    return "Challengers are still reading your pathway — wait.";
  }
  if (state.aiBusy) {
    return "AI is still working — wait until it finishes.";
  }
  return "Wait — an invent action is still running.";
}

/**
 * @param {boolean} locked
 * @param {string} [reason]
 */
function setMpContributionLock(locked, reason) {
  mpContributionLock = Boolean(locked);
  if (reason) mpContributionLockReason = reason;
  applyMpContributionLockToDom();
}

function applyMpContributionLockToDom() {
  const locked = isMpContributionLocked();
  const reason = mpContributionLockReason;
  if (locked) {
    for (const sel of MP_LOCK_CONTROL_IDS) {
      const el = $(sel);
      if (!el) continue;
      el.dataset.mpLockTitle = el.title || "";
      el.disabled = true;
      el.title = reason;
    }
    $$("#mp-seat-tabs [data-seat], #mp-seat-tabs .mp-seat-tab").forEach((btn) => {
      btn.disabled = true;
      btn.title = reason;
    });
  } else {
    // Do NOT force-enable action buttons — re-apply real multiplayer/busy gates
    for (const sel of MP_LOCK_CONTROL_IDS) {
      const el = $(sel);
      if (!el) continue;
      if (el.dataset.mpLockTitle != null) {
        el.title = el.dataset.mpLockTitle;
        delete el.dataset.mpLockTitle;
      }
    }
    $$("#mp-seat-tabs [data-seat], #mp-seat-tabs .mp-seat-tab").forEach((btn) => {
      btn.disabled = false;
      btn.removeAttribute("title");
    });
  }
  // Freeze story fields + focus toggles while evaluating
  applyStoryFieldLocks();
  // Soft block tech cards (clicks still toast via onTechClick if any slip through)
  $$("#tech-list .tech-card button, #selected-techs button, #selected-techs .tech-chip").forEach(
    (el) => {
      if (locked) {
        el.dataset.mpContribDisabled = el.disabled ? "1" : "0";
        el.disabled = true;
        el.setAttribute("aria-disabled", "true");
        el.title = reason;
      } else if (el.dataset.mpContribDisabled != null) {
        el.disabled = el.dataset.mpContribDisabled === "1";
        el.removeAttribute("aria-disabled");
        delete el.dataset.mpContribDisabled;
        if (!el.disabled) el.removeAttribute("title");
      }
    }
  );
  document.body.classList.toggle("mp-contrib-evaluating", locked);
  const bar = $("#mp-workshop-bar");
  if (bar) bar.classList.toggle("is-contrib-locked", locked);
  const hint = $("#story-mode-hint");
  if (hint && locked) {
    hint.dataset.mpContribHint = hint.innerHTML;
    hint.innerHTML = `<strong>Evaluating edit…</strong> ${escapeHtml(reason)}`;
    hint.hidden = false;
  } else if (hint && hint.dataset.mpContribHint != null) {
    hint.innerHTML = hint.dataset.mpContribHint;
    delete hint.dataset.mpContribHint;
  }
  // Contribution lock: also freeze co-inventor compose. Unlock: re-apply real gates
  // (do not leave Lobby / Wait / End turn / Face challenge enabled for spectators).
  if (locked) {
    state.coInventor?.setInteractive?.(false, reason);
  } else {
    syncInventActionButtons();
  }
}

/**
 * Multiplayer: not the active seat — browse-only spectator on Invent.
 * @returns {boolean}
 */
function isMpInventSpectator() {
  const b = mpBridge();
  if (!b) return false;
  return Boolean(b.isMyTurn && !b.isMyTurn());
}

/**
 * Sync Invent action row + co-inventor for multiplayer turn gates and busy locks.
 * Call after any path that might re-enable Lobby / Wait / End turn / Face challenge / Co-inventor.
 */
function syncInventActionButtons() {
  syncPuzzleShareButton();
  const b = mpBridge();
  const spectator = isMpInventSpectator();
  const inventBusy = isInventActionBusy();
  const challengeBusy = isChallengeCombatBlocking();
  const busy = inventBusy || challengeBusy;
  const spectatorReason =
    "Not your turn — you can browse and use Learn, but only the active seat acts.";
  const busyReason = busy ? inventActionBusyReason() : "";

  // —— Lobby (Workshop economy only; Spark keeps it hidden) ——
  const lobbyBtn = $("#btn-lobby");
  if (lobbyBtn) {
    if (!budgetWillEnabled()) {
      lobbyBtn.hidden = true;
      lobbyBtn.setAttribute("hidden", "");
    } else {
      lobbyBtn.hidden = false;
      lobbyBtn.removeAttribute("hidden");
      const spendableAp = apEnabled() ? getSpendableAp() : 1;
      const can = !spectator && !busy && spendableAp >= 1;
      lobbyBtn.disabled = !can;
      if (spectator) lobbyBtn.title = spectatorReason;
      else if (busy) lobbyBtn.title = busyReason;
      else if (apEnabled() && spendableAp < 1)
        lobbyBtn.title = "No Moves left this turn — advance the year or end your turn";
      else lobbyBtn.title = "Write a local rule — uses 1 Move and 1 Goodwill.";
    }
  }

  // —— Look Ahead → Wait +2 years confirm ——
  const waitBtn = $("#btn-wait");
  if (waitBtn) {
    if (spectator) {
      waitBtn.disabled = true;
      waitBtn.title = spectatorReason;
    } else if (b) {
      const waitGate = canWaitOnCurrentInvent();
      waitBtn.disabled = !waitGate.ok || busy;
      waitBtn.title = busy
        ? busyReason
        : !waitGate.ok
          ? mpFriendlyError(waitGate.error)
          : "Look Ahead — preview trends, then jump your invent +2 years (does not end your turn)";
    } else if (busy) {
      waitBtn.disabled = true;
      waitBtn.title = busyReason;
    } else {
      waitBtn.disabled = false;
      waitBtn.title = "Look Ahead — see compounding trends, then jump +2 years (refills Moves; crises rise)";
    }
  }

  // —— End turn (shared invent + challenge chrome; hidden when AP off / Spark) ——
  updateEndTurnButton();
  syncEconomyChromeVisibility();

  // —— Face the challenge ——
  updateChallengeButton();

  // —— Abandon / Leave Quest / Leave room (topbar)
  // Contribution lock disables this via MP_LOCK_CONTROL_IDS; we must re-enable
  // here on unlock. syncInventActionButtons is the only unlock path that restores
  // Wait / End turn / Lobby — Abandon was missing and stayed disabled forever
  // after Fill other side / co-inventor / contribution eval in solo.
  const abandon = $("#btn-abandon");
  if (abandon) {
    // Leaving the quest/room is allowed while spectating (not your turn); only
    // block while invent AI / contribution lock / write-commit is in flight.
    abandon.disabled = inventBusy;
    if (inventBusy) {
      abandon.title = busyReason;
    } else if (isOnlineRoomMp() || document.body.classList.contains("mp-room")) {
      abandon.title = "Leave the room";
    } else if (hotseatBridge.isHotseat() || document.body.classList.contains("mp-hotseat")) {
      abandon.title = "Leave hotseat";
    } else {
      abandon.title = "Leave this Quest and pick another theme";
    }
  }

  // —— Co-inventor open button + side panel ——
  const openCo = $("#btn-open-coinventor");
  if (openCo) {
    openCo.disabled = spectator || busy;
    openCo.title = spectator
      ? spectatorReason
      : busy
        ? busyReason
        : "Open AI co-inventor";
  }
  // Side tab can still be opened to read history, but compose is locked
  if (state.coInventor) {
    state.coInventor.setInteractive?.(!spectator && !busy, spectator ? spectatorReason : busyReason);
  }
}

/**
 * Is this seat *your* invent (ownership), not "whose turn".
 * Room: your player id. Hotseat: the active seat while you hold the device.
 * @param {object} s
 * @param {object|null} b
 */
function mpSeatIsMine(s, b) {
  if (!s?.id || !b) return false;
  if (roomBridge.isRoom()) {
    const me = b.myId?.() || roomBridge.myId?.();
    return Boolean(me && s.id === me);
  }
  if (hotseatBridge.isHotseat()) {
    return s.id === b.getActiveId?.();
  }
  return false;
}

/**
 * Mode for the invent currently on screen (seat tab focus).
 * - editing: you can act on it now (your turn + rights, not pure spectator)
 * - viewing: look-only (not your turn, or locked help / Challenge watch)
 * - null: this seat is not the focused invent
 * @param {object} s — seat summary
 * @param {object|null} b — mp bridge
 * @returns {"editing"|"viewing"|null}
 */
function mpSeatFocusMode(s, b) {
  if (!s?.viewing) return null;
  if (!b?.isMyTurn?.()) return "viewing";
  if (state.challengeSpectator) return "viewing";

  // Looking at someone else's invent
  if (b.viewingOther?.()) {
    if (
      b.canContributeStory?.() ||
      b.canEditStack?.() ||
      b.canRunDeploy?.()
    ) {
      return "editing";
    }
    return "viewing";
  }

  // Your invent, your turn — actively working (even if a step is locked)
  if (s.abandoned) return "viewing";
  return "editing";
}

/**
 * Seat tabs: invent picker + turn cue.
 * - Color = ownership (green = yours, neutral = someone else's)
 * - Red = player left / disconnected
 * - Tag on focused tab = editing | viewing (open invent on screen)
 * - is-turn (green pulse light before name) = whose turn — same cue as upper-left badge
 * @param {object[]} seats
 * @param {object|null} [bridge]
 */
function renderMpSeatTabsHtml(seats, bridge) {
  const b = bridge || mpBridge();
  return (seats || [])
    .map((s) => {
      const focus = mpSeatFocusMode(s, b);
      const mine = mpSeatIsMine(s, b);
      // Room presence: false when they disconnected / left
      const left = s.connected === false;
      const theirTurn = Boolean(s.active);
      const cls = [
        "mp-seat-tab",
        left ? "is-left" : mine ? "is-mine" : "is-other",
        s.viewing ? "is-focused" : "",
        theirTurn ? "is-turn" : "",
        focus === "editing" ? "is-editing" : "",
        focus === "viewing" ? "is-look-only" : "",
        s.abandoned ? "is-abandoned" : "",
        s.phase === "challenge" ? "is-challenge" : "",
        s.phase === "challenge_locked" ? "is-challenge-locked" : "",
        s.phase === "deploy" ? "is-deploy" : "",
        s.phase === "scaled" ? "is-scaled" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const n = Number(s.stackCount) || 0;
      const stackLabel = `${n} emTech${n === 1 ? "" : "s"} in stack`;
      const phaseTag =
        s.phase === "challenge"
          ? '<span class="tag">challenge</span>'
          : s.phase === "challenge_locked"
            ? '<span class="tag">locked</span>'
            : s.phase === "deploy"
              ? '<span class="tag">deploy</span>'
              : s.phase === "scaled"
                ? '<span class="tag">scaled</span>'
                : "";
      // Only the invent on screen gets editing/viewing — turn is green light on name, not a tag
      const focusTag =
        focus === "editing"
          ? '<span class="tag tag-editing">editing</span>'
          : focus === "viewing"
            ? '<span class="tag tag-viewing">viewing</span>'
            : "";
      const leftTag = left ? '<span class="tag tag-left">left</span>' : "";
      const titleParts = left
        ? [`${s.displayName} left the room`, "— invent still on the table"]
        : [
            mine ? "Your invent" : `${s.displayName}'s invent`,
            focus === "editing"
              ? "— editing"
              : focus === "viewing"
                ? "— viewing only"
                : "— click to open",
          ];
      if (theirTurn && !left) {
        titleParts.push(mine ? "— your turn" : "— their turn");
      }
      return `<button type="button" class="${cls}" data-seat="${escapeHtml(s.id)}" title="${escapeHtml(titleParts.join(" "))}">
          <span class="mp-seat-tab-name"><span class="mp-seat-tab-player">${escapeHtml(s.displayName)}</span></span>
          ${leftTag}
          ${focusTag}
          ${phaseTag}
          <span class="muted sm">${stackLabel}</span>
        </button>`;
    })
    .join("");
}

/**
 * Leave Quest/Deploy chrome and open the Invent workshop for the *current* view seat.
 * Seat tabs used to only hydrate vision while staying stuck on challenge-step.
 */
function openWorkshopForViewedInvent(bridge) {
  const b = bridge || mpBridge();
  state.challengeSpectator = false;
  state.challengePosePending = false;
  challengeCombatBusy = false;
  document.body.classList.remove("challenge-spectator", "challenge-pose-pending");
  setChallengePoseBusy(false, { judging: false });
  hideAllModePanels();
  lockChallengeCombatChrome({ reason: "On Invent — combat is on the Challenge screen only." });
  // Clear spectator / combat banners that would bleed onto invent
  state.challengeFeedback = "";
  const fb = $("#challenge-feedback");
  if (fb) {
    fb.hidden = true;
    fb.innerHTML = "";
    fb.className = "challenge-feedback";
  }

  state.screen = "workshop";
  $$(".screen").forEach((el) =>
    el.classList.toggle("active", el.id === "screen-workshop")
  );

  try {
    b?.hydrateSoloState?.(state, { global: state.global });
  } catch {
    /* ignore */
  }
  lastHydratedViewSeatId = b?.getViewId?.() || null;
  syncWriteSnapshotFromState();
  lastRoomVisionKey = "";
  roomVisionPendingKey = "";

  renderWorkshop();
  renderMpChrome();
  applyEndTurnChrome();
  updateChallengeButton();
  applyStoryFieldLocks();
  flushStoryEdits();
  if (roomBridge.isRoom()) {
    scheduleRoomVisionRefresh({ immediate: true });
  } else {
    try {
      updateVision({ debounceMs: 200, immediate: true });
    } catch {
      /* ignore */
    }
  }
}

function bindMpSeatTabClicks(list, b) {
  if (!list) return;
  list.querySelectorAll("[data-seat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isMpContributionLocked()) {
        flashToast(mpContributionLockReason);
        return;
      }
      // In-flight invent AI (co-inventor / contribution eval) still blocks seat switch.
      // Mid own Challenge no longer blocks — players may free-look other invents
      // (spectator Challenge / Deploy) and return; combat state lives on the invent.
      const seatId = btn.dataset.seat;
      const me = b.myId?.() || null;
      prepareStorySeatSwitch(b, seatId);
      // Flush own invent; abandon unvalidated contribution drafts on seat switch.
      // Suppress blur→commit so we don't double-fire AI while changing view.
      if (writeCommitTimer) {
        clearTimeout(writeCommitTimer);
        writeCommitTimer = null;
      }
      if (!b.viewingOther?.()) {
        softPersistInventDrafts();
        void commitWriteIfNeeded();
      }
      suppressInventBlurCommit = true;
      try {
        const active = document.activeElement;
        if (
          active &&
          (active.id === "invention-name" ||
            active.id === "invention-how" ||
            active.id === "invention-impact")
        ) {
          active.blur();
        }
      } finally {
        suppressInventBlurCommit = false;
      }
      mpSyncFromSolo();
      b.setViewSeat?.(seatId);
      const f = b.invent?.(seatId);
      // Fine invent lifecycle (challenge vs challenge_locked) — not coarse UI collapse
      const finePhase =
        b.inventPhaseOf?.(seatId) || deriveInventPhase(f) || "invent";
      const name =
        b.seatSummaries?.()?.find((s) => s.id === seatId)?.displayName || "Player";

      // —— Route by *viewed* invent fine phase (must change screens, not only vision) ——

      // Live Challenge fight on someone else: watch only
      if (finePhase === "challenge" && b.viewingOther?.()) {
        if (roomBridge.isRoom()) {
          // Leaving own fight is OK — invent keeps scrutinyPublic; rehydrate on return
          challengeCombatBusy = false;
          enterChallengeAsSpectator(f || {}, name);
          flashToast(`Watching ${name} on Challenge`);
          renderMpChrome();
          return;
        }
      }

      // Own mid-challenge (live scrutiny only — not fail-locked)
      if (finePhase === "challenge" && !b.viewingOther?.()) {
        try {
          b.hydrateSoloState?.(state, { global: state.global });
        } catch {
          /* ignore */
        }
        state.challengeSpectator = false;
        document.body.classList.remove("challenge-spectator");
        // Drop watch-only lock; only keep busy if a real combat action is in flight
        setChallengePoseBusy(Boolean(challengeCombatBusy), {
          judging: Boolean(challengeCombatBusy),
        });
        const prevScreen = state.screen;
        state.screen = "challenge-step";
        $$(".screen").forEach((el) =>
          el.classList.toggle("active", el.id === "screen-challenge-step")
        );
        hangupVoiceOnScreenChange(prevScreen, "challenge-step");
        renderChallengeStep();
        // Re-apply interactive combat chrome after any spectator locks
        applyEndTurnChrome();
        renderMpChrome();
        flashToast("Your Challenge");
        scheduleRoomVisionRefresh({ immediate: true, context: "challenge" });
        return;
      }

      // challenge_locked: workshop with frozen invent (Face again / Reopen) — not combat
      if (finePhase === "challenge_locked") {
        openWorkshopForViewedInvent(b);
        flashToast(
          b.viewingOther?.()
            ? `${name}'s invent is locked after Challenge — only they can Face again or Reopen.`
            : "Challenge failed — invent locked. Face the challenge again, or Reopen invent to rework."
        );
        return;
      }

      // Deploy-ready invent: active seat may Pilot/Scale (own or helper); others watch
      if (finePhase === "deploy_ready" || finePhase === "scale_ready") {
        try {
          b.hydrateSoloState?.(state, { global: state.global });
        } catch {
          /* ignore */
        }
        lastHydratedViewSeatId = b.getViewId?.() || null;
        syncWriteSnapshotFromState();
        lastRoomVisionKey = "";
        roomVisionPendingKey = "";

        const canField = Boolean(b.isMyTurn?.() && b.canRunDeploy?.());
        if (canField) {
          if (state.challengeSpectator) {
            state.challengeSpectator = false;
            document.body.classList.remove("challenge-spectator", "challenge-pose-pending");
            state.challengePosePending = false;
            setChallengePoseBusy(false);
          }
          enterDeployBayInteractive(f || null, {
            helper: Boolean(b.viewingOther?.()),
            ownerName: b.viewingOther?.() ? name : "your invent",
          });
          flashToast(
            b.viewingOther?.()
              ? `Invent locked after Challenge — you may Pilot/Scale ${name}'s idea (you pay).`
              : "Deploy bay — Pilot → Scale. Invent locked after Challenge."
          );
          scheduleRoomVisionRefresh({ immediate: true, context: "challenge" });
          return;
        }
        // Not your turn (or cannot field) → read-only follow of their deploy
        if (b.viewingOther?.()) {
          if (roomBridge.isRoom()) {
            enterDeployAsSpectator(f || {}, name, {});
            flashToast(`Watching ${name}'s deploy bay`);
            renderMpChrome();
            return;
          }
        }
        // Own deploy but not my turn: still show bay (read-only buttons)
        enterDeployBayInteractive(f || null, {
          helper: false,
          ownerName: "your invent",
        });
        flashToast("Your deploy bay (wait for your turn to Pilot/Scale)");
        return;
      }

      // Invent / scaled / locked → always open the Invent workshop for that seat
      // (was the bug: hydrate ran while stuck on Challenge/Deploy screen)
      openWorkshopForViewedInvent(b);
      if (!b.viewingOther?.()) {
        flashToast(phase === "scaled" ? "Your scaled invent" : "Your invention");
      } else if (phase === "invent") {
        flashToast(
          "Viewing their invent — additive story & tech (you pay). Everyday life is theirs."
        );
      } else {
        flashToast("This invent is locked (scaled or abandoned)");
      }
    });
  });
}

function isDeployScreen() {
  return state.screen === "deploy";
}

function isChallengeOrDeployScreen() {
  return state.screen === "challenge-step" || state.screen === "deploy";
}

/**
 * Online room code for chrome (Invent / Challenge / Deploy bars).
 * Prefer hydrated state, then live snapshot, then session.
 */
function mpRoomCode() {
  const c = roomBridge.client?.();
  return String(
    state.mp?.code || c?.snapshot?.code || c?.session?.code || ""
  ).trim();
}

/**
 * Online room play chrome (broader than roomBridge.isRoom() so snap flaps
 * do not drop the Room code chip / body.mp-room mid-race).
 */
function isRoomPlayChrome() {
  if (hotseatBridge.isHotseat() && !roomBridge.isRoom() && state.mp?.mode !== "room") {
    return false;
  }
  if (roomBridge.isRoom() || state.mp?.mode === "room") return true;
  const c = roomBridge.client?.();
  if (!c?.session) return false;
  const phase = c.snapshot?.phase;
  return (
    phase === "playing" ||
    phase === "outcome" ||
    Boolean(c.snapshot?.mp?.place || c.snapshot?.place)
  );
}

/**
 * Whether multiplayer chrome should show a hotseat mode chip (not online room).
 */
function isHotseatPlayChrome() {
  if (isRoomPlayChrome()) return false;
  return Boolean(
    hotseatBridge.isHotseat() ||
      state.mp?.mode === "hotseat" ||
      document.body.classList.contains("mp-hotseat")
  );
}

/**
 * Paint static [data-mp-room-code] chips on workshop / challenge / deploy bars.
 * Online room → "Room {code}"; hotseat → "HOTSEAT"; solo → hide.
 * Always rewrite full chip HTML so mode switches cannot leave stale "Room …" text.
 */
function updateMpRoomCodeChips() {
  const chips = document.querySelectorAll("[data-mp-room-code]");
  if (!chips.length) return;
  const roomShow = isRoomPlayChrome();
  const hotseatShow = !roomShow && isHotseatPlayChrome();
  const code = mpRoomCode();
  const roomLabel = code || "————";
  for (const chip of chips) {
    if (!roomShow && !hotseatShow) {
      chip.hidden = true;
      chip.setAttribute("hidden", "");
      continue;
    }
    chip.hidden = false;
    chip.removeAttribute("hidden");
    if (hotseatShow) {
      chip.title = "Hotseat — one device";
      chip.innerHTML = `<strong>HOTSEAT</strong>`;
    } else {
      chip.title = code ? `Room code ${code}` : "Room code";
      chip.innerHTML = `Room <strong>${escapeHtml(roomLabel)}</strong>`;
    }
  }
}

function renderMpChrome() {
  const bar = $("#mp-workshop-bar");
  const chBar = $("#mp-challenge-bar");
  const depBar = $("#mp-deploy-bar");
  const b = mpBridge();
  const on = Boolean(b);
  if (bar) bar.hidden = !on || isChallengeOrDeployScreen();
  if (chBar) chBar.hidden = !on || state.screen !== "challenge-step";
  if (depBar) depBar.hidden = !on || state.screen !== "deploy";
  document.body.classList.toggle("mp-hotseat", on && hotseatBridge.isHotseat() && !roomBridge.isRoom());
  // Do not require mpBridge()/isRoom() alone — keep class across brief snap flaps
  document.body.classList.toggle("mp-room", isRoomPlayChrome());
  // Room code chips on all three bars — update even when bridge is briefly off
  updateMpRoomCodeChips();
  if (!on) {
    setMpActivePlayerBadges(false);
    setMpContributionLock(false);
    return;
  }
  applyEndTurnChrome();

  const active = b.activeSeat?.() || null;
  const seats = b.seatSummaries?.() || [];
  // Upper left: whose turn only (no editing/viewing clutter)
  setMpActivePlayerBadges(true, active?.displayName || "—");

  const seatHtml = renderMpSeatTabsHtml(seats, b);
  const list = $("#mp-seat-tabs");
  if (list) {
    list.innerHTML = seatHtml;
    bindMpSeatTabClicks(list, b);
  }
  const listCh = $("#mp-seat-tabs-ch");
  if (listCh) {
    listCh.innerHTML = seatHtml;
    bindMpSeatTabClicks(listCh, b);
  }
  const listDep = $("#mp-seat-tabs-dep");
  if (listDep) {
    listDep.innerHTML = seatHtml;
    bindMpSeatTabClicks(listDep, b);
  }

  // No status blurb under seat tabs — editing/viewing tags + colors are enough
  for (const sel of ["#mp-view-hint", "#mp-challenge-view-hint", "#mp-deploy-view-hint"]) {
    const hint = $(sel);
    if (!hint) continue;
    hint.textContent = "";
    hint.hidden = true;
    hint.setAttribute("hidden", "");
  }

  // Story: invent phase only (Challenge start freezes prose for everyone)
  applyStoryFieldLocks();
  // Challenge / Deploy bay gates
  const chBtn = $("#btn-to-challenge");
  if (chBtn) {
    if (!b.canFaceChallenge?.() || isInventActionBusy()) {
      if (!state.deployUnlocked) {
        chBtn.disabled = true;
        chBtn.title = isInventActionBusy()
          ? inventActionBusyReason()
          : b.viewingOther?.()
            ? "Only the owner can face Challenge on this invent"
            : "Cannot challenge this invent right now";
      }
    }
  }
  const isHotseatMp = hotseatBridge.isHotseat() && !isOnlineRoomMp();
  const isRoomMp = isOnlineRoomMp();

  applyEndTurnChrome();
  // Enable/disable both invent + Challenge End turn (do not clobber spectator locks)
  updateEndTurnButton();
  if (isChallengeWatchOnly()) applyChallengeWatchOnlyLock();
  const abandon = $("#btn-abandon");
  if (abandon) {
    abandon.textContent = isRoomMp
      ? "Leave room"
      : isHotseatMp
        ? "Leave hotseat"
        : "Leave Quest";
  }

  applyMpContributionLockToDom();
}

/**
 * Friends wrap already rose place.pressure. Rise the viewed workshop pressureBase
 * if it is still behind, then re-apply pathway deltas.
 */
function applyWrapYearPressureToBoard() {
  if (!isPathwayInventUi()) return;
  try {
    const rise = state.mission?.pressureRise || {};
    const base = state.pathwayBoard?.pressureBase;
    const placeP = state.pressure;
    if (base && placeP) {
      const behind = Object.keys(rise).some(
        (k) => (Number(rise[k]) || 0) > 0 && (base[k] ?? 0) < (placeP[k] ?? 0)
      );
      if (!behind) {
        ensurePathwayWorkshop().refreshAfterYearChange?.();
        return;
      }
    }
    ensurePathwayWorkshop().afterYearPressureRise?.(rise, 1);
    ensurePathwayWorkshop().refreshAfterYearChange?.();
  } catch (e) {
    console.warn("[workshop wrap pressure]", e);
  }
}

function mpPassDevice() {
  // Online rooms never use hotseat passDevice
  if (!hotseatBridge.isHotseat()) {
    if (roomBridge.isRoom() || state.mp?.mode === "room") {
      endTurn();
    }
    return;
  }
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return;
  }
  mpSyncFromSolo();
  const r = hotseatBridge.passDevice();
  if (!r.ok) {
    flashToast(mpFriendlyError(r.error) || "Cannot end turn");
    return;
  }
  appendCaptainLog({
    kind: "action",
    title: "Ended turn",
    detail: "Passed the turn to the next inventor.",
  });
  showScreen("workshop");
  state.mpLastActiveSeatId = null;
  state.mpTurnNoticePrimed = true;
  const nextId = hotseatBridge.getActiveId();
  state.mpLastActiveSeatId = null;

  const yearEv = (r.events || []).find((e) => e?.type === "year_tick");
  if (yearEv?.bulletin) {
    noteYearAdvance(yearEv.bulletin);
  }

  mpHydrateAndRender();
  if (yearEv) applyWrapYearPressureToBoard();
  const nextName = r.seat?.displayName || hotseatBridge.activeSeat()?.displayName || "next";
  if (nextId) {
    state.mpLastActiveSeatId = nextId;
    showTurnStartNotice({ name: nextName, isYou: true, mode: "hotseat" });
  }
}

function enterHotseatPlay(names, mission, global) {
  leaveRoomPlay({ silent: true });
  const r = hotseatBridge.startFromPick(names, mission, global?.id || mission.globalId);
  if (!r.ok) {
    flashToast(r.error || "Hotseat start failed");
    return false;
  }
  state.global = global || globalById(mission.globalId) || state.global;
  // Reset solo-ish fields then hydrate from bridge
  aiDeals.reset();
  state.considerations = [];
  state.domainFilter = "all";
  state.sideTab = "vision";
  state.outcome = null;
  state.superheroStory = createEmptySuperheroStory();
  state.runReport = null;
  state.scrutiny = null;
  state.coInventor?.reset?.(false);
  resetStoryEdits();
  if (state.vision) state.vision.newSession();
  state.tutorSessionActive = false;
  resetPendingSpend();
  // Drop leftover solo/prior-quest tiles so preferIncoming cannot keep them.
  state.pathwayBoard = createEmptyBoard();
  hotseatBridge.hydrateSoloState(state, {
    global: state.global,
    forcePathwayBoard: true,
  });
  ensurePathwayBoardSeededFromMission();
  // Ensure feature flags match solo workshop
  state.mpLastActiveSeatId = null;
  state.mpTurnNoticePrimed = false;
  showScreen("workshop");
  mpHydrateAndRender();
  return true;
}

/**
 * Detect Quest end from snapshot + patch events.
 * Winning Scale by *any* player (owner or helper) ends the Quest for the whole table.
 * @param {import('./multiplayer/client.js').RoomClient} client
 * @param {object} [evt]
 * @returns {{ ended: boolean, kind?: "win"|"collapse"|"partial", forgeLeftByVote?: boolean, place?: object, events?: object[] }}
 */
function detectRoomQuestEnd(client, evt) {
  const place = client?.snapshot?.place || client?.snapshot?.mp?.place;
  const events = evt?.events || [];
  const raceCollapsed = place?.status === "collapsed";
  const raceAbandoned = place?.status === "abandoned_by_vote";
  // Only hard place status or explicit win events — never sticky phase alone
  // (phase:"outcome" leftovers caused false Quest-end and table desync).
  const raceWon =
    place?.status === "won" ||
    events.some(
      (e) =>
        e?.type === "quest_won" ||
        (e?.type === "scale_ok" && Boolean(e.solved || e.raceOver))
    );
  const forgeLeftByVote =
    raceAbandoned || events.some((e) => e?.type === "quest_abandoned_by_vote");
  if (!raceWon && !raceCollapsed && !forgeLeftByVote) {
    return { ended: false, place, events };
  }
  const kind = raceCollapsed
    ? "collapse"
    : forgeLeftByVote
      ? "partial"
      : "win";
  return { ended: true, kind, forgeLeftByVote, place, events };
}

/**
 * Open multiparty evaluation for the whole table.
 * Solver (who fielded the winning Scale) chooses next Quest — not invent owner alone.
 * @param {import('./multiplayer/client.js').RoomClient} client
 * @param {object} [evt]
 * @returns {boolean} true if outcome opened
 */
function openRoomQuestOutcomeIfEnded(client, evt) {
  const det = detectRoomQuestEnd(client, evt);
  if (!det.ended) return false;
  // Already on outcome for this Quest — don't re-enter / clobber UI
  if (
    state.screen === "outcome" &&
    state.outcome?.mpOutcome?.mode === "room" &&
    state.outcome?.kind === det.kind
  ) {
    return true;
  }
  const place = det.place;
  const events = det.events || [];
  const ranking = client.snapshot?.ranking || client.snapshot?.mp?.ranking;
  const winEv =
    events.find((e) => e?.type === "quest_won") ||
    events.find((e) => e?.type === "scale_ok" && (e.solved || e.raceOver));
  // Prefer server chooser → solver who Scaled (helper OK) → place.solverSeatId → rank #1
  const nextQuestChooserId =
    client.snapshot?.nextQuestChooserId ||
    winEv?.solverSeatId ||
    winEv?.seatId ||
    place?.solverSeatId ||
    (det.kind === "win" ? ranking?.rows?.[0]?.seatId : null) ||
    null;
  // Invent faces for share: prefer the invent that was Scaled (target), not only local seat
  const targetId = winEv?.targetSeatId || winEv?.seatId || null;
  const targetInv =
    (targetId &&
      (client.snapshot?.invents?.[targetId] ||
        client.snapshot?.mp?.invents?.[targetId])) ||
    null;
  const inventName =
    targetInv?.inventionName || state.inventionName || "";
  const inventionHow = String(
    targetInv?.inventionHow || state.inventionHow || ""
  ).trim();
  const inventionImpact = String(
    targetInv?.inventionImpact || state.inventionImpact || ""
  ).trim();
  const inventOwnerName =
    (client.snapshot?.players || []).find((p) => p.id === targetId)?.displayName ||
    "";
  try {
    roomBridge.hydrateSoloState(state, { global: state.global });
  } catch {
    /* ignore */
  }
  // Clear challenge/spectator chrome so outcome is not buried under deploy bay
  state.challengeSpectator = false;
  state.challengePosePending = false;
  state.challengeRevealPending = false;
  document.body.classList.remove(
    "challenge-spectator",
    "challenge-pose-pending",
    "challenge-combat-busy",
    "challenge-reveal-pending"
  );
  finishOutcome(det.kind, {
    multiparty: true,
    leftByVote: Boolean(det.forgeLeftByVote),
    drop: winEv?.drop,
    mpOutcome: {
      multiparty: true,
      mode: "room",
      kind: det.forgeLeftByVote ? "abandoned_by_vote" : det.kind,
      place: place?.mission?.place || place?.place,
      placeStatus:
        place?.status ||
        (det.kind === "win"
          ? "won"
          : det.kind === "collapse"
            ? "collapsed"
            : "abandoned_by_vote"),
      ranking,
      nextQuestChooserId,
      solverSeatId: winEv?.solverSeatId || winEv?.seatId || place?.solverSeatId || null,
      fieldedBySeatId: winEv?.seatId || null,
      inventSeatId: targetId,
      inventName,
      inventionHow,
      inventionImpact,
      inventOwnerName,
      seats: (client.snapshot?.players || []).map((p) => ({
        seatId: p.id,
        displayName: p.displayName,
      })),
    },
  });
  return true;
}

/**
 * Lightweight room patch handler — keep this cheap. Heavy work freezes Chrome.
 * @param {import('./multiplayer/client.js').RoomClient} client
 * @param {object} [evt]
 */
function handleRoomPlayEvent(client, evt) {
  const place = client.snapshot?.place || client.snapshot?.mp?.place;
  const eventsEarly = evt?.events || [];
  const yearEv = eventsEarly.find((e) => e?.type === "year_tick");
  if (yearEv?.bulletin) {
    noteYearAdvance(yearEv.bulletin);
  }
  // Winner started rematch → everyone leaves outcome together
  if (
    state.screen === "outcome" &&
    (client.snapshot?.phase === "playing" || place?.status === "playing") &&
    place?.status === "playing"
  ) {
    flashToast("Next Quest starting!");
    enterRoomPlay(client);
    return;
  }
  // Full hold / collapse / leave-vote → evaluation for the *whole table*
  // (helper Scale that solves counts — invent owner does not need to act)
  if (openRoomQuestOutcomeIfEnded(client, evt)) {
    return;
  }

  const selfChallengeBusy = isRoomSelfChallengeBusy();

  const events = evt?.events || [];

  const seatTurnChanged = events.some(
    (e) =>
      e?.type === "end_turn" ||
      e?.type === "seat_turn_start" ||
      e?.type === "wait" // Wait ends the seat-turn and advances the active player
  );
  // Arm before hydrate/paint so workshop cannot be dragged before “Let's go”
  if (seatTurnChanged && roomBridge.isMyTurn()) {
    setMpTurnGate(true);
  }

  // Owner finished Imagine → re-peek shared cache if we're viewing that invent
  const visionEv = events.find((e) => e?.type === "vision_sync");
  if (visionEv?.targetSeatId) {
    if (roomBridge.getViewId() === visionEv.targetSeatId) {
      state.mpVisionRev = visionEv.visionRev || state.mpVisionRev;
      lastRoomVisionKey = "";
      roomVisionPendingKey = "";
      if (state.vision) state.vision.lastFingerprint = "";
      scheduleRoomVisionRefresh({ immediate: true });
    }
  }

  // Preserve in-progress typing across server patches (buffer_write bounce, etc.)
  // Only reapply when still on the same viewed invent — never paste drafts across seats.
  // CRITICAL: during challenger-draw animation / pose AI, full hydrate wipes local
  // scrutiny + angle and desyncs the active player from the room.
  const viewBeforeHydrate = roomBridge.getViewId();
  const focusedDrafts = captureFocusedInventDrafts();
  if (!selfChallengeBusy) {
    prepareStoryHydration(roomBridge);
    roomBridge.hydrateSoloState(state, { global: state.global });
    if (roomBridge.getViewId() === viewBeforeHydrate) {
      reapplyFocusedInventDrafts(focusedDrafts);
    }
    flushStoryEdits();
  } else {
    // Mid-Challenge: still sync AP/Will from server so enter_challenge spend is visible
    // and sidestep isn't blocked by a stale "AP 1" chip while state.ap is already 0.
    syncRoomResourcesFromSnapshot();
  }
  if (yearEv) applyWrapYearPressureToBoard();
  const lobbyEv = events.find((e) => e?.type === "lobby");
  if (lobbyEv || evt?.type === "lobby") {
    try {
      ensurePathwayWorkshop().afterRulesChange?.();
    } catch (e) {
      console.warn("[workshop rules]", e);
    }
  }
  if (lobbyEv) {
    const me = roomBridge.myId?.();
    if (me && (evt?.actorId === me || lobbyEv.seatId === me)) {
      const payload =
        lobbyEv.op === "write"
          ? { write: { label: lobbyEv.rule?.label || "" } }
          : lobbyEv.op === "remove"
            ? { remove: lobbyEv.rule?.id || true }
            : lobbyEv.op === "suspend"
              ? { suspend: true }
              : lobbyEv.op === "restore"
                ? { restore: true }
                : {};
      flashToast(lobbyToast(payload, [lobbyEv]));
      if (lobbyEv.op === "write") clearLobbyComposeFields();
    }
  }

  // Follow only on meaningful events (not every presence/hello)
  const meaningful = events.some((e) =>
    [
      "enter_challenge",
      "challenge_view_sync",
      "challenge_pass",
      "challenge_fail",
      "pilot_ok",
      "pilot_fail",
      "scale_ok",
      "scale_fail",
      "reopen_invent",
      "wait",
      "end_turn",
      "seat_turn_start",
    ].includes(e?.type)
  );
  if (meaningful || evt?.type === "snapshot" || evt?.type === "hello") {
    roomFollowChallengePresence(evt);
  }

  // Seat-turn start only: park on *your* invent (or Deploy if already locked after Challenge).
  // Never re-snap every patch — that yanked helpers off others' deploy bays mid-Pilot.
  if (seatTurnChanged && roomBridge.isMyTurn() && !selfChallengeBusy) {
    if (state.challengeSpectator) {
      leaveChallengeSpectatorIfNeeded({
        force: true,
        stayOnChallenge: true,
        keepView: false,
        clearFeedback: true,
        forceWorkshop: false,
      });
    }
    openRoomTurnStartScreenForOwnInvent();
  }

  applyStoryFieldLocks();
  applyEndTurnChrome();

  // Detect view-seat change → reset write baseline so we don't bleed prose across invents
  const viewNow = roomBridge.getViewId();
  if (viewNow && viewNow !== lastHydratedViewSeatId) {
    lastHydratedViewSeatId = viewNow;
    syncWriteSnapshotFromState();
    lastRoomVisionKey = "";
    roomVisionPendingKey = "";
  }

  // Cheap path: chrome + turn notice. Full workshop only when not mid-follow.
  if (state.challengeSpectator) {
    renderMpChrome();
    renderChallengeHud();
    applyChallengeWatchOnlyLock();
    maybeNotifyMpTurnStart();
    // Follower's vision of the invent they're watching
    scheduleRoomVisionRefresh({ immediate: false, context: "challenge" });
    return;
  }
  if (selfChallengeBusy) {
    // Chrome only — seat bar / room chip must stay painted during pose/carousel.
    // Full invent hydrate stays skipped above so local challenge state is not wiped.
    renderMpChrome();
    renderChallengeHud();
    maybeNotifyMpTurnStart();
    return;
  }

  // Challenge combat screen: resource chips + crisis meters
  if (state.screen === "challenge-step") {
    renderMpChrome();
    syncPressureHudFromRoom();
    renderChallengeHud();
    applyEndTurnChrome();
    applyChallengeWatchOnlyLock();
    maybeNotifyMpTurnStart();
    return;
  }
  // Deploy screen: meters + bay only (no combat chrome)
  if (state.screen === "deploy") {
    renderMpChrome();
    syncPressureHudFromRoom();
    renderDeployHud();
    applyEndTurnChrome();
    if (state.deployUnlocked || state.challengePassed) renderDeployBay();
    applyDeployWatchOnlyLock();
    maybeNotifyMpTurnStart();
    return;
  }

  // Workshop: update fields without full tech-list rebuild every patch
  const b = roomBridge;
  // Note: hydrate already ran above with focused-draft restore.
  renderMpChrome();
  // Soft-update invent form values.
  // Never clobber a field the local player is actively typing into.
  try {
    const name = $("#invention-name");
    const how = $("#invention-how");
    const impact = $("#invention-impact");
    if (name && document.activeElement !== name) name.value = state.inventionName || "";
    if (how && document.activeElement !== how) how.value = state.inventionHow || "";
    if (impact && document.activeElement !== impact) impact.value = state.inventionImpact || "";
    // Keep story-face UI chrome in sync (locks / placeholders / focus styles)
    // renderStoryFaceUI itself also skips overwriting focused fields.
    renderStoryFaceUI();
    renderHud();
    renderSelectedChips();
    // Stack chips alone is not enough — left tech rail needs ✓ / selected state
    const stackChanged = events.some((e) =>
      ["tech_added", "tech_layered", "tech_removed", "deselect_tech", "board_commit"].includes(e?.type)
    );
    if (stackChanged || evt?.type === "snapshot" || seatTurnChanged) {
      syncLearnOrderWithSelection();
      renderTechList();
      updateLearnButton();
    }
    renderFeasibility();
    updateChallengeButton();
    applyEndTurnChrome();
    if (
      events.some((e) => e?.type === "board_commit") ||
      evt?.type === "snapshot" ||
      evt?.type === "hello" ||
      seatTurnChanged
    ) {
      try {
        ensurePathwayWorkshop().paint();
      } catch (e) {
        console.warn("[room] workshop paint", e);
      }
    }
  } catch (e) {
    console.warn("[room] light workshop paint", e);
  }
  // Vision only on invent-changing events (not every presence)
  if (
    events.some((e) =>
      [
        "tech_added",
        "tech_layered",
        "tech_removed",
        "write_commit",
        "buffer_write",
        "end_turn",
        "seat_turn_start",
        "challenge_pass",
        "pilot_ok",
        "scale_ok",
      ].includes(e?.type)
    ) ||
    evt?.type === "snapshot" ||
    seatTurnChanged
  ) {
    scheduleRoomVisionRefresh({ immediate: seatTurnChanged });
  }
  maybeNotifyMpTurnStart();
}

/** Guard: host was freezing because enterRoomPlay re-ran on every snapshot/presence. */
let roomPlayEnterKey = "";
let roomPlayEntering = false;
/** @type {ReturnType<typeof setTimeout>|null} */
let roomPatchTimer = null;
/** @type {object|null} */
let roomPatchPending = null;

function roomPlaySessionKey(client) {
  const s = client?.snapshot;
  const code = s?.code || client?.session?.code || "";
  const ver = s?.simVersion || s?.mp?.version || 0;
  const placeId = s?.place?.mission?.id || s?.mp?.place?.mission?.id || "";
  return `${code}|${s?.runGeneration || ver}|${placeId}`;
}

/**
 * Online friends room → same workshop + Challenge screen as hotseat.
 * Safe to call many times: full setup once per race; later calls are no-ops / light hydrate.
 * @param {import('./multiplayer/client.js').RoomClient} client
 * @param {{ force?: boolean }} [opts] force=true for rematch restart only
 */
function enterRoomPlay(client, opts = {}) {
  if (!client?.snapshot) {
    flashToast("Room not ready");
    return false;
  }
  if (roomPlayEntering) return false;

  const key = roomPlaySessionKey(client);
  const sameRace =
    !opts.force &&
    roomBridge.isRoom() &&
    roomBridge.client?.() === client &&
    roomPlayEnterKey === key &&
    (state.screen === "workshop" ||
      state.screen === "challenge-step" ||
      state.screen === "deploy" ||
      state.screen === "outcome");

  // Already in this race — do not re-subscribe or full re-render (host freeze on Start race)
  if (sameRace) {
    try {
      roomBridge.hydrateSoloState(state, { global: state.global });
      applyEndTurnChrome();
      applyStoryFieldLocks();
      renderMpChrome();
    } catch (e) {
      console.warn("[room] soft re-enter", e);
    }
    return true;
  }

  roomPlayEntering = true;
  resetStoryEdits();
  try {
    leaveHotseat();
    roomBridge.attach(client);
    state.considerations = [];
    aiDeals.reset(null, JSON.stringify([dealOwner, client.snapshot.code, client.snapshot.runGeneration, roomBridge.myId()]));
    roomPlayEnterKey = key;

    // Drop any prior Imagine payload — multi‑MB data: URLs freeze tabs
    try {
      if (state.vision) {
        state.vision.destroy();
        state.vision = null;
      }
      document.querySelectorAll(".vision-image").forEach((img) => {
        try {
          img.removeAttribute("src");
          img.hidden = true;
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }

    document.body.classList.add("mp-room");
    document.body.classList.remove("mp-hotseat");
    applyEndTurnChrome();

    // One subscription for the whole race
    if (roomUnsub) {
      roomUnsub();
      roomUnsub = null;
    }
    clearTimeout(roomPatchTimer);
    roomPatchTimer = null;
    roomPatchPending = null;

    const flushRoomPatch = () => {
      roomPatchTimer = null;
      const evt = roomPatchPending;
      roomPatchPending = null;
      if (!roomBridge.isRoom()) return;
      try {
        handleRoomPlayEvent(client, evt);
      } catch (e) {
        console.error("[room patch]", e);
      }
    };

    roomUnsub = client.on((evt) => {
      if (!roomBridge.isRoom()) return;
      if (evt.type === "reject") {
        const err = String(evt.error || "Action rejected").trim();
        // Stale combat sync after Challenge cleared / Deploy — never toast raw codes
        if (err === "not_in_challenge" || err === "cannot_enter_challenge") {
          try {
            roomBridge.hydrateSoloState(state, { global: state.global });
            syncPressureHudFromRoom();
          } catch {
            /* ignore */
          }
          if (state.screen === "challenge-step") {
            lockChallengeCombatChrome();
            renderChallengeHud();
            applyChallengeWatchOnlyLock();
          }
          if (state.screen === "deploy") {
            renderDeployHud();
            updateDeployFooterButtons();
            if (state.deployUnlocked || state.challengePassed) renderDeployBay();
          }
          return;
        }
        flashToast(mpFriendlyError(err));
        // Roll back optimistic stack (e.g. select_tech denied for no_budget/no_will/no_ap)
        try {
          resetPendingSpend();
          const spendErr = [
            "no_ap",
            "no_budget",
            "no_will",
            "stack_full",
            "unknown_tech",
            "not_your_layer",
          ].includes(err);
          const rulesErr = [
            "rules_full",
            "rule_missing",
            "rule_empty_label",
            "rule_bad_kind",
            "not_active_seat",
            "abandoned",
          ].includes(err);
          roomBridge.hydrateSoloState(state, {
            global: state.global,
            forcePathwayBoard: spendErr || rulesErr,
          });
          try {
            ensurePathwayWorkshop().afterRulesChange?.();
          } catch (e) {
            console.warn("[workshop rules]", e);
          }
          if (state.screen === "workshop") {
            paintPolicyWeather();
            renderTechList();
            renderSelectedChips();
            renderHud();
            updateLearnButton();
            updateChallengeButton();
            renderFeasibility();
          }
        } catch {
          /* ignore */
        }
        return;
      }
      if (evt.type === "alone") {
        flashToast(
          evt.message ||
            "You're the only one still connected — you can keep going alone or leave the room."
        );
        renderMpChrome();
        applyEndTurnChrome();
        return;
      }
      if (evt.type === "player_left") {
        if (evt.message) flashToast(evt.message);
        // Presence already updated on snapshot/players — refresh seat tab red "left"
        renderMpChrome();
        return;
      }
      // New race after outcome — force full re-enter once
      if (evt.type === "next_quest_started" || evt.type === "quest_started") {
        resetCapabilityExplorerRun();
        const nextKey = roomPlaySessionKey(client);
        if (nextKey !== roomPlayEnterKey) {
          flashToast("Race starting!");
          // Defer so we don't re-enter inside emit()
          setTimeout(() => enterRoomPlay(client, { force: true }), 0);
        }
        return;
      }
      if (
        evt.type === "hello" ||
        evt.type === "snapshot" ||
        evt.type === "patch" ||
        evt.type === "presence" ||
        evt.type === "ai_result" ||
        evt.type === "lobby" ||
        evt.type === "host_ok"
      ) {
        roomPatchPending = evt;
        if (!roomPatchTimer) {
          roomPatchTimer = setTimeout(flushRoomPatch, 80);
        }
      }
    });

    const gid =
      client.snapshot?.place?.globalId ||
      client.snapshot?.mp?.place?.globalId ||
      client.snapshot?.questMeta?.globalId;
    if (gid) state.global = globalById(gid) || state.global || { id: gid };

    state.domainFilter = "all";
    state.sideTab = "vision";
    state.outcome = null;
    state.runReport = null;
    state.scrutiny = null;
    state.challengeSpectator = false;
    state.coInventor?.reset?.(false);
    state.tutorSessionActive = false;
    resetPendingSpend();
    // Drop leftover solo/prior-quest tiles so preferIncoming cannot keep them.
    state.pathwayBoard = createEmptyBoard();

    roomBridge.hydrateSoloState(state, {
      global: state.global,
      forcePathwayBoard: true,
    });
    const me = roomBridge.myId();
    if (me) roomBridge.setViewSeat(me);
    roomBridge.hydrateSoloState(state, {
      global: state.global,
      forcePathwayBoard: true,
    });
    ensurePathwayBoardSeededFromMission();

    state.mpLastActiveSeatId = null;
    state.mpTurnNoticePrimed = false;

    const activeId = roomBridge.getActiveId();
    const af = activeId ? roomBridge.invent(activeId) : null;
    if (activePlayerInChallenge(af) && me && activeId && activeId !== me) {
      roomFollowChallengePresence();
      applyStoryFieldLocks();
      return true;
    }

    // Workshop without showScreen vision hooks
    state.screen = "workshop";
    $$(".screen").forEach((el) =>
      el.classList.toggle("active", el.id === "screen-workshop")
    );
    // Defer heavy paint one frame so WS emit stack can unwind (host freeze fix)
    requestAnimationFrame(() => {
      try {
        renderWorkshop();
        ensureCoInventor();
        renderMpChrome();
        applyStoryFieldLocks();
        applyEndTurnChrome();
        maybeNotifyMpTurnStart();
        // First Imagine for this race (debounced; content-gated)
        lastRoomVisionKey = "";
        scheduleRoomVisionRefresh({ immediate: false });
      } catch (e) {
        console.error("[room] workshop paint", e);
      }
    });
    return true;
  } finally {
    roomPlayEntering = false;
  }
}

/**
 * Drop multiparty outcome / chrome leftovers so a later solo run
 * does not paint Friends standings or suppress Workshop unlock UI.
 */
function clearMultipartyOutcomeResidue() {
  state.mpOutcome = null;
  const mpBox = $("#outcome-mp");
  if (mpBox) {
    mpBox.hidden = true;
    mpBox.setAttribute("hidden", "");
    const list = $("#outcome-mp-standings");
    if (list) list.innerHTML = "";
  }
  document.body.classList.remove("mp-room", "mp-hotseat", "challenge-spectator");
}

function leaveRoomPlay(opts = {}) {
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
  clearTimeout(roomPatchTimer);
  roomPatchTimer = null;
  roomPatchPending = null;
  stopRoomFollowVisionPoll();
  roomPlayEnterKey = "";
  roomPlayEntering = false;
  roomBridge.clear();
  state.mpLastActiveSeatId = null;
  state.mpTurnNoticePrimed = false;
  document.body.classList.remove("mp-room");
  try {
    closeMpTurnModal();
  } catch {
    /* ignore */
  }
  if (!hotseatBridge.isHotseat()) {
    state.mp = null;
    state.mpOutcome = null;
    clearMultipartyOutcomeResidue();
    const bar = $("#mp-workshop-bar");
    if (bar) bar.hidden = true;
    updateMpRoomCodeChips();
    setMpContributionLock(false);
    setMpActivePlayerBadges(false);
    const abandon = $("#btn-abandon");
    if (abandon) abandon.textContent = "Abandon";
    const endBtn = $("#btn-end-turn");
    if (endBtn) {
      endBtn.textContent = "End turn";
      endBtn.title = "Advance calendar +1 year and refill Moves";
    }
    ["#invention-name", "#invention-how", "#invention-impact"].forEach((sel) => {
      const el = $(sel);
      if (el) el.readOnly = false;
    });
  }
  if (!opts.silent) {
    /* caller shows screen */
  }
}

function leaveHotseat() {
  hotseatBridge.clear();
  state.mpLastActiveSeatId = null;
  state.mpTurnNoticePrimed = false;
  try {
    closeMpTurnModal();
  } catch {
    /* ignore */
  }
  if (!roomBridge.isRoom()) {
    state.mp = null;
    state.mpOutcome = null;
    clearMultipartyOutcomeResidue();
    document.body.classList.remove("mp-hotseat");
    const bar = $("#mp-workshop-bar");
    if (bar) bar.hidden = true;
    updateMpRoomCodeChips();
    setMpContributionLock(false);
    setMpActivePlayerBadges(false);
    const abandon = $("#btn-abandon");
    if (abandon) abandon.textContent = "Abandon";
    const endBtn = $("#btn-end-turn");
    if (endBtn) {
      endBtn.textContent = "End turn";
      endBtn.title = "Advance calendar +1 year and refill Moves";
    }
    const chEnd = $("#btn-challenge-end-turn");
    if (chEnd) {
      chEnd.textContent = "End turn";
      chEnd.title = "Advance calendar +1 year and refill Moves";
    }
    ["#invention-name", "#invention-how", "#invention-impact"].forEach((sel) => {
      const el = $(sel);
      if (el) el.readOnly = false;
    });
  }
}

/**
 * 0$ is a floor (cannot buy techs / lobby / R&D). Instant collapse here
 * killed last-dollar docks before a pathway score could pay Budget back.
 * @returns {boolean} true if the run just ended
 */
function maybeBudgetGameOver(_meta = {}) {
  return false;
}

function personalCollapseCopy(outcome, mission = state.mission) {
  const pressure = outcome?.pressure || state.pressure || {};
  const roles = mission?.crisisRoles || [];
  const keys = Object.keys(mission?.pressure || {});
  const meterKeyByRole = {};
  roles.forEach((role, index) => {
    meterKeyByRole[role] = keys[index] || role;
  });
  const cause = collapseCause(pressure, roles, meterKeyByRole, {
    year: outcome?.year,
    collapseYear: mission?.collapseYear,
  });
  const who = mission?.character?.name || "They";
  const place = mission?.place || "this place";
  if (cause === "livelihood") {
    return { title: "Out of money", lead: `${who} can no longer cover necessities in ${place}.` };
  }
  if (cause === "fulfillment") {
    return { title: "This life doesn't fit", lead: `The work in ${place} has become unbearable.` };
  }
  if (cause === "buyIn") {
    return { title: "The workplace shuts it down", lead: `The workplace in ${place} blocks the move.` };
  }
  return { title: "The window closed", lead: `The window in ${place} has closed.` };
}

function pathwayEaseToast(roles, amount) {
  const labels = {
    local: "local crisis",
    global: "root cause",
    support: "support",
    livelihood: "livelihood",
    fulfillment: "fulfillment",
    buyIn: "buy-in",
  };
  const names = (roles || []).map((r) => {
    const crisis = Object.values(state.pathwayBoard?.crises || {}).find((c) => c.role === r);
    if (crisis?.name) return crisis.name;
    return labels[r] || r;
  });
  if (amount === 1) {
    return `Pathway eased ${names[0] || "the crisis"} — +1 Budget capacity.`;
  }
  return `Pathway eased ${names.join(" and ")} — +${amount} Budget capacity.`;
}

/**
 * +1 Goodwill capacity when a roadblock is cleared on the 4-lane board (capped at maxWill).
 */
function grantRoadblockWill(opts = {}) {
  if (!budgetWillEnabled()) return { amount: 0 };
  const verdict = opts.verdict === "partial" ? "partial" : "pass";
  const maxWill = GAME.maxWill ?? 5;
  if (roomBridge.isRoom()) {
    const prevCap = state.willCap ?? GAME.startingWill ?? 3;
    const nextCap = Math.min(maxWill, prevCap + 1);
    const gain = Math.max(0, nextCap - prevCap);
    try {
      roomBridge.send({ type: "challenge_income", payload: { verdict } });
    } catch {
      /* ignore */
    }
    if (gain > 0) {
      state.willCap = nextCap;
      state.will = Math.min(nextCap, (state.will ?? 0) + gain);
      flashToast(`Cleared roadblock — +1 Goodwill capacity (${state.will}/${nextCap}).`, {
        resource: "will",
      });
      renderHud();
    }
    return { amount: gain };
  }
  const prevCap = state.willCap ?? GAME.startingWill ?? 3;
  const r = dispatchSim("challenge_income", { verdict });
  if (r.ok) {
    const nextCap = state.willCap ?? prevCap;
    const gain = Math.max(0, nextCap - prevCap);
    renderHud();
    if (gain > 0) {
      flashToast(`Cleared roadblock — +1 Goodwill capacity (${state.will}/${nextCap}).`, {
        resource: "will",
      });
    }
    return { amount: gain };
  }
  return { amount: 0 };
}

/**
 * +1 Budget capacity per crisis role a settled pathway newly eases (once per role).
 * Solo/hotseat: applyAction. Rooms: board_commit is authority; toast here.
 */
function grantPathwayEase(opts = {}) {
  if (!budgetWillEnabled()) return { amount: 0, roles: [], paid: state.pathwayEasePaid || {} };
  if (opts.skip) return { amount: 0, roles: [], paid: state.pathwayEasePaid || {} };
  const preview = pathwayEaseGrant({
    paid: state.pathwayEasePaid,
    crisisDelta: opts.crisisDelta,
    skip: false,
  });
  if (roomBridge.isRoom()) {
    const viewId = roomBridge.getViewId?.() || roomBridge.myId?.();
    const mine = viewId === roomBridge.myId?.();
    if (!mine) return preview;
    state.pathwayEasePaid = preview.paid;
    if (preview.amount > 0) {
      const maxCap = GAME.maxBudget ?? 10;
      const prevCap = state.budgetCap ?? GAME.startingBudget ?? 5;
      const nextCap = Math.min(maxCap, prevCap + preview.amount);
      const gain = Math.max(0, nextCap - prevCap);
      state.budgetCap = nextCap;
      state.budget = Math.min(nextCap, (state.budget ?? 0) + gain);
      flashToast(pathwayEaseToast(preview.roles, preview.amount), { resource: "budget" });
      renderHud();
    }
    return preview;
  }
  const r = dispatchSim("pathway_income", {
    crisisDelta: opts.crisisDelta,
    skip: false,
  });
  if (r.ok) {
    state.pathwayEasePaid = clonePathwayEasePaid(r.sim?.pathwayEasePaid || preview.paid);
    const ev = (r.events || []).find((e) => e.type === "pathway_income");
    const amount = ev?.amount ?? preview.amount;
    const roles = ev?.roles || preview.roles;
    if (amount > 0) {
      flashToast(pathwayEaseToast(roles, amount), { resource: "budget" });
      renderHud();
    }
    return { amount, roles, paid: state.pathwayEasePaid };
  }
  return preview;
}

function loadPersistedProgress() {
  // Drop older scenario caches when pack/prompt logic changes
  try {
    localStorage.removeItem("future-forge:scenarioCache");
    localStorage.removeItem("future-forge:scenarioCache:v2");
    localStorage.removeItem("future-forge:scenarioCache:v3");
    localStorage.removeItem("future-forge:scenarioCache:v4");
    localStorage.removeItem("future-forge:scenarioCache:v5");
    localStorage.removeItem("future-forge:scenarioCache:v6");
    localStorage.removeItem("future-forge:scenarioCache:v7");
    localStorage.removeItem("future-forge:scenarioCache:v8");
    localStorage.removeItem("future-forge:scenarioCache:v9");
    localStorage.removeItem("future-forge:scenarioCache:v10");
    localStorage.removeItem("future-forge:scenarioCache:v11");
    localStorage.removeItem("future-forge:scenarioCache:v12");
    localStorage.removeItem("future-forge:scenarioCache:v13");
    localStorage.removeItem("future-forge:scenarioCache:v14");
    localStorage.removeItem("future-forge:scenarioCache:v15");
    localStorage.removeItem("future-forge:scenarioCache:v16");
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem(STORAGE_SCENARIOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [gid, list] of Object.entries(parsed)) {
          if (!Array.isArray(list)) continue;
          const normalized = list
            .slice(0, SCENARIO_COUNT)
            .map((m) => normalizeMission(m, gid));
          if (isScenarioCacheFresh(normalized)) {
            state.scenarioCache[gid] = normalized;
          }
        }
      }
    }
  } catch {
    /* ignore corrupt cache */
  }
  try {
    const raw = localStorage.getItem(STORAGE_SOLVED);
    if (raw) {
      const ids = JSON.parse(raw);
      if (Array.isArray(ids)) state.solvedMissionIds = new Set(ids.map(String));
    }
  } catch {
    /* ignore */
  }
}

function persistScenarioCache() {
  try {
    const slim = {};
    for (const [gid, list] of Object.entries(state.scenarioCache)) {
      if (!Array.isArray(list) || !list.length) continue;
      slim[gid] = list.slice(0, SCENARIO_COUNT).map((m) => ({
        id: m.id,
        ...(m.seedId ? { seedId: m.seedId } : {}),
        globalId: m.globalId,
        title: m.title,
        place: m.place,
        startYear: m.startYear,
        collapseYear: m.collapseYear,
        yearsPerTurn: m.yearsPerTurn,
        pressure: m.pressure,
        pressureRise: m.pressureRise,
        winMax: m.winMax,
        pressureDesc: m.pressureDesc || {},
        crisisRoles: m.crisisRoles || null,
        scene: m.scene,
        briefMd: m.briefMd || "",
        stakeholder: m.stakeholder,
        suggested: m.suggested,
        visionTheme: m.visionTheme,
        source: m.source,
        spotlight: m.spotlight || null,
        ...(Array.isArray(m.rules) && m.rules.length ? { rules: m.rules } : {}),
      }));
    }
    localStorage.setItem(STORAGE_SCENARIOS, JSON.stringify(slim));
  } catch {
    /* quota / private mode */
  }
}

function persistSolvedMissions() {
  try {
    localStorage.setItem(STORAGE_SOLVED, JSON.stringify([...state.solvedMissionIds]));
  } catch {
    /* ignore */
  }
}

function techIdsForCloudRun(outcome) {
  const pride = outcome === "hold" || outcome === "partial" || outcome === "win";
  if (pride && state.pathwayBoard) {
    const credited = creditedTechIdsFromBoard(state.pathwayBoard);
    if (credited.length) return credited;
  }
  return Array.isArray(state.selectedTechIds) ? [...state.selectedTechIds] : [];
}

function slimLastRunFromState() {
  const o = state.outcome;
  const m = state.mission;
  if (!o || !m?.id) return null;
  const kind = cloudRunKind({
    multiparty: isMultipartyOutcome(),
    isLearningModule: Boolean(m.isLearningModule),
  });
  let outcome = String(o.kind || "");
  if (outcome === "win") outcome = "hold";
  if (!outcome) return null;
  return {
    id: state.cloudRunId || null,
    questId: String(m.id),
    outcome,
    kind,
    stars: o.runReport?.stars ?? null,
    yearReached: o.year ?? state.year ?? null,
    waits: o.waits ?? 0,
    place: m.place ? String(m.place) : "",
    techIds: techIdsForCloudRun(outcome),
  };
}

function stashLastRun(run) {
  if (!run?.questId) return;
  try {
    sessionStorage.setItem(STORAGE_LAST_RUN, JSON.stringify(run));
  } catch {
    /* ignore */
  }
}

function readStashedLastRun() {
  try {
    const raw = sessionStorage.getItem(STORAGE_LAST_RUN);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function unionSolvedIds(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  for (const id of ids) {
    if (id) state.solvedMissionIds.add(String(id));
  }
  persistSolvedMissions();
}

let cloudImportDone = false;
let cloudDbEnabled = null;

async function listCollectorCards() {
  const init =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? { signal: AbortSignal.timeout(12000) }
      : {};
  const res = await apiFetch("/api/me/cards", init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "cards_failed");
  }
  const origin = await resolvePortalOrigin();
  return (data.cards || []).map((card) => ({
    ...card,
    imageUrl:
      origin && card.imagePath
        ? `${origin}${card.imagePath}`
        : card.imageUrl || card.imagePath || "",
  }));
}

async function refreshCloudDbFlag() {
  try {
    const res = await apiFetch("/api/health");
    if (!res.ok) return cloudDbEnabled === true;
    const data = await res.json();
    cloudDbEnabled = Boolean(data?.db?.enabled);
    return cloudDbEnabled;
  } catch {
    return cloudDbEnabled === true;
  }
}

function applyOutcomeCloudSaveChrome() {
  const panel = $("#outcome-cloud-save");
  if (!panel) return;
  const clerkOn = document.body.classList.contains("ff-accounts");
  const signedIn = isClerkSignedIn();
  const kind = state.outcome?.kind;
  const pride = kind === "win" || kind === "partial";
  const show =
    clerkOn && !signedIn && pride && state.screen === "outcome" && !isMultipartyOutcome();
  panel.hidden = !show;
  const pub = $("#outcome-publish-wrap");
  if (pub) {
    const assumed =
      state.mission?.companion?.exploration?.premise?.mode === "assumed" ||
      Boolean(activePinnedBank()?.id);
    const showPub =
      isClerkSignedIn() &&
      pride &&
      state.screen === "outcome" &&
      !isMultipartyOutcome() &&
      !assumed;
    pub.hidden = !showPub;
  }
}

function postCloudRun(run, { bindCurrent = true } = {}) {
  if (!isClerkSignedIn() || !run?.questId) return Promise.resolve(null);
  const missionAtRequest = state.mission;
  return apiFetch("/api/me/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(run),
  })
    .then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.id && bindCurrent && state.mission === missionAtRequest && state.mission?.id === run.questId) state.cloudRunId = data.id;
      if (res.ok && Array.isArray(data.unlocked) && data.unlocked.length) {
        flashToast(data.unlocked.map((u) => u.title).filter(Boolean).join(" · "));
      }
      applyOutcomeCloudSaveChrome();
      return res.ok ? data.id || null : null;
    })
    .catch(() => {
      /* unsigned cache still holds */
      return null;
    });
}

function postCloudRunStart(mission) {
  if (!isClerkSignedIn() || !mission?.id) return;
  const kind = cloudRunKind({
    multiparty: isRoomOrHotseatSession(),
    isLearningModule: Boolean(mission.isLearningModule),
  });
  const warnStartFailure = () => {
    if (state.mission === mission && mission.packageRef && mission.runWorld?.trust !== "local-import" && !state.cloudRunId && !continueSaveWarned) {
      continueSaveWarned = true;
      flashToast("Could not start the Cloud run; Continue is not being saved.");
    }
  };
  return apiFetch("/api/me/runs/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      questId: String(mission.id),
      ...(mission.packageRef && mission.runWorld?.trust !== "local-import" ? { packageRef: mission.packageRef } : {}),
      kind,
      place: mission.place ? String(mission.place) : "",
    }),
  })
    .then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.id && state.mission === mission) {
        state.cloudRunId = String(data.id);
        scheduleCloudRunState();
      } else if (!res.ok || !data.id) {
        warnStartFailure();
      }
    })
    .catch(warnStartFailure);
}

async function syncCloudProgress() {
  applyOutcomeCloudSaveChrome();
  if (!isClerkSignedIn()) {
    cloudImportDone = false;
    return;
  }
  const dbOn = await refreshCloudDbFlag();
  if (!dbOn) return;
  if (cloudImportDone) {
    try {
      const res = await apiFetch("/api/me");
      const data = await res.json();
      if (res.ok && Array.isArray(data.solvedIds)) unionSolvedIds(data.solvedIds);
    } catch {
      /* ignore */
    }
    return;
  }
  cloudImportDone = true;
  try {
    const res = await apiFetch("/api/me/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        solvedIds: [...state.solvedMissionIds],
        briefedQuestIds: readBriefedQuestIds(),
        lastRun: readStashedLastRun(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 503) {
      cloudImportDone = false;
      return;
    }
    if (res.ok && Array.isArray(data.solvedIds)) unionSolvedIds(data.solvedIds);
    const n = Number(data.inserted) || 0;
    if (res.ok && n > 0) {
      flashToast(`Saved ${n} quest${n === 1 ? "" : "s"} to your account.`);
    }
    if (res.ok) {
      if (data.lastRunId) {
        if (!state.mission?.id) state.cloudRunId = String(data.lastRunId);
      } else {
        await postCloudRun(readStashedLastRun(), { bindCurrent: false });
      }
      applyOutcomeCloudSaveChrome();
    }
  } catch {
    cloudImportDone = false;
  }
  void syncCloudPins();
  void maybeOfferContinue();
}

let cloudRunStateTimer = null;
function cloudRunStatePayload() {
  if (!state.mission?.id) return null;
  return snapshotForWire({
    questId: state.mission.id,
    year: state.year,
    tutor: Boolean(state.tutorSessionActive),
    runId: state.cloudRunId,
    board: state.pathwayBoard,
    play: {
      inventionName: state.inventionName,
      inventionHow: state.inventionHow,
      inventionImpact: state.inventionImpact,
      selectedTechIds: [...state.selectedTechIds],
      freeTechIds: [...(state.freeTechIds || [])],
      learnOrder: [...(state.learnOrder || [])],
      domainFilter: state.domainFilter || "all",
      sideTab: "vision",
      waits: state.waits,
      turn: state.turn,
      pressure: state.pressure,
      ap: state.ap,
      apMax: state.apMax,
      budgetCap: state.budgetCap,
      willCap: state.willCap,
      willSpent: state.willSpent || 0,
      rdCount: state.rdCount || 0,
      budget: state.budget,
      will: state.will,
      pathwayEasePaid: clonePathwayEasePaid(state.pathwayEasePaid),
      rules: cloneRules(state.rules),
      considerations: cloneConsiderations(state.considerations),
      tutorSessionActive: Boolean(state.tutorSessionActive),
      mission: slimMissionForContinue(state.mission),
      ...(state.mission.packageRef && state.runWorld?.trust !== "local-import"
        ? { packageRef: state.mission.packageRef }
        : !state.runWorld?.packageRef && activePinnedBank() ? { predictionsBank: activePinnedBank() } : {}),
      ...(String(state.companionReflection || "").trim()
        ? { reflection: String(state.companionReflection).slice(0, 2000) }
        : {}),
      focusedTechId: focusedTechId || pathwayWorkshop?.getFocusedTechId?.() || null,
      ...(state.challengeAngle || state.challengeQuestion || state.challengeText
        ? {
            challenger: {
              ...(state.challengeAngle ? { angle: String(state.challengeAngle).slice(0, 40) } : {}),
              ...(state.challengeQuestion ? { question: String(state.challengeQuestion).slice(0, 600) } : {}),
              ...(state.challengeText ? { speech: String(state.challengeText).slice(0, 1200) } : {}),
            },
          }
        : {}),
      ideas: ideaSparkCache.size
        ? Object.fromEntries(ideaSparkCache.entries())
        : null,
      sparkBatches: pathwayWorkshop?.exportSparkBatches?.() || null,
      aiDeals: aiDeals.snapshot(),
      workbench: pathwayWorkshop?.exportWorkbenchState?.() || null,
    },
    chats: state.coInventor?.exportHistories?.() || null,
  });
}


const PATHWAY_MIRROR_PREFIX = "ff.pathwayContinue.v1:";

function saveLocalPathwayBoardMirror(questId, runId, board, considerations = null) {
  if (!questId || !isPathwayBoard(board) || typeof localStorage === "undefined") return;
  // A reset or late flush must not replace a newer same-run recovery point.
  if (restoringMissionBoard || readNewerPathwayMirror(questId, runId, board)) return;
  try {
    const payload = {
      questId: String(questId),
      runId: runId ? String(runId) : null,
      rev: Number(board.rev) || 0,
      savedAt: Date.now(),
      board: boardForWire(board, { privateSave: true }),
      considerations: cloneConsiderations(considerations),
    };
    localStorage.setItem(`${PATHWAY_MIRROR_PREFIX}${questId}`, JSON.stringify(payload));
  } catch {
    /* private mode or storage quota */
  }
}

function clearLocalPathwayBoardMirror(questId) {
  if (!questId || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(`${PATHWAY_MIRROR_PREFIX}${questId}`);
  } catch {
    /* private mode */
  }
}

function readNewerPathwayMirror(questId, runId, board) {
  if (!questId || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${PATHWAY_MIRROR_PREFIX}${questId}`);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || saved.questId !== String(questId) || !isPathwayBoard(saved.board)) return null;
    if ((saved.runId ?? null) !== (runId ? String(runId) : null)) return null;
    if (isPathwayBoard(board)) {
      return (Number(saved.board.rev) || 0) > (Number(board.rev) || 0) ? saved : null;
    }
    if (runId) return saved;
    // Legacy unbound saves have no revision. Keep the invention compatibility check.
    if (!board) return null;
    const localTileIds = new Set(Object.keys(saved.board.tiles || {}));
    return Object.values(board.tiles || {}).every((t) => t?.kind !== "invention" || localTileIds.has(t.id))
      ? saved : null;
  } catch {
    return null;
  }
}

function scheduleCloudRunState() {
  if (!state.mission?.id) return;
  if (isPathwayBoard(state.pathwayBoard) && !state.tutorialRun) {
    saveLocalPathwayBoardMirror(
      state.mission.id,
      state.cloudRunId,
      state.pathwayBoard,
      state.considerations
    );
  }
  if (!isClerkSignedIn()) return;
  const mission = state.mission;
  clearTimeout(cloudRunStateTimer);
  cloudRunStateTimer = setTimeout(() => {
    if (!isClerkSignedIn() || state.mission !== mission) return;
    // Official packages require their server-owned run before they can be saved.
    // postCloudRunStart schedules another save once that run exists.
    if (mission.packageRef && mission.runWorld?.trust !== "local-import" && !state.cloudRunId) return;
    const body = cloudRunStatePayload();
    if (!body) return;
    void apiFetch("/api/me/run-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (state.mission !== mission) return;
        if (res.ok) {
          continueSaveWarned = false;
          state.cloudContinue = body;
          return;
        }
        if (!continueSaveWarned) {
          continueSaveWarned = true;
          flashToast(
            res.status === 413
              ? "Could not save Continue — snapshot too large."
              : "Could not save Continue to Cloud."
          );
        }
      })
      .catch(() => {
        if (state.mission !== mission) return;
        if (!continueSaveWarned) {
          continueSaveWarned = true;
          flashToast("Could not save Continue to Cloud.");
        }
      });
  }, 2500);
}

let continueSaveWarned = false;

function applyRestoredPlay(play, board) {
  if (!play || typeof play !== "object") return;
  if (play.inventionName != null) state.inventionName = String(play.inventionName);
  if (play.inventionHow != null) state.inventionHow = String(play.inventionHow);
  if (play.inventionImpact != null) state.inventionImpact = String(play.inventionImpact);
  if (Array.isArray(play.selectedTechIds)) state.selectedTechIds = [...play.selectedTechIds];
  if (Array.isArray(play.learnOrder)) state.learnOrder = [...play.learnOrder];
  if (play.domainFilter) state.domainFilter = String(play.domainFilter);
  if (play.sideTab === "coinventor" || play.sideTab === "vision") state.sideTab = "vision";
  if (play.waits != null) state.waits = play.waits;
  if (play.turn != null) state.turn = play.turn;
  if (play.pressure && typeof play.pressure === "object") {
    state.pressure = clonePressure(play.pressure);
  }
  if (play.ap != null) state.ap = play.ap;
  if (play.apMax != null) state.apMax = play.apMax;
  if (play.rdCount != null) state.rdCount = Math.max(0, Math.floor(Number(play.rdCount) || 0));
  if (play.willSpent != null) state.willSpent = Math.max(0, Math.floor(Number(play.willSpent) || 0));
  if (Array.isArray(play.freeTechIds)) {
    const selected = new Set(state.selectedTechIds);
    state.freeTechIds = [
      ...new Set(play.freeTechIds.filter((id) => typeof id === "string" && selected.has(id))),
    ];
  } else if (board) {
    const selected = new Set(state.selectedTechIds);
    state.freeTechIds = placedTechEconomy(board).collectorOnly.filter((id) => selected.has(id));
  }
  if (play.budget != null) state.budget = play.budget;
  if (play.will != null) state.will = play.will;
  const inferBudget = play.budgetCap == null && play.budget != null;
  const inferWill = play.willCap == null && play.will != null;
  const inferred =
    inferBudget || inferWill
      ? legacyWalletCaps({
          budget: play.budget,
          will: play.will,
          baseBudgetCap: state.budgetCap ?? GAME.startingBudget ?? 5,
          baseWillCap: state.willCap ?? GAME.startingWill ?? 3,
          selectedTechIds: state.selectedTechIds,
          freeTechIds: state.freeTechIds,
          rdCount: state.rdCount || 0,
          willSpent: state.willSpent || 0,
          techById,
          maxBudget: GAME.maxBudget ?? 10,
          maxWill: GAME.maxWill ?? 5,
        })
      : null;
  if (play.budgetCap != null) {
    state.budgetCap = Math.min(GAME.maxBudget ?? 10, Math.max(0, Number(play.budgetCap) || 0));
  } else if (inferBudget) {
    state.budgetCap = inferred.budgetCap;
  }
  if (play.willCap != null) {
    state.willCap = Math.min(GAME.maxWill ?? 5, Math.max(0, Number(play.willCap) || 0));
  } else if (inferWill) {
    state.willCap = inferred.willCap;
  }
  if (play.pathwayEasePaid && typeof play.pathwayEasePaid === "object") {
    state.pathwayEasePaid = clonePathwayEasePaid(play.pathwayEasePaid);
  }
  if (Array.isArray(play.rules)) state.rules = cloneRules(play.rules);
  if (Array.isArray(play.considerations)) {
    state.considerations = restoreAuthoredConsiderations(state.mission?.considerationDeck, play.considerations, state.year);
  }
  if (typeof play.tutorSessionActive === "boolean") {
    state.tutorSessionActive = play.tutorSessionActive;
  }
  if (play.focusedTechId) focusedTechId = String(play.focusedTechId);
  if (play.challenger && typeof play.challenger === "object") {
    if (play.challenger.angle) state.challengeAngle = String(play.challenger.angle);
    if (play.challenger.question) state.challengeQuestion = String(play.challenger.question);
    if (play.challenger.speech) state.challengeText = String(play.challenger.speech);
  }
  if (typeof play.reflection === "string" && !play.reflection.startsWith("data:")) {
    state.companionReflection = play.reflection.slice(0, 2000);
  }
  if (play.ideas && typeof play.ideas === "object") {
    ideaSparkCache.clear();
    for (const [key, list] of Object.entries(play.ideas)) {
      if (Array.isArray(list) && list.length) ideaSparkCache.set(key, list);
    }
  }
}

function flushCloudRunState({ keepalive = false } = {}) {
  if (!state.mission?.id) return false;
  if (isPathwayBoard(state.pathwayBoard) && !state.tutorialRun) {
    saveLocalPathwayBoardMirror(
      state.mission.id,
      state.cloudRunId,
      state.pathwayBoard,
      state.considerations
    );
  }
  const hadTimer = Boolean(cloudRunStateTimer);
  if (cloudRunStateTimer) {
    clearTimeout(cloudRunStateTimer);
    cloudRunStateTimer = null;
  }
  if (!isClerkSignedIn()) return false;
  if (!hadTimer && keepalive) return false;
  const mission = state.mission;
  if (mission.packageRef && mission.runWorld?.trust !== "local-import" && !state.cloudRunId) {
    return false;
  }
  const body = cloudRunStatePayload();
  if (!body) return false;
  state.cloudContinue = body;
  void apiFetch("/api/me/run-state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...(keepalive ? { keepalive: true } : {}),
  })
    .then((res) => {
      if (state.mission !== mission) return;
      if (res.ok) continueSaveWarned = false;
    })
    .catch(() => {});
  return true;
}

async function maybeOfferContinue() {
  const btn = $("#btn-cloud-continue");
  const signedIn = isClerkSignedIn();
  if (!btn || !signedIn) {
    if (btn) btn.hidden = true;
    return;
  }
  try {
    const res = await apiFetch("/api/me/run-state");
    const data = await res.json().catch(() => ({}));
    const st = data.state;
    if (!res.ok) {
      // Preserve a cached save on a failed GET so recovery can be offered.
      if (data?.error === "legacy_world_unresolved" && !state.legacyToastShown) {
        state.legacyToastShown = true;
        flashToast("Preserve or export the save for recovery.");
      }
      if (btn) btn.hidden = !state.cloudContinue;
      if (res.status === 401 && data.error === "invalid_token") {
        // A verifier outage must not invalidate a live hosted Clerk session and
        // emit another session event that immediately repeats this same GET.
        if (isHostedClerkGame() && isClerkSignedIn()) hostedPlanUnavailable(true);
        else invalidateClerkSession();
      }
      return;
    }
    state.cloudContinue = st && st.questId ? st : null;
    btn.hidden = !state.cloudContinue;
  } catch {
    if (btn) btn.hidden = true;
  }
}

function overlayContinueCompanion(mission, st) {
  if (!mission || mission.packageRef) return mission;
  const snap = st?.play?.mission?.companion;
  if (!snap || typeof snap !== "object") return mission;
  const access = mission.access || "open";
  const parsed = parseCompanion(snap, { access });
  if (!parsed.ok) return mission;
  return { ...mission, companion: parsed.value };
}

async function resolveContinueMission(st) {
  const id = st?.questId;
  if (!id) return null;
  if (st.packageRef || st.play?.packageRef || st.play?.mission?.packageRef) {
    return resolvePackageContinueMission(st, (questId, packageRef) =>
      fetchFullQuestTile(questId, { packageRef }));
  }
  const fromHosted = (state.hostedQuests || []).find(
    (q) => q.id === id || q.mission?.id === id
  );
  if (fromHosted?.mission) {
    let mission = normalizeMission(fromHosted.mission, fromHosted.mission.globalId);
    const liveAccess = fromHosted.access || fromHosted.mission.access;
    if (
      (liveAccess === "open" || liveAccess === "account" || liveAccess === "paid") &&
      !mission.access
    ) {
      mission = { ...mission, access: liveAccess };
    }
    return overlayContinueCompanion(mission, st);
  }
  const stub = st.play?.mission || st.mission;
  if (stub?.id) {
    return overlayContinueCompanion(normalizeMission(stub, stub.globalId), st);
  }
  for (const list of Object.values(state.scenarioCache || {})) {
    const raw = (list || []).find((m) => m && (m.id === id || m.mission?.id === id));
    const m = raw?.mission || raw;
    if (m?.id) {
      return overlayContinueCompanion(normalizeMission(m, m.globalId), st);
    }
  }
  if (state.mission?.id === id) return overlayContinueCompanion(state.mission, st);
  return null;
}

let continueInFlight = false;
async function continueCloudRun() {
  if (continueInFlight) return;
  const st = state.cloudContinue;
  if (!st?.questId) return;
  const checked = validateContinueWorld(st);
  if (!checked.ok) {
    flashToast(checked.message || "Preserve or export the save for recovery.");
    return;
  }
  const btn = $("#btn-cloud-continue");
  continueInFlight = true;
  if (btn) btn.disabled = true;
  try {
    if (!hostedLaunchSettled && await enforceHostedPlan({ mission: st.play?.mission || st.mission })) return;
    if (!state.hostedQuestsLoaded) {
      try {
        await refreshHostedQuests({ silent: true });
      } catch {
        /* stub / cache may still restore */
      }
    }
    if (!state.hostedTrendsLoaded) {
      try {
        await refreshHostedTrends({ silent: true });
      } catch {
        /* local trend fallbacks still restore */
      }
    }
    if (predictionsLoadPromise) {
      try {
        await predictionsLoadPromise;
      } catch {
        /* continue without ambient bank */
      }
    }
    const mission = await resolveContinueMission(st);
    if (!mission?.id) {
      flashToast("Could not restore that quest on this device.");
      return;
    }
    if (startMission(mission, { restore: st })) {
      flashToast("Continued from the cloud.");
    }
  } finally {
    continueInFlight = false;
    if (btn) btn.disabled = false;
  }
}

async function syncCloudPins() {
  if (!isClerkSignedIn()) return;
  try {
    const res = await apiFetch("/api/me/pins");
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.pins) && data.pins.length) {
      savePins(data.pins);
      return;
    }
    const local = loadPins();
    if (!local.length) return;
    await apiFetch("/api/me/pins", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pins: local }),
    });
  } catch {
    /* local pins remain */
  }
}

function isMissionSolved(missionId) {
  return Boolean(missionId && state.solvedMissionIds.has(String(missionId)));
}

function markMissionSolved(mission) {
  if (!mission?.id) return;
  state.solvedMissionIds.add(String(mission.id));
  persistSolvedMissions();
}

function cacheScenariosForGlobal(globalId, list) {
  const capped = (list || []).slice(0, SCENARIO_COUNT);
  state.scenarioCache[globalId] = capped;
  state.missionChoices = capped;
  persistScenarioCache();
  return capped;
}

const $ = (sel, root = document) =>
  root.querySelector(sel) ||
  (root === document ? window.__ffSecondDoc?.querySelector(sel) : null) ||
  null;
const $$ = (sel, root = document) => {
  const found = [...root.querySelectorAll(sel)];
  if (found.length || root !== document || !window.__ffSecondDoc) return found;
  return [...window.__ffSecondDoc.querySelectorAll(sel)];
};

function selectedTechs() {
  return state.selectedTechIds.map(techById).filter(Boolean);
}

function currentStage() {
  if (deployStagesEnabled() && state.deployUnlocked) {
    const id = visionStageIdForDeployStage(state.deployStage || "none");
    return VISION_STAGES.find((s) => s.id === id) || VISION_STAGES[0];
  }
  const n = state.selectedTechIds.length;
  let stage = VISION_STAGES[0];
  for (const s of VISION_STAGES) {
    if (n >= s.minTechs) stage = s;
  }
  return stage;
}

function clonePressure(p) {
  return simClonePressure(p);
}

function totalPressure(p = state.pressure) {
  return simTotalPressure(p);
}

function maxPressure(p = state.pressure) {
  return simMaxPressure(p);
}

function wonMission() {
  return simIsWin(state.pressure, state.mission?.winMax || {});
}

/**
 * Place collapsed / run over?
 * Solo: invent year ≥ fail year OR any meter ≥ 5.
 * Multiplayer: never treat *one invent's* year as place death — use shared place rules
 * (meters, or every invent calendar past fail year). Personal invent year only drives feasibility.
 */
function collapsed() {
  if (!state.mission) return false;
  const b = mpBridge();
  if (b || state.mp) {
    const sess = b?.getSession?.() || null;
    if (sess?.place) {
      if (sess.place.status === "collapsed") return true;
      if (sess.place.status === "won") return false;
      return isMpPlaceCollapsed(sess, { forgeYear: inventYear });
    }
    // Snapshot without full session: meters only (never invent year alone)
    return maxPressure(state.pressure || {}) >= 5;
  }
  return simIsCollapsed({
    year: state.year,
    collapseYear: state.mission.collapseYear,
    pressure: state.pressure,
  });
}

function computeSynergies(techs) {
  const ids = new Set(techs.map((t) => t.id));
  const pairs = [];
  for (const t of techs) {
    for (const p of t.pairs || []) {
      if (ids.has(p) && t.id < p) pairs.push([t.id, p]);
    }
  }
  return pairs;
}

/** Soft signal only — never a hard deploy gate */
function isCrossDomain(techs) {
  return techs.length >= 2 && domainsInStack(techs).length >= 2;
}

/** @deprecated soft only — categories are always pickable */
function readinessIssues(techs, year) {
  return []; // no hard locks; timing is feasibility's job
}

function newsForYear(year) {
  const opts = YEAR_NEWS.filter((n) => year >= n.minYear);
  if (!opts.length) return "";
  return opts[Math.floor(Math.random() * opts.length)].text;
}

/** Compact board snapshot for co-inventor / vision AI context. */
function summarizePathwayBoardForAi(board) {
  if (!board?.tiles) return null;
  const tiles = Object.values(board.tiles);
  const pathways = listInventionPathways(board).map((invs) => {
    const resolved = resolveIslandHow(board, invs);
    return {
      inventionIds: invs.map((t) => t.id),
      howText: resolved.text,
      howSource: resolved.source,
    };
  });
  return {
    concernsSummoned: Boolean(board.concernsSummoned),
    inventions: tiles
      .filter((t) => t.kind === "invention")
      .map((t) => ({
        id: t.id,
        techId: t.techId,
        polarity: t.polarity,
        year: t.year,
        howText: String(t.howText || "").slice(0, 400),
        onBoard: isBoardEntryPlaced(t),
        feasibilityPct: t.feasibilityPct,
      })),
    givens: tiles
      .filter((t) => t.kind === "crisis" || t.kind === "concern")
      .map((t) => {
        const row = {
          id: t.id,
          kind: t.kind,
          name: t.name,
          role: t.role || null,
          angle: t.angle || null,
          lamp: t.lamp,
          onBoard: isBoardEntryPlaced(t),
        };
        if (t.kind !== "concern") return row;
        const speech = String(t.speech || t.challengeSpeech || t.analysis || "").trim().slice(0, 500);
        const question = String(t.question || t.challengeQuestion || "").trim().slice(0, 300);
        const answer = String(t.playerAnswer || "").trim().slice(0, 400);
        return {
          ...row,
          challengeSpeech: speech || null,
          challengeQuestion: question || null,
          playerAnswer: answer || null,
        };
      }),
    pathways,
    convergences: convergencesForAi(board, (id) => techById(id)?.name || ""),
  };
}

function tips() {
  return [
    "Mixing domains often helps — but only when the problem needs it, not as a rule.",
    "Any emTech category is pickable. Feasibility judges whether your how-it-works over-claims this year.",
    "Wait advances world conditions and raises crisis — not a card unlock.",
    "Local inventing: name who benefits on *this* street, clinic, or quay.",
    "Art of the possible on the co-inventor: milestones, capabilities, unlocked use cases.",
  ];
}

/* —— Screens —— */
function hangupVoiceOnScreenChange(prevScreenId, nextScreenId) {
  if (voiceHangsUpOnScreenChange(prevScreenId, nextScreenId)) hangupVoice();
}

/** Set while startTutorial navigates home so showScreen does not cancel the run. */
let keepTutorialOnTitle = false;
/** True while startMission seeds the initial board before paintQuestBriefing owns #vision-root. */
let seedingMissionBoard = false;
/** True while startMission restores a saved board/workbench snapshot on Continue. */
let restoringMissionBoard = false;

function resetWorkshopScroll() {
  const center = $("#screen-workshop .invent-center");
  if (center) center.scrollTop = 0;
}

function setCoInventorCollapsed(collapsed) {
  if (collapsed && workshopTutorCallActive()) return;
  state.coInventorCollapsed = Boolean(collapsed);
  const panel = document.querySelector("#screen-workshop .vision-panel");
  if (
    !panel ||
    panel.classList.contains("is-co-tabbed") ||
    panel.classList.contains("is-vision-away")
  ) {
    return;
  }
  panel.classList.toggle("is-co-collapsed", state.coInventorCollapsed);
  const button = panel.querySelector("#co-collapse-toggle");
  if (button) {
    button.setAttribute("aria-expanded", String(!state.coInventorCollapsed));
    const label = `${state.coInventorCollapsed ? "Expand" : "Collapse"} AI co-inventor`;
    button.setAttribute("aria-label", label);
    button.title = label;
  }
  document.dispatchEvent(new Event("ff-side-layout"));
}

function currentWorkshopStage() {
  const tutorialOpen = Boolean(
    state.tutorialRun || document.body?.classList?.contains?.("tutorial-open")
  );
  return resolveWorkshopStage({
    board: state.pathwayBoard,
    tutorialOpen,
    restored: Boolean(state.restoredRun),
  });
}

function focusPostBriefingTarget() {
  const techBtn = $("#tech-list .tech-card-main");
  if (techBtn && techBtn.offsetParent !== null) {
    techBtn.focus?.({ preventScroll: true });
    return;
  }
  const title = $("#ws-mission-title");
  if (title) {
    if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
    title.focus?.({ preventScroll: true });
  }
}

function syncWorkshopStage() {
  const screen = $("#screen-workshop");
  const stage = currentWorkshopStage();
  if (screen) screen.dataset.workshopStage = stage;
  if (typeof document !== "undefined" && document.body) {
    document.body.dataset.workshopStage = stage;
  }
  return stage;
}

function showScreen(id) {
  stopReadAloud();
  const prevScreen = state.screen;
  state.screen = id;
  if (id === "challenge-step" || id === "deploy") {
    // Challenge / Deploy screens removed — the pathway board is the active surface
    id = "workshop";
    state.screen = "workshop";
  }
  if (id !== "workshop") suspendCapabilityExplorer();
  hangupVoiceOnScreenChange(prevScreen, id);
  if (prevScreen === "workshop" && id !== "workshop") {
    flushCloudRunState();
    resetTutorVisionDock($("#screen-workshop .workshop-layout"));
  }
  if (id !== "workshop") {
    dismissFuturistCard();
    closeConsiderationsModal({ force: true });
    wishFirstUi.close();
    try {
      guidedTour.close();
    } catch {
      /* tour module not constructed yet */
    }
  }
  $$(".screen").forEach((el) => el.classList.toggle("active", el.id === `screen-${id}`));
  if (id === "title") {
    if (state.tutorialRun && !keepTutorialOnTitle) {
      state.tutorialRun = false;
      try {
        tutorialCtl?.close?.();
      } catch {
        /* tutorial not constructed yet */
      }
    }
    renderTitleMeta();
    void maybeOfferContinue();
  }
  if (id === "quest-hub") renderQuestHub();
  if (id === "quest-catalog") renderQuestCatalog();
  if (id === "global") renderGlobals();
  if (id === "mission") renderMissions();
  if (id === "workshop") {
    if (prevScreen !== "workshop") resetWorkshopScroll();
    renderWorkshop();
    ensureCoInventor();
    syncWorkshopStage();
    // Future vision leads out of the briefing on every screen size. Never auto-switch
    // away from Future vision onto Assessment on short screens.
    const tab = state.sideTab || "vision";
    setSideTab(tab);
    if (prevScreen !== "workshop") {
      const openTutorNow = isLearningTutorSessionActive();
      setCoInventorCollapsed(!openTutorNow);
    }
    pathwayWorkshop?.syncWires?.();
    requestAnimationFrame(() => {
      ensureVision();
      const inBriefing = document.body.classList.contains("is-quest-briefing");
      if (!inBriefing) seedLearningVisionStill();
      if (roomBridge.isRoom()) scheduleRoomVisionRefresh({ immediate: true });
      else if (inBriefing) updateVision({ debounceMs: 160, prewarm: true });
      else updateVision({ immediate: true });
      pathwayWorkshop?.syncWires?.();
    });
  }
  if (id === "outcome") renderOutcome();
  if (id === "cloud") void loadForge();
  try {
    tutorialCtl?.refresh?.();
  } catch {
    /* tutorial not constructed yet */
  }
}

/* —— Global / mission select —— */
const SCENARIO_COUNT = 4;

function problemVisualUrl(globalId) {
  return `assets/problems/${globalId}.jpg`;
}

function shuffleCopy(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Home CTAs.
 * Start a Quest stays the catalog door. The quick-try button stays visible
 * and keeps the 90-second label after the player finishes it once.
 */
function renderTitleCtas() {
  const start = $("#btn-start");
  const choose = $("#btn-choose-theme");

  if (choose) {
    choose.hidden = false;
    choose.removeAttribute("hidden");
    choose.textContent = "Start a Quest →";
    choose.title = "Themes, Warmer Sun Quests, or Local Library";
    choose.classList.add("btn-primary");
    choose.classList.remove("btn-secondary");
  }
  const forgeBtn = $("#btn-cloud-forge");
  const showForge = isClerkSignedIn();
  if (forgeBtn) {
    forgeBtn.hidden = !showForge;
    if (showForge) forgeBtn.removeAttribute("hidden");
    else forgeBtn.setAttribute("hidden", "");
  }
  if (start) {
    start.hidden = true;
    start.setAttribute("hidden", "");
    start.setAttribute("aria-hidden", "true");
  }
  const tut = $("#btn-tutorial");
  if (tut) {
    const done = readTutorialDone();
    tut.hidden = false;
    tut.removeAttribute("hidden");
    tut.textContent = done ? "Try the 90-Second Quest again →" : "Try a 90-Second Quest →";
    tut.title = done
      ? "Walk the Paddy Step Wells Quest again. No typing."
      : "90-second Clean Water quest: the Paddy Step Wells. No typing.";
  }
}

function renderTitleMeta() {
  renderTitleCtas();
  void maybeOfferContinue();
  if (state.screen === "quest-log" && !forgePreview) void loadQuestLog();
  if (state.screen === "cloud" && !forgePreview) void loadForge();
  // Keep catalog warm for hub/lists
  void refreshHostedQuests({ silent: true }).then(() => {
    if (state.screen === "quest-hub") renderQuestHub();
    if (state.screen === "quest-catalog") renderQuestCatalog();
  });
  void refreshHostedTrends({ silent: true });
}

function questLogOutcomeLabel(outcome) {
  if (outcome === "hold") return "Held";
  if (outcome === "partial") return "Partial";
  if (outcome === "collapse") return "Collapsed";
  if (outcome === "abandon") return "Left";
  return "In play";
}

let askedForDisplayName = false;

function paintCloudLogin(login) {
  const el = $("#cloud-profile-login");
  if (!el) return;
  const line = formatClerkLoginLine(login);
  el.textContent = line;
  el.hidden = !line;
}

function closeCloudProfile() {
  $("#cloud-profile-backdrop")?.classList.remove("open");
}

function localPortfolioPayload() {
  try {
    return publicPortfolio(readLocalPortfolio(localStorage));
  } catch {
    return publicPortfolio(null);
  }
}

/**
 * Live Cloud already stores tech_ids on hold rows (the quest log).
 * Derive the toolkit from those so the profile does not depend on a
 * newer /api/me/profile.portfolio field.
 */
async function portfolioFromCloudHolds() {
  let runs = Array.isArray(state.questLogRuns) ? state.questLogRuns : [];
  if (isClerkSignedIn()) {
    try {
      const res = await apiFetch("/api/me/runs?outcome=hold&limit=100");
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.runs)) runs = data.runs;
    } catch {
      /* keep cached quest-log rows */
    }
  }
  return publicPortfolio(portfolioFromRuns(runs));
}

function syncPortfolioDevChrome() {
  const el = $("#cloud-portfolio-dev");
  if (!el) return;
  el.hidden = !state.developer;
  if (state.developer) el.removeAttribute("hidden");
}

function applyFullToolkitPreview() {
  try {
    seedFullToolkitPreview(localStorage);
  } catch {
    /* ignore */
  }
  paintCloudPortfolio(localPortfolioPayload());
}

async function clearFullToolkitPreview() {
  try {
    clearLocalPortfolio(localStorage);
  } catch {
    /* ignore */
  }
  paintCloudPortfolio(
    pickRicherPublicPortfolio(await portfolioFromCloudHolds(), publicPortfolio(null))
  );
  if (state.screen === "cloud" && !forgePreview) void loadForge();
}

function paintCloudPortfolio(portfolio) {
  const root = $("#cloud-profile-portfolio");
  const grid = $("#cloud-portfolio-grid");
  const progress = $("#cloud-portfolio-progress");
  const badge = $("#cloud-portfolio-achievement");
  const title = $("#cloud-portfolio-title");
  const lede = $("#cloud-portfolio-lede");
  const meter = $("#cloud-portfolio-meter");
  const fill = $("#cloud-portfolio-meter-fill");
  if (!root || !grid) return;
  const data =
    portfolio && Array.isArray(portfolio.categories) ? portfolio : localPortfolioPayload();
  root.hidden = false;
  root.removeAttribute("hidden");
  syncPortfolioDevChrome();
  const used = Number(data.usedCount) || 0;
  const total = Number(data.total) || 11;
  const done = Boolean(data.complete);
  root.classList.toggle("is-complete", done);
  if (title) title.textContent = done ? "Full toolkit" : "emTech toolkit";
  if (lede) {
    lede.hidden = done;
    if (!done) lede.removeAttribute("hidden");
  }
  if (progress) {
    progress.hidden = done;
    progress.textContent = done
      ? ""
      : used === 0
        ? "None forged yet — hold a quest with an invent on the pathway."
        : `${used} of ${total} forged`;
  }
  if (meter) {
    meter.hidden = done;
    meter.setAttribute("aria-valuenow", String(used));
    meter.setAttribute("aria-valuemax", String(total));
    if (fill) fill.style.width = `${Math.round((used / Math.max(1, total)) * 100)}%`;
  }
  grid.replaceChildren();
  for (const cat of data.categories || []) {
    const li = document.createElement("li");
    const on = Number(cat.uses) > 0;
    li.className = `cloud-portfolio-workshop${on ? " is-used" : ""}`;
    li.style.setProperty("--chip", cat.color || "#94a3b8");
    li.setAttribute(
      "title",
      on
        ? `${cat.name} · held on ${cat.uses} quest${cat.uses === 1 ? "" : "s"}`
        : `${cat.name} · not yet forged`
    );
    const face = document.createElement("span");
    face.className = "cloud-portfolio-chip-face";
    const icon = document.createElement("span");
    icon.className = "cloud-portfolio-icon";
    icon.setAttribute("aria-hidden", "true");
    const svg = portfolioIconSvg(cat.id);
    if (svg) icon.innerHTML = svg;
    else icon.textContent = cat.icon || "";
    const name = document.createElement("span");
    name.className = "cloud-portfolio-name";
    name.textContent = cat.name;
    face.append(icon, name);
    li.append(face);
    grid.append(li);
  }
  if (badge) {
    badge.hidden = !done;
    if (done) badge.removeAttribute("hidden");
  }
}

async function openCloudProfile(opts = {}) {
  $("#cloud-profile-backdrop")?.classList.add("open");
  const status = $("#cloud-profile-status");
  paintCloudLogin(null);
  paintCloudPortfolio(localPortfolioPayload());
  try {
    const res = await apiFetch("/api/me/profile");
    const data = await res.json().catch(() => ({}));
    const p = data.profile || {};
    setCloudProfileCache(p);
    paintCloudLogin(data.login);
    const fromHolds = await portfolioFromCloudHolds();
    paintCloudPortfolio(
      pickRicherPublicPortfolio(localPortfolioPayload(), data.portfolio, fromHolds)
    );
    const u = $("#cloud-profile-username");
    const d = $("#cloud-profile-display");
    const b = $("#cloud-profile-bio");
    const pub = $("#cloud-profile-public");
    if (u) u.value = p.username || "";
    if (d) d.value = p.displayName || "";
    if (b) b.value = p.bio || "";
    if (pub) pub.checked = Boolean(p.isPublic);
    const hide = $("#cloud-profile-hide-email");
    if (hide) hide.checked = p.hideEmail !== false;
    if (opts.requireName || data.needsDisplayName) {
      if (status) {
        status.textContent = "Pick a display name before you appear on leaderboards.";
      }
    } else if (status) {
      status.textContent = "";
    }
  } catch {
    paintCloudLogin(null);
  }
}

async function maybePromptDisplayName() {
  if (!isClerkSignedIn()) {
    askedForDisplayName = false;
    return;
  }
  const screen = state.screen;
  if (screen !== "title" && screen !== "outcome") return;
  if (askedForDisplayName) return;
  try {
    const res = await apiFetch("/api/me/profile");
    const data = await res.json().catch(() => ({}));
    setCloudProfileCache(data.profile || null);
    if (!data.needsDisplayName) return;
    askedForDisplayName = true;
    await openCloudProfile({ requireName: true });
  } catch {
    /* ignore */
  }
}

async function saveCloudProfile() {
  const status = $("#cloud-profile-status");
  const display = String($("#cloud-profile-display")?.value || "").trim();
  if (!display) {
    if (status) status.textContent = "Pick a display name before you appear on leaderboards.";
    return;
  }
  const pub = Boolean($("#cloud-profile-public")?.checked);
  const username = String($("#cloud-profile-username")?.value || "").trim();
  if (pub && !username) {
    if (status) status.textContent = "A username is required for a public inventor page.";
    return;
  }
  try {
    const res = await apiFetch("/api/me/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        displayName: display,
        bio: $("#cloud-profile-bio")?.value || "",
        public: pub,
        hideEmail: Boolean($("#cloud-profile-hide-email")?.checked),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setCloudProfileCache(data.profile || null);
      refreshAccountChip();
      const nameEl = $("#cloud-forge-name");
      if (nameEl && state.screen === "cloud") nameEl.textContent = data.profile?.displayName || display;
    }
    if (status) {
      status.textContent = res.ok
        ? "Saved. Still hidden unless you turn on Public."
        : data.error === "username_taken"
          ? "That username is taken."
          : data.error === "display_name_required"
            ? "Pick a display name before you appear on leaderboards."
            : data.error === "invalid_username"
              ? pub
                ? "A username is required for a public inventor page."
                : "Username must be 3–24 letters, numbers, or underscores."
              : data.error === "invalid_name"
                ? "Display name cannot include an email."
                : "Could not save profile.";
    }
  } catch {
    if (status) status.textContent = "Could not save profile.";
  }
}

let forgePreview = false;
let forgeEmpty = false;
let boardReturn = "title";
let questLogReturn = "title";

const BADGE_ORDER = [
  "held_pathway",
  "first_friends_hold",
  "sponsored_spotlight",
  "four_challengers",
  "converter_dock",
  "full_toolkit",
  "founding",
  "invent_night_2026",
  "streak_3",
  "streak_7",
  "streak_30",
];

const FORGE_BADGE_DEFS = [
  { code: "held_pathway", title: "Pathway holds", blurb: "You held a pathway before the place fell." },
  { code: "first_friends_hold", title: "Held it together", blurb: "A Friends invent that held." },
  { code: "sponsored_spotlight", title: "Named invent", blurb: "You invented on a sponsored spotlight." },
  { code: "four_challengers", title: "All four questions", blurb: "Summoned all four challengers on a held pathway." },
  { code: "converter_dock", title: "Bits to atoms", blurb: "Used a converter to dock bits to atoms." },
  { code: "full_toolkit", title: "Full toolkit", blurb: "You held pathways using every main emTech." },
  { code: "founding", title: "Founding inventor", blurb: "Among the first Cloud accounts." },
  { code: "invent_night_2026", title: "Invent Night 2026", blurb: "Showed up for Invent Night." },
  { code: "streak_3", title: "Three days", blurb: "Held a pathway three days in a row." },
  { code: "streak_7", title: "Seven days", blurb: "Held a pathway seven days in a row." },
  { code: "streak_30", title: "Thirty days", blurb: "Held a pathway thirty days in a row." },
];

function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function editionNo(rank) {
  const n = Number(rank);
  if (!Number.isFinite(n) || n <= 0) return "No. ----";
  return `No. ${String(Math.trunc(n)).padStart(4, "0")}`;
}

function appendPlateTicks(el) {
  for (const pos of ["tl", "tr", "bl", "br"]) {
    const tick = document.createElement("span");
    tick.className = `ff-tick ${pos}`;
    tick.setAttribute("aria-hidden", "true");
    el.appendChild(tick);
  }
}

function appendPlateSheen(el) {
  const sheen = document.createElement("span");
  sheen.className = "ff-sheen";
  sheen.setAttribute("aria-hidden", "true");
  el.appendChild(sheen);
}

function streakLabel(n) {
  const c = Number(n) || 0;
  if (c <= 0) return "No streak yet";
  if (c === 1) return "1 day";
  return `${c} days`;
}

function outcomePipClass(outcome) {
  if (outcome === "hold") return "";
  if (outcome === "partial") return "is-partial";
  return "is-dim";
}

function starMarks(stars) {
  const n = Math.max(0, Math.min(5, Math.trunc(Number(stars) || 0)));
  return n ? "★".repeat(n) : "";
}

function orderedBadges(achievements, catalog) {
  const all = new Map();
  for (const a of catalog || []) all.set(a.code, { ...a, unlocked: false });
  for (const a of achievements || []) all.set(a.code, { ...a, unlocked: true });
  const out = [];
  for (const code of BADGE_ORDER) {
    if (!all.has(code)) continue;
    out.push(all.get(code));
    all.delete(code);
  }
  for (const a of all.values()) out.push(a);
  return out;
}

function forgeFixture() {
  const locked = FORGE_BADGE_DEFS.filter((d) => d.code !== "held_pathway" && d.code !== "streak_3");
  if (forgeEmpty) {
    return {
      name: "Ada Forge",
      streak: { current: 0, best: 0, today: false, days: [false, false, false, false, false, false, false] },
      you: null,
      board: [],
      runs: [],
      achievements: [],
      catalog: FORGE_BADGE_DEFS,
    };
  }
  return {
    name: "Ada Forge",
    streak: {
      current: 3,
      best: 5,
      today: true,
      days: [false, true, true, false, true, true, true],
    },
    you: { rank: 2, score: 4.5, quests: 6, displayName: "Ada Forge" },
    board: [
      {
        rank: 1,
        displayName: "Nia Okonkwo",
        score: 6.2,
        quests: 8,
        pathwayText: "A cooler ward that shares the night shift before the float pool runs out.",
      },
      {
        rank: 2,
        displayName: "Ada Forge",
        score: 4.5,
        quests: 6,
        stillSrc: "assets/problems/water.jpg",
        pathwayText: "Step wells that keep a dry week from emptying the village tap.",
      },
      { rank: 3, displayName: "Jules Maren", score: 3.1, quests: 4 },
    ],
    runs: [
      { place: "Paddy Step Wells", outcome: "hold", kind: "lesson", yearReached: 2031, stars: 3 },
      { place: "Saltreed Ridge", outcome: "partial", kind: "theme", yearReached: 2034, stars: 2 },
      { place: "Kettle Ford", outcome: "hold", kind: "friends", yearReached: 2029, stars: 3 },
    ],
    achievements: FORGE_BADGE_DEFS.filter((d) => d.code === "held_pathway" || d.code === "streak_3"),
    catalog: locked,
  };
}

function paintStreakRail(streak) {
  const rail = $("#cloud-forge-rail");
  const label = $("#cloud-forge-streak");
  const bestEl = $("#cloud-forge-best");
  if (label) label.textContent = streakLabel(streak?.current);
  if (bestEl) {
    const best = Number(streak?.best) || 0;
    const current = Number(streak?.current) || 0;
    const show = best > current && best > 0;
    bestEl.hidden = !show;
    bestEl.textContent = show ? `Best ${best} ${best === 1 ? "day" : "days"}` : "";
    if (show) bestEl.removeAttribute("hidden");
  }
  if (!rail) return;
  rail.replaceChildren();
  const days =
    Array.isArray(streak?.days) && streak.days.length === 7
      ? streak.days
      : [false, false, false, false, false, false, false];
  days.forEach((on, i) => {
    const li = document.createElement("li");
    if (on) li.className = "is-on";
    const ago = 6 - i;
    li.title = ago === 0 ? "Today" : ago === 1 ? "Yesterday" : `${ago} days ago`;
    rail.appendChild(li);
  });
}

function paintBadgeCabinet(achievements, catalog) {
  const list = $("#cloud-forge-badges");
  if (!list) return;
  list.replaceChildren();
  for (const b of orderedBadges(achievements, catalog)) {
    const li = document.createElement("li");
    li.className = `ff-plate ff-badge${b.unlocked ? "" : " is-locked"}`;
    appendPlateTicks(li);
    if (b.unlocked) appendPlateSheen(li);
    const eye = document.createElement("p");
    eye.className = "ff-eyebrow";
    const pip = document.createElement("span");
    pip.className = `ff-pip${b.unlocked ? "" : " is-dim"}`;
    pip.setAttribute("aria-hidden", "true");
    eye.append(pip, document.createTextNode(b.unlocked ? "Earned" : "Locked"));
    const title = document.createElement("h3");
    title.textContent = b.title || b.code || "Badge";
    const blurb = document.createElement("p");
    blurb.textContent = b.blurb || "";
    li.append(eye, title, blurb);
    list.appendChild(li);
  }
}

function logPlate(run) {
  const li = document.createElement("li");
  li.className = "ff-plate ff-log-row";
  appendPlateTicks(li);
  const eye = document.createElement("p");
  eye.className = "ff-eyebrow";
  const pip = document.createElement("span");
  pip.className = `ff-pip ${outcomePipClass(run?.outcome)}`.trim();
  pip.setAttribute("aria-hidden", "true");
  eye.append(pip, document.createTextNode(questLogOutcomeLabel(run?.outcome)));
  const title = document.createElement("p");
  title.className = "quest-log-item-title";
  title.textContent = run?.place || run?.questId || "Quest";
  const meta = document.createElement("p");
  meta.className = "ff-log-meta";
  const bits = [
    run?.kind || null,
    run?.yearReached != null ? `year ${run.yearReached}` : null,
    starMarks(run?.stars),
  ].filter(Boolean);
  meta.textContent = bits.join(" · ");
  li.append(eye, title, meta);
  return li;
}

function boardPlate(row, opts = {}) {
  const players = Boolean(opts.players);
  const li = document.createElement("li");
  const rank = Number(row?.rank) || 0;
  const yours = Boolean(opts.yours);
  li.className = `ff-plate ff-board-row${yours ? " is-you" : ""}`;
  if (rank > 0 && rank <= 3) {
    appendPlateTicks(li);
    appendPlateSheen(li);
  }
  const head = document.createElement("div");
  head.className = "ff-board-head";
  const edition = document.createElement("span");
  edition.className = "ff-edition";
  edition.textContent = editionNo(rank);
  const name = document.createElement("strong");
  name.textContent = row?.displayName || "Inventor";
  const score = document.createElement("span");
  score.className = "ff-board-score";
  if (players) {
    const n = Number(row?.quests) || 0;
    score.textContent = `${formatBoardScore(row)} · ${n} quest${n === 1 ? "" : "s"}`;
  } else {
    score.textContent = `${formatBoardScore(row)} · ${row?.stars ?? 0}★ / ${row?.years || "?"}y · ${row?.waits ?? 0} waits`;
  }
  head.append(edition, name, score);
  li.appendChild(head);
  const stillSrc = row?.stillSrc || (!players ? stillUrlForRow(opts.questId, row) : "");
  if (stillSrc) {
    const mat = document.createElement("div");
    mat.className = "ff-mat";
    const img = document.createElement("img");
    img.alt = `Vision still, ${row?.displayName || "inventor"}`;
    mat.appendChild(img);
    li.appendChild(mat);
    if (row?.stillSrc) {
      img.src = row.stillSrc;
    } else {
      void apiFetch(stillSrc)
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || !img.isConnected) return;
          img.src = URL.createObjectURL(blob);
        })
        .catch(() => {});
    }
  }
  if (row?.pathwayText) {
    const p = document.createElement("p");
    p.className = "ff-writeup";
    p.textContent = row.pathwayText;
    li.appendChild(p);
  }
  return li;
}

function paintBoardPlates(list, rows, opts = {}) {
  if (!list) return;
  list.replaceChildren();
  const top = Array.isArray(rows) ? rows : [];
  const limit = Number(opts.limit) || top.length;
  const you = opts.you || null;
  for (const row of top.slice(0, limit)) {
    const yours =
      you &&
      !you.needsDisplayName &&
      Number(you.rank) === Number(row.rank) &&
      (you.displayName || "") === (row.displayName || "");
    list.appendChild(boardPlate(row, { ...opts, yours }));
  }
}

function paintForge(data) {
  const nameEl = $("#cloud-forge-name");
  if (nameEl) nameEl.textContent = data?.name || "Inventor";
  paintStreakRail(data?.streak);
  const rankEl = $("#cloud-forge-rank");
  if (rankEl) {
    const you = data?.you;
    if (you?.needsDisplayName) {
      rankEl.textContent = "Pick a display name to appear on the leaderboard.";
    } else if (you?.rank) {
      rankEl.textContent = `You are ${editionNo(you.rank)} on the leaderboard.`;
    } else {
      rankEl.textContent = "";
    }
  }
  const emptyBtn = $("#btn-cloud-forge-empty");
  if (emptyBtn) {
    emptyBtn.hidden = !forgePreview;
    emptyBtn.textContent = forgeEmpty ? "Preview a forge" : "Preview empty";
    if (forgePreview) emptyBtn.removeAttribute("hidden");
  }
  paintBadgeCabinet(data?.achievements, data?.catalog);
  const board = $("#cloud-forge-board");
  const boardEmpty = $("#cloud-forge-board-empty");
  const top = Array.isArray(data?.board) ? data.board : [];
  if (boardEmpty) {
    boardEmpty.hidden = top.length > 0;
    if (!top.length) boardEmpty.removeAttribute("hidden");
  }
  paintBoardPlates(board, top, { players: true, you: data?.you, limit: 3 });
  const recent = $("#cloud-forge-recent");
  const recentEmpty = $("#cloud-forge-recent-empty");
  const runs = (Array.isArray(data?.runs) ? data.runs : []).filter(
    (r) => r?.outcome === "hold" || r?.outcome === "partial"
  );
  if (recentEmpty) {
    recentEmpty.hidden = runs.length > 0;
    if (!runs.length) recentEmpty.removeAttribute("hidden");
  }
  if (recent) {
    recent.replaceChildren();
    for (const run of runs.slice(0, 3)) recent.appendChild(logPlate(run));
  }
}

async function loadForge() {
  if (forgePreview) {
    const fx = forgeFixture();
    paintForge(fx);
    const toolkitHash = String(location.hash || "") === "#ff-preview-toolkit";
    paintCloudPortfolio(
      toolkitHash
        ? localPortfolioPayload()
        : forgeEmpty
          ? publicPortfolio(null)
          : publicPortfolio({ uses: { ai: 2, robots: 1, energy: 1 } })
    );
    return;
  }
  if (!isClerkSignedIn()) {
    showScreen("title");
    return;
  }
  refreshAiUsage(apiFetch).catch(() => {});
  const tz = encodeURIComponent(browserTimeZone());
  let achievements = [];
  let catalog = [];
  let streak = null;
  let name = "Inventor";
  let you = null;
  let board = [];
  let runs = [];
  let portfolio = null;
  try {
    const [aRes, pRes, bRes, rRes] = await Promise.all([
      apiFetch(`/api/me/achievements?tz=${tz}`),
      apiFetch("/api/me/profile"),
      apiFetch("/api/board"),
      apiFetch("/api/me/runs?limit=12"),
    ]);
    const aData = await aRes.json().catch(() => ({}));
    const pData = await pRes.json().catch(() => ({}));
    const bData = await bRes.json().catch(() => ({}));
    const rData = await rRes.json().catch(() => ({}));
    if (aRes.ok) {
      achievements = Array.isArray(aData.achievements) ? aData.achievements : [];
      catalog = Array.isArray(aData.catalog) ? aData.catalog : [];
      streak = aData.streak || null;
    }
    if (pRes.ok) {
      setCloudProfileCache(pData.profile || null);
      name = pData.profile?.displayName || "Inventor";
      portfolio = pData.portfolio || null;
    }
    if (bRes.ok) {
      board = Array.isArray(bData.top) ? bData.top : [];
      you = bData.you || null;
    }
    if (rRes.ok) runs = Array.isArray(rData.runs) ? rData.runs : [];
  } catch {
    /* paint whatever arrived */
  }
  paintForge({ name, streak, you, board, runs, achievements, catalog });
  const fromHolds = await portfolioFromCloudHolds();
  paintCloudPortfolio(pickRicherPublicPortfolio(localPortfolioPayload(), portfolio, fromHolds));
}

function openForge() {
  showScreen("cloud");
}

function openQuestLog() {
  questLogReturn = state.screen === "cloud" ? "cloud" : questLogReturn || "title";
  showScreen("quest-log");
  if (forgePreview) {
    state.questLogRuns = forgeFixture().runs;
    renderQuestLog();
    return;
  }
  void loadQuestLog();
}

async function loadQuestLog() {
  const list = $("#quest-log-list");
  const empty = $("#quest-log-empty");
  if (!isClerkSignedIn()) {
    if (list) list.replaceChildren();
    if (empty) {
      empty.hidden = false;
      empty.textContent = "Sign in to keep a quest log across devices.";
    }
    return;
  }
  const params = new URLSearchParams();
  if (state.questLogFilter.kind) params.set("kind", state.questLogFilter.kind);
  if (state.questLogFilter.outcome) params.set("outcome", state.questLogFilter.outcome);
  const q = params.toString();
  try {
    const res = await apiFetch(q ? `/api/me/runs?${q}` : "/api/me/runs");
    const data = await res.json().catch(() => ({}));
    state.questLogRuns = res.ok && Array.isArray(data.runs) ? data.runs : [];
  } catch {
    state.questLogRuns = [];
  }
  renderQuestLog();
}

function renderQuestLog() {
  const list = $("#quest-log-list");
  const empty = $("#quest-log-empty");
  const bar = $("#quest-log-filters");
  if (bar) {
    bar.querySelectorAll("[data-log-filter], [data-log-kind]").forEach((btn) => {
      const f = btn.getAttribute("data-log-filter");
      const k = btn.getAttribute("data-log-kind");
      const on =
        (f === "all" && !state.questLogFilter.outcome && !state.questLogFilter.kind) ||
        (f && f !== "all" && state.questLogFilter.outcome === f) ||
        (k && state.questLogFilter.kind === k);
      btn.classList.toggle("is-on", Boolean(on));
    });
  }
  if (!list) return;
  list.replaceChildren();
  let runs = state.questLogRuns || [];
  if (forgePreview) {
    if (state.questLogFilter?.outcome) {
      runs = runs.filter((r) => r.outcome === state.questLogFilter.outcome);
    }
    if (state.questLogFilter?.kind) {
      runs = runs.filter((r) => r.kind === state.questLogFilter.kind);
    }
  }
  const back = $("#btn-quest-log-back");
  if (back) back.textContent = questLogReturn === "cloud" ? "← Forge" : "← Home";
  if (empty) {
    empty.hidden = runs.length > 0;
    empty.textContent = runs.length ? "" : "No quests on this account yet.";
    empty.classList.toggle("ff-plate", runs.length === 0);
    empty.classList.toggle("is-empty", runs.length === 0);
  }
  for (const run of runs) list.appendChild(logPlate(run));
}

function currentPathwaySummary() {
  return summarizePathwayForBoard(state.pathwayBoard, {
    place: state.mission?.place || "",
    year: state.outcome?.year ?? state.year,
    techTitle: (id) => techById(id)?.name || id,
  });
}

function paintOutcomePathway(m, o) {
  const wrap = $("#outcome-pathway");
  const textEl = $("#outcome-pathway-text");
  const rankEl = $("#outcome-board-rank");
  if (!wrap || !textEl) return;
  const held = o?.kind === "win" || o?.kind === "partial" || o?.kind === "hold";
  const sum = held ? currentPathwaySummary() : { text: "" };
  if (!sum.text) {
    wrap.hidden = true;
    textEl.textContent = "";
    if (rankEl) {
      rankEl.hidden = true;
      rankEl.textContent = "";
    }
    return;
  }
  wrap.hidden = false;
  wrap.removeAttribute("hidden");
  textEl.textContent = sum.text;
  if (rankEl) {
    rankEl.hidden = true;
    rankEl.textContent = "";
  }
}

async function visionStillBlob() {
  const live = collectVisionForShare();
  const url = live.url;
  if (!url) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (!blob || blob.size < 32 || blob.size > 1_500_000) return null;
    return blob;
  } catch {
    return null;
  }
}

async function submitQuestBoardIfCounted(run) {
  const questId = String(run?.questId || state.mission?.id || "");
  if (!questHasLeaderboard(questId) || !isClerkSignedIn()) return;
  if (run?.outcome !== "hold" && run?.outcome !== "partial") return;
  const runId = run.id || state.cloudRunId;
  if (!runId) return;
  const sum = currentPathwaySummary();
  try {
    const res = await apiFetch(`/api/me/quests/${encodeURIComponent(questId)}/score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        runId,
        questId,
        pathwayText: sum.text,
        stack: sum.stack,
        place: run.place || state.mission?.place || "",
      }),
    });
    const data = await res.json().catch(() => ({}));
    const rankEl = $("#outcome-board-rank");
    if (data.error === "display_name_required") {
      if (rankEl) {
        rankEl.hidden = false;
        rankEl.removeAttribute("hidden");
        rankEl.textContent = "Pick a display name to appear on this quest’s leaderboard.";
      }
      await openCloudProfile({ requireName: true });
      return;
    }
    if (res.ok && data.rank && rankEl) {
      rankEl.hidden = false;
      rankEl.removeAttribute("hidden");
      rankEl.textContent = `You are #${data.rank} on this quest.`;
    }
    if (res.ok && data.inTopStills) {
      const blob = await visionStillBlob();
      if (blob) {
        await apiFetch(`/api/me/quests/${encodeURIComponent(questId)}/still`, {
          method: "PUT",
          headers: { "Content-Type": blob.type || "image/jpeg" },
          body: blob,
        });
      }
    }
  } catch {
    /* board is optional */
  }
}

async function loadDailyBoard() {
  const players = state.boardKind === "players";
  const qid = state.boardQuestId;
  if (!players && !qid) {
    showScreen("title");
    return;
  }
  try {
    const url = players ? "/api/board" : `/api/board/${encodeURIComponent(qid)}`;
    const res = await apiFetch(url);
    const data = await res.json().catch(() => ({}));
    state.dailyBoard = res.ok ? data : { top: [], you: null };
    if (res.ok && data.questId) state.boardQuestId = data.questId;
  } catch {
    state.dailyBoard = { top: [], you: null };
  }
  renderDailyBoard();
}

function openPlayersBoard() {
  boardReturn = state.screen === "cloud" ? "cloud" : "title";
  state.boardKind = "players";
  state.boardQuestId = null;
  showScreen("daily-board");
  if (forgePreview) {
    const fx = forgeFixture();
    state.dailyBoard = { kind: "players", top: fx.board, you: fx.you };
    renderDailyBoard();
    return;
  }
  void loadDailyBoard();
}

function openQuestBoard(questId) {
  if (!questHasLeaderboard(questId)) {
    flashToast("This quest has no leaderboard.");
    return;
  }
  state.boardKind = "quest";
  state.boardQuestId = String(questId);
  showScreen("daily-board");
  void loadDailyBoard();
}

function formatBoardScore(row) {
  const s = Number(row?.score);
  if (!Number.isFinite(s)) return "0";
  return String(Math.round(s * 1000) / 1000);
}

function stillUrlForRow(questId, row) {
  const uid = row?.clerkUserId;
  if (!questId || !uid || !row.hasStill) return "";
  return `/api/board/${encodeURIComponent(questId)}/still/${encodeURIComponent(uid)}`;
}

function renderDailyBoard() {
  const list = $("#daily-board-list");
  const youEl = $("#daily-board-you");
  const empty = $("#daily-board-empty");
  const dateEl = $("#daily-board-date");
  const titleEl = $("#daily-board-title");
  const blurbEl = $("#daily-board-blurb");
  const back = $("#btn-daily-board-back");
  const data = state.dailyBoard || {};
  const players = state.boardKind === "players" || data.kind === "players";
  const questId = data.questId || state.boardQuestId || "";
  if (titleEl) titleEl.textContent = players ? "Leaderboard" : data.title || data.place || "Leaderboard";
  if (blurbEl) {
    if (players) {
      blurbEl.textContent =
        "Top 10 inventors. Each person’s score is the sum of their quest scores (★ ÷ years from that quest’s present).";
    } else {
      blurbEl.textContent = data.place
        ? `Top 10 in ${data.place}. Score is ★ of the hold ÷ years from the quest’s present. Waits break ties.`
        : "Top 10. Score is ★ of the hold ÷ years from the quest’s present. Waits break ties.";
    }
  }
  if (dateEl) dateEl.textContent = players ? "" : data.place && data.title ? data.place : "";
  if (back) {
    back.textContent = players ? (boardReturn === "cloud" ? "← Forge" : "← Home") : "← Quests";
  }

  const top = Array.isArray(data.top) ? data.top : [];
  const youInTop =
    data.you &&
    !data.you.needsDisplayName &&
    top.some((row) => Number(row.rank) === Number(data.you.rank));
  if (youEl) {
    if (data.you && !youInTop) {
      youEl.hidden = false;
      youEl.removeAttribute("hidden");
      youEl.className = "ff-plate ff-log-row";
      youEl.textContent = data.you.needsDisplayName
        ? "Pick a display name to appear on this board."
        : `You · ${editionNo(data.you.rank)} · ${formatBoardScore(data.you)}`;
    } else {
      youEl.hidden = true;
      youEl.textContent = "";
    }
  }

  if (!list) return;
  list.hidden = false;
  if (empty) {
    empty.hidden = top.length > 0;
    empty.textContent = top.length ? "" : "No holds yet.";
    empty.classList.toggle("ff-plate", top.length === 0);
    empty.classList.toggle("is-empty", top.length === 0);
  }
  paintBoardPlates(list, top, {
    players,
    questId,
    you: data.you,
  });
}

/**
 * Load quests: Local Library and Warmer Sun Quests.
 * @param {{ silent?: boolean, force?: boolean }} [opts]
 */
async function refreshHostedQuests(opts = {}) {
  try {
    const url = opts.force ? "/api/quests?refresh=1" : "/api/quests";
    const res = await apiFetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      if (!opts.silent) flashToast("Could not load Quests catalog.");
      state.hostedQuests = [];
      state.localHostedQuests = [];
      state.remoteQuests = [];
      state.remoteQuestsOk = false;
      state.hostedQuestsLoaded = true;
      return [];
    }
    const local = Array.isArray(data.local)
      ? data.local
      : Array.isArray(data.quests)
        ? data.quests.filter((q) => q?.mission?.source !== "remote" && q?.source !== "remote")
        : [];
    const remote = Array.isArray(data.remote) ? data.remote : [];
    state.localHostedQuests = local;
    state.remoteQuests = remote;
    state.hostedQuests = Array.isArray(data.quests) ? data.quests : [...local, ...remote];
    state.hostedQuestsDir = String(data.dir || "quests");
    state.remoteQuestsUrl = data.remoteUrl ?? null;
    state.remoteQuestsOk = data.remoteOk !== false;
    state.hostedQuestsLoaded = true;
    if (!opts.silent && data.remoteUrl && data.remoteOk === false) {
      flashToast("Could not refresh Warmer Sun Quests.");
    } else if (opts.force && !opts.silent) {
      const n = state.hostedQuests.length;
      flashToast(
        `Quests refreshed — ${n} tile${n === 1 ? "" : "s"}${
          data.remoteCached ? " (cached)" : ""
        }.`
      );
    }
    return state.hostedQuests;
  } catch {
    if (!opts.silent) flashToast("Could not reach /api/quests.");
    state.hostedQuests = [];
    state.localHostedQuests = [];
    state.remoteQuests = [];
    state.remoteQuestsOk = false;
    state.hostedQuestsLoaded = true;
    return [];
  }
}

/**
 * Load capability trends from warmersun catalog (GET /api/trends).
 * @param {{ silent?: boolean, force?: boolean }} [opts]
 */
async function refreshHostedTrends(opts = {}) {
  try {
    const url = opts.force ? "/api/trends?refresh=1" : "/api/trends";
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      if (!opts.silent) flashToast("Could not load capability trends.");
      state.hostedTrendsOk = false;
      state.hostedTrendsLoaded = true;
      return [];
    }
    if (data.remoteOk !== false || (Array.isArray(data.trends) && data.trends.length)) {
      state.hostedTrends = Array.isArray(data.trends) ? data.trends : [];
    }
    state.hostedTrendsUrl = data.url ?? null;
    state.hostedTrendsOk = data.remoteOk !== false;
    state.hostedTrendsLoaded = true;
    if (_waitConfirmCtx) syncWaitTrendCharts();
    return state.hostedTrends;
  } catch {
    if (!opts.silent) flashToast("Could not reach /api/trends.");
    state.hostedTrendsOk = false;
    state.hostedTrendsLoaded = true;
    return [];
  } finally {
    syncCapabilityExplorer();
    if (state.screen === "workshop") pathwayWorkshop?.paint?.();
  }
}



/**
 * Invent-screen module progress bar: Learning catalog lessons only.
 * Theme / sponsored / ordinary library quests never show this chrome.
 * Requires the explicit quest-tile flag — do not infer from stray module/lesson fields.
 * @param {object|null|undefined} m
 */
function shouldShowInventLessonProgress(m) {
  if (!m || typeof m !== "object") return false;
  if (m.isLearningModule !== true) return false;
  const title = typeof m.module === "string" ? m.module.trim() : "";
  const total = Number(m.totalLessons);
  const lesson = Number(m.lesson);
  const hasTotal = Number.isFinite(total) && total >= 1;
  const hasLesson = Number.isFinite(lesson) && lesson >= 1;
  return Boolean(title || hasTotal || hasLesson);
}

/**
 * Hide invent lesson progress chrome (theme / sponsored / non-learning quests).
 * @param {HTMLElement|null} [el]
 */
function hideInventLessonProgress(el) {
  const progressEl = el || $("#ws-lesson-progress");
  if (!progressEl) return;
  progressEl.hidden = true;
  progressEl.setAttribute("hidden", "");
  progressEl.style.display = "none";
  progressEl.innerHTML = "";
}



/**
 * Normalize a catalog API entry into a hub entry.
 * @param {object} e
 * @param {"remote"|"hosted"|"imported"} source
 * @param {{ canRemove?: boolean }} [opts]
 */
function catalogEntryFromApi(e, source, opts = {}) {
  if (isModuleEntry(e) || e?.kind === "module") {
    const id = String(e.id || e.tile?.id || "");
    if (!id) return null;
    return {
      ...e,
      id,
      kind: "module",
      source: source || e.source || "hosted",
      canRemove: Boolean(opts.canRemove),
      mission: null,
      title: e.title || e.tile?.title || "Module",
      summary: e.summary || e.tile?.summary || "",
      globalId: e.globalId || e.tile?.globalId,
      spotlightTechId: e.spotlightTechId || e.tile?.spotlight?.techId || null,
      lessons: Array.isArray(e.lessons) ? e.lessons : e.tile?.lessons || [],
      module: e.module || e.tile?.module || e.title,
      overviewMd: e.overviewMd || e.tile?.overviewMd || "",
      coverImageUrl: e.coverImageUrl || e.tile?.coverImageUrl || "",
      sponsorName: e.sponsorName || e.tile?.sponsorName || "",
      sponsorBanner: e.sponsorBanner || e.tile?.sponsorBanner || "",
      isLearningModule: true,
      tile: e.tile && typeof e.tile === "object" ? e.tile : null,
      file: e.file ? String(e.file) : null,
      remoteUrl: e.remoteUrl ? String(e.remoteUrl) : null,
    };
  }
  if (!e?.mission) {
    return lockedCatalogHubEntry(e, source, opts);
  }
  const id = String(e.id || e.mission.id || "");
  if (!id) return null;
  const globalId = e.globalId || e.mission.globalId;
  const mission = normalizeMission(
    {
      ...e.mission,
      focus: e.mission.focus || e.focus,
      character: e.mission.character || e.character,
      source: source || e.mission.source || "hosted",
    },
    globalId
  );
  const access = e.access || e.mission.access || mission.access;
  const entitlement = e.entitlement || e.mission.entitlement || "";
  const sponsorName = e.sponsorName || mission.sponsorName || "";
  return {
    id,
    kind: "quest",
    source: source || mission.source,
    mission,
    title: e.title || mission.title || "Quest",
    place: e.place || mission.place || "",
    globalId: mission.globalId || globalId,
    summary: e.summary || "",
    spotlightTechId: e.spotlightTechId || mission.spotlight?.techId || null,
    canRemove: Boolean(opts.canRemove),
    tile: e.tile && typeof e.tile === "object" ? e.tile : null,
    file: e.file ? String(e.file) : null,
    remoteUrl: e.remoteUrl ? String(e.remoteUrl) : null,
    ...(access ? { access } : {}),
    ...(entitlement ? { entitlement } : {}),
    ...(sponsorName ? { sponsorName } : {}),
    ...(e.companion && !mission.companion ? { companion: e.companion } : {}),
  };
}

/**
 * Build hub entries.
 * Warmer Sun Quests come from remote; Local Library from local folder + import.
 * @returns {{
 *   remote: object[],
 *   local: object[],
 *   imported: object[],
 * }}
 */
function collectCatalogBuckets() {
  /** @type {object[]} */
  const remote = [];
  /** @type {object[]} */
  const local = [];
  /** @type {object[]} */
  const imported = [];
  const seenRemote = new Set();
  const seenLocal = new Set();

  for (const e of state.remoteQuests || []) {
    const entry = catalogEntryFromApi(e, "remote");
    if (!entry || seenRemote.has(entry.id)) continue;
    seenRemote.add(entry.id);
    remote.push(entry);
  }

  for (const e of state.localHostedQuests || []) {
    const entry = catalogEntryFromApi(e, "hosted");
    if (!entry || seenLocal.has(entry.id)) continue;
    seenLocal.add(entry.id);
    local.push(entry);
  }

  for (const e of loadQuestLibrary()) {
    if (e?.kind === "module" || e?.tile?.kind === "module") {
      const rec =
        e.tile && typeof e.tile === "object"
          ? catalogRecordFromValidated(
              { ok: true, tile: e.tile, mission: null, kind: "module" },
              { canRemove: true, source: "imported" }
            )
          : catalogEntryFromApi({ ...e, kind: "module" }, "imported", {
              canRemove: true,
            });
      const id = String(rec?.id || "");
      if (!id || seenLocal.has(id)) continue;
      seenLocal.add(id);
      imported.push({ ...rec, canRemove: true, source: "imported" });
      continue;
    }
    if (!e?.mission) continue;
    const id = String(e.id || e.mission.id || "");
    if (!id || seenLocal.has(id)) continue;
    seenLocal.add(id);
    const mission = normalizeMission(
      { ...e.mission, source: "imported" },
      e.mission.globalId
    );
    imported.push({
      id,
      kind: "quest",
      source: "imported",
      mission,
      title: mission.title || "Quest",
      place: mission.place || "",
      globalId: mission.globalId,
      summary: e.tile?.summary || mission.summary || "",
      spotlightTechId: mission.spotlight?.techId || null,
      canRemove: true,
      tile: e.tile && typeof e.tile === "object" ? e.tile : null,
      file: null,
      remoteUrl: null,
    });
  }

  return { remote, local, imported };
}

function partitionCatalogQuests() {
  return partitionCatalogBuckets(collectCatalogBuckets());
}

function allLearningCatalogEntries() {
  return partitionCatalogQuests().all.filter(isLearningEntry);
}

function catalogNeedsAccount(entry) {
  return catalogEntryNeedsAccount(entry, { clerkReady: isClerkReady() });
}

/**
 * @param {string} [msg]
 * @param {{ sameTab?: boolean }} [opts]
 */
function promptCloudSignIn(msg, opts = {}) {
  flashToast(msg || "Sign in to continue.");
  openCloudSignIn(opts);
}

async function fetchFullQuestTile(id, opts = {}) {
  if (!id) return null;
  try {
    const suffix = opts.packageRef ? `?revision=${encodeURIComponent(opts.packageRef.revision)}` : "";
    const res = await apiFetch(`/api/quests/${encodeURIComponent(id)}${suffix}`);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (isClerkSignedIn()) {
        hostedPlanUnavailable(true);
        return null;
      }
      if (opts.keepUrl) {
        if (deepLinkHold !== "sign_in_required") {
          deepLinkHold = "sign_in_required";
          promptCloudSignIn("Sign in to open this quest.", { sameTab: true });
        }
      } else {
        promptCloudSignIn("Sign in to open this lesson.");
      }
      return null;
    }
    if (res.status === 402) {
      const contentDenied = data.error !== "subscription_required";
      if (data.subscribeUrl) {
        if (contentDenied) hostedPlanState.contentSubscribeUrl = String(data.subscribeUrl);
        else hostedPlanState.subscribeUrl = String(data.subscribeUrl);
      }
      const hold = contentDenied ? "content_required" : "subscription_required";
      const msg = contentDenied
        ? "This quest is paid content. It needs the Content plan."
        : "This quest needs a subscription.";
      if (opts.keepUrl) {
        if (deepLinkHold !== hold) {
          deepLinkHold = hold;
          flashToast(msg);
        }
      } else {
        flashToast(msg);
        redirectHostedSubscribe(
          contentDenied
            ? data.subscribeUrl || hostedPlanState.contentSubscribeUrl || HOSTED_SUBSCRIBE_URL
            : undefined
        );
      }
      return null;
    }
    if (!res.ok || !data?.ok) return null;
    return data.tile || null;
  } catch {
    return null;
  }
}

/**
 * Play a catalog entry (solo or multiplayer pick intercept via startMission).
 * @param {object} entry
 * @param {{ clearPick?: boolean, sameTabSignIn?: boolean }} [opts]
 */
async function playCatalogEntry(entry, opts = {}) {
  if (!hostedLaunchSettled && await enforceHostedPlan({ mission: entry })) return "blocked";
  if (isModuleEntry(entry)) {
    const title = String(entry.module || entry.title || "").trim();
    const kind = entry.source === "remote" ? "remote" : "library";
    openQuestCatalog(kind, { moduleKey: title || entry.id });
    return "opened_module";
  }
  if ((entry?.gated || catalogNeedsAccount(entry)) && !isClerkSignedIn()) {
    if (!(opts.keepUrl && deepLinkHold === "sign_in_required")) {
      if (opts.keepUrl) deepLinkHold = "sign_in_required";
      promptCloudSignIn(
        opts.sameTabSignIn ? "Opening Sign in…" : "Sign in to play this lesson.",
        { sameTab: Boolean(opts.sameTabSignIn) }
      );
    }
    return "needs_sign_in";
  }
  let src = entry;
  const learning = Boolean(entry?.isLearningModule || entry?.mission?.isLearningModule);
  // Library JSON is the lesson — do not hydrate from the gated Cloud catalog.
  const needsBody =
    !isLibraryCatalogEntry(entry) &&
    (Boolean(entry?.packageRef || entry?.mission?.packageRef) ||
      entry?.gated === true ||
      !entry?.mission ||
      (learning &&
        isClerkReady() &&
        !entry.aiTutorContext &&
        !entry.mission?.aiTutorContext));
  if (needsBody && entry?.id) {
    const full = await fetchFullQuestTile(entry.id, { keepUrl: Boolean(opts.keepUrl), packageRef: entry.packageRef || entry.mission?.packageRef });
    if (full?.mission) {
      src = {
        ...entry,
        ...full,
        gated: false,
        mission: { ...(entry.mission || {}), ...full.mission },
      };
    } else if (entry?.packageRef || entry?.mission?.packageRef || entry?.gated || catalogNeedsAccount(entry)) {
      return "denied";
    }
  }
  if (!src?.mission) {
    flashToast("Quest missing mission data.");
    return "missing";
  }
  const m = normalizeMission(
    {
      ...src.mission,
      focus: src.mission.focus || src.focus,
      character: src.mission.character || src.character,
      source: src.source || src.mission.source || "hosted",
    },
    src.mission.globalId || src.globalId
  );
  if (opts.clearPick !== false && !missionPickSession) {
    clearMissionPickSession();
    leaveHotseat?.();
  }
  state.global = globalById(m.globalId) || state.global;
  const ok = startMission(m);
  return ok === false ? "blocked" : "started";
}

/**
 * Catalog cards open the companion stage first. Other quests play immediately.
 * @param {object} entry
 */
async function openCatalogEntry(entry) {
  if (!entry) return;
  const decision = companionGateDecision(entry, sessionStorage);
  if (decision === "gate") {
    openCompanionStage(entry);
    return;
  }
  if (decision === "resume-after-accept") {
    clearCompanionAccepted(entry.id, sessionStorage);
  }
  await playCatalogEntry(entry);
}

let deepLinkInFlight = false;
let deepLinkFinished = false;
/** Last 401/402 toast for this page load, so boot and sign-in do not double-toast. */
let deepLinkHold = "";
/** Catalog entry currently on the companion stage. */
let companionStageEntry = null;

function clearDeepLinkFromUrl() {
  try {
    const next = hrefWithoutDeepLink(location.href);
    if (`${location.pathname}${location.search}${location.hash}` === next) return;
    history.replaceState(null, "", next || "/");
  } catch {
    /* ignore */
  }
}

function currentShareOrigin() {
  let locationOrigin = "";
  try {
    locationOrigin = shareOriginFromLocation(location);
  } catch {
    locationOrigin = "";
  }
  return resolveShareOrigin({
    healthShareOrigin: state.healthShareOrigin,
    locationOrigin,
  });
}

/** Copy the stored ID verbatim, not a title-derived slug or a share URL. */
function wireQuestIdCopyButtons(root) {
  root.querySelectorAll("[data-copy-quest-id]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        await navigator.clipboard.writeText(btn.dataset.copyQuestId);
        flashToast("Quest ID copied");
      } catch {
        flashToast("Could not copy Quest ID.");
      }
    });
  });
  root.querySelectorAll("[data-copy-quest-link]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const origin = currentShareOrigin();
      const url = buildQuestShareUrl(btn.dataset.copyQuestLink, origin);
      if (!url) {
        flashToast("Open this page from the server to copy a link.");
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
        flashToast("Quest link copied");
      } catch {
        flashToast("Could not copy the link.");
      }
    });
  });
}

function setCompanionText(id, text, opts = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  const value = String(text || "");
  el.textContent = value;
  const hide = opts.hideEmpty && !value;
  el.hidden = hide;
  if (hide) el.setAttribute("hidden", "");
  else el.removeAttribute("hidden");
}

let companionStageBound = false;

function bindCompanionStage() {
  if (companionStageBound) return;
  companionStageBound = true;
  document.getElementById("btn-companion-home")?.addEventListener("click", () => {
    showScreen("title");
  });
  document.getElementById("btn-companion-play")?.addEventListener("click", () => {
    void playFromCompanionStage();
  });
}

function bankForCompanion(companion, preferPinned) {
  const want = companion?.exploration?.premise?.bankId;
  if (!want) return null;
  const pinned = preferPinned ? activePinnedBank() : null;
  if (pinned && pinned.id === want) return pinned;
  const loaded = getWorldForesightBank();
  if (loaded && loaded.id === want && loaded.id !== "empty") return loaded;
  return null;
}

function assumedPremiseCopy(companion, year, bank) {
  const authored = companion?.exploration?.premise;
  if (!authored || authored.mode !== "assumed") return "";
  const statement = String(authored.statement || "").trim();
  if (!statement) return "";
  if (!bank || bank.id !== authored.bankId) return statement;
  const resolved = resolveScenarioPremise(companion, bank, year);
  const pending = (resolved.premise?.grants || []).filter((g) => g.status === "not_yet");
  const years = pending.map((g) => Number(g.year)).filter((n) => Number.isFinite(n) && n > 0);
  if (!years.length) return statement;
  return `${statement} Available in this Quest from ${Math.min(...years)}.`;
}

function appendDetailParagraph(parent, text) {
  const value = String(text || "").trim();
  if (!value) return;
  const p = document.createElement("p");
  p.textContent = value;
  parent.appendChild(p);
}

function paintSourceDetails(container, companion, opts = {}) {
  if (!container) return;
  container.replaceChildren();
  const copy = stageCopy(companion);
  const year = opts.year;
  const bank = opts.bank || null;
  const resolved =
    bank && companion ? resolveScenarioPremise(companion, bank, year) : { ok: false, premise: null };
  if (opts.includePrivate) {
    appendDetailParagraph(container, companion?.exploration?.focus);
    appendDetailParagraph(container, companion?.exploration?.bridge);
  }
  if (!opts.claimShown && copy.claim) appendDetailParagraph(container, copy.claim);
  const grants = resolved.ok ? resolved.premise?.grants || [] : companion?.exploration?.premise?.grants || [];
  for (const grant of grants) {
    appendDetailParagraph(container, grant.scope);
    if (grant.year) {
      appendDetailParagraph(
        container,
        grant.status === "not_yet"
          ? `This capability becomes available in this Quest in ${grant.year}.`
          : `You can rely on this capability from ${grant.year} in this Quest.`
      );
    }
    appendDetailParagraph(container, grant.limits);
    const who = typeof grant.attribution === "string" ? grant.attribution : grant.attribution?.name;
    if (who) appendDetailParagraph(container, `This assumption draws on a forecast by ${who}.`);
  }
  if (!opts.evidenceShown) appendDetailParagraph(container, copy.evidenceSentence);
  if (copy.linkUrl) {
    const p = document.createElement("p");
    const a = document.createElement("a");
    a.href = copy.linkUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = copy.linkLabel || "Open source";
    p.appendChild(a);
    container.appendChild(p);
  }
}

/**
 * Quest title still. Safe assets/ or https only. Empty uses the theme postcard.
 * @param {object} entry
 */
function companionTitleImageUrl(entry) {
  const raw = String(
    entry?.mission?.titleImageUrl || entry?.titleImageUrl || entry?.tile?.titleImageUrl || ""
  ).trim();
  return isSafeBriefImageUrl(raw) ? raw : "";
}

/**
 * Full-bleed source stage. Play is the only way into the workshop.
 * @param {object} entry
 */
function openCompanionStage(entry) {
  const companion = entry?.mission?.companion || entry?.companion;
  if (!companion) return;
  companionStageEntry = entry;
  bindCompanionStage();
  const copy = stageCopy(companion);
  const still = document.getElementById("companion-still");
  const screen = document.getElementById("screen-companion");
  const titleImage = companionTitleImageUrl(entry);
  const backdrop =
    titleImage || problemVisualUrl(entry.globalId || entry.mission?.globalId || "automation");
  if (still) still.style.backgroundImage = backdrop ? `url("${backdrop}")` : "";
  screen?.classList.toggle("is-titled", Boolean(titleImage));
  setCompanionText("companion-kicker", copy.kicker);
  setCompanionText("companion-invitation", copy.invitation);
  setCompanionText("companion-byline", copy.byline, { hideEmpty: true });
  const chip = document.getElementById("companion-chip");
  if (chip) {
    chip.textContent = copy.moveLabel || "";
    chip.className = `companion-chip companion-chip-${copy.move || "idea"}`;
  }
  const quote = document.getElementById("companion-quote");
  if (quote) {
    quote.replaceChildren();
    if (copy.quote) {
      quote.hidden = false;
      quote.className = `companion-quote companion-quote-${copy.move || "idea"}`;
      const words = document.createElement("p");
      words.textContent = copy.quote;
      quote.appendChild(words);
      if (copy.speaker) {
        const cite = document.createElement("cite");
        cite.textContent = copy.speaker;
        quote.appendChild(cite);
      }
    } else {
      quote.hidden = true;
    }
  }
  setCompanionText(
    "companion-reading",
    copy.interpretation ? `Our reading: ${copy.interpretation}` : "",
    { hideEmpty: true }
  );
  const stageYear = entry.mission?.startYear || entry.startYear;
  const stageBank = bankForCompanion(companion, false);
  setCompanionText("companion-claim", !copy.quote && copy.claim ? copy.claim : "", {
    hideEmpty: true,
  });
  setCompanionText(
    "companion-assume",
    assumedPremiseCopy(companion, stageYear, stageBank),
    { hideEmpty: true }
  );
  const stageDetails = document.getElementById("companion-details");
  const stageBody = document.getElementById("companion-details-body");
  if (stageDetails && stageBody) {
    paintSourceDetails(stageBody, companion, {
      includePrivate: false,
      claimShown: !copy.quote && Boolean(copy.claim),
      evidenceShown: true,
      year: stageYear,
      bank: stageBank,
    });
    const hasDetails = stageBody.childNodes.length > 0;
    stageDetails.hidden = !hasDetails;
  }
  setCompanionText("companion-collab", copy.collaborationLine);
  const siblings = siblingSourceLine(entry, partitionCatalogQuests().all);
  setCompanionText("companion-siblings", siblings, { hideEmpty: true });
  const evidence = [copy.evidenceSentence, copy.reviewedLabel].filter(Boolean).join(" ");
  setCompanionText("companion-evidence", evidence);
  setCompanionText("companion-access", companionAccessLine(entry));
  const sponsor = String(entry.sponsorName || entry.mission?.sponsorName || "").trim();
  setCompanionText("companion-sponsor", sponsor ? `Sponsored by ${sponsor}` : "", {
    hideEmpty: true,
  });
  const link = document.getElementById("companion-source-link");
  if (link) {
    if (copy.linkUrl && copy.linkLabel) {
      link.hidden = false;
      link.href = copy.linkUrl;
      link.textContent = copy.linkLabel;
    } else {
      link.hidden = true;
      link.removeAttribute("href");
      link.textContent = "";
    }
  }
  const narrative = document.getElementById("companion-narrative");
  if (narrative) {
    attachReadAloud(narrative, {
      minChars: 12,
      continueOnChange: true,
      getText: () => {
        const parts = [];
        for (const id of [
          "companion-quote",
          "companion-reading",
          "companion-claim",
          "companion-assume",
          "companion-collab",
          "companion-siblings",
          "companion-evidence",
        ]) {
          const el = document.getElementById(id);
          if (!el || el.hidden) continue;
          const text = String(el.textContent || "").replace(/\s+/g, " ").trim();
          if (text) parts.push(text);
        }
        const details = document.getElementById("companion-details");
        const body = document.getElementById("companion-details-body");
        if (details && !details.hidden && body) {
          const text = String(body.textContent || "").replace(/\s+/g, " ").trim();
          if (text) parts.push(text);
        }
        return parts.join("\n\n");
      },
    });
    refreshReadAloud(narrative);
  }
  showScreen("companion");
}

async function playFromCompanionStage() {
  const entry = companionStageEntry;
  if (!entry) return;
  markCompanionAccepted(entry.id, sessionStorage);
  const result = await playCatalogEntry(entry, { sameTabSignIn: true, keepUrl: true });
  if (result === "started" || result === "opened_module") {
    clearCompanionAccepted(entry.id, sessionStorage);
    clearDeepLinkFromUrl();
    deepLinkFinished = true;
    return;
  }
  if (result === "needs_sign_in" || result === "denied" || result === "blocked") {
    deepLinkFinished = false;
  }
}

function stashLookedUpTile(tile) {
  if (!tile?.id) return;
  const source = tile.source || tile.mission?.source || "remote";
  const bucket =
    source === "hosted" || source === "imported" ? "localHostedQuests" : "remoteQuests";
  // Looking up an existing ID must not make it the newest publication.
  const index = state[bucket].findIndex((e) => e.id === tile.id);
  if (index < 0) state[bucket].push(tile);
  else state[bucket][index] = tile;
}

/**
 * @param {object} entry
 * @param {{ keepUrl?: boolean }} [opts]
 */
async function finishDeepLinkPlay(entry, opts = {}) {
  const result = await playCatalogEntry(entry, {
    sameTabSignIn: true,
    keepUrl: opts.keepUrl !== false,
  });
  if (result === "started" || result === "opened_module") {
    clearDeepLinkFromUrl();
    deepLinkFinished = true;
    return;
  }
  if (result === "needs_sign_in" || result === "denied" || result === "blocked") {
    deepLinkFinished = false;
  }
}

/** Fetch by exact ID and show a card for the player to launch explicitly. */
async function loadQuestIdPreview() {
  const input = $("#quest-id-input");
  const btn = $("#btn-load-quest-id");
  const status = $("#quest-id-status");
  const preview = $("#quest-id-preview");
  if (!input || !btn || !status || !preview || btn.disabled) return;
  const raw = input.value;
  btn.disabled = true;
  input.readOnly = true;
  btn.textContent = "Loading…";
  preview.hidden = true;
  preview.innerHTML = "";
  status.hidden = false;
  status.textContent = "Loading Quest…";
  input.removeAttribute("aria-invalid");
  try {
    await Promise.race([
      whenAuthReady(),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    const result = await lookupQuestById(raw, { fetchImpl: apiFetch });
    const messages = {
      invalid: "Enter a valid Quest ID, not a title or link.",
      not_found: "Quest not found. Check the ID. Local or imported Quests must be published before others can load them.",
      unavailable: "Could not reach the quest service or load this Quest. Try again.",
      sign_in_required: "Quest found. Sign in to play this Quest.",
      content_required: "Quest found. This quest is paid content. It needs the Content plan.",
      subscription_required: "Quest found. A subscription is required to play this Quest.",
      loaded: "Quest loaded. Choose Play when you are ready.",
    };
    status.textContent = messages[result.status];
    if (result.status === "invalid") input.setAttribute("aria-invalid", "true");
    if (!result.tile) return;
    if (result.subscribeUrl) hostedPlanState.contentSubscribeUrl = result.subscribeUrl;
    const source = result.tile.source || result.tile.mission?.source || "remote";
    const entry = catalogEntryFromApi(result.tile, source);
    if (!entry) {
      status.textContent = messages.unavailable;
      return;
    }
    // A module preview needs the full set of lessons.
    if (isModuleEntry(entry) && !state.hostedQuestsLoaded) {
      await refreshHostedQuests({ silent: true });
    }
    // Keep the fetched entry available to module navigation and progress lookup.
    stashLookedUpTile(result.tile);
    const kind = isLibraryCatalogEntry(entry) ? "library" : "remote";
    preview.hidden = false;
    if (isModuleEntry(entry)) {
      const groups = groupLearningModules(partitionCatalogQuests()[kind]).filter((g) => g.wrapper?.id === entry.id);
      preview.innerHTML = `<div class="challenge-grid">${groups.map(moduleCardHtml).join("")}</div>`;
      wireModuleCards(preview, kind, groups);
      if (result.status === "loaded") status.textContent = "Module loaded. Open it to choose a lesson.";
    } else {
      paintCatalogEntries(preview, [entry], kind);
    }
    if (kind === "library") {
      status.textContent += " This Quest is from this server's Local Library.";
    }
  } finally {
    btn.disabled = false;
    input.readOnly = false;
    btn.textContent = "Load Quest";
  }
}

/**
 * Boot (and post-sign-in): start the Quest named in ?q= / ?quest=.
 */
async function consumeDeepLink() {
  if (deepLinkFinished || deepLinkInFlight) return;
  const intent = parseDeepLink(typeof location !== "undefined" ? location.href : "");
  if (!intent) return;
  if (missionPickSession || roomBridge.isRoom() || hotseatBridge.isHotseat()) return;
  if (state.screen === "workshop" && state.mission) {
    clearDeepLinkFromUrl();
    deepLinkFinished = true;
    return;
  }

  deepLinkInFlight = true;
  try {
    if (!hostedLaunchSettled && await enforceHostedPlan()) return;
    await Promise.race([
      whenAuthReady(),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    const looked = await lookupQuestById(intent.token, { fetchImpl: apiFetch });
    const outcome = questLinkOutcome(looked.status);
    if (looked.status === "sign_in_required" && isClerkSignedIn()) {
      hostedPlanUnavailable(true);
      return;
    }
    if (outcome === "missing") {
      flashToast("This server does not have that quest.");
      deepLinkFinished = true;
      return;
    }
    if (outcome === "unavailable" || !looked.tile) {
      flashToast("Could not load that quest from this server. The link stays.");
      return;
    }
    if (looked.subscribeUrl) hostedPlanState.contentSubscribeUrl = String(looked.subscribeUrl);
    const source = looked.tile.source || looked.tile.mission?.source || "remote";
    stashLookedUpTile(looked.tile);
    const entry = catalogEntryFromApi(looked.tile, source);
    if (!entry) {
      flashToast("Could not load that quest from this server. The link stays.");
      return;
    }
    const decision = companionGateDecision(entry, sessionStorage);
    if (decision === "resume-after-accept") {
      clearCompanionAccepted(entry.id, sessionStorage);
      await finishDeepLinkPlay(entry);
      return;
    }
    if (decision === "gate") {
      openCompanionStage(entry);
      deepLinkFinished = true;
      return;
    }
    if (outcome === "keep") {
      if (looked.status === "sign_in_required") {
        if (deepLinkHold !== "sign_in_required") {
          deepLinkHold = "sign_in_required";
          promptCloudSignIn("Sign in to open this quest.", { sameTab: true });
        }
      } else if (looked.status === "content_required") {
        if (deepLinkHold !== "content_required") {
          deepLinkHold = "content_required";
          flashToast("This quest is paid content. It needs the Content plan.");
        }
      } else if (deepLinkHold !== "subscription_required") {
        deepLinkHold = "subscription_required";
        flashToast("This quest needs a subscription.");
      }
      return;
    }
    await finishDeepLinkPlay(entry);
  } finally {
    deepLinkInFlight = false;
  }
}


/**
 * @param {string|ArrayBuffer} text
 */
function handleQuestTileFileText(text) {
  const parsed = parseQuestTileJson(String(text || ""));
  if (!parsed.ok) {
    flashToast("Could not parse Quest JSON.");
    return;
  }
  const v = validateQuestDocument(parsed.value);
  if (!v.ok) {
    const detail = (v.details || []).slice(0, 3).join(", ");
    flashToast(`Invalid Quest tile: ${v.error}${detail ? ` (${detail})` : ""}`);
    return;
  }
  const r = importQuestToLibrary({ tile: v.tile, mission: v.mission, kind: v.kind }, { setFocus: false });
  if (!r.ok) {
    flashToast("Import failed.");
    return;
  }
  flashToast("Quest imported into the Local Library.");
  if (isLearningEntry({ ...v, tile: v.tile, mission: v.mission, kind: v.tile?.kind })) {
    const moduleTitle = String(v.tile?.module || v.mission?.module || "").trim();
    openQuestCatalog("library", moduleTitle ? { moduleKey: moduleTitle } : {});
  } else {
    openQuestCatalog("library");
  }
}

function openQuestHub() {
  showScreen("quest-hub");
}

/** @typedef {"remote"|"learning"|"companions"|"sponsored"|"personal"|"library"} CatalogView */

/**
 * @param {CatalogView} kind
 * @param {{ moduleKey?: string|null }} [opts]
 */
function openQuestCatalog(kind, opts = {}) {
  state.questCatalogKind = kind;
  state.questCatalogModuleKey = opts.moduleKey ?? null;
  state.questCatalogSuggestId = opts.suggestId || null;
  showScreen("quest-catalog");
}

/**
 * Solo learning lesson that belongs to a module: offer its lesson list.
 * @returns {{ kind: string, moduleKey: string, module: string, hasLaterLesson: boolean, nextId: string, nextTitle: string }|null}
 */
function learningModuleOutcomeOffer() {
  const m = state.mission;
  if (!m || m.isLearningModule !== true) return null;
  if (isMultipartyOutcome()) return null;
  const title = typeof m.module === "string" ? m.module.trim() : "";
  if (!title) return null;

  const parts = partitionCatalogQuests();
  const preferred = isLibraryCatalogEntry(m) ? "library" : "remote";
  const order = preferred === "library" ? ["library", "remote"] : ["remote", "library"];
  const missionId = String(m.id || "");

  /** @type {string|null} */
  let kind = null;
  /** @type {object[]} */
  let groups = [];
  for (const k of order) {
    const grouped = groupLearningModules(parts[k].filter(isLearningEntry));
    const contains = missionId
      ? grouped.some((g) =>
          (g.entries || []).some(
            (e) => String(e.id || e.mission?.id || "") === missionId
          )
        )
      : false;
    if (contains) {
      kind = k;
      groups = grouped;
      break;
    }
  }
  if (!kind) {
    for (const k of order) {
      const grouped = groupLearningModules(parts[k].filter(isLearningEntry));
      if (grouped.some((g) => g.key === title || g.module === title)) {
        kind = k;
        groups = grouped;
        break;
      }
    }
  }

  const offer = sameModuleLessonOffer(m, groups, {
    solvedIds: state.solvedMissionIds,
  });
  if (!offer) return null;
  return { ...offer, kind: kind || preferred };
}

function renderQuestHub() {
  const grid = $("#quest-hub-grid");
  if (!grid) return;
  const mpPick = Boolean(missionPickSession);
  const counts = catalogHubCounts(partitionCatalogQuests());
  const intro = document.querySelector("#screen-quest-hub .section-intro p");
  if (intro) {
    intro.textContent = mpPick
      ? "Choose where to find a Quest for your party."
      : "Choose where to find your Quest.";
  }
  const h1 = document.querySelector("#screen-quest-hub .section-intro h1");
  if (h1) {
    h1.textContent = mpPick ? "Pick a Quest for the party" : "Start a Quest";
  }

  /** @type {object[]} */
  const cards = [
    {
      id: "themes",
      title: "Themes",
      blurb: "Explore global problems through local challenges. Generate a fresh set of Quests anytime.",
      meta: "Built in",
      cta: mpPick ? "Pick a theme →" : "Browse themes →",
    },
    {
      id: "remote",
      title: "Warmer Sun Quests",
      blurb: "Discover new Quests published by Warmer Sun, inspired by emerging technologies, podcasts, articles and more.",
      meta: counts.remote ? `Online · ${counts.remote} available` : "Online",
      cta: "Browse quests →",
    },
    {
      id: "library",
      title: "Local Library",
      blurb: "Play Quests you’ve imported or added to your installation.",
      meta: counts.library ? `${counts.library} available` : "Import a Quest",
      cta: "Open library →",
    },
  ];
  grid.innerHTML = cards
    .map(
      (c) => `
    <button type="button" class="quest-hub-card" data-hub="${escapeHtml(c.id)}">
      <span class="quest-hub-card-meta">${escapeHtml(c.meta)}</span>
      <h2>${escapeHtml(c.title)}</h2>
      <p>${escapeHtml(c.blurb)}</p>
      <span class="cta">${escapeHtml(c.cta)}</span>
    </button>`
    )
    .join("");
  grid.querySelectorAll(".quest-hub-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hub = btn.dataset.hub;
      if (hub === "themes") showScreen("global");
      else if (hub === "remote") openQuestCatalog("remote");
      else if (hub === "library") openQuestCatalog("library");
    });
  });
  if (!state.hostedQuestsLoaded) {
    void refreshHostedQuests({ silent: true }).then(() => {
      if (state.screen === "quest-hub") renderQuestHub();
    });
  }
  if (!state.hostedTrendsLoaded) {
    void refreshHostedTrends({ silent: true });
  }
}

/**
 * Spotlight tech id for catalog grouping / labels.
 * @param {object} entry
 */
function catalogSpotlightTechId(entry) {
  return (
    entry.spotlightTechId ||
    entry.mission?.spotlight?.techId ||
    (Array.isArray(entry.mission?.suggested) ? entry.mission.suggested[0] : null) ||
    null
  );
}

/**
 * Group catalog entries by problem theme (globalId).
 * @param {object[]} entries
 * @returns {{ globalId: string, title: string, entries: object[] }[]}
 */
function groupCatalogByTheme(entries) {
  const map = new Map();
  for (const e of entries) {
    const globalId = e.globalId || e.mission?.globalId || "other";
    if (!map.has(globalId)) map.set(globalId, []);
    map.get(globalId).push(e);
  }
  return [...map.entries()]
    .map(([globalId, items]) => {
      const g = globalId !== "other" ? globalById(globalId) : null;
      return {
        globalId,
        title: g?.title || (globalId === "other" ? "Other" : globalId),
        entries: items,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

const ACCESS_ICON = {
  open: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.15" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M8 1.35v2.05M8 12.6v2.05M1.35 8h2.05M12.6 8h2.05M3.25 3.25l1.45 1.45M11.3 11.3l1.45 1.45M12.75 3.25l-1.45 1.45M4.7 11.3l-1.45 1.45" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  account: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.15" r="2.05" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.7 13.15c.65-2.25 2.2-3.35 4.3-3.35s3.65 1.1 4.3 3.35" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  paid: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.7v6.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
};

function catalogAccessMarksHtml(kinds) {
  const marks = (Array.isArray(kinds) ? kinds : [kinds])
    .map((kind) => {
      const chip = CATALOG_ACCESS_CHIPS[kind];
      const icon = ACCESS_ICON[kind];
      if (!chip || !icon) return "";
      return `<span class="access-mark access-${kind}" title="${escapeHtml(
        chip.title
      )}" aria-label="${escapeHtml(chip.label)}">${icon}</span>`;
    })
    .filter(Boolean)
    .join("");
  return marks ? `<span class="access-marks">${marks}</span>` : "";
}

function catalogBadgesHtml(entry, kind) {
  const m = entry.mission || entry;
  const parts = [sponsorBadgeHtml(m.sponsorName ? m : entry)];
  if (isPersonalEntry(entry)) {
    parts.push(
      `<span class="scenario-tag crisis-tag" title="This quest is about one person's work">Personal</span>`
    );
  }
  if (entry.companion || m.companion) {
    parts.push(`<span class="scenario-tag companion-tag">Companion</span>`);
  }
  if (isLearningEntry(entry)) {
    const lesson = catalogLessonIndex(entry);
    const total = catalogLessonTotal(entry);
    if (Number.isFinite(lesson) && lesson >= 1) {
      const lessonLabel =
        Number.isFinite(total) && total >= 1
          ? `Lesson ${lesson}/${total}`
          : `Lesson ${lesson}`;
      parts.push(
        `<span class="scenario-tag learning-tag" title="Lesson order in this module">${escapeHtml(
          lessonLabel
        )}</span>`
      );
    } else {
      parts.push(`<span class="scenario-tag learning-tag">Learning</span>`);
    }
    if (isMissionSolved(m.id || entry.id)) {
      parts.push(
        `<span class="scenario-tag solved-tag" title="You already deployed a solution here">Solved</span>`
      );
    }
  } else if (kind === "library") {
    const techId = catalogSpotlightTechId(entry);
    const tech = techId ? techById(techId) : null;
    if (tech) {
      parts.push(
        `<span class="scenario-tag spotlight-tag">Spotlight · ${escapeHtml(tech.name)}</span>`
      );
    }
  }
  return parts.filter(Boolean).join("");
}

/**
 * Tile JSON for Developer inspect (prefer API/import tile; else synthesize from mission).
 * @param {object} entry
 * @returns {object}
 */
function catalogInspectTile(entry) {
  if (entry?.tile && typeof entry.tile === "object") {
    return entry.tile;
  }
  const m = entry?.mission || {};
  /** @type {Record<string, unknown>} */
  const out = {
    schema: "future-forge.quest-tile/v1",
    kind: "quest",
    id: entry?.id || m.id,
    title: entry?.title || m.title,
    summary: entry?.summary || "",
    globalId: entry?.globalId || m.globalId,
    mission: m,
  };
  if (m.spotlight) out.spotlight = m.spotlight;
  if (m.grounding) out.grounding = m.grounding;
  if (m.resources) out.resources = m.resources;
  if (m.isLearningModule) out.isLearningModule = true;
  if (m.aiTutorContext) out.aiTutorContext = m.aiTutorContext;
  if (m.module) out.module = m.module;
  if (m.lesson != null) out.lesson = m.lesson;
  if (m.totalLessons != null) out.totalLessons = m.totalLessons;
  if (m.sponsorName) out.sponsorName = m.sponsorName;
  if (m.sponsorBanner) out.sponsorBanner = m.sponsorBanner;
  if (Array.isArray(m.briefBeats) && m.briefBeats.length) {
    out.briefBeats = m.briefBeats;
  }
  if (m.companion && typeof m.companion === "object") out.companion = m.companion;
  return out;
}

/**
 * Developer inspect: walkthrough beats (authored or derived), matching play.
 * @param {object} mission
 * @param {object} tile
 */
function catalogInspectBeatsHtml(mission, tile) {
  const authored = Array.isArray(mission?.briefBeats) && mission.briefBeats.length
    ? mission.briefBeats
    : Array.isArray(tile?.briefBeats) && tile.briefBeats.length
      ? tile.briefBeats
      : null;
  const beats = resolveBriefBeats(
    { ...(mission || {}), briefBeats: authored || mission?.briefBeats },
    { summary: tile?.summary || mission?.summary, title: tile?.title || mission?.title, encourageCopy: tile?.spotlight?.encourageCopy || mission?.spotlight?.encourageCopy }
  );
  if (!beats.length) {
    return `
      <section class="quest-dev-section">
        <h4>Briefing beats</h4>
        <p class="muted">No walkthrough beats (no briefMd).</p>
      </section>`;
  }
  const source = authored
    ? `authored ${beats.length}`
    : `derived from briefMd · ${beats.length}`;
  const job = outcomeJobFromMission(mission, {
    summary: tile?.summary || mission?.summary,
    title: tile?.title || mission?.title,
    beats,
    encourageCopy: tile?.spotlight?.encourageCopy || mission?.spotlight?.encourageCopy,
  });
  const items = beats
    .map((beat, i) => {
      const still = briefBeatAuthoredUrl(beat);
      const img = still
        ? `<img class="quest-dev-beat-still" src="${escapeHtml(
            still
          )}" alt="" loading="lazy" width="640" height="360" />`
        : "";
      const prompt =
        !still && beat.imagePrompt
          ? `<p class="muted quest-dev-beat-prompt">imagePrompt: ${escapeHtml(
              beat.imagePrompt
            )}</p>`
          : "";
      return `<li class="quest-dev-beat">
        ${img}
        <div class="quest-dev-beat-copy">
          <p class="quest-dev-beat-meta">${i + 1} · ${escapeHtml(
            beat.role || "other"
          )}</p>
          <h5>${escapeHtml(beat.title || `Beat ${i + 1}`)}</h5>
          <div class="quest-dev-md">${renderMarkdownSafe(beat.bodyMd || "", {
            autolink: true,
          })}</div>
          ${prompt}
        </div>
      </li>`;
    })
    .join("");
  return `
    <section class="quest-dev-section">
      <h4>Briefing beats <span class="muted">${escapeHtml(source)}</span></h4>
      ${
        job
          ? `<p class="quest-dev-job-line">${escapeHtml(job)}</p>`
          : ""
      }
      <ol class="quest-dev-beats">${items}</ol>
    </section>`;
}

/**
 * Role → meter label for the companion pressure links in Developer inspect.
 * Normalized missions key pressure by label and keep the role order on crisisRoles.
 * @param {object} mission
 * @returns {Record<string, string>}
 */
function inspectPressureLabels(mission) {
  const roles = Array.isArray(mission?.crisisRoles) ? mission.crisisRoles : [];
  const names = Object.keys(mission?.pressure || {});
  if (!roles.length || roles.length !== names.length) return {};
  /** @type {Record<string, string>} */
  const labels = {};
  roles.forEach((role, i) => {
    if (names[i]) labels[String(role)] = names[i];
  });
  return labels;
}

/**
 * Developer inspect modal for a Warmer Sun or Local Library entry.
 * @param {object} entry
 */
function openQuestCatalogInspect(entry) {
  if (!entry?.mission && !entry?.tile && !isModuleEntry(entry)) {
    flashToast("No quest data to inspect.");
    return;
  }
  const m = entry.mission || entry.tile?.mission || {};
  const tile = catalogInspectTile(entry);
  const g = globalById(entry.globalId || m.globalId);
  const techId =
    entry.spotlightTechId ||
    m.spotlight?.techId ||
    (Array.isArray(m.suggested) ? m.suggested[0] : null);
  const tech = techId ? techById(techId) : null;
  const jsonText = JSON.stringify(tile, null, 2);

  const pressureRows = Object.entries(m.pressure || {})
    .map(([k, v]) => {
      const n = typeof v === "object" && v != null ? v.pressure ?? v : v;
      const label =
        typeof v === "object" && v != null && v.label ? String(v.label) : k;
      return `<li><strong>${escapeHtml(label)}</strong> · ${escapeHtml(
        String(n)
      )}</li>`;
    })
    .join("");

  const authoredBeats = Array.isArray(m.briefBeats)
    ? m.briefBeats
    : Array.isArray(tile.briefBeats)
      ? tile.briefBeats
      : [];
  const isMod = isModuleEntry(entry) || tile.kind === "module";
  const lessonIds = Array.isArray(entry.lessons)
    ? entry.lessons
    : Array.isArray(tile.lessons)
      ? tile.lessons
      : [];
  const overviewBits = [
    ["kind", isMod ? "module" : "quest"],
    ["id", entry.id || m.id || tile.id],
    ["source", entry.source || m.source || "—"],
    ["file", entry.file || "—"],
    ["remoteUrl", entry.remoteUrl || "—"],
    ["globalId", `${entry.globalId || m.globalId || tile.globalId || "—"}${g ? ` (${g.title})` : ""}`],
    ["spotlight", tech ? `${tech.name} (${techId})` : techId || "—"],
    ["sponsor", m.sponsorName || tile.sponsorName || "—"],
    [
      "learning",
      isMod
        ? `${tile.module || entry.module || "module"} · ${lessonIds.length} lessons`
        : m.isLearningModule || m.module
          ? `${m.module || "module"}${
              m.lesson != null
                ? ` · Lesson ${m.lesson}${
                    m.totalLessons != null ? `/${m.totalLessons}` : ""
                  }`
                : ""
            }`
          : "—",
    ],
    [
      "beats",
      isMod
        ? "—"
        : authoredBeats.length
          ? `authored ${authoredBeats.length}`
          : m.briefMd
            ? "derived from briefMd"
            : "—",
    ],
    [
      "resources",
      m.resources ? JSON.stringify(m.resources) : "—",
    ],
    [
      "tags",
      Array.isArray(tile.tags) && tile.tags.length
        ? tile.tags.map(String).join(", ")
        : "—",
    ],
  ];

  const mdOrNone = (md, emptyNote) => {
    const s = String(md || "").trim();
    if (!s) return `<p class="muted">${escapeHtml(emptyNote)}</p>`;
    return `<div class="quest-dev-md">${renderMarkdownSafe(s, {
      allowImages: true,
      autolink: true,
    })}</div>`;
  };

  const title = $("#modal-title");
  const lead = $("#modal-lead");
  const body = $("#modal-body");
  if (title) {
    title.textContent = entry.title || m.title || "Quest inspect";
  }
  if (lead) {
    lead.hidden = false;
    lead.textContent =
      "Developer · full tile details (Markdown + JSON). Tutor context is hidden from players in normal play.";
  }
  if (body) {
    body.classList.add("quest-dev-modal-body");
    const overviewSection = `
      <section class="quest-dev-section">
        <h4>Overview</h4>
        <dl class="quest-dev-dl">
          ${overviewBits
            .map(
              ([k, v]) =>
                `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(
                  String(v)
                )}</dd></div>`
            )
            .join("")}
        </dl>
        ${
          pressureRows
            ? `<p class="muted" style="margin:0.5rem 0 0.25rem">Pressure</p><ul class="quest-dev-list">${pressureRows}</ul>`
            : ""
        }
      </section>`;
    const jsonSection = `
      <section class="quest-dev-section">
        <div class="quest-dev-json-head">
          <h4>Full JSON</h4>
          <button type="button" class="btn btn-secondary btn-sm" id="quest-dev-copy-json">Copy JSON</button>
        </div>
        <pre class="quest-dev-json"><code>${escapeHtml(jsonText)}</code></pre>
      </section>`;
    body.innerHTML = isMod
      ? `${overviewSection}
      <section class="quest-dev-section">
        <h4>Summary</h4>
        <p class="quest-dev-scene">${escapeHtml(tile.summary || entry.summary || "")}</p>
      </section>
      <section class="quest-dev-section">
        <h4>Path overview</h4>
        ${mdOrNone(tile.overviewMd || entry.overviewMd, "No overviewMd")}
      </section>
      <section class="quest-dev-section">
        <h4>Lessons</h4>
        ${
          lessonIds.length
            ? `<ul class="quest-dev-list">${lessonIds
                .map((id) => `<li><code>${escapeHtml(id)}</code></li>`)
                .join("")}</ul>`
            : `<p class="muted">No lesson ids</p>`
        }
      </section>
      ${jsonSection}`
      : `${overviewSection}
      ${catalogInspectCompanionHtml(
        m.companion || tile.companion || entry.companion,
        { pressureLabels: inspectPressureLabels(m) }
      )}
      <section class="quest-dev-section">
        <h4>Scene</h4>
        <p class="quest-dev-scene">${escapeHtml(m.scene || "(empty)")}</p>
      </section>
      <section class="quest-dev-section">
        <h4>Player brief</h4>
        ${mdOrNone(m.briefMd, "No briefMd")}
      </section>
      ${catalogInspectBeatsHtml(m, tile)}
      <section class="quest-dev-section">
        <h4>Grounding</h4>
        ${mdOrNone(m.grounding || tile.grounding, "No grounding")}
      </section>
      <section class="quest-dev-section">
        <h4>Tutor context <span class="muted">(player-hidden)</span></h4>
        ${mdOrNone(
          m.aiTutorContext || tile.aiTutorContext,
          "No aiTutorContext"
        )}
      </section>
      ${jsonSection}`;
    body.querySelector("#quest-dev-copy-json")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(jsonText);
        flashToast("JSON copied.");
      } catch {
        flashToast("Could not copy JSON.");
      }
    });
  }
  const backdrop = $("#modal-backdrop");
  backdrop?.classList.add("open");
  backdrop?.classList.add("quest-dev-modal-open");
}

/**
 * @param {object} entry
 * @param {CatalogView} kind
 * @param {{ groupBy?: "theme"|null }} [opts]
 */
function catalogCardHtml(entry, kind, opts = {}) {
  const m = entry.mission;
  const g = globalById(entry.globalId);
  const img = problemVisualUrl(entry.globalId || "climate");
  const scene = entry.summary || (m?.briefMd
    ? excerptFromBrief(m.briefMd, 140)
    : String(m?.scene || "").slice(0, 140));
  const badges = catalogBadgesHtml(entry, kind);
  const solved = isLearningEntry(entry) && isMissionSolved(m?.id || entry.id);
  // When grouped by theme, section title is the theme — card shows place only.
  // Flat lists: show theme · place.
  const place = entry.place || m?.place || "";
  const metaLine =
    opts.groupBy === "theme"
      ? place
      : [g?.title || entry.globalId || "", place].filter(Boolean).join(" · ");
  const locked = catalogNeedsAccount(entry) && !isClerkSignedIn();
  const suggested =
    Boolean(opts.suggestId) && String(opts.suggestId) === String(entry.id);
  const companion = entry.mission?.companion || entry.companion;
  const cta = locked
    ? "Sign in"
    : suggested
      ? "Next lesson →"
      : missionPickSession
        ? "Use for this table"
        : solved
          ? "Play again →"
          : companion
            ? "Open"
            : "Play this Quest →";
  const fromLine = companionFromLine(entry);
  const moveChip = companion
    ? `<span class="companion-chip companion-chip-${escapeHtml(
        companion.move || "idea"
      )}">${escapeHtml(stageCopy(companion).moveLabel)}</span>`
    : "";
  const nextTag = suggested
    ? `<span class="scenario-tag next-lesson-tag" title="Next lesson in this module">Next</span>`
    : "";
  return `
    <div class="mission-card-wrap catalog-card-wrap" data-catalog-id="${escapeHtml(entry.id)}">
      <div class="catalog-card-face">
      <button type="button" class="challenge-card challenge-card-visual catalog-play-card ${
        solved ? "solved" : ""
      }${suggested ? " is-suggested-lesson" : ""}">
        <span class="card-visual" aria-hidden="true">
          <img src="${escapeHtml(img)}" alt="" loading="lazy" width="640" height="360" />
        </span>
        <span class="card-body">
          ${
            badges || nextTag
              ? `<span class="num">${nextTag}${badges}</span>`
              : `<span class="num muted">Quest</span>`
          }
          <h3>${escapeHtml(entry.title || m?.title || "Quest")}</h3>
          ${
            fromLine || moveChip
              ? `<p class="catalog-from-line">${moveChip}${
                  fromLine ? `<span>${escapeHtml(fromLine)}</span>` : ""
                }</p>`
              : ""
          }
          ${metaLine ? `<p class="muted">${escapeHtml(metaLine)}</p>` : ""}
          <p>${escapeHtml(scene)}</p>
          <span class="cta">${cta}</span>
        </span>
        ${catalogAccessMarksHtml(catalogAccessKind(entry))}
      </button>
      <div class="catalog-card-tools">
        ${ratingControlHtml({ questId: entry.id || m?.id || "" })}
        <div class="catalog-card-actions">
          ${
            state.developer
              ? `<button type="button" class="btn btn-ghost btn-sm catalog-dev" data-catalog-dev-id="${escapeHtml(
                  entry.id
                )}" title="Inspect tile JSON and Markdown">Developer</button>`
              : ""
          }
          <button type="button" class="btn btn-ghost btn-sm catalog-copy-id" data-copy-quest-id="${escapeHtml(
            entry.id || m?.id || ""
          )}" title="${isLibraryCatalogEntry(entry) ? "Copy this local Quest ID; other installations need the Quest published or imported" : "Copy this Quest ID to load it from Start a Quest"}">Copy Quest ID</button>
          <button type="button" class="btn btn-ghost btn-sm catalog-copy-link" data-copy-quest-link="${escapeHtml(
            entry.id || m?.id || ""
          )}" title="Copy a link that opens this Quest on this server">Copy link</button>
          ${
            questHasLeaderboard(entry.id || m?.id)
              ? `<button type="button" class="btn btn-ghost btn-sm catalog-board" data-catalog-board-id="${escapeHtml(
                  entry.id || m?.id || ""
                )}">Leaderboard</button>`
              : ""
          }
          ${
            entry.canRemove
              ? `<button type="button" class="btn btn-ghost btn-sm catalog-remove" title="Remove from library">Remove</button>`
              : ""
          }
        </div>
      </div>
      </div>
    </div>`;
}

/**
 * How many lessons in a module group the player has already solved.
 * @param {{ entries?: object[] }} group
 */
function learningCompletedInGroup(group) {
  const entries = group?.entries || [];
  let n = 0;
  for (const e of entries) {
    const id = e?.mission?.id || e?.id;
    if (id && isMissionSolved(id)) n += 1;
  }
  return n;
}

/**
 * @param {object} group
 * @param {{ compact?: boolean }} [opts]
 */
function learningModuleProgressHtml(group, opts = {}) {
  const label =
    typeof group?.module === "string" && group.module.trim()
      ? group.module.trim()
      : "";
  const first = group?.entries?.[0];
  const total =
    Number(group?.totalLessons) ||
    catalogLessonTotal(first) ||
    group?.entries?.reduce((max, e) => Math.max(max, catalogLessonIndex(e) || 0), 0) ||
    group?.entries?.length ||
    0;
  return learningProgressBarHtml({
    module: label,
    totalLessons: total,
    completedCount: learningCompletedInGroup(group),
    compact: opts.compact !== false,
  });
}

function moduleCoverUrl(group) {
  const authored = String(group?.coverImageUrl || "").trim();
  if (authored) return authored;
  const first = group?.entries?.[0];
  return problemVisualUrl(first?.globalId || first?.mission?.globalId || "climate");
}

function moduleCardHtml(group) {
  const n = group.entries.length;
  const label =
    typeof group.module === "string" && group.module.trim()
      ? group.module.trim()
      : "Learning path";
  const total = Number(group.totalLessons) || n;
  const done = learningCompletedInGroup(group);
  const progress = learningModuleProgressHtml(group);
  const summary = String(group.summary || "").trim();
  const status =
    done >= total && total > 0
      ? "Complete — open to replay a lesson."
      : done > 0
        ? `${done} of ${total || n} completed · open to pick a lesson.`
        : `${n || total} lesson${(n || total) === 1 ? "" : "s"}. Open for the path summary.`;
  const sponsor = sponsorBadgeHtml({
    sponsorName: group.sponsorName,
    sponsorBanner: group.sponsorBanner,
  });
  const cover = moduleCoverUrl(group);
  const inspectBtn =
    state.developer && group.wrapper
      ? `<button type="button" class="btn btn-ghost btn-sm catalog-dev" data-module-inspect="${escapeHtml(
          group.key
        )}" title="Inspect module JSON">Developer</button>`
      : "";
  const moduleActions =
    inspectBtn || group.wrapper?.id
      ? `<div class="catalog-card-tools"><div class="catalog-card-actions">${inspectBtn}${
          group.wrapper?.id
            ? `<button type="button" class="btn btn-ghost btn-sm catalog-copy-id" data-copy-quest-id="${escapeHtml(group.wrapper.id)}" title="Copy this module's Quest ID">Copy Quest ID</button><button type="button" class="btn btn-ghost btn-sm catalog-copy-link" data-copy-quest-link="${escapeHtml(group.wrapper.id)}" title="Copy a link that opens this module on this server">Copy link</button>`
            : ""
        }</div></div>`
      : "";
  return `
    <div class="mission-card-wrap catalog-card-wrap" data-module-key="${escapeHtml(
      group.key
    )}">
      <div class="catalog-card-face">
      <button type="button" class="challenge-card challenge-card-visual quest-module-card" data-module-key="${escapeHtml(
        group.key
      )}">
        <span class="card-visual" aria-hidden="true">
          <img src="${escapeHtml(cover)}" alt="" loading="lazy" width="640" height="360" />
        </span>
        <span class="card-body">
          <span class="num">${sponsor}<span class="scenario-tag learning-tag">${total} lesson${total === 1 ? "" : "s"}</span></span>
          <h3>${escapeHtml(label)}</h3>
          ${progress}
          <p>${escapeHtml(summary || status)}</p>
          <span class="cta">Open module →</span>
        </span>
        ${catalogAccessMarksHtml(catalogGroupAccessKinds(group))}
      </button>
      ${moduleActions}
      </div>
    </div>`;
}

function moduleSummaryHtml(group) {
  const cover = String(group?.coverImageUrl || "").trim();
  const sponsor = sponsorBadgeHtml({
    sponsorName: group.sponsorName,
    sponsorBanner: group.sponsorBanner,
  });
  const overview = String(group.overviewMd || "").trim();
  const summary = String(group.summary || "").trim();
  const progress = learningModuleProgressHtml(group, { compact: false });
  return `
    <section class="quest-module-summary">
      ${
        cover
          ? `<img class="quest-module-cover" src="${escapeHtml(
              cover
            )}" alt="" width="960" height="540" />`
          : ""
      }
      <div class="quest-module-summary-body">
        ${sponsor}
        ${
          summary
            ? `<p class="quest-module-lede">${escapeHtml(summary)}</p>`
            : ""
        }
        ${
          overview
            ? `<div class="quest-module-overview">${renderMarkdownSafe(overview, {
                allowImages: true,
                autolink: true,
              })}</div>`
            : ""
        }
        ${progress}
      </div>
    </section>`;
}

/**
 * On a touch screen the first tap lights the card and reveals its tools.
 * The next tap opens it. A pointer hover lights the card without this step.
 * @param {HTMLElement|null} wrap
 * @param {Event} ev
 */
function pickCatalogCardFirst(wrap, ev) {
  if (!wrap || !window.matchMedia("(hover: none)").matches) return false;
  if (wrap.classList.contains("is-picked")) return false;
  ev.preventDefault();
  ev.stopPropagation();
  const scope = wrap.closest(".quest-catalog-grid") || document;
  scope.querySelectorAll(".catalog-card-wrap.is-picked").forEach((el) => {
    el.classList.remove("is-picked");
  });
  wrap.classList.add("is-picked");
  return true;
}

function wireModuleCards(grid, kind, groups) {
  wireQuestIdCopyButtons(grid);
  grid.querySelectorAll(".quest-module-card").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      const wrap = btn.closest(".catalog-card-wrap");
      if (pickCatalogCardFirst(wrap, ev)) return;
      openQuestCatalog(kind, { moduleKey: btn.dataset.moduleKey });
    });
  });
  grid.querySelectorAll("[data-module-inspect]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const key = btn.dataset.moduleInspect;
      const group = (groups || []).find((g) => g.key === key);
      if (group?.wrapper) openQuestCatalogInspect(group.wrapper);
    });
  });
}

function paintModuleDetail(grid, group, kind, els) {
  const label =
    typeof group?.module === "string" && group.module.trim()
      ? group.module.trim()
      : "Learning lessons";
  if (els.titleEl) els.titleEl.textContent = label;
  if (els.blurbEl) {
    const bar = group ? learningModuleProgressHtml(group, { compact: true }) : "";
    els.blurbEl.innerHTML = `${bar}<span class="catalog-blurb-note">Summary first, then lessons in order · progress stays on this device.</span>`;
  }
  if (!group) {
    grid.innerHTML = `<p class="empty-hint muted">No lessons in this module.</p>`;
    if (els.status) {
      els.status.hidden = true;
      els.status.textContent = "";
    }
    return;
  }
  grid.innerHTML = `${moduleSummaryHtml(group)}<div id="catalog-module-lessons"></div>`;
  const host = grid.querySelector("#catalog-module-lessons");
  const lessons = group.entries || [];
  if (lessons.length && host) {
    paintCatalogEntries(host, lessons, kind, {
      groupBy: null,
      suggestId: state.questCatalogSuggestId || "",
    });
    const suggestId = state.questCatalogSuggestId;
    if (suggestId && typeof host.querySelector === "function") {
      const sel =
        typeof CSS !== "undefined" && CSS.escape
          ? CSS.escape(String(suggestId))
          : String(suggestId).replace(/"/g, "");
      host.querySelector(`[data-catalog-id="${sel}"]`)?.scrollIntoView?.({
        block: "nearest",
      });
    }
  } else if (host) {
    host.innerHTML = `<p class="empty-hint muted">No lessons loaded for this module yet.</p>`;
  }
  if (els.status) {
    els.status.hidden = false;
    els.status.textContent = `${lessons.length} lesson${
      lessons.length === 1 ? "" : "s"
    }`;
  }
}

/** Paint a flat list (preview or lessons), or group a large Local Library by theme. */
function paintCatalogEntries(grid, entries, kind, opts = {}) {
  const sections = opts.groupBy === "theme" && entries.length >= 6
    ? groupCatalogByTheme(entries)
    : [];
  if (sections.length > 1) {
    const cardOpts = { groupBy: "theme" };
    grid.innerHTML = sections
      .map(
        (sec) => `
      <section class="catalog-section" aria-label="${escapeHtml(sec.title)}">
        <h2 class="catalog-section-title">${escapeHtml(sec.title)}</h2>
        <div class="challenge-grid">${sec.entries
          .map((e) => catalogCardHtml(e, kind, cardOpts))
          .join("")}</div>
      </section>`
      )
      .join("");
  } else {
    const cardOpts = { suggestId: opts.suggestId };
    grid.innerHTML = `<div class="challenge-grid">${entries
      .map((e) => catalogCardHtml(e, kind, cardOpts))
      .join("")}</div>`;
  }

  wireQuestIdCopyButtons(grid);
  wireCatalogEntries(grid, entries);
}

function wireCatalogEntries(grid, entries) {
  void refreshQuestRatingHosts(grid);
  grid.querySelectorAll(".catalog-card-wrap[data-catalog-id]").forEach((wrap) => {
    const id = wrap.dataset.catalogId;
    const entry = entries.find((e) => e.id === id);
    wrap.querySelector(".catalog-play-card")?.addEventListener("click", (ev) => {
      if (pickCatalogCardFirst(wrap, ev)) return;
      void openCatalogEntry(entry);
    });
    wrap.querySelector(".catalog-dev")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (entry) openQuestCatalogInspect(entry);
    });
    wrap.querySelector(".catalog-board")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const qid = ev.currentTarget?.dataset?.catalogBoardId || entry?.id;
      if (qid) openQuestBoard(qid);
    });
    wrap.querySelector(".catalog-remove")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!entry?.canRemove) return;
      removeQuestFromLibrary(entry.id);
      flashToast("Removed from the Local Library.");
      renderQuestCatalog();
    });
  });
}

function renderQuestCatalog() {
  const kind = state.questCatalogKind || "library";
  const moduleKey = state.questCatalogModuleKey;
  const titleEl = $("#quest-catalog-title");
  const blurbEl = $("#quest-catalog-blurb");
  const grid = $("#quest-catalog-grid");
  const status = $("#quest-catalog-status");
  const importLabel = $("#btn-import-quest-label");
  const backBtn = $("#btn-quest-catalog-back");
  if (!grid) return;

  const parts = partitionCatalogQuests();
  const local = kind === "library";
  const pool = parts[kind];
  const top = catalogTopLevel(pool);
  if (importLabel) importLabel.hidden = !local;
  const filters = $("#quest-catalog-filters");
  if (filters) {
    filters.hidden = local || moduleKey != null;
    filters.querySelectorAll("[data-quest-filter]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.questFilter === kind));
    });
  }
  const title = local ? "Local Library" : "Warmer Sun Quests";
  if (backBtn) backBtn.textContent = moduleKey != null ? `← ${title}` : "← Quests";
  if (titleEl) titleEl.textContent = title;
  if (blurbEl) {
    const descriptions = {
      remote: "Browse all Quests published by Warmer Sun, newest first.",
      learning: missionPickSession
        ? "Pick a lesson for your party. The tutor is available in solo play."
        : "Choose a single lesson or open a module to see its lessons in order.",
      companions: "Explore an idea from a podcast, video or article by inventing a solution.",
      sponsored: "These Quests are funded by the partners named on each card.",
      personal: "Follow one person's work as emerging technology gets cheaper and more capable.",
      library: "Import a Quest or choose one from this installation’s quests/ folder.",
    };
    blurbEl.textContent = descriptions[kind];
  }

  if (moduleKey != null) {
    const groups = groupLearningModules(pool.filter((e) => isLearningEntry(e)));
    const group = groups.find((g) => g.key === String(moduleKey));
    paintModuleDetail(grid, group, kind, { titleEl, blurbEl, status });
  } else if (!top.groups.length && !top.standalone.length) {
    let empty = "No Quests match this filter yet.";
    if (!state.hostedQuestsLoaded) empty = "Loading Quests…";
    else if (local) empty = "Your Local Library is empty. Use Import Quest to add one.";
    else if (!parts.remote.length) {
      empty = state.remoteQuestsOk
        ? "No Warmer Sun Quests are available on this installation."
        : "Could not load Warmer Sun Quests. Try Refresh.";
    }
    grid.innerHTML = `<p class="empty-hint muted">${empty}</p>`;
    if (status) {
      status.hidden = true;
      status.textContent = "";
    }
  } else {
    if (local) {
      grid.innerHTML = top.groups.length
        ? `<div class="challenge-grid catalog-modules">${top.groups.map(moduleCardHtml).join("")}</div>`
        : "";
      wireModuleCards(grid, kind, top.groups);
      if (top.standalone.length) {
        const host = document.createElement("div");
        grid.appendChild(host);
        paintCatalogEntries(host, top.standalone, kind, { groupBy: "theme" });
      }
    } else {
      const cards = newestCatalogCards(pool, top.groups);
      grid.innerHTML = `<div class="challenge-grid">${cards.map(({ group, entry }) =>
        group ? moduleCardHtml(group) : catalogCardHtml(entry, kind)
      ).join("")}</div>`;
      wireModuleCards(grid, kind, top.groups);
      wireCatalogEntries(grid, top.standalone);
    }
    if (status) {
      status.hidden = false;
      const bits = [];
      if (top.groups.length) {
        bits.push(
          `${top.groups.length} module${top.groups.length === 1 ? "" : "s"}`
        );
      }
      if (top.standalone.length) {
        bits.push(
          `${top.standalone.length} Quest${top.standalone.length === 1 ? "" : "s"}`
        );
      }
      status.textContent = bits.join(" · ");
    }
  }

  if (!state.hostedQuestsLoaded) {
    void refreshHostedQuests({ silent: true }).then(() => {
      if (state.screen === "quest-catalog") renderQuestCatalog();
    });
  }
  if (!state.hostedTrendsLoaded) {
    void refreshHostedTrends({ silent: true });
  }
}

/** One theme card HTML for theme shelves. */
function themeCardHtml(g) {
  const tag = g.kind === "before" ? "Before it hits" : "Now";
  const cls = g.kind === "before" ? "flag-prevention" : "flag-problem";
  const cachedList = state.scenarioCache[g.id] || [];
  const cached = cachedList.length;
  const solvedOnTheme = cachedList.filter((m) => isMissionSolved(m.id)).length;
  const hint = cached
    ? solvedOnTheme
      ? `${cached} cached · ${solvedOnTheme} solved →`
      : `${cached} cached Challenges →`
    : "Generate Quests →";
  const img = problemVisualUrl(g.id);
  return `
      <button type="button" class="challenge-card challenge-card-visual" data-id="${g.id}">
        <span class="card-visual" aria-hidden="true">
          <img src="${escapeHtml(img)}" alt="" loading="lazy" width="640" height="360" />
        </span>
        <span class="card-body">
          <span class="num"><span class="flag ${cls}">${tag}</span></span>
          <h3>${escapeHtml(g.title)}</h3>
          <p>${escapeHtml(g.blurb)}</p>
          <span class="cta">${hint}</span>
        </span>
      </button>`;
}

/**
 * Theme picker: Start here row + shelf sections (not a flat shuffled wall).
 * Spark one-click Portside is separate (title CTA) and unchanged.
 */
function renderGlobals() {
  const root = $("#global-grid");
  if (!root) return;

  const byId = new Map(GLOBALS.map((g) => [g.id, g]));
  const startThemes = START_HERE_THEME_IDS.map((id) => byId.get(id)).filter(Boolean);

  const shelfSections = THEME_SHELVES.map((shelf) => {
    const themes = GLOBALS.filter((g) => g.shelf === shelf.id).sort((a, b) =>
      a.title.localeCompare(b.title)
    );
    return { shelf, themes };
  }).filter((s) => s.themes.length);

  // Orphans (missing shelf) still appear so nothing is lost
  const shelved = new Set(GLOBALS.filter((g) => g.shelf).map((g) => g.id));
  const orphans = GLOBALS.filter((g) => !shelved.has(g.id));

  let html = "";

  if (startThemes.length) {
    html += `
      <section class="theme-shelf theme-shelf-start" aria-labelledby="theme-shelf-start">
        <h2 id="theme-shelf-start" class="theme-shelf-title">Start here</h2>
        <p class="theme-shelf-blurb muted">Six solid first themes — or browse shelves below.</p>
        <div class="challenge-grid">${startThemes.map(themeCardHtml).join("")}</div>
      </section>`;
  }
  for (const { shelf, themes } of shelfSections) {
    html += `
      <section class="theme-shelf" aria-labelledby="theme-shelf-${escapeHtml(shelf.id)}">
        <h2 id="theme-shelf-${escapeHtml(shelf.id)}" class="theme-shelf-title">${escapeHtml(
          shelf.title
        )}</h2>
        <div class="challenge-grid">${themes.map(themeCardHtml).join("")}</div>
      </section>`;
  }
  if (orphans.length) {
    html += `
      <section class="theme-shelf" aria-labelledby="theme-shelf-more">
        <h2 id="theme-shelf-more" class="theme-shelf-title">More themes</h2>
        <div class="challenge-grid">${orphans.map(themeCardHtml).join("")}</div>
      </section>`;
  }

  root.innerHTML = html;
  root.querySelectorAll(".challenge-card[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.global = globalById(btn.dataset.id);
      showScreen("mission");
    });
  });
}

function setMissionStatus(text, { loading = false } = {}) {
  const el = $("#mission-status");
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = "";
    el.classList.remove("loading");
    return;
  }
  el.hidden = false;
  el.classList.toggle("loading", loading);
  el.innerHTML = loading
    ? `<span class="co-dots" aria-hidden="true"><i></i><i></i><i></i></span>${escapeHtml(text)}`
    : escapeHtml(text);
}

/**
 * Theme brief on the mission screen — readable while Challenges draft (static data).
 * @param {object | null} global
 * @param {{ drafting?: boolean }} [opts]
 */
function renderProblemBrief(global, { drafting = false } = {}) {
  const root = $("#problem-brief");
  if (!root) return;
  const brief = global ? briefForGlobal(global) : null;
  if (!brief) {
    root.hidden = true;
    refreshReadAloud(root);
    return;
  }
  root.hidden = false;
  root.classList.toggle("is-drafting", drafting);
  const title = $("#problem-brief-title");
  const sub = $("#problem-brief-sub");
  const stateEl = $("#problem-brief-state");
  const causesEl = $("#problem-brief-causes");
  const warnEl = $("#problem-brief-warnings");
  if (title) title.textContent = global.title || "About this problem";
  if (sub) {
    sub.textContent = drafting
      ? "Read this while Quests draft — then pick one to invent for."
      : "Context for this theme. Pick a Quest below to invent.";
  }
  if (stateEl) stateEl.textContent = brief.currentState;
  if (causesEl) causesEl.textContent = brief.rootCauses;
  if (warnEl) warnEl.textContent = brief.warnings;
  attachReadAloud(root, {
    getText: () => {
      const parts = [];
      if (brief.currentState) {
        parts.push(formatHeadingForSpeech("Current state"), brief.currentState);
      }
      if (brief.rootCauses) {
        parts.push(formatHeadingForSpeech("Root causes"), brief.rootCauses);
      }
      if (brief.warnings) {
        parts.push(formatHeadingForSpeech("Warnings for inventors"), brief.warnings);
      }
      return parts.join("\n\n");
    },
  });
}

/** Neutral loading shells — no draft titles that get replaced when AI finishes */
function paintMissionSkeletons(count = SCENARIO_COUNT) {
  const grid = $("#mission-grid");
  if (!grid) return;
  grid.classList.add("mission-grid-loading");
  grid.innerHTML = Array.from({ length: count }, (_, i) => {
    return `
    <div class="challenge-card mission-skeleton" aria-hidden="true">
      <span class="skel skel-line skel-short"></span>
      <span class="skel skel-line skel-title"></span>
      <span class="skel skel-line"></span>
      <span class="skel skel-line"></span>
      <span class="skel skel-line skel-mid"></span>
      <span class="skel skel-cta">Challenge ${i + 1}</span>
    </div>`;
  }).join("");
}

function paintMissionCards(list, { disabled = false } = {}) {
  const grid = $("#mission-grid");
  if (!grid) return;
  grid.classList.toggle("mission-grid-loading", disabled);
  if (!list.length) {
    grid.innerHTML = `<p class="empty-hint">No Challenges yet — try Generate new Challenges.</p>`;
    return;
  }
  grid.innerHTML = list
    .map((m) => {
      const tag =
        m.source === "curated"
          ? "curated"
          : m.source === "generated"
            ? "generated"
            : m.source || "generated";
      const tagLabel =
        m.source === "curated"
          ? "Curated"
          : m.source === "generated"
            ? "Challenge"
            : "Quest";
      const solved = isMissionSolved(m.id);
      const blurb = String(m.summary || "").trim()
        ? m.summary
        : m.briefMd
          ? excerptFromBrief(m.briefMd, 180)
          : (m.scene || "").slice(0, 180);
      const ellipsis =
        !m.summary && !m.briefMd && (m.scene || "").length > 180 ? "…" : "";
      return `
    <div class="mission-card-wrap">
      <button type="button" class="challenge-card ${disabled ? "disabled" : ""} ${
        solved ? "solved" : ""
      }" data-id="${escapeHtml(m.id)}" ${disabled ? "disabled aria-disabled=\"true\"" : ""}>
        <span class="num">${escapeHtml(m.place)} · ${m.startYear || GAME.startYear}
          <span class="scenario-tag ${tag}">${tagLabel}</span>
          ${questMetaBadgesHtml(m)}
          ${solved ? `<span class="scenario-tag solved-tag" title="You already deployed a solution here">Solved</span>` : ""}
        </span>
        <h3>${escapeHtml(m.title)}</h3>
        <p>${escapeHtml(blurb)}${ellipsis}</p>
        ${
          m.stakeholder
            ? `<p class="stakeholder-line">Stakeholder: ${escapeHtml(m.stakeholder)}</p>`
            : ""
        }
        <span class="cta">${
          disabled ? "Preparing…" : solved ? "Play again →" : "Invent here →"
        }</span>
      </button>
    </div>`;
    })
    .join("");
  if (disabled) return;
  grid.querySelectorAll(".challenge-card:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.scenariosLoading) return;
      const mission = state.missionChoices.find((m) => m.id === btn.dataset.id);
      if (mission) startMission(mission);
    });
  });
}

function isScenarioCacheFresh(list) {
  if (!Array.isArray(list) || !list.length) return false;
  return list.every((m) => {
    const id = String(m?.id || "");
    if (id.startsWith("gen-")) return id.endsWith(`-${SCENARIO_PACK_REV}`);
    return m?.source === "generated";
  });
}

async function ensureScenarios(global, { force = false } = {}) {
  if (!global) return [];
  // Prefer last cached set (unless user asked for a fresh generation).
  // Ignore packs whose ids were minted under a different SCENARIO_PACK_REV.
  const cachedList = !force && state.scenarioCache[global.id]?.length
    ? state.scenarioCache[global.id]
    : null;
  if (isScenarioCacheFresh(cachedList)) {
    return cachedList.slice(0, SCENARIO_COUNT);
  }

  // Product default: curated seed packs for every theme (not AI one-shots).
  // "Generate new set" (force) still tries the AI, then falls back to salted seeds.
  const seedLocal = () => {
    const localPack = localScenariosForGlobal(global, {
      count: SCENARIO_COUNT,
      salt: force ? Date.now() % 10000 : 0,
    })
      .map((m) => normalizeMission({ ...m, source: "curated" }, global.id))
      .slice(0, SCENARIO_COUNT);
    return cacheScenariosForGlobal(global.id, localPack);
  };

  if (!force || GAME.decisionsApiOnly) {
    return seedLocal();
  }

  try {
    const res = await apiFetch("/api/co-invent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "generate-scenarios",
        clientSessionId: getClientSessionId(),
        messages: [{ role: "user", content: "[Generate Quests]" }],
        context: {
          globalTheme: {
            id: global.id,
            title: global.title,
            blurb: global.blurb,
            kind: global.kind,
          },
          scenarioCount: SCENARIO_COUNT,
          seedMissions: localScenariosForGlobal(global, { count: SCENARIO_COUNT }).map((m) => ({
            id: m.id,
            title: m.title,
            place: m.place,
            scene: m.scene,
            summary: m.summary,
            briefMd: m.briefMd,
            stakeholder: m.stakeholder,
            suggested: m.suggested,
            suggestedWhy: m.suggestedWhy,
            visionTheme: m.visionTheme,
            pressure: m.pressure,
            collapseYear: m.collapseYear,
          })),
          forceRegen: force,
          availableTechs: TECHS.map((t) => techForAi(t, GAME.startYear)),
          year: GAME.startYear,
          depthCharacter: global.depthCharacter || undefined,
          guidance:
            "Quests are concrete, on-topic crisis episodes under this theme. Write in dead-simple plain English — no cryptic vignettes, no 'Who designs…' riddles, no boilerplate. " +
            "Different geographies, stakeholders, and angles. Inventable with emerging tech. " +
            BRIEF_MD_RECIPE +
            " Each Quest needs briefMd with those exact four headings (## The place, ## What's in the way, ## The bigger problem, ## Your job — 1–2 plain sentences each), 3–5 fitting suggested techs, and a concrete suggestedWhy for each suggested tech. " +
            "Crisis meter names (pressure keys) MUST name BAD things (higher = worse, 5 collapses): e.g. Dirty Air, Missed Threats, Public Distrust, Income Loss — NEVER positive labels like Trust, Jobs, Safety, or Access. " +
            "Each present pressure role MUST include description: 1 plain sentence explaining what gets worse in this place as the meter climbs. " +
            "Never camelCase or jargon ids (not AlleyPM, BenzeneSpikes, GensetHours). " +
            "Challenges must match the theme's true frontline scale: Asteroid = planetary defense & impact warning; Nuclear = early-warning & escalation control; Chem-Bio = DNA screening & pathogen/precursor defense; Rogue SI = frontier AI oversight & control.",
        },
      }),
    });
    const data = await res.json();
    const scenarios = Array.isArray(data.scenarios) ? data.scenarios : [];
    if (scenarios.length >= 2) {
      const normalized = scenarios
        .map((m) => normalizeMission(m, global.id))
        .slice(0, SCENARIO_COUNT);
      return cacheScenariosForGlobal(global.id, normalized);
    }
  } catch {
    /* fall through to local pack */
  }

  return seedLocal();
}


/** HTML chip for non-default starting resources on selection cards. */
function resourceOverrideBadgeHtml(resources) {
  const label = resourceOverrideLabel(resources);
  if (!label) return "";
  return `<span class="scenario-tag resources-tag" title="Starting resources for this Quest">Start · ${escapeHtml(
    label
  )}</span>`;
}

/** HTML chip when a Quest enables only a subset of crisis roles (local/global/support). */
function crisisRolesBadgeHtml(crisisRoles) {
  const label = crisisRolesLabel(crisisRoles);
  if (!label) return "";
  return `<span class="scenario-tag crisis-tag" title="Crisis meters on this Quest (only these perspectives)">Crisis · ${escapeHtml(
    label
  )}</span>`;
}

/** Learning-module chip on selection cards (module title; bar lives on catalog/invent). */
function learningModuleBadgeHtml(mission) {
  if (!mission || typeof mission !== "object") return "";
  const title = typeof mission.module === "string" ? mission.module.trim() : "";
  if (title) {
    return `<span class="scenario-tag learning-tag" title="Learning module">Learn · ${escapeHtml(
      title
    )}</span>`;
  }
  if (mission.isLearningModule) {
    return `<span class="scenario-tag learning-tag" title="Learning module">Learning module</span>`;
  }
  return "";
}

/** Sponsor attribution chip (text only). */
function sponsorBadgeHtml(mission) {
  if (!mission || typeof mission !== "object") return "";
  const name = String(mission.sponsorName || "").trim();
  if (!name) return "";
  const banner = String(mission.sponsorBanner || "").trim();
  const title = banner
    ? `Sponsored by ${name} — ${banner}`
    : `Sponsored by ${name}`;
  return `<span class="scenario-tag sponsor-tag" title="${escapeHtml(
    title
  )}">Sponsored · ${escapeHtml(name)}</span>`;
}

/** Resource + crisis + learning + sponsor chips for selection cards / lists. */
function questMetaBadgesHtml(mission) {
  if (!mission || typeof mission !== "object") return "";
  return (
    (mission.focus === "personal"
      ? `<span class="scenario-tag crisis-tag" title="This quest is about one person's work">Personal</span>`
      : "") +
    sponsorBadgeHtml(mission) +
    learningModuleBadgeHtml(mission) +
    resourceOverrideBadgeHtml(mission.resources) +
    crisisRolesBadgeHtml(mission.crisisRoles)
  );
}

/** Clean Water pack entry the tutorial always pins to the top of the Quest list. */
function tutorialPaddyMission() {
  const g = globalById("water");
  if (!g) return null;
  const raw = localScenariosForGlobal(g, { count: 8, salt: 0 }).find((m) =>
    /paddy step wells/i.test(`${m?.place || ""} ${m?.title || ""}`)
  );
  if (!raw) return null;
  return normalizeMission({ ...raw, source: "curated" }, "water");
}

function pinTutorialMissions(list) {
  const paddy = tutorialPaddyMission();
  if (!paddy) return list || [];
  const rest = (list || []).filter(
    (m) =>
      m &&
      m.id !== paddy.id &&
      !/paddy step wells/i.test(`${m.place || ""} ${m.title || ""}`)
  );
  return [paddy, ...rest].slice(0, SCENARIO_COUNT);
}

async function renderMissions({ force = false } = {}) {
  const g = state.global;
  $("#mission-global-title").textContent = g ? g.title : "Local Challenges";
  $("#mission-global-blurb").textContent = g
    ? `${g.blurb} — several concrete places living a piece of this. Pick one to invent for.`
    : "Pick a concrete place.";
  const regenBtn = $("#btn-regen-scenarios");
  if (regenBtn) regenBtn.hidden = !g;

  if (!g) {
    state.missionChoices = [];
    paintMissionCards([]);
    setMissionStatus("");
    renderProblemBrief(null);
    return;
  }

  // Tutorial always offers the Paddy Step Wells card, even before a theme cache exists.
  if (state.tutorialRun && g.id === "water") {
    const paddy = tutorialPaddyMission();
    const cached = state.scenarioCache[g.id] || [];
    const list = pinTutorialMissions(cached.length ? cached : paddy ? [paddy] : []);
    state.missionChoices = list;
    state.scenariosLoading = false;
    paintMissionCards(list, { disabled: false });
    renderProblemBrief(g, { drafting: false });
    setMissionStatus("Tutorial Quest — Fertilizer runoff fouling the Paddy Step Wells.");
    if (regenBtn) {
      regenBtn.disabled = true;
      regenBtn.textContent = "Generate new Quests";
    }
    return;
  }

  // Brief is static — show immediately so the learner can read during drafting
  renderProblemBrief(g, { drafting: true });

  const cached =
    !force && isScenarioCacheFresh(state.scenarioCache[g.id])
      ? state.scenarioCache[g.id]
      : null;
  const needsGenerate = force || !cached?.length;

  // Ready cache (last 4): clickable immediately — no network wait
  if (!needsGenerate) {
    const list = cached.slice(0, SCENARIO_COUNT);
    state.missionChoices = list;
    state.scenariosLoading = false;
    paintMissionCards(list, { disabled: false });
    void preloadBuiltInConsiderations(list);
    renderProblemBrief(g, { drafting: false });
    const solvedN = list.filter((m) => isMissionSolved(m.id)).length;
    setMissionStatus(
      solvedN
        ? `${list.length} Quests (${solvedN} solved — still playable). Generate new to replace the set.`
        : `${list.length} Quests. Pick one, or generate a new set.`
    );
    if (regenBtn) {
      regenBtn.disabled = false;
      regenBtn.textContent = "Generate new Quests";
    }
    return;
  }

  // Skeletons only while generating — avoid flashing placeholder plot lines
  // (e.g. "A deadline arrives in East Works") that get replaced by the AI set.
  state.missionChoices = [];
  state.scenariosLoading = true;
  paintMissionSkeletons(SCENARIO_COUNT);
  setMissionStatus(
    force ? "Generating a fresh set of Quests…" : "Drafting Quests…",
    { loading: true }
  );
  if (regenBtn) regenBtn.disabled = true;

  try {
    const rawList = await ensureScenarios(g, { force });
    if (state.global?.id !== g.id) return;
    const list = rawList;
    state.missionChoices = list;
    paintMissionCards(list, { disabled: false });
    void preloadBuiltInConsiderations(list);
    renderProblemBrief(g, { drafting: false });
    const curated = list.filter((m) => m.source === "curated").length;
    const gen = list.filter((m) => m.source === "generated").length;
    const solvedN = list.filter((m) => isMissionSolved(m.id)).length;
    let msg = curated
      ? `${list.length} Challenges (${curated} curated · ${gen} generated). Pick one to invent for.`
      : `${list.length} Quests. Pick one to invent for.`;
    if (solvedN) msg += ` ${solvedN} already solved — you can play them again.`;
    if (force) msg = `New set ready (${list.length}). ` + msg;
    setMissionStatus(msg);
  } finally {
    if (state.global?.id === g.id) {
      state.scenariosLoading = false;
      if (regenBtn) {
        regenBtn.disabled = false;
        regenBtn.textContent = "Generate new Quests";
      }
    }
  }
}

/**
 * Multiplayer reuses solo theme → mission screens.
 * When set, picking a mission calls onSelect instead of starting solo workshop.
 * @type {null | { onSelect: (mission: object, global: object|null) => void, onCancel?: () => void }}
 */
let missionPickSession = null;

/**
 * Begin the exact solo crisis → Quest pick flow for multiplayer.
 * @param {{ onSelect: Function, onCancel?: Function }} handler
 */
function beginMissionPick(handler) {
  missionPickSession = handler || null;
  state.global = null;
  state.missionChoices = [];
  state.scenariosLoading = false;
  void refreshHostedQuests({ silent: true }).then(() => {
    if (state.screen === "quest-hub") renderQuestHub();
    if (state.screen === "quest-catalog") renderQuestCatalog();
  });
  void refreshHostedTrends({ silent: true });
  showScreen("quest-hub");
}

function clearMissionPickSession() {
  missionPickSession = null;
}

const HOSTED_SUBSCRIBE_URL = "https://warmersun.com/portal/subscribe";
const HOSTED_TITLE_LAUNCH_IDS = new Set([
  "btn-start",
  "btn-choose-theme",
  "btn-tutorial",
  "btn-surprise",
  "btn-friends",
  "btn-cloud-continue",
]);
// Unknown is never equivalent to self-host or to a verified subscription.
let hostedPlanState = {
  cloudAi: null,
  entitled: false,
  content: false,
  grokAvailable: true,
  jevAvailable: false,
  serverDecisionsApiOnly: false,
  tier: "grok",
  canToggle: false,
  tierReason: "self_host",
  topUpUrl: "",
  contentSubscribeUrl: HOSTED_SUBSCRIBE_URL,
  subscribeUrl: HOSTED_SUBSCRIBE_URL,
};
let hostedPlanRedirecting = false;
let hostedPlanCheck = null;
let hostedLaunchSettled = false;
let hostedLaunchReplay = null;
let hostedLaunchFlushing = false;

function hostedPlanUnavailable(authFailure = false) {
  hostedLaunchSettled = false;
  hostedPlanState.entitled = false;
  hostedPlanState.content = false;
  flashToast(
    authFailure && isClerkSignedIn()
      ? "You are signed in, but the account service could not verify your session. Play is paused. Try your play action again to retry."
      : "Could not verify account/subscription access. Play is paused. Try your play action again to retry.",
    { durationMs: 10000 }
  );
  return true;
}

function hostedPlanBlocksMission(mission) {
  if (!hostedLaunchSettled) return true;
  if (hostedPlanState.cloudAi === false) return false;
  if (!isClerkSignedIn()) {
    openCloudSignIn({ sameTab: true });
    return true;
  }
  if (catalogTileRequiresContentPlan(mission)) {
    if (hostedPlanState.content) return false;
    redirectHostedSubscribe(hostedPlanState.contentSubscribeUrl);
    return true;
  }
  // Signed-in accounts can always play open/account quests:
  // with credits -> Grok (premium), at 0 credits -> Jev (free).
  return false;
}

function redirectHostedSubscribe(urlOverride) {
  if (hostedPlanRedirecting) return;
  hostedPlanRedirecting = true;
  const url = urlOverride || hostedPlanState.subscribeUrl || HOSTED_SUBSCRIBE_URL;
  try {
    location.assign(url);
  } catch {
    hostedPlanRedirecting = false;
  }
}

/**
 * Returns true whenever play must stop, including pending/failed verification.
 * Only a verified health response can identify an open self-host. A backend 401
 * is not evidence that the browser's Clerk session is absent: never sign it out
 * or send it around the sign-in redirect loop. A new play action retries.
 * Share verification, but evaluate each caller's lesson exception separately.
 */
async function enforceHostedPlan({ mission, boot } = {}) {
  if (hostedPlanRedirecting) return true;
  if (!hostedPlanCheck) {
    hostedLaunchSettled = false;
    hostedPlanState.entitled = false;
    hostedPlanState.content = false;
    hostedPlanCheck = (async () => {
      await Promise.race([
        whenAuthReady(),
        new Promise((r) => setTimeout(r, 4000)),
      ]);
      const res = await fetch("/api/health", { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return hostedPlanUnavailable();
      const data = await res.json();
      if (typeof data?.cloudAi !== "boolean") return hostedPlanUnavailable();
      aiDeals.configure(data.cloudAi ? data.aiCacheOperations : []);
      const serverLocked = Boolean(
        data?.config?.FF_DECISIONS_API_ONLY ?? data?.features?.decisionsApiOnly ?? false
      );
      const grokAvailable =
        typeof data?.engines?.grok === "boolean"
          ? data.engines.grok
          : !serverLocked;
      const jevAvailable =
        typeof data?.engines?.jev === "boolean"
          ? data.engines.jev
          : serverLocked;
      if (!data.cloudAi) {
        hostedPlanState = {
          cloudAi: false,
          entitled: true,
          content: true,
          grokAvailable,
          jevAvailable,
          serverDecisionsApiOnly: serverLocked,
          tier: serverLocked ? "jev" : "grok",
          canToggle: !serverLocked && grokAvailable && jevAvailable,
          tierReason: serverLocked ? "server_locked" : "self_host",
          topUpUrl: "",
          contentSubscribeUrl: HOSTED_SUBSCRIBE_URL,
          subscribeUrl: HOSTED_SUBSCRIBE_URL,
        };
        hostedLaunchSettled = true;
        paintAiUsageMeters(null);
        if (typeof syncHostedAiTier === "function") syncHostedAiTier(hostedPlanState);
        return false;
      }
      hostedPlanState = {
        cloudAi: true,
        entitled: false,
        content: false,
        grokAvailable,
        jevAvailable,
        serverDecisionsApiOnly: serverLocked,
        tier: "jev",
        canToggle: false,
        tierReason: "free_tier",
        topUpUrl: "",
        contentSubscribeUrl: HOSTED_SUBSCRIBE_URL,
        subscribeUrl: HOSTED_SUBSCRIBE_URL,
      };
      if (!isClerkSignedIn()) {
        if (typeof renderAiTierControls === "function") renderAiTierControls();
        return true;
      }
      const me = await apiFetch("/api/me", { signal: AbortSignal.timeout(10000) });
      if (me.status === 401) return hostedPlanUnavailable(true);
      const account = await me.json();
      if (!me.ok || account?.ok !== true || account?.signedIn !== true ||
          typeof account?.subscription?.entitled !== "boolean") {
        return hostedPlanUnavailable();
      }
      // The session may have disappeared while the account request was pending.
      if (!isClerkSignedIn()) return true;
      if (dealOwner && dealOwner !== account.userId) aiDeals.reset();
      dealOwner = account.userId || "";
      const sub = account.subscription;
      const contentEntitled =
        typeof sub.content === "boolean"
          ? sub.content && (!sub.planSlug || sub.planSlug === "content")
          : sub.planSlug
            ? sub.planSlug === "content" && sub.entitled
            : sub.entitled;
      const contentSubscribeUrl = String(sub.subscribeUrl || HOSTED_SUBSCRIBE_URL);
      const topUpUrl = String(account.usage?.topUpUrl || sub.topUpUrl || "");
      hostedPlanState = {
        cloudAi: true,
        entitled: sub.entitled,
        content: Boolean(contentEntitled),
        grokAvailable,
        jevAvailable,
        serverDecisionsApiOnly: serverLocked,
        tier: sub.entitled && !serverLocked ? "grok" : "jev",
        canToggle: Boolean(sub.entitled && !serverLocked && grokAvailable && jevAvailable),
        tierReason: serverLocked ? "server_locked" : sub.entitled ? "premium" : "free_tier",
        topUpUrl,
        contentSubscribeUrl,
        subscribeUrl: String(topUpUrl || contentSubscribeUrl),
      };
      hostedLaunchSettled = true;
      paintAiUsageMeters(account.usage ?? null);
      if (typeof syncHostedAiTier === "function") syncHostedAiTier(hostedPlanState);
      return false;
    })().catch(() => hostedPlanUnavailable()).finally(() => {
      hostedPlanCheck = null;
    });
  }
  const blocked = await hostedPlanCheck;
  if (blocked) {
    if (hostedPlanState.cloudAi && !isClerkSignedIn()) openCloudSignIn({ sameTab: true });
    return true;
  }
  if (hostedPlanState.cloudAi === false) return false;
  if (!isClerkSignedIn()) {
    openCloudSignIn({ sameTab: true });
    return true;
  }
  let lesson = catalogLessonSkipsPlan(mission);
  let paid = catalogTileRequiresContentPlan(mission);
  // An explicit mission must not inherit an unrelated lesson URL's exception.
  const intent = !mission && parseDeepLink(typeof location !== "undefined" ? location.href : "");
  if ((!hostedPlanState.entitled || !hostedPlanState.content) && intent?.token) {
    try {
      const id = sanitizeQuestToken(intent.token);
      if (id) {
        const looked = await lookupQuestById(id, { fetchImpl: apiFetch });
        lesson = catalogLessonSkipsPlan(looked.tile);
        paid = catalogTileRequiresContentPlan(looked.tile);
      }
    } catch {
      lesson = false;
      paid = false;
    }
  }
  if (
    hostedSessionAllowed({
      cloudAi: true,
      signedIn: true,
      entitled: hostedPlanState.entitled,
      content: hostedPlanState.content,
      paid,
      lesson,
    })
  ) {
    return false;
  }
  if (boot && !mission && !intent?.token) return false;
  redirectHostedSubscribe(paid ? hostedPlanState.contentSubscribeUrl : undefined);
  return true;
}

/**
 * Clicks on title play actions wait until the hosted check settles.
 * A click during that wait cannot start a local run.
 */
function holdHostedTitleLaunch() {
  document.addEventListener(
    "click",
    (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest("button") : null;
      if (!btn || !HOSTED_TITLE_LAUNCH_IDS.has(btn.id)) return;
      if (hostedLaunchSettled) {
        // Continue may restore an account-only lesson; check its actual mission.
        const mission = btn.id === "btn-cloud-continue"
          ? state.cloudContinue?.play?.mission || state.cloudContinue?.mission
          : null;
        if (hostedPlanBlocksMission(mission)) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
        return;
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      hostedLaunchReplay = btn.id;
      void flushHostedLaunchReplay();
    },
    true
  );
}

async function flushHostedLaunchReplay() {
  if (hostedLaunchFlushing) return;
  hostedLaunchFlushing = true;
  try {
    const mission = hostedLaunchReplay === "btn-cloud-continue"
      ? state.cloudContinue?.play?.mission || state.cloudContinue?.mission
      : null;
    const blocked = await enforceHostedPlan({ mission });
    const id = hostedLaunchReplay;
    hostedLaunchReplay = null;
    if (blocked || !id) return;
    if (hostedPlanState.cloudAi && !isClerkSignedIn()) return;
    document.getElementById(id)?.click();
  } finally {
    hostedLaunchFlushing = false;
    if (hostedLaunchReplay) void flushHostedLaunchReplay();
  }
}

function startMission(mission, opts = {}) {
  if (!hostedLaunchSettled) {
    void (async () => {
      const blocked = await enforceHostedPlan({ mission });
      if (!blocked) startMission(mission, opts);
    })();
    return false;
  }
  if (state.scenariosLoading) {
    flashToast("Challenges still drafting — wait a moment.");
    return false;
  }
  if (!mission) return false;
  if (hostedPlanBlocksMission(mission)) {
    return false;
  }

  // Multiplayer intercept — same cards, different continue
  if (missionPickSession) {
    const global = globalById(mission.globalId) || state.global;
    const normalizedPick = normalizeMission(mission, mission.globalId || global?.id);
    const handed = { ...mission, ...normalizedPick, id: mission.id || normalizedPick.id };
    const pinnedPick = prepareRunWorld(handed, {
      loadedBank: getWorldForesightBank(),
      year: handed.startYear,
    });
    if (!pinnedPick.ok) {
      flashToast(pinnedPick.message);
      return false;
    }
    delete handed.pinnedPredictionsBank;
    handed.runWorld = pinnedPick.world;
    const session = missionPickSession;
    missionPickSession = null;
    try {
      resetCapabilityExplorerRun();
      session.onSelect(handed, global);
    } catch (e) {
      console.error("[mission pick]", e);
      flashToast(e.message || "Could not start Friends mission");
      return false;
    }
    return true;
  }

  // Normalize so AI camelCase meter ids become human labels (Benzene Spikes, not BenzeneSpikes)
  const normalized = normalizeMission(mission, mission.globalId || state.global?.id);
  // Prefer normalized learning fields; strip stray module/lesson metadata from raw mission
  // so theme/sponsored quests never paint invent lesson progress by accident.
  const merged = { ...mission, ...normalized, id: mission.id || normalized.id };
  if (normalized.isLearningModule !== true) {
    delete merged.module;
    delete merged.lesson;
    delete merged.totalLessons;
    delete merged.aiTutorContext;
    delete merged.isLearningModule;
  }
  if (!merged.packageRef && opts.restore?.play?.mission?.companion) {
    const access = merged.access || mission.access || "open";
    const parsed = parseCompanion(opts.restore.play.mission.companion, { access });
    if (parsed.ok) merged.companion = parsed.value;
  }
  const pinned = prepareRunWorld(merged, {
    loadedBank: getWorldForesightBank(),
    restoring: Boolean(opts.restore),
    restoreBank: opts.restore
      ? opts.restore.play?.predictionsBank || opts.restore.predictionsBank || null
      : null,
    year: opts.restore?.year || merged.startYear,
  });
  if (!pinned.ok) {
    flashToast(pinned.message);
    return false;
  }
  resetCapabilityExplorerRun();
  state.restoredRun = Boolean(opts.restore);
  state.wishFirstSkipped = state.restoredRun;
  state.domainFilter = "all";
  state.trayShowAll = false;
  state.runWorld = pinned.world;
  state.pinnedPredictionsBank = null;
  delete merged.pinnedPredictionsBank;
  merged.runWorld = pinned.world;
  state.companionReflection = "";
  state.mission = merged;
  if (merged.considerationDeck) {
    const checked = validateConsiderationDeck(merged.considerationDeck, {
      questId: considerationQuestId(merged),
      bank: activeWorkshopPredictionsBank() ?? null,
    });
    if (checked.ok) merged.considerationDeck = checked.deck;
    else delete merged.considerationDeck;
  }
  let needsBuiltInConsiderationsBind = false;
  if (
    !opts.restore &&
    !merged.considerationDeck &&
    !merged.packageRef &&
    !state.tutorialRun &&
    !isMultiplayerOrHotseat()
  ) {
    const cachedDeck = getCachedBuiltInConsiderationDeck(merged, {
      bank: activeWorkshopPredictionsBank(),
    });
    if (cachedDeck) merged.considerationDeck = cachedDeck;
    else needsBuiltInConsiderationsBind = true;
  }
  resetQuestBriefing({
    clearDismissed: !opts.restore,
  });
  // resetQuestBriefing just cleared every dismiss flag. The 90-second quest
  // is the board itself, so mark this mission briefed again before the walk paints.
  if (state.tutorialRun && merged?.id) {
    setBriefingDismissed(merged.id, true);
  }
  const restored = applyContinueSnapshot(
    {
      cloudRunId: null,
      pathwayBoard: null,
      year: merged.startYear,
      tutorSessionActive: Boolean(merged.isLearningModule),
    },
    opts.restore || null
  );
  state.cloudRunId = restored.cloudRunId;
  aiDeals.reset(restored.play?.aiDeals);
  cloudRunStart = restored.skipNewRun ? null : postCloudRunStart(merged);
  // Clear invent progress immediately (before first paint) for non-learning quests
  if (!shouldShowInventLessonProgress(merged)) {
    hideInventLessonProgress();
  }
  state.global = globalById(state.mission.globalId) || state.global;
  state.year = restored.year != null ? restored.year : state.mission.startYear;
  state.turn = 0;
  state.waits = 0;
  state.pressure = clonePressure(state.mission.pressure);
  state.selectedTechIds = [];
  state.learnOrder = [];
  ideaSparkCache.clear();
  ideaSparkInflight.clear();
  ideaSparkPicked.clear();
  ideaSparkJobCurrent.clear();
  ideaSparksBusy = false;
  focusedTechId = null;
  state.trayShowAll = false;
  state.conceptSeen = [];
  pathwayWorkshop?.resetCreateMode?.();
  closeIdeaDeck();
  state.inventionName = "";
  state.inventionHow = "";
  state.inventionImpact = "";
  state.storyFace = "how";
  state.pathwayBoard = createEmptyBoard();
  state.challengePassed = false;
  state.challengeAngle = null;
  state.challengeText = "";
  state.challengeQuestion = "";
  state.challengeAnswer = "";
  state.challengeFeedback = "";
  state.challengeVerdict = null;
  state.challengeFails = 0;
  state.hadChallengeAttempt = false;
  state.lastChallengeVerdict = null;
  state.domainFilter = "all";
  // Learning modules keep a tutor session ready; the invent screen always
  // starts on Future Vision (briefing walk). Co-Inventor is opt-in.
  state.tutorSessionActive =
    restored.skipNewRun && typeof restored.tutorSessionActive === "boolean"
      ? restored.tutorSessionActive
      : Boolean(state.mission?.isLearningModule);
  state.sideTab = "vision";
  clearCaptainLog();
  captainLogFollowLatest = true;
  state.challengeSideTab = "vision";
  state.challengeVisionBeat = null;
  state.lastNews = "";
  state.waitReport = "";
  state.lastYearBulletin = null;
  lastYearPulseKey = null;
  resetInfoBannerTimers();
  state.outcome = null;
  state.superheroStory = createEmptySuperheroStory();
  state.runReport = null;
  state.aiTiming = null;
  resetStoryEdits();
  // Drop any prior invent's assess spinner / debounce
  clearTimeout(_aiTimingTimer);
  _aiTimingTimer = null;
  _aiTimingPending = false;
  _aiTimingInFlight = false;
  _aiTimingGen += 1;
  lastFeasibilityLightLevel = "red";
  lastSettledTiming = null;
  state.timingLevelAtDeploy = null;
  const res = state.mission?.resources || mission.resources || {};
  state.apMax = res.apMax ?? GAME.apMax ?? 3;
  state.ap = state.apMax;
  // The 90-second loop places two techs, asks once, and answers one roadblock.
  // Default AP 3 runs out on that last reply. The economy formulas stay as they are.
  if (state.tutorialRun && state.apMax < 4) {
    state.apMax = 4;
    state.ap = 4;
  }
  state.apSpentThisTurn = 0;
  state.turnPhase = "act";
  state.pendingAi = null;
  state.lastWriteSnapshot = { name: "", how: "", impact: "" };
  state.budgetCap = res.startingBudget ?? GAME.startingBudget ?? 5;
  state.willCap = res.startingWill ?? GAME.startingWill ?? 3;
  state.budget = state.budgetCap;
  state.will = state.willCap;
  state.willSpent = 0;
  state.rdCount = 0;
  state.freeTechIds = [];
  state.pathwayEasePaid = {};
  state.rules = seedLiveRules(
    state.mission?.rules || merged.rules,
    state.mission?.startYear ?? GAME.startYear ?? 2026
  );
  state.considerations = [];
  dismissFuturistCard();
  closeConsiderationsModal({ force: true });
  // Select the board and its records together, before applying any board-derived play state.
  const mirrored = restored.skipNewRun && readNewerPathwayMirror(
    state.mission?.id, state.cloudRunId, restored.pathwayBoard
  );
  if (mirrored) {
    restored.skipSeed = true;
    restored.pathwayBoard = mirrored.board;
    restored.play = { ...restored.play, considerations: mirrored.considerations ?? [] };
  }
  applyRestoredPlay(restored.play, restored.pathwayBoard);
  state.lastWriteSnapshot = {
    name: state.inventionName || "",
    how: state.inventionHow || "",
    impact: state.inventionImpact || "",
  };
  state.scrutiny = null;
  state.elegancePivotPenalty = false;
  state.challengeClearMode = null;
  state.scrutinyMoveMode = null;
  // Never carry Friends standings into a solo mission outcome
  if (!missionPickSession && !mpBridge()) {
    state.mp = null;
    state.mpOutcome = null;
  }
  resetDeployBayState();
  if (state.vision) state.vision.newSession();
  // Seed the pathway board before the first Workshop paint — skip when Continue restored a board
  try {
    const workshop = ensurePathwayWorkshop();
    if (restored.skipSeed && restored.pathwayBoard) {
      restoringMissionBoard = true;
      try {
        const saved = restored.pathwayBoard;
        const incoming = migrateToPathwayBoard(saved);
        incoming.questYear = state.year;
        if (Array.isArray(restored.play?.rules)) {
          incoming.rules = cloneRules(state.rules);
        } else if (Array.isArray(incoming.rules) && incoming.rules.length) {
          state.rules = cloneRules(incoming.rules);
        }
        incoming.activeConsiderationIds = activeConsiderationIds();
        state.pathwayBoard = projectToTiles(incoming);
        const savedIdeas = Object.values(saved.tiles || {}).filter(
          (row) => row?.kind === "invention" && !isBoardEntryPlaced(row)
        );
        const focus = focusedTechId || restored.play?.focusedTechId || savedIdeas[0]?.techId || null;
        if (focus) focusedTechId = focus;
        workshop.restoreFromBoard(state.pathwayBoard, {
          focusedTechId: focus,
          savedIdeas,
          workbench: restored.play?.workbench || null,
        });
        workshop.importSparkBatches(restored.play?.sparkBatches);
      } finally {
        restoringMissionBoard = false;
      }
      void Promise.resolve(workshop.syncPathwayScores())
        .then(() => {
          if (restored.year != null) return workshop.refreshAfterYearChange();
        })
        .catch((e) => console.warn("[continue sync]", e));
    } else {
      clearLocalPathwayBoardMirror(state.mission?.id);
      seedingMissionBoard = true;
      try {
        workshop.seedFromMission(state.mission);
      } finally {
        seedingMissionBoard = false;
      }
      if (state.tutorialRun && state.pathwayBoard) {
        state.pathwayBoard.concernRoster = ["stakeholder"];
        state.pathwayBoard.concernTargetCount = 1;
      }
      scheduleCloudRunState();
    }
  } catch (e) {
    console.warn("[pathway board seed]", e);
  }
  resetWorkshopScroll();
  showScreen("workshop");
  setSideTab(state.sideTab || "vision");
  const savedChats = restored.chats;
  const hasSavedChats = Boolean(
    savedChats &&
      ((Array.isArray(savedChats.tutor) && savedChats.tutor.length) ||
        (Array.isArray(savedChats.coinventor) && savedChats.coinventor.length))
  );
  ensureCoInventor();
  state.coInventor?.onChallengeStart?.();
  if (state.coInventor && hasSavedChats) {
    state.coInventor.importHistories(savedChats);
    syncCoInventorTutorUi();
  } else if (state.coInventor) {
    if (typeof state.coInventor.clearAllHistories === "function") {
      state.coInventor.clearAllHistories(false);
    } else {
      state.coInventor.reset(false);
    }
    syncCoInventorTutorUi();
    maybeSeedCoInventorWelcome();
  }
  if (needsBuiltInConsiderationsBind) {
    void bindBuiltInConsiderationsForMission(merged);
  }
  return true;
}

function emptyProps() {
  return {
    addTechIds: [],
    removeTechIds: [],
    inventionName: null,
    inventionHow: null,
    inventionImpact: null,
    scrutiny: null,
  };
}

/** In-flight AI summary fills keyed by mission id. */
function cacheMissionSummary(mission, summary) {
  const text = clipSummary(summary);
  if (!text || !mission) return "";
  mission.summary = text;
  const gid = mission.globalId;
  const list = gid && state.scenarioCache?.[gid];
  if (Array.isArray(list)) {
    const hit = list.find((x) => x.id === mission.id);
    if (hit) hit.summary = text;
  }
  return text;
}

/**
 * Paint authored summary, or AI-fill once per Quest when missing.
 * @param {HTMLElement|null} el
 */
async function ensureMissionSummary(el) {
  const m = state.mission;
  if (!m || !el) return;
  const g = state.global || globalById(m.globalId);
  const spot = m.spotlight?.techId ? techById(m.spotlight.techId) : null;
  const text = GAME.decisionsApiOnly
    ? await ensureQuestSummary(m, el, null)
    : await ensureQuestSummary(m, el, async () =>
        (await sharedSummary(m)) ?? apiCoInvent("fill-quest-summary", "[Fill quest summary]", {
          globalTitle: g?.title || "",
          spotlightTechName: spot?.name || "",
          spotlightTechId: m.spotlight?.techId || "",
        }), missionScope(m, "fill-quest-summary")
      );
  if (text && state.mission === m && !missionScope(m, "fill-quest-summary")) cacheMissionSummary(m, text);
}

function paintWorkshopCompanion(m) {
  const el = document.getElementById("ws-companion");
  if (!el) return;
  const companion = m?.companion;
  if (!companion) {
    el.hidden = true;
    el.replaceChildren();
    return;
  }
  const copy = stageCopy(companion);
  el.hidden = false;
  el.replaceChildren();
  const credit = document.createElement("div");
  credit.className = "ws-companion-credit";
  const chip = document.createElement("span");
  chip.className = `companion-chip companion-chip-${copy.move || "idea"}`;
  chip.textContent = copy.moveLabel || "";
  credit.appendChild(chip);
  const from = companion.source?.show || companion.source?.publication || "";
  if (from) {
    const span = document.createElement("span");
    span.className = "ws-companion-from";
    span.textContent = `From ${from}`;
    credit.appendChild(span);
  }
  if (copy.linkUrl) {
    const link = document.createElement("a");
    link.href = copy.linkUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent =
      companion.medium === "podcast" && companion.source?.cue
        ? companion.source.cue
        : copy.linkLabel || "Open source";
    credit.appendChild(link);
  }
  el.appendChild(credit);
  if (copy.invitation) {
    const invite = document.createElement("p");
    invite.className = "ws-companion-invite";
    invite.textContent = copy.invitation;
    el.appendChild(invite);
  }
  const assume = assumedPremiseCopy(companion, state.year, bankForCompanion(companion, true));
  if (assume) {
    const line = document.createElement("p");
    line.className = "ws-companion-assume";
    line.textContent = assume;
    el.appendChild(line);
  }
  const details = document.createElement("details");
  details.className = "ws-companion-details";
  const summary = document.createElement("summary");
  summary.textContent = "Why this problem?";
  details.appendChild(summary);
  const body = document.createElement("div");
  paintSourceDetails(body, companion, {
    includePrivate: true,
    claimShown: false,
    year: state.year,
    bank: bankForCompanion(companion, true),
  });
  details.appendChild(body);
  if (body.childNodes.length) el.appendChild(details);
}

/* —— Workshop —— */
function renderWorkshop() {
  const m = state.mission;
  if (!m) return;
  const g = state.global || globalById(m.globalId);
  $("#ws-global-label").textContent = g
    ? hotseatBridge.isHotseat()
      ? `Hotseat · ${g.title}`
      : `Global · ${g.title}`
    : "Mission";
  $("#ws-mission-title").textContent = m.title;
  $("#ws-mission-place").textContent = `${m.place}`;
  ensureMissionSummary($("#ws-mission-summary"));
  paintQuestJob($("#ws-quest-job"), m, { summary: m.summary });
  paintPolicyWeather();
  paintFuturistConsiderations();
  if (GAME.decisionsApiOnly) renderDecisionsAssessmentOverview();
  const progressEl = $("#ws-lesson-progress");
  if (progressEl) {
    if (shouldShowInventLessonProgress(m)) {
      const title = typeof m.module === "string" ? m.module.trim() : "";
      let totalLessons = Number(m.totalLessons);
      const lesson = Number(m.lesson);
      let completedCount;
      if (title) {
        const group = groupLearningModules(allLearningCatalogEntries()).find(
          (g) => g.key === title
        );
        if (group) {
          completedCount = learningCompletedInGroup(group);
          // Prefer explicit totalLessons; else derive from sibling lessons in the catalog group
          if (!Number.isFinite(totalLessons) || totalLessons < 1) {
            totalLessons =
              group.entries.reduce(
                (max, e) => Math.max(max, catalogLessonIndex(e) || 0),
                0
              ) || group.entries.length;
          }
        }
      }
      const html = learningProgressBarHtml({
        module: title,
        lesson: Number.isFinite(lesson) ? lesson : undefined,
        totalLessons: Number.isFinite(totalLessons) && totalLessons >= 1 ? totalLessons : undefined,
        completedCount,
        currentLesson: Number.isFinite(lesson) ? lesson : undefined,
      });
      // Never leave an empty/half-painted slot visible on invent
      if (!html) {
        hideInventLessonProgress(progressEl);
      } else {
        progressEl.innerHTML = html;
        progressEl.hidden = false;
        progressEl.removeAttribute("hidden");
        progressEl.style.display = "";
      }
    } else {
      hideInventLessonProgress(progressEl);
    }
  }
  const sponsorEl = $("#ws-sponsor");
  const sponsorLabelEl = $("#ws-sponsor-label");
  const sponsorBannerEl = $("#ws-sponsor-banner");
  if (sponsorEl) {
    const sName = String(m.sponsorName || "").trim();
    const sBanner = String(m.sponsorBanner || "").trim();
    if (sName || sBanner) {
      sponsorEl.hidden = false;
      if (sponsorLabelEl) {
        if (sName) {
          sponsorLabelEl.hidden = false;
          sponsorLabelEl.textContent = `Sponsored by ${sName}`;
        } else {
          sponsorLabelEl.hidden = true;
          sponsorLabelEl.textContent = "";
        }
      }
      if (sponsorBannerEl) {
        if (sBanner) {
          sponsorBannerEl.hidden = false;
          sponsorBannerEl.textContent = sBanner;
        } else {
          sponsorBannerEl.hidden = true;
          sponsorBannerEl.textContent = "";
        }
      }
    } else {
      sponsorEl.hidden = true;
      if (sponsorLabelEl) sponsorLabelEl.textContent = "";
      if (sponsorBannerEl) sponsorBannerEl.textContent = "";
    }
  }
  paintWorkshopCompanion(m);
  const sceneEl = $("#ws-mission-scene");
  const visionRoot = $("#vision-root");
  const syncBannerBriefingActions = () => {
    const fullBriefBtn = $("#btn-ws-full-briefing");
    const replayBriefBtn = $("#btn-ws-replay-briefing");
    const hasWalk = visionRoot ? hasQuestBriefing(visionRoot) : false;
    if (fullBriefBtn) {
      const panel = $("#crisis-briefing");
      const open = Boolean(panel && !panel.hidden && panel.open);
      fullBriefBtn.setAttribute("aria-expanded", open ? "true" : "false");
      fullBriefBtn.classList.toggle("is-on", open);
      fullBriefBtn.hidden = !Boolean(
        m.scene || m.problem || m.briefMd || hasWalk || sceneEl?.textContent?.trim()
      );
    }
    if (replayBriefBtn) {
      replayBriefBtn.hidden = !hasWalk;
    }
  };
  const wishFirstPending =
    !state.wishFirstSkipped && isWishFirstActive() && Object.keys(state.pathwayBoard?.pathways || {}).length === 0;
  if (wishFirstPending) {
    void wishFirstUi.prefetchSparks(m);
  } else {
    wishFirstUi.close();
  }
  if (visionRoot) {
    const briefing = paintQuestBriefing(visionRoot, m, {
      ...sharedBriefing,
      sceneEl,
      summary: m.summary,
      globalId: m.globalId || g?.id,
      superheroMode: isSuperheroVisualsActive(),
      onFrameReady: ({ index, url, caption }) => {
        if (!isSuperheroVisualsActive() || index !== 0 || !url) return;
        if (!state.superheroStory.openingUrl) {
          state.superheroStory.openingUrl = url;
          if (caption) state.superheroStory.openingCaption = caption;
        }
      },
      inventLabel: wishFirstPending ? "Imagine what could help →" : "Start inventing",
      onChange: (snap) => {
        if (snap?.mode === "walk") {
          wishFirstUi.close();
          const panel = $("#crisis-briefing");
          if (panel) panel.hidden = true;
          applyInventSidePanes();
          syncBannerBriefingActions();
          refreshCoachMarks();
          return;
        }
        if (snap?.mode !== "off") return;
        applyInventSidePanes();
        resetWorkshopScroll();
        syncWorkshopStage();
        syncBannerBriefingActions();
        renderFeasibility();
        ensureCoInventor();
        try {
          // Restore the silently pre-warmed Today scene (or evolved vision after Replay)
          // without forcing a duplicate live generation.
          state.vision?.attach?.(visionRoot);
          updateVision({ debounceMs: 80 });
        } catch {
          /* ignore */
        }
        try {
          window.dispatchEvent(new Event("resize"));
        } catch {
          /* ignore */
        }
        if (wishFirstPending && !state.wishFirstSkipped) {
          wishFirstUi.open(m);
          return;
        }
        focusPostBriefingTarget();
        refreshCoachMarks();
      },
    });
    if (!briefing.active) {
      applyInventSidePanes();
      syncWorkshopStage();
      if (wishFirstPending) {
        wishFirstUi.open(m);
      }
    } else {
      const panel = $("#crisis-briefing");
      if (panel) panel.hidden = true;
      applyInventSidePanes();
      syncWorkshopStage();
    }
    syncBannerBriefingActions();
  } else if (sceneEl) {
    sceneEl.hidden = false;
    sceneEl.textContent = m.scene || m.problem || "";
    attachReadAloud(sceneEl);
    syncBannerBriefingActions();
    if (wishFirstPending) {
      wishFirstUi.open(m);
    }
  }
  if (m.focus === "personal" && m.character?.name) {
    const standing = { worker: "worker", lead: "team lead", manager: "manager" }[m.character.standing] || "";
    $("#ws-stakeholder").textContent = `${m.character.name}, ${m.character.role}${standing ? ` · ${standing}` : ""}`;
  } else {
    $("#ws-stakeholder").textContent = m.stakeholder ? `Stakeholder: ${m.stakeholder}` : "";
  }
  const spotChip = $("#ws-spotlight-chip");
  const spotEncourage = $("#ws-spotlight-encourage");
  if (spotChip) {
    if (m.spotlight?.techId) {
      const tech = techById(m.spotlight.techId);
      spotChip.hidden = false;
      spotChip.removeAttribute("hidden");
      spotChip.style.display = "";
      spotChip.textContent = `${m.focus === "personal" ? "Arriving" : "Spotlight"} · ${tech?.name || m.spotlight.techId}`;
      if (m.spotlight.advanceSummary) {
        spotChip.title = m.spotlight.advanceSummary;
      }
    } else {
      // Must beat .challenge-banner .ws-spotlight-chip { display:inline-block }
      spotChip.hidden = true;
      spotChip.setAttribute("hidden", "");
      spotChip.style.display = "none";
      spotChip.textContent = "";
      spotChip.removeAttribute("title");
    }
  }
  if (spotEncourage) {
    // Persistent job lives on #ws-quest-job. Do not also lecture the spotlight tech.
    spotEncourage.hidden = true;
    spotEncourage.setAttribute("hidden", "");
    spotEncourage.style.display = "none";
    spotEncourage.textContent = "";
  }
  renderMpChrome();

  // Compact crisis HUD: full copy lives on title + Help (?)
  const crisisWrap = $("#hud-crisis-wrap");
  if (crisisWrap) {
    crisisWrap.title =
      `Crisis meters 0–5: how bad things are. Each year the calendar moves they rise; inventing/deploy lowers them. ` +
      (mpBridge() || state.mp
        ? `Hit 5 on any shared meter and the place falls. Invent calendars are personal — fail year ${m.collapseYear} only ends the table when every invent has waited that far. Open ? for more.`
        : `Hit 5 on any meter or year ${m.collapseYear} and the mission ends. Open ? for more.`);
  }

  renderWaitReportBanner();

  const nameEl = $("#invention-name");
  // Never wipe the name field while the player is mid-keystroke
  if (nameEl && document.activeElement !== nameEl) {
    nameEl.value = state.inventionName;
  }
  $("#prompt-tip").textContent = tips()[state.turn % tips().length];

  renderHud();
  renderFilters();
  renderTechList();
  renderSelectedChips();
  renderSynergy();
  renderTiming();
  renderStoryFaceUI();
  // syncHiddenStoryFields also skips overwriting focused textareas
  syncHiddenStoryFields();
  try {
    ensurePathwayWorkshop().paint();
  } catch (e) {
    console.warn("[pathway board paint]", e);
  }
  renderFeasibility();
  updateLearnButton();
  updateChallengeButton();
  renderWorkshopDeployBay();
  syncCapabilityExplorer();
  ensureCoInventor();
  // Co-inventor may remount — re-apply spectator / busy locks
  syncInventActionButtons();
  refreshCoachMarks();
}

/**
 * Workshop no longer hosts a second door into Deploy.
 * Phase routing (seat tabs / turn start / Face Challenge) opens Challenge or Deploy.
 * Keep the DOM node hidden always.
 */
function renderWorkshopDeployBay() {
  const el = $("#deploy-bay-workshop");
  if (el) el.hidden = true;
}

function playerStoryText() {
  return state.storyFace === "life" ? state.inventionImpact : state.inventionHow;
}

function companionStoryText() {
  return state.storyFace === "life" ? state.inventionHow : state.inventionImpact;
}

function setPlayerStoryText(text) {
  if (state.storyFace === "life") state.inventionImpact = text;
  else state.inventionHow = text;
}

function setCompanionStoryText(text) {
  if (state.storyFace === "life") state.inventionHow = text;
  else state.inventionImpact = text;
}

function syncStoryFieldsFromDom() {
  const howEl = $("#invention-how");
  const impEl = $("#invention-impact");
  if (howEl) state.inventionHow = howEl.value;
  if (impEl) state.inventionImpact = impEl.value;
}

function syncStoryFieldsToDom(opts = {}) {
  const force = Boolean(opts.force);
  const howEl = $("#invention-how");
  const impEl = $("#invention-impact");
  // Default: never yank text out from under a focused caret.
  // Pass { force: true } after a rejected contribution / explicit reset.
  if (
    howEl &&
    howEl.value !== state.inventionHow &&
    (force || document.activeElement !== howEl)
  ) {
    howEl.value = state.inventionHow;
  }
  if (
    impEl &&
    impEl.value !== state.inventionImpact &&
    (force || document.activeElement !== impEl)
  ) {
    impEl.value = state.inventionImpact;
  }
  // SIT chip gates on how-it-works length
  state.coInventor?.syncChipGates?.();
}

function syncHiddenStoryFields() {
  syncStoryFieldsToDom();
}

/**
 * How it works + Everyday life — both always editable.
 * One "Fill other side" button is moved into the focused face header;
 * AI drafts the opposite face from that focus.
 */
function placeFillOtherButton(face) {
  const btn = $("#btn-fill-other");
  const header = face === "life" ? $("#header-life") : $("#header-how");
  if (!btn || !header) return;
  header.appendChild(btn);
  btn.hidden = false;
  btn.removeAttribute("hidden");
}

/**
 * How it works + Everyday life — both always editable (Workshop).
 * Spark (singleStoryFace): one box "What does it do here?" on #invention-how; impact mirrored.
 * Focus toggle (exclusive) marks which face owns the single "Fill other side" button;
 * AI drafts the opposite face from that focus.
 */
function renderStoryFaceUI() {
  const face = state.storyFace === "life" ? "life" : "how";
  state.storyFace = face;

  $$(".story-mode-btn").forEach((btn) => {
    const on = btn.dataset.face === face;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });

  const storyMode = $(".story-mode");
  const fieldHow = $("#field-how");
  const fieldLife = $("#field-life");
  const labelHow = $("#label-how");
  const labelLife = $("#label-life");
  const howArea = $("#invention-how");
  const lifeArea = $("#invention-impact");
  const noteHow = $("#note-how");
  const noteLife = $("#note-life");
  const hint = $("#story-mode-hint");

  const storyModeEl = $("#story-mode") || storyMode;
  if (storyModeEl) {
    storyModeEl.hidden = false;
    storyModeEl.removeAttribute("hidden");
  }
  if (hint) {
    hint.hidden = false;
    hint.removeAttribute("hidden");
  }
  if (fieldLife) {
    fieldLife.hidden = false;
    fieldLife.removeAttribute("hidden");
  }

  const b = mpBridge();
  const storyLocked = Boolean(b) && isViewedInventStoryLocked();
  if (howArea) {
    // Don't clobber text while the player is typing (multiplayer patches re-render often)
    if (document.activeElement !== howArea) {
      howArea.value = state.inventionHow;
    }
    howArea.readOnly = storyLocked;
    howArea.classList.toggle("is-locked", storyLocked);
    howArea.placeholder = storyLocked
      ? b?.viewedPhase?.() === "challenge" || b?.invent?.(b.getViewId?.())?.turnPhase === "scrutiny"
        ? "Locked — Challenge started; invent is frozen."
        : "Locked — can't edit this invent right now."
      : b?.viewingOther?.()
        ? "Add to their how-it-works (additive only — don't gut their idea)…"
        : "What acts, what decides, how the pieces connect for *this* place…";
  }
  if (lifeArea) {
    if (document.activeElement !== lifeArea) {
      lifeArea.value = state.inventionImpact;
    }
    lifeArea.readOnly = storyLocked;
    lifeArea.classList.toggle("is-locked", storyLocked);
    lifeArea.placeholder = storyLocked
      ? b?.viewedPhase?.() === "challenge" || b?.invent?.(b.getViewId?.())?.turnPhase === "scrutiny"
        ? "Locked — Challenge started; invent is frozen."
        : "Locked — can't edit this invent right now."
      : b?.viewingOther?.()
        ? "Add to their everyday life (additive only)…"
        : "A Tuesday here after your invention lands…";
  }
  applyStoryFieldLocks();
  if (labelHow) labelHow.textContent = "How does it work?";
  if (labelLife) labelLife.textContent = "Everyday life if it works";

  const setRole = (field, role) => {
    if (!field) return;
    const pending = field.classList.contains("is-ai-pending");
    field.classList.remove("is-focus", "is-other", "is-player", "is-companion", "is-both");
    field.classList.add(`is-${role}`);
    if (pending) field.classList.add("is-ai-pending");
  };

  placeFillOtherButton(face);

  if (face === "how") {
    setRole(fieldHow, "focus");
    setRole(fieldLife, "other");
    if (noteHow) {
      noteHow.hidden = false;
      noteHow.removeAttribute("hidden");
      noteHow.textContent = "Focus: write the mechanism. Fill other side drafts everyday life.";
    }
    if (noteLife) {
      noteLife.hidden = !state.inventionImpact.trim();
      if (noteLife.hidden) noteLife.setAttribute("hidden", "");
      else noteLife.removeAttribute("hidden");
      noteLife.textContent = state.inventionImpact.trim()
        ? "Editable anytime — can be AI draft or your own words."
        : "";
    }
    if (hint) {
      hint.innerHTML =
        "Both boxes stay editable. <strong>Fill other side</strong> is on How it works and drafts Everyday life.";
    }
  } else {
    setRole(fieldHow, "other");
    setRole(fieldLife, "focus");
    if (noteLife) {
      noteLife.hidden = false;
      noteLife.removeAttribute("hidden");
      noteLife.textContent = "Focus: write everyday life. Fill other side drafts how it works.";
    }
    if (noteHow) {
      noteHow.hidden = !state.inventionHow.trim();
      if (noteHow.hidden) noteHow.setAttribute("hidden", "");
      else noteHow.removeAttribute("hidden");
      noteHow.textContent = state.inventionHow.trim()
        ? "Editable anytime — can be AI draft or your own words."
        : "";
    }
    if (hint) {
      hint.innerHTML =
        "Both boxes stay editable. <strong>Fill other side</strong> is on Everyday life and drafts How it works.";
    }
  }
}

function hasPlayerFace() {
  return playerStoryText().trim().length >= 20;
}

function hasCompanionFace() {
  return companionStoryText().trim().length >= 20;
}

function timingCacheKey() {
  const how = state.inventionHow.trim().slice(0, 240);
  return `${state.year}|${state.selectedTechIds.join(",")}|${how}`;
}

function currentClaimTimingFingerprint() {
  return claimTimingFingerprint(state.inventionHow, state.selectedTechIds);
}

/**
 * Capability clock only advances: same claims must not score harsher after year+.
 * @param {string} level
 * @returns {"red"|"yellow"|"green"}
 */
function applyTimingYearMonotonicity(level) {
  if (!lastSettledTiming) return level;
  return clampTimingForYearAdvance({
    newLevel: level,
    priorLevel: lastSettledTiming.level,
    fingerprint: currentClaimTimingFingerprint(),
    priorFingerprint: lastSettledTiming.fingerprint,
    year: state.year,
    priorYear: lastSettledTiming.year,
  });
}

/**
 * Record settled Timing once assess is not mid-flight (AI or local-final).
 * @param {string} level
 */
function recordSettledTimingLevel(level) {
  if (!level || !["red", "yellow", "green"].includes(level)) return;
  if (!selectedTechs().length) return;
  lastSettledTiming = {
    level,
    fingerprint: currentClaimTimingFingerprint(),
    year: state.year,
  };
}

/**
 * Year advanced (End turn +1, Wait +N, MP invent calendar) — drop AI cache and re-assess.
 * Keeps lastSettledTiming so monotonic clamp applies across the handoff.
 */
function onInventYearChangedForTiming() {
  state.aiTiming = null;
  // Schedule before paint so light freezes + spins when eligible
  scheduleAiTimingAssess();
}

/**
 * Feasibility assessment (traffic light) — timing scores CLAIMS, not card locks.
 * red = cannot go to challenge; yellow = risky but allowed; green = solid.
 */
function assessFeasibility() {
  const techs = selectedTechs();
  const year = state.year;
  const dims = [];

  // Timing — how-it-works vs year (AI override when fresh)
  let timingLevel = "red";
  let timingNote = "Add technologies, then write how it works — timing judges claims, not category cards.";
  if (techs.length) {
    const key = timingCacheKey();
    if (GAME.decisionsApiOnly && state.aiTiming?.forKey === key && state.aiTiming.error) {
      timingLevel = "red";
      timingNote = state.aiTiming.error;
    } else if (state.aiTiming?.forKey === key && state.aiTiming.level) {
      timingLevel = state.aiTiming.level;
      timingNote = state.aiTiming.reason || "AI timing assess.";
    } else {
      const how = state.inventionHow.trim() || state.inventionImpact.trim();
      const adj = missionLocalTiming(how, techs, year);
      const rawLevel = adj.level;
      timingLevel = applyTimingYearMonotonicity(rawLevel);
      timingNote =
        timingLevel !== rawLevel && lastSettledTiming
          ? `${adj.reason} (kept ${timingLevel}: same claims cannot get harsher after the calendar advances).`
          : adj.reason;
    }
    // Intentional sole exception: long wait + high pressure can soften green → yellow
    if (timingLevel === "green") {
      const yearsWaited = year - (state.mission?.startYear || GAME.startYear);
      if (yearsWaited >= 6 && maxPressure() >= 3) {
        timingLevel = "yellow";
        timingNote = `Claims look near-term, but you've waited until ${year} with rising crisis. Timing is tight.`;
      }
    }
  }
  dims.push({ id: "timing", name: "Timing", level: timingLevel, note: timingNote });

  // Story completeness — both faces required before Challenge (same gate as Deploy)
  let storyLevel = "red";
  let storyNote = "Need a name plus both story faces (write them, or fill one and use Fill other side).";
  const named = state.inventionName.trim().length >= 2;
  const howOk = state.inventionHow.trim().length >= 20;
  const lifeOk = state.inventionImpact.trim().length >= 20;
  if (named && howOk && lifeOk) {
    const len = (state.inventionHow + state.inventionImpact).trim().length;
    storyLevel = len >= 120 ? "green" : "yellow";
    storyNote =
      storyLevel === "green"
        ? "Story faces are filled with enough detail to challenge."
        : "Both faces exist but are thin — a clearer mechanism will help under attack.";
  } else if (!howOk && !lifeOk) {
    storyLevel = "red";
    storyNote = named
      ? "Still need how it works and everyday life."
      : "Incomplete: name + how it works + everyday life.";
  } else if (!howOk) {
    storyLevel = "red";
    storyNote = "Still need how it works (write it or Fill other side).";
  } else if (!lifeOk) {
    storyLevel = "red";
    storyNote = "Still need everyday life if it works (write it or Fill other side).";
  } else if (!named) {
    storyLevel = "red";
    storyNote = "Name the invention before facing the challenge.";
  }
  dims.push({ id: "story", name: "Story", level: storyLevel, note: storyNote });

  // Local fit — suggested techs for this mission
  let fitLevel = "yellow";
  let fitNote = "No stack yet — mission suggestions appear with a gold edge.";
  if (techs.length) {
    const suggested = new Set(state.mission?.suggested || []);
    const hits = techs.filter((t) => suggested.has(t.id)).length;
    if (hits === 0 && suggested.size) {
      fitLevel = "yellow";
      fitNote =
        "None of the mission's suggested techs are in your stack — can still work, but check local fit.";
    } else if (hits >= 2 || (hits >= 1 && techs.length === 1)) {
      fitLevel = "green";
      fitNote = `Local fit: ${hits} suggested tech${hits === 1 ? "" : "s"} for this place.`;
    } else {
      fitLevel = "green";
      fitNote = "Stack may fit — gold-edge techs are hints, not requirements.";
    }
  } else {
    fitLevel = "red";
  }
  dims.push({ id: "fit", name: "Local fit", level: fitLevel, note: fitNote });

  // Resources (G2) — at most yellow, never hard-blocks challenge alone
  if (budgetWillEnabled()) {
    const b = state.budget ?? 0;
    const w = state.will ?? 0;
    let resLevel = "green";
    let resNote = `Budget ${b} · political will ${w}.`;
    if (b === 0 && w === 0) {
      resLevel = "yellow";
      resNote = "Out of Budget and will — stack is fixed unless you Wait/End turn and lobby later.";
    } else if (b <= 1 || w <= 1) {
      resLevel = "yellow";
      resNote = `Thin capital (Budget ${b}, will ${w}) — lobby or clear a challenge for more.`;
    }
    dims.push({ id: "resources", name: "Resources", level: resLevel, note: resNote });
  }

  // Stack shape (soft — never a hard red unless empty)
  let stackLevel = "red";
  let stackNote = "Add at least one technology.";
  if (techs.length === 1) {
    stackLevel = "yellow";
    stackNote = "Single-tech focus is fine if the mechanism is clear for this crisis.";
  } else if (techs.length >= 2) {
    const domains = domainsInStack(techs);
    stackLevel = "green";
    stackNote =
      domains.length >= 2
        ? `Cross-domain mix (${domains.map((d) => DOMAINS[d]?.label || d).join(" + ")}).`
        : `${techs.length} techs in ${DOMAINS[domains[0]]?.label || "one"} domain.`;
  }
  dims.push({ id: "stack", name: "Stack", level: stackLevel, note: stackNote });

  // Scale — readiness to expand a pilot city-wide / program-wide (also used for Scale roll)
  let scaleLevel = "red";
  let scaleNote = "No stack to scale.";
  if (techs.length) {
    const b = budgetWillEnabled() ? state.budget ?? 0 : 5;
    const w = budgetWillEnabled() ? state.will ?? 0 : 3;
    const howLen = state.inventionHow.trim().length;
    const lifeLen = state.inventionImpact.trim().length;
    const opsReady = howLen >= 40 && lifeLen >= 40;
    const capitalOk = !budgetWillEnabled() || (b >= 2 && w >= 2);
    const capitalThin = budgetWillEnabled() && (b < 1 || w < 1);
    if (timingLevel === "red" || techs.length < 1 || howLen < 20) {
      scaleLevel = "red";
      scaleNote =
        timingLevel === "red"
          ? "Claims look too stretched to scale — pilot may still be honest; city-wide is not."
          : "Need a clear how-it-works before scale is realistic.";
    } else if (
      techs.length >= 2 &&
      opsReady &&
      capitalOk &&
      timingLevel === "green" &&
      storyLevel === "green"
    ) {
      scaleLevel = "green";
      scaleNote = `Scale-ready: multi-tech stack, solid story, capital (Budget ${b}, Goodwill ${w}).`;
    } else if (capitalThin || techs.length === 1 || !opsReady || timingLevel === "yellow") {
      scaleLevel = "yellow";
      scaleNote = capitalThin
        ? `Scale is thin on capital (Budget ${b}, Goodwill ${w}) — expansion may stall.`
        : techs.length === 1
          ? "Single-tech pilot can scale, but ops breadth is limited."
          : "Scale is possible but shaky — strengthen story, capital, or timing claims.";
    } else {
      scaleLevel = "yellow";
      scaleNote = "Scale looks middling — improve stack, story, or Resources before expanding.";
    }
  }
  dims.push({ id: "scale", name: "Scale", level: scaleLevel, note: scaleNote });

  // Sustainable — does the invent address why the problem keeps happening?
  // Used for Scale odds only; never blocks Challenge by itself.
  const sustain = assessSustainable({
    global: state.global || globalById(state.mission?.globalId),
    mission: state.mission,
    techs,
    inventionHow: state.inventionHow,
    inventionImpact: state.inventionImpact,
    inventionName: state.inventionName,
  });
  const sustainableLevel = sustain.level;
  dims.push({
    id: "sustainable",
    name: "Sustainable",
    level: sustainableLevel,
    note: sustain.note,
  });

  // Pilot odds: local dims only (not Scale, not Sustainable)
  const pilotDimLevels = [timingLevel, storyLevel, fitLevel, stackLevel];
  if (budgetWillEnabled()) {
    const resDim = dims.find((d) => d.id === "resources");
    if (resDim) pilotDimLevels.push(resDim.level);
  }
  const pilotLevel = worstLevel(pilotDimLevels);

  // Scale attempt roll: Scale dim + Sustainable (worse of the two)
  const scaleAttemptLevel = scaleRollLevel(scaleLevel, sustainableLevel);

  // Panel traffic light: honest worst of everything shown
  const overall = worstLevel(dims.map((d) => d.level));

  const pilotPct = successChancePct(pilotLevel);
  const scalePct = successChancePct(scaleAttemptLevel);

  // Challenge: only pilot-local reds block (Sustainable red is OK)
  const canChallenge = pilotLevel !== "red" && !collapsed();

  const summaries = {
    red: `Fix red Pilot items before the hard question. Pilot ~${pilotPct}% · Scale ~${scalePct}% (Scale + Sustainable).`,
    yellow: `Risky but playable. Pilot ~${pilotPct}% (local fit) · Scale ~${scalePct}% (Scale + Sustainable).`,
    green: `Looks solid. Pilot ~${pilotPct}% · Scale ~${scalePct}% (Scale + Sustainable).`,
  };

  return {
    overall,
    summary: summaries[overall],
    dims,
    canChallenge,
    /** Used for Pilot roll — local dims only */
    pilotLevel,
    pilotChancePct: pilotPct,
    /** Scale dim alone (display) */
    scaleLevel,
    /** Sustainable dim */
    sustainableLevel,
    /** Used for Scale roll — worse(Scale, Sustainable) */
    scaleRollLevel: scaleAttemptLevel,
    scaleChancePct: scalePct,
  };
}

/** Both story faces long enough for Challenge / Deploy (matches Deploy min length). */
function bothStoryFacesReady() {
  // Pathway invent: at least one invention tile with howText, or derived prose
  const tiles = Object.values(state.pathwayBoard?.tiles || {}).filter(
    (t) => t.kind === "invention"
  );
  if (tiles.some((t) => String(t.howText || "").trim().length >= 12)) return true;
  return (
    state.inventionHow.trim().length >= 20 && state.inventionImpact.trim().length >= 20
  );
}

function inventReadyForChallenge() {
  const inventions = Object.values(state.pathwayBoard?.tiles || {}).filter(
    (t) => t.kind === "invention"
  );
  if (!inventions.length) return false;
  if (collapsed()) return false;
  if (!pathwayTimingAllowsAct()) return false;
  const panel = boardPathwayPanel(state.pathwayBoard);
  return panel.overall !== "red";
}

function pathwayHoldsReady() {
  return (
    boardHolds(state.pathwayBoard, { decisionsApiOnly: GAME.decisionsApiOnly }) &&
    pathwayTimingAllowsAct()
  );
}

function pathwayTimingBlockReason() {
  const t = boardWorstPathwayTiming(state.pathwayBoard);
  if (t.pending) return "Wait for timing to finish re-checking.";
  if (t.level === "red") {
    if (GAME.decisionsApiOnly) return "Timing is red. Revise claims or Wait.";
    const n = t.pct != null ? `${Math.round(t.pct)}%` : "too low";
    return `Combined timing is red (${n}). Soften claims or Wait.`;
  }
  return "";
}

function pathwayTimingAllowsAct() {
  return !pathwayTimingBlockReason();
}

function renderFeasibility() {
  syncPuzzleShareButton();
  if (GAME.decisionsApiOnly) renderDecisionsAssessmentOverview();
  const box = $("#feasibility");
  if (!box) return;
  const board = state.pathwayBoard;
  const inventions = Object.values(board?.tiles || {}).filter((t) => t.kind === "invention");
  const panel = boardPathwayPanel(board);
  const { reds, yellows, greens, coverage, bonds } = panel;
  const onBoard = inventions.filter((t) => isBoardEntryPlaced(t)).length;
  const overall = panel.overall;

  const light = $("#feasibility-light");
  const label = $("#feasibility-level-label");
  const summary = $("#feasibility-summary");
  const dims = $("#feasibility-dims");
  const foot = $("#feasibility-foot");
  const pending = boardPathwayReevaluating(board);
  const stage = currentWorkshopStage();
  const displayLevel = pending ? lastFeasibilityLightLevel : overall;
  const tabDot = $("#tab-assessment-dot");
  if (tabDot) {
    const badge = assessmentTabBadgeLevel({ stage, level: displayLevel, pending });
    if (badge) {
      tabDot.hidden = false;
      tabDot.dataset.level = badge;
    } else {
      tabDot.hidden = true;
      delete tabDot.dataset.level;
    }
  }
  const waitBtn = $("#btn-wait");
  if (waitBtn) {
    waitBtn.classList.toggle(
      "is-look-ahead-recommended",
      shouldHighlightLookAhead({
        stage,
        timingLevel: panel.timingLevel,
        onBoardCount: onBoard,
      })
    );
  }
  if (light) {
    if (pending) {
      light.dataset.level = lastFeasibilityLightLevel;
      light.classList.add("is-pending");
      light.setAttribute("aria-busy", "true");
      light.title = "Re-evaluating pathway…";
    } else {
      lastFeasibilityLightLevel = overall;
      light.dataset.level = overall;
      light.classList.remove("is-pending");
      light.removeAttribute("aria-busy");
      light.title = "Pathway coverage";
    }
  }
  if (label) label.textContent = pending ? lastFeasibilityLightLevel : overall;
  if (summary) {
    summary.textContent = board?.concernsSummoned
      ? `${reds} red · ${yellows} yellow · ${greens} green among crisis & concerns`
      : `${inventions.length} idea tile(s), ${onBoard} on the board · summon hard questions when ready`;
  }
  if (dims) {
    const timing = panel.timing;
    let timingNote;
    if (timing.pending) {
      timingNote = "re-checking timing…";
    } else if (onBoard && timing.pct != null) {
      const n = Math.round(timing.pct);
      const ideas =
        timing.count === 1 ? "1 idea" : `${timing.count} bonded ideas`;
      timingNote = `${n}% honest this year (${ideas})`;
      if (timing.rdFactor && timing.rdFactor !== 1) {
        timingNote += ` · ${formatFactor(timing.rdFactor)} R&D`;
      }
    } else if (inventions.length) {
      timingNote = "Place an idea on the board to check timing";
    } else {
      timingNote = "Mint an invention tile";
    }
    const rows = [
      { name: "Coverage", term: "coverage", level: coverage.level, note: coverage.note },
      { name: "Bonds", term: "bonds", level: bonds.level, note: bonds.note },
      { name: "Timing", term: "timing", level: panel.timingLevel, note: timingNote },
    ];
    dims.innerHTML = rows
      .map(
        (d) =>
          `<li><span class="dot ${d.level}"></span><span class="dim-name">${termHtml(
            d.term,
            d.name
          )}</span><span>${escapeHtml(d.note)}</span></li>`
      )
      .join("");
  }
  if (foot) {
    const timingBlock = pathwayTimingBlockReason();
    if (board?.concernsSummoned) {
      if (timingBlock) {
        foot.textContent =
          "Combined chance is too low this year — revise claims, split the cluster, or Look Ahead.";
      } else if (pathwayHoldsReady()) {
        foot.textContent = "All lights yellow or green — declare the pathway holds.";
      } else {
        foot.textContent =
          "Ease remaining red lights by placing honest ideas against them.";
      }
    } else if (timingBlock && onBoard > 0) {
      foot.textContent =
        "Combined chance is too low this year — revise claims, split the cluster, or Look Ahead.";
    } else {
      foot.textContent =
        "Place ideas, then Answer the hard questions to summon the challengers.";
    }
  }
}

function showHudChip(el, on) {
  if (!el) return;
  if (on) {
    el.hidden = false;
    el.removeAttribute("hidden");
  } else {
    el.hidden = true;
    el.setAttribute("hidden", "");
  }
}

/**
 * Hide/show AP · Budget · Will strips and Lobby / End turn from live feature flags.
 * Spark (actionPoints/budgetWill off) keeps crisis+year focus; Workshop + MP keep full chrome.
 */
function syncEconomyChromeVisibility() {
  const apOn = apEnabled();
  const bwOn = budgetWillEnabled();
  const showStrip = apOn || bwOn;

  // Empty resource strips vanish so the clock stays year/turn only
  const strips = new Set();
  const hudRes = $("#hud-resources");
  if (hudRes) strips.add(hudRes);
  for (const sel of ["#hud-ap", "#ch-hud-ap", "#dep-hud-ap"]) {
    const chip = $(sel);
    if (chip?.parentElement?.classList?.contains("hud-resources")) {
      strips.add(chip.parentElement);
    }
  }
  for (const strip of strips) {
    strip.hidden = !showStrip;
    if (!showStrip) strip.setAttribute("hidden", "");
    else strip.removeAttribute("hidden");
  }

  if (!apOn) {
    for (const sel of ["#btn-end-turn", "#btn-challenge-end-turn", "#btn-deploy-end-turn"]) {
      const btn = $(sel);
      if (!btn) continue;
      btn.hidden = true;
      btn.setAttribute("hidden", "");
    }
  }
  if (!bwOn) {
    const lobby = $("#btn-lobby");
    if (lobby) {
      lobby.hidden = true;
      lobby.setAttribute("hidden", "");
    }
  }
}

function formatMoves(ap, apMax) {
  const max = Math.max(1, Math.floor(Number(apMax) || GAME.apMax || 3));
  const have = Math.max(0, Math.min(max, Math.floor(Number(ap) || 0)));
  return `${have}/${max}`;
}

function paintResourceChips(prefix) {
  // prefix: "" | "ch-" | "dep-"
  const apEl = $(`#${prefix}hud-ap`);
  const budgetEl = $(`#${prefix}hud-budget`);
  const willEl = $(`#${prefix}hud-will`);
  if (apEnabled()) {
    showHudChip(apEl, true);
    if (apEl) {
      const ap = state.ap ?? 0;
      const apMax = state.apMax ?? GAME.apMax ?? 3;
      apEl.textContent = `Moves ${formatMoves(ap, apMax)}`;
      apEl.classList.toggle("is-empty", ap <= 0);
    }
  } else {
    showHudChip(apEl, false);
  }
  if (budgetWillEnabled()) {
    showHudChip(budgetEl, true);
    showHudChip(willEl, true);
    const budgetAvail = state.budget ?? 0;
    const budgetCap = Math.max(budgetAvail, state.budgetCap ?? GAME.startingBudget ?? 5);
    const willAvail = state.will ?? 0;
    const willCap = Math.max(willAvail, state.willCap ?? GAME.startingWill ?? 3);
    if (budgetEl) {
      budgetEl.textContent = `Budget ${budgetAvail}/${budgetCap}`;
      budgetEl.classList.toggle("is-empty", budgetAvail <= 0);
    }
    if (willEl) {
      willEl.textContent = `Goodwill ${willAvail}/${willCap}`;
      willEl.classList.toggle("is-empty", willAvail <= 0);
    }
  } else {
    showHudChip(budgetEl, false);
    showHudChip(willEl, false);
  }
}

function renderHud() {
  const yearEl = $("#hud-year");
  if (yearEl) {
    yearEl.textContent = String(state.year);
    yearEl.title = "Click for year foresight (capabilities & predictions)";
  }
  const waitsBit = state.waits ? ` · waits ${state.waits}` : "";
  const mp = Boolean(mpBridge() || state.mp);
  // Year is already the big number beside this — don't repeat it (keeps HUD one line)
  $("#hud-turn").textContent = mp
    ? `Invent${waitsBit} · R${state.turn || 1} · fail ${state.mission.collapseYear}`
    : `Turn ${state.turn}${waitsBit} · fail at ${state.mission.collapseYear}`;
  paintResourceChips("");
  const apEl = $("#hud-ap");
  if (apEl && apEnabled()) {
    apEl.title = mp
      ? "Moves left this turn. Thinking & AI are free. Click End turn → to pass and refill Moves."
      : "Moves left this year. Thinking & AI are free. Advance the year (+1 yr / +2 yrs) to refill Moves.";
  }
  const budgetEl = $("#hud-budget");
  if (budgetEl && budgetWillEnabled()) {
    budgetEl.title =
      "Available Budget capacity across active pathways and R&D. Removing a pathway frees 100% of its Budget immediately; easing a crisis expands capacity (+1).";
  }
  const willEl = $("#hud-will");
  if (willEl && budgetWillEnabled()) {
    willEl.title =
      "Available Goodwill for frontier technologies and Town Rules. Removing a pathway frees its Goodwill immediately; passing or removing a Town Rule spends 1 Goodwill; clearing roadblocks expands capacity (+1).";
  }
  syncEconomyChromeVisibility();
  paintHudPressureMeters($("#hud-pressure"));
  paintHudPressureMeters($("#ch-hud-pressure"));
  paintHudPressureMeters($("#dep-hud-pressure"));
  updateMissionStepPills();
  updateWaitPreview();
  // Lobby / Wait / End turn / Face challenge / Co-inventor (mp spectator + busy gates)
  syncInventActionButtons();
  applyEndTurnChrome();
}

/** Highlight Invent · Challenge · Field pills on workshop + challenge + deploy top bars */
function updateMissionStepPills() {
  const b = mpBridge();
  const viewId = b?.getViewId?.();
  const f = (viewId && b?.invent?.(viewId)) || null;
  const fine =
    (viewId && b?.inventPhaseOf?.(viewId)) ||
    deriveInventPhase(
      f || {
        turnPhase: state.turnPhase,
        challengePassed: state.challengePassed,
        challengeLocked: state.challengeLocked,
        deployStage: state.deployStage,
        abandoned: false,
      }
    );

  let current = "invent";
  if (
    state.screen === "outcome" ||
    state.screen === "deploy" ||
    fine === "fielded" ||
    fine === "deploy_ready" ||
    fine === "scale_ready" ||
    state.deployUnlocked ||
    (state.deployStage && state.deployStage !== "none")
  ) {
    current = "deploy";
  } else if (
    fine === "challenge" ||
    fine === "challenge_locked" ||
    state.screen === "challenge-step" ||
    state.turnPhase === "scrutiny"
  ) {
    // Mid-challenge stays "challenge" even if the player is parked on workshop
    current = "challenge";
  } else if (state.screen === "workshop") {
    current = "invent";
  }

  const order = ["invent", "challenge", "deploy"];
  const curIdx = order.indexOf(current);

  $$(".invent-steps .pill").forEach((p) => {
    const step = p.dataset.step;
    const si = order.indexOf(step);
    p.classList.toggle("active", step === current);
    p.classList.toggle("done", si >= 0 && si < curIdx);
  });
}

function renderFilters() {
  const row = $("#filter-row");
  const keys = ["all", ...Object.keys(DOMAINS)];
  row.innerHTML = keys
    .map((d) => {
      const label = d === "all" ? "All" : DOMAINS[d].label;
      const active = state.domainFilter === d ? "active" : "";
      return `<button type="button" class="filter-chip ${active}" data-domain="${d}">${label}</button>`;
    })
    .join("");
  row.querySelectorAll(".filter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.domainFilter = btn.dataset.domain;
      renderFilters();
      renderTechList();
    });
  });
  renderDomainFilterHint();
}

/**
 * One-line Convergence Canvas whisper under domain filters (bits ↔ atoms).
 * Shown when a domain chip is active; hidden on All.
 */
function domainFilterHint(domainId) {
  const lines = {
    power:
      "Power — energy runs the world of atoms; computing runs the world of bits.",
    automator:
      "Automator — robots act in atoms; AI judges and decides in bits.",
    mover:
      "Mover — transport moves stuff in atoms; networks move information in bits.",
    portal:
      "Portal — IoT senses atoms into bits; making/printing turns bits into atoms.",
    lifeforce:
      "LifeForce — read and rewrite living systems (genes, biology) across both worlds.",
    link:
      "Link — AR/VR overlays bits onto atoms so the two worlds share a view.",
  };
  return lines[domainId] || "";
}

function renderDomainFilterHint() {
  const el = $("#filter-domain-hint");
  if (!el) return;
  const id = state.domainFilter;
  const text = id && id !== "all" ? domainFilterHint(id) : "";
  if (!text) {
    el.hidden = true;
    el.setAttribute("hidden", "");
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.removeAttribute("hidden");
  el.textContent = text;
}

function renderTechList() {
  const suggested = new Set(state.mission?.suggested || []);
  const spotlightId = state.mission?.spotlight?.techId || null;
  let list = techsForTray();
  const catalogCount = list.length;
  if (state.domainFilter !== "all") list = list.filter((t) => t.domain === state.domainFilter);
  const { place, rest } = splitTray(state.mission, list);
  rest.sort((a, b) => a.name.localeCompare(b.name));
  const grouped = suggestedCount() > 0;

  const el = $("#tech-list");
  const cardHtml = (t, onShelf) => {
      const sel = state.selectedTechIds.includes(t.id);
      const sug = suggested.has(t.id);
      const isSpot = spotlightId && t.id === spotlightId;
      const afford = sel ? { ok: true } : canAffordTech(t);
      const unaffordable = !sel && !afford.ok;
      const color = DOMAINS[t.domain]?.color || "#94a3b8";
      const canDo = capabilityLine(t);
      const why = onShelf ? whyHere(t, state.mission) : "";
      // Template reasons already begin with the capability line — show it once
      const canStem = canDo.replace(/[.…]+$/, "");
      const showCan = !why || !canStem || !why.startsWith(canStem);
      const cost = budgetWillEnabled() ? techCost(t) : null;
      const heavyCost = cost && isHeavyTechCost(cost);
      const costTitle = cost
        ? ` | Capacity: ${cost.budget} Budget${cost.will ? `, ${cost.will} Goodwill` : ""} (100% reversible if removed)${
            unaffordable ? " · not enough capacity" : ""
          }`
        : "";
      // Quiet capacity chips: shown only on heavy/frontier techs (Budget > 1 or Goodwill > 0)
      let costHtml = "";
      if (heavyCost && !sel) {
        const bits = [];
        if (cost.budget > 1) {
          bits.push(
            `<span class="tech-cost-chip tech-cost-budget" title="Reversible Budget capacity allocated while on the board">${cost.budget} Budget</span>`
          );
        }
        if (cost.will > 0) {
          bits.push(
            `<span class="tech-cost-chip tech-cost-will" title="Reversible Goodwill capacity allocated while on the board">${cost.will} Goodwill</span>`
          );
        }
        costHtml = `<span class="tech-cost-row" aria-label="Capacity required">${bits.join("")}</span>`;
      } else if (sel) {
        costHtml = `<span class="tech-cost-row tech-cost-in-stack"><span class="tech-cost-chip tech-cost-owned">On board</span></span>`;
      }
      // Green ✓ = on stack (placed). Accent outline = focused invent tech.
      const focused = focusedTechId === t.id;
      const workshop = isPathwayInventUi();
      const cardClass = `tech-card ${sel ? "selected" : ""} ${
        sug ? "recommended" : ""
      } ${isSpot ? "spotlight-tech" : ""} ${unaffordable ? "unaffordable" : ""}${
        focused ? " is-focused" : ""
      }`;
      const toggleLabel = workshop
        ? focused
          ? `Focused ${t.name}`
          : `Focus ${t.name}`
        : sel
          ? `Remove ${t.name} from stack`
          : `Add ${t.name} to stack`;
      const toggleMark = workshop
        ? focused
          ? "●"
          : "+"
        : sel
          ? "✓"
          : unaffordable
            ? "!"
            : "+";
      return `
        <div class="${cardClass}" data-id="${t.id}" style="--domain:${color}" role="listitem" tabindex="-1">
          <button type="button" class="tech-card-main" data-tech-focus="${t.id}"
            title="${escapeHtml(t.summary || "")}${escapeHtml(costTitle)} — click to focus">
            <span class="tech-icon">${escapeHtml(t.icon || "")}</span>
            <span class="tech-meta">
              <h4>${escapeHtml(t.name)}${isSpot ? ' <span class="tech-spotlight-tag">Spotlight</span>' : ""}</h4>
              ${showCan ? `<p class="tech-can">${escapeHtml(canDo)}</p>` : ""}
              ${why ? `<p class="tech-why">${escapeHtml(why)}</p>` : ""}
              <span class="tech-domain">${DOMAINS[t.domain]?.label || t.domain}${
                !grouped && !isSpot && sug ? " · suggested" : ""
              }${unaffordable ? " · can't afford" : ""}</span>
              ${costHtml}
            </span>
          </button>
          <button type="button" class="tech-add-btn" data-tech-toggle="${t.id}"
            aria-label="${escapeHtml(toggleLabel)}">
            <span class="tech-add">${toggleMark}</span>
          </button>
        </div>`;
  };

  const filterRow = $("#filter-row");
  const filterHint = $("#filter-domain-hint");
  const railBody = $("#solo-tech-library .tech-library-body");
  if (railBody && filterRow && filterRow.parentElement !== railBody) {
    railBody.insertBefore(filterRow, el);
  }
  if (railBody && filterHint && filterHint.parentElement !== railBody) {
    railBody.insertBefore(filterHint, el);
  }

  if (!grouped) {
    el.innerHTML = [...place, ...rest].map((t) => cardHtml(t, false)).join("");
  } else {
    const filtered = state.domainFilter !== "all";
    const openAll = state.trayShowAll || filtered || place.length === 0;
    const shelf = place.length
      ? `<section class="tech-group tech-group-place" aria-label="For this place">
          <h3 class="tech-group-title">For this place</h3>
          <p class="tech-group-sub muted">Suggested for this Quest — click to focus.</p>
          ${place.map((t) => cardHtml(t, true)).join("")}
        </section>`
      : filtered
        ? `<p class="tech-group-empty muted">No suggested emTech in this domain — the full list is below.</p>`
        : "";
    const restHtml = rest.length
      ? rest.map((t) => cardHtml(t, false)).join("")
      : `<p class="tech-group-empty muted">Nothing else in this domain.</p>`;
    el.innerHTML = `${shelf}
      <details class="tech-group tech-group-all" id="tech-group-all"${openAll ? " open" : ""}>
        <summary class="tech-group-title tech-group-summary">All emerging tech <span class="tech-group-count">(${catalogCount})</span></summary>
        <div class="tech-group-all-filters"></div>
        <p class="tech-group-sub muted">Every family is always pickable. Open Learn on any card to see what it can do now.</p>
        ${restHtml}
      </details>`;
    const details = el.querySelector("#tech-group-all");
    const filterSlot = el.querySelector(".tech-group-all-filters");
    if (filterSlot && filterRow) filterSlot.appendChild(filterRow);
    if (filterSlot && filterHint) filterSlot.appendChild(filterHint);
    details?.addEventListener("toggle", () => {
      state.trayShowAll = Boolean(details.open);
    });
  }

  el.querySelectorAll("[data-tech-focus]").forEach((btn) => {
    btn.addEventListener("click", () => focusTech(btn.dataset.techFocus));
  });
  el.querySelectorAll("[data-tech-toggle]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isPathwayInventUi()) {
        focusTech(btn.dataset.techToggle);
        return;
      }
      focusedTechId = btn.dataset.techToggle;
      onTechClick(btn.dataset.techToggle);
      syncCapabilityExplorer();
    });
  });
  el.querySelectorAll(".tech-card").forEach((card) => {
    card.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openTechModal(card.dataset.id);
    });
  });
}

/** How many emTechs the Quest points at (spotlight counts). */
function suggestedCount() {
  const ids = new Set(state.mission?.suggested || []);
  if (state.mission?.spotlight?.techId) ids.add(state.mission.spotlight.techId);
  return ids.size;
}

function pushLearnOrder(id) {
  state.learnOrder = state.learnOrder.filter((x) => x !== id);
  state.learnOrder.unshift(id);
}

function removeFromLearnOrder(id) {
  state.learnOrder = state.learnOrder.filter((x) => x !== id);
}

/** Keep learnOrder in sync if stack changes from elsewhere (e.g. co-inventor) */
function syncLearnOrderWithSelection() {
  const selected = new Set(state.selectedTechIds);
  state.learnOrder = state.learnOrder.filter((id) => selected.has(id));
  for (const id of state.selectedTechIds) {
    if (!state.learnOrder.includes(id)) state.learnOrder.push(id);
  }
}

function currentLearnTechIds() {
  syncLearnOrderWithSelection();
  return learnTechIds({
    pathwayInvent: isPathwayInventUi(),
    focusedTechId,
    selectedTechIds: state.selectedTechIds,
    learnOrder: state.learnOrder,
  }).filter((id) => techById(id));
}

function updateLearnButton() {
  const btn = $("#btn-learn-tech");
  if (!btn) return;
  const pathwayInvent = isPathwayInventUi();
  const ids = currentLearnTechIds();
  const meta = learnButtonMeta(ids, { pathwayInvent });
  btn.disabled = meta.disabled;
  btn.title = meta.title;
  btn.textContent = meta.text;
}

function onTechClick(id) {
  // Pathway invent: catalog only focuses; stack comes from placing tiles on the board.
  if (isPathwayInventUi()) {
    focusTech(id);
    return;
  }
  if (blockIfMpTurnGate("changing the stack")) return;
  if (isMpContributionLocked() || writeCommitInFlight) {
    flashToast(mpContributionLockReason);
    return;
  }
  // Online room: server-authoritative stack
  if (roomBridge.isRoom()) {
    if (!roomBridge.isMyTurn()) {
      flashToast("Not your turn.");
      return;
    }
    if (!roomBridge.canEditStack()) {
      flashToast("Can't change this stack right now (invent locked or not your turn).");
      return;
    }
    const onStack = state.selectedTechIds.includes(id);
    const targetSeatId = roomBridge.getViewId();
    const me = roomBridge.myId();
    try {
      if (onStack) {
        roomBridge.send({
          type: "deselect_tech",
          payload: { techId: id, targetSeatId },
        });
        // Optimistic UI until patch lands
        state.selectedTechIds = state.selectedTechIds.filter((x) => x !== id);
        removeFromLearnOrder(id);
      } else {
        // Never show green/✓ unless we can actually pay (server will re-check)
        const afford = canAffordTech(techById(id));
        if (!afford.ok) {
          flashUnaffordableTech(id, afford.error);
          return;
        }
        // Online rooms keep table cap (not Spark solo profile)
        if (state.selectedTechIds.length >= 8) {
          flashToast("Stack full (8). Remove one first.");
          return;
        }
        if (targetSeatId === me) {
          roomBridge.send({
            type: "select_tech",
            payload: { techId: id, tech: techById(id) },
          });
        } else {
          roomBridge.send({
            type: "layer_tech",
            payload: { techId: id, targetSeatId, tech: techById(id) },
          });
        }
        // Optimistic only after local afford check — reject handler rehydrates if server denies
        if (!state.selectedTechIds.includes(id)) {
          state.selectedTechIds = [...state.selectedTechIds, id];
        }
        pushLearnOrder(id);
      }
      renderTechList();
      renderSelectedChips();
      updateLearnButton();
      renderFeasibility();
      updateChallengeButton();
    } catch (e) {
      flashToast(e.message || "Not connected");
    }
    return;
  }

  // Hotseat: tech actions go through bridge so layering on others works
  if (hotseatBridge.isHotseat()) {
    if (!hotseatBridge.isMyTurn()) {
      flashToast("Not your turn — Pass device when ready.");
      return;
    }
    if (!hotseatBridge.canEditStack()) {
      const phase = hotseatBridge.viewedPhase?.() || "";
      if (phase === "challenge") {
        flashToast("Can't change the stack during Challenge — help at Pilot/Scale instead.");
      } else if (phase === "scaled" || phase === "locked") {
        flashToast("This invent is locked.");
      } else {
        flashToast("Can't change this stack right now.");
      }
      return;
    }
    mpSyncFromSolo();
    const onStack = state.selectedTechIds.includes(id);
    const r = onStack
      ? hotseatBridge.removeTechFromView(id)
      : hotseatBridge.layerTechOnView(id, techById(id));
    if (!r.ok) {
      if (r.error === "no_ap" || r.error === "no_budget" || r.error === "no_will") {
        flashUnaffordableTech(id, r.error);
      } else if (r.error === "stack_full" || r.error === "stack full") flashToast("Stack full.");
      else if (r.error === "already_on_stack") flashToast("Already on that stack.");
      else if (r.error === "not_your_layer") flashToast("You can only remove techs you layered.");
      else if (r.error === "challenge_locked")
        flashToast("Can't change the stack during Challenge — help at Pilot/Scale instead.");
      else if (r.error === "stack_locked" || r.error === "already_scaled")
        flashToast("This invent's stack is locked.");
      else flashToast(r.error || "Cannot change stack.");
      // Do not mark selected — hydrate stays on last good session
      renderTechList();
      return;
    }
    hotseatBridge.setSession(r.session);
    hotseatBridge.hydrateSoloState(state, { global: state.global });
    if (onStack) removeFromLearnOrder(id);
    else pushLearnOrder(id);
    renderWorkshop();
    updateVision({ debounceMs: 300 });
    return;
  }

  const idx = state.selectedTechIds.indexOf(id);
  if (idx >= 0) {
    const r = dispatchSim("deselect_tech", { techId: id });
    if (!r.ok) return;
    removeFromLearnOrder(id);
  } else {
    const cap = stackCapLimit();
    if (state.selectedTechIds.length >= cap) {
      flashToast(`Stack full (${cap}). Remove one first.`);
      return;
    }
    // Local pre-check so we never paint ✓ then roll back on failed spend
    const afford = canAffordTech(techById(id));
    if (!afford.ok) {
      flashUnaffordableTech(id, afford.error);
      return;
    }
    const r = dispatchSim("select_tech", { techId: id, tech: techById(id) });
    if (!r.ok) {
      if (r.error === "no_ap" || r.error === "no_budget" || r.error === "no_will") {
        flashUnaffordableTech(id, r.error);
      } else if (r.error === "stack full") {
        flashToast(`Stack full (${stackCapLimit()}). Remove one first.`);
      }
      // dispatchSim does not apply slice on failure — selectedTechIds unchanged
      return;
    }
    // dispatch already pushed id via slice — ensure learn order
    if (!state.learnOrder.includes(id)) pushLearnOrder(id);
  }
  state.aiTiming = null;
  // Schedule before paint so the light freezes on last color + spins
  scheduleAiTimingAssess();
  focusedTechId = id;
  try {
    ensurePathwayWorkshop().focusTech(id);
  } catch {
    /* ignore */
  }
  renderTechList();
  renderSelectedChips();
  renderSynergy();
  renderTiming();
  renderFeasibility();
  updateLearnButton();
  updateChallengeButton();
  updateVision();
  renderHud();
  scheduleCloudRunState();
}

function ideaSparksKey(techId) {
  const scope = aiDeals.scope("idea-sparks");
  if (scope) return `${scope}:${techId}:${state.year}`;
  return ideaCacheKey({
    missionId: state.mission?.id,
    techId,
    year: state.year,
    place: state.mission?.place,
  });
}

function ideaSparksCached(techId) {
  return ideaSparkCache.has(ideaSparksKey(techId));
}

function ideaSparksWouldCostAp() {
  return false;
}

function chargeIdeaSparksAp() {
  return { ok: true };
}

function ensureIdeaDeck() {
  if (ideaDeck) return ideaDeck;
  const host = $("#idea-deck");
  if (!host) return null;
  ideaDeck = new IdeaDeck(host, {
    fetchSparks: (id) => fetchIdeaSparks(id),
    fetchImage: fetchIdeaImage,
    onPick: applyIdeaSpark,
    onRefresh: refreshIdeaDeck,
    onClose: () => {
      ideaDeckTechId = null;
      renderTechList();
      renderSelectedChips();
      renderIdeaFocusBar();
    },
  });
  return ideaDeck;
}

function closeIdeaDeck() {
  if (ideaSparksBusy) return;
  if (!ideaDeck && !ideaDeckTechId) return;
  ideaDeckTechId = null;
  ideaDeck?.close();
}

function focusTech(techId) {
  if (!techId || !techById(techId)) return;
  if (ideaSparksBusy && techId !== focusedTechId) {
    flashToast("Ideas still generating.");
    return;
  }
  if (isPathwayInventUi() && techId !== focusedTechId) {
    try {
      const workshop = ensurePathwayWorkshop();
      if (workshop.isCreateBusy?.()) {
        const kind = workshop.createBusyKind?.();
        flashToast(
          kind === "mint"
            ? "Still creating the idea."
            : kind === "summon"
              ? "Wait — still working."
              : "Ideas still generating."
        );
        return;
      }
    } catch {
      /* ignore */
    }
  }
  const switching = focusedTechId !== techId;
  focusedTechId = techId;
  if (switching && ideaDeck?.isOpen() && ideaDeckTechId !== techId) {
    closeIdeaDeck();
  }
  try {
    ensurePathwayWorkshop().focusTech(techId);
  } catch {
    /* ignore */
  }
  renderTechList();
  renderSelectedChips();
  renderIdeaFocusBar();
  updateLearnButton();
  syncCapabilityExplorer();
  refreshCoachMarks();
  if (switching) scheduleCloudRunState();
}

async function openIdeaDeck(techId) {
  const id = techId || focusedTechId;
  const tech = techById(id);
  if (!tech) return;
  if (ideaSparksBusy) return;
  if (ideaDeckTechId === id && ideaDeck?.isOpen()) return;
  if (isViewedInventStoryLocked() || isMpContributionLocked()) {
    flashToast("Can't generate ideas right now.");
    return;
  }
  if (blockIfMpTurnGate("generating ideas")) return;

  focusedTechId = id;

  const deck = ensureIdeaDeck();
  if (!deck) {
    ideaSparksBusy = false;
    return;
  }
  ideaDeckTechId = id;
  const onStack = state.selectedTechIds.includes(id);
  renderTechList();
  renderSelectedChips();
  renderIdeaFocusBar();
  try {
    await deck.open(tech, {
      hint: onStack
        ? "Pick a spark to add to How it works, or close."
        : "Close if none fit — nothing is added. Picking a spark adds this tech and a starter to How it works.",
      pickLabel: onStack ? "Add to how it works" : "Add tech + how it works",
      refreshLabel: "Refresh",
      selectedIds: ideaSparkPicked.get(ideaSparksKey(id)) || [],
    });
  } finally {
    ideaSparksBusy = false;
    renderIdeaFocusBar();
  }
  $("#idea-panel")?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

/**
 * @param {string} techId
 * @param {object[]} current
 * @returns {Promise<object[]|false>}
 */
async function refreshIdeaDeck(techId, current = []) {
  const id = techId || focusedTechId || ideaDeckTechId;
  if (!id) return false;
  if (ideaSparksBusy) return false;
  if (isViewedInventStoryLocked() || isMpContributionLocked()) {
    flashToast("Can't generate ideas right now.");
    return false;
  }
  if (blockIfMpTurnGate("generating ideas")) return false;
  ideaSparksBusy = true;
  renderIdeaFocusBar();
  const key = ideaSparksKey(id);
  const prev = Array.isArray(current) && current.length ? current : ideaSparkCache.get(key) || [];
  const avoidTitles = prev.map((i) => i.title).filter(Boolean);
  ideaSparkCache.delete(key);
  ideaSparkPicked.delete(key);
  try {
    const ideas = await fetchIdeaSparks(id, { force: true, avoidTitles });
    if (!ideas?.length) {
      if (prev.length) ideaSparkCache.set(key, prev);
      flashToast("Could not refresh ideas — keeping the current set.");
      return false;
    }
    return ideas;
  } finally {
    ideaSparksBusy = false;
    renderIdeaFocusBar();
  }
}

function renderIdeaFocusBar() {
  const panel = $("#idea-panel");
  const bar = $("#idea-focus");
  if (!bar) return;
  const tech = focusedTechId ? techById(focusedTechId) : null;
  if (!tech) {
    if (panel) panel.hidden = true;
    bar.innerHTML = "";
    return;
  }
  const onStack = state.selectedTechIds.includes(tech.id);
  const deckOpen = Boolean(ideaDeckTechId && ideaDeckTechId === tech.id);
  const askAp = ideaSparksWouldCostAp(tech.id);
  const busy = ideaSparksBusy;
  if (panel) panel.hidden = false;
  const busyHtml = busy
    ? `<span class="idea-focus-busy" role="status"><span class="ai-snake" aria-hidden="true"></span> Generating ideas…</span>`
    : "";
  bar.innerHTML = `
    <div class="idea-focus-id">${tech.icon || ""} <strong>${escapeHtml(tech.name)}</strong></div>
    <div class="idea-focus-actions">
      ${busyHtml}
      ${
        deckOpen
          ? `<button type="button" class="btn btn-secondary btn-sm" data-idea-refresh-bar ${
              busy ? "disabled" : ""
            }>Refresh</button>
             <button type="button" class="btn btn-ghost btn-sm" data-idea-close-bar ${
               busy ? "disabled" : ""
             }>Close ideas</button>`
          : `<button type="button" class="btn btn-secondary btn-sm" data-idea-ask ${
              busy ? "disabled" : ""
            }>Ask for ideas</button>`
      }
      ${
        onStack
          ? `<span class="idea-focus-instack">In stack</span>`
          : `<button type="button" class="btn btn-primary btn-sm" data-idea-add>Add to stack</button>`
      }
    </div>`;
  bar.querySelector("[data-idea-ask]")?.addEventListener("click", () => openIdeaDeck(tech.id));
  bar.querySelector("[data-idea-refresh-bar]")?.addEventListener("click", () => {
    ideaDeck?.refresh?.();
  });
  bar.querySelector("[data-idea-close-bar]")?.addEventListener("click", () => closeIdeaDeck());
  bar.querySelector("[data-idea-add]")?.addEventListener("click", () => {
    onTechClick(tech.id);
    renderIdeaFocusBar();
  });
}

function ideaSparksContext(techId) {
  return {
    challenge: state.mission
      ? {
          id: state.mission.id,
          title: state.mission.title,
          problem: state.mission.scene,
          recommended: state.mission.suggested,
        }
      : null,
    selectedTechIds: [...state.selectedTechIds],
    focusTechId: techId,
    inventionName: state.inventionName,
    inventionHow: state.inventionHow,
    inventionImpact: state.inventionImpact,
    storyFace: state.storyFace,
    year: state.year,
    turn: state.turn,
    place: state.mission?.place,
    pressure: state.pressure,
    availableTechs: TECHS.map((t) => techForAi(t, state.year)),
    grounding: state.mission?.grounding || null,
    ...sourceConstraintFields("idea-sparks"),
    isLearningModule: Boolean(coInventorLearningQuest()),
    questId: state.mission?.id || null,
    source: state.mission?.source || null,
  };
}

async function fetchIdeaSparks(techId, opts = {}) {
  if (GAME.decisionsApiOnly) return [];
  const tech = techById(techId);
  const force = Boolean(opts.force);
  const ctx = {
    ...ideaSparksContext(techId),
    refresh: force,
    avoidTitles: Array.isArray(opts.avoidTitles) ? opts.avoidTitles : [],
  };
  const key = ideaSparksKey(techId);
  // The Workbench can advance the same series. Reopen a shared deck by
  // receipt, not by a stale local copy from a previous page.
  if (!force && ideaSparkCache.has(key) && !ideaSparkCache.get(key)?.some(i => i.itemRef)) return ideaSparkCache.get(key);
  if (ideaSparkInflight.has(key)) return ideaSparkInflight.get(key);

  const jobId = ++ideaSparkJobSeq;
  ideaSparkJobCurrent.set(key, jobId);
  const writeIfCurrent = (ideas) => {
    if (ideaSparkJobCurrent.get(key) !== jobId) return;
    if (ideas?.length) ideaSparkCache.set(key, ideas);
  };

  const pending = (async () => {
    if (!ctx.inventionName && !ctx.inventionHow && !ctx.inventionImpact &&
        ctx.selectedTechIds.every(id => id === techId)) {
      const shared = await aiDeals.send({ operation: "idea-sparks", more: force,
        selection: { focusTechId: techId, techIds: [techId] } });
      if (shared) {
        const ideas = shared.privateDelivery ? ideasOrFallback(shared.ideas, tech, ctx) : sharedIdeaCards(shared);
        writeIfCurrent(ideas);
        return ideas;
      }
    }
    try {
      const res = await apiFetch("/api/co-invent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "idea-sparks",
          aiEngine: currentAiEngine(),
          clientSessionId: getClientSessionId(),
          messages: [{ role: "user", content: `Ideas for ${tech?.name || techId}` }],
          context: ctx,
        }),
      });
      const data = await res.json();
      if (!res.ok && (res.status === 402 || data?.error === "subscription_required" || data?.error === "quota_spent")) {
        notifyQuotaDepleted(data, res.status);
      }
      const ideas = ideasOrFallback(data.ideas, tech, ctx);
      if (ideas.length) {
        writeIfCurrent(ideas);
        return ideas;
      }
    } catch {
      // local fallback below
    }
    const local = force
      ? rotateLocalIdeaSparks(tech, ctx, ctx.avoidTitles)
      : localIdeaSparks(tech, ctx);
    writeIfCurrent(local);
    return local;
  })();

  ideaSparkInflight.set(key, pending);
  try {
    return await pending;
  } finally {
    if (ideaSparkInflight.get(key) === pending) ideaSparkInflight.delete(key);
    if (ideaSparkJobCurrent.get(key) === jobId) {
      renderTechList();
      renderSelectedChips();
      renderIdeaFocusBar();
      renderHud();
    }
  }
}

function fetchIdeaImage(idea) {
  return trackPuzzleAi(() => fetchIdeaImageRequest(idea));
}

async function fetchIdeaImageRequest(idea) {
  if (GAME.decisionsApiOnly) return null;
  if (idea.itemRef) return sharedArt(idea.itemRef);
  const superheroMode = isSuperheroVisualsActive();
  const heroDomains = superheroMode
    ? superheroDomainsForTechIds([idea.techId, idea.secondaryTechId])
    : [];
  const baseId =
    idea.artId ||
    ideaImageId({
      techId: idea.techId || ideaDeckTechId || idea.id,
      ideaId: idea.ideaId || idea.id,
      place: idea.place || state.mission?.place,
      year: idea.year ?? state.year,
    });
  const id = superheroMode
    ? `${String(baseId).slice(0, 60)}-sh-${heroDomains.join("-") || "plain"}`.slice(0, 80)
    : baseId;
  const rawPrompt = idea.imagePrompt || idea.title;
  const prompt = superheroMode
    ? buildHeroInventionSceneDescription({
        title: idea.title && idea.title !== idea.ideaId ? idea.title : "",
        howText: rawPrompt,
        techIds: [idea.techId, idea.secondaryTechId],
        place: idea.place || state.mission?.place || "",
      })
    : rawPrompt;
  const sent = {
    id,
    prompt,
    clientSessionId: getClientSessionId(),
  };
  if (idea.kind) sent.kind = idea.kind;
  if (superheroMode) {
    sent.superheroMode = true;
    if (heroDomains.length) {
      sent.heroDomains = heroDomains;
      sent.heroDomain = heroDomains[0];
    }
  }
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () => {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    return now - t0;
  };
  try {
    const res = await apiFetch("/api/idea-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sent),
    });
    const data = await res.json();
    if (!res.ok && (res.status === 402 || data?.error === "subscription_required" || data?.error === "quota_spent")) {
      notifyQuotaDepleted(data, res.status);
    }
    const ok = Boolean(data?.ok && data.imageUrl);
    recordAiTrace({
      kind: "image",
      mode: "idea-image",
      sent,
      received: data,
      ok,
      error: ok ? null : String(data?.error || `HTTP ${res.status}`),
      ms: elapsed(),
      source: data?.cached ? "cache" : ok ? "live" : "error",
    });
    return ok ? data.imageUrl : null;
  } catch (e) {
    recordAiTrace({
      kind: "image",
      mode: "idea-image",
      sent,
      received: null,
      ok: false,
      error: String(e?.message || e),
      ms: elapsed(),
      source: "error",
    });
    return null;
  }
}

function applyIdeaSpark(idea) {
  if (isViewedInventStoryLocked() || writeCommitInFlight || isMpContributionLocked()) {
    flashToast("Can't edit how-it-works right now.");
    return false;
  }
  const insert = String(idea?.insertText || "").trim();
  if (!insert) return false;

  const techId = ideaDeckTechId;
  const tech = techId ? techById(techId) : null;
  let addedTech = false;
  if (techId && !state.selectedTechIds.includes(techId)) {
    onTechClick(techId);
    if (!state.selectedTechIds.includes(techId)) {
      // onTechClick already toasted unaffordable / stack full / turn gate
      return false;
    }
    addedTech = true;
  }

  state.inventionHow = appendHowText(state.inventionHow, insert);
  syncStoryFieldsToDom({ force: true });
  state.aiTiming = null;
  scheduleAiTimingAssess();
  renderStoryFaceUI();
  renderFeasibility();
  updateChallengeButton();
  updateVision();
  mpSyncFromSolo?.();
  state.coInventor?.syncChipGates?.();
  const how = $("#invention-how");
  how?.focus?.();
  if (techId && idea?.id) {
    const key = ideaSparksKey(techId);
    const picked = ideaSparkPicked.get(key) || [];
    if (!picked.includes(idea.id)) ideaSparkPicked.set(key, [...picked, idea.id]);
  }
  flashToast(
    addedTech
      ? `Added ${tech?.name || "the tech"} and a spark — edit it so it's yours.`
      : "Added a spark — edit it so it's yours."
  );
  renderIdeaFocusBar();
  return true;
}

function renderSelectedChips() {
  updateTechDrawerCount(workshopLayoutFor(null), state.selectedTechIds.length);
  renderIdeaFocusBar();
}

function renderSynergy() {
  const box = $("#synergy-box");
  const techs = selectedTechs();
  const domains = domainsInStack(techs);
  const pairs = computeSynergies(techs);
  if (!techs.length) {
    box.innerHTML = `Pick tech that fits the local problem. Crossing domains can strengthen a solution — only when it makes sense.`;
    return;
  }
  const dropInfo = computeDeployDrop({
    techs,
    domains,
    pairs,
    inventionHow: state.inventionHow,
    inventionImpact: state.inventionImpact,
    challengeVerdict: state.challengeVerdict,
    challengeAnswer: state.challengeAnswer,
    suggested: state.mission?.suggested || [],
    will: state.will,
    budgetWill: budgetWillEnabled(),
  });
  const dropNote = `<div class="deploy-drop-preview muted">Deploy crisis drop preview: <strong>−${dropInfo.drop}</strong>${
    pairs.length
      ? " · elegance scores each synergy pair; drop only needs one pair for +1"
      : ""
  }${
    budgetWillEnabled()
      ? ` · will ${state.will ?? 0}${(state.will ?? 0) >= 4 ? " (mandate +1)" : (state.will ?? 0) === 0 ? " (no mandate −1)" : ""}`
      : ""
  }</div>`;
  if (techs.length === 1) {
    box.innerHTML = `Stack: <strong>${escapeHtml(techs[0].name)}</strong> (${DOMAINS[domains[0]]?.label || domains[0]}). A single tool can be enough if the mechanism is clear.${dropNote}`;
    return;
  }
  const pairText = pairs.length
    ? ` Synergies: ${pairs.map(([a, b]) => `${techById(a).name} × ${techById(b).name}`).join(" · ")}.`
    : "";
  if (domains.length >= 2) {
    box.innerHTML = `<strong>Cross-domain mix:</strong> ${domains
      .map((d) => DOMAINS[d]?.label || d)
      .join(" + ")}.${pairText}${dropNote}`;
  } else {
    box.innerHTML = `Stack in <strong>${DOMAINS[domains[0]]?.label}</strong> (${techs.length} techs).${pairText} Fine to deploy — add another domain only if you need it.${dropNote}`;
  }
}

function renderTiming() {
  const box = $("#timing-box");
  const techs = selectedTechs();
  const step = state.mission?.yearsPerTurn || GAME.yearsPerTurn;
  const nextYear = state.year + step;
  const mp = Boolean(mpBridge() || state.mp);
  const waitNote = mp
    ? `Wait → invent year ${nextYear} for <em>this</em> invent only (other players keep their year; shared meters unchanged).`
    : `Wait → ${nextYear} raises crisis.`;
  if (!techs.length) {
    box.innerHTML = `Year <strong>${state.year}</strong>${mp ? " (this invent)" : ""}. Pick any emTech category. Feasibility judges whether your <em>how it works</em> over-claims this year. <strong>Wait</strong> ${
      mp
        ? "advances <em>your invent</em> calendar if you want later conditions for your claims — not the shared place clock."
        : "advances the world (and crisis) if you want later conditions."
    }`;
    return;
  }
  const stretch = missionLocalTiming(
    state.inventionHow.trim() || state.inventionImpact.trim(),
    techs,
    state.year
  );
  box.innerHTML = `Year <strong>${state.year}</strong>${mp ? " (this invent)" : ""} · timing signal: <strong>${stretch.level}</strong> — ${escapeHtml(
    stretch.reason
  )} Use <strong>Art of the possible</strong> on the co-inventor for milestones & capabilities. ${waitNote}`;
}

function challengeBlockReason() {
  const inventions = Object.values(state.pathwayBoard?.tiles || {}).filter(
    (t) => t.kind === "invention"
  );
  if (!inventions.length) return "Mint at least one invention tile (Ask for ideas or write how it works).";
  if (collapsed()) return "Too late — mission collapsed.";
  const timingBlock = pathwayTimingBlockReason();
  if (timingBlock) return timingBlock;
  const panel = boardPathwayPanel(state.pathwayBoard);
  if (panel.overall !== "red") return "";
  if (panel.bonds.level === "red") {
    const connectCopy = document?.body?.classList?.contains?.("ontology-board")
      ? "Plug a pathway into every crisis before summoning the hard questions."
      : "Plug a pathway into each crisis before the hard questions.";
    return `${panel.bonds.note}. ${connectCopy}`;
  }
  if (panel.coverage.level === "red") return panel.coverage.note;
  return "Pathway is red.";
}

function updateChallengeButton() {
  const btn = $("#btn-to-challenge");
  if (!btn) return;
  const spectator = isMpInventSpectator();
  const spectatorReason =
    "Not your turn — you can browse and use Learn, but only the active seat acts.";
  const hint = $("#challenge-ready-hint");
  const onBoard = concernAnglesOnBoard(state.pathwayBoard).length;
  const remaining = remainingConcernAngles(state.pathwayBoard);
  const left = remaining.length;
  const midSummon = onBoard > 0 && left > 0;

  if (spectator) {
    btn.disabled = true;
    btn.title = spectatorReason;
    btn.textContent = state.pathwayBoard?.concernsSummoned
      ? "The pathway holds →"
      : midSummon
        ? `Summon next challenger (${left} left) →`
        : "Answer the hard questions →";
    if (hint) {
      hint.textContent = spectatorReason;
      hint.className = "challenge-ready-hint blocked";
    }
    return;
  }

  const mp = mpBridge();
  if (mp?.viewingOther?.()) {
    const ownerName =
      mp.invent?.(mp.getViewId?.())?.displayName || "the owner";
    btn.disabled = true;
    btn.title = `Only ${ownerName} can summon challengers on this invent`;
    btn.textContent = state.pathwayBoard?.concernsSummoned
      ? "The pathway holds →"
      : midSummon
        ? `Summon next challenger (${left} left) →`
        : "Answer the hard questions →";
    if (hint) {
      hint.textContent = `You can add idea tiles on ${ownerName}'s board. Only they can ask to be challenged.`;
      hint.className = "challenge-ready-hint blocked";
    }
    return;
  }

  if (GAME.decisionsApiOnly || state.pathwayBoard?.concernsSummoned) {
    const timingBlock = pathwayTimingBlockReason();
    const ready = pathwayHoldsReady() && !collapsed();
    btn.disabled = !ready || isInventActionBusy();
    btn.textContent = "The pathway holds →";
    btn.title = ready
      ? "All active lights are yellow or green"
      : timingBlock || "Ease remaining red lights on the board";
    if (hint) {
      hint.textContent = ready
        ? "Ready — declare the pathway holds."
        : timingBlock || "Place honest ideas against red lights.";
      hint.className = ready
        ? "challenge-ready-hint ready"
        : "challenge-ready-hint blocked";
    }
    return;
  }

  // Mid-summon: some roster concerns on board, more remaining
  if (midSummon) {
    const timingBlock = pathwayTimingBlockReason();
    btn.disabled = Boolean(timingBlock) || isInventActionBusy();
    btn.textContent = `Summon next challenger (${left} left) →`;
    btn.title = timingBlock || `${left} challenger${left === 1 ? "" : "s"} still to face`;
    if (hint) {
      hint.textContent = timingBlock
        ? timingBlock
        : `${left} hard question${left === 1 ? "" : "s"} still to summon.`;
      hint.className = timingBlock
        ? "challenge-ready-hint blocked"
        : "challenge-ready-hint ready";
    }
    return;
  }

  const reason = challengeBlockReason();
  const ready = !reason && inventReadyForChallenge();
  btn.disabled = !ready || isInventActionBusy();
  btn.textContent = "Answer the hard questions →";
  btn.title =
    reason ||
    "Summon challengers one at a time — Mother Nature, Moloch, Ethicist, Stakeholder";
  if (hint) {
    hint.textContent =
      reason ||
      "Ready to be challenged — face each hard question, one by one.";
    hint.className = reason ? "challenge-ready-hint blocked" : "challenge-ready-hint ready";
  }
}

/* —— Wait / Challenge / Deploy —— */
function updateWaitPreview() {
  // Preview lives in the Wait confirmation dialog (not a permanent invent-screen blurb).
  const el = $("#wait-preview");
  if (el) el.hidden = true;
}

/**
 * Build implications HTML only (solo vs multiplayer).
 * @param {{ year?: number, waits?: number, pressure?: object, mission?: object, multiparty?: boolean }} [ctx]
 */
function buildWaitImplicationsHtml(ctx = {}) {
  const m = ctx.mission || state.mission;
  if (!m) return "<p>No mission loaded.</p>";
  const mp = ctx.multiparty != null ? ctx.multiparty : Boolean(mpBridge() || state.mp);
  const year = ctx.year != null ? ctx.year : state.year;
  const waits = ctx.waits != null ? ctx.waits : state.waits || 0;
  const pressure = ctx.pressure || state.pressure || {};
  const step = m.yearsPerTurn || GAME.yearsPerTurn || 2;
  const nextYear = year + step;
  const failY = m.collapseYear;
  const yearsLeft = Math.max(0, failY - nextYear);
  const rise = m.pressureRise || {};
  const nextPressure = applyPressureRiseYears(pressure, rise, step);
  const crisisLine = Object.keys(pressure)
    .map((k) => {
      const a = pressure[k] ?? 0;
      const b = nextPressure[k] ?? 0;
      const hot = b >= 4 ? ' class="bad"' : "";
      return `<span${hot}>${escapeHtml(crisisMeterDisplayLabel(k))} ${a}→${b}</span>`;
    })
    .join(" · ");

  if (mp) {
    return `
      <p><strong>What happens</strong></p>
      <ul class="wait-confirm-list">
        <li>Your invent calendar moves <strong>${year} → ${nextYear}</strong> (jump #${waits + 1} on this invent).</li>
        <li>Feasibility / timing for <em>your</em> how-it-works is judged against <strong>${nextYear}</strong>.</li>
        <li>Other players keep their invent years — they can still solve in the present.</li>
        <li>Shared crisis meters <strong>do not rise</strong> until the full table completes a round.</li>
        <li><strong>Your turn stays active</strong> (Moves do not refill). Click <strong>End turn →</strong> when ready to pass.</li>
      </ul>
      <p><strong>When the place can still fall</strong></p>
      <ul class="wait-confirm-list">
        <li>If <em>every</em> invent calendar reaches fail year <strong>${failY}</strong>, the place times out for everyone.</li>
        <li>Your invent alone at ${nextYear}${
          yearsLeft === 0 ? " (fail year)" : ` (${yearsLeft}y before fail year)`
        } does <em>not</em> end the race.</li>
        <li>Meters maxed by crisis rise or deploy play can still end the table for everyone.</li>
      </ul>
      <p class="muted sm">EmTech categories stay pickable either way — jumping years is for claim timing, not unlocking cards.</p>`;
  }

  const apLine = apEnabled()
    ? "<li>Your Moves refill for the new year.</li>"
    : "";
  return `
    <p><strong>What happens</strong></p>
    <ul class="wait-confirm-list">
      <li>Calendar moves <strong>${year} → ${nextYear}</strong> (jumps ${waits + 1}).</li>
      <li>Crisis meters rise once per year jumped (${step} years): ${crisisLine || "—"}.</li>
      ${apLine}
      <li>Feasibility re-checks whether your how-it-works fits <strong>${nextYear}</strong>.</li>
    </ul>
    <p><strong>Implications</strong></p>
    <ul class="wait-confirm-list">
      <li>Use Wait when later world conditions help your claims (costs, adoption, infrastructure) — not to “unlock” category cards. EmTechs are always pickable.</li>
      <li>${
        yearsLeft === 0
          ? `Next Wait hits fail year <strong>${failY}</strong> — the mission can end.`
          : `${yearsLeft} year(s) of buffer before fail year <strong>${failY}</strong> after this Wait.`
      }</li>
      <li>Any meter at 5 also ends the mission.</li>
    </ul>`;
}

/** @deprecated use buildWaitImplicationsHtml — kept as alias for any callers */
function buildWaitConfirmHtml(ctx = {}) {
  return buildWaitImplicationsHtml(ctx);
}

function compoundingChipLabel(compounding) {
  if (!compounding) return "";
  if (compounding.kind === "halving") {
    return `Halving · ${compounding.periodYears}y`;
  }
  if (compounding.kind === "doubling") {
    return `Doubling · ${compounding.periodYears}y`;
  }
  if (compounding.kind === "cagr") {
    const pct = Math.round(Number(compounding.annualRate) * 100);
    return `CAGR · ${pct}%/y`;
  }
  return String(compounding.kind || "");
}

/**
 * @param {object} trend
 * @param {{ showTech?: boolean, showDevButton?: boolean }} [opts]
 */
function waitTrendCardHtml(trend, opts = {}) {
  const spot = trend.spotlight
    ? `<span class="wait-trend-spotlight">Spotlight</span>`
    : "";
  const chip = compoundingChipLabel(trend.compounding);
  const tech = trend.techId ? techById(trend.techId) : null;
  const techLine =
    opts.showTech && trend.techId
      ? `<p class="wait-trend-tech muted sm">${escapeHtml(
          tech?.name || trend.techId
        )} <code>${escapeHtml(String(trend.techId))}</code></p>`
      : "";
  const milestones = (trend.milestones || [])
    .map((m) => {
      const st = m.status === "predicted" ? "predicted" : "reached";
      return `<li class="wait-trend-ms-${st}"><strong>${escapeHtml(m.label)}</strong> · ${escapeHtml(
        String(m.date)
      )} · ${escapeHtml(formatTrendValue(m.value, trend.unit))} <span class="muted">(${st})</span></li>`;
    })
    .join("");
  const devBtn =
    opts.showDevButton && state.developer
      ? `<button type="button" class="btn btn-ghost btn-sm wait-trend-dev" data-trend-dev-id="${escapeHtml(
          trend.id
        )}" title="Inspect trend as players see it, plus JSON">Developer</button>`
      : "";
  return `
    <article class="wait-trend-card${trend.spotlight ? " is-spotlight" : ""}" data-trend-id="${escapeHtml(trend.id)}">
      <header class="wait-trend-card-head">
        ${spot}
        <h4 class="wait-trend-name">${escapeHtml(trend.name)}</h4>
        ${chip ? `<span class="wait-trend-chip">${escapeHtml(chip)}</span>` : ""}
        ${devBtn}
      </header>
      ${techLine}
      <p class="wait-trend-summary muted sm">${escapeHtml(trend.summary || "")}</p>
      <p class="wait-trend-meta muted sm">${escapeHtml(trend.capability || "")} · <em>${escapeHtml(trend.unit || "")}</em></p>
      <div class="wait-trend-canvas-wrap">
        <canvas class="wait-trend-canvas" aria-label="${escapeHtml(trend.name)} log-scale chart"></canvas>
      </div>
      <ul class="wait-trend-milestones" aria-label="Milestones">${milestones}</ul>
    </article>`;
}

/**
 * Read theme colors for Chart.js.
 */
function waitTrendChartCss() {
  const root = typeof document !== "undefined" ? document.documentElement : null;
  const g = (name, fallback) => {
    if (!root) return fallback;
    const v = getComputedStyle(root).getPropertyValue(name).trim();
    return v || fallback;
  };
  return {
    text: g("--text", "#e2e8f0"),
    textMute: g("--text-mute", "#94a3b8"),
    accent: g("--accent", "#38bdf8"),
    accent2: g("--accent-2", "#a78bfa"),
    warn: g("--warn", "#fbbf24"),
    grid: "rgba(148, 163, 184, 0.18)",
    reached: g("--accent-3", "#34d399"),
    predicted: g("--warn", "#fbbf24"),
    nowLine: "rgba(56, 189, 248, 0.85)",
    nextLine: "rgba(251, 191, 36, 0.85)",
  };
}

/** @type {object[]} */
let _waitTrendCharts = [];
/** @type {object|null} */
let _waitConfirmCtx = null;
/** @type {null | (() => void)} */
let _waitConfirmOnOk = null;
/** @type {object|null} Chart.js instance in Developer trend inspect modal */
let _trendInspectChart = null;
/**
 * Session toggle: show all catalog trends in Wait (only available when state.developer).
 * Default off — player stack view until "Developer view" is clicked.
 */
let _waitTrendsDevView = false;

function destroyWaitTrendCharts() {
  for (const c of _waitTrendCharts) destroyTrendChart(c);
  _waitTrendCharts = [];
}

function destroyTrendInspectChart() {
  if (_trendInspectChart) {
    destroyTrendChart(_trendInspectChart);
    _trendInspectChart = null;
  }
}

/**
 * Resolve trends for the Wait overlay from catalog + quest + stack.
 * Developer view (session toggle, CLI-gated): every hosted + quest trend.
 * @param {object} [ctx]
 */
function trendsForWaitConfirm(ctx = {}) {
  const m = ctx.mission || state.mission;
  const techIds =
    Array.isArray(ctx.techIds) && ctx.techIds.length
      ? ctx.techIds.map(String)
      : state.selectedTechIds || [];
  return mergeTrendsForStack({
    catalog: state.hostedTrends || [],
    bankTrends: activeWorkshopPredictionsBank()?.trends,
    questTrends: m?.trends || [],
    spotlightTrendIds: m?.spotlightTrends || [],
    selectedTechIds: techIds,
    spotlightTechId: m?.spotlight?.techId || null,
    curvesOnly: true,
    includeAll: Boolean(state.developer && _waitTrendsDevView),
  });
}

/**
 * Mount Chart.js instances into the open Wait modal.
 */
function syncWaitTrendCharts() {
  const host = $("#wait-trend-charts");
  if (!host || !_waitConfirmCtx) return;
  destroyWaitTrendCharts();

  const ctx = _waitConfirmCtx;
  const m = ctx.mission || state.mission;
  const year = ctx.year != null ? ctx.year : state.year;
  const step = m?.yearsPerTurn || GAME.yearsPerTurn || 2;
  const nextYear = year + step;
  const techIds =
    Array.isArray(ctx.techIds) && ctx.techIds.length
      ? ctx.techIds
      : state.selectedTechIds || [];
  const showAll = Boolean(state.developer && _waitTrendsDevView);

  const emptyEl = host.querySelector("[data-wait-trends-empty]");
  const loadingEl = host.querySelector("[data-wait-trends-loading]");
  const grid = host.querySelector(".wait-trend-grid");
  const lede = host.querySelector(".wait-trends-lede");
  const viewBtn = host.querySelector("#wait-trends-dev-view");

  if (viewBtn) {
    viewBtn.hidden = !state.developer;
    viewBtn.setAttribute("aria-pressed", showAll ? "true" : "false");
    viewBtn.textContent = showAll ? "Player view" : "Developer view";
    viewBtn.title = showAll
      ? "Back to stack-only trends (as players see Look Ahead)"
      : "Show every catalog and quest trend tile";
  }

  if (lede) {
    lede.textContent = showAll
      ? "Developer view · all catalog and quest capability trends. Use Developer on a card for raw JSON."
      : "Log-scale charts for emTechs already on your stack. Milestones are markers on each trend.";
  }

  if (!showAll && !techIds.length) {
    if (loadingEl) loadingEl.hidden = true;
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.textContent =
        "Add emTechs to your stack to see how their capabilities compound.";
    }
    if (grid) grid.innerHTML = "";
    return;
  }

  if (!state.hostedTrendsLoaded && !(m?.trends?.length)) {
    if (loadingEl) loadingEl.hidden = false;
    if (emptyEl) emptyEl.hidden = true;
    if (grid) grid.innerHTML = "";
    void refreshHostedTrends({ silent: true }).then(() => {
      if (_waitConfirmCtx) syncWaitTrendCharts();
    });
    return;
  }

  if (loadingEl) loadingEl.hidden = true;
  const trends = trendsForWaitConfirm(ctx);
  if (!trends.length) {
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.textContent = showAll
        ? "No plotted series in the catalog yet."
        : "No plotted series for this stack yet.";
    }
    if (grid) grid.innerHTML = "";
    return;
  }

  if (emptyEl) emptyEl.hidden = true;
  if (!grid) return;
  grid.innerHTML = trends
    .map((t) =>
      waitTrendCardHtml(t, {
        showTech: showAll,
        showDevButton: showAll,
      })
    )
    .join("");
  const css = waitTrendChartCss();
  const canvases = grid.querySelectorAll("canvas.wait-trend-canvas");
  canvases.forEach((canvas, i) => {
    const trend = trends[i];
    if (!trend) return;
    const chart = mountTrendChart(canvas, trend, {
      yearNow: year,
      yearNext: nextYear,
      spotlight: Boolean(trend.spotlight),
      css,
    });
    if (chart) _waitTrendCharts.push(chart);
  });
  grid.querySelectorAll(".wait-trend-dev").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const id = btn.getAttribute("data-trend-dev-id");
      const trend = trends.find((t) => t.id === id);
      if (trend) openTrendCatalogInspect(trend, { year, nextYear });
    });
  });
}

/**
 * Developer inspect: player-facing trend card + raw JSON.
 * @param {object} trend
 * @param {{ year?: number, nextYear?: number }} [opts]
 */
function openTrendCatalogInspect(trend, opts = {}) {
  if (!trend?.id) {
    flashToast("No trend data to inspect.");
    return;
  }
  destroyTrendInspectChart();
  const year = opts.year != null ? opts.year : state.year;
  const step = state.mission?.yearsPerTurn || GAME.yearsPerTurn || 2;
  const nextYear = opts.nextYear != null ? opts.nextYear : year + step;
  const jsonText = JSON.stringify(trend, null, 2);
  const tech = trend.techId ? techById(trend.techId) : null;

  const title = $("#modal-title");
  const lead = $("#modal-lead");
  const body = $("#modal-body");
  if (title) {
    title.textContent = trend.name || "Trend inspect";
  }
  if (lead) {
    lead.hidden = false;
    lead.textContent =
      "Developer · as players see this tile, plus JSON.";
  }
  if (body) {
    body.classList.add("quest-dev-modal-body");
    body.innerHTML = `
      <section class="quest-dev-section">
        <h4>Player view</h4>
        <dl class="quest-dev-dl">
          <div><dt>id</dt><dd>${escapeHtml(String(trend.id))}</dd></div>
          <div><dt>techId</dt><dd>${escapeHtml(
            tech
              ? `${tech.name} (${trend.techId})`
              : String(trend.techId || "—")
          )}</dd></div>
          <div><dt>source</dt><dd>${escapeHtml(
            String(trend.source || "—")
          )}</dd></div>
        </dl>
        <div class="trend-dev-player-preview">
          ${waitTrendCardHtml(trend, { showTech: true, showDevButton: false })}
        </div>
      </section>
      <section class="quest-dev-section">
        <div class="quest-dev-json-head">
          <h4>Full JSON</h4>
          <button type="button" class="btn btn-secondary btn-sm" id="trend-dev-copy-json">Copy JSON</button>
        </div>
        <pre class="quest-dev-json"><code>${escapeHtml(jsonText)}</code></pre>
      </section>
    `;
    const canvas = body.querySelector("canvas.wait-trend-canvas");
    if (canvas) {
      _trendInspectChart = mountTrendChart(canvas, trend, {
        yearNow: year,
        yearNext: nextYear,
        spotlight: Boolean(trend.spotlight),
        css: waitTrendChartCss(),
      });
    }
    body.querySelector("#trend-dev-copy-json")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(jsonText);
        flashToast("JSON copied.");
      } catch {
        flashToast("Could not copy JSON.");
      }
    });
  }
  const backdrop = $("#modal-backdrop");
  backdrop?.classList.add("open");
  backdrop?.classList.add("quest-dev-modal-open");
}

/**
 * Full Wait modal body: charts + implications.
 * @param {object} [ctx]
 */
function buildWaitConfirmLayoutHtml(ctx = {}) {
  const implications = buildWaitImplicationsHtml(ctx);
  const showAll = Boolean(state.developer && _waitTrendsDevView);
  return `
    <div class="wait-confirm-layout">
      <section class="wait-trends-pane" id="wait-trend-charts" aria-label="Exponential capability trends">
        <div class="wait-trends-head">
          <h4 class="wait-trends-heading">How stack capabilities compound</h4>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            id="wait-trends-dev-view"
            ${state.developer ? "" : "hidden"}
            aria-pressed="${showAll ? "true" : "false"}"
            title="${
              showAll
                ? "Back to stack-only trends (as players see Look Ahead)"
                : "Show every catalog and quest trend tile"
            }"
          >${showAll ? "Player view" : "Developer view"}</button>
        </div>
        <p class="muted sm wait-trends-lede">Log-scale charts for emTechs already on your stack. Milestones are markers on each trend.</p>
        <p class="muted sm" data-wait-trends-loading hidden>Loading trend catalog…</p>
        <p class="muted sm" data-wait-trends-empty hidden></p>
        <div class="wait-trend-grid"></div>
      </section>
      <aside class="wait-implications-pane" aria-label="Wait implications">
        ${implications}
      </aside>
    </div>`;
}

function closeWaitConfirm() {
  destroyWaitTrendCharts();
  _waitConfirmCtx = null;
  const backdrop = $("#wait-confirm-backdrop");
  if (backdrop) {
    backdrop.classList.remove("open");
    backdrop.hidden = true;
  }
  document.body.classList.remove("wait-confirm-open");
  _waitConfirmOnOk = null;
  refreshCoachMarks();
}

/**
 * Show Wait confirmation; runs onOk only if the player confirms.
 * @param {() => void} onOk
 * @param {{ year?: number, waits?: number, pressure?: object, mission?: object, multiparty?: boolean, techIds?: string[] }} [ctx]
 */
function openWaitConfirm(onOk, ctx = {}) {
  claimOverlay("modal");
  const backdrop = $("#wait-confirm-backdrop");
  const body = $("#wait-confirm-body");
  const title = $("#wait-confirm-title");
  if (!backdrop || !body) {
    if (confirm("Wait +2 years?")) onOk();
    return;
  }
  const m = ctx.mission || state.mission;
  const mp = ctx.multiparty != null ? ctx.multiparty : Boolean(mpBridge() || state.mp);
  const year = ctx.year != null ? ctx.year : state.year;
  const step = m?.yearsPerTurn || GAME.yearsPerTurn || 2;
  const nextYear = year + step;
  if (title) {
    title.textContent = mp ? "Look Ahead on your invent?" : "Look Ahead";
  }
  const sub = $("#wait-confirm-sub");
  if (sub) {
    sub.hidden = false;
    sub.textContent = `${year} → ${nextYear} if you Wait`;
  }
  _waitConfirmCtx = { ...ctx, mission: m, year, multiparty: mp };
  body.innerHTML = buildWaitConfirmLayoutHtml(_waitConfirmCtx);
  _waitConfirmOnOk = onOk;
  backdrop.hidden = false;
  backdrop.classList.add("open");
  document.body.classList.add("wait-confirm-open");
  body.querySelector("#wait-trends-dev-view")?.addEventListener("click", () => {
    if (!state.developer) return;
    _waitTrendsDevView = !_waitTrendsDevView;
    syncWaitTrendCharts();
  });
  syncWaitTrendCharts();
  $("#wait-confirm-ok")?.focus();
  refreshCoachMarks();
}

/** Click handler: confirm, then run waitTurn. */
function requestWaitTurn(years = 2) {
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return;
  }
  const waitGate = canWaitOnCurrentInvent();
  if (!waitGate.ok) {
    flashToast(mpFriendlyError(waitGate.error));
    return;
  }
  const step = Number(years) === 1 ? 1 : 2;
  if (step === 1 && mpBridge()) {
    waitTurn({ skipConfirm: true, years: 1 });
    return;
  }
  openWaitConfirm(() => waitTurn({ skipConfirm: true, years: step }));
}

/**
 * Board topbar time jump (+1 yr / +2 yrs):
 * - Solo: +1 yr advances the quest year & refills Moves (`endTurn`); +2 yrs opens Look Ahead.
 * - Multi-user (Rooms & Hotseat): jumps personal invent year (+1 or +2) without ending the turn
 *   or refilling Moves. Dedicated `End turn →` button passes the turn.
 */
function advanceBoardYear(years = 1) {
  const n = Number(years) === 2 ? 2 : 1;
  if (mpBridge()) {
    requestWaitTurn(n);
    return;
  }
  if (n === 2) {
    requestWaitTurn(2);
    return;
  }
  endTurn();
}

function updateEndTurnButton() {
  const endTurnSels = ["#btn-end-turn", "#btn-challenge-end-turn", "#btn-deploy-end-turn"];
  if (!apEnabled()) {
    for (const sel of endTurnSels) {
      const btn = $(sel);
      if (!btn) continue;
      btn.hidden = true;
      btn.setAttribute("hidden", "");
    }
    updateDeployFooterButtons();
    applyEndTurnChrome();
    return;
  }
  const b = mpBridge();
  const label = endTurnButtonLabel();
  const challengeWatch = isChallengeWatchOnly();
  const deploySpectator =
    state.screen === "deploy" &&
    (Boolean(state.challengeSpectator) || Boolean(b && !b.isMyTurn?.()));
  const notMyTurn = Boolean(b && !b.isMyTurn?.());
  const gate = isMpTurnGateBlocking();
  const inventBusy = isInventActionBusy();
  const challengeBusy = isChallengeCombatBlocking();
  // Quiet Guardrails: ending your turn is ALWAYS allowed on your turn (no noop gate).
  const canAct =
    !challengeWatch &&
    !deploySpectator &&
    !notMyTurn &&
    !gate &&
    !inventBusy &&
    !challengeBusy;

  for (const sel of endTurnSels) {
    const btn = $(sel);
    if (!btn) continue;
    btn.hidden = false;
    btn.removeAttribute("hidden");
    btn.textContent = label;
    if (challengeWatch || (sel === "#btn-deploy-end-turn" && deploySpectator)) {
      btn.disabled = true;
      btn.title =
        sel === "#btn-challenge-end-turn" || sel === "#btn-deploy-end-turn"
          ? "Watching only — leave via seat tabs when you're done looking."
          : "Watching — leave via seat tabs before ending your turn.";
      continue;
    }
    if (notMyTurn) {
      btn.disabled = true;
      btn.title = "Not your turn — wait for the active seat";
      continue;
    }
    if (gate) {
      btn.disabled = true;
      btn.title = "Hit “Let's go” on “It's your turn!” first";
      continue;
    }
    if (inventBusy || challengeBusy) {
      btn.disabled = true;
      btn.title = inventActionBusyReason();
      continue;
    }
    btn.disabled = !canAct;
    btn.title = b
      ? "End your turn and pass to the next inventor (refills Moves)"
      : "Advance calendar +1 year and refill Moves";
  }
  if (challengeWatch) applyChallengeWatchOnlyLock();
  updateDeployFooterButtons();
  applyEndTurnChrome();
}

/** Look-only on Deploy (follow Pilot/Scale, not your turn). Helpers fielding stay interactive. */
function isDeployWatchOnly() {
  if (state.screen !== "deploy") return false;
  if (state.challengeSpectator) return true;
  const b = mpBridge();
  if (!b) return false;
  if (!b.isMyTurn?.()) return true;
  // Helper who can Pilot/Scale is active fielding — not watch-only
  if (b.viewingOther?.() && !b.canRunDeploy?.()) return true;
  return false;
}

/**
 * Deploy footer rules (multiplayer):
 * - Invent owner: Abandon deployment + End turn (End turn needs engagement)
 * - Other players (helpers): Abandon disabled; End turn enabled after ≥1 action
 * - Spectators / not your turn: both disabled (End turn via updateEndTurnButton)
 */
function updateDeployFooterButtons() {
  const abandon = $("#btn-deploy-abandon");
  if (!abandon) return;
  abandon.textContent = "Abandon deployment";

  if (state.screen !== "deploy") {
    abandon.hidden = true;
    return;
  }
  abandon.hidden = false;

  const b = mpBridge();
  const myTurn = !b || Boolean(b.isMyTurn?.());
  // Owner = viewing your own invent (solo always owner)
  const isOwner = !b || !b.viewingOther?.();
  const watching = Boolean(state.challengeSpectator) || !myTurn;

  if (watching || !isOwner) {
    // Helpers and spectators cannot reopen/abandon the invent
    abandon.disabled = true;
    abandon.title = watching
      ? "Watching only — only the invent owner can abandon deployment"
      : "Only the invent owner can abandon deployment and reopen invent for rework";
  } else {
    abandon.disabled = false;
    abandon.title =
      "Unlock invent for rework — clears Challenge and Pilot progress.";
  }

  // Pilot/Scale button: only when fielding is allowed
  const primary = $("#btn-deploy-stage-primary");
  if (primary && (watching || (b && !b.canRunDeploy?.()))) {
    if (watching || !myTurn || (b?.viewingOther?.() && !b.canRunDeploy?.())) {
      primary.disabled = true;
      if (watching || !myTurn) {
        primary.title = "Watching only — active seat fields Pilot/Scale";
      }
    }
  }
}

/** @deprecated use updateDeployFooterButtons */
function applyDeployWatchOnlyLock() {
  updateDeployFooterButtons();
  if (!isDeployWatchOnly()) return;
  const primary = $("#btn-deploy-stage-primary");
  if (primary) {
    primary.disabled = true;
    primary.title = "Watching only — active seat fields Pilot/Scale";
  }
}

async function endTurn() {
  if (blockIfMpTurnGate("ending your turn")) return;
  if (isInventActionBusy() || isChallengeCombatBlocking()) {
    flashToast(inventActionBusyReason());
    return;
  }
  // Spectating Challenge combat: look only
  if (isChallengeWatchOnly()) {
    flashToast(
      "Watching only — only the invent owner can finish this Challenge. Use the seat tabs to leave."
    );
    applyChallengeWatchOnlyLock();
    return;
  }
  // Spectating Deploy (not your turn): look only — helpers on their turn may End turn
  if (
    state.screen === "deploy" &&
    (state.challengeSpectator || (mpBridge() && !mpBridge().isMyTurn?.()))
  ) {
    flashToast("Watching only — leave via seat tabs when done.");
    updateDeployFooterButtons();
    return;
  }
  // Flush own invent draft so the next player sees final prose.
  // (Helping someone else: contribution AI only runs on field blur, not End turn.)
  if (writeCommitTimer) {
    clearTimeout(writeCommitTimer);
    writeCommitTimer = null;
  }
  if (!mpBridge()?.viewingOther?.()) {
    softPersistInventDrafts();
    void commitWriteIfNeeded();
  }

  // Online room: end seat-turn on server
  if (
    roomBridge.isRoom() &&
    (state.screen === "workshop" ||
      state.screen === "challenge-step" ||
      state.screen === "deploy")
  ) {
    if (!roomBridge.isMyTurn()) {
      flashToast("Not your turn.");
      return;
    }
    try {
      roomBridge.send({ type: "end_turn" });
      appendCaptainLog({
        kind: "action",
        title: "Ended turn",
        detail: "Seat-turn passed.",
      });
      flashToast(
        state.turnPhase === "scrutiny"
          ? "Turn ended — invent stays locked mid-Challenge until you resume"
          : "Turn ended — next player"
      );
      // Wait on workshop; mid-challenge invent must stay frozen (don't open combat UI)
      if (state.screen === "challenge-step" && state.turnPhase === "scrutiny") {
        applyStoryFieldLocks();
        updateMissionStepPills();
      } else {
        showScreen("workshop");
        applyStoryFieldLocks();
        updateMissionStepPills();
        updateChallengeButton();
      }
    } catch (e) {
      flashToast(e.message || "Could not end turn");
    }
    return;
  }
  // Hotseat (Invent / Challenge / Deploy): End turn = pass to next seat
  if (
    hotseatBridge.isHotseat() &&
    (state.screen === "workshop" ||
      state.screen === "challenge-step" ||
      state.screen === "deploy")
  ) {
    mpPassDevice();
    return;
  }
  const endYearBefore = state.year;
  const endPressureBefore = clonePressure(state.pressure);
  const r = dispatchSim("end_turn");
  if (!r.ok) {
    return;
  }
  flashToast(`Year ${state.year} · Moves refilled`);
  const hadYearTick = (r.events || []).some((e) => e.type === "year_tick");
  // Solo end_turn: +1 year and crisis rise — re-assess timing
  if (hadYearTick) {
    state.aiTiming = null;
    try {
      const rise = state.mission?.pressureRise || {};
      ensurePathwayWorkshop().afterYearPressureRise?.(rise, 1);
    } catch {
      /* ignore */
    }
    scheduleCloudRunState();
  }
  appendCaptainLog({
    kind: "action",
    title: "Next year",
    detail: [
      `Year ${endYearBefore} → ${state.year}. Crises rose one year. Moves refilled.`,
      crisisMeterLogLine(endPressureBefore, state.pressure),
    ]
      .filter(Boolean)
      .join("\n"),
  });
  if (collapsed()) {
    renderWorkshop();
    finishOutcome("collapse");
    return;
  }
  const workshopTick = state.screen === "workshop";
  if (hadYearTick && !workshopTick) await refreshCalendarAssessments(endYearBefore, false);
  if (state.screen === "challenge-step") {
    renderChallengeHud();
    return;
  }
  if (state.screen === "deploy") {
    renderDeployHud();
    return;
  }
  renderWorkshop();
  if (hadYearTick && workshopTick && state.screen === "workshop") await refreshCalendarAssessments(endYearBefore);
}

// Resolve the year's one new insight before taking the assessment snapshot.
// A manual Ask must not schedule a second score pass.
async function refreshCalendarAssessments(previousYear, scan = true) {
  const mission = state.mission;
  const year = state.year;
  const workshop = ensurePathwayWorkshop();
  const screen = state.screen;
  const run = storyRunGeneration;
  const current = () => mission === state.mission && year === state.year && workshop === pathwayWorkshop &&
    state.screen === screen && storyRunGeneration === run;
  try {
    if (scan) summonFuturistConsideration({ trigger: "auto" });
    if (!current()) return;
    scheduleAiTimingAssess();
    await workshop.refreshAfterYearChange({ previousYear });
  } catch (err) {
    if (current()) {
      console.warn("[annual assessment]", err);
      flashToast("The assessment could not finish. Check your Pathways.");
    }
  } finally {
    if (current()) scheduleCloudRunState();
  }
}

function liveRules() {
  return Array.isArray(state.rules) ? state.rules : [];
}

function applyLobbyPayloadLocally(payload) {
  let rules = cloneRules(state.rules);
  if (payload.write && typeof payload.write === "object") {
    const written = writeLobbyRule(rules, {
      ...payload.write,
      year: state.year,
    });
    if (written.ok) rules = written.rules;
  } else if (payload.suspend) {
    const s = setRuleStatus(rules, payload.suspend, "suspended");
    if (s.ok) rules = s.rules;
  } else if (payload.restore) {
    const s = setRuleStatus(rules, payload.restore, "active");
    if (s.ok) rules = s.rules;
  } else if (payload.remove) {
    const gone = removeLobbyRule(rules, payload.remove);
    if (gone.ok) rules = gone.rules;
  }
  state.rules = rules;
}

/** Rule id shown in the read-only lobby pane; null = compose list. */
let lobbyReadRuleId = null;

function ruleById(id) {
  const want = String(id || "");
  if (!want) return null;
  return (
    liveRules().find((r) => r && r.id === want) ||
    (state.pathwayBoard?.rules || []).find((r) => r && r.id === want) ||
    null
  );
}

function ruleSourceLine(rule) {
  if (!rule) return "";
  if (rule.source === "lobby") return "You lobbied this onto the books. Read-only.";
  return "Came with this quest. Read-only.";
}

function paintPolicyWeather() {
  const host = $("#policy-weather");
  if (!host) return;
  if (!budgetWillEnabled()) {
    host.hidden = true;
    host.setAttribute("hidden", "");
    return;
  }
  host.hidden = false;
  host.removeAttribute("hidden");
  const rules = liveRules();
  const list = $("#policy-weather-list");
  const empty = $("#policy-weather-empty");
  const count = $("#policy-weather-count");
  if (count) count.textContent = rules.length ? `${rules.length}/${MAX_LIVE_RULES}` : "";
  if (list) {
    list.innerHTML = rules
      .map((r) => {
        const kind = ruleKindLabel(r.kind);
        const sus = r.status === "suspended";
        const name = `${kind} ${r.label}`;
        return `<li class="policy-weather-item${sus ? " is-suspended" : ""}">
          <button type="button" class="policy-weather-pill" data-rule-id="${escapeHtml(
            r.id
          )}" title="Read this ${escapeHtml(kind)}"><span class="policy-weather-kind">${escapeHtml(
            kind
          )}</span> ${escapeHtml(r.label)}</button>
          <button type="button" class="policy-weather-x" data-rule-id="${escapeHtml(
            r.id
          )}" title="Remove · Uses 1 Move · 1 Goodwill" aria-label="Remove ${escapeHtml(
            name
          )}">×</button>
        </li>`;
      })
      .join("");
  }
  if (empty) {
    empty.hidden = rules.length > 0;
    if (rules.length) empty.setAttribute("hidden", "");
    else empty.removeAttribute("hidden");
  }
}

function activeConsiderationIds() {
  return (Array.isArray(state.considerations) ? state.considerations : [])
    .map((c) => String(c?.entryId || "").trim())
    .filter(Boolean);
}

function syncConsiderationsToBoard(opts = {}) {
  const ids = activeConsiderationIds();
  if (pathwayWorkshop?.setActiveConsiderations) {
    pathwayWorkshop.setActiveConsiderations(ids, opts);
  } else if (isPathwayBoard(state.pathwayBoard)) {
    state.pathwayBoard.activeConsiderationIds = [...ids];
  }
}

function isMultiplayerOrHotseat() {
  return Boolean(mpBridge() || state.mp || roomBridge.isRoom() || hotseatBridge.isHotseat());
}

function isSoloWorkshopAssessment() {
  return Boolean(state.mission && !GAME.decisionsApiOnly && !isMultiplayerOrHotseat() && !state.tutorialRun);
}

function isFuturistPanelAllowed() {
  return Boolean(state.mission?.considerationDeck?.considerations?.length &&
    !isMultiplayerOrHotseat() && !state.tutorialRun);
}

function chooseConsideration(trigger, random = Math.random) {
  if (!isFuturistPanelAllowed()) return null;
  return selectAuthoredConsideration(state.mission.considerationDeck, {
    year: state.year, collapseYear: state.mission.collapseYear, seenIds: activeConsiderationIds(), trigger, random,
  });
}

function shouldAutoTriggerFuturist() {
  return isFuturistPanelAllowed() && !collapsed() &&
    !state.considerations?.some(row => row.trigger === "auto" && row.introducedYear === state.year);
}

function dismissFuturistCard() {
  const card = $("#futurist-card");
  if (!card || card.hidden) return;
  card.hidden = true;
  card.setAttribute("hidden", "");
}

function considerationTechBadgesHtml(consideration) {
  const ids = Array.isArray(consideration?.techIds) ? consideration.techIds : [];
  const names = [];
  const seen = new Set();
  for (const rawId of ids) {
    const id = String(rawId || "").trim();
    if (!id || id === "plain") continue;
    const label = String(techById(id)?.name || id).trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      names.push(label);
    }
  }
  if (!names.length) {
    return `<span class="futurist-tech-pill is-societal">Societal shift</span>`;
  }
  return names
    .map((label) => `<span class="futurist-tech-pill">${escapeHtml(label)}</span>`)
    .join("");
}

// Render the interpretation first. Resolve source copy, dates and attribution
// from the current run's bank, never from generated or saved scenario fields.
function considerationSources() {
  return new Map(listBankConsiderationEntries(activeWorkshopPredictionsBank()).map((row) => [row.id, row]));
}

function considerationView(record, sources) {
  const scenario = record.scenario;
  const basis = [scenario?.sourceId || record.entryId, ...(scenario?.supportIds || [])].map((id) => sources.get(id));
  const complete = basis.every(Boolean);
  const year = complete ? Math.max(...basis.map((row) => row.year)) : record.year;
  const headline = scenario?.headline || record.headline || "Consideration";
  const detail = scenario?.shift || record.detail || "";
  const horizon = scenario
    ? (complete ? `Possible from ${year}` : "Possible change")
    : `Forecast · ${year}`;
  const evidence = scenario ? `<details class="futurist-evidence">
    <summary>What is this based on?</summary>
    <p>This possibility draws on these forecasts. Their dates don’t guarantee the outcome.</p>
    ${basis.map((row) => {
      if (!row) return "<p>Source unavailable in this Quest.</p>";
      const label = row.kind === "prediction" ? "Prediction" :
        row.authoredStatus === "reached" ? "Reached milestone" : "Predicted milestone";
      return `<p><strong>${escapeHtml(label)} · ${row.year} · ${escapeHtml(row.headline)}</strong>
        ${row.detail ? `<br>${escapeHtml(row.detail)}` : ""}
        ${row.attribution ? `<br>— ${escapeHtml(row.attribution)}` : ""}</p>`;
    }).join("")}
  </details>` : "";
  return { headline, detail, horizon, evidence, year };
}

function renderFuturistCard(consideration) {
  const card = $("#futurist-card");
  if (!card || !consideration || !isFuturistPanelAllowed()) return;
  const introducedYear = Number.isFinite(Number(consideration.introducedYear))
    ? Number(consideration.introducedYear)
    : Number(state.year) || 2026;
  const view = considerationView(consideration, considerationSources());
  const isForecast = view.year > Number(state.year);

  const kicker = $("#futurist-card-kicker");
  const horizon = $("#futurist-card-horizon");
  const headline = $("#futurist-card-headline");
  const techsEl = $("#futurist-card-techs");
  const meta = $("#futurist-card-meta");
  const copy = $("#futurist-card-copy");
  const connection = $("#futurist-card-connection");
  const question = $("#futurist-card-question");

  if (kicker) kicker.textContent = `THE FUTURIST · ${introducedYear}`;
  if (horizon) {
    horizon.textContent = view.horizon;
    horizon.classList.toggle("is-forecast", isForecast);
  }
  if (headline) headline.textContent = view.headline;
  if (techsEl) techsEl.innerHTML = consideration.scenario ? "" : considerationTechBadgesHtml(consideration);
  if (meta) {
    meta.textContent = consideration.scenario ? "" : consideration.attribution || "";
    meta.hidden = !meta.textContent;
  }
  const detail = $("#futurist-card-detail");
  detail.textContent = view.detail;
  detail.hidden = !view.detail;
  $("#futurist-card-evidence").innerHTML = view.evidence;
  const connText = String(consideration.connection || "").trim();
  const qText = String(consideration.question || "").trim();
  if (connection) {
    connection.textContent = connText;
    connection.hidden = !connText;
  }
  if (question) {
    question.textContent = qText;
    question.hidden = !qText;
  }

  card.hidden = false;
  card.removeAttribute("hidden");

  if (copy) {
    syncReadAloud(copy, {
      minChars: 20,
      getText: () =>
        [
          `The Futurist, ${introducedYear}.`,
          view.headline, view.horizon, view.detail,
          connText,
          qText,
        ]
          .filter(Boolean)
          .join("\n\n"),
    });
  }
}

function isConsiderationsModalOpen() {
  const bd = $("#futurist-considerations");
  return Boolean(bd && !bd.hidden && bd.classList.contains("open"));
}

function openConsiderationsModal() {
  if (!isFuturistPanelAllowed()) return;
  claimOverlay("modal");
  dismissFuturistCard();
  paintFuturistConsiderations({ autoExpandLatest: true });
  const bd = $("#futurist-considerations");
  if (!bd) return;
  bd.hidden = false;
  bd.removeAttribute("hidden");
  bd.classList.add("open");
  if (!bd.open) bd.showModal();
  $("#btn-futurist-modal-close").focus();
}

function closeConsiderationsModal(opts = {}) {
  const bd = $("#futurist-considerations");
  if (!bd || bd.hidden) return;
  if (bd.open) bd.close();
  bd.hidden = true;
  bd.setAttribute("hidden", "");
  bd.classList.remove("open");
  // The Workshop may have repainted and replaced the original opener.
  if (!opts.force) $('[data-action="open-considerations"]')?.focus({ preventScroll: true });
}

function paintFuturistConsiderations({ autoExpandLatest = false, highlightEntryId = null } = {}) {
  pathwayWorkshop?.syncFuturistToolbar?.();
  const host = $("#futurist-considerations");
  if (!host) return;
  if (!isFuturistPanelAllowed()) {
    closeConsiderationsModal({ force: true });
    return;
  }

  const items = Array.isArray(state.considerations) ? state.considerations : [];
  const countEl = $("#futurist-considerations-count");
  const statusEl = $("#futurist-considerations-status");
  const askBtn = $("#btn-ask-futurist");
  const listEl = $("#futurist-considerations-list");
  const emptyEl = $("#futurist-considerations-empty");

  if (countEl) countEl.textContent = `(${items.length})`;
  const canAsk = Boolean(chooseConsideration("manual", () => 0));
  if (askBtn) {
    askBtn.disabled = !canAsk;
    askBtn.title = canAsk ? "Ask the Futurist (0 Moves)" : "No extra Considerations this year.";
  }
  if (statusEl) {
    statusEl.hidden = canAsk;
    const unseen = state.mission.considerationDeck.considerations.some(card =>
      card.revealUntil > state.year && !items.some(row => row.entryId === card.id));
    statusEl.textContent = canAsk ? "" : unseen
      ? "The remaining Considerations are saved for later years."
      : "There are no more Considerations for this Quest.";
  }

  if (listEl) {
    const openIds = new Set(
      [...listEl.querySelectorAll("details[open][data-consideration-id]")]
        .map((d) => d.getAttribute("data-consideration-id"))
        .filter(Boolean)
    );
    const ordered = [...items].reverse();
    const sources = considerationSources();
    const views = ordered.map((c) => considerationView(c, sources));
    listEl.innerHTML = ordered
      .map((c, idx) => {
        const entryId = String(c.entryId || c.id || "");
        const view = views[idx];
        const isForecast = view.year > Number(state.year);
        const justArrived = Boolean(highlightEntryId && entryId === highlightEntryId);
        const isOpen = autoExpandLatest
          ? idx === 0
          : openIds.has(entryId) || justArrived;
        const attrib = c.scenario ? "" : String(c.attribution || "").trim();
        const detail = view.detail;
        const conn = String(c.connection || "").trim();
        const q = String(c.question || "").trim();
        const techBadges = c.scenario ? "" : considerationTechBadgesHtml(c);
        return `<details class="futurist-consideration-row${idx === 0 ? " is-latest" : ""}${justArrived ? " is-just-arrived" : ""}" data-consideration-id="${escapeHtml(entryId)}"${isOpen ? " open" : ""}>
          <summary class="futurist-consideration-summary">
            <span class="futurist-consideration-headline">${escapeHtml(view.headline)}</span>
            <span class="futurist-consideration-badges">
              ${techBadges}
              <span class="futurist-consideration-year${isForecast ? " is-forecast" : ""}">${escapeHtml(view.horizon)}</span>
              <svg class="futurist-consideration-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </span>
          </summary>
          <div class="futurist-consideration-body">
            <div class="futurist-consideration-copy">
              ${detail ? `<p class="futurist-consideration-detail">${escapeHtml(detail)}</p>` : ""}
              ${attrib ? `<p class="futurist-consideration-attrib">— ${escapeHtml(attrib)}</p>` : ""}
              ${conn ? `<p class="futurist-consideration-connection">${escapeHtml(conn)}</p>` : ""}
              ${q ? `<p class="futurist-consideration-question">${escapeHtml(q)}</p>` : ""}
            </div>
            ${view.evidence}
          </div>
        </details>`;
      })
      .join("");

    ordered.forEach((c, idx) => {
      const entryId = String(c.entryId || c.id || "");
      const rowEl = [...listEl.querySelectorAll("details[data-consideration-id]")].find(
        (el) => el.getAttribute("data-consideration-id") === entryId
      );
      const copyEl = rowEl?.querySelector(".futurist-consideration-copy");
      if (!copyEl) return;
      const view = views[idx];
      syncReadAloud(copyEl, {
        minChars: 20,
        getText: () =>
          [
            `${view.headline}. ${view.horizon}.`,
            view.detail,
            c.connection || "",
            c.question || "",
          ]
            .filter(Boolean)
            .join("\n\n"),
      });
    });

    if (highlightEntryId) {
      const modalBody = host.querySelector(".futurist-modal-body");
      if (modalBody) modalBody.scrollTop = 0;
    }
  }

  if (emptyEl) {
    emptyEl.hidden = items.length > 0;
    if (items.length > 0) emptyEl.setAttribute("hidden", "");
    else emptyEl.removeAttribute("hidden");
  }
}

function summonFuturistConsideration({ trigger = "manual" } = {}) {
  if (trigger === "auto" && !shouldAutoTriggerFuturist()) return null;
  const card = chooseConsideration(trigger);
  if (!card) return null;
  const record = authoredRecord(card, state.year, trigger);
  const simRes = dispatchSim("add_consideration", { consideration: record });
  const committed = simRes?.events?.find((e) => e.type === "consideration_added")?.consideration;
  if (!simRes?.ok || !committed) return null;

  syncConsiderationsToBoard();
  if (isConsiderationsModalOpen()) {
    paintFuturistConsiderations({
      autoExpandLatest: true,
      highlightEntryId: committed.entryId,
    });
    if ($("#btn-ask-futurist")?.disabled) $("#btn-futurist-modal-close")?.focus();
  } else {
    renderFuturistCard(committed);
    paintFuturistConsiderations();
  }
  appendCaptainLog({
    kind: "action",
    tone: "neutral",
    title: `The Futurist · ${committed.scenario?.headline || committed.headline || "Consideration"}`,
    detail: [committed.scenario?.shift, committed.connection, committed.question].filter(Boolean).join("\n"),
  });
  scheduleCloudRunState();

  return committed;
}

function closeLobbyDialog() {
  const bd = $("#lobby-backdrop");
  if (!bd) return;
  lobbyReadRuleId = null;
  bd.hidden = true;
  bd.setAttribute("hidden", "");
  bd.classList.remove("open");
}

function showLobbyBackdrop() {
  claimOverlay("modal");
  document.dispatchEvent(new CustomEvent("ff-dock-expand", { detail: { panel: "rules" } }));
  const bd = $("#lobby-backdrop");
  if (!bd) return;
  bd.hidden = false;
  bd.removeAttribute("hidden");
  bd.classList.add("open");
}

function openLobbyDialog() {
  lobbyReadRuleId = null;
  paintLobbyDialog();
  showLobbyBackdrop();
  $("#lobby-label")?.focus();
}

function openLobbyRule(ruleId) {
  lobbyReadRuleId = String(ruleId || "") || null;
  paintLobbyDialog();
  showLobbyBackdrop();
  $("#lobby-read-back")?.focus?.();
}

function paintLobbyDialog() {
  const kindSel = $("#lobby-kind");
  if (kindSel && !kindSel.options.length) {
    for (const k of RULE_KINDS) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = RULE_KIND_LABELS[k];
      kindSel.appendChild(opt);
    }
    kindSel.value = "policy";
  }
  const readEl = $("#lobby-read");
  const composeEl = $("#lobby-compose");
  const titleEl = $("#lobby-title");
  const leadEl = $("#lobby-lead");
  const focused = lobbyReadRuleId ? ruleById(lobbyReadRuleId) : null;
  if (lobbyReadRuleId && !focused) {
    lobbyReadRuleId = null;
  }
  if (focused && readEl && composeEl) {
    readEl.hidden = false;
    composeEl.hidden = true;
    if (titleEl) titleEl.textContent = ruleKindLabel(focused.kind);
    if (leadEl) leadEl.hidden = true;
    const meta = $("#lobby-read-meta");
    const heading = $("#lobby-read-title");
    const body = $("#lobby-read-body");
    const removeWrap = readEl.querySelector?.(".lobby-remove-wrap");
    if (meta) meta.textContent = ruleSourceLine(focused);
    if (heading) heading.textContent = focused.label || "";
    if (body) {
      body.textContent = focused.body
        ? focused.body
        : "No further detail was written for this rule.";
    }
    if (removeWrap) removeWrap.hidden = !budgetWillEnabled();
    return;
  }
  if (readEl) readEl.hidden = true;
  if (composeEl) composeEl.hidden = false;
  if (titleEl) titleEl.textContent = "Lobby";
  if (leadEl) leadEl.hidden = false;
  const labelEl = $("#lobby-label");
  const bodyEl = $("#lobby-body");
  if (labelEl) {
    labelEl.maxLength = RULE_LABEL_MAX;
    labelEl.readOnly = false;
  }
  if (bodyEl) {
    bodyEl.maxLength = RULE_BODY_MAX;
    bodyEl.readOnly = false;
  }
}

function clearLobbyComposeFields() {
  const labelEl = $("#lobby-label");
  const bodyEl = $("#lobby-body");
  if (labelEl) labelEl.value = "";
  if (bodyEl) bodyEl.value = "";
}

function canAffordLobby() {
  if (!budgetWillEnabled()) return { ok: false, error: "off" };
  if (apEnabled() && getSpendableAp() < 1) return { ok: false, error: "no_ap" };
  if (getSpendableWill() < 1) return { ok: false, error: "no_will" };
  return { ok: true };
}

function commitLobby(payload = {}) {
  if (!budgetWillEnabled()) return false;
  if (blockIfMpTurnGate("lobbying")) return false;
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return false;
  }
  if (isChallengeWatchOnly?.()) {
    flashToast("Watching only — Lobby on your own invent turn.");
    return false;
  }
  const bridge = mpBridge();
  if (bridge && !bridge.isMyTurn?.()) {
    flashToast("Not your turn.");
    return false;
  }
  const afford = canAffordLobby();
  if (!afford.ok) {
    if (afford.error === "no_ap") {
      flashToast("No Moves left to lobby — advance the year or end your turn.", { resource: "ap" });
    } else if (afford.error === "no_will") {
      flashToast("Not enough Goodwill (need 1) — clear a roadblock or free Goodwill from a frontier tech.", {
        resource: "will",
      });
    }
    return false;
  }

  if (roomBridge.isRoom()) {
    syncRoomResourcesFromSnapshot();
    try {
      roomBridge.send({ type: "lobby", payload });
    } catch (e) {
      flashToast(mpFriendlyError(e.message) || "Could not lobby");
      return false;
    }
    if (apEnabled()) {
      pendingSpend.ap += 1;
      state.apSpentThisTurn = (state.apSpentThisTurn || 0) + 1;
      getSpendableAp();
    }
    state.willSpent = (state.willSpent || 0) + 1;
    pendingSpend.will += 1;
    getSpendableWill();
    applyLobbyPayloadLocally(payload);
    finishLobbyCommit(payload);
    return true;
  }

  const r = dispatchSim("lobby", payload);
  if (!r.ok) {
    if (r.error === "no_ap") {
      flashToast("No Moves left to lobby — advance the year or end your turn.", { resource: "ap" });
    } else if (r.error === "no_will") {
      flashToast("Not enough Goodwill (need 1) — clear a roadblock or free Goodwill from a frontier tech.", {
        resource: "will",
      });
    } else if (r.error === "rule_empty_label") flashToast("Name the rule first.");
    else if (r.error === "rules_full") flashToast("Too many local rules on the books.");
    else if (r.error === "rule_missing") flashToast("That rule is no longer on the books.");
    else flashToast("Cannot lobby now.");
    return false;
  }
  flashToast(lobbyToast(payload, r.events));
  clearLobbyComposeFields();
  finishLobbyCommit(payload);
  return true;
}

function finishLobbyCommit(payload) {
  closeLobbyDialog();
  try {
    ensurePathwayWorkshop().afterRulesChange?.();
  } catch (e) {
    console.warn("[workshop rules]", e);
  }
  renderWorkshop();
}

function lobbyToast(payload, events) {
  const ev = (events || []).find((e) => e.type === "lobby");
  const label = ev?.rule?.label || payload?.write?.label || "";
  const cap = state.willCap ?? GAME.startingWill ?? 3;
  if (payload.write) {
    return `On the books: ${label || "new rule"} · Goodwill ${state.will}/${cap}`;
  }
  if (payload.remove) {
    return `Off the books: ${ev?.rule?.label || "rule"} · Goodwill ${state.will}/${cap}`;
  }
  if (payload.suspend) return `Paused a local rule · Goodwill ${state.will}/${cap}`;
  if (payload.restore) return `Restored a local rule · Goodwill ${state.will}/${cap}`;
  return `Lobbied · Goodwill ${state.will}/${cap}`;
}

function lobbyAction() {
  if (!budgetWillEnabled()) return;
  if (blockIfMpTurnGate("lobbying")) return;
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return;
  }
  openLobbyDialog();
}

/**
 * @param {{ skipConfirm?: boolean }} [opts]
 */
async function waitTurn(opts = {}) {
  if (blockIfMpTurnGate("Waiting")) return;
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return;
  }
  const waitGate = canWaitOnCurrentInvent();
  if (!waitGate.ok) {
    flashToast(mpFriendlyError(waitGate.error));
    return;
  }
  if (!opts.skipConfirm) {
    openWaitConfirm(() => waitTurn({ skipConfirm: true }));
    return;
  }
  // Multiplayer: collapsed() is place-level only (not one invent's calendar).
  if (collapsed()) {
    if (mpBridge() || state.mp) {
      const sess = mpBridge()?.getSession?.();
      const mpOutcome =
        sess && hotseatBridge.isHotseat()
          ? buildHotseatMpOutcome(sess, { kind: "collapse" })
          : state.mpOutcome || {
              multiparty: true,
              mode: roomBridge.isRoom() ? "room" : "hotseat",
              kind: "collapse",
              placeStatus: "collapsed",
            };
      if (hotseatBridge.isHotseat()) leaveHotseat();
      finishOutcome("collapse", { multiparty: true, mpOutcome });
      return;
    }
    finishOutcome("collapse");
    return;
  }
  if (state.turnPhase === "scrutiny" || state.turnPhase === "between_stages") {
    flashToast(
      state.deployUnlocked
        ? "Wait is blocked while the deploy bay is open — finish stages or hold the line."
        : "Finish or abandon the challenge before Waiting."
    );
    return;
  }

  const mpYears = opts.years != null ? Math.max(1, Math.min(2, Math.floor(Number(opts.years) || 2))) : (state.mission?.yearsPerTurn || GAME.yearsPerTurn || 2);

  // Online room: personal invent year jump (does NOT end turn or refill Moves)
  if (roomBridge.isRoom()) {
    if (!roomBridge.isMyTurn()) {
      flashToast("Not your turn.");
      return;
    }
    try {
      roomBridge.send({ type: "wait", payload: { years: mpYears } });
      appendCaptainLog({
        kind: "action",
        title: `Jumped +${mpYears} yr${mpYears === 1 ? "" : "s"}`,
        detail: `Invent advanced +${mpYears} year${mpYears === 1 ? "" : "s"}. Turn stays active.`,
      });
      state.challengeSpectator = false;
      state.challengePosePending = false;
      challengeCombatBusy = false;
      document.body.classList.remove(
        "challenge-spectator",
        "challenge-pose-pending",
        "challenge-combat-busy",
        "mp-contrib-evaluating"
      );
      setMpContributionLock(false);
      showScreen("workshop");
      flashToast(
        `Your invent +${mpYears} yr${mpYears === 1 ? "" : "s"} · your turn stays active (click End turn → when ready to pass).`
      );
      renderWorkshop();
      renderMpChrome();
      applyEndTurnChrome();
      updateEndTurnButton();
    } catch (e) {
      flashToast(mpFriendlyError(e.message) || "Cannot jump year now.");
    }
    return;
  }

  // Hotseat: personal invent year jump via session (does NOT end turn or pass device)
  if (hotseatBridge.isHotseat()) {
    mpSyncFromSolo();
    const m = state.mission;
    const techsNow = selectedTechs();
    const stretch = missionLocalTiming(
      state.inventionHow.trim() || state.inventionImpact.trim(),
      techsNow,
      state.year
    );
    const waiterId = hotseatBridge.getActiveId();
    const yearBefore = state.year;
    const r = hotseatBridge.waitShared({
      mission: m,
      techs: techsNow,
      stretchLevel: stretch.level,
      years: mpYears,
    });
    if (!r.ok) {
      flashToast(mpFriendlyError(r.error) || "Cannot jump year now.");
      return;
    }
    hotseatBridge.setSession(r.session);
    if (r.session.place?.status === "collapsed") {
      const mpOutcome = buildHotseatMpOutcome(r.session, { kind: "collapse" });
      leaveHotseat();
      finishOutcome("collapse", { multiparty: true, mpOutcome });
      return;
    }
    const yearEv = (r.events || []).find((e) => e?.type === "year_tick");
    if (yearEv?.bulletin) {
      noteYearAdvance(yearEv.bulletin);
    }
    const waiterYear =
      r.session.invents?.[waiterId]?.year ??
      (r.events || []).find((e) => e.type === "wait")?.year ??
      yearBefore + mpYears;
    appendCaptainLog({
      kind: "action",
      title: `Jumped +${mpYears} yr${mpYears === 1 ? "" : "s"}`,
      detail: `Invent year ${waiterYear}. Turn stays active.`,
    });
    flashToast(`Your invent → ${waiterYear} (other players keep their year; click End turn → to pass)`);
    showScreen("workshop");
    mpHydrateAndRender({ skipTurnNotice: true });
    try {
      ensurePathwayWorkshop().refreshAfterYearChange();
    } catch {
      /* ignore */
    }
    return;
  }

  const m = state.mission;
  const prevYear = state.year;
  const prevPressure = clonePressure(state.pressure);

  const techsNow = selectedTechs();
  const stretch = missionLocalTiming(
    state.inventionHow.trim() || state.inventionImpact.trim(),
    techsNow,
    state.year
  );
  const r = dispatchSim("wait", {
    mission: m,
    techs: techsNow,
    stretchLevel: stretch.level,
  });
  if (!r.ok) {
    flashToast(r.error || "Cannot Wait now.");
    return;
  }

  // Soft horizon: categories whose "near" use cases often get more common
  const horizonShift = TECHS.filter((t) => t.readyYear > prevYear && t.readyYear <= state.year);
  const news = newsForYear(state.year);
  const horizon =
    horizonShift.length > 0
      ? `Near-scale use cases get more common for: ${horizonShift.map((t) => t.name).join(", ")} (still always pickable)`
      : "World conditions moved; categories stay pickable — re-check claim timing";
  const crisisLine = Object.keys(state.pressure)
    .map((k) => `${k} ${prevPressure[k]}→${state.pressure[k]}`)
    .join(" · ");

  state.waitReport = `<strong>→ ${state.year}</strong> (Jumped from ${prevYear}; jumps ${state.waits})<br/>
    <span class="ok">Capability horizon:</span> ${escapeHtml(horizon)}<br/>
    <span class="bad">Crisis rose:</span> ${escapeHtml(crisisLine)}<br/>
    <span class="muted">${escapeHtml(news)}</span>`;
  state.lastNews = `→ ${state.year}. ${horizon}. Crisis tightened. ${news}`.trim();
  state.aiTiming = null;

  // Keep workshop pressureBase in sync with years jumped, then re-apply pathway deltas
  const years = m.yearsPerTurn || GAME.yearsPerTurn || 2;
  try {
    const rise = m.pressureRise || {};
    ensurePathwayWorkshop().afterYearPressureRise?.(rise, years);
  } catch (e) {
    console.warn("[workshop wait pressure]", e);
  }

  appendCaptainLog({
    kind: "action",
    title: `Look Ahead +${years} years`,
    detail: [
      `${prevYear} → ${state.year}. Moves refilled. Crises rose once for each year — ${years} years, so the yearly rise landed ${years} times.`,
      crisisMeterLogLine(prevPressure, state.pressure),
    ]
      .filter(Boolean)
      .join("\n"),
  });

  if (collapsed()) {
    renderWorkshop();
    finishOutcome("collapse");
    return;
  }

  flashToast(`Clock → ${state.year} · crisis rose · Moves refilled`);
  renderWorkshop();
  updateVision({ immediate: true });
  state.coInventor?.pushAssistant?.(
    {
      message:
        state.lastNews +
        "\n\nYou waited for later world conditions. Crisis meters went up. Refine claims or face the challenge when ready.",
      proposals: emptyProps(),
      teaching: horizonShift.slice(0, 2).map((t) => ({
        techId: t.id,
        blurb: t.maturity?.near || t.summary,
      })),
    },
    { local: true }
  );
  await refreshCalendarAssessments(prevYear);
}

function challengeAnglePool() {
  return CHALLENGE_ANGLES;
}

/** Challenger not on the board yet — hide the answer form until combat paint runs. */
function showChallengePending() {
  const moves = $("#scrutiny-moves");
  if (moves) {
    moves.hidden = true;
    moves.setAttribute("hidden", "");
  }
  const submit = $("#btn-challenge-submit");
  if (submit) {
    submit.hidden = true;
    submit.setAttribute("hidden", "");
  }
  const status = $("#scrutiny-status");
  if (status) {
    status.hidden = false;
    status.removeAttribute("hidden");
    status.textContent = "Waiting for the challenger.";
  }
  state.scrutinyMoveMode = null;
}

function setChallengerVisual(angle) {
  const wrap = $("#challenger-visual");
  const img = $("#challenger-portrait");
  const nameEl = $("#challenger-name");
  if (!wrap || !img) return;
  // During carousel reveal the banner must stay fully hidden — only finishChallengerDraw shows it
  // (display:grid on .challenger-banner beats the UA [hidden] rule without our CSS/helpers)
  if (state.challengeRevealPending) {
    wrap.hidden = true;
    wrap.setAttribute("hidden", "");
    wrap.classList.remove("is-revealing");
    return;
  }
  let a = angle;
  // Always resolve full angle catalog entry so portrait path is correct
  if (a?.id) {
    a = CHALLENGE_ANGLES.find((x) => x.id === a.id) || a;
  } else if (!a) {
    a = CHALLENGE_ANGLES.find((x) => x.id === state.challengeAngle);
  }
  if (!a) {
    wrap.hidden = true;
    wrap.setAttribute("hidden", "");
    return;
  }
  wrap.hidden = false;
  wrap.removeAttribute("hidden");
  wrap.dataset.challenger = a.id;
  const src = a.visual || `assets/challengers/${a.id}.jpg`;
  img.src = src;
  img.alt = `${a.label || a.id}, challenger`;
  img.hidden = false;
  img.removeAttribute("hidden");
  // Retry if load fails (path edge cases)
  img.onerror = () => {
    if (!img.dataset.fallback) {
      img.dataset.fallback = "1";
      img.src = `assets/challengers/${a.id}.jpg`;
    }
  };
  if (nameEl) nameEl.textContent = a.label || a.id;
}

/** Hide main challenger banner + speech (used while carousel is running). */
function hideChallengerBannerForReveal() {
  document.body.classList.add("challenge-reveal-pending");
  const wrap = $("#challenger-visual");
  if (wrap) {
    wrap.hidden = true;
    wrap.setAttribute("hidden", "");
    wrap.classList.remove("is-revealing");
    // Clear identity so nothing briefly flashes the pick under the carousel
    delete wrap.dataset.challenger;
  }
  const resolveEl = $("#challenger-resolve");
  if (resolveEl) {
    resolveEl.hidden = true;
    resolveEl.innerHTML = "";
  }
  const title = $("#challenge-angle-title");
  const sub = $("#challenge-angle-sub");
  const label = $("#challenge-angle-label");
  const nameEl = $("#challenger-name");
  if (label) label.textContent = "";
  if (title) title.textContent = "";
  if (sub) sub.textContent = "";
  if (nameEl) nameEl.textContent = "";
  const speech = $("#challenge-speech");
  if (speech) {
    speech.hidden = true;
    speech.setAttribute("hidden", "");
    speech.innerHTML = `<p class="muted">Summoning a challenger…</p>`;
  }
  const qEl = $("#challenge-question");
  if (qEl) {
    qEl.hidden = true;
    qEl.setAttribute("hidden", "");
    qEl.textContent = "";
  }
  const moves = $("#scrutiny-moves");
  if (moves) moves.hidden = true;
  hideAllModePanels();
}

/**
 * Build one full challenger panel (portrait + name + blurb + resolve hearts).
 * @param {object} a — CHALLENGE_ANGLES entry
 * @param {number} [hp=2]
 */
function challengerSlideHtml(a, hp = 2) {
  const showResolve = Number(hp) > 0;
  const hearts = showResolve
    ? "♥".repeat(Math.max(0, hp)) + "♡".repeat(Math.max(0, 2 - hp))
    : "";
  const src = a.visual || `assets/challengers/${a.id}.jpg`;
  const resolveBlock = showResolve
    ? `<p class="challenger-slide-resolve">
            <span class="challenger-resolve-label">Their resolve</span>
            <span class="challenger-resolve-hearts" aria-hidden="true">${hearts}</span>
          </p>`
    : "";
  return `
    <div class="challenger-slide" data-id="${escapeHtml(a.id)}">
      <div class="challenger-slide-panel" data-challenger="${escapeHtml(a.id)}">
        <div class="challenger-portrait-wrap">
          <img src="${escapeHtml(src)}" alt="" width="160" height="160" />
        </div>
        <div class="challenger-slide-copy challenger-copy">
          <div class="label">Challenger</div>
          <h2>${escapeHtml(a.label)}</h2>
          <p class="challenge-angle-sub">${escapeHtml(a.subtitle || "")} — ${escapeHtml(
            a.blurb || ""
          )}</p>
          ${resolveBlock}
        </div>
      </div>
    </div>`;
}

/**
 * Horizontal carousel: one full challenger panel at a time, sliding R→L.
 *
 * Modes:
 * - `pick` (default): `finalAngle` required; keep sliding until `until` settles, then land
 *   on that critic. Challenge screen calls finishChallengerDraw unless `finishBanner: false`.
 * - `roster`: no single winner; keep sliding until `until` settles + min spin, then hide reel.
 *
 * @param {object|null} finalAngle — CHALLENGE_ANGLES entry (required for pick)
 * @param {{
 *   until?: Promise<any>,
 *   skip?: boolean,
 *   maxHp?: number,
 *   mode?: "pick"|"roster",
 *   roster?: object[],
 *   draw?: HTMLElement|null,
 *   track?: HTMLElement|null,
 *   status?: HTMLElement|null,
 *   spinStatus?: string,
 *   landStatus?: string,
 *   finishBanner?: boolean,
 *   lockReveal?: boolean,
 * }} [opts]
 * @returns {Promise<any>} resolves with the `until` result (or undefined)
 */
function playChallengerDrawAnimation(finalAngle, opts = {}) {
  const mode = opts.mode === "roster" ? "roster" : "pick";
  const finishBanner = opts.finishBanner !== false && mode === "pick";
  const lockReveal =
    opts.lockReveal != null ? Boolean(opts.lockReveal) : finishBanner;
  const draw =
    opts.draw ||
    (opts.mount === "pathway" || mode === "roster"
      ? $("#workshop-challenger-draw")
      : $("#challenger-draw"));
  const track =
    opts.track ||
    (opts.mount === "pathway" || mode === "roster"
      ? $("#workshop-challenger-draw-reel")
      : $("#challenger-draw-reel"));
  const status =
    opts.status ||
    (opts.mount === "pathway" || mode === "roster"
      ? $("#workshop-challenger-draw-status")
      : $("#challenger-draw-status"));

  if (!draw || !track || (mode === "pick" && !finalAngle)) {
    if (lockReveal) {
      state.challengeRevealPending = false;
      document.body.classList.remove("challenge-reveal-pending");
    }
    return Promise.resolve(
      opts.until && typeof opts.until.then === "function"
        ? opts.until
        : undefined
    );
  }

  const preferReduced =
    opts.skip ||
    (typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches);
  const maxHp = opts.maxHp != null ? opts.maxHp : 2;
  const untilPromise =
    opts.until && typeof opts.until.then === "function"
      ? opts.until
      : Promise.resolve(undefined);

  if (lockReveal) {
    // Block room full-hydrate while the carousel runs (desync fix)
    state.challengeRevealPending = true;
    document.body.classList.add("challenge-reveal-pending");
    hideChallengerBannerForReveal();
  }

  // Roster may be a subset (remaining challengers). Append clone of first for wrap.
  const roster =
    Array.isArray(opts.roster) && opts.roster.length
      ? opts.roster.slice()
      : CHALLENGE_ANGLES.slice();
  const n = roster.length;
  const winIdx =
    mode === "pick"
      ? Math.max(
          0,
          roster.findIndex((a) => a.id === finalAngle.id)
        )
      : 0;

  track.innerHTML =
    roster.map((a) => challengerSlideHtml(a, maxHp)).join("") +
    (n > 0 ? challengerSlideHtml(roster[0], maxHp) : "");
  draw.hidden = false;
  draw.removeAttribute("hidden");
  if (status) {
    status.classList.remove("is-landed");
    status.textContent =
      opts.spinStatus ||
      (mode === "roster"
        ? "Summoning the hard questions…"
        : "Summoning a challenger…");
  }

  const SLIDE_MS = 500;
  const MIN_SPIN_MS = n <= 1 ? 600 : 1400;
  const startedAt = Date.now();

  /** Logical index into roster (0..n-1); track may briefly sit on clone at n */
  let idx = 0;
  let poseReady = false;
  let poseResult;
  let poseFailed = false;
  let stopped = false;

  const isCurrent = () => opts.isCurrent?.() !== false;
  const setTrack = (i, { snap = false } = {}) => {
    if (!isCurrent()) return;
    if (snap) track.classList.add("is-snap");
    else track.classList.remove("is-snap");
    track.style.transform = `translateX(-${i * 100}%)`;
    if (snap) {
      void track.offsetWidth;
      track.classList.remove("is-snap");
    }
    const a = roster[i % Math.max(n, 1)];
    if (status && a && !stopped) {
      if (preferReduced && mode === "pick") {
        status.textContent = `${finalAngle.label} steps forward`;
      } else if (preferReduced && mode === "roster") {
        status.textContent =
          opts.landStatus || "The hard questions arrive";
      } else {
        status.textContent = `…${a.label}?`;
      }
    }
  };

  setTrack(0, { snap: true });

  untilPromise
    .then((r) => {
      poseReady = true;
      poseResult = r;
    })
    .catch((err) => {
      poseReady = true;
      poseFailed = true;
      poseResult = err;
    });

  const markWinnerSlide = () => {
    if (mode !== "pick" || !finalAngle) return;
    track.querySelectorAll(".challenger-slide").forEach((el, i) => {
      const isWin = el.dataset.id === finalAngle.id && i === winIdx;
      el.classList.toggle("is-winner", isWin);
    });
  };

  const hideReel = () => {
    draw.hidden = true;
    draw.setAttribute("hidden", "");
    track.innerHTML = "";
    track.style.transform = "";
    track.classList.remove("is-snap");
  };

  const finish = () => {
    if (!isCurrent()) return Promise.resolve(undefined);
    stopped = true;
    if (mode === "pick") {
      idx = winIdx;
      setTrack(winIdx, { snap: true });
      markWinnerSlide();
      if (status) {
        status.classList.add("is-landed");
        status.textContent =
          opts.landStatus || `${finalAngle.label} steps forward`;
      }
      return new Promise((resolve) => {
        setTimeout(() => {
          if (!isCurrent()) { resolve(undefined); return; }
          if (finishBanner) finishChallengerDraw(finalAngle);
          else hideReel();
          if (poseFailed) resolve(undefined);
          else resolve(poseResult);
        }, preferReduced ? 120 : 520);
      });
    }
    if (status) {
      status.classList.add("is-landed");
      status.textContent =
        opts.landStatus || "The hard questions arrive";
    }
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!isCurrent()) { resolve(undefined); return; }
        hideReel();
        if (poseFailed) resolve(undefined);
        else resolve(poseResult);
      }, preferReduced ? 120 : 420);
    });
  };

  if (preferReduced || n <= 1) {
    if (mode === "pick") {
      setTrack(winIdx, { snap: true });
      markWinnerSlide();
    }
    return untilPromise.then(() => finish()).catch(() => finish());
  }

  /** One step left (R→L). Seamless wrap via clone at index n. */
  const slideOnce = () =>
    new Promise((resolve) => {
      if (idx === n - 1) {
        setTrack(n);
        setTimeout(() => {
          idx = 0;
          setTrack(0, { snap: true });
          setTimeout(resolve, 20);
        }, SLIDE_MS + 20);
        return;
      }
      idx += 1;
      setTrack(idx);
      setTimeout(resolve, SLIDE_MS + 30);
    });

  const canStop = () => {
    if (!poseReady) return false;
    if (Date.now() - startedAt < MIN_SPIN_MS) return false;
    if (mode === "roster") return true;
    return roster[idx]?.id === finalAngle.id;
  };

  return (async () => {
    const hardStop = Date.now() + 45000;
    while (isCurrent() && !canStop() && Date.now() < hardStop) {
      await slideOnce();
    }
    if (!isCurrent()) return undefined;
    if (mode === "pick") {
      if (roster[idx]?.id !== finalAngle.id) {
        for (let k = 0; isCurrent() && k < n && roster[idx]?.id !== finalAngle.id; k++) {
          await slideOnce();
        }
        if (roster[idx]?.id !== finalAngle.id) {
          idx = winIdx;
          setTrack(winIdx, { snap: true });
        }
      }
    }
    return finish();
  })();
}

/**
 * Workshop summon reel on the workshop mount.
 * - roster mode: spin all four until until settles (legacy batch)
 * - pick mode: land on finalAngle; visual roster defaults to all four CHALLENGE_ANGLES
 *
 * @param {{
 *   until?: Promise<any>,
 *   skip?: boolean,
 *   mode?: "pick"|"roster",
 *   finalAngle?: object|null,
 *   roster?: object[],
 * }} [opts]
 */
function playChallengerReel(opts = {}) {
  const mode = opts.mode === "pick" ? "pick" : "roster";
  const finalAngle = opts.finalAngle || null;
  return playChallengerDrawAnimation(finalAngle, {
    ...opts,
    mode,
    mount: "pathway",
    draw: $("#workshop-challenger-draw"),
    track: $("#workshop-challenger-draw-reel"),
    status: $("#workshop-challenger-draw-status"),
    finishBanner: false,
    lockReveal: false,
    maxHp: 0,
    spinStatus:
      opts.spinStatus ||
      (mode === "pick"
        ? "Summoning a challenger…"
        : "Summoning the hard questions…"),
    landStatus:
      opts.landStatus ||
      (mode === "pick" && finalAngle
        ? `${finalAngle.label} steps forward`
        : "The hard questions arrive"),
  });
}

/**
 * Hide carousel and show the landed challenger on the main banner.
 * @param {object} finalAngle
 */
function finishChallengerDraw(finalAngle) {
  const draw = $("#challenger-draw");
  if (draw) {
    draw.hidden = true;
    draw.setAttribute("hidden", "");
  }
  // Clear reveal lock *before* painting the real banner (setChallengerVisual respects it)
  state.challengeRevealPending = false;
  document.body.classList.remove("challenge-reveal-pending");
  const a =
    CHALLENGE_ANGLES.find((x) => x.id === finalAngle?.id) || finalAngle;
  if (!a) return;
  setChallengerVisual(a);
  const title = $("#challenge-angle-title");
  const sub = $("#challenge-angle-sub");
  const label = $("#challenge-angle-label");
  if (label) label.textContent = "Your idea is under attack";
  if (title) title.textContent = a.label;
  if (sub) sub.textContent = `${a.subtitle || ""} — ${a.blurb || ""}`;
  const banner = $("#challenger-visual");
  if (banner) {
    banner.hidden = false;
    banner.removeAttribute("hidden");
    banner.classList.remove("is-revealing");
    void banner.offsetWidth;
    banner.classList.add("is-revealing");
  }
  // Speech / question stay empty until poseScrutinyEncounters / poseChallenge fill them
  const speech = $("#challenge-speech");
  if (speech) {
    speech.hidden = false;
    speech.removeAttribute("hidden");
  }
  const qEl = $("#challenge-question");
  if (qEl) {
    qEl.hidden = false;
    qEl.removeAttribute("hidden");
  }
}

/**
 * Judge/eval modes: lean context (no full emTech catalog, no unused invent prose).
 * Conversational invent still sends the fat catalog via techsForCoInventMode.
 */
const LEAN_EVAL_MODES = new Set([
  "score-pathway",
  "assess-feasibility",
  "idea-sparks",
  "workbench-lens",
  "assess-plain",
  "pose-challenge",
  "judge-scrutiny-move",
  "judge-challenge",
  "judge-contribution",
  "coach-challenge",
  "draft-challenge",
  "fill-quest-summary",
  "fact-check-argument",
]);

function slimTechForEval(t) {
  if (!t) return null;
  const full = techForAi(t, state.year);
  return {
    id: full.id,
    name: full.name,
    domain: full.domain,
    summary: full.summary,
    readyYear: full.readyYear || full.softHorizon || null,
    // Problem-facing seeds so offline Ask for ideas can say what the family does here
    inventionHint: t.inventionHint || full.inventionHint || undefined,
    useCasesNow: Array.isArray(t.useCasesNow) ? t.useCasesNow.slice(0, 3) : undefined,
  };
}

function techsForCoInventMode(mode) {
  if (LEAN_EVAL_MODES.has(mode)) {
    const selected = selectedTechs();
    const list = selected.length ? selected : [];
    return list.map(slimTechForEval).filter(Boolean);
  }
  return TECHS.map((t) => techForAi(t, state.year));
}

function rulesForAiContext() {
  const list = summarizeRulesForAi(liveRules());
  return list.length ? list : undefined;
}

function sourceConstraintFields(mode = "chat", extra = {}) {
  const companion = state.mission?.companion || null;
  const text = sourceConstraintText(companion);
  const bank = activePinnedBank();
  const inquiry = buildSourceInquiry(companion, {
    mode,
    bank: bank || undefined,
    year: state.year,
    angle: extra.challengeAngle || extra.angle,
    concern:
      extra.concern ||
      (extra.challengeQuestion
        ? {
            question: extra.challengeQuestion,
            connection: extra.challengeSpeech || "",
          }
        : null),
    concerns: extra.concerns,
  });
  const out = {};
  if (text) out.sourceConstraint = text;
  if (inquiry) out.sourceInquiry = inquiry;
  if (state.runWorld?.packageRef) {
    out.packageRef = state.runWorld.packageRef;
    if (state.cloudRunId && state.runWorld.trust !== "local-import") out.runId = state.cloudRunId;
  }
  if (bank?.id) {
    out.predictionsBankId = bank.id;
    if (!state.runWorld?.packageRef) out.predictionsBank = bank;
  }
  const considerationIds = activeConsiderationIds();
  if (considerationIds.length > 0) {
    out.considerationIds = considerationIds;
    const scenarios = considerationScenarios(state.considerations);
    if (scenarios.length) out.considerationScenarios = scenarios;
  }
  return out;
}

function leanCoInventContext(mode, extra = {}) {
  const scene = String(state.mission?.scene || "").slice(0, 600);
  const rules = extra.rules !== undefined ? extra.rules : rulesForAiContext();
  const fields = sourceConstraintFields(mode, extra);
  return buildLeanCoInventContext(
    mode,
    rules ? { ...extra, rules } : extra,
    {
      year: state.year,
      place: state.mission?.place,
      globalId: state.global?.id || state.mission?.globalId || null,
      grounding: state.mission?.grounding || null,
      briefMd: state.mission?.briefMd || "",
      ...fields,
      missionTitle: state.mission?.title || "",
      missionScene: scene,
      inventionHow: state.inventionHow,
      inventionImpact: state.inventionImpact,
      selectedTechIds: [...state.selectedTechIds],
      techsForIds: (ids) =>
        ids.map((id) => techById(id)).filter(Boolean).map(slimTechForEval),
      selectedTechs: () => selectedTechs().map(slimTechForEval).filter(Boolean),
      challenge: state.mission
        ? { title: state.mission.title, problem: scene }
        : null,
      stakeholder: state.mission?.stakeholder || "",
      crisisMeters: crisisMetersForAi(),
      ...(state.mission?.focus === "personal"
        ? { focus: "personal", character: state.mission.character || null }
        : {}),
    }
  );
}

/**
 * Crisis meters as the AI should see them for ideation: label, level, goal, plain description.
 * Uses the live pressure so ideas aim at what is hot now.
 */
function crisisMetersForAi() {
  const m = state.mission;
  if (!m?.pressure) return [];
  const live = state.pressure || {};
  const roles = Array.isArray(m.crisisRoles) ? m.crisisRoles : [];
  return Object.keys(m.pressure).map((label, i) => ({
    label,
    role: roles[i] || null,
    level: Number(live[label] ?? m.pressure[label]) || 0,
    goal: Number(m.winMax?.[label] ?? 1),
    description: String(m.pressureDesc?.[label] || "").slice(0, 240),
  }));
}

function recordAiTrace(info) {
  if (!state.developer) return;
  pushAiTrace(info);
}

const TIMED_WORKSHOP_MODES = new Set([
  "score-pathway", "assess-feasibility", "assess-pathway-feasibility", "assess-plain",
]);

// A stalled auth preflight may not observe the fetch signal. Bound the caller
// as well as aborting the transport, and never apply a response after timeout.
async function withWorkshopDeadline(work, parentSignal, timeoutMs = 45000) {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort(parentSignal.reason);
  if (parentSignal?.aborted) cancel();
  signal.throwIfAborted();
  parentSignal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(
    new DOMException("Assessment timed out — retry", "TimeoutError")
  ), timeoutMs);
  try {
    const stopped = new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    return await Promise.race([stopped, work(signal)]);
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", cancel);
  }
}

function apiCoInvent(mode, userContent, extra = {}) {
  return trackPuzzleAi(() => TIMED_WORKSHOP_MODES.has(mode) && isSoloWorkshopAssessment()
    ? withWorkshopDeadline((signal) => apiCoInventRequest(mode, userContent, { ...extra, signal }), extra.signal)
    : apiCoInventRequest(mode, userContent, extra));
}

async function apiCoInventRequest(mode, userContent, extra = {}) {
  const { signal, ...rest } = extra;
  const context = LEAN_EVAL_MODES.has(mode)
    ? leanCoInventContext(mode, rest)
    : {
        challenge: state.mission
          ? {
              id: state.mission.id,
              title: state.mission.title,
              problem: state.mission.scene,
              recommended: state.mission.suggested,
            }
          : null,
        selectedTechIds: [...state.selectedTechIds],
        inventionName: state.inventionName,
        inventionHow: state.inventionHow,
        inventionImpact: state.inventionImpact,
        storyFace: state.storyFace,
        year: state.year,
        place: state.mission?.place,
        globalId: state.global?.id || state.mission?.globalId || null,
        pressure: state.pressure,
        availableTechs: techsForCoInventMode(mode),
        grounding: state.mission?.grounding || null,
        ...(state.mission?.focus === "personal"
          ? { focus: "personal", character: state.mission.character || null }
          : {}),
        ...sourceConstraintFields(mode, rest),
        isLearningModule: Boolean(coInventorLearningQuest()),
        aiTutorContext: coInventorAiTutorContext(),
        questId: state.mission?.id || null,
        source: state.mission?.source || null,
        tutorMode: isLearningTutorSessionActive(),
        ...rest,
      };
    if (rest.rules === undefined) {
      const rules = rulesForAiContext();
      if (rules) context.rules = rules;
    }
  const sent = {
    mode,
    aiEngine: currentAiEngine(),
    clientSessionId: getClientSessionId(),
    messages: [{ role: "user", content: userContent }],
    context,
  };
  if (GAME.decisionsApiOnly && !DECISIONS_API_ALLOWED_MODES.has(mode)) {
    const message = `Mode "${mode}" is disabled in Jev (free) mode.`;
    recordAiTrace({
      mode,
      sent,
      received: null,
      ok: false,
      error: "decisions_api_mode_disabled",
      ms: 0,
    });
    const err = new Error(message);
    err.code = "decisions_api_mode_disabled";
    throw err;
  }
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () => {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    return now - t0;
  };
  try {
    const res = await apiFetch("/api/co-invent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sent),
      signal,
    });
    const data = await res.json();
    if (!res.ok && (res.status === 402 || data?.error === "subscription_required" || data?.error === "quota_spent")) {
      notifyQuotaDepleted(data, res.status);
    }
    recordAiTrace({
      mode,
      sent,
      received: data,
      ok: res.ok,
      error: res.ok ? null : String(data?.error || `HTTP ${res.status}`),
      ms: elapsed(),
    });
    return data;
  } catch (e) {
    const cancelled = Boolean(
      e && (e.name === "AbortError" || e.code === 20 || signal?.aborted)
    );
    recordAiTrace({
      mode,
      sent,
      received: null,
      cancelled,
      error: cancelled ? null : String(e?.message || e),
      ok: false,
      ms: elapsed(),
    });
    throw e;
  }
}

/**
 * Debounced AI timing assess — feeds state.aiTiming into feasibility light.
 * While queued or in flight, #feasibility-light keeps the last settled color
 * and shows a spinner (.is-pending). Challenge is blocked until this settles.
 */
function isAiTimingAssessPending() {
  return Boolean(_aiTimingPending || _aiTimingInFlight);
}

function feasibilityAssessBusyReason() {
  return "Re-evaluating feasibility… wait for the traffic light.";
}

function eligibleForAiTimingAssess() {
  if (!selectedTechs().length) return false;
  if (state.inventionHow.trim().length < 40) return false;
  return true;
}

/**
 * Clear pending spinner if nothing is queued or in flight for this generation.
 * @param {number} gen
 */
function settleAiTimingAssessIfCurrent(gen) {
  if (gen !== _aiTimingGen) return;
  if (_aiTimingTimer || _aiTimingInFlight) return;
  if (!_aiTimingPending) return;
  _aiTimingPending = false;
  renderFeasibility();
  renderTiming();
  updateChallengeButton();
}

function scheduleAiTimingAssess() {
  clearTimeout(_aiTimingTimer);
  _aiTimingTimer = null;
  if (!eligibleForAiTimingAssess()) {
    if (!_aiTimingInFlight) {
      const was = _aiTimingPending;
      _aiTimingPending = false;
      if (was) renderFeasibility();
    }
    return;
  }
  const key = timingCacheKey();
  if (state.aiTiming?.forKey === key) {
    if (!_aiTimingInFlight) {
      const was = _aiTimingPending;
      _aiTimingPending = false;
      if (was) renderFeasibility();
    }
    return;
  }
  // Mark pending before any caller re-paints so the light freezes on last color
  _aiTimingPending = true;
  const gen = ++_aiTimingGen;
  const keyAtSchedule = storyEditKey();
  _aiTimingTimer = setTimeout(() => {
    _aiTimingTimer = null;
    if (gen !== _aiTimingGen) return;
    if (keyAtSchedule !== storyEditKey()) {
      const edit = storyEdits.get(keyAtSchedule);
      if (edit) edit.how = true;
      _aiTimingPending = false;
      return;
    }
    if (storyFieldFocused()) {
      storyEditRecord(keyAtSchedule).how = true;
      _aiTimingPending = false;
      renderFeasibility();
      renderTiming();
      updateChallengeButton();
      return;
    }
    runAiTimingAssess(gen).catch(() => {});
  }, 1600);
}

async function runAiTimingAssess(gen = _aiTimingGen) {
  if (!eligibleForAiTimingAssess()) {
    settleAiTimingAssessIfCurrent(gen);
    return;
  }
  const key = timingCacheKey();
  const editKey = storyEditKey();
  if (state.aiTiming?.forKey === key) {
    settleAiTimingAssessIfCurrent(gen);
    return;
  }
  _aiTimingInFlight = true;
  _aiTimingActiveGen = gen;
  _aiTimingPending = true;
  try {
    const data = await apiCoInvent("assess-feasibility", "[Assess claim timing]", {
      priorTiming: lastSettledTiming
        ? {
            level: lastSettledTiming.level,
            year: lastSettledTiming.year,
            fingerprint: lastSettledTiming.fingerprint,
          }
        : null,
    });
    if (gen !== _aiTimingGen) return;
    if (editKey !== storyEditKey() || key !== timingCacheKey()) {
      const edit = storyEdits.get(editKey);
      if (edit) edit.how = true;
      return;
    }
    const rawLevel = data?.timing?.level || data?.timingLevel;
    const reason = data?.timing?.reason || data?.timingNote || data?.message;
    const blocked =
      GAME.decisionsApiOnly && (!data || data.error || data.source === "error");
    if (!blocked && rawLevel && ["red", "yellow", "green"].includes(rawLevel)) {
      const level = applyTimingYearMonotonicity(rawLevel);
      state.aiTiming = {
        level,
        reason: String(reason || "").slice(0, 400),
        forKey: key,
        error: null,
      };
      const timingRow = formatTimingLog(level, state.aiTiming.reason);
      appendCaptainLog({
        kind: "assessment",
        title: timingRow.title,
        detail: timingRow.detail,
        tone: timingRow.tone,
      });
      recordSettledTimingLevel(level);
    } else if (GAME.decisionsApiOnly) {
      state.aiTiming = {
        level: null,
        error: String(data?.message || data?.error || "Assessment unavailable — retry").slice(0, 400),
        forKey: key,
      };
    }
  } catch (e) {
    if (gen === _aiTimingGen && GAME.decisionsApiOnly) {
      state.aiTiming = {
        level: null,
        error: String(e?.message || "Assessment unavailable — retry").slice(0, 400),
        forKey: key,
      };
    }
  } finally {
    if (_aiTimingActiveGen === gen) {
      _aiTimingInFlight = false;
      _aiTimingActiveGen = null;
    }
    if (gen === _aiTimingGen && !_aiTimingTimer) {
      _aiTimingPending = false;
      renderFeasibility();
      renderTiming();
      updateChallengeButton();
    }
  }
}

async function enterChallenge() {
  if (blockIfMpTurnGate("facing the challenge")) return;
  if (isInventActionBusy()) {
    flashToast(inventActionBusyReason());
    return;
  }
  if (isAiTimingAssessPending()) {
    flashToast(feasibilityAssessBusyReason());
    return;
  }
  const b = mpBridge();
  if (b) {
    if (!b.canFaceChallenge?.()) {
      flashToast(
        b.viewingOther?.()
          ? "Only the owner faces Challenge on this invent — use the seat tabs to open yours."
          : "This invent can't enter Challenge right now."
      );
      return;
    }
    // Ensure we're on own invent before spending AP / posing
    if (hotseatBridge.isHotseat() && hotseatBridge.getViewId() !== hotseatBridge.getActiveId()) {
      hotseatBridge.setViewSeat(hotseatBridge.getActiveId());
      hotseatBridge.hydrateSoloState(state, { global: state.global });
    }
    if (roomBridge.isRoom() && roomBridge.getViewId() !== roomBridge.myId()) {
      roomBridge.setViewSeat(roomBridge.myId());
      roomBridge.hydrateSoloState(state, { global: state.global });
    }
    // Commit any in-progress story before freeze (blur may not have fired)
    if (writeCommitTimer) {
      clearTimeout(writeCommitTimer);
      writeCommitTimer = null;
    }
    softPersistInventDrafts();
    await commitWriteIfNeeded();
    mpSyncFromSolo();
  }
  if (isAiTimingAssessPending()) {
    // Soft persist / hydrate may have re-queued timing assess
    flashToast(feasibilityAssessBusyReason());
    return;
  }
  if (!inventReadyForChallenge()) {
    flashToast("Finish the invention first (name, stack, both story faces; fix red feasibility).");
    return;
  }
  // Online room: enter challenge on server (summoning/entering is free — 0 Moves)
  if (roomBridge.isRoom()) {
    try {
      roomBridge.send({ type: "enter_challenge" });
    } catch (e) {
      flashToast(e.message || "Could not enter challenge");
      return;
    }
    // Local freeze immediately — Face the challenge locks invent for everyone
    // (server invent_locked once turnPhase=scrutiny; helpers cannot edit story/stack)
    state.turnPhase = "scrutiny";
    if (state.mp) {
      state.mp.inventLocked = true;
      state.mp.forgePhase = "challenge";
      state.mp.canContributeStory = false;
      state.mp.canEditStack = false;
    }
    applyStoryFieldLocks();
    // Angle is chosen below — avoid broadcasting a null-angle view that
    // spectators latch onto before the real draw lands.
  } else if (hotseatBridge.isHotseat()) {
    // Authoritative invent lifecycle (turnPhase scrutiny + inventPhase challenge)
    const ent = hotseatBridge.applyActiveAction?.({ type: "enter_challenge" });
    if (ent && !ent.ok) {
      flashToast(mpFriendlyError(ent.error) || "Cannot enter challenge");
      return;
    }
    hotseatBridge.hydrateSoloState?.(state, { global: state.global });
    state.turnPhase = "scrutiny";
    state.challengeLocked = false;
    if (state.mp) {
      state.mp.inventLocked = true;
      state.mp.forgePhase = "challenge";
      state.mp.canContributeStory = false;
      state.mp.canEditStack = false;
    }
    applyStoryFieldLocks();
  }
  state.challengeAnswer = "";
  state.challengeFeedback = "";
  state.challengeVerdict = null;
  state.challengePassed = false;
  state.challengeVisionBeat = null;
  state.challengeSideTab = "vision";
  if (state.challengeFails >= 2) state.challengeFails = 0;
  // Solo: mark mid-challenge so submit/canFight work (rooms/hotseat already set this)
  if (!roomBridge.isRoom() && !hotseatBridge.isHotseat()) {
    state.turnPhase = "scrutiny";
  }

  if (scrutinyCombatEnabled()) {
    const feas = assessFeasibility();
    // One critic only — Defend / Fix / Sidestep vs their resolve (no gauntlet).
    const angles = pickChallengeAngles(
      challengeAnglePool(),
      encounterCountForFeasibility(feas.overall),
      null
    );
    // Sidestep is once per *mission* (not per Face Challenge). Reopening invent
    // after a failed Pilot does not restore another free sidestep.
    state.scrutiny = {
      missCount: 0,
      pivotUsed: Boolean(state.elegancePivotPenalty),
      coachFreeUsed: false,
      encounters: buildEncounters(angles, resolveForFeasibility(feas.overall)),
    };
    state.challengeAngle = angles[0]?.id || null;
    // Lock banner *before* showScreen → renderChallengeStep paints, so the pick
    // never appears under the carousel (only finishChallengerDraw reveals it).
    state.challengeRevealPending = true;
    hideChallengerBannerForReveal();
    // Sync scrutiny skeleton for followers; angle is known but UI stays on carousel until land
    if (roomBridge.isRoom()) {
      roomSyncChallengeView({
        angle: state.challengeAngle,
        speech: "",
        question: "",
        scrutiny: state.scrutiny,
      });
    }
    showScreen("challenge-step");
    appendCaptainLog({
      kind: "action",
      title: "Faced the challenge",
      detail: state.challengeAngle
        ? `Critic: ${state.challengeAngle}.`
        : "A critic is being drawn.",
    });
    await poseScrutinyEncounters();
  }
}

/**
 * Start AI pose + horizontal challenger carousel in parallel.
 * When AI is ready, carousel lands on the pre-selected critic and speech appears.
 */
async function poseScrutinyEncounters() {
  const box = $("#scrutiny-encounters");
  const status = $("#scrutiny-status");
  const moves = $("#scrutiny-moves");
  const essayBtn = $("#btn-challenge-submit");
  if (box) {
    box.hidden = true;
    box.innerHTML = "";
  }
  if (status) {
    status.hidden = false;
    status.textContent = "A challenger is being drawn…";
  }
  if (moves) moves.hidden = true;
  if (essayBtn) essayBtn.hidden = true;

  // Lock reveal before any paint — prevents banner showing under the carousel
  state.challengeRevealPending = true;
  document.body.classList.add("challenge-reveal-pending");
  hideChallengerBannerForReveal();

  $("#challenge-answer").value = "";
  $("#challenge-feedback").hidden = true;
  const bayHide = $("#deploy-bay");
  if (bayHide) bayHide.hidden = true;
  hideAllModePanels();
  setChallengePoseBusy(true);
  renderChallengeHud();
  renderScrutinyEncounters();

  try {
    const enc = state.scrutiny?.encounters?.[0];
    if (!enc) {
      setChallengePoseBusy(false);
      return;
    }
    const meta =
      CHALLENGE_ANGLES.find((a) => a.id === enc.angleId) || {
        id: enc.angleId,
        label: enc.label,
        subtitle: enc.subtitle,
        blurb: enc.blurb,
        visual: enc.visual,
      };
    state.challengeAngle = enc.angleId;
    const local = localPose(meta, {
      place: state.mission?.place || "here",
      inventionName: state.inventionName || "this invention",
    });
    const maxHp = enc.maxHp || 2;

    // AI starts immediately (behind the scenes); carousel runs until it completes
    const posePromise = (async () => {
      try {
        const data = await apiCoInvent("pose-challenge", "[Pose challenge]", {
          challengeAngle: enc.angleId,
        });
        return {
          speech: (data.challengeSpeech || data.message || "").trim() || local.speech,
          question:
            (data.challengeQuestion || "").trim() ||
            local.question ||
            "How does your invention survive this attack?",
        };
      } catch {
        return { speech: local.speech, question: local.question };
      }
    })();

    const posed = await playChallengerDrawAnimation(meta, {
      until: posePromise,
      maxHp,
    });

    const speech =
      posed?.speech || local.speech;
    const question =
      posed?.question ||
      local.question ||
      "How does your invention survive this attack?";
    enc.speech = speech;
    enc.question = question;
    state.challengeText = speech;
    state.challengeQuestion = question;
    state.challengeAngle = enc.angleId;
    scheduleCloudRunState();

    // Ensure reveal lock is clear (finishChallengerDraw should have done this)
    state.challengeRevealPending = false;
    document.body.classList.remove("challenge-reveal-pending");
    state.scrutinyMoveMode = "defend";
    setChallengePoseBusy(false);
    // Restore combat chrome (lockChallengeCombatChrome may have hidden submit/fix/sidestep)
    paintActiveEncounter();
    renderScrutinyEncounters();
    renderChallengeHud();
    refreshChallengeVision(
      {
        angle: enc.angleId,
        label: enc.label || meta.label,
        phase: "posed",
        speech,
        question,
        move: "",
        response: "",
        quality: "",
      },
      { immediate: true }
    );
    roomSyncChallengeView({
      angle: enc.angleId,
      speech,
      question,
      scrutiny: state.scrutiny,
    });
  } catch (e) {
    state.challengeRevealPending = false;
    document.body.classList.remove("challenge-reveal-pending");
    setChallengePoseBusy(false);
    flashToast(e.message || "Challenge failed to load");
  }
}

function paintActiveEncounter() {
  // Carousel is the only challenger chrome until the draw lands
  if (state.challengeRevealPending) {
    hideChallengerBannerForReveal();
    const moves = $("#scrutiny-moves");
    if (moves) moves.hidden = true;
    hideAllModePanels();
    renderChallengeHud();
    return;
  }
  const enc = activeEncounter(state.scrutiny);
  if (!enc) {
    const speechEl = $("#challenge-speech");
    if (speechEl) {
      speechEl.hidden = false;
      speechEl.removeAttribute("hidden");
      speechEl.innerHTML = deployStagesEnabled()
        ? "<p><strong>Challenge cleared.</strong> Field a <strong>Pilot</strong>, then Scale, then declare the new normal — or hold the line after Pilot.</p>"
        : "<p><strong>Challenge cleared.</strong> You may deploy when ready.</p>";
      syncReadAloud(speechEl);
    }
    const qClear = $("#challenge-question");
    if (qClear) {
      qClear.hidden = false;
      qClear.removeAttribute("hidden");
      qClear.textContent = "";
    }
    state.challengeVerdict = state.challengeVerdict || "pass";
    state.hadChallengeAttempt = true;
    if (!state.lastChallengeVerdict) state.lastChallengeVerdict = "pass";
    const moves = $("#scrutiny-moves");
    if (moves) moves.hidden = true;
    hideAllModePanels();
    // Keep portrait of the challenger they just beat
    const lastEnc = state.scrutiny?.encounters?.[0];
    if (lastEnc) {
      const meta =
        CHALLENGE_ANGLES.find((a) => a.id === lastEnc.angleId) || lastEnc;
      setChallengerVisual(meta);
      paintChallengerResolve(lastEnc);
    }
    // Spectators: watch only — do not unlock their own deploy bay or submit to server
    if (!isChallengeSpectator()) {
      if (!state.deployUnlocked) unlockDeployBay();
      else state.challengePassed = true;
      // Ensure pose/spectator locks don't leave Deploy buttons disabled
      state.challengePosePending = false;
      document.body.classList.remove("challenge-pose-pending");
      ["#btn-deploy-stage-primary", "#btn-deploy-back-invent", "#btn-challenge-end-turn"].forEach(
        (sel) => {
          const el = $(sel);
          if (el) el.disabled = false;
        }
      );
      updateDeployButtonCost();
      renderDeployBay();
    } else {
      const bay = $("#deploy-bay");
      if (bay) bay.hidden = true;
    }
    renderChallengeHud();
    if (isChallengeWatchOnly()) applyChallengeWatchOnlyLock();
    const cleared = state.scrutiny?.encounters?.[0];
    if (cleared) {
      refreshChallengeVision(
        {
          angle: cleared.angleId,
          label: cleared.label,
          phase: "cleared",
          speech: cleared.speech || "",
          question: cleared.question || "",
          move: state.challengeVisionBeat?.move || "",
          response: state.challengeVisionBeat?.response || "",
          quality: state.challengeVisionBeat?.quality || "hit",
        },
        { immediate: true }
      );
    }
    return;
  }
  // Prefer full CHALLENGE_ANGLES entry so portrait `visual` path is always present
  const meta = CHALLENGE_ANGLES.find((a) => a.id === enc.angleId) || {
    id: enc.angleId,
    label: enc.label,
    subtitle: enc.subtitle,
    blurb: enc.blurb,
    visual: enc.visual || `assets/challengers/${enc.angleId}.jpg`,
  };
  state.challengeAngle = enc.angleId;
  state.challengeText = enc.speech;
  state.challengeQuestion = enc.question;
  setChallengerVisual(meta);
  if (isChallengeSpectator() || isChallengeWatchOnly()) {
    const viewName =
      roomBridge.seatSummaries?.()?.find((s) => s.id === roomBridge.getViewId())
        ?.displayName || "Player";
    $("#challenge-angle-label").textContent = `Watching ${viewName}'s challenge`;
  } else {
    $("#challenge-angle-label").textContent = "Your idea is under attack";
  }
  $("#challenge-angle-title").textContent = meta.label;
  $("#challenge-angle-sub").textContent = `${meta.subtitle || ""} — ${meta.blurb || ""}`;
  const speechPaint = $("#challenge-speech");
  if (speechPaint) {
    speechPaint.hidden = false;
    speechPaint.removeAttribute("hidden");
    speechPaint.innerHTML = enc.speech
      ? `<p>${escapeHtml(enc.speech || "").replace(/\n/g, "<br>")}</p>`
      : aiPendingHtml("Waiting for the challenger speech…");
    syncReadAloud(speechPaint);
  }
  const qPaint = $("#challenge-question");
  if (qPaint) {
    qPaint.hidden = false;
    qPaint.removeAttribute("hidden");
    qPaint.textContent = enc.question || "";
  }
  paintChallengerResolve(enc);
  const moves = $("#scrutiny-moves");
  if (moves) moves.hidden = false;
  // Restore or default to defend mode so the player always has a next step
  // (only invent owner mid-challenge — never on Deploy / non-owner views)
  if (!isChallengePosePending() && canFightChallengeCombat()) {
    let mode = state.scrutinyMoveMode || "defend";
    if (mode === "sidestep" && state.scrutiny?.pivotUsed) mode = "defend";
    setScrutinyMoveMode(mode);
    updateSidestepAvailability();
  } else {
    lockChallengeCombatChrome();
    updateSidestepAvailability();
  }
  updateDeployButtonCost();
  renderChallengeHud();
  applyChallengeWatchOnlyLock();
}

/** Resolve hearts on the challenger banner (single critic). */
function paintChallengerResolve(enc) {
  const el = $("#challenger-resolve");
  if (!el) return;
  if (!enc) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  if (enc.cleared) {
    el.innerHTML = enc.pivoted
      ? `<span class="challenger-resolve-label">Sidestepped</span>`
      : `<span class="challenger-resolve-label">Resolve broken</span>`;
    return;
  }
  const filled = "♥".repeat(enc.hp);
  const empty = "♡".repeat(Math.max(0, enc.maxHp - enc.hp));
  el.innerHTML = `<span class="challenger-resolve-label">Their resolve</span>
    <span class="challenger-resolve-hearts" aria-label="${enc.hp} of ${enc.maxHp}">${filled}${empty}</span>`;
}

function renderScrutinyEncounters() {
  // Strip retired — keep status line only
  const box = $("#scrutiny-encounters");
  const status = $("#scrutiny-status");
  if (box) {
    box.hidden = true;
    box.innerHTML = "";
  }
  if (!status) return;
  if (!scrutinyCombatEnabled() || !state.scrutiny) {
    status.hidden = true;
    return;
  }
  // During carousel: keep status quiet so only the reel shows the challengers
  if (state.challengeRevealPending) {
    status.hidden = true;
    return;
  }
  status.hidden = false;
  if (isChallengePosePending()) {
    status.textContent = "Challenger is stepping in… actions unlock when the attack is ready.";
    return;
  }
  const misses = state.scrutiny.missCount || 0;
  const enc = activeEncounter(state.scrutiny);
  if (!enc) {
    status.textContent = "Critic cleared — deploy when ready.";
    paintChallengerResolve(state.scrutiny.encounters?.[0] || null);
    return;
  }
  status.textContent = `Your misses ${misses}/${MISS_BUDGET} · Sidestep ${
    state.scrutiny.pivotUsed || state.elegancePivotPenalty
      ? "used this mission"
      : "once this mission"
  } · Empty their resolve to deploy`;
  paintChallengerResolve(enc);
}

/**
 * Turn camelCase / PascalCase / snake_case meter ids into spaced labels.
 * BenzeneSpikes → Benzene Spikes · CorridorPM → Corridor PM
 */
function humanizeMeterKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (/\s/.test(s)) return s;
  let spaced = s.replace(/[_-]+/g, " ");
  spaced = spaced.replace(/([a-z\d])([A-Z])/g, "$1 $2");
  spaced = spaced.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (/^[A-Z0-9]{2,}$/.test(w)) return w; // PM, CO2-style tokens
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}

/**
 * Display label for a crisis meter key (logic keys unchanged).
 * Trust → Public confidence for players.
 */
function crisisMeterLogLine(before, after) {
  const keys = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  if (!keys.length) return "";
  return keys
    .map((k) => {
      const label = crisisMeterDisplayLabel(k) || k;
      const from = Math.max(0, Math.min(5, Math.round(Number(before?.[k]) || 0)));
      const to = Math.max(0, Math.min(5, Math.round(Number(after?.[k]) || 0)));
      if (before?.[k] == null) return `${label} ${to}/5`;
      if (from === to) return `${label} stayed ${to}/5`;
      return `${label} ${from} → ${to}/5`;
    })
    .join("\n");
}

function crisisMeterDisplayLabel(key) {
  if (key === "Trust") return "Public confidence";
  return humanizeMeterKey(key);
}

/** Remap pressure / rise / winMax object keys to humanized labels (stable for UI). */
function remapMeterKeyedObject(obj) {
  if (!obj || typeof obj !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const label = k === "Trust" ? "Trust" : humanizeMeterKey(k);
    if (!label) continue;
    // Prefer first value if two keys humanize the same
    if (out[label] == null) out[label] = v;
  }
  return out;
}

/**
 * Paint crisis ●○○ chips into a .hud-pressure container (invent + challenge top bars).
 * Color is dynamic vs this Quest's winMax (no extra HUD text):
 * green = at/under goal · yellow = above goal · red = dangerous (4–5).
 */
function pendingCrisisMeterKeys() {
  const keys = new Set();
  for (const t of Object.values(state.pathwayBoard?.tiles || {})) {
    if (t?.kind !== "crisis" || !isBoardEntryPlaced(t) || !t.lampPending) continue;
    keys.add(String(t.meterKey || t.name));
  }
  return keys;
}

function paintHudPressureMeters(box) {
  if (!box) return;
  const pressure = state.pressure || {};
  const winMax = state.mission?.winMax || {};
  const pendingKeys = pendingCrisisMeterKeys();
  box.innerHTML = Object.entries(pressure)
    .map(([k, v]) => {
      const n = Math.max(0, Math.min(5, Math.round(Number(v) || 0)));
      const goal = winMax[k];
      const level = crisisMeterLevel(n, goal);
      const label = crisisMeterDisplayLabel(k);
      const hold = crisisHoldNeedLabel(goal);
      const goalBit = hold ? ` · ${hold}` : "";
      const pending = pendingKeys.has(k);
      const whyBit = pending
        ? " Re-judging under the local rules on the books."
        : crisisMeterTooltipBits(state.pathwayBoard, k);
      const whySuffix = whyBit ? ` ${whyBit}` : "";
      return `<span class="meter ${level}${pending ? " is-pending" : ""}"${
        pending ? ' aria-busy="true"' : ""
      } title="${escapeHtml(
        label
      )}: ${n}/5${goalBit}. Green = at or below the hold line; yellow = above; red = danger. Each year raises; inventing/Scale lowers.${escapeHtml(
        whySuffix
      )}"><b>${escapeHtml(
        label
      )}</b> ${"●".repeat(n)}${"○".repeat(5 - n)}</span>`;
    })
    .join("");
}

function renderChallengeHud() {
  const yearEl = $("#ch-hud-year");
  if (!yearEl) return;
  yearEl.textContent = String(state.year);
  yearEl.title = "Click for year foresight (capabilities & predictions)";
  const waitsBit = state.waits ? ` · waits ${state.waits}` : "";
  const turnEl = $("#ch-hud-turn");
  if (turnEl) {
    const mp = Boolean(mpBridge() || state.mp);
    turnEl.textContent = mp
      ? `Invent${waitsBit} · R${state.turn || 1} · fail ${state.mission?.collapseYear ?? ""}`.trim()
      : `Turn ${state.turn}${waitsBit}`;
  }

  paintResourceChips("ch-");
  const apEl = $("#ch-hud-ap");
  if (apEl && apEnabled()) {
    apEl.title = "Moves left this turn. Submitting a defense, fix, or sidestep uses 1 Move. AI coaching is free.";
  }
  const budgetEl = $("#ch-hud-budget");
  if (budgetEl && budgetWillEnabled()) {
    budgetEl.title = "Available Budget capacity across your active pathways.";
  }
  const willEl = $("#ch-hud-will");
  if (willEl && budgetWillEnabled()) {
    willEl.title = "Available Goodwill capacity. Clearing a challenger expands Goodwill (+1).";
  }
  syncEconomyChromeVisibility();
  // Crisis meters (same as invent top bar, beside Future Forge brand)
  paintHudPressureMeters($("#ch-hud-pressure"));
  // Invent + Challenge End turn: single rule set (includes spectator / not-your-turn)
  applyEndTurnChrome();
  updateEndTurnButton();
  updateChallengeAbandonButton();
  // Always re-apply: freezes combat when !canFight (Deploy / non-owner) too
  applyChallengeWatchOnlyLock();
  updateSidestepAvailability();
  updateMissionStepPills();
}

/** Grey out Sidestep after the one-per-mission use (does not change mode). */
/** Live Sidestep cost label from remaining resolve hearts. */
function currentSidestepCost() {
  const enc = activeEncounter(state.scrutiny);
  return sidestepCostForEncounter(enc, { budgetWill: budgetWillEnabled() });
}

function formatSidestepCostShort(cost) {
  if (!cost?.ok) return "—";
  return `${cost.ap || 1} Move`;
}

function updateSidestepAvailability() {
  // Mission-scoped: elegancePivotPenalty sticks even after reopen invent / re-challenge
  const used = Boolean(state.scrutiny?.pivotUsed || state.elegancePivotPenalty);
  const spectating = isChallengeSpectator();
  const poseBusy = isChallengePosePending() || challengeCombatBusy;
  const pivotBtn = $("#btn-scrutiny-pivot");
  const confirmBtn = $("#btn-challenge-confirm-sidestep");
  const blurb = pivotBtn?.querySelector(".scrutiny-move-blurb");
  const costEl = pivotBtn?.querySelector(".scrutiny-move-cost");
  const cost = currentSidestepCost();
  const costLabel = formatSidestepCostShort(cost);
  const forceDisabled = spectating || poseBusy;
  if (pivotBtn) {
    pivotBtn.disabled = forceDisabled || used;
    pivotBtn.setAttribute("aria-disabled", pivotBtn.disabled ? "true" : "false");
    pivotBtn.title = spectating
      ? "Read-only — watching the active seat"
      : used
        ? "Sidestep already used this mission (once per run)"
        : `Skip this challenger once per Quest (${costLabel}; softens elegance ★)`;
  }
  if (costEl) {
    costEl.textContent = used
      ? "used this mission"
      : `${costLabel} · softens elegance`;
  }
  if (blurb) {
    blurb.textContent = used
      ? "Already used this mission — Defend or Fix if you face Challenge again."
      : `Skip without winning (${costLabel}). Once per mission. Softens ★ elegance.`;
  }
  if (confirmBtn) {
    confirmBtn.disabled = forceDisabled || used;
    confirmBtn.textContent = used
      ? "Sidestep already used"
      : "Confirm sidestep";
  }
  // Spectators: force Defend + Fix to the same disabled/gray look as Sidestep
  if (spectating || poseBusy) {
    $$(".scrutiny-move-btn").forEach((btn) => {
      btn.disabled = true;
      btn.setAttribute("aria-disabled", "true");
      btn.classList.add("is-spectator-locked");
      if (!btn.title) btn.title = "Read-only — watching the active seat";
    });
  } else {
    $$(".scrutiny-move-btn").forEach((btn) => {
      btn.classList.remove("is-spectator-locked");
    });
  }
}

/**
 * Paint move-mode chrome (Defend / Fix / Sidestep panels + selected buttons).
 * Used by active player and spectators (read-only).
 * @param {"defend"|"fix"|"sidestep"} mode
 * @param {{ spectator?: boolean, activeName?: string }} [opts]
 */
function paintScrutinyMoveModeChrome(mode, opts = {}) {
  // Never paint Argue/Patch/Pivot when combat is off (Spark essay)
  if (!scrutinyCombatEnabled() || !state.scrutiny) {
    showChallengePending();
    return;
  }
  const m = mode === "fix" || mode === "sidestep" ? mode : "defend";
  state.scrutinyMoveMode = m;
  const sidestepUsed = Boolean(state.scrutiny?.pivotUsed || state.elegancePivotPenalty);
  const busy = Boolean(opts.spectator) || isChallengePosePending() || challengeCombatBusy;
  const moves = $("#scrutiny-moves");
  if (moves) {
    moves.hidden = false;
    moves.removeAttribute("hidden");
    moves.classList.remove("is-pose-pending");
  }
  $$(".scrutiny-move-btn").forEach((btn) => {
    const on = btn.dataset.mode === m;
    btn.classList.toggle("is-selected", on);
    btn.setAttribute("aria-checked", on ? "true" : "false");
    if (btn.dataset.mode === "sidestep") {
      btn.disabled = busy || sidestepUsed;
    } else {
      btn.disabled = busy;
    }
  });
  const defend = $("#mode-panel-defend");
  const fix = $("#mode-panel-fix");
  const side = $("#mode-panel-sidestep");
  // Show the active panel; clear attribute-based hidden left by essay lock / lockChallengeCombatChrome
  if (defend) {
    defend.hidden = m !== "defend";
    if (m === "defend") defend.removeAttribute("hidden");
    else defend.setAttribute("hidden", "");
  }
  if (fix) {
    fix.hidden = m !== "fix";
    if (m === "fix") fix.removeAttribute("hidden");
    else fix.setAttribute("hidden", "");
  }
  if (side) {
    side.hidden = m !== "sidestep";
    if (m === "sidestep") side.removeAttribute("hidden");
    else side.setAttribute("hidden", "");
  }

  // Action buttons: lockChallengeCombatChrome may have set hidden=true — always restore for combat
  const submit = $("#btn-challenge-submit");
  if (submit) {
    submit.hidden = m !== "defend";
    if (m === "defend") submit.removeAttribute("hidden");
    else submit.setAttribute("hidden", "");
    submit.disabled = busy;
    if (m === "defend" && !opts.spectator) {
      submit.textContent = "Submit defense";
      submit.title = "Submit written defense (uses 1 Move)";
    }
  }
  const applyFix = $("#btn-challenge-apply-fix");
  if (applyFix) {
    applyFix.hidden = m !== "fix";
    if (m === "fix") applyFix.removeAttribute("hidden");
    else applyFix.setAttribute("hidden", "");
    applyFix.disabled = busy;
  }
  const confirmSide = $("#btn-challenge-confirm-sidestep");
  if (confirmSide) {
    confirmSide.hidden = m !== "sidestep";
    if (m === "sidestep") confirmSide.removeAttribute("hidden");
    else confirmSide.setAttribute("hidden", "");
    confirmSide.disabled = busy || sidestepUsed;
  }

  if (m === "fix") {
    const howEdit = $("#challenge-how-edit");
    if (howEdit) {
      howEdit.value = state.inventionHow || "";
      if (opts.spectator) {
        howEdit.readOnly = true;
        howEdit.classList.add("is-locked");
        howEdit.title = "Read-only — watching the active seat";
      } else if (!busy) {
        howEdit.readOnly = false;
        howEdit.classList.remove("is-locked");
        howEdit.title = "";
      }
    }
  }
  if (m === "defend") {
    const label = $("#challenge-answer-label");
    const enc = activeEncounter(state.scrutiny);
    const crit = enc?.label || "this challenger";
    if (label) {
      label.textContent = opts.spectator
        ? `${opts.activeName || "Player"} is defending against ${crit}`
        : `Write your defense against ${crit}`;
    }
    const ans = $("#challenge-answer");
    if (ans && !opts.spectator && !busy) {
      ans.readOnly = false;
      ans.classList.remove("is-locked", "is-evaluating");
      ans.title = "";
    }
  }
  if (m === "sidestep") {
    const lead = $("#mode-panel-sidestep .mode-panel-lead");
    const sc = currentSidestepCost();
    if (lead) {
      lead.innerHTML =
        "You dodge this challenger without answering. Uses <strong>1 Move</strong> and softens elegance. Only once per Quest.";
    }
    // status line for spectators
    const status = $("#scrutiny-status");
    if (opts.spectator && status) {
      status.hidden = false;
      status.textContent = `${opts.activeName || "Player"} is considering Sidestep (once per run)…`;
    }
  }
  updateSidestepAvailability();
}

/** Select Defend / Fix / Sidestep — toggle only; does not spend AP until confirm */
function setScrutinyMoveMode(mode) {
  // Spark / essay path: never open the strategy trio
  if (!scrutinyCombatEnabled() || !state.scrutiny) {
    showChallengePending();
    return;
  }
  if (blockIfMpTurnGate("choosing a challenge move")) return;
  if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
    flashToast("Combat locked — only the invent owner can fight mid-Challenge.");
    return;
  }
  if (isChallengePosePending() && !challengeCombatBusy) {
    flashToast("Wait for the challenger to finish loading.");
    return;
  }
  if (mode === "sidestep" && state.scrutiny?.pivotUsed) {
    flashToast("Sidestep already used this run.");
    mode = "defend";
  }
  paintScrutinyMoveModeChrome(mode, { spectator: false });
  // Live-sync move mode so room spectators see Defend / Fix / Sidestep
  if (roomBridge.isRoom() && canFightChallengeCombat()) {
    roomSyncChallengeView({
      moveMode: state.scrutinyMoveMode || mode,
      answer: state.challengeAnswer ?? $("#challenge-answer")?.value ?? "",
      judging: challengeCombatBusy,
      scrutiny: state.scrutiny,
    });
  }
}

function hideAllModePanels() {
  state.scrutinyMoveMode = null;
  $$(".scrutiny-move-btn").forEach((btn) => {
    btn.classList.remove("is-selected");
    btn.setAttribute("aria-checked", "false");
  });
  ["#mode-panel-defend", "#mode-panel-fix", "#mode-panel-sidestep"].forEach((sel) => {
    const el = $(sel);
    if (el) el.hidden = true;
  });
}

function renderChallengeStep() {
  // Parity with workshop / deploy: unhide seat bar + room chip on every Challenge paint
  // (including mid-carousel early return). showScreen alone never called renderMpChrome.
  renderMpChrome();
  renderChallengeHud();
  // Mid carousel: never paint the final challenger under the reel
  if (state.challengeRevealPending) {
    hideChallengerBannerForReveal();
    renderScrutinyEncounters();
    return;
  }
  if (scrutinyCombatEnabled() && state.scrutiny) {
    renderScrutinyEncounters();
    paintActiveEncounter();
    if (state.challengeFeedback) {
      const fb = $("#challenge-feedback");
      if (fb) {
        fb.hidden = false;
        fb.className = `challenge-feedback ${state.challengeVerdict || ""}`;
        fb.innerHTML = state.challengeFeedback;
      }
    }
    if (state.challengePassed) {
      hideAllModePanels();
      const moves = $("#scrutiny-moves");
      if (moves) moves.hidden = true;
      if (!state.deployUnlocked) unlockDeployBay();
      else renderDeployBay();
    }
    renderChallengeHud();
    return;
  }
  showChallengePending();
  renderChallengeHud();
}

async function scrutinyArgue() {
  if (!scrutinyCombatEnabled() || !state.scrutiny) return;
  if (blockIfMpTurnGate("submitting a defense")) return;
  if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
    flashToast("Only the invent owner can submit a defense mid-Challenge.");
    return;
  }
  if (challengeCombatBusy) {
    flashToast("Wait — defense is still being evaluated.");
    return;
  }
  if (isChallengePosePending() && !challengeCombatBusy) {
    flashToast("Wait for the challenger to finish loading.");
    return;
  }
  if (state.scrutinyMoveMode !== "defend") {
    setScrutinyMoveMode("defend");
    flashToast("Write your defense, then click Submit defense.");
    return;
  }
  const enc = activeEncounter(state.scrutiny);
  if (!enc) {
    flashToast("Challenge cleared.");
    return;
  }
  // Two misses already failed this fight — do not hide controls mid-action again
  if ((state.scrutiny.missCount || 0) >= MISS_BUDGET) {
    flashToast("Scrutiny already failed (2 misses). Return to Invent and strengthen the idea.");
    return;
  }
  const answer = ($("#challenge-answer")?.value || "").trim();
  if (answer.length < 20) {
    flashToast("Write at least a short paragraph for your defense.");
    return;
  }

  // Spend 1 AP like Fix / Sidestep (rooms: server pay_ap so invent + End turn stay in sync)
  let roomApPaid = false;
  let usedReserveAi = false;
  if (apEnabled()) {
    if (roomBridge.isRoom()) syncRoomResourcesFromSnapshot();
    const apHave = getSpendableAp();
    if (apHave < 1) {
      flashToast("No Moves left to submit defense — advance the year or end your turn.", {
        resource: "ap",
      });
      renderChallengeHud();
      return;
    }
    if (roomBridge.isRoom()) {
      try {
        roomBridge.send({ type: "pay_ap", payload: { amount: 1 } });
        roomApPaid = true;
      } catch (e) {
        flashToast(mpFriendlyError(e.message) || "Could not spend a Move to defend");
        return;
      }
      state.ap = Math.max(0, apHave - 1);
      state.apSpentThisTurn = (state.apSpentThisTurn || 0) + 1;
    } else {
      const r = dispatchSim("reserve_ai", {
        mode: "judge-scrutiny-move",
        reservedAp: 1,
        clientActionId: `argue-${Date.now()}`,
      });
      if (!r.ok) {
        flashToast("No Moves left to defend — advance the year or end your turn.", {
          resource: "ap",
        });
        return;
      }
      usedReserveAi = true;
      if (hotseatBridge.isHotseat()) mpSyncFromSolo();
    }
    renderChallengeHud();
  }
  appendCaptainLog({
    kind: "action",
    title: `Defended against ${enc.label || "the challenger"}`,
    detail: answer.slice(0, 280),
  });
  state.challengeAnswer = answer;
  // Lock defense textarea + broadcast draft to spectators while AI judges
  setChallengeJudging(true, {
    answer,
    reason: "AI is evaluating your defense…",
  });
  const fb = $("#challenge-feedback");
  fb.hidden = false;
  fb.className = "challenge-feedback is-pending";
  fb.innerHTML = aiPendingHtml("Judging your argument…");
  let quality = "miss";
  let message = "";
  try {
    const data = await apiCoInvent("judge-scrutiny-move", answer, {
      challengeAngle: enc.angleId,
      challengeSpeech: enc.speech,
      challengeQuestion: enc.question,
      playerAnswer: answer,
    });
    quality = ["hit", "glance", "miss"].includes(data.quality) ? data.quality : "miss";
    message = data.message || "";
    if (apEnabled() && usedReserveAi) dispatchSim("resolve_ai");
  } catch {
    const local = localArgueQuality(answer);
    quality = local.quality;
    message = local.message;
    if (apEnabled() && usedReserveAi) dispatchSim("resolve_ai");
  }
  const judged = formatScrutinyLog(quality, message);
  appendCaptainLog({
    kind: "assessment",
    title: judged.title,
    detail: judged.detail,
    tone: judged.tone,
  });
  if (hotseatBridge.isHotseat()) mpSyncFromSolo();

  const result = applyArgueResult(state.scrutiny, enc.id, quality);
  state.scrutiny = result.scrutiny;
  state.hadChallengeAttempt = true;
  const verdictMap = { hit: "pass", glance: "partial", miss: "fail" };
  state.lastChallengeVerdict = verdictMap[quality] || "partial";
  fb.className = `challenge-feedback ${quality === "hit" ? "pass" : quality === "glance" ? "partial" : "fail"}`;
  fb.innerHTML = `<strong>${quality.toUpperCase()}</strong> (−${result.damage} resolve) — ${escapeHtml(
    message || "Judged."
  )}`;
  state.challengeFeedback = fb.innerHTML;

  if ((state.scrutiny.missCount || 0) >= MISS_BUDGET) {
    state.challengeFails += 1;
    state.challengePassed = false;
    state.challengeVerdict = "fail";
    // challenge_locked: invent stays frozen until owner Faces again or Reopens invent
    state.challengeLocked = true;
    fb.innerHTML += `<br/><strong>Scrutiny failed</strong> (2 misses). Invent stays locked — only you can Face the challenge again, or Reopen invent to rework.`;
    state.challengeFeedback = fb.innerHTML;
    const moves = $("#scrutiny-moves");
    if (moves) moves.hidden = true;
    const status = $("#scrutiny-status");
    if (status) {
      status.hidden = false;
      status.textContent =
        "Challenge failed — invent locked. Face challenge again, or Reopen invent to rework (helpers still locked out).";
    }
    flashToast("Challenge failed — invent stays locked. Only you can try again.");
    // Sync fail to room server → challenge_locked (not invent)
    if (roomBridge.isRoom() && roomBridge.isMyTurn()) {
      try {
        roomBridge.send({
          type: "submit_challenge",
          payload: {
            answer: answer || state.challengeAnswer || "",
            verdict: "fail",
            force: true,
          },
        });
      } catch {
        /* best-effort */
      }
    }
    if (hotseatBridge.isHotseat()) {
      try {
        hotseatBridge.applyActiveAction?.({
          type: "submit_challenge",
          payload: { answer: answer || "", verdict: "fail", force: true },
        });
      } catch {
        /* ignore */
      }
      mpSyncFromSolo();
    }
    // Unlock first, then paint (so unlock cannot re-enable Sidestep after paints)
    setChallengeJudging(false, {
      answer,
      feedbackHtml: fb.innerHTML,
    });
    updateSidestepAvailability();
    renderScrutinyEncounters();
    renderChallengeHud();
    applyEndTurnChrome();
    roomSyncChallengeView({
      answer,
      judging: false,
      scrutiny: state.scrutiny,
      feedback: fb.innerHTML,
      verdict: "fail",
    });
    void roomApPaid;
    return;
  }

  if (budgetWillEnabled() && quality === "hit") {
    dispatchSim("challenge_income", { verdict: "pass" });
  } else if (budgetWillEnabled() && quality === "miss") {
    dispatchSim("challenge_income", { verdict: "fail" });
  }

  refreshChallengeVision(
    {
      angle: enc.angleId,
      label: enc.label,
      phase: result.cleared ? "cleared" : "responded",
      speech: enc.speech || "",
      question: enc.question || "",
      move: "defend",
      response: answer,
      quality,
    },
    { immediate: true }
  );
  if (allEncountersCleared(state.scrutiny)) {
    state.challengeVerdict = "pass";
    if (state.challengeClearMode !== "sidestep") state.challengeClearMode = "defend";
    if (budgetWillEnabled() && quality === "glance") {
      dispatchSim("challenge_income", { verdict: "pass" });
    }
    if (!state.deployUnlocked) unlockDeployBay();
    else renderDeployBay();
    flashToast(
      deployStagesEnabled()
        ? "Challenge cleared — open the deploy bay (Pilot → Scale → New normal)."
        : "Challenge cleared — deploy when ready."
    );
  }
  // Unlock before paints so End turn / Sidestep greys apply correctly
  setChallengeJudging(false, {
    answer,
    feedbackHtml: fb.innerHTML,
  });
  updateSidestepAvailability();
  renderScrutinyEncounters();
  paintActiveEncounter();
  renderChallengeHud();
  applyEndTurnChrome();
  // After unlock, clear box for next defense attempt (if fight continues)
  if (!allEncountersCleared(state.scrutiny) && (state.scrutiny.missCount || 0) < MISS_BUDGET) {
    $("#challenge-answer").value = "";
    state.challengeAnswer = "";
  }
  roomSyncChallengeView({
    answer: state.challengeAnswer || answer,
    judging: false,
    scrutiny: state.scrutiny,
    feedback: fb.innerHTML || "",
    verdict: state.challengeVerdict,
  });
  void roomApPaid;
}

function scrutinyPatch() {
  if (!scrutinyCombatEnabled() || !state.scrutiny) return;
  if (blockIfMpTurnGate("applying a fix")) return;
  if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
    flashToast("Only the invent owner can fix mid-Challenge.");
    return;
  }
  if (isChallengePosePending()) {
    flashToast("Wait for the challenger to finish loading.");
    return;
  }
  if (state.scrutinyMoveMode !== "fix") {
    setScrutinyMoveMode("fix");
    flashToast("Edit how-it-works below, then click Apply fix.");
    return;
  }
  const enc = activeEncounter(state.scrutiny);
  if (!enc) return;
  const howEdit = $("#challenge-how-edit");
  const how = (howEdit?.value || state.inventionHow || "").trim();
  if (how.length < 20) {
    flashToast("Write a clearer how-it-works (at least a short paragraph) before applying the fix.");
    return;
  }
  if (how === (state.inventionHow || "").trim()) {
    flashToast("Change how-it-works to address this attack, then apply the fix.");
    return;
  }
  if (apEnabled()) {
    if (roomBridge.isRoom()) syncRoomResourcesFromSnapshot();
    const apHave = getSpendableAp();
    if (apHave < 1) {
      flashToast("No Moves left to apply the fix — advance the year or end your turn.", {
        resource: "ap",
      });
      renderChallengeHud();
      return;
    }
    if (roomBridge.isRoom()) {
      try {
        roomBridge.send({ type: "pay_ap", payload: { amount: 1 } });
      } catch (e) {
        flashToast(mpFriendlyError(e.message) || "Could not spend a Move");
        return;
      }
    }
    state.ap = Math.max(0, apHave - 1);
    state.apSpentThisTurn = (state.apSpentThisTurn || 0) + 1;
    if (hotseatBridge.isHotseat()) mpSyncFromSolo();
    renderChallengeHud();
  }
  state.inventionHow = how;
  const inventHow = $("#invention-how");
  if (inventHow) inventHow.value = how;
  const result = applyPatchResult(state.scrutiny, enc.id);
  state.scrutiny = result.scrutiny;
  appendCaptainLog({
    kind: "action",
    title: `Fixed ${enc.label || "the challenge"}`,
    detail: "How it works was updated under fire.",
    tone: "yellow",
  });
  state.hadChallengeAttempt = true;
  const fb = $("#challenge-feedback");
  fb.hidden = false;
  fb.className = "challenge-feedback partial";
  fb.innerHTML = `<strong>FIX APPLIED</strong> (−${result.damage} resolve) — Your how-it-works was updated under fire.`;
  refreshChallengeVision(
    {
      angle: enc.angleId,
      label: enc.label,
      phase: result.cleared ? "cleared" : "responded",
      speech: enc.speech || "",
      question: enc.question || "",
      move: "fix",
      response: how.slice(0, 400),
      quality: result.cleared ? "hit" : "glance",
    },
    { immediate: true }
  );
  renderScrutinyEncounters();
  paintActiveEncounter();
  renderChallengeHud();
  if (allEncountersCleared(state.scrutiny)) {
    state.challengeVerdict = "pass";
    if (state.challengeClearMode !== "sidestep") state.challengeClearMode = "fix";
    if (!state.deployUnlocked) unlockDeployBay();
    else renderDeployBay();
    flashToast(
      deployStagesEnabled()
        ? "Challenge cleared — open the deploy bay (Pilot → Scale → New normal)."
        : "Challenge cleared — deploy when ready."
    );
  }
  roomSyncChallengeView({ scrutiny: state.scrutiny, verdict: state.challengeVerdict });
}

function scrutinyPivot() {
  if (!scrutinyCombatEnabled() || !state.scrutiny) return;
  if (blockIfMpTurnGate("sidestepping")) return;
  if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
    flashToast("Only the invent owner can sidestep mid-Challenge.");
    return;
  }
  if (isChallengePosePending()) {
    flashToast("Wait for the challenger to finish loading.");
    return;
  }
  if (state.scrutinyMoveMode !== "sidestep") {
    setScrutinyMoveMode("sidestep");
    const preview = currentSidestepCost();
    flashToast(
      preview.ok
        ? `Confirm sidestep below (${formatSidestepCostShort(preview)} for ${preview.hearts}♥ left).`
        : "Confirm sidestep below if you want to dodge this challenger."
    );
    return;
  }
  const enc = activeEncounter(state.scrutiny);
  if (!enc) return;
  if (state.scrutiny.pivotUsed || state.elegancePivotPenalty) {
    flashToast("Sidestep already used this mission (once per run).");
    return;
  }
  // Refresh from multiparty invent (room snapshot may be ahead of stale state.ap)
  if (roomBridge.isRoom()) syncRoomResourcesFromSnapshot();
  const cost = sidestepCostForEncounter(enc, { budgetWill: budgetWillEnabled() });
  if (!cost.ok) {
    flashToast("Nothing left to sidestep — this challenger is already cleared.");
    return;
  }
  const needAp = apEnabled() ? cost.ap : 0;
  const apHave = getSpendableAp();
  if (apEnabled() && apHave < needAp) {
    flashToast("No Moves left to sidestep — advance the year or end your turn.", {
      resource: "ap",
    });
    renderChallengeHud();
    return;
  }

  let roomApPaid = 0;
  if (apEnabled() && needAp > 0) {
    if (roomBridge.isRoom()) {
      try {
        roomBridge.send({ type: "pay_ap", payload: { amount: needAp } });
        roomApPaid = needAp;
      } catch (e) {
        flashToast(mpFriendlyError(e.message) || "Could not spend a Move to sidestep");
        return;
      }
    }
    state.ap = Math.max(0, apHave - needAp);
    state.apSpentThisTurn = (state.apSpentThisTurn || 0) + needAp;
    if (hotseatBridge.isHotseat()) mpSyncFromSolo();
  }
  renderChallengeHud();

  const result = applyPivotResult(state.scrutiny, enc.id);
  if (!result.ok) {
    if (apEnabled() && needAp > 0) {
      state.ap = Math.max(0, (state.ap || 0) + needAp);
      state.apSpentThisTurn = Math.max(0, (state.apSpentThisTurn || 0) - needAp);
      if (roomApPaid > 0 && roomBridge.isRoom()) {
        try {
          roomBridge.send({ type: "refund_ap", payload: { amount: roomApPaid } });
        } catch {
          /* best-effort */
        }
      }
      if (hotseatBridge.isHotseat()) mpSyncFromSolo();
    }
    renderChallengeHud();
    flashToast(result.error || "Cannot sidestep.");
    return;
  }
  state.scrutiny = result.scrutiny;
  appendCaptainLog({
    kind: "action",
    title: `Sidestepped ${enc.label || "the challenger"}`,
    detail: `Once per quest. ${cost.hearts} hearts left.`,
    tone: "yellow",
  });
  state.elegancePivotPenalty = true; // also gates further sidesteps this mission
  state.hadChallengeAttempt = true;
  state.challengeClearMode = "sidestep";
  const sidestepMsg = `<strong>SIDESTEP</strong> — You skipped ${escapeHtml(
    enc.label
  )} (${cost.hearts}♥ remaining · ${formatSidestepCostShort(cost)} · once per Quest · softens elegance ★).`;
  state.challengeFeedback = sidestepMsg;
  // Not a defended pass — still unlocks deploy, but scoring/outcome treat it as a dodge
  state.challengeVerdict = "pass";
  state.lastChallengeVerdict = "sidestep";
  const fb = $("#challenge-feedback");
  if (fb) {
    fb.hidden = false;
    fb.className = "challenge-feedback pass";
    fb.innerHTML = sidestepMsg;
  }
  // Drop off sidestep mode — button is now spent (do not re-enter sidestep panel)
  state.scrutinyMoveMode = "defend";
  paintScrutinyMoveModeChrome("defend", { spectator: false });
  // Sync combat state + feedback for followers (third-person text on their paint)
  roomSyncChallengeView({
    scrutiny: state.scrutiny,
    verdict: "pass",
    feedback: sidestepMsg,
    moveMode: "defend",
  });
  // Server: challenge cleared via sidestep → deploy_ready (frozen)
  if (roomBridge.isRoom() && roomBridge.isMyTurn()) {
    try {
      roomBridge.send({
        type: "submit_challenge",
        payload: {
          answer: "Sidestep",
          verdict: "pass",
          clearMode: "sidestep",
          sidestep: true,
          force: true,
        },
      });
    } catch (e) {
      flashToast(e.message || "Could not sync sidestep");
    }
  }
  if (hotseatBridge.isHotseat()) {
    try {
      hotseatBridge.applyActiveAction?.({
        type: "submit_challenge",
        payload: {
          answer: "Sidestep",
          verdict: "pass",
          clearMode: "sidestep",
          sidestep: true,
          force: true,
        },
      });
      mpSyncFromSolo();
    } catch {
      /* ignore */
    }
  }
  refreshChallengeVision(
    {
      angle: enc.angleId,
      label: enc.label,
      phase: "cleared",
      speech: enc.speech || "",
      question: enc.question || "",
      move: "sidestep",
      response: "Sidestepped without a full public answer.",
      quality: "pivot",
    },
    { immediate: true }
  );
  renderScrutinyEncounters();
  // paintActiveEncounter unlocks deploy when the critic is cleared — that is intentional
  // (Challenge done → bay ready). It does NOT auto-run Pilot.
  paintActiveEncounter();
  renderChallengeHud();
  if (allEncountersCleared(state.scrutiny)) {
    state.challengeVerdict = "pass";
    // Only open the bay once; avoid double unlock + double server submit
    if (!state.deployUnlocked) {
      unlockDeployBay();
    } else {
      renderDeployBay();
    }
    flashToast(
      deployStagesEnabled()
        ? "Sidestep cleared Challenge — deploy bay open (Pilot is optional; click when ready)."
        : "Challenge cleared — deploy when ready."
    );
  }
  roomSyncChallengeView({
    scrutiny: state.scrutiny,
    verdict: "pass",
    feedback: sidestepMsg,
    moveMode: "defend",
  });
}

function showChallengeCoach(html) {
  const panel = $("#challenge-coach-panel");
  if (!panel) return;
  panel.hidden = false;
  panel.innerHTML = html;
  panel.querySelector("#btn-apply-draft")?.addEventListener("click", () => {
    const draft = panel.dataset.draft || "";
    if (!draft) return;
    state.challengeAnswer = draft;
    $("#challenge-answer").value = draft;
    flashToast("Draft copied — edit it, then submit");
  });
}

function setChallengeHelpBusy(busy) {
  ["#btn-challenge-coach", "#btn-challenge-draft", "#btn-challenge-ask"].forEach((sel) => {
    const el = $(sel);
    if (el) el.disabled = busy || state.challengePosePending;
  });
  const helpIn = $("#challenge-help-input");
  if (helpIn) helpIn.disabled = busy || state.challengePosePending;
}

/**
 * True while defense/fix AI judgment is in flight (active player).
 * @type {boolean}
 */
let challengeCombatBusy = false;

/**
 * Lock combat controls + defense textarea while AI poses or judges.
 * Defense uses readOnly (not disabled) so text stays visible during "Judging…".
 * @param {boolean} busy
 * @param {{ reason?: string, judging?: boolean }} [opts]
 */
function setChallengePoseBusy(busy, opts = {}) {
  if (typeof opts.judging === "boolean") {
    challengeCombatBusy = opts.judging;
  }
  // Spectators always stay locked; judging also keeps lock even if busy=false briefly
  const locked =
    Boolean(busy) ||
    Boolean(state.challengeSpectator) ||
    challengeCombatBusy;
  state.challengePosePending = locked;
  document.body.classList.toggle("challenge-pose-pending", locked);
  document.body.classList.toggle("challenge-spectator", Boolean(state.challengeSpectator));
  document.body.classList.toggle("challenge-combat-busy", challengeCombatBusy);

  const ids = [
    "#btn-scrutiny-argue",
    "#btn-scrutiny-patch",
    "#btn-scrutiny-pivot",
    "#btn-challenge-submit",
    "#btn-challenge-apply-fix",
    "#btn-challenge-confirm-sidestep",
    "#btn-challenge-coach",
    "#btn-challenge-draft",
    "#btn-challenge-ask",
    "#challenge-help-input",
    "#btn-deploy-stage-primary",
    "#btn-deploy-back-invent",
    "#btn-challenge-end-turn",
    "#btn-challenge-abandon",
  ];
  for (const sel of ids) {
    const el = $(sel);
    if (el) el.disabled = locked;
  }
  // Defense / fix text: read-only while judging or spectating (keep text visible)
  const ans = $("#challenge-answer");
  if (ans) {
    ans.readOnly = locked;
    ans.classList.toggle("is-locked", locked);
    ans.classList.toggle("is-evaluating", challengeCombatBusy);
    if (challengeCombatBusy) {
      ans.title = opts.reason || "AI is evaluating your defense…";
    } else if (state.challengeSpectator) {
      ans.title = "Read-only — watching the active seat";
    } else {
      ans.removeAttribute("title");
    }
  }
  const howEdit = $("#challenge-how-edit");
  if (howEdit) {
    howEdit.readOnly = locked;
    howEdit.classList.toggle("is-locked", locked);
  }
  $$(".scrutiny-move-btn").forEach((b) => {
    // Never bulk-enable Sidestep if already used this mission
    if (
      !locked &&
      b.dataset.mode === "sidestep" &&
      (state.scrutiny?.pivotUsed || state.elegancePivotPenalty)
    ) {
      b.disabled = true;
    } else {
      b.disabled = locked;
    }
  });
  const moves = $("#scrutiny-moves");
  if (moves) {
    moves.classList.toggle("is-pose-pending", locked);
    moves.setAttribute("aria-busy", locked ? "true" : "false");
  }
  const status = $("#scrutiny-status");
  if (status && locked) {
    status.hidden = false;
    if (challengeCombatBusy) {
      status.textContent =
        opts.reason || "AI is evaluating the defense… locked until the result.";
    } else if (state.challengeSpectator) {
      status.textContent = "Watching the active seat face the challenge… (read-only)";
    } else {
      status.textContent = "Challenger is stepping in… actions unlock when the attack is ready.";
    }
  } else if (status && !locked && !state.challengeSpectator) {
    // leave status for renderScrutinyEncounters / paintActiveEncounter
  }
  // After unlock (or while locked), re-apply Sidestep-used / spectator greys
  if (!locked || state.elegancePivotPenalty || state.scrutiny?.pivotUsed) {
    updateSidestepAvailability();
  }
  // End turn re-enable must not clobber pose/judge lock (renderChallengeHud also calls this)
  updateEndTurnButton();
}

/**
 * Begin / end AI judgment on a defense or fix (locks textarea + syncs to room).
 * @param {boolean} on
 * @param {{ answer?: string, reason?: string, feedbackHtml?: string }} [opts]
 */
function setChallengeJudging(on, opts = {}) {
  setChallengePoseBusy(Boolean(on) || Boolean(state.challengeSpectator), {
    judging: Boolean(on),
    reason: opts.reason || "AI is evaluating your defense…",
  });
  // Only while owner is mid-Challenge combat (never after pass / on Deploy)
  if (roomBridge.isRoom() && canFightChallengeCombat()) {
    const fbEl = $("#challenge-feedback");
    roomSyncChallengeView({
      answer: opts.answer ?? state.challengeAnswer ?? $("#challenge-answer")?.value ?? "",
      judging: Boolean(on),
      moveMode: state.scrutinyMoveMode || "defend",
      scrutiny: state.scrutiny,
      feedback:
        opts.feedbackHtml != null
          ? opts.feedbackHtml
          : on
            ? aiPendingHtml("Judging defense…")
            : fbEl?.innerHTML || state.challengeFeedback || "",
      verdict: on ? null : state.challengeVerdict,
    });
  }
}

function isChallengePosePending() {
  return Boolean(state.challengePosePending);
}

function isChallengeSpectator() {
  // Room multiplayer watch-only of another seat's Challenge/Deploy follow
  return Boolean(state.challengeSpectator && roomBridge.isRoom());
}

/**
 * True whenever local UI is look-only on the Challenge screen
 * (spectator follow, not your turn, or browsing another invent's fight).
 * Prefer this over state.challengeSpectator alone for End-turn / combat locks.
 */
function isChallengeWatchOnly() {
  if (state.challengeSpectator) return true;
  if (state.screen !== "challenge-step") return false;
  const b = mpBridge();
  if (!b) return false;
  // Not your seat-turn — never End turn or fight from Challenge chrome
  if (!b.isMyTurn?.()) return true;
  // Viewing someone else's invent: look only (unless you can Pilot/Scale their locked invent)
  if (b.viewingOther?.() && !b.canRunDeploy?.()) return true;
  return false;
}

/**
 * Only the invent owner, on their seat-turn, mid Face-Challenge may fight
 * (Defend / Fix / Sidestep / submit). Solo always when mid-challenge locally.
 */
function canFightChallengeCombat() {
  if (state.challengeSpectator) return false;
  if (state.challengeRevealPending) return false;
  const b = mpBridge();
  if (!b) {
    // Solo: mid Face-Challenge (essay or combat) until passed
    if (state.challengePassed) return false;
    return (
      state.turnPhase === "scrutiny" ||
      state.screen === "challenge-step" ||
      Boolean(state.scrutiny)
    );
  }
  if (!b.isMyTurn?.()) return false;
  if (b.viewingOther?.()) return false;
  // Prefer server invent phase when available
  const viewId = b.getViewId?.() || b.myId?.();
  const f = viewId ? b.invent?.(viewId) : null;
  if (f) {
    const phase = b.inventPhaseOf?.(viewId) || deriveInventPhase(f);
    return phase === "challenge";
  }
  return (
    state.turnPhase === "scrutiny" ||
    (Boolean(state.scrutiny) && !state.challengePassed)
  );
}

/**
 * Hide / freeze Defend·Fix·Sidestep panels and answer box (no extra HUD text).
 * Used on Deploy, fielded invent, and non-owner views.
 * Note: paintScrutinyMoveModeChrome must unhide action buttons when combat unlocks again.
 */
function lockChallengeCombatChrome(opts = {}) {
  const reason =
    opts.reason ||
    "Combat locked — only the invent owner can fight while mid-Challenge.";
  hideAllModePanels();
  const moves = $("#scrutiny-moves");
  if (moves) {
    moves.hidden = true;
    moves.setAttribute("hidden", "");
    moves.classList.add("is-pose-pending");
  }
  const submit = $("#btn-challenge-submit");
  if (submit) {
    submit.disabled = true;
    submit.hidden = true;
    submit.setAttribute("hidden", "");
  }
  ["#btn-challenge-apply-fix", "#btn-challenge-confirm-sidestep"].forEach((sel) => {
    const el = $(sel);
    if (el) {
      el.disabled = true;
      el.hidden = true;
      el.setAttribute("hidden", "");
    }
  });
  ["#btn-scrutiny-argue", "#btn-scrutiny-patch", "#btn-scrutiny-pivot"].forEach((sel) => {
    const el = $(sel);
    if (el) {
      el.disabled = true;
      el.title = reason;
    }
  });
  const ans = $("#challenge-answer");
  if (ans) {
    ans.readOnly = true;
    ans.classList.add("is-locked");
    ans.title = reason;
  }
  const howEdit = $("#challenge-how-edit");
  if (howEdit) {
    howEdit.readOnly = true;
    howEdit.classList.add("is-locked");
  }
  ["#btn-challenge-coach", "#btn-challenge-draft", "#btn-challenge-ask", "#challenge-help-input"].forEach(
    (sel) => {
      const el = $(sel);
      if (el) el.disabled = true;
    }
  );
}

/**
 * Force Challenge chrome into look-only mode (End turn + combat + AI + deploy).
 * Call after any paint that might re-enable buttons (renderChallengeHud, paintActiveEncounter).
 * Always freezes combat when !canFightChallengeCombat (covers Deploy with spectator=false).
 */
function applyChallengeWatchOnlyLock() {
  // Deploy / fielded / non-owner: never leave Defend·Submit interactive
  if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
  }
  if (!isChallengeWatchOnly()) return;
  if (state.challengeSpectator) {
    document.body.classList.add("challenge-spectator", "challenge-pose-pending");
    setChallengePoseBusy(true);
  }
  for (const sel of ["#btn-challenge-end-turn", "#btn-end-turn"]) {
    const endBtn = $(sel);
    if (!endBtn) continue;
    endBtn.disabled = true;
    endBtn.title =
      sel === "#btn-challenge-end-turn"
        ? "Watching only — only the invent owner can finish this Challenge. Use the seat tabs to leave."
        : "Watching a Challenge — leave via seat tabs before ending your turn.";
  }
  // Deploy bay must stay hidden while watching combat (not yet passed)
  const bay = $("#deploy-bay");
  if (bay && !state.challengePassed && !state.deployUnlocked) bay.hidden = true;
  ["#btn-deploy-stage-primary", "#btn-challenge-abandon"].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    if (sel === "#btn-challenge-abandon") {
      el.disabled = true;
      el.hidden = true;
      el.title = "Only the invent owner can abandon Challenge";
      return;
    }
    if (!mpBridge()?.canRunDeploy?.()) {
      el.disabled = true;
      el.title = "Watching only — active seat fields Pilot/Scale";
    }
  });
}

/**
 * Paint crisis meters on Invent, Challenge, and Deploy HUDs.
 * Deploy is a separate screen — painting only #ch-hud-pressure leaves Deploy stale.
 */
function refreshAllPressureHuds() {
  paintHudPressureMeters($("#hud-pressure"));
  paintHudPressureMeters($("#ch-hud-pressure"));
  paintHudPressureMeters($("#dep-hud-pressure"));
}

/**
 * Pull shared crisis meters from the latest room snapshot (or an event payload)
 * and repaint every crisis HUD.
 * @param {{ pressure?: Record<string, number>, drop?: number }} [fromEvent]
 */
function syncPressureHudFromRoom(fromEvent = null) {
  try {
    // Prefer pressure stamped on scale_ok / quest_won (authoritative post-drop board)
    if (fromEvent?.pressure && typeof fromEvent.pressure === "object") {
      state.pressure = clonePressure(fromEvent.pressure);
    } else {
      const place =
        roomBridge.client?.()?.snapshot?.place ||
        roomBridge.client?.()?.snapshot?.mp?.place ||
        null;
      if (place?.pressure) {
        state.pressure = clonePressure(place.pressure);
      }
    }
  } catch {
    /* ignore */
  }
  refreshAllPressureHuds();
  // Keep the visible phase HUD in sync (AP chips etc. unchanged; meters are the point)
  if (state.screen === "deploy") {
    paintHudPressureMeters($("#dep-hud-pressure"));
  } else if (state.screen === "challenge-step") {
    paintHudPressureMeters($("#ch-hud-pressure"));
  } else if (state.screen === "workshop") {
    paintHudPressureMeters($("#hud-pressure"));
  }
}

/**
 * Strip scrutiny combat state to plain JSON-safe fields for room broadcast.
 * (Avoids send failures if encounter objects ever hold non-serializable data.)
 */
function publicScrutinyForSync(scrutiny) {
  if (!scrutiny || typeof scrutiny !== "object") return null;
  return {
    missCount: scrutiny.missCount || 0,
    pivotUsed: Boolean(scrutiny.pivotUsed),
    coachFreeUsed: Boolean(scrutiny.coachFreeUsed),
    encounters: (scrutiny.encounters || []).map((e) => ({
      id: e.id,
      angleId: e.angleId,
      label: e.label || "",
      subtitle: e.subtitle || "",
      blurb: e.blurb || "",
      visual: e.visual || "",
      hp: e.hp,
      maxHp: e.maxHp,
      speech: e.speech || "",
      question: e.question || "",
      cleared: Boolean(e.cleared),
      pivoted: Boolean(e.pivoted),
    })),
  };
}

/**
 * Broadcast live Challenge UI so other room clients can follow along.
 * @param {{ speech?: string, question?: string, angle?: string, scrutiny?: object, feedback?: string, verdict?: string, answer?: string, judging?: boolean, moveMode?: string }} payload
 */
function roomSyncChallengeView(payload = {}) {
  // Never spam server after Challenge cleared / on Deploy / while viewing another invent
  if (!roomBridge.isRoom() || !roomBridge.isMyTurn()) return;
  if (state.screen === "deploy") return;
  if (state.challengePassed || state.deployUnlocked) return;
  if (state.challengeSpectator) return;
  if (!canFightChallengeCombat()) return;
  // Server invent must still be mid-Challenge (avoids race after pass / before hydrate)
  try {
    const me = roomBridge.myId();
    const f = me ? roomBridge.invent(me) : null;
    if (f && f.turnPhase && f.turnPhase !== "scrutiny" && !f.challengeJudging) {
      return;
    }
  } catch {
    /* ignore */
  }
  try {
    const enc = state.scrutiny?.encounters?.[0];
    const rawScrutiny =
      payload.scrutiny !== undefined ? payload.scrutiny : state.scrutiny;
    const answer =
      payload.answer !== undefined
        ? payload.answer
        : state.challengeAnswer ?? $("#challenge-answer")?.value ?? "";
    roomBridge.send({
      type: "sync_challenge_view",
      payload: {
        angle: payload.angle ?? state.challengeAngle ?? enc?.angleId ?? null,
        speech:
          payload.speech ??
          enc?.speech ??
          state.challengeText ??
          "",
        question:
          payload.question ??
          enc?.question ??
          state.challengeQuestion ??
          "",
        answer,
        judging:
          payload.judging !== undefined ? Boolean(payload.judging) : challengeCombatBusy,
        moveMode:
          payload.moveMode ?? state.scrutinyMoveMode ?? "defend",
        scrutiny: publicScrutinyForSync(rawScrutiny),
        feedback: payload.feedback ?? state.challengeFeedback ?? "",
        verdict: payload.verdict ?? state.challengeVerdict ?? null,
      },
    });
  } catch {
    /* offline */
  }
}

/** @type {ReturnType<typeof setTimeout> | null} */
let challengeAnswerSyncTimer = null;

/** Debounced live defense text → room spectators */
function scheduleChallengeAnswerSync() {
  if (!roomBridge.isRoom() || !canFightChallengeCombat()) return;
  if (challengeCombatBusy) return;
  clearTimeout(challengeAnswerSyncTimer);
  challengeAnswerSyncTimer = setTimeout(() => {
    if (!canFightChallengeCombat()) return;
    const answer = $("#challenge-answer")?.value ?? state.challengeAnswer ?? "";
    state.challengeAnswer = answer;
    roomSyncChallengeView({
      answer,
      judging: false,
      moveMode: state.scrutinyMoveMode || "defend",
    });
  }, 350);
}

/**
 * Whether the *viewed* invent's story fields must be read-only
 * (not your turn, Challenge started via Face the challenge, or locked after pass).
 */
function isViewedInventStoryLocked() {
  const b = mpBridge();
  if (!b) return false;
  // Local flag set the moment Face the challenge is clicked
  if (state.mp?.inventLocked && b.getViewId?.() === (b.myId?.() || b.getActiveId?.())) {
    return true;
  }
  if (!b.isMyTurn?.()) return true;
  if (!b.canContributeStory?.()) return true;
  const f = b.invent?.(b.getViewId?.());
  const fine =
    b.inventPhaseOf?.(b.getViewId?.()) ||
    deriveInventPhase(f) ||
    "invent";
  // challenge / challenge_locked / deploy / fielded — content frozen
  if (fine && fine !== "invent") return true;
  const phase = b.viewedPhase?.() || b.forgePhase?.(b.getViewId?.());
  if (phase && phase !== "invent") return true;
  if (
    f &&
    (f.turnPhase === "scrutiny" ||
      f.challengePassed ||
      f.challengeLocked ||
      f.deployStage === "pilot_ok" ||
      f.deployStage === "scaled" ||
      f.deployStage === "new_normal")
  ) {
    return true;
  }
  // Own client mid-challenge (workshop or challenge screen) before next hydrate
  if (state.turnPhase === "scrutiny" && !state.challengeSpectator) {
    return true;
  }
  if (state.challengeLocked) return true;
  return false;
}

/** Apply readOnly to invent story fields (workshop). */
function applyStoryFieldLocks() {
  const locked = isViewedInventStoryLocked() || isMpContributionLocked();
  for (const sel of ["#invention-name", "#invention-how", "#invention-impact"]) {
    const el = $(sel);
    if (!el) continue;
    el.readOnly = locked;
    el.classList.toggle("is-locked", locked);
    if (locked) {
      el.title = isMpContributionLocked()
        ? mpContributionLockReason
        : "Invention locked — Challenge started or not your turn to edit this invent";
    } else {
      el.removeAttribute("title");
    }
  }
  const fill = $("#btn-fill-other");
  if (fill) fill.disabled = locked;
  $$(".story-mode-btn").forEach((btn) => {
    btn.disabled = locked;
  });
}

/**
 * Apply server challenge fields into local challenge UI (for spectators).
 * Always takes feedback from the *viewed* invent so another player's sidestep
 * banner never sticks when you switch seats.
 * @param {object} invent
 */
function applySpectatorChallengeFromChallenge(invent) {
  if (!invent) return;
  state.challengeAngle = invent.challengeAngle || null;
  state.challengeText = invent.challengeSpeech || "";
  state.challengeQuestion = invent.challengeQuestion || "";
  // Always replace (including empty) — clears sticky local SIDESTEP etc.
  state.challengeFeedback = invent.challengeFeedback || "";
  state.challengeVerdict = invent.challengeVerdict || null;
  // Live defense draft (even while still typing)
  if (invent.challengeAnswer != null) {
    state.challengeAnswer = invent.challengeAnswer;
  } else {
    state.challengeAnswer = "";
  }
  state.scrutinyMoveMode = invent.challengeMoveMode || "defend";
  state.challengeJudging = Boolean(invent.challengeJudging);
  if (invent.scrutinyPublic) {
    try {
      state.scrutiny = JSON.parse(JSON.stringify(invent.scrutinyPublic));
    } catch {
      state.scrutiny = invent.scrutinyPublic;
    }
    // Ensure each encounter has visual path for portrait
    if (state.scrutiny?.encounters) {
      for (const e of state.scrutiny.encounters) {
        const full = CHALLENGE_ANGLES.find((a) => a.id === e.angleId);
        if (full) {
          e.visual = full.visual || e.visual;
          e.label = e.label || full.label;
          e.subtitle = e.subtitle || full.subtitle;
          e.blurb = e.blurb || full.blurb;
        }
      }
    }
  } else {
    state.scrutiny = null;
  }
  state.challengePassed = Boolean(invent.challengePassed);
  // Spectators do not unlock their own deploy bay while watching challenge combat
  if (!invent.challengePassed && invent.turnPhase === "scrutiny") {
    state.deployUnlocked = false;
  }
}

/**
 * Show the active player's current Challenge move (Defend / Fix / Sidestep) read-only.
 * @param {string} [activeName]
 */
function paintSpectatorDefensePanel(activeName) {
  const mode =
    state.scrutinyMoveMode === "fix" || state.scrutinyMoveMode === "sidestep"
      ? state.scrutinyMoveMode
      : "defend";
  paintScrutinyMoveModeChrome(mode, { spectator: true, activeName });

  // Lock all action buttons
  const submit = $("#btn-challenge-submit");
  if (submit) {
    submit.hidden = true;
    submit.disabled = true;
  }
  ["#btn-challenge-apply-fix", "#btn-challenge-confirm-sidestep"].forEach((sel) => {
    const el = $(sel);
    if (el) {
      el.disabled = true;
      el.hidden = mode === "defend" ? el.hidden : false;
    }
  });

  const who = activeName || "Player";
  const status = $("#scrutiny-status");
  if (status) {
    status.hidden = false;
    if (state.challengeJudging) {
      status.textContent = `Judging ${who}'s ${
        mode === "fix" ? "fix" : mode === "sidestep" ? "sidestep" : "defense"
      }… (read-only)`;
    } else if (mode === "fix") {
      status.textContent = `${who} chose Fix the invention — editing how-it-works…`;
    } else if (mode === "sidestep") {
      status.textContent = `${who} is on Sidestep once (confirm pending)…`;
    } else {
      status.textContent = `${who} chose Defend in writing…`;
    }
  }

  const ans = $("#challenge-answer");
  if (ans) {
    ans.readOnly = true;
    ans.classList.add("is-locked");
    ans.classList.toggle("is-evaluating", Boolean(state.challengeJudging));
    if (ans.value !== (state.challengeAnswer || "")) {
      ans.value = state.challengeAnswer || "";
    }
    ans.placeholder = state.challengeJudging
      ? "Defense submitted — AI is judging…"
      : `${who} is writing a defense…`;
    ans.title = "Read-only — watching the active seat";
  }

  const howEdit = $("#challenge-how-edit");
  if (howEdit && mode === "fix") {
    howEdit.readOnly = true;
    howEdit.classList.add("is-locked");
    if (state.inventionHow) howEdit.value = state.inventionHow;
  }

  const fb = $("#challenge-feedback");
  if (fb) {
    if (state.challengeJudging && !(state.challengeFeedback || "").includes("Judging")) {
      fb.hidden = false;
      fb.className = "challenge-feedback is-pending";
      fb.innerHTML = aiPendingHtml(`Judging ${who}'s move…`);
    } else if (state.challengeFeedback) {
      fb.hidden = false;
      if (String(state.challengeFeedback).includes("ai-pending") || state.challengeJudging) {
        fb.className = "challenge-feedback is-pending";
        fb.innerHTML = state.challengeFeedback;
      } else {
        const v = state.challengeVerdict || "";
        fb.className = `challenge-feedback ${v}`;
        // Rewrite first-person sidestep/defend copy for spectators
        let html = state.challengeFeedback;
        if (/SIDESTEP/i.test(html) && /\bYou skipped\b/i.test(html)) {
          html = html.replace(/\bYou skipped\b/i, `${escapeHtml(who)} skipped`);
        }
        fb.innerHTML = html;
      }
    } else {
      // No feedback on *this* invent — hide sticky banner from a previous seat
      fb.hidden = true;
      fb.innerHTML = "";
      fb.className = "challenge-feedback";
    }
  }
}

/**
 * Paint portrait + labels for the current challenger (always from CHALLENGE_ANGLES assets).
 */
function paintSpectatorChallengerChrome(activeName) {
  const angleId =
    state.challengeAngle ||
    state.scrutiny?.encounters?.[0]?.angleId ||
    null;
  const angle = CHALLENGE_ANGLES.find((a) => a.id === angleId);
  if (angle) {
    setChallengerVisual(angle);
    $("#challenge-angle-label").textContent = `Watching ${activeName || "player"}`;
    $("#challenge-angle-title").textContent = angle.label;
    $("#challenge-angle-sub").textContent = `${angle.subtitle} — ${angle.blurb}`;
  } else {
    setChallengerVisual(null);
  }
  if (state.challengeText) {
    const specSpeech = $("#challenge-speech");
    if (specSpeech) {
      specSpeech.innerHTML = `<p>${escapeHtml(state.challengeText).replace(
        /\n/g,
        "<br>"
      )}</p>`;
      syncReadAloud(specSpeech);
    }
  }
  if (state.challengeQuestion) {
    $("#challenge-question").textContent = state.challengeQuestion;
  }
  // Always show live defense draft + judging state for followers
  paintSpectatorDefensePanel(activeName);
  const fb = $("#challenge-feedback");
  if (!fb) return;
  if (state.challengeFeedback && !state.challengeJudging) {
    fb.hidden = false;
    fb.className = `challenge-feedback ${state.challengeVerdict || ""}`;
    let html = state.challengeFeedback;
    if (/SIDESTEP/i.test(html) && /\bYou skipped\b/i.test(html) && activeName) {
      html = html.replace(/\bYou skipped\b/i, `${escapeHtml(activeName)} skipped`);
    }
    fb.innerHTML = html;
  } else if (!state.challengeJudging) {
    fb.hidden = true;
    fb.innerHTML = "";
    fb.className = "challenge-feedback";
  }
}

/**
 * Enter Challenge screen as a read-only follower of the active player's fight.
 */
function enterChallengeAsSpectator(activeInvent, activeName) {
  state.challengeSpectator = true;
  state.challengePosePending = true;
  // Clear any local combat leftovers (own sidestep banner, own pilot bay, etc.)
  state.challengeVisionBeat = null;
  state.deployUnlocked = false;
  state.lastDeployRoll = null;
  state.challengeFeedback = "";
  const oldFb = $("#challenge-feedback");
  if (oldFb) {
    oldFb.hidden = true;
    oldFb.innerHTML = "";
    oldFb.className = "challenge-feedback";
  }
  document.body.classList.add("challenge-spectator", "challenge-pose-pending");
  applySpectatorChallengeFromChallenge(activeInvent);
  // Avoid showScreen → renderChallengeStep essay mode wiping spectator chrome:
  // set screen class directly, then paint spectator UI.
  const prevScreen = state.screen;
  state.screen = "challenge-step";
  $$(".screen").forEach((el) =>
    el.classList.toggle("active", el.id === "screen-challenge-step")
  );
  hangupVoiceOnScreenChange(prevScreen, "challenge-step");
  ensureCoInventor();
  setChallengeSideTab(state.challengeSideTab || "vision");

  const status = $("#scrutiny-status");
  if (status) {
    status.hidden = false;
    status.textContent = `Watching ${activeName || "the active seat"} face the challenge… (read-only)`;
  }
  const moves = $("#scrutiny-moves");
  if (moves) moves.hidden = false;
  const essayBtn = $("#btn-challenge-submit");
  if (essayBtn) essayBtn.hidden = true;
  const bay = $("#deploy-bay");
  if (bay) bay.hidden = true;
  // Show defend panel (read-only) so followers see the live defense draft
  hideAllModePanels();
  paintSpectatorDefensePanel(activeName);

  paintSpectatorChallengerChrome(activeName);

  if (state.scrutiny?.encounters?.[0]) {
    paintActiveEncounter();
    // paintActiveEncounter skips setScrutinyMoveMode for spectators — re-show defense
    paintSpectatorDefensePanel(activeName);
  } else if (!state.challengeText) {
    const speech = $("#challenge-speech");
    if (speech) {
      speech.innerHTML = aiPendingHtml(
        `${activeName || "Player"} is facing the challenge…`
      );
    }
    const q = $("#challenge-question");
    if (q) q.textContent = "";
  }

  // Lock combat UI after paint (paintActiveEncounter may re-enable modes)
  state.challengeSpectator = true;
  document.body.classList.add("challenge-spectator");
  paintSpectatorDefensePanel(activeName);
  renderChallengeHud();
  applyChallengeWatchOnlyLock();
  renderMpChrome();
  // No auto vision on challenge follow — was freezing the tab with data-URL churn
}

function leaveChallengeSpectatorIfNeeded(opts = {}) {
  if (!state.challengeSpectator && !opts.force) return;
  state.challengeSpectator = false;
  document.body.classList.remove("challenge-spectator");
  state.challengePosePending = false;
  challengeCombatBusy = false;
  setChallengePoseBusy(false, { judging: false });
  // Clear messy combat chrome
  hideAllModePanels();
  // Always clear spectator feedback when leaving follow — never leak "You skipped…"
  // into the next player's challenge or your workshop.
  if (opts.clearFeedback !== false) {
    state.challengeFeedback = "";
    const fb = $("#challenge-feedback");
    if (fb) {
      fb.hidden = true;
      fb.innerHTML = "";
      fb.className = "challenge-feedback";
    }
  }
  if (opts.message) flashToast(opts.message);
  if (state.screen === "challenge-step" || opts.forceWorkshop) {
    // Snap view back to your own invent (unless following deploy)
    if (!opts.keepView) {
      ensureRoomViewSeatForLocalPlayer({ forceSelf: true });
      const me = roomBridge.myId();
      if (me) roomBridge.setViewSeat(me);
    }
    if (!opts.stayOnChallenge) {
      // Avoid showScreen() in rooms — it re-triggers vision/img paths
      state.screen = "workshop";
      $$(".screen").forEach((el) =>
        el.classList.toggle("active", el.id === "screen-workshop")
      );
      if (roomBridge.isRoom()) {
        roomBridge.hydrateSoloState(state, { global: state.global });
        syncWriteSnapshotFromState();
        lastHydratedViewSeatId = roomBridge.getViewId();
        lastRoomVisionKey = "";
        renderWorkshop();
        renderMpChrome();
        applyEndTurnChrome();
        scheduleRoomVisionRefresh({ immediate: true });
        maybeNotifyMpTurnStart();
      } else {
        mpHydrateAndRender();
      }
    }
  }
}

/**
 * True when an invent is still mid Deploy (Pilot / waiting on Scale).
 * Fully fielded invents (`new_normal` / `scaled`) are *not* in deploy — callers
 * handle scale_ok events separately so spectators are not stuck read-only.
 * @param {object|null} af
 * @param {object} [evt]
 */
function activePlayerInDeploy(af, evt) {
  if (!af) return false;
  if (af.turnPhase === "scrutiny") return false;
  if (!af.challengePassed) return false;
  // Deploy arc finished — not "still deploying" (partial Scale keeps the Quest open)
  if (af.deployStage === "scaled" || af.deployStage === "new_normal") {
    return false;
  }
  // Deploy-ready or mid Pilot (pilot_ok) — follow the bay
  if (af.deployStage === "none" || af.deployStage === "pilot_ok" || af.deployStage === "pilot") {
    return true;
  }
  const events = evt?.events || [];
  return events.some((e) =>
    ["pilot_ok", "pilot_fail", "scale_fail", "challenge_pass"].includes(e?.type)
  );
}

/** Room client for outcome / patch helpers (never bare `client` in follow handlers). */
function roomClient() {
  return roomBridge.client?.() || null;
}

/**
 * After a successful Scale: full solve → evaluation; partial → unlock UI and park cleanly.
 * Fixes invent owners stuck as read-only spectators after a helper fields their invent.
 * @param {object} scaleEv scale_ok event
 * @param {object} [evt] full patch event
 * @param {string} [actorName]
 * @returns {boolean} true if handled (caller should return)
 */
function finishRoomFollowAfterScaleOk(scaleEv, evt, actorName = "Player") {
  const client = roomClient();
  const me = roomBridge.myId();
  const targetId = scaleEv?.targetSeatId || scaleEv?.seatId || null;
  const solved = Boolean(scaleEv?.solved || scaleEv?.raceOver);

  // Crisis meters first (event pressure is authoritative after Scale)
  try {
    roomBridge.hydrateSoloState(state, { global: state.global });
  } catch {
    /* ignore */
  }
  syncPressureHudFromRoom(scaleEv || null);

  // Full hold → evaluation for the whole table
  if (solved) {
    roomFollowKey = "";
    state.challengeSpectator = false;
    state.challengePosePending = false;
    challengeCombatBusy = false;
    document.body.classList.remove(
      "challenge-spectator",
      "challenge-pose-pending",
      "challenge-combat-busy"
    );
    setChallengePoseBusy(false, { judging: false });
    if (client && openRoomQuestOutcomeIfEnded(client, evt || { events: [scaleEv] })) {
      return true;
    }
    // Fallback if snapshot lag: still force outcome from the event
    if (client) {
      return openRoomQuestOutcomeIfEnded(client, {
        events: [scaleEv, { type: "quest_won", ...scaleEv }],
      });
    }
    return true;
  }

  // Partial Scale — Quest continues. Drop spectator / pose locks so buttons work again.
  roomFollowKey = "";
  state.challengeSpectator = false;
  state.challengePosePending = false;
  challengeCombatBusy = false;
  document.body.classList.remove(
    "challenge-spectator",
    "challenge-pose-pending",
    "challenge-combat-busy"
  );
  setChallengePoseBusy(false, { judging: false });

  // Prefer showing the invent that was Scaled
  if (targetId) roomBridge.setViewSeat(targetId);
  try {
    roomBridge.hydrateSoloState(state, { global: state.global });
  } catch {
    /* ignore */
  }

  const targetInv =
    (targetId && (roomBridge.invent(targetId) || clientSnapshotChallenge(targetId))) || null;
  const iAmScaler = Boolean(me && scaleEv?.seatId === me);
  const iAmOwner = Boolean(me && targetId === me);

  // Scaler (owner or helper) or invent owner: unlocked completed Deploy bay
  if ((iAmScaler || iAmOwner) && targetInv) {
    enterDeployBayInteractive(targetInv, {
      helper: iAmScaler && !iAmOwner,
      ownerName: iAmOwner ? "your invent" : actorName || "this invent",
    });
    const lead = $("#deploy-screen-lead");
    if (lead) {
      if (iAmScaler && roomBridge.isMyTurn()) {
        lead.textContent = iAmOwner
          ? `Scaled (partial). Quest improved — End turn when ready.`
          : `You Scaled their invent (partial). Quest improved — End turn when ready.`;
      } else if (iAmOwner) {
        lead.textContent =
          "Your invent scaled (partial). Quest improved — race continues. Not your turn.";
      } else {
        lead.textContent = `Scaled (partial). Quest improved — race continues.`;
      }
    }
    const fb = $("#deploy-feedback");
    if (fb) {
      fb.hidden = false;
      fb.className = "challenge-feedback pass";
      if (iAmOwner && !iAmScaler) {
        fb.innerHTML = `<strong>SCALE OK</strong> — ${escapeHtml(
          actorName
        )} Scaled your invent (partial). Shared crisis improved; Quest continues.`;
      } else {
        fb.innerHTML = `<strong>SCALE OK</strong> — New normal (partial). Shared crisis improved; Quest continues.`;
      }
    }
    applyEndTurnChrome();
    renderMpChrome();
    return true;
  }

  // Other seats that were only watching: leave Deploy follow for workshop
  leaveChallengeSpectatorIfNeeded({
    force: true,
    forceWorkshop: true,
    clearFeedback: true,
    message: `${actorName} Scaled (partial) — Quest improved. Race continues.`,
  });
  return true;
}

/**
 * Enter Deploy screen as read-only follower of Pilot/Scale.
 * @param {object} invent
 * @param {string} activeName
 * @param {object} [evt]
 */
function enterDeployAsSpectator(invent, activeName, evt) {
  // If it is *your* turn and you can field this invent, open interactive bay instead
  if (
    roomBridge.isRoom() &&
    roomBridge.isMyTurn() &&
    roomBridge.canRunDeploy?.() &&
    invent
  ) {
    enterDeployBayInteractive(invent, {
      helper: roomBridge.viewingOther?.(),
      ownerName: activeName || "this invent",
    });
    return;
  }

  state.challengeSpectator = true;
  state.challengePosePending = false;
  challengeCombatBusy = false;
  state.challengeFeedback = "";
  state.challengeVisionBeat = null;
  document.body.classList.add("challenge-spectator");
  document.body.classList.remove("challenge-pose-pending");
  applySpectatorChallengeFromChallenge(invent);
  state.challengePassed = true;
  state.deployUnlocked = true;
  state.deployStage = soloDeployStageFromChallenge(invent?.deployStage);
  if (invent?.stagedDropPool != null) state.stagedDropPool = invent.stagedDropPool;

  const prevScreen = state.screen;
  state.screen = "deploy";
  $$(".screen").forEach((el) =>
    el.classList.toggle("active", el.id === "screen-deploy")
  );
  hangupVoiceOnScreenChange(prevScreen, "deploy");

  const lead = $("#deploy-screen-lead");
  if (lead) {
    const stage =
      invent?.deployStage === "pilot_ok"
        ? "ready to Scale"
        : invent?.deployStage === "scaled" || invent?.deployStage === "new_normal"
          ? "Scaled"
          : "ready to Pilot";
    lead.textContent = `Watching ${activeName || "player"} deploy (${stage})… (read-only)`;
  }

  // Reflect last pilot/scale event in feedback
  const events = evt?.events || [];
  const lastDep = [...events]
    .reverse()
    .find((e) =>
      ["pilot_ok", "pilot_fail", "scale_ok", "scale_fail"].includes(e?.type)
    );
  const fb = $("#deploy-feedback");
  if (fb) {
    fb.hidden = false;
    if (lastDep?.type === "pilot_ok") {
      fb.className = "challenge-feedback pass";
      fb.innerHTML = `<strong>PILOT OK</strong> — ${escapeHtml(
        activeName || "Player"
      )} piloted successfully. Scale is next.`;
      state.lastDeployRoll = { stage: "pilot", ok: true };
    } else if (lastDep?.type === "pilot_fail") {
      fb.className = "challenge-feedback fail";
      fb.innerHTML = `<strong>PILOT FAILED</strong> — ${escapeHtml(
        activeName || "Player"
      )} will need to retry next turn.`;
      state.lastDeployRoll = { stage: "pilot", ok: false };
    } else if (lastDep?.type === "scale_ok") {
      fb.className = "challenge-feedback pass";
      const solved = Boolean(lastDep.solved);
      fb.innerHTML = solved
        ? `<strong>SCALE WON</strong> — ${escapeHtml(
            activeName || "Player"
          )} Scaled and held the Quest!`
        : `<strong>SCALE OK</strong> — ${escapeHtml(
            activeName || "Player"
          )} Scaled (partial). Quest improved.`;
      state.lastDeployRoll = { stage: "scale", ok: true };
    } else if (lastDep?.type === "scale_fail") {
      fb.className = "challenge-feedback fail";
      fb.innerHTML = `<strong>SCALE FAILED</strong> — ${escapeHtml(
        activeName || "Player"
      )} will need to retry next turn.`;
      state.lastDeployRoll = { stage: "scale", ok: false };
    } else {
      fb.className = "challenge-feedback pass";
      fb.innerHTML = `<strong>Deploy</strong> — ${escapeHtml(
        activeName || "Player"
      )} is fielding Pilot → Scale.`;
    }
  }

  renderDeployBay();
  renderDeployHud();
  renderMpChrome();
  applyDeployWatchOnlyLock();
}

/**
 * True when the room's active seat is mid-Challenge (scrutiny).
 * Uses invent state + optional patch events (enter_challenge / sync).
 * @param {object|null} af active invent
 * @param {object} [evt]
 */
function activePlayerInChallenge(af, evt) {
  if (af?.turnPhase === "scrutiny") return true;
  if (af?.challengeJudging) return true;
  // Any live challenge payload before challengePassed means they're fighting
  if (
    af &&
    !af.challengePassed &&
    (af.challengeSpeech ||
      af.challengeAngle ||
      af.scrutinyPublic ||
      af.challengeQuestion ||
      af.challengeAnswer)
  ) {
    // Only treat as challenge if not still pure invent (turnPhase act with empty scrutiny)
    if (af.turnPhase === "scrutiny" || af.challengeJudging || af.scrutinyPublic) return true;
  }
  const events = evt?.events || [];
  if (
    events.some(
      (e) =>
        e?.type === "enter_challenge" ||
        e?.type === "challenge_view_sync" ||
        e?.type === "challenge_pass" ||
        e?.type === "challenge_fail"
    )
  ) {
    // enter_challenge / view_sync → in challenge; pass/fail handled by caller for leave
    return events.some(
      (e) => e?.type === "enter_challenge" || e?.type === "challenge_view_sync"
    );
  }
  return false;
}

/**
 * Room: follow active player into/out of Challenge + Deploy on patches.
 * @param {object} [evt] optional patch event (used to react to enter_challenge)
 */
/** Re-entrancy + sticky follow key so we don't re-paint Challenge/Deploy every patch. */
let roomFollowBusy = false;
let roomFollowKey = "";

function roomFollowChallengePresence(evt) {
  if (!roomBridge.isRoom()) return;
  if (roomFollowBusy) return;
  roomFollowBusy = true;
  try {
    roomFollowChallengePresenceInner(evt);
  } finally {
    roomFollowBusy = false;
  }
}

function roomFollowChallengePresenceInner(evt) {
  const activeId = roomBridge.getActiveId();
  const me = roomBridge.myId();
  // Prefer mp.invents (authoritative); fall back to top-level invents on snapshot
  let af =
    (activeId && roomBridge.invent(activeId)) ||
    (activeId && clientSnapshotChallenge(activeId)) ||
    null;

  // If patch events name a seat, use that invent (enter_challenge / deploy seatId)
  const events = evt?.events || [];

  const seatEv = events.find(
    (e) =>
      e?.seatId &&
      [
        "enter_challenge",
        "challenge_view_sync",
        "challenge_pass",
        "challenge_fail",
        "pilot_ok",
        "pilot_fail",
        "scale_ok",
        "scale_fail",
      ].includes(e?.type)
  );
  if (seatEv?.seatId) {
    af =
      roomBridge.invent(seatEv.seatId) ||
      clientSnapshotChallenge(seatEv.seatId) ||
      af;
  }
  if (seatEv?.targetSeatId) {
    // Deploy on another's invent — bay reflects the invent being fielded
    const tf =
      roomBridge.invent(seatEv.targetSeatId) || clientSnapshotChallenge(seatEv.targetSeatId);
    if (
      tf &&
      ["pilot_ok", "pilot_fail", "scale_ok", "scale_fail"].includes(seatEv.type)
    ) {
      af = { ...tf, _actorId: seatEv.seatId };
    }
  }

  const followId = seatEv?.seatId || activeId;
  const activeName =
    roomBridge.seatSummaries?.()?.find((s) => s.id === followId)?.displayName ||
    roomBridge.activeSeat()?.displayName ||
    "Player";

  // —— Owner reopened invent ("Back to invent"): leave Deploy, show Invent workshop ——
  // Must run before deploy-follow / mid-pose early returns so helpers aren't stuck on Deploy.
  const reopenEv = events.find((e) => e?.type === "reopen_invent");
  if (reopenEv) {
    const targetId = reopenEv.targetSeatId || reopenEv.seatId;
    if (targetId && roomBridge.getViewId() === targetId) {
      roomFollowKey = "";
      try {
        roomBridge.hydrateSoloState(state, { global: state.global });
      } catch {
        /* ignore */
      }
      openWorkshopForViewedInvent(roomBridge);
      const who =
        roomBridge.seatSummaries?.()?.find((s) => s.id === targetId)?.displayName ||
        "Player";
      flashToast(
        targetId === me
          ? "Invent reopened for rework — Challenge & Pilot cleared."
          : `${who} reopened their invent — unlocked for edits and layering.`
      );
      return;
    }
  }

  // —— Scale completed (any seat): evaluation on full hold, unlock on partial ——
  const scaleOkEv = events.find((e) => e?.type === "scale_ok");
  if (scaleOkEv) {
    const whoScale =
      roomBridge.seatSummaries?.()?.find((s) => s.id === scaleOkEv.seatId)
        ?.displayName || activeName;
    handleRoomDeployEvents(events, whoScale, {
      self: Boolean(me && scaleOkEv.seatId === me),
    });
    if (finishRoomFollowAfterScaleOk(scaleOkEv, evt, whoScale)) return;
  }

  // Active player mid-pose / own turn: surface deploy toasts; still open evaluation on win
  if (
    me &&
    followId === me &&
    roomBridge.isMyTurn() &&
    !state.challengeSpectator
  ) {
    handleRoomDeployEvents(events, activeName, { self: true });
    const c = roomClient();
    if (c && openRoomQuestOutcomeIfEnded(c, evt)) return;
    return;
  }

  // —— Challenge fail / messy exit for spectators ——
  const failedHard = events.some(
    (e) =>
      e?.type === "challenge_fail" ||
      (e?.type === "challenge_view_sync" && e?.verdict === "fail")
  );
  // Fail is also indicated by invent leaving scrutiny without pass
  const forgeFailed =
    af &&
    af.turnPhase !== "scrutiny" &&
    !af.challengePassed &&
    (af.challengeVerdict === "fail" ||
      (state.challengeSpectator && events.some((e) => e?.type === "end_turn")));

  if (state.challengeSpectator && (failedHard || forgeFailed) && !activePlayerInDeploy(af, evt)) {
    leaveChallengeSpectatorIfNeeded({
      force: true,
      forceWorkshop: true,
      clearFeedback: true,
      message: `${activeName} did not clear Challenge — invent stays locked (only they can Face again or Reopen). Back to your workshop.`,
    });
    return;
  }

  const activeInChallenge = activePlayerInChallenge(af, evt);

  // Active (or event seat) is in challenge → other clients open Challenge read-only
  if (activeInChallenge && me && followId && followId !== me) {
    const chKey = `challenge:${followId}`;
    roomBridge.setViewSeat(followId);
    const live = roomBridge.invent(followId) || clientSnapshotChallenge(followId) || af;
    applySpectatorChallengeFromChallenge(live);
    try {
      roomBridge.hydrateSoloState(state, { global: state.global });
    } catch {
      /* ignore */
    }
    applySpectatorChallengeFromChallenge(roomBridge.invent(followId) || live);

    if (state.screen !== "challenge-step" || !state.challengeSpectator) {
      roomFollowKey = chKey;
      enterChallengeAsSpectator(roomBridge.invent(followId) || live || {}, activeName);
      flashToast(`Watching ${activeName} on Challenge`);
    } else {
      // Already on challenge follow — paint only, no vision / full remount
      roomFollowKey = chKey;
      state.challengeSpectator = true;
      document.body.classList.add("challenge-spectator");
      paintSpectatorChallengerChrome(activeName);
      if (state.scrutiny?.encounters?.length) {
        paintActiveEncounter();
      }
      paintSpectatorDefensePanel(activeName);
      renderChallengeHud();
      applyChallengeWatchOnlyLock();
    }
    ensureChallengeScreenVisible();
    return;
  }

  // —— Deploy follow (Pilot / Scale) ——
  // Fielded invent = target of helper Pilot/Scale, else active seat's invent
  const fieldedId =
    seatEv?.targetSeatId ||
    (events.find((e) => e?.targetSeatId)?.targetSeatId) ||
    activeId;
  const fieldedChallenge =
    (fieldedId && (roomBridge.invent(fieldedId) || clientSnapshotChallenge(fieldedId))) || af;
  const myInventBeingFielded =
    Boolean(me && fieldedId === me && activeId && activeId !== me);
  // Mid deploy only (not already fielded). scale_ok handled above.
  const inDeploy =
    activePlayerInDeploy(fieldedChallenge, evt) ||
    events.some((e) =>
      ["pilot_ok", "pilot_fail", "scale_fail"].includes(e?.type)
    );

  // Follow when: (a) someone else is active and deploying, or
  // (b) someone else is piloting/scaling *my* invent (I should watch even if I stayed on Pilot UI)
  if (inDeploy && me && activeId && activeId !== me) {
    const targetId = fieldedId || activeId;
    const who =
      roomBridge.seatSummaries?.()?.find((s) => s.id === activeId)?.displayName ||
      activeName;
    const stageKey = `${targetId}|${fieldedChallenge?.deployStage || "none"}|${activeId}`;
    // Already watching this deploy bay — light update only (full re-enter froze tabs)
    if (
      state.challengeSpectator &&
      state.screen === "deploy" &&
      roomFollowKey === `deploy:${stageKey}`
    ) {
      if (events.some((e) =>
        ["pilot_ok", "pilot_fail", "scale_fail"].includes(e?.type)
      )) {
        handleRoomDeployEvents(events, who, { self: false });
        renderDeployBay();
        renderDeployHud();
      }
      return;
    }
    roomFollowKey = `deploy:${stageKey}`;
    roomBridge.setViewSeat(targetId);
    const live =
      roomBridge.invent(targetId) ||
      clientSnapshotChallenge(targetId) ||
      fieldedChallenge ||
      af;
    try {
      roomBridge.hydrateSoloState(state, { global: state.global });
    } catch {
      /* ignore */
    }
    const label = myInventBeingFielded
      ? `Watching ${who} field *your* invent`
      : `Watching ${who} deploy`;
    const firstEnter = !state.challengeSpectator || state.screen !== "deploy";
    enterDeployAsSpectator(live || {}, who, evt);
    if (firstEnter) flashToast(label);
    handleRoomDeployEvents(events, who, { self: false });
    ensureDeployScreenVisible();
    return;
  }

  // Left on Challenge/Deploy after ending turn (not following someone else).
  // Deploy-ready invents stay on Deploy until Abandon / seat change.
  // Already-scaled invents: unlock and show completed bay (or workshop).
  if (
    me &&
    activeId &&
    activeId !== me &&
    isChallengeOrDeployScreen() &&
    !activePlayerInChallenge(af, evt)
  ) {
    const myChallenge = roomBridge.invent(me) || clientSnapshotChallenge(me);
    const myFielded =
      myChallenge &&
      (myChallenge.deployStage === "new_normal" || myChallenge.deployStage === "scaled");
    if (myFielded) {
      // Own invent already Scaled — drop any sticky spectator locks, show completed bay
      state.challengeSpectator = false;
      state.challengePosePending = false;
      challengeCombatBusy = false;
      document.body.classList.remove(
        "challenge-spectator",
        "challenge-pose-pending",
        "challenge-combat-busy"
      );
      setChallengePoseBusy(false, { judging: false });
      roomBridge.setViewSeat(me);
      try {
        roomBridge.hydrateSoloState(state, { global: state.global });
      } catch {
        /* ignore */
      }
      enterDeployBayInteractive(myChallenge, { helper: false, ownerName: "your invent" });
      const lead = $("#deploy-screen-lead");
      if (lead) {
        lead.textContent =
          "Your invent already scaled. Quest may still be open — not your turn.";
      }
      return;
    }
    if (!state.challengeSpectator && myChallenge && activePlayerInDeploy(myChallenge, evt)) {
      // Keep owner on Deploy for their locked invent (Pilot/Scale disabled until their turn)
      roomBridge.setViewSeat(me);
      try {
        roomBridge.hydrateSoloState(state, { global: state.global });
      } catch {
        /* ignore */
      }
      enterDeployBayInteractive(myChallenge, { helper: false, ownerName: "your invent" });
      const lead = $("#deploy-screen-lead");
      if (lead) {
        lead.textContent =
          "Not your turn — your invent stays on Deploy. Others may Pilot/Scale it on their turns.";
      }
      return;
    }
    if (!state.challengeSpectator) {
      // Wipe own sidestep / pilot chrome so it cannot stick on the next follow
      state.challengeFeedback = "";
      state.challengeVisionBeat = null;
      const fb = $("#challenge-feedback");
      if (fb) {
        fb.hidden = true;
        fb.innerHTML = "";
      }
      flashToast("Not your turn — back to workshop. You'll follow if someone fields your invent.");
      state.screen = "workshop";
      $$(".screen").forEach((el) =>
        el.classList.toggle("active", el.id === "screen-workshop")
      );
      const mid = roomBridge.myId();
      if (mid) roomBridge.setViewSeat(mid);
      roomBridge.hydrateSoloState(state, { global: state.global });
      renderWorkshop();
      renderMpChrome();
      applyEndTurnChrome();
      return;
    }
  }

  // Challenge/deploy finished → spectators return to workshop
  if (state.challengeSpectator) {
    const stillChallenge =
      (af && af.turnPhase === "scrutiny" && followId && followId !== me) ||
      events.some((e) => e?.type === "enter_challenge" || e?.type === "challenge_view_sync");
    const stillDeploy =
      activePlayerInDeploy(fieldedChallenge, evt) && activeId !== me;
    if (stillChallenge || stillDeploy) return;
    leaveChallengeSpectatorIfNeeded({
      force: true,
      forceWorkshop: true,
      clearFeedback: true,
    });
  }

  // Actor-local: also toast deploy results on patch (room path has no local roll UI)
  if (me && activeId === me) {
    handleRoomDeployEvents(events, activeName, { self: true });
  }
}

function ensureChallengeScreenVisible() {
  const ch = document.getElementById("screen-challenge-step");
  const ws = document.getElementById("screen-workshop");
  const dep = document.getElementById("screen-deploy");
  const prevScreen = state.screen;
  if (ch) {
    ch.classList.add("active");
    state.screen = "challenge-step";
  }
  if (ws) ws.classList.remove("active");
  if (dep) dep.classList.remove("active");
  hangupVoiceOnScreenChange(prevScreen, "challenge-step");
}

/**
 * Surface Pilot/Scale outcomes from room patches (actor + spectators).
 * @param {object[]} events
 * @param {string} activeName
 * @param {{ self?: boolean }} [opts]
 */
function handleRoomDeployEvents(events, activeName, opts = {}) {
  if (!events?.length) return;
  const deployEv = events.some((e) =>
    ["pilot_ok", "pilot_fail", "scale_ok", "scale_fail"].includes(e?.type)
  );
  if (deployEv) {
    try {
      roomBridge.hydrateSoloState(state, { global: state.global });
    } catch {
      /* ignore */
    }
    // Prefer pressure from scale_ok event if present
    const scaleEv = events.find((e) => e?.type === "scale_ok" && e.pressure);
    syncPressureHudFromRoom(scaleEv || null);
  }
  for (const e of events) {
    if (e.type === "pilot_ok") {
      state.lastDeployRoll = { stage: "pilot", ok: true, pct: e.pct, level: e.level };
      if (e.dropPool != null) state.stagedDropPool = e.dropPool;
      flashToast(
        opts.self
          ? "Pilot succeeded · Scale ready"
          : `${activeName} piloted successfully · Scale ready`
      );
      renderDeployBay();
      if (state.screen === "deploy") renderDeployHud();
      else renderChallengeHud();
      refreshAllPressureHuds();
    } else if (e.type === "pilot_fail") {
      state.lastDeployRoll = { stage: "pilot", ok: false, pct: e.pct, level: e.level };
      flashToast(
        opts.self
          ? "Pilot failed — retry next turn"
          : `${activeName}'s Pilot failed`
      );
      renderDeployBay();
      if (state.screen === "deploy") renderDeployHud();
      else renderChallengeHud();
    } else if (e.type === "scale_ok") {
      state.lastDeployRoll = { stage: "scale", ok: true, pct: e.pct, level: e.level };
      state.deployStage =
        e.deployStage === "new_normal" || e.solved || e.raceOver
          ? "new_normal"
          : "scale";
      // Authoritative crisis board from event (fallback: snapshot)
      syncPressureHudFromRoom(e);
      const drop = e.drop != null ? e.drop : 0;
      if (e.solved || e.raceOver) {
        flashToast(
          opts.self
            ? `Scale → New normal · crisis −${drop} · Quest held — complete!`
            : `${activeName} Scaled → New normal and held the Quest — complete!`
        );
        const client = roomBridge.client?.();
        if (client) openRoomQuestOutcomeIfEnded(client, { events });
      } else {
        flashToast(
          opts.self
            ? `Scale → New normal · crisis −${drop} · Quest continues — help others or End turn`
            : `${activeName} Scaled → New normal (partial) · crisis −${drop}`
        );
        renderDeployBay();
        if (state.screen === "deploy") renderDeployHud();
        else if (state.screen === "workshop") {
          renderWorkshop();
          renderHud();
        } else renderChallengeHud();
        refreshAllPressureHuds();
      }
    } else if (e.type === "scale_fail") {
      state.lastDeployRoll = { stage: "scale", ok: false, pct: e.pct, level: e.level };
      flashToast(
        opts.self ? "Scale failed — retry next turn" : `${activeName}'s Scale failed`
      );
      renderDeployBay();
      if (state.screen === "deploy") renderDeployHud();
      else renderChallengeHud();
    }
  }
}

/** Read a invent from the raw room client snapshot (fallback). */
function clientSnapshotChallenge(seatId) {
  try {
    const snap = roomBridge.client?.()?.snapshot;
    return snap?.mp?.invents?.[seatId] || snap?.invents?.[seatId] || null;
  } catch {
    return null;
  }
}

async function coachChallenge(mode, userText) {
  if (GAME.decisionsApiOnly) return;
  if (state.aiBusy) return;
  if (isChallengeSpectator()) {
    flashToast("You're watching — only the active seat can use AI help.");
    return;
  }
  if (isChallengePosePending()) {
    flashToast("Wait for the challenger to finish loading.");
    return;
  }
  if (!state.challengeQuestion && !state.challengeText) {
    flashToast("Wait for the challenge to load first.");
    return;
  }
  // Thinking & coaching with AI is always free (0 Moves).
  state.aiBusy = true;
  setChallengeHelpBusy(true);
  const pendingLabel =
    mode === "draft-challenge" ? "Drafting an answer…" : "Coaching…";
  showChallengeCoach(aiPendingHtml(pendingLabel));
  try {
    const data = await apiCoInvent(mode, userText || "[Help with challenge]", {
      challengeAngle: state.challengeAngle,
      challengeSpeech: state.challengeText,
      challengeQuestion: state.challengeQuestion,
      playerAnswer: $("#challenge-answer")?.value || "",
    });
    const msg = escapeHtml(data.message || "Here's help.").replace(/\n/g, "<br>");
    let html = `<div>${msg}</div>`;
    if (data.draftAnswer) {
      const draft = String(data.draftAnswer).trim();
      html += `<div class="draft-block"><strong>Draft answer</strong><p>${escapeHtml(draft).replace(
        /\n/g,
        "<br>"
      )}</p><div class="draft-actions"><button type="button" class="btn btn-primary btn-sm" id="btn-apply-draft">Use this draft</button></div></div>`;
      const panel = $("#challenge-coach-panel");
      if (panel) panel.dataset.draft = draft;
    }
    showChallengeCoach(html);
  } catch (e) {
    const angle = CHALLENGE_ANGLES.find((a) => a.id === state.challengeAngle) || CHALLENGE_ANGLES[0];
    const place = state.mission?.place || "this place";
    const name = state.inventionName || "your invention";
    if (mode === "draft-challenge") {
      const draft =
        angle.id === "nature"
          ? `In ${place}, ${name} fails first on overload or waste without caps. We meter energy/materials, monitor, and degrade safely in extremes.`
          : angle.id === "ethicist"
            ? `In ${place}, ${name} creates a real ethical tension about who is exposed or left out. We name both sides, refuse one hard line (e.g. no coercive enrollment), and keep a human review path.`
            : angle.id === "stakeholder"
              ? `In ${place}, adoption needs a named official and payer for year-1 and year-5 costs, a permit path, and a free tier so low-income users aren't priced out.`
              : `In ${place}, freeriders would skip ${name}. We make participation default for covered blocks, publish compliance, and tie a small shared fee/reward to verified use.`;
      const panel = $("#challenge-coach-panel");
      if (panel) panel.dataset.draft = draft;
      showChallengeCoach(
        `<div>Draft for this ${angle.label} attack — edit before submit.</div><div class="draft-block"><strong>Draft answer</strong><p>${escapeHtml(
          draft
        )}</p><div class="draft-actions"><button type="button" class="btn btn-primary btn-sm" id="btn-apply-draft">Use this draft</button></div></div>`
      );
    } else {
      showChallengeCoach(
        `<div><strong>${angle.label} coaching</strong><br/>${escapeHtml(
          angle.blurb
        )}<br/><br/>• Answer the exact question asked.<br/>• Name a concrete actor, cost, or physical limit in ${escapeHtml(
          place
        )}.<br/>• Tie the fix to your stack and invention name.<br/>• One clear safeguard beats vague hope.</div>`
      );
    }
  } finally {
    state.aiBusy = false;
    setChallengeHelpBusy(false);
    renderChallengeHud();
  }
}

async function submitChallengeAnswer() {
  if (blockIfMpTurnGate("submitting a defense")) return;
  // Combat defend vs essay answer use the same button; combat still needs owner mid-fight
  if (scrutinyCombatEnabled() && state.scrutiny) {
    if (!canFightChallengeCombat()) {
      lockChallengeCombatChrome();
      flashToast("Only the invent owner can submit a defense mid-Challenge.");
      return;
    }
  } else if (!canFightChallengeCombat() && state.screen === "challenge-step") {
    // Essay: allow solo / owner on challenge screen even if phase flags lag
    if (mpBridge() && !mpBridge().isMyTurn?.()) {
      flashToast("Only the invent owner can submit an answer mid-Challenge.");
      return;
    }
  } else if (!canFightChallengeCombat()) {
    lockChallengeCombatChrome();
    flashToast("Only the invent owner can submit a defense mid-Challenge.");
    return;
  }
  if (challengeCombatBusy) {
    flashToast("Wait — defense is still being evaluated.");
    return;
  }
  if (scrutinyCombatEnabled() && state.scrutiny) {
    await scrutinyArgue();
    return;
  }
  flashToast("Wait for the challenger to finish loading.");
}

function currentDeployFieldCost(techs = selectedTechs()) {
  return deployActionCost(techs, { will: state.will ?? 0 });
}

function currentScaleCost(techs = selectedTechs()) {
  return scaleActionCost(techs, { will: state.will ?? 0 });
}

function resetDeployBayState() {
  state.deployUnlocked = false;
  state.deployStage = "none";
  state.stagedDropPool = 0;
  state.stagedDropRemaining = 0;
  state.dropPilotApplied = 0;
  state.dropScaleApplied = 0;
  state.dropNewNormalApplied = 0;
  state.stagedDropParts = null;
  state.deployFieldPaid = false;
  state.lastDeployRoll = null;
}

function computeCurrentDropInfo() {
  const techs = selectedTechs();
  const domains = domainsInStack(techs);
  const pairs = computeSynergies(techs);
  return {
    techs,
    domains,
    pairs,
    dropInfo: computeDeployDrop({
      techs,
      domains,
      pairs,
      inventionHow: state.inventionHow,
      inventionImpact: state.inventionImpact,
      challengeVerdict: state.challengeVerdict,
      challengeAnswer: state.challengeAnswer,
      suggested: state.mission?.suggested || [],
      will: state.will,
      budgetWill: budgetWillEnabled(),
    }),
  };
}

/** Freeze crisis relief pool and open **Deploy screen** after challenge clear. */
function unlockDeployBay() {
  if (isChallengeSpectator()) return;
  if (!bothStoryFacesReady()) {
    state.challengePassed = false;
    state.deployUnlocked = false;
    flashToast("Finish both story faces (how it works + everyday life) before Deploy.");
    return;
  }
  state.challengePassed = true;
  state.challengeSpectator = false;
  state.challengePosePending = false;
  document.body.classList.remove("challenge-pose-pending", "challenge-spectator");

  // Online room: tell server the challenge cleared (verdict from local UI) FIRST
  // so rehydrate sees challengePassed and keeps Deploy open
  if (roomBridge.isRoom() && roomBridge.isMyTurn()) {
    try {
      roomBridge.send({
        type: "submit_challenge",
        payload: {
          answer: state.challengeAnswer || "Challenge cleared in scrutiny combat.",
          verdict: state.challengeVerdict || "pass",
          clearMode: state.challengeClearMode || "defend",
          sidestep: state.challengeClearMode === "sidestep",
          force: true,
        },
      });
    } catch (e) {
      flashToast(e.message || "Could not sync challenge pass");
    }
  }

  const b = mpBridge();
  const inv =
    (b?.getViewId && b.invent?.(b.getViewId())) ||
    (roomBridge.isRoom() && roomBridge.invent?.(roomBridge.getViewId())) ||
    null;

  if (!state.deployUnlocked) {
    state.deployUnlocked = true;
    state.turnPhase = "between_stages";
    const { dropInfo } = computeCurrentDropInfo();
    const frozen = freezeStagedDropPool(dropInfo.drop);
    state.stagedDropPool = frozen.stagedDropPool;
    state.stagedDropRemaining = frozen.stagedDropRemaining;
    state.dropPilotApplied = 0;
    state.dropScaleApplied = 0;
    state.dropNewNormalApplied = 0;
    state.deployStage = "none";
    state.deployFieldPaid = false;
    state.stagedDropParts = dropInfo.parts;
    state.lastNews = `Challenge cleared · Deploy open. Crisis relief pool frozen at −${state.stagedDropPool} (Pilot → Scale → New normal).`;
  } else {
    state.turnPhase = "between_stages";
  }

  // Leave Challenge combat screen entirely — Deploy is its own phase
  enterDeployBayInteractive(inv, {
    helper: Boolean(b?.viewingOther?.()),
    ownerName: b?.viewingOther?.() ? "this invent" : "your invent",
  });
  flashToast("Challenge cleared — Deploy: Pilot → Scale.");
}

function nextDeployStageAction() {
  if (!state.deployUnlocked) return null;
  // After successful Scale we auto-finish New normal — no separate button
  if (state.deployStage === "none") return "pilot";
  if (state.deployStage === "pilot") return "scale";
  return null;
}

function updateDeployButtonCost() {
  // Keep bay paint in sync for both staged Workshop and single-field Spark
  if (state.deployUnlocked && state.challengePassed) {
    renderDeployBay();
  }
}

/**
 * Paint deploy bay: staged Pilot/Scale (Workshop) or one Field it (Spark / deployStages off).
 */
function renderDeployBay() {
  const bay = $("#deploy-bay");
  if (!bay) return;
  if (!state.deployUnlocked || !state.challengePassed) {
    bay.hidden = true;
    return;
  }
  bay.hidden = false;

  const pills = bay.querySelector(".deploy-stage-pills");
  const title = bay.querySelector(".deploy-bay-title");
  const status = $("#deploy-bay-status");
  const primary = $("#btn-deploy-stage-primary");
  const backInvent = $("#btn-deploy-back-invent");
  const lead = $("#deploy-screen-lead");
  const b = mpBridge();
  const canField =
    !state.challengeSpectator && (!b || Boolean(b.canRunDeploy?.()));

  if (pills) {
    pills.hidden = false;
    pills.removeAttribute("hidden");
  }
  if (title) title.textContent = "Deploy bay";
  if (lead) {
    lead.textContent =
      "Challenge cleared. Field this invent: Pilot, then Scale to update the shared crisis.";
  }

  const next = nextDeployStageAction();
  const feas = assessFeasibility();
  $$(".deploy-stage-pill", bay).forEach((pill) => {
    pill.hidden = false;
    const id = pill.dataset.stage;
    const done =
      (id === "pilot" && ["pilot", "scale", "new_normal"].includes(state.deployStage)) ||
      (id === "scale" && ["scale", "new_normal"].includes(state.deployStage)) ||
      (id === "new_normal" && state.deployStage === "new_normal");
    const active =
      (next === "pilot" && id === "pilot") ||
      (next === "scale" && id === "scale") ||
      (state.deployStage === "scale" && id === "new_normal");
    pill.classList.toggle("is-done", done);
    pill.classList.toggle("is-active", Boolean(active && !done));
  });

  const remaining = state.stagedDropRemaining ?? 0;
  const pool = state.stagedDropPool ?? 0;
  const fieldCost = currentDeployFieldCost();
  const scaleCost = currentScaleCost();
  const pilotBits = [];
  if (apEnabled() && (fieldCost.ap || 0) > 0) pilotBits.push(`${fieldCost.ap} Move`);
  const scaleBits = [];
  if (apEnabled() && (scaleCost.ap || 0) > 0) scaleBits.push(`${scaleCost.ap} Move`);

  if (status) {
    const last = state.lastDeployRoll;
    const lastLine =
      last && last.ok === false
        ? last.stage === "scale"
          ? " Last Scale failed — not a win; retry or rework."
          : " Last Pilot failed — retry next turn or rework."
        : last && last.ok
          ? last.stage === "scale"
            ? " Last Scale succeeded."
            : " Last Pilot succeeded."
          : "";
    if (next === "pilot") {
      const pilotAmt = Math.min(remaining, Math.max(1, Math.ceil(pool / 2)) || 0);
      status.textContent =
        `Try Pilot (~${feas.pilotChancePct}% — timing, story, local fit, stack). ` +
        `Local try: success drops −${pilotAmt} crisis.${
          pilotBits.length ? ` Cost: ${pilotBits.join(" · ")}.` : ""
        }${lastLine}`;
    } else if (next === "scale") {
      status.textContent =
        `Pilot landed (−${state.dropPilotApplied}). Try Scale (~${feas.scaleChancePct}% — Scale + Sustainable). ` +
        `Success spends remaining −${remaining} and reaches New normal. ` +
        `Weak on Sustainable if you only shelter people and never touch why the crisis keeps happening.${
          scaleBits.length ? ` Cost: ${scaleBits.join(" · ")}.` : ""
        }${lastLine}`;
    } else {
      // Scaled invent — multiplayer race may still continue if place not fully held
      const raceOpen =
        roomBridge.isRoom() &&
        (roomBridge.client?.()?.snapshot?.place?.status === "playing" ||
          roomBridge.client?.()?.snapshot?.mp?.place?.status === "playing" ||
          roomBridge.client?.()?.snapshot?.phase === "playing");
      status.textContent = raceOpen
        ? `This invent scaled.${lastLine} Shared crisis improved — race continues until the place is held.`
        : `Deploy complete.${lastLine}`;
    }
  }

  if (primary) {
    if (next === "pilot") {
      primary.hidden = false;
      primary.disabled = !canField;
      primary.textContent = pilotBits.length
        ? `Try Pilot (${pilotBits.join(" · ")}) →`
        : "Try Pilot →";
      primary.title = !canField
        ? state.challengeSpectator
          ? "Read-only — watching the active seat"
          : "Not your turn to Pilot this invent"
        : `About ${feas.pilotChancePct}% chance (local feasibility). Succeeds or fails.`;
    } else if (next === "scale") {
      primary.hidden = false;
      primary.disabled = !canField;
      primary.textContent = scaleBits.length
        ? `Try Scale (${scaleBits.join(" · ")}) →`
        : "Try Scale →";
      primary.title = !canField
        ? state.challengeSpectator
          ? "Read-only — watching the active seat"
          : "Not your turn to Scale this invent"
        : `About ${feas.scaleChancePct}% chance (Scale + Sustainable). Success → New normal.`;
    } else {
      primary.hidden = true;
    }
  }

  if (backInvent) {
    // Legacy control removed from Deploy screen; keep no-op safe
    backInvent.hidden = true;
  }
  updateDeployFooterButtons();
}

/** Paint Deploy screen (bay + HUD + MP chrome). */
function renderDeployScreen() {
  renderDeployHud();
  if (state.deployUnlocked && state.challengePassed) {
    renderDeployBay();
  }
  renderMpChrome();
  applyEndTurnChrome();
  applyDeployWatchOnlyLock();
  updateMissionStepPills();
}

/** Deploy top bar (mirror of Challenge HUD, separate ids). */
function renderDeployHud() {
  const yearEl = $("#dep-hud-year");
  if (!yearEl) return;
  yearEl.textContent = String(state.year);
  yearEl.title = "Click for year foresight (capabilities & predictions)";
  const waitsBit = state.waits ? ` · waits ${state.waits}` : "";
  const turnEl = $("#dep-hud-turn");
  if (turnEl) {
    const mp = Boolean(mpBridge() || state.mp);
    turnEl.textContent = mp
      ? `Invent${waitsBit} · R${state.turn || 1} · fail ${state.mission?.collapseYear ?? ""}`.trim()
      : `Turn ${state.turn}${waitsBit}`;
  }
  paintResourceChips("dep-");
  const apEl = $("#dep-hud-ap");
  if (apEl && apEnabled()) {
    apEl.title = "Moves left this turn. Pilot and Scale each use 1 Move.";
  }
  const budgetEl = $("#dep-hud-budget");
  if (budgetEl && budgetWillEnabled()) {
    budgetEl.title = "Available Budget capacity across your active pathways.";
  }
  const willEl = $("#dep-hud-will");
  if (willEl && budgetWillEnabled()) {
    willEl.title = "Available Goodwill capacity.";
  }
  syncEconomyChromeVisibility();
  paintHudPressureMeters($("#dep-hud-pressure"));
  applyEndTurnChrome();
  updateEndTurnButton();
  updateDeployFooterButtons();
  updateMissionStepPills();
}

function setDeploySideTab() {
  state.deploySideTab = "vision";
  const vis = $("#side-deploy-vision");
  const co = $("#side-deploy-coinventor");
  if (vis) vis.hidden = false;
  if (co) co.hidden = false;
  ensureCoInventor();
}

function ensureDeployScreenVisible() {
  const dep = document.getElementById("screen-deploy");
  const ws = document.getElementById("screen-workshop");
  const ch = document.getElementById("screen-challenge-step");
  const prevScreen = state.screen;
  if (dep) {
    dep.classList.add("active");
    state.screen = "deploy";
  }
  if (ws) ws.classList.remove("active");
  if (ch) ch.classList.remove("active");
  hangupVoiceOnScreenChange(prevScreen, "deploy");
  setDeploySideTab();
}

/** Pay Pilot fielding each attempt (fail still spends — retry costs again). */
function payPilotAttempt() {
  const techs = selectedTechs();
  const fieldCost = currentDeployFieldCost(techs);
  if (!apEnabled() && !budgetWillEnabled()) {
    return { ok: true, fieldCost };
  }
  const pay = dispatchSim("deploy", {
    apCost: apEnabled() ? fieldCost.ap : 0,
    budgetCost: budgetWillEnabled() ? fieldCost.budget : 0,
  });
  if (!pay.ok) {
    if (pay.error === "no_ap") {
      flashToast("No Moves left to try Pilot — end your turn, then try again.", { resource: "ap" });
    } else if (pay.error === "no_budget") {
      flashToast(`Need ${fieldCost.budget} Budget to try Pilot (you have ${state.budget ?? 0}).`, {
        resource: "budget",
      });
    } else {
      flashToast("Cannot field Pilot right now.");
    }
    return { ok: false, fieldCost };
  }
  renderChallengeHud();
  return { ok: true, fieldCost };
}

/** Pay Scale attempt: 1 Move. */
function payScaleAttempt() {
  const techs = selectedTechs();
  const cost = currentScaleCost(techs);
  if (apEnabled() && (state.ap ?? 0) < cost.ap) {
    flashToast("No Moves left to try Scale — end your turn first.", { resource: "ap" });
    return { ok: false, cost };
  }
  if (budgetWillEnabled()) {
    if ((state.budget ?? 0) < cost.budget) {
      flashToast(`Need ${cost.budget} Budget to try Scale (you have ${state.budget ?? 0}).`, {
        resource: "budget",
      });
      return { ok: false, cost };
    }
    if ((state.will ?? 0) < cost.will) {
      flashToast(`Need ${cost.will} Goodwill to try Scale (you have ${state.will ?? 0}). Lobby first.`, {
        resource: "will",
      });
      return { ok: false, cost };
    }
  }
  if (apEnabled() || budgetWillEnabled()) {
    const pay = dispatchSim("deploy", {
      apCost: apEnabled() ? cost.ap : 0,
      budgetCost: budgetWillEnabled() ? cost.budget : 0,
    });
    if (!pay.ok) {
      if (pay.error === "no_ap") flashToast("No Moves left to try Scale.", { resource: "ap" });
      else if (pay.error === "no_budget")
        flashToast("Not enough Budget for Scale.", { resource: "budget" });
      else flashToast("Cannot scale right now.");
      return { ok: false, cost };
    }
    if (budgetWillEnabled() && cost.will > 0) {
      state.will = Math.max(0, (state.will ?? 0) - cost.will);
    }
  }
  renderChallengeHud();
  return { ok: true, cost };
}

function snapshotTimingAtDeploy() {
  const techs = selectedTechs();
  const key = timingCacheKey();
  const timingSnap =
    GAME.decisionsApiOnly && state.aiTiming?.forKey === key && state.aiTiming.error
      ? "red"
      : state.aiTiming?.level && state.aiTiming?.forKey === key
        ? state.aiTiming.level
        : missionLocalTiming(state.inventionHow, techs, state.year).level;
  state.timingLevelAtDeploy = timingSnap;
  return timingSnap;
}

function logFieldAttempt(stage, outcome, detail) {
  const label = stage === "scale" ? "Scale" : "Pilot";
  const title =
    outcome === "ok" ? `${label} succeeded` : outcome === "fail" ? `${label} failed` : `Tried ${label}`;
  const tone = outcome === "ok" ? "green" : outcome === "fail" ? "red" : "neutral";
  appendCaptainLog({
    kind: "action",
    title,
    detail: String(detail || "").trim(),
    tone,
  });
}

function attemptDeployStage(stage) {
  if (blockIfMpTurnGate(stage === "pilot" ? "Pilot" : "Scale")) return;
  if (!state.challengePassed || !state.deployUnlocked) {
    flashToast("Clear the challenge first.");
    return;
  }
  // Multiplayer: invent locked after Challenge; active player may Pilot/Scale
  const b = mpBridge();
  if (b && !b.canRunDeploy?.()) {
    flashToast("Not your turn to Pilot/Scale this invent (or retry locked this seat-turn).");
    return;
  }
  // Online room: server rolls Pilot/Scale on the *viewed* invent (helper pays AP + capital)
  if (roomBridge.isRoom()) {
    try {
      const feas = assessFeasibility();
      const targetSeatId = roomBridge.getViewId() || roomBridge.myId();
      // Pre-check local resources so we don't send a doomed action
      if (roomBridge.isRoom()) syncRoomResourcesFromSnapshot();
      const techs = selectedTechs();
      if (stage === "pilot") {
        const c = currentDeployFieldCost(techs);
        const apCost = Number.isFinite(c.ap) ? Math.max(0, c.ap) : 0;
        if (apEnabled() && apCost > 0 && getSpendableAp() < apCost) {
          flashToast("No Moves left to try Pilot — end your turn, then try again.", {
            resource: "ap",
          });
          return;
        }
        if (budgetWillEnabled() && (state.budget ?? 0) < c.budget) {
          flashToast(`Need ${c.budget} Budget to try Pilot.`, { resource: "budget" });
          return;
        }
        if (apEnabled()) {
          if (apCost > 0) {
            state.ap = Math.max(0, getSpendableAp() - apCost);
            state.apSpentThisTurn = (state.apSpentThisTurn || 0) + apCost;
          } else {
            state.apSpentThisTurn = Math.max(state.apSpentThisTurn || 0, 1);
          }
        }
        if (budgetWillEnabled()) state.budget = Math.max(0, (state.budget ?? 0) - c.budget);
      } else {
        const c = currentScaleCost(techs);
        const apCost = Number.isFinite(c.ap) ? Math.max(0, c.ap) : 1;
        if (apEnabled() && apCost > 0 && getSpendableAp() < apCost) {
          flashToast("No Moves left to try Scale — end your turn, then try again.", {
            resource: "ap",
          });
          return;
        }
        if (budgetWillEnabled() && (state.budget ?? 0) < c.budget) {
          flashToast(`Need ${c.budget} Budget to try Scale.`, { resource: "budget" });
          return;
        }
        if (budgetWillEnabled() && (state.will ?? 0) < (c.will || 0)) {
          flashToast(`Need ${c.will} Goodwill to try Scale.`, { resource: "will" });
          return;
        }
        if (apEnabled() && apCost > 0) {
          state.ap = Math.max(0, getSpendableAp() - apCost);
          state.apSpentThisTurn = (state.apSpentThisTurn || 0) + apCost;
        }
        if (budgetWillEnabled()) {
          state.budget = Math.max(0, (state.budget ?? 0) - c.budget);
          if (c.will > 0) state.will = Math.max(0, (state.will ?? 0) - c.will);
        }
      }
      if (state.screen === "deploy") renderDeployHud();
      else renderChallengeHud();
      roomBridge.send({
        type: stage === "pilot" ? "attempt_pilot" : "attempt_scale",
        payload: {
          feasibilityLevel:
            stage === "pilot" ? feas.pilotLevel : feas.scaleRollLevel || feas.scaleLevel,
          targetSeatId,
        },
      });
      logFieldAttempt(stage, "tried");
      flashToast(stage === "pilot" ? "Trying Pilot…" : "Trying Scale…");
    } catch (e) {
      flashToast(mpFriendlyError(e.message) || "Deploy failed");
    }
    return;
  }
  const expected = nextDeployStageAction();
  if (stage !== expected) {
    flashToast(expected ? `Next step is ${expected}.` : "Deploy already finished.");
    return;
  }
  const techs = selectedTechs();
  if (!techs.length) {
    flashToast("Add at least one technology.");
    return;
  }
  if (state.inventionHow.trim().length < 20 || state.inventionImpact.trim().length < 20) {
    flashToast("Need both story faces.");
    return;
  }

  const feas = assessFeasibility();
  // Pilot/Scale are allowed even on red — red only means ~10% success

  if (stage === "pilot") {
    const pay = payPilotAttempt();
    if (!pay.ok) {
      renderDeployBay();
      return;
    }
    const roll = rollDeploySuccess(feas.pilotLevel); // local dims only
    state.lastDeployRoll = { stage: "pilot", ok: roll.ok, pct: roll.pct, level: roll.level };
    if (!roll.ok) {
      state.lastNews = `Pilot failed in ${state.year}.`;
      logFieldAttempt("pilot", "fail", "The try did not land.");
      flashToast(
        hotseatBridge.isHotseat()
          ? "Pilot failed. Invention stays locked — retry later or Pass device."
          : "Pilot failed. Try again, or go back to Invent to rework."
      );
      mpSyncFromSolo();
      renderDeployBay();
      renderChallengeHud();
      return;
    }
    logFieldAttempt("pilot", "ok", "Pilot landed.");

    // Hotseat: Pilot is personal readiness — does NOT update shared crisis meters
    if (hotseatBridge.isHotseat()) {
      state.deployStage = "pilot";
      state.deployFieldPaid = true;
      state.dropPilotApplied = 0;
      // freeze pool for Scale
      if (!state.stagedDropPool) {
        const dropInfo = computeDeployDrop({
          techs,
          inventionHow: state.inventionHow,
          inventionImpact: state.inventionImpact,
          challengeVerdict: state.challengeVerdict,
          challengeAnswer: state.challengeAnswer,
          suggested: state.mission?.suggested || [],
          domains: domainsInStack(techs),
          pairs: computeSynergies(techs),
          will: state.will,
          budgetWill: budgetWillEnabled(),
        });
        state.stagedDropPool = dropInfo.drop;
        state.stagedDropRemaining = dropInfo.drop;
      }
      snapshotTimingAtDeploy();
      state.lastNews = `Pilot succeeded (personal). Shared crisis unchanged — Scale updates the place.`;
      flashToast("Pilot succeeded · Scale ready (updates the place)");
      mpSyncFromSolo();
      renderDeployBay();
      refreshAllPressureHuds();
      if (state.screen === "deploy") renderDeployHud();
      else if (state.screen === "workshop") renderWorkshop();
      else renderChallengeHud();
      renderMpChrome();
      return;
    }

    const step = applyStagedDropStep(
      "pilot",
      {
        stagedDropPool: state.stagedDropPool,
        stagedDropRemaining: state.stagedDropRemaining,
        dropPilotApplied: state.dropPilotApplied,
        dropScaleApplied: state.dropScaleApplied,
        dropNewNormalApplied: state.dropNewNormalApplied,
      },
      { will: state.will ?? 0 }
    );
    if (!step.ok) {
      flashToast("Cannot apply Pilot relief.");
      return;
    }
    if (step.drop > 0) state.pressure = applyPressureDrop(state.pressure, step.drop);
    state.stagedDropRemaining = step.frozen.stagedDropRemaining;
    state.dropPilotApplied = step.frozen.dropPilotApplied;
    state.deployStage = "pilot";
    state.deployFieldPaid = true;
    markMissionSolved(state.mission);
    snapshotTimingAtDeploy();
    state.lastNews = `Pilot succeeded. Crisis −${step.drop}. Scale ready.`;
    flashToast(step.drop ? `Pilot succeeded · crisis −${step.drop}` : "Pilot succeeded");
    renderDeployBay();
    refreshAllPressureHuds();
    if (state.screen === "deploy") renderDeployHud();
    else if (state.screen === "workshop") renderWorkshop();
    else renderChallengeHud();
    return;
  }

  if (stage === "scale") {
    const pay = payScaleAttempt();
    if (!pay.ok) {
      renderDeployBay();
      return;
    }
    const roll = rollDeploySuccess(feas.scaleRollLevel || feas.scaleLevel);
    state.lastDeployRoll = { stage: "scale", ok: roll.ok, pct: roll.pct, level: roll.level };
    if (!roll.ok) {
      state.lastNews = `Scale failed. Pilot still stands — retry Scale or return to Invent.`;
      state.lastDeployRoll = { stage: "scale", ok: false, pct: roll.pct, level: roll.level };
      logFieldAttempt("scale", "fail", "The try did not land.");
      flashToast("Scale failed — you did not win this try. Retry Scale, or rework on Invent.");
      renderDeployBay();
      renderChallengeHud();
      return;
    }
    state.lastDeployRoll = { stage: "scale", ok: true, pct: roll.pct, level: roll.level };
    logFieldAttempt("scale", "ok", "Scale landed.");

    // Success → apply Scale drop, then auto New normal
    const scaleStep = applyStagedDropStep(
      "scale",
      {
        stagedDropPool: state.stagedDropPool,
        stagedDropRemaining: state.stagedDropRemaining,
        dropPilotApplied: state.dropPilotApplied,
        dropScaleApplied: state.dropScaleApplied,
        dropNewNormalApplied: state.dropNewNormalApplied,
      },
      { will: state.will ?? 0 }
    );
    // Hotseat: Scale → New normal; race ends only on full place hold
    if (hotseatBridge.isHotseat()) {
      const drop = Math.max(
        scaleStep.drop,
        state.stagedDropRemaining || state.stagedDropPool || 1
      );
      if (drop > 0) state.pressure = applyPressureDrop(state.pressure, drop);
      state.stagedDropRemaining = 0;
      state.dropScaleApplied = drop;
      const pool = Math.max(drop, state.stagedDropPool || 1);
      const nnExtra = (state.will ?? 0) >= 4 && pool >= 4 ? 1 : 0;
      if (nnExtra > 0) {
        state.pressure = applyPressureDrop(state.pressure, nnExtra);
        state.dropNewNormalApplied = nnExtra;
      }
      state.deployStage = "new_normal";
      snapshotTimingAtDeploy();
      const totalDrop = drop + nnExtra;
      state.lastNews = `Scaled → New normal. Shared crisis −${totalDrop}.`;
      mpSyncFromSolo();
      const sess = hotseatBridge.getSession();
      const aId = hotseatBridge.getActiveId();
      const vId = hotseatBridge.getViewId() || aId;
      const inventChallenge = sess?.invents?.[vId];
      if (inventChallenge) {
        inventChallenge.impactDropTotal = (inventChallenge.impactDropTotal || 0) + totalDrop;
        inventChallenge.successfulScales = (inventChallenge.successfulScales || 0) + 1;
        inventChallenge.deployStage = "new_normal";
        inventChallenge.scaledBySeatId = aId;
      }
      if (sess?.place) {
        sess.place.pressure = clonePressure(state.pressure);
      }
      const solved =
        sess?.place && isWin(sess.place.pressure, sess.place.mission?.winMax || {});
      if (solved && sess?.place) {
        sess.place.status = "won";
        if (inventChallenge) inventChallenge.landedSolvingScale = true;
        sess.ranking = rankSurvivors(sess);
        hotseatBridge.setSession(sess);
        flashToast(
          `Scale → New normal · crisis −${totalDrop} · Quest held — complete!`
        );
        const mpOutcome = buildHotseatMpOutcome(sess, {
          kind: "win",
          drop: totalDrop,
          inventSeatId: vId,
          fieldedBySeatId: aId,
        });
        leaveHotseat();
        finishOutcome("win", {
          drop: totalDrop,
          angle: state.challengeAngle,
          verdict: state.challengeVerdict,
          multiparty: true,
          mpOutcome,
        });
        return;
      }
      if (sess?.place) {
        sess.place.status = "playing";
        hotseatBridge.setSession(sess);
      }
      flashToast(
        `Scale → New normal · crisis −${totalDrop} · Quest improved — others may still deploy`
      );
      renderDeployBay();
      refreshAllPressureHuds();
      if (state.screen === "deploy") renderDeployHud();
      else if (state.screen === "workshop") {
        renderWorkshop();
        renderHud();
      } else renderChallengeHud();
      renderMpChrome();
      return;
    }

    if (scaleStep.drop > 0) state.pressure = applyPressureDrop(state.pressure, scaleStep.drop);
    state.stagedDropRemaining = scaleStep.frozen.stagedDropRemaining;
    state.dropScaleApplied = scaleStep.frozen.dropScaleApplied;
    state.deployStage = "scale";

    const nnStep = applyStagedDropStep(
      "new_normal",
      {
        stagedDropPool: state.stagedDropPool,
        stagedDropRemaining: state.stagedDropRemaining,
        dropPilotApplied: state.dropPilotApplied,
        dropScaleApplied: state.dropScaleApplied,
        dropNewNormalApplied: state.dropNewNormalApplied,
      },
      { will: state.will ?? 0 }
    );
    if (nnStep.drop > 0) state.pressure = applyPressureDrop(state.pressure, nnStep.drop);
    state.dropNewNormalApplied = nnStep.frozen.dropNewNormalApplied;
    state.deployStage = "new_normal";

    const timingSnap = snapshotTimingAtDeploy();
    const { domains, pairs } = computeCurrentDropInfo();
    const totalDrop =
      (state.dropPilotApplied || 0) +
      (state.dropScaleApplied || 0) +
      (state.dropNewNormalApplied || 0);
    const kind = wonMission() ? "win" : "partial";
    state.lastNews =
      kind === "win"
        ? `Scale succeeded · New normal. Crisis −${totalDrop} total. Quest held`
        : `Scale succeeded · New normal. Crisis −${totalDrop} total. Quest improved (partial).`;
    state.waitReport = "";
    // Clear, explicit win/lose feedback (was easy to miss)
    flashToast(
      kind === "win"
        ? `Scale succeeded · crisis −${totalDrop} · Quest held`
        : `Scale succeeded · crisis −${totalDrop} · Quest improved (partial)`
    );
    renderDeployBay();
    refreshAllPressureHuds();
    if (state.screen === "deploy") renderDeployHud();
    else renderChallengeHud();
    finishOutcome(kind, {
      drop: totalDrop,
      dropParts: [
        ...(state.stagedDropParts || []),
        ...scaleStep.parts,
        ...nnStep.parts,
        { id: "pilot_applied", label: "Pilot drop", amount: state.dropPilotApplied || 0 },
        { id: "scale_applied", label: "Scale drop", amount: state.dropScaleApplied || 0 },
      ],
      deployCost: pay.cost || currentScaleCost(techs),
      domains,
      pairs,
      verdict: state.challengeVerdict,
      angle: state.challengeAngle,
      timingLevel: timingSnap,
      deployStage: "new_normal",
      stagedPool: state.stagedDropPool,
    });
    return;
  }

  flashToast("Unknown deploy stage.");
}

/**
 * Apply local unlock after owner reopens invent (Challenge + Pilot progress cleared).
 * Server/session is source of truth in multiplayer; this is optimistic + solo.
 */
function applyLocalReopenInvent() {
  state.challengePassed = false;
  state.challengeLocked = false;
  state.deployUnlocked = false;
  state.deployStage = "none";
  state.turnPhase = "act";
  state.stagedDropPool = 0;
  state.stagedDropRemaining = 0;
  state.dropPilotApplied = 0;
  state.dropScaleApplied = 0;
  state.dropNewNormalApplied = 0;
  state.deployFieldPaid = false;
  state.stagedDropParts = null;
  state.lastDeployRoll = null;
  state.scrutiny = null;
  state.challengeText = "";
  state.challengeQuestion = "";
  state.challengeAngle = null;
  state.challengeAnswer = "";
  state.challengeFeedback = "";
  state.challengeVisionBeat = null;
  state.challengePosePending = false;
  state.challengeRevealPending = false;
  state.challengeSpectator = false;
  state.challengeJudging = false;
  document.body.classList.remove(
    "challenge-spectator",
    "challenge-pose-pending",
    "challenge-reveal-pending"
  );
  setChallengePoseBusy(false, { judging: false });
  hideAllModePanels();
  if (state.mp) {
    state.mp.inventLocked = false;
    state.mp.forgePhase = "invent";
    state.mp.canContributeStory = true;
    state.mp.canEditStack = true;
    state.mp.canRunDeploy = false;
    state.mp.canFaceChallenge = true;
  }
  syncWriteSnapshotFromState();
}

/**
 * Owner reopens invent after Challenge / mid-Challenge / Pilot deploy.
 * Unlocks story + stack so helpers can contribute; clears Challenge pass & Pilot.
 * @param {{ source?: "deploy"|"challenge"|"hud", confirm?: boolean }} [opts]
 */
function reopenInventToWorkshop(opts = {}) {
  const source = opts.source || "deploy";
  const b = mpBridge();

  // Helper / spectator: leave bay or challenge view only — cannot unlock owner's invent
  if (b?.viewingOther?.() || isChallengeWatchOnly()) {
    if (state.challengeSpectator) {
      leaveChallengeSpectatorIfNeeded({ force: true, forceWorkshop: true });
    } else {
      openWorkshopForViewedInvent(b);
    }
    flashToast(
      "Back on invent view — only the invent owner can abandon Challenge and unlock it for rework."
    );
    return;
  }

  // Must be owner's seat-turn in multiplayer
  if (b && !b.isMyTurn?.()) {
    flashToast("Not your turn — wait to abandon Challenge on your invent.");
    return;
  }

  if (isChallengeCombatBlocking()) {
    flashToast(inventActionBusyReason());
    return;
  }

  // Confirm when leaving an active fight (not when deploy already unlocked)
  if (
    opts.confirm !== false &&
    source === "challenge" &&
    !state.deployUnlocked &&
    state.turnPhase === "scrutiny"
  ) {
    const ok = window.confirm(
      "Abandon this Challenge?\n\n" +
        "Your invent unlocks for rework — others can contribute again. " +
        "Challenge progress is cleared."
    );
    if (!ok) return;
  }

  const doneMsg =
    source === "challenge"
      ? "Challenge abandoned — invent unlocked. Helpers can contribute. Face the challenge again when ready."
      : "Invent reopened — Challenge & Pilot progress cleared. Edit freely (helpers can layer). Face the challenge again when ready.";

  if (roomBridge.isRoom()) {
    try {
      roomBridge.send({
        type: "reopen_invent",
        payload: { targetSeatId: roomBridge.myId() || roomBridge.getViewId() },
      });
    } catch (e) {
      flashToast(mpFriendlyError(e.message) || "Could not abandon Challenge");
      return;
    }
    applyLocalReopenInvent();
    // reopen_invent patch already notifies followers — do not sync_challenge_view (not_in_challenge)
    showScreen("workshop");
    renderWorkshop();
    applyStoryFieldLocks();
    applyEndTurnChrome();
    updateChallengeButton();
    flashToast(doneMsg);
    return;
  }

  if (hotseatBridge.isHotseat()) {
    const r = hotseatBridge.reopenInvent?.();
    if (!r?.ok) {
      flashToast(mpFriendlyError(r?.error) || "Could not abandon Challenge");
      return;
    }
    applyLocalReopenInvent();
    hotseatBridge.hydrateSoloState?.(state, { global: state.global });
    showScreen("workshop");
    renderWorkshop();
    applyStoryFieldLocks();
    applyEndTurnChrome();
    updateChallengeButton();
    flashToast(doneMsg);
    return;
  }

  // Solo: unlock locally
  applyLocalReopenInvent();
  if (apEnabled() && state.turnPhase === "scrutiny") {
    dispatchSim("abandon_scrutiny");
  }
  state.turnPhase = "act";
  showScreen("workshop");
  renderWorkshop();
  applyStoryFieldLocks();
  updateChallengeButton();
  flashToast(
    source === "challenge"
      ? "Challenge abandoned — invent unlocked. Rework, then Face the challenge again."
      : "Invent reopened — Challenge & Pilot progress cleared. Rework, then Face the challenge again."
  );
}

/**
 * "Back to invent" from Deploy bay — owner reopens; helpers only leave the view.
 */
function returnToInventFromDeploy() {
  reopenInventToWorkshop({ source: "deploy", confirm: false });
}

/**
 * Owner abandons mid-Challenge (Face Challenge fight) → invent unlocked.
 */
function abandonChallengeToInvent() {
  reopenInventToWorkshop({ source: "challenge", confirm: true });
}

/**
 * Show/hide Abandon Challenge for invent owner during live Face Challenge (not deploy bay).
 */
function updateChallengeAbandonButton() {
  const btn = $("#btn-challenge-abandon");
  if (!btn) return;
  const b = mpBridge();
  const watchOnly = isChallengeWatchOnly();
  const inDeploy = Boolean(state.deployUnlocked && state.challengePassed);
  // Mid-challenge (or failed-locked view on challenge screen) for owner only
  const midFight =
    !inDeploy &&
    (state.turnPhase === "scrutiny" ||
      state.challengeLocked ||
      Boolean(state.scrutiny) ||
      document.body.classList.contains("screen-challenge") ||
      state.screen === "challenge-step");
  const ownerOnOwn =
    !watchOnly &&
    (!b || (b.isMyTurn?.() && !b.viewingOther?.()));
  const show = midFight && ownerOnOwn && state.screen === "challenge-step" && !inDeploy;
  btn.hidden = !show;
  if (!show) return;
  const busy = isChallengeCombatBlocking() || isInventActionBusy();
  btn.disabled = busy;
  btn.title = busy
    ? inventActionBusyReason()
    : "Leave Challenge and unlock invent for rework — helpers can contribute again.";
}

function attemptDeploy() {
  const next = nextDeployStageAction();
  if (next) attemptDeployStage(next);
  else flashToast("Deploy finished.");
}

function buildRunReport(kind, meta = {}) {
  const techs = selectedTechs();
  const pairs = computeSynergies(techs);
  const domains = domainsInStack(techs);
  const suggested = new Set(state.mission?.suggested || []);
  const answerWords = (state.challengeAnswer || "").trim().split(/\s+/).filter(Boolean).length;
  const report = scoreRun({
    kind,
    year: state.year,
    startYear: state.mission?.startYear || GAME.startYear,
    yearsPerTurn: state.mission?.yearsPerTurn || GAME.yearsPerTurn,
    waits: state.waits || 0,
    turn: state.turn,
    challengeVerdict: state.challengeVerdict || state.lastChallengeVerdict,
    hadChallengeAttempt: state.hadChallengeAttempt,
    lastChallengeVerdict: state.lastChallengeVerdict,
    timingLevel:
      meta.timingLevel ||
      state.timingLevelAtDeploy ||
      state.aiTiming?.level ||
      missionLocalTiming(state.inventionHow, techs, state.year).level,
    inventionHow: state.inventionHow,
    synergyPairCount: pairs.length,
    domainCount: domains.length,
    suggestedHitCount: techs.filter((t) => suggested.has(t.id)).length,
    challengeAnswerWords: answerWords,
    drop: meta.drop || 0,
  });
  if (state.elegancePivotPenalty) {
    report.eleganceScore = Math.max(0, (report.eleganceScore || 0) - 15);
    report.highlights = [
      ...(report.highlights || []),
      "Sidestep used this mission (−15 elegance).",
    ];
  }
  return report;
}

function persistRunReport(missionId, report) {
  if (!features().runReport || !missionId) return;
  try {
    const raw = localStorage.getItem(STORAGE_RUNS);
    const all = raw ? JSON.parse(raw) : {};
    const prev = all[missionId] || { bestStars: 0, count: 0 };
    all[missionId] = {
      bestStars: Math.max(prev.bestStars || 0, report.stars || 0),
      lastReport: report,
      count: (prev.count || 0) + 1,
    };
    localStorage.setItem(STORAGE_RUNS, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/**
 * Snapshot multiplayer standings before leaveHotseat() clears the session.
 * @param {object} sess
 * @param {{ kind: string, drop?: number, inventSeatId?: string, fieldedBySeatId?: string }} opts
 */
function buildHotseatMpOutcome(sess, opts = {}) {
  if (!sess?.place) return null;
  const ranking =
    opts.kind === "collapse" ? null : sess.ranking || rankSurvivors(sess);
  const inventId = opts.inventSeatId || null;
  const fieldedId = opts.fieldedBySeatId || null;
  const seatName = (id) => {
    if (!id) return "";
    const s = sess.seats?.find((x) => x.id === id);
    return s?.displayName || id;
  };
  const inventChallenge = inventId ? sess.invents?.[inventId] : null;
  const inventName =
    String(inventChallenge?.inventionName || state.inventionName || "").trim();
  const inventionHow =
    inventChallenge?.inventionHow || state.inventionHow || "";
  const inventionImpact =
    inventChallenge?.inventionImpact || state.inventionImpact || "";
  const forgeYears = (sess.seatOrder || [])
    .map((id) => sess.invents?.[id]?.year)
    .filter((y) => y != null);
  const latestInventYear = forgeYears.length
    ? Math.max(...forgeYears)
    : sess.place.year;
  return {
    multiparty: true,
    mode: "hotseat",
    kind: opts.kind || ranking?.kind || "partial",
    year: latestInventYear,
    place: sess.place.mission?.place || state.mission?.place || "",
    placeStatus: sess.place.status,
    drop: opts.drop || 0,
    inventSeatId: inventId,
    inventOwnerName: seatName(inventId),
    inventName,
    inventionHow: String(inventionHow || "").trim(),
    inventionImpact: String(inventionImpact || "").trim(),
    fieldedBySeatId: fieldedId,
    fieldedByName: seatName(fieldedId),
    ranking,
    seats: (sess.seatOrder || []).map((id) => {
      const f = sess.invents?.[id];
      const s = sess.seats?.find((x) => x.id === id);
      return {
        seatId: id,
        displayName: s?.displayName || id,
        inventionName: f?.inventionName || "",
        year: f?.year != null ? f.year : sess.place.year,
        waits: f?.waits ?? 0,
        abandoned: Boolean(f?.abandoned),
        challengePassed: Boolean(f?.challengePassed),
        deployStage: f?.deployStage || "none",
        successfulScales: f?.successfulScales || 0,
        landedSolvingScale: Boolean(f?.landedSolvingScale),
        scaledBySeatId: f?.scaledBySeatId || null,
      };
    }),
  };
}

function finishOutcome(kind, meta = {}) {
  const techs = selectedTechs();
  // Enrich meta so outcome copy can tell defend vs sidestep vs essay
  const enriched = {
    ...meta,
    angle: meta.angle ?? state.challengeAngle ?? null,
    verdict: meta.verdict ?? state.challengeVerdict ?? state.lastChallengeVerdict ?? null,
    sidestep: Boolean(
      meta.sidestep ||
        state.elegancePivotPenalty ||
        state.challengeClearMode === "sidestep" ||
        state.lastChallengeVerdict === "sidestep"
    ),
    clearMode:
      meta.clearMode ||
      state.challengeClearMode ||
      (state.elegancePivotPenalty ? "sidestep" : null),
  };
  // Only this call's meta marks multiparty — never inherit stale state.mpOutcome from a prior room
  const thisMp =
    enriched.mpOutcome?.multiparty
      ? enriched.mpOutcome
      : enriched.multiparty
        ? enriched.mpOutcome || null
        : null;
  if (thisMp) enriched.mpOutcome = thisMp;
  else {
    delete enriched.mpOutcome;
    delete enriched.multiparty;
  }

  const solo = !thisMp?.multiparty && !enriched.multiparty;
  if (solo) state.mpOutcome = null;
  const report = features().runReport ? buildRunReport(kind, enriched) : null;
  state.runReport = report;
  if (report && state.mission?.id) persistRunReport(state.mission.id, report);
  // Snapshot invent vision now (before any screen teardown clears panels)
  const visionSnap = collectVisionForShare();
  const rawVisionUrl =
    state.vision?._rawKey && String(state.vision._rawKey).startsWith("data:image")
      ? state.vision._rawKey
      : visionSnap.url || "";
  const superheroMode = isSuperheroVisualsActive();
  const superheroInventions = superheroMode
    ? snapshotPathwayInventionsForStory(state.pathwayBoard, techById)
    : [];
  const wantsClimax =
    superheroMode && (kind === "win" || kind === "partial" || kind === "collapse");
  if (wantsClimax) {
    // Keep a durable frame on the last panel while the climax is painting.
    // Clearing it left the share image with "No frame captured" whenever the
    // new request failed or its URL could not be decoded.
    const seededVision =
      state.vision?._rawKey && String(state.vision._rawKey).startsWith("data:image")
        ? state.vision._rawKey
        : String(rawVisionUrl).startsWith("data:image")
          ? rawVisionUrl
          : "";
    if (!String(state.superheroStory.climaxUrl || "").startsWith("data:image") && seededVision) {
      state.superheroStory.climaxUrl = seededVision;
    }
    state.superheroStory.climaxPending = true;
  }
  // Collapse / abandon does not mark solved — only deploy paths above do
  if (state.tutorialRun) {
    state.tutorialGraduated = true;
    try {
      markTutorialDone();
    } catch {
      /* private mode */
    }
  }
  state.outcome = {
    kind,
    meta: enriched,
    techs,
    year: state.year,
    turn: state.turn,
    waits: state.waits || 0,
    pressure: clonePressure(state.pressure),
    // Snapshot invent faces for share card (How it works / Everyday life)
    inventionHow: String(state.inventionHow || "").trim(),
    inventionImpact: String(state.inventionImpact || "").trim(),
    inventionName: String(state.inventionName || "").trim(),
    visionUrl: rawVisionUrl,
    superheroMode,
    superheroInventions,
    superheroStory: superheroMode ? { ...state.superheroStory } : null,
    runReport: report,
    // Solo: never fall back to leftover Friends mpOutcome
    mpOutcome: thisMp,
  };
  state.mpOutcome = thisMp;
  showScreen("outcome");
  if (wantsClimax) {
    // The comic already snapshotted the challenger panel. A leftover beat
    // would make the climax request redraw that challenge as "THE FUTURE".
    state.challengeVisionBeat = null;
    updateVision({
      immediate: true,
      force: true,
      outcomeKind: kind,
      onSettled: () => {
        if (!state.superheroStory.climaxPending) return;
        state.superheroStory.climaxPending = false;
        if (state.outcome?.superheroMode) {
          state.outcome.superheroStory = { ...state.superheroStory };
        }
        if (state.screen === "outcome") {
          paintOutcomeComic(state.mission, state.outcome);
        }
      },
    });
  }
  const slim = slimLastRunFromState();
  stashLastRun(slim);
  if (slim && (slim.outcome === "hold" || slim.outcome === "partial")) {
    try {
      recordLocalHold(localStorage, slim.techIds);
    } catch {
      /* private mode */
    }
  }
  void postCloudRun(slim).then((id) => {
    const run = { ...slim, id: id || slim.id };
    void submitQuestBoardIfCounted(run);
  });
  applyOutcomeNextChallengeChrome();
}

/** Any friends/hotseat multiparty outcome (not free solo invent). */
function isMultipartyOutcome() {
  const mp = state.outcome?.mpOutcome || state.mpOutcome;
  return Boolean(mp?.multiparty || state.outcome?.meta?.multiparty);
}

/** Friends room outcome: winner picks next theme; others wait. */
function isRoomMultipartyOutcome() {
  const mp = state.outcome?.mpOutcome || state.mpOutcome;
  return Boolean(isMultipartyOutcome() && mp?.mode === "room");
}

function isHotseatMultipartyOutcome() {
  if (!isMultipartyOutcome()) return false;
  const mp = state.outcome?.mpOutcome || state.mpOutcome;
  // After collapse we clear the live hotseat session — still treat outcome as hotseat via mode
  return mp?.mode === "hotseat" || (mp?.mode !== "room" && Boolean(mp?.multiparty));
}

function nextQuestChooserIsMe() {
  if (!isRoomMultipartyOutcome()) return false;
  const client = roomBridge.client?.();
  const me = client?.snapshot?.you?.id || roomBridge.myId?.() || client?.session?.playerId;
  const mp = state.outcome?.mpOutcome || state.mpOutcome;
  const chooser =
    client?.snapshot?.nextQuestChooserId ||
    mp?.nextQuestChooserId ||
    mp?.ranking?.rows?.[0]?.seatId ||
    null;
  return Boolean(me && chooser && me === chooser);
}

function nextQuestChooserName() {
  const client = roomBridge.client?.();
  const mp = state.outcome?.mpOutcome || state.mpOutcome;
  const chooserId =
    client?.snapshot?.nextQuestChooserId ||
    mp?.nextQuestChooserId ||
    mp?.ranking?.rows?.[0]?.seatId;
  if (!chooserId) return "the winner";
  const p = (client?.snapshot?.players || []).find((x) => x.id === chooserId);
  return p?.displayName || mp?.ranking?.rows?.[0]?.displayName || "the winner";
}

function setOutcomeBtnVisible(el, on) {
  if (!el) return;
  el.hidden = !on;
  if (on) el.removeAttribute("hidden");
  else el.setAttribute("hidden", "");
  el.disabled = !on;
}

function hideOutcomeNextLesson(btn) {
  setOutcomeBtnVisible(btn, false);
  if (btn) btn.style.display = "none";
}

function applyOutcomeNextChallengeChrome() {
  applyOutcomeCloudSaveChrome();
  const retry = $("#btn-outcome-retry");
  const neu = $("#btn-outcome-new");
  const nextLesson = $("#btn-outcome-next-lesson");
  const pick = $("#btn-outcome-rematch-pick");
  const wait = $("#outcome-rematch-wait");
  const leave = $("#btn-outcome-leave-room");
  const hint = $("#outcome-actions-hint");
  hideOutcomeNextLesson(nextLesson);
  const roomMp = isRoomMultipartyOutcome();
  const hotseatMp = isHotseatMultipartyOutcome() && !roomMp;
  const multi = roomMp || hotseatMp || isMultipartyOutcome();
  const kind = state.outcome?.kind || "partial";

  const setHint = (text) => {
    if (!hint) return;
    if (!text) {
      hint.hidden = true;
      hint.textContent = "";
      return;
    }
    hint.hidden = false;
    hint.textContent = text;
  };

  // Solo-only actions — never show after friends / hotseat Challenges
  // Multiplayer outcome only on full win or collapse (partial Scale stays in play).
  if (multi) {
    setOutcomeBtnVisible(retry, false);
    setOutcomeBtnVisible(neu, false);
    // Hard-hide so solo labels never sit disabled next to Challenge-chooser controls
    if (retry) {
      retry.style.display = "none";
      retry.textContent = "Continue this Quest";
    }
    if (neu) {
      neu.style.display = "none";
      neu.textContent = "Leave Quest";
    }
  } else {
    if (retry) retry.style.display = "";
    if (neu) neu.style.display = "";
  }

  if (roomMp) {
    setOutcomeBtnVisible(leave, true);
    leave.textContent = "Leave room";
    leave.title = "Leave this room (others can choose the next Quest without you)";
    const iAmChooser = nextQuestChooserIsMe();
    const placeStatus =
      (state.outcome?.mpOutcome || state.mpOutcome)?.placeStatus || kind;
    const leftByVote =
      placeStatus === "abandoned_by_vote" ||
      Boolean(state.outcome?.meta?.leftByVote);
    if (pick) {
      setOutcomeBtnVisible(pick, iAmChooser);
      if (iAmChooser) {
        pick.disabled = false;
        pick.textContent =
          placeStatus === "collapsed" || kind === "collapse"
            ? "Choose next Quest (host) →"
            : leftByVote
              ? "Choose next Quest (host) →"
              : "Choose next Quest →";
        pick.title = "Pick the next Quest for everyone still in the room";
      }
    }
    if (wait) {
      if (iAmChooser) {
        setOutcomeBtnVisible(wait, false);
        wait.textContent = "";
        setHint(
          kind === "collapse"
            ? "Quest collapsed. You choose the next Quest for the room."
            : leftByVote
              ? "Table voted to leave. You choose the next Quest for the room."
              : "Quest held. You pick the next Quest for everyone still in the room."
        );
      } else {
        setOutcomeBtnVisible(wait, true);
        wait.textContent = `Waiting for ${nextQuestChooserName()} to choose the next Quest… Stay in the room.`;
        setHint("Challenge over — only the chooser starts the next Quest.");
      }
    }
    return;
  }

  if (hotseatMp || multi) {
    // Hotseat (or other multiparty): no solo invent continuum — back to friends lobby
    setOutcomeBtnVisible(pick, false);
    setOutcomeBtnVisible(wait, false);
    setOutcomeBtnVisible(leave, true);
    leave.textContent = hotseatMp ? "Back to friends" : "Leave";
    setHint(
      kind === "collapse"
        ? "Quest collapsed — no champion. Start another Quest from Friends."
        : "Quest complete. Return to Friends to start another Quest."
    );
    return;
  }

  // —— Solo only ——
  setOutcomeBtnVisible(pick, false);
  setOutcomeBtnVisible(wait, false);
  setOutcomeBtnVisible(leave, false);
  setOutcomeBtnVisible(neu, true);

  if (kind === "partial") {
    // Optional continue: crisis still hot, same Challenge
    setOutcomeBtnVisible(retry, true);
    retry.textContent = "Continue this Quest";
    retry.title =
      "Same Challenge — crisis meters as left after deploy. Face Challenge again to field another step.";
    neu.textContent = "Leave Quest";
    neu.title = "Pick another theme / Challenge";
    neu.classList.remove("btn-primary");
    neu.classList.add("btn-secondary");
    retry.classList.add("btn-primary");
    retry.classList.remove("btn-secondary");
    setHint("Not fully solved — keep working this Quest, or leave for another.");
  } else if (kind === "win") {
    setOutcomeBtnVisible(retry, true);
    retry.textContent = "Review invent";
    retry.title = "Return to the workshop (Challenge already held)";
    neu.textContent = "New Quest";
    neu.title = "Pick another theme / Challenge";
    neu.classList.add("btn-primary");
    neu.classList.remove("btn-secondary");
    retry.classList.add("btn-secondary");
    retry.classList.remove("btn-primary");
    setHint("Quest held. Take what you learned to another Quest.");
  } else if (kind === "collapse") {
    const bankrupt = Boolean(state.outcome?.meta?.bankrupt);
    setOutcomeBtnVisible(retry, true);
    retry.textContent = "Retry this Quest";
    retry.title = "Restart this Quest from the beginning";
    neu.textContent = "New Quest";
    neu.title = "Pick another theme / Challenge";
    neu.classList.add("btn-primary");
    neu.classList.remove("btn-secondary");
    retry.classList.add("btn-secondary");
    retry.classList.remove("btn-primary");
    setHint(
      bankrupt
        ? "Out of capital. Restart this Quest leaner, or try a different one."
        : "Too late here. Retry this Quest or start a new one."
    );
  } else {
    setOutcomeBtnVisible(retry, true);
    retry.textContent = "Continue this Quest";
    neu.textContent = "Leave Quest";
    setHint("");
  }

  const offer = learningModuleOutcomeOffer();
  if (offer && nextLesson) {
    nextLesson.style.display = "";
    setOutcomeBtnVisible(nextLesson, true);
    nextLesson.textContent = offer.hasLaterLesson
      ? "Pick next lesson"
      : "Module lessons";
    nextLesson.title = offer.hasLaterLesson
      ? `Open ${offer.module} and pick the next lesson`
      : `Open ${offer.module} and pick a lesson`;
    if (kind === "win") {
      nextLesson.classList.add("btn-primary");
      nextLesson.classList.remove("btn-secondary");
      neu.classList.remove("btn-primary");
      neu.classList.add("btn-secondary");
      setHint(
        offer.hasLaterLesson
          ? `Lesson held. Pick the next lesson in ${offer.module}.`
          : `Lesson held. Pick a lesson in ${offer.module}.`
      );
    } else {
      nextLesson.classList.add("btn-secondary");
      nextLesson.classList.remove("btn-primary");
    }
  }
}

/**
 * Crisis meters vs winMax for outcome banner chips.
 * @param {Record<string, number>} pressure
 * @param {Record<string, number>} winMax
 */
function buildOutcomeMeterGaps(pressure, winMax) {
  const p = pressure || {};
  const w = winMax || {};
  const keys = Object.keys({ ...p, ...w });
  if (!keys.length) return [];
  return keys.map((k) => {
    const cur = Number(p[k] ?? 0);
    const need = w[k] != null ? Number(w[k]) : null;
    let status = "ok";
    if (need == null) status = cur >= 4 ? "hot" : "ok";
    else if (cur <= need) status = "ok";
    else if (cur >= 5) status = "fail";
    else status = "hot";
    return { key: k, cur, need, status };
  });
}

/**
 * Paint unmissable full/partial/collapse banner on outcome screen.
 * @param {object} o — state.outcome
 * @param {object|null} m — mission
 */
function renderOutcomeResultBanner(o, m) {
  const banner = $("#outcome-result-banner");
  if (!banner || !o) return;
  const kicker = $("#outcome-result-kicker");
  const title = $("#outcome-result-title");
  const sub = $("#outcome-result-sub");
  const gapsEl = $("#outcome-meter-gaps");
  const kind = o.kind || "partial";
  const multiparty = Boolean(o.mpOutcome?.multiparty || o.meta?.multiparty || o.meta?.mpOutcome?.multiparty);
  const pressure = o.pressure || state.pressure || {};
  const winMax = m?.winMax || {};
  const gaps = buildOutcomeMeterGaps(pressure, winMax);

  banner.hidden = false;
  banner.dataset.kind =
    kind === "win" ? "win" : kind === "collapse" ? "collapse" : "partial";

  if (kind === "win") {
    if (kicker) kicker.textContent = multiparty ? "Friends · Quest held" : "Solo · Quest held";
    if (title) title.textContent = "Quest held";
    if (sub) {
      const metersHeld = gaps.length > 0 && gaps.every((g) => g.status === "ok");
      if (multiparty) {
        sub.textContent = metersHeld
          ? "Every shared crisis meter is at or below its hold line for this Quest (meters run 0–5). The Quest is over — players are ranked by score below."
          : "The pathway holds. Crisis meters below run 0–5; “need N or less” is this Quest’s hold line. Players are ranked by score below.";
      } else if (o.meta?.boardPathway && !metersHeld) {
        sub.textContent =
          "The pathway on the board holds. Crisis meters below run 0–5; “need N or less” is this Quest’s hold line.";
      } else {
        sub.textContent =
          "Every crisis meter is at or below its hold line for this Quest (meters run 0–5). You fully held the line.";
      }
    }
  } else if (kind === "partial" && (o.meta?.leftByVote || o.mpOutcome?.kind === "abandoned_by_vote")) {
    if (kicker) kicker.textContent = multiparty ? "Friends · left by vote" : "Left by vote";
    if (title) title.textContent = "Table left the Quest";
    if (sub) {
      sub.textContent = multiparty
        ? "A strict majority voted to leave this Quest. Host picks the next one — the game continues in the room."
        : "You left this Quest. Pick another when ready.";
    }
  } else if (kind === "partial") {
    if (kicker) kicker.textContent = "Solo · not fully solved";
    if (title) title.textContent = "Crisis still hot";
    if (sub) {
      sub.textContent =
        "You fielded a New normal and eased pressure — but at least one crisis meter is still above its hold line. " +
        "Continue this Quest to push further, or leave for another.";
    }
  } else if (kind === "collapse" && o.meta?.bankrupt) {
    if (kicker) kicker.textContent = "Solo · out of capital";
    if (title) title.textContent = "Budget hit 0$";
    if (sub) {
      sub.textContent =
        "The project went broke before a full solve. Restart leaner or try a new Challenge.";
    }
  } else if (kind === "collapse") {
    if (kicker) {
      kicker.textContent = multiparty
        ? "Friends · Quest collapsed"
        : "Solo · too late";
    }
    const personalEnd = !multiparty && state.mission?.focus === "personal" ? personalCollapseCopy(o) : null;
    if (title) title.textContent = personalEnd?.title || (multiparty ? "Quest collapsed — no champion" : "Too late");
    if (sub) {
      sub.textContent = personalEnd?.lead || (multiparty
        ? "The shared crisis got too bad (a meter hit 5, or every invent waited past the fail year). Everyone loses — no player ranking."
        : "Crisis passed what a late invent could fix.");
    }
  } else {
    if (kicker) kicker.textContent = "Outcome";
    if (title) title.textContent = "Quest paused";
    if (sub) sub.textContent = "";
  }

  if (gapsEl) {
    const showGaps = kind === "partial" || kind === "win" || (kind === "collapse" && !o.meta?.bankrupt);
    if (!showGaps || !gaps.length) {
      gapsEl.hidden = true;
      gapsEl.innerHTML = "";
    } else {
      gapsEl.hidden = false;
      gapsEl.innerHTML = gaps
        .map((g) => {
          const label = crisisMeterDisplayLabel(g.key);
          const hold = crisisHoldNeedLabel(g.need);
          const needBit = hold ? ` · ${hold}` : "";
          const mark =
            g.status === "ok" ? "✓" : g.status === "fail" ? "!" : "·";
          const tip = hold
            ? `${label}: now ${g.cur} of 5 (${hold} to hold this Quest)`
            : `${label}: ${g.cur} of 5`;
          return `<li class="outcome-meter-gap is-${g.status}" title="${escapeHtml(
            tip
          )}"><span>${mark}</span> <strong>${escapeHtml(
            label
          )}</strong> ${g.cur}${needBit}</li>`;
        })
        .join("");
    }
  }
}

/**
 * Challenge chooser (solver, or host after collapse) picks the next Quest for the room.
 */
function launchRoomNextChallengePick() {
  if (!isRoomMultipartyOutcome()) {
    showScreen("global");
    return;
  }
  if (!nextQuestChooserIsMe()) {
    flashToast(`Only ${nextQuestChooserName()} chooses the next Quest.`);
    return;
  }
  const client = roomBridge.client?.();
  if (!client) {
    flashToast("Room connection lost — rejoin from Friends.");
    return;
  }
  beginMissionPick({
    onSelect: async (mission, global) => {
      const safe = missionForFriendsPlay(mission);
      if (!safe) {
        flashToast("Personal quests are played solo.");
        showScreen("outcome");
        applyOutcomeNextChallengeChrome();
        return;
      }
      try {
        await client.hostCmd("set_quest", {
          globalId: global?.id || safe.globalId,
          mission: safe,
        });
        await client.hostCmd("start_quest", {
          globalId: global?.id || safe.globalId,
          mission: safe,
        });
        // Snapshot / next_quest_started will re-enter play (force when key changes)
        flashToast(`Next race: ${safe.title}`);
        if (client.snapshot?.phase === "playing" || client.snapshot?.mp?.place) {
          setTimeout(() => enterRoomPlay(client, { force: true }), 0);
        }
      } catch (e) {
        flashToast(e.message || "Could not start next Quest");
        showScreen("outcome");
        applyOutcomeNextChallengeChrome();
      }
    },
    onCancel: () => {
      showScreen("outcome");
      applyOutcomeNextChallengeChrome();
    },
  });
}

function renderMpOutcomeStandings(mp) {
  const box = $("#outcome-mp");
  if (!box) return;
  if (!mp?.multiparty) {
    box.hidden = true;
    box.setAttribute("hidden", "");
    const list = $("#outcome-mp-standings");
    if (list) list.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.removeAttribute("hidden");
  const title = $("#outcome-mp-title");
  const lead = $("#outcome-mp-lead");
  const list = $("#outcome-mp-standings");
  const legend = $("#outcome-mp-legend");

  if (mp.placeStatus === "collapsed" || mp.kind === "collapse") {
    if (title) title.textContent = "Quest collapsed — no champion";
    if (lead) {
      lead.textContent = `${mp.place || "This Challenge"} collapsed. The shared crisis ended the Challenge for every player — rankings only apply when the Challenge is held.`;
    }
    if (list) {
      list.innerHTML = (mp.seats || [])
        .map(
          (s) =>
            `<li class="outcome-mp-row is-collapse">
              <span class="outcome-mp-name">${escapeHtml(s.displayName)}</span>
              <span class="outcome-mp-detail muted">${escapeHtml(
                s.inventionName || "no invent"
              )}${s.abandoned ? " · abandoned" : ""}</span>
            </li>`
        )
        .join("");
    }
    if (legend) {
      legend.textContent =
        "Everyone lost the Challenge. Try again with tighter timing or earlier Scale.";
    }
    return;
  }

  const rows = mp.ranking?.rows || [];
  const winner = rows[0];
  if (title) title.textContent = "Friends standings";
  if (lead) {
    const whoSolved = mp.inventOwnerName || winner?.displayName || "A player";
    const fielded =
      mp.fieldedByName && mp.fieldedByName !== mp.inventOwnerName
        ? ` Fielded by ${mp.fieldedByName}.`
        : "";
    lead.textContent =
      `${mp.place || "The place"} held · “${mp.inventName || "An invent"}” (${whoSolved}) landed the solving Scale` +
      (mp.drop ? ` (−${mp.drop} crisis)` : "") +
      `.${fielded} Ranking (40% impact · 25% craft · 20% help · 15% pace):`;
  }
  if (list) {
    list.innerHTML = rows
      .map((r) => {
        const badges = [];
        if (r.landedSolvingScale) badges.push('<span class="tag tag-win">held Challenge</span>');
        else if ((r.successfulScales || 0) >= 1) badges.push('<span class="tag">scaled</span>');
        if (r.abandoned) badges.push('<span class="tag">abandoned</span>');
        const medal =
          r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : `#${r.rank}`;
        return `<li class="outcome-mp-row ${r.rank === 1 ? "is-winner" : ""}">
          <span class="outcome-mp-medal">${medal}</span>
          <span class="outcome-mp-name">${escapeHtml(r.displayName)}</span>
          <span class="outcome-mp-score"><strong>${r.score}</strong></span>
          <span class="outcome-mp-badges">${badges.join(" ")}</span>
          <span class="outcome-mp-detail muted">impact ${Math.round(
            (r.impactNorm || 0) * 100
          )}% · craft ${Math.round((r.craftNorm || 0) * 100)}% · help ${Math.round(
            (r.contributionNorm || 0) * 100
          )}% · race ${Math.round((r.raceNorm || 0) * 100)}%</span>
        </li>`;
      })
      .join("");
  }
  if (legend) {
    legend.textContent =
      "Impact = crisis drop from your invents · Craft = challenge quality · Help = resources spent on others · Race = who Scaled (solving Scale tops race).";
  }
}

/**
 * Best AI invent vision for outcome / share card.
 * Uses getAttribute("src") — never bare `.src` (empty src resolves to the page URL).
 * @returns {{ url: string, image: HTMLImageElement|null }}
 */
function collectVisionForShare() {
  /** @type {HTMLImageElement[]} */
  const imgs = [
    $("#outcome-vision-image"),
    document.querySelector("#vision-root .vision-image"),
    document.querySelector("#challenge-vision-root .vision-image"),
    state.vision?.getDecodedImage?.() || null,
    state.vision?.img || null,
  ].filter(Boolean);

  // Prefer a decoded bitmap (canvas-safe, no re-fetch)
  for (const img of imgs) {
    if (img.naturalWidth > 0 && visionUrlFromImg(img)) {
      return { url: visionUrlFromImg(img), image: img };
    }
  }

  const fromRenderer =
    state.vision?.getShareableUrl?.() ||
    (isUsableVisionUrl(state.vision?.currentUrl) ? state.vision.currentUrl : "") ||
    "";
  if (fromRenderer) return { url: fromRenderer, image: null };

  for (const img of imgs) {
    const u = visionUrlFromImg(img);
    if (u) return { url: u, image: img.naturalWidth > 0 ? img : null };
  }

  const cached = state.outcome?.visionUrl || state.sharePayload?.visionUrl || "";
  if (isUsableVisionUrl(cached)) return { url: cached, image: null };
  return { url: "", image: null };
}

function canNativeShareComicFiles() {
  try {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      typeof File === "function"
    );
  } catch {
    return false;
  }
}

let outcomeComicBound = false;

function currentOutcomeComicStory() {
  const o = state.outcome;
  const m = state.mission;
  if (!o?.superheroMode) return null;
  return buildSuperheroComicStory({
    mission: m,
    outcome: o,
    inventions: o.superheroInventions,
    storyState: o.superheroStory || state.superheroStory,
    techById,
  });
}

async function exportSuperheroComic(mode = "download") {
  const story = currentOutcomeComicStory();
  if (!story) {
    flashToast("Nothing to share yet.");
    return;
  }
  const slug = String(story.issueTitle || story.place || "story")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40);
  const filename = `future-forge-comic-${slug || "story"}.png`;
  flashToast("Building superhero comic page…");
  const rendered = await renderSuperheroComicPng(story);
  if (!rendered?.dataUrl) {
    flashToast("Could not build comic image.");
    return;
  }
  if (mode === "copy") {
    try {
      if (
        rendered.blob &&
        typeof navigator !== "undefined" &&
        navigator.clipboard?.write &&
        typeof ClipboardItem === "function"
      ) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": rendered.blob })]);
        flashToast("Comic image copied to clipboard.");
        return;
      }
    } catch {
      /* fall through to download */
    }
    downloadDataUrl(rendered.dataUrl, filename);
    flashToast("Clipboard image blocked — downloaded comic PNG instead.");
    return;
  }
  if (mode === "share" && canNativeShareComicFiles() && rendered.blob) {
    try {
      const file = new File([rendered.blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${story.issueTitle} — Future Forge`,
          text: story.wish ? `Wish: ${story.wish}` : "My Future Forge superhero story",
        });
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
  }
  downloadDataUrl(rendered.dataUrl, filename);
  flashToast("Superhero comic downloaded — Future Forge by Warmer Sun.");
}

function paintOutcomeComic(m, o) {
  const strip = $("#outcome-comic-strip");
  const visionPanel = $("#outcome-vision-panel");
  const shareBtn = $("#btn-outcome-share");
  if (!strip) return;
  if (!o?.superheroMode) {
    strip.hidden = true;
    strip.innerHTML = "";
    if (visionPanel) visionPanel.hidden = false;
    if (shareBtn) {
      shareBtn.textContent = "Share card";
      shareBtn.title = "Download a PNG share card with your invention vision — Future Forge by Warmer Sun";
    }
    return;
  }
  if (visionPanel) visionPanel.hidden = true;
  if (shareBtn) {
    shareBtn.textContent = "Share comic";
    shareBtn.title = "Download a comic-book PNG of your full superhero story — Future Forge by Warmer Sun";
  }
  const story = buildSuperheroComicStory({
    mission: m,
    outcome: o,
    inventions: o.superheroInventions,
    storyState: o.superheroStory || state.superheroStory,
    techById,
  });
  strip.innerHTML = renderOutcomeComicHtml(story, {
    canNativeShare: canNativeShareComicFiles(),
  });
  strip.hidden = false;
  if (!outcomeComicBound) {
    outcomeComicBound = true;
    strip.addEventListener("click", async (ev) => {
      const btn = ev.target?.closest?.("[data-comic-action]");
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute("data-comic-action");
      if (!action) return;
      try {
        btn.disabled = true;
        await exportSuperheroComic(action);
      } catch (e) {
        console.warn("[comic-share]", e);
        flashToast("Could not share comic.");
      } finally {
        btn.disabled = false;
      }
    });
  }
}

/**
 * Copy invent vision onto the outcome panel for display + share.
 * @param {object} [m] mission
 * @param {object} [o] outcome
 */
function paintOutcomeVision(m, o) {
  paintOutcomeComic(m, o);
  if (o?.superheroMode) return;
  const img = $("#outcome-vision-image");
  if (!img) return;
  const snap = collectVisionForShare();
  const url = snap.url;
  if (!url) {
    // Leave prior frame if any; don't force-clear (share may still use payload)
    const status = $("#outcome-vision-status");
    if (status && !visionUrlFromImg(img)) {
      status.textContent = "No invent vision captured for this run.";
    }
    return;
  }
  img.hidden = false;
  if (img.getAttribute("src") !== url && img.src !== url) {
    img.src = url;
  }
  const status = $("#outcome-vision-status");
  if (status) {
    const place = m?.place || state.mission?.place || "";
    const year = o?.year ?? state.year;
    status.textContent = place
      ? `Vision of ${place}${year != null ? `, ${year}` : ""}`
      : "Invention vision";
  }
}


/** Pathway play no longer names the invent — leftover titles are placeholders. */
function isPlayerInventionName(name) {
  const n = String(name || "").trim();
  if (!n) return false;
  if (/^(untitled( invention)?|idea|invent|my idea|pathway|your pathway)$/i.test(n)) {
    return false;
  }
  // deriveBoardProse used raw tech ids joined with ·
  if (/^[a-z0-9-]+( · [a-z0-9-]+)+$/.test(n)) return false;
  return true;
}

function uniqueTechDisplayNames(techs) {
  const out = [];
  const seen = new Set();
  for (const t of techs || []) {
    const n = String(t?.name || t?.id || "").trim();
    if (!n) continue;
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

/**
 * Outcome heading + story noun. Pathway invents have no name — heading is the
 * emTech stack; story says “your pathway”.
 */
function outcomePathwayLabel(o, mp) {
  const player = [mp?.inventName, o?.inventionName, state.inventionName]
    .map((s) => String(s || "").trim())
    .find(isPlayerInventionName);
  if (player) return { title: player, storyName: player };
  const techs = uniqueTechDisplayNames(o?.techs?.length ? o.techs : selectedTechs());
  return {
    title: techs.join(" · "),
    storyName: "your pathway",
  };
}

function recordedInventionSummary() {
  const sum = currentPathwaySummary();
  return inventionLineForResponse({
    pathwayText: sum?.text || "",
    inventionCount: Array.isArray(sum?.inventions) ? sum.inventions.length : 0,
    how: state.inventionHow,
    impact: state.inventionImpact,
  });
}

function sourceResponseInput() {
  const companion = state.mission?.companion;
  const copy = stageCopy(companion || {});
  const premise = companion?.exploration?.premise;
  const id = state.mission?.id;
  const questUrl = id ? buildQuestShareUrl(id, currentShareOrigin()) : "";
  return {
    questTitle: state.mission?.title || "",
    sourceTitle: companion?.source?.show || companion?.source?.publication || "",
    speaker: copy.speaker,
    claim: copy.claim,
    premiseStatement: premise?.mode === "assumed" ? premise.statement : "",
    inventionSummary: recordedInventionSummary(),
    reflection: state.companionReflection,
    questUrl,
    sourceUrl: copy.linkUrl,
  };
}

let outcomeSourceBound = false;

function bindOutcomeSource() {
  if (outcomeSourceBound) return;
  outcomeSourceBound = true;
  document.getElementById("outcome-source-reflection")?.addEventListener("input", (ev) => {
    state.companionReflection = String(ev.target.value || "").slice(0, 2000);
    scheduleCloudRunState();
  });
  document.getElementById("outcome-source-preview")?.addEventListener("click", () => {
    const pre = document.getElementById("outcome-source-preview-text");
    if (!pre) return;
    pre.hidden = false;
    pre.textContent = formatSourceResponse(sourceResponseInput());
  });
  document.getElementById("outcome-source-copy")?.addEventListener("click", async () => {
    const text = formatSourceResponse(sourceResponseInput());
    const pre = document.getElementById("outcome-source-preview-text");
    if (pre) {
      pre.hidden = false;
      pre.textContent = text;
    }
    try {
      await navigator.clipboard.writeText(text);
      flashToast("Response copied");
    } catch {
      try {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        /* preview stays selectable */
      }
      flashToast("Could not copy. The response stays in the preview.");
    }
  });
}

function paintOutcomeSource() {
  const section = document.getElementById("outcome-source");
  if (!section) return;
  const companion = state.mission?.companion;
  if (!companion) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  bindOutcomeSource();
  const copy = stageCopy(companion);
  setCompanionText("outcome-source-claim", copy.claim, { hideEmpty: true });
  setCompanionText(
    "outcome-source-assume",
    assumedPremiseCopy(companion, state.outcome?.year ?? state.year, bankForCompanion(companion, true)),
    { hideEmpty: true }
  );
  setCompanionText(
    "outcome-source-invention",
    recordedInventionSummary() || "No invention recorded yet."
  );
  const prompt = String(companion.exploration?.reflectionPrompt || "").trim();
  const label = document.getElementById("outcome-source-reflect-label");
  const promptEl = document.getElementById("outcome-source-prompt");
  if (promptEl) promptEl.textContent = prompt || "What did this invention make possible?";
  if (label) label.hidden = false;
  const ta = document.getElementById("outcome-source-reflection");
  if (ta && document.activeElement !== ta) {
    const next = String(state.companionReflection || "");
    if (ta.value !== next) ta.value = next;
  }
  const open = document.getElementById("outcome-source-open");
  if (open) {
    if (copy.linkUrl) {
      open.hidden = false;
      open.href = copy.linkUrl;
    } else {
      open.hidden = true;
      open.removeAttribute("href");
    }
  }
}

function paintOutcomeRating(mission) {
  const host = $("#outcome-rate");
  if (!host) return;
  const id = String(mission?.id || "").trim();
  if (!id) {
    host.hidden = true;
    host.setAttribute("hidden", "");
    host.innerHTML = "";
    return;
  }
  markQuestBriefed(id);
  host.hidden = false;
  host.removeAttribute("hidden");
  host.innerHTML = ratingControlHtml({ questId: id, large: true, eligible: true });
  void refreshQuestRatingHosts(host);
}

function renderOutcome() {
  const tutorialPanel = $("#outcome-tutorial-done");
  if (tutorialPanel) {
    const show = Boolean(state.tutorialRun || state.tutorialGraduated);
    tutorialPanel.hidden = !show;
    if (show) tutorialPanel.removeAttribute("hidden");
    else tutorialPanel.setAttribute("hidden", "");
  }
  const o = state.outcome;
  const m = state.mission;
  // Prefer this outcome only — do not fall back to a stale room mpOutcome after leave
  const mp =
    o?.mpOutcome?.multiparty
      ? o.mpOutcome
      : o?.meta?.mpOutcome?.multiparty
        ? o.meta.mpOutcome
        : o?.meta?.multiparty
          ? o.meta.mpOutcome || null
          : null;
  const { title: displayTitle, storyName: name } = outcomePathwayLabel(o, mp);
  const nameEl = $("#outcome-name");
  if (nameEl) {
    nameEl.textContent = displayTitle;
    nameEl.hidden = !displayTitle;
    if (displayTitle) nameEl.removeAttribute("hidden");
    else nameEl.setAttribute("hidden", "");
  }
  $("#outcome-meta").textContent = `${m?.place || "—"} · ${o.year} · Turn ${o.turn} · waits ${
    o.waits ?? state.waits ?? 0
  } · ${state.global?.title || ""}${mp?.multiparty ? " · Friends / hotseat" : ""}`;

  // Unmissable full / partial / collapse strip (meters vs mission goals)
  renderOutcomeResultBanner(o, m);
  paintOutcomeSource();
  paintOutcomeRating(m);

  const starsEl = $("#outcome-stars");
  const report = o.runReport || state.runReport;
  if (starsEl) {
    if (report && features().runReport && !mp?.multiparty) {
      starsEl.hidden = false;
      starsEl.innerHTML = `<div class="run-stars" aria-label="${report.stars} stars">${starLabel(
        report.stars
      )}</div>
        <div class="run-scores muted">Speed ${report.speedScore} · Honesty ${report.honestyScore} · Elegance ${
        report.eleganceScore
      }</div>
        <ul class="run-highlights">${(report.highlights || [])
          .map((h) => `<li>${escapeHtml(h)}</li>`)
          .join("")}</ul>`;
    } else if (mp?.multiparty && mp.ranking?.rows?.[0]) {
      starsEl.hidden = false;
      const w = mp.ranking.rows[0];
      starsEl.innerHTML = `<div class="run-stars outcome-mp-winner-line" aria-label="Winner">🥇 ${escapeHtml(
        w.displayName
      )} · ${w.score} pts</div>
        <div class="run-scores muted">Ranking for this Quest — full table below</div>`;
    } else {
      starsEl.hidden = true;
      starsEl.innerHTML = "";
    }
  }

  renderMpOutcomeStandings(mp);

  // AI invent vision → outcome panel + share card payload
  paintOutcomeVision(m, o);

  let headline = "Holding the line";
  let story = "";
  const lessons = [];

  if (o.kind === "win" && mp?.multiparty) {
    const winner = mp.ranking?.rows?.[0];
    headline = winner ? `${winner.displayName} leads — Quest held` : "Quest held";
    story =
      `In ${o.year}, “${name}” (${mp.inventOwnerName || "a player"}) Scaled in ${m.place}` +
      (mp.drop ? ` and cut crisis by ${mp.drop}` : "") +
      `. Crisis meters are at their goals, so the Challenge is held and this Quest ends. People are ranked by how they invented (not story characters).` +
      (mp.fieldedByName && mp.fieldedByName !== mp.inventOwnerName
        ? ` ${mp.fieldedByName} paid to field the solving Scale.`
        : "") +
      (winner
        ? ` Top score: ${winner.displayName} (${winner.score}).`
        : "");
    lessons.push({
      type: "good",
      text: `Solving invent: “${name}” · owner ${mp.inventOwnerName || "—"}${
        mp.fieldedByName ? ` · fielded by ${mp.fieldedByName}` : ""
      }.`,
    });
    lessons.push({
      type: "good",
      text: "Rank = 40% crisis impact + 25% craft (challenge) + 20% help given + 15% pace to Scale.",
    });
    lessons.push({
      type: "grow",
      text: "If the place had collapsed, there would be no champion — only a shared loss.",
    });
  } else if (o.kind === "win") {
    headline = "Crisis eased";
    const sidestepped = Boolean(o.meta?.sidestep);
    story =
      `In ${o.year}, ${name} landed in ${m.place}. Crisis meters fell enough for people to breathe. ` +
      (sidestepped
        ? `You sidestepped a ${o.meta?.angle || "challenge"} challenger (once per Quest), then deployed. `
        : `You faced a ${o.meta?.angle || "challenge"} attack, then deployed. `) +
      (m.focus === "personal"
        ? `${m.character?.name || "This person"}'s next years changed.`
        : state.inventionImpact.trim()
          ? `Everyday life: ${state.inventionImpact.trim()}`
          : "A local face of a global problem got smaller.");
    if (sidestepped) {
      lessons.push({
        type: "grow",
        text: `Challenge (${o.meta?.angle || "stress-test"}): sidestepped — you stepped past the critic. Deploy unlocked, but elegance softens.`,
      });
    } else {
      lessons.push({
        type: "good",
        text: `Challenge (${o.meta?.angle || "stress-test"}): ${state.challengeVerdict || "passed"}.`,
      });
    }
    lessons.push({
      type: "good",
      text: `Timing: deployed with feasible claims in ${o.year}, before fail year ${m.collapseYear}.`,
    });
    lessons.push({
      type: "good",
      text: m.focus === "personal"
        ? `${m.character?.name || "This person"}'s next years changed.`
        : `Local → global: ${m.place} is one face of “${state.global?.title || "the larger problem"}”.`,
    });
  } else if (o.kind === "partial") {
    headline = "Not fully solved";
    story =
      `In ${o.year}, ${name} went live in ${m.place} and eased pressure (−${o.meta?.drop || "?"} on the meters), but at least one crisis meter is still above its hold line for a full win. ` +
      `Continue this Quest to invent another step against the remaining crisis, or leave for a different Quest. ` +
      `(In Friends, a partial Scale would not open this screen — the Challenge keeps going until every meter meets its goal.)`;
    lessons.push({
      type: "grow",
      text: "Solo partial: optional continue. Multiplayer: partial Scales accumulate on the shared crisis until someone fully holds the Challenge.",
    });
    if (o.meta?.sidestep) {
      lessons.push({
        type: "grow",
        text: `You sidestepped the ${o.meta.angle || "challenge"} challenger before deploying — a paid dodge (once per Quest), not a defended answer.`,
      });
    } else if (o.meta?.angle) {
      lessons.push({
        type: "good",
        text: `You answered a ${o.meta.angle} challenge before deploying — that discipline matters.`,
      });
    }
  } else if (o.kind === "collapse" && o.meta?.bankrupt) {
    headline = "Out of capital";
    story =
      `In ${o.year}, ${name || "the invention"} never got a real chance in ${m.place}: Budget hit 0$ and the project went broke. ` +
      `Tech cards, Lobby, and R&D spend capital. A docked pathway that eases a crisis pays some back.`;
    lessons.push({
      type: "grow",
      text: "0$ cannot buy more techs. Connect a viable pathway to a crisis to earn Budget.",
    });
    lessons.push({
      type: "grow",
      text: "Lean stacks and same-turn half-refunds keep enough cash to build the next pathway.",
    });
  } else if (o.kind === "collapse" && mp?.multiparty) {
    headline = "Quest collapsed — no champion";
    story =
      `Crisis in ${m.place} broke the Challenge` +
      (o.year ? ` (earliest invent year ${o.year})` : "") +
      `. In friends play everyone loses when the *shared* crisis collapses — meters maxed, or every invent calendar past the fail year. ` +
      `One player Waiting late does not end the Challenge alone while others still invent in the present. ` +
      `There is no winner ranking, only what each invent learned before the end.`;
    lessons.push({
      type: "grow",
      text: "Shared crisis meters still rise on any Wait — meters at 5 end the table for everyone.",
    });
    lessons.push({
      type: "grow",
      text: "Calendar fail is unanimous: the Challenge only times out when every invent has waited to the fail year. Late solo waits do not sink teammates still working in the present.",
    });
  } else if (o.kind === "collapse" && m.focus === "personal") {
    const personalEnd = personalCollapseCopy(o, m);
    headline = personalEnd.title;
    story = personalEnd.lead;
    lessons.push({ type: "grow", text: personalEnd.lead });
  } else if (o.kind === "collapse") {
    headline = "Too late";
    story =
      `By ${o.year}, crisis in ${m.place} broke past what a late invention could fix. ` +
      `Waiting can improve world conditions for your claims — but crisis meters rise. The clock cuts both ways.`;
    lessons.push({ type: "grow", text: "Problems escalate on a clock. Waiting is never free." });
    lessons.push({
      type: "grow",
      text: "Categories were always pickable — the skill is matching how-it-works claims to the year.",
    });
  } else {
    headline = "Quest paused";
    story = "You left the invent. The calendar in that place keeps moving without you.";
  }

  paintOutcomePathway(m, o);
  renderOutcomeLog();

  $("#outcome-headline").textContent = headline;
  $("#outcome-story").textContent = story;
  $("#outcome-lessons").innerHTML = lessons
    .map((l) => `<li class="${l.type}">${escapeHtml(l.text)}</li>`)
    .join("");

  // Cache share payload for the Share card button (vision re-resolved on click)
  const visionSnap = collectVisionForShare();
  // Prefer solving invent texts when multiparty captured them; else local faces
  const inventionHow = String(
    mp?.inventionHow || o.inventionHow || state.inventionHow || ""
  ).trim();
  const inventionImpact = String(
    mp?.inventionImpact || o.inventionImpact || state.inventionImpact || ""
  ).trim();
  const pressure = o.pressure || state.pressure || {};
  const winMax = m?.winMax || {};
  state.sharePayload = {
    kind: o.kind,
    kindLabel: kindLabelForOutcome(o.kind, o.meta),
    inventionName: displayTitle || "Your pathway",
    inventionHow,
    inventionImpact,
    place: m.place,
    year: o.year,
    globalTitle: state.global?.title || "",
    stars: report?.stars ?? 0,
    speedScore: report?.speedScore,
    honestyScore: report?.honestyScore,
    eleganceScore: report?.eleganceScore,
    blurb: story,
    techs: (o.techs || selectedTechs() || [])
      .map((t) => ({
        id: t.id || t.name,
        name: t.name || t.id || "",
        icon: t.icon || "◆",
      }))
      .filter((t) => t.name),
    pressure: { ...pressure },
    winMax: { ...winMax },
    visionUrl: visionSnap.url || o.visionUrl || "",
  };
  if (visionSnap.url) o.visionUrl = visionSnap.url;

  // Foresight: milestones, trends, predictions
  const fs = foresightForStack(
    (o.techs || []).map((t) => t.id),
    state.global?.id || state.mission?.globalId,
    o.year,
    foresightOptions({ seed: state.mission?.id || "outcome" })
  );
  const fg = $("#outcome-foresight");
  if (fg) {
    const card = (kind, label, item) => {
      if (!item) return "";
      const by = item.attribution?.name
        ? `<p class="foresight-attribution">— ${escapeHtml(item.attribution.name)}</p>`
        : "";
      return `<article class="foresight-card foresight-${kind}">
        <div class="foresight-kind">${label} · ${escapeHtml(String(item.year))}</div>
        <p><strong>${escapeHtml(item.headline)}</strong> ${escapeHtml(item.detail)}</p>
        ${by}
      </article>`;
    };
    const html =
      card("milestone", fs.milestone?.authoredStatus === "predicted" ? "Milestone (in play)" : "Milestone", fs.milestone) +
      card("trend", "Trend", fs.trend) +
      card("prediction", "Prediction", fs.prediction);
    fg.innerHTML = html || "<p class='empty-hint'>No foresight cards matched this stack.</p>";
  }

  $("#outcome-techs").innerHTML = (o.techs || [])
    .map(
      (t) => `
      <article class="learn-card">
        <h4><span>${t.icon}</span> ${escapeHtml(t.name)}</h4>
        <p>${escapeHtml(t.learn)}</p>
        <p style="margin-top:0.4rem;font-size:0.8rem;color:var(--text-mute)"><strong>Now:</strong> ${escapeHtml(
          t.maturity?.now || ""
        )}</p>
      </article>`
    )
    .join("") || "<p class='empty-hint'>No technologies were locked in.</p>";
}

/* —— Vision —— */
/**
 * Shared Imagine session per invent in a friends room so A and B see the same
 * server-cached frame (no WS image bytes, no force-on-every-render).
 */
function mpSharedVisionSessionId(seatId) {
  if (!roomBridge.isRoom()) return null;
  const client = roomBridge.client?.();
  const code =
    state.mp?.code || client?.session?.code || client?.snapshot?.code || "room";
  const sid = seatId || roomBridge.getViewId() || roomBridge.myId() || "seat";
  return `room-${String(code).slice(0, 24)}-seat-${String(sid).slice(0, 40)}`;
}

/** Content key for the invent currently on screen (skip redundant Imagine calls). */
function visionContentKey() {
  const techs = (state.selectedTechIds || []).slice().sort().join(",");
  const beat = state.challengeVisionBeat;
  const beatBit = beat
    ? `${beat.angle || ""}|${beat.phase || ""}|${beat.move || ""}|${String(beat.response || "").slice(0, 80)}`
    : "";
  // Include host visionRev so followers re-peek when owner finishes a new frame
  const viewId = roomBridge.isRoom() ? roomBridge.getViewId() || "" : "solo";
  const vRev =
    roomBridge.isRoom() && viewId
      ? roomBridge.invent?.(viewId)?.visionRev || state.mpVisionRev || 0
      : 0;
  const pathBit = visionPathwaysFromBoard(state.pathwayBoard, techById)
    .map((p) => {
      const ids = (p.techs || []).map((t) => t.id).sort().join(",");
      const how = String(p.howText || "").replace(/\s+/g, " ").trim().slice(0, 400);
      const touch = (p.touching || []).map((g) => g.id).filter(Boolean).sort().join(",");
      return `${ids}:${p.status || "idea"}:${touch}:${how}`;
    })
    .join("||");
  return [
    viewId,
    state.mission?.id || "",
    state.year || "",
    state.deployStage || "",
    techs,
    pathBit,
    visionPeopleMood(state.pathwayBoard),
    beatBit,
    `rev:${vRev}`,
  ].join("¦");
}

/** Rate-limit owner → room "frame ready" so followers re-peek the shared cache. */
let lastVisionPublishAt = 0;
function roomPublishVisionReady(meta = {}) {
  if (!roomBridge.isRoom()) return;
  if (roomVisionFollowOnly()) return;
  const me = roomBridge.myId?.();
  const targetSeatId = roomBridge.getViewId() || me;
  // Only invent owner (or active seat) may publish — avoids reject spam in logs
  const mayPublish =
    Boolean(me && targetSeatId && me === targetSeatId) ||
    Boolean(roomBridge.isMyTurn?.());
  if (!mayPublish) return;
  const now = Date.now();
  if (now - lastVisionPublishAt < 1500) return;
  lastVisionPublishAt = now;
  try {
    roomBridge.send({
      type: "sync_vision",
      payload: {
        targetSeatId,
        sessionId: meta.sessionId || mpSharedVisionSessionId(targetSeatId),
      },
    });
  } catch {
    /* offline */
  }
}

/**
 * Soft poll while viewing someone else's invent — only if we still have no frame.
 * Once we have a shared image, vision_sync is enough (no loading flicker).
 */
let roomFollowVisionPoll = null;
function startRoomFollowVisionPoll() {
  stopRoomFollowVisionPoll();
  if (!roomBridge.isRoom() || !roomVisionFollowOnly()) return;
  roomFollowVisionPoll = setInterval(() => {
    if (!roomBridge.isRoom() || !roomVisionFollowOnly()) {
      stopRoomFollowVisionPoll();
      return;
    }
    // Already showing their invent — rely on vision_sync for updates
    if (state.vision?.currentUrl) return;
    lastRoomVisionKey = "";
    roomVisionPendingKey = "";
    if (state.vision) state.vision.lastFingerprint = "";
    scheduleRoomVisionRefresh({ immediate: true });
  }, 4000);
}
function stopRoomFollowVisionPoll() {
  if (roomFollowVisionPoll) {
    clearInterval(roomFollowVisionPoll);
    roomFollowVisionPoll = null;
  }
}

/** True if we should only peek the shared cache (not generate a new image). */
function roomVisionFollowOnly() {
  if (!roomBridge.isRoom()) return false;
  if (state.challengeSpectator) return true;
  const me = roomBridge.myId();
  const view = roomBridge.getViewId();
  return Boolean(me && view && me !== view);
}

let lastRoomVisionKey = "";
let roomVisionScheduleTimer = null;
let roomVisionPendingKey = "";
/** Last invent seat we painted into state — detect view switches */
let lastHydratedViewSeatId = null;

/**
 * Debounced room vision — only when invent content / seat actually changed.
 * Does NOT reset the timer on every WS patch (that prevented generation forever).
 */
function scheduleRoomVisionRefresh(opts = {}) {
  if (!roomBridge.isRoom()) return;
  const key = visionContentKey();
  // Already showing this invent frame
  if (!opts.force && key === lastRoomVisionKey && state.vision?.currentUrl) return;
  // Same content already queued — leave the pending timer alone
  if (!opts.force && roomVisionScheduleTimer && roomVisionPendingKey === key) return;

  roomVisionPendingKey = key;
  clearTimeout(roomVisionScheduleTimer);
  const delay = opts.immediate ? 250 : 1100;
  roomVisionScheduleTimer = setTimeout(() => {
    roomVisionScheduleTimer = null;
    roomVisionPendingKey = "";
    try {
      updateVision({
        // Short inner debounce — outer schedule already waited
        debounceMs: opts.immediate ? 80 : 200,
        force: Boolean(opts.force),
        context: opts.context,
        immediate: Boolean(opts.immediate),
      });
    } catch (e) {
      console.warn("[room vision]", e);
    }
  }, delay);
}

/**
 * Snap view to *your* invent. Only when explicitly forced (turn start / leave follow).
 * Do NOT auto-snap every patch while it is your turn — that blocked helpers from
 * staying on someone else's deploy-ready invent to Pilot/Scale.
 */
function ensureRoomViewSeatForLocalPlayer(opts = {}) {
  if (!roomBridge.isRoom()) return false;
  const me = roomBridge.myId();
  if (!me) return false;
  // Stay on follow when spectating challenge/deploy of someone else
  if (state.challengeSpectator && !opts.forceSelf) return false;
  const view = roomBridge.getViewId();
  if (view === me) return false;
  // Explicit only — never yank the active player off a helper deploy mid-turn
  if (!opts.forceSelf) return false;
  roomBridge.setViewSeat(me);
  return true;
}

/**
 * Map server invent.deployStage → solo workshop deployStage.
 * @param {string} [forgeStage]
 */
function soloDeployStageFromChallenge(forgeStage) {
  const map = {
    none: "none",
    pilot_ok: "pilot",
    pilot: "pilot",
    scaled: "scale",
    scale: "scale",
    new_normal: "new_normal",
  };
  return map[forgeStage] || "none";
}

/**
 * Open Pilot/Scale bay for the *viewed* invent as the active player (owner or helper).
 * Not spectator — Try Pilot / Scale enabled when canRunDeploy().
 * Challenge remains owner-only; invent is locked after Challenge pass.
 *
 * @param {object|null} invent
 * @param {{ helper?: boolean, ownerName?: string }} [opts]
 */
function enterDeployBayInteractive(invent, opts = {}) {
  // Clear combat/spectator locks — Deploy is a separate screen
  state.challengeSpectator = false;
  state.challengePosePending = false;
  challengeCombatBusy = false;
  document.body.classList.remove("challenge-spectator", "challenge-pose-pending");
  setChallengePoseBusy(false, { judging: false });

  state.challengePassed = true;
  state.deployUnlocked = true;
  state.turnPhase = "between_stages";
  state.scrutinyMoveMode = null;
  if (invent) {
    state.deployStage = soloDeployStageFromChallenge(invent.deployStage);
    // Always take pool from *this* invent — never keep another invent's Pilot pool
    state.stagedDropPool = invent.stagedDropPool || 0;
    state.stagedDropRemaining =
      invent.deployStage === "pilot_ok"
        ? invent.stagedDropPool || 0
        : invent.deployStage === "scaled" || invent.deployStage === "new_normal"
          ? 0
          : invent.stagedDropPool || 0;
    state.dropPilotApplied =
      invent.deployStage === "pilot_ok" ||
      invent.deployStage === "scaled" ||
      invent.deployStage === "new_normal"
        ? 1
        : 0;
    state.dropScaleApplied =
      invent.deployStage === "scaled" || invent.deployStage === "new_normal" ? 1 : 0;
    if (invent.deployStage === "new_normal" || invent.deployStage === "scaled") {
      state.stagedDropRemaining = 0;
    }
    if (invent.inventionName != null) state.inventionName = invent.inventionName || "";
    if (invent.inventionHow != null) state.inventionHow = invent.inventionHow || "";
    if (invent.inventionImpact != null) state.inventionImpact = invent.inventionImpact || "";
    if (invent.stack) {
      state.selectedTechIds = invent.stack.map((x) => x.techId || x);
    }
  }

  const prevScreen = state.screen;
  state.screen = "deploy";
  $$(".screen").forEach((el) =>
    el.classList.toggle("active", el.id === "screen-deploy")
  );
  hangupVoiceOnScreenChange(prevScreen, "deploy");

  const lead = $("#deploy-screen-lead");
  if (lead) {
    const who = opts.ownerName || "this invent";
    lead.textContent = opts.helper
      ? `Fielding ${who} — Pilot / Scale (you pay). Invent locked after Challenge.`
      : "Challenge cleared. Field this invent: Pilot, then Scale to update the shared crisis.";
  }
  const fb = $("#deploy-feedback");
  if (fb && !state.lastDeployRoll) {
    fb.hidden = true;
    fb.innerHTML = "";
  }

  syncPressureHudFromRoom();
  renderDeployBay();
  renderDeployHud();
  renderMpChrome();
  applyEndTurnChrome();
  applyDeployWatchOnlyLock();
  updateChallengeButton();
  setDeploySideTab(state.deploySideTab || "vision");
}

/**
 * On your seat-turn start: open Deploy if *your* invent already cleared Challenge,
 * otherwise workshop Invent. Do not dump a deploy-locked invent onto Invent as if
 * it were still writable.
 */
function openRoomTurnStartScreenForOwnInvent() {
  if (!roomBridge.isRoom() || !roomBridge.isMyTurn()) return;
  const me = roomBridge.myId();
  if (!me) return;
  roomBridge.setViewSeat(me);
  try {
    roomBridge.hydrateSoloState(state, { global: state.global });
  } catch {
    /* ignore */
  }
  syncWriteSnapshotFromState();
  lastHydratedViewSeatId = me;
  lastRoomVisionKey = "";
  const inv = roomBridge.invent(me);
  const finePhase =
    roomBridge.inventPhaseOf?.(me) || deriveInventPhase(inv) || "invent";
  if (finePhase === "deploy_ready" || finePhase === "scale_ready") {
    enterDeployBayInteractive(inv, {
      helper: false,
      ownerName: "your invent",
    });
    scheduleRoomVisionRefresh({ immediate: true, context: "challenge" });
    return;
  }
  if (finePhase === "challenge") {
    // Resume own mid-challenge on Challenge screen (not fail-locked)
    state.challengeSpectator = false;
    document.body.classList.remove("challenge-spectator");
    const prevScreen = state.screen;
    state.screen = "challenge-step";
    $$(".screen").forEach((el) =>
      el.classList.toggle("active", el.id === "screen-challenge-step")
    );
    hangupVoiceOnScreenChange(prevScreen, "challenge-step");
    renderChallengeStep();
    renderMpChrome();
    scheduleRoomVisionRefresh({ immediate: true, context: "challenge" });
    return;
  }
  // invent / challenge_locked / fielded / abandoned — workshop
  // (challenge_locked stays frozen; Face again / Reopen from invent UI)
  if (state.screen !== "workshop") {
    state.screen = "workshop";
    $$(".screen").forEach((el) =>
      el.classList.toggle("active", el.id === "screen-workshop")
    );
  }
  renderWorkshop();
  renderMpChrome();
  scheduleRoomVisionRefresh({ immediate: true });
}

/**
 * After hydrate / seat change: keep lastWriteSnapshot in sync so we don't
 * treat another player's prose as our "previous" edit (false contribution).
 */
function syncWriteSnapshotFromState() {
  state.lastWriteSnapshot = {
    name: state.inventionName || "",
    how: state.inventionHow || "",
    impact: state.inventionImpact || "",
  };
}

function ensureVision() {
  if (GAME.decisionsApiOnly) return;
  const root = $("#vision-root");
  if (!root) return;
  if (!state.vision) state.vision = new VisionRenderer(root);
  state.vision.onTrace = (info) => recordAiTrace(info);
  const chRoot = $("#challenge-vision-root");
  if (chRoot) state.vision.addMirror(chRoot);
  const miniRoot = $("#ws-vision-mini");
  if (miniRoot) state.vision.addMirror(miniRoot);
}

/** Build challengeBeat for Imagine from current scrutiny / last response */
function buildChallengeVisionBeat() {
  if (state.screen !== "challenge-step" && !state.challengeVisionBeat) return null;
  if (state.challengeVisionBeat) return state.challengeVisionBeat;
  const enc = activeEncounter(state.scrutiny);
  const angleId = enc?.angleId || state.challengeAngle;
  if (!angleId) return null;
  const meta = CHALLENGE_ANGLES.find((a) => a.id === angleId);
  return {
    angle: angleId,
    label: meta?.label || enc?.label || angleId,
    phase: enc?.cleared ? "cleared" : "posed",
    speech: enc?.speech || state.challengeText || "",
    question: enc?.question || state.challengeQuestion || "",
    move: "",
    response: "",
    quality: "",
  };
}

function setChallengeVisionBeat(partial) {
  const base = buildChallengeVisionBeat() || {};
  state.challengeVisionBeat = { ...base, ...partial };
}

function updateChallengeVisionLabels() {
  const nameEl = $("#challenge-vision-stage-name");
  const blurbEl = $("#challenge-vision-stage-blurb");
  if (!nameEl || !blurbEl) return;
  const beat = state.challengeVisionBeat || buildChallengeVisionBeat();
  if (!beat?.angle) {
    nameEl.textContent = `Under challenge · ${state.year}`;
    blurbEl.textContent = "How this place looks while a critic presses the idea.";
    return;
  }
  const label = beat.label || beat.angle;
  if (beat.phase === "cleared") {
    nameEl.textContent = `Cleared · ${state.year}`;
    blurbEl.textContent = `${label} answered — the place can move toward fielding.`;
  } else if (beat.move === "defend") {
    nameEl.textContent = `Defense · ${label}`;
    blurbEl.textContent =
      beat.quality === "hit"
        ? "Your answer lands in the scene."
        : beat.quality === "glance"
          ? "A partial answer — tension remains."
          : "The room is not yet convinced.";
  } else if (beat.move === "fix") {
    nameEl.textContent = `Fix under fire · ${label}`;
    blurbEl.textContent = "The invention changes while still under pressure.";
  } else if (beat.move === "sidestep") {
    nameEl.textContent = `Sidestep · ${label}`;
    blurbEl.textContent = "You move on without a full public answer.";
  } else {
    nameEl.textContent = `${label} · ${state.year}`;
    blurbEl.textContent = "The critic is on stage — same place, harder questions.";
  }
}

/**
 * @param {{ immediate?: boolean, force?: boolean, debounceMs?: number, context?: "invent"|"challenge" }} opts
 */
function updateVision(opts = {}) {
  if (GAME.decisionsApiOnly || !state.mission) return;

  const contentKey = visionContentKey();
  // Rooms: skip only when we already have a frame for this exact invent content
  if (roomBridge.isRoom() && !opts.force) {
    if (contentKey === lastRoomVisionKey && state.vision?.currentUrl) {
      return;
    }
  }

  ensureVision();
  if (!state.vision) return;
  if (!briefingOwnsRoot($("#vision-root"))) seedLearningVisionStill();

  const pathways = visionPathwaysFromBoard(state.pathwayBoard, techById);
  const givens = visionGivensFromBoard(state.pathwayBoard, pathways);
  const techsFromPathways = [];
  const seenTech = new Set();
  for (const p of pathways) {
    for (const t of p.techs || []) {
      if (!t?.id || seenTech.has(t.id)) continue;
      const full = techById(t.id);
      if (full) {
        seenTech.add(t.id);
        techsFromPathways.push(full);
      }
    }
  }
  const techs = techsFromPathways.length ? techsFromPathways : selectedTechs();
  const stage = currentStage();
  const inventName = $("#vision-stage-name");
  const inventBlurb = $("#vision-stage-blurb");
  if (inventName) inventName.textContent = `${stage.name} · ${state.year}`;
  const miniStage = $("#ws-vision-mini-stage");
  if (miniStage) miniStage.textContent = `${stage.name} · ${state.year}`;
  if (inventBlurb) {
    const who =
      roomBridge.isRoom() && roomBridge.viewingOther?.()
        ? " · their invent (shared)"
        : roomBridge.isRoom()
          ? " · your invent"
          : "";
    inventBlurb.textContent = `${stage.blurb}${who}`;
  }
  updateChallengeVisionLabels();

  const outcomeKind = opts.outcomeKind || null;
  // Outcome frames are the session climax. A leftover challenge beat must
  // not count as "on challenge" or the final panel redraws the critic scene.
  const onChallenge =
    !outcomeKind &&
    (opts.context === "challenge" ||
      state.screen === "challenge-step" ||
      Boolean(state.challengeVisionBeat));

  // Attach renderer status/loading to the visible panel
  if (onChallenge && state.screen === "challenge-step") {
    state.vision.attach($("#challenge-vision-root"));
    state.vision.addMirror($("#vision-root"));
  } else if (state.screen === "deploy") {
    state.vision.attach($("#deploy-vision-root"));
    state.vision.addMirror($("#vision-root"));
  } else if (state.screen === "workshop") {
    state.vision.attach($("#vision-root"));
    state.vision.addMirror($("#challenge-vision-root"));
    state.vision.addMirror($("#deploy-vision-root"));
    state.vision.addMirror($("#ws-vision-mini"));
  }

  const challengeBeat = onChallenge ? buildChallengeVisionBeat() : null;
  // Only follow shared cache when viewing *someone else's* invent (or spectating).
  // Owner always generates (unless waiting on empty first paint without force).
  const followOnly = roomVisionFollowOnly() && !opts.force;
  const sharedSessionId = roomBridge.isRoom()
    ? mpSharedVisionSessionId(roomBridge.getViewId())
    : null;
  if (sharedSessionId) {
    state.vision.setSessionId(sharedSessionId);
  }

  // Mark key only when we actually queue a request (not before ensureVision)
  if (roomBridge.isRoom()) lastRoomVisionKey = contentKey;

  const viewId = roomBridge.isRoom() ? roomBridge.getViewId() : null;
  const visionRev =
    (viewId && roomBridge.invent?.(viewId)?.visionRev) || state.mpVisionRev || 0;

  // While watching another invent, keep soft-polling until we leave
  if (followOnly) startRoomFollowVisionPoll();
  else stopRoomFollowVisionPoll();

  const primaryRoot =
    onChallenge && state.screen === "challenge-step"
      ? $("#challenge-vision-root")
      : state.screen === "deploy"
        ? $("#deploy-vision-root")
        : $("#vision-root");
  if (briefingOwnsRoot(primaryRoot) && !opts.force && !opts.prewarm) return;

  const shouldRun = storyVisionGuard(opts);
  const superheroMode = isSuperheroVisualsActive();
  const heroDomains = superheroMode
    ? superheroDomainsForTechIds(techsFromPathways.map((t) => t.id))
    : [];
  state.vision.setState({
    stageId: stage.id,
    stage,
    challenge: {
      id: state.mission.id,
      title: state.mission.title,
      // Full scenario text — locked geography for every vision regenerate
      problem: state.mission.scene,
      scene: state.mission.scene,
      place: state.mission.place,
      visionTheme: state.mission.visionTheme,
    },
    techs,
    pathways,
    givens,
    peopleMood: visionPeopleMood(state.pathwayBoard),
    year: state.year,
    place: state.mission.place,
    pressure: state.pressure,
    challengeBeat,
    superheroMode,
    heroDomains,
    outcomeKind,
    immediate: Boolean(opts.immediate),
    force: Boolean(opts.force) && !followOnly,
    debounceMs:
      typeof opts.debounceMs === "number"
        ? opts.debounceMs
        : roomBridge.isRoom()
          ? 400
          : undefined,
    sessionId: sharedSessionId || undefined,
    followOnly,
    visionRev,
    shouldRun,
    onFrame: !superheroMode
      ? undefined
      : (info) => {
          const rawUrl = info?.rawImageUrl;
          if (!rawUrl) return;
          if (info.outcomeKind) {
            const next = String(rawUrl);
            const current = String(state.superheroStory.climaxUrl || "");
            // A generated data URL is the climax. Do not replace a durable
            // frame with a blob or remote URL the share canvas cannot draw.
            if (next.startsWith("data:image") || !current.startsWith("data:image")) {
              state.superheroStory.climaxUrl = next;
            }
            state.superheroStory.climaxPending = false;
            if (state.outcome?.superheroMode) {
              state.outcome.superheroStory = { ...state.superheroStory };
              if (state.screen === "outcome") {
                paintOutcomeComic(state.mission, state.outcome);
              }
            }
          } else if (info.challengeBeat?.angle) {
            state.superheroStory.challengerUrl = rawUrl;
            state.superheroStory.challengerAngle =
              info.challengeBeat.label || info.challengeBeat.angle;
            state.superheroStory.challengerCaption =
              info.challengeBeat.response ||
              info.challengeBeat.question ||
              info.challengeBeat.speech ||
              "";
          } else if (!info.heroDomains?.length && !state.superheroStory.openingUrl) {
            state.superheroStory.openingUrl = rawUrl;
          }
        },
    // Owner only: tell the room a new shared frame is ready
    onGenerated: followOnly
      ? undefined
      : (meta) => {
          roomPublishVisionReady(meta);
        },
    onSettled: typeof opts.onSettled === "function" ? opts.onSettled : undefined,
  });
}

function syncDeveloperAiTraceTab() {
  const inspect = $("#tab-aitrace");
  const vision = $("#tab-vision");
  const log = $("#tab-log");
  const tabs = inspect?.closest(".side-tabs") || vision?.closest(".side-tabs");
  if (inspect) inspect.hidden = !state.developer;
  if (vision) vision.hidden = false;
  if (log) log.hidden = false;
  if (tabs) tabs.hidden = false;
  if (!state.developer && state.sideTab === "aitrace") setSideTab("vision");
}

function renderAiTrace() {
  const list = $("#aitrace-list");
  const detail = $("#aitrace-detail");
  const badge = $("#aitrace-badge");
  const counts = aiTraceFilterCounts();
  const filter = aiTraceFilter();
  const rows = listAiTrace();
  const selected = selectedAiTrace();
  const latest = listAiTrace({ filter: "all" })[0] || null;
  $$("[data-ai-trace-filter]").forEach((btn) => {
    const key = btn.getAttribute("data-ai-trace-filter");
    const n = key === "text" ? counts.text : key === "image" ? counts.image : counts.all;
    const label = key === "text" ? "Text" : key === "image" ? "Images" : "All";
    btn.classList.toggle("is-active", key === filter);
    btn.setAttribute("aria-pressed", key === filter ? "true" : "false");
    btn.textContent = `${label} (${n})`;
  });
  if (badge) {
    if (!state.developer || !latest) {
      badge.hidden = true;
      badge.textContent = "";
    } else {
      badge.hidden = false;
      badge.textContent = aiTraceBadgeLabel(latest);
    }
  }
  if (list) {
    if (!counts.all) {
      list.innerHTML = `<p class="muted sm" style="padding:0.5rem">No calls yet.</p>`;
    } else if (!rows.length) {
      list.innerHTML = `<p class="muted sm" style="padding:0.5rem">No ${
        filter === "image" ? "image" : "text"
      } calls in this list.</p>`;
    } else {
      list.innerHTML = rows
        .map((e) => {
          const when = new Date(e.ts).toLocaleTimeString();
          const st = e.cancelled
            ? "cancelled"
            : e.ok
              ? `${e.ms}ms${e.source ? ` · ${escapeHtml(e.source)}` : ""}`
              : "error";
          return `<button type="button" class="ai-trace-item${
            selected?.id === e.id ? " is-active" : ""
          }" data-ai-trace-id="${escapeHtml(e.id)}" role="listitem">
            <strong>${escapeHtml(e.mode)}</strong>
            <span class="muted">${escapeHtml(when)} · ${escapeHtml(st)}</span>
          </button>`;
        })
        .join("");
    }
  }
  if (detail) {
    if (!counts.all) {
      detail.innerHTML = `<p class="muted sm">No calls yet — place an idea, imagine a scene, or summon a challenger.</p>`;
    } else if (!selected) {
      detail.innerHTML = `<p class="muted sm">No ${
        filter === "image" ? "image" : "text"
      } calls — switch the filter to see the rest.</p>`;
    } else {
      const err = selected.error
        ? `<p class="muted sm">Error: ${escapeHtml(selected.error)}</p>`
        : "";
      const preview =
        selected.kind === "image" && selected.previewUrl
          ? `<img class="ai-trace-preview" alt="Imagine result" src="${escapeHtml(
              selected.previewUrl
            )}" />`
          : selected.kind === "image"
            ? `<p class="muted sm">Image preview expired from inspect (prompt and metadata remain).</p>`
            : "";
      detail.innerHTML = err + preview + aiTraceDetailBlocks(selected);
    }
  }
}

function bindCoInventorTabMode() {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const mql = window.matchMedia(CO_TAB_MQ);
  const onChange = () => {
    if (!mql.matches) bringAssessmentHome(document);
    if (workshopTutorCallActive()) {
      setSideTab("coinventor");
      return;
    }
    if (
      !mql.matches &&
      (state.sideTab === "coinventor" || state.sideTab === "assessment") &&
      !visionPaneAway()
    ) {
      setSideTab("vision");
      return;
    }
    if (!mql.matches && state.sideTab === "assessment" && visionPaneAway()) {
      setSideTab("coinventor");
      return;
    }
    applyInventSidePanes();
  };
  if (typeof mql.addEventListener === "function") mql.addEventListener("change", onChange);
  else mql.addListener?.(onChange);
  onChange();
}

function setSideTab(tab) {
  if (typeof GAME !== "undefined" && GAME.decisionsApiOnly) {
    if (tab !== "assessment" && tab !== "log" && tab !== "aitrace") {
      tab = "assessment";
    }
    if (tab === "aitrace" && !state.developer) tab = "assessment";
    state.sideTab = tab;
    applyInventSidePanes();
    if (tab === "assessment") renderDecisionsAssessmentOverview();
    if (tab === "log") renderCaptainLog();
    if (tab === "aitrace") renderAiTrace();
    return;
  }
  const visionAway = visionPaneAway();
  const coTab = isCoInventorTabMode();
  const assessmentAvailable = coTab && !assessmentPaneAway();
  const tutorCall = workshopTutorCallActive();
  if (tutorCall && (coTab || visionAway) && !(tab === "assessment" && assessmentAvailable)) {
    tab = "coinventor";
  }
  if (tab === "coinventor" && !visionAway && !coTab) tab = "vision";
  if (tab === "vision" && visionAway) tab = "coinventor";
  if (tab === "aitrace" && !state.developer) tab = visionAway ? "coinventor" : "vision";
  if (tab === "assessment" && !assessmentAvailable) {
    tab = visionAway ? "coinventor" : "vision";
  }
  if (tab !== "aitrace" && tab !== "log" && tab !== "coinventor" && tab !== "assessment") tab = "vision";
  // Quest start writes state.sideTab before this runs. Always restamp the
  // buttons and panes so a highlighted Assessment tab cannot sit on Future vision.
  const same = state.sideTab === tab;
  state.sideTab = tab;
  $$(".side-tab[data-tab]").forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });
  applyInventSidePanes();
  if (tab === "assessment" && tutorCall) {
    $("#side-assessment")?.scrollIntoView({ block: "nearest" });
  }
  if (same) return;
  if (tab === "vision" || tab === "coinventor") {
    ensureCoInventor();
  }
  if (tab === "vision") {
    requestAnimationFrame(() => {
      ensureVision();
      seedLearningVisionStill();
      if (roomBridge.isRoom()) scheduleRoomVisionRefresh({ immediate: true });
      else updateVision({ context: "invent" });
    });
  }
  if (tab === "aitrace") renderAiTrace();
  if (tab === "log") renderCaptainLog();
  refreshCoachMarks();
}

/** Stay pinned to the newest line until the reader scrolls up. */
let captainLogFollowLatest = true;
let captainLogHoldScroll = false;

function captainLogAtEnd(el) {
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight <= 32;
}

function syncCaptainLogLatestButton() {
  const btn = $("#captain-log-latest");
  const list = $("#captain-log-list");
  if (!btn) return;
  const overflow = Boolean(list && list.scrollHeight - list.clientHeight > 8);
  btn.hidden = !(overflow && !captainLogFollowLatest);
}

function scrollCaptainLogToEnd() {
  const list = $("#captain-log-list");
  if (!list) return;
  captainLogFollowLatest = true;
  captainLogHoldScroll = true;
  list.scrollTop = list.scrollHeight;
  captainLogHoldScroll = false;
  syncCaptainLogLatestButton();
}

function captainLogEntriesHtml(rows) {
  return rows
    .map((e) => {
      const when = new Date(e.ts).toLocaleTimeString();
      const tone = ["green", "yellow", "red"].includes(e.tone) ? e.tone : "neutral";
      const ideas = (Array.isArray(e.ideas) && e.ideas.length ? e.ideas : e.names || []).filter(Boolean);
      const ideaRows = ideas.map((n) =>
        n && typeof n === "object"
          ? { text: String(n.text || "").trim(), tech: String(n.tech || "").trim() }
          : { text: String(n || "").trim(), tech: "" }
      );
      const ideasHtml = ideaRows
        .filter((row) => row.text || row.tech)
        .map((row) => {
          const tech = row.tech
            ? `<span class="captain-log-emtech">${escapeHtml(row.tech)}</span>`
            : "";
          const text = row.text
            ? `<span class="captain-log-idea-text">${escapeHtml(row.text)}</span>`
            : "";
          return `<p class="captain-log-idea">${tech}${text}</p>`;
        })
        .join("");
      const description = String(e.description || "").trim();
      const shownIdeas = new Set(ideaRows.map((row) => row.text));
      const pathwayText = `<span class="captain-log-pathway-text">${escapeHtml(description)}</span>`;
      const descHtml =
        description && !shownIdeas.has(description)
          ? e.partOf
            ? `<p class="captain-log-partof">part of ${pathwayText} pathway</p>`
            : `<p class="captain-log-pathway">${pathwayText}</p>`
          : "";
      const concern = String(e.concern || "").trim();
      const concernHtml = concern
        ? `<p class="captain-log-concern">${escapeHtml(concern)}</p>`
        : "";
      const reply = String(e.reply || "").trim();
      const replyHtml = reply ? `<p class="captain-log-reply">${escapeHtml(reply)}</p>` : "";
      const detailText = visibleLogDetail(e.title, e.detail);
      const detail = detailText
        ? `<p class="captain-log-detail">${escapeHtml(detailText)}</p>`
        : "";
      return `<article class="captain-log-entry is-${tone}" role="listitem">
        <span class="captain-log-lamp" aria-hidden="true"></span>
        <div class="captain-log-title">${escapeHtml(visibleLogTitle(e.title))} <span class="captain-log-when muted">${escapeHtml(when)}</span></div>
        ${ideasHtml}${descHtml}${concernHtml}${replyHtml}${detail}
      </article>`;
    })
    .join("");
}

function renderOutcomeLog() {
  const host = $("#outcome-log");
  const list = $("#outcome-log-list");
  const summary = $("#outcome-log-summary");
  if (!host || !list) return;
  const kind = state.outcome?.kind;
  const show = kind === "win" || kind === "partial" || kind === "collapse";
  host.hidden = !show;
  if (!show) {
    host.open = false;
    return;
  }
  const rows = listCaptainLog({ order: "chrono", filter: "all" });
  if (summary) {
    summary.textContent = rows.length ? `Captain's log (${rows.length})` : "Captain's log";
  }
  list.innerHTML = rows.length
    ? captainLogEntriesHtml(rows)
    : `<p class="muted sm" style="padding:0.65rem">Nothing was logged this quest.</p>`;
}

function renderCaptainLog() {
  const list = $("#captain-log-list");
  const counts = captainLogFilterCounts();
  const filter = captainLogFilter();
  const rows = listCaptainLog({ order: "chrono" });
  $$("[data-captain-log-filter]").forEach((btn) => {
    const key = btn.getAttribute("data-captain-log-filter");
    const n = key === "action" ? counts.action : key === "assessment" ? counts.assessment : counts.all;
    const label = key === "action" ? "Actions" : key === "assessment" ? "Assessments" : "All";
    btn.classList.toggle("is-active", key === filter);
    btn.setAttribute("aria-pressed", key === filter ? "true" : "false");
    btn.textContent = `${label} (${n})`;
  });
  if (!list) return;
  const follow = captainLogFollowLatest;
  const keepTop = list.scrollTop;
  captainLogHoldScroll = true;
  if (!counts.all) {
    list.innerHTML = `<p class="muted sm" style="padding:0.65rem">Nothing logged yet — place a tile, end a turn, or wait for a score.</p>`;
  } else if (!rows.length) {
    const which = filter === "assessment" ? "assessments" : "actions";
    list.innerHTML = `<p class="muted sm" style="padding:0.65rem">No ${which} in this list.</p>`;
  } else {
    list.innerHTML = captainLogEntriesHtml(rows);
  }
  if (follow) list.scrollTop = list.scrollHeight;
  else list.scrollTop = keepTop;
  captainLogHoldScroll = false;
  syncCaptainLogLatestButton();
  if (follow) {
    requestAnimationFrame(() => {
      if (!captainLogFollowLatest || captainLogHoldScroll) return;
      const live = $("#captain-log-list");
      if (!live) return;
      captainLogHoldScroll = true;
      live.scrollTop = live.scrollHeight;
      captainLogHoldScroll = false;
      syncCaptainLogLatestButton();
    });
  }
}

function setChallengeSideTab() {
  state.challengeSideTab = "vision";
  const vision = $("#side-challenge-vision");
  const co = $("#side-challenge-coinventor");
  if (vision) vision.hidden = false;
  if (co) co.hidden = false;
  ensureCoInventor();
  requestAnimationFrame(() => {
    ensureVision();
    if (roomBridge.isRoom()) {
      scheduleRoomVisionRefresh({ immediate: true, context: "challenge" });
    } else {
      updateVision({ context: "challenge", immediate: true });
    }
  });
}

function refreshChallengeVision(partialBeat, opts = {}) {
  if (partialBeat) setChallengeVisionBeat(partialBeat);
  else if (!state.challengeVisionBeat) setChallengeVisionBeat({ phase: "posed" });
  updateChallengeVisionLabels();
  if (roomBridge.isRoom() && !opts.force) {
    scheduleRoomVisionRefresh({
      immediate: opts.immediate !== false,
      context: "challenge",
    });
    return;
  }
  lastRoomVisionKey = "";
  updateVision({
    context: "challenge",
    immediate: opts.immediate !== false,
    force: Boolean(opts.force),
    debounceMs: opts.debounceMs,
  });
}

/* —— Co-inventor —— */
function coInventorRootEl() {
  if (state.screen === "challenge-step") return $("#ch-co-inventor-root");
  if (state.screen === "deploy") return $("#dep-co-inventor-root");
  return $("#co-inventor-root");
}

function onWorkshopTutorCallChange(active) {
  const layout = $("#screen-workshop .workshop-layout");
  setTutorVisionCall(layout, active);
  if (active) {
    bringCoInventorHome(document);
    setCoInventorCollapsed(false);
    if (isCoInventorTabMode() || visionPaneAway()) setSideTab("coinventor");
    if (isVisionStackMode()) {
      $("#side-coinventor")?.scrollIntoView({ block: "start" });
    }
  }
  applyInventSidePanes();
}

function pathwayInventSurface() {
  return state.screen === "workshop" && isPathwayInventUi() ? "pathway" : "legacy";
}

function maybeSeedCoInventorWelcome() {
  if (!state.coInventor) return;
  if (state.screen !== "workshop") return;
  if (wishFirstUi.isOpen()) return;
  const tutor = isLearningTutorSessionActive();
  const key = tutor ? "tutor" : "coinventor";
  if ((state.coInventor.historyLength?.(key) || 0) > 0) return;
  if ((state.coInventor.activeHistoryLength?.() || 0) > 0) return;
  const mission = state.mission;
  if (!mission) return;
  const place = mission.place || "this place";
  const year = mission.startYear || GAME.startYear;
  const welcome = tutor
    ? `**${place}**, ${year} — I'm your **AI tutor**. Look at this place in **Future vision**: what's one thing you notice first?`
    : `Ready when you are at **${place}** (${year}) — pick an emTech on the left, or ask what could help here. Use **Look Ahead** whenever an idea needs the curve to catch up.`;
  state.coInventor.pushAssistant(
    {
      message: welcome,
      proposals: emptyProps(),
      teaching: [],
    },
    { local: true }
  );
}

function seedWishFirstHandoverChat({ card, result } = {}) {
  if (!state.coInventor) return;
  if (state.screen !== "workshop") return;
  const mission = state.mission;
  if (!mission) return;
  const techId = card?.techId || result?.techId;
  const hero = superheroForTech(techId);
  const techName = TECHS.find((t) => t.id === techId)?.name || card?.techName || techId || "this technology";
  const place = mission.place || "this place";
  const year = state.year || mission.startYear || GAME.startYear;
  const draftTitle = result?.draftTitle || card?.draftTitle || "your first plan";
  const outcome = result?.outcome || {};
  const gaps = [
    ...(Array.isArray(outcome.blockedCrises) ? outcome.blockedCrises : []),
    ...(Array.isArray(outcome.unpluggedCrises) ? outcome.unpluggedCrises : []),
  ].filter(Boolean);
  const gapList =
    gaps.length <= 2 ? gaps.join(" or ") : `${gaps.slice(0, 2).join(", ")} (+${gaps.length - 2} more)`;

  let message;
  if (outcome.earlyBlocked) {
    message = `I've put **${techName}** in your hands and wired **${draftTitle}** onto **${place}** — it's ahead of ${year}. From here, you're in command: try **+2 yrs** to let the technology catch up, or edit your plan for today.`;
  } else if (gaps.length) {
    const trustNote = outcome.hasTrustGap
      ? ", and no technology earns community trust without a **Town Rule**"
      : "";
    message = `I've put **${techName}** in your hands and wired **${draftTitle}** onto **${place}**. From here, you're in command — one superpower alone didn't clear **${gapList}**${trustNote}. Want to add another tech, refine the plan, or pass a Town Rule?`;
  } else {
    message = `I've put **${techName}** in your hands and wired **${draftTitle}** onto **${place}** — and your first move already made a dent! From here, you're in command: what do you want to build on next?`;
  }

  state.coInventor.replaceLocalWelcome?.({
    message,
    speaker: hero
      ? {
          label: `${hero.label} → You`,
          sublabel: techName,
          avatar: hero.image,
          accent: hero.accent,
        }
      : null,
    proposals: emptyProps(),
    teaching: [],
  });
  setCoInventorCollapsed(false);
}

/** Room workshop co-inventor must hit requestAi so the server season-tax is paid. */
function roomCoInventTransport() {
  if (!roomBridge.isRoom()) return null;
  const client = roomBridge.client?.();
  if (!client?.requestAiAsync) return null;
  return (body, opts) => {
    const tutor = isLearningTutorSessionActive();
    return client.requestAiAsync({
      ...body,
      tutor,
      reservedAp: tutor ? 0 : 1,
    }, opts);
  };
}

function ensureCoInventor() {
  if (GAME.decisionsApiOnly) return null;
  const root = coInventorRootEl();
  if (!root) return state.coInventor;
  const roomTransport = roomCoInventTransport();
  // The second-screen popup must not keep a co-inventor that this screen is about to replace.
  if (state.coInventor?.root && state.coInventor.root !== root) {
    bringCoInventorHome(document);
    state.coInventor.unmountVoiceHeader();
  }
  // Remount when switching Invent ↔ Challenge ↔ Deploy so the panel lives on the active screen
  if (state.coInventor && state.coInventor.root === root) {
    state.coInventor.surface = pathwayInventSurface();
    state.coInventor.transport = roomTransport;
    syncCoInventorTutorUi();
    maybeSeedCoInventorWelcome();
    return state.coInventor;
  }

  const prevHistories = state.coInventor?.exportHistories?.() || null;
  const prevVoice = state.coInventor?.exportVoiceDraft?.() || null;
  const onChallenge = state.screen === "challenge-step";
  const learning = coInventorLearningQuest();
  const tutorOn = isLearningTutorSessionActive();
  state.coInventor = new CoInventor({
    surface: pathwayInventSurface(),
    histories: prevHistories
      ? { tutor: prevHistories.tutor, coinventor: prevHistories.coinventor }
      : undefined,
    runWorkshopActions: (actions, options) => workshopToolsActive()
      ? ensurePathwayWorkshop().runWorkshopToolActions(actions, options)
      : [{ ok: false, error: "workshop_unavailable" }],
    getWorkshopContext: () => workshopToolsActive()
      ? ensurePathwayWorkshop().getWorkshopToolSnapshot() : null,
    getContext: () => {
      const briefPlain = state.mission?.briefMd
        ? plainTextFromMarkdown(state.mission.briefMd).slice(0, 2800)
        : "";
      const problem = briefPlain
        ? `${state.mission.scene || ""}\n\n${briefPlain}`.trim()
        : state.mission?.scene;
      return {
        challenge: state.mission
          ? {
              id: state.mission.id,
              title: state.mission.title,
              problem,
              stakes: state.mission.place,
              prompt: state.mission.focus === "personal"
                ? `Decide what ${state.mission.character?.name || "this person"} should do at ${state.mission.place} in ${state.year}: change the work from inside, build something of their own, or both.`
                : `Invent a local solution for ${state.mission.place} in ${state.year}.`,
              recommended: state.mission.suggested,
              successLens: state.mission.focus === "personal"
                ? "A feasible move for this person this year"
                : "Local fit + timing + clear mechanism",
              flag: state.global?.kind === "before" ? "prevention" : "present",
            }
          : null,
        selectedTechIds: [...state.selectedTechIds],
        ...inventDraftFieldsForContext({
          pathwayInvent: state.screen === "workshop" && isPathwayInventUi(),
          inventionName: state.inventionName,
          inventionHow: state.inventionHow,
          inventionImpact: state.inventionImpact,
        }),
        storyFace: state.storyFace,
        pathwayInvent: state.screen === "workshop" && isPathwayInventUi(),
        focusTechId: focusedTechId,
        pathwayBoard: summarizePathwayBoardForAi(state.pathwayBoard),
        year: state.year,
        turn: state.turn,
        pressure: state.pressure,
        metricsPending: boardPathwayReevaluating(state.pathwayBoard),
        place: state.mission?.place,
        availableTechs: TECHS.map((t) => techForAi(t, state.year)),
        challengeAngle: state.challengeAngle,
        challengeSpeech: state.challengeText,
        challengeQuestion: state.challengeQuestion,
        spotlightTechId: state.mission?.spotlight?.techId || null,
        spotlightAdvance: spotlightAdvanceForAi(state.mission),
        focus: state.mission?.focus || "world",
        character: state.mission?.character || null,
        grounding: state.mission?.grounding || null,
        ...sourceConstraintFields("chat", {
          challengeAngle: state.challengeAngle,
          challengeQuestion: state.challengeQuestion,
          challengeSpeech: state.challengeText,
        }),
        isLearningModule: Boolean(coInventorLearningQuest()),
        aiTutorContext: coInventorAiTutorContext(),
        mediaRoots: contentMediaRoots(),
        questId: state.mission?.id || null,
        source: state.mission?.source || null,
        tutorMode: isLearningTutorSessionActive(),
        guidance: state.mission?.focus === "personal"
          ? `This capability is arriving at ${state.mission.character?.name || "this person"}'s job. They may use it, route around it, or use another suggested technology.`
          : state.mission?.spotlight?.techId
            ? `This is a Spotlight Quest for tech "${state.mission.spotlight.techId}". Prefer proposals that use that capability honestly and pilot-fit for this year.`
            : undefined,
      };
    },
    applyProposals: applyCoInventorProposals,
    onTrace: (info) => {
      recordAiTrace({
        mode: info?.mode,
        sent: info?.sent,
        received: info?.received,
        error: info?.error,
        cancelled: info?.cancelled,
        ok: info?.ok,
        ms: info?.ms,
        latency: info?.latency,
      });
    },
    onHistoryChange: () => scheduleCloudRunState(),
    getOwner: () => ({
      runId: state.cloudRunId || null,
      seatId: mpBridge()?.getViewId?.() || "solo",
      lane: isLearningTutorSessionActive() ? "tutor" : "coinventor",
    }),
    techById,
    // Invent chips (Spark, stack, Art of the possible, …) only on Invent — not Challenge
    showQuickActions: !onChallenge,
    learningQuest: learning,
    tutorMode: tutorOn,
    subtitle: coInventorHelpSubtitle({ onChallenge, learning, tutorOn }),
    placeholder: onChallenge
      ? "Ask about this attack… e.g. “What would a solid Moloch answer name?”"
      : undefined,
    onEndTutoring: () => endTutorSession("learner"),
    onResumeTutoring: () => resumeTutorSession(),
    onTutorSessionEnded: () => endTutorSession("ai"),
    beforeRequest: (mode) => {
      if (isMpInventSpectator()) {
        flashToast(
          "Not your turn — you can browse and use Learn, but only the active seat acts."
        );
        return false;
      }
      const bridge = mpBridge();
      if (bridge && !bridge.isMyTurn?.()) {
        flashToast("Not your turn — you can browse and use Learn, but only the active seat acts.");
        return false;
      }
      const cost = !apEnabled() ? 0 : aiMoveCost(mode || "chat");
      if (cost <= 0) return true;
      if (roomBridge.isRoom()) {
        if ((state.ap ?? 0) < cost) {
          flashToast("No Moves left this turn — click End turn → to pass.", { resource: "ap" });
          return false;
        }
        return true;
      }
      const r = dispatchSim("reserve_ai", {
        mode: mode || "chat",
        reservedAp: cost,
        tutor: isLearningTutorSessionActive(),
        clientActionId: `co-${Date.now()}`,
      });
      if (!r.ok) {
        flashToast("No Moves left — advance the year or end your turn.", { resource: "ap" });
        return false;
      }
      renderHud();
      renderChallengeHud();
      return true;
    },
    afterRequest: (mode, ok) => {
      if (roomBridge.isRoom()) {
        if (mode === "voice") roomBridge.client?.()?.finishVoiceJob?.(ok);
        return;
      }
      if (!apEnabled()) return;
      // Only resolve/refund when we actually reserved AP this request
      if (!state.pendingAi) return;
      if (ok) dispatchSim("resolve_ai");
      else dispatchSim("reject_ai");
      renderHud();
      renderChallengeHud();
    },
    transport: roomTransport,
  });
  state.coInventor.mount(root, root.id === "co-inventor-root" ? {
    voiceHeader: $("#workshop-ai-voice"),
    onTutorCallChange: onWorkshopTutorCallChange,
  } : undefined);
  if (prevHistories) {
    state.coInventor.importHistories(prevHistories);
  }
  if (prevVoice) state.coInventor.importVoiceDraft(prevVoice);
  syncCoInventorTutorUi();
  // Fresh mount starts interactive; re-apply multiplayer spectator / busy locks
  const spect = isMpInventSpectator();
  const reason = spect
    ? "Not your turn — you can browse and use Learn, but only the active seat acts."
    : isInventActionBusy()
      ? inventActionBusyReason()
      : "";
  state.coInventor.setInteractive?.(!spect && !isInventActionBusy(), reason);
  maybeSeedCoInventorWelcome();
  return state.coInventor;
}

function workshopToolsActive() {
  if (!isPathwayWorkshopApply() || state.tutorialRun) return false;
  if (isMpInventSpectator()) return false;
  const bridge = mpBridge();
  if (bridge && !bridge.isMyTurn?.()) return false;
  return true;
}

function isPathwayWorkshopApply() {
  return state.screen === "workshop" && isPathwayInventUi();
}

/**
 * Pathway invent: focus emTech. A how-draft writes the placed pathway's how, or
 * the mint How it works box when nothing is placed yet. Do not add to stack
 * or write the hidden essay fields (those are derived from placed tiles).
 * @param {object} proposals
 * @returns {{ changed: boolean, addedTechIds: string[], focusedTechIds: string[], filledHow: boolean, howTarget: "pathway"|"mint"|null }}
 */
function applyPathwayCoInventorProposals(proposals) {
  let changed = false;
  const focusedTechIds = [];
  let filledHow = false;
  /** @type {"pathway"|"mint"|null} */
  let howTarget = null;

  for (const id of proposals.addTechIds || []) {
    if (!techById(id)) continue;
    focusTech(id);
    if (focusedTechId !== id) continue;
    focusedTechIds.push(id);
    changed = true;
  }

  const howDraft = String(proposals.inventionHow || "").trim();
  if (howDraft) {
    const ws = ensurePathwayWorkshop();
    const pathways = listInventionPathways(state.pathwayBoard);
    const hintId = proposals.howTechId || (proposals.addTechIds || [])[0] || null;
    const techId = hintId || focusedTechId;
    const forced = String(proposals.howTarget || "").trim();
    const invs = forced === "mint" ? null : pathwayTilesForHow(pathways, hintId);
    if (forced === "pathway" && !invs?.length) {
      flashToast("Commit an idea to a pathway before updating its explanation.");
    } else if (invs?.length) {
      filledHow = ws.applyPathwayHow(invs[0].pathwayId, howDraft);
      if (filledHow) howTarget = "pathway";
      changed ||= filledHow;
    } else {
      const mintTech = techId;
      if (!mintTech || !techById(mintTech)) {
        flashToast("Choose a technology to develop this idea in the Workbench.");
      } else {
        if (focusedTechId !== mintTech) focusTech(mintTech);
        if (focusedTechId !== mintTech) {
          // focus refused (busy) and already toasted
        } else if (ws.isCreateBusy?.()) {
          const kind = ws.createBusyKind?.();
          flashToast(
            kind === "mint"
              ? "Still creating the idea."
              : kind === "ideas"
                ? "Ideas still generating."
                : "Wait — still working."
          );
        } else if (ws.openWorkbenchDraft(howDraft, mintTech)) {
          filledHow = true;
          howTarget = "mint";
          changed = true;
        } else {
          flashToast("Choose a technology to develop this idea in the Workbench.");
        }
      }
    }
  }

  if (changed) {
    if (howTarget === "pathway") {
      flashToast("Saved as this pathway's how — the whole, not the parts.");
    } else if (howTarget === "mint") {
      flashToast("Draft opened in the Innovation Workbench.");
    } else if (focusedTechIds.length === 1) {
      const name = techById(focusedTechIds[0])?.name || "this emTech";
      flashToast(`Invent with ${name} — Ask for ideas or write how it works.`);
    } else if (focusedTechIds.length > 1) {
      flashToast("Focused suggested emTechs — Ask for ideas or write how it works.");
    }
  }
  return { changed, addedTechIds: focusedTechIds, focusedTechIds, filledHow, howTarget };
}

/**
 * Apply co-inventor proposals.
 * Techs go through onTechClick (same AP / Budget / Will as a manual library pick).
 * Never free bulk-add a whole suggested stack.
 * Pathway Workshop: focus / mint-box instead of stack add and essay writes.
 * @param {object} proposals
 * @returns {{ changed: boolean, addedTechIds: string[], focusedTechIds?: string[], filledHow?: boolean, howTarget?: "pathway"|"mint"|null }}
 */
function applyCoInventorProposals(proposals) {
  if (!proposals) {
    return {
      changed: false,
      addedTechIds: [],
      focusedTechIds: [],
      filledHow: false,
      howTarget: null,
    };
  }
  if (isPathwayWorkshopApply()) {
    return applyPathwayCoInventorProposals(proposals);
  }
  let changed = false;
  const addedTechIds = [];

  // Removals: same toggle path as clicking a selected chip/card
  for (const id of proposals.removeTechIds || []) {
    if (!state.selectedTechIds.includes(id)) continue;
    onTechClick(id);
    if (!state.selectedTechIds.includes(id)) changed = true;
  }

  // Adds: one at a time via normal select/layer path (costs + multiplayer rules)
  for (const id of proposals.addTechIds || []) {
    if (!techById(id)) continue;
    if (state.selectedTechIds.includes(id)) continue;
    const cap = stackCapLimit();
    if (state.selectedTechIds.length >= cap) {
      flashToast(`Stack full (${cap}). Remove one first.`);
      break;
    }
    onTechClick(id);
    if (state.selectedTechIds.includes(id)) {
      addedTechIds.push(id);
      changed = true;
    }
    // If unaffordable / not your turn, onTechClick already toasted — stop bulk
    // so later techs don't pile on after the first hard failure mid "apply all"
    if (
      !state.selectedTechIds.includes(id) &&
      (proposals.addTechIds || []).length > 1
    ) {
      // Continue trying remaining techs only if failure might be "already on stack"
      // (we already skipped those). Stop only when AP/budget likely exhausted.
      const afford = canAffordTech(techById(id));
      if (!afford.ok) break;
    }
  }

  if (proposals.inventionName) {
    state.inventionName = proposals.inventionName;
    const nameEl = $("#invention-name");
    if (nameEl) nameEl.value = state.inventionName;
    changed = true;
  }
  if (proposals.inventionHow) {
    state.inventionHow = proposals.inventionHow;
    changed = true;
  }
  if (proposals.inventionImpact) {
    state.inventionImpact = proposals.inventionImpact;
    changed = true;
  }
  if (proposals.scrutiny) {
    // Handled by challenge co-inventor consumers if present
    changed = true;
  }

  if (changed) {
    state.aiTiming = null;
    // onTechClick already re-renders for tech changes; story fields need a pass
    if (
      proposals.inventionName ||
      proposals.inventionHow ||
      proposals.inventionImpact
    ) {
      scheduleAiTimingAssess(); // pending before paint freezes light color
      syncLearnOrderWithSelection();
      renderStoryFaceUI();
      renderFeasibility();
      updateChallengeButton();
      updateVision();
      mpSyncFromSolo?.();
      state.coInventor?.syncChipGates?.();
    }
    if (addedTechIds.length === 1) {
      flashToast(`Added ${techById(addedTechIds[0])?.name || "tech"} to stack`);
    } else if (addedTechIds.length > 1) {
      flashToast(`Added ${addedTechIds.length} techs to stack`);
    } else if (
      proposals.inventionName ||
      proposals.inventionHow ||
      proposals.inventionImpact
    ) {
      flashToast("Co-inventor ideas applied");
    }
  }
  return { changed, addedTechIds };
}

function setFillButtonsDisabled(disabled) {
  const btn = $("#btn-fill-other");
  if (btn) {
    const allow =
      !disabled &&
      (!hotseatBridge.isHotseat() || hotseatBridge.canContributeStory());
    btn.disabled = !allow;
  }
}

/** Face that complete-picture will fill (opposite of current focus). */
function completePictureTargetFace() {
  return state.storyFace === "life" ? "how" : "life";
}

/**
 * Local heuristic: contribution must keep most of the original substance.
 * Lenient by design — false rejects feel broken; only block clear gutting.
 * @returns {{ additive: boolean, reason: string }}
 */
function localAdditiveHeuristic(before, after) {
  const b = String(before || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const a = String(after || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  // Filling an empty / near-empty face is always additive
  if (!b || b.length < 12) {
    return { additive: true, reason: "Original was empty or stub — addition allowed." };
  }
  if (!a) return { additive: false, reason: "Cleared the text — that is destructive." };
  // Clear shorten/gut
  if (a.length < b.length * 0.55) {
    return { additive: false, reason: "Shortened the original too much (destructive)." };
  }
  // Substantial extension or same length with overlap → accept even if rephrased lightly
  if (a.length >= b.length * 0.9 && a.includes(b.slice(0, Math.min(40, b.length)))) {
    return { additive: true, reason: "Keeps the original and builds on it." };
  }
  const bWords = [...new Set(b.split(/\s+/).filter((w) => w.length > 3))];
  if (!bWords.length) return { additive: true, reason: "Little original content to preserve." };
  const aSet = new Set(a.split(/\s+/));
  let kept = 0;
  for (const w of bWords) if (aSet.has(w)) kept++;
  const retention = kept / bWords.length;
  // Soft threshold: only reject when most substance is gone AND text is not longer
  if (retention < 0.35 && a.length < b.length * 1.15) {
    return {
      additive: false,
      reason: `Removed too much of the original wording (${Math.round(retention * 100)}% kept).`,
    };
  }
  // Longer rewrite that still keeps some core words, or any solid extension
  if (a.length > b.length * 1.05 || retention >= 0.35) {
    return { additive: true, reason: "Keeps enough of the original and extends it." };
  }
  return { additive: true, reason: "Treated as additive contribution." };
}

/**
 * Judge multiplayer contributions. Prefers local accept (avoids harsh AI false rejects).
 * AP spent for AI help is NOT refunded when the edit is rejected as destructive.
 * @returns {Promise<{ additive: boolean, reason: string, source: string }>}
 */
async function judgeContributionAdditive({ field, before, after, baseline }) {
  const local = localAdditiveHeuristic(before, after);
  // Empty/stub original or clear local accept → trust local (no AI override)
  if (local.additive) {
    return { ...local, source: "local" };
  }
  // Clear gut (half length or less) → reject without network
  if (String(after || "").length < String(before || "").length * 0.5) {
    return { ...local, source: "local" };
  }
  // Borderline local reject: ask AI, but only accept AI *accept* as override
  // (never let AI reject when we're unsure — wait, local already rejected;
  //  allow AI to rescue a borderline false reject)
  try {
    const res = await apiFetch("/api/co-invent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "judge-contribution",
        aiEngine: currentAiEngine(),
        clientSessionId: getClientSessionId(),
        messages: [
          {
            role: "user",
            content: `Is this contribution additive or destructive on field ${field}? Prefer additive if it extends or complements the original rather than gutting it.`,
          },
        ],
        context: {
          field,
          beforeText: before || "",
          afterText: after || "",
          inventionName: baseline?.inventionName || state.inventionName,
          inventionHow: baseline?.inventionHow || state.inventionHow,
          inventionImpact: baseline?.inventionImpact || state.inventionImpact,
          place: state.mission?.place,
          year: state.year,
          challenge: state.mission
            ? { id: state.mission.id, title: state.mission.title, problem: state.mission.scene }
            : null,
        },
      }),
    });
    const data = await res.json();
    if (data.additive === true) {
      return {
        additive: true,
        reason: data.reason || data.message || "AI judged additive.",
        source: data.source || "ai",
      };
    }
    if (typeof data.additive === "boolean") {
      return {
        additive: false,
        reason: data.reason || data.message || local.reason,
        source: data.source || "ai",
      };
    }
    const msg = String(data.message || "").toLowerCase();
    if (msg.includes("additive") && !msg.includes("not additive") && !msg.includes("destructive")) {
      return { additive: true, reason: data.message || local.reason, source: "ai" };
    }
  } catch {
    /* fall through to local reject */
  }
  return { ...local, source: "local" };
}

/** @type {ReturnType<typeof setTimeout> | null} */
let mpContribBannerTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let mpContribBannerLeaveTimer = null;

/**
 * Soft contribution feedback — panel above the story text boxes, auto-dismisses.
 * No modal, no click required.
 * @param {{ ok: boolean, title: string, reason: string, apNote?: string, face?: "how"|"life" }} opts
 */
function showContributionNotice(opts) {
  const { ok, title, reason, apNote = "", face } = opts || {};
  const resolvedTitle = title || (ok ? "Contribution accepted" : "Contribution rejected");
  const resolvedReason = reason || "";
  const resolvedAp = apNote || "";

  let el = document.getElementById("mp-contrib-banner");
  if (!el) {
    el = document.createElement("div");
    el.id = "mp-contrib-banner";
    el.className = "mp-contrib-banner";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
  }

  // Cover the textarea that was just written (Fill other = opposite of focus)
  const targetFace = face || (state.storyFace === "how" ? "life" : "how");
  let shell = document.getElementById(
    targetFace === "life" ? "shell-life" : "shell-how"
  );
  // Fallback: wrap textarea if shells missing
  if (!shell) {
    const ta = document.getElementById(
      targetFace === "life" ? "invention-impact" : "invention-how"
    );
    if (ta?.parentElement) {
      if (ta.parentElement.classList.contains("story-textarea-shell")) {
        shell = ta.parentElement;
      } else {
        shell = document.createElement("div");
        shell.className = "story-textarea-shell";
        shell.id = targetFace === "life" ? "shell-life" : "shell-how";
        ta.parentElement.insertBefore(shell, ta);
        shell.appendChild(ta);
      }
    }
  }

  // Reset leave animation / timers
  if (mpContribBannerTimer) clearTimeout(mpContribBannerTimer);
  if (mpContribBannerLeaveTimer) clearTimeout(mpContribBannerLeaveTimer);
  el.classList.remove("is-leaving", "is-visible", "is-accept", "is-reject", "is-over-field");

  if (shell) {
    if (el.parentElement !== shell) shell.appendChild(el);
    el.classList.add("is-over-field");
  } else {
    const hint = document.getElementById("story-mode-hint");
    if (hint?.parentElement) hint.insertAdjacentElement("afterend", el);
  }

  el.classList.toggle("is-accept", Boolean(ok));
  el.classList.toggle("is-reject", !ok);
  el.innerHTML = `
    <span class="mp-contrib-banner-title">${ok ? "✓ " : "✗ "}${escapeHtml(resolvedTitle)}</span>
    ${
      resolvedReason
        ? `<p class="mp-contrib-banner-body">${escapeHtml(resolvedReason)}</p>`
        : ""
    }
    ${
      resolvedAp
        ? `<p class="mp-contrib-banner-ap">${escapeHtml(resolvedAp)}</p>`
        : ""
    }
  `;
  el.hidden = false;
  el.removeAttribute("hidden");

  // Next frame → fade in (opacity only on the overlay — background stays solid colors)
  requestAnimationFrame(() => {
    el.classList.add("is-visible");
  });

  // Auto-dismiss (reject stays a bit longer so the reason is readable)
  const holdMs = ok ? 3200 : 4500;
  mpContribBannerTimer = setTimeout(() => {
    el.classList.add("is-leaving");
    el.classList.remove("is-visible");
    mpContribBannerLeaveTimer = setTimeout(() => {
      el.hidden = true;
      el.classList.remove("is-leaving", "is-accept", "is-reject", "is-over-field");
      el.innerHTML = "";
      // Park beside story hint when idle
      const hint = document.getElementById("story-mode-hint");
      if (hint?.parentElement && el.parentElement !== hint.parentElement) {
        hint.insertAdjacentElement("afterend", el);
      }
    }, 280);
  }, holdMs);
}

/**
 * Snapshot of viewed invent before a contribution AI draft (for additive compare).
 * @type {null | { inventionName: string, inventionHow: string, inventionImpact: string }}
 */
let mpContributionBaseline = null;

/** Story-face overlay target for contribution banner (name has no face shell). */
function contribFaceForField(field) {
  if (field === "inventionImpact") return "life";
  if (field === "inventionHow") return "how";
  return undefined;
}

/**
 * Summoning roadblocks / challengers is always free (0 Moves).
 * Submitting a defense uses 1 Move.
 */
function spendFirstSummonAp() {
  return { ok: true };
}

function refundFirstSummonAp() {}

/**
 * Spend 1 Move for judgment commitments (`judge-challenge`, `judge-scrutiny-move`,
 * `fact-check-argument`). Thinking/brainstorming modes are always 0 Moves.
 * @param {string} [mode]
 * @returns {{ ok: boolean, roomPaid: boolean, amount?: number, reason?: string }}
 */
function spendContributionAp(mode = "contribution") {
  if (!apEnabled()) return { ok: true, roomPaid: false, amount: 0 };
  const cost = aiMoveCost(mode);
  if (cost <= 0) return { ok: true, roomPaid: false, amount: 0 };
  const mp = Boolean(mpBridge() || state.mp);
  const noMovesMsg = mp
    ? "No Moves left this turn — click End turn → to pass."
    : "No Moves left this year — click +1 yr → to continue.";
  if (roomBridge.isRoom()) {
    if (getSpendableAp() < cost) return { ok: false, roomPaid: false, reason: noMovesMsg };
    try {
      roomBridge.send({ type: "pay_ap", payload: { amount: cost, mode } });
      state.ap = Math.max(0, (state.ap ?? 0) - cost);
      state.apSpentThisTurn = (state.apSpentThisTurn || 0) + cost;
      renderHud();
      return { ok: true, roomPaid: true, amount: cost };
    } catch {
      return { ok: false, roomPaid: false, reason: "Could not spend a Move." };
    }
  }
  const res = dispatchSim("reserve_ai", {
    mode,
    reservedAp: cost,
    tutor: isLearningTutorSessionActive(),
    clientActionId: `${mode}-${Date.now()}`,
  });
  if (!res.ok) return { ok: false, roomPaid: false, reason: noMovesMsg };
  renderHud();
  mpSyncFromSolo();
  return { ok: true, roomPaid: false, amount: cost };
}

/**
 * Allocate 1 Move + 1 reversible Budget capacity for an R&D boost (once per Pathway).
 * @returns {{ ok: boolean, reason?: string }}
 */
function spendRdMint() {
  const apOn = apEnabled();
  const bwOn = budgetWillEnabled();
  const mp = Boolean(mpBridge() || state.mp);
  if (apOn && getSpendableAp() < 1) {
    return {
      ok: false,
      reason: mp
        ? "No Moves left for R&D — click End turn → to pass."
        : "No Moves left for R&D — click +1 yr → to continue.",
    };
  }
  if (bwOn && getSpendableBudget() < 1) {
    return {
      ok: false,
      reason: "Need 1 free Budget capacity for R&D — remove a pathway or ease a crisis.",
    };
  }
  if (roomBridge.isRoom()) {
    try {
      roomBridge.send({ type: "mint_rd" });
      if (apOn) {
        pendingSpend.ap += 1;
        state.apSpentThisTurn = (state.apSpentThisTurn || 0) + 1;
        getSpendableAp();
      }
      if (bwOn) {
        state.rdCount = (state.rdCount || 0) + 1;
        pendingSpend.budget += 1;
        getSpendableBudget();
      }
      renderHud();
      return { ok: true };
    } catch {
      return { ok: false, reason: "Could not apply R&D boost." };
    }
  }
  const res = dispatchSim("mint_rd");
  if (!res.ok) {
    if (res.error === "no_ap") {
      return {
        ok: false,
        reason: mp
          ? "No Moves left for R&D — click End turn → to pass."
          : "No Moves left for R&D — click +1 yr → to continue.",
      };
    }
    if (res.error === "no_budget") {
      return {
        ok: false,
        reason: "Need 1 free Budget capacity for R&D — remove a pathway or ease a crisis.",
      };
    }
    return { ok: false, reason: "Cannot apply R&D boost now." };
  }
  renderHud();
  mpSyncFromSolo();
  return { ok: true };
}

/**
 * Keep allocated R&D count aligned with active pathways on the board so removing
 * or fusing an R&D-boosted pathway frees 100% of its Budget capacity immediately.
 * @param {number} count
 */
function syncRdCountFromBoard(count) {
  const nextCount = Math.max(0, Math.floor(Number(count) || 0));
  const prevCount = Math.max(0, Math.floor(Number(state.rdCount) || 0));
  if (nextCount === prevCount) return;
  if (roomBridge.isRoom()) {
    if (roomBridge.isMyTurn?.()) {
      try {
        roomBridge.send({ type: "sync_rd_count", payload: { rdCount: nextCount } });
      } catch {
        /* best-effort */
      }
      if (budgetWillEnabled()) {
        pendingSpend.budget += nextCount - prevCount;
        getSpendableBudget();
      }
      state.rdCount = nextCount;
      renderHud();
    }
    return;
  }
  if (hotseatBridge.isHotseat()) {
    const r = hotseatBridge.applyActiveAction?.({
      type: "sync_rd_count",
      payload: { rdCount: nextCount },
    });
    if (r?.ok) {
      hotseatBridge.hydrateSoloState(state, {
        global: state.global,
        keepLocalPathwayBoard: true,
      });
      renderHud();
    }
    return;
  }
  dispatchSim("sync_rd_count", { rdCount: nextCount });
  renderHud();
}

/**
 * Refund 1 AP after transport failure only (never after content reject).
 * @param {{ roomPaid?: boolean, pendingOnly?: boolean }} [opts]
 */
function refundContributionAp(opts = {}) {
  if (!apEnabled()) return;
  if (opts.roomPaid && roomBridge.isRoom()) {
    try {
      roomBridge.send({ type: "refund_ap", payload: { amount: 1 } });
      state.ap = Math.min(state.apMax || 3, (state.ap || 0) + 1);
      renderHud();
    } catch {
      /* ignore */
    }
    return;
  }
  if (state.pendingAi) dispatchSim("reject_ai");
  else if (!opts.pendingOnly) {
    // Already-resolved hotseat spend: explicit refund
    try {
      const b = mpBridge();
      if (b?.isHotseat?.() && b.getSession?.()) {
        // pay was reserve+resolve; no pending — use sim refund if available
        dispatchSim("reject_ai"); // no-op if nothing pending
      }
    } catch {
      /* ignore */
    }
  }
  renderHud();
  mpSyncFromSolo();
}

/**
 * Single-field additive gate used by Fill-other *and* manual edits (hotseat + room).
 * Blank / near-empty original is always accepted (same as hotseat).
 * @returns {Promise<{ accepted: boolean, blank: boolean, reason: string, face?: string }>}
 */
async function evaluateOneContribution({ field, before, after, baseline }) {
  const blank =
    !String(before || "").trim() || String(before || "").trim().length < 12;
  if (blank) {
    return {
      accepted: true,
      blank: true,
      reason: "Original was empty or stub — addition allowed.",
      face: contribFaceForField(field),
    };
  }
  const verdict = await judgeContributionAdditive({
    field,
    before,
    after,
    baseline,
  });
  return {
    accepted: Boolean(verdict.additive),
    blank: false,
    reason:
      verdict.reason ||
      (verdict.additive ? "Additive check passed." : "Not additive."),
    face: contribFaceForField(field),
  };
}

/**
 * Write accepted prose onto the *viewed* invent.
 * Room → write_commit with targetSeatId. Hotseat → write_commit + syncSoloToSession.
 * @param {Array<[string, string]>} pairs [field, value] that changed
 * @returns {{ ok: boolean, error?: string }}
 */
function persistViewedInventFields(pairs) {
  if (!pairs?.length) return { ok: true };
  if (roomBridge.isRoom()) {
    const targetSeatId = roomBridge.getViewId();
    try {
      for (const [field, value] of pairs) {
        roomBridge.send({
          type: "write_commit",
          payload: { field, value, changed: true, targetSeatId },
        });
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || "Could not save contribution" };
    }
  }
  // Hotseat: sim write_commit meters AP buffer; syncSolo writes viewed invent
  const r = dispatchSim("write_commit", { changed: true });
  if (!r.ok) return { ok: false, error: r.error };
  mpSyncFromSolo();
  return { ok: true };
}

/**
 * Shared hotseat/room path: additive judge for typed edits on someone else's invent.
 * Same judgeContributionAdditive + showContributionNotice shape as Fill other side.
 * Caller owns the UI lock (set before await, clear after persist) when
 * `opts.manageLock === false`.
 * @returns {Promise<{ ok: boolean, notice: null | object, accepted: object }>}
 */
async function evaluateContributionEdits(prev, snap, opts = {}) {
  const manageLock = opts.manageLock !== false;
  if (manageLock) {
    setMpContributionLock(
      true,
      "Evaluating contribution… UI locked until this finishes."
    );
  }
  /** @type {null | { ok: boolean, title: string, reason: string, apNote?: string, face?: string }} */
  let notice = null;
  const accepted = {
    inventionName: prev.name,
    inventionHow: prev.how,
    inventionImpact: prev.impact,
  };
  try {
    const fields = [
      ["inventionName", prev.name, snap.name],
      ["inventionHow", prev.how, snap.how],
      ["inventionImpact", prev.impact, snap.impact],
    ];
    let changedFields = 0;
    let lastFace;
    for (const [field, before, after] of fields) {
      if (before === after) {
        if (field === "inventionName") accepted.inventionName = after;
        if (field === "inventionHow") accepted.inventionHow = after;
        if (field === "inventionImpact") accepted.inventionImpact = after;
        continue;
      }
      changedFields++;
      // 1 AP for contribution review — never refunded if rejected
      let spent = false;
      if (apEnabled() && (state.ap ?? 0) > 0) {
        const pay = spendContributionAp("judge-contribution");
        if (pay.ok) {
          spent = true;
          // Hotseat: resolve pending so spend sticks
          if (!pay.roomPaid && state.pendingAi) dispatchSim("resolve_ai");
          mpSyncFromSolo();
          renderHud();
        }
      }
      const verdict = await evaluateOneContribution({
        field,
        before,
        after,
        baseline: {
          inventionName: prev.name,
          inventionHow: prev.how,
          inventionImpact: prev.impact,
        },
      });
      lastFace = verdict.face;
      if (!verdict.accepted) {
        if (field === "inventionName") state.inventionName = before;
        if (field === "inventionHow") state.inventionHow = before;
        if (field === "inventionImpact") state.inventionImpact = before;
        // Force DOM back to rejected baseline (even if still focused)
        syncStoryFieldsToDom({ force: true });
        notice = {
          ok: false,
          title: "Edit rejected",
          reason: verdict.reason,
          apNote: spent
            ? "AP spent on the contribution check is not returned."
            : "",
          face: verdict.face,
        };
        return { ok: false, notice, accepted };
      }
      if (field === "inventionName") accepted.inventionName = after;
      if (field === "inventionHow") accepted.inventionHow = after;
      if (field === "inventionImpact") accepted.inventionImpact = after;
    }
    if (changedFields > 0) {
      notice = {
        ok: true,
        title: "Contribution accepted",
        reason: "Your edit was applied to their invent (additive check passed).",
        apNote: "",
        face: lastFace,
      };
    }
    return { ok: true, notice, accepted };
  } finally {
    if (manageLock) {
      setMpContributionLock(false);
      renderMpChrome();
    }
  }
}

async function callCoInventMode(mode, userLabel) {
  if (state.aiBusy) return;
  if (isMpContributionLocked()) {
    flashToast(mpContributionLockReason);
    return;
  }
  const bridge = mpBridge();
  if (bridge && !bridge.canContributeStory?.()) {
    flashToast("Cannot edit this invent right now.");
    return;
  }

  // Same for hotseat + online room: helping another seat's invent
  const contributingOther = Boolean(bridge?.viewingOther?.());
  if (contributingOther) {
    mpContributionBaseline = {
      inventionName: state.inventionName,
      inventionHow: state.inventionHow,
      inventionImpact: state.inventionImpact,
    };
  }

  // Reserve AP — on contribution *content* rejects we deliberately do NOT refund
  let reservedAp = false;
  let roomApPaid = false;
  if (apEnabled()) {
    const pay = spendContributionAp(mode);
    if (!pay.ok) {
      flashToast(pay.reason || "No Moves left — advance the year or end your turn.", {
        resource: "ap",
      });
      return;
    }
    reservedAp = Boolean(pay.amount > 0);
    roomApPaid = pay.roomPaid;
  }
  state.aiBusy = true;
  setFillButtonsDisabled(true);

  const fillOther = mode === "complete-picture";
  // Lock End turn / Wait / Lobby / Challenge / pass / seats for *all* invent AI
  setMpContributionLock(
    true,
    contributingOther
      ? "Evaluating contribution… End turn, Wait, Lobby, and Challenge are disabled until this finishes."
      : fillOther
        ? "Fill other side is still drafting… End turn, Wait, Lobby, and Challenge are disabled until it finishes."
        : "AI co-inventor is working… End turn, Wait, Lobby, and Challenge are disabled until it finishes."
  );
  // Keep action chrome in sync (HUD/challenge refresh can re-enable otherwise)
  updateEndTurnButton();
  updateChallengeButton();
  renderHud();
  applyEndTurnChrome();

  if (fillOther) {
    const target = completePictureTargetFace();
    showStoryFacePending(
      target,
      target === "life" ? "Drafting everyday life…" : "Drafting how it works…"
    );
  }

  /** @type {null | { ok: boolean, title: string, reason: string, apNote?: string, face?: string }} */
  let contribNotice = null;

  try {
    const ctx = {
      challenge: state.mission
        ? {
            id: state.mission.id,
            title: state.mission.title,
            problem: state.mission.scene,
            recommended: state.mission.suggested,
          }
        : null,
      selectedTechIds: [...state.selectedTechIds],
      inventionName: state.inventionName,
      inventionHow: state.inventionHow,
      inventionImpact: state.inventionImpact,
      storyFace: state.storyFace,
      year: state.year,
      turn: state.turn,
      place: state.mission?.place,
      pressure: state.pressure,
      availableTechs: TECHS.map((t) => techForAi(t, state.year)),
      grounding: state.mission?.grounding || null,
      ...sourceConstraintFields(mode),
      isLearningModule: Boolean(coInventorLearningQuest()),
      aiTutorContext: coInventorAiTutorContext(),
      questId: state.mission?.id || null,
      source: state.mission?.source || null,
      tutorMode: isLearningTutorSessionActive(),
      contributingToOther: contributingOther,
    };

    const res = await apiFetch("/api/co-invent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        clientSessionId: getClientSessionId(),
        messages: [{ role: "user", content: userLabel }],
        context: ctx,
      }),
    });
    const data = await res.json();
    if (fillOther) clearStoryFacePending();

    let proposals = data.proposals || null;

    // When helping someone else with Fill other side: only the *missing* face,
    // never a rewrite of the face they already own. Same gate for hotseat + room.
    if (contributingOther && fillOther) {
      if (proposals) {
        const target = completePictureTargetFace();
        const slim = {
          inventionName: null,
          inventionHow: null,
          inventionImpact: null,
          addTechIds: [],
          removeTechIds: [],
          scrutiny: null,
        };
        if (target === "life" && proposals.inventionImpact) {
          slim.inventionImpact = proposals.inventionImpact;
        } else if (target === "how" && proposals.inventionHow) {
          slim.inventionHow = proposals.inventionHow;
        } else if (target === "life" && proposals.inventionHow && !proposals.inventionImpact) {
          // model filled wrong face — still treat as draft for empty target if empty
          if (!(mpContributionBaseline?.inventionImpact || "").trim()) {
            slim.inventionImpact = proposals.inventionHow;
          }
        } else if (target === "how" && proposals.inventionImpact && !proposals.inventionHow) {
          if (!(mpContributionBaseline?.inventionHow || "").trim()) {
            slim.inventionHow = proposals.inventionImpact;
          }
        }
        proposals = slim.inventionHow || slim.inventionImpact ? slim : null;
      }

      if (!proposals) {
        contribNotice = {
          ok: false,
          title: "Contribution failed",
          reason:
            "The co-inventor did not return a usable draft for the other story face. Try again or type your help.",
          face: completePictureTargetFace(),
        };
        if (reservedAp && state.pendingAi && !roomApPaid) dispatchSim("resolve_ai");
        reservedAp = false;
      } else {
        const field =
          proposals.inventionHow != null ? "inventionHow" : "inventionImpact";
        const before =
          field === "inventionHow"
            ? mpContributionBaseline?.inventionHow || ""
            : mpContributionBaseline?.inventionImpact || "";
        const after =
          field === "inventionHow"
            ? proposals.inventionHow
            : proposals.inventionImpact;
        // Shared additive gate (local heuristic + optional AI rescue)
        const verdict = await evaluateOneContribution({
          field,
          before,
          after,
          baseline: mpContributionBaseline,
        });
        if (!verdict.accepted) {
          if (reservedAp && state.pendingAi && !roomApPaid) dispatchSim("resolve_ai");
          reservedAp = false;
          proposals = null;
          contribNotice = {
            ok: false,
            title: "Contribution rejected",
            reason: verdict.reason,
            face: verdict.face || completePictureTargetFace(),
          };
          ensureCoInventor();
          state.coInventor?.pushAssistant?.(
            {
              message: `**Rejected contribution** — ${verdict.reason}\n\nHelp must *layer on* their idea, not gut it.`,
              proposals: emptyProps(),
              teaching: [],
            },
            { local: true }
          );
        } else {
          contribNotice = {
            ok: true,
            title: "Contribution accepted",
            reason: verdict.blank
              ? "Your help was applied to their invent (filled an empty story face)."
              : "Your help was applied to their invent (additive check passed).",
            face: verdict.face || completePictureTargetFace(),
          };
        }
      }
    }

    if (proposals) {
      applyCoInventorProposals(proposals);
      // Persist to viewed invent (room server or hotseat session) — one path
      const writePairs = [];
      if (proposals.inventionHow != null) {
        writePairs.push(["inventionHow", state.inventionHow]);
      }
      if (proposals.inventionImpact != null) {
        writePairs.push(["inventionImpact", state.inventionImpact]);
      }
      if (proposals.inventionName != null) {
        writePairs.push(["inventionName", state.inventionName]);
      }
      // Room must send field commits; hotseat uses mpSyncFromSolo for invent text
      // (and write_commit only when contributing / own edits elsewhere).
      if (roomBridge.isRoom() && writePairs.length) {
        const saved = persistViewedInventFields(writePairs);
        if (!saved.ok) flashToast(saved.error || "Could not save contribution to room");
      } else {
        mpSyncFromSolo();
      }
      state.lastWriteSnapshot = {
        name: state.inventionName,
        how: state.inventionHow,
        impact: state.inventionImpact,
      };
    }
    // Fill other side only writes the story face + toast — no Co-Inventor chat
    if (data.message && proposals && !fillOther) {
      ensureCoInventor();
      state.coInventor?.pushAssistant?.(
        {
          message: data.message,
          proposals: proposals || emptyProps(),
          teaching: data.teaching || [],
        },
        { local: data.source === "local" }
      );
    }
    if (fillOther && proposals && !contributingOther) {
      flashToast("Other story face filled");
      scheduleAiTimingAssess();
    }
    if (fillOther && proposals && contributingOther) {
      scheduleAiTimingAssess();
    }
  } catch (e) {
    // Transport/5xx: refund. Contribution content rejection already handled above without refund.
    if (reservedAp && apEnabled()) {
      refundContributionAp({ roomPaid: roomApPaid });
    }
    reservedAp = false;
    if (contributingOther && fillOther) {
      contribNotice = {
        ok: false,
        title: "Contribution failed",
        reason: e.message || "AI request failed",
        apNote: "AP was refunded because the request failed.",
        face: completePictureTargetFace(),
      };
    } else {
      flashToast(e.message || "AI request failed");
    }
  } finally {
    if (reservedAp && apEnabled() && state.pendingAi && !roomApPaid) {
      dispatchSim("resolve_ai");
    }
    if (fillOther) clearStoryFacePending();
    state.aiBusy = false;
    mpContributionBaseline = null;
    setMpContributionLock(false);
    setFillButtonsDisabled(false);
    updateChallengeButton();
    renderHud();
    renderMpChrome();
    updateEndTurnButton();
    if (fillOther) renderStoryFaceUI();
    mpSyncFromSolo();
    // Always surface contribution outcome after chrome unlock (hotseat + room)
    if (contribNotice) {
      showContributionNotice(contribNotice);
    }
  }
}

async function commitWriteIfNeeded() {
  // Single-flight: blur + debounce must not stack evaluations
  if (writeCommitInFlight || isMpContributionLocked()) return;

  const snap = {
    name: state.inventionName,
    how: state.inventionHow,
    impact: state.inventionImpact,
  };
  const prev = state.lastWriteSnapshot || { name: "", how: "", impact: "" };
  const changed =
    snap.name !== prev.name || snap.how !== prev.how || snap.impact !== prev.impact;
  if (!changed) return;

  const bridge = mpBridge();
  const viewingOther = Boolean(bridge?.viewingOther?.());

  // —— Multiplayer (room or hotseat) contributing to someone else's invent ——
  // On blur with changes: lock invent UI immediately until additive eval finishes
  if (bridge && viewingOther) {
    if (!bridge.canContributeStory?.()) {
      state.inventionName = prev.name;
      state.inventionHow = prev.how;
      state.inventionImpact = prev.impact;
      syncStoryFieldsToDom({ force: true });
      flashToast("Can't edit this invent right now.");
      return;
    }
    writeCommitInFlight = true;
    // Cancel any pending debounce so we don't re-enter after unlock
    if (writeCommitTimer) {
      clearTimeout(writeCommitTimer);
      writeCommitTimer = null;
    }
    setMpContributionLock(
      true,
      "Evaluating contribution… UI locked until this finishes."
    );
    // Pending chrome on faces that actually changed
    if (snap.how !== prev.how) {
      showStoryFacePending("how", "Checking your edit is additive…");
    }
    if (snap.impact !== prev.impact) {
      showStoryFacePending("life", "Checking your edit is additive…");
    }
    try {
      const result = await evaluateContributionEdits(prev, snap, {
        manageLock: false,
      });
      if (result.notice) showContributionNotice(result.notice);
      if (!result.ok) {
        state.lastWriteSnapshot = {
          name: state.inventionName,
          how: state.inventionHow,
          impact: state.inventionImpact,
        };
        return;
      }
      const pairs = [
        ["inventionName", prev.name, result.accepted.inventionName],
        ["inventionHow", prev.how, result.accepted.inventionHow],
        ["inventionImpact", prev.impact, result.accepted.inventionImpact],
      ]
        .filter(([, before, after]) => before !== after)
        .map(([field, , after]) => [field, after]);
      const saved = persistViewedInventFields(pairs);
      if (!saved.ok) {
        flashToast(saved.error || "Could not save contribution");
        return;
      }
      state.lastWriteSnapshot = {
        name: result.accepted.inventionName,
        how: result.accepted.inventionHow,
        impact: result.accepted.inventionImpact,
      };
      renderHud();
    } finally {
      clearStoryFacePending();
      writeCommitInFlight = false;
      setMpContributionLock(false);
      renderMpChrome();
      renderStoryFaceUI();
    }
    return;
  }

  // Online room: own invent (no additive gate)
  if (roomBridge.isRoom()) {
    if (!roomBridge.canContributeStory()) {
      state.inventionName = prev.name;
      state.inventionHow = prev.how;
      state.inventionImpact = prev.impact;
      syncStoryFieldsToDom({ force: true });
      flashToast("Can't edit this invent right now.");
      return;
    }
    const pairs = [
      ["inventionName", prev.name, snap.name],
      ["inventionHow", prev.how, snap.how],
      ["inventionImpact", prev.impact, snap.impact],
    ]
      .filter(([, before, after]) => before !== after)
      .map(([field, , after]) => [field, after]);
    const saved = persistViewedInventFields(pairs);
    if (!saved.ok) {
      flashToast(saved.error || "Could not save edit");
      return;
    }
    state.lastWriteSnapshot = snap;
    return;
  }

  const r = dispatchSim("write_commit", { changed: true });
  if (r.ok) {
    state.lastWriteSnapshot = snap;
    mpSyncFromSolo();
  }
  renderHud();
}

/* —— Modal —— */
function learnCardHtml(t, { newest = false } = {}) {
  return techLearnCardHtml(t, {
    newest,
    year: state.year,
    domainLabel: DOMAINS[t?.domain]?.label || t?.domain || "",
  });
}

/**
 * Learn reads inside the Emerging tech panel on the Workshop.
 * @param {{ titleHtml: string, lead?: string, bodyHtml: string }} opts
 * @returns {boolean}
 */
function paintLearnPanel({ titleHtml, lead, bodyHtml }) {
  const host = document.querySelector("#emtech-learn");
  if (!host) return false;
  host.hidden = false;
  host.innerHTML = `
    <div class="emtech-learn-card">
      <div class="emtech-learn-head">
        <h3>${titleHtml}</h3>
        <button type="button" class="btn btn-ghost btn-sm" data-emtech-learn-close>Close</button>
      </div>
      <p class="muted sm emtech-learn-lead"></p>
      <div class="emtech-learn-body"></div>
    </div>`;
  const leadEl = host.querySelector(".emtech-learn-lead");
  const body = host.querySelector(".emtech-learn-body");
  if (leadEl) leadEl.textContent = lead || "";
  if (body) {
    body.innerHTML = bodyHtml || "";
    syncReadAloud(body);
  }
  host.querySelector("[data-emtech-learn-close]")?.addEventListener("click", () => {
    stopReadAloud();
    host.hidden = true;
    host.innerHTML = "";
  });
  document.dispatchEvent(new CustomEvent("ff-dock-expand", { detail: { panel: "emtech" } }));
  const layout = workshopLayoutFor(host);
  if (layout && isTechDrawerMode()) {
    if (!isTechDrawerOpen(layout)) setTechDrawerOpen(layout, true, { focus: false });
  } else if (layout && isTechRailCollapsed(layout)) {
    setTechRailPeek(layout, true);
  }
  return true;
}

/**
 * Park a year or market bulletin in the brief strip. Chip stays after dismiss.
 * @param {HTMLElement} el
 * @param {string} label
 * @returns {boolean}
 */
function hostNewsInBrief(el, label) {
  const layout = workshopLayoutFor(el) || workshopLayoutFor() || document.querySelector("[data-dock-root]");
  const wrap = layout?.querySelector?.("[data-dock-news]") || document.querySelector("[data-dock-news]");
  const body = wrap?.querySelector("[data-dock-news-body]");
  const chip = wrap?.querySelector("[data-dock-news-chip]");
  if (!wrap || !body || !el) return false;
  wrap.hidden = false;
  if (chip) {
    chip.hidden = false;
    chip.textContent = label || "News";
  }
  body.classList.add("is-open");
  body.appendChild(el);
  document.dispatchEvent(new CustomEvent("ff-dock-expand", { detail: { panel: "brief" } }));
  return true;
}

function bindNewsChips() {
  document.querySelectorAll("[data-dock-news-chip]").forEach((chip) => {
    if (chip.dataset.bound === "1") return;
    chip.dataset.bound = "1";
    chip.addEventListener("click", () => {
      const wrap = chip.closest("[data-dock-news]");
      const body = wrap?.querySelector("[data-dock-news-body]");
      const modal = body?.querySelector(".market-news-modal, .year-bulletin-modal");
      if (body) body.classList.toggle("is-open");
      if (modal && body) {
        modal.dataset.reread = "1";
        const open = body.classList.contains("is-open");
        modal.hidden = !open;
        modal.style.display = open ? "block" : "none";
      }
      document.dispatchEvent(new CustomEvent("ff-dock-expand", { detail: { panel: "brief" } }));
    });
  });
}

function onOverlayClaim(e) {
  const kind = e?.detail?.kind;
  if (kind === "modal") return;
  const backdrop = $("#modal-backdrop");
  if (backdrop?.classList.contains("open") && !backdrop.classList.contains("quest-dev-modal-open")) {
    closeModal();
  }
}

/** Right-click / single-tech learn peek */
function openTechModal(id, { lead: leadText } = {}) {
  const t = techById(id);
  if (!t) return;
  const lead =
    leadText ||
    "A deeper look at this emerging-tech family — what is real now, what is still stretch, and how to invent with it locally.";
  const card = learnCardHtml(t, { newest: true });
  if (isPathwayInventUi() && paintLearnPanel({ titleHtml: `${t.icon} ${escapeHtml(t.name)}`, lead, bodyHtml: card })) {
    return;
  }
  const title = $("#modal-title");
  const leadEl = $("#modal-lead");
  const body = $("#modal-body");
  if (title) title.innerHTML = `${t.icon} ${escapeHtml(t.name)}`;
  if (leadEl) {
    leadEl.hidden = false;
    leadEl.textContent = lead;
  }
  if (body) {
    body.innerHTML = card;
    syncReadAloud(body);
  }
  claimOverlay("modal");
  const backdrop = $("#modal-backdrop");
  backdrop?.classList.remove("is-docking-to-learn", "is-closing");
  backdrop?.classList.add("open");
}

/**
 * Learn from the selection stack — newest selection first, older ones underneath.
 * Pathway invent also includes the focused catalog emTech (even with an empty stack).
 */
function openLearnStack() {
  const pathwayInvent = isPathwayInventUi();
  const ids = currentLearnTechIds();
  if (!ids.length) {
    flashToast(
      pathwayInvent ? "Pick an emTech to learn about." : "Select at least one tech to learn about."
    );
    updateLearnButton();
    return;
  }
  const titleText =
    ids.length === 1 ? "Learn · your selection" : `Learn · ${ids.length} techs (newest first)`;
  const leadText =
    ids.length === 1
      ? "What this family can do, where the curve is going, and how to invent with it in this place."
      : "Most recently selected on top. Scroll for earlier picks — same depth for each.";
  const card = ids.map((id, i) => learnCardHtml(techById(id), { newest: i === 0 })).join("");
  if (pathwayInvent && paintLearnPanel({ titleHtml: escapeHtml(titleText), lead: leadText, bodyHtml: card })) {
    return;
  }
  const title = $("#modal-title");
  const lead = $("#modal-lead");
  const body = $("#modal-body");
  if (title) title.textContent = titleText;
  if (lead) {
    lead.hidden = false;
    lead.textContent = leadText;
  }
  if (body) {
    body.innerHTML = card;
    syncReadAloud(body);
  }
  claimOverlay("modal");
  const backdrop = $("#modal-backdrop");
  backdrop?.classList.remove("is-docking-to-learn", "is-closing");
  backdrop?.classList.add("open");
}

/** @type {{ techId: string, autoOpened: boolean, dismissed: boolean }|null} */
let learnWhileIdeasSession = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let learnWhileIdeasOpenTimer = null;
let learnDocking = false;
let learnDockGen = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let learnHintTimer = null;

function cancelLearnWhileIdeasTimer() {
  if (learnWhileIdeasOpenTimer) {
    clearTimeout(learnWhileIdeasOpenTimer);
    learnWhileIdeasOpenTimer = null;
  }
}

function pulseLearnButton() {
  const btn = $("#btn-learn-tech");
  if (!btn || btn.disabled) return;
  btn.classList.remove("is-learn-hint");
  void btn.offsetWidth;
  btn.classList.add("is-learn-hint");
  if (learnHintTimer) clearTimeout(learnHintTimer);
  learnHintTimer = setTimeout(() => {
    btn.classList.remove("is-learn-hint");
    learnHintTimer = null;
  }, 2000);
}

function revealLearnButton() {
  const btn = $("#btn-learn-tech");
  const layout = workshopLayoutFor(btn) || workshopLayoutFor();
  if (!layout) return btn;
  try {
    if (isTechDrawerMode()) {
      if (!isTechDrawerOpen(layout)) {
        setTechDrawerOpen(layout, true, { focus: false });
      }
    } else if (isTechRailCollapsed(layout)) {
      setTechRailCollapsed(layout, false, { persist: false, focus: false });
    }
  } catch {
    /* ignore */
  }
  return btn;
}

function waitAnimFrames(n = 2) {
  return new Promise((resolve) => {
    const step = (left) => {
      if (left <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(() => step(left - 1));
    };
    step(n);
  });
}

function waitForDockAnimation(el, timeoutMs = 600) {
  return new Promise((resolve) => {
    if (!el) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener("animationend", onEnd);
      resolve();
    };
    const onEnd = (e) => {
      if (e.target !== el) return;
      finish();
    };
    el.addEventListener("animationend", onEnd);
    setTimeout(finish, timeoutMs);
  });
}

async function dockLearnModalToButton() {
  const gen = ++learnDockGen;
  learnDocking = true;
  try {
    revealLearnButton();
    await waitAnimFrames(2);
    if (gen !== learnDockGen) return;
    const btn = $("#btn-learn-tech");
    const backdrop = $("#modal-backdrop");
    const modal = backdrop?.querySelector(".modal.modal-learn");
    if (!btn || !backdrop?.classList.contains("open") || !modal) return;
    let btnRect = btn.getBoundingClientRect();
    if (btnRect.width < 8 || btnRect.right < 4) {
      await new Promise((r) => setTimeout(r, 280));
      if (gen !== learnDockGen) return;
      btnRect = btn.getBoundingClientRect();
    }
    const t = dockTransform(modal.getBoundingClientRect(), btnRect);
    if (!t) {
      closeModal();
      return;
    }
    modal.style.setProperty("--learn-dock-dx", `${t.dx}px`);
    modal.style.setProperty("--learn-dock-dy", `${t.dy}px`);
    modal.style.setProperty("--learn-dock-scale", String(t.scale));
    backdrop.classList.add("is-closing", "is-docking-to-learn");
    await waitForDockAnimation(modal);
    if (gen !== learnDockGen) return;
    closeModal();
  } finally {
    if (gen === learnDockGen) learnDocking = false;
  }
}

/** Deferred Learn open while idea-sparks generate. Instant local fallback never flashes. */
function openLearnWhileIdeas(techId) {
  cancelLearnWhileIdeasTimer();
  if (!techId || !techById(techId)) return;
  learnWhileIdeasSession = { techId, autoOpened: false, dismissed: false };
  learnWhileIdeasOpenTimer = setTimeout(() => {
    learnWhileIdeasOpenTimer = null;
    const s = learnWhileIdeasSession;
    if (!s || s.dismissed || s.techId !== techId) return;
    const backdrop = $("#modal-backdrop");
    if (backdrop?.classList.contains("quest-dev-modal-open")) return;
    openTechModal(techId, { lead: LEARN_WHILE_IDEAS_LEAD });
    s.autoOpened = true;
  }, LEARN_WHILE_IDEAS_DELAY_MS);
}

function finishLearnWhileIdeas({ succeeded = false } = {}) {
  cancelLearnWhileIdeasTimer();
  const s = learnWhileIdeasSession;
  const backdrop = $("#modal-backdrop");
  const shouldDock = Boolean(
    s?.autoOpened &&
      !s.dismissed &&
      backdrop?.classList.contains("open") &&
      !backdrop.classList.contains("quest-dev-modal-open")
  );
  if (!shouldDock) {
    learnWhileIdeasSession = null;
    if (succeeded) {
      updateLearnButton();
      pulseLearnButton();
    }
    return;
  }
  dockLearnModalToButton()
    .then(() => {
      learnWhileIdeasSession = null;
      if (succeeded) {
        updateLearnButton();
        pulseLearnButton();
      }
    })
    .catch((e) => {
      console.warn("[learn-dock]", e);
      learnWhileIdeasSession = null;
      closeModal();
      if (succeeded) pulseLearnButton();
    });
}

function closeModal() {
  if (learnWhileIdeasSession && !learnDocking) {
    learnWhileIdeasSession.dismissed = true;
  }
  stopReadAloud();
  destroyTrendInspectChart();
  const backdrop = $("#modal-backdrop");
  const modal = backdrop?.querySelector(".modal.modal-learn");
  modal?.style.removeProperty("--learn-dock-dx");
  modal?.style.removeProperty("--learn-dock-dy");
  modal?.style.removeProperty("--learn-dock-scale");
  backdrop?.classList.remove("open", "quest-dev-modal-open", "is-docking-to-learn", "is-closing");
  const body = $("#modal-body");
  body?.classList.remove("quest-dev-modal-body");
}

/* —— Utils —— */

/**
 * Attach / refresh Read out loud on a long-text host (no-op if missing).
 * @param {HTMLElement|null|undefined} el
 * @param {Parameters<typeof attachReadAloud>[1]} [opts]
 */
function syncReadAloud(el, opts) {
  if (!el) return;
  attachReadAloud(el, opts);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Shared AI “still working” markup — snake spinner + label */
function aiPendingHtml(label, { field = false } = {}) {
  const cls = field ? "ai-pending ai-pending--field" : "ai-pending";
  return `<div class="${cls}" role="status" aria-live="polite">
    <span class="ai-snake" aria-hidden="true"></span>
    <span class="ai-pending-label">${escapeHtml(label)}</span>
  </div>`;
}

/**
 * Show a pending indicator inside a story-face field (Fill other side).
 * @param {"how"|"life"} targetFace — face that will receive AI text
 * @param {string} label
 */
function showStoryFacePending(targetFace, label) {
  const field = targetFace === "life" ? $("#field-life") : $("#field-how");
  const note = targetFace === "life" ? $("#note-life") : $("#note-how");
  if (!field) return;
  field.classList.add("is-ai-pending");
  let el = field.querySelector(".ai-pending--field");
  if (!el) {
    el = document.createElement("div");
    el.className = "ai-pending ai-pending--field";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    const header = field.querySelector(".story-face-header");
    if (header?.nextSibling) field.insertBefore(el, header.nextSibling);
    else field.prepend(el);
  }
  el.innerHTML = `<span class="ai-snake" aria-hidden="true"></span><span class="ai-pending-label">${escapeHtml(
    label
  )}</span>`;
  el.hidden = false;
  if (note) note.hidden = true;
}

function clearStoryFacePending() {
  ["#field-how", "#field-life"].forEach((sel) => {
    const field = $(sel);
    if (!field) return;
    field.classList.remove("is-ai-pending");
    field.querySelector(".ai-pending--field")?.remove();
  });
}

/* —— Turn notices & year foresight flash —— */

/** @type {{ name?: string, isYou?: boolean, mode?: string } | null} */
let deferredTurnNotice = null;
/** Year advance banner/HUD pulse is on-screen — hold turn popup so it isn't covered */
let yearFlashActive = false;
let yearFlashReleaseT = null;

/**
 * Multiplayer: block spend/act until the player acks "It's your turn!" (Let's go).
 * Arms as soon as your seat becomes active — even while the popup is deferred
 * behind year flash — so Challenge cannot be clicked early.
 */
let mpTurnGateActive = false;
/** Seat whose “Let's go” we already acked this seat-turn (workshop edits stay locked until then). */
let mpTurnAckedSeatId = null;

/**
 * Pathway board / tray edits: must be able to edit the stack AND have acked this seat-turn.
 * Solo (no mp bridge) is always allowed.
 */
function mpPathwayEditsAllowed() {
  const b = mpBridge();
  if (!b) return true;
  if (!b.canEditStack?.()) return false;
  if (isMpTurnGateBlocking()) return false;
  const activeId = b.getActiveId?.() || null;
  return Boolean(activeId && mpTurnAckedSeatId === activeId);
}

/** True while a modal/flash should keep "your turn" queued. */
function shouldDeferTurnNotice() {
  return Boolean(yearBulletinOpen || yearFlashActive);
}

/** @param {boolean} on */
function setMpTurnGate(on) {
  const next = Boolean(on);
  if (mpTurnGateActive === next) {
    document.body.classList.toggle("mp-turn-gate", next);
    return;
  }
  mpTurnGateActive = next;
  document.body.classList.toggle("mp-turn-gate", next);
  try {
    applyEndTurnChrome();
    updateEndTurnButton();
    if (state.screen === "challenge-step") renderChallengeHud();
    if (state.screen === "deploy") renderDeployHud();
    pathwayWorkshop?.paint();
  } catch {
    /* ignore chrome refresh */
  }
}

/** True when multiparty spend actions must wait for turn-ack. */
function isMpTurnGateBlocking() {
  if (!mpTurnGateActive) return false;
  if (!roomBridge.isRoom() && !hotseatBridge.isHotseat()) {
    setMpTurnGate(false);
    return false;
  }
  const b = mpBridge();
  // Seat moved away — drop the gate
  if (b && typeof b.isMyTurn === "function" && !b.isMyTurn()) {
    setMpTurnGate(false);
    return false;
  }
  return true;
}

/**
 * @param {string} [what] short action name for the toast
 * @returns {boolean} true if the caller should abort
 */
function blockIfMpTurnGate(what = "acting") {
  if (!isMpTurnGateBlocking()) return false;
  // If notice was deferred, try to surface it now (when market/year clear)
  if (deferredTurnNotice?.isYou && !shouldDeferTurnNotice()) {
    releaseDeferredTurnNotice();
  } else if (!document.getElementById("mp-turn-modal") || document.getElementById("mp-turn-modal")?.hidden) {
    // Gate up but modal missing — re-show so the player is not stuck forever
    const b = mpBridge();
    const name =
      b?.activeSeat?.()?.displayName ||
      roomBridge.client?.()?.snapshot?.you?.displayName ||
      "Player";
    showTurnStartNotice({
      name,
      isYou: true,
      mode: roomBridge.isRoom() ? "room" : "hotseat",
    });
  }
  flashToast(
    `Hit “Let's go” on “It's your turn!” before ${what}.`,
    { durationMs: 2800 }
  );
  return true;
}

/**
 * Show any queued turn notice once market / year flash / year dialog are clear.
 */
function releaseDeferredTurnNotice() {
  if (shouldDeferTurnNotice()) return;
  const pending = deferredTurnNotice;
  if (!pending) return;
  deferredTurnNotice = null;
  requestAnimationFrame(() => showTurnStartNotice(pending));
}

/* —— Year bulletin (world clock + foresight highlights) —— */
let yearBulletinOpen = false;
let lastYearPulseKey = null;

/**
 * Round-end year advance: store bulletin + flash banner + pulse HUD (no auto modal).
 * User clicks the year / banner to open the full foresight dialog.
 * @param {object} bulletin — { fromYear, toYear, highlights[] }
 */
function noteYearAdvance(bulletin) {
  if (!bulletin?.toYear) return;
  state.lastYearBulletin = bulletin;
  const key = `${bulletin.fromYear ?? "?"}→${bulletin.toYear}`;
  if (lastYearPulseKey === key) return;
  lastYearPulseKey = key;
  // Refresh labels first — then pulse so renderHud doesn't clobber the flash title
  try {
    renderHud();
  } catch {
    /* ignore */
  }
  try {
    renderChallengeHud();
  } catch {
    /* ignore */
  }
  pulseYearHud(bulletin.toYear);
  flashYearAdvanceBanner(bulletin);
}

/**
 * Brief highlight on year controls so calendar advance is visible without a popup.
 * @param {number} [toYear]
 */
function pulseYearHud(toYear) {
  const ids = ["hud-year", "ch-hud-year", "mp-hud-year", "hs-hud-year"];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (toYear != null) el.textContent = String(toYear);
    el.classList.remove("hud-year-pulse");
    void el.offsetWidth;
    el.classList.add("hud-year-pulse");
    el.title = "Year advanced — click for foresight (capabilities & predictions)";
    clearTimeout(el._yearPulseT);
    el._yearPulseT = setTimeout(() => {
      el.classList.remove("hud-year-pulse");
      el.title = "Click for year foresight (capabilities & predictions)";
    }, 2800);
  }
}

/**
 * Temporary fly-in + ring-pulse banner (same energy as Market Round).
 * Auto-hides after a few seconds; click opens year foresight.
 * Holds the multiplayer "your turn" popup until the flash is mostly done.
 * @param {object} bulletin — { fromYear, toYear, highlights[] }
 */
function flashYearAdvanceBanner(bulletin) {
  if (!bulletin?.toYear) return;
  const hosts = [
    $("#year-advance-banner"),
    $("#hs-year-advance-banner"),
    $("#mp-year-advance-banner"),
  ].filter(Boolean);
  if (!hosts.length) {
    // Still hold turn notice briefly for HUD year pulse alone
    armYearFlashHold(2200);
    return;
  }

  const from = bulletin.fromYear != null ? String(bulletin.fromYear) : "?";
  const to = String(bulletin.toYear);
  const n = Array.isArray(bulletin.highlights) ? bulletin.highlights.length : 0;
  const hint =
    n > 0
      ? `${n} foresight note${n === 1 ? "" : "s"} · click for details`
      : "Click for capabilities & predictions";

  const html = `
    <button type="button" class="year-advance-banner-btn" data-year-open="1" title="Open year foresight">
      <span class="year-advance-banner-icon" aria-hidden="true">📅</span>
      <span class="year-advance-banner-text">
        <span class="year-advance-banner-kicker">Calendar · Year advanced</span>
        <strong>${escapeHtml(from)} → ${escapeHtml(to)}</strong>
        <span class="year-advance-banner-hint">${escapeHtml(hint)}</span>
      </span>
    </button>`;

  // Hold "your turn" until the pulse has played (turn modal would cover this banner)
  armYearFlashHold(3000);

  for (const host of hosts) {
    if (!host.isConnected) continue;
    clearTimeout(host._yearFlashHideT);
    clearTimeout(host._yearFlashFadeT);
    host.classList.remove("is-pulse", "is-fly-in", "is-fading");
    host.hidden = false;
    host.removeAttribute("hidden");
    host.innerHTML = html;
    host.querySelector("[data-year-open]")?.addEventListener("click", () => {
      openYearForesightFromHud();
    });

    void host.offsetWidth;
    host.classList.add("is-fly-in", "is-pulse");
    if (host.offsetParent !== null) {
      try {
        host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch {
        /* ignore */
      }
    }

    // Match market: pulse ~2.2s, then soft fade and hide (not sticky)
    host._yearFlashFadeT = setTimeout(() => {
      host.classList.remove("is-pulse");
      host.classList.add("is-fading");
      host._yearFlashHideT = setTimeout(() => {
        host.hidden = true;
        host.setAttribute("hidden", "");
        host.innerHTML = "";
        host.classList.remove("is-fly-in", "is-fading", "is-pulse");
      }, 450);
    }, 3200);
  }
}

/**
 * Keep turn popup queued while year advance is highlighted.
 * @param {number} ms
 */
function armYearFlashHold(ms) {
  yearFlashActive = true;
  clearTimeout(yearFlashReleaseT);
  yearFlashReleaseT = setTimeout(() => {
    yearFlashActive = false;
    yearFlashReleaseT = null;
    releaseDeferredTurnNotice();
  }, Math.max(800, Number(ms) || 3000));
}

function closeYearBulletinModal() {
  const el = document.getElementById("year-bulletin-modal");
  if (!el) return;
  stopReadAloud();
  yearBulletinOpen = false;
  el.dataset.reread = "1";
  document.body.classList.remove("year-bulletin-open");
  el.hidden = true;
  el.setAttribute("hidden", "");
  el.style.display = "none";
  releaseDeferredTurnNotice();
}

/** Click year in HUD — reopen foresight for this mission year (no market sequence). */
function openYearForesightFromHud() {
  const b = state.lastYearBulletin;
  const highlights = foresightForYear(
    state.year,
    foresightOptions({
      techIds: state.selectedTechIds || [],
      globalId: state.global?.id || state.mission?.globalId,
      seed: `${state.mission?.id || "solo"}:hud:${state.year}`,
    })
  );
  showYearBulletinModal(
    {
      fromYear: b?.toYear === state.year ? b.fromYear : Math.max(GAME.startYear || 2026, (state.year || 2026) - 1),
      toYear: state.year || GAME.startYear || 2026,
      highlights: highlights.map(bulletinHighlight),
    },
    { userOpen: true }
  );
}

function showYearBulletinModal(bulletin, opts = {}) {
  if (!bulletin) return;
  yearBulletinOpen = true;
  try {
    closeMpTurnModal();
  } catch {
    /* ignore */
  }

  let el = document.getElementById("year-bulletin-modal");
  if (!el) {
    el = document.createElement("div");
    el.id = "year-bulletin-modal";
    el.className = "year-bulletin-modal market-news-modal";
    el.setAttribute("role", "alertdialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "year-bulletin-title");
    el.innerHTML = `
      <div class="market-news-dialog year-bulletin-dialog" role="document">
        <div class="market-news-copy">
          <p class="market-news-kicker" id="year-bulletin-kicker">World clock</p>
          <h3 id="year-bulletin-title">Capabilities shift</h3>
          <p id="year-bulletin-body" class="market-news-body"></p>
          <section class="year-bulletin-considerations" id="year-bulletin-considerations" hidden>
            <h4 class="year-bulletin-considerations-title">Active Considerations (in grounding)</h4>
            <ul class="year-bulletin-list year-bulletin-considerations-list" id="year-bulletin-considerations-list"></ul>
          </section>
          <ul class="year-bulletin-list" id="year-bulletin-list"></ul>
          <p class="market-news-note muted">The Quest year determines when capabilities are available. Societal forecasts describe the world around them.</p>
          <button type="button" class="btn btn-primary" id="year-bulletin-ok">Got it</button>
        </div>
      </div>`;
    if (!hostNewsInBrief(el, `News · Year ${bulletin?.toYear || ""}`.trim())) {
      document.body.appendChild(el);
    }
    el.addEventListener("click", (ev) => {
      if (ev.target === el || ev.target?.id === "year-bulletin-ok" || ev.target?.closest?.("#year-bulletin-ok")) {
        closeYearBulletinModal();
      }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        const live = document.getElementById("year-bulletin-modal");
        if (live && !live.hidden) closeYearBulletinModal();
      }
    });
  }

  const fromY = bulletin.fromYear ?? (bulletin.toYear - 1);
  const toY = bulletin.toYear;
  const kicker = el.querySelector("#year-bulletin-kicker");
  const title = el.querySelector("#year-bulletin-title");
  const body = el.querySelector("#year-bulletin-body");
  const consSection = el.querySelector("#year-bulletin-considerations");
  const consList = el.querySelector("#year-bulletin-considerations-list");
  const list = el.querySelector("#year-bulletin-list");
  const okBtn = el.querySelector("#year-bulletin-ok");
  if (kicker) {
    const bank = activeWorkshopPredictionsBank();
    const bankLabel =
      bank?.id && bank.id !== "future-forge-default" && bank.title ? ` · ${bank.title}` : "";
    kicker.textContent = opts.userOpen
      ? `World clock · Year ${toY}${bankLabel}`
      : `World clock · ${fromY} → ${toY}${bankLabel}`;
  }
  if (title) title.textContent = `Year ${toY} — capabilities shift`;
  if (body) {
    body.textContent = opts.userOpen
      ? "Capability milestones, trends, and forecasts for this Quest."
      : "The calendar advanced. Here are the current capabilities, trends, and forecasts.";
  }
  if (consSection && consList) {
    const activeCons = Array.isArray(state.considerations) ? state.considerations : [];
    if (activeCons.length > 0 && !GAME.decisionsApiOnly) {
      consSection.hidden = false;
      consSection.removeAttribute("hidden");
      const sources = considerationSources();
      consList.innerHTML = activeCons
        .map((c) => {
          if (c.scenario) {
            const view = considerationView(c, sources);
            return `<li class="year-bulletin-item" data-kind="consideration">
              <span class="year-bulletin-kind">${escapeHtml(view.horizon)}</span>
              <strong>${escapeHtml(view.headline)}</strong>
              <span class="year-bulletin-detail">${escapeHtml(view.detail)}</span>
              ${view.evidence}
            </li>`;
          }
          const kindLabel = c.kind === "milestone" ? "Milestone" : "Prediction";
          const yr = Number.isFinite(Number(c.year)) ? Number(c.year) : toY;
          const statusLabel = yr <= toY ? "Due" : "Forecast";
          return `<li class="year-bulletin-item" data-kind="consideration">
            <span class="year-bulletin-kind">${escapeHtml(kindLabel)} · ${escapeHtml(String(yr))} · ${escapeHtml(statusLabel)}</span>
            <strong>${escapeHtml(c.headline || "")}</strong>
            <span class="year-bulletin-detail">${escapeHtml(c.detail || "")}</span>
            ${
              c.attribution
                ? `<span class="year-bulletin-attribution">— ${escapeHtml(c.attribution)}</span>`
                : ""
            }
          </li>`;
        })
        .join("");
    } else {
      consSection.hidden = true;
      consSection.setAttribute("hidden", "");
      consList.innerHTML = "";
    }
  }
  if (list) {
    const rows = bulletin.highlights || [];
    list.innerHTML = rows.length
      ? rows
          .map((h) => {
            const kind = h.kind === "prediction" ? "Prediction" : h.kind === "trend" ? "Trend" : "Milestone";
            return `<li class="year-bulletin-item" data-kind="${escapeHtml(h.kind || "")}">
              <span class="year-bulletin-kind">${escapeHtml(kind)}${h.year ? ` · ${escapeHtml(String(h.year))}` : ""}</span>
              <strong>${escapeHtml(h.headline || "")}</strong>
              <span class="year-bulletin-detail">${escapeHtml(h.detail || "")}</span>
              ${
                h.attribution
                  ? `<span class="year-bulletin-attribution">— ${escapeHtml(h.attribution)}</span>`
                  : ""
              }
            </li>`;
          })
          .join("")
      : `<li class="year-bulletin-item"><strong>Quiet year</strong><span class="year-bulletin-detail">No major curated highlights — keep claims pilot-honest.</span></li>`;
  }
  // Read aloud: title + intro + active considerations + highlight list
  if (body) {
    syncReadAloud(body, {
      getText: () => {
        const intro = body.textContent || "";
        const consText = consSection && !consSection.hidden ? consSection.innerText || "" : "";
        const items = list?.innerText || "";
        return [
          title?.textContent ? formatHeadingForSpeech(title.textContent) : "",
          intro,
          consText,
          items,
        ]
          .filter(Boolean)
          .join("\n\n");
      },
    });
  }
  if (okBtn) {
    okBtn.onclick = (ev) => {
      ev.preventDefault();
      closeYearBulletinModal();
    };
  }

  delete el.dataset.reread;
  el.hidden = false;
  el.removeAttribute("hidden");
  el.style.display = "flex";
  el.classList.add("is-open");
  hostNewsInBrief(el, `News · Year ${toY}`);
  document.body.classList.add("year-bulletin-open");
  try {
    flashToast(`📅 World clock → ${toY}`, { durationMs: 2800 });
  } catch {
    /* ignore */
  }
}

const WAIT_REPORT_AUTO_HIDE_MS = 8000;
const INFO_BANNER_RESUME_MS = 2500;
const INFO_BANNER_FADE_MS = 450;

function clearBannerTimers(el) {
  if (!el) return;
  clearTimeout(el._autoFadeT);
  clearTimeout(el._autoHideT);
  clearTimeout(el._pulseTimer);
  el._autoFadeT = null;
  el._autoHideT = null;
  el._pulseTimer = null;
}

function resetInfoBannerTimers() {
  const els = [$("#wait-report")].filter(Boolean);
  for (const el of els) {
    clearBannerTimers(el);
    el._dismissing = false;
    el.hidden = true;
    el.innerHTML = "";
    el.classList.remove("is-pulse", "is-fly-in", "is-fading");
    delete el.dataset.bannerKey;
    delete el.dataset.reportKey;
  }
}

function dismissWaitReportBanner(wr, { immediate = false } = {}) {
  if (!wr) return;
  clearBannerTimers(wr);
  wr._dismissing = true;
  state.waitReport = "";
  const finish = () => {
    wr._dismissing = false;
    wr.hidden = true;
    wr.innerHTML = "";
    wr.classList.remove("is-fading");
    delete wr.dataset.reportKey;
    refreshReadAloud(wr);
  };
  if (immediate || wr.hidden) {
    finish();
    return;
  }
  wr.classList.add("is-fading");
  wr._autoHideT = setTimeout(finish, INFO_BANNER_FADE_MS);
}

function armWaitReportTimeout(wr, delayMs) {
  if (!wr || wr.hidden || wr._dismissing) return;
  clearTimeout(wr._autoFadeT);
  clearTimeout(wr._autoHideT);
  wr.classList.remove("is-fading");
  wr._autoFadeT = setTimeout(() => {
    wr._autoFadeT = null;
    dismissWaitReportBanner(wr);
  }, delayMs);
}

function renderWaitReportBanner() {
  const wr = $("#wait-report");
  if (!wr) return;
  const html = String(state.waitReport || "").trim();
  if (!html) {
    if (wr._dismissing) return;
    clearBannerTimers(wr);
    wr._dismissing = false;
    wr.hidden = true;
    wr.innerHTML = "";
    wr.classList.remove("is-fading");
    delete wr.dataset.reportKey;
    refreshReadAloud(wr);
    return;
  }
  if (wr.dataset.reportKey === html && !wr.hidden && !wr._dismissing) {
    if (!wr._autoFadeT && !wr._autoHideT && !wr._hovered) {
      armWaitReportTimeout(wr, WAIT_REPORT_AUTO_HIDE_MS);
    }
    return;
  }
  clearBannerTimers(wr);
  wr._dismissing = false;
  wr.classList.remove("is-fading");
  wr.hidden = false;
  wr.dataset.reportKey = html;
  wr._hovered = false;
  wr.innerHTML = `<button type="button" class="info-banner-close" data-dismiss-wait-report="1" aria-label="Dismiss turn update" title="Dismiss">×</button><div class="wait-report-body">${html}</div>`;
  attachReadAloud(wr);
  if (!wr._bannerWired) {
    wr._bannerWired = true;
    wr.addEventListener("click", (ev) => {
      if (ev.target?.closest?.("[data-dismiss-wait-report]")) {
        ev.preventDefault();
        ev.stopPropagation();
        dismissWaitReportBanner(wr);
      }
    });
    wr.addEventListener("mouseenter", () => {
      if (wr._dismissing) return;
      wr._hovered = true;
      clearTimeout(wr._autoFadeT);
      clearTimeout(wr._autoHideT);
      wr._autoFadeT = null;
      wr._autoHideT = null;
      wr.classList.remove("is-fading");
    });
    wr.addEventListener("mouseleave", () => {
      wr._hovered = false;
      if (wr._dismissing) return;
      if (!wr.hidden && state.waitReport) {
        armWaitReportTimeout(wr, INFO_BANNER_RESUME_MS);
      }
    });
  }
  armWaitReportTimeout(wr, WAIT_REPORT_AUTO_HIDE_MS);
}

/**
 * Unmissable "your turn is starting" popup for multiplayer (room + hotseat).
 * Uses a plain fixed div — never <dialog showModal()> (that trapped the page when
 * the main thread was busy and "Let's go" appeared stuck).
 * @param {{ name?: string, isYou?: boolean, mode?: "room"|"hotseat" }} opts
 */
function closeMpTurnModal() {
  const el = document.getElementById("mp-turn-modal");
  if (!el) return;
  clearTimeout(el._autoClose);
  el._autoClose = null;
  el.hidden = true;
  el.setAttribute("hidden", "");
  el.style.display = "none";
  el.removeAttribute("open");
  // If a legacy <dialog> still has modal state, release it
  try {
    if (typeof el.close === "function" && el.open) el.close();
  } catch {
    /* ignore */
  }
  // Ack "your turn" — unlock invent / challenge spend actions
  const b = mpBridge();
  if (b?.isMyTurn?.()) {
    mpTurnAckedSeatId = b.getActiveId?.() || null;
  }
  setMpTurnGate(false);
}

function bindMpTurnModalOnce(el) {
  if (!el || el.dataset.closeBound === "1") return;
  el.dataset.closeBound = "1";
  const dismiss = (ev) => {
    ev?.preventDefault?.();
    ev?.stopPropagation?.();
    closeMpTurnModal();
  };
  // Button click
  el.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t) return;
    if (t.id === "mp-turn-ok" || t.closest?.("#mp-turn-ok")) {
      dismiss(ev);
      return;
    }
    // Click dimmed backdrop (outside the card) also dismisses
    if (t === el) dismiss(ev);
  });
  // Escape
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && el && !el.hidden) closeMpTurnModal();
  });
}

function showTurnStartNotice(opts = {}) {
  const isYou = Boolean(opts.isYou);
  // Arm the input gate immediately when *your* turn starts — even if the
  // popup waits behind market news / year flash. Prevents Challenge clicks early.
  if (isYou && (roomBridge.isRoom() || hotseatBridge.isHotseat())) {
    setMpTurnGate(true);
  }

  // Market bulletin + year flash own the screen first. Defer turn popup until clear.
  // Year foresight modal is click-to-open only; year *flash* still holds the queue.
  if (shouldDeferTurnNotice()) {
    deferredTurnNotice = { ...opts };
    return;
  }

  claimOverlay("modal");
  const name = opts.name || "Player";
  const mode = opts.mode || (roomBridge.isRoom() ? "room" : "hotseat");
  let el = document.getElementById("mp-turn-modal");
  if (!el) {
    el = document.createElement("div");
    el.id = "mp-turn-modal";
    el.className = "mp-turn-modal";
    el.setAttribute("role", "alertdialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `
      <div class="mp-turn-dialog">
        <p class="mp-turn-kicker" id="mp-turn-kicker"></p>
        <h3 id="mp-turn-title"></h3>
        <p id="mp-turn-body" class="mp-turn-body"></p>
        <button type="button" class="btn btn-primary" id="mp-turn-ok">Let's go</button>
      </div>`;
    document.body.appendChild(el);
  }
  bindMpTurnModalOnce(el);

  const okBtn = el.querySelector("#mp-turn-ok");
  if (okBtn) {
    okBtn.type = "button";
    // Inline handler as belt-and-suspenders (survives if listeners get weird)
    okBtn.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      closeMpTurnModal();
    };
  }
  const kicker = el.querySelector("#mp-turn-kicker");
  const title = el.querySelector("#mp-turn-title");
  const body = el.querySelector("#mp-turn-body");
  if (kicker) {
    kicker.textContent = mode === "hotseat" ? "Hotseat" : "Friends";
  }
  if (isYou) {
    if (title) title.textContent = "It's your turn!";
    if (body) {
      body.textContent =
        mode === "hotseat"
          ? `${name}, the device is yours. Invent, help others, or Face the challenge.`
          : `${name}, you're the active seat. Invent, help others, Face the challenge, or Pilot/Scale.`;
    }
    if (okBtn) okBtn.textContent = "Let's go";
  } else {
    if (title) title.textContent = `${name}'s turn`;
    if (body) {
      body.textContent =
        "You can browse and use Learn. Actions unlock when it becomes your turn.";
    }
    if (okBtn) okBtn.textContent = "Got it";
  }

  el.hidden = false;
  el.removeAttribute("hidden");
  el.style.display = "flex";

  try {
    flashToast(isYou ? `▶ Your turn, ${name}!` : `▶ ${name}'s turn`, { durationMs: 2500 });
  } catch {
    /* ignore */
  }
  clearTimeout(el._autoClose);
  // Short auto-dismiss so a stuck overlay can never trap the game
  el._autoClose = setTimeout(() => closeMpTurnModal(), isYou ? 6000 : 4000);
  // Focus button for keyboard
  setTimeout(() => {
    try {
      okBtn?.focus?.({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }, 30);
}

/**
 * Call after multiplayer hydrate — popup when *your* seat becomes active.
 * Only fires once per seat-id change (not on every WS patch).
 */
function maybeNotifyMpTurnStart() {
  const b = mpBridge();
  if (!b) return;
  const activeId = b.getActiveId?.() || null;
  if (!activeId) return;

  // Room: only the seat matching this browser is "you"
  // Hotseat: whoever holds the device is the active player
  const isYou = isOnlineRoomMp()
    ? Boolean(roomBridge.myId() === activeId)
    : hotseatBridge.isHotseat()
      ? true
      : false;

  const prev = state.mpLastActiveSeatId;
  if (!state.mpTurnNoticePrimed) {
    state.mpLastActiveSeatId = activeId;
    state.mpTurnNoticePrimed = true;
    // First paint: if you act first, tell you clearly + open invent or deploy bay
    if (isYou) {
      const name =
        b.activeSeat?.()?.displayName ||
        roomBridge.client?.()?.snapshot?.you?.displayName ||
        "Player";
      if (roomBridge.isRoom()) {
        openRoomTurnStartScreenForOwnInvent();
      }
      showTurnStartNotice({
        name,
        isYou: true,
        mode: roomBridge.isRoom() ? "room" : "hotseat",
      });
    }
    return;
  }
  // Same active seat as last time — never re-open (was making "Let's go" feel stuck)
  if (prev === activeId) return;
  state.mpLastActiveSeatId = activeId;
  // Only pop for the player whose turn just started (not the whole table)
  if (!isYou) {
    // Seat moved to someone else — drop gate + dismiss any leftover turn modal
    // (do not call closeMpTurnModal before clearing gate flag — avoid re-entrancy)
    mpTurnAckedSeatId = null;
    mpTurnGateActive = false;
    document.body.classList.remove("mp-turn-gate");
    const el = document.getElementById("mp-turn-modal");
    if (el && !el.hidden) {
      clearTimeout(el._autoClose);
      el._autoClose = null;
      el.hidden = true;
      el.setAttribute("hidden", "");
      el.style.display = "none";
    }
    try {
      pathwayWorkshop?.paint();
    } catch {
      /* ignore */
    }
    return;
  }
  const name =
    b.activeSeat?.()?.displayName ||
    roomBridge.client?.()?.snapshot?.you?.displayName ||
    "Player";
  showTurnStartNotice({
    name,
    isYou: true,
    mode: roomBridge.isRoom() ? "room" : "hotseat",
  });
  if (roomBridge.isRoom()) {
    // Your invent: Deploy bay if Challenge already locked invent; else Invent workshop
    openRoomTurnStartScreenForOwnInvent();
  }
}

function flashToast(msg, opts = {}) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.remove("is-resource-ap", "is-resource-budget", "is-resource-will");
  if (opts.resource) el.classList.add(`is-resource-${opts.resource}`);
  el.classList.add("is-visible");
  // Pulse the matching HUD counters (workshop + challenge)
  pulseHudResource(opts.resource);
  clearTimeout(el._t);
  const ms = opts.durationMs ?? 3200;
  el._t = setTimeout(() => {
    el.classList.remove("is-visible");
  }, ms);
}

function pulseHudResource(resource) {
  if (!resource) return;
  const ids =
    resource === "ap"
      ? ["#hud-ap", "#ch-hud-ap"]
      : resource === "budget"
        ? ["#hud-budget", "#ch-hud-budget"]
        : resource === "will"
          ? ["#hud-will", "#ch-hud-will"]
          : [];
  ids.forEach((sel) => {
    const node = $(sel);
    if (!node || node.hidden) return;
    node.classList.remove("hud-pulse");
    // reflow so animation restarts
    void node.offsetWidth;
    node.classList.add("hud-pulse");
    clearTimeout(node._pulseT);
    node._pulseT = setTimeout(() => node.classList.remove("hud-pulse"), 1400);
  });
}

async function surpriseMission() {
  const g = GLOBALS[Math.floor(Math.random() * GLOBALS.length)];
  state.global = g;
  const list = await ensureScenarios(g, { force: false });
  const m = list[Math.floor(Math.random() * list.length)] || MISSIONS[0];
  startMission(m);
}

/* —— Bind —— */
function tourWorkshopLayout() {
  return workshopLayoutFor($("#screen-workshop") || document.body);
}

function tourSnapshot() {
  const board = state.pathwayBoard || {};
  const brief = lastBriefingPaint() || {};
  const mission = state.mission || {};
  const spotlightId = mission.spotlight?.techId || null;
  const spotlightTech = spotlightId ? techById(spotlightId) : null;
  const suggestedIds = Array.isArray(mission.suggested)
    ? mission.suggested.filter(Boolean)
    : [];
  let workshop = null;
  try {
    workshop = pathwayWorkshop || ensurePathwayWorkshop();
  } catch {
    workshop = pathwayWorkshop;
  }
  const uiState = workshop?.getTourUiState?.() || {};
  const wbState = uiState.workbench || workshop?.getWorkbenchState?.() || {};

  const techTracks = board.techTracks || {};
  const trackIds = Object.keys(techTracks);
  const focusId =
    uiState.focusedTechId ||
    focusedTechId ||
    workshop?.getFocusedTechId?.() ||
    trackIds[0] ||
    null;
  const focusTech = focusId ? techById(focusId) : null;

  const useCases = board.useCases || {};
  const pathways = Object.values(board.pathways || {}).filter(Boolean);
  pathways.sort(
    (a, b) => (Number(a.createdOrder) || 0) - (Number(b.createdOrder) || 0)
  );
  const wires = Object.values(board.wires || {}).filter(Boolean);
  const crises = Object.values(board.crises || {}).filter(Boolean);
  const challengers = Object.values(board.challengers || {}).filter(Boolean);

  const questYear = Number(state.year) || Number(board.questYear) || 2026;
  const primaryPathway =
    (uiState.focusedPathwayId && board.pathways?.[uiState.focusedPathwayId]) ||
    pathways[pathways.length - 1] ||
    null;

  const wiredCrisisIds = new Set(
    wires.filter((w) => board.pathways?.[w.pathwayId]).map((w) => w.crisisId)
  );
  const unpluggedCrises = crises.filter((c) => !wiredCrisisIds.has(c.id));
  const firstUnplugged = unpluggedCrises[0] || null;

  const liveWireIds = new Set(
    wires
      .filter((w) => board.pathways?.[w.pathwayId] && board.crises?.[w.crisisId])
      .map((w) => w.id)
  );
  const redChallenger =
    challengers.find((ch) => liveWireIds.has(ch.wireId) && ch.lamp === "red") ||
    challengers.find((ch) => ch.lamp === "red") ||
    null;
  const redChallengerWire = redChallenger
    ? wires.find((w) => w.id === redChallenger.wireId)
    : null;
  const challengerAnswerPending = challengers.some((ch) =>
    Boolean(ch.answerPending)
  );

  let timingPending = false;
  let timingLevel = "green";
  let redPathwayId = null;
  let hasEarlyForecastWire = false;
  const rank = { red: 0, yellow: 1, green: 2 };
  const timingByPathwayId = new Map();
  for (const pw of pathways) {
    const t = effectiveTiming(pw, useCases, questYear);
    timingByPathwayId.set(pw.id, t);
    if (t.pending) timingPending = true;
    const lvl = t.early ? "red" : t.timingLevel || "yellow";
    if (t.early && wires.some((w) => w.pathwayId === pw.id)) {
      hasEarlyForecastWire = true;
    }
    if ((rank[lvl] ?? 1) < (rank[timingLevel] ?? 1)) {
      timingLevel = lvl;
    }
    if (lvl === "red" && !redPathwayId) redPathwayId = pw.id;
  }

  let impactPending = false;
  for (const w of wires) {
    const pw = board.pathways?.[w.pathwayId];
    const cr = board.crises?.[w.crisisId];
    if (!pw || !cr) continue;
    if (timingByPathwayId.get(pw.id)?.early) continue;
    const fp = pathwayContentFingerprint(pw, board);
    const impact = board.pathwayImpacts?.[fp];
    if (isImpactRolePending(impact, cr.role || "local")) {
      impactPending = true;
      break;
    }
  }
  const scoringPending = Boolean(uiState.scoringPending || impactPending);

  const wiredRedCrises = crises.filter(
    (c) => wiredCrisisIds.has(c.id) && c.lamp === "red"
  );
  const firstRedCrisis = wiredRedCrises[0] || null;

  const onBoardAngles = new Set(
    challengers.map((ch) => ch.angle).filter(Boolean)
  );
  const roster = Array.isArray(board.concernRoster)
    ? board.concernRoster.filter(Boolean)
    : [];
  const remainingConcernsCount = roster.length
    ? roster.filter((a) => !onBoardAngles.has(a)).length
    : remainingConcernAngles(board).length;
  const concernsOnBoardCount =
    challengers.length || concernAnglesOnBoard(board).length;

  const ontPopup = $("#ontology-roadblock");
  const draw = $("#workshop-challenger-draw");
  const waitBd = $("#wait-confirm-backdrop");
  const mpEndBtn = $("#btn-mp-workshop-end-turn");
  const mp = mpBridge();
  const beatCount = Array.isArray(brief.beats) ? brief.beats.length : 0;
  const holds = isPathwayBoard(board)
    ? pathwayBoardHolds(board, questYear, { decisionsApiOnly: GAME.decisionsApiOnly })
    : boardHolds(board, { decisionsApiOnly: GAME.decisionsApiOnly });

  return {
    screen: state.screen,
    place: mission.place || "",
    spotlightTechId: spotlightId,
    spotlightName: spotlightTech?.name || "",
    spotlightEncourage: String(mission.spotlight?.encourageCopy || "").trim(),
    hasRecommended: suggestedIds.length > 0,
    suggestedIds,
    isLearning: Boolean(mission.isLearningModule),
    tutorOn: isLearningTutorSessionActive(),
    sideTab: state.sideTab || "vision",
    briefing: {
      active: Boolean(brief.active),
      mode: brief.mode || "",
      index: Number(brief.index) || 0,
      beatCount,
    },
    mp: {
      spectator: isMpInventSpectator(),
      viewingOther: Boolean(mp?.viewingOther?.()),
      hotseat: Boolean(hotseatBridge.isHotseat?.()),
      needPassDevice: Boolean(mpEndBtn && !mpEndBtn.hidden),
    },
    ui: {
      waitConfirmOpen: Boolean(waitBd?.classList.contains("open")),
      pickerOpen: Boolean(uiState.pickerOpen),
      techModalView: uiState.techModalView || null,
      openChallengerId: uiState.openChallengerId || null,
      argumentModalOpen: Boolean(uiState.argumentModalOpen),
      argumentBusy: Boolean(uiState.argumentBusy),
      createBusy: Boolean(uiState.createBusy ?? workshop?.isCreateBusy?.()),
      summonBusy: Boolean(uiState.summonBusy ?? workshop?.isSummonBusy?.()),
      challengerDrawOpen: Boolean(draw && !draw.hidden),
      scoringPending,
      timingPending,
      tilePopupOpen: Boolean(
        ontPopup || uiState.openChallengerId
      ),
    },
    wb: {
      open: Boolean(wbState.open),
      flow: wbState.flow || "quick",
      step: wbState.step || "picker",
      diamond: wbState.diamond || "solution",
      busy: Boolean(wbState.busy),
      hasHmwBrief: Boolean(String(wbState.hmwBrief || "").trim()),
      hmwLocked: Boolean(wbState.hmwLocked),
      ideaCount: Number(wbState.ideaCount) || 0,
    },
    tracks: trackIds.length,
    focusedTechId: focusId,
    focusedTechName: focusTech?.name || "",
    useCaseCount: Object.keys(useCases).length,
    sparksCount: Number(uiState.sparksCount) || 0,
    writeOpen: Boolean(uiState.writeOpen),
    draftHowLength: Number(uiState.draftHowLength) || 0,
    pathwayCount: pathways.length,
    primaryPathwayId: primaryPathway?.id || null,
    unpluggedCrisisId: firstUnplugged?.id || null,
    unpluggedCrisisName: String(firstUnplugged?.name || "").trim(),
    unpluggedCount: unpluggedCrises.length,
    redChallengerId: redChallenger?.id || null,
    redChallengerCrisisId: redChallengerWire?.crisisId || null,
    challengerAnswerPending,
    timingLevel,
    redPathwayId,
    hasEarlyForecastWire,
    redCrisisId: firstRedCrisis?.id || null,
    redCrisisName: String(firstRedCrisis?.name || "").trim(),
    redCrisisCount: wiredRedCrises.length,
    concernsOnBoard: concernsOnBoardCount,
    remainingConcerns: remainingConcernsCount,
    concernsSummoned: Boolean(board.concernsSummoned),
    decisionsApiOnly: Boolean(GAME.decisionsApiOnly),
    boardHolds: Boolean(holds),
    pathway: {
      timingLevel,
      timingPending,
    },
    ap: getSpendableAp(),
    apEnabled: apEnabled(),
    isMultiplayer: Boolean(mpBridge() || state.mp),
    budget: Number(state.budget) || 0,
    budgetWillEnabled: budgetWillEnabled(),
  };
}

function tutorialSnapshot() {
  const base = tourSnapshot();
  const board = state.pathwayBoard || {};
  const concern = Object.values(board.challengers || {})[0] || null;
  const challengeBtn = $("#btn-to-challenge");
  let workshop = null;
  try {
    workshop = pathwayWorkshop || ensurePathwayWorkshop();
  } catch {
    workshop = pathwayWorkshop;
  }
  return {
    ...base,
    globalId: state.global?.id || state.mission?.globalId || "",
    missionTitle: state.mission?.title || "",
    paddyId: tutorialPaddyMission()?.id || "",
    concern: {
      id: concern?.id || null,
      answered: Boolean(String(concern?.playerAnswer || "").trim()),
      pending: Boolean(concern?.answerPending),
      answer: String(concern?.playerAnswer || ""),
      lamp: concern?.lamp || null,
    },
    turn: Number(state.turn) || 0,
    year: Number(state.year) || 0,
    summonBusy: Boolean(workshop?.isSummonBusy?.()),
    timingPending: Boolean(base.pathway?.timingPending),
    challengeDisabled: Boolean(challengeBtn?.disabled),
    concernsOnBoard: base.concernsOnBoard,
    challengerDrawOpen: Boolean(base.ui?.challengerDrawOpen),
    visionUrl: String(
      document.querySelector("#vision-root .vision-image")?.getAttribute("src") || ""
    ),
    useCaseCount: Object.keys(board.useCases || {}).length,
    pathwayCount: Object.keys(board.pathways || {}).length,
    batteryUseCount: Object.values(board.useCases || {}).filter((uc) => uc?.techId === "battery").length,
    hasBattery: Object.values(board.pathways || {}).some((pw) =>
      (pw?.ingredients || []).some((ing) => ing?.techId === "battery")
    ),
    fused: Object.values(board.pathways || {}).some((pw) => (pw?.ingredients || []).length >= 2),
    wired: Object.keys(board.wires || {}).length > 0,
    roadblockClear: Object.values(board.challengers || {}).some(
      (ch) => ch && (ch.lamp === "yellow" || ch.lamp === "green")
    ),
  };
}

/** One forced redraw per vision step. Repeating force:true restarts the request. */
let tutorialVisionKick = "";

async function ensureTutorialTargetsVisible(step) {
  if (step?.openSideTab) {
    try {
      revealVisionPanel(workshopLayoutFor(null));
      setSideTab(step.openSideTab);
    } catch {
      /* ignore */
    }
  }
  if (step?.expandVision) {
    const stack = document.querySelector("#screen-workshop.active .vision-co-stack");
    if (stack) applySplitRatio(stack, 0.28);
  }
  if (step?.watchVision && tutorialVisionKick !== step.id) {
    tutorialVisionKick = step.id;
    try {
      updateVision({
        force: true,
        immediate: true,
        onSettled: () => tutorialCtl?.noteVisionSettled?.(),
      });
    } catch {
      /* vision not ready */
    }
  }
  try {
    const workshop = ensurePathwayWorkshop();
    if (step?.id === "plug-water") {
      const firstPwId = Object.keys(state.pathwayBoard?.pathways || {})[0];
      if (firstPwId) workshop.expandCard?.("pathway", firstPwId);
    } else if (step?.id === "clear-roadblock") {
      const firstCrisisId = Object.keys(state.pathwayBoard?.crises || {})[0];
      if (firstCrisisId) workshop.expandCard?.("crisis", firstCrisisId);
    }
  } catch {
    /* workshop not ready */
  }
  const spots = step?.spotlight?.length ? step.spotlight : step?.targets || [];
  for (const t of spots) {
    const el = queryTutorialTarget(t);
    try {
      el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    } catch {
      /* ignore */
    }
  }
}

function startTutorial() {
  tutorialVisionKick = "";
  try {
    clearMissionPickSession();
  } catch {
    /* ignore */
  }
  try {
    leaveHotseat();
  } catch {
    /* ignore */
  }
  try {
    leaveRoomPlay({ silent: true });
  } catch {
    /* ignore */
  }
  state.mp = null;
  state.mpOutcome = null;
  state.tutorialGraduated = false;
  keepTutorialOnTitle = true;
  state.tutorialRun = true;
  const mission = tutorialPaddyMission();
  try {
    setBriefingDismissed(mission?.id, true);
  } catch {
    /* briefing store unavailable */
  }
  syncWorkshopStage();
  try {
    startMission(mission);
    try {
      ensurePathwayWorkshop().setBoardFlow?.("tech-first");
    } catch {
      /* workshop flow default */
    }
    if (state.ap < 5) {
      state.ap = 5;
      state.apMax = Math.max(state.apMax || 5, 5);
      renderHud();
    }
  } catch {
    /* mission not ready */
  }
  keepTutorialOnTitle = false;
  tutorialCtl?.start?.();
}

function quitTutorial() {
  if (!state.tutorialRun && !tutorialCtl?.isOpen?.()) return;
  const ok = confirm("Quit the tutorial? You can replay it from Home.");
  if (!ok) return;
  state.tutorialRun = false;
  state.tutorialGraduated = false;
  syncWorkshopStage();
  try {
    tutorialCtl?.close?.();
  } catch {
    /* ignore */
  }
  if (state.screen !== "title") {
    state.pathwayBoard = createEmptyBoard();
    try {
      resetQuestBriefing({ clearDismissed: true });
    } catch {
      /* ignore */
    }
    showScreen("title");
  } else {
    renderTitleMeta();
  }
}

function finishTutorial() {
  try {
    markTutorialDone();
  } catch {
    /* private mode */
  }
  state.tutorialRun = false;
  syncWorkshopStage();
  try {
    tutorialCtl?.close?.();
  } catch {
    /* ignore */
  }
  renderTitleMeta();
}

async function ensureTourTargetVisible(step) {
  if (step?.openSideTab || step?.id === "D1") {
    try {
      revealVisionPanel(workshopLayoutFor(null));
      setSideTab(step.openSideTab || "coinventor");
    } catch {
      /* ignore */
    }
    await new Promise((r) => {
      requestAnimationFrame(() => requestAnimationFrame(r));
    });
  }
  if (step?.expandCard?.kind && step?.expandCard?.id) {
    try {
      const workshop = pathwayWorkshop || ensurePathwayWorkshop();
      const { kind, id } = step.expandCard;
      const expanded = workshop?.expandCard?.(kind, id);
      if (!expanded && workshop?.isCardCollapsed?.(kind, id)) {
        workshop.toggleCardCollapse?.(`${kind}:${id}`);
      }
    } catch {
      /* ignore */
    }
    await new Promise((r) => {
      requestAnimationFrame(r);
    });
  }
  if (step?.target?.kind === "tech") {
    const layout = tourWorkshopLayout();
    if (layout) {
      if (isTechDrawerMode()) {
        setTechDrawerOpen(layout, true, { focus: false });
      } else if (isTechRailCollapsed(layout)) {
        setTechRailPeek(layout, true);
      }
      await new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      });
    }
  }
  const el = queryTourTarget(step);
  try {
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  } catch {
    /* ignore */
  }
}

const guidedTour = createGuidedTour({
  onOpenRules: () => $("#help-backdrop")?.classList.add("open"),
  restoreFocusEl: () => $("#btn-help"),
  ensureTargetVisible: ensureTourTargetVisible,
  snapshot: () => tourSnapshot(),
});

const tutorialCtl = createTutorial({
  snapshot: () => tutorialSnapshot(),
  ensureTargetVisible: ensureTutorialTargetsVisible,
  onQuit: () => quitTutorial(),
  onFinish: () => finishTutorial(),
});

function refreshGuidedTour() {
  if (!guidedTour.isOpen()) return;
  void guidedTour.refresh(tourSnapshot());
}

function helpModalOpen() {
  return Boolean($("#help-backdrop")?.classList.contains("open"));
}

/**
 * Follow an active tutorial or guided tour spotlight.
 */
function refreshCoachMarks() {
  if (state.tutorialRun && tutorialCtl?.isOpen?.()) {
    tutorialCtl.refresh();
    return;
  }
  if (guidedTour.isOpen()) {
    void guidedTour.refresh(tourSnapshot());
    return;
  }
  if (helpModalOpen()) return;
}

function openRulesHelp() {
  claimOverlay("modal");
  $("#help-backdrop")?.classList.add("open");
}

function openGuidedTour(ev) {
  if (state.tutorialRun && tutorialCtl?.isOpen?.()) {
    tutorialCtl.nudge();
    return;
  }
  if (guidedTour.isOpen()) {
    guidedTour.close();
    return;
  }
  const opener =
    ev?.currentTarget instanceof HTMLElement ? ev.currentTarget : $("#btn-help");
  void guidedTour.open(tourSnapshot(), { opener });
}

/**
 * Copy inspect text during the click. The async clipboard API rejects when
 * the document is not focused; execCommand still runs in that same click.
 * @param {string} text
 */
function copyInspectText(text) {
  const value = String(text ?? "");
  const area = document.createElement("textarea");
  area.value = value;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  const previous = document.activeElement;
  area.focus();
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    area.remove();
    if (previous instanceof HTMLElement) previous.focus();
  }
  if (ok) return Promise.resolve("execCommand");
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function" &&
    window.isSecureContext
  ) {
    return navigator.clipboard.writeText(value).then(() => "clipboard");
  }
  return Promise.reject(new Error("copy failed"));
}

function bind() {
  holdHostedTitleLaunch();
  // Title actions first — never let multiplayer/friends setup block the home screen.
  $("#btn-start")?.addEventListener("click", () => {
    clearMissionPickSession();
    leaveHotseat();
    openQuestHub();
  });
  $("#btn-choose-theme")?.addEventListener("click", () => {
    clearMissionPickSession();
    leaveHotseat();
    openQuestHub();
  });
  $("#btn-tutorial")?.addEventListener("click", () => {
    startTutorial();
  });
  $("#btn-cloud-continue")?.addEventListener("click", () => continueCloudRun());
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", () => flushCloudRunState({ keepalive: true }));
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushCloudRunState({ keepalive: true });
    });
  }
  $("#btn-cloud-forge")?.addEventListener("click", () => openForge());
  $("#btn-cloud-forge-back")?.addEventListener("click", () => showScreen("title"));
  $("#btn-cloud-forge-edit")?.addEventListener("click", () => void openCloudProfile());
  $("#btn-cloud-forge-board")?.addEventListener("click", () => openPlayersBoard());
  $("#btn-cloud-forge-log")?.addEventListener("click", () => openQuestLog());
  $("#btn-cloud-forge-empty")?.addEventListener("click", () => {
    forgeEmpty = !forgeEmpty;
    void loadForge();
  });
  window.addEventListener("ff-open-cloud-profile", () => {
    openForge();
  });
  $("#btn-cloud-profile-close")?.addEventListener("click", () => closeCloudProfile());
  $("#cloud-profile-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "cloud-profile-backdrop") closeCloudProfile();
  });
  $("#cloud-profile-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void saveCloudProfile();
  });
  $("#btn-cloud-portfolio-preview")?.addEventListener("click", () => applyFullToolkitPreview());
  $("#btn-cloud-portfolio-clear")?.addEventListener("click", () => {
    void clearFullToolkitPreview();
  });
  $("#outcome-publish")?.addEventListener("change", () => {
    const on = Boolean($("#outcome-publish")?.checked);
    const id = state.cloudRunId;
    if (!on || !id || !isClerkSignedIn()) return;
    void apiFetch("/api/me/runs/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId: id, share: true }),
    }).catch(() => {});
  });
  $("#btn-daily-board-back")?.addEventListener("click", () => {
    if (state.boardKind === "players") showScreen(boardReturn || "title");
    else showScreen("quest-hub");
  });
  $("#btn-quest-log-back")?.addEventListener("click", () => showScreen(questLogReturn || "title"));
  $("#quest-log-filters")?.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("[data-log-filter], [data-log-kind]");
    if (!btn) return;
    const f = btn.getAttribute("data-log-filter");
    const k = btn.getAttribute("data-log-kind");
    if (f === "all") state.questLogFilter = { outcome: null, kind: null };
    else if (f) state.questLogFilter = { outcome: f, kind: null };
    else if (k) state.questLogFilter = { outcome: null, kind: k };
    if (forgePreview) renderQuestLog();
    else void loadQuestLog();
  });
  $("#btn-surprise")?.addEventListener("click", () => {
    clearMissionPickSession();
    leaveHotseat();
    surpriseMission().catch(() => flashToast("Could not start a surprise Quest"));
  });
  try {
    initFriendsUi({
      sharedBriefing,
      sharedSummary,
      summaryScope: mission => missionScope(mission, "fill-quest-summary"),
      showScreen,
      flashToast,
      $,
      $$,
      escapeHtml,
      beginMissionPick,
      clearMissionPickSession,
      enterHotseatPlay,
      leaveHotseat,
      enterRoomPlay,
      leaveRoomPlay,
      openWaitConfirm,
    });
  } catch (e) {
    console.error("[bind] initFriendsUi failed", e);
  }

  $("#btn-mp-workshop-end-turn")?.addEventListener("click", () => endTurn());
  $("#quest-file-input")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      handleQuestTileFileText(text);
    } catch {
      flashToast("Could not read file.");
    }
  });
  $("#btn-refresh-quests")?.addEventListener("click", async () => {
    const btn = $("#btn-refresh-quests");
    if (btn?.disabled) return;
    if (btn) btn.disabled = true;
    try {
      await refreshHostedQuests({ force: true });
      await refreshHostedTrends({ force: true, silent: true });
      if (state.screen === "quest-hub") renderQuestHub();
      if (state.screen === "quest-catalog") renderQuestCatalog();
    } finally {
      if (btn) btn.disabled = false;
    }
  });
  // Drag-drop Quest JSON onto catalog (or hub)
  for (const screenId of ["screen-quest-catalog", "screen-quest-hub"]) {
    const dropScreen = $(`#${screenId}`);
    if (!dropScreen) continue;
    dropScreen.addEventListener("dragover", (ev) => {
      if ([...ev.dataTransfer.types].includes("Files")) {
        ev.preventDefault();
      }
    });
    dropScreen.addEventListener("drop", async (ev) => {
      const file = ev.dataTransfer?.files?.[0];
      if (!file || !/\.json$/i.test(file.name)) return;
      ev.preventDefault();
      try {
        handleQuestTileFileText(await file.text());
      } catch {
        flashToast("Could not read dropped file.");
      }
    });
  }
  $("#quest-id-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void loadQuestIdPreview();
  });
  $("#btn-quest-hub-back")?.addEventListener("click", () => {
    if (missionPickSession) {
      const session = missionPickSession;
      missionPickSession = null;
      session.onCancel?.();
      return;
    }
    showScreen("title");
  });
  $("#quest-catalog-filters")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-quest-filter]");
    if (!button || button.getAttribute("aria-pressed") === "true") return;
    state.questCatalogKind = button.dataset.questFilter;
    renderQuestCatalog();
  });
  $("#btn-quest-catalog-back")?.addEventListener("click", () => {
    if (state.questCatalogModuleKey != null) {
      openQuestCatalog(state.questCatalogKind || "library");
      return;
    }
    showScreen("quest-hub");
  });
  $("#btn-global-back").addEventListener("click", () => {
    showScreen("quest-hub");
  });
  $("#btn-mission-back").addEventListener("click", () => showScreen("global"));
  $("#btn-regen-scenarios")?.addEventListener("click", () => {
    if (!state.global || state.scenariosLoading) return;
    renderMissions({ force: true });
  });
  $("#btn-abandon").addEventListener("click", () => {
    if (roomBridge.isRoom()) {
      if (confirm("Leave the room? You disconnect from this friends game.")) {
        try {
          roomBridge.client?.()?.leaveLocal?.();
        } catch {
          /* ignore */
        }
        leaveRoomPlay();
        showScreen("friends");
      }
      return;
    }
    if (hotseatBridge.isHotseat()) {
      if (confirm("Leave hotseat? The shared game ends for this device.")) {
        leaveHotseat();
        showScreen("friends");
      }
      return;
    }
    if (state.tutorialRun) {
      quitTutorial();
      return;
    }
    if (confirm("Leave this Quest? You can pick another Quest.")) {
      state.pathwayBoard = createEmptyBoard();
      resetQuestBriefing({ clearDismissed: true });
      openQuestHub();
    }
  });

  $("#invention-name").addEventListener("input", (e) => {
    if (isViewedInventStoryLocked()) {
      e.target.value = state.inventionName;
      applyStoryFieldLocks();
      return;
    }
    state.inventionName = e.target.value;
    updateChallengeButton();
  });
  $$(".story-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isMpContributionLocked() || writeCommitInFlight) {
        flashToast(mpContributionLockReason);
        return;
      }
      if (hotseatBridge.isHotseat() && !hotseatBridge.canContributeStory()) {
        flashToast("Cannot edit this invent right now.");
        return;
      }
      state.storyFace = btn.dataset.face === "life" ? "life" : "how";
      renderStoryFaceUI();
      renderMpChrome();
      updateChallengeButton();
    });
  });

  /**
   * While typing: only soft-save after idle (buffer_write / session sync).
   * AI contribution checks + write_commit AP metering run on blur (or explicit flush).
   */
  const scheduleSoftInventSave = () => {
    if (writeCommitInFlight || isMpContributionLocked()) return;
    clearTimeout(writeCommitTimer);
    writeCommitTimer = setTimeout(() => {
      writeCommitTimer = null;
      softPersistInventDrafts();
    }, INVENT_SOFT_SAVE_MS);
  };
  const inventInputBlocked = () =>
    isViewedInventStoryLocked() || isMpContributionLocked() || writeCommitInFlight;

  $("#invention-how")?.addEventListener("input", (e) => {
    if (inventInputBlocked()) {
      e.target.value = state.inventionHow;
      applyStoryFieldLocks();
      if (isMpContributionLocked()) {
        flashToast(mpContributionLockReason);
      } else {
        flashToast("Invention locked — Challenge started or you can't edit this invent.");
      }
      return;
    }
    state.inventionHow = e.target.value;
    markStoryEdited(true);
    scheduleSoftInventSave();
    scheduleCloudRunState();
    state.coInventor?.syncChipGates?.();
  });
  $("#invention-impact")?.addEventListener("input", (e) => {
    if (inventInputBlocked()) {
      e.target.value = state.inventionImpact;
      applyStoryFieldLocks();
      if (isMpContributionLocked()) {
        flashToast(mpContributionLockReason);
      } else {
        flashToast("Invention locked — Challenge started or you can't edit this invent.");
      }
      return;
    }
    state.inventionImpact = e.target.value;
    markStoryEdited(false);
    scheduleSoftInventSave();
    scheduleCloudRunState();
  });
  $("#invention-name")?.addEventListener("input", (e) => {
    if (inventInputBlocked()) {
      e.target.value = state.inventionName;
      applyStoryFieldLocks();
      return;
    }
    state.inventionName = e.target.value;
    markStoryEdited(false, false);
    scheduleSoftInventSave();
    scheduleCloudRunState();
  });
  ["#invention-how", "#invention-impact", "#invention-name"].forEach((sel) => {
    $(sel)?.addEventListener("blur", async () => {
      if (suppressInventBlurCommit) return;
      if (isViewedInventStoryLocked() && !isMpContributionLocked()) {
        applyStoryFieldLocks();
        return;
      }
      // Finished with this field → cancel soft-save timer and run real commit/AI
      if (writeCommitTimer) {
        clearTimeout(writeCommitTimer);
        writeCommitTimer = null;
      }
      const key = storyEditKey();
      const generation = storyEditRecord(key).generation;
      await commitWriteIfNeeded();
      if (key !== storyEditKey() || generation !== storyEditRecord(key).generation) return;
      flushStoryEdits(key);
    });
  });

  $("#btn-fill-other")?.addEventListener("click", () => {
    if (inventInputBlocked()) {
      flashToast(
        isMpContributionLocked()
          ? mpContributionLockReason
          : "Invention locked — Challenge started or you can't edit this invent."
      );
      return;
    }
    const face = state.storyFace === "life" ? "life" : "how";
    if (!hasPlayerFace()) {
      flashToast(
        face === "how"
          ? "Write how it works first (a short paragraph), then Fill other side."
          : "Write everyday life first (a short paragraph), then Fill other side."
      );
      return;
    }
    if (!selectedTechs().length) {
      flashToast("Add at least one technology first.");
      return;
    }
    callCoInventMode("complete-picture", "[Fill other story face]");
  });

  $("#btn-wait").addEventListener("click", () => requestWaitTurn());
  $("#wait-confirm-cancel")?.addEventListener("click", () => closeWaitConfirm());
  $("#wait-confirm-ok")?.addEventListener("click", () => {
    const fn = _waitConfirmOnOk;
    closeWaitConfirm();
    if (typeof fn === "function") fn();
  });
  $("#wait-confirm-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "wait-confirm-backdrop") closeWaitConfirm();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const lobbyBd = $("#lobby-backdrop");
    if (lobbyBd && lobbyBd.classList.contains("open")) {
      closeLobbyDialog();
      return;
    }
    const bd = $("#wait-confirm-backdrop");
    if (bd && bd.classList.contains("open")) {
      closeWaitConfirm();
      return;
    }
    if (isConsiderationsModalOpen()) {
      closeConsiderationsModal();
      return;
    }
    const futuristCard = $("#futurist-card");
    if (futuristCard && !futuristCard.hidden) {
      dismissFuturistCard();
    }
  });
  $("#btn-futurist-dismiss")?.addEventListener("click", () => dismissFuturistCard());
  const considerationsDialog = $("#futurist-considerations");
  considerationsDialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeConsiderationsModal();
  });
  considerationsDialog?.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [...considerationsDialog.querySelectorAll("button:enabled, summary, a[href], [tabindex='0']")]
      .filter((el) => el.getClientRects().length);
    const index = controls.indexOf(document.activeElement);
    if (index === -1 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
      event.preventDefault();
      controls.at(event.shiftKey ? -1 : 0)?.focus();
    }
  });
  $("#btn-futurist-modal-close")?.addEventListener("click", () => closeConsiderationsModal());
  $("#futurist-considerations")?.addEventListener("click", (e) => {
    if (e.target?.id === "futurist-considerations") closeConsiderationsModal();
  });
  $("#btn-ask-futurist")?.addEventListener("click", () => {
    void summonFuturistConsideration({ trigger: "manual" });
  });
  $("#btn-end-turn")?.addEventListener("click", () => endTurn());
  $("#btn-lobby")?.addEventListener("click", () => lobbyAction());
  $("#lobby-cancel")?.addEventListener("click", () => closeLobbyDialog());
  $("#lobby-read-back")?.addEventListener("click", () => closeLobbyDialog());
  $("#lobby-read-remove")?.addEventListener("click", () => {
    if (!lobbyReadRuleId) return;
    commitLobby({ remove: lobbyReadRuleId });
  });
  $("#lobby-write")?.addEventListener("click", () => {
    const kind = $("#lobby-kind")?.value || "policy";
    const label = String($("#lobby-label")?.value || "").trim();
    const body = String($("#lobby-body")?.value || "").trim();
    if (!label) {
      flashToast("Name the rule first.");
      $("#lobby-label")?.focus();
      return;
    }
    commitLobby({ write: { kind, label, body } });
  });
  $("#lobby-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "lobby-backdrop") closeLobbyDialog();
  });
  $("#policy-weather")?.addEventListener("click", (e) => {
    if (!budgetWillEnabled()) return;
    const drop = e.target.closest?.(".policy-weather-x");
    if (drop) {
      e.preventDefault();
      e.stopPropagation();
      const id = drop.getAttribute("data-rule-id");
      if (id) commitLobby({ remove: id });
      return;
    }
    const pill = e.target.closest?.(".policy-weather-pill");
    const id = pill?.getAttribute("data-rule-id");
    if (id) {
      e.preventDefault();
      openLobbyRule(id);
    }
  });
  $("#btn-to-challenge")?.addEventListener("click", async () => {
    if (isInventActionBusy()) {
      flashToast(inventActionBusyReason());
      return;
    }
    if (isMpInventSpectator()) {
      flashToast("Not your turn.");
      return;
    }
    if (mpBridge()?.viewingOther?.()) {
      flashToast(
        "Only this invent's owner can summon challengers — use the seat tabs to open yours."
      );
      return;
    }
    // Pathway holds → outcome (required challengers summoned, or skipped under FF_DECISIONS_API_ONLY)
    if (GAME.decisionsApiOnly || state.pathwayBoard?.concernsSummoned) {
      if (!pathwayHoldsReady()) {
        flashToast(
          pathwayTimingBlockReason() || "Ease remaining red lights first."
        );
        return;
      }
      if (collapsed()) {
        flashToast("The place already collapsed.");
        return;
      }
      finishOutcome(wonMission() || pathwayHoldsReady() ? "win" : "partial", {
        boardPathway: true,
      });
      return;
    }

    const isFirstDraw = concernAnglesOnBoard(state.pathwayBoard).length === 0;
    const remaining = remainingConcernAngles(state.pathwayBoard);

    if (isFirstDraw && !inventReadyForChallenge()) {
      flashToast(challengeBlockReason() || "Mint an invention tile first.");
      return;
    }
    if (!isFirstDraw && !remaining.length) {
      flashToast("All challengers are already on the board.");
      return;
    }
    const timingBlock = pathwayTimingBlockReason();
    if (timingBlock) {
      flashToast(timingBlock);
      return;
    }

    const onBoardBefore = concernAnglesOnBoard(state.pathwayBoard).length;
    try {
      await ensurePathwayWorkshop().summonNextChallenger();
      if (concernAnglesOnBoard(state.pathwayBoard).length > onBoardBefore) {
        state.challengePassed = true;
        state.turnPhase = "act";
      }
      renderWorkshop();
      updateChallengeButton();
    } catch (e) {
      console.error(e);
      flashToast(e.message || "Could not summon challenger");
    }
  });
  $("#btn-challenge-back")?.addEventListener("click", () => {
    // Deploy bay already open: cosmetic leave to invent (owner uses Back to Invent to reopen)
    if (state.deployUnlocked && state.challengePassed) {
      state.turnPhase = "between_stages";
      showScreen("workshop");
      renderWorkshop();
      applyEndTurnChrome();
      return;
    }
    // Spectators / not your turn: leave Challenge view only
    if (state.challengeSpectator || isChallengeWatchOnly() || isMpInventSpectator()) {
      leaveChallengeSpectatorIfNeeded();
      if (state.screen !== "workshop") {
        showScreen("workshop");
        renderWorkshop();
      }
      return;
    }
    // Owner mid-Challenge: same as Abandon the challenge (unlock invent for helpers)
    abandonChallengeToInvent();
  });
  $("#btn-challenge-abandon")?.addEventListener("click", () => abandonChallengeToInvent());
  $("#btn-challenge-submit")?.addEventListener("click", () => submitChallengeAnswer());
  // Live defense draft → room spectators (debounced)
  $("#challenge-answer")?.addEventListener("input", (e) => {
    if (!canFightChallengeCombat() || challengeCombatBusy) {
      // Revert if locked (shouldn't fire while readOnly, but be safe)
      e.target.value = state.challengeAnswer || "";
      e.target.readOnly = true;
      return;
    }
    state.challengeAnswer = e.target.value;
    scheduleChallengeAnswerSync();
  });
  $("#btn-deploy-stage-primary")?.addEventListener("click", () => {
    if (isDeployWatchOnly()) {
      flashToast("Watching only — active seat fields Pilot/Scale.");
      return;
    }
    const next = nextDeployStageAction();
    if (next) attemptDeployStage(next);
    else flashToast("Deploy finished.");
  });
  $("#btn-deploy-abandon")?.addEventListener("click", () => {
    const b = mpBridge();
    if (state.challengeSpectator || (b && !b.isMyTurn?.())) {
      flashToast("Watching only — leave via seat tabs.");
      updateDeployFooterButtons();
      return;
    }
    if (b?.viewingOther?.()) {
      flashToast("Only the invent owner can abandon deployment.");
      updateDeployFooterButtons();
      return;
    }
    // Owner reopens invent (clears Challenge + Pilot)
    reopenInventToWorkshop({ source: "deploy", confirm: true });
  });
  $("#btn-deploy-end-turn")?.addEventListener("click", () => {
    const b = mpBridge();
    if (state.challengeSpectator || (b && !b.isMyTurn?.())) {
      flashToast("Watching only — leave via seat tabs when done.");
      updateDeployFooterButtons();
      return;
    }
    endTurn();
  });
  $("#btn-deploy-to-invent")?.addEventListener("click", () => {
    // Browse invent without reopening Challenge (owner may still be deploy-locked)
    if (state.challengeSpectator || isDeployWatchOnly()) {
      leaveChallengeSpectatorIfNeeded({ force: true, forceWorkshop: true });
      return;
    }
    state.screen = "workshop";
    $$(".screen").forEach((el) =>
      el.classList.toggle("active", el.id === "screen-workshop")
    );
    renderWorkshop();
    renderMpChrome();
    applyEndTurnChrome();
  });
  // Abandon is also wired above with btn-challenge-back for owner mid-Challenge
  $("#btn-workshop-to-deploy")?.addEventListener("click", () => {
    // Legacy control — same recovery as Continue to Deploy
    if (!state.deployUnlocked || !state.challengePassed) return;
    const b = mpBridge();
    enterDeployBayInteractive(
      (b?.getViewId && b.invent?.(b.getViewId())) || null,
      { helper: Boolean(b?.viewingOther?.()), ownerName: "your invent" }
    );
  });
  $("#btn-challenge-coach")?.addEventListener("click", () => {
    if (!canFightChallengeCombat()) {
      flashToast("AI help is only for the invent owner mid-Challenge.");
      return;
    }
    coachChallenge("coach-challenge");
  });
  $("#btn-challenge-draft")?.addEventListener("click", () => {
    if (!canFightChallengeCombat()) {
      flashToast("AI help is only for the invent owner mid-Challenge.");
      return;
    }
    coachChallenge("draft-challenge");
  });
  // Mode toggles (select only)
  $("#btn-scrutiny-argue")?.addEventListener("click", () => setScrutinyMoveMode("defend"));
  $("#btn-scrutiny-patch")?.addEventListener("click", () => setScrutinyMoveMode("fix"));
  $("#btn-scrutiny-pivot")?.addEventListener("click", () => {
    if (state.scrutiny?.pivotUsed || $("#btn-scrutiny-pivot")?.disabled) {
      flashToast("Sidestep already used this run.");
      return;
    }
    setScrutinyMoveMode("sidestep");
  });
  // Confirm actions
  $("#btn-challenge-apply-fix")?.addEventListener("click", () => scrutinyPatch());
  $("#btn-challenge-confirm-sidestep")?.addEventListener("click", () => scrutinyPivot());
  $("#btn-challenge-end-turn")?.addEventListener("click", () => {
    // Spectator / watch-only: never call renderChallengeStep (was dumping viewers to Invent)
    if (isChallengeWatchOnly()) {
      flashToast(
        "Watching only — only the invent owner can finish this Challenge. Use the seat tabs to leave."
      );
      applyChallengeWatchOnlyLock();
      return;
    }
    endTurn();
    // Stay on Challenge if still mid-own-challenge; otherwise HUD/workshop paint handles it
    if (state.screen === "challenge-step" && !state.challengeSpectator) {
      renderChallengeHud();
    }
  });
  $("#challenge-help-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("#challenge-help-input")?.value?.trim();
    if (!q) {
      flashToast("Type a question for the co-inventor.");
      return;
    }
    coachChallenge("coach-challenge", q);
    $("#challenge-help-input").value = "";
  });
  $("#btn-open-coinventor").addEventListener("click", () => {
    setSideTab(isCoInventorTabMode() || visionPaneAway() ? "coinventor" : "vision");
    ensureCoInventor();
    $("#co-inventor-root")?.querySelector?.("textarea, input")?.focus?.();
  });
  $("#btn-learn-tech").addEventListener("click", () => openLearnStack());
  $("#btn-regen-vision").addEventListener("click", () => {
    lastRoomVisionKey = "";
    updateVision({
      immediate: true,
      force: true,
      context: "invent",
    });
  });
  $("#btn-regen-challenge-vision")?.addEventListener("click", () => {
    lastRoomVisionKey = "";
    refreshChallengeVision(null, { immediate: true, force: true });
  });

  document.addEventListener("ff-co-inventor-toggle-collapse", () => {
    if (workshopTutorCallActive()) return;
    const panel = document.querySelector("#screen-workshop .vision-panel");
    if (
      panel?.classList.contains("is-co-tabbed") ||
      panel?.classList.contains("is-vision-away")
    ) {
      return;
    }
    const button = panel?.querySelector("#co-collapse-toggle");
    if (!button) return;
    const collapsed = panel.classList.toggle("is-co-collapsed");
    state.coInventorCollapsed = collapsed;
    button.setAttribute("aria-expanded", String(!collapsed));
    const label = `${collapsed ? "Expand" : "Collapse"} AI co-inventor`;
    button.setAttribute("aria-label", label);
    button.title = label;
    document.dispatchEvent(new Event("ff-side-layout"));
  });
  $$(".side-tab[data-tab]").forEach((btn) =>
    btn.addEventListener("click", () => setSideTab(btn.dataset.tab))
  );
  $("#captain-log-filters")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-captain-log-filter]");
    if (!btn) return;
    captainLogFollowLatest = true;
    setCaptainLogFilter(btn.getAttribute("data-captain-log-filter"));
    renderCaptainLog();
  });
  $("#captain-log-list")?.addEventListener("scroll", () => {
    if (captainLogHoldScroll) return;
    const list = $("#captain-log-list");
    captainLogFollowLatest = captainLogAtEnd(list);
    syncCaptainLogLatestButton();
  });
  $("#captain-log-latest")?.addEventListener("click", () => scrollCaptainLogToEnd());
  $("#outcome-log")?.addEventListener("toggle", () => {
    const host = $("#outcome-log");
    const list = $("#outcome-log-list");
    if (!host?.open || !list) return;
    list.scrollTop = list.scrollHeight;
  });
  subscribeCaptainLog(() => {
    if (state.sideTab === "log") renderCaptainLog();
  });
  $("#aitrace-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ai-trace-id]");
    if (!btn) return;
    selectAiTrace(btn.getAttribute("data-ai-trace-id"));
    renderAiTrace();
  });
  $("#aitrace-filters")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ai-trace-filter]");
    if (!btn) return;
    setAiTraceFilter(btn.getAttribute("data-ai-trace-filter"));
    renderAiTrace();
  });
  $("#aitrace-detail")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-ai-trace-copy]");
    if (!btn) return;
    const which = btn.getAttribute("data-ai-trace-copy");
    const section = btn.getAttribute("data-ai-trace-section");
    try {
      const text = aiTraceCopyText(selectedAiTrace(), which, section);
      await copyInspectText(text);
      flashToast("Copied.");
    } catch {
      flashToast("Could not copy.");
    }
  });
  subscribeAiTrace(() => {
    if (!state.developer) return;
    renderAiTrace();
  });
  $("#btn-regen-deploy-vision")?.addEventListener("click", () => {
    lastRoomVisionKey = "";
    updateVision({ immediate: true, force: true, context: "deploy" });
  });

  $("#btn-outcome-cloud-signin")?.addEventListener("click", () => {
    openCloudSignIn();
  });
  $("#btn-outcome-new").addEventListener("click", () => {
    if (isMultipartyOutcome()) {
      flashToast(
        isRoomMultipartyOutcome()
          ? "In friends play, the chooser starts the next Quest — use that button."
          : "Multiplayer doesn't use Leave Quest here — return via Friends."
      );
      return;
    }
    // Leave Quest → quest hub (game continues)
    openQuestHub();
  });
  $("#btn-outcome-next-lesson")?.addEventListener("click", () => {
    if (isMultipartyOutcome()) return;
    const offer = learningModuleOutcomeOffer();
    if (!offer) {
      openQuestHub();
      return;
    }
    openQuestCatalog(offer.kind, {
      moduleKey: offer.moduleKey,
      suggestId: offer.nextId || null,
    });
  });
  $("#btn-outcome-retry").addEventListener("click", () => {
    if (isMultipartyOutcome()) {
      flashToast(
        isRoomMultipartyOutcome()
          ? "Friends Challenges only end on a full win or collapse — partial Scales keep the Challenge going in play."
          : "Multiplayer doesn't continue from this screen."
      );
      return;
    }
    if (!state.mission) {
      showScreen("global");
      return;
    }
    const kind = state.outcome?.kind;
    if (kind === "collapse") {
      // Restart same mission from scratch
      const mission = state.mission;
      const global = state.global;
      startMission(mission);
      if (global) state.global = global;
      return;
    }
    // Partial (or review invent after win): same place, meters as left
    if (kind === "partial") {
      // New invent cycle against remaining crisis — re-challenge before next Pilot/Scale
      applyLocalReopenInvent();
      flashToast(
        "Back in this Quest — crisis still hot. Invent another step, then Face Challenge to field it."
      );
    }
    showScreen("workshop");
    renderWorkshop();
    applyEndTurnChrome();
    updateChallengeButton();
  });
  $("#btn-outcome-rematch-pick")?.addEventListener("click", () => launchRoomNextChallengePick());

  // Year foresight — reopen bulletin (same dialog as round-end year tick)
  const openYearFromHud = () => openYearForesightFromHud();
  for (const id of ["hud-year", "ch-hud-year", "mp-hud-year", "hs-hud-year"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener("click", openYearFromHud);
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        openYearFromHud();
      }
    });
  }
  $("#btn-outcome-leave-room")?.addEventListener("click", () => {
    if (!isMultipartyOutcome()) return;
    if (isRoomMultipartyOutcome()) {
      if (!confirm("Leave the room? Others can still rematch without you.")) return;
      try {
        roomBridge.client?.()?.leaveLocal?.();
      } catch {
        /* ignore */
      }
      leaveRoomPlay();
      showScreen("friends");
      return;
    }
    // Hotseat / other multiparty: clear local session and return to Friends
    leaveHotseat();
    leaveRoomPlay({ silent: true });
    state.mpOutcome = null;
    if (state.outcome) state.outcome.mpOutcome = null;
    showScreen("friends");
  });
  $("#btn-outcome-share")?.addEventListener("click", async () => {
    const btn = $("#btn-outcome-share");
    if (btn?.disabled) return;
    if (state.outcome?.superheroMode) {
      try {
        if (btn) btn.disabled = true;
        await exportSuperheroComic("download");
      } catch (e) {
        console.warn("[comic-share]", e);
        flashToast("Could not build comic image.");
      } finally {
        if (btn) btn.disabled = false;
      }
      return;
    }
    const payload = state.sharePayload;
    if (!payload) {
      flashToast("Nothing to share yet.");
      return;
    }
    try {
      if (btn) btn.disabled = true;
      // Prefer already-decoded invent vision (never trust bare img.src — empty → page URL)
      const live = collectVisionForShare();
      const visionUrl = live.url || payload.visionUrl || "";
      const hasVision = Boolean(live.image || isUsableVisionUrl(visionUrl));
      flashToast(hasVision ? "Building share card with your vision…" : "Building share card…");
      const url = await renderShareCard({
        ...payload,
        visionUrl,
        visionImage: live.image || undefined,
      });
      if (!url) {
        flashToast("Could not build share card.");
        return;
      }
      const slug = String(payload.inventionName || "run")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 40);
      downloadDataUrl(url, `future-forge-${slug || "run"}.png`);
      flashToast(
        hasVision
          ? "Share card downloaded — Future Forge by Warmer Sun + your vision."
          : "Share card downloaded — Future Forge by Warmer Sun."
      );
    } catch (e) {
      console.warn("[share]", e);
      flashToast("Share card failed.");
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("#modal-close").addEventListener("click", closeModal);
  $("#modal-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  });

  const closeHelp = () => $("#help-backdrop")?.classList.remove("open");
  $("#btn-help")?.addEventListener("click", (ev) => openGuidedTour(ev));
  $("#btn-challenge-help")?.addEventListener("click", () => openRulesHelp());
  $("#btn-deploy-help")?.addEventListener("click", () => openRulesHelp());
  $("#help-close")?.addEventListener("click", closeHelp);
  $("#btn-reset-layout")?.addEventListener("click", () => {
    resetWorkshopDocks(document);
    flashToast("Layout reset");
  });
  $("#help-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "help-backdrop") closeHelp();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (document.querySelector("[data-ai-depleted-modal].open")) {
      closeCreditsDepletedModal();
      return;
    }
    if ($("#help-backdrop")?.classList.contains("open")) {
      closeHelp();
      return;
    }
    if (guidedTour.isOpen()) {
      guidedTour.close();
      return;
    }
    closeModal();
    closeCloudProfile();
  });

  $("#game-title").textContent = GAME.title;
  $("#game-tagline").textContent = GAME.tagline;
  $$(".brand-name").forEach((el) => {
    el.textContent = GAME.title;
  });
}

/**
 * Load developer / public flags from GET /api/health (once at boot).
 * Re-renders catalog when developer flips on so buttons do not flash late.
 */
async function refreshDeveloperModeFromHealth() {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return;
    const data = await res.json();
    state.healthShareOrigin =
      typeof data?.shareOrigin === "string" ? data.shareOrigin : "";
    configureWorldDocking(data?.config);
    hostedPlanState.serverDecisionsApiOnly = resolveDecisionsApiOnly(data?.config);
    if (typeof data?.engines?.grok === "boolean") {
      hostedPlanState.grokAvailable = data.engines.grok;
    }
    if (typeof data?.engines?.jev === "boolean") {
      hostedPlanState.jevAvailable = data.engines.jev;
    }
    if (hostedPlanState.cloudAi === null && typeof data?.cloudAi === "boolean") {
      hostedPlanState.cloudAi = data.cloudAi;
    }
    syncHostedAiTier(hostedPlanState);
    const next = Boolean(data?.developer);
    if (next === state.developer) return;
    state.developer = next;
    syncDeveloperAiTraceTab();
    syncPortfolioDevChrome();
    if (state.screen === "quest-catalog") renderQuestCatalog();
    if (_waitConfirmCtx) syncWaitTrendCharts();
  } catch {
    /* offline / static — leave developer false */
  }
}

let predictionsLoadPromise = null;

async function bindBuiltInConsiderationsForMission(mission) {
  if (
    !mission ||
    state.mission !== mission ||
    mission.considerationDeck ||
    mission.packageRef ||
    state.tutorialRun ||
    isMultiplayerOrHotseat()
  ) {
    return false;
  }
  const bank = activeWorkshopPredictionsBank();
  if (!bank) return false;
  const deck = await loadBuiltInConsiderationDeck(mission, { bank });
  if (
    !deck ||
    state.mission !== mission ||
    mission.considerationDeck ||
    state.tutorialRun ||
    isMultiplayerOrHotseat()
  ) {
    return false;
  }
  const currentBank = activeWorkshopPredictionsBank();
  if (!currentBank || currentBank.id !== deck.predictionBankId) return false;
  mission.considerationDeck = deck;
  pathwayWorkshop?.syncFuturistToolbar?.();
  paintFuturistConsiderations();
  scheduleCloudRunState();
  return true;
}

/** Activate the server's predictions bank (default or FF_PREDICTIONS_FILE) for year dialogs and outcome cards. */
async function loadPredictionsFromServer() {
  try {
    const res = await fetch("/api/predictions");
    if (!res.ok) return;
    const data = await res.json();
    if (!data?.bank) return;
    const set = setWorldForesightBank(data.bank);
    if (set.ok) {
      console.log(
        `[predictions] Loaded ${set.count} trends and predictions from ${data.source || "the server"}${
          data.fallback ? " (fallback)" : ""
        }`
      );
    } else {
      console.warn("[predictions] server bank rejected", set.errors);
    }
  } catch {
    /* offline / static — no bank; bulletins read as a quiet year */
  } finally {
    syncCapabilityExplorer();
    if (state.screen === "workshop") pathwayWorkshop?.paint?.();
    if (
      state.mission &&
      !state.restoredRun &&
      !state.mission.considerationDeck &&
      !state.mission.packageRef
    ) {
      void bindBuiltInConsiderationsForMission(state.mission);
    }
  }
}

export function init() {
  document.querySelectorAll('[data-share-puzzle]').forEach(button => {
    button.addEventListener('click', () => shareCurrentPuzzle());
  });
  // Vision and conversation controllers own their async state. Keep the control
  // current between board renders; the click guard also checks synchronously.
  syncPuzzleShareButton();
  setInterval(syncPuzzleShareButton, 200);
  forgetLegacySparkKey();
  setQuestRatingNotifier(flashToast);
  bindQuestRatingClicks(document);
  bindGlossaryTaps(document);
  bindAllVisionSplits(document);
  initWorkshopDocks(document);
  initSecondScreen(document);
  bindCoInventorTabMode();
  bindAiTierControls();
  syncDecisionsApiMode();
  document.addEventListener("ff-pane-home", () => applyInventSidePanes());
  document.addEventListener("ff-select-side-tab", (ev) => {
    const tab = ev.detail?.tab;
    if (tab) setSideTab(tab);
  });
  bindNewsChips();
  document.addEventListener("ff-overlay-claim", onOverlayClaim);
  loadPersistedProgress();
  setReadAloudToast(flashToast);
  bind();
  syncDeveloperAiTraceTab();
  initTechDrawers();
  $("#ws-vision-mini")?.addEventListener("click", () => {
    const layout = workshopLayoutFor(null);
    if (isVisionStackMode()) {
      layout?.querySelector(".vision-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      revealVisionPanel(layout);
    }
    setSideTab("vision");
  });

  const syncFullBriefingBtn = () => {
    const panel = $("#crisis-briefing");
    const btn = $("#btn-ws-full-briefing");
    if (!btn) return;
    const isOpen = Boolean(panel && !panel.hidden && panel.open);
    btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    btn.classList.toggle("is-on", isOpen);
  };
  $("#crisis-briefing")?.addEventListener("toggle", syncFullBriefingBtn);
  $("#btn-ws-full-briefing")?.addEventListener("click", () => {
    const panel = $("#crisis-briefing");
    if (!panel) return;
    const willOpen = panel.hidden || !panel.open;
    if (willOpen) {
      panel.hidden = false;
      panel.open = true;
      const fullStory = panel.querySelector(".quest-brief-full");
      if (fullStory && "open" in fullStory) fullStory.open = true;
    } else {
      panel.open = false;
    }
    syncFullBriefingBtn();
  });
  $("#btn-ws-replay-briefing")?.addEventListener("click", () => {
    const panel = $("#crisis-briefing");
    if (panel) panel.open = false;
    syncFullBriefingBtn();
    setSideTab("vision");
    const visionRoot = $("#vision-root");
    if (!replayQuestBriefing(visionRoot)) {
      document.querySelector(".quest-briefing-replay")?.click();
    }
  });
  try {
    ensurePathwayWorkshop().wireDom();
  } catch (e) {
    console.warn("[workshop wire]", e);
  }
  showScreen("title");
  void refreshDeveloperModeFromHealth();
  predictionsLoadPromise = loadPredictionsFromServer();
  onClerkSession(() => {
    renderTitleMeta();
    void (async () => {
      const blocked = await enforceHostedPlan({ boot: true });
      if (blocked) return;
      void syncCloudProgress();
      void maybePromptDisplayName();
      if (isClerkSignedIn()) void consumeDeepLink();
    })();
  });
  const hash = String(location.hash || "");
  if (hash === "#ff-preview-toolkit") {
    applyFullToolkitPreview();
    forgePreview = true;
    forgeEmpty = false;
    openForge();
  } else if (hash === "#ff-preview-forge" || hash === "#ff-preview-forge-empty") {
    forgePreview = true;
    forgeEmpty = hash === "#ff-preview-forge-empty";
    openForge();
  }
  void (async () => {
    await Promise.race([
      whenAuthReady(),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    await resumePendingDeviceHandshake();
    const blocked = await enforceHostedPlan({ boot: true });
    if (hasTopUpPending()) {
      for (const delayMs of [2000, 5000]) {
        setTimeout(() => {
          if (hasTopUpPending() && isClerkSignedIn()) {
            void enforceHostedPlan({ boot: true });
          }
        }, delayMs);
      }
    }
    if (!blocked) await consumeDeepLink();
  })();
  window.addEventListener("focus", () => {
    if (isClerkSignedIn() && (hostedPlanState.cloudAi || hasTopUpPending())) {
      void enforceHostedPlan({ boot: true });
    }
  });
  // Refresh: Clerk cookie session can arrive after the first title paint.
  let ticks = 0;
  const iv = setInterval(() => {
    ticks += 1;
    renderTitleMeta();
    if (isClerkSignedIn() || ticks >= 40) clearInterval(iv);
  }, 100);
}
