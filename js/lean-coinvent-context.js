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
 * Lean /api/co-invent context for judge/eval modes.
 * Never includes inventionName — omit the key; do not send null.
 */

import { crisisRoleKeys } from "./board/crisis-delta.js";
import { considerationScenarios, MAX_CONSIDERATIONS } from "./sim/considerations.js?v=futurist-3";

/**
 * Draft invent fields for conversational co-invent context.
 * Pathway Workshop has no invention name/how/impact — those live on tiles / islands.
 * @param {{ pathwayInvent?: boolean, inventionName?: *, inventionHow?: *, inventionImpact?: * }} ctx
 */
export function inventDraftFieldsForContext(ctx = {}) {
  if (ctx.pathwayInvent) return {};
  return {
    inventionName: ctx.inventionName,
    inventionHow: ctx.inventionHow,
    inventionImpact: ctx.inventionImpact,
  };
}

const CHARACTER_CAPS = {
  name: 80,
  role: 80,
  skills: 280,
  interests: 280,
  situation: 500,
};

function clipField(value, max) {
  const text = String(value || "").trim();
  return text ? text.slice(0, max) : "";
}

// Shared with the server: keep the complete seen set even when we send only
// recent commentary. Qualified trend + milestone IDs can be 160 characters.
export function boundedConsiderationIds(ids, prior) {
  const seen = new Set();
  for (const list of [ids, prior]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const raw = list === ids ? item : item?.entryId || item?.id;
      if (typeof raw !== "string") continue;
      const id = raw.trim().slice(0, 160);
      if (id) seen.add(id);
      if (seen.size === MAX_CONSIDERATIONS) return [...seen];
    }
  }
  return [...seen];
}

/** A player-reported comparison, never a verified score or a scoring floor. */
export function boundedPreviousImpact(raw, year, roles, start = 1) {
  if (!raw || Array.isArray(raw) || !Number.isSafeInteger(year) ||
      !Number.isSafeInteger(raw.year) || raw.year < start || raw.year >= year) return null;
  const deltas = raw.crisisDelta;
  if (!deltas || typeof deltas !== "object" || Array.isArray(deltas)) return null;
  const crisisDelta = {};
  for (const role of crisisRoleKeys(roles)) {
    const value = deltas[role];
    if (Number.isInteger(value) && value >= -2 && value <= 1) crisisDelta[role] = value;
  }
  return Object.keys(crisisDelta).length ? { year: raw.year, crisisDelta } : null;
}

function shortStrings(raw, count, length) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, count).filter((v) => typeof v === "string")
    .map((v) => clipField(v, length)).filter(Boolean);
}

/** Only the board's player-authored mechanism and wiring, not world facts. */
export function leanFuturistPathways(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p) => p && typeof p === "object" && !Array.isArray(p))
    .slice(0, 12)
    .map((p) => ({
      ...(p.id ? { id: clipField(p.id, 80) } : {}),
      ...(p.title ? { title: clipField(p.title, 100) } : {}),
      howText: clipField(p.howText, 800),
      techIds: [...new Set(shortStrings(p.techIds, 12, 60))],
      wiredCrisisIds: shortStrings(p.wiredCrisisIds, 3, 80),
      wiredCrises: shortStrings(p.wiredCrises, 3, 120),
      ...(Array.isArray(p.ingredients) ? {
        ingredients: p.ingredients.filter((ing) => ing && typeof ing === "object")
          .slice(0, 8)
          .map((ing) => ({
            ...(ing.techId ? { techId: clipField(ing.techId, 60) } : {}),
            ...(ing.title ? { title: clipField(ing.title, 80) } : {}),
            howText: clipField(ing.howText, 400),
          })),
      } : {}),
    }));
}

/** Bounded person for a personal quest. World quests send neither focus nor character. */
function personalQuestFields(rest, snap) {
  const focus = rest.focus ?? snap.focus;
  const raw = rest.character !== undefined ? rest.character : snap.character;
  if (focus !== "personal") return {};
  const character = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [key, max] of Object.entries(CHARACTER_CAPS)) {
      const text = clipField(raw[key], max);
      if (text) character[key] = text;
    }
    if (raw.standing === "worker" || raw.standing === "lead" || raw.standing === "manager") {
      character.standing = raw.standing;
    }
  }
  return {
    focus: "personal",
    ...(Object.keys(character).length ? { character } : {}),
  };
}

/**
 * @param {string} mode
 * @param {object} [extra]
 * @param {object} [snap]
 * @param {number} [snap.year]
 * @param {string} [snap.place]
 * @param {string|null} [snap.globalId] theme id — ranks world-clock rows server-side
 * @param {string|null} [snap.grounding]
 * @param {string} [snap.missionTitle]
 * @param {string} [snap.missionScene]
 * @param {string} [snap.inventionHow]
 * @param {string} [snap.inventionImpact]
 * @param {string[]} [snap.selectedTechIds]
 * @param {(ids: string[]) => object[]} [snap.techsForIds]
 * @param {() => object[]} [snap.selectedTechs]
 * @param {object|null} [snap.challenge]
 */
export function leanCoInventContext(mode, extra = {}, snap = {}) {
  const rest = { ...extra };
  delete rest.inventionName;
  const personal = personalQuestFields(rest, snap);
  delete rest.focus;
  delete rest.character;
  const grounding =
    rest.grounding !== undefined ? rest.grounding : snap.grounding ?? null;
  const sourceRaw =
    rest.sourceConstraint !== undefined ? rest.sourceConstraint : snap.sourceConstraint;
  const sourceConstraint = String(sourceRaw || "").trim().slice(0, 500);
  delete rest.sourceConstraint;
  const inquiryRaw = rest.sourceInquiry !== undefined ? rest.sourceInquiry : snap.sourceInquiry;
  const sourceInquiry =
    inquiryRaw && typeof inquiryRaw === "object" && !Array.isArray(inquiryRaw) ? inquiryRaw : null;
  delete rest.sourceInquiry;
  const bankRaw = rest.predictionsBank !== undefined ? rest.predictionsBank : snap.predictionsBank;
  const predictionsBank =
    bankRaw && typeof bankRaw === "object" && !Array.isArray(bankRaw) ? bankRaw : null;
  delete rest.predictionsBank;
  const bankIdRaw =
    rest.predictionsBankId !== undefined ? rest.predictionsBankId : snap.predictionsBankId;
  const predictionsBankId = String(bankIdRaw || "").trim().slice(0, 80);
  delete rest.predictionsBankId;
  const packageRef = rest.packageRef ?? snap.packageRef ?? null;
  delete rest.packageRef;
  const runId = rest.runId ?? snap.runId ?? null;
  delete rest.runId;
  const consRaw =
    rest.considerationIds !== undefined ? rest.considerationIds : snap.considerationIds;
  const priorRaw = mode === "futurist-consider" ? rest.priorConsiderations ?? snap.priorConsiderations : null;
  const considerationIds = boundedConsiderationIds(consRaw, priorRaw);
  delete rest.considerationIds;
  const scenarios = considerationScenarios(rest.considerationScenarios ?? snap.considerationScenarios)
    .filter((row) => considerationIds.includes(row.entryId));
  delete rest.considerationScenarios;
  const considerationFields = {
    ...(considerationIds.length ? { considerationIds } : {}),
    ...(scenarios.length ? { considerationScenarios: scenarios } : {}),
  };
  const previousImpact = rest.previousImpact ?? snap.previousImpact;
  delete rest.previousImpact;
  const year = rest.year ?? snap.year;
  const place = rest.place ?? snap.place;
  const globalId = rest.globalId ?? snap.globalId ?? null;
  const scene = String(snap.missionScene || "").slice(0, 600);

  if (mode === "assess-plain") {
    return {
      year,
      place,
      inventionHow: String(rest.inventionHow ?? snap.inventionHow ?? "").slice(0, 1200),
    };
  }

  const base = {
    year,
    place,
    ...(globalId ? { globalId } : {}),
    grounding,
    ...(sourceConstraint ? { sourceConstraint } : {}),
    ...(sourceInquiry ? { sourceInquiry } : {}),
    ...(predictionsBankId ? { predictionsBankId } : {}),
    ...(packageRef ? { packageRef } : {}),
    ...(runId ? { runId } : {}),
    ...(predictionsBank && !packageRef ? { predictionsBank } : {}),
    ...considerationFields,
    missionTitle: rest.missionTitle ?? (snap.missionTitle || ""),
    missionScene: rest.missionScene ?? scene,
    ...rest,
    ...personal,
  };

  if (mode === "futurist-consider") {
    const briefMd = String(rest.briefMd ?? snap.briefMd ?? "").trim();
    const priorConsiderations = Array.isArray(priorRaw)
      ? priorRaw
          .filter((item) => item && typeof item === "object")
          .slice(-24)
          .map((item) => {
            const entryId = String(item.entryId || item.id || "").trim().slice(0, 160);
            const y = Number(item.year);
            return {
              ...(entryId ? { entryId } : {}),
              ...(Number.isFinite(y) ? { year: y } : {}),
              headline: clipField(item.headline, 160),
              connection: clipField(item.connection, 600),
              question: clipField(item.question, 320),
            };
          })
          .filter((item) => item.entryId || item.headline)
      : [];
    const boardPathways = leanFuturistPathways(rest.boardPathways ?? snap.boardPathways);
    const boardTechRaw = rest.boardTechIds ?? snap.boardTechIds ?? snap.selectedTechIds;
    const boardTechIds = Array.isArray(boardTechRaw)
      ? [
          ...new Set(
            boardTechRaw.map((id) => String(id || "").trim().slice(0, 60)).filter(Boolean)
          ),
        ].slice(0, 24)
      : [];
    const trigger = rest.trigger === "auto" ? "auto" : "manual";
    return {
      ...base,
      ...(briefMd ? { briefMd: briefMd.slice(0, 1500) } : {}),
      priorConsiderations,
      boardPathways,
      boardTechIds,
      trigger,
    };
  }

  if (mode === "score-pathway") {
    const briefMd = String(rest.briefMd ?? snap.briefMd ?? "").trim();
    const prior = boundedPreviousImpact(previousImpact, year,
      rest.crisisRoles ?? Object.keys(previousImpact?.crisisDelta || {}));
    return {
      ...base,
      ...(prior ? { previousImpact: prior } : {}),
      challenge: snap.challenge || null,
      ...(briefMd ? { briefMd: briefMd.slice(0, 1500) } : {}),
    };
  }

  if (mode === "idea-sparks") {
    const focusId = rest.focusTechId || (snap.selectedTechIds || [])[0] || null;
    const techs =
      typeof snap.techsForIds === "function"
        ? snap.techsForIds(focusId ? [focusId] : [])
        : [];
    const stakeholder = String(rest.stakeholder ?? snap.stakeholder ?? "").trim();
    const metersRaw = rest.crisisMeters ?? snap.crisisMeters;
    const crisisMeters = Array.isArray(metersRaw)
      ? metersRaw
          .filter((x) => x && typeof x === "object" && x.label)
          .slice(0, 3)
          .map((x) => ({
            label: String(x.label).slice(0, 60),
            role: x.role || null,
            level: Number(x.level) || 0,
            goal: Number.isFinite(Number(x.goal)) ? Number(x.goal) : 1,
            description: String(x.description || "").slice(0, 240),
          }))
      : [];
    return {
      ...base,
      focusTechId: focusId,
      availableTechs: techs,
      ...(stakeholder ? { stakeholder } : {}),
      ...(crisisMeters.length ? { crisisMeters } : {}),
    };
  }

  if (mode === "workbench-lens") {
    const rawIds = Array.isArray(rest.techIds)
      ? rest.techIds.map(String).filter(Boolean).slice(0, 4)
      : [];
    const techUnbound = Boolean(rest.problemFirst || rest.unboundRemix) &&
      rawIds.length === 0 && !rest.focusTechId;
    const fallbackIds =
      rawIds.length > 0
        ? rawIds
        : techUnbound
          ? []
          : (rest.focusTechId ? [String(rest.focusTechId)] : [...(snap.selectedTechIds || [])]).slice(0, 3);
    const techs =
      typeof snap.techsForIds === "function" ? snap.techsForIds(fallbackIds) : [];
    const stakeholder = String(rest.stakeholder ?? snap.stakeholder ?? "").trim();
    const metersRaw = rest.crisisMeters ?? snap.crisisMeters;
    const crisisMeters = Array.isArray(metersRaw)
      ? metersRaw
          .filter((x) => x && typeof x === "object" && x.label)
          .slice(0, 3)
          .map((x) => ({
            label: String(x.label).slice(0, 60),
            role: x.role || null,
            level: Number(x.level) || 0,
            goal: Number.isFinite(Number(x.goal)) ? Number(x.goal) : 1,
            description: String(x.description || "").slice(0, 240),
          }))
      : [];
    return {
      ...base,
      method: String(rest.method || "seed").slice(0, 24),
      lenses: Array.isArray(rest.lenses)
        ? rest.lenses.map(String).slice(0, 4)
        : [],
      techIds: fallbackIds,
      availableTechs: techs,
      scarcity: String(rest.scarcity || "").slice(0, 140),
      seedTitle: String(rest.seedTitle || "").slice(0, 80),
      seedText: String(rest.seedText || "").slice(0, 1200),
      challengerAngle: rest.challengerAngle ? String(rest.challengerAngle).slice(0, 32) : null,
      challengerQuestion: rest.challengerQuestion ? String(rest.challengerQuestion).slice(0, 400) : null,
      avoidTitles: Array.isArray(rest.avoidTitles)
        ? rest.avoidTitles.map(String).slice(0, 12)
        : [],
      ...(stakeholder ? { stakeholder } : {}),
      ...(crisisMeters.length ? { crisisMeters } : {}),
    };
  }

  if (mode === "fact-check-argument") {
    const assessments =
      rest.assessments && typeof rest.assessments === "object" ? rest.assessments : {};
    return {
      year,
      place,
      ...(globalId ? { globalId } : {}),
      grounding,
      ...(sourceConstraint ? { sourceConstraint } : {}),
      ...(sourceInquiry ? { sourceInquiry } : {}),
      ...(predictionsBankId ? { predictionsBankId } : {}),
      ...(packageRef ? { packageRef } : {}),
      ...(runId ? { runId } : {}),
      ...(predictionsBank && !packageRef ? { predictionsBank } : {}),
      claim: String(rest.claim || "").slice(0, 4000),
      assessments,
    };
  }

  if (mode === "assess-feasibility" || mode === "assess-pathway-feasibility") {
    const ids = rest.selectedTechIds || [...(snap.selectedTechIds || [])];
    const techs =
      typeof snap.techsForIds === "function" ? snap.techsForIds(ids) : [];
    const out = {
      year,
      place,
      ...(globalId ? { globalId } : {}),
      grounding,
      ...(sourceConstraint ? { sourceConstraint } : {}),
      ...(sourceInquiry ? { sourceInquiry } : {}),
      ...(predictionsBankId ? { predictionsBankId } : {}),
      ...(packageRef ? { packageRef } : {}),
      ...(runId ? { runId } : {}),
      ...(predictionsBank && !packageRef ? { predictionsBank } : {}),
      ...considerationFields,
      missionTitle: rest.missionTitle ?? (snap.missionTitle || ""),
      missionScene: rest.missionScene ?? scene,
      inventionHow: rest.inventionHow ?? snap.inventionHow,
      selectedTechIds: ids,
      availableTechs: techs,
      priorTiming: rest.priorTiming || null,
    };
    if (rest.pathway && typeof rest.pathway === "object") {
      out.pathway = rest.pathway;
    }
    const briefMd = String(rest.briefMd ?? snap.briefMd ?? "").trim();
    if (briefMd) out.briefMd = briefMd.slice(0, 1500);
    if (Array.isArray(rest.rules) && rest.rules.length) out.rules = rest.rules;
    if (Object.prototype.hasOwnProperty.call(rest, "inventionImpact")) {
      const impact = rest.inventionImpact;
      if (String(impact || "").trim()) out.inventionImpact = impact;
    }
    if (Array.isArray(rest.acceptedArguments) && rest.acceptedArguments.length) {
      out.acceptedArguments = rest.acceptedArguments;
    }
    if (personal.focus) out.focus = personal.focus;
    if (personal.character) out.character = personal.character;
    if (
      rest.backcastCandidates &&
      typeof rest.backcastCandidates === "object" &&
      !Array.isArray(rest.backcastCandidates)
    ) {
      out.backcastCandidates = rest.backcastCandidates;
    }
    return out;
  }

  const selected =
    typeof snap.selectedTechs === "function" ? snap.selectedTechs() : [];
  return {
    ...base,
    inventionHow: rest.inventionHow ?? snap.inventionHow,
    inventionImpact: rest.inventionImpact ?? snap.inventionImpact,
    selectedTechIds: rest.selectedTechIds || [...(snap.selectedTechIds || [])],
    availableTechs: selected,
    challenge: snap.challenge || null,
  };
}
