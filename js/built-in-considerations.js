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
 * Static loader and validator binding for built-in curated Quest Considerations.
 * Browser-safe and DOM-free.
 */

import {
  curatedConsiderationPath,
  curatedSeedById,
  resolveSeedIdForMission,
} from "./data.js";
import { validateConsiderationDeck } from "./authored-considerations.js?v=authored-1";

/**
 * Canonical questId expected inside a mission's considerationDeck:
 * permanent seedId for built-in curated Quests, or mission.id otherwise.
 * @param {object|null|undefined} mission
 * @returns {string}
 */
export function considerationQuestId(mission) {
  return (
    resolveSeedIdForMission(mission) ||
    (typeof mission?.id === "string" ? mission.id : "")
  );
}

/**
 * Static asset path for a built-in curated Quest's Considerations deck, or null
 * for AI-generated, packaged, hosted, imported, or non-curated missions.
 * @param {object|null|undefined} mission
 * @returns {string|null}
 */
export function builtInConsiderationAssetPath(mission) {
  const seedId = resolveSeedIdForMission(mission);
  if (!seedId) return null;
  const entry = curatedSeedById(seedId);
  return entry ? curatedConsiderationPath(entry.themeId, entry.seedId) : null;
}

/**
 * Create a cached static deck loader with injectable fetch/baseUrl for testing.
 * Raw documents are cached per permanent seedId (including missing/404 misses),
 * while validation always runs against the caller's active predictions bank and
 * returns a fresh cloned deck copy.
 *
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   baseUrl?: string,
 * }} [opts]
 */
export function createBuiltInConsiderationLoader({
  fetchImpl = (...args) => globalThis.fetch?.(...args),
  baseUrl = "",
} = {}) {
  /** @type {Map<string, { status: "loaded", raw: object } | { status: "missing" }>} */
  const cache = new Map();
  /** @type {Map<string, Promise<object|null>>} */
  const inFlight = new Map();

  function urlFor(relPath) {
    if (!baseUrl) return relPath;
    const prefix = String(baseUrl).endsWith("/") ? String(baseUrl) : `${baseUrl}/`;
    return `${prefix}${relPath.replace(/^\/+/, "")}`;
  }

  function validateRaw(raw, seedId, bank) {
    if (!raw || !seedId || !bank || typeof bank !== "object") return null;
    const checked = validateConsiderationDeck(raw, {
      questId: seedId,
      bank,
      bankId: bank.id,
    });
    return checked.ok ? checked.deck : null;
  }

  async function fetchRaw(mission) {
    const seedId = resolveSeedIdForMission(mission);
    const relPath = builtInConsiderationAssetPath(mission);
    if (!seedId || !relPath) return null;
    if (cache.has(seedId)) {
      const hit = cache.get(seedId);
      return hit?.status === "loaded" ? hit.raw : null;
    }
    if (inFlight.has(seedId)) return inFlight.get(seedId);
    if (typeof fetchImpl !== "function") {
      cache.set(seedId, { status: "missing" });
      return null;
    }
    const promise = (async () => {
      try {
        const res = await fetchImpl(urlFor(relPath));
        if (!res?.ok) {
          cache.set(seedId, { status: "missing" });
          return null;
        }
        const raw = await res.json();
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          cache.set(seedId, { status: "missing" });
          return null;
        }
        cache.set(seedId, { status: "loaded", raw });
        return raw;
      } catch {
        cache.set(seedId, { status: "missing" });
        return null;
      } finally {
        inFlight.delete(seedId);
      }
    })();
    inFlight.set(seedId, promise);
    return promise;
  }

  /**
   * Preload raw decks for a list of missions (e.g., on the theme Quest picker).
   * @param {object[]} [missions]
   */
  async function preload(missions = []) {
    if (!Array.isArray(missions) || !missions.length) return [];
    const jobs = [];
    for (const mission of missions) {
      if (resolveSeedIdForMission(mission)) jobs.push(fetchRaw(mission));
    }
    return Promise.allSettled(jobs);
  }

  /**
   * Synchronously validate and clone an already-preloaded deck against `bank`.
   * @param {object|null|undefined} mission
   * @param {{ bank?: object|null }} [opts]
   */
  function getValidatedCached(mission, { bank = null } = {}) {
    const seedId = resolveSeedIdForMission(mission);
    if (!seedId) return null;
    const hit = cache.get(seedId);
    if (!hit || hit.status !== "loaded") return null;
    return validateRaw(hit.raw, seedId, bank);
  }

  /**
   * Load (or reuse cache) and validate a built-in Quest's deck against `bank`.
   * @param {object|null|undefined} mission
   * @param {{ bank?: object|null }} [opts]
   */
  async function loadForMission(mission, { bank = null } = {}) {
    const seedId = resolveSeedIdForMission(mission);
    if (!seedId) return null;
    const raw = await fetchRaw(mission);
    return validateRaw(raw, seedId, bank);
  }

  function clear() {
    cache.clear();
    inFlight.clear();
  }

  return {
    preload,
    getValidatedCached,
    loadForMission,
    clear,
  };
}

const defaultLoader = createBuiltInConsiderationLoader();

export const preloadBuiltInConsiderations = (missions) => defaultLoader.preload(missions);
export const getCachedBuiltInConsiderationDeck = (mission, opts) =>
  defaultLoader.getValidatedCached(mission, opts);
export const loadBuiltInConsiderationDeck = (mission, opts) =>
  defaultLoader.loadForMission(mission, opts);
