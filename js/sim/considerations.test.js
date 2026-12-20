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
import path from "node:path";
import { fileURLToPath } from "node:url";
import { milestoneClockId, validatePredictionsBank } from "./world-foresight.js";
import {
  clipCompleteSentence,
  listBankConsiderationEntries,
  resolveBankEntryById,
  resolveActiveConsiderations,
  clockWithConsiderationRows,
  selectConsiderationCandidates,
  cloneConsiderations,
  sanitizeStoredConsiderations,
  sanitizeConsiderationRecord,
} from "./considerations.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
const DEFAULT_BANK = validatePredictionsBank(readJson("predictions/default.json")).bank;
const MUSK_BANK = validatePredictionsBank(readJson("predictions/examples/musk-abundance.json")).bank;

describe("listBankConsiderationEntries & resolveBankEntryById", () => {
  it("flattens both predictions and trend milestones from default.json", () => {
    const entries = listBankConsiderationEntries(DEFAULT_BANK);
    const preds = entries.filter((e) => e.kind === "prediction");
    const milestones = entries.filter((e) => e.kind === "milestone");
    assert.equal(preds.length, DEFAULT_BANK.predictions.length);
    const expectedMilestones = DEFAULT_BANK.trends.reduce(
      (sum, t) => sum + (t.milestones?.length || 0),
      0
    );
    assert.equal(milestones.length, expectedMilestones);

    const samplePred = resolveBankEntryById(DEFAULT_BANK, "alt-protein-parity-2029");
    assert.ok(samplePred);
    assert.equal(samplePred.id, "alt-protein-parity-2029");
    assert.equal(samplePred.entryId, "alt-protein-parity-2029");
    assert.equal(samplePred.kind, "prediction");
    assert.equal(samplePred.trendId, null);
    assert.equal(samplePred.year, 2029);
    assert.deepEqual(samplePred.techIds, ["alt-proteins", "synbio"]);
    assert.equal("attribution" in samplePred, false);

    const expectedMsId = milestoneClockId("applied-ai-agents", "agentic-workflows-2028");
    const sampleMs = resolveBankEntryById(DEFAULT_BANK, expectedMsId);
    assert.ok(sampleMs);
    assert.equal(sampleMs.id, expectedMsId);
    assert.equal(sampleMs.entryId, expectedMsId);
    assert.equal(sampleMs.kind, "milestone");
    assert.equal(sampleMs.trendId, "applied-ai-agents");
    assert.equal(sampleMs.year, 2028);
    assert.deepEqual(sampleMs.techIds, ["ai"]);
  });

  it("inherits bank.attribution.name when row attribution is absent (musk-abundance.json)", () => {
    const entries = listBankConsiderationEntries(MUSK_BANK);
    assert.ok(entries.length >= 11);
    for (const entry of entries) {
      assert.equal(entry.attribution, "Elon Musk");
    }

    const rawMusk = readJson("predictions/examples/musk-abundance.json");
    const rawEntries = listBankConsiderationEntries(rawMusk);
    assert.equal(rawEntries.length, entries.length);
    for (const entry of rawEntries) {
      assert.equal(entry.attribution, "Elon Musk");
    }

    const customBank = {
      attribution: { name: "Bank Default" },
      predictions: [
        { id: "p1", year: 2028, headline: "P1", detail: "D1" },
        { id: "p2", year: 2028, headline: "P2", detail: "D2", attribution: { name: "Row Author" } },
      ],
      trends: [
        {
          id: "t1",
          techId: "ai",
          capability: "Cap",
          milestones: [
            { id: "m1", label: "M1", date: "2028", status: "predicted" },
            { id: "m2", label: "M2", date: "2029", status: "predicted", attribution: "Milestone Author" },
          ],
        },
      ],
    };
    assert.equal(resolveBankEntryById(customBank, "p1").attribution, "Bank Default");
    assert.equal(resolveBankEntryById(customBank, "p2").attribution, "Row Author");
    assert.equal(resolveBankEntryById(customBank, "trend:t1:m1").attribution, "Bank Default");
    assert.equal(resolveBankEntryById(customBank, "trend:t1:m2").attribution, "Milestone Author");
    assert.equal(resolveBankEntryById(customBank, "does-not-exist"), null);
    assert.equal(resolveBankEntryById(null, "p1"), null);
  });
});

describe("resolveActiveConsiderations", () => {
  it("deduplicates preserving order, drops forged IDs, and recomputes due vs not_yet", () => {
    const msId = milestoneClockId("musk-general-digital-work", "musk-ai-beyond-any-human-2027");
    const futureMsId = milestoneClockId("musk-humanoid-dexterity-scale", "musk-optimus-surgeon-2029");
    const predId = "musk-economy-doubles-2036";

    const at2026 = resolveActiveConsiderations(
      [msId, "forged-fake-id", futureMsId, msId, "", null, predId],
      MUSK_BANK,
      2026
    );
    assert.deepEqual(
      at2026.map((r) => [r.id, r.kind, r.year, r.status, r.trendId, r.attribution]),
      [
        [msId, "milestone", 2027, "not_yet", "musk-general-digital-work", "Elon Musk"],
        [futureMsId, "milestone", 2029, "not_yet", "musk-humanoid-dexterity-scale", "Elon Musk"],
        [predId, "prediction", 2036, "not_yet", undefined, "Elon Musk"],
      ]
    );
    assert.equal("trendId" in at2026[2], false);

    const at2027 = resolveActiveConsiderations([msId, futureMsId], MUSK_BANK, 2027);
    assert.equal(at2027[0].status, "due");
    assert.equal(at2027[1].status, "not_yet");

    const at2029 = resolveActiveConsiderations([msId, futureMsId], MUSK_BANK, 2029);
    assert.equal(at2029[0].status, "due");
    assert.equal(at2029[1].status, "due");
  });
});

describe("clockWithConsiderationRows", () => {
  it("preserves ranked rows, marks matching rows, and appends unrepresented considerations", () => {
    const existingRows = [
      { id: "r1", year: 2026, headline: "H1", detail: "D1", status: "due" },
      { id: "r2", year: 2028, headline: "H2", detail: "D2", status: "not_yet" },
    ];
    const resolved = [
      { id: "r2", kind: "prediction", year: 2028, status: "not_yet", headline: "H2", detail: "D2" },
      {
        id: "trend:t1:m1",
        kind: "milestone",
        trendId: "t1",
        year: 2029,
        status: "not_yet",
        headline: "Cross-domain milestone",
        detail: "Survived top-12 eviction",
        attribution: "Forecaster",
      },
    ];

    const merged = clockWithConsiderationRows(existingRows, resolved);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].id, "r1");
    assert.equal(merged[0].fromConsideration, undefined);
    assert.equal(merged[1].id, "r2");
    assert.equal(merged[1].fromConsideration, true);
    assert.equal(merged[2].id, "trend:t1:m1");
    assert.equal(merged[2].fromConsideration, true);
    assert.equal(merged[2].trendId, "t1");
    assert.equal(merged[2].attribution, "Forecaster");
    // Does not mutate input rows
    assert.equal(existingRows[1].fromConsideration, undefined);
  });
});

describe("selectConsiderationCandidates", () => {
  const synthBank = {
    predictions: [
      {
        id: "cross-pred-now",
        year: 2027,
        techIds: ["synbio"],
        globalIds: ["climate"],
        headline: "Cross pred this year with theme bridge",
        detail: "D",
      },
      {
        id: "cross-pred-now-plain",
        year: 2027,
        techIds: ["synbio"],
        globalIds: ["poverty"],
        headline: "Cross pred this year",
        detail: "D",
      },
      {
        id: "cross-pred-near",
        year: 2029,
        techIds: ["synbio"],
        headline: "Cross pred near future",
        detail: "D",
      },
      {
        id: "cross-pred-past",
        year: 2026,
        techIds: ["synbio"],
        headline: "Cross pred already true",
        detail: "D",
      },
      {
        id: "instack-pred-now",
        year: 2027,
        techIds: ["ai"],
        headline: "In-stack pred this year",
        detail: "D",
      },
      {
        id: "too-far-pred",
        year: 2031,
        techIds: ["synbio"],
        headline: "Beyond +3 horizon",
        detail: "D",
      },
    ],
    trends: [
      {
        id: "cross-trend",
        techId: "drones",
        capability: "Cross cap",
        milestones: [
          { id: "ms-now", label: "Cross ms now", date: "2027", status: "predicted" },
          { id: "ms-far", label: "Cross ms too far", date: "2032", status: "predicted" },
        ],
      },
      {
        id: "instack-trend",
        techId: "ai",
        capability: "AI cap",
        milestones: [
          { id: "ms-now", label: "In-stack ms now", date: "2027", status: "predicted" },
        ],
      },
    ],
  };

  it("enforces year <= gameYear + 3, excludes seenIds, and ranks cross-domain forecasts first", () => {
    const res = selectConsiderationCandidates({
      bank: synthBank,
      year: 2027,
      seenIds: [],
      boardTechIds: ["ai"],
      globalId: "climate",
      limit: 18,
    });

    assert.equal(res.totalRemaining, 7);
    assert.deepEqual(
      res.candidates.map((c) => c.entryId),
      [
        "cross-pred-now", // +6 +4 +5 +1 = 16
        "cross-pred-now-plain", // +6 +4 +5 = 15
        "cross-pred-near", // +6 +4 +3 = 13
        "cross-pred-past", // +6 +4 +2 = 12
        "trend:cross-trend:ms-now", // +6 +0 +5 = 11
        "instack-pred-now", // 0 +4 +5 = 9
        "trend:instack-trend:ms-now", // 0 +0 +5 -3 = 2
      ]
    );
    assert.equal(res.candidates.some((c) => c.entryId === "too-far-pred"), false);
    assert.equal(res.candidates.some((c) => c.entryId === "trend:cross-trend:ms-far"), false);

    // Excludes seenIds and respects limit while reporting full totalRemaining
    const limited = selectConsiderationCandidates({
      bank: synthBank,
      year: 2027,
      seenIds: ["cross-pred-now", "cross-pred-now-plain"],
      boardTechIds: ["ai"],
      globalId: "climate",
      limit: 2,
    });
    assert.equal(limited.totalRemaining, 5);
    assert.deepEqual(
      limited.candidates.map((c) => c.entryId),
      ["cross-pred-near", "cross-pred-past"]
    );
  });

  it("uses predictions and predicted milestones, not reached milestones, even as the Quest year advances", () => {
    const reached = "trend:distributed-spare-parts:print3d-spares-2026";
    const future = "trend:local-inference:edge-inference-2027";
    assert.equal(resolveBankEntryById(DEFAULT_BANK, reached).authoredStatus, "reached");
    for (const year of [2026, 2027, 2029]) {
      const { candidates } = selectConsiderationCandidates({ bank: DEFAULT_BANK, year, limit: 100 });
      assert.ok(candidates.some((row) => row.kind === "prediction"));
      assert.ok(candidates.some((row) => row.entryId === future && row.authoredStatus === "predicted"));
      assert.ok(!candidates.some((row) => row.entryId === reached));
      assert.equal(resolveActiveConsiderations([reached], DEFAULT_BANK, year).length, 1, "legacy history");
    }
  });

  it("keeps generated possibilities separate through saves and independent simulation clones", () => {
    const row = DEFAULT_BANK.predictions[0];
    const scenario = { headline: "Dinner habits may change", shift: "More families might share a meal.", supportIds: ["another"] };
    const [clean] = sanitizeStoredConsiderations([{ ...row, scenario: { ...scenario, status: "due" } }]);
    assert.deepEqual(clean.scenario, scenario);
    const [copy] = cloneConsiderations([clean]);
    copy.scenario.supportIds.push("third");
    assert.deepEqual(clean.scenario, scenario);
    assert.equal(clean.headline, row.headline);
    assert.equal(sanitizeConsiderationRecord({ ...row, scenario: { shift: "partial" } }).scenario, undefined);
  });

  it("works cleanly on musk-abundance.json and unlocks more items as year advances", () => {
    const at2026 = selectConsiderationCandidates({ bank: MUSK_BANK, year: 2026 });
    // 2027 (3) + 2029 (1) = 4 items <= 2029
    assert.equal(at2026.totalRemaining, 4);
    assert.ok(at2026.candidates.every((c) => c.year <= 2029));

    // Exhausting all 4 leaves 0 remaining in 2026
    const exhausted = selectConsiderationCandidates({
      bank: MUSK_BANK,
      year: 2026,
      seenIds: at2026.candidates.map((c) => c.entryId),
    });
    assert.equal(exhausted.totalRemaining, 0);
    assert.deepEqual(exhausted.candidates, []);

    // Advancing to 2028 unlocks 2031 milestone (2028 + 3 = 2031)
    const at2028 = selectConsiderationCandidates({
      bank: MUSK_BANK,
      year: 2028,
      seenIds: at2026.candidates.map((c) => c.entryId),
    });
    assert.equal(at2028.totalRemaining, 1);
    assert.equal(at2028.candidates[0].year, 2031);
  });
});

describe("cloneConsiderations & sanitizeStoredConsiderations", () => {
  it("deep-clones records and sanitizes/deduplicates stored lists", () => {
    const raw = [
      {
        id: "cons-1",
        entryId: "alt-protein-parity-2029",
        kind: "prediction",
        trendId: "ignored-for-prediction",
        techIds: ["alt-proteins", "alt-proteins"],
        globalIds: ["poverty"],
        year: 2029,
        introducedYear: 2026,
        headline: "Alt proteins hit parity",
        detail: "Detail text",
        attribution: { name: "Curated" },
        connection: "Connects to local supply.",
        question: "What changes if protein costs halve?",
        trigger: "manual",
      },
      // Duplicate entryId — dropped
      {
        entryId: "alt-protein-parity-2029",
        year: 2029,
        headline: "Duplicate",
      },
      // Malformed — dropped
      { entryId: "", year: 2029, headline: "No id" },
      { entryId: "bad-year", year: "nope", headline: "Bad year" },
      null,
    ];

    const sanitized = sanitizeStoredConsiderations(raw);
    assert.equal(sanitized.length, 1);
    assert.deepEqual(sanitized[0], {
      id: "cons-1",
      entryId: "alt-protein-parity-2029",
      kind: "prediction",
      trendId: null,
      techIds: ["alt-proteins"],
      globalIds: ["poverty"],
      year: 2029,
      introducedYear: 2026,
      headline: "Alt proteins hit parity",
      detail: "Detail text",
      attribution: "Curated",
      connection: "Connects to local supply.",
      question: "What changes if protein costs halve?",
      trigger: "manual",
    });

    const cloned = cloneConsiderations(sanitized);
    cloned[0].techIds.push("mutated");
    assert.deepEqual(sanitized[0].techIds, ["alt-proteins"]);
  });
});

describe("clipCompleteSentence & raised caps in sanitizeConsiderationRecord", () => {
  it("returns strings within max untouched", () => {
    assert.equal(clipCompleteSentence("  Short sentence.  ", 100), "Short sentence.");
    assert.equal(clipCompleteSentence("", 100), "");
    assert.equal(clipCompleteSentence(null, 100), "");
  });

  it("backtracks to the last complete sentence boundary when >= 40% of max", () => {
    const text =
      "Distributed solar microgrids now undercut diesel backup across rural clinics. That changes who pays for maintenance and who owns the spare capacity when storms hit.";
    const clipped = clipCompleteSentence(text, 110);
    assert.equal(
      clipped,
      "Distributed solar microgrids now undercut diesel backup across rural clinics."
    );
    assert.ok(clipped.length <= 110);
  });

  it("falls back to the last word boundary + ellipsis when no sentence boundary meets 40%", () => {
    const text =
      "Yes. A single very long clause without another sentence boundary that keeps going well past the limit and discusses who paid to keep the turbines turning";
    const clipped = clipCompleteSentence(text, 80);
    assert.ok(clipped.length <= 80);
    assert.ok(clipped.endsWith("…"));
    assert.equal(clipped.includes("without another sentence boundary that keeps"), true);
    // Never cuts mid-word
    const withoutEllipsis = clipped.slice(0, -1);
    assert.equal(text.startsWith(withoutEllipsis), true);
    assert.match(text[withoutEllipsis.length], /\s/);
  });

  it("does not mistake decimal points or abbreviations for sentence ends", () => {
    const text =
      "Output grew 3.14 times in U.S. pilots while rural clinics still wait for grid interconnects across the valley.";
    const clipped = clipCompleteSentence(text, 60);
    assert.ok(clipped.length <= 60);
    assert.ok(clipped.endsWith("…"));
    assert.notEqual(clipped, "Output grew 3.14 times in U.S.");
  });

  it("preserves connection up to 600 chars and question up to 360 chars without mid-word cuts", () => {
    const conn420 = `${"Distributed fermentation cuts local protein cost by half. ".repeat(7)}New co-ops can supply schools directly.`;
    assert.ok(conn420.length > 360 && conn420.length <= 600);
    const q280 = `If ${"local community kitchens can source fermentation proteins cheaply ".repeat(4)}what changes?`;
    assert.ok(q280.length > 240 && q280.length <= 360);

    const rec = sanitizeConsiderationRecord({
      entryId: "alt-protein-parity-2029",
      year: 2029,
      headline: "Alt proteins hit parity",
      detail: `${"A complete sentence about local food resilience. ".repeat(15)}Trailing extra sentence.`,
      connection: conn420,
      question: q280,
    });
    assert.equal(rec.connection, conn420);
    assert.equal(rec.question, q280);
    assert.ok(rec.detail.length <= 600);
    assert.ok(rec.detail.endsWith("."));

    const longConn = `${"One clear sentence about emerging capabilities. ".repeat(15)}Cut-off tail.`;
    const recLong = sanitizeConsiderationRecord({
      entryId: "alt-protein-parity-2029",
      year: 2029,
      headline: "Alt proteins hit parity",
      detail: "Detail.",
      connection: longConn,
      question: `${"Could a town redesign procurement around this? ".repeat(10)}Extra tail?`,
    });
    assert.ok(recLong.connection.length <= 600);
    assert.ok(recLong.connection.endsWith("."));
    assert.ok(recLong.question.length <= 360);
    assert.ok(recLong.question.endsWith("?"));
  });
});
