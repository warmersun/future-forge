// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { originalQuestContext } from "./quest-request-authority.mjs";
import { authoritativeQuestContext } from "./quest-world-context.mjs";
import { parsePackageRef } from "./package-paths.mjs";
import { resolveAiSearchEnabled, searchSystemLineForMode, searchToolsForMode } from "./ai-search.mjs";
import { buildFastPayload, fastEvalSystem, fastEvalUserContent, fastCandidate, sanitizeFast } from "./fast-eval.mjs";
import { buildWishMatchPrompt, buildWishSparksPrompt, wishCandidate, sanitizeWishSparks, sanitizeWishMatch } from "./wish-first.mjs";
import { curatedSeedById, localScenariosForGlobal, TECHS } from "../data.js";
import { normalizeMission } from "../mission-normalize.js";
import { resolveBriefBeats, briefBeatWantsImagine, briefBeatImagePrompt } from "../brief-beats.js";
import { buildHeroInventionSceneDescription, buildSuperpowerSceneDescription, superheroDomainsForTechIds, SUPERPOWERS } from "../superpowers.js";
import { extractDiscoveryClues, synthesizeHmwCandidates, SIT_LENSES, SCAMPER_LENSES, sanitizeWorkbenchDrafts } from "../board/workbench-methods.js";
import { normalizeIdeas } from "../idea-cards.js";
import { resolveTechTrack, scenarioMilestones } from "../ontology/index.js";
import { layerCapabilityTrends } from "../capability-trend.js";
import { SUMMARY_CAP } from "../quest-summary.js";

const IMAGES = ["briefing-still", "card-art"];
const REMIX = ["sit", "scamper"];
const METHODS = ["discover", "define", "seed", ...REMIX];
const SOLUTIONS = ["seed", ...REMIX].map(method => `workbench-lens/${method}`);
const OPERATIONS = new Set(["wish-sparks", "wish-match", "idea-sparks", "fill-quest-summary", "assess-feasibility", ...IMAGES,
  ...METHODS.map(method => `workbench-lens/${method}`)]);
const techs = new Map(TECHS.map(t => [t.id, t]));
const uuid = value => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const record = value => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
const distinct = rows => new Set(rows).size === rows.length;
const digest = string => createHash("sha256").update(string).digest("hex");
function requireValid(condition, status = 400, code = "invalid_cache_request") {
  if (!condition) throw Object.assign(new Error(code), { status, code });
}
function keys(obj, allowed) {
  requireValid(record(obj) && Object.keys(obj).every(k => allowed.includes(k)));
}

// Sorted record keys, ordered lists, no implicit nulls or delimiter joining.
// Trusted authored JSON can include decimal trend values. Keep those explicitly
// typed, distinct from strings. The wire selector grammar has no decimals.
function canonical(value, depth = 0) {
  requireValid(depth <= 32);
  if (value === null || typeof value === "boolean" || typeof value === "string" || Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Number.isFinite(value) && !Number.isInteger(value)) return `d${String(value)}`;
  if (Array.isArray(value)) return `[${value.map(v => canonical(v, depth + 1)).join(",")}]`;
  requireValid(record(value));
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k], depth + 1)}`).join(",")}}`;
}
const hash = value => digest(canonical(value));

function root(authority, raw, mode) {
  const ctx = authority.body.context;
  if (ctx.packageRef != null || raw.packageRef != null || authority.body.packageRef != null) {
    const ref = parsePackageRef(ctx.packageRef);
    requireValid(ref && ctx.trust === "official" && ref.questId === raw.questId && ctx.mission?.id === ref.questId &&
      ctx.questId === ref.questId && (!raw.packageRef || isDeepStrictEqual(ref, raw.packageRef)), 403, "cache_authority_required");
    // Old portals may not have projected all the fields yet. Never fill from
    // a partial mission or fall back to a built-in with the same name.
    if (!Number.isSafeInteger(ctx.mission.startYear) || !Array.isArray(ctx.crises) || !Array.isArray(ctx.crisisMeters)) return null;
    return { ctx, scope: hash([1, "package", ref]) };
  }
  const entry = curatedSeedById(raw.seedId);
  if (!entry || entry.seedId !== raw.seedId) return null;
  const variant = localScenariosForGlobal(entry.themeId, { count: 4, salt: 0 })
    .find(m => m.id === raw.questId && m.seedId === entry.seedId);
  if (!variant) return null;
  const mission = normalizeMission(variant, entry.themeId);
  const rebuilt = authoritativeQuestContext({ mode }, { ok: true, record: { id: mission.id, mission } });
  if (!rebuilt.ok) return null;
  return { ctx: rebuilt.context, scope: hash([1, "builtin", entry.seedId, mission]) };
}

function initialWorld(raw, mission) {
  if (raw.year !== mission.startYear || !isDeepStrictEqual(raw.pressure, mission.pressure)) return false;
  for (const k of ["considerationIds", "considerations", "activeConsiderationIds"]) {
    if (raw[k] !== undefined && (!Array.isArray(raw[k]) || raw[k].length)) return false;
  }
  if (raw.rules !== undefined) {
    const rules = mission.rules || [];
    if (!isDeepStrictEqual(raw.rules, rules) && !isDeepStrictEqual(raw.rules, rules.map(r => ({ status: "active", ...r })))) return false;
  }
  return true;
}

// Explicit projection: even the authorized context contains private player
// fields on conventional calls. Never spread that object into shared calls.
function textContext(ctx, mode) {
  const mission = structuredClone(ctx.mission);
  const context = { mode, mission, year: mission.startYear, availableTechs: [] };
  for (const field of ["globalId", "globalTitle", "themeName", "missionTitle", "missionScene", "stakeholder", "place",
    "spotlightTechId", "spotlightTechName", "crises", "crisisRoles", "crisisMeters", "focus", "character", "rules",
    "grounding", "sourceInquiry", "sourceConstraint", "predictionsBank", "predictionsBankId", "trends", "packageRef"]) {
    if (ctx[field] !== undefined) context[field] = structuredClone(ctx[field]);
  }
  return context;
}

function checkRef(ref) {
  keys(ref, ["setRef", "index"]);
  requireValid(uuid(ref.setRef) && Number.isInteger(ref.index) && ref.index >= 0 && ref.index < 4);
}
function parentLoader(scope, resolve) {
  const loaded = new Map();
  return {
    parents: () => [...loaded.keys()],
    async item(ref, allowed) {
      checkRef(ref);
      if (!loaded.has(ref.setRef)) loaded.set(ref.setRef, await resolve(scope, ref.setRef));
      const deal = loaded.get(ref.setRef);
      requireValid(deal && allowed.includes(deal.operation) && (deal.scope === undefined || deal.scope === scope) &&
        (deal.setRef === undefined || deal.setRef === ref.setRef) && deal.result?.source === "ai", 409, "invalid_cache_parent");
      const key = deal.operation === "wish-sparks" ? "wishes" : deal.operation === "wish-match" ? "cards" : "ideas";
      const rows = deal.result[key];
      requireValid(Array.isArray(rows) && rows[ref.index], 409, "invalid_cache_parent");
      return { item: rows[ref.index], operation: deal.operation, receiptDay: deal.receiptDay };
    },
  };
}

function selectedTechs(ids, max) {
  requireValid(Array.isArray(ids) && ids.length <= max && distinct(ids) && ids.every(id => techs.has(id)));
  return ids.map(id => {
    const t = techs.get(id);
    return { id, name: t.name, domain: t.domain || null, summary: t.summary || "", readyYear: t.readyYear || t.softHorizon || null };
  });
}

function selectUseCases(context, selections) {
  const techId = context.techIds[0];
  requireValid(techId && selections.length <= 12);
  const quest = { ...context.mission, trends: context.trends };
  const bank = context.predictionsBank;
  const trends = layerCapabilityTrends({ catalog: [], bankTrends: bank?.trends, questTrends: quest.trends })
    .filter(t => t.techId === techId);
  const supplementalMilestones = quest.trends?.length ? scenarioMilestones(quest, bank, context.year)
    .filter(item => item.supplemental && item.techId === techId).map(item => item.milestone) : [];
  const track = resolveTechTrack(techId, { quest, supplementalMilestones, trends, bankAttribution: bank?.attribution });
  const selected = selections.map(input => {
    const row = typeof input === "string" ? { id: input } : input;
    keys(row, ["id", "techId", "milestoneId"]);
    requireValid((row.techId === undefined || row.techId === techId) && typeof row.id === "string" && row.id.length <= 120);
    const matches = track.milestones.filter(ms => row.milestoneId === undefined || row.milestoneId === ms.id)
      .flatMap(ms => ms.useCases || []).filter(uc => uc.id === row.id);
    requireValid(matches.length === 1);
    return matches[0];
  });
  context.useCaseIds = selected.map(row => row.id);
  requireValid(distinct(context.useCaseIds));
  context.useCaseHint = selected.map(row => row.title.slice(0, 80)).join("; ");
}

async function workbench(context, method, selection, loader) {
  keys(selection, ["method", "flow", "techIds", "lenses", "briefRef", "clueRefs", "seedRef", "useCases"]);
  const { flow, techIds, lenses, briefRef, clueRefs = [], seedRef, useCases = [] } = selection;
  const remix = REMIX.includes(method);
  const framing = method === "discover" || method === "define";
  requireValid(selection.method === method && ["problem-first", "tech-first"].includes(flow));
  const allowed = remix ? (method === "sit" ? SIT_LENSES : SCAMPER_LENSES).map(l => l.id) : [method];
  requireValid(Array.isArray(lenses) && lenses.length && distinct(lenses) && lenses.every(lens => allowed.includes(lens)));
  if (lenses.length > 4) return false;
  const availableTechs = selectedTechs(techIds, framing ? 0 : 1);
  requireValid(Array.isArray(useCases) && Array.isArray(clueRefs) && clueRefs.length <= 6 && distinct(clueRefs.map(hash)));
  requireValid(!framing || (briefRef == null && !useCases.length));
  requireValid(remix ? !!seedRef : seedRef == null);
  requireValid(!clueRefs.length || method === "define" || typeof briefRef === "string");
  requireValid(framing || remix || techIds.length || flow === "problem-first");
  const scarcity = context.crises[0]?.name || "";
  Object.assign(context, { method, lenses, techIds, availableTechs, problemFirst: flow === "problem-first", scarcity, eases: scarcity });
  if (useCases.length) selectUseCases(context, useCases);
  const authored = extractDiscoveryClues(context.mission, context.crises, context.rules);
  const clues = [];
  for (const ref of clueRefs) {
    if (typeof ref === "string") {
      const clue = authored.find(c => c.id === ref);
      requireValid(clue);
      clues.push(clue);
    } else {
      const { item } = await loader.item(ref, ["workbench-lens/discover"]);
      requireValid(item.method === "discover" && safe(item.title, 72) && safe(item.howText, 360), 409, "invalid_cache_parent");
      clues.push({ kind: "insight", title: item.title, detail: item.howText });
    }
  }
  if (method === "define") context.discoveryNotes = clues.map(c => `${c.title}: ${c.detail}`);
  if (briefRef != null) {
    const brief = typeof briefRef === "string" ? synthesizeHmwCandidates(context.mission, context.crises, clues).find(b => b.id === briefRef)
      : (await loader.item(briefRef, ["workbench-lens/define"])).item;
    requireValid(safe(brief?.howText, 280), 409, "invalid_cache_parent");
    context.hmwBrief = brief.howText;
  }
  if (remix) {
    const { item } = await loader.item(seedRef, SOLUTIONS);
    requireValid(safe(item.title, 72) && safe(item.howText, 360) && (!item.techId || item.techId === techIds[0]), 409, "invalid_cache_parent");
    context.seedTitle = item.title;
    context.seedText = item.howText;
    context.unboundRemix = !techIds.length && item.techStatus === "unbound";
  }
  return true;
}

async function imageRequest(operation, selection, mission, loader, imageRecipe) {
  const { superheroMode } = selection;
  requireValid(typeof superheroMode === "boolean");
  let kind, prompt, heroDomains = [];
  if (operation === "briefing-still") {
    keys(selection, ["beatIndex", "superheroMode"]);
    requireValid(Number.isSafeInteger(selection.beatIndex) && selection.beatIndex >= 0);
    const beat = resolveBriefBeats(mission)[selection.beatIndex];
    if (!beat || !briefBeatWantsImagine(beat)) return null;
    kind = "brief";
    prompt = briefBeatImagePrompt(beat, { place: mission.place });
  } else {
    keys(selection, ["itemRef", "superheroMode"]);
    const { item, operation: parent } = await loader.item(selection.itemRef, ["wish-match", "idea-sparks", ...SOLUTIONS]);
    // Spark ids are minted below, not copied from the provider or browser.
    const techId = parent === "idea-sparks" ? TECHS.find(t => item.id === sparkId(t.id, selection.itemRef.index))?.id : item.techId;
    requireValid(techs.has(techId) || (SOLUTIONS.includes(parent) && techId === null), 409, "invalid_cache_parent");
    const techIds = [techId, item.secondaryTechId].filter(Boolean);
    if (superheroMode) heroDomains = superheroDomainsForTechIds(techIds);
    if (parent === "wish-match") {
      requireValid(safe(item.draftHow, 500) && safe(item.superpowerTitle, 70), 409, "invalid_cache_parent");
      kind = superheroMode ? "superpower" : "idea";
      prompt = superheroMode ? buildSuperpowerSceneDescription({ card: item, mission }) : item.draftHow;
    } else {
      requireValid(safe(item.imagePrompt, 400) && safe(item.title, 72), 409, "invalid_cache_parent");
      kind = techId ? "idea" : "plain";
      prompt = superheroMode ? buildHeroInventionSceneDescription({ title: item.title, howText: item.imagePrompt, techIds, place: mission.place }) : item.imagePrompt;
    }
  }
  const imageBody = { id: hash([operation, selection]), kind, superheroMode, heroDomains, prompt };
  const recipe = imageRecipe(imageBody);
  requireValid(recipe?.prompt && ["edit", "generate"].includes(recipe.imageMode) &&
    (recipe.imageMode === "edit") === !!recipe.heroRefDataUrl, 503, "cache_image_unavailable");
  return { imageBody, recipe, rendering: { version: 1, kind, heroDomains, imageMode: recipe.imageMode, aspect: "16:9", format: "b64_json",
    prompt: digest(recipe.prompt), reference: recipe.heroRefDataUrl ? digest(recipe.heroRefDataUrl) : null } };
}

// A verdict belongs to one immutable card, not to the player's copy of its text.
// The parent receipt pins the search window across retries and midnight.
async function initialAssessment(context, selection, loader, tools) {
  keys(selection, ["itemRef"]);
  const { item, operation, receiptDay } = await loader.item(selection.itemRef, ["wish-match", ...SOLUTIONS]);
  const wish = operation === "wish-match";
  const unbound = !wish && item.techStatus === "unbound" && item.techId === null;
  requireValid(unbound || (techs.has(item.techId) && (wish || item.techStatus === "committed")), 409, "invalid_cache_parent");
  context.inventionHow = wish ? item.draftHow : item.howText;
  requireValid(safe(context.inventionHow, wish ? 500 : 360), 409, "invalid_cache_parent");
  context.selectedTechIds = unbound ? [] : [item.techId];
  context.availableTechs = selectedTechs(context.selectedTechIds, 1);
  const mode = context.mode;
  const system = fastEvalSystem(mode, context);
  const user = fastEvalUserContent(mode, context);
  if (!tools) return { system, user };
  requireValid(typeof receiptDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(receiptDay), 409, "invalid_cache_parent");
  return { system: `${system}\n${searchSystemLineForMode(mode)}`, user, tools, receiptDay };
}

export async function prepareCacheRequest({ body, request, authority, resolve, imageRecipe,
  searchEnabled = resolveAiSearchEnabled(process.argv.slice(2)) }) {
  requireValid(authority?.ok && authority.body?.context, 403, "cache_authority_required");
  keys(request, ["v", "operation", "selection", "intent", "previousSetRef"]);
  const { operation, intent, previousSetRef } = request;
  requireValid(request.v === 1 && OPERATIONS.has(operation) && record(request.selection));
  const image = IMAGES.includes(operation);
  const assessment = operation === "assess-feasibility";
  const common = image || operation === "fill-quest-summary";
  const positionless = common || assessment;
  const [mode, method] = image ? ["idea-image"] : operation.split("/");
  requireValid(body.mode === mode && (intent === "open" ? previousSetRef == null :
    (intent === "resume" || (intent === "more" && (method || operation === "idea-sparks"))) && uuid(previousSetRef)));
  keys(body, ["context", "messages", "mode", "clientSessionId", "requestId", "aiEngine", "runId", "packageRef"]);
  requireValid(body.messages === undefined || (Array.isArray(body.messages) && !body.messages.length));
  const raw = originalQuestContext(authority) || body.context;
  keys(raw, ["questId", "packageRef", "seedId", "year", "pressure", "rules", "considerations", "considerationIds",
    "activeConsiderationIds", "runId", "cloudRunId"]);
  requireValid(Buffer.byteLength(canonical(request)) <= 32768);
  const tools = searchToolsForMode(mode, searchEnabled);
  if ((tools && !assessment) || (body.aiEngine && body.aiEngine !== "grok")) return null;
  const world = root(authority, raw, mode);
  if (!world || (!common && !initialWorld(raw, world.ctx.mission))) return null;
  const { ctx, scope } = world;
  const selection = structuredClone(request.selection);
  const loader = parentLoader(scope, resolve);
  const spec = { scope, operation, positionless };
  const descriptor = { format: 1, scope, operation, selection, language: "en" };
  if (image) {
    const art = await imageRequest(operation, selection, ctx.mission, loader, imageRecipe);
    if (!art) return null;
    spec.imageBody = art.imageBody;
    spec.imageRecipe = art.recipe;
    descriptor.recipe = art.rendering;
  } else if (assessment) {
    spec.context = textContext(ctx, mode);
    const prompt = await initialAssessment(spec.context, selection, loader, tools);
    descriptor.recipe = { text: 1, result: 1, prompt: hash(prompt) };
  } else {
    const context = textContext(ctx, mode);
    if (method) {
      if (!await workbench(context, method, selection, loader)) return null;
    } else if (mode === "idea-sparks") {
      keys(selection, ["focusTechId", "techIds"]);
      const ids = selection.techIds ?? [selection.focusTechId];
      context.availableTechs = selectedTechs(ids, 1);
      requireValid(ids.length && ids[0] === selection.focusTechId);
      context.focusTechId = ids[0];
      selection.techIds = ids;
    } else if (mode === "wish-match") {
      keys(selection, ["wishItemRef"]);
      const { item } = await loader.item(selection.wishItemRef, ["wish-sparks"]);
      requireValid(safe(item, 120), 409, "invalid_cache_parent");
      context.wish = item;
      context.availableTechs = TECHS.filter(t => Object.hasOwn(SUPERPOWERS, t.id)).map(({ id, name }) => ({ id, name }));
    } else {
      keys(selection, []);
      if (mode === "fill-quest-summary" && (ctx.mission.summary?.trim() || !ctx.missionScene?.trim())) return null;
    }
    spec.context = context;
    const prompt = mode === "wish-match" ? buildWishMatchPrompt(context) : mode === "wish-sparks" ? buildWishSparksPrompt(context)
      : { system: fastEvalSystem(mode, context), payload: buildFastPayload(mode, context) };
    descriptor.recipe = { text: 1, result: 1, prompt: hash(prompt) };
  }
  return { ...spec, family: hash(descriptor), parents: loader.parents() };
}

const safe = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max &&
  !/[<>\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:https?|data|javascript):/i.test(value);
const sparkId = (techId, index) => `spark-${techId}-${index}`;
// Numeric comparisons are text, not markup. Keep the original text for display.
const displayable = value => typeof value === "string" && safe(value.replace(/[<>](?==?\s*\d)/g, "#"), 4096);
const fingerprint = text => digest(text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase());
function checkedSet(result, titles, mechanisms) {
  const fingerprints = mechanisms.map(fingerprint);
  return distinct(fingerprints) ? { result, titles, fingerprints } : null;
}

// A private answer is never a parent or a cache entry. Reconstruct it from the
// same provider evidence, not the outward object with Inspect/quota metadata.
export function privateCacheResult(operation, output, context) {
  const [mode, method] = operation.split("/");
  const evidence = wishCandidate(output) || fastCandidate(output);
  if (!OPERATIONS.has(operation) || evidence?.mode !== mode || !record(evidence.parsed)) return null;
  const raw = evidence.parsed;
  let result, mechanisms;
  if (mode === "wish-sparks") {
    result = sanitizeWishSparks(raw);
    mechanisms = result.wishes;
  } else if (mode === "wish-match") {
    result = sanitizeWishMatch(raw, context);
    mechanisms = result.cards.map(card => card.draftHow);
  } else if (mode === "idea-sparks") {
    // Don't bill for a fully local fallback or assign it shared provenance.
    const ideas = normalizeIdeas(raw.ideas);
    result = { source: "ai", ideas };
    mechanisms = ideas.map(row => row.insertText);
  } else if (method && context.method === method) {
    const ideas = sanitizeWorkbenchDrafts(raw.ideas, context);
    result = { source: "ai", ideas };
    mechanisms = ideas.map(row => row.howText);
  } else return null;
  const rows = result.cards || result.ideas || result.wishes;
  if (!rows.length || !rows.every(row => typeof row === "string" ? displayable(row) :
    Object.values(row).flat().every(value => value == null || value === "" || displayable(value)))) return null;
  return { result, fingerprints: [...new Set(mechanisms.map(fingerprint))] };
}

// Require evidence from the actual sanitizer. Rebuild from checked raw rows, not
// the mutable outward result (which may contain Inspect, usage or local padding).
export function validateCacheResult(operation, output, context) {
  const [mode, method] = operation.split("/");
  const evidence = wishCandidate(output) || fastCandidate(output);
  if (!OPERATIONS.has(operation) || evidence?.mode !== mode || !record(evidence.parsed)) return null;
  const raw = evidence.parsed;
  if (mode === "assess-feasibility") {
    if (context.backcastCandidates || typeof (raw.timing || raw).level !== "string") return null;
    const result = sanitizeFast(mode, raw, "ai", context);
    return displayable(result.timing?.reason) && result.timing.reason.length <= 400 ? checkedSet(result, [], []) : null;
  }
  if (mode === "fill-quest-summary") {
    if (typeof raw.summary !== "string") return null;
    const result = sanitizeFast(mode, raw, "ai", context);
    return displayable(result.summary) && result.summary.length <= SUMMARY_CAP ? checkedSet(result, [], []) : null;
  }
  if (mode === "wish-sparks") {
    if (!Array.isArray(raw.wishes) || raw.wishes.length !== 3 || !raw.wishes.every(w => safe(w, 120))) return null;
    const result = sanitizeWishSparks(raw);
    return result.wishes.length === 3 ? checkedSet(result, result.wishes, result.wishes) : null;
  }
  if (mode === "wish-match") {
    const { cards } = raw;
    if (!Array.isArray(cards) || ![3, 4].includes(cards.length)) return null;
    const ids = new Set(context.crises.map(c => c.id));
    for (const row of cards) {
      if (!record(row) || !context.availableTechs.some(t => t.id === row.techId) ||
          !safe(row.superpowerTitle, 70) || !safe(row.superpowerPitch, 220) || !safe(row.wishBridge, 260) ||
          !safe(row.draftTitle, 90) || !safe(row.draftHow, 500) || !Array.isArray(row.targetCrisisIds) ||
          (ids.size && !row.targetCrisisIds.length) || row.targetCrisisIds.length > 2 ||
          !distinct(row.targetCrisisIds) || !row.targetCrisisIds.every(id => ids.has(id))) return null;
    }
    const result = sanitizeWishMatch(raw, context);
    return result.cards.length === cards.length ? checkedSet(result,
      result.cards.map(c => c.draftTitle), result.cards.map(c => c.draftHow)) : null;
  }
  const spark = mode === "idea-sparks";
  if (!spark && (mode !== "workbench-lens" || context.method !== method)) return null;
  const remix = REMIX.includes(method);
  const framing = method === "discover" || method === "define";
  const count = remix ? context.lenses.length : 3;
  if (!Array.isArray(raw.ideas) || raw.ideas.length !== count) return null;
  const meters = context.crisisMeters.map(m => m.label);
  const ideas = [];
  for (const [i, row] of raw.ideas.entries()) {
    if (!record(row) || !safe(row.title, spark ? 60 : 72) ||
        (!framing && !safe(row.imagePrompt, 400)) ||
        (row.eases && !meters.includes(row.eases))) return null;
    if (spark) {
      if (!safe(row.insertText, 280) || !safe(row.blurb, 140)) return null;
      ideas.push({ ...row, id: sparkId(context.focusTechId, i) });
    } else {
      if (row.lens !== (remix ? context.lenses[i] : method) || !safe(row.howText, method === "define" ? 280 : 360) ||
          row.howText.trim().replace(/\s+/g, " ").length < 12 ||
          (method === "define" && !/^how might we .+\?$/i.test(row.howText.trim())) ||
          (row.techId !== null && !context.techIds.includes(row.techId)) || row.secondaryTechId != null ||
          !["plain", "bits", "atoms", "split"].includes(row.world) || (framing && row.world !== "plain") ||
          (row.lensLabel && !safe(row.lensLabel, 48))) return null;
      ideas.push({ ...row, id: `${method}-${i}` });
    }
  }
  const result = sanitizeFast(mode, { ideas }, "ai", context);
  if (result.ideas.length !== count || result.ideas.some((item, i) =>
    item.title !== ideas[i].title.trim() || (spark ? item.insertText !== ideas[i].insertText.trim()
      : item.howText !== ideas[i].howText.trim().replace(/\s+/g, " ") || item.techId !== ideas[i].techId))) return null;
  return checkedSet(result, result.ideas.map(row => row.title), result.ideas.map(row => spark ? row.insertText : row.howText));
}
