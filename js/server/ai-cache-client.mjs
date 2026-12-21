// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later

import { jsonHasDuplicateKeys } from "./coinvent-output.mjs";
import { normalizeClerkUserId } from "./clerk-id.mjs";
import { subscribeUrl } from "./cloud-quota-client.mjs";

// Shared wire contract. The internal namespace is deliberately not an inference API.
export const CACHE_PATH = "/api/internal/ai-cache/v1/";
export const CACHE_ACTIONS = Object.freeze(["claim", "status", "renew", "dispatch", "fail", "publish", "finish", "acquire", "resolve"]);
export const CONTROL_BYTES = 32 * 1024;
export const TEXT_BYTES = 128 * 1024;
export const IMAGE_BYTES = 4 * Math.ceil(5 * 1024 * 1024 / 3) + 32;
export const cacheHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const cacheRef = value => typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
export const record = x => !!x && typeof x === "object" && !Array.isArray(x);
export const onlyFields = (x, fields) => record(x) && Object.keys(x).every(k => fields.includes(k));
export const cacheError = (code = "cache_unavailable", status = 503) => Object.assign(new Error(code), { code, status });

const errors = new Map([
  [400, ["bad_body", "cache_invalid", "cache_invalid_image", "cache_invalid_output", "cache_invalid_request"]],
  [401, ["unauthorized", "sign_in_required"]], [402, ["subscription_required"]],
  [403, ["cache_forbidden", "quota_forbidden", "origin_forbidden"]],
  [409, ["cache_stale", "cache_collision", "cache_conflict", "cache_blocked", "cache_asset_missing", "cache_asset_corrupt"]],
  [413, ["payload_too_large"]], [429, ["quota_spent", "rate_limited"]],
]);
export function safeCacheError(status, code) {
  return errors.get(status)?.includes(code) ? cacheError(code, status) : cacheError();
}

export async function readCacheJson(message, limit, signal) {
  const bad = () => cacheError("bad_body", 400);
  const tooBig = () => cacheError("payload_too_large", 413);
  const length = message.headers.get("content-length");
  if (length != null && (!/^\d+$/.test(length) || Number(length) > limit)) throw tooBig();
  if (!/^application\/json(?:\s*;|\s*$)/i.test(message.headers.get("content-type") || "")) throw bad();
  const reader = message.body?.getReader();
  if (!reader) throw bad();
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit || chunks.length >= 16384) throw tooBig();
      chunks.push(Buffer.from(value));
    }
    signal?.throwIfAborted();
  } catch (e) {
    cancel();
    throw e;
  } finally { signal?.removeEventListener("abort", cancel); }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    const data = JSON.parse(text);
    if (!record(data) || jsonHasDuplicateKeys(text)) throw bad();
    return data;
  } catch { throw bad(); }
}

const points = n => Number.isSafeInteger(n) && n >= 0;
const title = s => typeof s === "string" && s.length <= 4096 && !!s.trim() && !s.includes("\0");
const cardKeys = ["techId", "techName", "superpowerTitle", "superpowerPitch", "wishBridge", "draftTitle", "draftHow", "targetCrisisIds"];
const ideaKeys = ["id", "title", "blurb", "insertText", "imagePrompt", "eases"];
const draftKeys = ["id", "method", "lens", "lensLabel", "author", "title", "howText", "techId", "techStatus",
  "secondaryTechId", "useCaseIds", "world", "eases", "imagePrompt", "collectorCardId", "seedLabel"];

// Catalogue and prompt-specific checks belong to the game policy. This is the
// closed, nested public shape used for publication, persisted text and delivery.
function validItem(operation, item) {
  const card = operation === "wish-match";
  const spark = operation === "idea-sparks";
  if (!onlyFields(item, card ? cardKeys : spark ? ideaKeys : draftKeys)) return false;
  for (const [key, value] of Object.entries(item)) {
    if (key === "targetCrisisIds" || key === "useCaseIds") {
      if (!Array.isArray(value) || value.length > (card ? 2 : 32) || !value.every(title) ||
          new Set(value).size !== value.length) return false;
    } else if (value === null && ["techId", "secondaryTechId", "collectorCardId"].includes(key)) continue;
    else if (typeof value !== "string" || value.length > 4096 || value.includes("\0")) return false;
  }
  if (card) return cardKeys.every(k => k === "targetCrisisIds" ? Array.isArray(item[k]) : title(item[k]));
  if (spark) return title(item.title) && title(item.insertText);
  return item.method === operation.split("/")[1] && item.author === "ai" && title(item.title) &&
    title(item.howText) && title(item.lens) && Array.isArray(item.useCaseIds);
}

export function validCacheResult(operation, result) {
  if (!record(result) || (result.source !== undefined && result.source !== "ai")) return false;
  if (["card-art", "briefing-still"].includes(operation)) {
    return onlyFields(result, ["imageUrl"]) && typeof result.imageUrl === "string" && result.imageUrl.length <= IMAGE_BYTES &&
      /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(result.imageUrl);
  }
  if (Buffer.byteLength(JSON.stringify(result)) > TEXT_BYTES) return false;
  if (operation === "wish-sparks") return onlyFields(result, ["source", "wishes"]) &&
    Array.isArray(result.wishes) && result.wishes.length === 3 && result.wishes.every(title);
  if (operation === "fill-quest-summary") return onlyFields(result, ["source", "summary"]) && title(result.summary);
  if (operation === "assess-feasibility") {
    const t = result.timing;
    if (result.source !== "ai" || !onlyFields(result, ["source", "timing"]) ||
        !onlyFields(t, ["level", "reason", "basis", "assumedPredictionIds"])) return false;
    const ids = t.assumedPredictionIds;
    return ["green", "yellow", "red"].includes(t.level) && title(t.reason) && t.reason.length <= 400 &&
      Array.isArray(ids) && ids.every(title) && new Set(ids).size === ids.length &&
      (t.basis === "ordinary" || (t.basis === "scenario" && ids.length > 0));
  }
  const card = operation === "wish-match";
  const remix = ["workbench-lens/sit", "workbench-lens/scamper"].includes(operation);
  if (!card && !remix && !["idea-sparks", "workbench-lens/seed", "workbench-lens/discover", "workbench-lens/define"].includes(operation)) return false;
  const field = card ? "cards" : "ideas";
  const items = result[field];
  return onlyFields(result, ["source", field]) && Array.isArray(items) &&
    items.length >= (remix ? 1 : 3) && items.length <= (card || remix ? 4 : 3) && items.every(item => validItem(operation, item));
}

// Use the same success schema at both ends; in particular a status poll can
// never grant ownership or return content, and a ready slot must be priced.
export function validCacheReply(action, input, data) {
  if (!record(data)) return false;
  if (["dispatch", "renew", "fail"].includes(action)) return !Object.keys(data).length;
  if (action === "finish" && data.state === "private") return onlyFields(data, ["state"]);
  if (data.state === "unavailable") return ["status", "claim"].includes(action) && onlyFields(data, ["state"]);
  if (!Number.isSafeInteger(data.page) || data.page < 1 || data.page > 2147483647 ||
      (input.intent === "open" && data.page !== 1) || (input.intent === "more" && data.page === 1)) return false;
  if (input.intent === "resume" && (data.state !== "ready" || data.setRef !== input.previousSetRef)) return false;
  if (action === "resolve") {
    const fields = ["setRef", "operation", "result", "page"];
    if (input.operation === "assess-feasibility") {
      fields.push("receiptDay");
      if (typeof data.receiptDay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.receiptDay)) return false;
    }
    return onlyFields(data, fields) && cacheRef(data.setRef) && data.setRef === input.setRef &&
      typeof data.operation === "string" && validCacheResult(data.operation, data.result);
  }
  if (!cacheHash(data.slot) || (input.slot && data.slot !== input.slot)) return false;
  const base = ["state", "slot", "page"];
  if (data.state === "vacant") return action === "status" && input.slot === data.slot && onlyFields(data, base);
  if (action === "finish") return data.state === "ready" && onlyFields(data, [...base, "setRef", "originalChargePoints"]) &&
    cacheRef(data.setRef) && points(data.originalChargePoints);
  if (action === "claim" || action === "status") {
    if (data.state === "pending") return onlyFields(data, base);
    if (data.state === "owner") return action === "claim" && onlyFields(data, [...base, "attemptId", "avoidTitles"]) &&
      cacheRef(data.attemptId) && Array.isArray(data.avoidTitles) && data.avoidTitles.length <= 64 && data.avoidTitles.every(title);
    return data.state === "ready" && onlyFields(data, [...base, "setRef", "originalChargePoints"]) &&
      cacheRef(data.setRef) && points(data.originalChargePoints);
  }
  return data.state === "ready" && onlyFields(data, [...base, "setRef", "result", "chargedHalfPoints", "replay"]) &&
    cacheRef(data.setRef) && (action === "publish" || data.setRef === input.setRef) && points(data.chargedHalfPoints) &&
    typeof data.replay === "boolean" && validCacheResult(input.operation, data.result);
}

export function createAiCacheClient({ env = process.env, authorization, userId, quotaGrant,
  fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const origin = env.FF_PORTAL_URL;
  const secret = env.FF_AI_CACHE_SECRET;
  async function send(action, input, signal) {
    const url = new URL(origin);
    if (url.protocol !== "https:" || (origin !== url.origin && origin !== `${url.origin}/`) ||
        !CACHE_ACTIONS.includes(action) || !secret?.trim() || secret === env.FF_API_SECRET) throw cacheError();
    const headers = { "content-type": "application/json", "x-ff-ai-cache-secret": secret };
    if (authorization && /^Bearer \S+$/i.test(authorization)) headers.authorization = authorization;
    else if (!authorization && quotaGrant && userId && normalizeClerkUserId(userId) === userId) {
      headers["x-ff-quota-grant"] = quotaGrant;
    } else throw cacheError();
    if (userId) headers["x-ff-user-id"] = userId;
    const body = JSON.stringify(input);
    const limit = CONTROL_BYTES + (input.kind === "image" ? IMAGE_BYTES : TEXT_BYTES);
    if (Buffer.byteLength(body) > (action === "publish" ? limit : CONTROL_BYTES)) throw cacheError();
    const res = await fetchImpl(`${url.origin}${CACHE_PATH}${action}`, {
      method: "POST", body, headers, signal, redirect: "error", credentials: "omit",
    });
    // Even a proxy-generated denial without a JSON body is not a write outage.
    if (["publish", "finish"].includes(action) && res.status >= 400 && res.status < 500) {
      const data = await readCacheJson(res, CONTROL_BYTES, signal).catch(() => null);
      const error = safeCacheError(res.status, data?.error);
      return error.status === 503 ? cacheError("cache_forbidden", 403) : error;
    }
    const delivery = ["resolve", "acquire", "publish"].includes(action);
    const { ok, ...data } = await readCacheJson(res, delivery && res.status === 200 ? limit : CONTROL_BYTES, signal);
    if (res.status !== 200 && ok === false) {
      const error = safeCacheError(res.status, data.error);
      // As for a denied generation, offer the account UI. Never forward a
      // backend-supplied destination or billing details from this channel.
      if (["quota_spent", "subscription_required"].includes(error.code)) error.subscribeUrl = subscribeUrl(env);
      return error;
    }
    if (res.status !== 200 || ok !== true || !validCacheReply(action, input, data)) throw cacheError();
    return data;
  }
  return async (action, input) => {
    const controller = new AbortController();
    let timer;
    const expired = new Promise((_, reject) => {
      // Publication is optional after verified inference. Leave time for a
      // same-attempt retry and a metadata-only finish inside the game deadline.
      const budget = action === "publish" ? 4000 : action === "finish" ? 2500 : timeoutMs;
      timer = setTimeout(() => { controller.abort(); reject(cacheError()); }, Math.min(timeoutMs, budget));
    });
    let data;
    try { data = await Promise.race([send(action, input, controller.signal), expired]); }
    catch { controller.abort(); throw cacheError(); }
    finally { clearTimeout(timer); }
    if (data instanceof Error) throw data;
    return data;
  };
}