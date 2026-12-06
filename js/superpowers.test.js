/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TECHS } from "./data.js";
import {
  SUPERPOWERS,
  WISH_FIRST_STORAGE_KEY,
  superpowerForTech,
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

  it("defaults Wish-First mode to OFF and persists opt-in state", () => {
    const storage = memoryStorage();
    assert.equal(readWishFirstMode(storage), false);
    writeWishFirstMode(true, storage);
    assert.equal(storage.getItem(WISH_FIRST_STORAGE_KEY), "1");
    assert.equal(readWishFirstMode(storage), true);
    writeWishFirstMode(false, storage);
    assert.equal(readWishFirstMode(storage), false);
  });
});
