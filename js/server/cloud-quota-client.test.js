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
import {
  cloudAiEnabled,
  quotaKindForRoute,
  reserveCloudQuota,
  reserveCloudQuotaForUser,
  settleCloudQuota,
  settleCloudQuotaReliable,
  withCloudQuota,
  applyQuotaFailure,
} from "./cloud-quota-client.mjs";

describe("cloud quota client", () => {
  it("stays off unless FF_CLOUD_AI is set", () => {
    assert.equal(cloudAiEnabled({}), false);
    assert.equal(cloudAiEnabled({ FF_CLOUD_AI: "1" }), true);
  });

  it("maps expensive routes onto quota kinds", () => {
    assert.equal(quotaKindForRoute("co-invent"), "text");
    assert.equal(quotaKindForRoute("vision"), "image");
    assert.equal(quotaKindForRoute("idea-image"), "image");
    assert.equal(quotaKindForRoute("market-image"), "image");
    assert.equal(quotaKindForRoute("tts"), "tts");
    assert.equal(quotaKindForRoute("voice"), "voice");
  });

  it("does not call the provider when reserve is 402 or the portal is down", async () => {
    let calls = 0;
    const denied = await withCloudQuota({
      reserve: async () => ({ ok: false, status: 402, error: "subscription_required" }),
      call: async () => {
        calls += 1;
        return { ok: true };
      },
      settle: async () => ({ ok: true }),
    });
    assert.equal(denied.ok, false);
    assert.equal(calls, 0);

    const fetchImpl = async () => {
      throw new Error("offline");
    };
    const down = await reserveCloudQuota({
      kind: "text",
      authorization: "Bearer jwt",
      env: { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "s" },
      fetchImpl,
    });
    assert.equal(down.ok, false);
    assert.equal(down.status, 503);
    assert.equal(calls, 0);
  });

  it("fails closed when the hosted game has no portal or secret", async () => {
    const missing = await reserveCloudQuota({
      kind: "text",
      authorization: "Bearer jwt",
      env: { FF_CLOUD_AI: "1" },
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.error, "quota_unavailable");
  });

  it("unsigned hosted play is subscription_required before fetch", async () => {
    const d = await reserveCloudQuota({
      kind: "image",
      authorization: "",
      env: { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "s" },
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    assert.equal(d.status, 402);
    assert.equal(d.error, "subscription_required");
    assert.equal(d.subscribeUrl, "https://portal.example/subscribe");
  });

  it("uses the configured browser UI for unsigned and unavailable quota links, not the API origin", async () => {
    const env = {
      FF_CLOUD_AI: "1",
      FF_PORTAL_URL: "https://function.example/",
      FF_PORTAL_UI_URL: "https://warmersun.com/portal/",
      FF_API_SECRET: "s",
    };
    const unsigned = await reserveCloudQuota({ kind: "text", env, fetchImpl: async () => {
      throw new Error("should not fetch");
    } });
    assert.equal(unsigned.subscribeUrl, "https://warmersun.com/portal/subscribe");

    const down = await reserveCloudQuota({
      kind: "text", authorization: "Bearer jwt", env,
      fetchImpl: async (url) => {
        assert.equal(url, "https://function.example/api/me/ai/reserve");
        throw new Error("offline");
      },
    });
    assert.equal(down.status, 503);
    assert.equal(down.subscribeUrl, "https://warmersun.com/portal/subscribe");
  });

  it("uses the browser UI on API denial and successful reservation without subscribeUrl", async () => {
    const env = {
      FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://function.example",
      FF_PORTAL_UI_URL: "https://warmersun.com/portal/", FF_API_SECRET: "s",
    };
    for (const [status, payload, expectedOk] of [
      [402, { ok: false, error: "subscription_required" }, false],
      [200, { ok: true, reservationId: "r1" }, true],
    ]) {
      const result = await reserveCloudQuota({
        kind: "text", authorization: "Bearer jwt", env,
        fetchImpl: async (url) => {
          assert.equal(url, "https://function.example/api/me/ai/reserve");
          return { ok: status === 200, status, json: async () => payload };
        },
      });
      assert.equal(result.ok, expectedOk);
      assert.equal(result.subscribeUrl, "https://warmersun.com/portal/subscribe");
    }
  });

  it("retains the legacy API-origin fallback when no UI URL is configured", async () => {
    const result = await reserveCloudQuota({
      kind: "text", env: { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example" },
    });
    assert.equal(result.subscribeUrl, "https://portal.example/subscribe");
  });

  it("keeps the configured UI link when the API origin is missing", async () => {
    const result = await reserveCloudQuota({
      kind: "text", authorization: "Bearer jwt",
      env: { FF_CLOUD_AI: "1", FF_PORTAL_UI_URL: "https://warmersun.com/portal/" },
      fetchImpl: async () => { throw new Error("should not fetch"); },
    });
    assert.equal(result.status, 503);
    assert.equal(result.subscribeUrl, "https://warmersun.com/portal/subscribe");
  });

  it("preserves a subscription link returned by the trusted API", async () => {
    const result = await reserveCloudQuota({
      kind: "text", authorization: "Bearer jwt",
      env: {
        FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://function.example",
        FF_PORTAL_UI_URL: "https://warmersun.com/portal/", FF_API_SECRET: "s",
      },
      fetchImpl: async () => ({
        ok: true, status: 200,
        json: async () => ({ ok: true, subscribeUrl: "https://warmersun.com/portal/subscribe?plan=cloud" }),
      }),
    });
    assert.equal(result.subscribeUrl, "https://warmersun.com/portal/subscribe?plan=cloud");
  });

  it("leaves the hold when settle fails after the provider call", async () => {
    const settles = [];
    const out = await withCloudQuota({
      reserve: async () => ({
        ok: true,
        reservationId: "r1",
        userId: "user_1",
        settleToken: "tok",
      }),
      call: async () => ({ ok: true }),
      measure: () => ({ inputTokens: 4, outputTokens: 2 }),
      settle: async (_id, measure) => {
        settles.push(measure);
        return { ok: false, status: 503 };
      },
    });
    assert.equal(out.ok, true);
    assert.equal(out.result.ok, true);
    assert.equal(settles.length, 1);
    assert.ok(!settles[0].release);
    assert.equal(settles[0].userId, "user_1");
    assert.equal(settles[0].settleToken, "tok");
    assert.equal(settles[0].inputTokens, 4);
  });

  it("releases the hold when the provider throws", async () => {
    const settles = [];
    await assert.rejects(
      () =>
        withCloudQuota({
          reserve: async () => ({
            ok: true,
            reservationId: "r1",
            userId: "user_1",
            settleToken: "tok",
          }),
          call: async () => {
            throw new Error("xai");
          },
          settle: async (_id, measure) => {
            settles.push(measure);
            return { ok: true };
          },
        }),
      /xai/
    );
    assert.equal(settles.length, 1);
    assert.equal(settles[0].release, true);
  });

  it("retains the hold when the thrown outcome says usage is unknown", async () => {
    const settles = [];
    const err = new Error("dropped");
    err.quotaOutcome = "retain";
    await assert.rejects(
      () =>
        withCloudQuota({
          reserve: async () => ({ ok: true, reservationId: "r1", userId: "user_1", settleToken: "tok" }),
          call: async () => {
            throw err;
          },
          settle: async (_id, measure) => {
            settles.push(measure);
            return { ok: true };
          },
        }),
      /dropped/
    );
    assert.equal(settles.length, 0);
  });

  it("settles known usage when structured output is rejected", async () => {
    const settles = [];
    const err = new Error("malformed_output");
    err.quotaOutcome = "settle";
    err.quotaMeasure = { inputTokens: 9, outputTokens: 4 };
    await assert.rejects(
      () =>
        withCloudQuota({
          reserve: async () => ({ ok: true, reservationId: "r1", userId: "user_1", settleToken: "tok" }),
          call: async () => {
            throw err;
          },
          settle: async (_id, measure) => {
            settles.push(measure);
            return { ok: true };
          },
        }),
      /malformed_output/
    );
    assert.equal(settles.length, 1);
    assert.equal(settles[0].inputTokens, 9);
    assert.equal(settles[0].outputTokens, 4);
    assert.equal(settles[0].release, undefined);
  });

  it("skips settle when the successful measure says retain", async () => {
    const settles = [];
    const out = await withCloudQuota({
      reserve: async () => ({ ok: true, reservationId: "r1", userId: "user_1", settleToken: "tok" }),
      call: async () => ({ _quotaUnknown: true }),
      measure: (result) => (result._quotaUnknown ? { retain: true } : { inputTokens: 0, outputTokens: 0 }),
      settle: async (_id, measure) => {
        settles.push(measure);
        return { ok: true };
      },
    });
    assert.equal(out.ok, true);
    assert.equal(settles.length, 0);
    await applyQuotaFailure(async () => {
      throw new Error("should not settle");
    }, { quotaOutcome: "retain" });
  });

  it("preserves only confirmed settlement evidence on retry, not in the result", async () => {
    let attempts = 0;
    const env = { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "s" };
    const out = await withCloudQuota({
      reserve: async () => ({ ok: true, reservationId: "r", userId: "user_1", settleToken: "tok" }),
      call: async () => ({ cards: [] }), measure: () => ({ inputTokens: 10, outputTokens: 11 }),
      settle: (reservationId, measure) => settleCloudQuotaReliable({ reservationId, ...measure, env,
        fetchImpl: async () => {
          if (++attempts === 1) throw new Error("reply lost");
          return Response.json({ ok: true, actualMicro: 7, verified: true, idempotent: true, settleToken: "private" });
        } }),
    });
    assert.equal(attempts, 2);
    assert.deepEqual(out.result, { cards: [] });
    assert.deepEqual(out.settlement, { ok: true, actualMicro: 7, verified: true, idempotent: true });
    for (const actualMicro of [null, undefined, -1, 0.5, "0", Number.MAX_SAFE_INTEGER + 1, 0]) {
      const result = await settleCloudQuotaReliable({ env, reservationId: "r", userId: "user_1", settleToken: "tok",
        fetchImpl: async () => Response.json({ ok: true, actualMicro, verified: true }) });
      assert.equal(result.verified, actualMicro === 0);
      assert.equal(result.actualMicro, actualMicro === 0 ? 0 : null);
    }
  });

  it("does not trust a partial or duplicate-key settlement as verified pricing evidence", async () => {
    const env = { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "fixture" };
    for (const reply of [new Response('{"ok":true,"verified":false,"veri\\u0066ied":true,"actualMicro":7}'),
      Response.json({ ok: true, verified: true, actualMicro: 7 }, { status: 206 })]) {
      const settlement = await settleCloudQuota({ env, reservationId: "r", userId: "user_1", settleToken: "tok",
        fetchImpl: async () => reply });
      assert.equal(settlement.ok, false);
    }
  });

  it("does not release an ambiguous charge on a thrown settlement", async () => {
    const requests = [];
    const out = await withCloudQuota({
      reserve: async () => ({ ok: true, reservationId: "r", userId: "user_1", settleToken: "tok" }),
      call: async () => ({}), measure: () => ({ bill: true }),
      settle: async (_, measure) => { requests.push(measure); throw new Error("lost reply"); },
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].bill, true);
    assert.equal(out.settlement.verified, false);
  });

  it("retries a failed settle and then succeeds", async () => {
    let n = 0;
    const env = { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "s" };
    const result = await settleCloudQuotaReliable({
      reservationId: "r1",
      userId: "user_1",
      settleToken: "tok",
      inputTokens: 3,
      outputTokens: 1,
      env,
      fetchImpl: async () => {
        n += 1;
        if (n < 3) {
          return { ok: false, status: 503, json: async () => ({ ok: false, error: "quota_unavailable" }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    });
    assert.equal(result.ok, true);
    assert.equal(n, 3);
  });

  it("room reserve without a grant does not call portal", async () => {
    const d = await reserveCloudQuotaForUser({
      userId: "user_1",
      kind: "text",
      env: { FF_CLOUD_AI: "1", FF_PORTAL_URL: "https://portal.example", FF_API_SECRET: "s" },
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    assert.equal(d.status, 503);
    assert.equal(d.error, "quota_unavailable");
  });
});
