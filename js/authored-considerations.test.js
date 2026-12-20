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
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { considerationScenarios, resolveActiveConsiderations, sanitizeStoredConsiderations } from "./sim/considerations.js";
import { restoreAuthoredConsiderations, selectAuthoredConsideration, validateConsiderationDeck } from "./authored-considerations.js";

const bank = {
  id: "commutes",
  predictions: [
    { id: "fares", year: 2025, headline: "Fares fall" },
    { id: "fleets", year: 2029, headline: "Fleets expand" },
    { id: "routes", year: 2030, headline: "Routes expand" },
  ],
  trends: [{ id: "shuttles", milestones: [
    { id: "depot", status: "reached", date: "2025", label: "Depot trial" },
    { id: "campus", status: "predicted", date: "2029", label: "Campus service" },
    { id: "city", status: "predicted", date: "2030", label: "City service" },
    { id: "pilot", date: "2027", label: "Pilot" },
  ] }],
};

function card(id = "one-car", revealFrom = 2026, revealUntil = 2029) {
  return {
    id, revealFrom, revealUntil,
    headline: "Families might keep just one car",
    shift: "A shared shuttle could replace the second commute.",
    connection: "The household may no longer have a spare vehicle for errands.",
    question: "Who might have to wait?",
    sourceIds: ["fares", "trend:shuttles:campus", "fleets"],
  };
}

function deck(...considerations) {
  return { schema: "future-forge.considerations/v1", questId: "access", predictionBankId: bank.id, considerations };
}

function invalid(raw, options, pattern) {
  const result = validateConsiderationDeck(raw, options);
  assert.equal(result.ok, false);
  assert.equal(result.deck, null);
  assert.ok(result.errors.length && result.errors.every(e => typeof e === "string"));
  if (pattern) assert.match(result.errors.join("\n"), pattern);
}

describe("validateConsiderationDeck", () => {
  it("clones the complete deck, preserving distinct card IDs, shared sources and source order", () => {
    const raw = deck(card(), card("parking"));
    const result = validateConsiderationDeck(raw, { questId: "access", bankId: "commutes", bank });
    assert.deepEqual(result, { ok: true, errors: [], deck: raw });
    assert.notEqual(result.deck, raw);
    assert.notEqual(result.deck.considerations, raw.considerations);
    result.deck.considerations[0].sourceIds.pop();
    result.deck.considerations[1].headline = "Changed";
    assert.deepEqual(raw, deck(card(), card("parking")));
  });

  it("requires the exact schema, all fields and only plain JSON objects", () => {
    const raw = deck(card());
    for (const value of [null, [], 1, "{}", Object.create(raw), { ...raw, schema: "v2" }, { ...raw, note: true }]) {
      invalid(value);
    }
    for (const key of Object.keys(raw)) {
      const copy = { ...raw };
      delete copy[key];
      invalid(copy, {}, new RegExp(key));
    }
    for (const key of Object.keys(card())) {
      const item = card();
      delete item[key];
      invalid(deck(item), {}, new RegExp(key));
    }
    for (const item of [null, [], 42, Object.create(card()), { ...card(), optional: true }]) invalid(deck(item));
  });

  it("checks literal quest and bank bindings, including the actual supplied bank", () => {
    const raw = deck(card());
    invalid(raw, { questId: "Access" }, /questId/);
    invalid(raw, { bankId: "commutes " }, /predictionBankId/);
    invalid(raw, { bankId: bank.id, bank: { ...bank, id: "other" } }, /predictionBankId/);
    invalid(raw, { bank: null }, /sourceIds|bank/i);
  });

  it("limits all slugs and rejects duplicate IDs, empty, sparse and oversized collections", () => {
    for (const id of [null, 1, "", "A", "-a", "a-", "a_b", " a", "a\n", "a".repeat(81)]) {
      invalid(deck({ ...card(), id }));
      invalid({ ...deck(card()), questId: id });
      invalid({ ...deck(card()), predictionBankId: id });
    }
    invalid(deck());
    invalid({ ...deck(), considerations: Array(1) });
    invalid(deck(card(), { ...card(), headline: "Different" }), {}, /duplicate/i);
    const items = Array.from({ length: 100 }, (_, i) => card(`c-${i}`));
    assert.ok(validateConsiderationDeck(deck(...items), { bank }).ok);
    invalid(deck(...items, card()));
  });

  it("validates bounded plain strings without coercion or truncation", () => {
    for (const [key, cap] of Object.entries({ headline: 120, shift: 360, connection: 600, question: 360 })) {
      const value = "a".repeat(cap);
      assert.ok(validateConsiderationDeck(deck({ ...card(), [key]: value })).ok);
      for (const bad of [false, 5, [], {}, "", "   ", "x\u0000y", "<em>claim</em>", value + "x"]) {
        invalid(deck({ ...card(), [key]: bad }), {}, new RegExp(key));
      }
    }
  });

  it("accepts inclusive years 2020–2300 and rejects reversed or non-integer windows", () => {
    for (const y of [2020, 2300]) assert.ok(validateConsiderationDeck(deck(card("a", y, y))).ok);
    for (const y of [2019, 2301, 2026.5, "2026", NaN, Infinity, null]) {
      invalid(deck(card("a", y, 2300)), {}, /revealFrom/);
      invalid(deck(card("a", 2020, y)), {}, /revealUntil/);
    }
    invalid(deck(card("a", 2027, 2026)), {}, /revealUntil/);
  });

  it("validates exact distinct source IDs even without a bank, with no hidden source lookup", () => {
    const id = "a".repeat(80);
    const raw = { ...deck({ ...card(id), sourceIds: [id + id] }), questId: id, predictionBankId: id };
    assert.ok(validateConsiderationDeck(raw).ok);
    for (const sourceIds of [null, "fares", [], Array(1), [2], [""], [" fares"], ["fares "], ["a\nb"],
      [id + id + "x"], ["fares", "fares"], ["a", "b", "c", "d"]]) {
      invalid(deck({ ...card(), sourceIds }), {}, /sourceIds/);
    }
  });

  it("checks every source against predicted evidence and the revealFrom + 3 horizon", () => {
    for (const id of ["missing", "Fares", "campus", "trend:shuttles:depot", "trend:shuttles:pilot",
      "trend:shuttles:city", "routes"]) {
      const raw = deck({ ...card(), sourceIds: ["fares", id] });
      assert.ok(validateConsiderationDeck(raw).ok);
      invalid(raw, { bank }, /sourceIds/);
    }
    assert.ok(validateConsiderationDeck(deck({ ...card(), revealFrom: 2027,
      sourceIds: ["trend:shuttles:city", "routes"] }), { bank }).ok);
  });

  it("ships the same closed document and card fields in the portable schema", () => {
    const schema = JSON.parse(readFileSync(new URL("../docs/considerations.schema.json", import.meta.url), "utf8"));
    assert.equal(schema.properties.schema.const, deck().schema);
    for (const [rule, value] of [[schema, deck()], [schema.$defs.card, card()]]) {
      assert.equal(rule.additionalProperties, false);
      assert.deepEqual(new Set(rule.required), new Set(Object.keys(value)));
      assert.deepEqual(new Set(Object.keys(rule.properties)), new Set(rule.required));
    }
  });
});

describe("selectAuthoredConsideration", () => {
  const manual = { trigger: "manual", year: 2026, collapseYear: 2030, random: () => 0 };

  it("uses inclusive windows and unseen card IDs, never source IDs; leaves the deck untouched", () => {
    const raw = deck(card("past", 2024, 2025), card("now", 2026, 2026), card("later", 2027, 2028));
    const before = structuredClone(raw);
    assert.deepEqual(selectAuthoredConsideration(raw, { year: 2026, seenIds: ["fares"] }), card("now", 2026, 2026));
    assert.equal(selectAuthoredConsideration(raw, { year: 2026, seenIds: new Set(["now"]) }), null);
    assert.equal(selectAuthoredConsideration(raw, { year: 2028 }).id, "later");
    assert.equal(selectAuthoredConsideration(raw, { year: 2029 }), null);
    assert.equal(selectAuthoredConsideration(null, { year: 2026 }), null);
    assert.deepEqual(raw, before);
  });

  it("auto draws only among the earliest expirations, breaking ties via the caller's random", () => {
    const raw = deck(card("flex"), card("a", 2025, 2027), card("b", 2026, 2027));
    const auto = { ...manual, trigger: "auto" };
    assert.equal(selectAuthoredConsideration(raw, auto).id, "a");
    assert.equal(selectAuthoredConsideration(raw, { ...auto, random: () => 0.99 }).id, "b");
    assert.equal(selectAuthoredConsideration(raw, { ...auto, seenIds: ["a", "b"] }).id, "flex");
  });

  it("manual preserves every feasible annual reveal, accounting for future-only and seen cards", () => {
    const raw = deck(card("flex"), card("short", 2026, 2027), card("next", 2027, 2027), card("last", 2029, 2029));
    assert.equal(selectAuthoredConsideration(raw, manual).id, "short");
    assert.equal(selectAuthoredConsideration(raw, { ...manual, seenIds: ["next"] }), null);
    assert.equal(selectAuthoredConsideration(raw, { ...manual, seenIds: ["short"] }), null);
  });

  it("does not reserve gaps, expired cards, the current year or collapse year", () => {
    const raw = deck(card("a", 2026, 2027), card("b", 2026, 2027), card("c", 2029, 2029));
    assert.ok(selectAuthoredConsideration(raw, { ...manual, collapseYear: Number.MAX_SAFE_INTEGER }));
    assert.equal(selectAuthoredConsideration(raw, { ...manual, seenIds: ["a"] }), null);
    assert.equal(selectAuthoredConsideration(deck(card()), { ...manual, collapseYear: 2027 }).id, "one-car");
    assert.equal(selectAuthoredConsideration(deck(card("now", 2026, 2026)), manual).id, "now");
    assert.equal(selectAuthoredConsideration(deck(card()), { ...manual, collapseYear: undefined }).id, "one-car");
  });
});

it("restores only real reveals, resolves source dates independently and keeps two cards on one forecast", () => {
  const cards = deck(card("a"), card("b"));
  const ref = (entryId, introducedYear) => ({ entryId, introducedYear, headline: "forged" });
  const saved = [ref("b", 2025), ref("a", 2027), ref("a", 2027), ref("missing", 2027), ref("b", 2028)];
  assert.deepEqual(restoreAuthoredConsiderations(null, saved, 2028), []);
  assert.equal(restoreAuthoredConsiderations(cards, saved, 2027).length, 1);
  const history = sanitizeStoredConsiderations(restoreAuthoredConsiderations(cards, saved, 2030));
  const active = resolveActiveConsiderations(["a", "b"], bank, 2028, considerationScenarios(history));
  assert.deepEqual(active.map(row => row.cardId), ["a", "b"]);
  assert.equal(active[0].headline, "Fares fall");
  assert.equal(active[0].hypothesis.headline, card().headline);
  assert.equal(active[0].hypothesis.notBefore, 2029);
});
