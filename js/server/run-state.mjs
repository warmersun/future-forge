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
 * C3 continue: workshop snapshot (pathway board + play state + chats). No data-URL art.
 */

import { sanitizeQuestId } from "./cloud-save.mjs";
import { MAX_SAVED_SERIES, sanitizeDealState, itemFields } from "../ai-deal-state.js";
import { boardForWire } from "../board/board-state.js";
import { parseCompanion } from "../companion.js";
import { BANK_PIN_MAX_BYTES, isRefId } from "../companion-context.js";
import { validatePredictionsBank } from "../sim/world-foresight.js";
import { validateConsiderationDeck } from "../authored-considerations.js";
import { curatedSeedById } from "../data.js";
import { sanitizeStoredConsiderations } from "../sim/considerations.js";
import { prepareRunWorld } from "../sim/run-world.js";
import { validateContinueWorld } from "../cloud/continue.js";

function validPackageRef(ref, questId) {
  const id = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
  return ref && typeof ref === "object" && !Array.isArray(ref) &&
    typeof ref.packageId === "string" && id.test(ref.packageId) &&
    typeof ref.questId === "string" && id.test(ref.questId) &&
    typeof ref.revision === "string" && /^sha256:[0-9a-f]{64}$/.test(ref.revision) &&
    (!questId || ref.questId === questId);
}

function refForWire(ref) {
  return { packageId: ref.packageId, revision: ref.revision, questId: ref.questId };
}

export const RUN_STATE_MAX_BYTES = 400_000;
export const CHAT_LANE_MAX = 80;
export const CHAT_CONTENT_MAX = 4000;
export const PLAY_STRING_MAX = 8000;
export const TECH_IDS_MAX = 24;

function looksInline(s) {
  return typeof s === "string" && s.startsWith("data:");
}

function clipStr(raw, max) {
  if (raw == null) return "";
  return String(raw).slice(0, max);
}

function optionalInt(raw, min, max) {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const i = Math.trunc(n);
  if (i < min || i > max) return null;
  return i;
}

function sanitizeTechIds(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (out.length >= TECH_IDS_MAX) break;
    const id = sanitizeQuestId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sanitizePressure(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  try {
    const json = JSON.stringify(raw);
    if (json.length > 8_000 || looksInline(json)) return null;
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * @param {unknown} raw
 * @returns {object|null}
 */
/**
 * Theme-generated missions are not in GET /api/quests. Keep a stub so Continue
 * can start without the hosted catalog.
 * @param {unknown} raw
 */
export function sanitizeMissionStub(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = sanitizeQuestId(raw.id);
  if (!id) return null;
  const stub = {
    id,
    globalId: clipStr(raw.globalId, 80) || null,
    title: clipStr(raw.title, 200),
    place: clipStr(raw.place, 200),
    scene: clipStr(raw.scene, PLAY_STRING_MAX),
    startYear: optionalInt(raw.startYear, 2020, 2200),
    collapseYear: optionalInt(raw.collapseYear, 2020, 2300),
    yearsPerTurn: optionalInt(raw.yearsPerTurn, 1, 10),
    pressure: sanitizePressure(raw.pressure),
    pressureRise: sanitizePressure(raw.pressureRise),
    winMax: sanitizePressure(raw.winMax),
    pressureDesc: sanitizePressure(raw.pressureDesc),
    suggested: sanitizeTechIds(raw.suggested),
    source: clipStr(raw.source, 40) || "play",
    isLearningModule: Boolean(raw.isLearningModule),
  };
  if (raw.predictionBankId != null) {
    if (!isRefId(raw.predictionBankId)) stub.packageRefError = "package_dependency_missing";
    else stub.predictionBankId = raw.predictionBankId;
  }
  if (raw.packageRef != null) {
    if (!validPackageRef(raw.packageRef, id)) stub.packageRefError = "package_reference_forbidden";
    else stub.packageRef = refForWire(raw.packageRef);
  }
  if (raw.runWorld?.trust === "local-import") {
    const pinned = sanitizePinnedBank(raw.runWorld.bank);
    const ready = prepareRunWorld(raw, { year: raw.startYear });
    if (pinned.error) stub.predictionsBankError = pinned.error;
    else if (!ready.ok) stub.packageRefError = ready.error;
    else stub.runWorld = ready.world;
  }
  if (!raw.packageRef && typeof raw.seedId === "string" && curatedSeedById(raw.seedId)) {
    stub.seedId = raw.seedId.trim();
  }
  if (raw.considerationDeck && (!raw.packageRef || stub.runWorld?.trust === "local-import")) {
    const { deck } = validateConsiderationDeck(raw.considerationDeck, {
      questId: stub.seedId || id,
      bank: stub.runWorld?.bank,
    });
    if (deck && !hasInlineData(deck)) stub.considerationDeck = deck;
  }
  if (Array.isArray(raw.crisisRoles)) {
    stub.crisisRoles = raw.crisisRoles.map((x) => clipStr(x, 40)).filter(Boolean).slice(0, 8);
  }
  if (typeof raw.module === "string") stub.module = clipStr(raw.module, 120);
  if (raw.lesson != null) stub.lesson = optionalInt(raw.lesson, 0, 99);
  if (raw.totalLessons != null) stub.totalLessons = optionalInt(raw.totalLessons, 0, 99);
  const access = raw.access === "open" || raw.access === "account" || raw.access === "paid" ? raw.access : "";
  if (access) stub.access = access;
  if (raw.companion && typeof raw.companion === "object" && !Array.isArray(raw.companion)) {
    const parsed = parseCompanion(raw.companion, { access: access || "open" });
    if (parsed.ok) stub.companion = parsed.value;
    else if (raw.companion.exploration?.premise?.mode === "assumed") stub.packageRefError = "legacy_world_unresolved";
  }
  if (typeof raw.grounding === "string") {
    const grounding = raw.grounding.trim().slice(0, 3000);
    if (grounding && !looksInline(grounding)) stub.grounding = grounding;
  }
  return stub;
}

function sanitizePinnedBank(raw) {
  if (raw == null) return { bank: null, error: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { bank: null, error: "bank_invalid" };
  let json = "";
  try {
    json = JSON.stringify(raw);
  } catch {
    return { bank: null, error: "bank_invalid" };
  }
  if (looksInline(json)) return { bank: null, error: "bank_invalid" };
  if (Buffer.byteLength(json, "utf8") > BANK_PIN_MAX_BYTES) return { bank: null, error: "bank_too_large" };
  const validated = validatePredictionsBank(raw);
  if (!validated.ok || !validated.bank) return { bank: null, error: "bank_invalid" };
  return { bank: validated.bank, error: null };
}

export function sanitizePlay(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const sideTab = raw.sideTab === "coinventor" ? "coinventor" : "vision";
  const aiDeals = sanitizeDealState(raw.aiDeals);
  const play = {
    ...(aiDeals ? { aiDeals } : {}),
    inventionName: clipStr(raw.inventionName, 200),
    inventionHow: clipStr(raw.inventionHow, PLAY_STRING_MAX),
    inventionImpact: clipStr(raw.inventionImpact, PLAY_STRING_MAX),
    selectedTechIds: sanitizeTechIds(raw.selectedTechIds),
    ...(Array.isArray(raw.freeTechIds) ? { freeTechIds: sanitizeTechIds(raw.freeTechIds) } : {}),
    learnOrder: sanitizeTechIds(raw.learnOrder),
    domainFilter: clipStr(raw.domainFilter || "all", 40) || "all",
    sideTab,
    waits: optionalInt(raw.waits, 0, 99),
    turn: optionalInt(raw.turn, 0, 200),
    pressure: sanitizePressure(raw.pressure),
    ap: optionalInt(raw.ap, 0, 20),
    apMax: optionalInt(raw.apMax, 1, 20),
    budget: optionalInt(raw.budget, 0, 99),
    will: optionalInt(raw.will, 0, 99),
    ...(optionalInt(raw.budgetCap, 0, 99) != null
      ? { budgetCap: optionalInt(raw.budgetCap, 0, 99) }
      : {}),
    ...(optionalInt(raw.willCap, 0, 99) != null
      ? { willCap: optionalInt(raw.willCap, 0, 99) }
      : {}),
    ...(optionalInt(raw.willSpent, 0, 99) != null
      ? { willSpent: optionalInt(raw.willSpent, 0, 99) }
      : {}),
    ...(optionalInt(raw.rdCount, 0, 99) != null
      ? { rdCount: optionalInt(raw.rdCount, 0, 99) }
      : {}),
    tutorSessionActive: Boolean(raw.tutorSessionActive),
    mission: sanitizeMissionStub(raw.mission),
    focusedTechId: sanitizeQuestId(raw.focusedTechId),
    ideas: sanitizeIdeaCache(raw.ideas),
    sparkBatches: sanitizeSparkBatches(raw.sparkBatches),
    ...(raw.pathwayEasePaid && typeof raw.pathwayEasePaid === "object"
      ? { pathwayEasePaid: sanitizePathwayEasePaid(raw.pathwayEasePaid) }
      : {}),
    ...(Array.isArray(raw.rules) ? { rules: sanitizeRules(raw.rules) } : {}),
    ...(Array.isArray(raw.considerations)
      ? { considerations: sanitizePlayConsiderations(raw.considerations) }
      : {}),
    ...(raw.workbench && typeof raw.workbench === "object"
      ? { workbench: sanitizeWorkbench(raw.workbench) }
      : {}),
    ...(raw.challenger && typeof raw.challenger === "object" && !Array.isArray(raw.challenger)
      ? (() => {
          const ch = sanitizeChallenger(raw.challenger);
          return ch ? { challenger: ch } : {};
        })()
      : {}),
  };
  const suppliedRef = raw.packageRef ?? play.mission?.packageRef;
  if (suppliedRef != null) {
    if (!validPackageRef(suppliedRef, play.mission?.id)) play.packageRefError = "package_reference_forbidden";
    else if (play.mission?.packageRef && JSON.stringify(refForWire(suppliedRef)) !== JSON.stringify(play.mission.packageRef)) {
      play.packageRefError = "package_reference_forbidden";
    } else if (play.mission?.runWorld?.trust !== "local-import") play.packageRef = refForWire(suppliedRef);
  }
  const pinned = sanitizePinnedBank(raw.predictionsBank);
  if (pinned.error) play.predictionsBankError = pinned.error;
  else if (pinned.bank && !play.packageRef) play.predictionsBank = pinned.bank;
  if (typeof raw.reflection === "string") {
    const reflection = clipStr(raw.reflection, 2000);
    if (reflection.trim() && !looksInline(reflection)) play.reflection = reflection;
  }
  return play;
}

function sanitizeChallenger(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const angle = clipStr(raw.angle, 40).trim();
  const question = clipStr(raw.question, 600).trim();
  const speech = clipStr(raw.speech, 1200).trim();
  if (looksInline(angle) || looksInline(question) || looksInline(speech)) return null;
  if (!angle && !question && !speech) return null;
  return {
    ...(angle ? { angle } : {}),
    ...(question ? { question } : {}),
    ...(speech ? { speech } : {}),
  };
}

function sanitizePathwayEasePaid(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  let n = 0;
  for (const [key, val] of Object.entries(raw)) {
    if (n >= 12) break;
    const k = clipStr(key, 40).trim();
    if (!k || !val || looksInline(k)) continue;
    out[k] = true;
    n += 1;
  }
  return out;
}

function sanitizeRules(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const label = clipStr(item.label, 140).trim();
    const id = clipStr(item.id, 80).trim();
    if (!label && !id) continue;
    const body = clipStr(item.body, 600);
    if (looksInline(label) || looksInline(body)) continue;
    const rule = {
      ...(id ? { id } : {}),
      label: label || id,
      ...(body ? { body } : {}),
      ...(item.status === "suspended" || item.status === "active" ? { status: item.status } : {}),
      ...(typeof item.origin === "string" && item.origin ? { origin: clipStr(item.origin, 40) } : {}),
      ...(typeof item.source === "string" && item.source ? { source: clipStr(item.source, 40) } : {}),
      ...(optionalInt(item.year, 2020, 2300) != null ? { year: optionalInt(item.year, 2020, 2300) } : {}),
      ...(typeof item.actor === "string" && item.actor ? { actor: clipStr(item.actor, 80) } : {}),
      ...(typeof item.suspendedBy === "string" && item.suspendedBy
        ? { suspendedBy: clipStr(item.suspendedBy, 80) }
        : {}),
      ...(Array.isArray(item.effects)
        ? {
            effects: item.effects
              .map((e) => clipStr(e, 60).trim())
              .filter((e) => e && !looksInline(e))
              .slice(0, 12),
          }
        : {}),
    };
    out.push(rule);
  }
  return out;
}

function hasInlineData(val) {
  if (typeof val === "string") return looksInline(val.trim()) || /^data:/i.test(val.trim());
  if (Array.isArray(val)) return val.some(hasInlineData);
  if (val && typeof val === "object") return Object.values(val).some(hasInlineData);
  return false;
}

function sanitizePlayConsiderations(raw) {
  // Authored saves carry reveal references, not a second copy of every card.
  // Retain support for legacy full records when round-tripping old snapshots.
  if (raw.every(row => row?.headline == null)) {
    return raw.slice(0, 100).filter(row => isRefId(row?.entryId) && Number.isInteger(row.introducedYear))
      .map(({ entryId, introducedYear, trigger }) => ({ entryId, introducedYear, trigger: trigger === "manual" ? "manual" : "auto" }));
  }
  const list = sanitizeStoredConsiderations(raw);
  return list.filter((item) => !hasInlineData(item));
}

function sanitizeWorkbenchArguments(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const arg of raw.slice(0, 8)) {
    if (!arg || typeof arg !== "object" || Array.isArray(arg)) continue;
    const claim = clipStr(arg.claim, 500).trim();
    if (!claim || looksInline(claim)) continue;
    const verdict =
      arg.verdict === "accept" || arg.verdict === "reject" ? arg.verdict : null;
    out.push({
      id: clipStr(arg.id, 80) || `arg-${out.length + 1}`,
      claim,
      ...(verdict ? { verdict } : {}),
      ...(typeof arg.reason === "string" && arg.reason && !looksInline(arg.reason)
        ? { reason: clipStr(arg.reason, 400) }
        : {}),
      pending: false,
    });
  }
  return out;
}

function sanitizeWorkbenchIdea(raw, idx) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = clipStr(raw.id, 96).trim();
  const title = clipStr(raw.title, 120).trim();
  const howText = clipStr(raw.howText, 1200).trim();
  if (!id || !howText || looksInline(howText) || looksInline(title)) return null;
  const techId = raw.techId ? sanitizeQuestId(raw.techId) : null;
  const proposedTechId = raw.proposedTechId ? sanitizeQuestId(raw.proposedTechId) : null;
  const world = ["bits", "atoms", "split", "plain"].includes(raw.world) ? raw.world : null;
  const techStatus = ["committed", "proposed", "unbound", "plain"].includes(raw.techStatus)
    ? raw.techStatus
    : null;
  const timingLevel =
    raw.timingLevel === "green" || raw.timingLevel === "yellow" || raw.timingLevel === "red"
      ? raw.timingLevel
      : null;
  const artUrl =
    typeof raw.artUrl === "string" && raw.artUrl && !looksInline(raw.artUrl) && !/data:image/i.test(raw.artUrl)
      ? clipStr(raw.artUrl, 500)
      : null;
  const rdFactor = Number(raw.rdBoost?.factor);
  const rdBoost =
    raw.rdBoost && typeof raw.rdBoost === "object" && Number.isFinite(rdFactor) && rdFactor > 0
      ? {
          factor: Math.min(10, Math.max(1, Math.round(rdFactor * 100) / 100)),
          ...(typeof raw.rdBoost.label === "string" ? { label: clipStr(raw.rdBoost.label, 60) } : {}),
        }
      : null;
  const args = sanitizeWorkbenchArguments(raw.arguments);
  return {
    id,
    ...itemFields(raw.itemRef),
    method: ["seed", "sit", "scamper"].includes(raw.method) ? raw.method : "seed",
    lens: clipStr(raw.lens || "seed", 40),
    lensLabel: clipStr(raw.lensLabel || "Idea", 64),
    author: raw.author === "ai" ? "ai" : "player",
    title: title || howText.slice(0, 52),
    howText,
    techId,
    ...(proposedTechId ? { proposedTechId } : {}),
    ...(techStatus ? { techStatus } : {}),
    secondaryTechId: null,
    useCaseIds: Array.isArray(raw.useCaseIds)
      ? raw.useCaseIds.map((x) => clipStr(x, 96).trim()).filter(Boolean).slice(0, 8)
      : [],
    ...(world ? { world } : {}),
    eases: clipStr(raw.eases, 80),
    imagePrompt: looksInline(raw.imagePrompt) ? "" : clipStr(raw.imagePrompt, 400),
    artUrl,
    artId: raw.artId ? clipStr(raw.artId, 120) : null,
    artPending: false,
    timingLevel,
    timingPct: optionalInt(raw.timingPct, 0, 100),
    timingReason: looksInline(raw.timingReason) ? "" : clipStr(raw.timingReason, 400),
    ...(raw.timingReasonCode ? { timingReasonCode: clipStr(raw.timingReasonCode, 60) } : {}),
    timingPending: false,
    ...(raw.needsTimingAssess ? { needsTimingAssess: true } : {}),
    ...(raw.linkedMilestoneId ? { linkedMilestoneId: clipStr(raw.linkedMilestoneId, 96) } : {}),
    ...(optionalInt(raw.linkedMilestoneYear, 2000, 2300) != null
      ? { linkedMilestoneYear: optionalInt(raw.linkedMilestoneYear, 2000, 2300) }
      : {}),
    ...(raw.linkedMilestoneStatus
      ? { linkedMilestoneStatus: clipStr(raw.linkedMilestoneStatus, 32) }
      : {}),
    ...(raw.linkedMilestoneLabel
      ? { linkedMilestoneLabel: clipStr(raw.linkedMilestoneLabel, 140) }
      : {}),
    ...(raw.beyondForecasts ? { beyondForecasts: true } : {}),
    rdBoost,
    collectorCardId: raw.collectorCardId ? clipStr(raw.collectorCardId, 96) : null,
    seedLabel: clipStr(raw.seedLabel, 80),
    ...(args.length ? { arguments: args } : {}),
  };
}

function sanitizeWorkbench(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rawIdeas = Array.isArray(raw.ideas)
    ? raw.ideas
    : Array.isArray(raw.drafts)
      ? raw.drafts
      : [];
  const ideas = [];
  const seenIds = new Set();
  for (let i = 0; i < rawIdeas.length && ideas.length < 24; i += 1) {
    const clean = sanitizeWorkbenchIdea(rawIdeas[i], i);
    if (!clean || seenIds.has(clean.id)) continue;
    seenIds.add(clean.id);
    ideas.push(clean);
  }
  const customClues = Array.isArray(raw.customClues)
    ? raw.customClues
        .slice(0, 12)
        .filter((c) => c && typeof c === "object" && c.id && c.title)
        .map((c) => ({
          id: clipStr(c.id, 80),
          ...itemFields(c.itemRef),
          badge: clipStr(c.badge || "Field note", 40),
          title: clipStr(c.title, 140),
          detail: clipStr(c.detail || "", 260),
        }))
    : [];
  const aiHmwOptions = Array.isArray(raw.aiHmwOptions)
    ? raw.aiHmwOptions
        .slice(0, 6)
        .filter((o) => o && typeof o === "object" && o.howText)
        .map((o) => ({
          id: clipStr(o.id || "", 80),
          ...itemFields(o.itemRef),
          tag: clipStr(o.tag || "How Might We", 40),
          howText: clipStr(o.howText, 280),
        }))
    : [];
  const wb = {
    boardFlow: raw.boardFlow === "problem-first" ? "problem-first" : "tech-first",
    showTechHints: Boolean(raw.showTechHints),
    started: Boolean(raw.started || ideas.length > 0),
    flow: ["quick", "double-diamond", "sit", "scamper"].includes(raw.flow) ? raw.flow : "quick",
    step: ["picker", "discover", "define", "ideate", "deliver"].includes(raw.step)
      ? raw.step
      : "picker",
    ideateTechId: raw.ideateTechId ? sanitizeQuestId(raw.ideateTechId) : null,
    ideasFilter: ["active", "all", "plain", "unbound"].includes(raw.ideasFilter)
      ? raw.ideasFilter
      : "active",
    selectedUseCaseIds: Array.isArray(raw.selectedUseCaseIds)
      ? raw.selectedUseCaseIds.map((x) => clipStr(x, 96).trim()).filter(Boolean).slice(0, 24)
      : [],
    diamond: raw.diamond === "solution" ? "solution" : "problem",
    selectedClueIds: Array.isArray(raw.selectedClueIds)
      ? raw.selectedClueIds.map((x) => clipStr(x, 96)).filter(Boolean).slice(0, 12)
      : [],
    cluesTouched: Boolean(raw.cluesTouched),
    customClues,
    aiHmwOptions,
    dismissedHmwKeys: Array.isArray(raw.dismissedHmwKeys)
      ? raw.dismissedHmwKeys.map((x) => clipStr(x, 280)).filter(Boolean).slice(0, 24)
      : [],
    hmwBrief: clipStr(raw.hmwBrief, 280),
    ...itemFields(raw.hmwBriefRef, "hmwBriefRef"),
    hmwLocked: Boolean(raw.hmwLocked),
    scarcityFocus: clipStr(raw.scarcityFocus, 140),
    activeMethod: ["seed", "sit", "scamper"].includes(raw.activeMethod) ? raw.activeMethod : "seed",
    sitLens: clipStr(raw.sitLens || "subtraction", 40),
    scamperLetters: Array.isArray(raw.scamperLetters)
      ? raw.scamperLetters.map((l) => clipStr(l, 2).toUpperCase()).filter(Boolean).slice(0, 3)
      : ["S", "C", "R"],
    targetPathwayId: raw.targetPathwayId ? clipStr(raw.targetPathwayId, 96) : null,
    ideas,
    ...(Number.isFinite(Number(raw.savedAt)) && Number(raw.savedAt) > 0
      ? { savedAt: Math.trunc(Number(raw.savedAt)) }
      : {}),
  };
  return wb;
}

function sanitizeIdeaCache(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  let n = 0;
  for (const [key, list] of Object.entries(raw)) {
    if (n >= 20) break;
    const k = clipStr(key, 200);
    if (!k || looksInline(k)) continue;
    if (!Array.isArray(list)) continue;
    const ideas = [];
    for (const item of list.slice(0, 6)) {
      if (!item || typeof item !== "object") continue;
      const title = clipStr(item.title, 80);
      const insert = clipStr(item.insertText || item.howText || item.blurb, 400);
      if (!title) continue;
      let imagePrompt = clipStr(item.imagePrompt, 400);
      if (looksInline(imagePrompt) || imagePrompt.includes("data:image")) imagePrompt = "";
      ideas.push({
        id: clipStr(item.id, 80) || `idea-${ideas.length}`,
        ...itemFields(item.itemRef),
        title,
        blurb: clipStr(item.blurb || insert, 160),
        insertText: insert,
        howText: clipStr(item.howText, 400),
        imagePrompt,
      });
    }
    if (!ideas.length) continue;
    out[k] = ideas;
    n += 1;
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeSparkBatches(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  let n = 0;
  for (const [techId, batch] of Object.entries(raw)) {
    if (n >= 24) break;
    const id = sanitizeQuestId(techId);
    if (!id || !batch || typeof batch !== "object") continue;
    const ids = Array.isArray(batch.ids)
      ? batch.ids.map((x) => clipStr(x, 80)).filter(Boolean).slice(0, 12)
      : [];
    const titles = Array.isArray(batch.titles)
      ? batch.titles.map((x) => clipStr(x, 80)).filter(Boolean).slice(0, 12)
      : [];
    if (!ids.length) continue;
    out[id] = { ids, titles };
    n += 1;
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeLane(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= CHAT_LANE_MAX) break;
    if (!item || typeof item !== "object") continue;
    const role = item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : null;
    if (!role) continue;
    let content = clipStr(item.content, CHAT_CONTENT_MAX);
    if (looksInline(content) || content.includes("data:image")) continue;
    out.push({ role, content });
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {object|null}
 */
export function sanitizeChats(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const active =
    raw.activeHistoryKey === "tutor" || raw.activeHistoryKey === "coinventor"
      ? raw.activeHistoryKey
      : "coinventor";
  return {
    tutor: sanitizeLane(raw.tutor),
    coinventor: sanitizeLane(raw.coinventor),
    activeHistoryKey: active,
  };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, state: object } | { ok: false, error: string }}
 */
export function parseRunStateBody(body) {
  const src = body && typeof body === "object" ? body : {};
  if (src.play?.aiDeals?.series?.length > MAX_SAVED_SERIES) return { ok: false, error: "too_large" };
  // A previously failed snapshot is not a fresh legacy game. Keep its failure
  // explicit rather than dropping the marker and allowing a default calendar.
  const savedWorld = validateContinueWorld(src);
  if (!savedWorld.ok) return { ok: false, error: savedWorld.error };
  const questId = sanitizeQuestId(src.questId || src.quest_id);
  if (!questId) return { ok: false, error: "invalid_quest" };
  let board = src.board && typeof src.board === "object" ? src.board : null;
  if (board) {
    try {
      board = boardForWire(board, { privateSave: true });
    } catch {
      board = null;
    }
  }
  const year = Number(src.year);
  const state = {
    questId,
    year: Number.isFinite(year) ? Math.trunc(year) : null,
    tutor: Boolean(src.tutor),
    runId: typeof src.runId === "string" ? src.runId.slice(0, 40) : null,
    board,
    play: sanitizePlay(src.play),
    chats: sanitizeChats(src.chats),
  };
  const error = state.play?.packageRefError || state.play?.mission?.packageRefError ||
    state.play?.predictionsBankError || state.play?.mission?.predictionsBankError;
  if (error) return { ok: false, error };
  const ref = state.play?.packageRef || state.play?.mission?.packageRef;
  if (ref && ref.questId !== questId) return { ok: false, error: "package_reference_forbidden" };
  if (!ref && state.play?.mission?.companion?.exploration?.premise?.mode === "assumed") {
    const restored = prepareRunWorld(state.play.mission, { restoring: true,
      restoreBank: state.play.mission.runWorld?.bank || state.play.predictionsBank, year: state.year });
    if (!restored.ok) return { ok: false, error: restored.error };
  }
  const cleaned = stripDataDeep(state);
  const raw = JSON.stringify(cleaned);
  if (Buffer.byteLength(raw, "utf8") > RUN_STATE_MAX_BYTES) return { ok: false, error: "too_large" };
  return { ok: true, state: cleaned };
}

function stripDataDeep(value) {
  if (typeof value === "string") {
    if (value.startsWith("data:") || /data:image/i.test(value)) return "";
    return value;
  }
  if (Array.isArray(value)) return value.map(stripDataDeep);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = stripDataDeep(v);
    return out;
  }
  return value;
}

export { applyContinueSnapshot } from "../cloud/continue.js";
