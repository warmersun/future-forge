/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { TECHS, DOMAINS } from "./data.js";
import {
  SUPERPOWERS,
  ALLIANCE_HERO_IMAGE,
  SUPERHERO_DOMAINS,
  WISH_FIRST_STORAGE_KEY,
  superpowerForTech,
  superheroForDomain,
  superheroForTech,
  superheroDomainsForTechIds,
  superheroesForTechIds,
  buildSuperpowerSceneDescription,
  buildHeroInventionSceneDescription,
  formatSuperpowerCatalogForPrompt,
  readWishFirstMode,
  writeWishFirstMode,
} from "./superpowers.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

describe("superpowers catalog & Wish-First toggle persistence", () => {
  it("covers all 29 technologies in TECHS with non-empty plain-English titles and pitches", () => {
    assert.equal(TECHS.length, 29);
    for (const tech of TECHS) {
      const sp = superpowerForTech(tech.id);
      assert.ok(sp, `Missing superpower entry for tech "${tech.id}"`);
      assert.ok(sp.title.length >= 6, `Short title for "${tech.id}"`);
      assert.ok(sp.pitch.length >= 20, `Short pitch for "${tech.id}"`);
    }
    assert.equal(Object.keys(SUPERPOWERS).length, TECHS.length);
  });

  it("returns null for unknown tech ids", () => {
    assert.equal(superpowerForTech("unknown-tech"), null);
    assert.equal(superpowerForTech(""), null);
  });

  it("formats catalog cleanly for prompts", () => {
    const rows = formatSuperpowerCatalogForPrompt(TECHS);
    assert.equal(rows.length, TECHS.length);
    const iot = rows.find((r) => r.id === "iot");
    assert.ok(iot);
    assert.equal(iot.name, "Internet of Things");
    assert.ok(iot.superpower.length > 0);
  });

  it("defaults Wish & Superpowers mode to ON and persists user preference", () => {
    const storage = memoryStorage();
    assert.equal(readWishFirstMode(storage), true);
    writeWishFirstMode(false, storage);
    assert.equal(storage.getItem(WISH_FIRST_STORAGE_KEY), "0");
    assert.equal(readWishFirstMode(storage), false);
    writeWishFirstMode(true, storage);
    assert.equal(storage.getItem(WISH_FIRST_STORAGE_KEY), "1");
    assert.equal(readWishFirstMode(storage), true);
  });

  it("maps every domain and all 29 techs to existing superhero reference assets", () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
    assert.equal(existsSync(path.join(repoRoot, ALLIANCE_HERO_IMAGE)), true);
    for (const domainKey of Object.keys(DOMAINS)) {
      const hero = superheroForDomain(domainKey);
      assert.ok(hero, `Missing superhero entry for domain "${domainKey}"`);
      assert.equal(existsSync(path.join(repoRoot, hero.image)), true, `Missing asset ${hero.image}`);
    }
    assert.equal(Object.keys(SUPERHERO_DOMAINS).length, Object.keys(DOMAINS).length);
    for (const tech of TECHS) {
      const hero = superheroForTech(tech.id);
      assert.ok(hero, `Missing superhero for tech "${tech.id}"`);
      assert.equal(hero.domain, tech.domain);
    }
    const scene = buildSuperpowerSceneDescription({
      card: { techId: "synbio", superpowerTitle: "Living Soil Helpers", draftHow: "Feed rice roots naturally." },
      mission: { place: "Paddy Step Wells" },
    });
    assert.match(scene, /LifeForce/);
    assert.match(scene, /Paddy Step Wells/);
  });

  it("deduplicates superhero domains & builds multi-hero and plain invention descriptions", () => {
    assert.deepEqual(
      superheroDomainsForTechIds(["solar", "battery", "synbio", "", "unknown", "iot", "nano"]),
      ["power", "lifeforce", "portal"]
    );
    const heroes = superheroesForTechIds(["ai", "robots", "drones"]);
    assert.deepEqual(
      heroes.map((h) => h.label),
      ["Automator", "Mover"]
    );

    const dualScene = buildHeroInventionSceneDescription({
      title: "Solar Micro-Irrigation",
      howText: "Solar pumps feed drip lines monitored by soil sensors.",
      techIds: ["solar", "iot"],
      place: "Telangana",
    });
    assert.match(dualScene, /Heroes Power and Portal in Telangana/);
    assert.match(dualScene, /Solar Micro-Irrigation/);

    const plainScene = buildHeroInventionSceneDescription({
      title: "Neighbor Watch",
      howText: "Volunteers check valves every morning.",
      techIds: [],
      place: "Telangana",
    });
    assert.match(plainScene, /Local people in Telangana/);
    assert.ok(!/Heroes? /i.test(plainScene));
  });
});
