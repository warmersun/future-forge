// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { maintainCache } from "./ai-cache-maintenance.mjs";

const script = fileURLToPath(new URL("./ai-cache-maintenance.mjs", import.meta.url));
const scope = "a".repeat(64);
const attempt = "00000000-0000-4000-8000-000000000001";
const key = digest => `v1/${scope}/${attempt}/${digest.repeat(64)}.webp`;

function database(...replies) {
  const calls = [];
  return { calls, async query(sql, values) {
    calls.push([sql.replace(/\s+/g, " ").trim(), values]);
    const result = replies.shift();
    if (result instanceof Error) throw result;
    return result ?? { rows: [] };
  } };
}

test("help, invalid options and missing configuration never print raw arguments or driver errors", () => {
  for (const [args, status] of [[["--help"], 0], [["counts"], 1], [["block", "--scope", "private-input", "--confirm"], 1]]) {
    const child = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: {} });
    assert.equal(child.status, status);
    assert.doesNotMatch(child.stderr + child.stdout, /private-input|at file:|postgres:\/\//);
    assert.match(child.stdout + child.stderr, /maintenance|DATABASE_URL/);
  }
});

test("reject absent, abbreviated, duplicate, wildcard and unconfirmed scopes before any query", async () => {
  const db = database();
  for (const args of [[], ["delete"], ["counts", "--confirm"], ["block", "--confirm"], ["block", "--scope", scope],
    ["block", "--scope", scope, "--scope", scope, "--confirm"], ["block", "--scope", scope, "--confirm", "false"],
    ...["", "*", "abc", scope.toUpperCase(), `${scope}'`, `${scope}\n`].map(s => ["block", "--scope", s, "--confirm"])]) {
    await assert.rejects(maintainCache(args, { db }));
  }
  assert.equal(db.calls.length, 0);
});

test("repair restores only confirmed missing, byte-identical art; neither outages nor mismatches can write", async () => {
  const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } }).png().toBuffer();
  const digest = createHash("sha256").update(bytes).digest("hex");
  const objectKey = `v1/${scope}/${attempt}/${digest}.png`;
  const row = { slot: scope, digest, objectKey, mime: "image/png", bytes: bytes.length, attemptId: attempt };
  const args = ["repair", "--version", attempt, "--confirm"];
  let object, outage = false, writes = 0;
  const s3 = { async send({ input }) {
    assert.equal(input.Key, objectKey);
    assert.equal(input.Bucket, "ai-cache");
    if (input.Body) {
      assert.equal(input.IfNoneMatch, "*");
      writes++;
      object = input.Body;
    } else if (outage || !object) throw Object.assign(new Error(), { name: outage ? "Timeout" : "NoSuchKey" });
    return { ContentType: row.mime, ContentLength: bytes.length, Body: [object] };
  } };
  const run = (data, records = [row]) => maintainCache(args, { db: database({ rows: records }), s3, input: [data] });
  await assert.rejects(maintainCache(args.slice(0, -1), { db: database(), s3 }));
  await assert.rejects(run(bytes, []));
  await assert.rejects(run(Buffer.alloc(bytes.length)));
  await assert.rejects(run(Buffer.concat([bytes, bytes])));
  outage = true;
  await assert.rejects(run(bytes));
  assert.equal(writes, 0);
  outage = false;
  assert.deepEqual(await run(bytes), { restored: true });
  assert.deepEqual(object, bytes);
  assert.deepEqual(await run(bytes), { restored: false });
  object = Buffer.alloc(bytes.length);
  await assert.rejects(run(bytes));
  assert.equal(writes, 1);
});

test("block locks the exact scope and verifies all versions before committing; no deletion or ledger change", async () => {
  const db = database(null, null, { rowCount: 2 }, { rows: [{ versions: "3", unblocked: "0" }] });
  assert.deepEqual(await maintainCache(["block", "--scope", scope, "--confirm"], { db }), { newlyBlocked: 2, versions: "3" });
  const sql = db.calls.map(([text]) => text);
  assert.equal(sql[0], "BEGIN");
  assert.match(sql[1], /ai_cache_slots .*quest_scope\s*=\s*\$1 .*FOR UPDATE/i);
  assert.match(sql[2], /UPDATE ai_cache_versions .*SET blocked_at\s*=\s*clock_timestamp\(\).*s\.slot_key\s*=\s*v\.slot_key.*blocked_at IS NULL/i);
  assert.match(sql[3], /count\(\*\).*blocked_at IS NULL/i);
  for (const [text, params] of db.calls.slice(1, 4)) {
    assert.match(text, /quest_scope\s*=\s*\$1/);
    assert.deepEqual(params, [scope]);
    assert.ok(!text.includes(scope));
  }
  assert.equal(sql.at(-1), "COMMIT");
  assert.doesNotMatch(sql.join(" "), /DELETE|TRUNCATE|DROP|ai_usage_period|ai_cache_receipts/i);
});

test("block rolls back on error or incomplete verification and is idempotent", async () => {
  for (const verification of [new Error("db failure"), { rows: [{ versions: "2", unblocked: "1" }] }]) {
    const db = database(null, null, { rowCount: 1 }, verification);
    await assert.rejects(maintainCache(["block", "--scope", scope, "--confirm"], { db }));
    assert.equal(db.calls.at(-1)[0], "ROLLBACK");
  }
  const db = database(null, null, { rowCount: 0 }, { rows: [{ versions: "2", unblocked: "0" }] });
  assert.equal((await maintainCache(["block", "--scope", scope, "--confirm"], { db })).newlyBlocked, 0);
});

test("counts and stuck are read-only, scoped and content-free; inspect uncertain and expired work by database time", async () => {
  const db = database({ rows: [{ slots: "4", bytes: "9007199254740993" }] }, { rows: [{ attempt_id: attempt, total: "101" }] });
  const counts = await maintainCache(["counts"], { db });
  assert.equal(counts.bytes, "9007199254740993");
  const stuck = await maintainCache(["stuck", "--scope", scope], { db });
  assert.equal(stuck[0].attempt_id, attempt);
  const [[stats, all], [inspection, selected]] = db.calls;
  assert.deepEqual(all, [null]);
  assert.deepEqual(selected, [scope]);
  for (const sql of [stats, inspection]) {
    assert.match(sql, /quest_scope\s*=\s*\$1/);
    assert.doesNotMatch(sql, /\b(UPDATE|INSERT|DELETE|result_json|reservation_id|clerk_user_id|actor|run_key|object_key)\b/i);
  }
  for (const column of ["ai_cache_slots", "ai_cache_versions", "ai_cache_attempts", "ai_cache_receipts", "byte_count", "blocked_at"]) assert.ok(stats.includes(column));
  for (const token of ["uncertain", "lease_until", "deadline", "clock_timestamp()", "settled_at", "LIMIT 100"]) assert.ok(inspection.includes(token));
});

test("reconcile uses durable settlement, owner and exact receipt units, not transient holds or the top-up balance", async () => {
  const db = database({ rows: [{ wrong_reuse: "1", missing_generation: "2" }] });
  const report = await maintainCache(["reconcile", "--scope", scope], { db });
  assert.equal(report.wrong_reuse, "1");
  const [[sql, params]] = db.calls;
  assert.deepEqual(params, [scope]);
  assert.match(sql, /quest_scope\s*=\s*\$1/);
  assert.match(sql, /settled_points IS DISTINCT FROM v\.original_charge_points/);
  assert.match(sql, /charged_half_points <> v\.original_charge_points::numeric \* 2/);
  assert.match(sql, /charged_half_points <> v\.original_charge_points\b.*wrong_reuse/);
  for (const token of ["ai_cache_attempt_owners", "clerk_user_id", "actor", "run_key", "attempt_id", "missing_generation", "unpublished_settlements", "restored_generations"]) assert.ok(sql.includes(token));
  assert.doesNotMatch(sql, /\b(UPDATE|INSERT|DELETE|ai_usage_period|ai_quota_reservations|result_json|object_key)\b/i);
});

test("orphans lists only private v1 metadata, checks all versions and protects pending work across pages", async () => {
  const db = database({ rows: [{ ord: 1, linked: true, pending: false }, { ord: 2, linked: false, pending: true }] },
    { rows: [{ ord: 1, linked: false, pending: false }] });
  const pages = [
    { Contents: [{ Key: key("b"), Size: 12 }, { Key: key("c"), Size: 30 }], IsTruncated: true, NextContinuationToken: "private-next" },
    { Contents: [{ Key: key("d"), Size: 42 }, { Key: "v1/private-input", Size: 15 }], IsTruncated: false },
  ];
  const s3 = { async send(command, { abortSignal }) {
    assert.ok(command instanceof ListObjectsV2Command);
    assert.equal(command.input.Bucket, "ai-cache");
    assert.equal(command.input.Prefix, "v1/");
    assert.equal(command.input.ContinuationToken, pages.length === 2 ? undefined : "private-next");
    assert.ok(abortSignal instanceof AbortSignal);
    return pages.shift();
  } };
  const report = await maintainCache(["orphans"], { db, s3 });
  assert.deepEqual(report, { listed: 4, linked: 1, pending: 1, unknownFormat: 1, candidates: 1, candidateBytes: 42 });
  assert.equal(pages.length, 0);
  assert.equal(db.calls.length, 2);
  for (const [sql, params] of db.calls) {
    assert.match(sql, /ai_cache_versions .*object_key/);
    assert.match(sql, /ai_cache_attempts .*attempt_id/);
    assert.match(sql, /uncertain/);
    assert.doesNotMatch(sql, /DELETE|UPDATE|INSERT|blocked_at|retired_at|current_version_id/i);
    assert.doesNotMatch(JSON.stringify(params), /private-input/);
  }
});

test("orphans refuses incomplete storage listings and missing database classifications", async () => {
  for (const page of [{ IsTruncated: true }, { IsTruncated: false, Contents: [{ Key: key("e"), Size: 1 }] }]) {
    await assert.rejects(maintainCache(["orphans"], { db: database(), s3: { send: async () => page } }));
  }
});
