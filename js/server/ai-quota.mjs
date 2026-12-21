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

/**
 * Hosted Cloud AI quota. Self-host (cloudAi off) is not metered.
 * Rates are FF_QUOTA_*; the monthly allowance is FF_CLOUD_AI_BUDGET.
 * Rates, holds and settlements are integer points, not dollars. A separate
 * spent_half debit permits half-point balances without changing those units.
 */

import { createHmac } from "node:crypto";
import { timingSafeEqualStr } from "./admin-gate.mjs";
import { normalizeClerkUserId } from "./clerk-id.mjs";
import { jsonHasDuplicateKeys } from "./coinvent-output.mjs";

// JSON.parse alone silently accepts contradictory prices or measurements.
// Validate the raw document on both sides of the billing boundary.
export function parseQuotaJson(raw) {
  try {
    const text = typeof raw === "string" ? raw : new TextDecoder("utf-8", { fatal: true }).decode(raw);
    const data = JSON.parse(text);
    if (data && typeof data === "object" && !Array.isArray(data) && !jsonHasDuplicateKeys(text)) return data;
  } catch { /* do not return parser errors or input */ }
  throw Object.assign(new Error("bad_body"), { status: 400 });
}

export const SUBSCRIPTION_REQUIRED_MESSAGE =
  "Hosted AI requires a Warmer Sun Cloud AI top-up ($20 for 15,000 points).";

export const QUOTA_SPENT_MESSAGE =
  "Your 15,000 AI points are spent. Reset your usage ($20 for 15,000 points) to keep using the AI co-inventor, images, voice, and speech.";

export const QUOTA_UNAVAILABLE_MESSAGE =
  "Could not check the AI usage quota. Try again in a moment.";

/** Tokens or characters per point block. Leftover counts round up to the next block. */
export const QUOTA_BLOCK = 1000;

export const DEFAULT_QUOTA_RATES = {
  textInPerKTok: 2,
  textOutPerKTok: 6,
  image: 20,
  ttsPerKChar: 15,
  voicePerMin: 80,
};

export const DEFAULT_BUDGET_POINTS = 15000;
export const TOPUP_PRICE_USD = 20;
export const TOPUP_PERIOD_START = "1970-01-01T00:00:00.000Z";
const STRIPE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const DEFAULT_STRIPE_TOLERANCE_SEC = 300;
/** Reasoning headroom added on top of the text ceiling. Not the whole deposit. */
export const DEFAULT_TEXT_HOLD_POINTS = 20;
export const DEFAULT_TEXT_MAX_OUT = 8192;
/** Room seats keep a portal-signed grant this long. Entitlement is rechecked at reserve. */
export const QUOTA_GRANT_TTL_MS = 12 * 60 * 60 * 1000;
export const DEFAULT_PLAN_SLUGS = ["content"];
export const DEFAULT_CONTENT_PLAN_SLUGS = ["content"];
export const DEFAULT_VOICE_MAX_MS = 600_000;

const KINDS = new Set(["text", "image", "tts", "voice"]);

/**
 * Non-negative integer. A fraction, negative, or non-numeric value uses fallback.
 * Zero is kept: that rate is free against the quota.
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} env
 * @param {string} key
 * @param {number} fallback
 */
function pointsFromEnv(env, key, fallback) {
  if (env[key] == null || env[key] === "") return fallback;
  const raw = String(env[key]).trim();
  if (!/^\d+$/.test(raw)) return fallback;
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) return fallback;
  return n;
}

/**
 * @param {unknown} count
 * @returns {number}
 */
function startedBlocks(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return 0;
  return Math.ceil(n / QUOTA_BLOCK);
}

/**
 * @param {unknown} rate
 * @returns {number}
 */
function pointsRate(rate) {
  const n = Math.floor(Number(rate) || 0);
  return n > 0 ? n : 0;
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function quotaRatesFromEnv(env = process.env) {
  return {
    textInPerKTok: pointsFromEnv(env, "FF_QUOTA_TEXT_IN_PER_KTOK", DEFAULT_QUOTA_RATES.textInPerKTok),
    textOutPerKTok: pointsFromEnv(env, "FF_QUOTA_TEXT_OUT_PER_KTOK", DEFAULT_QUOTA_RATES.textOutPerKTok),
    image: pointsFromEnv(env, "FF_QUOTA_IMAGE", DEFAULT_QUOTA_RATES.image),
    ttsPerKChar: pointsFromEnv(env, "FF_QUOTA_TTS_PER_KCHAR", DEFAULT_QUOTA_RATES.ttsPerKChar),
    voicePerMin: pointsFromEnv(env, "FF_QUOTA_VOICE_PER_MIN", DEFAULT_QUOTA_RATES.voicePerMin),
  };
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function budgetMicroFromEnv(env = process.env) {
  return pointsFromEnv(env, "FF_CLOUD_AI_BUDGET", DEFAULT_BUDGET_POINTS);
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function textHoldMicroFromEnv(env = process.env) {
  return pointsFromEnv(env, "FF_QUOTA_TEXT_HOLD", DEFAULT_TEXT_HOLD_POINTS);
}

/**
 * Max output tokens priced into a text hold and applied to the provider call.
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function textMaxOutFromEnv(env = process.env) {
  const n = Number(env?.FF_QUOTA_TEXT_MAX_OUT);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return DEFAULT_TEXT_MAX_OUT;
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {string[]}
 */
export function planSlugsFromEnv(env = process.env) {
  return contentPlanSlugsFromEnv(env);
}

/**
 * Paid-catalog plan slugs (default `content`).
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {string[]}
 */
export function contentPlanSlugsFromEnv(env = process.env) {
  const raw = String(env.FF_CONTENT_PLAN_SLUGS ?? "").trim();
  if (!raw) return [...DEFAULT_CONTENT_PLAN_SLUGS];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function voiceMaxMsFromEnv(env = process.env) {
  const n = Number(env.FF_VOICE_MAX_MS);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return DEFAULT_VOICE_MAX_MS;
}

/**
 * Points for one started minute. $0.08 is 80 points.
 * The configured integer is the whole charge.
 * @param {{ voicePerMin?: number }} rates
 */
export function voiceConnectedMinuteMicro(rates) {
  return pointsRate(rates?.voicePerMin);
}

/**
 * @param {number} inputTokens
 * @param {number} outputTokens
 * @param {{ textInPerKTok?: number, textOutPerKTok?: number }} rates
 */
export function quoteTextMicro(inputTokens, outputTokens, rates) {
  return (
    startedBlocks(inputTokens) * pointsRate(rates?.textInPerKTok) +
    startedBlocks(outputTokens) * pointsRate(rates?.textOutPerKTok)
  );
}

/**
 * @param {{ image?: number }} rates
 */
export function quoteImageMicro(rates) {
  return pointsRate(rates?.image);
}

/**
 * @param {number} chars
 * @param {{ ttsPerKChar?: number }} rates
 */
export function quoteTtsMicro(chars, rates) {
  return startedBlocks(chars) * pointsRate(rates?.ttsPerKChar);
}

/**
 * @param {number} durationMs
 * @param {{ voicePerMin?: number }} rates
 */
export function quoteVoiceMicro(durationMs, rates) {
  const ms = Math.max(0, Number(durationMs) || 0);
  if (ms <= 0) return 0;
  return Math.ceil(ms / 60_000) * voiceConnectedMinuteMicro(rates);
}

/**
 * @param {string} kind
 */
export function isQuotaKind(kind) {
  return KINDS.has(String(kind || ""));
}

/**
 * Hold taken before the provider call. Voice depends on remaining budget.
 * @param {string} kind
 * @param {{ remainingMicro?: number, chars?: number, inputTokens?: number, rates: object, env?: object, maxVoiceMs?: number }} opts
 */
export function holdMicroFor(kind, opts) {
  const rates = opts.rates || {};
  const remaining = Math.max(0, Math.floor(Number(opts.remainingMicro) || 0));
  if (kind === "text") {
    const input = Math.max(0, Math.floor(Number(opts.inputTokens) || 0));
    return quoteTextMicro(input, textMaxOutFromEnv(opts.env), rates) + textHoldMicroFromEnv(opts.env);
  }
  if (kind === "image") return quoteImageMicro(rates);
  if (kind === "tts") return quoteTtsMicro(opts.chars, rates);
  if (kind === "voice") {
    const minute = voiceConnectedMinuteMicro(rates);
    if (minute > 0 && remaining < minute) return minute;
    const max = quoteVoiceMicro(opts.maxVoiceMs ?? DEFAULT_VOICE_MAX_MS, rates);
    if (max <= 0) return 0;
    return Math.min(remaining, max);
  }
  return 0;
}

// pg returns BIGINT as strings. Reject values that would lose precision, rather
// than e.g. turning unknown usage into a verified zero-credit settlement.
function ledgerInt(value) {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("invalid_quota_amount");
  return value;
}

/** All balance arithmetic uses checked integer half-points. Missing spent_half
 * means a pre-migration ledger, never a reason to ignore an existing debit. */
export function quotaBalance(row, defaultBudget = 0) {
  const budget = ledgerInt(row.budget_points ?? defaultBudget);
  const spent = ledgerInt(row.spent_points ?? 0);
  const held = ledgerInt(row.held_points ?? 0);
  const fraction = ledgerInt(row.spent_half ?? 0);
  if (fraction > 1) throw new RangeError("invalid_quota_fraction");
  const spentHalf = ledgerInt(spent * 2 + fraction);
  const availableHalf = Math.max(0, ledgerInt(budget * 2) - ledgerInt(spentHalf + held * 2));
  return { budget, spent: spentHalf / 2, held, remaining: availableHalf / 2, whole: Math.floor(availableHalf / 2) };
}

/**
 * What a settle may add to spent. Never more than this hold, and never past the budget
 * once other holds are kept. A missing budget clamps to the hold only.
 * @param {{ actualMicro?: number, heldMicro?: number, budgetMicro?: number|null, spentMicro?: number, spentHalf?: number, heldTotalMicro?: number }} input
 */
export function chargeMicro(input = {}) {
  const actual = Math.max(0, Math.floor(Number(input.actualMicro) || 0));
  const held = Math.max(0, Math.floor(Number(input.heldMicro) || 0));
  const capByBudget = input.budgetMicro != null && input.budgetMicro !== "";
  let room = held;
  if (capByBudget) {
    const budget = Math.max(0, Math.floor(Number(input.budgetMicro) || 0));
    const spent = Math.max(0, Math.floor(Number(input.spentMicro) || 0));
    const heldTotal = Math.max(0, Math.floor(Number(input.heldTotalMicro) || 0));
    const other = Math.max(0, heldTotal - held);
    room = quotaBalance({ budget_points: budget, spent_points: spent, spent_half: input.spentHalf, held_points: other }).whole;
  }
  return Math.min(actual, held, room);
}

/**
 * HMAC grant proving portal saw this user's Clerk JWT. The signing key stays in Neon.
 * @param {string} userId
 * @param {string} secret
 * @param {number} [now]
 */
export function signQuotaGrant(userId, secret, now = Date.now()) {
  const uid = String(userId || "").trim();
  const key = String(secret || "");
  if (!uid || !key) return "";
  const exp = now + QUOTA_GRANT_TTL_MS;
  const body = Buffer.from(JSON.stringify({ u: uid, e: exp })).toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/**
 * @param {string} grant
 * @param {string} secret
 * @param {number} [now]
 * @returns {string|null} clerk user id
 */
export function verifyQuotaGrant(grant, secret, now = Date.now()) {
  const key = String(secret || "");
  const raw = String(grant || "");
  const dot = raw.lastIndexOf(".");
  if (!key || dot <= 0) return null;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = createHmac("sha256", key).update(body).digest("base64url");
  if (!timingSafeEqualStr(sig, expected)) return null;
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const uid = String(parsed?.u || "").trim();
  const exp = Number(parsed?.e);
  if (!uid || !Number.isFinite(exp) || now >= exp) return null;
  return uid;
}

/**
 * Actual charge after the call. `release` settles to 0.
 * @param {string} kind
 * @param {{ release?: boolean, inputTokens?: number, outputTokens?: number, chars?: number, durationMs?: number, bill?: boolean }} measure
 * @param {object} rates
 */
export function settleMicroFor(kind, measure = {}, rates = {}) {
  if (measure.release) return 0;
  if (kind === "text") return quoteTextMicro(measure.inputTokens, measure.outputTokens, rates);
  if (kind === "image") return measure.bill ? quoteImageMicro(rates) : 0;
  if (kind === "tts") return quoteTtsMicro(measure.chars, rates);
  if (kind === "voice") return quoteVoiceMicro(measure.durationMs, rates);
  return 0;
}

/** Only actual, reported work can establish a price. Releases, expired holds
 * and omitted token counts are different from an explicitly measured zero. */
export function verifiedQuotaMeasure(kind, measure) {
  if (!measure || measure.release || measure.retain) return false;
  const known = (value) => Number.isSafeInteger(value) && value >= 0;
  if (kind === "text") return known(measure.inputTokens) && known(measure.outputTokens);
  if (kind === "image") return measure.bill === true;
  if (kind === "tts") return known(measure.chars);
  return kind === "voice" && known(measure.durationMs);
}

export function settlementForReservation(row) {
  if (!row?.settled) throw new Error("unsettled_reservation");
  return { ok: true, idempotent: true, actualMicro: ledgerInt(row.settled_points), verified: row.settlement_verified === true };
}

/** Called under the payer advisory lock. Expiry consumes the hold under the
 * existing policy, but never verifies a price or touches the half-point bit. */
export async function expireQuotaHolds(cx, userId) {
  const stale = await cx.query(
    `UPDATE ai_quota_reservations SET settled = true, settled_points = held_points
     WHERE clerk_user_id = $1 AND settled = false AND created_at < now() - interval '2 hours'
     RETURNING period_start, held_points`, [userId]
  );
  for (const row of stale.rows) await cx.query(
    `UPDATE ai_usage_period SET spent_points = spent_points + $3,
      held_points = GREATEST(0, held_points - $3)
     WHERE clerk_user_id = $1 AND period_start = $2`, [userId, row.period_start, ledgerInt(row.held_points)]
  );
  await cx.query(
    `DELETE FROM ai_quota_reservations WHERE clerk_user_id = $1 AND settled = true
     AND created_at < now() - interval '1 day'`, [userId]
  );
}

/** Serialize with reservations, top-ups and discounted purchases. Do not
 * return the evidence until the debit and its trigger have committed. */
export async function withLockedReservation(pool, id, userId, work) {
  const cx = await pool.connect();
  try {
    await cx.query("BEGIN");
    await cx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [userId]);
    const row = (await cx.query("SELECT * FROM ai_quota_reservations WHERE id = $1 FOR UPDATE", [id])).rows[0];
    let result;
    if (!row) result = { ok: false, status: 404, error: "not_found" };
    else if (row.clerk_user_id !== userId) result = { ok: false, status: 403, error: "quota_forbidden" };
    else result = await work(cx, { ...row, id });
    await cx.query("COMMIT");
    return result;
  } catch (error) {
    try { await cx.query("ROLLBACK"); } catch { /* preserve original error */ }
    throw error;
  } finally { cx.release(); }
}

/** Both portal endpoints authenticate the service before calling this.
 * The wire body supplies measurements, never the price or verification flag. */
export async function settleQuotaMeasurement(pool, body, env = process.env) {
  const id = body?.reservationId;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return { ok: false, status: 400, error: "bad_settle" };
  const userId = normalizeClerkUserId(body.userId);
  const forbidden = { ok: false, status: 403, error: "quota_forbidden" };
  if (!userId || typeof body.settleToken !== "string" || !body.settleToken) return forbidden;
  if (!pool) return { ok: false, status: 503, error: "quota_unavailable" };
  return withLockedReservation(pool, id, userId, (cx, row) => {
    if (!row.settle_token || !timingSafeEqualStr(row.settle_token, body.settleToken)) return forbidden;
    if (row.settled) return settlementForReservation(row);
    return settleLockedReservation(cx, row, {
      actualMicro: settleMicroFor(row.kind, body, quotaRatesFromEnv(env)),
      budgetMicro: budgetMicroFromEnv(env), verified: verifiedQuotaMeasure(row.kind, body),
    });
  });
}

/** Both portals call this inside the payer transaction with the ticket locked.
 * Use the persisted verdict on retry, never the retried payload or new rates. */
export async function settleLockedReservation(cx, row, { actualMicro, budgetMicro, verified }) {
  if (row.settled) return settlementForReservation(row);
  const { clerk_user_id: uid, period_start: start } = row;
  const ledger = (await cx.query(
    `SELECT * FROM ai_usage_period WHERE clerk_user_id = $1 AND period_start = $2 FOR UPDATE`, [uid, start]
  )).rows[0];
  if (!ledger) throw new Error("ledger_missing");
  const hold = ledgerInt(row.held_points);
  const charged = chargeMicro({ actualMicro: ledgerInt(actualMicro), heldMicro: hold,
    budgetMicro: ledgerInt(ledger.budget_points ?? budgetMicro), spentMicro: ledgerInt(ledger.spent_points),
    spentHalf: ledger.spent_half, heldTotalMicro: ledgerInt(ledger.held_points) });
  await cx.query(
    `UPDATE ai_usage_period SET spent_points = spent_points + $3,
     held_points = GREATEST(0, held_points - $4)
     WHERE clerk_user_id = $1 AND period_start = $2`, [uid, start, charged, hold]
  );
  // During rollout an old schema can still settle ordinary calls but cannot
  // issue trusted prices. The additive column is required before enabling fills.
  const migrated = Object.hasOwn(row, "settlement_verified");
  const confirmed = migrated && verified === true;
  await cx.query(`UPDATE ai_quota_reservations SET settled = true, settled_points = $2${migrated ? ", settlement_verified = $3" : ""}
    WHERE id = $1`, migrated ? [row.id, charged, confirmed] : [row.id, charged]);
  return { ok: true, actualMicro: charged, verified: confirmed };
}

/**
 * Stripe Payment Link URL for the $20 / 15,000-point AI usage reset.
 * Appends `client_reference_id` when a Clerk user ID is provided.
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @param {string} [userId]
 */
export function topUpUrlFromEnv(env = process.env, userId = "") {
  const raw = String(env?.FF_STRIPE_TOPUP_URL || env?.STRIPE_PAYMENT_LINK_URL || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    const uid = String(userId || "").trim();
    if (uid && STRIPE_ID_RE.test(uid)) {
      url.searchParams.set("client_reference_id", uid);
    }
    return url.toString();
  } catch {
    return "";
  }
}

/**
 * Verify a Stripe webhook payload signed with `Stripe-Signature: t=...,v1=...`.
 * @param {string} rawBody
 * @param {string|null|undefined} signatureHeader
 * @param {string} secret
 * @param {{ nowSec?: number, toleranceSec?: number }} [opts]
 */
export function verifyStripeWebhook(rawBody, signatureHeader, secret, opts = {}) {
  const key = String(secret || "").trim();
  const header = String(signatureHeader || "").trim();
  // Stripe signs the raw body. A Node request buffer is those bytes, not an object.
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  if (!key || !header || typeof body !== "string") {
    throw new Error("Missing Stripe webhook signature or secret");
  }
  let timestamp = null;
  const signatures = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t" && /^\d+$/.test(v)) timestamp = Number(v);
    if (k === "v1" && /^[0-9a-fA-F]{64}$/.test(v)) signatures.push(v.toLowerCase());
  }
  if (!Number.isSafeInteger(timestamp) || signatures.length === 0) {
    throw new Error("Malformed Stripe-Signature header");
  }
  const nowSec = Number.isFinite(opts.nowSec) ? Number(opts.nowSec) : Math.floor(Date.now() / 1000);
  const toleranceSec = Number.isFinite(opts.toleranceSec)
    ? Math.max(0, Number(opts.toleranceSec))
    : DEFAULT_STRIPE_TOLERANCE_SEC;
  if (Math.abs(nowSec - timestamp) > toleranceSec) {
    throw new Error("Stripe webhook timestamp outside tolerance");
  }
  const expected = createHmac("sha256", key)
    .update(`${timestamp}.${body}`, "utf8")
    .digest("hex");
  const matched = signatures.some((sig) => timingSafeEqualStr(sig, expected));
  if (!matched) {
    throw new Error("Stripe webhook signature mismatch");
  }
  return JSON.parse(body);
}

function checkoutSessionPaid(session, type) {
  const status = String(session?.payment_status || "").trim().toLowerCase();
  if (status === "paid") return true;
  if (type !== "checkout.session.async_payment_succeeded") return false;
  const intent = session?.payment_intent;
  if (!intent || typeof intent !== "object") return false;
  return String(intent.status || "").trim().toLowerCase() === "succeeded";
}

function priceIdsFromSession(session) {
  const ids = [];
  for (const group of [session?.line_items?.data, session?.display_items]) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      const price = item?.price;
      const id = typeof price === "string" ? price : price?.id;
      if (typeof id === "string" && id) ids.push(id);
    }
  }
  return ids;
}

/**
 * A $20 top-up is the configured Payment Link, or that price when the payload lists it.
 * Neither id configured means refuse: another Checkout on the account must not grant points.
 * @param {object} session
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
function checkoutSessionMatchesTopUp(session, env = process.env) {
  const linkId = String(env?.FF_STRIPE_TOPUP_LINK_ID || "").trim();
  const priceId = String(env?.FF_STRIPE_PRICE_ID || "").trim();
  if (!linkId && !priceId) return false;
  if (linkId && String(session?.payment_link || "").trim() !== linkId) return false;
  if (priceId && !priceIdsFromSession(session).includes(priceId)) return false;
  return true;
}

/**
 * Plan a verified Stripe webhook event.
 * Only a paid $20 USD checkout for the configured top-up resets usage.
 * Unpaid, discounted, unattributed, or unrelated sessions return `ignore`
 * so Stripe does not retry a charge that will never be credited.
 * @param {object} evt
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function planStripeWebhookEvent(evt, env = process.env) {
  const id = String(evt?.id || "").trim();
  if (!STRIPE_ID_RE.test(id)) return { ok: false, error: "invalid_event" };
  const type = String(evt?.type || "").trim();
  if (type !== "checkout.session.completed" && type !== "checkout.session.async_payment_succeeded") {
    return { ok: true, id, action: "ignore" };
  }
  const session = evt?.data?.object;
  if (!session || typeof session !== "object") return { ok: true, id, action: "ignore", reason: "unpaid" };
  if (!checkoutSessionPaid(session, type)) return { ok: true, id, action: "ignore", reason: "unpaid" };
  if (Number(session.amount_total) !== TOPUP_PRICE_USD * 100) {
    return { ok: true, id, action: "ignore", reason: "amount" };
  }
  if (String(session.currency || "").trim().toLowerCase() !== "usd") {
    return { ok: true, id, action: "ignore", reason: "currency" };
  }
  const mode = String(session.mode || "").trim().toLowerCase();
  if (mode && mode !== "payment") return { ok: true, id, action: "ignore", reason: "mode" };
  if (!checkoutSessionMatchesTopUp(session, env)) return { ok: true, id, action: "ignore", reason: "link" };
  const rawUser = String(
    session.client_reference_id ||
      session.metadata?.clerk_user_id ||
      session.metadata?.userId ||
      ""
  ).trim();
  if (!STRIPE_ID_RE.test(rawUser)) return { ok: true, id, action: "ignore", reason: "user" };
  return { ok: true, id, action: "reset_ai_usage", userId: rawUser };
}

/**
 * Record the Stripe event and add one top-up in the same transaction.
 * A conflict means this event already granted points.
 * @param {(sql: string, params?: unknown[]) => Promise<{ rows?: object[] }>} query
 * @param {{ eventId?: string, userId?: string, topUpPoints?: number, periodStart?: string }} [input]
 */
export async function applyStripeUsageReset(query, input = {}) {
  const eventId = String(input.eventId || "").trim();
  if (!STRIPE_ID_RE.test(eventId)) return { ok: false, status: 400, error: "invalid_event" };
  const userId = String(input.userId || "").trim();
  if (!STRIPE_ID_RE.test(userId)) return { ok: true, action: "ignore", reason: "user" };
  const added = ledgerInt(input.topUpPoints ?? 0);
  ledgerInt(added * 2);
  const periodStart = input.periodStart || TOPUP_PERIOD_START;
  const inserted = await query(
    `INSERT INTO clerk_webhook_events (event_id) VALUES ($1)
     ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
    [eventId]
  );
  if (!inserted?.rows?.length) return { ok: true, idempotent: true, action: "reset_ai_usage" };
  await query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [userId]);
  await query(
    "INSERT INTO users (clerk_user_id) VALUES ($1) ON CONFLICT (clerk_user_id) DO NOTHING",
    [userId]
  );
  // Reset whole spend only. Do not overwrite held_points or spent_half on
  // conflict: both must still reduce the balance after the new top-up.
  const updated = await query(
    `INSERT INTO ai_usage_period (clerk_user_id, period_start, budget_points, spent_points, held_points, updated_at)
     VALUES ($1, $2, $3, 0, 0, now())
     ON CONFLICT (clerk_user_id, period_start) DO UPDATE SET
     budget_points = GREATEST(0, ai_usage_period.budget_points - ai_usage_period.spent_points) + EXCLUDED.budget_points,
     spent_points = 0,
     updated_at = now() RETURNING budget_points`,
    [userId, periodStart, added]
  );
  if (updated.rows?.length) ledgerInt(ledgerInt(updated.rows[0].budget_points) * 2);
  return { ok: true, action: "reset_ai_usage" };
}

/**
 * Paid catalog access. True only for an active (or in-grace canceled) Content plan.
 * @param {{ status?: string, planSlug?: string, periodEnd?: unknown, now?: number|Date, env?: NodeJS.ProcessEnv|Record<string, string|undefined>, contentSlugs?: string[] }} [input]
 */
export function contentEntitled(input = {}) {
  const env = input.env;
  const content = Array.isArray(input.contentSlugs)
    ? input.contentSlugs
    : contentPlanSlugsFromEnv(env || {});
  const allowedSlugs = [];
  for (const slug of content) {
    if (slug && !allowedSlugs.includes(slug)) allowedSlugs.push(slug);
  }
  return subscriptionEntitled({
    status: input.status,
    planSlug: input.planSlug,
    periodEnd: input.periodEnd,
    now: input.now,
    allowedSlugs,
  });
}

/**
 * True when the user has purchased a top-up and has points remaining.
 * @param {object|null|undefined} usageRow
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function topUpEntitled(usageRow, env = process.env) {
  // A public usage view may advertise the top-up size before the first
  // purchase. Its remaining balance, not that advertised budget, is binding.
  if (!usageRow || typeof usageRow !== "object" || usageRow.remaining === 0) return false;
  return quotaBalance({
    budget_points: usageRow.budget_points ?? usageRow.budget,
    spent_points: usageRow.spent_points ?? Math.floor(usageRow.spent ?? 0),
    spent_half: usageRow.spent_half ?? ((usageRow.spent ?? 0) % 1) * 2,
    held_points: usageRow.held_points ?? usageRow.held,
  }, budgetMicroFromEnv(env)).remaining > 0;
}

/**
 * Public subscription slice of /api/me. Allowance numbers are `usage`, not here.
 * `entitled` is hosted AI access (top-up balance > 0). `content` is paid catalog access.
 * @param {object|null|undefined} sub
 * @param {{ subscribeUrl?: string, topUpUrl?: string, topUpEntitled?: boolean, allowedSlugs?: string[], contentSlugs?: string[], env?: NodeJS.ProcessEnv|Record<string, string|undefined>, now?: number|Date }} [opts]
 */
export function subscriptionView(sub, opts = {}) {
  const entitled =
    typeof opts.topUpEntitled === "boolean"
      ? opts.topUpEntitled
      : subscriptionEntitled({
          status: sub?.status,
          planSlug: sub?.plan_slug,
          periodEnd: sub?.period_end,
          now: opts.now,
          allowedSlugs: opts.allowedSlugs,
        });
  const content = contentEntitled({
    status: sub?.status,
    planSlug: sub?.plan_slug,
    periodEnd: sub?.period_end,
    now: opts.now,
    env: opts.env,
    contentSlugs: opts.contentSlugs,
  });
  const view = {
    entitled,
    content,
    planSlug: sub?.plan_slug || null,
    status: sub?.status || null,
    subscribeUrl: String(opts.subscribeUrl || ""),
  };
  if (opts.topUpUrl) view.topUpUrl = String(opts.topUpUrl);
  return view;
}

export function subscriptionEntitled(input = {}) {
  const slug = String(input.planSlug || "").trim();
  const allowed = Array.isArray(input.allowedSlugs) ? input.allowedSlugs : DEFAULT_CONTENT_PLAN_SLUGS;
  if (!slug || !allowed.includes(slug)) return false;
  const status = String(input.status || "")
    .trim()
    .toLowerCase();
  const now = input.now instanceof Date ? input.now.getTime() : Number(input.now) || Date.now();
  const endRaw = input.periodEnd;
  const end = endRaw ? new Date(endRaw).getTime() : null;
  const endOk = Number.isFinite(end);
  if (status === "active") {
    if (endOk && now >= end) return false;
    return true;
  }
  if (status === "canceled" || status === "cancelled") {
    return Boolean(endOk && now < end);
  }
  return false;
}

/**
 * @param {{ cloudAi?: boolean, signedIn?: boolean, entitled?: boolean, remainingMicro?: number, holdMicro?: number }} input
 */
export function cloudAiDecision(input = {}) {
  if (!input.cloudAi) return { ok: true, mode: "self-host" };
  if (!input.signedIn || !input.entitled) {
    return {
      ok: false,
      status: 402,
      error: "subscription_required",
      message: SUBSCRIPTION_REQUIRED_MESSAGE,
    };
  }
  const remaining = Math.max(0, Number(input.remainingMicro) || 0);
  const hold = Math.max(0, Number(input.holdMicro) || 0);
  if (hold > remaining) {
    return {
      ok: false,
      status: 429,
      error: "quota_spent",
      message: QUOTA_SPENT_MESSAGE,
    };
  }
  return { ok: true, mode: "user", remainingMicro: remaining, holdMicro: hold };
}

/**
 * UTC month start when a subscription row has no period_start.
 * @param {number|Date} [now]
 */
export function monthPeriodStart(now = Date.now()) {
  const d = now instanceof Date ? now : new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/**
 * Period key shared with reserve. Null when period_start is set but not a date,
 * so the meter does not read a different month than the ledger.
 * @param {object|null|undefined} sub
 * @param {number|Date} [now]
 */
export function usagePeriodStart(sub, now = Date.now()) {
  if (sub?.period_start) {
    const d = new Date(sub.period_start);
    if (!Number.isFinite(d.getTime())) return null;
    return d.toISOString();
  }
  return monthPeriodStart(now);
}

function usagePeriodEnd(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/**
 * Player-facing allowance. Held points are already unavailable.
 * Remaining is clamped at zero. Before the first top-up (`hasTopUp: false`),
 * `remaining` is 0 (`0 used · 0 left`).
 * @param {{ entitled?: boolean, hasTopUp?: boolean, budget?: unknown, spent?: unknown, spentHalf?: unknown, held?: unknown, periodEnd?: unknown, resetAt?: unknown, topUpUrl?: string }} [input]
 */
export function usageView(input = {}) {
  if (!input?.entitled) return null;
  const hasTopUp = input.hasTopUp !== false;
  const { budget, spent, held, remaining } = quotaBalance({
    budget_points: input.budget, spent_points: hasTopUp ? input.spent : 0,
    spent_half: hasTopUp ? input.spentHalf : 0, held_points: hasTopUp ? input.held : 0,
  });
  const resetAt = hasTopUp ? usagePeriodEnd(input.resetAt) : null;
  const view = {
    budget,
    spent,
    held,
    remaining: hasTopUp ? remaining : 0,
    periodEnd: usagePeriodEnd(input.periodEnd),
  };
  if (resetAt) view.resetAt = resetAt;
  if (input.topUpUrl) view.topUpUrl = String(input.topUpUrl);
  return view;
}

/**
 * Ledger read for signed-in /api/me. Throws on query failure so the route can
 * return usage null without failing the rest of the account payload.
 * @param {(sql: string, params?: unknown[]) => Promise<{ rows?: object[] }>} query
 * @param {string} userId
 * @param {object|null|undefined} sub
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export async function usageForAccount(query, userId, sub, env = process.env) {
  const uid = String(userId || "").trim();
  if (!uid || typeof query !== "function") return null;
  const row = (await query(
    `SELECT * FROM ai_usage_period
     WHERE clerk_user_id = $1 AND period_start = $2`,
    [uid, TOPUP_PERIOD_START]
  ))?.rows?.[0] || null;
  const view = usageView({
    entitled: true,
    hasTopUp: Boolean(row),
    budget: row?.budget_points ?? budgetMicroFromEnv(env),
    spent: row?.spent_points,
    spentHalf: row?.spent_half,
    held: row?.held_points,
    periodEnd: null,
    resetAt: row?.updated_at,
    topUpUrl: topUpUrlFromEnv(env, uid),
  });
  if (row && ["read", "fill"].includes(env.FF_AI_CACHE_MODE)) {
    // A private completion keeps the original charge but has no shared receipt.
    // Include it exactly once, never count an expired/refunded attempt.
    try {
      const totals = (await query(`SELECT
        COALESCE(SUM(charged_half_points) FILTER (WHERE charge_type = 'generation'), 0) +
          (SELECT COALESCE(SUM(a.settled_points), 0) * 2 FROM ai_cache_attempt_owners o
           JOIN ai_cache_attempts a USING (attempt_id) WHERE o.clerk_user_id = $1 AND a.status = 'private') AS generated_half,
        COALESCE(SUM(charged_half_points) FILTER (WHERE charge_type = 'reuse'), 0) AS reused_half
        FROM ai_cache_receipts WHERE clerk_user_id = $1`, [uid])).rows[0];
      view.cache = { generated: ledgerInt(totals.generated_half) / 2, reused: ledgerInt(totals.reused_half) / 2 };
    } catch { /* optional receipt history must never hide a valid balance */ }
  }
  return view;
}
