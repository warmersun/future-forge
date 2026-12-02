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
  AI_TIER_PREF_KEY,
  AI_TIERS,
  normalizeAiTierPref,
  readAiTierPref,
  writeAiTierPref,
  resolveAiTier,
} from "./ai-tier.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

describe("ai-tier preference helpers", () => {
  it("normalizes preference values safely", () => {
    assert.equal(normalizeAiTierPref("grok"), "grok");
    assert.equal(normalizeAiTierPref("GROK"), "grok");
    assert.equal(normalizeAiTierPref("jev"), "jev");
    assert.equal(normalizeAiTierPref(" Jev "), "jev");
    assert.equal(normalizeAiTierPref("auto"), "auto");
    assert.equal(normalizeAiTierPref("unknown"), "auto");
    assert.equal(normalizeAiTierPref(null), "auto");
  });

  it("reads and writes preferences to storage", () => {
    const storage = memoryStorage();
    assert.equal(readAiTierPref(storage), "auto");
    assert.equal(writeAiTierPref("jev", storage), "jev");
    assert.equal(storage.getItem(AI_TIER_PREF_KEY), "jev");
    assert.equal(readAiTierPref(storage), "jev");
    assert.equal(writeAiTierPref("auto", storage), "auto");
    assert.equal(storage.getItem(AI_TIER_PREF_KEY), null);
  });
});

describe("resolveAiTier", () => {
  it("locks to Jev when server sets serverDecisionsApiOnly", () => {
    const res = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: true,
      grokAvailable: true,
      jevAvailable: true,
      serverDecisionsApiOnly: true,
      userPref: "grok",
    });
    assert.equal(res.tier, AI_TIERS.JEV);
    assert.equal(res.canToggle, false);
    assert.equal(res.reason, "server_locked");
  });

  it("auto-selects Jev on hosted when credits are 0 (!entitled) and cannot toggle to Grok", () => {
    const res = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: false,
      grokAvailable: true,
      jevAvailable: true,
      userPref: "grok",
    });
    assert.equal(res.tier, AI_TIERS.JEV);
    assert.equal(res.canToggle, false);
    assert.equal(res.reason, "free_tier");
  });

  it("auto-selects Grok on hosted when entitled and allows toggling to Jev", () => {
    const autoGrok = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: true,
      grokAvailable: true,
      jevAvailable: true,
      userPref: "auto",
    });
    assert.equal(autoGrok.tier, AI_TIERS.GROK);
    assert.equal(autoGrok.canToggle, true);
    assert.equal(autoGrok.reason, "premium");

    const userJev = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: true,
      grokAvailable: true,
      jevAvailable: true,
      userPref: "jev",
    });
    assert.equal(userJev.tier, AI_TIERS.JEV);
    assert.equal(userJev.canToggle, true);
    assert.equal(userJev.reason, "user_pref");
  });

  it("falls back to Jev when entitled but Grok is unavailable on server", () => {
    const res = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: true,
      grokAvailable: false,
      jevAvailable: true,
    });
    assert.equal(res.tier, AI_TIERS.JEV);
    assert.equal(res.canToggle, false);
    assert.equal(res.reason, "jev_fallback");
  });

  it("disables toggle when entitled but Jev is unavailable on server", () => {
    const res = resolveAiTier({
      cloudAi: true,
      signedIn: true,
      entitled: true,
      grokAvailable: true,
      jevAvailable: false,
      userPref: "jev",
    });
    assert.equal(res.tier, AI_TIERS.GROK);
    assert.equal(res.canToggle, false);
    assert.equal(res.reason, "premium");
  });

  it("uses Jev on self-host when only Jev is configured, and allows toggle when both are configured", () => {
    const jevOnly = resolveAiTier({
      cloudAi: false,
      signedIn: false,
      grokAvailable: false,
      jevAvailable: true,
    });
    assert.equal(jevOnly.tier, AI_TIERS.JEV);
    assert.equal(jevOnly.canToggle, false);
    assert.equal(jevOnly.reason, "jev_fallback");

    const both = resolveAiTier({
      cloudAi: false,
      signedIn: false,
      grokAvailable: true,
      jevAvailable: true,
      userPref: "auto",
    });
    assert.equal(both.tier, AI_TIERS.GROK);
    assert.equal(both.canToggle, true);
    assert.equal(both.reason, "self_host");

    const bothPreferJev = resolveAiTier({
      cloudAi: false,
      signedIn: false,
      grokAvailable: true,
      jevAvailable: true,
      userPref: "jev",
    });
    assert.equal(bothPreferJev.tier, AI_TIERS.JEV);
    assert.equal(bothPreferJev.canToggle, true);
    assert.equal(bothPreferJev.reason, "user_pref");
  });
});
