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
 * The Futurist & Considerations — pure shared module (DOM-free).
 *
 * Single source of truth for:
 * - Flattening a validated `future-forge.predictions/v2` bank into addressable
 *   Consideration entries (both societal predictions and capability milestones).
 * - Server-side re-resolution of active Consideration IDs against the run's
 *   verified predictions bank (strict fact vs commentary separation).
 * - Pinning active Considerations onto `worldClock` rows without eviction.
 * - Cross-domain candidate selection for The Futurist.
 * - Bounded cloning & storage sanitization for SimState / Continue / cloud saves.
 */

import { yearFromDate } from "../capability-trend.js";
import { milestoneClockId } from "./world-foresight.js";

export const MAX_CONSIDERATIONS = 100;

const CAPS = {
  id: 160,
  trendId: 80,
  listItem: 40,
  listMax: 16,
  headline: 120,
  detail: 600,
  attribution: 160,
  connection: 600,
  question: 360,
};

function clip(raw, max) {
  const s = typeof raw === "string" ? raw.trim() : "";
  return s ? s.slice(0, max) : "";
}

/**
 * Trim prose to at most `max` characters without ever slicing mid-word or
 * mid-sentence. Prefers the last complete sentence boundary (`.`, `!`, `?`
 * followed by whitespace/end) when it keeps at least 40% of `max`; otherwise
 * backtracks to the last whitespace boundary and appends `…`.
 *
 * @param {unknown} raw
 * @param {number} max
 * @returns {string}
 */
export function clipCompleteSentence(raw, max) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return "";
  const limit = Math.floor(Number(max));
  if (!Number.isFinite(limit) || limit <= 0) return "";
  if (text.length <= limit) return text;
  if (limit === 1) return "…";

  let prefix = text.slice(0, limit);
  if (/[\uD800-\uDBFF]$/.test(prefix)) prefix = prefix.slice(0, -1);

  const minSentenceEnd = Math.ceil(limit * 0.4);
  const sentenceMatches = [...prefix.matchAll(/[.!?]["”’')]*?(?=\s|$)/g)].filter((match) => {
    const end = match.index + match[0].length;
    if (end < minSentenceEnd) return false;
    // Reject false boundary if `limit` landed mid-token (e.g. "3.14" or "example.com")
    if (end < text.length && !/\s/.test(text[end])) return false;
    const upto = prefix.slice(0, match.index + 1);
    return !/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K)\.$/i.test(upto);
  });
  const lastSentence = sentenceMatches.at(-1);
  if (lastSentence) {
    const end = lastSentence.index + lastSentence[0].length;
    return prefix.slice(0, end).trimEnd();
  }

  // Reserve 1 char for the trailing ellipsis so output never exceeds `limit`.
  const budget = limit - 1;
  let wordPrefix = text.slice(0, budget);
  if (/[\uD800-\uDBFF]$/.test(wordPrefix)) wordPrefix = wordPrefix.slice(0, -1);
  if (budget < text.length && /\s/.test(text[budget])) {
    return `${wordPrefix.trimEnd()}…`;
  }
  const spaces = [...wordPrefix.matchAll(/\s+/g)];
  const boundary = spaces.at(-1)?.index;
  const cut = boundary != null && boundary > 0 ? wordPrefix.slice(0, boundary) : wordPrefix;
  return `${cut.trimEnd()}…`;
}

function attributionName(raw) {
  if (!raw) return "";
  if (typeof raw === "string") return clip(raw, CAPS.attribution);
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return clip(raw.name, CAPS.attribution);
  }
  return "";
}

function normalizeIdList(raw) {
  if (!Array.isArray(raw) || !raw.length) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const id = clip(item, CAPS.listItem);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= CAPS.listMax) break;
  }
  return out;
}

/**
 * Flatten a `future-forge.predictions/v2` bank into normalized Consideration
 * entries covering both `bank.predictions[]` and `bank.trends[].milestones[]`.
 *
 * @param {object|null|undefined} bank
 * @returns {Array<{
 *   id: string,
 *   entryId: string,
 *   kind: "prediction"|"milestone",
 *   trendId: string|null,
 *   techIds: string[],
 *   globalIds: string[],
 *   year: number,
 *   headline: string,
 *   detail: string,
 *   attribution?: string,
 * }>}
 */
export function listBankConsiderationEntries(bank) {
  if (!bank || typeof bank !== "object" || Array.isArray(bank)) return [];
  const bankAttribution = attributionName(bank.attribution);
  const out = [];
  const seen = new Set();

  for (const row of Array.isArray(bank.predictions) ? bank.predictions : []) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const entryId = clip(row.id, CAPS.id);
    if (!entryId || seen.has(entryId)) continue;
    const rawYear = Number(row.year);
    if (!Number.isFinite(rawYear)) continue;
    const year = Math.floor(rawYear);
    const headline = clip(row.headline, CAPS.headline);
    if (!headline) continue;
    const detail = clipCompleteSentence(row.detail, CAPS.detail);
    const techIds = normalizeIdList(row.techIds);
    const globalIds = normalizeIdList(row.globalIds);
    const attribution = attributionName(row.attribution) || bankAttribution;
    seen.add(entryId);
    out.push({
      id: entryId,
      entryId,
      kind: "prediction",
      trendId: null,
      techIds,
      globalIds,
      year,
      headline,
      detail,
      ...(attribution ? { attribution } : {}),
    });
  }

  for (const trend of Array.isArray(bank.trends) ? bank.trends : []) {
    if (!trend || typeof trend !== "object" || Array.isArray(trend)) continue;
    const trendId = clip(trend.id, CAPS.trendId);
    if (!trendId) continue;
    const trendTechIds = trend.techId ? normalizeIdList([trend.techId]) : [];
    const trendGlobalIds = normalizeIdList(trend.globalIds);
    const milestones = Array.isArray(trend.milestones) ? trend.milestones : [];
    for (let index = 0; index < milestones.length; index++) {
      const ms = milestones[index];
      if (!ms || typeof ms !== "object" || Array.isArray(ms)) continue;
      const msId = clip(ms.id, CAPS.trendId) || `#${index}`;
      const entryId = clip(milestoneClockId(trendId, msId), CAPS.id);
      if (!entryId || seen.has(entryId)) continue;
      const rawYear = yearFromDate(ms.date ?? ms.year);
      if (rawYear == null || !Number.isFinite(rawYear)) continue;
      const year = Math.floor(rawYear);
      const headline = clip(ms.label ?? ms.headline, CAPS.headline);
      if (!headline) continue;
      const detail = clipCompleteSentence(
        ms.detail || trend.capability || trend.trendSummary || "",
        CAPS.detail
      );
      const techIds = normalizeIdList(
        Array.isArray(ms.techIds) && ms.techIds.length ? ms.techIds : trendTechIds
      );
      const globalIds = normalizeIdList(
        Array.isArray(ms.globalIds) && ms.globalIds.length ? ms.globalIds : trendGlobalIds
      );
      const attribution = attributionName(ms.attribution) || bankAttribution;
      seen.add(entryId);
      out.push({
        id: entryId,
        entryId,
        kind: "milestone",
        authoredStatus: ms.status,
        trendId,
        techIds,
        globalIds,
        year,
        headline,
        detail,
        ...(attribution ? { attribution } : {}),
      });
    }
  }

  return out;
}

/**
 * Exact lookup of one normalized Consideration entry by `entryId`.
 * @param {object|null|undefined} bank
 * @param {string} entryId
 */
export function resolveBankEntryById(bank, entryId) {
  const id = clip(entryId, CAPS.id);
  if (!id || !bank || typeof bank !== "object") return null;
  const entries = listBankConsiderationEntries(bank);
  return entries.find((entry) => entry.entryId === id) || null;
}

/** A possible consequence is separate from the author's forecast and the reflection question.
 * supportIds are additional sources; the record's entryId is always the primary source. */
export function sanitizeConsiderationScenario(raw, entryId) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const headline = clipCompleteSentence(raw.headline, CAPS.headline);
  const shift = clipCompleteSentence(raw.shift, 360);
  const sourceId = raw.sourceId;
  if (sourceId !== undefined && (typeof sourceId !== "string" || !sourceId.trim() ||
      sourceId.trim() !== sourceId || sourceId.length > CAPS.id)) return null;
  const ids = raw.supportIds ?? [];
  if (!headline || !shift || !Array.isArray(ids) || ids.length > 2) return null;
  const supportIds = [];
  for (const id of ids) {
    if (typeof id !== "string" || !id.trim() || id.length > CAPS.id ||
        id.trim() === (sourceId || entryId) || supportIds.includes(id.trim())) return null;
    supportIds.push(id.trim());
  }
  const connection = sourceId && clipCompleteSentence(raw.connection, CAPS.connection);
  return { headline, shift, supportIds, ...(sourceId ? { sourceId } : {}), ...(connection ? { connection } : {}) };
}

/** Only the scenario travels with the primary ID. Never send saved dates, verdicts or advice. */
export function considerationScenarios(records) {
  const out = [];
  if (!Array.isArray(records)) return out;
  for (const row of records.slice(0, MAX_CONSIDERATIONS)) {
    const entryId = clip(row?.entryId, CAPS.id);
    const scenario = sanitizeConsiderationScenario(row?.scenario, entryId);
    if (entryId && scenario) out.push({ entryId, scenario });
  }
  return out;
}

/**
 * Resolve unique valid `considerationIds` strictly from `bank`, recomputing
 * `due` vs `not_yet` against `questYear`. Unknown or forged IDs are dropped.
 *
 * @param {unknown} considerationIds
 * @param {object|null|undefined} bank
 * @param {number} questYear
 * @param {object[]} [scenarios] Optional unverified scenarios, never part of the authored clock.
 * @returns {Array<{
 *   id: string,
 *   kind: "prediction"|"milestone",
 *   year: number,
 *   status: "due"|"not_yet",
 *   headline: string,
 *   detail: string,
 *   trendId?: string,
 *   attribution?: string,
 * }>}
 */
export function resolveActiveConsiderations(considerationIds, bank, questYear, scenarios = []) {
  if (!Array.isArray(considerationIds) || !considerationIds.length) return [];
  if (!bank || typeof bank !== "object") return [];
  const entries = listBankConsiderationEntries(bank);
  if (!entries.length) return [];
  const byId = new Map(entries.map((entry) => [entry.entryId, entry]));
  const y = Number(questYear);
  const byPrimary = new Map(considerationScenarios(scenarios).map((r) => [r.entryId, r.scenario]));
  const seen = new Set();
  const out = [];

  for (const rawId of considerationIds) {
    const id = clip(rawId, CAPS.id);
    if (!id || seen.has(id)) continue;
    const scenario = byPrimary.get(id);
    const row = byId.get(scenario?.sourceId || id);
    if (!row) continue;
    seen.add(id);
    const supports = scenario?.supportIds.map((key) => byId.get(key));
    // A missing dependency invalidates the inference, not the original bank row.
    const hypothesis = supports && supports.every(Boolean) && row.authoredStatus !== "reached"
      ? {
          headline: scenario.headline,
          shift: scenario.shift,
          ...(scenario.connection ? { connection: scenario.connection } : {}),
          notBefore: Math.max(row.year, ...supports.map((s) => s.year)),
          supportingRows: supports.map((s) => ({
            id: s.entryId, headline: s.headline, year: s.year,
            status: s.year <= y ? "due" : "not_yet",
            ...(s.authoredStatus ? { authoredStatus: s.authoredStatus } : {}),
          })),
        }
      : null;
    out.push({
      id: row.entryId,
      ...(scenario?.sourceId ? { cardId: id } : {}),
      ...(hypothesis ? { hypothesis } : {}),
      ...(row.authoredStatus ? { authoredStatus: row.authoredStatus } : {}),
      kind: row.kind,
      year: row.year,
      status: row.year <= y ? "due" : "not_yet",
      headline: row.headline,
      detail: row.detail,
      ...(row.trendId ? { trendId: row.trendId } : {}),
      ...(row.attribution ? { attribution: row.attribution } : {}),
    });
    if (out.length >= MAX_CONSIDERATIONS) break;
  }

  return out;
}

/**
 * Preserve ranked `worldClock` rows in order, mark matching rows with
 * `fromConsideration: true`, and append any unrepresented resolved
 * Considerations with `fromConsideration: true`.
 *
 * @param {object[]|null|undefined} rows
 * @param {object[]|null|undefined} resolvedConsiderations
 */
export function clockWithConsiderationRows(rows, resolvedConsiderations) {
  const resolved = Array.isArray(resolvedConsiderations)
    ? resolvedConsiderations.filter(
        (item) => item && typeof item === "object" && typeof item.id === "string" && item.id.trim()
      )
    : [];
  const resolvedIds = new Set(resolved.map((item) => item.id));
  const seen = new Set();
  const out = [];

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const id = typeof row.id === "string" ? row.id : "";
    if (id) seen.add(id);
    out.push(id && resolvedIds.has(id) ? { ...row, fromConsideration: true } : { ...row });
  }

  for (const item of resolved) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      ...(item.kind ? { kind: item.kind } : {}),
      year: item.year,
      status: item.status === "due" ? "due" : "not_yet",
      headline: item.headline,
      detail: item.detail,
      ...(item.trendId ? { trendId: item.trendId } : {}),
      ...(item.attribution ? { attribution: item.attribution } : {}),
      fromConsideration: true,
    });
  }

  return out;
}

/**
 * Select and deterministically rank unseen Consideration candidates within
 * `entry.year <= year + 3`, favoring cross-domain shifts outside the player's
 * current `boardTechIds`.
 *
 * @param {{
 *   bank?: object|null,
 *   year?: number,
 *   seenIds?: string[],
 *   boardTechIds?: string[],
 *   globalId?: string|null,
 *   limit?: number,
 * }} [opts]
 * @returns {{ candidates: object[], totalRemaining: number }}
 */
export function selectConsiderationCandidates({
  bank = null,
  year = 2026,
  seenIds = [],
  boardTechIds = [],
  globalId = null,
  limit = 18,
} = {}) {
  const y = Number.isFinite(Number(year)) ? Math.floor(Number(year)) : 2026;
  const horizonMax = y + 3;
  const seenSet = new Set(
    (Array.isArray(seenIds) ? seenIds : []).map((id) => clip(id, CAPS.id)).filter(Boolean)
  );
  const boardTechSet = new Set(
    (Array.isArray(boardTechIds) ? boardTechIds : [])
      .map((id) => clip(id, CAPS.listItem))
      .filter(Boolean)
  );
  const gid = clip(globalId, CAPS.listItem) || null;
  const cap = Math.max(0, Math.min(MAX_CONSIDERATIONS, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 18));

  const eligible = listBankConsiderationEntries(bank).filter(
    (entry) => (entry.kind === "prediction" || entry.authoredStatus === "predicted") &&
      !seenSet.has(entry.entryId) && entry.year <= horizonMax
  );

  const scoreEntry = (entry) => {
    const overlapsBoardTech =
      boardTechSet.size > 0 && entry.techIds.some((techId) => boardTechSet.has(techId));
    let score = 0;
    // Cross-domain bonus (+6): no overlap with player's board technologies
    if (!overlapsBoardTech) score += 6;
    // Societal forecast bonus (+4)
    if (entry.kind === "prediction") score += 4;
    // Horizon freshness: this year (+5), near future +1..+3 (+3), earlier forecast (+2)
    if (entry.year === y) score += 5;
    else if (entry.year > y && entry.year <= horizonMax) score += 3;
    else score += 2;
    // Theme bridge (+1): matches quest globalId while still cross-domain in tech
    if (gid && !overlapsBoardTech && entry.globalIds.includes(gid)) score += 1;
    // In-stack penalty (-3): milestones for technologies already on the board
    if (entry.kind === "milestone" && overlapsBoardTech) score -= 3;
    return score;
  };

  const ranked = eligible
    .map((entry) => ({ entry, score: scoreEntry(entry) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const distA = Math.abs(a.entry.year - y);
      const distB = Math.abs(b.entry.year - y);
      if (distA !== distB) return distA - distB;
      if (a.entry.year !== b.entry.year) return a.entry.year - b.entry.year;
      return a.entry.entryId.localeCompare(b.entry.entryId);
    });

  return {
    candidates: ranked.slice(0, cap).map((item) => item.entry),
    totalRemaining: eligible.length,
  };
}

/**
 * Validate and normalize one stored ConsiderationRecord.
 * Returns null if required fields (`entryId`, `year`, `headline`) are missing.
 *
 * @param {unknown} raw
 * @param {{ defaultIntroducedYear?: number }} [opts]
 */
export function sanitizeConsiderationRecord(raw, opts = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  const entryId = clip(r.entryId ?? r.id, CAPS.id);
  if (!entryId) return null;
  const rawYear = Number(r.year);
  if (!Number.isFinite(rawYear)) return null;
  const year = Math.floor(rawYear);
  const headline = clip(r.headline, CAPS.headline);
  if (!headline) return null;
  const id = clip(r.id, CAPS.id) || entryId;
  const kind = r.kind === "milestone" ? "milestone" : "prediction";
  const trendId = kind === "milestone" ? clip(r.trendId, CAPS.trendId) || null : null;
  const techIds = normalizeIdList(r.techIds);
  const globalIds = normalizeIdList(r.globalIds);
  const rawIntro = Number(r.introducedYear);
  const fallbackIntro = Number.isFinite(Number(opts.defaultIntroducedYear))
    ? Math.floor(Number(opts.defaultIntroducedYear))
    : year;
  const introducedYear = Number.isFinite(rawIntro) ? Math.floor(rawIntro) : fallbackIntro;
  const detail = clipCompleteSentence(r.detail, CAPS.detail);
  const attribution = attributionName(r.attribution);
  const connection = clipCompleteSentence(r.connection, CAPS.connection);
  const question = clipCompleteSentence(r.question, CAPS.question);
  const scenario = sanitizeConsiderationScenario(r.scenario, entryId);
  const trigger = r.trigger === "manual" ? "manual" : "auto";

  return {
    id,
    entryId,
    kind,
    trendId,
    techIds,
    globalIds,
    year,
    introducedYear,
    headline,
    detail,
    ...(attribution ? { attribution } : {}),
    ...(scenario ? { scenario } : {}),
    connection,
    question,
    trigger,
  };
}

/**
 * Deep-clone an array of ConsiderationRecord objects.
 * @param {object[]|null|undefined} list
 */
export function cloneConsiderations(list) {
  if (!Array.isArray(list) || !list.length) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const attribution = attributionName(item.attribution);
    const scenario = sanitizeConsiderationScenario(item.scenario, item.entryId);
    out.push({
      id: String(item.id ?? item.entryId ?? ""),
      entryId: String(item.entryId ?? item.id ?? ""),
      kind: item.kind === "milestone" ? "milestone" : "prediction",
      trendId: item.kind === "milestone" ? (item.trendId ? String(item.trendId) : null) : null,
      techIds: Array.isArray(item.techIds) ? item.techIds.map(String) : [],
      globalIds: Array.isArray(item.globalIds) ? item.globalIds.map(String) : [],
      year: Number(item.year),
      introducedYear: Number(item.introducedYear),
      headline: String(item.headline ?? ""),
      detail: String(item.detail ?? ""),
      ...(attribution ? { attribution } : {}),
      ...(scenario ? { scenario } : {}),
      connection: String(item.connection ?? ""),
      question: String(item.question ?? ""),
      trigger: item.trigger === "manual" ? "manual" : "auto",
    });
  }
  return out;
}

/**
 * Bounded restore validation for `state.considerations` (Continue / cloud saves).
 * Deduplicates by `entryId` preserving arrival order and drops malformed rows.
 * @param {unknown} raw
 */
export function sanitizeStoredConsiderations(raw) {
  if (!Array.isArray(raw) || !raw.length) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = sanitizeConsiderationRecord(item);
    if (!clean || seen.has(clean.entryId)) continue;
    seen.add(clean.entryId);
    out.push(clean);
    if (out.length >= MAX_CONSIDERATIONS) break;
  }
  return out;
}
