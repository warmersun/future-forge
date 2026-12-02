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
import { createHostedAccountCache } from "./hosted-account-cache.mjs";

function makeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

describe("hosted-account-cache", () => {
  it("fails closed without hitting verifyImpl when authorization is missing", async () => {
    let calls = 0;
    const cache = createHostedAccountCache({
      verifyImpl: async () => {
        calls += 1;
        return { userId: "user_1" };
      },
    });
    const res = await cache.verify("");
    assert.equal(res, null);
    assert.equal(calls, 0);
  });

  it("caches verified accounts within TTL and expires after TTL", async () => {
    let current = 100_000;
    let calls = 0;
    const cache = createHostedAccountCache({
      ttlMs: 60_000,
      now: () => current,
      verifyImpl: async () => {
        calls += 1;
        return { userId: "user_123", quotaGrant: "grant-1" };
      },
    });
    const auth = `Bearer ${makeJwt({ sub: "user_123", exp: Math.floor((current + 300_000) / 1000) })}`;

    const first = await cache.verify(auth);
    assert.equal(first.userId, "user_123");
    assert.equal(first.quotaGrant, "grant-1");
    assert.equal(calls, 1);

    current += 30_000;
    const second = await cache.verify(auth);
    assert.equal(second.userId, "user_123");
    assert.equal(calls, 1);

    current += 31_000;
    const third = await cache.verify(auth);
    assert.equal(third.userId, "user_123");
    assert.equal(calls, 2);
  });

  it("clamps cache expiry to JWT exp when sooner than TTL", async () => {
    let current = 200_000;
    let calls = 0;
    const cache = createHostedAccountCache({
      ttlMs: 60_000,
      now: () => current,
      verifyImpl: async () => {
        calls += 1;
        return { userId: "user_short" };
      },
    });
    const auth = `Bearer ${makeJwt({ sub: "user_short", exp: Math.floor((current + 10_000) / 1000) })}`;

    await cache.verify(auth);
    assert.equal(calls, 1);

    current += 5_000;
    await cache.verify(auth);
    assert.equal(calls, 1);

    current += 6_000; // past JWT exp
    await cache.verify(auth);
    assert.equal(calls, 2);
  });

  it("never caches failed or rejected verifications", async () => {
    let calls = 0;
    const cache = createHostedAccountCache({
      verifyImpl: async () => {
        calls += 1;
        return calls === 1 ? null : { userId: "user_ok" };
      },
    });
    const auth = "Bearer tok-abc";

    const denied = await cache.verify(auth);
    assert.equal(denied, null);
    assert.equal(cache.size(), 0);

    const allowed = await cache.verify(auth);
    assert.equal(allowed.userId, "user_ok");
    assert.equal(calls, 2);
    assert.equal(cache.size(), 1);
  });

  it("bounds memory with maxEntries eviction", async () => {
    const cache = createHostedAccountCache({
      maxEntries: 2,
      verifyImpl: async ({ authorization }) => ({ userId: authorization }),
    });
    await cache.verify("Bearer tok-1");
    await cache.verify("Bearer tok-2");
    await cache.verify("Bearer tok-3");
    assert.equal(cache.size(), 2);
  });
});
