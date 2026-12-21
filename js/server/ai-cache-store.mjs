// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import { randomUUID, createHash } from "node:crypto";
import { normalizeClerkUserId } from "./clerk-id.mjs";
import { TOPUP_PERIOD_START, quotaBalance } from "./ai-quota.mjs";
import { validCacheResult } from "./ai-cache-client.mjs";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const isHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const isId = value => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const isText = value => typeof value === "string" && !!value.trim() && !value.includes("\0");
const isRecord = obj => !!obj && typeof obj === "object" && !Array.isArray(obj);
const isDistinct = arr => new Set(arr).size === arr.length;
const unavailable = () => ({ state: "unavailable" });

class CacheError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
function valid(ok) { if (!ok) throw new CacheError(400, "cache_invalid"); }
function current(ok) { if (!ok) throw new CacheError(409, "cache_stale"); }
function points(value) {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  current(Number.isSafeInteger(value) && value >= 0);
  return value;
}

function identity(input) {
  const i = { ...input };
  valid(typeof i.userId === "string" && normalizeClerkUserId(i.userId) === i.userId &&
    isHash(i.scope) && isHash(i.actor) && isHash(i.runKey));
  return i;
}

function descriptor(input) {
  const i = identity(input);
  const { operation, position, intent, previousSetRef } = i;
  const image = operation === "card-art" || operation === "briefing-still";
  const solo = operation === "wish-match" || operation === "wish-sparks";
  const competitive = operation === "idea-sparks" || ["seed", "discover", "define", "sit", "scamper"]
    .some(method => operation === `workbench-lens/${method}`);
  valid(isHash(i.family) && i.kind === (image ? "image" : "text") && Number.isInteger(position));
  valid(competitive ? position >= 1 && position <= 6 : solo ? position === 1 :
    (image || operation === "fill-quest-summary" || operation === "assess-feasibility") && position === 0);
  valid(intent === "open" ? previousSetRef == null :
    (intent === "resume" || (competitive && intent === "more")) && isId(previousSetRef));
  valid(i.readOnly === undefined || typeof i.readOnly === "boolean");
  valid(i.slot === undefined || isHash(i.slot));
  return i;
}

function attempt(input) {
  const i = descriptor(input);
  valid(isHash(i.slot) && isId(i.attemptId) && !i.readOnly && i.intent !== "resume");
  return i;
}

function textItems(operation, result) {
  valid(validCacheResult(operation, result));
  return result.wishes || result.cards || result.ideas || [];
}

function publication(input) {
  const i = attempt(input);
  valid(isId(i.reservationId));
  let data;
  try { data = structuredClone({ result: i.result, titles: i.titles, fingerprints: i.fingerprints, parents: i.parents }); }
  catch { valid(false); }
  const { result, fingerprints, parents, titles } = data;
  valid(isRecord(result) && Array.isArray(parents) && parents.length <= 12 && parents.every(isId) && isDistinct(parents));
  valid(Array.isArray(fingerprints) && fingerprints.every(isHash) && isDistinct(fingerprints));
  valid(Array.isArray(titles) && titles.every(t => isText(t) && Buffer.byteLength(t) <= 2048));
  valid(Buffer.byteLength(JSON.stringify(data)) <= 131072);
  const items = i.kind === "image" ? [] : textItems(i.operation, result);
  valid(fingerprints.length === items.length && titles.length === items.length);
  if (i.kind === "image") {
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[result.mime];
    valid(Object.keys(result).length === 4 && typeof ext === "string" && isHash(result.digest) &&
      result.objectKey === `v1/${i.slot}/${i.attemptId}/${result.digest}.${ext}` &&
      Number.isInteger(result.bytes) && result.bytes > 0 && result.bytes <= 5242880);
  }
  return { ...i, ...data, items, publicationDigest: digest(data) };
}

async function transaction(pool, fn) {
  let cx, broken = false;
  try {
    cx = await pool.connect();
    await cx.query("BEGIN");
    const result = await fn(cx);
    await cx.query("COMMIT");
    return result;
  } catch (error) {
    if (cx) try { await cx.query("ROLLBACK"); } catch { broken = true; }
    if (error instanceof CacheError) throw error;
    throw new CacheError(503, "cache_unavailable");
  } finally { cx?.release(broken); }
}

async function lockPayer(cx, i) {
  await cx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [i.userId]);
}

function match(row, i) {
  current(row && row.quest_scope === i.scope && row.operation === i.operation && row.kind === i.kind &&
    row.position === i.position && row.family_key === i.family && row.recipe_version === 1);
}

// Each edge is added with a fresh child, so ancestry is acyclic. Lock all
// versions in UUID order; a concurrent safety block must serialize with the
// check and the purchase/publication. Never return another actor's receipt.
async function lineage(cx, i, refs, { unpaidRoot = false, resume = false, asParents = false } = {}) {
  if (!refs.length) return [];
  const { rows } = await cx.query(`WITH RECURSIVE ancestors(id, depth) AS (
      SELECT unnest($1::uuid[]), 0 UNION
      SELECT d.parent_version_id, a.depth + 1 FROM ancestors a
        JOIN ai_cache_dependencies d ON d.child_version_id = a.id WHERE a.depth < 8
    ) SELECT v.version_id, v.slot_key, v.original_charge_points, v.blocked_at, v.retired_at,
      v.result_schema, v.pricing_version, s.quest_scope, s.current_version_id, s.family_key,
      s.position, s.page, s.kind, s.operation, s.recipe_version, a.depth,
      r.version_id AS purchased, r.charged_half_points, r.attempt_id AS producer,
      to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS receipt_day
    FROM ancestors a JOIN ai_cache_versions v ON v.version_id = a.id
    JOIN ai_cache_slots s ON s.slot_key = v.slot_key
    LEFT JOIN ai_cache_receipts r ON r.slot_key = v.slot_key AND r.clerk_user_id = $2 AND r.run_key = $3 AND r.actor = $4
    ORDER BY v.version_id FOR SHARE OF v`, [refs, i.userId, i.runKey, i.actor]);
  const roots = rows.filter(r => r.depth === 0);
  current(roots.length === refs.length && rows.every(r => r.depth + Number(asParents) < 8 && r.quest_scope === i.scope &&
    !r.blocked_at && (resume || (!r.retired_at && r.current_version_id === r.version_id)) &&
    r.result_schema === 1 && r.pricing_version === 1 && r.recipe_version === 1 &&
    (r.purchased === r.version_id || (!r.purchased && unpaidRoot && !r.depth))));
  return roots;
}

async function target(cx, i) {
  let page = 1;
  if (i.intent !== "open") {
    const [prior] = await lineage(cx, i, [i.previousSetRef], { resume: i.intent === "resume" });
    match(prior, i);
    page = prior.page + (i.intent === "more" ? 1 : 0);
    current(page <= 2147483647);
  }
  const slot = digest([1, i.family, i.position, page]);
  current(!i.slot || i.slot === slot);
  return { slot, page };
}

function ready(row) {
  return { state: "ready", slot: row.slot_key, page: row.page, setRef: row.version_id,
    originalChargePoints: points(row.original_charge_points) };
}

async function payload(cx, row) {
  const { rows: [v] } = await cx.query(`SELECT result_json, object_key, mime, byte_count, content_digest
    FROM ai_cache_versions WHERE version_id = $1`, [row.version_id]);
  if (row.kind === "text") {
    // Reject malformed/legacy content before, not after, committing a debit.
    current(validCacheResult(row.operation, v?.result_json));
    return v.result_json;
  }
  current(v?.object_key);
  return { objectKey: v.object_key, mime: v.mime, bytes: v.byte_count, digest: v.content_digest };
}

function delivery(row, result, chargedHalfPoints, replay) {
  return { state: "ready", slot: row.slot_key, page: row.page, setRef: row.version_id, result, chargedHalfPoints, replay };
}

async function lookup(cx, i, canFill) {
  const { slot, page } = await target(cx, i);
  if (i.intent === "resume") {
    const [row] = await lineage(cx, i, [i.previousSetRef], { resume: true });
    return ready(row);
  }
  if (canFill) await cx.query(`INSERT INTO ai_cache_slots
    (slot_key, family_key, quest_scope, operation, kind, position, page)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
  [slot, i.family, i.scope, i.operation, i.kind, i.position, page]);
  const { rows: [s] } = await cx.query(`SELECT s.*, s.retry_after > clock_timestamp() AS cooling,
      LEAST(s.lease_until, a.deadline) > clock_timestamp() AS live, a.status
    FROM ai_cache_slots s LEFT JOIN ai_cache_attempts a ON a.attempt_id = s.attempt_id
    WHERE s.slot_key = $1 ${canFill ? "FOR UPDATE OF s" : ""}`, [slot]);
  if (!s) return unavailable();
  match(s, i);
  current(s.page === page);
  if (s.state === "ready") {
    try {
      const [row] = await lineage(cx, i, [s.current_version_id], { unpaidRoot: true });
      return ready(row);
    } catch (error) {
      if (error instanceof CacheError && error.status === 409) return unavailable();
      throw error;
    }
  }
  if (s.state === "generating" && s.live) return { state: "pending", slot, page };
  // A different player waiting on a now-private fill gets a genuine miss.
  // Do not turn a concurrent request from the same buyer into a second debit.
  if (!canFill && i.slot && s.state === "empty") {
    const own = await cx.query(`SELECT 1 FROM ai_cache_attempts a JOIN ai_cache_attempt_owners o USING (attempt_id)
      WHERE a.slot_key=$1 AND a.status='private' AND o.clerk_user_id=$2 AND o.run_key=$3 AND o.actor=$4 LIMIT 1`,
    [slot, i.userId, i.runKey, i.actor]);
    if (!own.rowCount) return { state: "vacant", slot, page };
  }
  if (!canFill || s.cooling) return unavailable();
  if (s.state === "generating" || s.state === "uncertain") {
    // Recovery ends this request. Only a later claim can start a new fill.
    if (await recoverUnpublished(cx, { slot, attemptId: s.attempt_id, kind: i.kind })) return unavailable();
    if (s.state === "uncertain") return unavailable();
    // Read the attempt in a fresh statement after locking the slot: dispatch
    // may have committed while this claim waited for that same row lock.
    const expired = await cx.query(`UPDATE ai_cache_attempts SET status = CASE WHEN dispatched_at IS NULL
      THEN 'expired' ELSE 'uncertain' END WHERE attempt_id=$1 RETURNING status`, [s.attempt_id]);
    if (expired.rows[0].status === "uncertain") {
      await cx.query(`UPDATE ai_cache_slots SET state='uncertain', lease_until=NULL,
        updated_at=clock_timestamp() WHERE slot_key=$1`, [slot]);
      return unavailable();
    }
  }
  const attemptId = randomUUID();
  await cx.query(`INSERT INTO ai_cache_attempts (attempt_id, slot_key, status, deadline)
    VALUES ($1,$2,'claimed',clock_timestamp() + interval '3 minutes')`, [attemptId, slot]);
  await cx.query(`INSERT INTO ai_cache_attempt_owners (attempt_id, clerk_user_id, run_key, actor)
    VALUES ($1,$2,$3,$4)`, [attemptId, i.userId, i.runKey, i.actor]);
  await cx.query(`UPDATE ai_cache_slots SET state='generating', attempt_id=$2,
    lease_until=clock_timestamp() + interval '60 seconds', retry_after=NULL,
    updated_at=clock_timestamp() WHERE slot_key=$1`, [slot, attemptId]);
  const avoidTitles = [];
  if (i.position) {
    const { rows } = await cx.query(`SELECT v.version_id, it.title FROM ai_cache_slots s
      JOIN ai_cache_versions v ON v.version_id = s.current_version_id
      JOIN ai_cache_items it ON it.version_id = v.version_id
      WHERE s.family_key=$1 AND s.quest_scope=$2 AND s.operation=$3 AND s.state='ready'
        AND v.blocked_at IS NULL AND v.retired_at IS NULL
      ORDER BY (s.position=$4 AND s.page=$5-1) DESC, (s.page=$5) DESC, v.created_at DESC, it.ordinal LIMIT 24`,
    [i.family, i.scope, i.operation, i.position, page]);
    // Exclusions are internal prompt hints, never a delivery. Do not include
    // even a title from a family with an unavailable or unowned ancestor.
    const refs = [...new Set(rows.map(r => r.version_id))];
    if (refs.length) {
      try {
        await lineage(cx, i, refs, { unpaidRoot: true });
        avoidTitles.push(...rows.map(r => r.title));
      } catch (error) { if (!(error instanceof CacheError)) throw error; }
    }
  }
  return { state: "owner", slot, page, attemptId, avoidTitles };
}

// Clock checks use database time *after* taking the slot lock. No model or
// object storage work happens on this connection.
async function lockAttempt(cx, i, { replay = false, failure = false, finish = false } = {}) {
  const { rows: [s] } = await cx.query(`SELECT * FROM ai_cache_slots WHERE slot_key=$1 FOR UPDATE`, [i.slot]);
  match(s, i);
  const { rows: [a] } = await cx.query(`SELECT a.*, a.deadline > clock_timestamp() AND s.lease_until > clock_timestamp() AS live
    FROM ai_cache_attempts a JOIN ai_cache_attempt_owners o USING (attempt_id)
    JOIN ai_cache_slots s ON s.slot_key=a.slot_key
    WHERE a.attempt_id=$1 AND a.slot_key=$2 AND o.clerk_user_id=$3 AND o.run_key=$4 AND o.actor=$5
    FOR UPDATE OF a`, [i.attemptId, i.slot, i.userId, i.runKey, i.actor]);
  // A late failure may close its own dispatched attempt, never extend it or
  // touch a replacement. Publication and renewal still require a live lease.
  current(a && ((s.state === "generating" && s.attempt_id === i.attemptId && (a.live || (failure && a.dispatched_at))) ||
    (finish && a.status === "private") || (replay && s.state === "ready" && a.status === "published")));
  return { s, a };
}

async function release(cx, i, status) {
  const uncertain = status === "uncertain";
  await cx.query(`UPDATE ai_cache_attempts SET status=$2 WHERE attempt_id=$1`, [i.attemptId, status]);
  const changed = await cx.query(`UPDATE ai_cache_slots SET state=CASE WHEN $3 THEN 'uncertain' ELSE 'cooldown' END,
    attempt_id=CASE WHEN $3 THEN attempt_id END, lease_until=NULL,
    retry_after=CASE WHEN NOT $3 THEN clock_timestamp() + interval '15 seconds' END, updated_at=clock_timestamp()
    WHERE slot_key=$1 AND attempt_id=$2 AND state IN ('generating','uncertain') AND current_version_id IS NULL`,
  [i.slot, i.attemptId, uncertain]);
  current(changed.rowCount === 1);
}

// Caller holds the slot lock, serializing recovery with publication and other
// claims. The claim may be from a different player: only credit the producer.
async function recoverUnpublished(cx, i) {
  const { rows: [a] } = await cx.query(`SELECT a.settled_at, a.settled_points, o.clerk_user_id,
      EXISTS (SELECT 1 FROM ai_quota_reservations q WHERE q.id=a.reservation_id
        AND q.clerk_user_id=o.clerk_user_id AND q.kind=$3 AND q.period_start=$4
        AND q.settled AND NOT q.settlement_verified AND q.settled_points=0) AS released
    FROM ai_cache_attempts a JOIN ai_cache_attempt_owners o USING (attempt_id)
    WHERE a.slot_key=$1 AND a.attempt_id=$2 AND a.status IN ('dispatched','uncertain')
      AND a.dispatched_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ai_cache_versions v WHERE v.attempt_id=a.attempt_id)
      AND NOT EXISTS (SELECT 1 FROM ai_cache_receipts r WHERE r.attempt_id=a.attempt_id)`,
  [i.slot, i.attemptId, i.kind, TOPUP_PERIOD_START]);
  if (!a || (!a.settled_at && !a.released)) return false;
  if (a.settled_at) {
    // Dispatch locks payer before slot. Never wait in reverse order on a
    // recovering claim; contention leaves the attempt intact for a later try.
    const lock = await cx.query("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked", [a.clerk_user_id]);
    if (!lock.rows[0].locked) throw new CacheError(503, "cache_unavailable");
    // Top-ups fold previous spend into the new budget. Return any remainder
    // there, preserving holds, fractional charges and the last top-up date.
    const refund = await cx.query(`UPDATE ai_usage_period SET spent_points=GREATEST(0,spent_points-$3),
        budget_points=budget_points+GREATEST(0,$3-spent_points)
      WHERE clerk_user_id=$1 AND period_start=$2 RETURNING budget_points`,
    [a.clerk_user_id, TOPUP_PERIOD_START, points(a.settled_points)]);
    current(refund.rowCount === 1);
    points(points(refund.rows[0].budget_points) * 2);
  }
  // Retain the verified price as evidence. Expired + settled means restored.
  await release(cx, i, a.settled_at ? "expired" : "failed");
  return true;
}

async function receipt(cx, i, setRef, half, producer = null) {
  await cx.query(`INSERT INTO ai_cache_receipts (clerk_user_id, run_key, actor, slot_key, version_id,
    charge_type, charged_half_points, attempt_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
  [i.userId, i.runKey, i.actor, i.slot, setRef, producer ? "generation" : "reuse", half, producer]);
}

async function purchase(cx, i, peek) {
  if (!peek) await lockPayer(cx, i);
  await target(cx, i);
  const resume = i.intent === "resume";
  const [row] = await lineage(cx, i, [i.setRef], { unpaidRoot: !resume, resume });
  match(row, i);
  current(row.slot_key === i.slot && (!resume || i.previousSetRef === i.setRef));
  const result = await payload(cx, row);
  if (peek) return { result };
  if (row.purchased) return delivery(row, result, points(row.charged_half_points), true);

  // One half of N whole points is exactly N half-points. Carry the low bit
  // into the same ledger row used by holds, settlements and top-ups.
  const half = points(row.original_charge_points);
  const { rows: [ledger] } = await cx.query(`SELECT budget_points, spent_points, held_points, spent_half
    FROM ai_usage_period WHERE clerk_user_id=$1 AND period_start=$2 FOR UPDATE`, [i.userId, TOPUP_PERIOD_START]);
  if (!ledger) throw new CacheError(402, "subscription_required");
  if (quotaBalance(ledger).remaining * 2 < half) throw new CacheError(429, "quota_spent");
  const combined = points(ledger.spent_half) + half;
  await cx.query(`UPDATE ai_usage_period SET spent_points=spent_points+$3, spent_half=$4
    WHERE clerk_user_id=$1 AND period_start=$2`, [i.userId, TOPUP_PERIOD_START, Math.floor(combined / 2), combined % 2]);
  await receipt(cx, i, i.setRef, half);
  return delivery(row, result, half, false);
}

async function verifyParents(cx, i) {
  const parents = await lineage(cx, i, i.parents, { asParents: true });
  if (i.operation === "wish-match") {
    current(parents.length === 1 && parents[0].operation === "wish-sparks");
  } else if (i.operation === "card-art" || i.operation === "assess-feasibility") {
    const allowed = ["wish-match", "workbench-lens/seed", "workbench-lens/sit", "workbench-lens/scamper"];
    if (i.operation === "card-art") allowed.push("idea-sparks");
    current(parents.length === 1 && allowed.includes(parents[0].operation));
  } else if (i.operation.startsWith("workbench-lens/")) {
    const method = i.operation.split("/")[1];
    const clues = parents.filter(p => p.operation === "workbench-lens/discover").length;
    const briefs = parents.filter(p => p.operation === "workbench-lens/define").length;
    const seeds = parents.filter(p => ["workbench-lens/seed", "workbench-lens/sit", "workbench-lens/scamper"].includes(p.operation)).length;
    // A synthesized authored brief uses Discover directly; an AI brief is
    // already linked to its own clues. A remix always needs one solution.
    current(clues + briefs + seeds === parents.length && clues <= 6 && briefs <= 1 && !(clues && briefs));
    current(method !== "discover" || !parents.length);
    current(method !== "define" || !briefs);
    current(seeds === (["sit", "scamper"].includes(method) ? 1 : 0));
  } else current(!parents.length);
}

async function publish(cx, i) {
  await lockPayer(cx, i);
  const { s, a } = await lockAttempt(cx, i, { replay: true });
  current(a.reservation_id === i.reservationId && a.settled_at && a.settled_points != null);
  const price = points(a.settled_points);
  const half = points(price * 2);
  if (a.status === "published") {
    const [row] = await lineage(cx, i, [s.current_version_id]);
    current(row.producer === i.attemptId);
    const same = await cx.query(`SELECT 1 FROM ai_cache_versions WHERE version_id=$1 AND attempt_id=$2
      AND publication_digest=$3`, [row.version_id, i.attemptId, i.publicationDigest]);
    current(same.rowCount === 1);
    return delivery(row, await payload(cx, row), half, true);
  }
  current(a.status === "dispatched");
  await target(cx, i);
  await verifyParents(cx, i);
  const version = randomUUID();
  const image = i.kind === "image";
  const body = image ? null : JSON.stringify(i.result);
  await cx.query("SAVEPOINT candidate");
  await cx.query(`INSERT INTO ai_cache_versions (version_id,slot_key,attempt_id,result_json,object_key,mime,
    byte_count,content_digest,publication_digest,original_charge_points) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [version, i.slot, i.attemptId, body, i.result.objectKey, i.result.mime, image ? i.result.bytes : Buffer.byteLength(body),
    image ? i.result.digest : digest(i.result), i.publicationDigest, price]);
  if (i.items.length) {
    // Insert in the same order for all contenders. Roll back even the
    // nonconflicting fingerprints before committing the loser's cooldown.
    const inserted = await cx.query(`INSERT INTO ai_cache_exclusions (family_key, normalized_item_digest, version_id)
      SELECT $1, fingerprint, $2 FROM unnest($3::text[]) AS fingerprint ORDER BY fingerprint
      ON CONFLICT DO NOTHING`, [i.family, version, i.fingerprints]);
    if (inserted.rowCount !== i.items.length) {
      await cx.query("ROLLBACK TO SAVEPOINT candidate");
      current(await recoverUnpublished(cx, i));
      return null;
    }
    await cx.query(`INSERT INTO ai_cache_items (version_id, ordinal, item_digest, title)
      SELECT $1, n-1, item, title FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS x(item,title,n)`,
    [version, i.items.map(digest), i.titles]);
  }
  if (i.parents.length) await cx.query(`INSERT INTO ai_cache_dependencies (child_version_id, parent_version_id)
    SELECT $1, unnest($2::uuid[])`, [version, i.parents]);
  await receipt(cx, i, version, half, i.attemptId);
  const changed = await cx.query(`UPDATE ai_cache_slots SET state='ready', current_version_id=$3,
    lease_until=NULL, attempt_id=NULL, updated_at=clock_timestamp()
    WHERE slot_key=$1 AND attempt_id=$2 AND state='generating' AND lease_until>clock_timestamp()
      AND EXISTS (SELECT 1 FROM ai_cache_attempts WHERE attempt_id=$2 AND deadline>clock_timestamp())`,
  [i.slot, i.attemptId, version]);
  current(changed.rowCount === 1);
  await cx.query("UPDATE ai_cache_attempts SET status='published' WHERE attempt_id=$1", [i.attemptId]);
  return delivery({ ...s, version_id: version }, i.result, half, false);
}

export function createAiCacheStore(pool) {
  return {
    async status(input) {
      const i = descriptor(input);
      return transaction(pool, cx => lookup(cx, i, false));
    },
    async claim(input) {
      const i = descriptor(input);
      return transaction(pool, cx => lookup(cx, i, !i.readOnly));
    },
    async dispatch(input) {
      const i = attempt(input);
      valid(isId(i.reservationId));
      return transaction(pool, async cx => {
        await lockPayer(cx, i);
        const { a } = await lockAttempt(cx, i);
        current(a.status === "claimed");
        const hold = await cx.query(`SELECT 1 FROM ai_quota_reservations WHERE id=$1 AND clerk_user_id=$2
          AND kind=$3 AND period_start=$4 AND NOT settled AND created_at > clock_timestamp()-interval '2 hours'
          AND created_at >= (SELECT created_at FROM ai_cache_attempts WHERE attempt_id=$5) FOR UPDATE`,
        [i.reservationId, i.userId, i.kind, TOPUP_PERIOD_START, i.attemptId]);
        current(hold.rowCount === 1);
        const bound = await cx.query(`UPDATE ai_cache_attempts a SET status='dispatched',
          reservation_id=$2, dispatched_at=clock_timestamp() FROM ai_cache_slots s
          WHERE a.attempt_id=$1 AND s.attempt_id=a.attempt_id AND s.lease_until>clock_timestamp()
          AND a.deadline>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM ai_cache_attempts WHERE reservation_id=$2)`,
        [i.attemptId, i.reservationId]);
        current(bound.rowCount === 1);
        return {};
      });
    },
    async renew(input) {
      const i = attempt(input);
      return transaction(pool, async cx => {
        await lockAttempt(cx, i);
        const changed = await cx.query(`UPDATE ai_cache_slots s SET updated_at=clock_timestamp(),
          lease_until=LEAST(a.deadline,clock_timestamp()+interval '60 seconds') FROM ai_cache_attempts a
          WHERE s.slot_key=$1 AND s.attempt_id=$2 AND a.attempt_id=s.attempt_id AND s.state='generating'
            AND s.lease_until>clock_timestamp() AND a.deadline>clock_timestamp()`, [i.slot, i.attemptId]);
        current(changed.rowCount === 1);
        return {};
      });
    },
    async fail(input) {
      const i = attempt(input);
      valid(i.uncertain === undefined || typeof i.uncertain === "boolean");
      return transaction(pool, async cx => {
        await lockPayer(cx, i);
        const { a } = await lockAttempt(cx, i, { failure: true });
        if (a.dispatched_at && await recoverUnpublished(cx, i)) return {};
        await release(cx, i, i.uncertain || a.dispatched_at ? "uncertain" : "failed");
        return {};
      });
    },
    // Finish the original verified charge without storing or selling the answer.
    // The slot lock arbitrates against late publication and credit recovery.
    async finish(input) {
      const i = attempt(input);
      valid(isId(i.reservationId) && Array.isArray(i.parents) && i.parents.length <= 12 &&
        i.parents.every(isId) && isDistinct(i.parents) && Array.isArray(i.fingerprints) &&
        i.fingerprints.length <= (i.position ? 4 : 0) && i.fingerprints.every(isHash) && isDistinct(i.fingerprints));
      return transaction(pool, async cx => {
        await lockPayer(cx, i);
        const { s, a } = await lockAttempt(cx, i, { replay: true, finish: true });
        current(a.reservation_id === i.reservationId && a.settled_at && a.settled_points != null);
        await target(cx, i);
        await verifyParents(cx, i);
        if (a.status === "published") {
          const [row] = await lineage(cx, i, [s.current_version_id]);
          current(row.producer === i.attemptId);
          return ready(row);
        }
        if (a.status === "private") return { state: "private" };
        current(a.status === "dispatched");
        if (i.fingerprints.length) {
          const inserted = await cx.query(`INSERT INTO ai_cache_exclusions (family_key, normalized_item_digest, private_attempt_id)
            SELECT $1, fingerprint, $2 FROM unnest($3::text[]) AS fingerprint ORDER BY fingerprint
            ON CONFLICT DO NOTHING`, [i.family, i.attemptId, i.fingerprints]);
          if (inserted.rowCount !== i.fingerprints.length) throw new CacheError(409, "cache_collision");
        }
        await cx.query("UPDATE ai_cache_attempts SET status='private' WHERE attempt_id=$1", [i.attemptId]);
        await cx.query(`UPDATE ai_cache_slots SET state='empty', lease_until=NULL, attempt_id=NULL,
          updated_at=clock_timestamp() WHERE slot_key=$1`, [i.slot]);
        return { state: "private" };
      });
    },
    async publish(input) {
      const i = publication(input);
      const result = await transaction(pool, cx => publish(cx, i));
      if (!result) throw new CacheError(409, "cache_collision");
      return result;
    },
    async acquire(input) {
      const i = descriptor(input);
      valid(isId(i.setRef) && isHash(i.slot));
      return transaction(pool, cx => purchase(cx, i, false));
    },
    // Private metadata only. The portal verifies the object outside a DB
    // transaction, then acquire rechecks this exact version and its ancestry.
    async peek(input) {
      const i = descriptor(input);
      valid(i.kind === "image" && isId(i.setRef) && isHash(i.slot));
      return transaction(pool, cx => purchase(cx, i, true));
    },
    async resolve(input) {
      const i = identity(input);
      valid(isId(i.setRef));
      return transaction(pool, async cx => {
        const [row] = await lineage(cx, i, [i.setRef], { resume: true });
        current(row.kind === "text");
        return { setRef: i.setRef, operation: row.operation, page: row.page, result: await payload(cx, row),
          ...(i.operation === "assess-feasibility" ? { receiptDay: row.receipt_day } : {}) };
      });
    },
    async block({ setRef } = {}) {
      valid(isId(setRef));
      return transaction(pool, async cx => {
        const row = await cx.query(`UPDATE ai_cache_versions SET blocked_at=COALESCE(blocked_at,clock_timestamp())
          WHERE version_id=$1`, [setRef]);
        current(row.rowCount === 1);
        return {};
      });
    },
  };
}