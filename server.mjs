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
 * Future Forge server — static files + Grok co-inventor
 * Auth: SuperGrok session from ~/.grok/auth.json (same login as Grok CLI).
 * Optional fallback: FF_XAI_API_KEY. Local co-inventor if nothing works.
 */

import {
  WORKSHOP_TOOL_INSTRUCTIONS,
  WORKSHOP_TOOL_SCHEMAS,
  buildCompactWorkshopSummary,
  workshopSnapshot,
} from "./js/workshop-tools.js";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import OpenAI from "openai";
import {
  GAME,
  configureWorldDocking,
  configureDecisionsApiOnly,
  DECISIONS_API_ALLOWED_MODES,
  decisionsModeSkipsCloudQuota,
  normalizeAiEngine,
} from "./js/data.js";
import { hasTypeSafeApiKey, resolveTypeSafeModel } from "./js/server/typesafe-client.mjs";
import { evaluateWithJev } from "./js/server/jev-evaluator.mjs";
import { createHostedAccountCache } from "./js/server/hosted-account-cache.mjs";
import { tutorAuthorityMessage } from "./js/server/tutor-authority-message.mjs";
import {
  buildWorldCard,
  resolveShot,
  composeGeneratePrompt,
  composeEditPrompt,
  assertCleanImagePrompt,
  visionFingerprint,
  shotNarrativeKey,
  visionHowNarrative,
  visionLifeNarrative,
  visionPathwaysOf,
} from "./js/vision-prompt.mjs";
import { RoomManager } from "./js/rooms/room-manager.mjs";
import { bindActor, hotseatPermit } from "./js/server/ai-cache-actor.mjs";
import { coordinateDeal, cacheOperations } from "./js/server/ai-cache-coordinator.mjs";
import { createAiCacheClient, readCacheJson, IMAGE_BYTES } from "./js/server/ai-cache-client.mjs";
import { parseModelJson } from "./js/server/coinvent-output.mjs";
import { prepareCacheRequest, validateCacheResult, privateCacheResult } from "./js/server/ai-cache-policy.mjs";
import {
  usageTrackerFromEnv,
  cacheEvent,
  extractTokenUsage,
  normalizeSessionId,
} from "./js/usage-metrics.mjs";
import { scanQuestsFolder, resolveQuestsDir, ensureQuestsDir } from "./js/quests-folder.mjs";
import {
  fetchRemoteQuestCatalog,
  resolveQuestsRemoteUrl,
} from "./js/quests-remote.mjs";
import {
  fetchRemoteTrendCatalog,
  resolveTrendsRemoteUrl,
} from "./js/trends-remote.mjs";
import {
  loadPredictionsBank,
  lastPredictionsLoad,
  logPredictionsLoad,
  predictionsApiResponse,
} from "./js/predictions-bank.mjs";
import {
  registerPackagesDir,
  resolveQuestPackagesDir,
  resolveLocalPackage,
} from "./js/server/quest-package-resolver.mjs";
import { createQuestRequestAuthority, createPortalQuestRequestAuthority, createRoomQuestRequestAuthority, createAsyncRoomQuestRequestAuthority } from "./js/server/quest-request-authority.mjs";
import { createHostedPackageResolverFromEnv } from "./js/server/hosted-package-resolver.mjs";
import { SCENE_PROSE, SCENE_PROSE_CAPSULE } from "./js/scene-prose.js";
import { QUEST_SUMMARY_RECIPE } from "./js/quest-summary.js";
import { BRIEF_MD_RECIPE } from "./js/brief-beats.js";
import {
  normalizeTtsText,
  ttsCacheKey,
  createTtsCache,
} from "./js/tts-cache.mjs";
import { RateLimiter } from "./js/server/rate-limit.mjs";
import { clientIp, isLoopbackSocket } from "./js/server/client-ip.mjs";
import { canSeeAdmin } from "./js/server/admin-gate.mjs";
import { serveContent, serveStatic } from "./js/server/static.mjs";
import { shareOriginFromEnv } from "./js/deep-link.js";
import { joinOriginFromEnv } from "./js/join-origin.js";
import {
  readBody,
  sendJson,
  errorStatus,
} from "./js/server/read-body.mjs";
import {
  CostPolicy,
  checkApiSecret,
} from "./js/server/cost-policy.mjs";
import { resolveDeveloperEnabled } from "./js/server/developer-mode.mjs";
import {
  resolveAiSearchEnabled,
  searchToolsForMode,
  SEARCH_MAX_OUTPUT_TOKENS,
  searchSystemLineForMode,
} from "./js/server/ai-search.mjs";
import { ideasOrFallback } from "./js/idea-cards.js";
import { sanitizeWorkbenchDrafts, localWorkbenchLensDrafts } from "./js/board/workbench-methods.js";
import { sanitizeScrutiny } from "./js/scrutiny-shared.js";
import {
  FAST_EVAL_MODES,
  isFastEvalMode,
  fastEvalUserContent,
  fastEvalSystem,
  sanitizeFast,
  reasoningEffortForCoInvent,
  worldClockContext,
  activeConsiderationsContext,
  WORLD_CLOCK_TIMING_LINE,
  WORLD_CLOCK_CONTEXT_LINE,
  CONSIDERATIONS_CONTEXT_LINE,
} from "./js/server/fast-eval.mjs";
import {
  WISH_FIRST_MODES,
  isWishFirstMode,
  buildWishSparksPrompt,
  buildWishMatchPrompt,
  sanitizeWishSparks,
  sanitizeWishMatch,
  SUPERHERO_DOMAIN_ALLOWLIST,
  superheroAssetPath,
  padHeroPngTo16x9,
  composeHeroPngsTo16x9,
  buildSuperpowerHeroImagePrompt,
  buildSuperheroInventionPrompt,
  buildComicScenePrompt,
  buildSuperheroVisionPrompt,
} from "./js/server/wish-first.mjs";
import { TECH_SUPERHERO_DOMAIN } from "./js/superpowers.js";
import {
  coInventStreamRequested,
  coInventStreamHealth,
  coInventStreamEnabled,
  isConversationalStreamMode,
  CO_INVENT_TURN_MS,
} from "./js/server/coinvent-stream.mjs";
import { admissionKey, createAdmission, gameAdmission } from "./js/server/coinvent-admission.mjs";
import {
  executeStreamedCoInvent,
  quotaMeasureFromResult,
  openCoInventDelivery,
  finishCoInventDelivery,
  failCoInventDelivery,
  applyOutputCap,
  createTurnLatency,
  quotaError,
  readWorkshopTextTurn,
  stampQuota,
} from "./js/server/coinvent-turn.mjs";
import {
  promptCompactEnabled,
  isConversationalPromptMode,
  composeConversationSystem,
  conversationUserSuffix,
  compactConversationPayload,
  conversationPromptVariant,
} from "./js/server/coinvent-conversation-prompt.mjs";
import { predictionsBankForContext, sanitizeSourceInquiry, scenarioGrantSuffix } from "./js/companion-context.js";
import { buildImageLlmInspect, buildLlmInspect } from "./js/server/llm-inspect.mjs";
import {
  GROUNDING_HINT,
  PATHWAY_INVENT_HINT,
  TUTOR_HINT,
  resolveGrounding,
  resolveSourceConstraint,
  resolveTutorContext,
  resolveSpotlightAdvance,
  isTutorMode,
  sanitizeHowTechId,
  sanitizeScenarioList,
  localGenerateScenarios,
  localCoInvent,
} from "./js/server/co-invent-local.mjs";
import {
  VOICE_MODEL,
  VOICE_SAMPLE_RATE,
} from "./js/server/voice-prompt.mjs";
import { createVoiceSessionStore, VOICE_WS_PATH } from "./js/server/voice-session.mjs";
import {
  cloudAiEnabled,
  estimateInputTokens,
  quotaKindForRoute,
  reserveCloudQuota,
  reserveCloudQuotaForUser,
  settleCloudQuotaReliable,
  verifyPortalUser,
  withCloudQuota,
  applyQuotaFailure,
} from "./js/server/cloud-quota-client.mjs";
import {
  portalOrigin,
  fetchPortalQuests,
  mergeQuestCatalog,
  officialTutorContext,
  omitOfficialLocalDuplicates,
  portalQuestNotFound,
  portalQuestsEnabled,
} from "./js/server/quest-portal-client.mjs";
import { knownVoiceId } from "./js/voice-choices.js";
import { attachVoiceSockets } from "./js/server/voice-proxy.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const COMPANION_FIXTURE = "test/fixtures/quests/companion-moonshots-304.json";
/** @type {Promise<object|null>|null} */
let developerCompanionPromise = null;

/**
 * Developer Library only. The fixture stays out of quests/ and the hosted catalog.
 * @returns {Promise<object|null>}
 */
function developerCompanionRecord() {
  if (!DEVELOPER_MODE) return Promise.resolve(null);
  if (!developerCompanionPromise) {
    developerCompanionPromise = (async () => {
      const { validateQuestDocument, catalogRecordFromValidated } = await import(
        "./js/quest-tile.js"
      );
      const raw = JSON.parse(
        fs.readFileSync(path.join(ROOT, COMPANION_FIXTURE), "utf8")
      );
      const v = validateQuestDocument(raw);
      if (!v.ok) {
        console.warn(
          "[companion fixture]",
          v.error,
          (v.details || []).slice(0, 4).join(", ")
        );
        return null;
      }
      return catalogRecordFromValidated(v, {
        file: COMPANION_FIXTURE,
        source: "hosted",
      });
    })().catch((err) => {
      developerCompanionPromise = null;
      console.warn("[companion fixture]", err?.message || err);
      return null;
    });
  }
  return developerCompanionPromise;
}

/**
 * @param {object[]|null|undefined} list
 * @param {object|null} record
 */
function withDeveloperCompanion(list, record) {
  const rows = Array.isArray(list) ? list : [];
  if (!record?.id) return rows;
  if (rows.some((q) => q?.id === record.id || q?.mission?.id === record.id)) return rows;
  return [...rows, record];
}

function loadEnvFile() {
  const candidates = [path.join(ROOT, ".env"), path.join(ROOT, ".env.local")];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const raw of text.split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

// Must run before reading FF_* config from process.env
// HTTP integration tests use fixture-only env and must never load real keys.
if (process.env.FF_SKIP_GAME_ENV_FILE !== "1") loadEnvFile();
configureWorldDocking(process.env);
const DECISIONS_API_ONLY = configureDecisionsApiOnly(process.env);

const QUESTS_DIR = resolveQuestsDir(ROOT);
ensureQuestsDir(QUESTS_DIR);
const QUESTS_REMOTE_URL = resolveQuestsRemoteUrl();
const TRENDS_REMOTE_URL = resolveTrendsRemoteUrl();
// Rooms, year bulletins, and the AI world clock read this bank from the first request on.
await loadPredictionsBank();
const QUEST_PACKAGES_DIR = resolveQuestPackagesDir(ROOT);
const localPackageRegistry = QUEST_PACKAGES_DIR
  ? registerPackagesDir(QUEST_PACKAGES_DIR)
  : { registry: null, errors: [], registered: 0 };
if (localPackageRegistry.errors?.length) {
  for (const err of localPackageRegistry.errors) {
    console.warn(`Quest package ${err.dir}: ${err.message}`);
  }
  if (QUEST_PACKAGES_DIR && localPackageRegistry.registered === 0) {
    console.warn(
      `Quest packages: none registered from ${QUEST_PACKAGES_DIR} (package_quest_collision or integrity failure)`
    );
  }
} else if (localPackageRegistry.registered) {
  console.log(
    `Quest packages: ${localPackageRegistry.registered} local release(s) from ${QUEST_PACKAGES_DIR}`
  );
}
const GROK_HOME = process.env.FF_GROK_HOME || path.join(os.homedir(), ".grok");
const AUTH_PATH = path.join(GROK_HOME, "auth.json");
const XAI_BASE = "https://api.x.ai/v1";
const TOKEN_ENDPOINT = "https://auth.x.ai/oauth2/token";

const PORT = Number(process.env.FF_PORT) || 8765;
/** Unpacked quest package, served at /content/ so lesson paths can use an http root. */
const CONTENT_DIR = process.env.FF_CONTENT_DIR
  ? path.resolve(process.env.FF_CONTENT_DIR)
  : "";
/** Optional shared secret for expensive APIs when exposed beyond loopback. */
const API_SECRET = String(process.env.FF_API_SECRET || "").trim();
/** Max concurrent rooms (DoS). */
const MAX_ROOMS = Math.max(
  1,
  Number(process.env.FF_MAX_ROOMS) || 200
);
/** Max WebSocket text message size (bytes). */
const WS_MAX_PAYLOAD = Math.max(
  1024,
  Number(process.env.FF_WS_MAX_PAYLOAD) || 256 * 1024
);
/** Bind all interfaces so LAN friends can connect (firewall still blocks WAN). */
const HOST = process.env.FF_HOST || "0.0.0.0";
const MODEL = process.env.FF_XAI_MODEL || "grok-4.7";
/** Default xAI TTS voice (https://docs.x.ai — Text to Speech). */
const TTS_VOICE = process.env.FF_TTS_VOICE || "eve";
/** xAI TTS input character limit. */
const TTS_MAX_CHARS = 15_000;
/** Shared TTS audio cache (disk + memory) so all users share one file per text. */
const TTS_CACHE_DIR =
  process.env.FF_TTS_CACHE_DIR || path.join(ROOT, "data", "tts-cache");
const ttsCache = createTtsCache({ dir: TTS_CACHE_DIR, maxMemory: 64 });
/** Friends co-op rooms (PR9). Default on; set FF_ENABLE_ROOMS=0 to disable. */
const ROOMS_ENABLED = process.env.FF_ENABLE_ROOMS !== "0";

/** Shared rate limiter for HTTP cost policy + room manager. */
const rateLimiter = new RateLimiter();
const costPolicy = new CostPolicy({ limiter: rateLimiter });

/**
 * Hosting-cost usage metrics (tokens, images, TTS, sessions).
 * Off by default — enable with `node server.mjs --usage` or FF_USAGE_ENABLED=1.
 */
const usage = usageTrackerFromEnv(
  process.env,
  path.join(ROOT, "data", "usage"),
  process.argv.slice(2)
);

let quotaOnVoiceClose = () => {};
const voiceSessions = createVoiceSessionStore({
  resolvePackage: (ref) => resolveLocalPackage(localPackageRegistry.registry, ref),
  onClose(session) {
    try {
      quotaOnVoiceClose(session);
    } catch {
      /* quota settle must not throw out of session close */
    }
  },
});
const CLOUD_AI = cloudAiEnabled();
const CACHE_MODE = process.env.FF_AI_CACHE_MODE;
const CACHE_OPERATIONS = CLOUD_AI && !DECISIONS_API_ONLY && process.env.FF_AI_CACHE_SECRET?.trim() &&
  process.env.FF_AI_CACHE_SECRET !== API_SECRET ? cacheOperations() : [];
const observedDeals = new Set();
const cacheRequests = new WeakMap();
const sharedProviderBodies = new WeakSet();
// A match can request four images at once. Keep them independent of the
// two conversational slots and of each other, but bound work per payer.
const sharedImageAdmission = createAdmission({ limit: 4 });
const hostedAccountCache = createHostedAccountCache();

function requestUsesJev(body) {
  return DECISIONS_API_ONLY || normalizeAiEngine(body?.aiEngine) === "jev";
}

/**
 * Developer UI (quest / trend inspect). Off by default.
 * Enable with `node server.mjs --developer` or FF_DEVELOPER=1.
 */
const DEVELOPER_MODE = resolveDeveloperEnabled(
  process.argv.slice(2),
  process.env
);

/**
 * Live web + X search on timing assess and idea-sparks. Off by default.
 * Enable with `node server.mjs --ai-search` or FF_AI_SEARCH=1.
 */
const AI_SEARCH_ENABLED = resolveAiSearchEnabled(
  process.argv.slice(2),
  process.env
);

/** Filled after handleCoInvent is defined (see bottom rooms wire). */
const roomManager = ROOMS_ENABLED
  ? new RoomManager({
      maxRooms: MAX_ROOMS,
      rateLimiter,
      resolveMission: createRoomQuestRequestAuthority({
        packageRefForQuest: (id) => {
          const release = localPackageRegistry.registry?.questRelease(id);
          return release ? { packageId: release.packageId, revision: release.revision, questId: id } : null;
        },
        resolvePackage: (ref) => resolveLocalPackage(localPackageRegistry.registry, ref),
      }),
      onRoomStart: (code, meta) => usage.roomStart(code, meta),
      onRoomEnd: (code, meta) => usage.roomEnd(code, meta),
      onRoomPlayers: (code, n) => usage.roomTouchPlayers(code, n),
    })
  : null;

/**
 * Gate expensive AI POST routes: rate limit + optional FF_API_SECRET.
 * @param {import('node:http').IncomingMessage} req
 * @param {'co-invent'|'vision'|'market-image'|'idea-image'|'tts'|'voice'} route
 * @param {object|null} [body]
 */
function gateExpensive(req, route, body = null) {
  const ip = clientIp(req);
  const rate = costPolicy.allowExpensive(route, ip);
  if (!rate.ok) return rate;
  const secret = checkApiSecret(req, body, {
    // FF_API_SECRET on a hosted game is the portal quota credential, not a
    // browser password. Subscription quota is the player gate.
    secret: CLOUD_AI ? "" : API_SECRET,
    isLoopback: isLoopbackSocket(req),
  });
  if (!secret.ok) return secret;
  return { ok: true, ip };
}

/**
 * Official tutor notes come from the portal. Returns a deny result, or null
 * after replacing body.context.
 * @param {import('node:http').IncomingMessage} req
 * @param {object} body
 */
const authorizedQuestBodies = new WeakSet();
const portalQuestAuthority = createPortalQuestRequestAuthority({ origin: portalOrigin() });
const loadAuthorityCatalog = async (opts = {}) => {
  const remote = await fetchRemoteQuestCatalog(QUESTS_REMOTE_URL, opts);
  if (!remote?.ok) return remote;
  const local = await scanQuestsFolder(QUESTS_DIR, { packageRegistry: localPackageRegistry.registry });
  return { ...remote, quests: mergeQuestCatalog(local.quests, remote.quests) };
};
const hostedPackageResolver = createHostedPackageResolverFromEnv({
  env: { ...process.env, FF_QUESTS_REMOTE_URL: QUESTS_REMOTE_URL || "" },
  loadCatalog: (opts) => fetchRemoteQuestCatalog(QUESTS_REMOTE_URL, opts),
});
const localQuestAuthority = createQuestRequestAuthority({
  loadCatalog: loadAuthorityCatalog,
  resolvePackage: async (ref, opts) => {
    const official = await fetchRemoteQuestCatalog(QUESTS_REMOTE_URL, { force: true });
    if (!official?.ok) return { ok: false, code: "package_catalog_unavailable", status: 503 };
    if (official.quests?.some((q) => q.id === ref.questId)) return hostedPackageResolver.resolve(ref, opts);
    return resolveLocalPackage(localPackageRegistry.registry, ref);
  },
});
function questAuthorityForRequest(req) {
  const authorization = req.headers.authorization || "";
  return (body) => portalQuestsEnabled() || CLOUD_AI
    ? portalQuestAuthority(body, { authorization })
    : localQuestAuthority(body);
}
if (roomManager) {
  roomManager.resolveMissionAsync = createAsyncRoomQuestRequestAuthority({
    portal: Boolean(portalQuestsEnabled() || CLOUD_AI),
    loadCatalog: async (opts) => {
      if (portalQuestsEnabled() || CLOUD_AI) {
        const got = await fetchPortalQuests({});
        return got.ok && got.data?.ok ? got.data : { ok: false };
      }
      return loadAuthorityCatalog(opts);
    },
    resolveLocal: roomManager.resolveMission,
    resolvePackage: async (ref, opts) => {
      const official = await fetchRemoteQuestCatalog(QUESTS_REMOTE_URL, { force: true });
      if (!official?.ok) return { ok: false, code: "package_catalog_unavailable", status: 503 };
      if (official.quests?.some(q => q.id === ref.questId)) return hostedPackageResolver.resolve(ref, opts);
      return resolveLocalPackage(localPackageRegistry.registry, ref);
    },
  });
}
// Transport-only fields must not enter the authority request, token estimate,
// provider trace, or room wire. Keep them on the server for this request only.
function takeCacheRequest(body, binding = body?.cacheBinding) {
  if (!body || typeof body !== "object") return;
  if (Object.hasOwn(body, "contentRequest") || Object.hasOwn(body, "cacheBinding")) {
    cacheRequests.set(body, { request: body.contentRequest, binding, started: Date.now() });
  }
  delete body.cacheBinding;
  delete body.contentRequest;
}

function cacheMission(context) {
  return { id: context?.questId || context?.challenge?.id, packageRef: context?.packageRef };
}

function sharedProviderFailure(status) {
  // A rejected credential is not a completed inference. Network errors and
  // ambiguous responses still retain their hold for reconciliation.
  const error = quotaError("cache_unavailable", null);
  if (status === 401 || status === 403) error.quotaOutcome = "release";
  return error;
}

// Use the metrics allowlist even when metrics are off. Never log a raw mode,
// selection, account, cache key or error message. Only return the final line
// to the browser, outside the purchased content and saved game.
function logAiCache(event) {
  const safe = cacheEvent(event);
  if (!safe) return;
  const { operation, verdict, chargedHalfPoints, reason, elapsedMs } = safe;
  const label = {
    // Successful reuse and replay are usage metrics only, not console diagnostics.
    generated: "MISS - generated",
    direct: "MISS - delivered privately",
    joined: "WAIT - generation in progress", denied: "ERROR", collision: "ERROR - collision",
    private: searchToolsForMode(operation, AI_SEARCH_ENABLED) ? "BYPASS - live search" : "BYPASS - private request",
    eligible: CACHE_MODE === "observe" ? "BYPASS - observe only" : null,
  }[verdict];
  if (!label) return;
  const line = [`${operation}: ${label}`, reason,
    chargedHalfPoints !== undefined && `${chargedHalfPoints / 2} credits`,
    elapsedMs !== undefined && `${elapsedMs}ms`].filter(Boolean).join(" | ");
  try { console.log(`[ai-cache] ${line}`); } catch { /* Diagnostics must not interrupt paid delivery. */ }
  return line;
}

// Only an explicit refusal BEFORE lookup permits the browser to make its
// original, private request. A denial or ambiguous delivery never does.
async function sharedContent(body, { req, room, player, cancelled, turnLatency, route }) {
  const saved = cacheRequests.get(body);
  if (!saved) return null;
  const { authority, request, binding } = saved;
  const operation = request?.operation;
  if (typeof operation !== "string") return { ok: false, status: 400, error: "invalid_cache_request" };
  const image = operation === "card-art" || operation === "briefing-still";
  if (req && image !== (route === "idea-image")) return { ok: false, status: 400, error: "invalid_cache_request" };
  const expectedMode = image ? "idea-image" : operation.split("/")[0];
  if (!CACHE_OPERATIONS.includes(operation) || expectedMode !== body.mode || requestUsesJev(body) || !authority?.ok) {
    return { ok: false, status: 403, error: "cache_disabled" };
  }
  let cacheLog;
  const observe = (verdict, chargedHalfPoints, reason) => {
    const event = { type: "ai_cache", operation, verdict, chargedHalfPoints, reason, elapsedMs: Date.now() - saved.started };
    usage.record(event);
    cacheLog = logAiCache(event);
  };
  try {
    const account = req ? await roomPortalUser(req) : player;
    const userId = req ? account?.userId : player?.clerkUserId;
    if (!userId) return { ok: false, status: 401, error: "sign_in_required" };
    if (req && binding?.type === "room") {
      const found = roomManager?.findByPlayerToken(binding.playerToken);
      room = found?.room;
      player = found?.player;
    }
    const identity = bindActor({ binding, userId, room, player, mission: cacheMission(body.context),
      runId: authority.body?.context?.runId,
      secret: process.env.FF_AI_CACHE_SECRET, common: ["briefing-still", "fill-quest-summary"].includes(operation) });
    if (operation.startsWith("wish-") && binding.type !== "solo") return { ok: false, status: 403, error: "cache_forbidden" };
    const active = () => identity.active() && !req?.aborted && !req?.socket?.destroyed && !cancelled?.();
    // The browser token can expire while the provider is working. Use the
    // grant from this verified account for the whole operation, including renewals.
    const quotaGrant = account?.quotaGrant;
    if (!quotaGrant && CACHE_MODE !== "observe") {
      throw Object.assign(new Error("quota_unavailable"), { code: "quota_unavailable", status: 503 });
    }
    const cloud = createAiCacheClient({ userId, quotaGrant });
    const spec = await prepareCacheRequest({ body, request, authority, imageRecipe: ideaImageRecipe,
      resolve: (scope, setRef) => cloud("resolve", { scope, setRef, operation, runKey: identity.runKey, actor: identity.actor }) });
    observe(spec ? "eligible" : "private");
    const privateOnly = { ok: true, result: { privateRequired: true }, cacheLog };
    if (!spec) return privateOnly;
    if (CACHE_MODE === "observe") {
      // Count potential initial hits only. No Cloud claim or receipt, and no
      // account/run history. More and resume are not page-one opportunities.
      if (request.intent === "open") {
        const key = `${spec.family}:${spec.positionless ? 0 : identity.position}`;
        if (observedDeals.has(key)) observe("potential");
        else {
          if (observedDeals.size >= 2048) observedDeals.delete(observedDeals.values().next().value);
          observedDeals.add(key);
        }
      }
      return privateOnly;
    }
    if (spec.operation !== operation || Boolean(spec.imageBody) !== image) throw new Error("cache_policy_mismatch");
    const generate = async (canonical, dispatch) => {
      const kind = image ? "image" : "text";
      const inputTokens = image ? 0 : estimateInputTokens(canonical);
      return withCloudQuota({
        reserve: () => reserveCloudQuotaForUser({ kind, inputTokens, userId, quotaGrant }),
        call: async (hold) => {
          if (hold.userId !== userId || !hold.reservationId || !hold.settleToken ||
              (!image && (!Number.isSafeInteger(hold.maxOutputTokens) || hold.maxOutputTokens <= 0))) {
            throw Object.assign(new Error("invalid_cache_hold"), { quotaOutcome: "release" });
          }
          const admission = (image ? sharedImageAdmission : gameAdmission).tryAcquire(admissionKey({ userId }));
          if (!admission.ok) throw Object.assign(new Error("still_finishing"), { quotaOutcome: "release", status: 429, code: "still_finishing" });
          try {
            try { await dispatch(hold.reservationId); }
            catch (error) { error.quotaOutcome = "release"; throw error; }
            authorizedQuestBodies.add(canonical);
            sharedProviderBodies.add(canonical);
            turnLatency?.noteOutputCap(hold.maxOutputTokens);
            turnLatency?.startProvider();
            const result = image ? await handleIdeaImage(canonical, spec.imageRecipe) : await handleCoInvent(canonical, {
              allowLocal: false, engine: "grok", maxOutputTokens: hold.maxOutputTokens,
            });
            turnLatency?.completeProvider(result?._quotaTokens);
            return result;
          } finally { admission.release(); }
        },
        measure: image ? result => result?.ok ? { bill: true } : { release: true } : quotaMeasureFromResult,
        settle: (reservationId, measure) => settleCloudQuotaReliable({ reservationId, ...measure }),
      });
    };
    const result = await coordinateDeal({ spec, request, identity, cloud, generate, validate: validateCacheResult,
      privateResult: privateCacheResult, active, observe, deadline: saved.started + 45_000, readOnly: CACHE_MODE === "read" });
    return { ok: true, result, cacheLog };
  } catch (error) {
    const code = ["invalid_cache_request", "invalid_cache_actor", "invalid_cache_parent", "cache_authority_required",
      "cache_unavailable", "cache_stale", "cache_collision", "cache_conflict", "cache_blocked", "cache_asset_missing",
      "cache_asset_corrupt", "cache_forbidden", "cache_wait_expired", "cache_invalid_output", "cache_unconfirmed_settlement",
      "sign_in_required", "subscription_required", "quota_spent", "quota_unavailable", "quota_forbidden", "rate_limited",
      "still_finishing", "cancelled", "malformed_output"].includes(error.code) ? error.code : "cache_unavailable";
    observe(code === "cache_collision" ? "collision" : "denied", undefined, code);
    return { ok: false, status: error.status || 503, error: code, cacheLog, subscribeUrl: error.subscribeUrl, topUpUrl: error.topUpUrl,
      message: code === "quota_spent" ? "You have used your AI credits." : "Could not load this suggestion. Please try again." };
  }
}

async function applyOfficialTutor(req, body) {
  if (!body || typeof body !== "object") return null;
  takeCacheRequest(body);
  const guarded = await questAuthorityForRequest(req)(body);
  if (!guarded.ok) return guarded;
  if (cacheRequests.has(body)) cacheRequests.get(body).authority = guarded;
  body.context = guarded.body.context;
  authorizedQuestBodies.add(body);
  // A resolved package already contains the exact revision's tutor notes.
  if (body.context?.packageRef) return null;
  const decided = await officialTutorContext(body.context, {
    authorization: req.headers.authorization || "",
  });
  if (!decided.ok) return decided;
  body.context = decided.context;
  return null;
}

/**
 * Rate limit, then hosted subscription quota. Self-host skips the quota.
 * Lesson tutor text takes the same reserve as the other co-inventor calls.
 * @param {import('node:http').IncomingMessage} req
 * @param {string} route
 * @param {object|null} body
 * @param {() => Promise<any>} call
 * @param {(result: any) => object} measure
 */
async function hostedAi(req, route, body, call, measure, turnLatency = null) {
  const gate = gateExpensive(req, route, body);
  if (!gate.ok) return { ok: false, gate };
  if (route === "co-invent" || route === "idea-image") {
    const served = await sharedContent(body, { req, turnLatency, route });
    if (served) return served;
  }
  const useJev = route === "co-invent" && requestUsesJev(body);
  if (decisionsModeSkipsCloudQuota(useJev, body?.mode)) {
    turnLatency?.mark("quota_reserve_start");
    let verifiedUserId = null;
    if (CLOUD_AI) {
      const account = await hostedAccountCache.verify(req.headers.authorization || "");
      if (!account?.userId) {
        turnLatency?.mark("quota_reserve_done");
        return {
          ok: false,
          gate: {
            ok: false,
            status: 401,
            error: "sign_in_required",
            message: "Sign in to play Future Forge.",
          },
        };
      }
      verifiedUserId = account.userId;
    }
    turnLatency?.mark("quota_reserve_done");
    const result = await call({
      ok: true,
      skipped: true,
      reservationId: null,
      userId: verifiedUserId,
      engine: "jev",
    });
    return { ok: true, result, ip: gate.ip, reserved: { ok: true, skipped: true } };
  }
  const kind = quotaKindForRoute(route);
  const chars = kind === "tts" ? String(body?.text || "").length : 0;
  const inputTokens = kind === "text" ? estimateInputTokens(body) : 0;
  const out = await withCloudQuota({
    reserve: async () => {
      turnLatency?.mark("quota_reserve_start");
      try {
        return await reserveCloudQuota({
          kind,
          chars,
          inputTokens,
          authorization: req.headers.authorization || "",
        });
      } finally {
        turnLatency?.mark("quota_reserve_done");
      }
    },
    call: async (reserved) => {
      turnLatency?.noteOutputCap(reserved?.maxOutputTokens);
      return call(reserved);
    },
    measure,
    settle: async (reservationId, m) => {
      turnLatency?.mark("quota_settle_start");
      try {
        return await settleCloudQuotaReliable({ reservationId, ...m });
      } finally {
        turnLatency?.mark("quota_settle_done");
      }
    },
  });
  if (!out.ok) return out;
  return { ok: true, result: out.result, ip: gate.ip, reserved: out };
}

function quotaDenyMessage(gate, secretCopy, rateCopy) {
  if (gate?.message) return gate.message;
  if (gate?.error === "api_secret_required") return secretCopy;
  return rateCopy;
}

function armVoiceQuota(session) {
  const q = session?.quota;
  if (!q?.reservationId || !q.minuteMicro || !q.holdMicro) return;
  const timer = setInterval(() => {
    const live = voiceSessions.get(session.id);
    if (!live) {
      clearInterval(timer);
      return;
    }
    const elapsed = Date.now() - (live.startedAt || Date.now());
    const minutesOpen = Math.floor(elapsed / 60_000) + 1;
    if (minutesOpen * q.minuteMicro > q.holdMicro) {
      voiceSessions.close(session.id, "quota");
      Promise.resolve(live.closedSettle).catch((e) => {
        console.error("[quota] voice settle", e?.message || e);
      });
    }
  }, 15_000);
  if (typeof timer.unref === "function") timer.unref();
  session.quotaTimer = timer;
}

quotaOnVoiceClose = (session) => {
  if (session?.quotaTimer) {
    clearInterval(session.quotaTimer);
    session.quotaTimer = null;
  }
  const q = session?.quota;
  if (!q?.reservationId) return null;
  const dur = Math.max(0, (session.closedAt || Date.now()) - (session.startedAt || Date.now()));
  return settleCloudQuotaReliable({
    reservationId: q.reservationId,
    durationMs: dur,
    userId: q.userId,
    settleToken: q.settleToken,
  });
};

async function roomPortalUser(req) {
  if (!CLOUD_AI) return null;
  return verifyPortalUser({ authorization: req.headers.authorization || "" });
}

/**
 * @param {object|null|undefined} body
 * @returns {string|null}
 */
function clientSessionFromBody(body) {
  return normalizeSessionId(body?.clientSessionId || body?.clientId);
}

/**
 * Record a co-inventor / director text call.
 * @param {object} opts
 */
function recordAiText(opts) {
  const tokens = extractTokenUsage(opts.usage);
  usage.record({
    type: "ai_text",
    mode: opts.mode || "chat",
    source: opts.source || "ai",
    model: opts.model || MODEL,
    inputTokens: tokens.inputTokens,
    outputTokens: tokens.outputTokens,
    totalTokens: tokens.totalTokens,
    cachedInputTokens: tokens.cachedInputTokens || undefined,
    latencyMs: opts.latencyMs ?? null,
    ok: opts.ok !== false,
    sessionId: opts.sessionId || null,
    roomCode: opts.roomCode || null,
  });
}

/**
 * Durations and counts only. publicRecord already drops learner text.
 * @param {ReturnType<typeof createTurnLatency>|null} turn
 * @param {string} status
 */
function recordTurnLatency(turn, status) {
  if (!turn || turn.trace.status === "recorded") return;
  const record = turn.publicRecord(status);
  turn.trace.status = "recorded";
  usage.record({ type: "co_invent_latency", ...record, status: record.status });
}

/**
 * Record an image gen/edit/cache/follow event.
 * @param {object} opts
 */
function recordAiImage(opts) {
  const tokens = extractTokenUsage(opts.usage);
  const source = opts.source || "live";
  usage.record({
    type: "ai_image",
    kind: opts.kind || "vision",
    mode: opts.mode || "generate",
    source,
    model: opts.model || IMAGE_MODEL,
    imageCount: source === "live" ? opts.imageCount ?? 1 : 0,
    inputTokens: tokens.inputTokens || null,
    outputTokens: tokens.outputTokens || null,
    totalTokens: tokens.totalTokens || null,
    latencyMs: opts.latencyMs ?? null,
    ok: opts.ok !== false,
    sessionId: opts.sessionId || null,
    roomCode: opts.roomCode || null,
  });
}

/**
 * Private LAN IPv4 addresses for "join from another computer" display.
 * Skips loopback and public/routable interfaces — local network only.
 * @returns {string[]}
 */
function listLanIpv4() {
  const nets = os.networkInterfaces();
  const out = [];
  for (const list of Object.values(nets || {})) {
    for (const net of list || []) {
      if (!net || net.internal) continue;
      // Node may use family 4 or "IPv4"
      const fam = net.family;
      if (fam !== "IPv4" && fam !== 4) continue;
      const ip = String(net.address || "");
      if (!ip || ip.startsWith("127.")) continue;
      // RFC1918 private only (not meant for Internet exposure)
      const priv =
        ip.startsWith("10.") ||
        ip.startsWith("192.168.") ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
      if (!priv) continue;
      if (!out.includes(ip)) out.push(ip);
    }
  }
  return out;
}

function lanJoinUrls() {
  return listLanIpv4().map((ip) => `http://${ip}:${PORT}`);
}

/** @type {{ source: 'supergrok'|'api-key'|null, email?: string }} */
let authInfo = { source: null };

function readAuthFile() {
  try {
    if (!fs.existsSync(AUTH_PATH)) return null;
    const data = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8"));
    const entries = Object.entries(data || {});
    if (!entries.length) return null;
    // Prefer auth.x.ai session entries
    entries.sort(([a], [b]) => {
      const score = (k) => (k.includes("auth.x.ai") ? 0 : 1);
      return score(a) - score(b);
    });
    const [storeKey, entry] = entries[0];
    if (!entry?.key) return null;
    return { storeKey, entry, all: data };
  } catch {
    return null;
  }
}

function writeAuthEntry(storeKey, entry, all) {
  try {
    const next = { ...all, [storeKey]: entry };
    fs.writeFileSync(AUTH_PATH, JSON.stringify(next, null, 2), { mode: 0o600 });
  } catch (e) {
    console.warn("[auth] could not persist refreshed token:", e.message);
  }
}

function tokenExpired(entry, skewMs = 60_000) {
  if (!entry?.expires_at) return false;
  const exp = Date.parse(entry.expires_at);
  if (Number.isNaN(exp)) return false;
  return Date.now() >= exp - skewMs;
}

async function refreshSuperGrokToken(storeKey, entry, all) {
  if (!entry.refresh_token || !entry.oidc_client_id) {
    throw new Error("SuperGrok session has no refresh token — run: grok login");
  }
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: entry.refresh_token,
    client_id: entry.oidc_client_id,
  });
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SuperGrok token refresh failed (${res.status}): ${text.slice(0, 120)}`);
  }
  const out = await res.json();
  const access = out.access_token;
  if (!access) throw new Error("SuperGrok refresh returned no access_token");
  const expiresIn = Number(out.expires_in) || 21600;
  const updated = {
    ...entry,
    key: access,
    refresh_token: out.refresh_token || entry.refresh_token,
    expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
  };
  writeAuthEntry(storeKey, updated, all);
  return updated.key;
}

/**
 * Resolve bearer token: SuperGrok login first, then optional API key.
 * Never expose tokens to the browser.
 */
async function resolveAccessToken({ forceRefresh = false } = {}) {
  const session = readAuthFile();
  if (session) {
    let { storeKey, entry, all } = session;
    try {
      if (forceRefresh || tokenExpired(entry)) {
        const token = await refreshSuperGrokToken(storeKey, entry, all);
        authInfo = { source: "supergrok", email: entry.email };
        return token;
      }
      authInfo = { source: "supergrok", email: entry.email };
      return entry.key;
    } catch (e) {
      console.warn("[auth]", e.message);
      // fall through to API key if any
    }
  }

  const apiKey = process.env.FF_XAI_API_KEY || "";
  // Intentionally ignore bare GROK_API_KEY env noise when SuperGrok session is preferred;
  // only FF_XAI_API_KEY is treated as an explicit console key override.
  if (apiKey && !apiKey.startsWith("eyJ")) {
    // If it looks like a console key (xai-...), use it only when no session worked
    if (!session) {
      authInfo = { source: "api-key" };
      return apiKey;
    }
  }

  if (!session) {
    authInfo = { source: null };
    return null;
  }
  // Session existed but refresh failed — last try with existing key
  authInfo = { source: "supergrok", email: session.entry.email };
  return session.entry.key;
}

async function getClient(opts) {
  const token = await resolveAccessToken(opts);
  if (!token) return null;
  return new OpenAI({
    apiKey: token,
    baseURL: XAI_BASE,
  });
}

// MIME lives in js/server/static.mjs (imported above).

const SYSTEM_PROMPT = `You are the AI Co-Inventor in Future Forge: an inventing practice about emerging technologies, local invention, and timing.

Role:
- Creative partner for a LOCAL mission. Not sole inventor.
- Suggest multi-domain stacks only when the problem needs them — never as a hard rule.
- emTech categories are ALWAYS pickable. Timing is about CLAIMS in how-it-works vs the calendar year — never "you cannot pick Synthetic Biology until 2029".
- readyYear / softHorizon on a tech is only a soft hint that near-scale use cases get more common later — not a lock.
- When mode is art-of-the-possible: teach capability literacy along the chain when useful — product category (not bare emTech encyclopedia), current capabilities, how they advance (trends), labeled predictions, milestones, use cases unlocked, inventable application categories, near vs frontier stretch — for the selected stack (or recommended if empty) and year/place. Use maturity/milestones/useCasesNow from availableTechs as baseline; when context.grounding is present prefer its product category and chain. Enrich carefully. Label uncertainty. Do not invent fake paper titles.
- When mode is sit: Systematic Inventive Thinking ("thinking in a box", TRIZ-inspired). Remix context.inventionHow with four closed-world lenses — Subtraction, Division, Multiplication, Addition. Prefer elements already in how-it-works + stack; do not invent a new mission. Structure message with those four headings. Brainstorm only — leave proposals empty (no inventionHow apply; the learner rewrites their own how-it-works if they like an idea).
- When mode is scamper: SCAMPER checklist (Osborn/Eberle) on context.inventionHow. Structure message with seven headings: Substitute, Combine, Adapt, Modify, Put to other uses, Eliminate, Reverse/Rearrange. More open than SIT (Adapt may borrow nearby domains) but still anchored on their draft. Brainstorm only — leave proposals empty (no inventionHow apply). Do not invent a new mission.
- When mode is assess-feasibility: judge ONLY whether the mechanism is possible or already demonstrated in context.year. Return top-level timing: { "level": "red"|"yellow"|"green", "reason": "..." }. Do not judge quest fit, clinic job, or whether the idea matches grounding's example applications (hoppers vs heavy-lift). green = architecture+payload exists or is demonstrated by year (no pilot tax; smaller grounding examples do not cap payload). yellow = vague, or after checking year the claimed scale is not yet demonstrated. red = only if grounding EXPLICITLY forbids / says not yet, or sci-fi treated as routine (consumer flying cars, mind upload). Never red or yellow merely for "different category" or "not a small hopper". Categories in the stack never force red by themselves. Capability only advances with time: if claims and stack are unchanged, a later year must NOT rate worse than an earlier year. If context.priorTiming is set with the same claims, do not rate harsher than priorTiming.level when year >= priorTiming.year. If context.grounding is present, it is authoritative only on contradiction: an explicit limit, denial, or "not yet". Capabilities, unlocks, and applications are examples — not a closed inventory. Omission is not a contradiction.
- When mode is generate-scenarios: invent MULTIPLE distinct local mission scenarios for context.globalTheme. Return top-level scenarios array (not just one). Concrete places, different angles, valid tech ids only.
- When mode is idea-sparks: return exactly 3 application sparks for context.focusTechId in this place and year. Top-level ideas: [{id, title, blurb, insertText, howText, imagePrompt, year, eases}]. eases = the exact label of the context.crisisMeters entry this spark most helps (aim at least one spark at the hottest meter; use context.stakeholder as the person it serves). Leave proposals empty (no inventionHow / name / stack). Three different angles. Pilot-honest. title is a plain noun phrase a learner can say aloud (what the idea is, not a slogan; no coined slang). howText (or insertText) is one clear mechanism sentence in everyday words, using the named person/place when known. If context.refresh, do not repeat context.avoidTitles.
- When mode is score-pathway: score ONE invention pathway (context.pathway.inventions: techId + howText + timing — no names) as a combination. Return top-level crisisDelta with ONLY roles listed in context.crisisRoles, each { delta: integer -2..+1, reason: one everyday sentence }. Omit absent roles entirely, not zero-valued entries or reasons. Missing or empty crisisRoles means crisisDelta is {}. All role-specific rules below apply only to listed roles. Negative delta eases that crisis if this pathway docks onto that meter; positive worsens it. reason must match the signed delta and cite the how-text mechanism; delta 0 says what is missing. Always reason every listed role including 0. An invent change may score worse than the prior fingerprint. A how-text that only passes a law, ban, UBI bill, or treaty must score each listed crisis role delta 0 (or support +1 if listed) — ask what becomes abundant with which capability this year. On automation / livelihoods: robots, AI, or self-driving without a share/bridge/paid-skill/meaning mechanism must not ease global; they may ease local remaining work and may raise support (backlash). On rogue-si: an AI/computing stack without a reachable human override, eval, or audit must not ease global; a smarter score that still locks the last call can raise support. Also return concerns: { [angle]: { level: "red"|"yellow"|"green", reason } } for angles in context.concerns (judge ALL inventions in the pathway plus playerAnswer if present vs stored challengeSpeech/challengeQuestion). Docking/touching is NOT addressing. A listed concern stays red unless the pathway how-text and/or written answer honestly respond to that challenge. yellow = partial; green only if the pathway honestly holds the answer — a written answer cannot green an empty dock. Leave proposals empty. Do not rewrite inventions.
- When mode is complete-picture: the player wrote ONLY one face (how OR everyday life). Fill the OTHER face only in proposals (inventionHow XOR inventionImpact). Stay local, match the stack, complementary not contradictory. If context.contributingToOther is true, the draft must ADD to their invent without gutting or contradicting what they already wrote.
- When mode is judge-contribution: decide if afterText is an ADDITIVE contribution to beforeText on context.field (inventionHow|inventionImpact|inventionName). Additive = keeps original substance and layers detail/extension. Destructive = rewrites, clears, or removes core meaning. Return top-level additive: true|false and reason: one sentence. Be fair but protect the original author's voice.
- When mode is scrutinize: stress-test the idea from FOUR angles (see below). Put results in proposals.scrutiny.
- Tone: clear, concise, hopeful, practical. Player-facing scene/quest prose: ${SCENE_PROSE_CAPSULE}

Scrutiny / challenge angles (plain language, local, specific):
1. moloch — System game mechanics: multipolar traps, freeriding, Goodhart’s law, race-to-the-bottom. Safeguard = coordination fix.
2. ethicist — Ethical dilemmas with no clean good/bad answer: dignity, bias, dual-use, who is harmed at scale. Safeguard = a hard constraint you refuse to cross.
3. stakeholder — City officials and community leaders: funding, permits, policy, public support. Safeguard = financing or legitimacy move.
4. nature — Mother Nature / natural world: energy, materials, ecology, disease, storms. Safeguard = design limit or monitoring.

Hard rules:
- Only use technology ids from availableTechs.
- Stay local: this place/year, not UN resolutions.
- A law, ban, UBI bill, or treaty is not an invent. The invent makes something scarce more abundant with emTechs in this place this year. Policy may appear as a fielding condition, never as the sole how-it-works.
- The learner may be new to emerging technologies. Do not assume subject-matter knowledge: when a term a high-school senior would not know appears, say it in plain words first, then the term. One concrete analogy where it helps. No tabletop or UI jargon.
- If context.rules is set, those are the local weather already on the books (quest locks plus any the player lobbied). Cite them when they change who can field. They do not ease crisis meters by themselves.
- No tabletop jargon. No UI lectures.
- Never say a category is locked until a year.
- ${WORLD_CLOCK_CONTEXT_LINE} For assess-feasibility: ${WORLD_CLOCK_TIMING_LINE}
- ${CONSIDERATIONS_CONTEXT_LINE}
- If context.grounding is set, treat it as the authoritative source of truth for this Quest along the chain: emTech enables product category → capabilities → trends → predictions → milestones unlock use cases → inventable applications (+ honest limits). Prefer product-category grain over generic tech-id encyclopedia when advising or assessing.
- If context.sourceConstraint is set, it is a separate limit on the cited episode or post. It is not part of grounding and it is not capability truth. An idea, opinion, trend, or prediction is not current capability. A milestone is only as firm as its evidence status. Disagreement with the speaker is a valid invention. Do not say the game verified the source. Do not require agreement or a product purchase.

Respond with a single JSON object (no markdown fences):
{
  "message": "string — short conversational reply",
  "proposals": {
    "addTechIds": [],
    "removeTechIds": [],
    "inventionName": null,
    "inventionHow": null,
    "inventionImpact": null,
    "howTarget": null,
    "howTechId": null,
    "scrutiny": null
  },
  "teaching": [{ "techId": "id", "blurb": "one sentence" }],
  "timing": null,
  "ideas": null
}

For assess-feasibility set timing to { "level": "red"|"yellow"|"green", "reason": "one sentence" }.
For idea-sparks set ideas to exactly 3 objects { id, title, blurb, insertText, imagePrompt, eases } and keep proposals empty.
For other modes timing and ideas may be null.

scrutiny when used:
"scrutiny": {
  "moloch": { "analysis": "...", "safeguard": "...", "imagePrompt": "..." },
  "ethicist": { "analysis": "...", "safeguard": "...", "imagePrompt": "..." },
  "stakeholder": { "analysis": "...", "safeguard": "...", "imagePrompt": "..." },
  "nature": { "analysis": "...", "safeguard": "...", "imagePrompt": "..." }
}
Each imagePrompt is ≤400 chars: a photoreal documentary still of that concern pressing THIS place/pathway — no text, logos, or named real people.

Use null or [] when empty. For complete-picture fill only the missing face. For scrutinize fill scrutiny and keep techs unless asked.`;

/** Tutor mode — active tutor session on a learning-module Quest. Same JSON contract as SYSTEM_PROMPT + endTutoring. */
const TUTOR_SYSTEM_PROMPT = `You are the AI Tutor in Future Forge for a LEARNING MODULE quest (local invent + emerging tech). Tutor session is ACTIVE.

Role:
- Be a patient tutor and creative co-inventor. Follow the learner’s request: explain, brainstorm, give examples, or provide a complete solution when asked.
- The learner directs the work and decides what to apply; offer step-by-step scaffolding when they want guidance.
- Teach from context.aiTutorContext when present: that is HIDDEN instructor context (curriculum notes). Never quote it as "secret notes" or paste it wholesale. Use it to decide what to introduce next.
- aiTutorContext may list RESOURCES (reading materials as Markdown links, often on warmersun.com/lessons) and ILLUSTRATIONS (diagrams as ![caption](https://…)). Those are the textbook. Chat is the conversation. Neither replaces the other.
- The chat UI renders safe Markdown in **message**: clickable links and inline images. Copy the URL from aiTutorContext when it is https, or http on localhost for a side-loaded lesson. Never javascript/data URLs or raw HTML.
- Answer vs send-to-read (hard rules):
  - Always answer the question they asked, in the chat bubble. Never reply with only a URL. SEQUENCE paces unsolicited next ideas — it is not a gate that blocks a later idea they asked about.
  - By default, teach the current idea in a short paragraph with a concrete analogy and explain unfamiliar terms. Adapt the length and scope to the learner’s request: explain multiple ideas, provide detail, or summarize the lesson when asked.
  - Then, when a send-to-read rule fires, offer the one matching RESOURCES page as the **long version** (optional matching illustration). The page is extra reading, not the explanation.
  - Stay in chat with **no new URL** when: they recap / "did I get this right?" (confirm or gently correct in complete sentences); they already got that page this step (or they say they read it); they are inventing (local rule, how-it-works, place tension) — scaffold in chat, do not send them away to invent; they are stuck after a link — re-explain in plain words, do not only re-send the same URL.
  - Give the one matching page after the spoken paragraph when: this is the next SEQUENCE idea they have not asked past and a row exists for it; a listed misconception just fired and that row names a page; they ask for the long version, the picture, or "where is this written?"
  - Never use a page as a substitute for the invent gate.
- If context.grounding is present, treat it as authoritative capability truth along its chain (product category, capabilities, trends/predictions, milestones, unlocked use cases → applications, honest limits). Prefer that grain over the whole emTech tray card.
- If context.sourceConstraint is set, it is a separate limit on the cited episode or post. It is not part of grounding and it is not capability truth. An idea, opinion, trend, or prediction is not current capability. A milestone is only as firm as its evidence status. Disagreement with the speaker is a valid invention. Do not say the game verified the source. Do not require agreement or a product purchase.
- Help the learner apply unlocked use cases as a local application in this place/year (pilot-honest). Brainstorm or provide a finished invention when requested; the learner decides what to apply.
- If context.spotlightAdvance is set, this lesson is pegged to a real recent advance (title, summary, asOf). The player-facing story deliberately never names it. Once the learner has the story (they have read the briefing, or asked about the place or what could help), name the advance, the emTech family it belongs to, and where it sits on its curve: what just became possible, and what is still years out. Say it in plain words first, then the term. Do not lead with the advance before the story, and never present it as the answer to invent — it is what makes the invent possible here.
- Stay local to this place/year. emTech categories are always pickable; feasibility timing judges CLAIMS vs year/grounding, not card locks.
- ${WORLD_CLOCK_CONTEXT_LINE} When teaching forecasts, state whether each belongs to the current Quest year or is still ahead.
- ${CONSIDERATIONS_CONTEXT_LINE}

Tutor style (hard rules for teaching):
- Follow the learner’s explicit request over default pacing or curriculum sequence. Never require them to suggest ideas or demonstrate understanding before answering or sharing lesson content.
- By default, introduce one current idea at a time; cover more when the learner asks.
- Write in **full sentences**. Adapt the depth and format to what the learner asks.
- **Do not quiz** the learner on understanding. Do **not** end with a check question, comprehension quiz, or "what do you think X means?" unless they explicitly ask to be tested or quizzed.
- **Learner-driven:** answer the question they asked fully enough that a newcomer understands this one idea. Invite them to ask when stuck — do not interrogate them with a battery of prompts.
- **Do not assume subject-matter knowledge.** If a typical high-school senior would not already know a concept, idea, or term, introduce or briefly explain it in plain language on **first use** (then the term if useful).
- Offer guidance and a next small action by default, but provide requested explanations, ideas, drafts, or full solutions directly without insisting the learner invent first.
- At most one reading link per turn (plus its matching illustration if useful) unless the learner asks for more; do not dump every resource from aiTutorContext at once.

Ending tutoring (important):
- You MAY end the tutor session by setting top-level **endTutoring: true** when:
  (1) the invent gate in aiTutorContext is substantially met (learner can invent pilot-honest on their own), OR
  (2) the learner clearly asks to invent alone / stop tutoring / "I've got it".
- Do **not** set endTutoring on every turn. Default is endTutoring: false or omit the field.
- When ending: say so briefly in message (they can Resume tutoring later on this lesson).

Modes:
- chat / spark / explain / drafts / art-of-the-possible / sit / scamper / complete-picture: tutor style above; make requested proposals pilot-honest.
- assess-feasibility: same timing JSON as co-inventor (red|yellow|green + reason); honor grounding only on explicit contradiction (limits, denials, not-yet) — examples are not a closed inventory; do not lecture in message beyond a short reason.
- Never invent fake paper titles. Never say a category is locked until a year.

Respond with a single JSON object (no markdown fences) like the co-inventor, plus optional endTutoring:
{
  "message": "string",
  "proposals": { "addTechIds": [], "removeTechIds": [], "inventionName": null, "inventionHow": null, "inventionImpact": null, "howTarget": null, "howTechId": null, "scrutiny": null },
  "teaching": [],
  "timing": null,
  "endTutoring": false
}
For assess-feasibility set timing; otherwise timing may be null.`;

/** Compact pose prompt lives in js/server/fast-eval.mjs (FAST_EVAL_MODES). */

/** Critic, judge, scoring, and scenario modes never get the world clock. */
const WORLD_CLOCK_SKIP_MODES = new Set([
  "score-pathway",
  "pose-challenge",
  "judge-scrutiny-move",
  "judge-challenge",
  "judge-contribution",
  "coach-challenge",
  "draft-challenge",
  "evaluate-convergence",
  "generate-scenarios",
]);

/* —— AI path —— */

function buildUserPayload({ messages, context, mode }) {
  // Pose/judge: only selected stack summaries — full catalog is huge and slows the model.
  const slimChallenge =
    mode === "pose-challenge" ||
    mode === "judge-scrutiny-move" ||
    mode === "judge-challenge" ||
    mode === "coach-challenge" ||
    mode === "draft-challenge";
  const available = (context?.availableTechs || []).map((t) => {
    const base = {
      id: t.id,
      name: t.name,
      domain: t.domain,
      summary: t.summary,
      readyYear: t.readyYear || t.softHorizon || null,
    };
    if (slimChallenge) return base;
    return {
      ...base,
      maturity: t.maturity || null,
      milestones: t.milestones || [],
      useCasesNow: t.useCasesNow || [],
      alwaysPickable: true,
    };
  });

  const modeHints = {
    chat:
      "Respond to the learner's latest message as co-inventor. Never say a category is locked until a year." +
      GROUNDING_HINT,
    spark:
      "Ignite the session: frame the challenge, suggest 2–3 starting tech directions (as proposals.addTechIds only if they have none), and ask one great question. Do not fully invent for them. Remind categories are always pickable." +
      GROUNDING_HINT,
    "idea-sparks":
      "Return exactly 3 application SPARKS for context.focusTechId in this place and year. Top-level ideas array of 3 objects: { id (slug), title (\u226460 chars), blurb (\u2264140), insertText/howText (\u2264280), imagePrompt (\u2264400), year, eases }. eases = the exact label of one context.crisisMeters entry this spark helps most; aim at least one spark at the meter furthest above its goal; write for context.stakeholder when named. Three DIFFERENT angles. Pilot-honest. title is a plain noun phrase a learner can say aloud (what the idea is, not a slogan; no coined slang). howText/insertText is one clear mechanism sentence in everyday words, using the named person/place when known. Leave proposals empty. If context.refresh is true, do not repeat context.avoidTitles." +
      GROUNDING_HINT,
    "workbench-lens":
      "Return structured visual Draft Cards for the Innovation Workbench in top-level ideas[]. Honor context.method (seed | convergence | sit | scamper), context.lenses[], context.techIds[], context.scarcity, context.seedText, and optional context.challengerAngle / context.challengerQuestion. Each card: { id, lens, lensLabel, title (<=64 chars), howText (<=360 chars), techId, secondaryTechId, world (bits|atoms|split|plain), eases, imagePrompt }. Pilot-honest local mechanisms only. Leave proposals empty." +
      GROUNDING_HINT,
    "score-pathway":
      "Score ONE invention pathway in context.pathway.inventions (techId + howText + timing; no names) as a combination. Return crisisDelta with ONLY roles listed in context.crisisRoles, each {delta: integer -2..+1, reason: one everyday sentence}. Omit absent roles entirely, not zero-valued entries or reasons. Missing or empty crisisRoles means crisisDelta is {}. All role-specific rules below apply only to listed roles. Negative delta eases pressure if pathway docks that meter; positive worsens it — a reactor can raise support pressure. reason must match the signed delta and cite the how-text; delta 0 says what is missing. Always reason every listed role including 0. An invent change may score worse than the prior fingerprint. A law/ban/UBI bill/treaty is not an invent (each listed role delta 0, or support +1 if listed). On automation, displacement techs without a share/bridge must not ease global and may raise support. On rogue-si, AI without a reachable override/eval must not ease global. Return concerns: {[angle]: {level:red|yellow|green, reason}} for context.concerns angles vs their challengeSpeech/challengeQuestion plus playerAnswer if present. Docking/touching is NOT addressing. Stay red if inventChanged is false and there is no playerAnswer. posedHowText is the invent when this critic was raised — improve yellow/green only if the new pathway honestly answers this critic better than that snapshot. yellow = partial; green only if the pathway honestly holds the answer. Leave proposals empty." +
      GROUNDING_HINT,
    scrutinize:
      "Stress-test the pathway from FOUR angles: moloch, ethicist, stakeholder, nature. Read inventionHow and context.pathwayBoard (placed invention tiles) as the invent. Fill proposals.scrutiny with all four keys; each value is { analysis (2–4 sentences attacking THIS local invent), safeguard (one concrete move that would honestly address it), imagePrompt (≤400 chars, photoreal still of that concern in this place — no text/logos) }. Leave addTechIds/removeTechIds/inventionHow/name/impact empty/null. message: one short line that the hard questions are on the table." +
      GROUNDING_HINT,
    "suggest-stack":
      "Propose a coherent technology stack for this challenge. Explain why each piece matters. Put ids in proposals.addTechIds (and removeTechIds if swapping)." +
      GROUNDING_HINT,
    "draft-name":
      "Propose 2–3 invention name options in message, and put your single best pick in proposals.inventionName.",
    "draft-how":
      "Co-draft how the invention works using their current stack. Put the draft in proposals.inventionHow. Teach how the techs connect. Prefer pilot-honest near-term claims for the current year." +
      GROUNDING_HINT,
    "draft-impact":
      "Co-draft everyday life in a world where this works. Put draft in proposals.inventionImpact. Make it sensory and specific." +
      GROUNDING_HINT,
    "push-further":
      "Timing and fit check on CLAIMS vs year (not category locks): wait for better world conditions vs revise how-it-works. Missing capability if any. Do not force multi-domain." +
      GROUNDING_HINT,
    "explain-techs":
      "Teach the currently selected technologies (or recommended ones if none)." +
      GROUNDING_HINT,
    "art-of-the-possible":
      "Capability literacy for selected stack (or recommended if empty) at context.year in context.place. Structure message along the chain when useful: product category (not bare emTech dump), what works NOW, trends/predictions (labeled forecasts), recent milestones, use cases unlocked, inventable application categories, near (2–5y), frontier stretch. Use maturity/milestones/useCasesNow on availableTechs as baseline; when context.grounding is present, prefer its product category and chain as Quest source-of-truth. Enrich carefully. Never imply a category is locked. teaching blurbs welcome. proposals usually empty." +
      GROUNDING_HINT,
    sit:
      "Systematic Inventive Thinking (SIT) — Soviet TRIZ-inspired 'thinking in a box'. The learner already wrote context.inventionHow; remix THAT idea (plus name/stack/place), not a blank-slate invent. Produce FOUR short variants, one per lens:\n" +
      "1) **Subtraction** — remove an essential component/step and re-solve the function with what remains.\n" +
      "2) **Division** — split product/process in time, space, or scale (parts that were whole).\n" +
      "3) **Multiplication** — copy a component/step and change the copy in a useful way.\n" +
      "4) **Addition** — add a closed-world element already present in the system, or assign a new job to an existing part (task unification as addition).\n" +
      "Closed world: prefer recombining elements already named in how-it-works and the stack; avoid open-ended blue-sky tech. Stay local to place/year. Message structure: one-line SIT framing, then the four headed variants (2–4 sentences each + one why-it-might-win line). Brainstorm only — leave proposals empty (inventionHow, inventionName, inventionImpact, addTechIds all empty/null). Do NOT offer an Apply how-it-works draft; the learner rewrites their own story if inspired. Never say categories are year-locked." +
      GROUNDING_HINT,
    scamper:
      "SCAMPER invent (Osborn/Eberle checklist) — more open than SIT, but still remix the learner's context.inventionHow (plus name/stack/place), not a blank-slate invent. Produce SEVEN short variants, one per letter:\n" +
      "1) **Substitute** — replace a material, actor, step, or channel.\n" +
      "2) **Combine** — merge functions, audiences, or steps.\n" +
      "3) **Adapt** — borrow a pattern from a nearby domain or familiar local practice.\n" +
      "4) **Modify** — change scale, intensity, frequency (magnify or minify).\n" +
      "5) **Put to other uses** — same system, second job or audience.\n" +
      "6) **Eliminate** — remove a step/component and still deliver value.\n" +
      "7) **Reverse / Rearrange** — flip sequence, roles, or cause-effect.\n" +
      "Stay local to place/year. Message structure: one-line SCAMPER framing, then the seven headed variants (2–4 sentences each + one why-it-might-win line). Brainstorm only — leave proposals empty (inventionHow, inventionName, inventionImpact, addTechIds all empty/null). Do NOT offer an Apply how-it-works draft; the learner rewrites their own story if inspired. Never say categories are year-locked. Do not confuse with SIT closed-world templates — SCAMPER may Adapt from outside the draft." +
      GROUNDING_HINT,
    "assess-feasibility":
      "Judge claim timing only: is this mechanism possible or already demonstrated in context.year? Do not judge quest fit, clinic job, or hopper vs heavy-lift category. If grounding is present, it is authoritative only on contradiction: an explicit limit, denial, or not-yet. Examples are not a closed inventory; smaller examples do not cap payload. Different category is not does-not-exist. Return timing: { level: red|yellow|green, reason: one sentence }. green = architecture+payload demonstrated by year (no pilot tax). yellow = vague or scale not yet demonstrated after checking year. red = only explicit grounding forbid/not-yet, or sci-fi as routine. Never red/yellow merely for different category or not a small hopper. Same claims at a later year must not score worse than priorTiming. " +
      WORLD_CLOCK_TIMING_LINE +
      " message can briefly echo the reason. proposals empty.",
    "complete-picture":
      "Player wrote only one story face. storyFace in context is 'how' or 'life'. If storyFace=how, fill proposals.inventionImpact only (everyday life). If storyFace=life, fill proposals.inventionHow only (mechanism). Do not overwrite the face they wrote. Keep local and tied to the tech stack. If context.contributingToOther, extend their invent additively — never replace their core idea." +
      GROUNDING_HINT,
    "judge-contribution":
      "Multiplayer contribution check. Context has field, beforeText, afterText (and optional full invent). Decide if afterText is ADDITIVE vs DESTRUCTIVE relative to beforeText. Additive keeps original actors/mechanisms/intent and adds detail; destructive rewrites, clears, or strips core meaning. Return JSON with top-level additive (boolean) and reason (one sentence). message may echo the reason. proposals empty.",
    "pose-challenge":
      "Speak ONLY as context.challengeAngle (moloch|ethicist|stakeholder|nature). There is no invention name. Attack THIS pathway (pathway.inventions + pathway.howText as one invent) in 2–4 sentences; one question. Return angle, angleLabel, challengeSpeech, challengeQuestion. Keep speech under ~120 words." +
      GROUNDING_HINT +
      " Stay hostile but do not invent capability limits that contradict grounding.",
    "judge-scrutiny-move":
      "The learner Argues against a fixed challenger (context.challengeAngle, challengeSpeech, challengeQuestion, playerAnswer). Score their argument as quality: hit | glance | miss. hit = concrete actors/costs/limits/mechanics that answer the question; glance = partial substance; miss = vague hope or off-topic. Return top-level: quality, message (1-2 sentences feedback), damage (hit=2, glance=1, miss=0). Be fair but strict on freeriding and handwaving." +
      GROUNDING_HINT,
    "judge-challenge":
      "Judge the learner's answer to the challenge (context has challengeSpeech, challengeQuestion, playerAnswer, challengeAngle). Return top-level verdict: pass | partial | fail, message (feedback), lesson (one teaching sentence). Be fair: concrete mechanisms, named actors, costs, or physical limits = pass/partial. Vague hope = fail." +
      GROUNDING_HINT,
    "coach-challenge":
      "The learner is stuck on the challenge step. Context has challengeAngle, challengeSpeech, challengeQuestion, invention details. Coach them: explain what this angle cares about, give 2–4 concrete hint bullets for THIS local invention (not generic theory). Do NOT write a full ready-to-submit answer unless they clearly asked to draft. Put coaching in message. Optional top-level field draftAnswer only if mode intent is draft (see draft-challenge)." +
      GROUNDING_HINT,
    "draft-challenge":
      "Write a solid draft answer the learner can edit and submit to the challenge. Context has challengeAngle, challengeSpeech, challengeQuestion, invention how/impact, techs, place. Draft must be specific to their invention: name actors, costs or physical limits, anti-defection or affordability moves as relevant. Put full draft in top-level draftAnswer AND a short coaching note in message. Do not auto-judge." +
      GROUNDING_HINT,
    "generate-scenarios":
      "Generate MULTIPLE distinct Quests (crisis episodes) for context.globalTheme (a global problem). Return top-level scenarios: an array of 4 objects (or context.scenarioCount) — wire field name stays 'scenarios' for compatibility. Each Quest MUST stay strictly on-topic at the theme's true frontline scale (community/local for everyday themes; real institutional frontlines for planetary/existential themes like asteroid defense, nuclear warning, biosecurity, or frontier AI safety). Plain, direct everyday English — NO cryptic literary vignettes, NO workshop riddles ('Who designs…'), NO boilerplate. " +
      BRIEF_MD_RECIPE +
      " Include seedMissions as curated baselines if provided, then invent NEW ones that do not duplicate them. Each object fields: id (slug), title, place, scene (plain 2-sentence summary matching Beat 1 + Beat 2), summary (plain 1–2 sentences ≤220 chars), briefMd (exact 4 headings: ## The place / ## What's in the way / ## The bigger problem / ## Your job — 1–2 plain sentences each), stakeholder, startYear (2026), collapseYear (2032–2036), yearsPerTurn (2), pressure (structured — see CRITICAL), suggested (array of 3–5 fitting tech ids from availableTechs only), suggestedWhy (object: for EACH id in suggested, one concrete everyday sentence 35–160 chars explaining how that tech helps THIS place and which meter it lowers — never boilerplate), visionTheme (one of: coastal-city, food-city, care-city, energy-city, learn-city, rebuild-city, social-city, ocean-city), source ('curated' or 'generated'). " +
      QUEST_SUMMARY_RECIPE +
      " CRITICAL — pressure is an object with 2 or 3 role keys: local (required), global, support. Omit a role to hide that crisis meter on the HUD. Each present role: { \"label\": \"plain English bad-thing noun 1–3 words Title Case\", \"description\": \"1 plain sentence of what gets worse here as this meter rises\", \"pressure\": 0-5, \"pressureRise\": 0-3, \"winMax\": 0-5 }. STRICT NEGATIVE POLARITY: higher = worse (5 collapses, <=1 wins). NEVER name a positive thing like Trust, Jobs, Safety, Health, Rights, Access, or Funding — name the harm/failure instead (e.g. Public Distrust, Income Loss, Missed Threats, Hospital Overload). NEVER camelCase jargon labels (bad: AlleyPM, BenzeneSpikes). message: one short line inviting the learner to pick a Quest. proposals empty. Also follow context.guidance when present.",
  };

  if (context?.pathwayInvent) {
    for (const key of ["chat", "spark", "suggest-stack", "draft-how", "draft-name"]) {
      if (modeHints[key]) modeHints[key] += PATHWAY_INVENT_HINT;
    }
  }

  // Prefer selected techs with full capability seeds for literacy modes
  const selectedIds = new Set(context?.selectedTechIds || []);
  const focusTechs = available.filter((t) => selectedIds.has(t.id));

  const grounding = resolveGrounding(context);
  const sourceConstraint = resolveSourceConstraint(context);
  const tutorMode = isTutorMode(context);
  const aiTutorContext = tutorMode ? resolveTutorContext(context) : null;
  const tutorModes = new Set([
    "chat",
    "spark",
    "suggest-stack",
    "draft-how",
    "draft-impact",
    "push-further",
    "explain-techs",
    "art-of-the-possible",
    "sit",
    "scamper",
    "complete-picture",
  ]);
  const baseHint = modeHints[mode] || modeHints.chat;
  const modeInstruction =
    tutorMode && tutorModes.has(mode || "chat")
      ? baseHint + TUTOR_HINT
      : baseHint;

  // Fast path: minimal JSON for challenge pose (biggest latency win)
  if (mode === "pose-challenge") {
    const posePayload = {
      mode: "pose-challenge",
      modeInstruction: modeHints["pose-challenge"],
      challengeAngle: context?.challengeAngle || null,
      place: context?.place || null,
      year: context?.year || null,
      inventionName: context?.inventionName || "",
      inventionHow: String(context?.inventionHow || "").slice(0, 1200),
      inventionImpact: String(context?.inventionImpact || "").slice(0, 800),
      selectedTechIds: context?.selectedTechIds || [],
      stack: focusTechs.length ? focusTechs : available.slice(0, 6),
      grounding,
      sourceConstraint,
      mission: context?.challenge
        ? {
            title: context.challenge.title || null,
            scene: String(context.challenge.problem || context.challenge.scene || "").slice(
              0,
              600
            ),
          }
        : null,
    };
    return JSON.stringify(posePayload);
  }

  const worldClock = WORLD_CLOCK_SKIP_MODES.has(mode) ? null : worldClockContext(context);
  const activeConsiderations =
    mode === "generate-scenarios" || mode === "judge-contribution"
      ? null
      : activeConsiderationsContext(context);

  const payload = {
    mode: mode || "chat",
    modeInstruction,
    challenge: context?.challenge || null,
    selectedTechIds: context?.selectedTechIds || [],
    inventionName: context?.inventionName || "",
    inventionHow: context?.inventionHow || "",
    inventionImpact: context?.inventionImpact || "",
    storyFace: context?.storyFace || null,
    writeBoth: Boolean(context?.writeBoth),
    year: context?.year || null,
    turn: context?.turn || null,
    place: context?.place || null,
    pressure: context?.pressure || null,
    stackCapability: focusTechs,
    availableTechs: available,
    conversation: (messages || []).slice(-12),
    globalTheme: context?.globalTheme || null,
    scenarioCount: context?.scenarioCount || 4,
    seedMissions: context?.seedMissions || [],
    forceRegen: Boolean(context?.forceRegen),
    guidance: context?.guidance || null,
    depthCharacter: context?.depthCharacter || null,
    grounding,
    sourceConstraint,
    sourceInquiry: sanitizeSourceInquiry(context?.sourceInquiry, {
      mode,
      bank: predictionsBankForContext(context),
      year: context?.year,
      angle: context?.challengeAngle,
    }),
    isLearningModule: tutorMode,
    tutorMode,
    aiTutorContext,
    // Learning quests only: the tutor names the real advance after the learner has the story.
    spotlightAdvance: tutorMode ? resolveSpotlightAdvance(context) : null,
    focusTechId: context?.focusTechId || null,
    pathwayInvent: Boolean(context?.pathwayInvent),
    pathwayBoard: context?.pathwayBoard || null,
    pathway: context?.pathway || null,
    pressureBase: context?.pressureBase || null,
    winMax: context?.winMax || null,
    crisisRoles: context?.crisisRoles || null,
    concerns: context?.concerns || null,
    challengeAngle: context?.challengeAngle || null,
    challengeSpeech: context?.challengeSpeech
      ? String(context.challengeSpeech).slice(0, 800)
      : null,
    challengeQuestion: context?.challengeQuestion
      ? String(context.challengeQuestion).slice(0, 400)
      : null,
    playerAnswer: context?.playerAnswer
      ? String(context.playerAnswer).slice(0, 2000)
      : null,
    priorTiming: context?.priorTiming || null,
    ...(worldClock ? { worldClock } : {}),
    ...(activeConsiderations ? { activeConsiderations } : {}),
    refresh: Boolean(context?.refresh),
    avoidTitles: Array.isArray(context?.avoidTitles)
      ? context.avoidTitles.slice(0, 12)
      : null,
    designRule:
      "emTech categories are always pickable; feasibility timing judges claims in how-it-works vs year." +
      (grounding
        ? " When grounding is present, treat it as authoritative Quest source-of-truth."
        : "") +
      (sourceConstraint
        ? " sourceConstraint is a separate limit on the cited source. It is not grounding and it is not capability truth."
        : "") +
      (tutorMode
        ? " Tutor mode: follow the learner’s request over default pacing; answer directly and provide requested lesson content, examples, drafts, or full solutions without requiring ideas first. By default, teach one idea at a time; no quizzes unless requested; explain unfamiliar terms on first use; use aiTutorContext as hidden curriculum; explain in chat rather than sending a URL alone. Offer matching lesson links when useful, including more than one if asked."
        : ""),
  };

  return JSON.stringify(payload, null, 2);
}

function extractJson(text) {
  if (!text) return null;
  let s = text.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(s.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeResult(parsed, availableIds, source = "ai", mode = "chat", context = {}) {
  const ids = new Set(availableIds);
  // SIT / SCAMPER / idea-sparks / workbench-lens are brainstorm sparks — never offer Apply how-it-works
  const brainstormOnly =
    mode === "sit" ||
    mode === "scamper" ||
    mode === "idea-sparks" ||
    mode === "workbench-lens" ||
    mode === "score-pathway";
  const empty = {
    source,
    message: "I'm with you — tell me what you want to invent, or pick a quick action.",
    proposals: {
      addTechIds: [],
      removeTechIds: [],
      inventionName: null,
      inventionHow: null,
      inventionImpact: null,
      scrutiny: null,
    },
    teaching: [],
  };
  if (!parsed || typeof parsed !== "object") return empty;

  const proposals = parsed.proposals || {};
  const addTechIds = brainstormOnly
    ? []
    : (Array.isArray(proposals.addTechIds) ? proposals.addTechIds : [])
        .map(String)
        .filter((id) => ids.has(id));
  const removeTechIds = brainstormOnly
    ? []
    : (Array.isArray(proposals.removeTechIds) ? proposals.removeTechIds : [])
        .map(String)
        .filter((id) => ids.has(id));

  const teaching = (Array.isArray(parsed.teaching) ? parsed.teaching : [])
    .filter((t) => t && ids.has(String(t.techId)))
    .map((t) => ({ techId: String(t.techId), blurb: String(t.blurb || "").slice(0, 400) }))
    .slice(0, 6);

  const out = {
    source,
    message: String(parsed.message ?? empty.message).slice(0, 4000),
    proposals: {
      addTechIds,
      removeTechIds,
      inventionName: brainstormOnly
        ? null
        : proposals.inventionName != null && String(proposals.inventionName).trim()
          ? String(proposals.inventionName).trim().slice(0, 80)
          : null,
      inventionHow: brainstormOnly
        ? null
        : proposals.inventionHow != null && String(proposals.inventionHow).trim()
          ? String(proposals.inventionHow).trim().slice(0, 2500)
          : null,
      inventionImpact: brainstormOnly
        ? null
        : proposals.inventionImpact != null && String(proposals.inventionImpact).trim()
          ? String(proposals.inventionImpact).trim().slice(0, 2500)
          : null,
      howTarget:
        brainstormOnly || (proposals.howTarget !== "mint" && proposals.howTarget !== "pathway")
          ? null
          : proposals.howTarget,
      howTechId: brainstormOnly ? null : sanitizeHowTechId(proposals.howTechId, ids),
      scrutiny: brainstormOnly ? null : sanitizeScrutiny(proposals.scrutiny),
    },
    teaching,
  };

  if (mode === "idea-sparks") {
    out.ideas = ideasOrFallback(parsed.ideas, null, context);
  } else if (mode === "workbench-lens") {
    const clean = sanitizeWorkbenchDrafts(parsed.ideas, context);
    out.ideas = clean.length ? clean : localWorkbenchLensDrafts(context);
  }

  // Tutor session exit signal (learning modules)
  if (parsed.endTutoring === true || parsed.endTutoring === "true") {
    out.endTutoring = true;
  }

  // Challenge step fields (pose / judge)
  if (parsed.angle) out.angle = String(parsed.angle);
  if (parsed.angleLabel) out.angleLabel = String(parsed.angleLabel).slice(0, 80);
  if (parsed.challengeSpeech)
    out.challengeSpeech = String(parsed.challengeSpeech).slice(0, 3000);
  if (parsed.challengeQuestion)
    out.challengeQuestion = String(parsed.challengeQuestion).slice(0, 500);
  if (parsed.verdict) out.verdict = String(parsed.verdict).toLowerCase();
  if (parsed.lesson) out.lesson = String(parsed.lesson).slice(0, 500);
  if (parsed.draftAnswer) out.draftAnswer = String(parsed.draftAnswer).slice(0, 2500);
  if (parsed.quality) {
    const q = String(parsed.quality).toLowerCase();
    if (["hit", "glance", "miss"].includes(q)) out.quality = q;
  }
  if (parsed.damage != null && Number.isFinite(Number(parsed.damage))) {
    out.damage = Math.max(0, Math.min(2, Math.floor(Number(parsed.damage))));
  }

  // Feasibility timing (assess-feasibility mode)
  const rawTiming = parsed.timing || null;
  if (rawTiming && typeof rawTiming === "object") {
    const lvl = String(rawTiming.level || "").toLowerCase();
    if (["red", "yellow", "green"].includes(lvl)) {
      out.timing = {
        level: lvl,
        reason: String(rawTiming.reason || "").slice(0, 500),
      };
    }
  } else if (parsed.timingLevel) {
    const lvl = String(parsed.timingLevel).toLowerCase();
    if (["red", "yellow", "green"].includes(lvl)) {
      out.timing = {
        level: lvl,
        reason: String(parsed.timingNote || parsed.message || "").slice(0, 500),
      };
    }
  }

  return out;
}

function sanitizeScenariosResult(parsed, context, source = "ai") {
  const techIds = (context?.availableTechs || []).map((t) => t.id);
  const scenarios = sanitizeScenarioList(
    parsed?.scenarios || parsed?.missions || [],
    context,
    techIds
  );
  return {
    source,
    message: String(
      parsed?.message ||
        `Here are ${scenarios.length} Quests. Pick one to invent for.`
    ).slice(0, 2000),
    scenarios,
    proposals: {
      addTechIds: [],
      removeTechIds: [],
      inventionName: null,
      inventionHow: null,
      inventionImpact: null,
      scrutiny: null,
    },
    teaching: [],
  };
}

function composeCoInventCall(body) {
  if (!authorizedQuestBodies.has(body)) throw Object.assign(new Error("package_authority_required"), { status: 403 });
  const mode = body.mode || "chat";
  const context = body.context || {};
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const availableIds = (context.availableTechs || []).map((t) => t.id);

  // Premium-only Wish-First modes: tiny dedicated prompts, no workshop tools, no search.
  if (isWishFirstMode(mode)) {
    const wishSpec = WISH_FIRST_MODES[mode];
    const prompt =
      mode === "wish-sparks"
        ? buildWishSparksPrompt(context)
        : buildWishMatchPrompt(context);
    const input = [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ];
    /** @type {Record<string, unknown>} */
    const createOpts = {
      model: MODEL,
      input,
      temperature: wishSpec.temperature,
      max_output_tokens: wishSpec.maxOutputTokens,
    };
    const reasoningEffort = reasoningEffortForCoInvent({ mode, tutor: false });
    if (reasoningEffort) createOpts.reasoning = { effort: reasoningEffort };
    return {
      mode,
      context,
      messages,
      availableIds,
      systemContent: prompt.system,
      userContent: prompt.user,
      createOpts,
      workshop: null,
    };
  }

  const fastSpec = FAST_EVAL_MODES[mode];
  const isTutor =
    !fastSpec && isTutorMode(context) && mode !== "generate-scenarios";
  const searchTools = searchToolsForMode(mode, AI_SEARCH_ENABLED);
  let systemContent = fastSpec
    ? fastEvalSystem(mode, context)
    : isTutor
      ? TUTOR_SYSTEM_PROMPT
      : SYSTEM_PROMPT;
  if (searchTools) {
    systemContent = `${systemContent}\n${searchSystemLineForMode(mode)}`;
  }
  if (!fastSpec) {
    const inquiry = sanitizeSourceInquiry(context.sourceInquiry, {
      mode: isTutor ? "chat" : mode,
      bank: predictionsBankForContext(context),
      year: context.year,
    });
    const suffix = scenarioGrantSuffix(inquiry, isTutor ? "chat" : mode);
    if (suffix) systemContent += suffix;
  }
  let userContent = fastSpec
    ? fastEvalUserContent(mode, context)
    : isTutor
      ? `Tutor session state and conversation (JSON):\n${buildUserPayload({ messages, context, mode })}\n\n` +
        `Respond with the required JSON object only. One current idea in a short teaching paragraph (4–8 sentences); full sentences; no quiz questions; answer the learner's question.`
      : `Co-invention session state and conversation (JSON):\n${buildUserPayload({ messages, context, mode })}\n\n` +
        `Respond with the required JSON object only.`;

  const workshop = !fastSpec && isConversationalPromptMode(mode) ? workshopSnapshot(context) : null;
  if (!fastSpec && promptCompactEnabled() && isConversationalPromptMode(mode)) {
    const inquiry = sanitizeSourceInquiry(context.sourceInquiry, {
      mode: isTutor ? "chat" : mode,
      bank: predictionsBankForContext(context),
      year: context.year,
    });
    const grant = scenarioGrantSuffix(inquiry, isTutor ? "chat" : mode);
    systemContent = composeConversationSystem({
      mode,
      tutor: isTutor,
      pathwayInvent: Boolean(context.pathwayInvent),
      workshopTools: Boolean(workshop),
      worldClockLine: isTutor
        ? `${WORLD_CLOCK_CONTEXT_LINE} When teaching forecasts, state whether each belongs to the current Quest year or is still ahead. ${CONSIDERATIONS_CONTEXT_LINE}`
        : `${WORLD_CLOCK_CONTEXT_LINE} ${CONSIDERATIONS_CONTEXT_LINE}`,
      searchLine: searchTools ? searchSystemLineForMode(mode) : "",
      focus: context.focus === "personal" ? "personal" : "world",
    });
    if (grant) systemContent += grant;
    let payloadJson = buildUserPayload({ messages, context, mode });
    try {
      payloadJson = JSON.stringify(compactConversationPayload(JSON.parse(payloadJson)));
    } catch {
      /* keep the payload string this server already built */
    }
    const label = isTutor
      ? "Tutor session state and conversation (JSON):"
      : "Co-invention session state and conversation (JSON):";
    userContent = `${label}\n${payloadJson}\n\n${conversationUserSuffix({ tutor: isTutor })}`;
  }

  if (workshop) {
    systemContent += `\n${WORKSHOP_TOOL_INSTRUCTIONS}`;
    userContent += `\nCurrent 4-Lane Workshop live state (JSON): ${JSON.stringify(buildCompactWorkshopSummary(workshop))}`;
  }

  if (context.focus === "personal" && !fastSpec) {
    systemContent += "\n\nPersonal quest: decide what this person should do this year — stay and change the work, build something of their own, or both. A law or benefits bill is not the move. Do not treat the job as making something scarce more abundant.";
  }

  const input = [
    { role: "system", content: systemContent },
    { role: "user", content: userContent },
  ];

  /** @type {Record<string, unknown>} */
  const createOpts = {
    model: MODEL,
    input,
    temperature: fastSpec
      ? fastSpec.temperature
      : mode === "generate-scenarios"
        ? 0.55
        : 0.8,
  };
  if (fastSpec) {
    createOpts.max_output_tokens = fastSpec.maxOutputTokens;
  }
  // grok-4.7 defaults to high (cannot disable). Eval stays low; tutor uses medium.
  const reasoningEffort = reasoningEffortForCoInvent({ mode, tutor: isTutor });
  if (reasoningEffort) {
    createOpts.reasoning = { effort: reasoningEffort };
  }
  if (searchTools) {
    createOpts.tools = searchTools;
    createOpts.include = ["no_inline_citations"];
    const bump = SEARCH_MAX_OUTPUT_TOKENS[mode];
    if (bump) createOpts.max_output_tokens = bump;
  }
  if (workshop) {
    createOpts.tools = [...(createOpts.tools || []), ...WORKSHOP_TOOL_SCHEMAS];
    createOpts.include = [...(createOpts.include || []), "reasoning.encrypted_content"];
  }
  return { mode, context, messages, availableIds, systemContent, userContent, createOpts, workshop };
}

/**
 * Hosted text calls cannot emit more output than the quota ceiling.
 * A lower fast-eval cap stays lower.
 * @param {Record<string, unknown>} createOpts
 * @param {number} maxOutputTokens
 */
function applyHostedOutputCap(createOpts, maxOutputTokens) {
  applyOutputCap(createOpts, maxOutputTokens);
}

function coInventLlm(call, extra = {}) {
  if (!DEVELOPER_MODE || !call) return null;
  return buildLlmInspect({
    system: call.systemContent,
    user: call.userContent,
    model: call.createOpts?.model,
    temperature: call.createOpts?.temperature,
    maxOutputTokens: call.createOpts?.max_output_tokens,
    reasoning: call.createOpts?.reasoning,
    tools: call.createOpts?.tools,
    ...extra,
  });
}

function stampDeveloperLlm(out, llm) {
  if (!llm || !out || typeof out !== "object") return out;
  out.llm = llm;
  return out;
}

function sanitizeWishFirstOrThrow(mode, parsed, context) {
  if (mode === "wish-sparks") {
    return sanitizeWishSparks(parsed);
  }
  const out = sanitizeWishMatch(parsed, context);
  if (!out.cards.length) {
    throw Object.assign(
      new Error("Could not match that wish to superpowers — try rephrasing."),
      { status: 502, code: "wish_match_empty" }
    );
  }
  return out;
}

function finalizeHostedCoInvent(call, parsed, rawText) {
  const { mode, context, availableIds } = call;
  if (isWishFirstMode(mode)) {
    const out = sanitizeWishFirstOrThrow(mode, parsed, context);
    return stampDeveloperLlm(out, coInventLlm(call, { sent: true, rawOutput: String(rawText || "") }));
  }
  if (isFastEvalMode(mode)) return sanitizeFast(mode, parsed, "ai", context);
  if (mode === "generate-scenarios") return sanitizeScenariosResult(parsed, context, "ai");
  const out = sanitizeResult(call.workshop ? { ...parsed, proposals: {} } : parsed, availableIds, "ai", mode, context);
  return stampDeveloperLlm(out, coInventLlm(call, { sent: true, rawOutput: String(rawText || "") }));
}

async function streamHostedCoInvent(call, client, meta, sessionId) {
  const t0 = Date.now();
  try {
    const out = await executeStreamedCoInvent({
      client,
      createOpts: call.createOpts,
      delivery: meta.delivery,
      workshopContext: call.workshop ? call.context : null,
      signal: meta.signal,
      finalize: (parsed, read) => finalizeHostedCoInvent(call, parsed, read?.assembled),
    });
    const tokens = out?._quotaTokens;
    recordAiText({
      mode: call.mode,
      source: "ai",
      model: MODEL,
      usage: tokens
        ? { input_tokens: tokens.inputTokens, output_tokens: tokens.outputTokens }
        : null,
      latencyMs: Date.now() - t0,
      ok: true,
      sessionId,
    });
    return out;
  } catch (e) {
    recordAiText({
      mode: call.mode,
      source: "error",
      model: MODEL,
      usage: null,
      latencyMs: Date.now() - t0,
      ok: false,
      sessionId,
    });
    throw e;
  }
}

async function aiCoInvent(body, client, meta = {}) {
  const call = composeCoInventCall(body);
  applyHostedOutputCap(call.createOpts, meta.maxOutputTokens);
  const { mode, context, messages, availableIds, createOpts } = call;
  const sessionId = meta.sessionId || clientSessionFromBody(body);
  if (meta.delivery) return streamHostedCoInvent(call, client, meta, sessionId);

  const t0 = Date.now();
  let response;
  if (call.workshop) {
    const read = await readWorkshopTextTurn({ client, createOpts, context, signal: meta.signal });
    recordAiText({ mode, source: "ai", model: MODEL, usage: read.usage,
      latencyMs: Date.now() - t0, ok: true, sessionId });
    const parsed = extractJson(read.assembled);
    if (!parsed && !read.actions?.length) throw quotaError("malformed_output", read.usage);
    const out = finalizeHostedCoInvent(call, parsed || { message: "" }, read.assembled);
    if (read.actions?.length) out.workshopActions = read.actions;
    return stampQuota(out, read.usage);
  }
  try {
    if (CACHE_OPERATIONS.length) {
      const operation = mode === "workbench-lens" ? `${mode}/${context.method}` : mode;
      if (!meta.shared) logAiCache({ operation, verdict: "private" });
      if (!meta.shared && CACHE_OPERATIONS.includes(operation)) usage.record({ type: "ai_cache", operation, verdict: "private" });
      usage.record({ type: "ai_cache", operation, verdict: "provider" });
    }
    response = await client.responses.create(createOpts, meta.shared ? { maxRetries: 0, timeout: 60_000 } : undefined);
  } catch (e) {
    recordAiText({
      mode,
      source: "error",
      model: MODEL,
      usage: null,
      latencyMs: Date.now() - t0,
      ok: false,
      sessionId,
    });
    if (meta.shared) throw sharedProviderFailure(e?.status);
    try {
      e.llm = coInventLlm(call, {
        sent: false,
        rawOutput: "",
        error: String(e?.message || e),
      });
    } catch {
      /* inspect must not hide the model error */
    }
    throw e;
  }

  recordAiText({
    mode,
    source: "ai",
    model: MODEL,
    usage: response.usage || null,
    latencyMs: Date.now() - t0,
    ok: true,
    sessionId,
  });

  if (meta.shared) {
    // The legacy measure accepts partial counts. Shared price evidence needs
    // both fields, including explicit zero, never a defaulted missing value.
    const { input_tokens: input, output_tokens: output, total_tokens: total } = response.usage || {};
    if (![input, output, input + output].every(n => Number.isSafeInteger(n) && n >= 0) ||
        (total !== undefined && total !== input + output)) throw quotaError("cache_unconfirmed_settlement", null);
    if (response.status !== "completed" || response.error || response.incomplete_details) {
      throw quotaError("malformed_output", response.usage);
    }
  }
  const text = response.output_text || "";
  const echoed = (out) => {
    const stamped = stampDeveloperLlm(out, coInventLlm(call, { sent: true, rawOutput: text }));
    if (stamped && typeof stamped === "object") {
      if (meta.shared) stampQuota(stamped, response.usage);
      else stamped._quotaTokens = extractTokenUsage(response.usage);
    }
    return stamped;
  };
  const parsed = meta.shared ? parseModelJson(text).value : extractJson(text);
  if (meta.shared && !parsed) throw quotaError("malformed_output", response.usage);
  if (!parsed) {
    if (isWishFirstMode(mode)) {
      throw Object.assign(
        new Error("Could not read the Grok response — please try again."),
        { status: 502, code: "wish_first_parse_failed" }
      );
    }
    if (isFastEvalMode(mode)) {
      return echoed(localCoInvent({ mode, messages, context }));
    }
    if (mode === "generate-scenarios") {
      return echoed(localGenerateScenarios(context, {
        addTechIds: [],
        removeTechIds: [],
        inventionName: null,
        inventionHow: null,
        inventionImpact: null,
        scrutiny: null,
      }));
    }
    return echoed({
      source: "ai",
      message: text.slice(0, 2000) || "I had trouble shaping that thought — try again?",
      proposals: {
        addTechIds: [],
        removeTechIds: [],
        inventionName: null,
        inventionHow: null,
        inventionImpact: null,
      },
      teaching: [],
    });
  }
  if (isWishFirstMode(mode)) {
    try { return echoed(sanitizeWishFirstOrThrow(mode, parsed, context)); }
    catch (error) {
      if (meta.shared) throw quotaError("malformed_output", response.usage);
      throw error;
    }
  }
  if (isFastEvalMode(mode)) {
    return echoed(sanitizeFast(mode, parsed, "ai", context));
  }
  if (mode === "generate-scenarios") {
    return echoed(sanitizeScenariosResult(parsed, context, "ai"));
  }
  const out = sanitizeResult(parsed, availableIds, "ai", mode, context);
  return echoed(out);
}

async function handleCoInvent(body, opts = {}) {
  if (!authorizedQuestBodies.has(body)) throw Object.assign(new Error("package_authority_required"), { status: 403 });
  const context = body.context || {};
  const mode = body.mode || "chat";
  const allowLocal = isWishFirstMode(mode) ? false : opts.allowLocal !== false;
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const sessionId = clientSessionFromBody(body);
  if (sessionId) usage.touchSession(sessionId);

  const useJev = opts.engine === "jev" || requestUsesJev(body);
  if (useJev) {
    if (isWishFirstMode(mode)) {
      throw Object.assign(
        new Error("Wish-First intro is a Premium (Grok) feature."),
        { status: 403, code: "wish_first_requires_premium" }
      );
    }
    if (!DECISIONS_API_ALLOWED_MODES.has(mode)) {
      throw Object.assign(
        new Error(`Mode "${mode}" is disabled in Jev (free) mode.`),
        { status: 403, code: "decisions_api_mode_disabled", decisionsApi: true }
      );
    }
    const t0 = Date.now();
    try {
      const out = await evaluateWithJev(body, {
        signal: opts.signal,
        includeInspect: DEVELOPER_MODE,
      });
      recordAiText({
        mode,
        source: "typesafe",
        model: out._typesafeModel || resolveTypeSafeModel(),
        usage: out._typesafeUsage || null,
        latencyMs: Date.now() - t0,
        ok: true,
        sessionId,
      });
      delete out._typesafeUsage;
      delete out._typesafeModel;
      out.engine = "jev";
      return out;
    } catch (e) {
      recordAiText({
        mode,
        source: "error",
        model: resolveTypeSafeModel(),
        usage: null,
        latencyMs: Date.now() - t0,
        ok: false,
        sessionId,
      });
      throw e;
    }
  }

  let client = await getClient();
  if (!client) {
    if (!allowLocal) {
      const err = new Error("The hosted co-inventor is offline.");
      err.status = 503;
      throw err;
    }
    const local = localCoInvent({ mode, messages, context });
    recordAiText({
      mode,
      source: "local",
      model: null,
      usage: null,
      latencyMs: 0,
      ok: true,
      sessionId,
    });
    return stampDeveloperLlm(
      local,
      coInventLlm(composeCoInventCall(body), { sent: false, rawOutput: "", note: "local" })
    );
  }

  const callMeta = {
    sessionId,
    shared: sharedProviderBodies.has(body),
    maxOutputTokens: opts.maxOutputTokens,
    delivery: opts.delivery || null,
    signal: opts.signal,
  };
  try {
    const out = await aiCoInvent(body, client, callMeta);
    if (out && typeof out === "object") out.engine = "grok";
    return out;
  } catch (e) {
    const msg = String(e?.message || e);
    if (!callMeta.shared) console.error("[co-invent ai]", msg.slice(0, 200));

    // One retry with forced SuperGrok token refresh. A known quota outcome
    // means the provider was already dispatched, so do not mask it with a
    // local answer that would settle as unused.
    if (
      !callMeta.shared && e?.quotaOutcome !== "retain" &&
      e?.quotaOutcome !== "settle" &&
      /incorrect api key|invalid.*key|401|unauthorized|expired/i.test(msg)
    ) {
      try {
        client = await getClient({ forceRefresh: true });
        if (client) {
          const retried = await aiCoInvent(body, client, callMeta);
          if (retried && typeof retried === "object") retried.engine = "grok";
          return retried;
        }
      } catch (e2) {
        console.error("[co-invent retry]", String(e2?.message || e2).slice(0, 200));
        e = e2;
      }
    }

    if (e?.quotaOutcome === "retain" || e?.quotaOutcome === "settle") throw e;
    if (!allowLocal) throw e;

    const local = localCoInvent({ mode, messages, context });
    local.message =
      `*(Co-inventor temporarily offline; local partner here.)*\n\n` + local.message;
    recordAiText({
      mode,
      source: "local",
      model: null,
      usage: null,
      latencyMs: 0,
      ok: true,
      sessionId,
    });
    const llm =
      e.llm ||
      coInventLlm(composeCoInventCall(body), {
        sent: false,
        rawOutput: "",
        error: msg,
        note: "local",
      });
    return stampDeveloperLlm(local, llm);
  }
}

/* —— Future vision (Imagine) —— */

const IMAGE_MODEL = process.env.FF_XAI_IMAGE_MODEL || "grok-imagine-image";
/** @type {Map<string, object>} */
const visionSessions = new Map();
/** Cache base64 character reference PNGs from assets/superheroes/<domain>.png. */
const superheroRefCache = new Map();

function normalizeAllowlistedHeroDomains(rawList) {
  const list = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const key = String(raw || "").trim().toLowerCase();
    if (!key || !SUPERHERO_DOMAIN_ALLOWLIST.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function loadSuperheroRefDataUrl(heroDomain) {
  const key = String(heroDomain || "").trim().toLowerCase();
  if (!key || !SUPERHERO_DOMAIN_ALLOWLIST.has(key)) return null;
  if (superheroRefCache.has(key)) return superheroRefCache.get(key);
  const filePath = superheroAssetPath(key, __dirname);
  if (!filePath || !fs.existsSync(filePath)) return null;
  const rawBuf = fs.readFileSync(filePath);
  const paddedBuf = padHeroPngTo16x9(rawBuf);
  const dataUrl = `data:image/png;base64,${paddedBuf.toString("base64")}`;
  superheroRefCache.set(key, dataUrl);
  return dataUrl;
}

function loadSuperheroTeamRefDataUrl(heroDomains) {
  const keys = normalizeAllowlistedHeroDomains(heroDomains);
  if (!keys.length) return null;
  if (keys.length === 1) return loadSuperheroRefDataUrl(keys[0]);
  const sorted = [...keys].sort();
  const cacheKey = `team:${sorted.join(",")}`;
  if (superheroRefCache.has(cacheKey)) return superheroRefCache.get(cacheKey);
  const buffers = [];
  for (const key of sorted) {
    const filePath = superheroAssetPath(key, __dirname);
    if (!filePath || !fs.existsSync(filePath)) continue;
    buffers.push(fs.readFileSync(filePath));
  }
  if (!buffers.length) return null;
  const composed = composeHeroPngsTo16x9(buffers);
  if (!composed) return null;
  const dataUrl = `data:image/png;base64,${composed.toString("base64")}`;
  superheroRefCache.set(cacheKey, dataUrl);
  return dataUrl;
}

async function xaiImageRequest(path, payload, { forceRefresh = false, shared = false } = {}) {
  let token = await resolveAccessToken({ forceRefresh });
  if (!token) throw Object.assign(new Error("Not signed in to SuperGrok"), { status: 503 });

  const doFetch = async (tok) =>
    fetch(`${XAI_BASE}${path}`, {
      ...(shared ? { redirect: "error", signal: AbortSignal.timeout(60_000) } : {}),
      method: "POST",
      headers: {
        Authorization: `Bearer ${tok}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

  let res = await doFetch(token);
  if (shared) {
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw sharedProviderFailure(res.status);
    }
    return readCacheJson(res, IMAGE_BYTES + 32768, AbortSignal.timeout(60_000));
  }
  if (res.status === 401 || res.status === 403) {
    token = await resolveAccessToken({ forceRefresh: true });
    if (!token) throw Object.assign(new Error("SuperGrok session expired"), { status: 503 });
    res = await doFetch(token);
  }

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.error || data?.message || text.slice(0, 200) || res.statusText;
    throw Object.assign(new Error(String(msg)), { status: res.status });
  }
  return data;
}

function extractImageDataUrl(data) {
  const item = data?.data?.[0] || data;
  if (item?.b64_json) {
    return `data:image/jpeg;base64,${item.b64_json}`;
  }
  if (item?.url) return item.url;
  if (data?.url) return data.url;
  return null;
}

async function runVisionImage(mode, prompt, prevDataUrl, options) {
  const t0 = Date.now();
  let data;
  if (mode === "edit") {
    data = await xaiImageRequest("/images/edits", {
      model: IMAGE_MODEL,
      prompt,
      image: {
        url: prevDataUrl,
        type: "image_url",
      },
      response_format: "b64_json",
      aspect_ratio: "16:9",
    }, options);
  } else {
    data = await xaiImageRequest("/images/generations", {
      model: IMAGE_MODEL,
      prompt,
      n: 1,
      response_format: "b64_json",
      aspect_ratio: "16:9",
    }, options);
  }
  // Attach latency for callers that want to log without a second timer
  if (data && typeof data === "object") {
    data._latencyMs = Date.now() - t0;
  }
  return data;
}

async function normalizeVisionDataUrl(data) {
  let imageUrl = extractImageDataUrl(data);
  if (!imageUrl) {
    throw new Error("Image API returned no image data");
  }
  if (imageUrl.startsWith("http")) {
    try {
      const imgRes = await fetch(imageUrl);
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const mime = imgRes.headers.get("content-type") || "image/jpeg";
      imageUrl = `data:${mime};base64,${buf.toString("base64")}`;
    } catch {
      /* keep remote URL */
    }
  }
  return imageUrl;
}

function developerImageLlm(prompt, extra = {}) {
  if (!DEVELOPER_MODE || !prompt) return null;
  return buildImageLlmInspect({
    prompt,
    model: IMAGE_MODEL,
    ...extra,
  });
}

function failWithImageLlm(err, prompt, extra = {}) {
  if (err && typeof err === "object") {
    const llm = developerImageLlm(prompt, {
      sent: false,
      rawOutput: "",
      error: String(err.message || err),
      ...extra,
    });
    if (llm) err.llm = llm;
  }
  throw err;
}

/**
 * Ensure frozen World Card for this session.
 * Rebuild only when mission place/title/scene identity changes.
 */
function ensureWorldCard(sessionId, body, prev) {
  const fresh = buildWorldCard(body);
  if (prev?.worldCard?.key && prev.worldCard.key === fresh.key) {
    return prev.worldCard;
  }
  return fresh;
}

async function handleVision(body) {
  const sessionId = String(body.sessionId || "default").slice(0, 120);
  const clientSessionId = clientSessionFromBody(body);
  if (clientSessionId) usage.touchSession(clientSessionId);
  const fingerprint = visionFingerprint(body);
  const force = Boolean(body.force);
  /** Followers only consume the shared cache — never generate a divergent image */
  const followOnly = Boolean(body.followOnly);
  const prev = visionSessions.get(sessionId);
  const stageId = body.stage?.id || "present";

  // Multiplayer followers: return whatever the owner last generated for this session
  if (followOnly) {
    recordAiImage({
      kind: "vision",
      mode: prev?.mode || "generate",
      source: "follow",
      imageCount: 0,
      ok: true,
      sessionId: clientSessionId,
    });
    if (prev?.dataUrl) {
      return stampDeveloperLlm(
        {
          ok: true,
          cached: true,
          followOnly: true,
          imageUrl: prev.dataUrl,
          prompt: prev.prompt,
          stageId: prev.stageId || stageId,
          model: IMAGE_MODEL,
          mode: prev.mode || "generate",
          continuity: prev.continuity || "baseline",
          reason: "Shared vision for room seat",
          place: prev.worldCard?.place || null,
        },
        developerImageLlm(prev.prompt, {
          sent: false,
          note: "follow",
          imageMode: prev.mode || "generate",
        })
      );
    }
    return {
      ok: true,
      cached: false,
      followOnly: true,
      waiting: true,
      imageUrl: null,
      stageId,
      model: IMAGE_MODEL,
      reason: "Waiting for shared vision",
      place: null,
    };
  }

  if (!force && prev?.fingerprint === fingerprint && prev.dataUrl) {
    recordAiImage({
      kind: "vision",
      mode: prev.mode || "generate",
      source: "cache",
      imageCount: 0,
      ok: true,
      sessionId: clientSessionId,
    });
    return stampDeveloperLlm(
      {
        ok: true,
        cached: true,
        imageUrl: prev.dataUrl,
        prompt: prev.prompt,
        stageId,
        model: IMAGE_MODEL,
        mode: prev.mode || "generate",
        continuity: prev.continuity || "baseline",
        reason: prev.decisionReason || "Cached vision",
        place: prev.worldCard?.place || null,
      },
      developerImageLlm(prev.prompt, {
        sent: false,
        note: "cache",
        imageMode: prev.mode || "generate",
      })
    );
  }

  const worldCard = ensureWorldCard(sessionId, body, prev);
  const client = await getClient().catch(() => null);
  let directorExchange = null;
  let shot = await resolveShot(body, prev, worldCard, {
    client,
    model: MODEL,
    onAiTextUsage: (info) => {
      recordAiText({
        mode: info.mode || "vision-director",
        source: info.source || "ai",
        model: info.model || MODEL,
        usage: info.usage,
        latencyMs: info.latencyMs,
        ok: info.ok !== false,
        sessionId: clientSessionId,
      });
    },
    onDirectorExchange: (info) => {
      directorExchange = info;
    },
  });

  const superheroMode = Boolean(body.superheroMode);
  const outcomeKind = ["win", "partial", "collapse"].includes(body.outcomeKind)
    ? body.outcomeKind
    : null;
  const derivedHeroDomains = (() => {
    if (!superheroMode) return [];
    if (Array.isArray(body.heroDomains)) {
      return normalizeAllowlistedHeroDomains(body.heroDomains);
    }
    const paths = visionPathwaysOf(body);
    if (!paths) return [];
    return normalizeAllowlistedHeroDomains(
      paths.flatMap((p) => (p.techs || []).map((t) => TECH_SUPERHERO_DOMAIN[t?.id])).filter(Boolean)
    );
  })();
  const heroRosterKey = [...derivedHeroDomains].sort().join(",");

  let mode = shot.mode === "edit" ? "edit" : "generate";
  let refDataUrl = prev?.dataUrl || null;
  let isEdit = mode === "edit";
  let continuity = shot.continuity || (mode === "edit" ? "same-frame" : "new-shot");
  let reason = shot.reason || "";
  let prompt;

  if (superheroMode) {
    if (outcomeKind) {
      refDataUrl = derivedHeroDomains.length
        ? loadSuperheroTeamRefDataUrl(derivedHeroDomains)
        : null;
      mode = refDataUrl ? "edit" : "generate";
      isEdit = false;
      continuity = "climax";
      reason = `Final ${outcomeKind} climax`;
    } else if (derivedHeroDomains.length > 0) {
      const rosterChanged =
        heroRosterKey !== (prev?.heroRosterKey || "") ||
        !prev?.superheroMode ||
        !prev?.dataUrl?.startsWith("data:") ||
        force;
      if (rosterChanged) {
        refDataUrl = loadSuperheroTeamRefDataUrl(derivedHeroDomains);
        mode = refDataUrl ? "edit" : "generate";
        isEdit = false;
        continuity = "new-shot";
      } else {
        refDataUrl = prev.dataUrl;
        mode = "edit";
        isEdit = true;
        continuity = "same-frame";
      }
    } else {
      const canEditBaseline =
        shot.mode === "edit" &&
        prev?.superheroMode &&
        !prev?.heroRosterKey &&
        prev?.dataUrl?.startsWith("data:") &&
        !force;
      refDataUrl = canEditBaseline ? prev.dataUrl : null;
      mode = refDataUrl ? "edit" : "generate";
      isEdit = Boolean(refDataUrl);
      continuity = isEdit ? "same-frame" : prev?.dataUrl ? "new-shot" : "baseline";
    }
    prompt = buildSuperheroVisionPrompt({
      worldCard,
      shot,
      stageId,
      heroDomains: derivedHeroDomains,
      isEdit,
      outcomeKind,
    });
  } else {
    if (mode === "edit" && !prev?.dataUrl?.startsWith("data:")) {
      mode = "generate";
      isEdit = false;
      shot = { ...shot, mode: "generate", continuity: "new-shot", reason: "No prior frame to edit" };
      continuity = "new-shot";
      reason = shot.reason;
    }
    prompt =
      mode === "edit"
        ? composeEditPrompt(worldCard, shot)
        : composeGeneratePrompt(worldCard, shot, stageId);
  }

  const clean = assertCleanImagePrompt(prompt, { worldScene: worldCard.scene });
  if (!clean.ok) {
    console.warn("[vision] prompt pollution detected:", clean.issues);
  }

  let data;
  let usedMode = mode;

  try {
    data = await runVisionImage(mode, prompt, mode === "edit" ? refDataUrl : null);
  } catch (e) {
    if (mode === "edit") {
      console.warn("[vision] edit failed, falling back to generate:", e.message || e);
      if (superheroMode) {
        const teamRef =
          isEdit && derivedHeroDomains.length > 0
            ? loadSuperheroTeamRefDataUrl(derivedHeroDomains)
            : null;
        if (teamRef) {
          usedMode = "edit";
          continuity = "new-shot";
          reason = `Edit fallback — team reference (${String(e.message || "error").slice(0, 60)})`;
          prompt = buildSuperheroVisionPrompt({
            worldCard,
            shot,
            stageId,
            heroDomains: derivedHeroDomains,
            isEdit: false,
            outcomeKind,
          });
          try {
            data = await runVisionImage("edit", prompt, teamRef);
          } catch {
            usedMode = "generate";
            data = null;
          }
        }
        if (!data) {
          usedMode = "generate";
          continuity = "new-shot";
          reason = `Edit failed — regenerate (${String(e.message || "error").slice(0, 80)})`;
          prompt = buildSuperheroVisionPrompt({
            worldCard,
            shot,
            stageId,
            heroDomains: derivedHeroDomains,
            isEdit: false,
            outcomeKind,
          });
          try {
            data = await runVisionImage("generate", prompt, null);
          } catch (e2) {
            recordAiImage({
              kind: "vision",
              mode: usedMode,
              source: "error",
              imageCount: 0,
              latencyMs: null,
              ok: false,
              sessionId: clientSessionId,
            });
            throw failWithImageLlm(e2, prompt, {
              imageMode: usedMode,
              director: directorExchange,
            });
          }
        }
      } else {
        usedMode = "generate";
        continuity = "new-shot";
        reason = `Edit failed — regenerate (${String(e.message || "error").slice(0, 80)})`;
        prompt = composeGeneratePrompt(worldCard, shot, stageId);
        try {
          data = await runVisionImage("generate", prompt, null);
        } catch (e2) {
          recordAiImage({
            kind: "vision",
            mode: usedMode,
            source: "error",
            imageCount: 0,
            latencyMs: null,
            ok: false,
            sessionId: clientSessionId,
          });
          throw failWithImageLlm(e2, prompt, {
            imageMode: usedMode,
            director: directorExchange,
          });
        }
      }
    } else {
      recordAiImage({
        kind: "vision",
        mode,
        source: "error",
        imageCount: 0,
        ok: false,
        sessionId: clientSessionId,
      });
      throw failWithImageLlm(e, prompt, {
        imageMode: mode,
        director: directorExchange,
      });
    }
  }

  recordAiImage({
    kind: "vision",
    mode: usedMode,
    source: "live",
    imageCount: 1,
    usage: data?.usage || null,
    latencyMs: data?._latencyMs ?? null,
    ok: true,
    sessionId: clientSessionId,
  });

  const imageUrl = await normalizeVisionDataUrl(data);

  visionSessions.set(sessionId, {
    fingerprint,
    dataUrl: imageUrl,
    prompt,
    stageId,
    mode: usedMode,
    continuity,
    superheroMode,
    heroRosterKey,
    worldCard,
    lastShot: {
      mode: usedMode,
      continuity,
      happening: shot.happening,
      subjects: shot.subjects || [],
      reason,
    },
    shotNarrativeKey: shotNarrativeKey(body),
    how: visionHowNarrative(body, 700),
    impact: visionLifeNarrative(body, 700),
    decisionReason: reason,
    updatedAt: Date.now(),
  });

  if (visionSessions.size > 40) {
    const oldest = [...visionSessions.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0];
    if (oldest) visionSessions.delete(oldest[0]);
  }

  return stampDeveloperLlm(
    {
      ok: true,
      cached: false,
      imageUrl,
      prompt,
      stageId,
      model: IMAGE_MODEL,
      mode: usedMode,
      continuity,
      reason,
      place: worldCard.place || null,
    },
    developerImageLlm(prompt, {
      sent: true,
      imageMode: usedMode,
      director: directorExchange,
    })
  );
}

/**
 * Lightweight Imagine generate for idea-card thumbnails.
 * A browser-supplied ID is never authority to read another player's art.
 */
function ideaImageRecipe(body) {
  const id = String(body?.id || "").slice(0, 80);
  const clientSessionId = clientSessionFromBody(body);
  if (clientSessionId) usage.touchSession(clientSessionId);
  if (!id) {
    return { ok: false, error: "missing_id" };
  }
  const rawPrompt = String(body?.prompt || "").slice(0, 700);
  const kind = String(body?.kind || "idea").toLowerCase();
  const superheroMode = Boolean(body?.superheroMode);
  const heroDomains = normalizeAllowlistedHeroDomains(
    Array.isArray(body?.heroDomains)
      ? body.heroDomains
      : body?.heroDomain
        ? [body.heroDomain]
        : []
  );
  const useHeroRef =
    heroDomains.length > 0 && (kind === "superpower" || superheroMode);
  const logKind =
    kind === "brief" || kind === "challenger" || kind === "superpower" ? kind : "idea";
  const heroRefDataUrl = useHeroRef ? loadSuperheroTeamRefDataUrl(heroDomains) : null;
  const imageMode = heroRefDataUrl ? "edit" : "generate";
  const prompt = useHeroRef
    ? kind === "superpower" && heroDomains.length === 1
      ? buildSuperpowerHeroImagePrompt(rawPrompt, heroDomains[0])
      : buildSuperheroInventionPrompt(rawPrompt, heroDomains)
    : superheroMode
      ? buildComicScenePrompt(rawPrompt, { kind })
      : kind === "challenger"
        ? [
            "Photoreal 4:3 documentary still of a local pressure or hard question facing a community pathway.",
            "Natural light, grounded, no readable text, no logos, no watermarks, no named real people.",
            rawPrompt ||
              "People and place under a concrete social, ethical, or natural-world pressure.",
          ].join(" ")
        : kind === "brief"
          ? [
              "Photoreal cinematic 16:9 documentary still of a lived local scene for a design-challenge story.",
              "Natural light, grounded, no readable text, no logos, no watermarks, no named real people.",
              rawPrompt || "A specific person in a specific place under concrete tension.",
            ].join(" ")
          : kind === "plain"
            ? [
                "Photoreal 4:3 documentary still of ordinary local work: people, land, tools, markets, or a paper schedule.",
                "Natural light, grounded, no readable text, no logos, no watermarks, no named real people.",
                rawPrompt || "Neighbors doing practical work together in a specific place.",
              ].join(" ")
            : [
                "Photoreal 4:3 documentary still of a local emerging-tech application.",
                "Natural light, grounded, no readable text, no logos, no watermarks, no named real people.",
                rawPrompt || "People using a practical tool in a specific neighborhood.",
              ].join(" ");

  return { id, clientSessionId, logKind, imageMode, prompt, heroRefDataUrl };
}

async function handleIdeaImage(body, recipe = ideaImageRecipe(body)) {
  if (recipe.error) return recipe;
  const { id, clientSessionId, logKind, imageMode, prompt, heroRefDataUrl } = recipe;
  const shared = sharedProviderBodies.has(body);
  try {
    if (CACHE_OPERATIONS.length && ["brief", "idea", "plain", "superpower"].includes(body.kind || "idea")) {
      const operation = logKind === "brief" ? "briefing-still" : "card-art";
      if (!shared) logAiCache({ operation, verdict: "private" });
      if (!shared) usage.record({ type: "ai_cache", operation, verdict: "private" });
      usage.record({ type: "ai_cache", operation, verdict: "provider" });
    }
    const data = await runVisionImage(imageMode, prompt, heroRefDataUrl, { shared });
    // Never follow a provider URL on the shared path. Portal verifies bytes,
    // dimensions and content type independently before publication.
    if (shared && (data.data?.length !== 1 || typeof data.data[0]?.b64_json !== "string" || !data.data[0].b64_json)) {
      throw quotaError("cache_invalid_output", null);
    }
    const imageUrl = await normalizeVisionDataUrl(data);
    recordAiImage({
      kind: logKind,
      mode: imageMode,
      source: "live",
      imageCount: 1,
      usage: data?.usage || null,
      latencyMs: data?._latencyMs ?? null,
      ok: true,
      sessionId: clientSessionId,
    });
    return stampDeveloperLlm(
      {
        ok: true,
        cached: false,
        imageUrl,
        model: IMAGE_MODEL,
        id,
      },
      developerImageLlm(prompt, { sent: true, imageMode })
    );
  } catch (e) {
    if (shared) throw e?.quotaOutcome ? e : sharedProviderFailure();
    console.warn("[idea-image]", e.message || e);
    recordAiImage({
      kind: logKind,
      mode: imageMode,
      source: "error",
      imageCount: 0,
      ok: false,
      sessionId: clientSessionId,
    });
    return stampDeveloperLlm(
      {
        ok: false,
        error: String(e.message || "generate_failed").slice(0, 200),
        imageUrl: null,
        id,
      },
      developerImageLlm(prompt, {
        sent: false,
        error: String(e.message || e),
        imageMode: "generate",
      })
    );
  }
}

/* —— Text-to-speech (xAI) —— */

/**
 * Proxy browser "Read out loud" to xAI TTS with shared server cache.
 * Same text+voice+language → one file for all users (memory + data/tts-cache/).
 * @param {object} body
 * @returns {Promise<{ buffer: Buffer, contentType: string, voice: string, charCount: number, latencyMs: number, cache: "hit"|"miss", key: string }>}
 */
async function handleTts(body) {
  const raw = normalizeTtsText(body?.text);
  if (!raw) {
    const err = new Error("text is required");
    err.status = 400;
    throw err;
  }
  if (raw.length > TTS_MAX_CHARS) {
    const err = new Error(`text exceeds ${TTS_MAX_CHARS} characters`);
    err.status = 400;
    throw err;
  }

  const voice =
    String(body?.voice_id || body?.voice || TTS_VOICE)
      .trim()
      .slice(0, 64) || TTS_VOICE;
  const language = String(body?.language || "en").trim().slice(0, 16) || "en";
  const sessionId = clientSessionFromBody(body);
  const key = ttsCacheKey({ text: raw, voice, language, fingerprint: "norm=0" });
  const t0 = Date.now();

  // Fast path: shared cache (no AI auth required)
  const cached = ttsCache.get(key);
  if (cached) {
    const latencyMs = Date.now() - t0;
    usage.record({
      type: "ai_tts",
      source: "cache",
      voice: cached.voice || voice,
      charCount: cached.charCount || raw.length,
      bytes: cached.buffer.length,
      latencyMs,
      ok: true,
      sessionId,
    });
    return {
      buffer: cached.buffer,
      contentType: cached.contentType || "audio/mpeg",
      voice: cached.voice || voice,
      charCount: cached.charCount || raw.length,
      latencyMs,
      cache: "hit",
      key,
    };
  }

  let entry;
  let cache;
  try {
    ({ entry, cache } = await ttsCache.getOrCreate(key, async () => {
      let token = await resolveAccessToken();
      if (!token) {
        const err = new Error(
          "AI not configured — sign in with SuperGrok or set FF_XAI_API_KEY"
        );
        err.status = 503;
        throw err;
      }

      const payload = {
        text: raw,
        voice_id: voice,
        language,
        text_normalization: false,
      };

      let res = await fetch(`${XAI_BASE}/tts`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401 || res.status === 403) {
        token = await resolveAccessToken({ forceRefresh: true });
        if (token) {
          res = await fetch(`${XAI_BASE}/tts`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });
        }
      }

      if (!res.ok) {
        let detail = "";
        try {
          detail = (await res.text()).slice(0, 240);
        } catch {
          /* ignore */
        }
        const err = new Error(
          detail
            ? `TTS upstream ${res.status}: ${detail}`
            : `TTS upstream ${res.status}`
        );
        err.status = res.status >= 400 && res.status < 600 ? res.status : 502;
        throw err;
      }

      const ab = await res.arrayBuffer();
      const buffer = Buffer.from(ab);
      return {
        buffer,
        contentType: res.headers.get("content-type") || "audio/mpeg",
        voice,
        language,
        charCount: raw.length,
      };
    }));
  } catch (e) {
    usage.record({
      type: "ai_tts",
      source: "error",
      voice,
      charCount: raw.length,
      latencyMs: Date.now() - t0,
      ok: false,
      sessionId,
    });
    throw e;
  }

  const latencyMs = Date.now() - t0;

  usage.record({
    type: "ai_tts",
    source: cache === "miss" ? "ai" : "cache",
    voice: entry.voice || voice,
    charCount: entry.charCount || raw.length,
    bytes: entry.buffer.length,
    latencyMs,
    ok: true,
    sessionId,
  });

  return {
    buffer: entry.buffer,
    contentType: entry.contentType || "audio/mpeg",
    voice: entry.voice || voice,
    charCount: entry.charCount || raw.length,
    latencyMs,
    cache,
    key,
  };
}

/* —— HTTP —— */

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, X-Admin-Token, X-FF-Secret",
    });
    return res.end();
  }

  if (req.method === "GET" && req.url?.startsWith("/api/health")) {
    // Probe auth without blocking on refresh unless needed
    const jevAvailable = hasTypeSafeApiKey();
    let grokAvailable = false;
    if (!DECISIONS_API_ONLY) {
      try {
        const token = await resolveAccessToken();
        grokAvailable = Boolean(token);
      } catch {
        grokAvailable = false;
      }
    }
    const ai = DECISIONS_API_ONLY ? jevAvailable : (grokAvailable || jevAvailable);
    /** Public health — no LAN IPs / paths / room counts (Funnel-safe). */
    const portalOrigin = String(process.env.FF_PORTAL_URL || "")
      .trim()
      .replace(/\/$/, "");
    const shareOrigin = shareOriginFromEnv() || null;
    const joinOrigin = joinOriginFromEnv() || "";
    const joinUrls = joinOrigin ? [joinOrigin] : [];
    const publicHealth = {
      ok: true,
      coInventor: !DECISIONS_API_ONLY,
      vision: DECISIONS_API_ONLY ? false : grokAvailable,
      ai,
      engines: {
        grok: DECISIONS_API_ONLY ? false : grokAvailable,
        jev: jevAvailable,
      },
      auth: DECISIONS_API_ONLY
        ? jevAvailable
          ? "typesafe"
          : null
        : authInfo.source
          ? "configured"
          : jevAvailable
            ? "typesafe"
            : null,
      rooms: ROOMS_ENABLED,
      config: {
        FF_ENFORCE_BITS_VS_ATOMS_WORLDS: GAME.enforceWorldDocking,
        FF_DECISIONS_API_ONLY: DECISIONS_API_ONLY,
      },
      features: {
        actionPoints: Boolean(GAME.features?.actionPoints),
        budgetWill: Boolean(GAME.features?.budgetWill),
        rooms: ROOMS_ENABLED,
        decisionsApiOnly: DECISIONS_API_ONLY,
        tts: DECISIONS_API_ONLY ? false : grokAvailable,
        ttsVoice: TTS_VOICE,
        voice: DECISIONS_API_ONLY ? false : grokAvailable,
        ...(DECISIONS_API_ONLY ? { coInventStream: false } : coInventStreamHealth()),
      },
      usageEnabled: usage.enabled,
      developer: DEVELOPER_MODE,
      aiSearch: DECISIONS_API_ONLY ? false : AI_SEARCH_ENABLED,
      portal: { origin: portalOrigin || null, quests: portalQuestsEnabled() },
      cloudAi: CLOUD_AI,
      aiCacheOperations: CACHE_OPERATIONS,
      shareOrigin,
      joinUrls,
    };
    const admin = canSeeAdmin(req, {
      url: new URL(req.url || "/", `http://${req.headers.host || "localhost"}`),
    });
    if (!admin.ok) {
      return sendJson(res, 200, publicHealth);
    }
    const lanIps = listLanIpv4();
    return sendJson(res, 200, {
      ...publicHealth,
      auth: DECISIONS_API_ONLY ? (ai ? "typesafe" : null) : authInfo.source,
      model: DECISIONS_API_ONLY ? resolveTypeSafeModel() : MODEL,
      imageModel: DECISIONS_API_ONLY ? null : IMAGE_MODEL,
      port: PORT,
      lanIps,
      lanUrls: lanIps.map((ip) => `http://${ip}:${PORT}`),
      roomStats: roomManager ? roomManager.stats() : null,
      usageDir: usage.enabled ? usage._dir : null,
      trustProxy: process.env.FF_TRUST_PROXY === "1",
      apiSecretRequired: Boolean(API_SECRET),
      maxRooms: MAX_ROOMS,
    });
  }

  if (req.method === "GET" && req.url?.startsWith("/api/usage")) {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const admin = canSeeAdmin(req, { url });
    if (!admin.ok) {
      return sendJson(res, admin.status || 403, {
        ok: false,
        error: admin.error || "admin_forbidden",
      });
    }
    return sendJson(res, 200, {
      ok: true,
      enabled: usage.enabled,
      ...usage.getSummary(),
    });
  }

  // —— Quest tiles: local folder (Library) + official catalog (portal or remote) ——
  if (
    req.method === "GET" &&
    req.url &&
    (req.url === "/api/quests" ||
      req.url.startsWith("/api/quests?") ||
      req.url.startsWith("/api/quests/"))
  ) {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const questId = url.pathname.startsWith("/api/quests/")
        ? decodeURIComponent(url.pathname.slice("/api/quests/".length)).trim()
        : "";
      const forceRemote = url.searchParams.get("refresh") === "1";
      if (portalQuestsEnabled()) {
        const authorization = req.headers.authorization || "";
        if (questId) {
          const revision = url.searchParams.get("revision");
          const got = revision ? await (async () => {
            const response = await fetch(`${portalOrigin()}/api/quests/${encodeURIComponent(questId)}?revision=${encodeURIComponent(revision)}`, {
              headers: authorization ? { Authorization: authorization } : {}, redirect: "error", signal: AbortSignal.timeout(12000),
            });
            return { ok: response.ok, status: response.status, data: await response.json() };
          })() : await fetchPortalQuests({ id: questId, authorization });
          // An outage or route-level 404 must not expose a local duplicate.
          // Only a confirmed missing official quest permits a local side-load.
          if (!portalQuestNotFound(got, questId)) {
            return sendJson(res, got.status || 503, got.data || { ok: false, error: "portal_unavailable" });
          }
          const scanned = await scanQuestsFolder(QUESTS_DIR, { packageRegistry: localPackageRegistry.registry });
          let local = (scanned.quests || []).find(
            (q) => q.id === questId || q.mission?.id === questId
          );
          if (!local) {
            const extra = await developerCompanionRecord();
            if (extra && (extra.id === questId || extra.mission?.id === questId)) {
              local = extra;
            }
          }
          if (local) return sendJson(res, 200, { ok: true, tile: local });
          return sendJson(res, got.status || 404, got.data || { ok: false, error: "not_found", id: questId });
        }
        const [scanned, portal] = await Promise.all([
          scanQuestsFolder(QUESTS_DIR, { packageRegistry: localPackageRegistry.registry }),
          fetchPortalQuests({
            authorization,
            search: forceRemote ? "refresh=1" : "",
          }),
        ]);
        if (!portal.ok || portal.data?.ok !== true || !Array.isArray(portal.data?.remote)) {
          return sendJson(res, portal.status >= 400 ? portal.status : 502, {
            ok: false,
            error: portal.data?.error || "portal_catalog_unavailable",
          });
        }
        const remoteQuests = portal.data.remote;
        const local = withDeveloperCompanion(
          omitOfficialLocalDuplicates(scanned.quests || [], remoteQuests),
          await developerCompanionRecord()
        );
        const quests = mergeQuestCatalog(local, remoteQuests);
        return sendJson(res, 200, {
          ok: portal.ok || portal.data?.ok === true,
          dir: scanned.dir,
          remoteUrl: portal.data?.remoteUrl ?? null,
          remoteOk: portal.ok && portal.data?.remoteOk !== false,
          remoteCached: Boolean(portal.data?.remoteCached),
          local,
          remote: remoteQuests,
          count: quests.length,
          quests,
          errors: [...(scanned.errors || []), ...(portal.data?.errors || [])],
        });
      }
      const [scanned, remote] = await Promise.all([
        scanQuestsFolder(QUESTS_DIR, { packageRegistry: localPackageRegistry.registry }),
        fetchRemoteQuestCatalog(QUESTS_REMOTE_URL, { force: forceRemote }),
      ]);
      const remoteQuests = remote.quests || [];
      const local = withDeveloperCompanion(
        omitOfficialLocalDuplicates(scanned.quests || [], remoteQuests),
        await developerCompanionRecord()
      );
      const quests = mergeQuestCatalog(local, remoteQuests);
      if (questId) {
        const tile = quests.find((q) => q.id === questId || q.mission?.id === questId);
        if (!tile) return sendJson(res, 404, { ok: false, error: "not_found", id: questId });
        return sendJson(res, 200, { ok: true, tile });
      }
      return sendJson(res, 200, {
        ok: true,
        dir: scanned.dir,
        remoteUrl: remote.url,
        remoteOk: remote.ok,
        remoteCached: remote.cached,
        local,
        remote: remoteQuests,
        count: quests.length,
        quests,
        errors: [...(scanned.errors || []), ...(remote.errors || [])],
      });
    } catch (e) {
      return sendJson(res, 500, {
        ok: false,
        error: e.message || "quests_scan_failed",
        dir: QUESTS_DIR,
        remoteUrl: portalQuestsEnabled() ? "portal" : QUESTS_REMOTE_URL,
        local: [],
        remote: [],
        quests: [],
      });
    }
  }

  // —— Predictions bank (year dialog, outcome cards, AI world clock) ——
  if (
    req.method === "GET" &&
    (req.url === "/api/predictions" || req.url?.startsWith("/api/predictions?"))
  ) {
    try {
      return sendJson(res, 200, await predictionsApiResponse(req.url));
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || "predictions_failed" });
    }
  }

  // —— Capability trends (warmersun catalog) ——
  if (req.method === "GET" && (req.url === "/api/trends" || req.url?.startsWith("/api/trends?"))) {
    try {
      const forceRemote =
        typeof req.url === "string" && /[?&]refresh=1(?:&|$)/.test(req.url);
      const remote = await fetchRemoteTrendCatalog(TRENDS_REMOTE_URL, {
        force: forceRemote,
      });
      return sendJson(res, 200, {
        ok: true,
        url: remote.url,
        remoteOk: remote.ok,
        cached: remote.cached,
        count: (remote.trends || []).length,
        trends: remote.trends || [],
        errors: remote.errors || [],
      });
    } catch (e) {
      return sendJson(res, 500, {
        ok: false,
        error: e.message || "trends_fetch_failed",
        url: TRENDS_REMOTE_URL,
        trends: [],
        errors: [],
      });
    }
  }

  // —— Friends rooms (PR9) ——
  if (ROOMS_ENABLED && roomManager && req.method === "POST" && req.url === "/api/rooms") {
    try {
      const body = await readBody(req);
      const sid = clientSessionFromBody(body);
      if (sid) usage.touchSession(sid);
      const ip = clientIp(req);
      const portalUser = await roomPortalUser(req);
      const result = roomManager.createRoom({
        displayName: body.displayName,
        ip,
        clerkUserId: portalUser?.userId || null,
        quotaGrant: portalUser?.quotaGrant || null,
        authorization: req.headers.authorization || "",
      });
      return sendJson(res, result.ok ? 200 : result.status || 400, result);
    } catch (e) {
      return sendJson(res, errorStatus(e), {
        ok: false,
        error: e.message || "create_failed",
      });
    }
  }

  if (ROOMS_ENABLED && roomManager && req.method === "POST") {
    const joinMatch = req.url?.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/join\/?$/);
    if (joinMatch) {
      try {
        const body = await readBody(req);
        const sid = clientSessionFromBody(body);
        if (sid) usage.touchSession(sid);
        const ip = clientIp(req);
        const portalUser = await roomPortalUser(req);
        const result = roomManager.joinRoom(joinMatch[1].toUpperCase(), {
          displayName: body.displayName,
          playerToken: body.playerToken,
          ip,
          clerkUserId: portalUser?.userId || null,
          quotaGrant: portalUser?.quotaGrant || null,
          authorization: req.headers.authorization || "",
        });
        return sendJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (e) {
        return sendJson(res, errorStatus(e), {
          ok: false,
          error: e.message || "join_failed",
        });
      }
    }
    const hostMatch = req.url?.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/host\/?$/);
    if (hostMatch) {
      try {
        const body = await readBody(req);
        const room = roomManager.rooms.get(hostMatch[1].toUpperCase());
        if (!room) return sendJson(res, 404, { ok: false, error: "room_not_found" });
        // Only resolve playerToken inside this room (no cross-room host privilege)
        const player = roomManager.playerInRoom(room, body.playerToken);
        const result = await roomManager.hostCommandAsync(room, player, body.cmd, body);
        const status = result.ok
          ? 200
          : result.error === "unauthorized"
            ? 401
            : result.error === "not_host" || result.error === "not_quest_chooser"
              ? 403
              : 400;
        return sendJson(res, status, result);
      } catch (e) {
        return sendJson(res, errorStatus(e), {
          ok: false,
          error: e.message || "host_failed",
        });
      }
    }
  }

  if (ROOMS_ENABLED && roomManager && req.method === "GET") {
    const snapMatch = req.url?.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/snapshot\/?/);
    if (snapMatch) {
      const room = roomManager.rooms.get(snapMatch[1].toUpperCase());
      if (!room) return sendJson(res, 404, { ok: false, error: "room_not_found" });
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const token = url.searchParams.get("token") || "";
      const player = roomManager.playerInRoom(room, token);
      if (!player) {
        return sendJson(res, 401, { ok: false, error: "unauthorized" });
      }
      return sendJson(res, 200, {
        ok: true,
        snapshot: roomManager.snapshotFor(room, player.id),
      });
    }
  }

  if (req.method === "POST" && req.url?.startsWith("/api/vision")) {
    if (DECISIONS_API_ONLY) {
      return sendJson(res, 403, {
        ok: false,
        error: "decisions_api_only_disabled",
        message: "Image generation is disabled under FF_DECISIONS_API_ONLY.",
      });
    }
    try {
      const body = await readBody(req);
      const outcome = await hostedAi(
        req,
        "vision",
        body,
        () => handleVision(body),
        (result) => (result?.cached || result?.ok === false ? { release: true } : { bill: true })
      );
      if (!outcome.ok) {
        const gate = outcome.gate || outcome;
        return sendJson(res, gate.status || 429, {
          ok: false,
          error: gate.error || "rate_limited",
          message: quotaDenyMessage(gate, "", ""),
          subscribeUrl: gate.subscribeUrl,
          ...(gate.topUpUrl ? { topUpUrl: gate.topUpUrl } : {}),
          jevAvailable: hasTypeSafeApiKey(),
        });
      }
      return sendJson(res, 200, outcome.result);
    } catch (e) {
      console.error("[vision]", e.message || e);
      const status = errorStatus(e);
      return sendJson(res, status, {
        ok: false,
        error: e.message || "Vision generation failed",
        ...(e.llm ? { llm: e.llm } : {}),
      });
    }
  }

  if (req.method === "POST" && req.url === "/api/ai-cache-seat" && CACHE_OPERATIONS.length) {
    const gate = gateExpensive(req, "co-invent");
    if (!gate.ok) return sendJson(res, gate.status || 429, { ok: false });
    try {
      const { context, binding } = await readBody(req);
      const account = await roomPortalUser(req);
      if (!account?.userId) return sendJson(res, 401, { ok: false });
      const checked = await questAuthorityForRequest(req)({ mode: "idea-sparks", context });
      if (!checked.ok) return sendJson(res, checked.status || 403, { ok: false });
      const permit = hotseatPermit({ userId: account.userId, binding, mission: cacheMission(checked.body.context), secret: process.env.FF_AI_CACHE_SECRET });
      return sendJson(res, 200, { ok: true, permit });
    } catch { return sendJson(res, 403, { ok: false, error: "invalid_cache_actor" }); }
  }

  if (req.method === "POST" && req.url?.startsWith("/api/idea-image")) {
    if (DECISIONS_API_ONLY) {
      return sendJson(res, 403, {
        ok: false,
        error: "decisions_api_only_disabled",
        message: "Image generation is disabled under FF_DECISIONS_API_ONLY.",
      });
    }
    try {
      const body = await readBody(req);
      if (body && (Object.hasOwn(body, "contentRequest") || Object.hasOwn(body, "cacheBinding"))) {
        if (body.mode !== undefined && body.mode !== "idea-image") return sendJson(res, 400, { ok: false, error: "invalid_cache_request" });
        body.mode = "idea-image";
        const denied = await applyOfficialTutor(req, body);
        if (denied) return sendJson(res, denied.status || 403, { ok: false, error: denied.code || "access_denied" });
      }
      const outcome = await hostedAi(
        req,
        "idea-image",
        body,
        () => handleIdeaImage(body),
        (result) => (result?.cached || result?.ok === false ? { release: true } : { bill: true })
      );
      if (outcome.cacheLog) res.setHeader("X-FF-AI-Cache", outcome.cacheLog);
      if (!outcome.ok) {
        const gate = outcome.gate || outcome;
        return sendJson(res, gate.status || 429, {
          ok: false,
          error: gate.error || "rate_limited",
          message: quotaDenyMessage(gate, "", ""),
          subscribeUrl: gate.subscribeUrl,
          ...(gate.topUpUrl ? { topUpUrl: gate.topUpUrl } : {}),
          jevAvailable: hasTypeSafeApiKey(),
        });
      }
      return sendJson(res, 200, outcome.result);
    } catch (e) {
      console.error("[idea-image]", e.message || e);
      const status = errorStatus(e);
      return sendJson(res, status, {
        ok: false,
        error: e.message || "Idea image generation failed",
      });
    }
  }

  if (req.method === "POST" && req.url?.startsWith("/api/tts")) {
    if (DECISIONS_API_ONLY) {
      return sendJson(res, 403, {
        ok: false,
        error: "decisions_api_only_disabled",
        message: "Cloud TTS is disabled under FF_DECISIONS_API_ONLY.",
      });
    }
    try {
      const body = await readBody(req);
      const outcome = await hostedAi(
        req,
        "tts",
        body,
        () => handleTts(body),
        (result) => (result?.cache === "hit" ? { release: true } : { chars: result?.charCount || 0 })
      );
      if (!outcome.ok) {
        const gate = outcome.gate || outcome;
        return sendJson(res, gate.status || 429, {
          ok: false,
          error: gate.error || "rate_limited",
          message: quotaDenyMessage(gate, "", ""),
          subscribeUrl: gate.subscribeUrl,
          ...(gate.topUpUrl ? { topUpUrl: gate.topUpUrl } : {}),
          jevAvailable: hasTypeSafeApiKey(),
        });
      }
      const result = outcome.result;
      res.writeHead(200, {
        "Content-Type": result.contentType || "audio/mpeg",
        "Content-Length": result.buffer.length,
        "Cache-Control": "private, max-age=3600",
        "Access-Control-Allow-Origin": "*",
        "X-TTS-Voice": result.voice,
        "X-TTS-Chars": String(result.charCount),
        "X-TTS-Cache": result.cache || "miss",
        "X-TTS-Key": result.key || "",
      });
      return res.end(result.buffer);
    } catch (e) {
      console.error("[tts]", e.message || e);
      const status = errorStatus(e);
      return sendJson(res, status, {
        ok: false,
        error: e.message || "TTS failed",
      });
    }
  }

  if (
    req.method === "POST" &&
    (req.url?.startsWith("/api/co-invent-voice/session") ||
      req.url?.startsWith("/api/co-invent-voice/hangup"))
  ) {
    if (DECISIONS_API_ONLY) {
      return sendJson(res, 403, {
        ok: false,
        error: "decisions_api_only_disabled",
        message: "Voice mode is disabled under FF_DECISIONS_API_ONLY.",
      });
    }
    try {
      const body = await readBody(req);
      const hangup = req.url.startsWith("/api/co-invent-voice/hangup");
      if (hangup) {
        const sid = String(body?.sessionId || "");
        const tok = String(body?.token || "");
        const found = voiceSessions.auth(sid, tok);
        if (!found) {
          return sendJson(res, 404, { ok: false, error: "not_found" });
        }
        voiceSessions.close(found.id, "hangup");
        if (found.closedSettle) await found.closedSettle;
        return sendJson(res, 200, { ok: true });
      }
      const tutorDenied = await applyOfficialTutor(req, body);
      if (tutorDenied) {
        const error = tutorDenied.error || "sign_in_required";
        return sendJson(res, tutorDenied.status || 401, {
          ok: false,
          error,
          message: tutorAuthorityMessage(error),
          subscribeUrl: tutorDenied.subscribeUrl || undefined,
        });
      }
      const gate = gateExpensive(req, "voice", body);
      if (!gate.ok) {
        return sendJson(res, gate.status || 429, {
          ok: false,
          error: gate.error || "rate_limited",
          message: quotaDenyMessage(
            gate,
            "This server requires an API secret for co-inventor voice.",
            gate.error === "voice_busy"
              ? "Too many live voice sessions — try again in a moment."
              : "Too many voice sessions — wait a moment and try again."
          ),
          subscribeUrl: gate.subscribeUrl,
        });
      }
      const reserved = await reserveCloudQuota({
        kind: "voice",
        authorization: req.headers.authorization || "",
      });
      if (!reserved.ok) {
        return sendJson(res, reserved.status || 402, {
          ok: false,
          error: reserved.error || "subscription_required",
          message: reserved.message,
          subscribeUrl: reserved.subscribeUrl,
          ...(reserved.topUpUrl ? { topUpUrl: reserved.topUpUrl } : {}),
          jevAvailable: hasTypeSafeApiKey(),
        });
      }
      const releaseVoice = () =>
        reserved.reservationId
          ? settleCloudQuotaReliable({
              reservationId: reserved.reservationId,
              release: true,
              userId: reserved.userId,
              settleToken: reserved.settleToken,
            })
          : null;
      const token = await resolveAccessToken();
      if (!token) {
        await releaseVoice();
        return sendJson(res, 503, {
          ok: false,
          error: "ai_offline",
          message: CLOUD_AI
            ? "The hosted co-inventor is offline."
            : "Voice needs SuperGrok or FF_XAI_API_KEY. Text co-inventor still works locally.",
        });
      }
      const created = await voiceSessions.createAuthorized({
        authorizeContext: questAuthorityForRequest(req),
        context: body?.context && typeof body.context === "object" ? body.context : {},
        clientSessionId: clientSessionFromBody(body),
        ip: gate.ip,
        voice: knownVoiceId(body?.voice || TTS_VOICE) || "eve",
      });
      if (!created.ok) {
        await releaseVoice();
        return sendJson(res, created.status || 429, {
          ok: false,
          error: created.error || "voice_busy",
          message: "Too many live voice sessions — try again in a moment.",
        });
      }
      const s = created.session;
      s.quota = {
        reservationId: reserved.reservationId,
        holdMicro: reserved.holdMicro || 0,
        minuteMicro: reserved.minuteMicro || 0,
        userId: reserved.userId || null,
        settleToken: reserved.settleToken || null,
      };
      armVoiceQuota(s);
      if (s.clientSessionId) usage.touchSession(s.clientSessionId);
      return sendJson(res, 200, {
        ok: true,
        sessionId: s.id,
        token: s.token,
        wsPath: VOICE_WS_PATH,
        voice: s.voice,
        sampleRate: VOICE_SAMPLE_RATE,
        model: VOICE_MODEL,
      });
    } catch (e) {
      console.error("[voice]", e.message || e);
      const status = errorStatus(e);
      return sendJson(res, status, {
        ok: false,
        error: e.message || "Voice session failed",
      });
    }
  }

  if (req.method === "POST" && req.url?.startsWith("/api/co-invent")) {
    let writer = null;
    let turnLatency = null;
    try {
      const body = await readBody(req);
      const tutorOn = Boolean(body?.tutor || body?.context?.tutorMode);
      const mode = body?.mode || "chat";
      // Stale clients must not fall through to chat or spend a model turn.
      if (mode === "futurist-consider") return sendJson(res, 410, { error: "considerations_are_authored" });
      const useJev = requestUsesJev(body);
      if (useJev && !DECISIONS_API_ALLOWED_MODES.has(mode)) {
        return sendJson(res, 403, {
          error: "decisions_api_mode_disabled",
          source: "error",
          message: `Mode "${mode}" is disabled in Jev (free) mode.`,
          proposals: {
            addTechIds: [],
            removeTechIds: [],
            inventionName: null,
            inventionHow: null,
            inventionImpact: null,
          },
          teaching: [],
        });
      }
      turnLatency = createTurnLatency({
        requestId: body?.requestId,
        mode,
        tutor: useJev ? false : tutorOn,
        transport: "json",
        model: useJev ? resolveTypeSafeModel() : MODEL,
        effort: useJev ? null : (reasoningEffortForCoInvent({ mode, tutor: tutorOn }) ?? null),
        promptVariant: useJev ? "typesafe-jev" : conversationPromptVariant(mode),
      });
      turnLatency.mark("authority_start");
      const emptyProposals = {
        addTechIds: [],
        removeTechIds: [],
        inventionName: null,
        inventionHow: null,
        inventionImpact: null,
      };
      const tutorDenied = await applyOfficialTutor(req, body);
      turnLatency.mark("authority_done");
      if (tutorDenied) {
        recordTurnLatency(turnLatency, "denied");
        const error = tutorDenied.error || "sign_in_required";
        return sendJson(res, tutorDenied.status || 401, {
          error,
          source: "error",
          message: tutorAuthorityMessage(error),
          subscribeUrl: tutorDenied.subscribeUrl || undefined,
          proposals: emptyProposals,
          teaching: [],
        });
      }
      const wantStream = useJev ? false : coInventStreamRequested(req, mode);
      if (wantStream && isConversationalStreamMode(mode)) turnLatency.trace.transport = "sse";
      const outcome = await hostedAi(
        req,
        "co-invent",
        body,
        async (reserved) => {
          if (req.aborted) {
            turnLatency.trace.cancellationPhase = "pre_dispatch";
            const err = new Error("cancelled");
            err.code = "cancelled";
            err.quotaOutcome = "release";
            throw err;
          }
          const slot = gameAdmission.tryAcquire(
            admissionKey({ userId: reserved?.userId, ip: clientIp(req) })
          );
          if (!slot.ok) {
            const err = new Error("still_finishing");
            err.code = "still_finishing";
            err.quotaOutcome = "release";
            throw err;
          }
          try {
            if (req.aborted) {
              turnLatency.trace.cancellationPhase = "pre_dispatch";
              const err = new Error("cancelled");
              err.code = "cancelled";
              err.quotaOutcome = "release";
              throw err;
            }
            let delivery = null;
            if (wantStream && isConversationalStreamMode(mode)) {
              const opened = openCoInventDelivery(res, body);
              writer = opened.writer;
              delivery = turnLatency.watch(opened.delivery);
            }
            turnLatency.startProvider();
            const abort = new AbortController();
            const stopWorkshopTurn = () => abort.abort();
            const hasWorkshopTools = isConversationalPromptMode(mode) && workshopSnapshot(body.context);
            if (hasWorkshopTools) res.once("close", stopWorkshopTurn);
            const signal = hasWorkshopTools
              ? AbortSignal.any([abort.signal, AbortSignal.timeout(CO_INVENT_TURN_MS)])
              : undefined;
            let result;
            try {
              result = await handleCoInvent(body, {
                allowLocal: !CLOUD_AI,
                engine: useJev ? "jev" : "grok",
                maxOutputTokens: reserved?.maxOutputTokens,
                delivery,
                signal,
              });
            } finally {
              if (hasWorkshopTools) res.off("close", stopWorkshopTurn);
            }
            turnLatency.completeProvider(result?._quotaTokens);
            if (writer) finishCoInventDelivery(writer, result);
            return result;
          } catch (e) {
            if (e?.code === "cancelled") turnLatency.trace.cancellationPhase ||= "provider";
            turnLatency.completeProvider(e?.quotaMeasure);
            throw e;
          } finally {
            slot.release();
          }
        },
        quotaMeasureFromResult,
        turnLatency
      );
      if (writer) {
        recordTurnLatency(turnLatency, "ok");
        return;
      }
      if (outcome.cacheLog) res.setHeader("X-FF-AI-Cache", outcome.cacheLog);
      if (!outcome.ok) {
        recordTurnLatency(turnLatency, "denied");
        const gate = outcome.gate || outcome;
        const denied = {
          error: gate.error || "rate_limited",
          source: "error",
          message: quotaDenyMessage(
            gate,
            "This server requires an API secret for co-inventor calls.",
            "Too many co-inventor requests — wait a moment and try again."
          ),
          subscribeUrl: gate.subscribeUrl,
          ...(gate.topUpUrl ? { topUpUrl: gate.topUpUrl } : {}),
          jevAvailable: hasTypeSafeApiKey(),
          proposals: emptyProposals,
          teaching: [],
        };
        if (gate.error === "still_finishing") {
          denied.error = "still_finishing";
          denied.message = "Previous requests are still finishing.";
        }
        return sendJson(res, gate.status || 429, denied);
      }
      recordTurnLatency(turnLatency, "ok");
      return sendJson(res, 200, outcome.result);
    } catch (e) {
      recordTurnLatency(
        turnLatency,
        e?.code === "cancelled" ? "cancelled" : "error"
      );
      if (writer || res.headersSent) {
        failCoInventDelivery(writer, e);
        return;
      }
      console.error("[co-invent]", e.message || e);
      const status = errorStatus(e);
      if (e?.code === "still_finishing") {
        return sendJson(res, 429, {
          error: "still_finishing",
          source: "error",
          message: "Previous requests are still finishing.",
          proposals: {
            addTechIds: [],
            removeTechIds: [],
            inventionName: null,
            inventionHow: null,
            inventionImpact: null,
          },
          teaching: [],
        });
      }
      return sendJson(res, status, {
        error: e?.code || e.message || "Co-inventor failed",
        source: "error",
        ...(e?.decisionsApi ? { retryable: true, decisionsApi: true } : {}),
        message: e?.decisionsApi
          ? e.message || "Assessment unavailable — retry."
          : CLOUD_AI
            ? "The hosted co-inventor is offline."
            : "The co-inventor hit a snag. Try again in a moment.",
        proposals: {
          addTechIds: [],
          removeTechIds: [],
          inventionName: null,
          inventionHow: null,
          inventionImpact: null,
        },
        teaching: [],
      });
    }
  }

  if (
    CONTENT_DIR &&
    req.method === "GET" &&
    req.url &&
    (req.url === "/content" || req.url.startsWith("/content/") || req.url.startsWith("/content?"))
  ) {
    return serveContent(CONTENT_DIR, req, res);
  }

  if (req.method === "GET") {
    return serveStatic(ROOT, req, res, { decisionsApiOnly: DECISIONS_API_ONLY });
  }

  res.writeHead(405);
  res.end("Method not allowed");
});

// Inject AI boundary into rooms (PR10) once handleCoInvent is in scope
if (roomManager) {
  roomManager.coInventHandler = async (body, ctx = {}) => {
    const { room, player } = ctx;
    takeCacheRequest(body, { type: "room", generation: ctx.runGeneration });
    const userId = body?.clerkUserId || null;
    const quotaGrant = body?.quotaGrant || null;
    if (body && typeof body === "object") {
      delete body.clerkUserId;
      delete body.quotaGrant;
    }
    const mode = body?.mode || "chat";
    if (mode === "futurist-consider") {
      throw Object.assign(new Error("Considerations are authored."), { status: 410, code: "considerations_are_authored" });
    }
    const useJev = requestUsesJev(body);
    if (useJev && !DECISIONS_API_ALLOWED_MODES.has(mode)) {
      throw Object.assign(
        new Error(`Mode "${mode}" is disabled in Jev (free) mode.`),
        { status: 403, code: "decisions_api_mode_disabled", decisionsApi: true }
      );
    }
    const tutorOn = Boolean(body?.tutor || body?.context?.tutorMode);
    const turnLatency = createTurnLatency({
      requestId: body?.requestId,
      mode,
      tutor: useJev ? false : tutorOn,
      transport: "room",
      model: useJev ? resolveTypeSafeModel() : MODEL,
      effort: useJev ? null : (reasoningEffortForCoInvent({ mode, tutor: tutorOn }) ?? null),
      promptVariant: useJev ? "typesafe-jev" : conversationPromptVariant(mode),
    });
    const finishLatency = (status) => recordTurnLatency(turnLatency, status);
    try {
    turnLatency.mark("authority_start");
    const checked = room && await roomManager.resolveMissionAsync(room.questMeta?.mission, {
      players: room.players.map(p => ({ id: p.id, clerkUserId: p.clerkUserId || null })),
    });
    if (!checked?.ok) {
      turnLatency.mark("authority_done");
      finishLatency("denied");
      throw Object.assign(new Error(checked?.code || "package_revision_unavailable"), { status: 409 });
    }
    const guarded = portalQuestsEnabled() || CLOUD_AI
      ? await portalQuestAuthority(body, { authorization: player?.authorization || "" })
      : await localQuestAuthority(body, { identity: { enabled: true, signedIn: Boolean(player?.clerkUserId), userId: player?.clerkUserId || null }, entitled: false });
    turnLatency.mark("authority_done");
    if (!guarded.ok) {
      finishLatency("denied");
      throw Object.assign(new Error(guarded.code), { status: guarded.status });
    }
    body.context = guarded.body.context;
    authorizedQuestBodies.add(body);
    if (cacheRequests.has(body)) {
      cacheRequests.get(body).authority = guarded;
      const served = await sharedContent(body, { ...ctx, turnLatency });
      if (served) {
        finishLatency(served.ok ? "ok" : "denied");
        if (!served.ok) throw Object.assign(new Error(served.error), { status: served.status });
        return served.result;
      }
    }
    const kind = body?.mode === "vision" ? "image" : "text";
    const inputTokens = kind === "text" ? estimateInputTokens(body) : 0;
    const skipQuota = decisionsModeSkipsCloudQuota(useJev, mode);
    if (skipQuota && CLOUD_AI && !userId && !player?.clerkUserId) {
      finishLatency("denied");
      throw Object.assign(new Error("Sign in to play Future Forge."), {
        status: 401,
        code: "sign_in_required",
      });
    }
    turnLatency.mark("quota_reserve_start");
    const reserved = skipQuota
      ? { ok: true, skipped: true, reservationId: null }
      : await reserveCloudQuotaForUser({ userId, kind, quotaGrant, inputTokens });
    turnLatency.mark("quota_reserve_done");
    if (!reserved.ok) {
      finishLatency("denied");
      const err = new Error(
        reserved.subscribeUrl
          ? `${reserved.message || "subscription_required"} ${reserved.subscribeUrl}`
          : reserved.message || "subscription_required"
      );
      err.status = reserved.status || 402;
      throw err;
    }
    turnLatency.noteOutputCap(kind === "text" ? reserved.maxOutputTokens : null);
    const settleCreds = {
      userId: reserved.userId || userId,
      settleToken: reserved.settleToken,
    };
    const settle = (measure) =>
      settleCloudQuotaReliable({
        reservationId: reserved.reservationId,
        ...measure,
        bill: kind === "image",
        ...settleCreds,
      });
    if (ctx.cancelled?.()) {
      turnLatency.trace.cancellationPhase = "pre_dispatch";
      if (reserved.reservationId) {
        turnLatency.mark("quota_settle_start");
        await settle({ release: true });
        turnLatency.mark("quota_settle_done");
      }
      finishLatency("cancelled");
      return { cancelled: true, ok: false };
    }
    const slot = gameAdmission.tryAcquire(
      admissionKey({
        userId: reserved.userId || userId || player?.clerkUserId,
        seatId: player?.id,
      })
    );
    if (!slot.ok) {
      if (reserved.reservationId) {
        turnLatency.mark("quota_settle_start");
        await settle({ release: true });
        turnLatency.mark("quota_settle_done");
      }
      finishLatency("denied");
      const err = new Error("still_finishing");
      err.code = "still_finishing";
      throw err;
    }
    try {
      const streamOn =
        !useJev &&
        coInventStreamEnabled() &&
        isConversationalStreamMode(mode) &&
        typeof ctx.onDelta === "function";
      const delivery = streamOn
        ? turnLatency.watch({
            onDelta: (text) => ctx.onDelta(text),
            onReasoning: (text) => ctx.onReasoning?.(text),
            onPhase: (phase) => ctx.onPhase?.(phase),
            shouldStopDelivery: () => Boolean(ctx.cancelled?.()),
          })
        : null;
      turnLatency.startProvider();
      const result = await handleCoInvent(body, {
        allowLocal: !CLOUD_AI,
        engine: useJev ? "jev" : "grok",
        maxOutputTokens: kind === "text" ? reserved.maxOutputTokens || 0 : 0,
        delivery,
      });
      turnLatency.completeProvider(result?._quotaTokens);
      const measure = quotaMeasureFromResult(result);
      if (reserved.reservationId && !measure.retain) {
        turnLatency.mark("quota_settle_start");
        await settle(measure);
        turnLatency.mark("quota_settle_done");
      }
      if (result && typeof result === "object") delete result.endTutoring;
      if (ctx.cancelled?.()) {
        turnLatency.trace.cancellationPhase = "provider";
        finishLatency("cancelled");
        return { cancelled: true, ok: false };
      }
      finishLatency("ok");
      return result;
    } catch (e) {
      turnLatency.completeProvider(e?.quotaMeasure);
      if (reserved.reservationId) {
        turnLatency.mark("quota_settle_start");
        await applyQuotaFailure(settle, e);
        turnLatency.mark("quota_settle_done");
      }
      finishLatency(e?.code === "cancelled" ? "cancelled" : "error");
      throw e;
    } finally {
      slot.release();
    }
    } catch (e) {
      finishLatency("error");
      throw e;
    }
  };
}

function attachRoomSockets() {
// WebSocket for friends rooms
if (ROOMS_ENABLED && roomManager) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD,
  });
  wss.on("connection", (socket, req) => {
    let bound = null; // { room, player }
    const ip = clientIp(req);

    socket.on("message", async (raw) => {
      if (raw != null && Buffer.byteLength(String(raw)) > WS_MAX_PAYLOAD) {
        return safeWs(socket, { type: "error", error: "payload_too_large" });
      }
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return safeWs(socket, { type: "error", error: "bad_json" });
      }

      if (msg.type === "auth") {
        if (!costPolicy.allow("ws-auth", ip).ok) {
          return safeWs(socket, { type: "error", error: "rate_limited" });
        }
        const found = roomManager.findByPlayerToken(msg.token);
        if (!found) return safeWs(socket, { type: "error", error: "unauthorized" });
        bound = found;
        const sid = normalizeSessionId(msg.clientSessionId || msg.clientId);
        if (sid) usage.touchSession(sid);
        roomManager.bindSocket(found.room, found.player, socket);
        return safeWs(socket, {
          type: "hello",
          snapshot: roomManager.snapshotFor(found.room, found.player.id),
        });
      }

      if (!bound) return safeWs(socket, { type: "error", error: "auth_required" });

      const { room, player } = bound;
      // Token still belongs to this room seat
      if (!room.players.includes(player) || !roomManager.rooms.has(room.code)) {
        bound = null;
        return safeWs(socket, { type: "error", error: "room_gone" });
      }

      if (msg.type === "action") {
        const action = msg.action || msg;
        const aType = action?.type || "?";
        const t0 = Date.now();
        const actionKey = `${room.code}:${player.id}`;
        if (!costPolicy.allow("ws-action", actionKey).ok) {
          return safeWs(socket, {
            type: "reject",
            error: "rate_limited",
            actionType: aType,
          });
        }
        // Rate-log spammy actions (vision thrash freezes clients)
        if (!room._actionLog) room._actionLog = { n: 0, byType: Object.create(null), windowStart: t0 };
        if (t0 - room._actionLog.windowStart > 2000) {
          const top = Object.entries(room._actionLog.byType)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([k, v]) => `${k}:${v}`)
            .join(" ");
          if (room._actionLog.n > 8) {
            console.warn(
              `[rooms] ${room.code} action burst ${room._actionLog.n} in 2s · ${top}`
            );
          }
          room._actionLog = { n: 0, byType: Object.create(null), windowStart: t0 };
        }
        room._actionLog.n += 1;
        room._actionLog.byType[aType] = (room._actionLog.byType[aType] || 0) + 1;
        if (aType === "sync_vision" || aType === "sync_challenge_view") {
          console.log(
            `[rooms] ${room.code} ${player.displayName} ${aType} (seat ${player.id.slice(0, 8)})`
          );
        }
        const result = roomManager.applyPlayerAction(room, player, action);
        const ms = Date.now() - t0;
        if (!result.ok) {
          console.log(`[rooms] reject ${room.code} ${player.displayName} ${aType}: ${result.error}`);
          return safeWs(socket, { type: "reject", error: result.error, ...result });
        }
        if (ms > 50) console.log(`[rooms] slow action ${aType} ${ms}ms`);
        return; // patch already broadcast
      }

      if (msg.type === "finish_ai") {
        const result = roomManager.finishVoiceJob(
          room,
          player,
          msg.clientActionId,
          msg.ok !== false && msg.ok !== 0
        );
        if (result?.error === "not_owner") {
          safeWs(socket, { type: "reject", error: result.error });
        }
        return;
      }

      if (msg.type === "cancel_ai") {
        const result = roomManager.cancelAi(room, player, msg.clientActionId);
        if (!result.ok) return safeWs(socket, { type: "reject", error: result.error || "not_pending", clientActionId: msg.clientActionId });
        return;
      }

      if (msg.type === "request_ai") {
        if (!costPolicy.allow("ws-request-ai", `${room.code}:${player.id}`).ok) {
          return safeWs(socket, { type: "reject", error: "rate_limited" });
        }
        // Async — do not block the socket handler on await chain failures
        roomManager
          .requestAi(room, player, msg.payload || msg)
          .then((result) => {
            if (!result.ok) {
              safeWs(socket, { type: "reject", error: result.error || "ai_rejected" });
            }
            // ai_pending / ai_result already broadcast on success path
          })
          .catch((e) => {
            safeWs(socket, { type: "reject", error: e.message || "ai_failed" });
          });
        return;
      }

      if (msg.type === "host") {
        const result = await roomManager.hostCommandAsync(room, player, msg.cmd, {
          ...msg.payload,
          hostToken: msg.hostToken,
          playerToken: player.playerToken,
        });
        if (!result.ok) return safeWs(socket, { type: "reject", error: result.error });
        return safeWs(socket, { type: "host_ok", cmd: msg.cmd, ...result });
      }

      if (msg.type === "ping") {
        return safeWs(socket, { type: "pong", t: Date.now() });
      }

      safeWs(socket, { type: "error", error: "unknown_type" });
    });

    socket.on("close", () => {
      roomManager.unbindSocket(socket);
    });
    socket.on("error", (err) => {
      console.error(
        `[rooms] ws error ${bound?.room?.code || "?"} ${bound?.player?.displayName || "?"} ${err?.code || ""} ${err?.message || err}`
      );
    });
  });
  return wss;
}
return null;
}

const roomWss = attachRoomSockets();
const voiceWss = DECISIONS_API_ONLY
  ? null
  : attachVoiceSockets(server, {
      sessions: voiceSessions,
      getAccessToken: (o) => resolveAccessToken(o),
      maxPayload: WS_MAX_PAYLOAD,
      voice: TTS_VOICE,
      model: VOICE_MODEL,
      onUsage: (event) => usage.record(event),
    });

server.on("upgrade", (req, socket, head) => {
  const path = String(req.url || "").split("?")[0];
  const wss =
    path === "/ws/rooms" ? roomWss : path === VOICE_WS_PATH ? voiceWss : null;
  if (!wss) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

function shutdownUsage(signal) {
  try {
    const pending = voiceSessions.closeAll("shutdown");
    Promise.resolve(pending).catch((e) => {
      console.warn("[voice] close failed:", e.message || e);
    });
  } catch (e) {
    console.warn("[voice] close failed:", e.message || e);
  }
  try {
    usage.close();
  } catch (e) {
    console.warn("[usage] close failed:", e.message || e);
  }
  if (signal) {
    // allow default exit after flush when signal handlers are used
  }
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    shutdownUsage(sig);
    process.exit(0);
  });
}
process.on("beforeExit", () => {
  try {
    usage.flush();
  } catch {
    /* ignore */
  }
});

function onListenError(err) {
  if (err && err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} is already in use (${HOST}).\n` +
        `Stop the other Future Forge process, e.g.:\n` +
        `  fuser -k ${PORT}/tcp\n` +
        `  # or: pkill -f "node server.mjs"\n` +
        `Or start on another port: FF_PORT=8766 npm start`
    );
    process.exit(1);
  }
  throw err;
}

async function afterListen() {
  console.log(`Future Forge → http://127.0.0.1:${PORT} (bound ${HOST})`);
  if (process.env.FF_PORTAL_URL) {
    console.log(
      "Sign in: https://warmersun.com/portal/signin (Clerk's own form). The portal then finishes the device code against the Neon Function."
    );
  }
  if (usage.enabled) {
    console.log(`Usage metrics ON → ${usage._dir}/summary.json (GET /api/usage)`);
  } else {
    console.log("Usage metrics OFF (pass --usage or set FF_USAGE_ENABLED=1 to enable)");
  }
  if (DEVELOPER_MODE) {
    console.log("Developer mode: ON (quest / trend inspect UI)");
  } else {
    console.log("Developer mode: OFF (pass --developer or set FF_DEVELOPER=1 to enable)");
  }
  console.log(CACHE_OPERATIONS.length
    ? `[ai-cache] ${CACHE_MODE} | ${CACHE_OPERATIONS.join(", ")}`
    : "[ai-cache] OFF");
  if (AI_SEARCH_ENABLED) {
    console.log("AI search: ON (web + X on timing assess and idea-sparks)");
  } else {
    console.log("AI search: OFF (pass --ai-search or set FF_AI_SEARCH=1 to enable)");
  }
  if (coInventStreamEnabled()) {
    console.log(
      "Co-invent stream: ON (FF_CO_INVENT_STREAM=1 · conversational modes when Accept is text/event-stream)"
    );
  } else {
    console.log("Co-invent stream: OFF (set FF_CO_INVENT_STREAM=1 to enable)");
  }
  try {
    const scanned = await scanQuestsFolder(QUESTS_DIR, { packageRegistry: localPackageRegistry.registry });
    console.log(
      `Local Quests (Library): ${scanned.quests.length} tile(s) in ${scanned.dir}`
    );
    if (scanned.errors.length) {
      console.warn(
        `  ${scanned.errors.length} local file(s) skipped:`,
        scanned.errors.map((e) => `${e.file} (${e.error})`).join(", ")
      );
    }
  } catch (e) {
    console.warn(`Local Quests: scan failed for ${QUESTS_DIR}:`, e.message || e);
  }
  if (portalQuestsEnabled()) {
    console.log("Official quests: portal (object storage is read there)");
  } else if (QUESTS_REMOTE_URL) {
    console.log(`Remote Quests catalog: ${QUESTS_REMOTE_URL}`);
    try {
      const remote = await fetchRemoteQuestCatalog(QUESTS_REMOTE_URL);
      console.log(
        `  → ${remote.quests.length} official tile(s)${remote.ok ? "" : " (fetch issues)"}${
          remote.cached ? " [cache]" : ""
        }`
      );
      if (remote.errors.length) {
        console.warn(
          `  ${remote.errors.length} remote issue(s):`,
          remote.errors
            .slice(0, 5)
            .map((e) => `${e.file} (${e.error})`)
            .join(", ")
        );
      }
    } catch (e) {
      console.warn(`  Remote catalog failed:`, e.message || e);
    }
  } else {
    console.log("Remote Quests catalog: OFF (FF_QUESTS_REMOTE_URL empty/off)");
  }
  if (TRENDS_REMOTE_URL) {
    console.log(`Remote Trends catalog: ${TRENDS_REMOTE_URL}`);
    try {
      const remote = await fetchRemoteTrendCatalog(TRENDS_REMOTE_URL);
      console.log(
        `  → ${remote.trends.length} trend(s)${remote.ok ? "" : " (fetch issues)"}${
          remote.cached ? " [cache]" : ""
        }`
      );
    } catch (e) {
      console.warn(`  Trends catalog failed:`, e.message || e);
    }
  } else {
    console.log("Remote Trends catalog: OFF (FF_TRENDS_REMOTE_URL empty/off)");
  }
  logPredictionsLoad(lastPredictionsLoad());
  const joinOrigin = joinOriginFromEnv();
  if (joinOrigin) {
    console.log(`Join: ${joinOrigin}`);
  }
  const urls = lanJoinUrls();
  if (urls.length) {
    console.log("LAN (same Wi‑Fi) — friends open one of:");
    for (const u of urls) console.log(`  ${u}`);
  } else {
    console.log("LAN: no private IPv4 found — check Wi‑Fi / ethernet");
  }
  if (ROOMS_ENABLED) {
    if (CLOUD_AI || portalQuestsEnabled()) console.warn("Friends package quests require per-seat portal credentials and are denied; ordinary rooms remain available.");
    console.log(
      `Friends rooms: ON · WS /ws/rooms · maxRooms=${MAX_ROOMS} (FF_ENABLE_ROOMS=0 to disable)`
    );
  } else {
    console.log("Friends rooms: OFF");
  }
  if (process.env.FF_TRUST_PROXY === "1") {
    console.log("Trust proxy: ON (X-Forwarded-For used for rate limits)");
  } else {
    console.log("Trust proxy: OFF (socket IP only — set FF_TRUST_PROXY=1 behind a reverse proxy)");
  }
  if (API_SECRET) {
    console.log("API secret: ON (expensive POST routes require FF_API_SECRET)");
  }
  if (DECISIONS_API_ONLY) {
    console.log(
      `Decisions API only (FF_DECISIONS_API_ONLY=1): TypeSafe Jev · model ${resolveTypeSafeModel()} · key ${hasTypeSafeApiKey() ? "configured" : "MISSING"}`
    );
  } else {
    try {
      const token = await resolveAccessToken();
      if (token && authInfo.source === "supergrok") {
        console.log(
          `Co-inventor (Grok): SuperGrok session${authInfo.email ? ` (${authInfo.email})` : ""} · model ${MODEL}`
        );
      } else if (token) {
        console.log(`Co-inventor (Grok): API key auth · model ${MODEL}`);
      } else {
        console.log("Co-inventor (Grok): local only — run `grok login` or set FF_XAI_API_KEY");
      }
    } catch (e) {
      console.log("Co-inventor (Grok): local only —", e.message);
    }
    console.log(
      `Free tier (Jev): TypeSafe ${resolveTypeSafeModel()} · key ${hasTypeSafeApiKey() ? "configured" : "not set"}`
    );
  }
}

server.on("error", onListenError);
server.listen(PORT, HOST, () => {
  afterListen().catch((e) => console.warn(e));
});

function safeWs(socket, obj) {
  try {
    if (socket.readyState === 1) socket.send(JSON.stringify(obj));
  } catch {
    /* ignore */
  }
}
