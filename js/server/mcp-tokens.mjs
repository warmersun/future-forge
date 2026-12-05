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
 * Personal Access Tokens (PATs) for read-only Future Forge MCP access.
 * Raw tokens are returned once at creation and stored exclusively as SHA-256 hashes.
 */

import { createHash, randomBytes } from "node:crypto";
import { normalizeClerkUserId } from "./clerk-id.mjs";

export const MCP_TOKEN_PREFIX = "ff_mcp_";
export const MCP_MAX_ACTIVE_TOKENS = 5;
export const MCP_LABEL_MAX = 80;
export const MCP_ALLOWED_EXPIRY_DAYS = new Set([30, 90]);

const MCP_PAT_RE = /^ff_mcp_[A-Za-z0-9_-]{32,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const LAST_USED_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/**
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isMcpPat(raw) {
  return typeof raw === "string" && MCP_PAT_RE.test(raw.trim());
}

/**
 * @param {string} rawToken
 * @returns {string}
 */
export function hashMcpToken(rawToken) {
  return createHash("sha256").update(String(rawToken || "")).digest("hex");
}

/**
 * @param {string} rawToken
 * @returns {string}
 */
export function tokenPrefixOf(rawToken) {
  return String(rawToken || "").slice(0, 14);
}

/**
 * @returns {string}
 */
export function generateRawMcpToken() {
  return `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, label: string, expiresInDays: number|null } | { ok: false, error: string }}
 */
export function parseCreateMcpTokenBody(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "bad_body" };
  }
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  if (!label || label.length > MCP_LABEL_MAX || CONTROL_CHARS_RE.test(label)) {
    return { ok: false, error: "invalid_label" };
  }
  const expRaw = raw.expiresInDays;
  if (expRaw == null || expRaw === "" || expRaw === "never") {
    return { ok: true, label, expiresInDays: null };
  }
  const days = Number(expRaw);
  if (!Number.isInteger(days) || !MCP_ALLOWED_EXPIRY_DAYS.has(days)) {
    return { ok: false, error: "invalid_expiry" };
  }
  return { ok: true, label, expiresInDays: days };
}

/**
 * @param {unknown} raw
 * @returns {string|null}
 */
export function sanitizeTokenId(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  return UUID_RE.test(s) ? s : null;
}

/**
 * @param {object} row
 */
export function publicMcpTokenRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    label: String(row.label),
    tokenPrefix: String(row.token_prefix),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
  };
}

/**
 * @param {object} db
 * @param {string} userId
 */
export async function listActiveMcpTokens(db, userId) {
  const uid = normalizeClerkUserId(userId);
  if (!uid) return [];
  const res = await db.query(
    `SELECT id, label, token_prefix, created_at, last_used_at, expires_at
     FROM mcp_tokens
     WHERE clerk_user_id = $1
       AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > now())
     ORDER BY created_at DESC`,
    [uid]
  );
  return (res.rows || []).map(publicMcpTokenRow).filter(Boolean);
}

/**
 * Create a new read-only PAT. Caller should ensure the users row exists.
 * @param {object} db
 * @param {string} userId
 * @param {{ label: string, expiresInDays: number|null }} input
 * @param {{ now?: () => Date, generateToken?: () => string }} [opts]
 */
export async function createMcpToken(db, userId, input, opts = {}) {
  const uid = normalizeClerkUserId(userId);
  if (!uid) return { ok: false, status: 401, error: "sign_in_required" };
  const nowFn = opts.now || (() => new Date());
  const activeCountRes = await db.query(
    `SELECT COUNT(*)::int AS n
     FROM mcp_tokens
     WHERE clerk_user_id = $1
       AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > now())`,
    [uid]
  );
  const activeCount = Number(activeCountRes.rows?.[0]?.n || 0);
  if (activeCount >= MCP_MAX_ACTIVE_TOKENS) {
    return { ok: false, status: 409, error: "token_limit_reached" };
  }
  const rawToken = (opts.generateToken || generateRawMcpToken)();
  if (!isMcpPat(rawToken)) {
    return { ok: false, status: 500, error: "token_generation_failed" };
  }
  const prefix = tokenPrefixOf(rawToken);
  const hash = hashMcpToken(rawToken);
  const expiresAt = input.expiresInDays
    ? new Date(nowFn().getTime() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
    : null;
  const inserted = await db.query(
    `INSERT INTO mcp_tokens (clerk_user_id, label, token_prefix, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, label, token_prefix, created_at, last_used_at, expires_at`,
    [uid, input.label, prefix, hash, expiresAt]
  );
  const token = publicMcpTokenRow(inserted.rows?.[0]);
  return { ok: true, status: 201, token, rawToken };
}

/**
 * @param {object} db
 * @param {string} userId
 * @param {string} tokenId
 */
export async function revokeMcpToken(db, userId, tokenId) {
  const uid = normalizeClerkUserId(userId);
  const id = sanitizeTokenId(tokenId);
  if (!uid) return { ok: false, status: 401, error: "sign_in_required" };
  if (!id) return { ok: false, status: 400, error: "invalid_token_id" };
  const updated = await db.query(
    `UPDATE mcp_tokens
     SET revoked_at = now()
     WHERE id = $1::uuid AND clerk_user_id = $2 AND revoked_at IS NULL
     RETURNING id`,
    [id, uid]
  );
  if (!updated.rows?.length) {
    return { ok: false, status: 404, error: "token_not_found" };
  }
  return { ok: true, status: 200, id: String(updated.rows[0].id) };
}

/**
 * Authenticate a Bearer PAT against mcp_tokens.
 * @param {object} db
 * @param {string} rawToken
 * @param {{ now?: () => Date }} [opts]
 * @returns {Promise<{ ok: true, userId: string, tokenId: string } | { ok: false, error: string }>}
 */
export async function authenticateMcpPat(db, rawToken, opts = {}) {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!isMcpPat(token)) return { ok: false, error: "invalid_token" };
  if (!db) return { ok: false, error: "db_unavailable" };
  const nowFn = opts.now || (() => new Date());
  const hash = hashMcpToken(token);
  const res = await db.query(
    `SELECT id, clerk_user_id, last_used_at, expires_at, revoked_at
     FROM mcp_tokens
     WHERE token_hash = $1`,
    [hash]
  );
  const row = res.rows?.[0];
  if (!row || row.revoked_at) return { ok: false, error: "invalid_token" };
  const nowMs = nowFn().getTime();
  if (row.expires_at && new Date(row.expires_at).getTime() <= nowMs) {
    return { ok: false, error: "token_expired" };
  }
  const userId = normalizeClerkUserId(row.clerk_user_id);
  if (!userId) return { ok: false, error: "invalid_token" };
  const lastUsedMs = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
  if (!lastUsedMs || nowMs - lastUsedMs >= LAST_USED_TOUCH_INTERVAL_MS) {
    try {
      await db.query("UPDATE mcp_tokens SET last_used_at = now() WHERE id = $1::uuid", [row.id]);
    } catch {
      /* last_used_at touch is best-effort and must not block read auth */
    }
  }
  return { ok: true, userId, tokenId: String(row.id) };
}
