// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later

import { timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { verifyToken } from "@clerk/backend";
import { authorizedPartiesFromEnv, isJwtShaped } from "../../js/server/clerk-auth.mjs";
import { normalizeClerkUserId } from "../../js/server/clerk-id.mjs";
import { isGameSessionToken, verifyGameSessionToken } from "../../js/server/game-session.mjs";
import { TOPUP_PERIOD_START, verifyQuotaGrant } from "../../js/server/ai-quota.mjs";
import { cacheOperations } from "../../js/server/ai-cache-coordinator.mjs";
import { CACHE_PATH, CACHE_ACTIONS, CONTROL_BYTES, TEXT_BYTES, IMAGE_BYTES, cacheHash, cacheRef,
  cacheError, safeCacheError, readCacheJson, onlyFields, validCacheResult, validCacheReply } from "../../js/server/ai-cache-client.mjs";

const fields = {
  claim: [], status: ["slot"], renew: ["slot", "attemptId"], dispatch: ["slot", "attemptId", "reservationId"],
  fail: ["slot", "attemptId", "uncertain"], acquire: ["slot", "setRef"], resolve: ["setRef"],
  finish: ["slot", "attemptId", "reservationId", "fingerprints", "parents"],
  publish: ["slot", "attemptId", "reservationId", "result", "titles", "fingerprints", "parents"],
};
const read = action => ["status", "acquire", "resolve"].includes(action);
const forbidden = () => cacheError("cache_forbidden", 403);
const invalid = () => cacheError("bad_body", 400);
const response = (data, status = 200) => Response.json(data, { status,
  headers: { "cache-control": "no-store", ...(status === 405 ? { allow: "POST" } : {}) } });
const deny = (error, status) => response({ ok: false, error }, status);

function validInput(action, input) {
  const { runKey, actor, scope, family, operation, kind, intent, position, previousSetRef } = input;
  if (![runKey, actor, scope].every(cacheHash)) return false;
  const common = ["runKey", "actor", "scope", "operation"];
  // A parent is identified by its receipt, not the child request's family or method.
  if (action === "resolve") return onlyFields(input, [...common, "setRef"]) && cacheRef(input.setRef);
  const extra = fields[action];
  if (!onlyFields(input, [...common, "family", "kind", "intent", "position", "previousSetRef", ...extra]) ||
      !cacheHash(family) || !["open", "more", "resume"].includes(intent) ||
      !(intent === "open" ? previousSetRef === undefined : cacheRef(previousSetRef))) return false;
  const image = ["card-art", "briefing-still"].includes(operation);
  const positionless = image || operation === "fill-quest-summary" || operation === "assess-feasibility";
  if (kind !== (image ? "image" : "text") || !Number.isInteger(position) ||
      (positionless ? position !== 0 : position < 1 || position > 6) ||
      (operation.startsWith("wish-") && position !== 1) ||
      (intent === "more" && (positionless || operation.startsWith("wish-")))) return false;
  if (action !== "claim" && (action !== "status" || input.slot !== undefined) && !cacheHash(input.slot)) return false;
  for (const key of ["setRef", "attemptId", "reservationId"]) if (extra.includes(key) && !cacheRef(input[key])) return false;
  if (action === "fail" && typeof input.uncertain !== "boolean") return false;
  if (action === "finish") {
    const { fingerprints, parents } = input;
    return intent !== "resume" && Array.isArray(parents) && parents.length <= 12 && parents.every(cacheRef) &&
      new Set(parents).size === parents.length && Array.isArray(fingerprints) && fingerprints.length <= (positionless ? 0 : 4) &&
      fingerprints.every(cacheHash) && new Set(fingerprints).size === fingerprints.length;
  }
  if (action !== "publish") return true;
  const { result, titles, fingerprints, parents } = input;
  if (!validCacheResult(operation, result) || ![titles, fingerprints, parents].every(Array.isArray) ||
      parents.length > 32 || !parents.every(cacheRef) || new Set(parents).size !== parents.length ||
      titles.length > 12 || titles.some(t => typeof t !== "string" || !t || t.length > 4096) ||
      !fingerprints.every(cacheHash) || new Set(fingerprints).size !== fingerprints.length) return false;
  const count = positionless ? 0 : (result.wishes || result.cards || result.ideas).length;
  return fingerprints.length === count && titles.length === count;
}

function serviceAllowed(headers, env) {
  const key = env.FF_AI_CACHE_SECRET;
  if (!key?.trim() || [env.FF_API_SECRET, env.CLERK_SECRET_KEY, env.FF_CLERK_SECRET_KEY, env.FF_PORTAL_SESSION_SECRET].includes(key)) return false;
  const expected = Buffer.from(key);
  const supplied = Buffer.from(headers.get("x-ff-ai-cache-secret") || "");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function payer(headers, env, db, verifyClerk) {
  const auth = headers.get("authorization");
  const expected = headers.get("x-ff-user-id");
  const grant = headers.get("x-ff-quota-grant");
  let userId;
  if (auth) {
    if (grant) throw forbidden();
    const token = auth.match(/^Bearer (\S+)$/i)?.[1];
    const key = env.CLERK_SECRET_KEY || env.FF_CLERK_SECRET_KEY;
    try {
      if (!isJwtShaped(token)) throw invalid();
      const claims = isGameSessionToken(token) ? verifyGameSessionToken(token, env) : key &&
        await verifyClerk(token, { secretKey: key, authorizedParties: authorizedPartiesFromEnv(env) });
      userId = claims?.sub;
    } catch { throw cacheError("sign_in_required", 401); }
  } else if (grant && expected) {
    const { rows } = await db.query("SELECT secret FROM quota_grant_key WHERE id = 1");
    userId = verifyQuotaGrant(grant, rows[0]?.secret);
    if (!userId) throw cacheError("quota_forbidden", 403);
  }
  if (!userId || normalizeClerkUserId(userId) !== userId) throw cacheError("sign_in_required", 401);
  if (expected !== null && expected !== userId) throw forbidden();
  // Check eligibility even on polls and paid replays. Balance is checked only
  // inside the store's acquisition transaction, after looking up the receipt.
  const { rows } = await db.query(`SELECT 1 FROM ai_usage_period WHERE clerk_user_id=$1 AND period_start=$2`,
    [userId, TOPUP_PERIOD_START]);
  if (!rows.length) throw cacheError("subscription_required", 402);
  return userId;
}

export function createAiCacheRoutes({ env = process.env, db, verifyClerk = verifyToken, store, assets } = {}) {
  async function execute(action, input) {
    store ??= (await import("../../js/server/ai-cache-store.mjs")).createAiCacheStore(db);
    if (action === "resolve") {
      const { operation, page, setRef, result, receiptDay } = await store.resolve(input);
      if (!cacheOperations(env).includes(operation)) throw forbidden();
      return { operation, page, setRef, result, ...(input.operation === "assess-feasibility" ? { receiptDay } : {}) };
    }
    if (input.kind === "image" && (action === "publish" || action === "acquire")) {
      assets ??= (await import("../../js/server/ai-cache-assets.mjs")).createAiCacheAssets({ env });
      // Never hold a transaction during storage I/O. Authorize and verify the
      // exact immutable object before charging; acquire rechecks the version.
      const { slot, attemptId } = input;
      let imageUrl, deal;
      if (action === "publish") {
        imageUrl = input.result.imageUrl;
        const result = await assets.write({ slot, attemptId, imageUrl });
        deal = await store.publish({ ...input, result });
      } else {
        const { result } = await store.peek(input);
        imageUrl = await assets.read({ ...result, slot });
        deal = await store.acquire(input);
      }
      return { ...deal, result: { imageUrl } };
    }
    const out = await store[action](input);
    return ["dispatch", "renew", "fail"].includes(action) ? {} : out;
  }

  async function fetch(request) {
    const url = new URL(request.url);
    const action = CACHE_ACTIONS.find(name => url.pathname === CACHE_PATH + name);
    if (!action || url.search) return deny("not_found", 404);
    if (request.method !== "POST") return deny("method_not_allowed", 405);
    if (request.headers.has("origin")) return deny("origin_forbidden", 403);
    if (!serviceAllowed(request.headers, env)) return deny("unauthorized", 401);
    const method = action === "claim" && env.FF_AI_CACHE_MODE === "read" ? "status" : action;
    if (env.FF_AI_CACHE_MODE !== "fill" && !(env.FF_AI_CACHE_MODE === "read" && read(method))) return deny("cache_forbidden", 403);
    try {
      const userId = await payer(request.headers, env, db, verifyClerk);
      const limit = method === "publish" ? CONTROL_BYTES + IMAGE_BYTES : CONTROL_BYTES;
      const data = await readCacheJson(request, limit, AbortSignal.timeout(15000));
      if (typeof data.operation !== "string") throw invalid();
      if (!cacheOperations(env).includes(data.operation)) throw forbidden();
      if (method === "publish" && data.kind !== "image" && Buffer.byteLength(JSON.stringify(data)) > CONTROL_BYTES + TEXT_BYTES) {
        throw cacheError("payload_too_large", 413);
      }
      if (!validInput(action, data)) throw invalid();
      const out = await execute(method, { ...data, userId, readOnly: method === "status" });
      if (!validCacheReply(method, data, out)) throw cacheError();
      return response({ ok: true, ...out });
    } catch (e) {
      const { status, code } = safeCacheError(e?.status, e?.code);
      return deny(code, status);
    }
  }
  // Do not use the generic legacy adapter: it buffers before authenticating
  // and truncates bodies. Readable.toWeb starts pulling immediately, so defer
  // even constructing the stream until fetch has checked both identities.
  async function fetchNode(req) {
    if (!CACHE_ACTIONS.some(name => req.url === CACHE_PATH + name)) return deny("not_found", 404);
    return fetch({ method: req.method, url: `https://portal.invalid${req.url}`,
      headers: new Headers(req.headers), get body() { return Readable.toWeb(req); } });
  }
  return { fetch, fetchNode };
}