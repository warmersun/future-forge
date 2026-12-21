// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { createDealClient, dealActor } from "./ai-deal-client.js";
import { bindActor, hotseatPermit } from "./server/ai-cache-actor.mjs";
import { sanitizePlay } from "./server/run-state.mjs";

const mission = { id: "example", seedId: "example", privateNote: "never send" };
const focus = { operation: "idea-sparks", selection: { focusTechId: "drones", techIds: ["drones"] } };
function delivered(setRef = crypto.randomUUID(), page = 1) {
  return { ideas: [{ title: "Example" }], content: { v: 1, family: "a".repeat(64), page, setRef,
    items: [{ slot: 0, itemRef: { setRef, index: 0 } }] } };
}
function fixture(reply, binding = { type: "solo" }) {
  const state = { mission, owner: "tester", binding, initial: true, canAct: true, context: { year: 2026 } };
  const calls = [], quota = [];
  const client = createDealClient({ current: () => state, onChange() {}, onQuota: data => quota.push(data.error),
    apiFetch: async (path, init) => {
      const body = JSON.parse(init.body);
      calls.push({ path, body });
      return reply(body, path);
    } });
  client.reset();
  return { client, state, calls, quota };
}

test("disabled, private or changed worlds stay quiet; send no prompts or billing instructions", async t => {
  const info = t.mock.method(console, "info", () => {});
  const { client, state, calls } = fixture(() => Response.json({ privateRequired: true },
    { headers: { "X-FF-AI-Cache": "legacy server diagnostics" } }));
  assert.equal(await client.send(focus), null);
  client.configure([focus.operation, "card-art"]);
  state.initial = false;
  assert.equal(await client.send(focus), null);
  state.initial = true;
  state.disabled = true;
  assert.equal(await client.send(focus), null);
  assert.equal(calls.length, 0);
  state.disabled = false;
  assert.equal(await client.send({ ...focus, price: 0, prompt: "never send" }), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.contentRequest.intent, "open");
  assert.deepEqual(calls[0].body.messages, []);
  assert.doesNotMatch(JSON.stringify(calls), /never send|price|cached/);
  assert.equal(info.mock.callCount(), 0);
});

test("transport loss or quota denial never authorizes another provider call; Continue reuses the exact run", async () => {
  const first = delivered();
  let failure = "";
  const { client, calls, quota } = fixture(() => {
    if (failure === "lost") throw new Error("lost");
    if (failure) return Response.json({ error: failure }, { status: 429 });
    return Response.json(first);
  });
  client.configure([focus.operation, "card-art"]);
  await Promise.all([client.send(focus), client.send(focus)]);
  assert.equal(calls.length, 1);
  const original = client.snapshot();
  client.configure([]);
  client.reset(sanitizePlay({ aiDeals: original }).aiDeals);
  assert.deepEqual(client.snapshot(), original);
  client.configure([focus.operation, "card-art"]);
  await client.send(focus);
  assert.equal(calls[1].body.cacheBinding.run, original.run);
  assert.equal(calls[1].body.contentRequest.intent, "resume");
  for (failure of ["lost", "quota_spent"]) {
    await assert.rejects(client.send({ ...focus, more: true }));
    assert.equal(calls.at(-1).body.contentRequest.previousSetRef, first.content.setRef);
  }
  assert.deepEqual(quota, ["quota_spent"]);
  assert.deepEqual(client.snapshot(), original);
  assert.equal(calls.length, 4);
});

test("early solo clicks wait for an authorized run and never cross into a replacement game", async () => {
  const { state, client, calls } = fixture(() => Response.json(delivered()));
  client.configure([focus.operation, "card-art"]);
  for (const reset of [true, false]) {
    const started = Promise.withResolvers();
    state.pendingRun = started.promise;
    state.context = Object.freeze({ year: 2026 });
    const pending = client.send(focus);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 0);
    if (reset) client.reset();
    state.context = { ...state.context, runId: crypto.randomUUID() };
    started.resolve();
    if (reset) await assert.rejects(pending, /Stale game/);
    else await pending;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.context.runId, state.context.runId);
});

test("the editor belongs to the owner and run, not the selected AI tier or operation allowlist", () => {
  for (const binding of [{ type: "solo" }, { type: "hotseat", position: 1, count: 2 }]) {
    const { client, state } = fixture(null, binding);
    const original = client.draftScope();
    assert.ok(original);
    client.configure([focus.operation, "card-art"]);
    assert.equal(client.draftScope(), original);
    state.disabled = true;
    assert.equal(client.scope(), "");
    assert.equal(client.draftScope(), original);
    state.owner = "different";
    assert.notEqual(client.draftScope(), original);
    state.owner = "tester";
    client.reset();
    assert.notEqual(client.draftScope(), original);
  }
});

test("private editor identity survives Continue and room reconnect before any shared purchase", () => {
  const { client } = fixture(null);
  const original = client.draftScope();
  client.reset(sanitizePlay({ aiDeals: client.snapshot() }).aiDeals);
  assert.equal(client.draftScope(), original);
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
  } });
  try {
    const { client: room } = fixture(null, { type: "room", position: 2, generation: 3 });
    room.reset(null, "one");
    const first = room.draftScope();
    room.reset(null, "one");
    assert.equal(room.draftScope(), first);
    room.reset(null, "two");
    assert.notEqual(room.draftScope(), first);
  } finally {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else delete globalThis.sessionStorage;
  }
});

test("disabled caching cannot collapse two hotseat editors into one", () => {
  const { client, state } = fixture(null, { type: "hotseat", position: 1, count: 2 });
  const original = client.draftScope();
  assert.equal(client.scope(), "");
  state.binding.position = 2;
  assert.notEqual(client.draftScope(), original);
  state.binding.position = 1;
  assert.equal(client.draftScope(), original);
  state.canAct = false;
  assert.notEqual(client.draftScope(), original);
});

test("changing run during a request rejects the old response, including an explicit private bypass", async () => {
  let release, signalStart;
  const started = new Promise(resolve => { signalStart = resolve; });
  const { client } = fixture(() => new Promise(resolve => { release = resolve; signalStart(); }));
  client.configure([focus.operation, "card-art"]);
  const pending = client.send(focus);
  await started;
  client.reset();
  release(Response.json({ privateRequired: true }));
  await assert.rejects(pending, /Stale game/);
  assert.deepEqual(client.snapshot().series, []);
});

test("hotseat starts with a permit bound to this player, run, roster and mission; view is not actor", async () => {
  const room = { isRoom: () => false };
  let active = "c", view = "a";
  const hot = { isHotseat: () => true, getActiveId: () => active, getViewId: () => view,
    isMyTurn: () => true, getSession: () => ({ seatOrder: ["a", "b", "c"] }) };
  const actor = () => dealActor(room, hot, true);
  assert.equal(actor().binding.position, 3);
  assert.equal(actor().canAct, false);
  view = active;
  const auth = { userId: "test", secret: crypto.randomUUID(), mission };
  const { client, calls, state } = fixture(({ binding, context, cacheBinding }, path) => {
    if (path === "/api/ai-cache-seat") {
      assert.equal(context.questId, mission.id);
      return Response.json({ permit: hotseatPermit({ ...auth, binding }) });
    }
    assert.equal(bindActor({ ...auth, binding: cacheBinding }).position, actor().binding.position);
    assert.throws(() => bindActor({ ...auth, binding: { ...cacheBinding, count: 4 } }));
    return Response.json(delivered());
  }, actor().binding);
  client.configure([focus.operation, "card-art"]);
  await client.send(focus);
  active = view = "b";
  state.binding = actor().binding;
  await client.send(focus);
  assert.deepEqual(calls.map(c => c.path), ["/api/ai-cache-seat", "/api/co-invent", "/api/co-invent"]);
  assert.equal(client.snapshot().series.length, 2);
  assert.doesNotMatch(JSON.stringify(client.snapshot()), /permit|mac/);
});

test("room actor stays in the same slot across disconnects, never claims a viewed seat or another run", () => {
  const player = { id: "b", clerkUserId: "tester" };
  const mp = { seatOrder: ["a", "b", "c"], activeIndex: 1 };
  const room = { createdAt: 1, code: "TEST", players: [player], runGeneration: 2, mp,
    questMeta: { mission }, cacheSeats: [...mp.seatOrder] };
  const client = { snapshot: { mp, runGeneration: 2 }, session: { playerToken: "test-token" } };
  const bridge = { isRoom: () => true, client: () => client, myId: () => "b", isMyTurn: () => true, getViewId: () => "c" };
  const { binding, canAct } = dealActor(bridge, null, true);
  assert.equal(binding.position, 2);
  assert.equal(canAct, false);
  const args = { userId: "tester", player, room, mission, binding: { ...binding, position: 1 } };
  const bound = bindActor(args);
  assert.equal(bound.position, 2);
  assert.throws(() => bindActor({ ...args, userId: "someone-else" }));
  room.runGeneration++;
  assert.equal(bound.active(), false);
  assert.throws(() => bindActor(args));
  client.snapshot = null;
  assert.equal(dealActor(bridge, null, true).binding, undefined);
});
