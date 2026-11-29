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
 * World foresight — one predictions bank for year bulletins, outcome cards,
 * and the AI world clock. DOM-free.
 *
 * The bank is module state: the server loads it at boot (default file or
 * FF_PREDICTIONS_FILE) and the browser sets it from GET /api/predictions.
 */

import { layerCapabilityTrends, validateCapabilityTrend, yearFromDate } from "../capability-trend.js";
import { hashSeed, mulberry32 } from "./economy.js";

export const PREDICTIONS_SCHEMA = "future-forge.predictions/v2";

export const PREDICTION_YEAR_MIN = 2024;
export const PREDICTION_YEAR_MAX = 2040;

const CAPS = {
  id: 80,
  title: 120,
  headline: 120,
  detail: 600,
  sourceNote: 200,
  attributionName: 80,
  attributionDate: 20,
  attributionQuote: 400,
  attributionUrl: 400,
  listItem: 40,
  rows: 500,
};

const DOC_KEYS = new Set(["schema", "id", "title", "attribution", "trends", "predictions"]);
const ROW_KEYS = new Set([
  "id",
  "year",
  "headline",
  "detail",
  "techIds",
  "globalIds",
  "sourceNote",
  "attribution",
]);
const ATTRIBUTION_KEYS = new Set(["name", "url", "date", "quote"]);

/**
 * @typedef {object} PredictionAttribution
 * @property {string} name
 * @property {string} [url]
 * @property {string} [date]
 * @property {string} [quote]
 */

/**
 * @typedef {object} Prediction
 * @property {string} id
 * @property {number} year
 * @property {string[]} [techIds]
 * @property {string[]} [globalIds]
 * @property {string} headline
 * @property {string} detail
 * @property {string} [sourceNote]
 * @property {PredictionAttribution} [attribution] — row value, else the bank default
 */

/**
 * @typedef {object} PredictionsBank
 * @property {string} schema
 * @property {string} id
 * @property {string} title
 * @property {PredictionAttribution} [attribution]
 * @property {object[]} [trends]
 * @property {Prediction[]} [predictions]
 */

/** @type {PredictionsBank} */
let activeBank = {
  schema: PREDICTIONS_SCHEMA,
  id: "empty",
  title: "",
  predictions: [],
};

/**
 * @param {string} text
 * @returns {{ ok: true, value: unknown } | { ok: false, error: string }}
 */
export function parsePredictionsJson(text) {
  try {
    return { ok: true, value: JSON.parse(String(text || "")) };
  } catch {
    return { ok: false, error: "invalid_json" };
  }
}

function str(v, cap) {
  return typeof v === "string" ? v.trim().slice(0, cap) : "";
}

/**
 * @param {unknown} raw
 * @param {string} where
 * @param {string[]} errors
 * @param {string[]} warnings
 * @returns {PredictionAttribution|null}
 */
function normalizeAttribution(raw, where, errors, warnings) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "string") {
    const name = str(raw, CAPS.attributionName);
    if (!name) {
      errors.push(`${where}: empty attribution`);
      return null;
    }
    return { name };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(`${where}: attribution must be an object`);
    return null;
  }
  for (const k of Object.keys(raw)) {
    if (!ATTRIBUTION_KEYS.has(k)) warnings.push(`${where}: unknown attribution key ${k}`);
  }
  const name = str(raw.name, CAPS.attributionName);
  if (!name) {
    errors.push(`${where}: attribution.name required`);
    return null;
  }
  /** @type {PredictionAttribution} */
  const out = { name };
  const url = str(raw.url, CAPS.attributionUrl);
  if (url) {
    if (!/^https:\/\//i.test(url)) errors.push(`${where}: attribution.url must be https`);
    else out.url = url;
  }
  const date = raw.date == null ? "" : str(String(raw.date), CAPS.attributionDate);
  if (date) out.date = date;
  const quote = str(raw.quote, CAPS.attributionQuote);
  if (quote) out.quote = quote;
  return out;
}

function normalizeIdList(raw, where, field, errors) {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push(`${where}: ${field} must be an array`);
    return undefined;
  }
  const out = [
    ...new Set(raw.map((x) => str(x, CAPS.listItem)).filter(Boolean)),
  ];
  return out.length ? out : undefined;
}

/**
 * Validate and normalize a predictions bank document.
 * Row attribution falls back to the bank-wide attribution.
 * @param {unknown} doc
 * @param {string[]|null} [techIds] — when given, unknown tech ids are errors
 * @returns {{ ok: boolean, error?: string, errors: string[], warnings: string[], bank: PredictionsBank|null, count: number }}
 */
export function validatePredictionsBank(doc, techIds = null) {
  const errors = [];
  const warnings = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return {
      ok: false,
      error: "not_an_object",
      errors: ["document must be a JSON object"],
      warnings,
      bank: null,
      count: 0,
    };
  }
  const d = /** @type {Record<string, unknown>} */ (doc);
  if (d.schema !== PREDICTIONS_SCHEMA) {
    errors.push(`schema must be "${PREDICTIONS_SCHEMA}"`);
  }
  for (const k of Object.keys(d)) {
    if (!DOC_KEYS.has(k)) warnings.push(`unknown top-level key ${k}`);
  }
  const id = str(d.id, CAPS.id);
  if (!id) errors.push("id required");
  const title = str(d.title, CAPS.title);
  if (!title) errors.push("title required");
  const bankAttribution = normalizeAttribution(d.attribution, "attribution", errors, warnings);

  const rawRows = Array.isArray(d.predictions) ? d.predictions : [];
  const rawTrends = Array.isArray(d.trends) ? d.trends : [];
  if (d.predictions !== undefined && !Array.isArray(d.predictions)) errors.push("predictions must be an array");
  if (d.trends !== undefined && !Array.isArray(d.trends)) errors.push("trends must be an array");
  if (!rawRows.length && !rawTrends.length) errors.push("at least one trend or prediction is required");
  if (rawRows.length > CAPS.rows) errors.push(`more than ${CAPS.rows} predictions`);

  const trends = [];
  const trendIds = new Set();
  rawTrends.forEach((raw, i) => {
    const result = validateCapabilityTrend(raw, { techIds });
    const where = `trends[${i}]`;
    if (!result.ok) {
      errors.push(`${where}: ${(result.details || [result.error]).join(", ")}`);
      return;
    }
    if (trendIds.has(result.trend.id)) {
      errors.push(`${where}: duplicate trend id ${result.trend.id}`);
      return;
    }
    trendIds.add(result.trend.id);
    trends.push(result.trend);
  });

  const known = Array.isArray(techIds) ? new Set(techIds) : null;
  const ids = new Set();
  /** @type {Prediction[]} */
  const predictions = [];

  (rawRows || []).slice(0, CAPS.rows).forEach((raw, i) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`predictions[${i}]: must be an object`);
      return;
    }
    const r = /** @type {Record<string, unknown>} */ (raw);
    const rowId = str(r.id, CAPS.id);
    const where = rowId || `predictions[${i}]`;
    for (const k of Object.keys(r)) {
      if (!ROW_KEYS.has(k)) warnings.push(`${where}: unknown key ${k}`);
    }
    let rowOk = true;
    const fail = (msg) => {
      errors.push(`${where}: ${msg}`);
      rowOk = false;
    };
    if (!rowId) fail("id required");
    else if (ids.has(rowId)) fail("duplicate id");
    else ids.add(rowId);

    const year = Number(r.year);
    if (!Number.isInteger(year) || year < PREDICTION_YEAR_MIN || year > PREDICTION_YEAR_MAX) {
      fail(`year must be an integer ${PREDICTION_YEAR_MIN}–${PREDICTION_YEAR_MAX}`);
    }
    const headline = str(r.headline, CAPS.headline);
    if (!headline) fail("headline required");
    const detail = str(r.detail, CAPS.detail);
    if (!detail) fail("detail required");

    const rowTechIds = normalizeIdList(r.techIds, where, "techIds", errors);
    if (known && rowTechIds) {
      for (const t of rowTechIds) {
        if (!known.has(t)) fail(`unknown tech ${t}`);
      }
    }
    const globalIds = normalizeIdList(r.globalIds, where, "globalIds", errors);
    const sourceNote = str(r.sourceNote, CAPS.sourceNote);
    const rowAttribution = normalizeAttribution(r.attribution, where, errors, warnings);
    const attribution = rowAttribution || bankAttribution;

    if (!rowOk) return;
    /** @type {Prediction} */
    const row = {
      id: rowId,
      year,
      headline,
      detail,
    };
    if (rowTechIds) row.techIds = rowTechIds;
    if (globalIds) row.globalIds = globalIds;
    if (sourceNote) row.sourceNote = sourceNote;
    if (attribution) row.attribution = { ...attribution };
    predictions.push(row);
  });

  const ok = errors.length === 0;
  /** @type {PredictionsBank} */
  const bank = {
    schema: PREDICTIONS_SCHEMA,
    id,
    title,
    ...(bankAttribution ? { attribution: bankAttribution } : {}),
    ...(d.trends !== undefined ? { trends } : {}),
    ...(d.predictions !== undefined ? { predictions } : {}),
  };
  return {
    ok,
    ...(ok ? {} : { error: "validation_failed" }),
    errors,
    warnings,
    bank: ok ? bank : null,
    count: trends.length + predictions.length,
  };
}

/** Replace the active bank with a validated document. */
export function setWorldForesightBank(doc) {
  const result = validatePredictionsBank(doc);
  if (!result.ok) return { ok: false, errors: result.errors, count: 0 };
  activeBank = result.bank;
  return { ok: true, errors: [], count: result.count };
}

export function getWorldForesightBank() {
  return activeBank;
}

/** A qualified milestone reference for the clock and scenario timing. */
export function milestoneClockId(trendId, milestoneId) {
  return `trend:${trendId}:${milestoneId}`;
}

export function milestoneEvent(trend, milestone, bankAttribution, index) {
  const year = Math.floor(yearFromDate(milestone.date ?? milestone.year));
  const name = milestone.attribution || (milestone.status === "predicted" ? bankAttribution?.name : "");
  return {
    id: milestoneClockId(trend.id, milestone.id || `#${index}`),
    kind: "milestone",
    trendId: trend.id,
    year,
    headline: milestone.label,
    detail: milestone.detail || trend.capability,
    techIds: [trend.techId],
    ...(name ? { attribution: { name } } : {}),
  };
}

function eventsForTrends(trends, bankAttribution) {
  return trends.flatMap((trend) => (trend.milestones || []).map((milestone, index) => ({
    ...milestoneEvent(trend, milestone, trend.source === "bank" ? bankAttribution : null, index),
    authoredStatus: milestone.status,
    source: trend.source,
  })));
}

function predictionEvents(bank) {
  return (bank?.predictions || []).map((row) => ({
    ...row,
    kind: "prediction",
    attribution: row.attribution || bank.attribution,
  }));
}

function relevanceFor(techIds, globalId) {
  const techs = new Set(techIds || []);
  return (row) => ((row.techIds || []).some((id) => techs.has(id)) ? 4 : 0) +
    (globalId && (row.globalIds || []).includes(globalId) ? 3 : 0);
}

function highlightPools(year, opts) {
  const bank = opts.bank === undefined ? activeBank : opts.bank;
  const trends = layerCapabilityTrends({
    catalog: opts.trends,
    bankTrends: bank?.trends,
    questTrends: opts.questTrends,
  });
  const relevance = relevanceFor(opts.techIds, opts.globalId);
  const events = eventsForTrends(trends, bank?.attribution);
  const due = events.filter((row) => row.year <= year);
  const preferBank = (rows) => {
    const bankTechs = new Set(rows.filter((row) => row.source === "bank").map((row) => row.techIds[0]));
    return rows.filter((row) => row.source !== "catalog" || !bankTechs.has(row.techIds[0]));
  };
  const latestByTrend = new Map();
  for (const row of due) {
    if ((latestByTrend.get(row.trendId)?.year ?? -Infinity) < row.year) latestByTrend.set(row.trendId, row);
  }
  const trajectories = trends.flatMap((trend) => {
    const milestone = latestByTrend.get(trend.id);
    return milestone ? [{
      id: trend.id,
      kind: "trend",
      year: milestone.year,
      headline: trend.name,
      detail: trend.trendSummary,
      techIds: [trend.techId],
      source: trend.source,
    }] : [];
  });
  let predictions = predictionEvents(bank);
  const matching = predictions.filter(relevance);
  if (matching.length) predictions = matching;
  else if (!predictions.length || opts.techIds?.length || opts.globalId) {
    const future = events.filter((row) => row.authoredStatus === "predicted" && row.year > year);
    const relevantFuture = future.filter(relevance);
    const fallback = relevantFuture.length ? relevantFuture : future;
    if (fallback.length) predictions = preferBank(fallback).map((row) => ({ ...row, kind: "prediction" }));
  }
  return { milestone: preferBank(due), trend: preferBank(trajectories), prediction: predictions };
}

function highlight(row) {
  const { id, kind, year, headline, detail, attribution, authoredStatus } = row;
  return { id, kind, year, headline, detail, ...(attribution ? { attribution } : {}),
    ...(authoredStatus ? { authoredStatus } : {}) };
}

/** Deterministic year bulletin with one highlight per available category before filling. */
export function foresightForYear(year, opts = {}) {
  const y = Number(year) || 2026;
  const limit = Math.max(3, Math.min(6, opts.limit ?? 5));
  const pools = highlightPools(y, opts);
  const relevance = relevanceFor(opts.techIds, opts.globalId);
  const random = mulberry32(hashSeed(`${opts.seed ?? "foresight"}:${y}:${opts.globalId || ""}`));
  const rank = (row) => relevance(row) * 2 + (row.source === "bank" ? 1 : 0)
    + (row.year === y ? 10 : row.year === y - 1 ? 4 : 0) + random() * 0.5;
  const ranked = Object.values(pools).map((rows) => rows
    .map((row) => ({ row, score: rank(row) }))
    .sort((a, b) => b.score - a.score));
  const first = ranked.flatMap((rows) => rows.slice(0, 1));
  const rest = ranked.flatMap((rows) => rows.slice(1)).sort((a, b) => b.score - a.score);
  return [...first, ...rest].slice(0, limit).map(({ row }) => highlight(row));
}

/** Slim highlight row for sim state and multiplayer snapshots. */
export function bulletinHighlight(event) {
  return {
    id: event.id,
    kind: event.kind,
    year: event.year,
    headline: event.headline,
    detail: event.detail,
    ...(event.attribution?.name ? { attribution: event.attribution.name } : {}),
  };
}

/** Ranked due and upcoming rows from the bound bank, or the process bank when unbound. */
export function worldClockForYear(year, opts = {}) {
  const y = Number(year) || 2026;
  const limit = Math.max(1, Math.min(40, opts.limit ?? 12));
  const bank = opts.bank === undefined ? activeBank : opts.bank;
  const trends = (bank?.trends || []).map((trend) => ({ ...trend, source: "bank" }));
  const events = [...eventsForTrends(trends, bank?.attribution), ...predictionEvents(bank)];
  const relevance = relevanceFor(opts.techIds, opts.globalId);
  const due = events.filter((row) => row.year <= y)
    .sort((a, b) => relevance(b) - relevance(a) || b.year - a.year);
  const future = events.filter((row) => row.year > y)
    .sort((a, b) => relevance(b) - relevance(a) || a.year - b.year);

  const reserve = Math.min(future.length, due.length ? limit - 1 : limit, Math.max(2, Math.round(limit / 3)));
  const dueTake = due.slice(0, limit - reserve);
  const slim = (row, status) => ({
    id: row.id,
    year: row.year,
    headline: row.headline,
    detail: row.detail,
    status,
    ...(row.trendId ? { trendId: row.trendId } : {}),
    ...(row.attribution?.name ? { attribution: row.attribution.name } : {}),
  });

  return [
    ...dueTake.map((row) => slim(row, "due")),
    ...future.slice(0, limit - dueTake.length).map((row) => slim(row, "not_yet")),
  ];
}

/** One milestone, trajectory, and prediction for the outcome screen. */
export function foresightForStack(techIds, globalId, year = 2026, opts = {}) {
  const y = Number(year) || 2026;
  const pools = highlightPools(y, { ...opts, techIds, globalId });
  const relevance = relevanceFor(techIds, globalId);
  const random = mulberry32(hashSeed(`${opts.seed ?? "stack"}:${y}:${globalId || ""}:${[...(techIds || [])].sort().join(",")}`));
  const pick = (rows, preferFuture = false) => {
    if (!rows.length) return null;
    const score = (row) => relevance(row) * 4 + (row.source === "bank" ? 2 : 0)
      + (preferFuture && row.year > y ? 1 : 0);
    const highest = Math.max(...rows.map(score));
    const best = rows.filter((row) => score(row) === highest);
    return highlight(best[Math.floor(random() * best.length)]);
  };
  return {
    year: y,
    milestone: pick(pools.milestone),
    trend: pick(pools.trend),
    prediction: pick(pools.prediction, true),
  };
}
