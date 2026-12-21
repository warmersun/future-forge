// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import { cacheOperations } from "../../js/server/ai-cache-coordinator.mjs";

// Shared by the two authenticated deployments. Development has no service key.
export function cacheDeploymentEnv(env: Record<string, string | undefined>): Record<string, string> {
  const mode = env.FF_AI_CACHE_MODE || "off";
  if (mode === "off" || mode === "observe") return { FF_AI_CACHE_MODE: mode };
  const secret = env.FF_AI_CACHE_SECRET;
  const ops = cacheOperations(env);
  if (!secret?.trim() || secret.trim() !== secret || !ops.length ||
      [env.FF_API_SECRET, env.FF_PORTAL_SESSION_SECRET, env.CLERK_SECRET_KEY].includes(secret)) {
    throw new Error("FF_AI_CACHE_MODE requires a dedicated FF_AI_CACHE_SECRET and FF_AI_CACHE_OPERATIONS");
  }
  return { FF_AI_CACHE_MODE: mode, FF_AI_CACHE_SECRET: secret, FF_AI_CACHE_OPERATIONS: ops.join(",") };
}