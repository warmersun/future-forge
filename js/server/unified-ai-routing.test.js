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

import { it } from "node:test";
import assert from "node:assert/strict";
import { TUTOR_SIGN_IN_MESSAGE } from "./tutor-authority-message.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../../", import.meta.url));
const VALID_JWT = "Bearer eyJtest.eyJzdWIiOiJ1c2VyXzEiLCJleHAiOjQ5OTk5OTk5OTl9.sig";
const INVALID_JWT = "Bearer invalid.jwt.token";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function stop(server) {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

async function waitForHealth(origin, child, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.ok) return res.json();
    } catch {
      // retry until listening
    }
    await delay(50);
  }
  throw new Error("timed out waiting for /api/health");
}

it("routes Jev free and Grok metered requests independently on hosted server", { timeout: 25_000 }, async (t) => {
  const portalCalls = { me: 0, reserve: 0 };
  const portal = createServer((req, res) => {
    const auth = req.headers.authorization || "";
    if (req.url === "/api/quests/resolve-context" && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        const parsed = raw ? JSON.parse(raw) : {};
        const tutor = Boolean(parsed.context?.tutorMode || parsed.tutor);
        if (tutor && parsed.context?.questId === "catalog-down") {
          res.writeHead(503, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "package_authority_unavailable" }));
          return;
        }
        if (tutor && auth !== VALID_JWT) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "sign_in_required" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, context: parsed.context || {} }));
      });
      return;
    }
    if (req.url?.startsWith("/api/quests/")) {
      const id = decodeURIComponent(req.url.split("/").pop() || "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        tile: { id, aiTutorContext: "Stay with the learner." },
      }));
      return;
    }
    if (req.url?.startsWith("/api/quests")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, quests: [] }));
      return;
    }
    if (req.url === "/api/me") {
      portalCalls.me += 1;
      if (auth === VALID_JWT) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, signedIn: true, userId: "user_1" }));
      } else {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "invalid_token" }));
      }
      return;
    }
    if (req.url === "/api/me/ai/reserve") {
      portalCalls.reserve += 1;
      res.writeHead(402, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: false,
        error: "subscription_required",
        subscribeUrl: "https://warmersun.com/portal/subscribe",
        topUpUrl: "https://buy.stripe.com/test_20?client_reference_id=user_1",
      }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "not_found" }));
  });
  const portalPort = await listen(portal);
  t.after(() => stop(portal));

  const portProbe = createServer();
  const gamePort = await listen(portProbe);
  await stop(portProbe);
  const gameOrigin = `http://127.0.0.1:${gamePort}`;

  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(gamePort),
      FF_PORT: String(gamePort),
      FF_HOST: "127.0.0.1",
      FF_CLOUD_AI: "1",
      FF_PORTAL_QUESTS: "1",
      FF_PORTAL_URL: `http://127.0.0.1:${portalPort}`,
      FF_API_SECRET: "test-secret",
      FF_XAI_API_KEY: "xai-test-key",
      FF_TYPESAFE_API_KEY: "ts-test-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit").catch(() => {});
    }
  });

  const health = await waitForHealth(gameOrigin, child);
  assert.equal(health.cloudAi, true);
  assert.equal(health.config?.FF_DECISIONS_API_ONLY, false);
  assert.equal(health.engines?.grok, true);
  assert.equal(health.engines?.jev, true);

  // 1. Hosted Jev call without Authorization fails closed with 401 sign_in_required and never touches reserve.
  const unsignedJev = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mode: "fact-check-argument",
      aiEngine: "jev",
      context: { year: 2026, claim: "Solar works.", assessments: { timings: [], pathways: [] } },
    }),
  });
  assert.equal(unsignedJev.status, 401);
  assert.equal((await unsignedJev.json()).error, "sign_in_required");
  assert.equal(portalCalls.reserve, 0);

  // 2. Hosted Jev call with invalid JWT fails with 401 sign_in_required.
  const badJwtJev = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: INVALID_JWT },
    body: JSON.stringify({
      mode: "fact-check-argument",
      aiEngine: "jev",
      context: { year: 2026, claim: "Solar works.", assessments: { timings: [], pathways: [] } },
    }),
  });
  assert.equal(badJwtJev.status, 401);
  assert.equal((await badJwtJev.json()).error, "sign_in_required");
  assert.equal(portalCalls.reserve, 0);

  // 3. Hosted Jev call with valid JWT and allowed mode succeeds WITHOUT reserving credits, stamps engine: "jev".
  const meCallsBefore = portalCalls.me;
  const okJev = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({
      mode: "fact-check-argument",
      aiEngine: "jev",
      context: { year: 2026, claim: "Solar works.", assessments: { timings: [], pathways: [] } },
    }),
  });
  assert.equal(okJev.status, 200);
  const okJevBody = await okJev.json();
  assert.equal(okJevBody.engine, "jev");
  assert.equal(okJevBody.verdict, "reject");
  assert.equal(portalCalls.reserve, 0);
  assert.equal(portalCalls.me, meCallsBefore + 1);

  // 4. Second Jev call with the same JWT hits the short-TTL account cache without another /api/me round-trip.
  const okJevCached = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({
      mode: "fact-check-argument",
      aiEngine: "jev",
      context: { year: 2026, claim: "Solar works.", assessments: { timings: [], pathways: [] } },
    }),
  });
  assert.equal(okJevCached.status, 200);
  assert.equal(portalCalls.me, meCallsBefore + 1);

  // 5. Hosted Jev call for Grok-only chat mode is rejected with 403 and never reserves credits.
  const jevChat = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({ mode: "chat", aiEngine: "jev", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(jevChat.status, 403);
  assert.equal((await jevChat.json()).error, "decisions_api_mode_disabled");
  assert.equal(portalCalls.reserve, 0);

  // 6. Hosted Grok call with 0 credits returns 402 with topUpUrl + jevAvailable: true.
  const grokZero = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({ mode: "chat", aiEngine: "grok", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(grokZero.status, 402);
  const grokZeroBody = await grokZero.json();
  assert.equal(grokZeroBody.error, "subscription_required");
  assert.equal(grokZeroBody.topUpUrl, "https://buy.stripe.com/test_20?client_reference_id=user_1");
  assert.equal(grokZeroBody.jevAvailable, true);
  assert.equal(portalCalls.reserve, 1);

  // 7. Grok-only /api/vision cannot bypass credits via aiEngine: "jev" and returns 402 + topUpUrl + jevAvailable.
  const visionZero = await fetch(`${gameOrigin}/api/vision`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({ aiEngine: "jev", mission: { id: "m1" }, inventionName: "Pump" }),
  });
  assert.equal(visionZero.status, 402);
  const visionZeroBody = await visionZero.json();
  assert.equal(visionZeroBody.topUpUrl, "https://buy.stripe.com/test_20?client_reference_id=user_1");
  assert.equal(visionZeroBody.jevAvailable, true);
  assert.equal(portalCalls.reserve, 2);

  // 8. Signed-in Grok tutor reaches quota, not the tutor sign-in sentence.
  const tutorSignedIn = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({
      mode: "chat",
      aiEngine: "grok",
      tutor: true,
      messages: [{ role: "user", content: "help me start" }],
      context: { tutorMode: true, questId: "lesson-1", isLearningModule: true },
    }),
  });
  assert.equal(tutorSignedIn.status, 402);
  const tutorSignedInBody = await tutorSignedIn.json();
  assert.equal(tutorSignedInBody.error, "subscription_required");
  assert.equal(tutorSignedInBody.message.includes(TUTOR_SIGN_IN_MESSAGE), false);
  assert.equal(portalCalls.reserve, 3);

  // 9. A missing bearer on a tutor turn is the sign-in sentence.
  const tutorUnsigned = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mode: "chat",
      aiEngine: "grok",
      tutor: true,
      messages: [{ role: "user", content: "help me start" }],
      context: { tutorMode: true, questId: "lesson-1", isLearningModule: true },
    }),
  });
  assert.equal(tutorUnsigned.status, 401);
  const tutorUnsignedBody = await tutorUnsigned.json();
  assert.equal(tutorUnsignedBody.error, "sign_in_required");
  assert.equal(tutorUnsignedBody.message, TUTOR_SIGN_IN_MESSAGE);
  assert.equal(portalCalls.reserve, 3);

  // 10. Catalog failure on a signed-in tutor turn is not rewritten as sign-in.
  const tutorCatalog = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: VALID_JWT },
    body: JSON.stringify({
      mode: "chat",
      aiEngine: "grok",
      tutor: true,
      messages: [{ role: "user", content: "help me start" }],
      context: { tutorMode: true, questId: "catalog-down", isLearningModule: true },
    }),
  });
  assert.equal(tutorCatalog.status, 503);
  const tutorCatalogBody = await tutorCatalog.json();
  assert.equal(tutorCatalogBody.error, "package_authority_unavailable");
  assert.equal(tutorCatalogBody.message.includes("Sign in"), false);
  assert.equal(portalCalls.reserve, 3);
});

it("honors FF_DECISIONS_API_ONLY=1 operator override", { timeout: 25_000 }, async (t) => {
  const portProbe = createServer();
  const gamePort = await listen(portProbe);
  await stop(portProbe);
  const gameOrigin = `http://127.0.0.1:${gamePort}`;

  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(gamePort),
      FF_PORT: String(gamePort),
      FF_HOST: "127.0.0.1",
      FF_DECISIONS_API_ONLY: "1",
      FF_TYPESAFE_API_KEY: "ts-test-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit").catch(() => {});
    }
  });

  const health = await waitForHealth(gameOrigin, child);
  assert.equal(health.config?.FF_DECISIONS_API_ONLY, true);
  assert.equal(health.engines?.grok, false);
  assert.equal(health.engines?.jev, true);

  const visionRes = await fetch(`${gameOrigin}/api/vision`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mission: { id: "m1" } }),
  });
  assert.equal(visionRes.status, 403);
  assert.equal((await visionRes.json()).error, "decisions_api_only_disabled");

  const chatRes = await fetch(`${gameOrigin}/api/co-invent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "chat", aiEngine: "grok", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(chatRes.status, 403);
  assert.equal((await chatRes.json()).error, "decisions_api_mode_disabled");
});
