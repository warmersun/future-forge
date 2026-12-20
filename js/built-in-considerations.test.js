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
import fs from "node:fs";
import {
  GLOBALS,
  MISSIONS,
  curatedConsiderationPath,
  curatedSeedById,
  listCuratedSeeds,
  localScenariosForGlobal,
  resolveSeedIdForMission,
} from "./data.js";
import {
  builtInConsiderationAssetPath,
  considerationQuestId,
  createBuiltInConsiderationLoader,
} from "./built-in-considerations.js";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const DEFAULT_BANK = JSON.parse(
  fs.readFileSync(new URL("../predictions/default.json", import.meta.url), "utf8")
);

function makeDeck(seedId, bankId = DEFAULT_BANK.id) {
  return {
    schema: "future-forge.considerations/v1",
    questId: seedId,
    predictionBankId: bankId,
    considerations: [
      {
        id: "sample-shift",
        revealFrom: 2027,
        revealUntil: 2030,
        headline: "Local lenders begin requesting verified water quality logs.",
        shift: "Cheaper sensing may prompt credit officers to require periodic environmental records.",
        connection: "Small farmers near Paddy Step Wells could face higher borrowing friction during dry seasons.",
        question: "Who helps farmers keep records when runoff spikes after heavy rain?",
        sourceIds: ["trend:solar-grid-scale:solar-meets-current-demand-2030"],
      },
    ],
  };
}

describe("permanent curated seedIds", () => {
  it("gives all 172 seeds across 43 themes unique valid slugs disjoint from MISSIONS", () => {
    const seeds = listCuratedSeeds();
    const expectedThemes = GLOBALS.filter((g) => g.id !== "other").length;
    assert.equal(expectedThemes, 43);
    assert.equal(seeds.length, 172);
    const seen = new Set();
    const missionIds = new Set(MISSIONS.map((m) => m.id));
    for (const s of seeds) {
      assert.match(s.seedId, SLUG);
      assert.ok(s.seedId.startsWith(`${s.themeId}-`), `${s.seedId} must start with ${s.themeId}-`);
      assert.equal(seen.has(s.seedId), false, `duplicate seedId ${s.seedId}`);
      assert.equal(missionIds.has(s.seedId), false, `collision with MISSIONS id ${s.seedId}`);
      seen.add(s.seedId);
      assert.equal(curatedSeedById(s.seedId)?.themeId, s.themeId);
      assert.equal(
        curatedConsiderationPath(s.themeId, s.seedId),
        `assets/considerations/${s.themeId}/${s.seedId}.json`
      );
    }
  });

  it("preserves the same seedId across rotated scenario variants and collapse years", () => {
    const bySalt = [0, 3, 17].map((salt) => localScenariosForGlobal("water", { count: 4, salt }));
    const byTitle = new Map();
    for (const list of bySalt) {
      for (const variant of list) {
        const prev = byTitle.get(variant.title);
        if (prev) {
          assert.equal(variant.seedId, prev.seedId);
          assert.notEqual(variant.id, prev.id);
        } else {
          byTitle.set(variant.title, variant);
        }
      }
    }
    const paddy0 = bySalt[0].find((v) => /Paddy Step Wells/i.test(v.place));
    const paddy3 = bySalt[1].find((v) => /Paddy Step Wells/i.test(v.place));
    assert.ok(paddy0 && paddy3);
    assert.equal(paddy0.seedId, "water-paddy-step-wells");
    assert.equal(paddy3.seedId, "water-paddy-step-wells");
    assert.notEqual(paddy0.collapseYear, paddy3.collapseYear);
  });
});

describe("resolveSeedIdForMission and asset paths", () => {
  it("resolves curated, rotated, and legacy curated missions while excluding others", () => {
    const paddy = localScenariosForGlobal("water", { count: 4, salt: 0 })[0];
    assert.equal(resolveSeedIdForMission(paddy), "water-paddy-step-wells");
    assert.equal(
      builtInConsiderationAssetPath(paddy),
      "assets/considerations/water/water-paddy-step-wells.json"
    );
    assert.equal(considerationQuestId(paddy), "water-paddy-step-wells");

    // Legacy curated mission missing seedId resolves via (globalId, title)
    const legacy = { id: "gen-water-0-0-d13", globalId: "water", title: paddy.title, source: "curated" };
    assert.equal(resolveSeedIdForMission(legacy), "water-paddy-step-wells");

    // Excluded sources
    for (const source of ["generated", "imported", "hosted", "remote", "daily"]) {
      assert.equal(resolveSeedIdForMission({ ...paddy, source }), null, `source=${source}`);
    }
    // Packaged quest with packageRef is excluded even with a seedId
    assert.equal(
      resolveSeedIdForMission({
        ...paddy,
        packageRef: { packageId: "p", questId: "q", revision: `sha256:${"a".repeat(64)}` },
      }),
      null
    );
    // Forged or cross-theme seedId is rejected
    assert.equal(resolveSeedIdForMission({ ...paddy, seedId: "water-does-not-exist" }), null);
    assert.equal(resolveSeedIdForMission({ ...paddy, globalId: "education" }), null);
    assert.equal(considerationQuestId({ id: "custom-quest", source: "generated" }), "custom-quest");
  });
});

describe("createBuiltInConsiderationLoader", () => {
  it("preloads, deduplicates concurrent fetches, caches misses, clones decks, and rejects mismatched banks", async () => {
    const calls = [];
    const responses = new Map([
      [
        "assets/considerations/water/water-paddy-step-wells.json",
        async () => ({ ok: true, json: async () => makeDeck("water-paddy-step-wells") }),
      ],
      [
        "assets/considerations/water/water-riverfront-water-utility.json",
        async () => ({ ok: false, status: 404, json: async () => ({}) }),
      ],
      [
        "assets/considerations/water/water-mekong-delta-coast.json",
        async () => ({ ok: true, json: async () => { throw new SyntaxError("bad json"); } }),
      ],
    ]);
    const loader = createBuiltInConsiderationLoader({
      fetchImpl: async (url) => {
        calls.push(url);
        await new Promise((r) => setTimeout(r, 10));
        const handler = responses.get(url);
        return handler ? handler() : { ok: false, status: 404 };
      },
    });
    const [paddy, riverfront, mekong] = localScenariosForGlobal("water", { count: 4, salt: 0 });

    // Concurrent calls for the same seed trigger only one fetch
    const [a, b] = await Promise.all([
      loader.loadForMission(paddy, { bank: DEFAULT_BANK }),
      loader.loadForMission(paddy, { bank: DEFAULT_BANK }),
    ]);
    assert.ok(a && b);
    assert.equal(calls.filter((u) => u.includes("water-paddy-step-wells")).length, 1);

    // Sync fast-path returns a fresh cloned deck copy
    const cached1 = loader.getValidatedCached(paddy, { bank: DEFAULT_BANK });
    const cached2 = loader.getValidatedCached(paddy, { bank: DEFAULT_BANK });
    assert.ok(cached1 && cached2);
    assert.notEqual(cached1, cached2);
    cached1.considerations[0].headline = "Mutated";
    assert.notEqual(cached2.considerations[0].headline, "Mutated");

    // Incompatible custom bank returns null even when raw JSON is cached
    const customBank = { ...DEFAULT_BANK, id: "custom-bank" };
    assert.equal(loader.getValidatedCached(paddy, { bank: customBank }), null);
    assert.equal(await loader.loadForMission(paddy, { bank: customBank }), null);
    assert.equal(loader.getValidatedCached(paddy, { bank: null }), null);

    // 404 and malformed JSON are cached as misses (no repeat fetch)
    await loader.preload([riverfront, mekong]);
    assert.equal(await loader.loadForMission(riverfront, { bank: DEFAULT_BANK }), null);
    assert.equal(await loader.loadForMission(mekong, { bank: DEFAULT_BANK }), null);
    assert.equal(calls.filter((u) => u.includes("water-riverfront")).length, 1);
    assert.equal(calls.filter((u) => u.includes("water-mekong")).length, 1);
  });
});
