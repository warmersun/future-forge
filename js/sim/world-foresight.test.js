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

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TECHS, detectClaimStretch } from "../data.js";
import {
  PREDICTIONS_SCHEMA,
  validatePredictionsBank,
  setWorldForesightBank,
  getWorldForesightBank,
  foresightForYear,
  foresightForStack,
  worldClockForYear,
  bulletinHighlight,
} from "./world-foresight.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
const TECH_IDS = TECHS.map((t) => t.id);
const DEFAULT = readJson("predictions/default.json");
const MUSK = readJson("predictions/examples/musk-abundance.json");

function row(over = {}) {
  return {
    id: "r1",
    year: 2028,
    headline: "Headline",
    detail: "Prediction: detail.",
    ...over,
  };
}

function bank(predictions, over = {}) {
  return { schema: PREDICTIONS_SCHEMA, id: "t", title: "Test bank", predictions, ...over };
}

const capability = {
  id: "robot-handling", techId: "robots", name: "Robot handling",
  capability: "Dexterous packing", summary: "Robots handle mixed cartons.",
  trendSummary: "Grasping improves with practice.",
  milestones: [{ id: "mixed-cartons", label: "Handles mixed cartons", date: "2029", status: "predicted",
    useCases: [{ title: "Mixed-carton packing", blurb: "Pack mixed cartons.", world: "atoms" }] }],
};

it("validates v2 banks with either or both content arrays", () => {
  const doc = { schema: "future-forge.predictions/v2", id: "v2", title: "World" };
  for (const content of [{ trends: [capability] }, { predictions: [row()] },
    { trends: [capability], predictions: [row()] }]) {
    assert.equal(validatePredictionsBank({ ...doc, ...content }).ok, true);
  }
  assert.equal(validatePredictionsBank({ ...doc, trends: [], predictions: [] }).ok, false);
  assert.equal(validatePredictionsBank({ ...doc, trends: [capability, capability] }).ok, false);
  assert.equal(validatePredictionsBank({ ...doc, trends: [{ ...capability, capability: "" }] }).ok, false);
  assert.equal(validatePredictionsBank({ ...doc, schema: "future-forge.predictions/v1", predictions: [row()] }).ok, false);
});

describe("validatePredictionsBank", () => {
  it("accepts the shipped default and the Musk example against TECHS", () => {
    for (const doc of [DEFAULT, MUSK]) {
      const r = validatePredictionsBank(doc, TECH_IDS);
      assert.equal(r.ok, true, r.errors.slice(0, 5).join("; "));
    }
    assert.ok(validatePredictionsBank(DEFAULT, TECH_IDS).bank.trends.length > 10);
  });

  it("rejects wrong schema, missing id/title, and empty predictions", () => {
    const r = validatePredictionsBank({ schema: "nope", predictions: [] });
    assert.equal(r.ok, false);
    assert.equal(r.bank, null);
    const msg = r.errors.join(" | ");
    assert.match(msg, /schema must be/);
    assert.match(msg, /id required/);
    assert.match(msg, /title required/);
    assert.match(msg, /at least one trend or prediction/);
  });

  it("rejects bad rows: year range, duplicate id, unknown tech", () => {
    const r = validatePredictionsBank(
      bank([
        row({ id: "a", year: 2050 }),
        row({ id: "d" }),
        row({ id: "d" }),
        row({ id: "e", techIds: ["not-a-tech"] }),
      ]),
      TECH_IDS
    );
    assert.equal(r.ok, false);
    const msg = r.errors.join(" | ");
    assert.match(msg, /a: year must be an integer 2024–2040/);
    assert.match(msg, /d: duplicate id/);
    assert.match(msg, /e: unknown tech not-a-tech/);
  });

  it("skips the tech check when no tech list is given", () => {
    const r = validatePredictionsBank(bank([row({ techIds: ["future-thing"] })]));
    assert.equal(r.ok, true);
  });

  it("warns on unknown keys without failing", () => {
    const r = validatePredictionsBank(bank([row({ claimKeywords: ["x"], kind: "prediction", claimBand: "near" })], { extra: 1 }));
    assert.equal(r.ok, true);
    assert.ok(r.warnings.some((w) => /unknown top-level key extra/.test(w)));
    assert.ok(r.warnings.some((w) => /unknown key claimKeywords/.test(w)));
    assert.match(r.warnings.join(" "), /unknown key kind.*unknown key claimBand/);
    assert.equal("kind" in r.bank.predictions[0], false);
    assert.equal("claimBand" in r.bank.predictions[0], false);
  });
});

describe("attribution", () => {
  it("row attribution overrides the bank default; string shorthand is a name", () => {
    const r = validatePredictionsBank(
      bank(
        [
          row({ id: "a" }),
          row({ id: "b", attribution: "Ray Kurzweil" }),
          row({ id: "c", attribution: { name: "Someone", url: "https://example.com/x", date: 2025 } }),
        ],
        { attribution: { name: "Elon Musk" } }
      )
    );
    assert.equal(r.ok, true, r.errors.join("; "));
    const [a, b, c] = r.bank.predictions;
    assert.deepEqual(a.attribution, { name: "Elon Musk" });
    assert.deepEqual(b.attribution, { name: "Ray Kurzweil" });
    assert.deepEqual(c.attribution, { name: "Someone", url: "https://example.com/x", date: "2025" });
  });

  it("requires a name and an https url", () => {
    const r = validatePredictionsBank(
      bank([
        row({ id: "a", attribution: { url: "https://x.test" } }),
        row({ id: "b", attribution: { name: "X", url: "http://x.test" } }),
      ])
    );
    assert.equal(r.ok, false);
    const msg = r.errors.join(" | ");
    assert.match(msg, /a: attribution.name required/);
    assert.match(msg, /b: attribution.url must be https/);
  });

  it("every Musk row carries the bank attribution into bulletins", () => {
    const r = validatePredictionsBank(MUSK, TECH_IDS);
    for (const p of r.bank.predictions) {
      assert.equal(bulletinHighlight(p).attribution, "Elon Musk");
    }
  });
});

describe("active bank", () => {
  beforeEach(() => {
    setWorldForesightBank(DEFAULT);
  });

  it("setWorldForesightBank swaps the pool and rejects invalid docs", () => {
    assert.equal(getWorldForesightBank().id, "future-forge-default");
    const bad = setWorldForesightBank({ schema: "nope" });
    assert.equal(bad.ok, false);
    assert.equal(getWorldForesightBank().id, "future-forge-default");
    const ok = setWorldForesightBank(MUSK);
    assert.equal(ok.ok, true);
    assert.equal(getWorldForesightBank().predictions.length, MUSK.predictions.length);
  });

  it("re-validating a served bank is idempotent", () => {
    setWorldForesightBank(MUSK);
    const served = JSON.parse(JSON.stringify(getWorldForesightBank()));
    assert.equal(setWorldForesightBank(served).ok, true);
    assert.deepEqual(getWorldForesightBank(), served);
  });

  it("foresightForYear returns up to six diverse highlights deterministically", () => {
    const a = foresightForYear(2030, { seed: "t", limit: 5 });
    const b = foresightForYear(2030, { seed: "t", limit: 5 });
    assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id));
    assert.ok(a.length >= 3 && a.length <= 6);
    assert.deepEqual(new Set(a.map((item) => item.kind)), new Set(["milestone", "trend", "prediction"]));
    assert.ok(a.filter((item) => item.kind !== "prediction").every((item) => item.year <= 2030));
  });

  it("bulletinHighlight omits attribution when the row has none", () => {
    const h = bulletinHighlight(foresightForYear(2030, { bank: DEFAULT })[0]);
    assert.deepEqual(Object.keys(h).sort(), ["detail", "headline", "id", "kind", "year"]);
  });
});

const history = { ...capability.milestones[0], id: "carton-pilot", label: "Trial carton handling",
  status: "reached", date: "2026-12-01" };
const preferred = { ...capability, milestones: [history, ...capability.milestones] };
const fallback = { ...preferred, id: "fallback-robots", name: "Catalog robots" };
const social = row({ id: "warehouse-staffing", year: 2030, techIds: ["robots"],
  headline: "Warehouse hiring shifts", detail: "More people are hired for dispatch." });
const author = { name: "Test forecaster" };

describe("worldClockForYear", () => {
  const doc = bank([social], { trends: [preferred], attribution: author });
  const historicalId = "trend:robot-handling:carton-pilot";
  const predictedId = "trend:robot-handling:mixed-cartons";

  it("combines milestones and forecasts and applies speaker fallback only to predicted milestones", () => {
    const clock = worldClockForYear(2026, { techIds: ["robots"], bank: doc });
    assert.deepEqual(clock.map((r) => [r.id, r.status, r.attribution]), [
      [historicalId, "due", undefined],
      [predictedId, "not_yet", author.name],
      [social.id, "not_yet", author.name],
    ]);
    assert.equal(clock[0].kind, undefined);
    assert.equal(worldClockForYear(2029, { bank: doc })[0].id, predictedId);
    assert.equal(worldClockForYear(2029, { bank: doc })[0].status, "due");
  });

  it("keeps a due row and reserves space for upcoming rows under the limit", () => {
    const rows = worldClockForYear(2026, { techIds: ["robots"], bank: doc, limit: 2 });
    assert.deepEqual(rows.map((r) => r.status), ["due", "not_yet"]);
  });

  it("does not read the ambient bank for a missing bound bank", () => {
    assert.deepEqual(worldClockForYear(2030, { bank: null }), []);
  });
});

describe("foresightForStack", () => {
  it("prefers eligible bank milestones and trends and gives matching social forecasts priority", () => {
    const opts = { seed: "s", trends: [fallback], bank: bank([social], { trends: [preferred] }) };
    const fs1 = foresightForStack(["robots"], "automation", 2028, opts);
    assert.equal(fs1.milestone.headline, history.label);
    assert.equal(fs1.trend.id, preferred.id);
    assert.equal(fs1.prediction.id, social.id);
    assert.deepEqual(fs1, foresightForStack(["robots"], "automation", 2028, opts));
  });

  it("uses built-in trajectories and future milestones as fallbacks", () => {
    const opts = { trends: [fallback], bank: bank([row({ techIds: ["ai"] })]) };
    const fs1 = foresightForStack(["robots"], null, 2028, opts);
    assert.equal(fs1.milestone.headline, history.label);
    assert.equal(fs1.trend.id, fallback.id);
    assert.equal(fs1.prediction.headline, capability.milestones[0].label);
    const year = foresightForYear(2028, { ...opts, techIds: ["robots"] });
    assert.deepEqual(year.map((item) => item.kind), ["milestone", "trend", "prediction"]);
  });

  it("honors quest and bank overlays even when a catalog track uses the same ID", () => {
    const opts = { trends: [preferred], bank: bank([], { trends: [{ ...preferred, name: "Bank name" }] }),
      questTrends: [{ ...preferred, name: "Quest name" }] };
    assert.equal(foresightForStack(["robots"], null, 2028, opts).trend.headline, "Quest name");
  });
});

describe("local timing fallback", () => {
  it("local claim stretch does not worsen for same claims one year later", () => {
    const techs = [TECHS.find((t) => t.id === "ai"), TECHS.find((t) => t.id === "solar")].filter(
      Boolean
    );
    const how =
      "A community solar + supervised AI pilot partnership schedules clinic loads with human oversight.";
    const rank = { red: 0, yellow: 1, green: 2 };
    for (const y of [2026, 2028, 2030]) {
      const a = detectClaimStretch(how, techs, y);
      const b = detectClaimStretch(how, techs, y + 1);
      assert.ok(
        (rank[b.level] ?? 1) >= (rank[a.level] ?? 1),
        `year ${y}→${y + 1}: ${a.level} → ${b.level}`
      );
    }
  });
});
