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

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./validate-considerations.mjs", import.meta.url));
const bankFile = new URL("../test/fixtures/predictions/companion-dock-test.json", import.meta.url);
const sidecar = "considerations/night-shift.json";
const quest = "quests/night-shift.json";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ff-considerations-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(rel, value) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  }
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [cli, root, ...args], { encoding: "utf8" });
    const output = result.stdout + result.stderr;
    assert.equal(result.status, status, output);
    return output;
  }
  const bank = JSON.parse(fs.readFileSync(bankFile));
  const tile = { id: "night-shift", mission: { startYear: 2030, collapseYear: 2033 } };
  const deck = {
    schema: "future-forge.considerations/v1", questId: tile.id, predictionBankId: bank.id,
    considerations: [2030, 2031, 2032].map(year => ({
      id: `card-${year}`, revealFrom: year, revealUntil: year,
      headline: "The night crew might lose its backup",
      shift: "Experienced sorters might move to dispatch.",
      connection: "The night crew relies on those sorters to check damaged parcels.",
      question: "Who might be left waiting for a second opinion?",
      sourceIds: ["dock-staffing", "trend:dock-inspection:dock-inspection-2026"],
    })),
  };
  return { write, run, bank, tile, deck };
}

it("joins by tile ID and the actual default.json ID; gaps exclude module wrappers", t => {
  const { write, run, bank, tile, deck } = fixture(t);
  write("quests/lesson-one.json", tile);
  write("quests/group.json", { id: "group", kind: "module", lessons: [tile.id] });
  write("predictions/default.json", bank);
  assert.match(run(0), /missing.*night-shift/i);
  assert.match(run(1, "--require-all"), /missing.*night-shift/i);
  write(sidecar, deck);
  const output = run(0, "--require-all");
  assert.match(output, /night-shift.*companion-dock-test/);
  assert.match(output, /manual.*2030.*annual.*2031.*2032/i);
  write(sidecar, { ...deck, predictionBankId: "default" });
  assert.match(run(1), /predictionBankId/);
});

it("checks inline content against the bound bank and rejects duplicate or misplaced definitions", t => {
  const { write, run, bank, tile, deck } = fixture(t);
  write(`predictions/${bank.id}.json`, bank);
  tile.predictionBankId = bank.id;
  write(quest, { ...tile, considerationDeck: deck });
  run(0, "--require-all");
  write(sidecar, deck);
  assert.match(run(1), /duplicate.*inline.*sidecar/i);
  write(quest, { ...tile, mission: { ...tile.mission, considerationDeck: deck } });
  assert.match(run(1), /mission.*considerationDeck/);
  write(quest, { ...tile, predictionBankId: "other" });
  assert.match(run(1), /missing.*bank.*other/i);
});

it("checks the additional v2 staging requirements separately from loose authoring", t => {
  const { write, run, bank, tile, deck } = fixture(t);
  write("quests/lesson.json", tile);
  write("predictions/default.json", bank);
  write(sidecar, deck);
  run(0);
  const output = run(1, "--pack-v2");
  assert.match(output, /quests\/night-shift.json/);
  assert.match(output, /predictionBankId/);
  assert.match(output, /predictions\/companion-dock-test.json/);
  const staged = fixture(t);
  staged.write(quest, { ...tile, predictionBankId: bank.id });
  staged.write(`predictions/${bank.id}.json`, bank);
  staged.write(sidecar, deck);
  staged.run(0, "--pack-v2", "--require-all");
});

it("keeps missing decks optional without allowing a missing v2 bank or counting bad JSON as absent", t => {
  const { write, run, tile, bank } = fixture(t);
  write(quest, { ...tile, predictionBankId: bank.id });
  assert.match(run(1, "--pack-v2"), /missing bank companion-dock-test/i);
  write(`predictions/${bank.id}.json`, bank);
  assert.match(run(0, "--pack-v2"), /1 missing/);
  write(sidecar, "{");
  const output = run(1, "--require-all");
  assert.match(output, /night-shift.json.*JSON/);
  assert.match(output, /0 missing/);
});

it("reports bad JSON, orphan decks, wrapper decks and duplicate tile IDs across a batch", t => {
  const { write, run, tile, deck } = fixture(t);
  write(quest, tile);
  write("quests/copy.json", tile);
  write("quests/group.json", { kind: "module", id: "group" });
  write("considerations/group.json", deck);
  write("considerations/stray.json", deck);
  write("considerations/broken.json", "{");
  const output = run(1);
  assert.match(output, /duplicate quest id.*night-shift/i);
  assert.match(output, /module.*group|group.*module/i);
  assert.match(output, /orphan.*stray/i);
  assert.match(output, /broken.json.*JSON/);
});

it("validates shape, owner, all evidence including predicted status, and the bank itself", t => {
  const { write, run, bank, tile, deck } = fixture(t);
  write(quest, tile);
  write("predictions/default.json", bank);
  write(sidecar, { ...deck, questId: "other", unexpected: true });
  const output = run(1);
  assert.match(output, /unknown field unexpected/);
  assert.match(output, /questId/);
  write(sidecar, deck);
  bank.trends[0].milestones[0].status = "reached";
  write("predictions/default.json", bank);
  assert.match(run(1), /sourceIds\[1\].*predicted milestone/);
  write("predictions/default.json", { ...bank, predictions: [{}] });
  assert.match(run(1), /default.json.*id required/);
});

it("rejects even surplus cards outside play and catches missing manual and final annual draws", t => {
  const { write, run, bank, tile, deck } = fixture(t);
  write(quest, tile);
  write("predictions/default.json", bank);
  const [manual, first, last] = deck.considerations;
  const extra = { ...last, id: "late", revealFrom: 2033, revealUntil: 2033 };
  write(sidecar, { ...deck, considerations: [manual, first, last, extra] });
  assert.match(run(1), /unreachable.*late|late.*unreachable/i);
  write(sidecar, { ...deck, considerations: [{ ...first, revealFrom: 2030 }, last] });
  assert.match(run(1), /manual.*2030/i);
  write(sidecar, { ...deck, considerations: [manual, first, { ...first, id: "extra" }] });
  assert.match(run(1), /annual.*2032/i);
  write(sidecar, { ...deck, considerations: [{ ...last, revealFrom: 2030 }, manual, first] });
  run(0);
});

function makeBuiltInDeck(seedId, bank, years) {
  const sourceId = bank.predictions[0].id;
  return {
    schema: "future-forge.considerations/v1",
    questId: seedId,
    predictionBankId: bank.id,
    considerations: years.map((year, idx) => ({
      id: `card-${idx + 1}-${year}`,
      revealFrom: year,
      revealUntil: Math.min(year + 1, 2035),
      headline: `Everyday shift ${idx + 1} for ${seedId}`,
      shift: `Outside conditions change around ${year}.`,
      connection: `Local assumptions in ${seedId} shift for residents.`,
      question: `Which groups feel shift ${idx + 1} first?`,
      sourceIds: [sourceId],
    })),
  };
}

it("validates built-in decks across all rotatable collapse years, orphans, and review-status.json", (t) => {
  const { write, run, bank } = fixture(t);
  const fullBank = {
    schema: "future-forge.predictions/v2",
    id: "future-forge-default",
    title: "Synthetic default",
    predictions: [
      { id: "pred-2026", year: 2026, headline: "Near shift", detail: "Detail." },
      { id: "pred-2030", year: 2030, headline: "Mid shift", detail: "Detail." },
      { id: "pred-2035", year: 2035, headline: "Late shift", detail: "Detail." },
    ],
  };
  write("predictions/default.json", fullBank);
  assert.ok(bank);

  const seedId = "water-paddy-step-wells";
  const deckPath = `assets/considerations/water/${seedId}.json`;
  const years12 = [2026, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2035];
  const make12 = (id) => ({
    schema: "future-forge.considerations/v1",
    questId: id,
    predictionBankId: fullBank.id,
    considerations: years12.map((year, idx) => ({
      id: `card-${idx + 1}`,
      revealFrom: year,
      revealUntil: year,
      headline: `Shift ${idx + 1}`,
      shift: `Shift description ${idx + 1}.`,
      connection: `Connection ${idx + 1} for ${id}.`,
      question: `Question ${idx + 1}?`,
      sourceIds: [year <= 2027 ? "pred-2026" : year <= 2032 ? "pred-2030" : "pred-2035"],
    })),
  });

  // Missing decks fail with --require-all, pass without it
  assert.match(run(0, "--built-in", "--themes=water"), /Built-in Quests: 4; 0 valid decks; 4 missing; errors: 0/);
  assert.match(run(1, "--built-in", "--themes=water", "--require-all"), /MISSING deck for water-paddy-step-wells/);

  // Deck covering only 2032 (7 cards for 2026 manual + 2027..2031 auto) fails 2034/2036 coverage
  write(deckPath, makeBuiltInDeck(seedId, fullBank, [2026, 2026, 2027, 2028, 2029, 2030, 2031]));
  assert.match(run(1, "--built-in", "--themes=water"), /\[2034\].*2033|\[2036\].*2033/);

  // Unreachable card at 2036 fails
  const withLate = make12(seedId);
  withLate.considerations.push({
    ...withLate.considerations[0],
    id: "too-late",
    revealFrom: 2036,
    revealUntil: 2036,
  });
  write(deckPath, withLate);
  assert.match(run(1, "--built-in", "--themes=water"), /unreachable card too-late/);

  // Valid 12-card deck passes
  write(deckPath, make12(seedId));
  assert.match(run(0, "--built-in", "--themes=water"), /OK water-paddy-step-wells.*12 cards/);

  // Orphan file in wrong theme folder fails
  write("assets/considerations/education/water-paddy-step-wells.json", make12(seedId));
  assert.match(run(1, "--built-in"), /belongs in theme "water"/);

  // Invalid review-status.json fails
  write("assets/considerations/review-status.json", {
    schema: "future-forge.considerations-review/v1",
    themes: { water: { status: "bogus" } },
  });
  assert.match(run(1, "--built-in", "--themes=water"), /invalid status "bogus"/);
});
