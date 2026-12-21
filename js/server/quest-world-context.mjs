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
import { boundedConsiderationIds, boundedPreviousImpact } from "../lean-coinvent-context.js";
import { worldClockContext } from "./fast-eval.mjs";
import { buildSourceInquiry } from "../companion-context.js";
import { parsePackageRef } from "./package-paths.mjs";
import { sourceConstraintText } from "../companion.js";
import { authoredRecord } from "../authored-considerations.js";
import { considerationScenarios, resolveActiveConsiderations } from "../sim/considerations.js";
import { globalById, techById } from "../data.js";
import { seedCrisisBoard } from "../board/board-state.js";

// Only private inputs. Never merge arbitrary fields over an authored world, even
// when restoring player choices omitted by an older portal.
export function privateIdeationInputs(mode, client) {
  const fields = {};
  const text = (key, max) => {
    if (typeof client[key] === "string") fields[key] = client[key].slice(0, max);
  };
  const list = (key, count, max) => {
    if (Array.isArray(client[key])) fields[key] = client[key].slice(0, count)
      .filter(v => typeof v === "string").map(v => v.slice(0, max));
  };
  if (mode === "wish-match") text("wish", 400);
  if (mode === "idea-sparks") text("guidance", 2000);
  if (mode === "workbench-lens") {
    if (["discover", "define", "seed", "sit", "scamper"].includes(client.method)) fields.method = client.method;
    list("lenses", 4, 32);
    list("techIds", 4, 80);
    list("convergenceTechIds", 2, 80);
    list("useCaseIds", 12, 120);
    list("discoveryNotes", 6, 500);
    for (const key of ["problemFirst", "unboundRemix"]) {
      if (typeof client[key] === "boolean") fields[key] = client[key];
    }
    for (const [key, limit] of Object.entries({ scarcity: 140, eases: 60, hmwBrief: 280,
      seedTitle: 80, seedText: 1200, useCaseHint: 2000, challengerAngle: 32, challengerQuestion: 400 })) text(key, limit);
  }
  return fields;
}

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
];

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
  if (["wish-sparks", "wish-match", "workbench-lens", "idea-sparks", "fill-quest-summary", "idea-image", "assess-feasibility"].includes(context.mode)) {
    Object.assign(context, privateIdeationInputs(context.mode, client));
    context.globalTitle = globalById(context.globalId)?.title || tile.globalTitle || "";
    context.themeName = context.globalTitle;
    context.stakeholder = mission.stakeholder || "";
    context.spotlightTechId = mission.spotlight?.techId || tile.spotlight?.techId || "";
    context.spotlightTechName = techById(context.spotlightTechId)?.name || "";
    Object.assign(context.mission, {
      startYear: start, collapseYear: collapse, place: context.place, scene: context.missionScene,
      stakeholder: context.stakeholder, job: mission.job || "", summary: mission.summary || tile.summary || "", goal: mission.goal || "",
      briefMd: context.briefMd, crisisRoles: [...roles], winMax: context.winMax,
      ...(context.mode === "workbench-lens" && mission.ontology ? { ontology: structuredClone(mission.ontology) } : {}),
      ...(context.mode === "idea-image" && mission.spotlight ? { spotlight: structuredClone(mission.spotlight) } : {}),
      ...(context.mode === "idea-image" && mission.briefBeats ? { briefBeats: structuredClone(mission.briefBeats) } : {}),
    });
    context.crises = Object.values(seedCrisisBoard(mission).crises).map(({ id, name, role, description }) =>
      ({ id, name, role, description }));
    context.crisisMeters = context.crises.map(({ name, role, description }) => {
      const live = client.pressure?.[name] ?? (Array.isArray(client.crisisMeters)
        ? client.crisisMeters.find(m => m?.label === name)?.level : undefined);
      return { label: name, role, description: description.slice(0, 240), goal: mission.winMax?.[name] ?? 1,
        level: Number.isFinite(live) && live >= 0 && live <= 5 ? live : mission.pressure?.[name] ?? 0 };
    });
  }
  context.sourceInquiry = buildSourceInquiry(companion, {
    bank: context.predictionsBank,
    year: context.year,
    mode: context.mode || "chat",
    angle: context.challengeAngle || context.angle,
    concern: context.concern || context.sourceConcern,
    concerns: context.concerns,
  });
  // A client can identify shown cards, but cannot supply package prose, timing or evidence.
  // Expiry only limits first reveal: older cards still inform assessments.
  const cards = mission.considerationDeck?.considerations;
  if (cards?.length && bank) {
    const eligible = new Map(cards.filter(card => card.revealFrom <= year).map(card => [card.id, card]));
    const shown = boundedConsiderationIds(client.considerationIds).filter(id => eligible.has(id));
    if (shown.length) {
      context.considerationIds = shown;
      context.considerationScenarios = considerationScenarios(shown.map(id => authoredRecord(eligible.get(id), year, "auto")));
      context.activeConsiderations = resolveActiveConsiderations(shown, bank, year, context.considerationScenarios);
    }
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
