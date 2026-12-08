/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  snapshotPathwayInventionsForStory,
  buildSuperheroComicStory,
  renderOutcomeComicHtml,
  isUsableComicImageUrl,
  measureWrappedLines,
  pickComicImageUrl,
} from "./superhero-comic.js";
import { TECHS } from "./data.js";

const techLookup = (id) => TECHS.find((t) => t.id === id) || null;

describe("superhero comic story curation & HTML rendering", () => {
  it("curates opening -> placed inventions -> challenger -> climax in chronological order and skips unused drafts", () => {
    const board = {
      pathways: {
        pw1: {
          id: "pw1",
          ingredients: [
            {
              id: "ing-1",
              title: "Solar Pump",
              howText: "Solar panels run clean water pumps.",
              techId: "solar",
              artUrl: "data:image/png;base64,INV1",
            },
            {
              id: "ing-2",
              title: "Well Sensors",
              howText: "Tiny sensors alert families before dirty water arrives.",
              techId: "iot",
              artUrl: "data:image/png;base64,INV2",
            },
            {
              id: "ing-3",
              title: "Microbe Filter",
              howText: "Engineered microbes neutralize runoff.",
              techId: "synbio",
              artUrl: "data:image/png;base64,INV3",
            },
          ],
        },
      },
    };
    const inventions = snapshotPathwayInventionsForStory(board, techLookup);
    assert.equal(inventions.length, 3);

    const story = buildSuperheroComicStory({
      mission: {
        id: "wells",
        title: "Clean Step Wells",
        place: "Telangana",
        job: "Keep runoff out of drinking wells.",
      },
      outcome: {
        kind: "win",
        year: 2028,
        visionUrl: "data:image/png;base64,FALLBACK_VISION",
        techs: [
          { id: "solar", name: "Solar Power" },
          { id: "iot", name: "Internet of Things" },
          { id: "synbio", name: "Synthetic Biology" },
        ],
      },
      inventions,
      storyState: {
        wish: "Warn families before bad water reaches the well",
        openingUrl: "data:image/png;base64,OPEN",
        challengerUrl: "data:image/png;base64,CHAL",
        challengerAngle: "Ethicist",
        challengerCaption: "Who maintains the sensors next year?",
        climaxUrl: "data:image/png;base64,CLIMAX",
        climaxPending: false,
      },
      techById: techLookup,
    });

    assert.equal(story.panels.length, 6);
    assert.deepEqual(
      story.panels.map((p) => p.role),
      ["opening", "invention", "invention", "invention", "challenger", "climax"]
    );
    assert.equal(story.panels[0].caption, 'Wish: "Warn families before bad water reaches the well"');
    assert.equal(story.panels[1].kicker, "ENTER POWER");
    assert.equal(story.panels[1].title, "");
    assert.equal(story.panels[1].caption, "Solar panels run clean water pumps.");
    assert.equal(story.panels[2].title, "");
    assert.equal(story.panels[2].kicker, "ENTER PORTAL");
    assert.equal(story.panels[3].kicker, "ENTER LIFEFORCE");
    assert.equal(story.panels[4].kicker, "THE CHALLENGE");
    assert.equal(story.panels[5].kicker, "THE FUTURE · QUEST HELD!");
    assert.equal(story.panels[5].imageUrl, "data:image/png;base64,CLIMAX");
    assert.deepEqual(
      story.heroes.map((h) => h.label),
      ["Power", "Portal", "LifeForce"]
    );
    // Opening (full) + 4 middle panels (2 pairs) + climax (full) = 4 rows
    assert.equal(story.rows.length, 4);
    assert.equal(story.rows[1].kind, "pair");
    assert.equal(story.rows[2].kind, "pair");
  });

  it("promotes an odd trailing middle panel to full width and shows climax pending state until climax arrives", () => {
    const story = buildSuperheroComicStory({
      mission: { title: "Grid Rescue", place: "Oaxaca", problem: "Blackouts hit clinics." },
      outcome: {
        kind: "collapse",
        year: 2034,
        visionUrl: "data:image/png;base64,LATEST",
        techs: [{ id: "battery", name: "Batteries" }],
      },
      inventions: [
        {
          id: "ing-1",
          title: "Clinic Battery",
          howText: "Store solar power overnight.",
          techId: "battery",
          artUrl: "data:image/png;base64,INV1",
        },
      ],
      storyState: {
        openingUrl: "data:image/png;base64,OPEN",
        climaxUrl: "",
        climaxPending: true,
      },
      techById: techLookup,
    });

    assert.equal(story.rows.length, 3);
    assert.equal(story.rows[1].kind, "full");
    assert.equal(story.rows[1].panels[0].span, "full");
    assert.equal(story.climaxPending, true);
    assert.equal(story.panels.at(-1).imageUrl, "data:image/png;base64,LATEST");
    assert.equal(story.panels.at(-1).kicker, "THE FUTURE · TOO LATE");

    const html = renderOutcomeComicHtml(story, { canNativeShare: true });
    assert.match(html, /Painting final climax/);
    assert.match(html, /data-comic-action="download"/);
    assert.match(html, /data-comic-action="copy"/);
    assert.match(html, /data-comic-action="share"/);
    assert.match(html, /TOO LATE/);
  });

  it("escapes untrusted text in rendered HTML and validates image URLs", () => {
    const story = buildSuperheroComicStory({
      mission: { title: '<script>alert(1)</script>', place: "Town" },
      outcome: { kind: "partial", year: 2029, techs: [] },
      inventions: [],
      storyState: { wish: '<img src=x onerror=alert(1)>' },
    });
    const html = renderOutcomeComicHtml(story, { canNativeShare: false });
    assert.ok(!/<script>/i.test(html));
    assert.ok(!/<img src=x/i.test(html));
    assert.ok(!/data-comic-action="share"/.test(html));

    assert.equal(isUsableComicImageUrl("assets/superheroes/power.png"), true);
    assert.equal(isUsableComicImageUrl("data:image/png;base64,abc"), true);
    assert.equal(isUsableComicImageUrl(""), false);
    assert.equal(isUsableComicImageUrl("javascript:alert(1)"), false);
  });

  it("uses the quest problem still when the opening frame is not a durable image", () => {
    const story = buildSuperheroComicStory({
      mission: {
        title: "Duplicate aid shipments clogging hurricane relief ports",
        place: "Caribbean Regional Relief Coordination Center, Bridgetown",
        globalId: "coord",
      },
      outcome: { kind: "win", year: 2027, techs: [] },
      inventions: [],
      storyState: {
        openingUrl: "blob:http://localhost/quest-brief",
        wish: "Docks clear enough for medicine to land before extra boxes",
      },
    });
    assert.equal(story.panels[0].role, "opening");
    assert.equal(story.panels[0].imageUrl, "assets/problems/coord.jpg");
    assert.ok(
      story.panels[0].imageFallbacks.includes("assets/superheroes/atoms-and-bits-alliance.png")
    );
  });

  it("does not let a blob vision url blank the final frame", () => {
    const story = buildSuperheroComicStory({
      mission: { title: "Grid Rescue", place: "Oaxaca" },
      outcome: {
        kind: "collapse",
        year: 2034,
        visionUrl: "blob:http://localhost/revoked-vision",
        techs: [],
      },
      inventions: [],
      storyState: {
        openingUrl: "data:image/png;base64,OPEN",
        climaxUrl: "",
        climaxPending: false,
      },
    });
    assert.equal(story.panels.at(-1).imageUrl, "data:image/png;base64,OPEN");
    assert.equal(
      pickComicImageUrl("blob:http://localhost/x", "data:image/png;base64,CLIMAX"),
      "data:image/png;base64,CLIMAX"
    );
    assert.equal(
      pickComicImageUrl(
        "blob:http://localhost/x",
        "assets/superheroes/atoms-and-bits-alliance.png"
      ),
      "assets/superheroes/atoms-and-bits-alliance.png"
    );
  });

  it("wraps a repeated word from the copy that overflowed, keeping the ending", () => {
    const ctx = {
      measureText(value) {
        return { width: String(value).length * 10 };
      },
    };
    const lines = measureWrappedLines(
      ctx,
      "the crew moves the gear home",
      140,
      2
    );
    assert.deepEqual(lines, ["the crew moves", "the gear home"]);
  });
});
