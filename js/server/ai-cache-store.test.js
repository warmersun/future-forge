// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAiCacheStore } from "./ai-cache-store.mjs";

const input = {
  userId: "user_test", scope: "1".repeat(64), runKey: "2".repeat(64), actor: "3".repeat(64),
  family: "4".repeat(64), operation: "idea-sparks", kind: "text", position: 1, intent: "open",
};

test("malformed identities, selectors and transitions fail before checkout", async () => {
  let connects = 0;
  const store = createAiCacheStore({ connect() { connects++; } });
  for (const bad of [
    { userId: "" }, { userId: " user_test " }, { runKey: "a" }, { scope: "?".repeat(64) },
    { actor: null }, { family: "4".repeat(65) }, { kind: "voice" }, { position: -1 },
    { position: 1.1 }, { position: 7 }, { intent: "jump" }, { intent: "more" },
    { intent: "resume", previousSetRef: "bogus" }, { previousSetRef: randomUUID() },
    { position: 0, intent: "more", previousSetRef: randomUUID() },
    { operation: "wish-sparks", intent: "more", previousSetRef: randomUUID() },
    { operation: "chat" }, { operation: "wish-sparks", position: 2 }, { operation: "card-art" },
    { position: 0 }, { operation: "briefing-still", kind: "image" }, { readOnly: "false" },
  ]) await assert.rejects(store.claim({ ...input, ...bad }), { status: 400 });
  assert.equal(connects, 0);
});

test("invalid publication metadata never reaches persistence", async () => {
  let connects = 0;
  const store = createAiCacheStore({ connect() { connects++; } });
  const candidate = { ...input, slot: "e".repeat(64), attemptId: randomUUID(), reservationId: randomUUID(),
    result: { ideas: ["a", "b"] }, fingerprints: [input.scope, input.family], titles: ["a", "b"], parents: [] };
  for (const bad of [
    { result: null }, { result: { ideas: ["🌍".repeat(33000), "b"] } },
    { result: { ideas: ["a", "b"], source: "fallback" } },
    { fingerprints: [] }, { fingerprints: [input.scope, input.scope] }, { fingerprints: ["x"] },
    { parents: ["bad"] }, { titles: [{}] }, { attemptId: "x" }, { reservationId: "" },
    { result: { ideas: ["a", "b"], _quotaTokens: 5 } }, { result: { ideas: ["a", { prompt: "user" }] } },
    { result: { ideas: ["a"] } }, { titles: ["a"] }, { result: { wishes: ["a", "b"] } },
    { position: 0, kind: "image", operation: "briefing-still", fingerprints: [], titles: [],
      result: { objectKey: "https://example.org/url", digest: input.family, bytes: 42, mime: "image/jpeg" } },
  ]) await assert.rejects(store.publish({ ...candidate, ...bad }), { status: 400 });
  assert.equal(connects, 0);
});

test("infra failure rolls back the same connection and exposes no database details", async () => {
  const calls = [];
  const store = createAiCacheStore({ async connect() {
    return { async query(sql) {
      calls.push(sql);
      if (/SELECT|INSERT/i.test(sql)) throw new Error("sensitive database detail");
    }, release() { calls.push("release"); } };
  } });
  await assert.rejects(store.claim(input), { status: 503, code: "cache_unavailable", message: "cache_unavailable" });
  assert.equal(calls[0], "BEGIN");
  assert.deepEqual(calls.slice(-2), ["ROLLBACK", "release"]);
});

test("receipt-only resolution requires every private binding but no child descriptor", async () => {
  let connects = 0;
  const store = createAiCacheStore({ async connect() { connects++; throw new Error("private"); } });
  const { userId, actor, scope, runKey } = input;
  const lookup = { userId, actor, scope, runKey, setRef: randomUUID() };
  for (const field of Object.keys(lookup)) {
    await assert.rejects(store.resolve({ ...lookup, [field]: undefined }), { status: 400 });
  }
  assert.equal(connects, 0);
  await assert.rejects(store.resolve(lookup), { status: 503, message: "cache_unavailable" });
  assert.equal(connects, 1);
});