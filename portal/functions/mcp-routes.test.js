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
import { createCloudApi } from "./cloud-api.mjs";
import { createMcpRoutes, clerkIssuerFromPublishableKey } from "./mcp-routes.mjs";
import { mintGameSessionToken } from "../../js/server/game-session.mjs";

const CLERK_HOST = "clerk.warmersun.com";
const PK_LIVE = `pk_live_${Buffer.from(`${CLERK_HOST}$`).toString("base64")}`;
const ENV = {
  DATABASE_URL: "postgresql://not-used",
  CLERK_SECRET_KEY: "sk_test_fixture_not_real",
  CLERK_PUBLISHABLE_KEY: PK_LIVE,
  FF_PUBLIC_ORIGIN: "https://cloud.warmersun.com",
  FF_CONTENT_PLAN_SLUGS: "cloud",
  FF_TRENDS_BUNDLE_URL: "https://trends.example/bundle.json",
};

const CLERK_JWT_A = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyX2EifQ.sigA";
const CLERK_JWT_B = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyX2IifQ.sigB";
const OAUTH_TOKEN_A = "oat_fixture_alpha_12345";
const REV_HASH = "sha256:" + "b".repeat(64);
const RUN_ID_A = "22222222-2222-2222-2222-222222222222";

function makeMemoryDb({ runStates = {}, runs = {}, subscriptions = {} } = {}) {
  const tokens = [];
  const users = new Set();
  return {
    tokens,
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, " ").trim();
      if (s.startsWith("INSERT INTO users")) {
        users.add(params[0]);
        return { rows: [] };
      }
      if (s.startsWith("SELECT COUNT(*)::int AS n FROM mcp_tokens")) {
        const uid = params[0];
        const now = Date.now();
        const n = tokens.filter(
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
        tokens.push(row);
        return { rows: [row] };
      }
      if (s.startsWith("SELECT id, label, token_prefix FROM mcp_tokens") ||
          s.startsWith("SELECT id, label, token_prefix, created_at")) {
        const uid = params[0];
        const now = Date.now();
        return {
          rows: tokens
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
        const row = tokens.find((r) => r.id === id && r.clerk_user_id === uid && !r.revoked_at);
        if (!row) return { rows: [] };
        row.revoked_at = new Date().toISOString();
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith("SELECT id, clerk_user_id, last_used_at, expires_at, revoked_at FROM mcp_tokens")) {
        const hash = params[0];
        const row = tokens.find((r) => r.token_hash === hash);
        return { rows: row ? [row] : [] };
      }
      if (s.startsWith("UPDATE mcp_tokens SET last_used_at = now()")) {
        const row = tokens.find((r) => r.id === params[0]);
        if (row) row.last_used_at = new Date().toISOString();
        return { rows: [] };
      }
      if (s.startsWith("SELECT run_id, quest_id, year_reached, tutor, board, play, chats, updated_at FROM run_state")) {
        const row = runStates[params[0]];
        return { rows: row ? [row] : [] };
      }
      if (s.startsWith("SELECT status, plan_slug, period_end FROM subscriptions")) {
        const row = subscriptions[params[0]];
        return { rows: row ? [row] : [] };
      }
      if (s.includes("FROM runs WHERE clerk_user_id =")) {
        const [uid, id] = params;
        const row = runs[`${uid}:${id}`];
        return { rows: row ? [row] : [] };
      }
      throw new Error(`Unexpected SQL: ${s}`);
    },
  };
}

function mcpPost(token, body, origin = "https://claude.ai") {
  return new Request("https://cloud.warmersun.com/mcp", {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(body),
  });
}

function makeSampleRunState() {
  return {
    run_id: RUN_ID_A,
    quest_id: "q-grid",
    year_reached: 2029,
    tutor: true,
    updated_at: "2026-12-04T21:00:00.000Z",
    board: {
      tiles: {
        i1: {
          id: "i1",
          kind: "invention",
          techId: "energy",
          polarity: "positive",
          year: 2029,
          howText: "Neighborhood sodium-ion microgrid buffer for summer heat peaks.",
          q: 0,
          r: 0,
          feasibilityPct: 88,
        },
      },
    },
    play: {
      turn: 3,
      waits: 1,
      ap: 2,
      apMax: 3,
      budget: 5,
      will: 4,
      pressure: { grid: 4, heat: 3 },
      selectedTechIds: ["energy", "ai"],
      focusedTechId: "energy",
      packageRef: { packageId: "grid-pack", revision: REV_HASH, questId: "q-grid" },
      challenger: {
        angle: "moloch",
        question: "What stops landlords from pocketing the peak tariff savings?",
        speech: "Split incentives break neighborhood storage rollouts.",
      },
      mission: {
        id: "q-grid",
        title: "Heatwave Blackouts",
        place: "Austin, Texas",
        scene: "Peaker plants trip during a 10-day heat dome.",
        startYear: 2026,
        collapseYear: 2036,
        suggested: ["energy", "ai"],
        packageRef: { packageId: "grid-pack", revision: REV_HASH, questId: "q-grid" },
      },
    },
    chats: {
      activeHistoryKey: "coinventor",
      coinventor: [
        { role: "user", content: "Could sodium-ion handle 45C enclosures?" },
        { role: "assistant", content: "Sodium-ion tolerates heat better than LFP, with lower energy density." },
      ],
      tutor: [],
    },
  };
}

function makeResolvedPackage() {
  return {
    ok: true,
    trust: "official",
    runWorld: { trust: "official" },
    packageRef: { packageId: "grid-pack", revision: REV_HASH, questId: "q-grid" },
    record: {
      id: "q-grid",
      mission: {
        id: "q-grid",
        globalId: "energy",
        title: "Heatwave Blackouts",
        place: "Austin, Texas",
        scene: "Peaker plants trip during a 10-day heat dome.",
        briefMd: "# Grid Fragility\nRoot causes: peak HVAC load and congested transmission.",
        startYear: 2026,
        collapseYear: 2036,
        suggested: ["energy", "ai"],
        pressure: { grid: 4, heat: 3 },
        winMax: { grid: 1, heat: 1 },
        pressureDesc: { grid: "Distribution transformer overload", heat: "Indoor wet-bulb risk" },
        grounding: "Stationary sodium-ion packs reach commercial scale in 2027-2029 with lower fire risk.",
        isLearningModule: true,
        aiTutorContext:
          "LESSON GOAL: Hidden goal.\nRESOURCES:\n- [Grid Basics](https://warmersun.com/lessons/grid/01.html)\nINVENT GATE:\n- Hidden gate.\n",
      },
    },
  };
}

describe("MCP routes & Cloud API integration", () => {
  it("decodes Clerk issuer and serves OAuth 2.1 protected resource metadata", async () => {
    assert.equal(clerkIssuerFromPublishableKey(PK_LIVE), `https://${CLERK_HOST}`);
    const api = createCloudApi({ env: ENV, db: makeMemoryDb() });

    for (const path of [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
    ]) {
      const res = await api.fetch(
        new Request(`https://cloud.warmersun.com${path}`, {
          headers: { Origin: "https://claude.ai" },
        })
      );
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      const body = await res.json();
      assert.equal(body.resource, "https://cloud.warmersun.com/mcp");
      assert.deepEqual(body.authorization_servers, [`https://${CLERK_HOST}`]);
    }
  });

  it("enforces dual auth (OAuth 2.1 + PAT), rejects ff_game/session JWTs, and returns WWW-Authenticate on 401", async () => {
    const db = makeMemoryDb({
      runStates: { user_a: makeSampleRunState() },
      runs: {
        [`user_a:${RUN_ID_A}`]: {
          id: RUN_ID_A,
          clerk_user_id: "user_a",
          quest_id: "q-grid",
          package_id: "grid-pack",
          package_revision: REV_HASH,
          package_quest_id: "q-grid",
        },
      },
    });
    const api = createCloudApi({
      env: ENV,
      db,
      verifyClerk: async (tok) =>
        tok === CLERK_JWT_A ? { sub: "user_a" } : tok === CLERK_JWT_B ? { sub: "user_b" } : null,
      verifyOAuthToken: async (_req, tok) => (tok === OAUTH_TOKEN_A ? { userId: "user_a" } : null),
      resolvePackage: async () => makeResolvedPackage(),
      fetchImpl: async () =>
        Response.json({ tiles: [{ id: "na-ion", techId: "energy", name: "Sodium-Ion Storage" }] }),
    });

    // Missing token -> 401 + WWW-Authenticate pointing to protected resource metadata
    const unauth = await api.fetch(mcpPost("", { jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
    assert.equal(unauth.status, 401);
    assert.ok(
      unauth.headers
        .get("www-authenticate")
        ?.includes('resource_metadata="https://cloud.warmersun.com/.well-known/oauth-protected-resource"')
    );

    // Game session token MUST be rejected on both /mcp and /api/me/mcp-tokens
    const gameJwt = mintGameSessionToken({ userId: "user_a" }, ENV);
    const mcpGameRes = await api.fetch(
      mcpPost(gameJwt, { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
    );
    assert.equal(mcpGameRes.status, 401);
    const patGameRes = await api.fetch(
      new Request("https://cloud.warmersun.com/api/me/mcp-tokens", {
        headers: { Authorization: `Bearer ${gameJwt}` },
      })
    );
    assert.equal(patGameRes.status, 401);

    // Regular Clerk session JWT MUST be rejected on /mcp (only OAuth access tokens or PATs allowed)
    const sessionJwtRes = await api.fetch(
      mcpPost(CLERK_JWT_A, { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
    );
    assert.equal(sessionJwtRes.status, 401);

    // OAuth 2.1 access token works end-to-end
    const initRes = await api.fetch(
      mcpPost(OAUTH_TOKEN_A, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test-client", version: "1.0.0" },
        },
      })
    );
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.result.serverInfo.name, "future-forge");

    // Portal creates a PAT -> PAT works on /mcp -> revoke -> PAT rejected
    const createdRes = await api.fetch(
      new Request("https://cloud.warmersun.com/api/me/mcp-tokens", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${CLERK_JWT_A}`,
          "Content-Type": "application/json",
          Origin: "https://warmersun.com",
        },
        body: JSON.stringify({ label: "Antigravity Laptop", expiresInDays: 90 }),
      })
    );
    assert.equal(createdRes.status, 201);
    const created = await createdRes.json();
    assert.ok(created.rawToken.startsWith("ff_mcp_"));

    const toolsRes = await api.fetch(
      mcpPost(created.rawToken, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
    );
    assert.equal(toolsRes.status, 200);
    const toolsJson = await toolsRes.json();
    const names = toolsJson.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "get_active_session",
      "get_capability_details",
      "get_crisis_and_grounding",
      "get_session_chats",
    ]);
    for (const tool of toolsJson.result.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
    }

    // Call each tool + resource + prompt via PAT
    const activeCall = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "get_active_session", arguments: {} },
        })
      )
    ).json();
    const activeData = JSON.parse(activeCall.result.content[0].text);
    assert.equal(activeData.quest.place, "Austin, Texas");
    assert.equal(activeData.challenger.angle, "moloch");

    const crisisCall = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "get_crisis_and_grounding", arguments: {} },
        })
      )
    ).json();
    const crisisText = crisisCall.result.content[0].text;
    assert.ok(crisisText.includes("peak HVAC load"));
    assert.ok(crisisText.includes("https://warmersun.com/lessons/grid/01.html"));
    assert.equal(crisisText.includes("Hidden goal"), false);
    assert.equal(crisisText.includes("Hidden gate"), false);

    const capCall = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "get_capability_details", arguments: {} },
        })
      )
    ).json();
    const capData = JSON.parse(capCall.result.content[0].text);
    assert.equal(capData.capabilities[0].techId, "energy");
    assert.equal(capData.capabilities[0].officialTrendTiles[0].id, "na-ion");

    const chatCall = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 6,
          method: "tools/call",
          params: { name: "get_session_chats", arguments: { lane: "coinventor", limit: 5 } },
        })
      )
    ).json();
    const chatData = JSON.parse(chatCall.result.content[0].text);
    assert.equal(chatData.chats.coinventor.totalMessages, 2);

    const resRead = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 7,
          method: "resources/read",
          params: { uri: "futureforge://session/active" },
        })
      )
    ).json();
    assert.equal(JSON.parse(resRead.result.contents[0].text).quest.questId, "q-grid");

    const promptGet = await (
      await api.fetch(
        mcpPost(created.rawToken, {
          jsonrpc: "2.0",
          id: 8,
          method: "prompts/get",
          params: { name: "research_capability", arguments: { techId: "energy" } },
        })
      )
    ).json();
    assert.ok(promptGet.result.messages[0].content.text.includes('"energy"'));

    // User B cannot revoke User A's token
    const crossDel = await api.fetch(
      new Request(`https://cloud.warmersun.com/api/me/mcp-tokens/${created.token.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${CLERK_JWT_B}` },
      })
    );
    assert.equal(crossDel.status, 404);

    // User A revokes -> PAT immediately stops working
    const delRes = await api.fetch(
      new Request(`https://cloud.warmersun.com/api/me/mcp-tokens/${created.token.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${CLERK_JWT_A}` },
      })
    );
    assert.equal(delRes.status, 200);
    const afterRevoke = await api.fetch(
      mcpPost(created.rawToken, { jsonrpc: "2.0", id: 9, method: "tools/list", params: {} })
    );
    assert.equal(afterRevoke.status, 401);
  });

  it("gates paid quests and enforces per-user rate limiting", async () => {
    const db = makeMemoryDb({
      runStates: { user_a: makeSampleRunState() },
      runs: {
        [`user_a:${RUN_ID_A}`]: {
          id: RUN_ID_A,
          clerk_user_id: "user_a",
          quest_id: "q-grid",
          package_id: "grid-pack",
          package_revision: REV_HASH,
          package_quest_id: "q-grid",
        },
      },
    });
    const mcp = createMcpRoutes({
      env: ENV,
      db,
      verifyOAuthToken: async () => ({ userId: "user_a" }),
      resolvePackage: async (_ref, { entitled }) =>
        entitled
          ? makeResolvedPackage()
          : { ok: false, code: "paid_plan_required", status: 402 },
      rateLimitPerMin: 2,
    });

    const first = await (
      await mcp.fetchMcp(
        mcpPost(OAUTH_TOKEN_A, {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_active_session", arguments: {} },
        })
      )
    ).json();
    assert.equal(first.result.isError, true);
    assert.ok(first.result.content[0].text.includes("paid_plan_required"));

    const second = await mcp.fetchMcp(
      mcpPost(OAUTH_TOKEN_A, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
    );
    assert.equal(second.status, 200);

    const third = await mcp.fetchMcp(
      mcpPost(OAUTH_TOKEN_A, { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} })
    );
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get("retry-after")) >= 1);
  });
});
