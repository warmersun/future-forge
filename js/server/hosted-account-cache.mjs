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
 * Bounded short-TTL cache for verified hosted accounts on server.mjs.
 * Allows free Jev evaluations to enforce Clerk/game JWT auth against portal
 * without hitting Neon Functions on every rapid board edit.
 *
 * Security invariants:
 * - Keys are SHA-256 digests of the raw Authorization header (never raw JWTs).
 * - Failed/unauthenticated checks are NEVER cached (fail-closed, immediately retryable).
 * - Entries expire after ttlMs (default 60s) or at the JWT's own `exp` claim if sooner.
 */

import { createHash } from "node:crypto";
import { verifyPortalUser } from "./cloud-quota-client.mjs";

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_MAX_ENTRIES = 500;

function normalizeBearer(header) {
  const raw = String(header || "").trim();
  if (!raw) return "";
  return /^bearer\s+/i.test(raw) ? raw.replace(/^bearer\s+/i, "Bearer ") : `Bearer ${raw}`;
}

function tokenExpMs(bearerHeader) {
  try {
    const token = bearerHeader.replace(/^Bearer\s+/i, "").trim();
    const part = token.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(b64 + pad, "base64").toString("utf8"));
    const exp = Number(payload?.exp);
    return Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

function keyFor(bearerHeader) {
  return createHash("sha256").update(bearerHeader).digest("hex");
}

/**
 * @param {{
 *   verifyImpl?: (opts: { authorization: string, env?: object, fetchImpl?: typeof fetch }) => Promise<{ userId: string, quotaGrant?: string }|null>,
 *   ttlMs?: number,
 *   maxEntries?: number,
 *   now?: () => number,
 *   env?: NodeJS.ProcessEnv,
 *   fetchImpl?: typeof fetch,
 * }} [opts]
 */
export function createHostedAccountCache(opts = {}) {
  const verifyImpl = opts.verifyImpl || verifyPortalUser;
  const ttlMs =
    Number.isFinite(opts.ttlMs) && opts.ttlMs > 0 ? Math.floor(opts.ttlMs) : DEFAULT_TTL_MS;
  const maxEntries =
    Number.isFinite(opts.maxEntries) && opts.maxEntries > 0
      ? Math.floor(opts.maxEntries)
      : DEFAULT_MAX_ENTRIES;
  const nowFn = typeof opts.now === "function" ? opts.now : () => Date.now();

  /** @type {Map<string, { userId: string, quotaGrant: string, expiresAt: number }>} */
  const cache = new Map();

  function pruneExpired(now) {
    for (const [k, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(k);
    }
    while (cache.size > maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  /**
   * Verify a Bearer token (using short-TTL cache for positive verifications only).
   * @param {string} authorization
   * @returns {Promise<{ userId: string, quotaGrant: string }|null>}
   */
  async function verify(authorization) {
    const bearer = normalizeBearer(authorization);
    if (!bearer) return null;
    const now = nowFn();
    const key = keyFor(bearer);
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) {
      return { userId: cached.userId, quotaGrant: cached.quotaGrant };
    }
    if (cached) cache.delete(key);

    let verified = null;
    try {
      verified = await verifyImpl({
        authorization: bearer,
        env: opts.env,
        fetchImpl: opts.fetchImpl,
      });
    } catch {
      return null;
    }
    const userId = String(verified?.userId || "").trim();
    if (!userId) return null;

    const expMs = tokenExpMs(bearer);
    const expiresAt = expMs != null ? Math.min(now + ttlMs, expMs) : now + ttlMs;
    if (expiresAt > now) {
      cache.set(key, {
        userId,
        quotaGrant: String(verified?.quotaGrant || "").trim(),
        expiresAt,
      });
      pruneExpired(now);
    }
    return { userId, quotaGrant: String(verified?.quotaGrant || "").trim() };
  }

  function clear() {
    cache.clear();
  }

  function size() {
    return cache.size;
  }

  return { verify, clear, size };
}
