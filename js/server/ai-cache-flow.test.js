// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import sharp from "sharp";
import { createDealClient } from "../ai-deal-client.js";
import { createQuestRequestAuthority } from "./quest-request-authority.mjs";
import { digest } from "./ai-cache-actor.mjs";
import { createAiCacheAssets } from "./ai-cache-assets.mjs";
import { createAiCacheRoutes } from "../../portal/functions/ai-cache-routes.mjs";
import { mintGameSessionToken } from "./game-session.mjs";
import { signQuotaGrant, verifyQuotaGrant } from "./ai-quota.mjs";

const env = { FF_SKIP_GAME_ENV_FILE: "1", HOME: "/nonexistent", FF_GROK_HOME: "/nonexistent",
  FF_HOST: "127.0.0.1", FF_PORTAL_URL: "https://portal.invalid", FF_CLOUD_AI: "1", FF_XAI_API_KEY: "fixture",
  FF_API_SECRET: "fixture-service", FF_AI_CACHE_SECRET: "fixture-cache", FF_AI_CACHE_MODE: "fill",
  FF_QUESTS_REMOTE_URL: "off", FF_TRENDS_REMOTE_URL: "off", FF_ENABLE_ROOMS: "0",
  FF_AI_CACHE_OPERATIONS: "wish-sparks,wish-match,card-art,workbench-lens/seed,idea-sparks,briefing-still,fill-quest-summary,assess-feasibility" };
const portalEnv = { ...env, FF_PORTAL_SESSION_SECRET: "fixture-session" };
const mission = { id: "island", packageRef: { questId: "island", packageId: "island", revision: `sha256:${"ab".repeat(32)}` },
  globalId: "water", title: "Crossing", place: "Bay", scene: "The ferry broke.", startYear: 2026, collapseYear: 2032,
  pressure: { Hunger: 3 }, briefBeats: ["place", "obstacle", "job"].map(role => ({ role, id: role, title: role,
    bodyMd: "Tides rise.", imagePrompt: "A stranded ferry" })) };
const context = { questId: mission.id, packageRef: mission.packageRef, year: 2026, pressure: mission.pressure };
const authorize = createQuestRequestAuthority({
  loadRun: async userId => ({ clerk_user_id: userId, quest_id: mission.id, packageRef: mission.packageRef }),
  resolvePackage: async packageRef =>
  ({ ok: true, packageRef, trust: "official", record: { id: mission.id, mission } }) });
const seed = { operation: "workbench-lens/seed", selection: { method: "seed", flow: "tech-first", lenses: ["seed"], techIds: ["drones"] } };
const wishes = ["Keep medicine cool", "Help the ferry cross", "Grow fresh food"];
const draftRows = tag => [0, 1, 2].map(i => ({ title: `Dock ${tag}-${i}`, lens: "seed", techId: "drones", world: "atoms",
  howText: `Carry supplies on route ${tag}-${i}.`, imagePrompt: `A ferry ${tag}-${i}`, eases: "Hunger" }));
const cards = ["ai", "drones", "iot", "solar"].map(techId => ({ techId, superpowerTitle: "Water", superpowerPitch: "Clean water",
  wishBridge: "Help Jay", draftTitle: "Tide watch", draftHow: `Use ${techId} to guide the ferry.`, targetCrisisIds: ["crisis-local"] }));

// The actual game (including OpenAI SDK) runs in a fresh process. All outbound
// fetches terminate over IPC; only browser → game uses a loopback socket.
async function boot() {
  const { Server } = await import("node:http");
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (_port, host, ready) {
    return listen.call(this, 0, host, () => { process.send({ port: this.address().port }); ready(); });
  };
  const pending = new Map();
  let id = 0;
  process.on("message", ({ id, body, status }) => {
    pending.get(id)(new Response(body, { status, headers: { "content-type": "application/json" } }));
    pending.delete(id);
  });
  globalThis.fetch = async (url, opts) => {
    const req = new Request(url, opts);
    const body = await req.text();
    return new Promise(resolve => {
      pending.set(++id, resolve);
      process.send({ id, url: req.url, method: req.method, headers: Object.fromEntries(req.headers), body });
    });
  };
  await import("./server.mjs");
}

async function usageDirectory(t) {
  const dir = await mkdtemp(join(tmpdir(), "ff-cache-usage-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function cacheEvents(dir) {
  const events = [];
  for (const file of await readdir(dir)) {
    if (!file.endsWith(".jsonl")) continue;
    const rows = (await readFile(join(dir, file), "utf8")).trim().split("\n").map(JSON.parse);
    events.push(...rows.filter(e => e.type === "ai_cache"));
  }
  return events;
}

async function game(t, service, mode = "fill", search = false, usageDir) {
  const child = spawn(process.execPath, ["--input-type=module", "-e", `await (${boot})()`], {
    cwd: new URL("../../", import.meta.url), env: { ...env, FF_AI_CACHE_MODE: mode, FF_AI_SEARCH: search ? "1" : "0",
      ...(usageDir && { FF_USAGE_ENABLED: "1", FF_USAGE_DIR: usageDir }) },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  let stdout = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  const drained = once(child.stdout, "end");
  let log = "";
  child.stderr.on("data", chunk => { log += chunk; });
  const errors = [];
  const exited = once(child, "exit");
  async function stop() { if (child.exitCode === null) child.kill(); await exited; await drained; }
  t.after(async () => { await stop(); assert.deepEqual(errors, [], log); });
  const [{ port }] = await Promise.race([once(child, "message"), exited.then(() => { throw Error(log); })]);
  child.on("message", async msg => {
    let res;
    try { res = await service.request(new Request(msg.url, { ...msg, body: msg.body || undefined })); }
    catch (e) { errors.push(e.stack); res = Response.json({}, { status: 500 }); }
    const body = await res.text();
    if (child.connected) child.send({ id: msg.id, status: res.status, body });
  });
  function browser(userId, saved, binding = { type: "solo" }, runId = randomUUID()) {
    const authorization = `Bearer ${mintGameSessionToken({ userId }, portalEnv)}`;
    service.users.set(authorization, userId);
    const apiFetch = async (path, init) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { ...init, headers: { ...init.headers, authorization } });
      assert.equal(res.headers.has("X-FF-AI-Cache"), false);
      return res;
    };
    const client = createDealClient({ apiFetch, onChange() {}, onQuota() {}, current: () =>
      ({ mission, owner: userId, context: binding.type === "solo" ? { ...context, runId } : context, initial: true, binding, canAct: true }) });
    client.configure(env.FF_AI_CACHE_OPERATIONS.split(","));
    client.reset(saved);
    return { ...client, runId, async post(body, path = "/api/co-invent") {
      const res = await apiFetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    } };
  }
  return { stop, browser, cacheLogs: () => `${stdout}\n${log}`.split("\n").filter(line => line.startsWith("[ai-cache]")) };
}

// Only the databases, bucket and providers are test doubles. Use the real
// portal router, game client, quota wrapper, prompt builders and sanitizers.
function fixture() {
  const slots = new Map(), refs = new Map(), receipts = new Map(), holds = new Map(), objects = new Map();
  const svc = { slots, objects, users: new Map(), cache: [], charges: [], settlements: [], holds,
    text: [], images: [], assessments: [], claimed: Promise.withResolvers() };
  const receipt = (i, key) => JSON.stringify([i.userId, i.actor, i.runKey, key]);
  const stale = () => { throw Object.assign(new Error(), { status: 409, code: "cache_stale" }); };
  function lookup(i) {
    const page = !i.previousSetRef ? 1 : refs.get(i.previousSetRef).page + Number(i.intent === "more");
    const slot = digest([1, i.family, i.position, page]);
    const entry = slots.get(slot);
    if (entry?.setRef) return { state: "ready", slot, page, setRef: entry.setRef, originalChargePoints: entry.price };
    if (entry) { svc.claimed.resolve(); return { state: "pending", slot, page }; }
    if (i.readOnly) return { state: "unavailable" };
    const avoidTitles = [...slots.values()].filter(e => e.family === i.family && e.setRef).flatMap(e => e.titles);
    const attemptId = randomUUID();
    slots.set(slot, { ...i, page, slot, attemptId });
    return { state: "owner", slot, page, attemptId, avoidTitles };
  }
  function deliver(i, row, half) {
    const key = receipt(i, row.slot);
    const replay = receipts.has(key);
    if (!replay) {
      receipts.set(key, half);
      svc.charges.push([i.userId, half]);
    }
    return { state: "ready", slot: row.slot, page: row.page, setRef: row.setRef, result: row.result,
      chargedHalfPoints: receipts.get(key), replay };
  }
  const store = {
    claim: lookup, status: lookup,
    dispatch(i) {
      const row = slots.get(i.slot);
      assert.equal(row.attemptId, i.attemptId);
      assert.equal(holds.get(i.reservationId).userId, i.userId);
      row.reservationId = i.reservationId;
    },
    publish(i) {
      const row = slots.get(i.slot);
      assert.equal(row.reservationId, i.reservationId);
      const price = holds.get(i.reservationId).settled;
      assert.ok(Number.isInteger(price));
      if (!row.setRef) {
        for (const old of slots.values()) if (old.family === row.family && old.fingerprints?.some(f => i.fingerprints.includes(f))) {
          slots.delete(i.slot); // store rolls back the entire losing publication
          throw Object.assign(new Error(), { status: 409, code: "cache_collision" });
        }
        Object.assign(row, i, { setRef: randomUUID(), price });
        refs.set(row.setRef, row);
      }
      return deliver(i, row, price * 2);
    },
    resolve(i) {
      const row = refs.get(i.setRef);
      if (!row || !receipts.has(receipt(i, row.slot)) || row.scope !== i.scope) stale();
      return { ...row, receiptDay: "2026-12-20" };
    },
    peek: i => refs.get(i.setRef),
    acquire(i) {
      const row = refs.get(i.setRef);
      if (svc.deny) throw Object.assign(new Error(), { status: 429, code: "quota_spent" });
      return deliver(i, row, row.price);
    },
    finish(i) {
      const row = slots.get(i.slot);
      assert.equal(row.reservationId, i.reservationId);
      assert.ok(holds.get(i.reservationId).settled);
      assert.equal(i.result, undefined);
      slots.delete(i.slot);
      return { state: "private" };
    },
    fail(i) { if (!slots.get(i.slot)?.setRef) slots.delete(i.slot); },
  };
  const assets = createAiCacheAssets({ s3: { async send({ input }) {
    if (input.Body && svc.storageFailure) throw new Error("storage unavailable");
    if (input.Body) { objects.set(input.Key, input); return {}; }
    const saved = objects.get(input.Key);
    return { ContentType: saved.ContentType, Body: Readable.from([saved.Body]) };
  } } });
  const grantKey = randomUUID();
  const api = createAiCacheRoutes({ env: portalEnv, store, assets, db: {
    query: async sql => ({ rows: [sql.includes("quota_grant_key") ? { secret: grantKey } : {}] }),
  } });
  svc.request = async req => {
    const path = new URL(req.url).pathname;
    let userId = svc.users.get(req.headers.get("authorization"));
    if (path.startsWith("/api/internal/ai-cache/")) {
      svc.cache.push([path.split("/").pop(), await req.clone().json()]);
      if (svc.sessionExpired && req.headers.has("authorization")) {
        return Response.json({ ok: false, error: "sign_in_required" }, { status: 401 });
      }
      return api.fetch(req);
    }
    if (path === "/api/me") return Response.json({ signedIn: !!userId, userId,
      quotaGrant: svc.noGrant ? null : signQuotaGrant(userId, grantKey) });
    const input = await req.json();
    if (path === "/api/quests/resolve-context") {
      assert.ok(!("cacheBinding" in input) && !("contentRequest" in input));
      if (svc.revoked) return Response.json({ ok: false, error: "access_denied" }, { status: 403 });
      const guarded = await authorize(input, { identity: { signedIn: !!userId, userId } });
      return Response.json({ ok: guarded.ok, context: guarded.body?.context });
    }
    if (path === "/api/internal/ai/reserve" || path === "/api/me/ai/reserve") {
      if (path === "/api/internal/ai/reserve") {
        assert.equal(req.headers.has("authorization"), false);
        userId = verifyQuotaGrant(input.quotaGrant, grantKey);
        assert.ok(userId && userId === input.userId);
        svc.grantReservations = (svc.grantReservations || 0) + 1;
      }
      if (svc.deny) return Response.json({ ok: false, error: "quota_spent" }, { status: 429 });
      const reservationId = randomUUID();
      holds.set(reservationId, { userId, ...input });
      return Response.json({ ok: true, reservationId, userId, settleToken: "fixture", holdMicro: 42, maxOutputTokens: 500 });
    }
    if (path === "/api/me/ai/settle") {
      if (svc.expireOnSettle) svc.sessionExpired = true;
      const hold = holds.get(input.reservationId);
      assert.equal(hold.userId, input.userId);
      assert.equal(hold.settled, undefined);
      svc.settlements.push(input);
      hold.settled = input.release ? 0 : hold.kind === "image" ? 20 : 7;
      return Response.json({ ok: true, verified: !input.release, actualMicro: hold.settled });
    }
    if (path.startsWith("/v1/images/")) {
      svc.images.push(input);
      if (svc.imageError) return Response.json({ error: "fixture failure" }, { status: 401 });
      const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 0, b: 0, g: svc.images.length * 10 } } }).jpeg().toBuffer();
      return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
    }
    assert.equal(path, "/v1/responses");
    if (svc.textDenied) return Response.json({ error: { message: "fixture denial" } }, { status: 403 });
    const prompt = input.input[1].content;
    let result;
    if (prompt.includes("assess-feasibility")) {
      svc.assessments.push(input);
      result = { timing: { level: "green", reason: "Ready." } };
    } else {
      svc.text.push(input);
      await svc.block;
      const rows = draftRows(svc.tag ?? svc.text.length);
      result = prompt.includes("workbench-lens") ? { ideas: rows } : prompt.includes("idea-sparks") ?
        { ideas: rows.map(row => ({ ...row, insertText: row.howText, blurb: row.title })) } :
        prompt.includes("fill-quest-summary") ? { summary: "The ferry broke." } :
        svc.match ? { cards } : { wishes };
    }
    const text = svc.raw ?? JSON.stringify(result);
    return Response.json({ object: "response", status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }],
      usage: svc.usage ?? { input_tokens: 13, output_tokens: 6, total_tokens: 19 } });
  };
  return svc;
}

const art = async (client, deal) => Promise.all(deal.content.items.map(({ itemRef }) =>
  client.send({ operation: "card-art", selection: { itemRef, superheroMode: false } }).then(row => row.imageUrl)));
const counts = f => [f.text.length, f.images.length, f.assessments.length];

test("wish matching finishes with its verified grant even when the browser session expires during generation", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const client = browser("user_alice");
  f.noGrant = true;
  await assert.rejects(client.send({ operation: "wish-sparks" }), { code: "quota_unavailable" });
  assert.equal(f.cache.length, 0);
  assert.equal(f.holds.size, 0);
  f.noGrant = false;
  const offered = await client.send({ operation: "wish-sparks" });
  f.match = f.expireOnSettle = true;
  const request = { operation: "wish-match", selection: { wishItemRef: offered.content.items[0].itemRef } };
  const powers = await client.send(request);
  assert.equal(powers.cards.length, 4);
  assert.equal(f.sessionExpired, true);
  assert.equal(f.grantReservations, 2);
  assert.equal(f.charges.length, 2);
  assert.doesNotMatch(JSON.stringify([powers, f.cache, f.text, client.snapshot()]), /quotaGrant|x-ff-quota-grant/);
});

test("search-enabled Quick Invent reuses all three assessments across games and replays without another charge", { timeout: 15000 }, async t => {
  const f = fixture();
  const usageDir = await usageDirectory(t);
  const browserLog = [];
  t.mock.method(console, "info", line => browserLog.push(line));
  const server = await game(t, f, "fill", true, usageDir);
  const alice = server.browser("user_alice"), bob = server.browser("user_bob");
  const set = await alice.send(seed);
  const requests = set.content.items.map(({ itemRef }) => ({ operation: "assess-feasibility", selection: { itemRef } }));
  await assert.rejects(bob.send(requests[0]));
  assert.deepEqual(counts(f), [1, 0, 0]);
  for (const [i, req] of requests.entries()) {
    f.raw = JSON.stringify([{ level: "Green", reason: "Ready." }, { timing: { level: "green", reason: "Losses <50%." } },
      { timing: { level: "green", reason: "Ready for field trials. ".repeat(30) } }][i]);
    const result = await alice.send(req);
    assert.equal(result.timing.level, "green");
    assert.ok(f.assessments[i].input[1].content.includes(set.ideas[i].howText));
    assert.deepEqual(f.assessments[i].tools.map(t => t.type), ["web_search", "x_search"]);
  }
  assert.deepEqual(await bob.send(seed), set);
  f.deny = true;
  await assert.rejects(bob.send(requests[0]), { code: "quota_spent" });
  f.deny = false;
  for (const req of requests) {
    const reused = await bob.send(req);
    assert.deepEqual(await bob.send(req), reused);
  }
  assert.deepEqual(counts(f), [1, 0, 3]);
  assert.deepEqual(f.charges.map(([, half]) => half), [14, 14, 14, 14, 7, 7, 7, 7]);
  assert.equal(bob.snapshot().series.length, 1);
  await server.stop();
  const assessments = (await cacheEvents(usageDir)).filter(e => e.operation === "assess-feasibility");
  for (const verdict of ["generated", "reused", "replay"]) {
    assert.equal(assessments.filter(e => e.verdict === verdict).length, 3);
  }
  assert.deepEqual(assessments.filter(e => e.verdict === "reused").map(e => e.chargedHalfPoints), [7, 7, 7]);
  assert.deepEqual(browserLog, []);
  assert.ok(server.cacheLogs().slice(1).every(line => line.includes(": ERROR")));
});

test("real game restart: Quick Invent, every illustration and independent live assessments", { timeout: 15000 }, async t => {
  const browserLog = [];
  t.mock.method(console, "info", line => browserLog.push(line));
  const f = fixture();
  const usageDir = await usageDirectory(t);
  const cold = await game(t, f, "fill", false, usageDir);
  const alice = cold.browser("user_alice");
  const first = await alice.send(seed);
  const images = await art(alice, first);
  const assess = async (client, rows) => {
    for (const draft of rows.ideas) {
      const res = await client.post({ mode: "assess-feasibility", context: { ...context, howText: draft.howText }, messages: [] });
      assert.equal(res.status, 200);
      assert.equal(res.data.content, undefined);
    }
  };
  await assess(alice, first);
  assert.deepEqual(counts(f), [1, 3, 3]);
  assert.equal(f.objects.size, 3);
  assert.equal(f.text[0].max_output_tokens, 500);
  assert.equal(first.llm, undefined);
  assert.equal(first._quotaTokens, undefined);
  const saved = alice.snapshot();
  await cold.stop();
  const warm = await game(t, f, "fill", false, usageDir);
  const continued = warm.browser("user_alice", saved, undefined, alice.runId);
  const bob = warm.browser("user_bob");
  for (const client of [continued, bob, bob]) {
    const set = await client.send(seed);
    assert.deepEqual(set, first);
    assert.deepEqual(await art(client, set), images);
  }
  assert.deepEqual(counts(f), [1, 3, 3]);
  assert.equal(f.holds.size, 7);
  assert.deepEqual(f.charges.map(([, half]) => half), [14, 40, 40, 40, 7, 20, 20, 20]);
  await assess(bob, first);
  assert.deepEqual(counts(f), [1, 3, 6]);
  const page2 = await continued.send({ ...seed, more: true });
  assert.equal(page2.content.page, 2);
  assert.deepEqual(await bob.send(seed), first);
  assert.deepEqual(await bob.send({ ...seed, more: true }), page2);
  assert.match(f.text[1].input[1].content, /Dock 1-0/);
  assert.deepEqual(counts(f), [2, 3, 6]);
  await warm.stop();
  assert.deepEqual(browserLog, []);
  for (const server of [cold, warm]) {
    assert.equal(server.cacheLogs().length, 1);
    assert.match(server.cacheLogs()[0], /^\[ai-cache\] fill \| /);
  }
  const events = await cacheEvents(usageDir);
  const generated = op => events.filter(e => e.operation === op && e.verdict === "generated").map(e => e.chargedHalfPoints);
  assert.deepEqual(generated("workbench-lens/seed"), [14, 14]);
  assert.deepEqual(generated("card-art"), [40, 40, 40]);
  assert.equal(events.filter(e => e.operation === "assess-feasibility" && e.verdict === "private").length, 6);
  assert.doesNotMatch(JSON.stringify(events), /user_alice|user_bob|Dock 1|fixture|island|Bearer/);
});

test("live search and observe-only skips appear in usage only, not as hits or misses", { timeout: 15000 }, async t => {
  const f = fixture();
  const browserLog = [];
  t.mock.method(console, "info", line => browserLog.push(line));
  const usageDir = await usageDirectory(t);
  const server = await game(t, f, "observe", true, usageDir);
  const client = server.browser("user_alice");
  assert.equal(await client.send({ operation: "idea-sparks", selection: { techIds: ["drones"] } }), null);
  assert.equal(await client.send(seed), null);
  assert.equal(await client.send(seed), null);
  await server.stop();
  assert.deepEqual(browserLog, []);
  assert.deepEqual(server.cacheLogs().slice(1), []);
  const events = await cacheEvents(usageDir);
  assert.deepEqual(events.map(e => [e.verdict, e.reason]), [
    ["private", "live_search"], ["eligible", "observe_only"], ["eligible", "observe_only"], ["potential", undefined],
  ]);
  assert.deepEqual(f.cache, []);
  assert.deepEqual(counts(f), [0, 0, 0]);
});

test("only the chosen wish, four pictures, both Sparks callers, common summary and beat reuse", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const play = async client => {
    const offered = await client.send({ operation: "wish-sparks" });
    f.match = true;
    const powers = await client.send({ operation: "wish-match", selection: { wishItemRef: offered.content.items[1].itemRef } });
    const pictures = await art(client, powers);
    const summary = await client.send({ operation: "fill-quest-summary" });
    const beat = await client.send({ operation: "briefing-still", selection: { superheroMode: false, beatIndex: 0 } });
    const deck = await client.send({ operation: "idea-sparks", selection: { focusTechId: "drones" } });
    const bench = await client.send({ operation: "idea-sparks", selection: { focusTechId: "drones", techIds: ["drones"] } });
    assert.deepEqual(bench, deck);
    return { offered, powers, pictures, summary, beat: beat.imageUrl, deck, sparks: await art(client, deck) };
  };
  const first = await play(browser("user_alice"));
  assert.equal(first.pictures.length, 4);
  assert.match(f.text[1].input[1].content, /Help the ferry cross/);
  assert.doesNotMatch(f.text[1].input[1].content, /Keep medicine cool/);
  assert.deepEqual(counts(f), [4, 8, 0]);
  assert.deepEqual(await play(browser("user_bob")), first);
  assert.deepEqual(counts(f), [4, 8, 0]);
  assert.equal(f.charges.length, 24);
});

test("uncacheable answers and failed art writes deliver once, without receipts or automatic redispatch", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const client = browser("user_alice");
  const offered = await client.send({ operation: "wish-sparks" });
  f.raw = JSON.stringify({ cards: cards.slice(0, 2) });
  const powers = await client.send({ operation: "wish-match", selection: { wishItemRef: offered.content.items[0].itemRef } });
  assert.equal(powers.cards.length, 2);
  assert.equal(powers.privateDelivery, true);
  assert.equal(powers.content, undefined);
  f.raw = JSON.stringify({ ideas: draftRows("solo").slice(0, 2) });
  const drafts = await client.send(seed);
  assert.equal(drafts.ideas.length, 2);
  assert.equal(drafts.content, undefined);
  assert.equal(client.snapshot().series.length, 0);
  f.raw = JSON.stringify({ ideas: [{ title: "Crossing", insertText: "Use a ferry." }] });
  const sparks = await client.send({ operation: "idea-sparks", selection: { focusTechId: "drones" } });
  assert.equal(sparks.ideas[0].title, "Crossing");
  assert.equal(sparks.privateDelivery, true);
  assert.equal(client.snapshot().series.length, 0);
  f.raw = null;
  const set = await client.send(seed);
  f.storageFailure = true;
  for (const [operation, selection] of [["card-art", { itemRef: set.content.items[0].itemRef, superheroMode: false }],
    ["briefing-still", { superheroMode: false, beatIndex: 0 }]]) {
    const answer = await client.send({ operation, selection });
    assert.equal(answer.privateDelivery, true);
    assert.match(answer.imageUrl, /^data:image\/jpeg;base64,/);
    assert.equal(answer.content, undefined);
  }
  assert.deepEqual(counts(f), [5, 2, 0]);
  assert.equal(f.settlements.length, 7);
  assert.equal(f.cache.filter(([name]) => name === "finish").length, 5);
  assert.equal(f.cache.some(([name]) => name === "fail"), false);
  assert.equal(f.charges.length, 2);
});

test("two simultaneous cold opens: status-only joining, one reserve and one discounted acquisition", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const delayed = Promise.withResolvers();
  f.block = delayed.promise;
  const alice = browser("user_alice"), bob = browser("user_bob");
  const both = Promise.all([alice.send(seed), alice.send(seed), bob.send(seed)]);
  await Promise.race([f.claimed.promise, both]);
  delayed.resolve();
  const [one, duplicate, two] = await both;
  assert.deepEqual(one, duplicate);
  assert.deepEqual(one, two);
  assert.equal(f.holds.size, 1);
  assert.equal(f.settlements.length, 1);
  assert.deepEqual(counts(f), [1, 0, 0]);
  assert.deepEqual(f.charges.map(([, half]) => half), [14, 7]);
  assert.ok(f.cache.some(([name]) => name === "status"));
  assert.equal(f.cache.filter(([name]) => name === "claim").length, 2);
  assert.equal(f.cache.filter(([name]) => name === "acquire").length, 1);
});

test("same hotseat positions reuse across games; competing identical mechanisms lose the whole publication", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const seat = (user, position) => browser(user, null, { type: "hotseat", count: 3, position });
  f.tag = "identical";
  const a = seat("user_alice", 3), b = seat("user_alice", 2);
  const outcomes = await Promise.allSettled([a.send(seed), b.send(seed)]);
  const winner = outcomes.findIndex(row => row.status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(outcomes[1 - winner].reason.code, "cache_collision");
  assert.deepEqual(counts(f), [2, 0, 0]);
  assert.equal(f.slots.size, 1);
  assert.equal(f.charges.length, 1);
  f.tag = "different";
  const next = await [a, b][1 - winner].send(seed);
  assert.notDeepEqual(next.ideas, outcomes[winner].value.ideas);
  assert.deepEqual(await seat("user_bob", [3, 2][winner]).send(seed), outcomes[winner].value);
  assert.deepEqual(await seat("user_bob", [2, 3][winner]).send(seed), next);
  assert.deepEqual(counts(f), [3, 0, 0]);
  assert.deepEqual([...f.slots.values()].map(s => s.position).sort(), [2, 3]);
});

test("private wishes and raw art bypass lookups and joins even for identical browser ids", { timeout: 15000 }, async t => {
  const f = fixture();
  const usageDir = await usageDirectory(t);
  const { browser, stop, cacheLogs } = await game(t, f, "fill", false, usageDir);
  f.match = true;
  for (const user of ["user_alice", "user_bob"]) {
    const client = browser(user);
    const wish = `private canary ${user}`;
    const m = await client.post({ mode: "wish-match", context: { ...context, wish }, messages: [] });
    assert.equal(m.status, 200);
    assert.equal(m.data.content, undefined);
    assert.ok(f.text.at(-1).input[1].content.includes(wish));
    const a = await client.post({ id: "same-id", prompt: wish }, "/api/idea-image");
    assert.equal(a.status, 200);
    assert.equal(a.data.cached, false);
    assert.ok(f.images.at(-1).prompt.includes(wish));
  }
  assert.deepEqual(counts(f), [2, 2, 0]);
  assert.deepEqual(f.cache, []);
  assert.equal(f.objects.size, 0);
  await stop();
  assert.deepEqual(cacheLogs().slice(1), []);
  const events = await cacheEvents(usageDir);
  for (const operation of ["wish-match", "card-art"]) {
    assert.equal(events.filter(e => e.operation === operation && e.verdict === "private").length, 2);
  }
  assert.doesNotMatch(JSON.stringify(events), /canary|user_alice|user_bob|same-id/);
});

test("denied cold, warm, revoked and mixed requests never trigger private generation", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const a = browser("user_alice"), b = browser("user_bob");
  f.deny = true;
  await assert.rejects(a.send(seed), { code: "quota_spent" });
  assert.deepEqual(counts(f), [0, 0, 0]);
  f.deny = false;
  await a.send(seed);
  f.deny = true;
  await assert.rejects(b.send(seed), { code: "quota_spent" });
  const before = f.cache.length;
  f.revoked = true;
  await assert.rejects(b.send(seed), { code: "access_denied" });
  f.revoked = false;
  const body = { mode: "workbench-lens", context: { ...context, runId: b.runId }, cacheBinding: { type: "solo", run: randomUUID() },
    contentRequest: { ...seed, v: 1, intent: "open" } };
  assert.equal((await b.post({ ...body, context })).status, 403);
  assert.equal((await b.post({ ...body, context: { ...body.context, seedText: "private canary" } })).status, 400);
  assert.equal((await b.post({ ...body, contentRequest: null })).status, 400);
  const wrong = { ...body, mode: "idea-image", contentRequest: { operation: "briefing-still", intent: "open", v: 1,
    selection: { superheroMode: false, beatIndex: 0 } } };
  assert.equal((await b.post(wrong)).status, 400);
  assert.equal(f.cache.length, before);
  assert.equal(f.holds.size, 1);
  assert.deepEqual(counts(f), [1, 0, 0]);
});

test("uncertain usage, duplicate keys and image provider errors cannot publish, leak or retry inference", { timeout: 15000 }, async t => {
  const f = fixture();
  const { browser } = await game(t, f);
  const client = browser("user_alice");
  f.usage = { input_tokens: 10 };
  await assert.rejects(client.send(seed));
  assert.equal(f.settlements.length, 0);
  f.usage = null;
  f.raw = `{"ideas":[],"ideas":${JSON.stringify(draftRows("duplicate"))}}`;
  await assert.rejects(client.send(seed));
  assert.equal(f.settlements[0].outputTokens, 6);
  f.imageError = true;
  await assert.rejects(client.send({ operation: "briefing-still", selection: { superheroMode: false, beatIndex: 0 } }));
  f.textDenied = true;
  await assert.rejects(client.send(seed));
  assert.deepEqual(f.settlements.slice(1).map(row => row.release), [true, true]);
  assert.deepEqual(counts(f), [2, 1, 0]);
  assert.equal(f.charges.length, 0);
  assert.equal(f.cache.some(([name]) => name === "publish"), false);
});
