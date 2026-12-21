// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
// FF_TEST_POSTGRES_URL must point to disposable loopback Postgres. Never use DATABASE_URL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { Readable } from "node:stream";
import sharp from "sharp";
import { createAiCacheAssets } from "../../js/server/ai-cache-assets.mjs";
import { createCloudApi } from "./cloud-api.mjs";
import { createAiCacheRoutes } from "./ai-cache-routes.mjs";
import { createAiCacheClient } from "../../js/server/ai-cache-client.mjs";
import { coordinateDeal } from "../../js/server/ai-cache-coordinator.mjs";
import { mintGameSessionToken } from "../../js/server/game-session.mjs";
import { usageForAccount } from "../../js/server/ai-quota.mjs";
import { reserveCloudQuotaForUser, settleCloudQuotaReliable, verifyPortalUser, withCloudQuota } from "../../js/server/cloud-quota-client.mjs";
import { createAiCacheStore } from "../../js/server/ai-cache-store.mjs";
import { createBillingRoutes } from "./billing-routes.mjs";

const url = process.env.FF_TEST_POSTGRES_URL;
const options = { skip: !url, timeout: 20000 };
const hex = value => createHash("sha256").update(value).digest("hex");
const input = { userId: "user_alice", runKey: hex("run"), actor: hex("actor"), scope: hex("quest"),
  family: hex("family"), operation: "idea-sparks", position: 1, kind: "text", intent: "open" };
const sparks = names => ({ ideas: names.map(title => ({ title, insertText: `Use ${title}` })) });
const bob = { ...input, userId: "user_bob" };
const carol = { ...input, userId: "user_carol" };
const env = { CLERK_SECRET_KEY: "fixture", FF_API_SECRET: "fixture-api-secret", FF_QUOTA_TEXT_IN_PER_KTOK: "1",
  FF_QUOTA_TEXT_OUT_PER_KTOK: "6", FF_QUOTA_IMAGE: "20" };

async function fixture(t) {
  const u = new URL(url);
  assert.ok(["postgresql:", "postgres:"].includes(u.protocol) && !u.hash && !u.search);
  assert.ok(["localhost", "127.0.0.1"].includes(u.hostname));
  assert.ok(u.pathname === "/portal_review_test" || (u.username === "ff_test" && u.pathname === "/postgres" && u.port));
  const config = { host: "127.0.0.1", database: u.pathname.slice(1), port: Number(u.port || 5432),
    user: decodeURIComponent(u.username || "postgres"), password: decodeURIComponent(u.password), ssl: false };
  const schema = `cache_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ ...config, max: 1 });
  const pool = new pg.Pool({ ...config, max: 8, options: `-c search_path=${schema} -c statement_timeout=5000` });
  t.after(async () => {
    await pool.end();
    try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } finally { await admin.end(); }
  });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const directory = new URL("../../js/server/db/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => /^(001|015|016_quota_settle|022|024|025|026).*\.sql$/.test(n)).sort()) {
    await pool.query(await readFile(new URL(name, directory), "utf8"));
  }
  await pool.query(`INSERT INTO users (clerk_user_id) VALUES ('user_alice'), ('user_bob'), ('user_carol');
    INSERT INTO ai_usage_period (clerk_user_id, period_start, budget_points) SELECT clerk_user_id, 'epoch', 1000 FROM users`);
  const store = createAiCacheStore(pool);
  async function bill({ userId }, path, body) {
    const routes = createBillingRoutes({ env, db: pool, verifyClerk: async () => ({ sub: userId }) });
    const response = await routes.fetch(new Request(`https://example.test/api/me/ai/${path}`, { method: "POST",
      headers: { Authorization: "Bearer eyJfixture.payload.signature", "Content-Type": "application/json", "x-ff-secret": env.FF_API_SECRET },
      body: JSON.stringify(body) }));
    const reply = await response.json();
    assert.equal(response.status, 200, JSON.stringify(reply));
    return reply;
  }
  async function reserve(i) { return bill(i, "reserve", { kind: i.kind, inputTokens: 100 }); }
  async function settle(i, reservation, measured = { inputTokens: 100, outputTokens: 200, bill: true }) {
    const { reservationId, settleToken, userId } = reservation;
    return bill(i, "settle", { reservationId, settleToken, userId, ...measured });
  }
  async function prepared(i, names = ["one", "two", "three"], parents = [], measured) {
    const claim = await store.claim(i);
    assert.equal(claim.state, "owner");
    const hold = await reserve(i);
    const attempt = { ...i, ...claim, reservationId: hold.reservationId };
    await store.dispatch(attempt);
    await settle(i, hold, measured);
    return { ...attempt, result: i.operation === "wish-sparks" ? { wishes: names } : sparks(names),
      fingerprints: names.map(hex), titles: names, parents };
  }
  async function spent(i) {
    return (await pool.query(`SELECT (spent_points * 2 + spent_half)::int AS half FROM ai_usage_period WHERE clerk_user_id=$1`, [i.userId])).rows[0].half;
  }
  return { pool, store, reserve, settle, prepared, spent };
}

test("Postgres: independent cold claims, confirmed debit, replay after hold cleanup and exact half-price reuse", options, async t => {
  const { pool, store, reserve, settle, spent } = await fixture(t);
  assert.deepEqual(await store.status(input), { state: "unavailable" });
  assert.deepEqual(await store.claim({ ...input, readOnly: true }), { state: "unavailable" });
  assert.equal((await pool.query("SELECT * FROM ai_cache_slots")).rowCount, 0);
  const claims = await Promise.all([store.claim(input), createAiCacheStore(pool).claim(input)]);
  assert.deepEqual(claims.map(x => x.state).sort(), ["owner", "pending"]);
  const owner = claims.find(x => x.state === "owner");
  assert.equal(owner.slot, hex(JSON.stringify([1, input.family, 1, 1])));
  assert.equal((await store.status(bob)).state, "pending");
  const hold = await reserve(input);
  const candidate = { ...input, ...owner, reservationId: hold.reservationId, result: sparks(["a", "b", "c"]),
    fingerprints: ["a", "b", "c"].map(hex), titles: ["a", "b", "c"], parents: [] };
  await assert.rejects(store.dispatch({ ...candidate, userId: bob.userId }), { status: 409 });
  await assert.rejects(store.dispatch({ ...candidate, actor: bob.family }), { status: 409 });
  await store.dispatch(candidate);
  await assert.rejects(store.dispatch(candidate), { status: 409 });
  await assert.rejects(store.publish(candidate), { status: 409 });
  assert.equal((await settle(input, hold)).actualMicro, 7);
  await assert.rejects(store.publish({ ...candidate, reservationId: randomUUID() }), { status: 409 });
  const generated = await store.publish({ ...candidate, actualMicro: 999 });
  assert.equal(generated.chargedHalfPoints, 14);
  assert.equal(await spent(input), 14);
  await pool.query("DELETE FROM ai_quota_reservations");
  assert.equal((await store.publish(candidate)).replay, true);
  await assert.rejects(store.publish({ ...candidate, result: sparks(["x", "b", "c"]) }), { status: 409 });
  const ready = await store.status(bob);
  assert.deepEqual(ready, { state: "ready", slot: owner.slot, setRef: generated.setRef, page: 1, originalChargePoints: 7 });
  await assert.rejects(store.resolve({ ...bob, ...ready }), { status: 409 });
  await assert.rejects(store.peek({ ...bob, ...ready }), { status: 400 });
  await pool.query("UPDATE ai_usage_period SET budget_points=5, held_points=1, spent_half=1 WHERE clerk_user_id='user_bob'");
  const copies = await Promise.all([store.acquire({ ...bob, ...ready, originalChargePoints: 0 }), store.acquire({ ...bob, ...ready })]);
  assert.deepEqual(copies.map(x => x.replay).sort(), [false, true]);
  assert.equal(copies.find(x => !x.replay).chargedHalfPoints, 7);
  assert.equal(await spent(bob), 8);
  assert.equal((await store.acquire({ ...bob, ...ready })).replay, true);
  await assert.rejects(store.acquire({ ...bob, ...ready, runKey: hex("another") }), { status: 429, code: "quota_spent" });
  assert.equal((await store.acquire({ ...carol, ...ready })).chargedHalfPoints, 7);
  assert.equal(await spent(carol), 7);
  assert.deepEqual((await store.resolve({ ...bob, ...ready })).result, candidate.result);
  const { actor, scope, runKey, userId } = bob;
  const lookup = { actor, scope, runKey, userId, setRef: ready.setRef };
  const parent = await store.resolve({ ...lookup, operation: "card-art" });
  assert.equal(parent.operation, "idea-sparks");
  assert.deepEqual((await store.resolve(lookup)).result, candidate.result);
  for (const key of ["actor", "scope", "runKey"]) {
    await assert.rejects(store.resolve({ ...lookup, [key]: hex("different") }), { status: 409 });
  }
  assert.equal((await pool.query("SELECT * FROM ai_cache_receipts")).rowCount, 3);
  await pool.query("DELETE FROM users WHERE clerk_user_id='user_alice'");
  assert.equal((await pool.query("SELECT * FROM ai_cache_receipts")).rowCount, 2);
  assert.equal((await store.status(bob)).originalChargePoints, 7);
});

test("Postgres: receipt rollback and competing runs cannot spend the same half-credit", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const { slot, setRef } = await store.publish(await prepared(input));
  const use = { ...bob, slot, setRef };
  await pool.query(`ALTER TABLE ai_cache_receipts ADD CONSTRAINT simulate_failure CHECK (charge_type <> 'reuse')`);
  await assert.rejects(store.acquire(use), { status: 503 });
  assert.equal(await spent(bob), 0);
  await pool.query(`ALTER TABLE ai_cache_receipts DROP CONSTRAINT simulate_failure;
    UPDATE ai_usage_period SET budget_points=7, spent_half=1 WHERE clerk_user_id='user_bob'`);
  const attempts = await Promise.allSettled([store.acquire(use), store.acquire({ ...use, runKey: hex("next run") })]);
  assert.equal(attempts.filter(x => x.status === "fulfilled").length, 1);
  assert.equal(attempts.find(x => x.status === "rejected").reason.code, "quota_spent");
  assert.equal(await spent(bob), 8);
});

test("Postgres: More is derived from this actor's receipt; concurrent fingerprint conflict rolls back the whole set", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const candidates = await Promise.all([prepared(input), prepared({ ...input, position: 3 }, ["other", "two", "last"])]);
  const fills = await Promise.allSettled(candidates.map(c => store.publish(c)));
  const index = fills.findIndex(x => x.status === "fulfilled");
  assert.equal(fills.filter(x => x.status === "fulfilled").length, 1);
  assert.equal(fills[1 - index].reason.status, 409);
  assert.equal(await spent(input), 14, "only the published candidate is charged");
  for (const [table, count] of [["versions", 1], ["receipts", 1], ["exclusions", 3], ["items", 3]]) {
    assert.equal((await pool.query(`SELECT * FROM ai_cache_${table}`)).rowCount, count);
  }
  const losing = candidates[1 - index];
  assert.equal((await store.claim(losing)).state, "unavailable");
  await pool.query("UPDATE ai_cache_slots SET retry_after=now()-interval '1 second' WHERE slot_key=$1", [losing.slot]);
  assert.equal((await store.claim(losing)).state, "owner");
  const { setRef } = fills[index].value;
  const current = { ...input, position: candidates[index].position, previousSetRef: setRef };
  assert.equal((await store.claim({ ...current, intent: "resume" })).setRef, setRef);
  const next = { ...current, intent: "more" };
  for (const bad of [{ actor: hex("seat") }, { runKey: hex("game") }, { family: hex("other") }, { scope: hex("scope") }, { position: 2 }]) {
    await assert.rejects(store.claim({ ...next, ...bad }), { status: 409 });
  }
  const page = await store.claim(next);
  assert.equal(page.page, 2);
  assert.deepEqual(page.avoidTitles, candidates[index].titles);
  assert.equal((await store.claim(next)).slot, page.slot);
});

test("Postgres: expired leases cannot revive or replace dispatched work, even on ambiguous failure", options, async t => {
  const { pool, store, reserve } = await fixture(t);
  const first = { ...input, ...await store.claim(input) };
  await store.renew(first);
  const expire = () => pool.query("UPDATE ai_cache_slots SET lease_until=clock_timestamp()-interval '1 second'");
  await expire();
  await assert.rejects(store.renew(first), { status: 409 });
  assert.equal((await store.status(input)).state, "unavailable");
  const second = { ...input, ...await store.claim(input) };
  assert.notEqual(second.attemptId, first.attemptId);
  await assert.rejects(store.fail(first), { status: 409 });
  const hold = await reserve(input);
  await store.dispatch({ ...second, reservationId: hold.reservationId });
  await expire();
  assert.equal((await store.claim(input)).state, "unavailable");
  const third = { ...input, family: hex("other") };
  await store.fail({ ...third, ...await store.claim(third), uncertain: true });
  await pool.query("UPDATE ai_cache_slots SET retry_after=now()-interval '1 day' WHERE retry_after IS NOT NULL");
  assert.equal((await store.claim(third)).state, "unavailable");
});

test("Postgres: image metadata, private dependencies, and ancestor blocks invalidate even paid descendants", options, async t => {
  const { store, prepared, spent } = await fixture(t);
  const parent = await store.publish(await prepared(input));
  const art = { ...input, family: hex("image"), kind: "image", operation: "card-art", position: 0 };
  const work = await prepared(art, [], [parent.setRef]);
  const digest = hex("image bytes");
  const result = { digest, objectKey: `v1/${work.slot}/${work.attemptId}/${digest}.jpg`, mime: "image/jpeg", bytes: 11 };
  await assert.rejects(store.publish({ ...work, result, parents: [randomUUID()] }), { status: 409 });
  const image = await store.publish({ ...work, result });
  assert.equal(image.chargedHalfPoints, 40);
  const use = { ...art, userId: bob.userId, slot: work.slot, setRef: image.setRef };
  await assert.rejects(store.peek(use), { status: 409 });
  await store.acquire({ ...bob, slot: parent.slot, setRef: parent.setRef });
  assert.deepEqual((await store.peek(use)).result, result);
  assert.equal(await spent(bob), 7);
  assert.equal((await store.acquire(use)).chargedHalfPoints, 20);
  assert.equal(await spent(bob), 27);
  await store.block({ setRef: parent.setRef });
  await store.block({ setRef: parent.setRef });
  for (const fn of ["peek", "acquire", "resolve"]) await assert.rejects(store[fn](use), { status: 409 });
  assert.equal((await store.status(art)).state, "unavailable");
  assert.equal(await spent(bob), 27);
});

test("Postgres: private completion keeps one verified charge, no content, no cooldown and no late refund", options, async t => {
  const { store, pool, prepared, spent } = await fixture(t);
  const paid = await prepared(input);
  const finish = { ...paid, fingerprints: [] };
  await assert.rejects(store.finish({ ...finish, userId: bob.userId }), { status: 409 });
  await assert.rejects(store.finish({ ...finish, reservationId: randomUUID() }), { status: 409 });
  assert.deepEqual(await store.finish(finish), { state: "private" });
  assert.equal((await pool.query("SELECT status FROM ai_cache_attempts")).rows[0].status, "private");
  const usage = await usageForAccount((...args) => pool.query(...args), input.userId, null, { ...env, FF_AI_CACHE_MODE: "fill" });
  assert.deepEqual(usage.cache, { generated: 7, reused: 0 });
  assert.equal((await store.status({ ...input, slot: paid.slot })).state, "unavailable");
  assert.equal((await store.status({ ...bob, slot: paid.slot })).state, "vacant");
  for (const table of ["ai_cache_versions", "ai_cache_receipts", "ai_cache_exclusions"]) {
    assert.equal((await pool.query(`SELECT * FROM ${table}`)).rowCount, 0);
  }
  const replacement = await prepared(bob);
  assert.deepEqual(await store.finish(finish), { state: "private" });
  await assert.rejects(store.fail(paid), { status: 409 });
  await assert.rejects(store.publish(paid), { status: 409 });
  assert.equal((await store.publish(replacement)).state, "ready");
  assert.equal(await spent(input), 14);
  assert.equal(await spent(bob), 14);
});

test("Postgres: private competitive ideas exclude duplicates without exposing a version", options, async t => {
  const { store, pool, prepared, spent } = await fixture(t);
  const paid = await prepared(input);
  await store.finish(paid);
  const other = await prepared({ ...bob, position: 2 }, ["four", "two", "five"]);
  await assert.rejects(store.finish(other), { code: "cache_collision" });
  await store.fail(other);
  assert.equal(await spent(bob), 0);
  const third = await prepared({ ...carol, position: 3 });
  await assert.rejects(store.publish(third), { code: "cache_collision" });
  assert.equal(await spent(carol), 0);
  assert.equal((await pool.query("SELECT * FROM ai_cache_exclusions WHERE private_attempt_id=$1", [paid.attemptId])).rowCount, 3);
  assert.equal((await pool.query("SELECT * FROM ai_cache_versions")).rowCount, 0);
});

test("Postgres: a paid publication outage restores the debit once before another explicit attempt", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const image = { ...input, family: hex("still"), operation: "briefing-still", kind: "image", position: 0 };
  const denied = await prepared(image, [], [], { release: true });
  await store.fail({ ...denied, uncertain: false });
  assert.equal(await spent(image), 0);
  const advance = () => pool.query("UPDATE ai_cache_slots SET retry_after=now()-interval '1 day' WHERE retry_after IS NOT NULL");
  await advance();
  const paid = await prepared(image, [], [], { bill: true });
  assert.equal(await spent(image), 40);
  await store.fail({ ...paid, uncertain: true });
  await assert.rejects(store.fail({ ...paid, uncertain: true }), { status: 409 });
  assert.equal((await store.claim(image)).state, "unavailable");
  assert.equal(await spent(image), 0);
  await advance();
  assert.equal((await store.claim(image)).state, "owner");
});

test("Postgres: recovery credits only the expired producer, never the caller or a published attempt", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const paid = await prepared(input);
  await pool.query("UPDATE ai_usage_period SET spent_half=1, held_points=5 WHERE clerk_user_id=$1", [input.userId]);
  await pool.query("UPDATE ai_cache_slots SET lease_until=now()-interval '1 second'");
  assert.equal((await store.status(input)).state, "unavailable");
  assert.equal(await spent(input), 15);
  await Promise.all([bob, carol, input].map(async who => assert.equal((await store.claim(who)).state, "unavailable")));
  assert.equal(await spent(input), 1);
  assert.equal(await spent(bob), 0);
  assert.equal(await spent(carol), 0);
  assert.equal(Number((await pool.query("SELECT held_points FROM ai_usage_period WHERE clerk_user_id=$1", [input.userId])).rows[0].held_points), 5);
  await assert.rejects(store.publish(paid), { status: 409 });
  await pool.query("UPDATE ai_cache_slots SET retry_after=now()-interval '1 second'");
  const retry = await prepared(input);
  const delivered = await store.publish(retry);
  await assert.rejects(store.fail({ ...retry, uncertain: true }), { status: 409 });
  assert.equal((await store.claim(input)).setRef, delivered.setRef);
  assert.equal(await spent(input), 15);
});

test("Postgres: payer contention leaves recovery intact for a late failure from the original producer", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const paid = await prepared(input);
  await pool.query("UPDATE ai_cache_slots SET lease_until=now()-interval '1 second'");
  const busy = await pool.connect();
  try {
    await busy.query("BEGIN");
    await busy.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [input.userId]);
    await assert.rejects(store.claim(bob), { code: "cache_unavailable" });
    assert.equal(await spent(input), 14);
  } finally {
    await busy.query("ROLLBACK");
    busy.release();
  }
  await assert.rejects(store.fail({ ...paid, userId: bob.userId }), { status: 409 });
  await assert.rejects(store.publish(paid), { status: 409 });
  await store.fail(paid);
  assert.equal(await spent(input), 0);
  assert.equal((await store.claim(input)).state, "unavailable");
});

test("Postgres: late verified settlement unblocks quarantine without undoing a top-up", options, async t => {
  const { pool, store, reserve, settle } = await fixture(t);
  const work = { ...input, ...await store.claim(input) };
  const hold = await reserve(input);
  await store.dispatch({ ...work, reservationId: hold.reservationId });
  await store.fail({ ...work, uncertain: true });
  assert.equal((await store.claim(input)).state, "unavailable");
  await settle(input, hold);
  await pool.query("UPDATE ai_usage_period SET spent_points=0, budget_points=1993, updated_at=clock_timestamp() WHERE clerk_user_id=$1", [input.userId]);
  assert.equal((await store.claim(input)).state, "unavailable");
  const { rows: [row] } = await pool.query("SELECT budget_points, spent_points FROM ai_usage_period WHERE clerk_user_id=$1", [input.userId]);
  assert.equal(Number(row.budget_points), 2000);
  assert.equal(Number(row.spent_points), 0);
  await pool.query("UPDATE ai_cache_slots SET retry_after=now()-interval '1 second'");
  assert.equal((await store.claim(input)).state, "owner");
});

test("Postgres: releases and unverified settlements are not measured zero-price generations", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  for (const measure of [{ release: true }, {}]) {
    const work = await prepared({ ...input, family: hex(JSON.stringify(measure)) }, undefined, [], measure);
    const { rows } = await pool.query("SELECT settled_points FROM ai_cache_attempts WHERE attempt_id=$1", [work.attemptId]);
    assert.equal(rows[0].settled_points, null);
    await assert.rejects(store.publish(work), { status: 409 });
  }
  const zero = await prepared(input, undefined, [], { inputTokens: 0, outputTokens: 0 });
  const generated = await store.publish(zero);
  assert.equal(generated.chargedHalfPoints, 0);
  const reused = await store.acquire({ ...bob, slot: generated.slot, setRef: generated.setRef });
  assert.equal(reused.chargedHalfPoints, 0);
  assert.equal(await spent(bob), 0);
});

test("Postgres: Cloud Function fill and legacy Node replay share one debit even after a lost delivery", options, async t => {
  const { pool, spent } = await fixture(t);
  const config = { ...env, CLERK_PUBLISHABLE_KEY: "fixture", FF_CLOUD_AI: "1",
    FF_PORTAL_URL: "https://portal.test", FF_PORTAL_UI_URL: "https://ui.test",
    FF_AI_CACHE_MODE: "fill", FF_AI_CACHE_OPERATIONS: "wish-sparks", FF_AI_CACHE_SECRET: "fixture-only-cache",
    FF_PORTAL_SESSION_SECRET: "fixture-only-session" };
  const api = createCloudApi({ db: pool, env: config, getUserBillingSubscription: async () => null });
  const legacy = createAiCacheRoutes({ db: pool, env: config });
  const fetchImpl = (url, opts) => api.fetch(new Request(url, opts));
  const auth = ({ userId }) => `Bearer ${mintGameSessionToken({ userId }, config)}`;
  const spec = { operation: "wish-sparks", family: input.family, scope: input.scope };
  const wishes = ["Clean water", "Green gardens", "Warm homes"];
  let generations = 0;
  const run = async (identity, send = fetchImpl) => {
    const account = await verifyPortalUser({ env: config, authorization: auth(identity), fetchImpl });
    assert.equal(account?.userId, identity.userId);
    assert.ok(account.quotaGrant);
    const cloud = createAiCacheClient({ env: config, ...account, fetchImpl: send });
    return coordinateDeal({ identity, spec, request: { intent: "open" }, cloud,
      generate: (_, dispatch) => withCloudQuota({
        reserve: () => reserveCloudQuotaForUser({ env: config, ...account, fetchImpl, kind: "text", inputTokens: 100 }),
        call: async hold => { await dispatch(hold.reservationId); generations++; return { wishes }; },
        measure: () => ({ inputTokens: 100, outputTokens: 200 }),
        settle: (reservationId, measure) => settleCloudQuotaReliable({ env: config, fetchImpl, reservationId, ...measure }),
      }), validate: (_, result) => ({ result, titles: wishes, fingerprints: wishes.map(hex) }),
    });
  };
  let lostReplies = 0;
  const recovered = await run(input, async (url, opts) => {
    const response = await fetchImpl(url, opts);
    if (url.endsWith("/publish") && response.status === 200) {
      lostReplies++;
      throw new Error("lost after publication committed");
    }
    return response;
  });
  assert.equal(lostReplies, 2);
  assert.equal(await spent(input), 14, "a committed publication must not be refunded");
  const produced = await run(input);
  assert.deepEqual(recovered, produced, "finish recovers the exact receipt, not a private substitute");
  assert.deepEqual(produced.wishes, wishes);
  assert.equal(await spent(input), 14);
  config.FF_QUOTA_TEXT_OUT_PER_KTOK = "12";
  await pool.query(`UPDATE ai_usage_period SET budget_points=4, spent_half=1 WHERE clerk_user_id='user_bob'`);
  let drop = true;
  async function nodeAdapter(url, { body, headers, method }) {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { method, headers, url: new URL(url).pathname });
    const response = await legacy.fetchNode(req);
    if (drop && req.url.endsWith("/acquire") && response.status === 200) {
      drop = false;
      throw new Error("lost after commit");
    }
    return response;
  }
  await assert.rejects(run(bob, nodeAdapter), { status: 503 });
  assert.equal(drop, false);
  assert.deepEqual(await run(bob), produced);
  assert.deepEqual(await run(input, nodeAdapter), produced);
  await assert.rejects(run({ ...bob, runKey: hex("new game") }, nodeAdapter),
    { code: "quota_spent", status: 429, subscribeUrl: "https://ui.test/subscribe" });
  assert.equal(await spent(bob), 8);
  assert.equal(await spent(input), 14);
  assert.equal(generations, 1);
  assert.equal((await pool.query("SELECT * FROM ai_cache_receipts")).rowCount, 2);
  const usage = await usageForAccount((...args) => pool.query(...args), bob.userId, null, config);
  assert.deepEqual(usage.cache, { generated: 0, reused: 3.5 });
  assert.equal(usage.remaining, 0);
});

test("Postgres: verify an illustration before charging half, retry missing bytes without buying twice", options, async t => {
  const { pool, spent, reserve, settle } = await fixture(t);
  const config = { ...env, FF_PORTAL_URL: "https://portal.test", FF_AI_CACHE_MODE: "fill",
    FF_AI_CACHE_OPERATIONS: "briefing-still", FF_AI_CACHE_SECRET: "fixture-only-cache",
    FF_PORTAL_SESSION_SECRET: "fixture-only-session" };
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "orange" } }).png().toBuffer();
  const imageUrl = `data:image/png;base64,${png.toString("base64")}`;
  const objects = new Map();
  const assets = createAiCacheAssets({ s3: { async send({ input: object }) {
    assert.equal(object.Bucket, "ai-cache");
    if (object.Body) { objects.set(object.Key, object); return {}; }
    const found = objects.get(object.Key);
    if (!found) throw Object.assign(new Error(), { name: "NoSuchKey" });
    return { ContentType: found.ContentType, Body: Readable.from([found.Body]) };
  } } });
  const api = createAiCacheRoutes({ db: pool, env: config, assets });
  const spec = { operation: "briefing-still", family: hex("first beat"), scope: input.scope, positionless: true, imageBody: {} };
  let generations = 0;
  function run(identity) {
    const authorization = `Bearer ${mintGameSessionToken(identity, config)}`;
    const cloud = createAiCacheClient({ env: config, authorization, fetchImpl: (url, opts) => api.fetch(new Request(url, opts)) });
    return coordinateDeal({ spec, identity, cloud, request: { intent: "open" },
      async generate(_, dispatch) {
        const hold = await reserve({ ...identity, kind: "image" });
        await dispatch(hold.reservationId);
        generations++;
        const settlement = await settle(identity, hold, { bill: true });
        return { ok: true, reservationId: hold.reservationId, settlement, result: { ok: true, imageUrl } };
      },
    });
  }
  assert.equal((await run(input)).imageUrl, imageUrl);
  const [saved] = objects.values();
  objects.clear();
  await assert.rejects(run(bob), { code: "cache_asset_missing" });
  assert.equal(await spent(bob), 0);
  objects.set(saved.Key, { ...saved, Body: Buffer.alloc(png.length) });
  await assert.rejects(run(bob), { code: "cache_asset_corrupt" });
  assert.equal(await spent(bob), 0);
  objects.set(saved.Key, saved);
  const deliveries = await Promise.all([run(bob), run(bob), run(carol), run(input)]);
  assert.ok(deliveries.every(row => row.imageUrl === imageUrl));
  assert.equal(generations, 1);
  assert.deepEqual(await Promise.all([input, bob, carol].map(spent)), [40, 20, 20]);
  assert.equal((await pool.query("SELECT * FROM ai_cache_receipts")).rowCount, 3);
});

test("Postgres: first feasibility follows the actor's dated parent receipt and charges half once", options, async t => {
  const { pool, store, prepared, spent } = await fixture(t);
  const parent = { ...input, operation: "workbench-lens/seed" };
  const seed = await prepared(parent);
  const ideas = seed.titles.map(title => ({ title, method: "seed", lens: "seed", author: "ai", techId: "drones",
    techStatus: "committed", howText: `Fly ${title} over the bay.`, useCaseIds: [] }));
  const set = await store.publish({ ...seed, result: { source: "ai", ideas } });
  const check = { ...input, operation: "assess-feasibility", family: hex("check"), position: 0 };
  const result = { source: "ai", timing: { level: "green", reason: "Ready.", basis: "ordinary", assumedPredictionIds: [] } };
  const candidate = { ...await prepared(check, [], [set.setRef]), result };
  await assert.rejects(store.publish({ ...candidate, parents: [] }), { status: 409 });
  await assert.rejects(store.publish({ ...candidate, result: { ...result, timing: { ...result.timing, prompt: "private" } } }), { status: 400 });
  const { slot, setRef } = await store.publish(candidate);
  const buyer = { ...check, userId: bob.userId, slot, setRef };
  await assert.rejects(store.acquire(buyer), { status: 409 });
  assert.equal(await spent(bob), 0);
  await store.acquire({ ...parent, userId: bob.userId, slot: set.slot, setRef: set.setRef });
  await pool.query(`UPDATE ai_cache_receipts SET created_at='2026-12-20T23:59:59Z' WHERE clerk_user_id=$1`, [bob.userId]);
  assert.equal((await store.resolve({ ...buyer, setRef: set.setRef })).receiptDay, "2026-12-20");
  const before = await spent(bob);
  assert.deepEqual((await store.acquire(buyer)).result, result);
  assert.equal((await store.acquire(buyer)).replay, true);
  assert.equal(await spent(bob) - before, 7);
  await store.block({ setRef: set.setRef });
  await assert.rejects(store.acquire(buyer), { status: 409 });
});

test("Postgres: an authored brief may use purchased Discover clues; a remix still requires a seed", options, async t => {
  const { store, prepared } = await fixture(t);
  async function candidate(method, parents) {
    const work = await prepared({ ...input, family: hex(method), operation: `workbench-lens/${method}` }, undefined, parents);
    const ideas = work.titles.map(title => ({ method, title, lens: method, author: "ai", howText: `Use ${title} on a ferry`, useCaseIds: [] }));
    return { ...work, result: { ideas } };
  }
  const clue = await store.publish(await candidate("discover", []));
  const seed = await store.publish(await candidate("seed", [clue.setRef]));
  const remix = await candidate("sit", [clue.setRef, seed.setRef]);
  await assert.rejects(store.publish({ ...remix, parents: [] }), { status: 409 });
  await assert.rejects(store.publish({ ...remix, parents: [clue.setRef] }), { status: 409 });
  assert.equal((await store.publish(remix)).state, "ready");
  await store.block(clue);
  assert.equal((await store.status(remix)).state, "unavailable");
});
