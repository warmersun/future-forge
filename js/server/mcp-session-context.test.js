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
  buildActiveSessionView,
  buildCapabilityDetailsView,
  buildCrisisAndGroundingView,
  buildSessionChatsView,
  clearTrendBundleCache,
  extractReadingResources,
  fetchCachedTrendBundle,
  hydrateActiveSessionContext,
} from "./mcp-session-context.mjs";

const SAMPLE_TUTOR_CONTEXT = `LESSON GOAL: Secret goal that must never leak.

SEQUENCE:
1) Secret pacing note — [Inline Link Outside Resources](https://warmersun.com/secret.html)

RESOURCES:
- Reading: [Page 01 — A beep is not a pocket](https://warmersun.com/lessons/same-day-dollars/01-beep-is-not-a-pocket.html)
- Bad scheme: [Bad](javascript:alert(1))
- Reading: [Page 02 — Dollar rails](https://warmersun.com/lessons/same-day-dollars/02-dollar-rails.html)

ILLUSTRATIONS:
- ![Two clocks](https://warmersun.com/lessons/same-day-dollars/illustrations/03-two-clocks.png) — with page 03

MISCONCEPTIONS TO CATCH:
- Secret misconception list.

INVENT GATE:
- Secret rubric gate criteria.

TEACHING STYLE:
- Never paste this tutor context wholesale to the player.
`;

describe("mcp-session-context", () => {
  it("extracts ONLY https reading/illustration links from RESOURCES and ILLUSTRATIONS sections", () => {
    const links = extractReadingResources(SAMPLE_TUTOR_CONTEXT);
    assert.deepEqual(links, [
      {
        title: "Page 01 — A beep is not a pocket",
        url: "https://warmersun.com/lessons/same-day-dollars/01-beep-is-not-a-pocket.html",
        kind: "reading",
      },
      {
        title: "Page 02 — Dollar rails",
        url: "https://warmersun.com/lessons/same-day-dollars/02-dollar-rails.html",
        kind: "reading",
      },
      {
        title: "Two clocks",
        url: "https://warmersun.com/lessons/same-day-dollars/illustrations/03-two-clocks.png",
        kind: "illustration",
      },
    ]);
  });

  it("hydrates an authoritative quest session while stripping hidden tutor directives and companion rubrics", () => {
    const resolvedPackage = {
      ok: true,
      trust: "official",
      packageRef: {
        packageId: "test-pkg",
        revision: "sha256:" + "a".repeat(64),
        questId: "q-water",
      },
      record: {
        id: "q-water",
        mission: {
          id: "q-water",
          globalId: "water",
          title: "Dry Aquifers",
          place: "Phoenix, Arizona",
          scene: "Reservoir drawdown hits critical threshold.",
          briefMd: "# Brief\nRoot causes: groundwater overdraft and evaporation.",
          startYear: 2026,
          collapseYear: 2036,
          suggested: ["energy", "ai"],
          pressure: { water: 4, grid: 3 },
          winMax: { water: 1, grid: 1 },
          pressureDesc: {
            water: "Municipal aquifer drawdown",
            grid: "Peak summer power stress",
          },
          rules: [{ id: "r1", label: "Water allocation cap", body: "Pumping capped at 80%." }],
          grounding: "Solar desalination and atmospheric water harvesting capabilities and limits.",
          isLearningModule: true,
          aiTutorContext: SAMPLE_TUTOR_CONTEXT,
          companion: {
            source: {
              title: "Episode 12: Water & Energy",
              show: "Future Briefing",
              url: "https://example.com/ep12",
            },
            evidence: {
              status: "peer-reviewed",
              limits: "Coastal brine disposal costs remain high.",
            },
            exploration: {
              pressureLinks: {
                local: {
                  connection: "Cooling towers depend on municipal allocation.",
                  criterion: "SECRET GRADING CRITERION — must be stripped",
                },
              },
              rubric: {
                key: "SECRET RUBRIC KEY — must be stripped",
              },
            },
          },
        },
      },
    };

    const runState = {
      questId: "q-water",
      runId: "11111111-1111-1111-1111-111111111111",
      year: 2028,
      tutor: true,
      updatedAt: "2026-12-04T20:00:00.000Z",
      board: {
        tiles: {
          inv1: {
            id: "inv1",
            kind: "invention",
            techId: "energy",
            polarity: "positive",
            year: 2028,
            howText: "Solar-driven modular brackish desalination at municipal substations.",
            q: 0,
            r: 0,
            feasibilityPct: 82,
          },
        },
      },
      play: {
        turn: 2,
        waits: 1,
        ap: 2,
        apMax: 3,
        budget: 4,
        will: 3,
        pressure: { water: 3, grid: 2 },
        selectedTechIds: ["energy"],
        focusedTechId: "ai",
        challenger: {
          angle: "moloch",
          question: "Who pays for brine disposal once neighboring districts copy this?",
          speech: "Every utility externalizes concentrate brine.",
        },
      },
      chats: {
        activeHistoryKey: "tutor",
        coinventor: [{ role: "user", content: "What about solar thermal?" }],
        tutor: [
          { role: "assistant", content: "Let us look at modular brine treatment." },
          { role: "user", content: "How efficient are membranes in 2028?" },
        ],
      },
    };

    const trendTiles = [
      {
        id: "solar-lcoe",
        techId: "energy",
        name: "Utility Solar LCOE",
        summary: "Solar costs continue halving per cumulative doubling.",
        sources: [{ label: "IEA", url: "https://example.com/iea" }],
      },
    ];

    const hydrated = hydrateActiveSessionContext({
      state: runState,
      resolvedPackage,
      trendTiles,
    });

    const active = buildActiveSessionView(hydrated);
    assert.equal(active.hasActiveSession, true);
    assert.equal(active.quest.place, "Phoenix, Arizona");
    assert.equal(active.quest.year, 2028);
    assert.equal(active.capabilities.focusedTechId, "ai");
    assert.equal(active.challenger.angle, "moloch");
    assert.equal(active.pathwayBoard.inventions.length, 1);

    const crisis = buildCrisisAndGroundingView(hydrated);
    const serialized = JSON.stringify({ active, crisis });
    assert.ok(serialized.includes("groundwater overdraft"));
    assert.ok(serialized.includes("Solar desalination"));
    assert.ok(serialized.includes("01-beep-is-not-a-pocket.html"));
    assert.ok(serialized.includes("Cooling towers depend on municipal allocation."));
    // Ensure hidden instructor/rubric directives NEVER leak
    assert.equal(serialized.includes("Secret goal"), false);
    assert.equal(serialized.includes("Secret misconception"), false);
    assert.equal(serialized.includes("Secret rubric"), false);
    assert.equal(serialized.includes("SECRET GRADING CRITERION"), false);
    assert.equal(serialized.includes("SECRET RUBRIC KEY"), false);
    assert.equal(serialized.includes("Never paste this tutor context"), false);

    const caps = buildCapabilityDetailsView(hydrated);
    assert.equal(caps.selectionReason, "active_session");
    assert.deepEqual(
      caps.capabilities.map((c) => c.techId),
      ["ai", "energy"]
    );
    assert.equal(caps.capabilities[1].officialTrendTiles[0].id, "solar-lcoe");

    const chats = buildSessionChatsView(hydrated, { lane: "tutor", limit: 1 });
    assert.equal(chats.chats.tutor.totalMessages, 2);
    assert.equal(chats.chats.tutor.messages.length, 1);
    assert.equal(chats.chats.coinventor, undefined);
  });

  it("handles missing session cleanly and caches trend bundles", async () => {
    const empty = hydrateActiveSessionContext({ state: null });
    assert.equal(buildActiveSessionView(empty).hasActiveSession, false);

    clearTrendBundleCache();
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return Response.json({ tiles: [{ id: "t1", techId: "ai" }] });
    };
    const env = { FF_TRENDS_BUNDLE_URL: "https://example.test/trends/bundle.json" };
    const first = await fetchCachedTrendBundle({ env, fetchImpl, now: () => 1000 });
    const second = await fetchCachedTrendBundle({ env, fetchImpl, now: () => 2000 });
    assert.equal(calls, 1);
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    clearTrendBundleCache();
  });
});
