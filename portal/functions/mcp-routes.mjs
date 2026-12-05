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
 * Read-only remote MCP server and PAT management routes for Neon Functions.
 *
 * Public/Bearer-authenticated routes (no cookies, safe for cross-origin MCP clients):
 *   - GET  /.well-known/oauth-protected-resource
 *   - GET  /.well-known/oauth-protected-resource/mcp
 *   - POST /mcp  (Streamable HTTP JSON-RPC via @modelcontextprotocol/sdk)
 *
 * Portal Clerk-authenticated routes (strict CORS via parent cloud-api.mjs):
 *   - GET    /api/me/mcp-tokens
 *   - POST   /api/me/mcp-tokens
 *   - DELETE /api/me/mcp-tokens/:id
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { createClerkClient } from "@clerk/backend";
import { normalizeClerkUserId } from "../../js/server/clerk-id.mjs";
import { isGameSessionToken } from "../../js/server/game-session.mjs";
import { contentEntitled } from "../../js/server/ai-quota.mjs";
import {
  ownerRunLoader,
  resolveRunPackageBinding,
  sanitizeBoundRunState,
} from "../../js/server/run-package-binding.mjs";
import { createHostedPackageResolverFromEnv } from "../../js/server/hosted-package-resolver.mjs";
import {
  fetchObjectQuestCatalog,
  questsBucketFromEnv,
  questsObjectPrefixFromEnv,
} from "../../js/server/quest-object-storage.mjs";
import {
  DEFAULT_QUESTS_REMOTE_URL,
  fetchRemoteQuestCatalog,
} from "../../js/quests-remote.mjs";
import {
  MCP_MAX_ACTIVE_TOKENS,
  authenticateMcpPat,
  createMcpToken,
  isMcpPat,
  listActiveMcpTokens,
  parseCreateMcpTokenBody,
  revokeMcpToken,
} from "../../js/server/mcp-tokens.mjs";
import {
  buildActiveSessionView,
  buildCapabilityDetailsView,
  buildCrisisAndGroundingView,
  buildSessionChatsView,
  fetchCachedTrendBundle,
  hydrateActiveSessionContext,
} from "../../js/server/mcp-session-context.mjs";

const MCP_RATE_LIMIT_DEFAULT = 60;
const MCP_RATE_WINDOW_MS = 60_000;
const TOKEN_BODY_MAX_BYTES = 2048;
const MCP_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/**
 * Decode Clerk Frontend API host from publishable key (pk_live_... / pk_test_...).
 * @param {unknown} publishableKey
 * @returns {string|null}
 */
export function clerkIssuerFromPublishableKey(publishableKey) {
  const parts = String(publishableKey || "").trim().split("_");
  if (parts.length < 3) return null;
  let host;
  try {
    host = Buffer.from(parts.slice(2).join("_"), "base64")
      .toString("utf8")
      .replace(/\$$/, "")
      .trim();
  } catch {
    return null;
  }
  if (!/^[a-z0-9.-]+$/i.test(host) || !host.includes(".") || host.startsWith(".") || host.endsWith(".")) {
    return null;
  }
  return `https://${host}`;
}

/**
 * @param {Record<string, string|undefined>} env
 * @returns {string|null}
 */
export function clerkIssuerUrlFromEnv(env = process.env) {
  const explicit = String(env.FF_CLERK_ISSUER_URL || "").trim().replace(/\/$/, "");
  if (/^https:\/\/[a-z0-9.-]+$/i.test(explicit)) return explicit;
  return clerkIssuerFromPublishableKey(env.CLERK_PUBLISHABLE_KEY || env.FF_CLERK_PUBLISHABLE_KEY);
}

/**
 * @param {Record<string, string|undefined>} env
 * @param {Request} request
 */
export function mcpPublicOrigin(env, request) {
  const raw = String(env.FF_PUBLIC_ORIGIN || "").trim().replace(/\/$/, "");
  if (/^https?:\/\/[^/\s]+$/i.test(raw)) return raw;
  try {
    return new URL(request.url).origin;
  } catch {
    return "https://cloud.warmersun.com";
  }
}

function bearerToken(request) {
  const match = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] || "";
}

function jsonReply(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

async function readJsonBody(request, maxBytes) {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) {
    throw Object.assign(new Error("large"), { status: 413 });
  }
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type") || "")) {
    throw Object.assign(new Error("json_required"), { status: 400 });
  }
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw Object.assign(new Error("large"), { status: 413 });
    }
    chunks.push(Buffer.from(value));
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
}

function createRateLimiter(limitPerMin, nowFn) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();
  return function allow(userId) {
    const limit = Math.max(1, Number(limitPerMin) || MCP_RATE_LIMIT_DEFAULT);
    const nowMs = nowFn().getTime();
    const cutoff = nowMs - MCP_RATE_WINDOW_MS;
    const prev = buckets.get(userId) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= limit) {
      buckets.set(userId, recent);
      const retrySec = Math.max(1, Math.ceil((recent[0] + MCP_RATE_WINDOW_MS - nowMs) / 1000));
      return { ok: false, retrySec };
    }
    recent.push(nowMs);
    buckets.set(userId, recent);
    if (buckets.size > 1000) {
      for (const [key, list] of buckets) {
        if (!list.length || list[list.length - 1] <= cutoff) buckets.delete(key);
      }
    }
    return { ok: true, retrySec: 0 };
  };
}

function toolJsonResult(payload) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
  };
}

function toolErrorResult(code, message) {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: code, message }, null, 2) }],
  };
}

/**
 * Create the MCP + PAT route handler slice.
 */
export function createMcpRoutes({
  db,
  env = process.env,
  loadCatalog,
  fetchImpl,
  readObjectText,
  resolvePackage,
  verifyOAuthToken,
  enforcePackageCatalog = false,
  now = () => new Date(),
  rateLimitPerMin = MCP_RATE_LIMIT_DEFAULT,
} = {}) {
  const checkRate = createRateLimiter(rateLimitPerMin, now);

  let clerkClient = null;
  function getClerkClient() {
    const secretKey = String(env.CLERK_SECRET_KEY || env.FF_CLERK_SECRET_KEY || "").trim();
    const publishableKey = String(
      env.CLERK_PUBLISHABLE_KEY || env.FF_CLERK_PUBLISHABLE_KEY || ""
    ).trim();
    if (!secretKey || !publishableKey) return null;
    if (!clerkClient) {
      clerkClient = createClerkClient({ secretKey, publishableKey });
    }
    return clerkClient;
  }

  async function defaultVerifyOAuth(request) {
    const client = getClerkClient();
    if (!client) return null;
    try {
      const state = await client.authenticateRequest(request, {
        acceptsToken: "oauth_token",
      });
      if (!state?.isAuthenticated) return null;
      const auth = typeof state.toAuth === "function" ? state.toAuth() : null;
      const userId = normalizeClerkUserId(auth?.userId || auth?.subject);
      return userId ? { userId, authType: "oauth" } : null;
    } catch {
      return null;
    }
  }

  async function authenticateMcpRequest(request) {
    const token = bearerToken(request);
    if (!token) return { ok: false, error: "missing_token" };
    if (isMcpPat(token)) {
      const pat = await authenticateMcpPat(db, token, { now });
      if (!pat.ok) return { ok: false, error: pat.error };
      return { ok: true, userId: pat.userId, authType: "pat" };
    }
    // Never accept internal ff_game device tokens on /mcp.
    if (isGameSessionToken(token)) {
      return { ok: false, error: "invalid_token" };
    }
    const verified = verifyOAuthToken
      ? await verifyOAuthToken(request, token)
      : await defaultVerifyOAuth(request);
    const userId = normalizeClerkUserId(verified?.userId || verified?.sub);
    if (!userId) return { ok: false, error: "invalid_token" };
    return { ok: true, userId, authType: "oauth" };
  }

  async function catalog({ force = false } = {}) {
    if (loadCatalog) return loadCatalog({ force });
    const bucket = questsBucketFromEnv(env);
    if (bucket) {
      return fetchObjectQuestCatalog({
        bucket,
        prefix: questsObjectPrefixFromEnv(env),
        readText: readObjectText,
        force,
      });
    }
    const configured = env.FF_QUESTS_REMOTE_URL;
    const remoteUrl =
      configured === undefined ? DEFAULT_QUESTS_REMOTE_URL : String(configured).trim();
    return fetchRemoteQuestCatalog(
      remoteUrl && !/^(0|off|false)$/i.test(remoteUrl) ? remoteUrl : null,
      { force, tryFallbacks: false, fetchImpl }
    );
  }

  const hosted = createHostedPackageResolverFromEnv({ env, loadCatalog: catalog, fetchImpl });

  async function resolveForUser(ref, { userId } = {}) {
    const ident = { enabled: true, signedIn: true, userId };
    let paid = false;
    try {
      const sub = (
        await db.query(
          "SELECT status, plan_slug, period_end FROM subscriptions WHERE clerk_user_id = $1",
          [userId]
        )
      ).rows?.[0];
      paid = contentEntitled({
        status: sub?.status,
        planSlug: sub?.plan_slug,
        periodEnd: sub?.period_end,
        env,
      });
    } catch {
      paid = false;
    }
    return resolvePackage
      ? resolvePackage(ref, { userId, identity: ident, entitled: paid })
      : hosted.resolve(ref, { identity: ident, entitled: paid });
  }

  async function loadHydratedSession(userId, { includeTrends = false } = {}) {
    if (!db) {
      return { ok: false, code: "db_unavailable", message: "Cloud database is temporarily unavailable." };
    }
    const r = (
      await db.query(
        `SELECT run_id, quest_id, year_reached, tutor, board, play, chats, updated_at
         FROM run_state WHERE clerk_user_id = $1`,
        [userId]
      )
    ).rows?.[0];

    if (!r) {
      return { ok: true, hydrated: hydrateActiveSessionContext({ state: null }) };
    }

    const rawState = {
      runId: r.run_id,
      questId: r.quest_id,
      year: r.year_reached,
      tutor: Boolean(r.tutor),
      board: r.board,
      play: r.play || null,
      chats: r.chats || null,
      updatedAt: r.updated_at,
    };

    const identity = { enabled: true, signedIn: true, userId };
    let resolvedPackage = null;
    const resolving = async (ref, ctx) => {
      const res = await resolveForUser(ref, ctx);
      if (res?.ok) resolvedPackage = res;
      return res;
    };

    const bound = await resolveRunPackageBinding(rawState, {
      userId,
      identity,
      loadRun: ownerRunLoader(db),
      resolvePackage: resolving,
    });
    const checked = sanitizeBoundRunState(bound);
    if (!checked.ok) {
      if (checked.status === 402) {
        return {
          ok: false,
          code: "paid_plan_required",
          message:
            "Your active Future Forge Quest requires an active Warmer Sun Cloud subscription to access its quest package.",
        };
      }
      return {
        ok: false,
        code: checked.code || "session_unavailable",
        message: "Unable to resolve the active Future Forge session package.",
      };
    }

    const trendTiles = includeTrends
      ? await fetchCachedTrendBundle({ env, fetchImpl, now: () => now().getTime() })
      : [];

    const hydrated = hydrateActiveSessionContext({
      state: checked.state,
      resolvedPackage,
      trendTiles,
    });
    return { ok: true, hydrated };
  }

  function buildMcpServerForUser(userId) {
    const server = new McpServer({
      name: "future-forge",
      version: "1.0.0",
    });

    /** @type {Promise<Awaited<ReturnType<typeof loadHydratedSession>>>|null} */
    let cachedBase = null;
    /** @type {Promise<Awaited<ReturnType<typeof loadHydratedSession>>>|null} */
    let cachedWithTrends = null;

    const getSession = (includeTrends = false) => {
      if (includeTrends) {
        if (!cachedWithTrends) cachedWithTrends = loadHydratedSession(userId, { includeTrends: true });
        return cachedWithTrends;
      }
      if (!cachedBase) cachedBase = loadHydratedSession(userId, { includeTrends: false });
      return cachedBase;
    };

    server.registerTool(
      "get_active_session",
      {
        title: "Get Active Future Forge Session",
        description:
          "Read-only overview of the user's active Future Forge Quest session: place, year, crisis pressure meters, active rules, selected/focused technologies, active challenger prompt, invention draft, Pathway Workshop board, workbench state, and sync timestamp.",
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async () => {
        const res = await getSession(false);
        if (!res.ok) return toolErrorResult(res.code, res.message);
        return toolJsonResult(buildActiveSessionView(res.hydrated));
      }
    );

    server.registerTool(
      "get_crisis_and_grounding",
      {
        title: "Get Crisis Brief, Grounding & World Clock",
        description:
          "Read-only deep dossier on the active Future Forge crisis: full problem brief, crisis root causes & meter descriptions, local rules, authoritative grounding document, cited companion source & scenario premise/grants, world clock milestones, predictions bank, and public lesson reading links.",
        inputSchema: {
          includePredictionsBank: z
            .boolean()
            .optional()
            .describe("Include the full pinned predictions bank (default true)."),
        },
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async (args) => {
        const res = await getSession(false);
        if (!res.ok) return toolErrorResult(res.code, res.message);
        return toolJsonResult(
          buildCrisisAndGroundingView(res.hydrated, {
            includePredictionsBank: args?.includePredictionsBank,
          })
        );
      }
    );

    server.registerTool(
      "get_capability_details",
      {
        title: "Get Emerging Technology Capability & Trend Details",
        description:
          "Read-only capability dossier for emerging technologies in the active session: catalog description, readiness horizon, compounding trend curves, milestones, use cases, external source citations, and related predictions. Defaults to the user's focused, selected, and quest-suggested technologies.",
        inputSchema: {
          techIds: z
            .array(z.string().min(1).max(60))
            .max(12)
            .optional()
            .describe("Optional list of Future Forge tech IDs to inspect (defaults to active session techs)."),
        },
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async (args) => {
        const res = await getSession(true);
        if (!res.ok) return toolErrorResult(res.code, res.message);
        return toolJsonResult(
          buildCapabilityDetailsView(res.hydrated, { techIds: args?.techIds })
        );
      }
    );

    server.registerTool(
      "get_session_chats",
      {
        title: "Get Co-Inventor & Tutor Conversation History",
        description:
          "Read-only transcript of the user's recent conversation with the in-game AI Co-Inventor and/or Tutor, plus workbench arguments and idea sparks.",
        inputSchema: {
          lane: z
            .enum(["all", "coinventor", "tutor"])
            .optional()
            .describe("Which chat lane to return (default 'all')."),
          limit: z
            .number()
            .int()
            .min(1)
            .max(80)
            .optional()
            .describe("Maximum number of most recent messages per lane (default 20, max 80)."),
        },
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async (args) => {
        const res = await getSession(false);
        if (!res.ok) return toolErrorResult(res.code, res.message);
        return toolJsonResult(
          buildSessionChatsView(res.hydrated, {
            lane: args?.lane,
            limit: args?.limit,
          })
        );
      }
    );

    // Matching read-only MCP Resources
    const registerJsonResource = (name, uri, title, description, loader) => {
      server.registerResource(
        name,
        uri,
        { title, description, mimeType: "application/json" },
        async () => {
          const payload = await loader();
          return {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(payload, null, 2),
              },
            ],
          };
        }
      );
    };

    registerJsonResource(
      "active_session",
      "futureforge://session/active",
      "Active Future Forge Session",
      "Overview of the active Future Forge Quest, crisis meters, board pathways, and focused capabilities.",
      async () => {
        const res = await getSession(false);
        return res.ok ? buildActiveSessionView(res.hydrated) : { error: res.code, message: res.message };
      }
    );

    registerJsonResource(
      "crisis_grounding",
      "futureforge://session/crisis-grounding",
      "Crisis Brief, Grounding & World Clock",
      "Full problem brief, crisis root causes, rules, grounding, companion source/premise, predictions bank, and reading resources.",
      async () => {
        const res = await getSession(false);
        return res.ok
          ? buildCrisisAndGroundingView(res.hydrated, { includePredictionsBank: true })
          : { error: res.code, message: res.message };
      }
    );

    registerJsonResource(
      "capabilities",
      "futureforge://session/capabilities",
      "Active Session Capabilities & Trends",
      "Catalog details, compounding trends, milestones, and source citations for the active session's technologies.",
      async () => {
        const res = await getSession(true);
        return res.ok
          ? buildCapabilityDetailsView(res.hydrated)
          : { error: res.code, message: res.message };
      }
    );

    registerJsonResource(
      "session_chats",
      "futureforge://session/chats",
      "Co-Inventor & Tutor Chats",
      "Recent conversation history with the Future Forge Co-Inventor and Tutor, plus workbench arguments.",
      async () => {
        const res = await getSession(false);
        return res.ok
          ? buildSessionChatsView(res.hydrated, { lane: "all", limit: 30 })
          : { error: res.code, message: res.message };
      }
    );

    // Starter Research Prompts
    server.registerPrompt(
      "research_crisis",
      {
        title: "Deep Research: Active Crisis Root Causes",
        description:
          "Load the active Future Forge Quest crisis brief and grounding, then research real-world root causes, systemic drivers, and local constraints.",
      },
      () => ({
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text:
                "Call `get_active_session` and `get_crisis_and_grounding` from Future Forge. " +
                "Then help me do deep research on the root causes of this crisis in its specific place and year: " +
                "break down the physical, economic, institutional, and local constraints driving each crisis meter, " +
                "note any active rules or scenario assumptions, and suggest key questions to investigate. " +
                "Focus on helping me understand the problem deeply rather than writing my invention for me unless I ask.",
            },
          },
        ],
      })
    );

    server.registerPrompt(
      "research_capability",
      {
        title: "Deep Research: Emerging Technology Capability",
        description:
          "Load capability details, compounding trends, and grounding for a technology in the active session to study how it works and its honest limits.",
        argsSchema: {
          techId: z
            .string()
            .optional()
            .describe("Optional Future Forge tech ID to focus on (defaults to focused/selected tech)."),
        },
      },
      (args) => ({
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text:
                `Call \`get_capability_details\`${args?.techId ? ` with techIds: [${JSON.stringify(args.techId)}]` : ""} ` +
                "and `get_crisis_and_grounding` from Future Forge. " +
                "Then give me a deep, honest research briefing on the underlying engineering/physics, " +
                "what works today vs what is projected by the session's calendar year, the compounding trend curves and citations, " +
                "key bottlenecks and failure modes, and how this capability could (or could not) address the active local crisis.",
            },
          },
        ],
      })
    );

    server.registerPrompt(
      "investigate_challenger",
      {
        title: "Deep Research: Challenger Pushback & Trade-offs",
        description:
          "Inspect the active challenger objection or open workbench arguments and research real-world precedents and failure modes.",
      },
      () => ({
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text:
                "Call `get_active_session` and `get_session_chats` from Future Forge. " +
                "Inspect the active challenger question/objection, any concern tiles on the pathway board, and open workbench arguments. " +
                "Research real-world historical precedents, incentive traps, and engineering or governance mechanisms that illuminate this trade-off " +
                "so I can decide how to strengthen my design.",
            },
          },
        ],
      })
    );

    return server;
  }

  /**
   * Handle public/MCP endpoints (`/.well-known/oauth-protected-resource*` and `/mcp`).
   * Returns null for paths not owned by this handler.
   * @param {Request} request
   */
  async function fetchMcp(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const publicOrigin = mcpPublicOrigin(env, request);

    if (
      path === "/.well-known/oauth-protected-resource" ||
      path === "/.well-known/oauth-protected-resource/mcp"
    ) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
          },
        });
      }
      if (request.method !== "GET") {
        return jsonReply({ ok: false, error: "method_not_allowed" }, 405, {
          Allow: "GET, OPTIONS",
          "Access-Control-Allow-Origin": "*",
        });
      }
      const issuer = clerkIssuerUrlFromEnv(env);
      if (!issuer) {
        return jsonReply({ ok: false, error: "oauth_unconfigured" }, 503, {
          "Access-Control-Allow-Origin": "*",
        });
      }
      return Response.json(
        {
          resource: `${publicOrigin}/mcp`,
          authorization_servers: [issuer],
          bearer_methods_supported: ["header"],
          scopes_supported: ["openid", "profile"],
        },
        {
          status: 200,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=300",
          },
        }
      );
    }

    if (path !== "/mcp") return null;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...MCP_CORS_HEADERS,
          "Cache-Control": "no-store",
          "Access-Control-Max-Age": "600",
        },
      });
    }

    if (request.method !== "POST") {
      return jsonReply({ ok: false, error: "method_not_allowed" }, 405, {
        ...MCP_CORS_HEADERS,
        Allow: "POST, OPTIONS",
      });
    }

    const auth = await authenticateMcpRequest(request);
    if (!auth.ok) {
      const metadataUrl = `${publicOrigin}/.well-known/oauth-protected-resource`;
      const wwwAuth =
        auth.error === "missing_token"
          ? `Bearer resource_metadata="${metadataUrl}"`
          : `Bearer error="invalid_token", resource_metadata="${metadataUrl}"`;
      return jsonReply({ ok: false, error: auth.error }, 401, {
        ...MCP_CORS_HEADERS,
        "WWW-Authenticate": wwwAuth,
      });
    }

    const rate = checkRate(auth.userId);
    if (!rate.ok) {
      return jsonReply({ ok: false, error: "rate_limited" }, 429, {
        ...MCP_CORS_HEADERS,
        "Retry-After": String(rate.retrySec),
      });
    }

    const server = buildMcpServerForUser(auth.userId);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: 64 * 1024,
    });
    try {
      await server.connect(transport);
      const mcpRes = await transport.handleRequest(request);
      const headers = new Headers(mcpRes.headers);
      for (const [k, v] of Object.entries(MCP_CORS_HEADERS)) headers.set(k, v);
      headers.set("Cache-Control", "no-store");
      return new Response(mcpRes.body, {
        status: mcpRes.status,
        statusText: mcpRes.statusText,
        headers,
      });
    } finally {
      try {
        await server.close();
      } catch {
        /* ignore cleanup errors */
      }
    }
  }

  /**
   * Handle Portal-authenticated PAT management routes (`/api/me/mcp-tokens*`).
   * Caller MUST verify a genuine Clerk session JWT (never an ff_game token) and pass identity.
   * @param {Request} request
   * @param {{ enabled?: boolean, signedIn?: boolean, userId?: string|null, invalidToken?: boolean, missingToken?: boolean, isGameSession?: boolean }} identity
   */
  async function fetchTokenRoutes(request, identity) {
    const url = new URL(request.url);
    const path = url.pathname;
    const isRoot = path === "/api/me/mcp-tokens";
    const idMatch = path.match(/^\/api\/me\/mcp-tokens\/([^/]+)$/);
    if (!isRoot && !idMatch) return null;

    if (isRoot && !["GET", "POST"].includes(request.method)) {
      return jsonReply({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
    }
    if (idMatch && request.method !== "DELETE") {
      return jsonReply({ ok: false, error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    }

    if (!identity?.enabled) return jsonReply({ ok: false, error: "clerk_disabled" }, 404);
    if (!identity.signedIn || !identity.userId || identity.isGameSession) {
      const err = identity.invalidToken || identity.isGameSession ? "invalid_token" : "sign_in_required";
      return jsonReply({ ok: false, error: err }, 401);
    }
    if (!db) return jsonReply({ ok: false, error: "db_unavailable" }, 503);

    const uid = normalizeClerkUserId(identity.userId);
    if (!uid) return jsonReply({ ok: false, error: "invalid_token" }, 401);
    const publicOrigin = mcpPublicOrigin(env, request);

    try {
      if (isRoot && request.method === "GET") {
        const tokens = await listActiveMcpTokens(db, uid);
        return jsonReply({
          ok: true,
          mcpUrl: `${publicOrigin}/mcp`,
          oauthEnabled: Boolean(clerkIssuerUrlFromEnv(env)),
          maxTokens: MCP_MAX_ACTIVE_TOKENS,
          tokens,
        });
      }

      if (isRoot && request.method === "POST") {
        let body;
        try {
          body = await readJsonBody(request, TOKEN_BODY_MAX_BYTES);
        } catch (err) {
          return jsonReply(
            { ok: false, error: err?.status === 413 ? "payload_too_large" : "bad_body" },
            err?.status || 400
          );
        }
        const parsed = parseCreateMcpTokenBody(body);
        if (!parsed.ok) return jsonReply({ ok: false, error: parsed.error }, 400);

        await db.query(
          `INSERT INTO users (clerk_user_id) VALUES ($1)
           ON CONFLICT (clerk_user_id) DO UPDATE SET last_seen_at = now()`,
          [uid]
        );
        const created = await createMcpToken(db, uid, parsed, { now });
        if (!created.ok) return jsonReply({ ok: false, error: created.error }, created.status);
        return jsonReply(
          {
            ok: true,
            mcpUrl: `${publicOrigin}/mcp`,
            token: created.token,
            rawToken: created.rawToken,
          },
          201
        );
      }

      const tokenId = decodeURIComponent(idMatch[1]);
      const revoked = await revokeMcpToken(db, uid, tokenId);
      if (!revoked.ok) return jsonReply({ ok: false, error: revoked.error }, revoked.status);
      return jsonReply({ ok: true, revoked: true, id: revoked.id }, 200);
    } catch {
      return jsonReply({ ok: false, error: "mcp_tokens_failed" }, 500);
    }
  }

  return {
    fetchMcp,
    fetchTokenRoutes,
    enforcePackageCatalog,
  };
}
