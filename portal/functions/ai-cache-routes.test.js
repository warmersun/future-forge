// SPDX-License-Identifier: GPL-3.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { coordinateDeal } from "../../js/server/ai-cache-coordinator.mjs";
import { createAiCacheRoutes } from "./ai-cache-routes.mjs";
import { createCloudApi } from "./cloud-api.mjs";
import { signQuotaGrant, QUOTA_GRANT_TTL_MS } from "../../js/server/ai-quota.mjs";
import { mintGameSessionToken } from "../../js/server/game-session.mjs";
import { createAiCacheClient } from "../../js/server/ai-cache-client.mjs";

const env = { FF_AI_CACHE_MODE: "fill", FF_AI_CACHE_OPERATIONS: "wish-sparks, card-art",
  FF_AI_CACHE_SECRET: "fixture-only-cache-secret", FF_API_SECRET: "different-secret",
  FF_PORTAL_URL: "https://portal.test", CLERK_SECRET_KEY: "fixture-clerk", CLERK_PUBLISHABLE_KEY: "fixture" };
const userId = "user_fixture";
const authorization = `Bearer ${mintGameSessionToken({ userId }, env)}`;
const headers = { authorization, "x-ff-ai-cache-secret": env.FF_AI_CACHE_SECRET, "content-type": "application/json" };
const request = (action, input, extra = {}) => new Request(`${env.FF_PORTAL_URL}/api/internal/ai-cache/v1/${action}`,
  { method: "POST", headers: { ...headers, ...extra }, body: typeof input === "string" ? input : JSON.stringify(input) });
const input = { runKey: "1".repeat(64), scope: "2".repeat(64), family: "3".repeat(64), actor: "4".repeat(64),
  intent: "open", position: 1, kind: "text", operation: "wish-sparks" };
const slot = "5".repeat(64), setRef = randomUUID(), attemptId = randomUUID(), reservationId = randomUUID();
const pending = { state: "pending", slot, page: 1 };
const database = { async query(sql, args) {
  if (sql.includes("quota_grant_key")) return { rows: [{ secret: "grant-key" }] };
  assert.match(sql, /FROM ai_usage_period/);
  assert.equal(args[0], userId);
  return { rows: [{ budget_points: 100, spent_points: 100 }] }; // paid receipts must survive balance exhaustion
} };
const routes = (store, opts = {}) => createAiCacheRoutes({ env, db: database, store, ...opts });

test("Cloud API intercepts only internal cache actions without CORS, inference or body access before service auth", async () => {
  let reads = 0;
  const api = createCloudApi({ env, db: { async query() { reads++; return { rows: [] }; } } });
  for (const [req, status] of [
    [request("claim", "bad", { "x-ff-ai-cache-secret": env.FF_API_SECRET }), 401],
    [request("claim", input, { authorization: "" }), 401],
    [request("status", input, { origin: "https://ff.warmersun.com" }), 403],
    [request("peek", input), 404], [request("claim/nested", input), 404],
    [new Request(request("claim", input).url, { method: "OPTIONS", headers: { origin: "https://ff.warmersun.com" } }), 405],
    [new Request(request("claim", input).url), 405],
  ]) {
    const res = await api.fetch(req);
    assert.equal(res.status, status);
    assert.equal(res.headers.has("access-control-allow-origin"), false);
    assert.equal(req.bodyUsed, false);
  }
  assert.equal(reads, 0);
  const denied = await api.fetch(request("claim", input));
  assert.equal(denied.status, 402);
  assert.equal((await denied.json()).error, "subscription_required");
});

test("bearer, resolved Clerk identity and room grant must match payer; expire, revoke and recheck even on status", async () => {
  const seen = [];
  const endpoint = routes({ async status(data) { seen.push(data); return pending; } }, { verifyClerk: async () => ({ sub: userId }) });
  const grant = signQuotaGrant(userId, "grant-key");
  const room = { authorization: "", "x-ff-quota-grant": grant, "x-ff-user-id": userId };
  for (const [extra, status] of [[{}, 200], [{ authorization: "Bearer eyJabc.abc.def" }, 200], [room, 200],
    [{ ...room, "x-ff-user-id": "user_other" }, 403], [{ ...room, "x-ff-quota-grant": signQuotaGrant(userId, "grant-key", Date.now() - QUOTA_GRANT_TTL_MS) }, 403],
    [{ "x-ff-user-id": "user_other" }, 403], [{ authorization: "Bearer wrong" }, 401]]) {
    assert.equal((await endpoint.fetch(request("status", input, extra))).status, status);
  }
  assert.equal(seen.length, 3);
  for (const row of seen) {
    assert.equal(row.userId, userId);
    assert.equal(row.readOnly, true);
    assert.equal(row.quotaGrant, undefined);
  }
});

test("rejects oversized, duplicate or forged controls and invalid predecessor before touching cache", async () => {
  let calls = 0;
  const endpoint = routes({ async claim() { calls++; return pending; } });
  for (const invalid of [{ userId }, { page: 2 }, { originalChargePoints: 2 }, { scope: [input.scope] },
    { position: 0.5 }, { actor: "seat-2" }, { intent: "more" }, { intent: "resume" }, { previousSetRef: setRef },
    { intent: "more", previousSetRef: "bad" }, { kind: "image" }, { readOnly: false }]) {
    assert.equal((await endpoint.fetch(request("claim", { ...input, ...invalid }))).status, 400);
  }
  const duplicate = JSON.stringify(input).replace("{", '{"position":2,');
  assert.equal((await endpoint.fetch(request("claim", duplicate))).status, 400);
  assert.equal((await endpoint.fetch(request("claim", "🔥".repeat(9000)))).status, 413);
  assert.equal((await endpoint.fetch(request("claim", input, { "content-length": "90000" }))).status, 413);
  assert.equal((await endpoint.fetch(request("claim", input, { "content-type": "text/plain" }))).status, 400);
  assert.equal(calls, 0);
});

test("portal allowlist gates every operation and read mode maps claim to status, not to a lease", async () => {
  let polls = 0;
  const store = { async status(data) { polls++; assert.equal(data.readOnly, true); return pending; } };
  for (const mode of ["off", "observe", "", "unknown"]) {
    const endpoint = routes(store, { env: { ...env, FF_AI_CACHE_MODE: mode } });
    assert.equal((await endpoint.fetch(request("status", input))).status, 403);
  }
  const endpoint = routes(store, { env: { ...env, FF_AI_CACHE_MODE: "read" } });
  assert.equal((await endpoint.fetch(request("claim", input))).status, 200);
  assert.equal((await endpoint.fetch(request("publish", {}))).status, 403);
  assert.equal((await endpoint.fetch(request("status", { ...input, operation: "wish-match" }))).status, 403);
  assert.equal(polls, 1);
});

test("resolve is receipt and Quest scoped; requester operation is not substituted for the returned parent operation", async () => {
  const result = { source: "ai", wishes: ["A safe home", "A clean park", "A warm school"] };
  const endpoint = routes({ async resolve(data) {
    if (data.scope !== input.scope) throw Object.assign(new Error("sensitive SQL"), { status: 409, code: "cache_stale" });
    assert.equal(data.userId, userId);
    return { setRef, result, page: 1, operation: "wish-sparks" };
  } });
  const client = createAiCacheClient({ env, userId, quotaGrant: signQuotaGrant(userId, "grant-key"),
    fetchImpl: (url, opts) => endpoint.fetch(new Request(url, opts)) });
  const ref = { runKey: input.runKey, actor: input.actor, scope: input.scope, setRef, operation: "card-art" };
  assert.deepEqual((await client("resolve", ref)).result, result);
  await assert.rejects(client("resolve", { ...ref, scope: "a".repeat(64) }), { status: 409 });
});

test("image publication and reuse verify private objects before store; missing or expired objects cannot debit", async () => {
  const image = { ...input, operation: "card-art", kind: "image", position: 0, slot };
  const result = { imageUrl: "data:image/jpeg;base64,YWJj" };
  const metadata = { objectKey: "private", digest: "b".repeat(64), bytes: 3, mime: "image/jpeg" };
  const delivered = { state: "ready", slot, page: 1, setRef, chargedHalfPoints: 7, replay: false, result: metadata };
  const order = [];
  let unavailable = false;
  const endpoint = routes({
    async publish(data) { order.push("publish"); assert.deepEqual(data.result, metadata); return delivered; },
    async peek(data) { order.push("peek"); assert.equal(data.setRef, setRef); return { result: metadata }; },
    async acquire() { order.push("acquire"); return delivered; },
  }, { assets: {
    async write(data) { order.push("write"); assert.equal(data.imageUrl, result.imageUrl); return metadata; },
    async read(data) { order.push("read"); assert.equal(data.objectKey, metadata.objectKey);
      if (unavailable) throw new Error("ExpiredToken: secret"); return result.imageUrl; },
  } });
  const client = createAiCacheClient({ env, authorization, fetchImpl: (url, opts) => endpoint.fetch(new Request(url, opts)) });
  const published = await client("publish", { ...image, result, attemptId, reservationId, fingerprints: [], titles: [], parents: [] });
  assert.deepEqual(published.result, result);
  assert.equal(JSON.stringify(published).includes("objectKey"), false);
  assert.deepEqual((await client("acquire", { ...image, setRef })).result, result);
  unavailable = true;
  await assert.rejects(client("acquire", { ...image, setRef }), { status: 503, code: "cache_unavailable" });
  assert.deepEqual(order, ["write", "publish", "peek", "read", "acquire", "peek", "read"]);
});

test("legacy Node adapter authenticates before reading or buffering and shares the status contract", async () => {
  let reads = 0;
  const endpoint = routes({ async status() { return pending; } });
  function nodeRequest(extra = {}) {
    const stream = Readable.from((async function* () { reads++; yield Buffer.from(JSON.stringify(input)); })());
    return Object.assign(stream, { method: "POST", url: "/api/internal/ai-cache/v1/status", headers: { ...headers, ...extra } });
  }
  assert.equal((await endpoint.fetchNode(nodeRequest({ "x-ff-ai-cache-secret": "" }))).status, 401);
  assert.equal(reads, 0);
  assert.deepEqual(await (await endpoint.fetchNode(nodeRequest())).json(), { ok: true, ...pending });
  assert.equal(reads, 1);
});

test("real coordinator, client and route: owner dispatch, paid publication, waiter status and acquisition", async () => {
  const calls = [];
  const result = { source: "ai", wishes: ["Clean drinking water", "Healthy food", "Warm homes"] };
  const ready = { ...pending, state: "ready", setRef };
  const endpoint = routes({
    async claim() {
      calls.push("claim");
      if (calls.length > 1) return pending;
      return { ...pending, state: "owner", attemptId, avoidTitles: [] };
    },
    async dispatch(data) { calls.push("dispatch"); assert.equal(data.reservationId, reservationId); },
    async publish(data) {
      calls.push("publish");
      assert.equal(data.attemptId, attemptId);
      assert.deepEqual(data.result, result);
      return { ...ready, result, chargedHalfPoints: 14, replay: false };
    },
    async status() { calls.push("status"); return { ...ready, originalChargePoints: 7 }; },
    async acquire() { calls.push("acquire"); return { ...ready, result, chargedHalfPoints: 7, replay: false }; },
  });
  const cloud = createAiCacheClient({ env, authorization, fetchImpl: (url, opts) => endpoint.fetch(new Request(url, opts)) });
  const run = runKey => coordinateDeal({ cloud, identity: { ...input, runKey }, spec: input, request: input,
    wait: async () => {}, validate: () => ({ result, titles: result.wishes, fingerprints: [input.actor, input.scope, input.family] }),
    generate: async (_, dispatch) => {
      await dispatch(reservationId);
      calls.push("generate");
      return { ok: true, reservationId, result, settlement: { ok: true, verified: true, actualMicro: 7 } };
    } });
  const first = await run(input.runKey);
  assert.deepEqual(await run("a".repeat(64)), first);
  assert.deepEqual(first.wishes, result.wishes);
  assert.deepEqual(calls, ["claim", "dispatch", "generate", "publish", "claim", "status", "acquire"]);
});