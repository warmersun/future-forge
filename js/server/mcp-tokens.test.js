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

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  MCP_MAX_ACTIVE_TOKENS,
  authenticateMcpPat,
  createMcpToken,
  generateRawMcpToken,
  hashMcpToken,
  isMcpPat,
  listActiveMcpTokens,
  parseCreateMcpTokenBody,
  revokeMcpToken,
  tokenPrefixOf,
} from "./mcp-tokens.mjs";

function makeMemoryTokenDb() {
  const rows = [];
  return {
    rows,
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, " ").trim();
      if (s.startsWith("SELECT COUNT(*)::int AS n FROM mcp_tokens")) {
        const uid = params[0];
        const now = Date.now();
        const n = rows.filter(
          (r) =>
            r.clerk_user_id === uid &&
            !r.revoked_at &&
            (!r.expires_at || new Date(r.expires_at).getTime() > now)
        ).length;
        return { rows: [{ n }] };
      }
      if (s.startsWith("INSERT INTO mcp_tokens")) {
        const [uid, label, prefix, hash, expiresAt] = params;
        const row = {
          id: randomUUID(),
          clerk_user_id: uid,
          label,
          token_prefix: prefix,
          token_hash: hash,
          created_at: new Date().toISOString(),
          last_used_at: null,
          expires_at: expiresAt || null,
          revoked_at: null,
        };
        rows.push(row);
        return { rows: [row] };
      }
      if (s.startsWith("SELECT id, label, token_prefix")) {
        const uid = params[0];
        const now = Date.now();
        return {
          rows: rows
            .filter(
              (r) =>
                r.clerk_user_id === uid &&
                !r.revoked_at &&
                (!r.expires_at || new Date(r.expires_at).getTime() > now)
            )
            .slice()
            .reverse(),
        };
      }
      if (s.startsWith("UPDATE mcp_tokens SET revoked_at = now()")) {
        const [id, uid] = params;
        const row = rows.find((r) => r.id === id && r.clerk_user_id === uid && !r.revoked_at);
        if (!row) return { rows: [] };
        row.revoked_at = new Date().toISOString();
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith("SELECT id, clerk_user_id, last_used_at, expires_at, revoked_at")) {
        const hash = params[0];
        const row = rows.find((r) => r.token_hash === hash);
        return { rows: row ? [row] : [] };
      }
      if (s.startsWith("UPDATE mcp_tokens SET last_used_at = now()")) {
        const [id] = params;
        const row = rows.find((r) => r.id === id);
        if (row) row.last_used_at = new Date().toISOString();
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL: ${s}`);
    },
  };
}

describe("mcp-tokens", () => {
  it("validates create payloads cleanly", () => {
    assert.deepEqual(parseCreateMcpTokenBody({ label: "  Cursor  " }), {
      ok: true,
      label: "Cursor",
      expiresInDays: null,
    });
    assert.deepEqual(parseCreateMcpTokenBody({ label: "Claude", expiresInDays: 30 }), {
      ok: true,
      label: "Claude",
      expiresInDays: 30,
    });
    assert.deepEqual(parseCreateMcpTokenBody({ label: "Antigravity", expiresInDays: 90 }), {
      ok: true,
      label: "Antigravity",
      expiresInDays: 90,
    });
    assert.equal(parseCreateMcpTokenBody({ label: "" }).ok, false);
    assert.equal(parseCreateMcpTokenBody({ label: "bad\nline" }).ok, false);
    assert.equal(parseCreateMcpTokenBody({ label: "X", expiresInDays: 7 }).ok, false);
  });

  it("creates, hashes, lists, authenticates, caps at 5, and revokes PATs", async () => {
    const db = makeMemoryTokenDb();
    const created = await createMcpToken(db, "user_alpha", { label: "Claude Desktop", expiresInDays: 30 });
    assert.equal(created.ok, true);
    assert.equal(isMcpPat(created.rawToken), true);
    assert.equal(created.token.tokenPrefix, tokenPrefixOf(created.rawToken));
    assert.equal(db.rows[0].token_hash, hashMcpToken(created.rawToken));
    assert.notEqual(db.rows[0].token_hash, created.rawToken);

    const authOk = await authenticateMcpPat(db, created.rawToken);
    assert.deepEqual(authOk, { ok: true, userId: "user_alpha", tokenId: created.token.id });
    assert.ok(db.rows[0].last_used_at);

    // Another user cannot revoke alpha's token
    const crossRevoke = await revokeMcpToken(db, "user_beta", created.token.id);
    assert.equal(crossRevoke.ok, false);
    assert.equal(crossRevoke.status, 404);

    // Cap at 5 active tokens
    for (let i = 1; i < MCP_MAX_ACTIVE_TOKENS; i++) {
      const next = await createMcpToken(db, "user_alpha", { label: `Device ${i}`, expiresInDays: null });
      assert.equal(next.ok, true);
    }
    const overCap = await createMcpToken(db, "user_alpha", { label: "Sixth", expiresInDays: null });
    assert.equal(overCap.ok, false);
    assert.equal(overCap.status, 409);
    assert.equal(overCap.error, "token_limit_reached");

    // Revoking frees a slot and rejects auth immediately
    const revoked = await revokeMcpToken(db, "user_alpha", created.token.id);
    assert.equal(revoked.ok, true);
    const afterRevoke = await authenticateMcpPat(db, created.rawToken);
    assert.equal(afterRevoke.ok, false);
    const listed = await listActiveMcpTokens(db, "user_alpha");
    assert.equal(listed.length, MCP_MAX_ACTIVE_TOKENS - 1);
  });

  it("rejects expired tokens and malformed tokens", async () => {
    const db = makeMemoryTokenDb();
    const past = new Date("2025-01-01T00:00:00Z");
    const created = await createMcpToken(
      db,
      "user_exp",
      { label: "Short", expiresInDays: 30 },
      { now: () => past }
    );
    const res = await authenticateMcpPat(db, created.rawToken, {
      now: () => new Date("2025-03-01T00:00:00Z"),
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, "token_expired");
    assert.equal(isMcpPat("eyJhbGciOiJIUzI1NiJ9.a.b"), false);
    assert.equal(isMcpPat(generateRawMcpToken()), true);
  });
});
