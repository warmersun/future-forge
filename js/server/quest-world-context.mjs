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
 * Rebuild model context from a resolved package release.
 * Player text stays. Client banks, grants, grounding, and pressure rules do not.
 */

import { selectPackageBank } from "../quest-package.js";
import { boundedConsiderationIds, boundedPreviousImpact, leanFuturistPathways } from "../lean-coinvent-context.js";
import { worldClockContext } from "./fast-eval.mjs";
import { buildSourceInquiry } from "../companion-context.js";
import { parsePackageRef } from "./package-paths.mjs";
import { sourceConstraintText } from "../companion.js";
import { clipCompleteSentence, considerationScenarios, resolveActiveConsiderations, resolveBankEntryById } from "../sim/considerations.js";

const PLAYER_KEYS = [
  "invention", "inventionText", "inventionName", "inventionHow", "inventionImpact",
  "answers", "selectedTechIds", "availableTechs", "year", "turn", "mode",
  "challengeAngle", "angle", "concern", "sourceConcern", "concerns",
  "pathway", "concernPathway", "placed", "neighbors", "priorTiming",
  "claim", "assessments", "acceptedArguments",
  "playerAnswer", "challengeSpeech", "challengeQuestion", "field", "beforeText", "afterText",
  "pathwayInvent", "pathwayBoard", "workshop", "pathways", "pressure", "pressureBase", "metricsPending",
  "budget", "will", "ap", "apMax", "focusTechId", "refresh", "avoidTitles",
  "tutorMode", "tutorProgress", "lessonProgress", "toolkit", "storyFace",
  "considerationIds", "considerationScenarios", "priorConsiderations", "boardPathways", "boardTechIds", "trigger",
];

/**
 * Re-hydrate priorConsiderations strictly against the authoritative package bank.
 * Never trusts client-supplied headline, detail, year, or unknown entryIds.
 */
function sanitizeAuthoritativePriorConsiderations(raw, bank) {
  if (!Array.isArray(raw) || !bank) return [];
  const out = [];
  const seen = new Set();
  for (const row of raw.slice(-24)) {
    if (!row || typeof row !== "object") continue;
    const entryId = String(row.entryId || row.id || "").trim();
    if (!entryId || seen.has(entryId)) continue;
    const entry = resolveBankEntryById(bank, entryId);
    if (!entry) continue;
    seen.add(entryId);
    out.push({
      entryId: entry.entryId || entry.id,
      year: entry.year,
      headline: entry.headline,
      connection: clipCompleteSentence(row.connection, 600),
      question: clipCompleteSentence(row.question, 320),
    });
  }
  return out;
}

/**
 * @param {object|null|undefined} clientContext
 * @param {{
 *   ok?: boolean,
 *   record?: object,
 *   bank?: object|null,
 *   packageRef?: object,
 *   trust?: string,
 * }} resolved
 */
export function authoritativeQuestContext(clientContext, resolved) {
  if (!resolved?.ok || !resolved.record) {
    return { ok: false, code: "package_revision_unavailable", context: null };
  }
  const client = clientContext && typeof clientContext === "object" ? clientContext : {};
  const mission = resolved.record.mission || resolved.record.tile?.mission || {};
  const tile = resolved.record.tile || resolved.record;
  const companion = mission.companion || tile.companion || null;
  const bank = resolved.bank || null;
  const bankId = resolved.record.predictionBankId || mission.predictionBankId || bank?.id || "";
  if (bankId && (!bank || bank.id !== bankId)) {
    return { ok: false, code: "package_dependency_missing", context: null };
  }
  /** @type {Record<string, unknown>} */
  const context = {};
  for (const key of PLAYER_KEYS) {
    if (client[key] !== undefined) context[key] = client[key];
  }
  // Missing year means the authored start, in every mode (including chat).
  // Supplied values must be JSON numbers, not coercible strings/null/fractions.
  const start = mission.startYear;
  const collapse = mission.collapseYear;
  const year = context.year === undefined ? start : context.year;
  if (!Number.isInteger(year) || !Number.isFinite(year) ||
      !Number.isInteger(start) || !Number.isInteger(collapse) ||
      year < start || year > collapse) {
    return { ok: false, code: "package_reference_forbidden", context: null };
  }
  context.year = year;
  context.packageRef = resolved.packageRef ? structuredClone(resolved.packageRef) : null;
  context.trust = resolved.trust || "local-import";
  context.questId = mission.id || resolved.record.id;
  context.globalId = mission.globalId || tile.globalId;
  context.focus = mission.focus === "personal" || tile.focus === "personal" ? "personal" : "world";
  if (mission.character && typeof mission.character === "object") {
    context.character = structuredClone(mission.character);
  }
  context.place = mission.place || "";
  context.missionTitle = mission.title || tile.title || "";
  context.missionScene = mission.scene || "";
  context.briefMd = mission.briefMd || "";
  context.isLearningModule = mission.isLearningModule === true || tile.isLearningModule === true;
  context.aiTutorContext = mission.aiTutorContext || tile.aiTutorContext || "";
  context.challenge = {
    id: context.questId, title: context.missionTitle,
    problem: context.missionScene, recommended: structuredClone(mission.suggested || []),
  };
  // Older packages omit crisisRoles; mirror the board's pressure-count mapping.
  // An explicitly empty list is authoritative and must not acquire invented meters.
  const pressureCount = Object.keys(mission.pressure || {}).length;
  const legacyRoles = pressureCount === 1 ? ["local"] : pressureCount === 2
    ? ["local", "support"] : ["local", "global", "support"];
  const roles = mission.crisisRoles == null ? legacyRoles
    : Array.isArray(mission.crisisRoles) ? mission.crisisRoles : [];
  context.crisisRoles = roles.map((role, index) => {
    const name = Object.keys(mission.pressure || {})[index] || "";
    return { role, name, meterKey: name, description: mission.pressureDesc?.[name] || "" };
  });
  // Not a verified verdict. Never copy arbitrary keys or client-selected roles.
  if (context.mode === "score-pathway") {
    const prior = boundedPreviousImpact(client.previousImpact, year, context.crisisRoles, start);
    if (prior) context.previousImpact = prior;
  }
  context.winMax = structuredClone(mission.winMax || {});
  context.rules = structuredClone(mission.rules || []);
  context.grounding = mission.grounding || tile.grounding || "";
  const questTrends = Array.isArray(mission.trends)
    ? mission.trends
    : Array.isArray(tile.trends)
      ? tile.trends
      : [];
  if (questTrends.length) context.trends = structuredClone(questTrends);
  context.sourceConstraint = companion ? sourceConstraintText(companion) : "";
  context.predictionsBank = bank ? selectPackageBank({ [bank.id]: bank }, bank.id) : null;
  context.predictionsBankId = bankId;
  context.mission = {
    id: mission.id || resolved.record.id,
    globalId: mission.globalId,
    title: mission.title,
    grounding: context.grounding,
    pressure: structuredClone(mission.pressure || {}),
    pressureDesc: structuredClone(mission.pressureDesc || {}),
    rules: structuredClone(mission.rules || []),
    companion: companion ? structuredClone(companion) : null,
    predictionBankId: bankId,
    focus: context.focus,
    ...(context.character ? { character: context.character } : {}),
  };
  context.sourceInquiry = buildSourceInquiry(companion, {
    bank: context.predictionsBank,
    year: context.year,
    mode: context.mode || "chat",
    angle: context.challengeAngle || context.angle,
    concern: context.concern || context.sourceConcern,
    concerns: context.concerns,
  });
  if (context.trigger !== undefined) {
    context.trigger = context.trigger === "auto" ? "auto" : "manual";
  }
  if (context.boardPathways !== undefined) {
    context.boardPathways = leanFuturistPathways(context.boardPathways);
  }
  if (context.mode === "futurist-consider" && Array.isArray(context.priorConsiderations)) {
    // Capture seen IDs before trimming commentary; resolve only against this release.
    context.considerationIds = boundedConsiderationIds(context.considerationIds, context.priorConsiderations);
  }
  const activeConsiderations = resolveActiveConsiderations(
    context.considerationIds,
    context.predictionsBank,
    context.year,
    context.considerationScenarios
  );
  if (context.considerationScenarios !== undefined) {
    const verifiedSources = new Set(activeConsiderations.filter((row) => row.hypothesis).map((row) => row.id));
    context.considerationScenarios = considerationScenarios(context.considerationScenarios)
      .filter((row) => verifiedSources.has(row.entryId));
  }
  if (context.considerationIds !== undefined) {
    context.considerationIds = activeConsiderations.map((row) => row.id);
  }
  if (activeConsiderations.length) {
    context.activeConsiderations = activeConsiderations;
  }
  if (context.priorConsiderations !== undefined) {
    context.priorConsiderations = sanitizeAuthoritativePriorConsiderations(
      context.priorConsiderations,
      context.predictionsBank
    );
  }
  context.worldClock = worldClockContext(context, {
    predictionsBank: context.predictionsBank,
    predictionsBankId: bankId,
    premise: context.sourceInquiry?.premise,
  });
  return { ok: true, context };
}

/**
 * Replace client world fields before a model call. A package ref with no
 * synchronous resolver does not proceed.
 * @param {object|null|undefined} body
 * @param {(ref: object) => object} [resolvePackage]
 */
export function applyAuthoritativeContext(body, resolvePackage) {
  const client = body?.context && typeof body.context === "object" ? body.context : {};
  const rawRef = client.packageRef ?? body?.packageRef;
  if (rawRef == null) return { ok: true, body };
  const ref = parsePackageRef(rawRef);
  if (!ref) return { ok: false, code: "package_reference_forbidden", status: 403 };
  if (typeof resolvePackage !== "function") {
    return { ok: false, code: "package_revision_unavailable", status: 409 };
  }
  const resolved = resolvePackage(ref);
  if (!resolved || typeof resolved.then === "function" || !resolved.ok) {
    return {
      ok: false,
      code: resolved?.code || "package_revision_unavailable",
      status: 409,
    };
  }
  const boundRef = parsePackageRef(resolved.packageRef);
  if (!boundRef || boundRef.packageId !== ref.packageId || boundRef.revision !== ref.revision ||
      boundRef.questId !== ref.questId || resolved.record?.id !== ref.questId) {
    return { ok: false, code: "package_reference_forbidden", status: 403 };
  }
  const auth = authoritativeQuestContext({ ...client, mode: body?.mode || client.mode }, resolved);
  if (!auth.ok) return { ok: false, code: auth.code, status: 409 };
  return { ok: true, body: { ...body, context: auth.context } };
}
