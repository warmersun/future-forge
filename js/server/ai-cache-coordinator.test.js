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

import test from "node:test";
import assert from "node:assert/strict";
import { coordinateDeal, cacheOperations } from "./ai-cache-coordinator.mjs";
import { bindActor, hotseatPermit } from "./ai-cache-actor.mjs";
import { randomUUID } from "node:crypto";

const spec = { family: "f".repeat(64), scope: "e".repeat(64), operation: "wish-sparks", context: {} };
const request = { intent: "open" };
const setRef = randomUUID();
const result = { wishes: ["a", "b", "c"] };
const ready = { state: "ready", setRef, page: 1, slot: "a".repeat(64), originalChargePoints: 7 };
const owner = { state: "owner", slot: ready.slot, page: 1, attemptId: randomUUID() };
function fixture(steps) {
  const calls = [];
  return { calls, spec, request, identity: { position: 1 }, wait: async () => {}, validate: () => ({ result }),
    async cloud(action, payload) {
      calls.push(action);
      const step = steps[action];
      if (step instanceof Error) throw step;
      return typeof step === "function" ? step(payload) : step;
    },
    async generate(body, dispatch) {
      calls.push("reserve");
      await dispatch("reservation");
      calls.push("generate");
      return { ok: true, result, reservationId: "reservation", settlement: { ok: true, actualMicro: 7, verified: true } };
    },
  };
}
test("configuration fails closed and never enables every operation implicitly", () => {
  assert.deepEqual(cacheOperations({}), []);
  assert.deepEqual(cacheOperations({ FF_AI_CACHE_MODE: "fill" }), []);
  assert.deepEqual(cacheOperations({ FF_AI_CACHE_MODE: "read", FF_AI_CACHE_OPERATIONS: "wish-sparks,chat" }), ["wish-sparks"]);
});
test("cold purchase: retry ambiguous publication, never repeat inference or expose private metadata", async () => {
  let first = true;
  const f = fixture({ claim: owner, publish(payload) {
    assert.equal(payload.reservationId, "reservation");
    if (first) { first = false; throw Object.assign(new Error(), { status: 503 }); }
    return { ...ready, result, chargedHalfPoints: 14 };
  } });
  const response = await coordinateDeal(f);
  assert.deepEqual(f.calls, ["claim", "reserve", "dispatch", "generate", "publish", "publish"]);
  assert.deepEqual(response.content.items[1].itemRef, { setRef, index: 1 });
  assert.equal(response.reservationId, undefined);
  assert.equal(response.originalChargePoints, undefined);
});
test("pending uses status, not another claim or hold; denial never falls through", async () => {
  const f = fixture({ claim: { state: "pending", slot: ready.slot }, status: ready,
    acquire: Object.assign(new Error("quota_spent"), { status: 429 }) });
  await assert.rejects(coordinateDeal(f), /quota_spent/);
  assert.deepEqual(f.calls, ["claim", "status", "acquire"]);
});
test("only an explicit vacancy after another buyer's private result permits a waiting fill", async () => {
  for (const state of ["vacant", "unavailable"]) {
    let claims = 0;
    const f = fixture({ claim: () => ++claims === 1 ? { state: "pending", slot: ready.slot } : owner,
      status: { state, slot: ready.slot, page: 1 }, publish: { ...ready, result, chargedHalfPoints: 14 } });
    if (state === "vacant") {
      assert.deepEqual((await coordinateDeal(f)).wishes, result.wishes);
      assert.deepEqual(f.calls, ["claim", "status", "claim", "reserve", "dispatch", "generate", "publish"]);
    } else {
      await assert.rejects(coordinateDeal(f), { code: "cache_unavailable" });
      assert.deepEqual(f.calls, ["claim", "status"]);
    }
  }
});
test("a cancelled waiter is never charged", async () => {
  const f = fixture({ claim: { state: "pending" }, status: ready });
  f.wait = () => { f.cancelled = true; };
  f.active = () => !f.cancelled;
  await assert.rejects(coordinateDeal(f), /cancelled/);
  assert.ok(!f.calls.includes("acquire"));
});
test("unknown settlement and invalid output never publish", async () => {
  for (const unknown of [true, false]) {
    const f = fixture({ claim: owner });
    if (unknown) {
      const generate = f.generate;
      f.generate = async (...args) => ({ ...await generate(...args), settlement: { ok: true, actualMicro: 7, verified: false } });
    } else f.validate = () => null;
    await assert.rejects(coordinateDeal(f));
    assert.deepEqual(f.calls.slice(-2), ["generate", "fail"]);
  }
});
test("a lost renewal response after dispatch leaves the live lease decision to publication, not another generation", async t => {
  let heartbeat;
  t.mock.method(globalThis, "setInterval", fn => { heartbeat = fn; return { unref() {} }; });
  const f = fixture({ claim: owner, renew: Object.assign(new Error("timeout"), { status: 503 }),
    publish: { ...ready, result, chargedHalfPoints: 14 } });
  const generate = f.generate;
  f.generate = async (...args) => {
    const out = await generate(...args);
    await heartbeat();
    return out;
  };
  assert.deepEqual((await coordinateDeal(f)).wishes, result.wishes);
  assert.deepEqual(f.calls, ["claim", "reserve", "dispatch", "generate", "renew", "publish"]);
});

test("a malformed image is never delivered even during a storage outage", async () => {
  let failure;
  const f = fixture({ claim: owner, publish: Object.assign(new Error("storage"), { status: 503 }),
    fail: payload => { failure = payload; } });
  f.spec = { ...spec, operation: "briefing-still", imageBody: {} };
  const generate = f.generate;
  f.generate = async (...args) => ({ ...await generate(...args), result: { ok: true, imageUrl: "image" } });
  await assert.rejects(coordinateDeal(f), { code: "cache_invalid_image" });
  assert.equal(failure.uncertain, true);
  assert.deepEqual(f.calls, ["claim", "reserve", "dispatch", "generate", "publish", "publish", "fail"]);
});

test("post-settlement write outage delivers the same answer; denial and collisions never do", async () => {
  const unavailable = Object.assign(new Error(), { status: 503 });
  for (const [status, code] of [[403, "cache_forbidden"], [409, "cache_stale"], [409, "cache_collision"], [503, "cache_unavailable"]]) {
    const f = fixture({ claim: owner, publish: Object.assign(new Error(), { status, code }), finish: unavailable });
    if (status === 503) {
      assert.deepEqual(await coordinateDeal(f), { ...result, privateDelivery: true });
      assert.deepEqual(f.calls.slice(-3), ["publish", "publish", "finish"]);
    } else {
      await assert.rejects(coordinateDeal(f), { code });
      assert.ok(!f.calls.includes("finish"));
    }
    assert.equal(f.calls.filter(call => call === "generate").length, 1);
  }
});

test("private completion cannot bypass competitive exclusions or an explicit refusal", async () => {
  for (const competitive of [true, false]) {
    const status = competitive ? 503 : 403;
    const f = fixture({ claim: owner, finish: Object.assign(new Error(), { status }) });
    f.identity.competitive = competitive;
    f.validate = () => null;
    f.privateResult = () => ({ result, fingerprints: ["f".repeat(64)] });
    await assert.rejects(coordinateDeal(f), { status });
    assert.deepEqual(f.calls.slice(-3), ["generate", "finish", "fail"]);
  }
});

test("solo receipt identity follows the authorized run, never the mutable client cursor", () => {
  const args = { userId: "player", mission: { id: "mission" }, binding: { type: "solo", run: randomUUID() }, runId: randomUUID() };
  const { runKey } = bindActor(args);
  assert.equal(bindActor({ ...args, binding: { ...args.binding, run: randomUUID() } }).runKey, runKey);
  assert.equal(bindActor({ ...args, runId: args.runId.toUpperCase() }).runKey, runKey);
  assert.notEqual(bindActor({ ...args, runId: randomUUID() }).runKey, runKey);
  assert.throws(() => bindActor({ ...args, runId: undefined }));
});

test("room position is fixed even if another chair starts; no solo fallback", () => {
  const player = { id: "c", clerkUserId: "user" };
  const room = { code: "CODE", createdAt: 12, runGeneration: 3, players: [player],
    mp: { seatOrder: ["a", "b", "c"], activeIndex: 2 }, questMeta: { mission: { id: "m" } } };
  const args = { userId: "user", mission: { id: "m" }, room, player, binding: { type: "room", generation: 3 } };
  const bound = bindActor(args);
  assert.equal(bound.position, 3);
  room.mp.activeIndex = 1;
  assert.equal(bound.active(), false);
  assert.throws(() => bindActor({ ...args, userId: "another" }));
  assert.throws(() => bindActor({ ...args, room: null }));
});
test("hotseat grant binds payer, game, quest and count, not turn order", () => {
  const binding = { type: "hotseat", run: randomUUID(), position: 2, count: 3 };
  const args = { userId: "p", binding, mission: { id: "q" }, secret: randomUUID() };
  binding.permit = hotseatPermit(args);
  assert.equal(bindActor(args).position, 2);
  for (const change of [{ userId: "other" }, { mission: { id: "other" } }, { binding: { ...binding, count: 4 } }]) {
    assert.throws(() => bindActor({ ...args, ...change }));
  }
});
test("read only never creates a lease, renews, dispatches or falls back", async () => {
  const f = fixture({ status: { state: "unavailable" } });
  await assert.rejects(coordinateDeal({ ...f, readOnly: true }), { code: "cache_unavailable" });
  assert.deepEqual(f.calls, ["status"]);
});

test("one waiter metric regardless of poll count, verified price and no charge on replay", async () => {
  for (const replay of [false, true]) {
    const events = [];
    let pending = true;
    const f = fixture({ claim: { state: "pending", slot: ready.slot }, status() {
      if (!pending) return ready;
      pending = false;
      return { state: "pending", slot: ready.slot };
    }, acquire: { ...ready, result, chargedHalfPoints: 7, replay } });
    await coordinateDeal({ ...f, observe: (event, amount) => events.push([event, amount]) });
    assert.deepEqual(events, [["joined", undefined], replay ? ["replay", undefined] : ["reused", 7]]);
  }
});

test("mismatched settlement reservation never publishes", async () => {
  const f = fixture({ claim: owner, publish: { ...ready, result } });
  const run = f.generate;
  f.generate = async (...args) => ({ ...await run(...args), reservationId: "another" });
  await assert.rejects(coordinateDeal(f), { code: "cache_unconfirmed_settlement" });
  assert.equal(f.calls.includes("publish"), false);
});