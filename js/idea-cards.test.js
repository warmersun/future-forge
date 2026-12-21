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
  HOW_APPEND_MAX,
  IdeaDeck,
  sharedIdeaCards,
  ideaCacheKey,
  ideaImageId,
  appendHowText,
  normalizeIdeas,
  ideasOrFallback,
  localIdeaSparks,
  rotateLocalIdeaSparks,
} from "./idea-cards.js";

describe("shared suggestion receipts", () => {
  it("requires a complete ordered delivery, never a self-attested private row", () => {
    const setRef = "session-suggestions";
    const ideas = [0, 1, 2].map(index => ({ id: `idea-${index}`, title: `Card ${index}`,
      insertText: `Place the marker on gate ${index}`, itemRef: { setRef: "forged", index } }));
    const items = ideas.map((_, index) => ({ slot: index, itemRef: { setRef, index } }));
    const content = { v: 1, family: "test", page: 1, setRef, items };
    assert.deepEqual(sharedIdeaCards({ ideas, content }).map(card => card.itemRef), items.map(i => i.itemRef));
    assert.ok(normalizeIdeas(ideas).every(card => !card.itemRef));
    assert.throws(() => sharedIdeaCards({ ideas, content, source: "local" }));
    assert.throws(() => sharedIdeaCards({ ideas, content: { ...content, items: [...items].reverse() } }));
    assert.throws(() => sharedIdeaCards({ ideas: [{}, ...ideas.slice(1)], content }));
    assert.throws(() => sharedIdeaCards({ ideas, content: { ...content, setRef: "other" } }));
  });

  it("partitions deck entries by owner and purchase, including reused display IDs", () => {
    const base = { missionId: "water", techId: "drones", scope: "run1", family: "drone", page: 1, setRef: "first" };
    for (const delta of [{ scope: "run2" }, { family: "battery" }, { page: 2 }, { setRef: "next" }]) {
      assert.notEqual(ideaCacheKey(base), ideaCacheKey({ ...base, ...delta }));
    }
  });
});

describe("IdeaDeck refresh", () => {
  it("keeps the old cards on a pending or rejected refresh without re-requesting their art", async () => {
    const host = { addEventListener() {}, setAttribute() {}, removeAttribute() {}, querySelector() { return null; } };
    const cards = [0, 1, 2].map(index => ({ id: `${index}`, title: `Card ${index}`, itemRef: { setRef: "a", index } }));
    const art = [];
    let reject;
    const deck = new IdeaDeck(host, {
      fetchSparks: async () => cards,
      fetchImage: async idea => { art.push(idea.itemRef); },
      onRefresh: () => new Promise((_, fail) => { reject = fail; }),
    });
    await deck.open({ id: "drones" });
    const before = host.innerHTML;
    const pending = deck.refresh();
    assert.equal(host.innerHTML, before);
    reject(new Error("not available"));
    await pending;
    assert.equal(host.innerHTML, before);
    assert.deepEqual(art, cards.map(i => i.itemRef));
  });
});

describe("ideaCacheKey / ideaImageId", () => {
  it("is stable for the same mission + tech + year + place", () => {
    const a = ideaCacheKey({
      missionId: "q1",
      techId: "drones",
      year: 2026,
      place: "Portside",
    });
    const b = ideaCacheKey({
      missionId: "q1",
      techId: "drones",
      year: 2026,
      place: "Portside",
    });
    assert.equal(a, b);
    assert.match(a, /q1\|drones\|2026\|Portside/);
  });

  it("changes when place or year changes", () => {
    const base = { missionId: "q1", techId: "ai", year: 2026, place: "A" };
    assert.notEqual(ideaCacheKey(base), ideaCacheKey({ ...base, place: "B" }));
    assert.notEqual(ideaCacheKey(base), ideaCacheKey({ ...base, year: 2028 }));
  });

  it("image id is a short idea- prefix and stable", () => {
    const id = ideaImageId({
      techId: "drones",
      ideaId: "last-mile",
      place: "Crossing Clinic 7",
      year: 2026,
    });
    assert.match(id, /^idea-[a-z0-9]+$/);
    assert.equal(
      id,
      ideaImageId({
        techId: "drones",
        ideaId: "last-mile",
        place: "Crossing Clinic 7",
        year: 2026,
      })
    );
    assert.notEqual(
      id,
      ideaImageId({
        techId: "drones",
        ideaId: "other",
        place: "Crossing Clinic 7",
        year: 2026,
      })
    );
  });
});

describe("appendHowText", () => {
  it("uses the spark when how is empty", () => {
    assert.equal(appendHowText("", "A starter."), "A starter.");
    assert.equal(appendHowText("   ", "A starter."), "A starter.");
  });

  it("appends with a blank line and never replaces", () => {
    assert.equal(
      appendHowText("Existing draft.", "A new spark."),
      "Existing draft.\n\nA new spark."
    );
  });

  it("ignores empty insert", () => {
    assert.equal(appendHowText("Keep me", "  "), "Keep me");
  });

  it("caps near 2400 so we stay under the how limit", () => {
    const existing = "x".repeat(2300);
    const next = appendHowText(existing, "y".repeat(400));
    assert.ok(next.length <= HOW_APPEND_MAX);
    assert.ok(next.startsWith(existing));
    assert.ok(next.includes("\n\n"));
  });

  it("leaves existing text alone when there is no room", () => {
    const existing = "x".repeat(HOW_APPEND_MAX);
    assert.equal(appendHowText(existing, "more"), existing);
  });
});

describe("normalizeIdeas", () => {
  it("clamps to 3 and slices field lengths", () => {
    const raw = [1, 2, 3, 4].map((n) => ({
      id: `idea-${n}`,
      title: "T".repeat(80),
      blurb: "B".repeat(200),
      insertText: "I".repeat(400),
      imagePrompt: "P".repeat(500),
    }));
    const ideas = normalizeIdeas(raw);
    assert.equal(ideas.length, 3);
    assert.equal(ideas[0].title.length, 60);
    assert.equal(ideas[0].blurb.length, 140);
    assert.equal(ideas[0].insertText.length, 280);
    assert.equal(ideas[0].imagePrompt.length, 400);
  });

  it("drops items without title or insert text", () => {
    assert.deepEqual(
      normalizeIdeas([{ title: "", insertText: "x" }, { title: "Ok", insertText: "" }]),
      []
    );
  });

  it("does not copy inventionHow-style proposals", () => {
    const ideas = normalizeIdeas([
      {
        title: "Clinic read",
        insertText: "In this clinic…",
        inventionHow: "A finished invention you should not apply.",
      },
    ]);
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].insertText, "In this clinic…");
    assert.equal(ideas[0].inventionHow, undefined);
  });
});

describe("localIdeaSparks", () => {
  const tech = {
    id: "drones",
    name: "Drones",
    useCasesNow: [
      "Last-mile medical logistics",
      "Infrastructure inspection",
      "Disaster search",
    ],
    inventionHint: "Small craft that deliver or watch.",
  };

  it("returns exactly 3 ideas with empty proposals-ready fields", () => {
    const ideas = localIdeaSparks(tech, { place: "Crossing Clinic 7", year: 2026 });
    assert.equal(ideas.length, 3);
    for (const idea of ideas) {
      assert.ok(idea.id);
      assert.ok(idea.title);
      assert.ok(idea.insertText.includes("Crossing Clinic 7"));
      assert.ok(idea.insertText.includes("Drones"));
      assert.ok(idea.imagePrompt);
      assert.equal(idea.inventionHow, undefined);
    }
  });

  it("pads when the catalog has fewer than 3 use cases", () => {
    const ideas = localIdeaSparks(
      { id: "ai", name: "Super Intelligence", useCasesNow: ["Triage support"] },
      { place: "North Stack", year: 2026 }
    );
    assert.equal(ideas.length, 3);
  });

  it("returns [] without a tech", () => {
    assert.deepEqual(localIdeaSparks(null, {}), []);
  });
});

describe("rotateLocalIdeaSparks", () => {
  const tech = {
    id: "drones",
    name: "Drones",
    useCasesNow: [
      "Last-mile medical logistics",
      "Infrastructure inspection",
      "Disaster search",
      "Harbor mapping",
    ],
  };

  it("returns 3 ideas with different ids than the first set", () => {
    const first = localIdeaSparks(tech, { place: "Here", year: 2026 });
    const next = rotateLocalIdeaSparks(
      tech,
      { place: "Here", year: 2026 },
      first.map((i) => i.title)
    );
    assert.equal(next.length, 3);
    const firstIds = new Set(first.map((i) => i.id));
    assert.ok(next.every((i) => !firstIds.has(i.id)));
  });

  it("prefers unused seeds when avoid titles match the first trio", () => {
    const first = localIdeaSparks(tech, { place: "Here", year: 2026 });
    const next = rotateLocalIdeaSparks(
      tech,
      { place: "Here", year: 2026 },
      first.map((i) => i.title)
    );
    assert.ok(next.some((i) => /harbor mapping/i.test(i.title)));
  });
});

describe("ideasOrFallback", () => {
  const tech = {
    id: "ai",
    name: "Super Intelligence",
    useCasesNow: ["Triage support", "Tutoring aids", "Early-warning scoring"],
  };

  it("keeps three good model ideas", () => {
    const raw = [1, 2, 3].map((n) => ({
      id: `m-${n}`,
      title: `Model ${n}`,
      insertText: `Spark ${n}`,
    }));
    const ideas = ideasOrFallback(raw, tech, { place: "Here", year: 2026 });
    assert.equal(ideas.length, 3);
    assert.equal(ideas[0].title, "Model 1");
  });

  it("pads with local sparks when the model returns none", () => {
    const ideas = ideasOrFallback([], tech, { place: "Here", year: 2026 });
    assert.equal(ideas.length, 3);
    assert.ok(ideas[0].insertText.includes("Here"));
  });
});

import {
  easesLabel as easesLabelFn,
  ideasOrFallback as ideasOrFallbackFn,
  localIdeaSparks as localIdeaSparksFn,
  localPlainTiming,
} from "./idea-cards.js";

describe("eases — which crisis meter a spark aims at", () => {
  const context = {
    place: "Corridor",
    year: 2026,
    crisisMeters: [
      { label: "AsthmaDays", level: 3, goal: 1 },
      { label: "ParentTrust", level: 2, goal: 1 },
    ],
  };
  it("keeps a model label that names a known meter (case-insensitive)", () => {
    assert.equal(easesLabelFn("asthmadays", context), "AsthmaDays");
  });
  it("falls back to the hottest meter for unknown or missing labels", () => {
    assert.equal(easesLabelFn("Nope", context), "AsthmaDays");
    assert.equal(easesLabelFn(null, context), "AsthmaDays");
  });
  it("returns empty with no meters and no label", () => {
    assert.equal(easesLabelFn(null, {}), "");
  });
  it("ideasOrFallback stamps eases on model ideas; local sparks get the hottest meter", () => {
    const tech = { id: "iot", name: "IoT", useCasesNow: ["Air sensors", "Water meters", "Cold-chain logs"] };
    const raw = [
      { id: "a", title: "Lamp-post sensors", insertText: "Sensors on lamp posts log the haze hour by hour.", eases: "ParentTrust" },
      { id: "b", title: "Bus stop alerts", insertText: "A screen at the stop shows today's air.", eases: "made-up" },
    ];
    const out = ideasOrFallbackFn(raw, tech, context);
    assert.equal(out.length, 3);
    assert.equal(out[0].eases, "ParentTrust");
    assert.equal(out[1].eases, "AsthmaDays");
    assert.equal(out[2].eases, "AsthmaDays");
    for (const i of localIdeaSparksFn(tech, context)) assert.equal(i.eases, "AsthmaDays");
  });
});

describe("localPlainTiming", () => {
  it("greens a coherent ordinary action", () => {
    assert.equal(localPlainTiming("Build a farm").level, "green");
    assert.equal(
      localPlainTiming("Neighbors plant and share a food garden this season.").level,
      "green"
    );
  });

  it("yellows a one-word or too-short how", () => {
    assert.equal(localPlainTiming("Farm").level, "yellow");
    assert.equal(localPlainTiming("fix it").level, "yellow");
  });

  it("reds nonsense and leaves an ordinary wish phrasing alone", () => {
    assert.equal(localPlainTiming("Teleport the harvest").level, "red");
    assert.equal(localPlainTiming("Wish the drought away").level, "red");
    assert.equal(
      localPlainTiming("We wish to build a farm on the school lot this season.").level,
      "green"
    );
  });
});
