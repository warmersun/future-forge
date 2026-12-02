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
import {
  resolveTechTrack,
  isForecastEarly,
  milestonePlayable,
  buildBackcastCandidates,
  matchIdeaToOntology,
  EMTECH_FAMILIES,
  familyForTechId,
  buildFamilyCatalog,
  milestoneSeriesKey,
  cumulativeMilestonesFor,
  cumulativeUseCasesFor,
  classifyMilestonesForModal,
} from "./index.js";
import { TECHS } from "../data.js";

describe("resolveTechTrack", () => {
  it("gives bank capability milestones to backcast and ignores societal forecast rows", () => {
    const opts = {
      techId: "ai", title: "Public form drafting",
      predictions: [{ id: "hiring", year: 2030, techIds: ["ai"], headline: "Clerical hiring falls" }],
      trends: [{ id: "forms", techId: "ai", source: "bank", name: "Form drafting",
        milestones: [{ id: "bulk", year: 2030, label: "Bulk form drafting", status: "predicted",
          useCases: [{ title: "Routine public form drafts", blurb: "Prepare drafts for human review." }] }] }],
    };
    const track = resolveTechTrack("ai", opts);
    assert.ok(track.milestones.some((row) => row.authoredId === "bulk"));
    assert.equal(track.milestones.some((row) => row.label === "Clerical hiring falls"), false);
    const [candidates] = buildBackcastCandidates(opts).tracks;
    assert.ok(candidates.milestones.some((row) => row.id === "ms-ai-trend-forms-bulk"));
  });

  it("prefers structured quest ontology over the catalog label", () => {
    const track = resolveTechTrack("ai", {
      quest: {
        ontology: [
          {
            techId: "ai",
            capability: "Room-owned exam tutor",
            trendSummary: "Fits on a secondhand laptop.",
            milestones: [
              {
                year: 2026,
                label: "Offline exam help is real",
                status: "reached",
                useCases: [
                  { title: "Stairwell tutor", blurb: "Night school, no cloud." },
                  { title: "Form check", blurb: "Custody of the learner's words." },
                ],
              },
            ],
          },
        ],
      },
    });
    const questRow = track.milestones.find((m) => m.label === "Offline exam help is real");
    assert.ok(questRow);
    assert.equal(questRow.origin, "quest");
    assert.equal(questRow.status, "reached");
    assert.equal(track.capability, "Room-owned exam tutor");
    assert.equal(isForecastEarly(questRow, 2026), false);
    assert.equal(milestonePlayable(questRow, 2026), true);
  });

  it("parses spotlight grounding when no ontology block is present", () => {
    const track = resolveTechTrack("ai", {
      quest: {
        spotlight: { techId: "ai" },
        startYear: 2026,
        grounding: `## Technology
- **emTech:** ai
- **Product category:** Edge tutors

## Capabilities
On-device exam help.

## Trends & predictions
Forecast, not a lock.

## Milestone
Around 2026 private tutoring fits a laptop.

## Unlocks Use Case(s)
Room-only tutoring that stays in the stairwell.

## Applications
A device cart with a volunteer runbook.
`,
      },
    });
    assert.ok(track.milestones.some((m) => m.origin === "quest" && m.status === "reached"));
    const forecast = track.milestones.find((m) => m.status === "predicted");
    assert.equal(isForecastEarly(forecast, 2026), true);
    assert.equal(milestonePlayable(forecast, forecast.year), true);
    assert.equal(forecast.status, "predicted");
  });

  it("matches a tech-free idea to a grounded emTech, milestone, and use case, or flags beyondForecasts", () => {
    const candidates = buildBackcastCandidates({
      howText: "Portable field pathogen sequencer gives same-shift reads at border clinics.",
      title: "Clinic Swab Sequencer",
      year: 2026,
    });
    assert.ok(candidates.catalogTechIds.length >= 25);
    assert.ok(candidates.tracks.some((t) => t.techId === "gene-sequencing"));

    const reachedMatch = matchIdeaToOntology({
      howText: "Portable clinic pathogen sequencer reads swabs on site within one shift.",
      title: "Clinic Swab Sequencer",
      techId: null,
      year: 2026,
      timingLevel: "green",
      timingReason: "Portable field sequencers exist in 2026.",
    });
    assert.equal(reachedMatch.techId, "gene-sequencing");
    assert.equal(reachedMatch.beyondForecasts, false);
    assert.ok(reachedMatch.milestone);
    assert.ok(reachedMatch.milestone.year <= 2026);
    assert.ok(reachedMatch.useCase?.title);

    const sciFiGap = matchIdeaToOntology({
      howText: "Instant mind upload chip transfers every teacher's memory in 2 seconds.",
      title: "Mind Upload Chip",
      techId: "bci",
      year: 2026,
      timingLevel: "red",
      timingReason: "Mind upload is sci-fi and beyond known forecasts.",
    });
    assert.equal(sciFiGap.beyondForecasts, true);
    assert.equal(sciFiGap.milestone, null);
    assert.match(sciFiGap.gapReason, /sci-fi|beyond/i);
  });

  it("leaves ideas without a supported catalog match unresolved", () => {
    const opts = {
      howText: "Qzxy qwzx jxzz.",
      world: "atoms",
      quest: { spotlight: { techId: "battery" } },
      aiBackcast: { techId: "not-in-catalog" },
      timingLevel: "red",
    };
    assert.deepEqual(buildBackcastCandidates(opts).tracks, []);
    const match = matchIdeaToOntology(opts);
    assert.equal(match.techId, null);
    assert.equal(match.milestone, null);
    assert.equal(match.useCase, null);
  });

  it("maps all 29 catalog TECHS cleanly into 11 EMTECH_FAMILIES without duplicates or omissions", () => {
    assert.equal(EMTECH_FAMILIES.length, 11);
    const mappedIds = EMTECH_FAMILIES.flatMap((f) => f.techIds);
    const uniqueMapped = new Set(mappedIds);
    assert.equal(uniqueMapped.size, mappedIds.length, "no duplicate techIds across families");
    assert.equal(uniqueMapped.size, TECHS.length, "covers every TECHS entry");
    for (const t of TECHS) {
      assert.ok(uniqueMapped.has(t.id), `TECHS entry ${t.id} must be in EMTECH_FAMILIES`);
      assert.ok(familyForTechId(t.id), `familyForTechId(${t.id}) returns a family`);
    }

    const catalog = TECHS.map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      world: t.polarity,
      onBoard: t.id === "solar",
      recommended: t.id === "battery",
      why: t.summary,
      costLabel: "",
    }));
    const grouped = buildFamilyCatalog(catalog);
    assert.equal(grouped.length, 11);
    const energyFam = grouped.find((f) => f.id === "energy");
    assert.equal(energyFam.isMulti, true);
    assert.equal(energyFam.onBoard, true);
    assert.equal(energyFam.recommended, true);
    assert.equal(energyFam.members.length, 8);
  });

  it("resolves cumulative milestones and modal frontier classification per unified capability timeline", () => {
    const milestones = [
      { id: "hist-2015", year: 2015, label: "Old baseline", status: "reached", origin: "catalog", isHistoryAnchor: true, useCases: [{ id: "uc-h", title: "Dup" }] },
      { id: "cat-2026", year: 2026, label: "Catalog now", status: "reached", origin: "catalog", useCases: [{ id: "uc-cat-1", title: "Catalog current" }] },
      { id: "quest-2026", year: 2026, label: "Quest pilot", status: "reached", origin: "quest", useCases: [{ id: "uc-q-1", title: "Quest current" }] },
      { id: "cat-2029", year: 2029, label: "Catalog next", status: "predicted", origin: "catalog", useCases: [{ id: "uc-cat-2", title: "Catalog future" }] },
      { id: "t-2018", year: 2018, label: "Empty survey dot", status: "reached", origin: "trend", capabilityId: "flops", useCases: [] },
      { id: "t-2020", year: 2020, label: "Earlier trend", status: "reached", origin: "trend", capabilityId: "flops", useCases: [{ id: "uc-t1", title: "Text drafting" }] },
      { id: "t-2026", year: 2026, label: "Trend 2026", status: "reached", origin: "trend", capabilityId: "flops", useCases: [{ id: "uc-t2", title: "Copilots" }] },
      { id: "t-2029", year: 2029, label: "Future trend", status: "predicted", origin: "trend", capabilityId: "flops", useCases: [{ id: "uc-t3", title: "Agents" }] },
      { id: "other-2025", year: 2025, label: "Other trend", status: "reached", origin: "trend", capabilityId: "other", useCases: [{ id: "uc-o1", title: "Other" }] },
      { id: "col-2026", year: 2026, label: "Collected card", status: "reached", origin: "collector", useCases: [{ id: "uc-col", title: "Collected" }] },
    ];

    assert.equal(milestoneSeriesKey(milestones[1]), "baseline");
    assert.equal(milestoneSeriesKey(milestones[1], "flops"), "trend:flops");
    assert.equal(milestoneSeriesKey(milestones[2], "flops"), "trend:flops");
    assert.equal(milestoneSeriesKey(milestones[5]), "trend:flops");
    assert.equal(milestoneSeriesKey(milestones[9], "flops"), null);

    // Clicking ANY of the three 2026 milestones (quest, catalog, or trend) in flops view produces the exact same batch
    const expected2026 = ["t-2020", "cat-2026", "quest-2026", "t-2026"];
    assert.deepEqual(
      cumulativeMilestonesFor(milestones, milestones[1], { activeCapabilityId: "flops" }).map((m) => m.id),
      expected2026
    );
    assert.deepEqual(
      cumulativeMilestonesFor(milestones, milestones[2], { activeCapabilityId: "flops" }).map((m) => m.id),
      expected2026
    );
    assert.deepEqual(
      cumulativeMilestonesFor(milestones, milestones[6], { activeCapabilityId: "flops" }).map((m) => m.id),
      expected2026
    );

    // Future 2029 unifies both catalog 2029 and trend 2029 + all earlier non-history milestones, isolating other trend & collector
    const cumFuture = cumulativeMilestonesFor(milestones, milestones[7], { activeCapabilityId: "flops" });
    assert.deepEqual(cumFuture.map((m) => m.id), ["t-2020", "cat-2026", "quest-2026", "t-2026", "cat-2029", "t-2029"]);
    const cumUcs = cumulativeUseCasesFor(milestones, milestones[7], { activeCapabilityId: "flops" });
    assert.deepEqual(cumUcs.own.map((u) => u.id), ["uc-t3"]);
    assert.deepEqual(cumUcs.inherited.map((u) => u.id), ["uc-t1", "uc-cat-1", "uc-q-1", "uc-t2", "uc-cat-2"]);

    // Standalone collector stays alone
    assert.deepEqual(cumulativeMilestonesFor(milestones, milestones[9], { activeCapabilityId: "flops" }).map((m) => m.id), ["col-2026"]);

    // Classification at Quest Year 2026 before picking: ALL THREE 2026 milestones are selectable!
    const before = new Map(
      classifyMilestonesForModal(milestones, 2026, [], { activeCapabilityId: "flops" }).map((m) => [m.id, m])
    );
    assert.equal(before.get("hist-2015").informative, true);
    assert.equal(before.get("t-2018").informative, true);
    assert.equal(before.get("t-2020").informative, true);
    assert.equal(before.get("t-2020").includedAtYear, 2026);
    for (const id of ["cat-2026", "quest-2026", "t-2026"]) {
      assert.equal(before.get(id).selectable, true, `${id} should be selectable`);
      assert.equal(before.get(id).isLatestInPlay, true, `${id} should be latest in-play`);
      assert.equal(before.get(id).cumulativeUseCount, 4);
    }
    assert.equal(before.get("cat-2029").selectable, true);
    assert.equal(before.get("t-2029").selectable, true);
    assert.equal(before.get("col-2026").selectable, true);

    // After picking 2026: all three 2026 rows are frontier; switching to unpicked "other" trend keeps frontierYear null
    const afterFlops2026 = new Map(
      classifyMilestonesForModal(milestones, 2026, expected2026, { activeCapabilityId: "flops" }).map((m) => [m.id, m])
    );
    for (const id of ["cat-2026", "quest-2026", "t-2026"]) {
      assert.equal(afterFlops2026.get(id).isFrontier, true);
    }
    assert.equal(afterFlops2026.get("t-2020").isCoveredByLater, true);

    const otherView = new Map(
      classifyMilestonesForModal(milestones, 2026, expected2026, { activeCapabilityId: "other" }).map((m) => [m.id, m])
    );
    assert.equal(otherView.get("cat-2026").isFrontier, false);
    assert.equal(otherView.get("other-2025").isCoveredByLater, false);

    // Advancing questYear to 2029 when 2026 was picked keeps all 2026 rows removable and makes both 2029 rows latest in-play
    const advanced = new Map(
      classifyMilestonesForModal(milestones, 2029, expected2026, { activeCapabilityId: "flops" }).map((m) => [m.id, m])
    );
    assert.equal(advanced.get("t-2026").selectable, true);
    assert.equal(advanced.get("t-2026").isFrontier, true);
    assert.equal(advanced.get("cat-2029").selectable, true);
    assert.equal(advanced.get("cat-2029").isLatestInPlay, true);
    assert.equal(advanced.get("t-2029").selectable, true);
    assert.equal(advanced.get("t-2029").isLatestInPlay, true);
  });
});
