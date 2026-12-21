// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { createDealState, sanitizeDealState } from "./ai-deal-state.js";
import { sanitizePlay, parseRunStateBody, RUN_STATE_MAX_BYTES } from "./server/run-state.mjs";
import { applyContinueSnapshot, snapshotForWire } from "./cloud/continue.js";
import { boardForWire } from "./board/board-state.js";
import { createPathwayBoard } from "./board/pathway-model.js";

const family = "d".repeat(64);
test("private save keeps references without temporary art; public board and oversized saves cannot leak them", () => {
  const itemRef = { setRef: crypto.randomUUID(), index: 0 };
  const card = { title: "Bridge", itemRef, artUrl: "https://example.invalid/temporary" };
  const board = createPathwayBoard();
  board.pathways.a = { ingredients: [card] };
  const source = snapshotForWire({ questId: "example", board, play: {
    aiDeals: createDealState().snapshot(), workbench: { hmwBrief: "Cross?", hmwBriefRef: itemRef },
  } });
  const saved = parseRunStateBody(source);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.state.board.pathways.a.ingredients[0].itemRef, itemRef);
  assert.deepEqual(saved.state.play.workbench.hmwBriefRef, itemRef);
  assert.doesNotMatch(JSON.stringify(source), /temporary/);
  assert.doesNotMatch(JSON.stringify(boardForWire(saved.state.board)), /itemRef|temporary/);
  for (const ch of ["a", "雪"]) {
    source.board.padding = ch.repeat(Math.floor(RUN_STATE_MAX_BYTES / Buffer.byteLength(ch)));
    assert.equal(parseRunStateBody(source).error, "too_large");
    source.board.padding = source.board.padding.slice(2000);
    assert.ok(parseRunStateBody(source).ok);
  }
});
const options = { operation: "idea-sparks", selection: { focusTechId: "drones", techIds: [] } };
function delivery(page) {
  const setRef = crypto.randomUUID();
  return { ideas: [{ title: "A" }], content: { v: 1, family, setRef, page, items: [{ slot: 0, itemRef: { setRef, index: 0 } }] } };
}

test("duplicate clicks join; only explicit More advances, even after Continue", async () => {
  const calls = [];
  const request = async input => { calls.push(input); return delivery(input.intent === "more" ? 2 : 1); };
  const deals = createDealState();
  const [a,b] = await Promise.all([deals.send(options, request), deals.send(options, request)]);
  assert.equal(a, b);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].intent, "open");
  const next = await deals.send({ ...options, more: true }, request);
  assert.equal(calls[1].previousSetRef, a.content.setRef);
  assert.equal(calls[1].intent, "more");
  const play = sanitizePlay({ aiDeals: deals.snapshot() });
  const restored = createDealState(applyContinueSnapshot({}, { play }).play.aiDeals);
  assert.equal(restored.run, deals.run);
  await restored.send(options, async input => {
    assert.equal(input.intent, "resume");
    assert.equal(input.previousSetRef, next.content.setRef);
    return next;
  });
  assert.deepEqual(restored.snapshot(), deals.snapshot());
});

test("lost reply, stale selection and wrong item order never advance; seats don't share progress", async () => {
  const deals = createDealState();
  const first = await deals.send(options, async () => delivery(1));
  await assert.rejects(deals.send({ ...options, more: true }, async () => { throw new Error("lost"); }));
  await assert.rejects(deals.send({ ...options, more: true }, async input => {
    assert.equal(input.previousSetRef, first.content.setRef);
    const bad = delivery(2); bad.content.items[0].slot = 4; return bad;
  }));
  await deals.send({ ...options, seat: 2 }, async input => { assert.equal(input.intent, "open"); return delivery(1); });
  assert.equal(deals.snapshot().series.length, 2);
  await assert.rejects(deals.send({ ...options, more: true }, async () => delivery(2), () => false));
  assert.equal(deals.snapshot().series[0].page, 1);
});

test("a long game never evicts an earlier purchased page when a new technology is explored", async () => {
  const state = createDealState();
  await state.send(options, async () => delivery(1));
  const next = await state.send({ ...options, more: true }, async () => delivery(2));
  for (let i = 0; i < 100; i++) {
    await state.send({ operation: "idea-sparks", selection: { focusTechId: `branch-${i}` } }, async () => delivery(1));
  }
  const restored = createDealState(sanitizePlay({ aiDeals: state.snapshot() }).aiDeals);
  await restored.send(options, async input => {
    assert.equal(input.intent, "resume");
    assert.equal(input.previousSetRef, next.content.setRef);
    return next;
  });
});

test("save allowlist keeps only bounded opaque references", () => {
  const run = crypto.randomUUID(), setRef = crypto.randomUUID();
  const row = { key: "a".repeat(64), family, page: 1, setRef };
  const overflow = { run, series: Array(2049).fill(row) };
  assert.equal(parseRunStateBody({ questId: "example", play: { aiDeals: overflow } }).error, "too_large");
  const state = sanitizeDealState({ run, permit: "secret", series: [{ ...row, prompt: "private" }, { ...row, setRef: "bad" }] });
  assert.deepEqual(state, { run, series: [row] });
  assert.equal(sanitizeDealState({ run: "bad" }), null);
});
