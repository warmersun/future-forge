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
 * Game → portal quota client. Fail closed when FF_CLOUD_AI=1.
 */

import {
  parseQuotaJson,
  QUOTA_SPENT_MESSAGE,
  QUOTA_UNAVAILABLE_MESSAGE,
  SUBSCRIPTION_REQUIRED_MESSAGE,
} from "./ai-quota.mjs";

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function cloudAiEnabled(env = process.env) {
  const v = String(env.FF_CLOUD_AI || "")
    .trim()
    .toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}

/**
 * @param {string} route
 * @returns {"text"|"image"|"tts"|"voice"|null}
 */
export function quotaKindForRoute(route) {
  if (route === "co-invent") return "text";
  if (route === "tts") return "tts";
  if (route === "voice") return "voice";
  if (route === "vision" || route === "idea-image" || route === "market-image") return "image";
  return null;
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} env
 */
function portalOrigin(env) {
  return String(env.FF_PORTAL_URL || "")
    .trim()
    .replace(/\/$/, "");
}

/** Browser destination is configured separately from the API origin. */
export function subscribeUrl(env) {
  const ui = String(env.FF_PORTAL_UI_URL || "").trim().replace(/\/+$/, "");
  const base = ui || portalOrigin(env);
  return base ? `${base}/subscribe` : null;
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} env
 * @param {number} status
 * @param {string} error
 * @param {string} [message]
 * @param {{ subscribeUrl?: string, topUpUrl?: string }} [urls]
 */
function denied(env, status, error, message, urls = {}) {
  const subUrl = String(urls.subscribeUrl || "").trim() || subscribeUrl(env);
  const topUrl = String(urls.topUpUrl || "").trim() || null;
  return {
    ok: false,
    status,
    error,
    message: message || (status === 402 ? SUBSCRIPTION_REQUIRED_MESSAGE : QUOTA_SPENT_MESSAGE),
    subscribeUrl: topUrl || subUrl,
    ...(topUrl ? { topUpUrl: topUrl } : {}),
  };
}

/**
 * @param {string} header
 */
function bearer(header) {
  const raw = String(header || "").trim();
  if (!raw) return "";
  return /^bearer\s+/i.test(raw) ? raw : `Bearer ${raw}`;
}

// Keep billing evidence server-side and separate from the provider result.
// A successful release, retained hold or legacy reply is not a zero price.
function settlementEvidence(data) {
  const ok = data?.ok === true;
  const verified = ok && data.verified === true && Number.isSafeInteger(data.actualMicro) && data.actualMicro >= 0;
  return { ok, verified, actualMicro: verified ? data.actualMicro : null,
    ...(data?.idempotent === true ? { idempotent: true } : {}) };
}

/**
 * @param {object} opts
 * @param {string} opts.path
 * @param {object} opts.body
 * @param {string} [opts.authorization]
 * @param {NodeJS.ProcessEnv} [opts.env]
 * @param {typeof fetch} [opts.fetchImpl]
 */
async function postPortal(opts) {
  const env = opts.env || process.env;
  if (!cloudAiEnabled(env)) return { ok: true, skipped: true, reservationId: null };
  const origin = portalOrigin(env);
  const secret = String(env.FF_API_SECRET || "").trim();
  if (!origin || !secret) {
    return denied(env, 503, "quota_unavailable", QUOTA_UNAVAILABLE_MESSAGE);
  }
  const fetchImpl = opts.fetchImpl || fetch;
  let res;
  try {
    /** @type {Record<string, string>} */
    const headers = {
      "Content-Type": "application/json",
      "X-FF-Secret": secret,
    };
    const auth = bearer(opts.authorization);
    if (auth) headers.Authorization = auth;
    res = await fetchImpl(`${origin}${opts.path}`, {
      method: "POST",
      redirect: "error",
      headers,
      body: JSON.stringify(opts.body || {}),
    });
  } catch {
    return denied(env, 503, "quota_unavailable", QUOTA_UNAVAILABLE_MESSAGE);
  }
  let data;
  try {
    data = res.arrayBuffer ? parseQuotaJson(await res.arrayBuffer()) : await res.json();
  } catch { /* no evidence from malformed replies */ }
  if (!data || typeof data !== "object" || Array.isArray(data) || (res.ok && res.status !== 200)) {
    return denied(env, 503, "quota_unavailable", QUOTA_UNAVAILABLE_MESSAGE);
  }
  if (!res.ok || data.ok === false) {
    return denied(
      env,
      res.status || 503,
      data.error || "quota_unavailable",
      data.message || QUOTA_UNAVAILABLE_MESSAGE,
      { subscribeUrl: data.subscribeUrl, topUpUrl: data.topUpUrl }
    );
  }
  if (opts.path === "/api/me/ai/settle") return settlementEvidence(data);
  return {
    ok: true,
    skipped: false,
    reservationId: data.reservationId || null,
    settleToken: data.settleToken || null,
    userId: data.userId || null,
    holdMicro: Number(data.holdMicro) || 0,
    remainingMicro: data.remainingMicro,
    maxOutputTokens: Number(data.maxOutputTokens) || 0,
    minuteMicro: Number(data.minuteMicro) || 0,
    subscribeUrl: data.subscribeUrl || subscribeUrl(env),
  };
}

/**
 * Rough input size for a text hold. Overestimates JSON, which only raises the hold.
 * @param {object|null|undefined} body
 */
export function estimateInputTokens(body) {
  let chars = 0;
  try {
    chars = JSON.stringify(body ?? "").length;
  } catch {
    chars = 0;
  }
  return Math.ceil(Math.max(0, chars) / 4);
}

/**
 * Reserve against the signed-in player. Missing JWT is subscription_required.
 * @param {object} opts
 */
export async function reserveCloudQuota(opts) {
  const env = opts.env || process.env;
  if (!cloudAiEnabled(env)) return { ok: true, skipped: true, reservationId: null };
  if (!bearer(opts.authorization)) {
    return denied(env, 402, "subscription_required", SUBSCRIPTION_REQUIRED_MESSAGE);
  }
  return postPortal({
    path: "/api/me/ai/reserve",
    body: {
      kind: opts.kind,
      chars: Number(opts.chars) || 0,
      inputTokens: Math.max(0, Math.floor(Number(opts.inputTokens) || 0)),
    },
    authorization: opts.authorization,
    env,
    fetchImpl: opts.fetchImpl,
  });
}

/**
 * Portal-verified payer for a shared cache operation or a Friends room seat.
 * @param {object} opts
 */
export async function reserveCloudQuotaForUser(opts) {
  const env = opts.env || process.env;
  if (!cloudAiEnabled(env)) return { ok: true, skipped: true, reservationId: null };
  const userId = String(opts.userId || "").trim();
  if (!userId) {
    return denied(env, 402, "subscription_required", SUBSCRIPTION_REQUIRED_MESSAGE);
  }
  const grant = String(opts.quotaGrant || "").trim();
  if (!grant) {
    return denied(env, 503, "quota_unavailable", QUOTA_UNAVAILABLE_MESSAGE);
  }
  return postPortal({
    path: "/api/internal/ai/reserve",
    body: {
      userId,
      kind: opts.kind,
      chars: Number(opts.chars) || 0,
      inputTokens: Math.max(0, Math.floor(Number(opts.inputTokens) || 0)),
      quotaGrant: grant,
    },
    env,
    fetchImpl: opts.fetchImpl,
  });
}

/**
 * @param {object} opts
 */
export async function settleCloudQuota(opts) {
  const env = opts.env || process.env;
  if (!opts?.reservationId || !cloudAiEnabled(env)) return { ok: true, skipped: true };
  const result = await postPortal({
    path: "/api/me/ai/settle",
    body: {
      reservationId: opts.reservationId,
      userId: opts.userId || null,
      settleToken: opts.settleToken || null,
      release: Boolean(opts.release),
      inputTokens: opts.inputTokens,
      outputTokens: opts.outputTokens,
      chars: opts.chars,
      durationMs: opts.durationMs,
      bill: opts.bill === true,
      ...(opts.retain ? { retain: true } : {}),
    },
    env,
    fetchImpl: opts.fetchImpl,
  });
  return result;
}

const SETTLE_ATTEMPTS = 3;

function settleDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry a settle. A failed settle after a successful provider call must not release the hold.
 * @param {object} opts
 */
export async function settleCloudQuotaReliable(opts) {
  let last = { ok: false, error: "quota_unavailable" };
  for (let i = 0; i < SETTLE_ATTEMPTS; i++) {
    last = await settleCloudQuota(opts);
    if (last?.ok) return last;
    if (i < SETTLE_ATTEMPTS - 1) await settleDelay(40 * (i + 1));
  }
  console.error("[quota] settle failed", opts?.reservationId || "");
  return last;
}

/**
 * Verify a Clerk JWT via portal GET /api/me. Null when unsigned or unreachable.
 * Returns `{ userId, quotaGrant }` when signed in.
 * @param {object} opts
 */
export async function verifyPortalUser(opts) {
  const env = opts.env || process.env;
  const origin = portalOrigin(env);
  const auth = bearer(opts.authorization);
  if (!origin || !auth) return null;
  const fetchImpl = opts.fetchImpl || fetch;
  try {
    const res = await fetchImpl(`${origin}/api/me`, {
      headers: { Authorization: auth },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const id = String(data.userId || "").trim();
    if (!data.signedIn || !id) return null;
    return { userId: id, quotaGrant: String(data.quotaGrant || "").trim() };
  } catch {
    return null;
  }
}

/**
 * Call the provider only after a successful reserve.
 * A throw before success releases the hold. A failed settle after success leaves the hold.
 * @param {object} opts
 * @param {() => Promise<object>} opts.reserve
 * @param {(reserved: object) => Promise<any>} opts.call
 * @param {(reservationId: string|null, measure: object) => Promise<any>} opts.settle
 * @param {(result: any) => object} [opts.measure]
 */
export async function withCloudQuota(opts) {
  const reserved = await opts.reserve();
  if (!reserved.ok) return reserved;
  const { reservationId, userId, settleToken, maxOutputTokens } = reserved;
  const settleMeasure = (measure) => {
    if (!reservationId) return Promise.resolve({ ok: true, skipped: true });
    return opts.settle(reservationId, { ...measure, userId, settleToken });
  };
  let result;
  try {
    result = await opts.call(reserved);
  } catch (e) {
    if (reservationId) {
      try {
        await applyQuotaFailure(settleMeasure, e);
      } catch {
        /* still surface the original error */
      }
    }
    throw e;
  }
  // After provider success a failed measurement or ambiguous settlement must
  // never enter the pre-dispatch release path. Retain the hold on uncertainty.
  const measure = opts.measure ? opts.measure(result) : { release: true };
  let settlement = settlementEvidence(null);
  if (reservationId && !measure?.retain) {
    try {
      settlement = settlementEvidence(await settleMeasure(measure));
    } catch { /* no second decision after a possibly committed charge */ }
    if (!settlement.ok) console.error("[quota] settle failed after call");
  }
  return { ok: true, result, reservationId, settlement, maxOutputTokens: maxOutputTokens || 0 };
}

/**
 * Explicit provider outcome. A throw with no quotaOutcome still releases the hold,
 * which is what existing callers depend on.
 * retain leaves the hold. settle records known usage once.
 * @param {(measure: object) => Promise<any>} settleMeasure
 * @param {any} err
 */
export async function applyQuotaFailure(settleMeasure, err) {
  const outcome = err?.quotaOutcome;
  if (outcome === "retain") return;
  if (outcome === "settle") {
    if (err.quotaMeasure) await settleMeasure(err.quotaMeasure);
    return;
  }
  await settleMeasure({ release: true });
}
