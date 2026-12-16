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
 * Policy is weather, not the invent.
 * A law / ban / UBI bill cannot ease crisis meters. On automation and rogue-si,
 * a gadget stack without a coordination mechanism cannot green the root cause.
 */

import { worseLevel } from "./deploy.js";
import { honestyNeeds } from "./policy-rules.js";
import {
  PERSONAL_CRISIS_ROLES,
  WORLD_CRISIS_ROLES,
  crisisRoleKeys,
  scopeCrisisScore,
} from "../board/crisis-delta.js?v=crisis-role-3";

/** Techs that can eat shifts unless a share/bridge is in the how-text. */
export const DISPLACEMENT_TECH_IDS = new Set([
  "robots",
  "ai",
  "self-driving",
]);

/** High-stakes decision stacks on rogue-si. */
export const HIGH_STAKES_AI_TECH_IDS = new Set(["ai", "computing"]);

const MECHANISM_RE =
  /\b(wallet|ledger|token|sensor|override|button|eval|audit|radio|grid|robot|sorter|model|schedule|pump|kit|dock|camera|tripwire|harness|protocol|microgrid|logged|unlock)\b/i;

const POLICY_ACT_RE =
  /\b(pass(?:es|ed|ing)?|enact(?:s|ed|ing)?|adopt(?:s|ed|ing)?)\b[\s\S]{0,80}\b(ubi|universal basic income|law|bill|act|ban|regulation|ordinance|treaty|statute)\b/i;

const BAN_RE =
  /\b(ban|outlaw|prohibit)\b[\s\S]{0,60}\b(ai|agi|asi|superintelligence|automation|robots?|models?)\b/i;

const UBI_RE = /\b(universal basic income|ubi)\b/i;

const UN_TREATY_RE =
  /\b(un|united nations|congress|parliament)\b[\s\S]{0,80}\b(treaty|resolution|ban|pause|bill|act)\b/i;

const SHARE_RE =
  /\b(crew (wallet|pay|share|dividend)|machine[- ]?dividend|surplus (to|hits|goes to|share)|paid (training|hour|retrain)|portable benefit|income bridge|split (the )?gains?|pay(?:s|ing)? the (crew|hands|drivers|packers)|meaning and pay)\b/i;

const EVAL_OVERRIDE_RE =
  /\b(human[- ]in[- ]the[- ]loop|override|unlock(?:able)?|eval(?:uation)? (harness|set|run)|audit trail|logged (override|decision)|surgeon can still|outvote the (model|score)|second (pass|look)|tripwire|kill[- ]?switch|reachable (button|override))\b/i;

/**
 * @param {object|string|null|undefined} globalOrId
 * @param {object|null|undefined} [mission]
 */
export function resolveGlobalId(globalOrId, mission = null) {
  if (typeof globalOrId === "string" && globalOrId) return globalOrId;
  return (
    globalOrId?.id ||
    mission?.globalId ||
    ""
  );
}

/**
 * Concrete capability mechanism in the how-text (not a statute).
 * @param {string} howText
 */
export function hasCapabilityMechanism(howText) {
  return MECHANISM_RE.test(String(howText || ""));
}

/**
 * The how-text is only a law, ban, UBI bill, or treaty — not an invent.
 * @param {string} howText
 */
export function isPurePolicyInvent(howText) {
  const how = String(howText || "").trim();
  if (how.length < 8) return false;
  if (hasCapabilityMechanism(how)) return false;
  return (
    POLICY_ACT_RE.test(how) ||
    BAN_RE.test(how) ||
    UBI_RE.test(how) ||
    UN_TREATY_RE.test(how)
  );
}

/**
 * Surplus / pay / meaning actually moves to the people in the scene.
 * Bare "UBI" is not enough.
 * @param {string} howText
 */
export function hasShareBridgeClaim(howText) {
  return SHARE_RE.test(String(howText || ""));
}

/**
 * A human can still take the last call, or an eval/audit travels with the model.
 * @param {string} howText
 */
export function hasEvalOverrideClaim(howText) {
  return EVAL_OVERRIDE_RE.test(String(howText || ""));
}

function techIdsOf(list) {
  return (list || []).map((t) => (typeof t === "string" ? t : t?.techId || t?.id)).filter(Boolean);
}

/**
 * Cap the root-cause lamp. Null = no extra cap.
 * @param {{ globalId?: string, techIds?: string[], howText?: string, rules?: object[] }} opts
 * @returns {{ level: "red"|"yellow", note: string } | null}
 */
export function coordinationLampCap(opts = {}) {
  const how = String(opts.howText || "");
  const ids = techIdsOf(opts.techIds);
  const needs = honestyNeeds({
    globalId: opts.globalId,
    rules: opts.rules,
  });

  if (isPurePolicyInvent(how)) {
    return {
      level: "red",
      note: "A law or ban is not an invent — name what becomes abundant here, with which capability, this year.",
    };
  }

  if (
    needs.share &&
    ids.some((id) => DISPLACEMENT_TECH_IDS.has(id)) &&
    !hasShareBridgeClaim(how)
  ) {
    return {
      level: "red",
      note: "The root cause is who captures the surplus — name a share, paid skill, or meaning bridge, not only a faster machine.",
    };
  }

  if (
    needs.eval &&
    ids.some((id) => HIGH_STAKES_AI_TECH_IDS.has(id)) &&
    !hasEvalOverrideClaim(how)
  ) {
    return {
      level: "red",
      note: "A smarter score without an unlockable human path still locks the last call.",
    };
  }

  return null;
}

/**
 * After assessSustainable: never greener than the coordination cap.
 * @param {{ level: string, note: string, [k: string]: * }} result
 * @param {{ global?: *, mission?: *, techs?: *, inventionHow?: string, inventionImpact?: string }} opts
 */
export function applyCoordinationCap(result, opts = {}) {
  const cap = coordinationLampCap({
    globalId: resolveGlobalId(opts.global, opts.mission),
    techIds: opts.techs,
    howText: [opts.inventionHow, opts.inventionImpact].filter(Boolean).join("\n"),
    rules: opts.rules || opts.mission?.rules,
  });
  if (!cap || !result) return result;
  const level = worseLevel(result.level, cap.level);
  if (level === result.level) return result;
  return { ...result, level, note: cap.note };
}

function cloneDelta(delta) {
  return {
    local: Number(delta?.local) || 0,
    global: Number(delta?.global) || 0,
    support: Number(delta?.support) || 0,
  };
}

function cloneReasons(reasons) {
  return {
    local: String(reasons?.local || ""),
    global: String(reasons?.global || ""),
    support: String(reasons?.support || ""),
  };
}

/**
 * Clamp crisisDelta so a statute cannot ease meters, and unpaired stacks
 * cannot ease the root-cause meter (and may inflame support).
 * @param {{ globalId?: string, techIds?: string[], howText?: string, rules?: object[], crisisDelta?: object, crisisReasons?: object }} opts
 */
export function applyPolicyHonesty(opts = {}) {
  const how = String(opts.howText || "");
  const ids = techIdsOf(opts.techIds);
  const listed = crisisRoleKeys(opts.crisisRoles || Object.keys(opts.crisisDelta || {}));
  const personalOnly = listed.some((role) => PERSONAL_CRISIS_ROLES.includes(role))
    && !listed.some((role) => WORLD_CRISIS_ROLES.includes(role));
  if (personalOnly) {
    const crisisDelta = { ...(opts.crisisDelta || {}) };
    const crisisReasons = { ...(opts.crisisReasons || {}) };
    if (isPurePolicyInvent(how)) {
      for (const role of listed) {
        crisisDelta[role] = Math.max(Number(crisisDelta[role]) || 0, 0);
        crisisReasons[role] = "A law or benefits bill is not the move. Name what this person does with a capability this year.";
      }
      return { crisisDelta, crisisReasons, tag: "pure-policy" };
    }
    return { crisisDelta, crisisReasons, tag: null };
  }
  const needs = honestyNeeds({
    globalId: opts.globalId,
    rules: opts.rules,
  });
  const crisisDelta = cloneDelta(opts.crisisDelta);
  const crisisReasons = cloneReasons(opts.crisisReasons);

  if (isPurePolicyInvent(how)) {
    crisisDelta.local = Math.max(crisisDelta.local, 0);
    crisisDelta.global = Math.max(crisisDelta.global, 0);
    crisisDelta.support = Math.max(crisisDelta.support, 0);
    crisisReasons.local =
      "A law or ban is not an invent — name what becomes abundant here, with which capability, this year.";
    crisisReasons.global =
      "Passing a rule does not change the driver unless a mechanism in this place makes something abundant.";
    crisisReasons.support =
      "A statute without a fieldable pathway does not earn buy-in on the ground.";
    return { crisisDelta, crisisReasons, tag: "pure-policy" };
  }

  if (
    needs.share &&
    ids.some((id) => DISPLACEMENT_TECH_IDS.has(id)) &&
    !hasShareBridgeClaim(how)
  ) {
    crisisDelta.global = Math.max(crisisDelta.global, 0);
    crisisReasons.global =
      "The root cause is who captures the surplus — name a share, paid skill, or meaning bridge.";
    if (needs.backlash && crisisDelta.local < 0) {
      crisisDelta.support = Math.max(crisisDelta.support, 1);
      crisisReasons.support =
        "Faster machines without a share for the crew inflame rent and dignity.";
    }
    return { crisisDelta, crisisReasons, tag: "no-share" };
  }

  if (
    needs.eval &&
    ids.some((id) => HIGH_STAKES_AI_TECH_IDS.has(id)) &&
    !hasEvalOverrideClaim(how)
  ) {
    crisisDelta.global = Math.max(crisisDelta.global, 0);
    crisisReasons.global =
      "A smarter score without an unlockable human path still locks the last call.";
    if (needs.backlash && crisisDelta.local < 0) {
      crisisDelta.support = Math.max(crisisDelta.support, 1);
      crisisReasons.support =
        "Liability and the board treat a locked model as safer than a reachable override.";
    }
    return { crisisDelta, crisisReasons, tag: "no-eval" };
  }

  return { crisisDelta, crisisReasons, tag: null };
}

/**
 * Clamp a normalized / blended pathway score in place (idempotent).
 * @param {object} score
 * @param {object[]} inventions
 * @param {{ globalId?: string, global?: *, mission?: *, rules?: object[] }} [opts]
 */
export function clampPathwayScore(score, inventions = [], opts = {}) {
  if (!score || typeof score !== "object") return score;
  const howText = inventions
    .map((n) => String(n?.howText || "").trim())
    .filter(Boolean)
    .join("\n");
  const roles = opts.crisisRoles ?? opts.mission?.crisisRoles ?? Object.keys(score.crisisDelta || {});
  const applied = applyPolicyHonesty({
    globalId: resolveGlobalId(opts.globalId || opts.global, opts.mission),
    techIds: inventions,
    howText,
    rules: opts.rules || opts.mission?.rules,
    crisisRoles: roles,
    crisisDelta: score.crisisDelta,
    crisisReasons: score.crisisReasons,
  });
  return scopeCrisisScore(applied.tag ? {
    ...score,
    crisisDelta: applied.crisisDelta,
    crisisReasons: applied.crisisReasons,
  } : score, roles);
}
