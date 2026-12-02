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
 * Unified AI tier resolution (Premium Grok vs Free Jev).
 * Browser- and Node-safe pure logic.
 */

export const AI_TIER_PREF_KEY = "ff-ai-tier-pref";

export const AI_TIERS = {
  GROK: "grok",
  JEV: "jev",
};

/**
 * @param {unknown} raw
 * @returns {"auto"|"grok"|"jev"}
 */
export function normalizeAiTierPref(raw) {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (v === AI_TIERS.GROK) return AI_TIERS.GROK;
  if (v === AI_TIERS.JEV) return AI_TIERS.JEV;
  return "auto";
}

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @param {{ getItem?: (k: string) => string|null }|null} [storage]
 * @returns {"auto"|"grok"|"jev"}
 */
export function readAiTierPref(storage = defaultStorage()) {
  if (!storage || typeof storage.getItem !== "function") return "auto";
  try {
    return normalizeAiTierPref(storage.getItem(AI_TIER_PREF_KEY));
  } catch {
    return "auto";
  }
}

/**
 * @param {"auto"|"grok"|"jev"} pref
 * @param {{ setItem?: (k: string, v: string) => void, removeItem?: (k: string) => void }|null} [storage]
 */
export function writeAiTierPref(pref, storage = defaultStorage()) {
  const normalized = normalizeAiTierPref(pref);
  if (!storage) return normalized;
  try {
    if (normalized === "auto") {
      storage.removeItem?.(AI_TIER_PREF_KEY);
    } else {
      storage.setItem?.(AI_TIER_PREF_KEY, normalized);
    }
  } catch {
    /* private browsing / storage quota */
  }
  return normalized;
}

/**
 * Resolve the effective AI tier ("grok" vs "jev") and whether the player can toggle.
 *
 * Rules:
 * - Server-forced FF_DECISIONS_API_ONLY=1 always locks to "jev" (canToggle: false).
 * - Hosted (cloudAi: true):
 *   - 0 credits (!entitled) -> "jev" (free with account), canToggle: false.
 *   - Credits > 0 (entitled) -> defaults to "grok" (premium), canToggle: jevAvailable;
 *     if userPref === "jev" and jevAvailable, runs "jev" to save credits.
 * - Self-host (cloudAi: false):
 *   - Defaults to "grok" (or "jev" if Grok is unavailable and Jev is configured).
 *   - If both Grok and Jev are configured, user may toggle between them.
 *
 * @param {{
 *   cloudAi?: boolean|null,
 *   signedIn?: boolean,
 *   entitled?: boolean,
 *   serverDecisionsApiOnly?: boolean,
 *   grokAvailable?: boolean,
 *   jevAvailable?: boolean,
 *   userPref?: string,
 * }} [input]
 * @returns {{
 *   tier: "grok"|"jev",
 *   canToggle: boolean,
 *   reason: "server_locked"|"free_tier"|"user_pref"|"premium"|"self_host"|"jev_fallback",
 * }}
 */
export function resolveAiTier(input = {}) {
  const serverLocked = Boolean(input.serverDecisionsApiOnly);
  if (serverLocked) {
    return { tier: AI_TIERS.JEV, canToggle: false, reason: "server_locked" };
  }

  const pref = normalizeAiTierPref(input.userPref);
  const grokAvailable = input.grokAvailable !== false;
  const jevAvailable = Boolean(input.jevAvailable);

  if (input.cloudAi) {
    if (!input.entitled) {
      return { tier: AI_TIERS.JEV, canToggle: false, reason: "free_tier" };
    }
    const canToggle = Boolean(grokAvailable && jevAvailable);
    if (pref === AI_TIERS.JEV && jevAvailable) {
      return { tier: AI_TIERS.JEV, canToggle, reason: "user_pref" };
    }
    if (!grokAvailable && jevAvailable) {
      return { tier: AI_TIERS.JEV, canToggle: false, reason: "jev_fallback" };
    }
    return { tier: AI_TIERS.GROK, canToggle, reason: "premium" };
  }

  // Self-host (cloudAi off or not yet determined)
  const canToggle = Boolean(grokAvailable && jevAvailable);
  if (pref === AI_TIERS.JEV && jevAvailable) {
    return { tier: AI_TIERS.JEV, canToggle, reason: "user_pref" };
  }
  if (!grokAvailable && jevAvailable) {
    return { tier: AI_TIERS.JEV, canToggle: false, reason: "jev_fallback" };
  }
  return { tier: AI_TIERS.GROK, canToggle, reason: "self_host" };
}
