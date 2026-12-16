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
import { CRISIS_REASON_MAX, clipCrisisReason, crisisRoleKeys, scopeCrisisScore } from "./crisis-delta.js";
import { normalizePathwayScore, blendPathwayScore, heuristicPathwayScore } from "./evaluate.js";
import { clampPathwayScore } from "../sim/policy-honesty.js";
import { formatPathwayScoreLog } from "../captain-log.js?v=crisis-role-3";
import { sanitizeFast } from "../server/fast-eval.mjs";

describe("crisis reason length", () => {
  it("keeps a complete reason through the 280-character limit", () => {
    const reason = `${"A tested comparison identifies the useful experiments. ".repeat(5)}`.trim();
    assert.ok(reason.length > 200 && reason.length <= CRISIS_REASON_MAX);
    assert.equal(clipCrisisReason(reason), reason);
  });

  it("keeps the last complete sentence when an overlong response contains one", () => {
    const first = "Testing the model against baselines shows which experiments teach the lab most.";
    assert.equal(clipCrisisReason(`${first} ${"More detail ".repeat(40)}`), first);
  });

  it("marks a word-boundary cut when the first sentence itself is overlong", () => {
    const reason = `${"A model comparison tests the ranked experiments ".repeat(12)}and finishes.`;
    const clipped = clipCrisisReason(reason);
    assert.ok(clipped.length <= CRISIS_REASON_MAX);
    assert.match(clipped, /\b(ranked|experiments)…$/);
    assert.equal(clipCrisisReason(clipped), clipped);
  });
  it("does not mistake Dr. for a complete rationale through the sanitizer and log", () => {
    const text = `The comparison uses Dr. Mira's shortlist alongside baselines, ${"then tests the ranked experiments with independent controls ".repeat(8)}`;
    const score = sanitizeFast("score-pathway", {
      crisisDelta: { local: { delta: -1, reason: text } },
    }, "ai", { crisisRoles: [{ role: "local" }] });
    assert.ok(score.crisisReasons.local.length > 100);
    assert.notEqual(score.crisisReasons.local, "The comparison uses Dr.");
    assert.equal(formatPathwayScoreLog(score).detail, `Local -1 — ${score.crisisReasons.local}`);
  });

  it("does not split an emoji when an unspaced rationale overruns", () => {
    const clipped = clipCrisisReason(`${"x".repeat(278)}😀more words that overrun the cap`);
    assert.ok(clipped.length <= CRISIS_REASON_MAX);
    assert.doesNotMatch(clipped, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    assert.ok(clipped.endsWith("…"));
  });
});

const allRoles = ["local", "global", "support"];
const raw = {
  crisisDelta: {
    local: { delta: -1, reason: "Ranking disagreements focuses scarce lab slots on informative T-cell trials." },
    global: { delta: -2, reason: "Unsolicited root-cause assessment." },
    support: { delta: 0, reason: "Unsolicited public-support assessment." },
  },
  concerns: { ethicist: { level: "yellow", reason: "A separate concern remains." } },
};
const inventions = [{ kind: "invention", id: "a", techId: "ai", year: 2026,
  timingLevel: "green", feasibilityPct: 85,
  howText: "Rank frozen-model disagreements against no-change and average-response baselines." }];

function assertRoles(score, roles) {
  assert.deepEqual(Object.keys(score.crisisDelta), roles);
  assert.deepEqual(Object.keys(score.crisisReasons), roles);
}

const subsets = [[], ["local"], ["global"], ["support"], ["local", "global"], ["local", "support"], ["global", "support"], allRoles];
describe("only authored crisis meters are assessed", () => {
  it("rejects unknown roles and deduplicates context rows", () => {
    assert.deepEqual(crisisRoleKeys([{ role: "local" }, "local", null, "imaginary", { role: "support" }]), ["local", "support"]);
    assert.deepEqual(crisisRoleKeys(undefined), []);
    assert.deepEqual(scopeCrisisScore(raw, undefined).crisisDelta, {});
  });

  it("reads a role list and keeps the model sentence", () => {
    const captured = {
      crisisDelta: [{
        role: "fulfillment",
        delta: 0,
        reason: "Fulfillment stays at 0 because the unique clothes still use her eye.",
      }],
      stance: "independent",
    };
    const roles = ["livelihood", "fulfillment"];
    const normalized = normalizePathwayScore(captured, roles);
    assert.equal(normalized.crisisDelta.fulfillment, 0);
    assert.match(normalized.crisisReasons.fulfillment, /unique clothes/);
    const heur = heuristicPathwayScore(
      [{ howText: "Sell VR copies of the same clothes to people who already want them.", techId: "ai", year: 2026, timingLevel: "green", feasibilityPct: 85 }],
      2026,
      { crisisRoles: roles }
    );
    const blended = blendPathwayScore(normalized, heur, roles);
    assert.match(blended.crisisReasons.fulfillment, /unique clothes/);
    assert.equal(blended.crisisReasons.fulfillment.includes("not checked offline"), false);
  });

  it("keeps personal meters and still drops an unknown role", () => {
    const personal = ["livelihood", "fulfillment", "buyIn"];
    assert.deepEqual(
      crisisRoleKeys([...personal, "imaginary", { role: "livelihood" }]),
      personal
    );
    const scored = scopeCrisisScore({
      crisisDelta: {
        livelihood: { delta: -1, reason: "The night shift still pays the rent." },
        fulfillment: { delta: 0, reason: "The move does not use what they already know." },
        buyIn: { delta: 1, reason: "A company-wide program needs a yes they cannot get." },
        local: { delta: -2, reason: "World relief does not belong on this quest." },
      },
    }, personal.map((role) => ({ role })));
    assert.deepEqual(Object.keys(scored.crisisDelta), personal);
    assert.equal(scored.crisisDelta.livelihood, -1);
    assert.equal(scored.crisisDelta.local, undefined);
  });

  for (const roles of subsets) {
    it(`scopes normalization, fallback, blending, policy and logs to ${roles.join("/") || "no meters"}`, () => {
      const contextRows = roles.map((role) => ({ role }));
      const scoped = scopeCrisisScore(raw, contextRows);
      const normalized = normalizePathwayScore(raw, contextRows);
      const fallback = heuristicPathwayScore(inventions, 2026, { crisisRoles: contextRows });
      const blended = blendPathwayScore(normalized, fallback, contextRows);
      const emptyResponseFallback = blendPathwayScore({}, fallback, contextRows);
      const policy = clampPathwayScore(blended, inventions, { globalId: "automation", crisisRoles: roles });
      const statute = clampPathwayScore(blended, [{ techId: "ai", howText: "The council passes a law to ban AI." }], { crisisRoles: roles });
      for (const score of [scoped, normalized, fallback, blended, emptyResponseFallback, policy, statute]) {
        assertRoles(score, roles);
      }
      assert.deepEqual(normalized.concerns, raw.concerns);
      assert.deepEqual(policy.concerns, raw.concerns);
      const log = formatPathwayScoreLog(raw, { crisisRoles: contextRows }).detail;
      const labels = { local: "Local", global: "Global", support: "Support" };
      for (const role of allRoles) assert.equal(log.includes(labels[role] + " "), roles.includes(role));
      assert.match(log, /Ethicist yellow/);
      if (roles.includes("support")) assert.match(log, /Support 0 — Unsolicited public-support assessment/);
    });
  }

  it("preserves a sparse score without filling absent roles", () => {
    const score = normalizePathwayScore({ crisisDelta: { local: raw.crisisDelta.local } });
    assertRoles(score, ["local"]);
    assert.doesNotMatch(formatPathwayScoreLog(score).detail, /Global|Support/);
    assertRoles(heuristicPathwayScore(inventions, 2026), []);
  });
});
