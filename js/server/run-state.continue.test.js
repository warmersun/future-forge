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
 * Integration: Continue round-trips board snapshots and restores older saves
 * (R&D, AI sparks, user mint) with data-URL art stripped — not rejected.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { snapshotForWire } from "../cloud/continue.js";
import { authoredRecord, restoreAuthoredConsiderations } from "../authored-considerations.js";
import {
  createPathwayBoard,
  migrateToPathwayBoard,
  addTechTrack,
  dealMilestone,
  addCustomUseCase,
  createPathway,
  plugWire,
  projectToTiles,
  isPathwayBoard,
} from "../board/pathway-model.js";
import {
  parseRunStateBody,
  applyContinueSnapshot,
  RUN_STATE_MAX_BYTES,
} from "./run-state.mjs";

const DATA = "data:image/png;base64," + "A".repeat(800);

function buildWorkshopBoard() {
  return {
    tiles: {
      "crisis-local": { id: "crisis-local", kind: "crisis", q: 0, r: 0, role: "local", name: "Here and now", lamp: "red" },
      "rd-tray": { id: "rd-tray", kind: "rd", factor: 1.5, year: 2028 },
      "inv-spark": { id: "inv-spark", kind: "invention", techId: "iot", howText: "A cooler on the curb.", origin: "sparks", artUrl: DATA, artId: "art-spark" },
      "inv-custom": { id: "inv-custom", kind: "invention", techId: "iot", howText: "A fan dumps heat into the canal.", origin: "custom", artUrl: DATA },
      "inv-placed": { id: "inv-placed", kind: "invention", techId: "iot", howText: "On the field.", q: 1, r: 0 },
    },
    islandHow: { "inv-placed": { text: "The cooler is shared by night-market vendors.", source: "user" } },
  };
}

describe("Continue workshop snapshots", () => {
  it("restores a revealed card from the local Quest deck even after its draw window closes", () => {
    const card = {
      id: "one-car", headline: "Some families might give up a car.",
      shift: "A dependable shuttle could replace the morning drive.",
      connection: "The second car may not be worth another repair.",
      question: "Which trips still need a car?", revealFrom: 2026, revealUntil: 2028,
      sourceIds: ["trend:mapped-autonomy:geofenced-shuttles-2028"],
    };
    const mission = {
      id: "repair-shop", startYear: 2026, collapseYear: 2032,
      considerationDeck: {
        schema: "future-forge.considerations/v1", questId: "repair-shop",
        predictionBankId: "future-forge-default", considerations: [card],
      },
    };
    const record = authoredRecord(card, 2027, "manual");
    const wire = snapshotForWire({
      questId: mission.id, year: 2029, board: buildWorkshopBoard(),
      play: { mission, considerations: [record] },
    });
    assert.deepEqual(wire.play.considerations, [{ entryId: card.id, introducedYear: 2027, trigger: "manual" }]);
    const parsed = parseRunStateBody(wire);
    assert.equal(parsed.ok, true);
    const { play, year } = parsed.state;
    assert.deepEqual(restoreAuthoredConsiderations(play.mission.considerationDeck, play.considerations, year), [record]);
  });

  it("round-trips a built-in curated quest keeping seedId, considerationDeck, and history", () => {
    const card = {
      id: "runoff-records",
      headline: "Crop lenders might ask for verified water logs.",
      shift: "Periodic monitoring could become part of seasonal lending checks.",
      connection: "Farmers around Paddy Step Wells already carry tight seasonal debt.",
      question: "Who pays for records in smaller catchments?",
      revealFrom: 2026,
      revealUntil: 2028,
      sourceIds: ["trend:solar-grid-scale:solar-meets-current-demand-2030"],
    };
    const mission = {
      id: "gen-water-0-0-d13",
      seedId: "water-paddy-step-wells",
      globalId: "water",
      source: "curated",
      startYear: 2026,
      collapseYear: 2032,
      considerationDeck: {
        schema: "future-forge.considerations/v1",
        questId: "water-paddy-step-wells",
        predictionBankId: "future-forge-default",
        considerations: [card],
      },
    };
    const record = authoredRecord(card, 2026, "manual");
    const wire = snapshotForWire({
      questId: mission.id,
      year: 2029,
      board: buildWorkshopBoard(),
      play: { mission, considerations: [record] },
    });
    assert.equal(wire.play.mission.seedId, "water-paddy-step-wells");
    assert.equal(wire.play.mission.considerationDeck.questId, "water-paddy-step-wells");
    const parsed = parseRunStateBody(wire);
    assert.equal(parsed.ok, true);
    const { play, year } = parsed.state;
    assert.equal(play.mission.seedId, "water-paddy-step-wells");
    assert.equal(play.mission.considerationDeck?.questId, "water-paddy-step-wells");
    assert.deepEqual(
      restoreAuthoredConsiderations(play.mission.considerationDeck, play.considerations, year),
      [record]
    );
  });

  it("measures a realistic board, private reflection, and Unicode chat lanes in UTF-8 bytes", () => {
    const snapshot = (count, length) => snapshotForWire({
      questId: "unicode-workshop", year: 2028, board: buildWorkshopBoard(),
      play: { inventionHow: "海辺の共同作業 — repairable pumps", reflection: "私の観察 🛠️", selectedTechIds: ["iot"] },
      chats: {
        tutor: Array.from({ length: count }, () => ({ role: "user", content: "界".repeat(length) })),
        coinventor: Array.from({ length: count }, () => ({ role: "assistant", content: "海".repeat(length) })),
      },
    });
    const small = snapshot(20, 500);
    assert.ok(Buffer.byteLength(JSON.stringify(small), "utf8") < RUN_STATE_MAX_BYTES);
    const parsed = parseRunStateBody(small);
    assert.equal(parsed.ok, true);
    assert.equal(Object.keys(parsed.state.board.tiles).length, 5);
    assert.equal(parsed.state.chats.tutor.length, 20);
    assert.equal(parsed.state.chats.coinventor.length, 20);
    assert.equal(parsed.state.play.reflection, small.play.reflection);
    const large = snapshot(80, 1000);
    assert.ok(JSON.stringify(large).length < RUN_STATE_MAX_BYTES, "character count deliberately fits");
    assert.ok(Buffer.byteLength(JSON.stringify(large), "utf8") > RUN_STATE_MAX_BYTES);
    assert.deepEqual(parseRunStateBody(large), { ok: false, error: "too_large" });
  });

  it("raw board with data:image art is huge / would have failed the old PUT", () => {
    const board = buildWorkshopBoard();
    const raw = JSON.stringify({ questId: "q1", board });
    assert.ok(
      raw.includes("data:image"),
      "fixture must include inline art like Ask-for-ideas / Mint tile"
    );
    assert.ok(
      raw.length > 400 || raw.includes("data:image"),
      "inline art is what used to 413 or inline_art the whole snapshot"
    );
  });

  it("snapshotForWire + parse keeps R&D, AI idea, user mint, and placed tile", () => {
    const board = buildWorkshopBoard();
    const wire = snapshotForWire({
      questId: "gen-air-test",
      year: 2028,
      tutor: false,
      runId: "run-1",
      board,
      play: {
        focusedTechId: "iot",
        sparkBatches: {
          iot: { ids: ["inv-spark"], titles: ["Street dock"] },
        },
        ideas: {
          "gen-air-test|iot|2028|place": [
            { id: "dock", title: "Street dock", insertText: "A cooler on the curb." },
          ],
        },
      },
    });
    assert.ok(!JSON.stringify(wire).includes("data:image"));
    assert.ok(JSON.stringify(wire).length < RUN_STATE_MAX_BYTES);

    const parsed = parseRunStateBody({
      questId: "gen-air-test",
      year: 2028,
      board, // still has data: URLs — server must strip, not reject
      play: wire.play,
    });
    assert.equal(parsed.ok, true, parsed.error);
    const saved = parsed.state.board;
    assert.equal(saved.tiles["inv-spark"].artId, "art-spark");
    assert.equal(saved.tiles["inv-spark"].artUrl, null);
    assert.equal(saved.tiles["inv-custom"].howText, "A fan dumps heat into the canal.");
    assert.deepEqual(parsed.state.play.sparkBatches.iot.ids, ["inv-spark"]);

    const restored = applyContinueSnapshot({ year: 2026 }, parsed.state);
    assert.equal(restored.skipSeed, true);
    const migrated = projectToTiles(migrateToPathwayBoard(restored.pathwayBoard));
    assert.equal(migrated.tiles["inv-placed"].onBoard, true);
    assert.equal("q" in migrated.tiles["inv-placed"], false);
    assert.equal(Object.values(migrated.pathways)[0].customHow, "The cooler is shared by night-market vendors.");
    assert.equal(Object.values(migrated.wires)[0].crisisId, "crisis-local");
  });

  it("snapshotForWire + parseRunStateBody preserves pathway-board/v2 use cases, wires, and artId", () => {
    let b = createPathwayBoard();
    b.crises["crisis-local"] = {
      id: "crisis-local",
      role: "local",
      name: "Truck Feedstock",
      meterKey: "Truck Feedstock",
      description: "Long-haul carbonate.",
      lamp: "yellow",
      initialLamp: "yellow",
    };
    b = addTechTrack(b, "geothermal");
    b = dealMilestone(b, "geothermal", {
      id: "ms-geo-2026",
      year: 2026,
      status: "reached",
      label: "DLE pilots",
      useCases: [{ id: "uc-1", title: "Recover lithium from brine", blurb: "DLE loop", world: "atoms" }],
    });
    const custom = addCustomUseCase(b, {
      techId: "geothermal",
      title: "this is a custom use case",
      blurb: "this is a custom use case",
      world: "atoms",
      milestoneYear: 2026,
    });
    b = custom.board;
    const made = createPathway(b, {
      techId: "geothermal",
      title: "Shared power and brine watch",
      howText: "Live chemistry and pressure tags.",
      useCaseIds: [custom.id],
      world: "atoms",
      artUrl: "data:image/jpeg;base64," + "A".repeat(4000),
      artId: "art-geo-watch",
      imagePrompt: "Geothermal control room",
    });
    b = made.board;
    const plugged = plugWire(b, made.pathwayId, "crisis-local");
    b = projectToTiles(plugged.board);

    const wire = snapshotForWire({
      questId: "steamholt",
      year: 2026,
      tutor: false,
      runId: "run-geo-1",
      board: b,
      play: { focusedTechId: "geothermal" },
    });
    assert.ok(!JSON.stringify(wire).includes("data:image"), "inline pathway art stripped");

    const parsed = parseRunStateBody({
      questId: "steamholt",
      year: 2026,
      runId: "run-geo-1",
      board: b,
      play: wire.play,
    });
    assert.equal(parsed.ok, true, parsed.error);
    const out = parsed.state.board;
    assert.equal(isPathwayBoard(out), true);
    assert.equal(Object.keys(out.useCases).length, 2, "dealt + custom use cases preserved");
    assert.ok(Object.values(out.useCases).some((u) => u.origin === "custom" && u.title === "this is a custom use case"));
    assert.equal(Object.keys(out.wires).length, 1, "plugged crisis wire preserved");
    const ing = out.pathways[made.pathwayId].ingredients[0];
    assert.equal(ing.artUrl, null, "inline data URL nulled out");
    assert.equal(ing.artId, "art-geo-watch", "artId kept for cache restore");
    assert.equal(ing.imagePrompt, "Geothermal control room");
  });

  it("round-trips unassigned Workbench ideas, selectedUseCaseIds, rules, and pathwayEasePaid through snapshotForWire + parseRunStateBody", () => {
    let b = createPathwayBoard();
    b.crises["crisis-local"] = {
      id: "crisis-local",
      role: "local",
      name: "Missed Early Cases",
      meterKey: "Missed Early Cases",
      description: "Early signs go missed.",
      lamp: "red",
      initialLamp: "red",
    };
    b = addTechTrack(b, "materials");
    b = addTechTrack(b, "ai");
    const uc = addCustomUseCase(b, {
      techId: "materials",
      title: "Saliva biomarker coating",
      blurb: "Room-temperature assay coating",
      world: "atoms",
      milestoneYear: 2026,
    });
    b = uc.board;
    const made = createPathway(b, {
      techId: "ai",
      title: "Clinic speech screener",
      howText: "Local AI flags early speech pauses.",
      world: "bits",
    });
    b = projectToTiles(plugWire(made.board, made.pathwayId, "crisis-local").board);

    const wire = snapshotForWire({
      questId: "st-jude-memory",
      year: 2026,
      tutor: false,
      runId: "run-wb-1",
      board: b,
      play: {
        focusedTechId: "materials",
        willCap: 4,
        willSpent: 2,
        will: 2,
        pathwayEasePaid: { local: true, livelihood: true },
        rules: [
          {
            id: "rule-lobby-1",
            label: "15-minute preventive screen",
            body: "Clinics reserve screening slots.",
            status: "active",
            origin: "lobby",
            effects: ["screening_access"],
          },
        ],
        considerations: [
          {
            id: "remote-work-shift",
            entryId: "remote-work-shift",
            kind: "prediction",
            trendId: null,
            techIds: [],
            globalIds: ["health"],
            year: 2027,
            introducedYear: 2026,
            headline: "Remote work frees clinic parking and midday hours",
            detail: "More residents can visit clinics between shifts.",
            attribution: "Test Forecast",
            scenario: { headline: "Daytime crowds may shift", shift: "Workers could spread errands across the day.", supportIds: [] },
            connection: "Midday availability changes who shows up for screening.",
            question: "Could mobile clinics visit neighborhoods at noon?",
            trigger: "manual",
          },
        ],
        workbench: {
          boardFlow: "tech-first",
          started: true,
          flow: "quick",
          step: "ideate",
          ideateTechId: "materials",
          ideasFilter: "active",
          selectedUseCaseIds: [uc.id],
          hmwBrief: "How might we screen early in 15 minutes?",
          hmwLocked: true,
          savedAt: 1796410000000,
          ideas: [
            {
              id: "idea-mat-1",
              method: "seed",
              lens: "seed",
              lensLabel: "💡 Seed · Yours",
              author: "player",
              title: "Nano-porous saliva strip",
              howText: "Strip binds early amyloid markers during a routine checkup.",
              techId: "materials",
              techStatus: "committed",
              useCaseIds: [uc.id],
              world: "atoms",
              artUrl: "data:image/png;base64," + "B".repeat(2000),
              artId: "art-mat-strip",
              timingLevel: "yellow",
              timingPct: 58,
              timingReason: "Stretch in 2026.",
              rdBoost: { factor: 1.5, label: "1.5× R&D" },
              arguments: [
                { id: "arg-1", claim: "Published 2025 clinical pilot.", verdict: "accept", reason: "Verified.", pending: false },
              ],
            },
          ],
        },
      },
    });
    assert.ok(!JSON.stringify(wire).includes("data:image"), "inline workbench draft art stripped on wire");

    const parsed = parseRunStateBody(wire);
    assert.equal(parsed.ok, true, parsed.error);
    assert.equal(parsed.state.play.willSpent, 2);
    assert.equal(parsed.state.play.willCap, 4);
    assert.deepEqual(parsed.state.play.pathwayEasePaid, { local: true, livelihood: true });
    assert.equal(parsed.state.play.rules.length, 1);
    assert.equal(parsed.state.play.rules[0].label, "15-minute preventive screen");
    assert.equal(parsed.state.play.considerations.length, 1);
    assert.equal(parsed.state.play.considerations[0].entryId, "remote-work-shift");
    assert.equal(parsed.state.play.considerations[0].headline, "Remote work frees clinic parking and midday hours");
    assert.equal(parsed.state.play.considerations[0].connection, "Midday availability changes who shows up for screening.");
    assert.equal(parsed.state.play.considerations[0].question, "Could mobile clinics visit neighborhoods at noon?");
    assert.equal(parsed.state.play.considerations[0].trigger, "manual");
    assert.equal(parsed.state.play.considerations[0].scenario.shift, "Workers could spread errands across the day.");
    assert.deepEqual(parsed.state.play.workbench.selectedUseCaseIds, [uc.id]);
    assert.equal(parsed.state.play.workbench.ideateTechId, "materials");
    assert.equal(parsed.state.play.workbench.ideas.length, 1);
    const idea = parsed.state.play.workbench.ideas[0];
    assert.equal(idea.id, "idea-mat-1");
    assert.equal(idea.techId, "materials");
    assert.deepEqual(idea.useCaseIds, [uc.id]);
    assert.equal(idea.artUrl, null, "data URL stripped");
    assert.equal(idea.artId, "art-mat-strip", "artId preserved for cache restore");
    assert.equal(idea.rdBoost.factor, 1.5);
    assert.equal(idea.arguments.length, 1);
    assert.equal(idea.arguments[0].verdict, "accept");

    // Server parseRunStateBody also drops inline data: payloads even if a raw client bypasses snapshotForWire
    const rawWithInline = structuredClone(wire);
    rawWithInline.play.considerations.push({
      id: "bad-inline-cons",
      entryId: "bad-inline-cons",
      kind: "prediction",
      year: 2027,
      introducedYear: 2026,
      headline: "Contains inline image",
      detail: "data:image/png;base64,AAAA",
      connection: "Should be dropped.",
      question: "Should be dropped?",
      trigger: "manual",
    });
    const parsedInline = parseRunStateBody(rawWithInline);
    assert.equal(parsedInline.ok, true, parsedInline.error);
    assert.equal(parsedInline.state.play.considerations.length, 1);
    assert.equal(parsedInline.state.play.considerations[0].entryId, "remote-work-shift");
  });
});
