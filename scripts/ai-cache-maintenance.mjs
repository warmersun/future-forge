// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
// Operator CLI only. No app startup, implicit migrations or environment-file loading.
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createAiCacheAssets } from "../js/server/ai-cache-assets.mjs";
import pg from "pg";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { cacheHash } from "../js/server/ai-cache-client.mjs";

const usage = `Usage: node scripts/ai-cache-maintenance.mjs
  counts | stuck | reconcile  [--scope <64 lowercase hex characters>]
  orphans                     (private ai-cache bucket, v1/ only)
  block --scope <64 lowercase hex characters> --confirm
  repair --version <uuid> --confirm < exact-backup-file
Requires DATABASE_URL. Only block and repair write; drain the affected scope first.`;

function parse(args) {
  const [action, flag, scope, confirm] = args;
  const scoped = flag === "--scope" && cacheHash(scope);
  if (action === "repair" && args.length === 4 && flag === "--version" && confirm === "--confirm" &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(scope)) return { action, version: scope };
  if (action === "block" && args.length === 4 && scoped && confirm === "--confirm") return { action, scope };
  if (action === "orphans" && args.length === 1) return { action };
  if (["counts", "stuck", "reconcile"].includes(action) && (args.length === 1 || (args.length === 3 && scoped))) {
    return { action, scope: scope ?? null };
  }
  throw new Error(usage);
}

// Independent aggregates avoid multiplying bytes or charges by the number of purchases.
const counts = `WITH slots AS (
    SELECT slot_key, state FROM ai_cache_slots WHERE $1::text IS NULL OR quest_scope = $1
  ), versions AS (
    SELECT count(*) AS versions, count(*) FILTER (WHERE blocked_at IS NOT NULL) AS blocked,
      count(*) FILTER (WHERE retired_at IS NOT NULL) AS retired, coalesce(sum(byte_count), 0) AS bytes
    FROM ai_cache_versions JOIN slots USING (slot_key)
  ), receipts AS (
    SELECT count(*) FILTER (WHERE charge_type = 'generation') AS generations,
      count(*) FILTER (WHERE charge_type = 'reuse') AS reuses,
      coalesce(sum(charged_half_points) FILTER (WHERE charge_type = 'generation'), 0) AS generation_half_points,
      coalesce(sum(charged_half_points) FILTER (WHERE charge_type = 'reuse'), 0) AS reuse_half_points
    FROM ai_cache_receipts JOIN slots USING (slot_key)
  ) SELECT (SELECT count(*) FROM slots) AS slots,
    (SELECT count(*) FROM slots WHERE state = 'ready') AS ready_slots,
    (SELECT count(*) FROM slots WHERE state = 'generating') AS generating,
    (SELECT count(*) FROM slots WHERE state = 'uncertain') AS uncertain,
    (SELECT count(*) FROM slots WHERE state = 'cooldown') AS cooldown,
    (SELECT count(*) FROM ai_cache_attempts JOIN slots USING (slot_key)) AS attempts,
    versions.*, receipts.* FROM versions CROSS JOIN receipts`;

const stuck = `SELECT count(*) OVER () AS total, s.quest_scope, s.kind, a.attempt_id, a.status,
    a.created_at, a.deadline, s.lease_until, a.dispatched_at, a.settled_at
  FROM ai_cache_attempts a JOIN ai_cache_slots s USING (slot_key)
  WHERE ($1::text IS NULL OR s.quest_scope = $1) AND
    (a.status = 'uncertain' OR (a.status IN ('claimed','dispatched') AND
      (s.attempt_id IS DISTINCT FROM a.attempt_id OR s.state <> 'generating' OR
       least(s.lease_until, a.deadline) <= clock_timestamp())))
  ORDER BY a.created_at, a.attempt_id LIMIT 100`;

// The attempt is durable evidence even after reservation cleanup. Account deletion
// cascades private owners and receipts, not versions. Never recreate those records.
const reconcile = `WITH slots AS (
    SELECT slot_key FROM ai_cache_slots WHERE $1::text IS NULL OR quest_scope = $1
  ), producers AS (
    SELECT count(*) FILTER (WHERE v.version_id IS NOT NULL AND
        (a.status <> 'published' OR a.dispatched_at IS NULL OR a.settled_at IS NULL OR
         a.settled_points IS DISTINCT FROM v.original_charge_points)) AS wrong_settlement,
      count(*) FILTER (WHERE a.status = 'published' AND v.version_id IS NULL) AS missing_version,
      count(*) FILTER (WHERE a.settled_at IS NOT NULL AND v.version_id IS NULL AND a.status NOT IN ('expired','private')) AS unpublished_settlements,
      count(*) FILTER (WHERE a.status = 'private') AS private_generations,
      count(*) FILTER (WHERE a.settled_at IS NOT NULL AND v.version_id IS NULL AND a.status = 'expired') AS restored_generations,
      count(*) FILTER (WHERE v.version_id IS NOT NULL AND o.attempt_id IS NULL) AS without_owner,
      count(*) FILTER (WHERE v.version_id IS NOT NULL AND o.attempt_id IS NOT NULL AND r.attempt_id IS NULL) AS missing_generation,
      count(*) FILTER (WHERE r.attempt_id IS NOT NULL AND
        (r.version_id IS DISTINCT FROM v.version_id OR r.clerk_user_id IS DISTINCT FROM o.clerk_user_id OR
         r.run_key IS DISTINCT FROM o.run_key OR r.actor IS DISTINCT FROM o.actor OR
         r.charged_half_points <> v.original_charge_points::numeric * 2)) AS wrong_generation
    FROM ai_cache_attempts a JOIN slots USING (slot_key)
    LEFT JOIN ai_cache_versions v ON v.attempt_id = a.attempt_id
    LEFT JOIN ai_cache_attempt_owners o ON o.attempt_id = a.attempt_id
    LEFT JOIN ai_cache_receipts r ON r.attempt_id = a.attempt_id
  ), consumers AS (
    SELECT count(*) FILTER (WHERE r.charged_half_points <> v.original_charge_points) AS wrong_reuse
    FROM ai_cache_receipts r JOIN slots USING (slot_key)
    JOIN ai_cache_versions v ON v.version_id = r.version_id WHERE r.charge_type = 'reuse'
  ) SELECT producers.*, consumers.* FROM producers CROSS JOIN consumers`;

async function block(db, scope) {
  await db.query("BEGIN");
  try {
    // Follow publish's slot-before-version lock order. A fresh statement then
    // sees any version committed while waiting for the slot lock.
    await db.query(`SELECT count(*) FROM (SELECT slot_key FROM ai_cache_slots
      WHERE quest_scope = $1 ORDER BY slot_key FOR UPDATE) locked`, [scope]);
    const { rowCount } = await db.query(`UPDATE ai_cache_versions v SET blocked_at = clock_timestamp()
      FROM ai_cache_slots s WHERE s.quest_scope = $1 AND s.slot_key = v.slot_key AND v.blocked_at IS NULL`, [scope]);
    const { rows: [check] } = await db.query(`SELECT count(*) AS versions,
      count(*) FILTER (WHERE v.blocked_at IS NULL) AS unblocked
      FROM ai_cache_versions v JOIN ai_cache_slots s USING (slot_key) WHERE s.quest_scope = $1`, [scope]);
    if (!(check.versions > 0) || String(check.unblocked) !== "0") throw new Error("Scope block not verified");
    await db.query("COMMIT");
    return { newlyBlocked: rowCount, versions: check.versions };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

function storage(env) {
  const { AWS_ENDPOINT_URL_S3: endpoint, AWS_REGION: region, AWS_ACCESS_KEY_ID: accessKeyId,
    AWS_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (![endpoint, region, accessKeyId, secretAccessKey].every(v => v?.trim())) throw new Error("Missing storage configuration");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("Invalid endpoint");
  return new S3Client({ endpoint, region, credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true, maxAttempts: 1, followRegionRedirects: false });
}

// Compare one page at a time. Never infer orphans from missing current pointers:
// blocked and retired versions still own their objects. No object bodies are read.
const objectName = /^v1\/([a-f0-9]{64})\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/[a-f0-9]{64}\.(?:jpg|png|webp)$/;
async function orphans(db, s3) {
  const report = { listed: 0, linked: 0, pending: 0, unknownFormat: 0, candidates: 0, candidateBytes: 0 };
  let token;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: "ai-cache", Prefix: "v1/", MaxKeys: 1000,
      ContinuationToken: token }), { abortSignal: AbortSignal.timeout(15000) });
    const keys = [], slots = [], attempts = [], sizes = [];
    for (const { Key, Size } of page.Contents ?? []) {
      report.listed++;
      const match = objectName.exec(Key);
      if (!match) { report.unknownFormat++; continue; }
      if (!Number.isSafeInteger(Size) || Size < 0) throw new Error("Invalid object size");
      keys.push(Key); slots.push(match[1]); attempts.push(match[2]); sizes.push(Size);
    }
    if (keys.length) {
      const { rows } = await db.query(`SELECT obj.ord::int AS ord, v.version_id IS NOT NULL AS linked,
          a.attempt_id IS NOT NULL AS pending
        FROM unnest($1::text[], $2::text[], $3::uuid[]) WITH ORDINALITY AS obj(key, slot, attempt, ord)
        LEFT JOIN ai_cache_versions v ON v.object_key = obj.key
        LEFT JOIN ai_cache_attempts a ON a.attempt_id = obj.attempt AND a.slot_key = obj.slot
          AND a.status IN ('claimed','dispatched','uncertain') ORDER BY obj.ord`, [keys, slots, attempts]);
      if (rows.length !== keys.length) throw new Error("Incomplete object lookup");
      for (const [i, row] of rows.entries()) {
        if (row.ord !== i + 1) throw new Error("Invalid object lookup");
        if (row.linked) report.linked++;
        else if (row.pending) report.pending++;
        else { report.candidates++; report.candidateBytes += sizes[i]; }
      }
    }
    if (page.IsTruncated === false) break;
    if (!page.IsTruncated || !page.NextContinuationToken || page.NextContinuationToken === token) throw new Error("Incomplete listing");
    token = page.NextContinuationToken;
  } while (token);
  return report;
}

// Recovery never changes an immutable version or spends credits. The assets
// adapter verifies the key before GET and uses conditional PUT plus read-back.
async function repair(db, s3, version, input) {
  const { rows: [meta] } = await db.query(`SELECT slot_key AS slot, attempt_id AS "attemptId",
    object_key AS "objectKey", mime, byte_count AS bytes, content_digest AS digest
    FROM ai_cache_versions WHERE version_id = $1 AND object_key IS NOT NULL
      AND blocked_at IS NULL AND retired_at IS NULL`, [version]);
  if (!meta || meta.objectKey.split("/")[2] !== meta.attemptId) throw new Error("Unavailable version");
  const assets = createAiCacheAssets({ s3 });
  try {
    await assets.read(meta);
    return { restored: false };
  } catch (e) {
    if (e.code !== "cache_asset_missing") throw e;
  }
  const bytes = Buffer.alloc(meta.bytes);
  let size = 0;
  for await (const chunk of input) {
    if (size + chunk.length > bytes.length) throw new Error("Oversized backup");
    size += chunk.copy(bytes, size);
  }
  if (size !== bytes.length || createHash("sha256").update(bytes).digest("hex") !== meta.digest) {
    throw new Error("Backup does not match version");
  }
  await assets.write({ slot: meta.slot, attemptId: meta.attemptId,
    imageUrl: `data:${meta.mime};base64,${bytes.toString("base64")}` });
  return { restored: true };
}

export async function maintainCache(args, { db, s3, input = process.stdin }) {
  const { action, scope, version } = parse(args);
  if (action === "repair") return repair(db, s3, version, input);
  if (action === "block") return block(db, scope);
  if (action === "orphans") return orphans(db, s3);
  const { rows } = await db.query({ counts, stuck, reconcile }[action], [scope]);
  return action === "stuck" ? rows : rows[0];
}

async function main(args) {
  if (args.length === 1 && args[0] === "--help") return console.log(usage);
  try { parse(args); } catch { console.error(usage); process.exitCode = 1; return; }
  if (!process.env.DATABASE_URL?.trim()) {
    console.error("DATABASE_URL is required"); process.exitCode = 1; return;
  }
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000, statement_timeout: 60000, lock_timeout: 5000 });
  // The connection can fail while waiting for a storage page. Do not let
  // EventEmitter print a raw idle-client error, or publish a partial report.
  let s3, disconnected = false;
  db.on("error", () => { disconnected = true; });
  try {
    if (["orphans", "repair"].includes(args[0])) s3 = storage(process.env);
    await db.connect();
    const report = await maintainCache(args, { db, s3 });
    if (disconnected) throw new Error("Database disconnected");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    s3?.destroy();
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(() => {
    // Driver/storage errors may contain connection strings, credentials or object names.
    console.error("Cache maintenance failed. Check branch, scope, migrations and permissions; verify counts before retrying.");
    process.exitCode = 1;
  });
}
