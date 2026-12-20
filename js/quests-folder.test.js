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

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { scanQuestsFolder, ensureQuestsDir } from "./quests-folder.mjs";
import { DEFAULT_PREDICTIONS_FILE, loadPredictionsBank } from "./predictions-bank.mjs";
import { getWorldForesightBank, setWorldForesightBank } from "./sim/world-foresight.js";
import { createPackageRegistry } from "./server/quest-package-resolver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, "../test/fixtures/quests/spotlight-gene-seq.json");

describe("scanQuestsFolder", () => {
  let tmp;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ff-quests-"));
    ensureQuestsDir(tmp);
    fs.copyFileSync(FIXTURE, path.join(tmp, "demo.json"));
    fs.writeFileSync(path.join(tmp, "bad.json"), "{ not valid tile }", "utf8");
  });

  after(() => {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("loads valid tiles and reports bad files", async () => {
    const r = await scanQuestsFolder(tmp);
    assert.equal(r.quests.length, 1);
    assert.equal(r.quests[0].mission.source, "hosted");
    assert.equal(r.quests[0].spotlightTechId, "gene-sequencing");
    assert.ok(r.errors.some((e) => e.file === "bad.json"));
  });

  it("loads a kind:module wrapper without a mission", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-quests-mod-"));
    try {
      ensureQuestsDir(dir);
      fs.writeFileSync(
        path.join(dir, "mod.json"),
        JSON.stringify({
          schema: "future-forge.quest-tile/v1",
          kind: "module",
          id: "module-sensors-before-models",
          title: "Sensors before models",
          summary: "Invent local sensor workflows before you scale a model.",
          globalId: "infectious",
          module: "Sensors before models",
          lessons: ["spotlight-gene-seq-test"],
          totalLessons: 1,
        }),
        "utf8"
      );
      const r = await scanQuestsFolder(dir);
      assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
      assert.equal(r.quests.length, 1);
      assert.equal(r.quests[0].kind, "module");
      assert.equal(r.quests[0].mission, null);
      assert.deepEqual(r.quests[0].lessons, ["spotlight-gene-seq-test"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Library considerations", () => {
  before(async () => {
    const loaded = await loadPredictionsBank({ source: DEFAULT_PREDICTIONS_FILE });
    assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
  });

  function library(t, folder = "quests") {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ff-library-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = ensureQuestsDir(path.join(root, folder));
    const tile = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
    const file = path.join(dir, "renamed.json");
    fs.writeFileSync(file, JSON.stringify(tile));
    const decks = path.join(root, "considerations");
    fs.mkdirSync(decks);
    const sidecar = path.join(decks, `${tile.id}.json`);
    const deck = {
      schema: "future-forge.considerations/v1", questId: tile.id, predictionBankId: "future-forge-default",
      considerations: [{
        id: "shift", revealFrom: 2030, revealUntil: 2031,
        headline: "Working hours might change", shift: "More people could work at night.",
        connection: "The clinic closes at dusk.", question: "Who might miss an appointment?",
        sourceIds: ["trend:solar-grid-scale:desal-solar-2030"],
      }],
    };
    return { dir, tile, file, sidecar, deck };
  }

  function expectDeck(quests, expected) {
    assert.equal(quests.length, 1);
    const [record] = quests;
    for (const obj of [record, record.tile, record.mission, record.tile.mission]) {
      assert.deepEqual(obj.considerationDeck, expected);
      assert.equal(Object.hasOwn(obj, "considerationDeck"), expected !== undefined);
    }
  }

  it("looks up a sibling by tile ID, not filename, and leaves missing decks optional", async (t) => {
    const { dir, sidecar, deck } = library(t);
    fs.writeFileSync(path.join(path.dirname(sidecar), "renamed.json"), "{");
    const missing = await scanQuestsFolder(dir);
    assert.deepEqual(missing.errors, []);
    expectDeck(missing.quests, undefined);
    fs.writeFileSync(sidecar, JSON.stringify(deck));
    const found = await scanQuestsFolder(dir);
    assert.deepEqual(found.errors, []);
    expectDeck(found.quests, deck);
    assert.equal(found.quests[0].file, "renamed.json");
    assert.equal(found.quests[0].mission.predictionBankId, undefined);
  });

  it("diagnoses invalid sidecars without losing the underlying quest", async (t) => {
    const { dir, sidecar, deck } = library(t);
    for (const invalid of ["{", null, { ...deck, questId: "another" }, { ...deck, predictionBankId: "another" },
      { ...deck, considerations: [{ ...deck.considerations[0], sourceIds: ["missing"] }] }]) {
      fs.writeFileSync(sidecar, typeof invalid === "string" ? invalid : JSON.stringify(invalid));
      const { quests, errors } = await scanQuestsFolder(dir);
      expectDeck(quests, undefined);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].file, `considerations/${deck.questId}.json`);
      assert.ok(errors[0].error);
    }
  });

  it("checks sources against the currently loaded calendar, even when its ID is unchanged", async (t) => {
    const { dir, sidecar, deck } = library(t);
    fs.writeFileSync(sidecar, JSON.stringify(deck));
    const bank = getWorldForesightBank();
    t.after(() => setWorldForesightBank(bank));
    const other = JSON.parse(fs.readFileSync(new URL("../test/fixtures/predictions/companion-dock-test.json", import.meta.url)));
    assert.equal(setWorldForesightBank({ ...other, id: bank.id }).ok, true);
    const { quests, errors } = await scanQuestsFolder(dir);
    expectDeck(quests, undefined);
    assert.match(errors[0]?.details?.join(" ") || "", /sourceIds/);
  });

  it("validates inline decks too and rejects competing local copies", async (t) => {
    const { dir, file, tile, sidecar, deck } = library(t);
    fs.writeFileSync(file, JSON.stringify({ ...tile, considerationDeck: deck }));
    expectDeck((await scanQuestsFolder(dir)).quests, deck);
    fs.writeFileSync(sidecar, JSON.stringify(deck));
    const duplicate = await scanQuestsFolder(dir);
    expectDeck(duplicate.quests, undefined);
    assert.match(duplicate.errors[0].error, /duplicate/);
    fs.unlinkSync(sidecar);
    delete tile.id;
    fs.writeFileSync(file, JSON.stringify({ ...tile, considerationDeck: { ...deck, questId: "other" } }));
    const mismatch = await scanQuestsFolder(dir);
    expectDeck(mismatch.quests, undefined);
    assert.match(mismatch.errors[0].details.join(" "), /questId/);
  });

  it("does not turn an unsafe raw ID into a sidecar lookup", async (t) => {
    const { dir, file, tile, sidecar, deck } = library(t);
    fs.writeFileSync(file, JSON.stringify({ ...tile, id: `../${tile.id}` }));
    fs.writeFileSync(sidecar, JSON.stringify(deck));
    fs.writeFileSync(path.join(path.dirname(dir), `${tile.id}.json`), "{");
    const { quests, errors } = await scanQuestsFolder(dir);
    assert.deepEqual(errors, []);
    expectDeck(quests, undefined);
  });

  it("does not consult a sibling of an arbitrary custom directory", async (t) => {
    const { dir, sidecar, deck } = library(t, "my-quests");
    fs.writeFileSync(sidecar, JSON.stringify(deck));
    const { quests, errors } = await scanQuestsFolder(dir);
    assert.deepEqual(errors, []);
    expectDeck(quests, undefined);
  });

  it("does not follow sidecar file or directory symlinks", async (t) => {
    const { dir, sidecar, deck } = library(t);
    const decks = path.dirname(sidecar);
    const elsewhere = path.join(path.dirname(dir), "elsewhere");
    fs.mkdirSync(elsewhere);
    const outside = path.join(elsewhere, path.basename(sidecar));
    fs.writeFileSync(outside, JSON.stringify(deck));
    fs.symlinkSync(outside, sidecar);
    for (const target of [sidecar, decks]) {
      if (target === decks) {
        fs.rmSync(decks, { recursive: true });
        fs.symlinkSync(elsewhere, decks, "dir");
      }
      const { quests, errors } = await scanQuestsFolder(dir);
      expectDeck(quests, undefined);
      assert.equal(errors.length, 1);
    }
  });

  it("uses only the resolved package deck, including when absent, regardless of local copies", async (t) => {
    const { dir, tile, file, sidecar, deck } = library(t);
    const bank = JSON.parse(fs.readFileSync(new URL("../test/fixtures/predictions/companion-dock-test.json", import.meta.url)));
    tile.predictionBankId = bank.id;
    deck.predictionBankId = bank.id;
    deck.considerations[0].sourceIds = ["dock-staffing"];
    const forged = structuredClone(deck);
    forged.considerations[0].headline = "Forged";
    fs.writeFileSync(sidecar, "{");
    const packageRegistry = createPackageRegistry();
    for (const authoritative of [deck, undefined]) {
      const packaged = authoritative ? { ...tile, considerationDeck: authoritative } : tile;
      packageRegistry.replaceAll([{
        packageId: tile.id, revision: `sha256:${"a".repeat(64)}`, banks: { [bank.id]: bank },
        quests: [{ id: tile.id, tile: packaged, file: `quests/${tile.id}.json`, predictionBankId: bank.id }],
      }]);
      for (const spoof of [forged, { broken: true }]) {
        fs.writeFileSync(file, JSON.stringify({ ...tile, considerationDeck: spoof,
          mission: { ...tile.mission, considerationDeck: spoof } }));
        const { quests, errors } = await scanQuestsFolder(dir, { packageRegistry });
        assert.deepEqual(errors, []);
        expectDeck(quests, authoritative);
        assert.equal(quests[0].mission.runWorld.bank.id, bank.id);
        assert.equal(quests[0].file, "renamed.json");
      }
    }
  });
});
