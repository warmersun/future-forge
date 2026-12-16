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
 * Crisis-delta parse/clamp — shared by board-state clone and evaluate.
 * DOM-free. Keep this file free of board-state / evaluate imports.
 */

export const CRISIS_REASON_MAX = 280;
/** World-quest meters. Scenario seeds and world prompts stay on this list. */
export const WORLD_CRISIS_ROLES = ["local", "global", "support"];
/** Personal-quest meters. A tile uses one set, never both. */
export const PERSONAL_CRISIS_ROLES = ["livelihood", "fulfillment", "buyIn"];
/** @deprecated World list. Prefer WORLD_CRISIS_ROLES or crisisRoleKeys. */
export const CRISIS_ROLES = WORLD_CRISIS_ROLES;
const ACCEPTED_CRISIS_ROLES = new Set([...WORLD_CRISIS_ROLES, ...PERSONAL_CRISIS_ROLES]);

export const STANCES = ["employer", "independent", "hybrid"];

/**
 * @param {unknown} focus
 * @returns {"personal"|"world"}
 */
export function normalizeFocus(focus) {
  return focus === "personal" ? "personal" : "world";
}

/**
 * @param {object|null|undefined} source
 * @returns {"personal"|"world"}
 */
export function focusOf(source) {
  return normalizeFocus(source?.focus || source?.mission?.focus);
}

/**
 * @param {string} stance
 * @returns {"employer"|"independent"|"hybrid"|""}
 */
export function parseStance(stance) {
  const value = String(stance || "").trim();
  return STANCES.includes(value) ? value : "";
}

/**
 * Independent moves do not ask the employer, so buy-in stays put.
 * @param {object} score
 * @param {string[]} roles
 * @returns {object}
 */
export function applyIndependentBuyInClamp(score, roles) {
  const keys = crisisRoleKeys(roles);
  if (parseStance(score?.stance) !== "independent" || !keys.includes("buyIn")) return score;
  const prev = Number(score?.crisisDelta?.buyIn) || 0;
  const reason = prev === 0
    ? String(score?.crisisReasons?.buyIn || "").trim() || "This move does not ask the employer."
    : "This move does not ask the employer.";
  return {
    ...score,
    crisisDelta: { ...(score?.crisisDelta || {}), buyIn: 0 },
    crisisReasons: { ...(score?.crisisReasons || {}), buyIn: clipCrisisReason(reason) },
  };
}

/** Accept authored role names or context rows; absent roles mean no meters. */
export function crisisRoleKeys(roles) {
  if (!Array.isArray(roles)) return [];
  return [...new Set(roles.map((row) => typeof row === "string" ? row : row?.role))]
    .filter((role) => ACCEPTED_CRISIS_ROLES.has(role));
}

export function emptyCrisisDelta(roles = []) {
  return Object.fromEntries(crisisRoleKeys(roles).map((role) => [role, 0]));
}

export function emptyCrisisReasons(roles = []) {
  return Object.fromEntries(crisisRoleKeys(roles).map((role) => [role, ""]));
}

/** Scope before display, persistence or rewards; never trust response keys. */
export function scopeCrisisScore(score, roles) {
  const keys = crisisRoleKeys(roles);
  return {
    ...score,
    crisisDelta: crisisDeltaValues(score?.crisisDelta, keys),
    crisisReasons: crisisDeltaReasons(score?.crisisDelta, score?.crisisReasons, keys),
  };
}

export function clipCrisisReason(s) {
  const text = String(s || "").trim();
  if (text.length <= CRISIS_REASON_MAX) return text;
  // Slice on a UTF-16 boundary, never through an emoji's surrogate pair.
  const safePrefix = (max) => {
    const prefix = text.slice(0, max);
    return /[\uD800-\uDBFF]$/.test(prefix) ? prefix.slice(0, -1) : prefix;
  };
  const prefix = safePrefix(CRISIS_REASON_MAX);
  // A title such as "Dr." is not a complete explanation.
  const sentences = [...prefix.matchAll(/[.!?](?=\s|$)/g)]
    .filter((match) => !/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e)\.$/i.test(prefix.slice(0, match.index + 1)));
  const end = sentences.at(-1)?.index;
  if (end != null && end >= 20) return prefix.slice(0, end + 1);
  const budget = CRISIS_REASON_MAX - 1; // leave room for an explicit ellipsis
  const words = safePrefix(budget);
  const space = words.lastIndexOf(" ");
  return `${(space > 0 ? words.slice(0, space) : words).trimEnd()}…`;
}

export function clampCrisisDelta(v) {
  const n = Math.round(Number(v) || 0);
  return Math.max(-2, Math.min(1, n));
}

/**
 * Accept nested `{ delta, reason }` or a legacy bare number.
 * @param {unknown} v
 * @returns {{ delta: number, reason: string }}
 */
export function parseCrisisDeltaField(v) {
  if (v && typeof v === "object") {
    const deltaRaw =
      v.delta != null ? v.delta : v.value != null ? v.value : v.n;
    return {
      delta: clampCrisisDelta(deltaRaw),
      reason: clipCrisisReason(v.reason),
    };
  }
  return { delta: clampCrisisDelta(v), reason: "" };
}

/**
 * Role map, or a list of `{ role, delta, reason }` rows.
 * A list is what the personal score prompt sometimes gets back.
 * @param {unknown} cd
 * @returns {Record<string, unknown>}
 */
export function asCrisisDeltaRecord(cd) {
  if (Array.isArray(cd)) {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const row of cd) {
      if (!row || typeof row !== "object") continue;
      const role = String(row.role || "").trim();
      if (role) out[role] = row;
    }
    return out;
  }
  if (!cd || typeof cd !== "object") return {};
  return cd;
}

/**
 * Numeric deltas from a score or cache row (nested, flat, or a role list).
 * @param {object|unknown[]|null|undefined} cd
 * @param {string[]|object[]|undefined} [roles]
 */
export function crisisDeltaValues(cd, roles) {
  const record = asCrisisDeltaRecord(cd);
  const listed = roles === undefined ? Object.keys(record) : roles;
  const out = emptyCrisisDelta(listed);
  for (const role of crisisRoleKeys(listed)) {
    out[role] = parseCrisisDeltaField(record[role]).delta;
  }
  return out;
}

/**
 * Teaching sentences from nested crisisDelta and/or sibling crisisReasons.
 * @param {object|null|undefined} cd
 * @param {object|null|undefined} sibling
 */
export function crisisDeltaReasons(cd, sibling = null, roles) {
  const record = asCrisisDeltaRecord(cd);
  const listed = roles === undefined ? Object.keys(record) : roles;
  const out = emptyCrisisReasons(listed);
  const extra = sibling && typeof sibling === "object" && !Array.isArray(sibling) ? sibling : {};
  for (const role of crisisRoleKeys(listed)) {
    const nested = parseCrisisDeltaField(record[role]).reason;
    out[role] = nested || clipCrisisReason(extra[role]);
  }
  return out;
}
