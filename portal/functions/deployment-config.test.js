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

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mintGameSessionToken, verifyGameSessionToken } from "../../js/server/game-session.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const fixtureEnv = {
  CLERK_SECRET_KEY: "fixture-clerk-secret",
  CLERK_PUBLISHABLE_KEY: "pk_test_fixture",
  CLERK_WEBHOOK_SECRET: "whsec_fixture",
  FF_API_SECRET: "fixture-api-secret",
  FF_CONTENT_PLAN_SLUGS: "content",
  FF_CLOUD_AI_BUDGET: "100",
  FF_QUOTA_TEXT_IN_PER_KTOK: "1",
  FF_QUOTA_TEXT_OUT_PER_KTOK: "1",
  FF_QUOTA_TEXT_HOLD: "1",
  FF_QUOTA_TEXT_MAX_OUT: "100",
  FF_QUOTA_IMAGE: "1",
  FF_QUOTA_TTS_PER_KCHAR: "1",
  FF_QUOTA_VOICE_PER_MIN: "1",
  FF_GAME_DEVICE_ORIGINS: "http://localhost:8765",
};
function deployedConfig(extra = {}, path = "neon.portal.ts") {
  // Load the actual policy with fixture-only env, never the caller's credentials.
  const script = `import { loadConfigFromFile } from "@neon/config/v1";
    const { config } = await loadConfigFromFile({ path: ${JSON.stringify(path)} });
    console.log(JSON.stringify({ buckets: config.buckets, env: config.functions.cloudapi.env }));`;
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: root, encoding: "utf8", stdio: "pipe", env: { ...fixtureEnv, PORTAL_SMOKE_API_KEY: "fixture-smoke", ...extra },
  }));
}
const deployedEnv = (extra) => deployedConfig(extra).env;

test("all declarations isolate private AI storage and keep cache access off by default", () => {
  for (const path of ["neon.ts", "neon.staging.ts", "neon.portal.ts"]) {
    const { buckets, env } = deployedConfig({}, path);
    assert.equal(buckets["ai-cache"].access, "private");
    assert.equal(buckets.quests.access, "private");
    assert.equal(env.FF_AI_CACHE_MODE, "off");
    assert.equal(env.FF_AI_CACHE_SECRET, undefined);
  }
});

test("hosted read and fill require dedicated cache credentials and an explicit allowlist", () => {
  for (const path of ["neon.staging.ts", "neon.portal.ts"]) {
    const config = { FF_AI_CACHE_MODE: "fill", FF_AI_CACHE_OPERATIONS: "wish-sparks", FF_AI_CACHE_SECRET: "fixture-cache" };
    const { env } = deployedConfig(config, path);
    for (const [key, value] of Object.entries(config)) assert.equal(env[key], value);
    assert.throws(() => deployedConfig({ FF_AI_CACHE_MODE: "read" }, path), /FF_AI_CACHE/);
    assert.throws(() => deployedConfig({ ...config, FF_AI_CACHE_SECRET: fixtureEnv.FF_API_SECRET }, path), /FF_AI_CACHE/);
    assert.throws(() => deployedConfig({ ...config, FF_AI_CACHE_OPERATIONS: "chat" }, path), /FF_AI_CACHE/);
  }
});

test("production policy preserves an explicitly configured device-session key", () => {
  const legacyEnv = { ...fixtureEnv, FF_PORTAL_SESSION_SECRET: "fixture-dedicated-session-secret" };
  const env = deployedEnv({ FF_PORTAL_SESSION_SECRET: legacyEnv.FF_PORTAL_SESSION_SECRET });
  assert.equal(env.FF_PORTAL_SESSION_SECRET, legacyEnv.FF_PORTAL_SESSION_SECRET);
  const token = mintGameSessionToken({ userId: "user_fixture" }, legacyEnv);
  assert.equal(verifyGameSessionToken(token, env).sub, "user_fixture");
});

test("production policy keeps the Clerk-secret fallback when no session key is configured", () => {
  const env = deployedEnv();
  assert.equal(Object.hasOwn(env, "FF_PORTAL_SESSION_SECRET"), false);
  const token = mintGameSessionToken({ userId: "user_fixture" }, fixtureEnv);
  assert.equal(verifyGameSessionToken(token, env).sub, "user_fixture");
  assert.equal(env.FF_PORTAL_UI_URL, "https://warmersun.com/portal/");
  assert.equal(env.FF_CONTENT_PLAN_SLUGS, "content");
  assert.equal(Object.hasOwn(env, "DATABASE_URL"), false);
});
