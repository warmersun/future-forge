// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAiCacheClient } from "./ai-cache-client.mjs";

const env = { FF_PORTAL_URL: "https://portal.test/", FF_AI_CACHE_SECRET: "fixture-cache-only" };
const authorization = "Bearer eyJabc.def.ghi";
const slot = "e".repeat(64), setRef = randomUUID();
const input = { actor: "a".repeat(64), runKey: "b".repeat(64), scope: "c".repeat(64), family: "d".repeat(64),
  operation: "wish-sparks", kind: "text", intent: "open", position: 1 };
const pending = { state: "pending", slot, page: 1 };
const build = (fetchImpl, extra = {}) => createAiCacheClient({ env, authorization, fetchImpl, ...extra });

test("pins server origin, never follows a redirect, never changes status into claim", async () => {
  const calls = [];
  const client = build(async (url, opts) => { calls.push([url, opts]); return Response.json({ ok: true, ...pending }); });
  assert.deepEqual(await client("status", { ...input, slot }), pending);
  assert.equal(calls.length, 1);
  const [[url, opts]] = calls;
  assert.equal(url, "https://portal.test/api/internal/ai-cache/v1/status");
  assert.equal(opts.redirect, "error");
  assert.equal(new Headers(opts.headers).get("x-ff-ai-cache-secret"), env.FF_AI_CACHE_SECRET);
  assert.equal(new Headers(opts.headers).get("authorization"), authorization);
  assert.deepEqual(JSON.parse(opts.body), { ...input, slot });
  await assert.rejects(client("../status", input));
  for (const FF_PORTAL_URL of ["http://remote.test", "https://other@portal.test", "https://portal.test/path", "https://portal.test?other", ""]) {
    await assert.rejects(build(() => calls.push("bad"), { env: { ...env, FF_PORTAL_URL } })("claim", input));
  }
  await assert.rejects(build(() => calls.push("bad"), { authorization: "" })("claim", input));
  assert.equal(calls.length, 1);
});

test("reject malformed, wrong-slot, unpriced or oversized success and sanitize unknown remote errors", async () => {
  for (const res of [Response.json({}), Response.json({ ok: true, state: "miss" }),
    Response.json({ ok: true, ...pending, slot: "a".repeat(64) }), Response.json({ ok: true, ...pending, page: 0 }),
    Response.json({ ok: true, ...pending, state: "owner", attemptId: randomUUID(), avoidTitles: [] }),
    Response.json({ ok: true, ...pending, state: "ready", setRef }), Response.json({ ok: true, ...pending, result: {} }),
    Response.json({ ok: true, ...pending, payload: "💰".repeat(9000) }), Response.json({ ok: true, ...pending }, { status: 206 }),
    Response.json({ ok: false, error: "sensitive details" }, { status: 500 }), Response.redirect("https://other.test")]) {
    await assert.rejects(build(async () => res)("status", { ...input, slot }), { status: 503, message: "cache_unavailable" });
  }
  await assert.rejects(build(async () => Response.json({ ok: false, error: "quota_spent", message: "remote private message" },
    { status: 429 }))("claim", input), { code: "quota_spent", status: 429, message: "quota_spent" });
});

test("private completion is metadata only and proxy denials are not write outages", async () => {
  const client = build(() => new Response("Forbidden", { status: 403 }));
  for (const action of ["publish", "finish"]) await assert.rejects(client(action, input), { status: 403 });
  const answer = state => build(() => Response.json({ ok: true, ...state }));
  assert.deepEqual(await answer({ state: "private" })("finish", input), { state: "private" });
  await assert.rejects(answer({ state: "private", result: {} })("finish", input));
  const vacant = { ...pending, state: "vacant" };
  assert.deepEqual(await answer(vacant)("status", { ...input, slot }), vacant);
  await assert.rejects(answer(vacant)("claim", input));
});

test("one deadline includes a stalled response body; lost publish can be retried explicitly with the same attempt", async () => {
  const stalled = new ReadableStream({ start(controller) { controller.enqueue(Buffer.from("{")); } });
  await assert.rejects(build(async () => new Response(stalled, { headers: { "content-type": "application/json" } }),
    { timeoutMs: 25 })("claim", input), { status: 503 });
  const result = { wishes: ["A safe home", "A clean park", "A warm school"] };
  const publish = { ...input, result, slot, attemptId: randomUUID(), reservationId: randomUUID(),
    fingerprints: [input.actor, input.scope, input.family], titles: result.wishes, parents: [] };
  const sent = [];
  const client = build(async (_, options) => {
    sent.push(options.body);
    if (sent.length === 1) throw new Error("private network error");
    return Response.json({ ok: true, state: "ready", setRef, slot, page: 1, result, chargedHalfPoints: 14, replay: true });
  });
  await assert.rejects(client("publish", publish), { status: 503, message: "cache_unavailable" });
  assert.equal(sent.length, 1);
  assert.equal((await client("publish", publish)).setRef, setRef);
  assert.equal(sent[0], sent[1]);
});

test("rejects wrong delivery identities, nested private fields and duplicate keys, including escaped duplicates", async () => {
  const claim = { ...input, operation: "idea-sparks", slot, setRef };
  const ideas = ["A", "B", "C"].map(title => ({ title, insertText: `Use ${title}` }));
  const delivery = { ok: true, state: "ready", slot, page: 1, result: { ideas }, setRef, chargedHalfPoints: 7, replay: false };
  for (const data of [{ setRef: randomUUID() }, { chargedHalfPoints: "0" }, { result: { ideas: [...ideas, {}] } },
    { result: { ideas: ideas.map(x => ({ ...x, privateContext: "secret" })) } }]) {
    await assert.rejects(build(async () => Response.json({ ...delivery, ...data }))("acquire", claim), { code: "cache_unavailable" });
  }
  assert.deepEqual((await build(async () => Response.json(delivery))("acquire", claim)).result, { ideas });
  const nested = JSON.stringify(delivery).replace('"title":', '"t\\u0069tle":"first","title":');
  await assert.rejects(build(async () => new Response(nested, { headers: { "content-type": "application/json" } }))("acquire", claim));
  const raw = JSON.stringify(delivery).replace('"ok":', '"\\u006fk":false,"ok":');
  await assert.rejects(build(async () => new Response(raw, { headers: { "content-type": "application/json" } }))("acquire", claim));
});