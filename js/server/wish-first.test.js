/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TECHS } from "../data.js";
import {
  WISH_FIRST_MODES,
  isWishFirstMode,
  buildWishSparksPrompt,
  buildWishMatchPrompt,
  sanitizeWishSparks,
  sanitizeWishMatch,
  superheroAssetPath,
  padHeroPngTo16x9,
  composeHeroPngsTo16x9,
  buildSuperpowerHeroImagePrompt,
  buildSuperheroInventionPrompt,
  buildComicScenePrompt,
  buildSuperheroVisionPrompt,
} from "./wish-first.mjs";
import { assertCleanImagePrompt } from "../vision-prompt.mjs";
import { reasoningEffortForCoInvent } from "./fast-eval.mjs";
import { authoritativeQuestContext } from "./quest-world-context.mjs";

it("uses the resolved job, stakeholder, theme and actual crisis IDs; an empty board stays empty", () => {
  const mission = { id: "dock", startYear: 2026, collapseYear: 2030, globalId: "automation", place: "Dock",
    stakeholder: "Night crew", summary: "Unload the last boat", pressure: { Delay: 2 }, pressureDesc: { Delay: "Lost freight" } };
  const prompt = () => buildWishMatchPrompt(authoritativeQuestContext({ mode: "wish-match", wish: "Help the night crew",
    mission: { job: "FAKE" }, crises: [{ id: "FAKE" }] }, { ok: true, record: { mission } }).context).user;
  for (const value of [mission.summary, mission.stakeholder, "crisis-local", "Lost freight"]) assert.ok(prompt().includes(value));
  assert.doesNotMatch(prompt(), /FAKE|"theme":""/);
  mission.crisisRoles = [];
  assert.match(prompt(), /"crises":\[\]/);
});

describe("server wish-first prompts and sanitizers", () => {
  it("recognizes wish-sparks and wish-match modes with low reasoning effort", () => {
    assert.equal(isWishFirstMode("wish-sparks"), true);
    assert.equal(isWishFirstMode("wish-match"), true);
    assert.equal(isWishFirstMode("chat"), false);
    assert.ok(WISH_FIRST_MODES["wish-sparks"].maxOutputTokens > 0);
    assert.ok(WISH_FIRST_MODES["wish-match"].maxOutputTokens > 0);
    assert.equal(reasoningEffortForCoInvent({ mode: "wish-sparks" }), "low");
    assert.equal(reasoningEffortForCoInvent({ mode: "wish-match" }), "low");
  });

  it("builds wish-sparks prompt forbidding tech jargon", () => {
    const { system, user } = buildWishSparksPrompt({
      mission: {
        title: "Fertilizer runoff fouling the Paddy Step Wells",
        place: "Paddy Step Wells, Telangana",
        job: "Keep runoff out of the wells without hurting rice harvests.",
      },
      crises: [{ id: "c1", name: "Water Contamination", description: "Algae blooms foul drinking water." }],
    });
    assert.match(system, /ZERO technology names/i);
    assert.match(user, /Paddy Step Wells/);
    assert.match(user, /Water Contamination/);
  });

  it("builds wish-match prompt framing technology as superpowers with no timing jargon", () => {
    const { system, user } = buildWishMatchPrompt({
      mission: { place: "Paddy Step Wells", title: "Runoff" },
      wish: "I wish families got warned before drinking bad water",
      crises: [{ id: "c1", name: "Water Contamination" }],
      availableTechs: TECHS.map((t) => ({ id: t.id, name: t.name })),
    });
    assert.match(system, /technology is what gives humans superpowers/i);
    assert.match(system, /DO NOT mention years, timelines, forecasts/i);
    assert.match(user, /warned before drinking bad water/);
    assert.match(user, /"iot"/);
  });

  it("sanitizes wish-sparks deduplicating and capping at 3", () => {
    const out = sanitizeWishSparks({
      wishes: [
        "Warn families before dirty water reaches the well",
        "warn families before dirty water reaches the well",
        "Short",
        "Keep fields thriving without washing chemicals downstream",
        "Catch bad runoff before it spoils drinking pots",
        "Extra fourth wish should be dropped",
      ],
    });
    assert.equal(out.source, "ai");
    assert.equal(out.wishes.length, 3);
    assert.equal(out.wishes[0], "Warn families before dirty water reaches the well");
  });

  it("sanitizes wish-match dropping unknown/duplicate techIds and validating crisis targets", () => {
    const out = sanitizeWishMatch(
      {
        cards: [
          {
            techId: "iot",
            superpowerTitle: "Water-Watching Sensors",
            superpowerPitch: "Tiny stick-on sensors that test water every minute.",
            wishBridge: "Alerts Sita's village the moment runoff hits the well.",
            draftTitle: "Step-well runoff sensor",
            draftHow: "Mount cheap battery sensors on the well rim to text Sita before families fill pots.",
            targetCrisisIds: ["c-water", "bogus-id"],
          },
          {
            techId: "iot", // duplicate -> skipped
            superpowerTitle: "Duplicate",
            draftHow: "Duplicate entry",
          },
          {
            techId: "not-a-real-tech", // unknown -> skipped
            superpowerTitle: "Magic",
            draftHow: "Invalid tech id",
          },
          {
            techId: "synbio",
            superpowerTitle: "Self-Feeding Crops",
            superpowerPitch: "Engineered microbes that feed rice roots naturally.",
            wishBridge: "Cuts chemical fertilizer before it ever runs off.",
            draftTitle: "Nitrogen-fixing paddy microbes",
            draftHow: "Coat paddy seeds with nitrogen-fixing microbes so farmers need far less fertilizer.",
            targetCrisisIds: [], // falls back to first real crisis
          },
        ],
      },
      {
        availableTechs: TECHS.map((t) => ({ id: t.id, name: t.name })),
        crises: [
          { id: "c-water", name: "Water Contamination" },
          { id: "c-child", name: "Child Illness" },
        ],
      }
    );

    assert.equal(out.source, "ai");
    assert.equal(out.cards.length, 2);
    assert.equal(out.cards[0].techId, "iot");
    assert.equal(out.cards[0].techName, "Internet of Things");
    assert.deepEqual(out.cards[0].targetCrisisIds, ["c-water"]);
    assert.equal(out.cards[1].techId, "synbio");
    assert.deepEqual(out.cards[1].targetCrisisIds, ["c-water"]);
  });

  it("allowlists superhero reference paths and builds faithful character-reference prompts", () => {
    assert.match(superheroAssetPath("lifeforce", "/app") || "", /\/app\/assets\/superheroes\/lifeforce\.png$/);
    assert.match(superheroAssetPath("portal", "/app") || "", /\/app\/assets\/superheroes\/portal\.png$/);
    assert.equal(superheroAssetPath("../secret", "/app"), null);
    assert.equal(superheroAssetPath("unknown", "/app"), null);

    const prompt = buildSuperpowerHeroImagePrompt(
      "LifeForce helping farmers coat paddy seeds in Telangana",
      "lifeforce"
    );
    assert.match(prompt, /LifeForce/);
    assert.match(prompt, /reference image/i);
    assert.match(prompt, /no text/i);
  });

  it("pads portrait 2:3 superhero PNGs onto an unstretched 16:9 (1024x576) PNG canvas", () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
    const portalPath = superheroAssetPath("portal", repoRoot);
    const raw = fs.readFileSync(portalPath);
    const padded = padHeroPngTo16x9(raw);
    assert.equal(padded.readUInt32BE(0), 0x89504e47, "valid PNG signature");
    const outW = padded.readUInt32BE(16);
    const outH = padded.readUInt32BE(20);
    assert.equal(outW, 1024);
    assert.equal(outH, 576);
  });

  it("composites 2 and 6 superhero PNGs onto an unstretched 1024x576 RGB PNG", () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
    const bufs2 = ["power", "lifeforce"].map((d) =>
      fs.readFileSync(superheroAssetPath(d, repoRoot))
    );
    const duo = composeHeroPngsTo16x9(bufs2);
    assert.ok(duo);
    assert.equal(duo.readUInt32BE(0), 0x89504e47);
    assert.equal(duo.readUInt32BE(16), 1024);
    assert.equal(duo.readUInt32BE(20), 576);
    assert.equal(duo[25], 2, "RGB PNG color type");

    const bufs6 = ["power", "automator", "mover", "lifeforce", "link", "portal"].map((d) =>
      fs.readFileSync(superheroAssetPath(d, repoRoot))
    );
    const team = composeHeroPngsTo16x9(bufs6);
    assert.ok(team);
    assert.equal(team.readUInt32BE(16), 1024);
    assert.equal(team.readUInt32BE(20), 576);
    assert.equal(composeHeroPngsTo16x9([]), null);
  });

  it("builds clean superhero invention, comic scene, and team vision prompts", () => {
    const multiInv = buildSuperheroInventionPrompt(
      "Solar pumps paired with living microbes clean the well.",
      ["power", "lifeforce"]
    );
    assert.match(multiInv, /Power and LifeForce/);
    assert.match(multiInv, /no text/i);
    assert.equal(assertCleanImagePrompt(multiInv).ok, true);

    const briefComic = buildComicScenePrompt("Dry riverbed in summer.", { kind: "brief" });
    assert.match(briefComic, /comic concept-art/i);
    assert.equal(assertCleanImagePrompt(briefComic).ok, true);

    const worldCard = {
      place: "Paddy Step Wells",
      title: "Clean Wells",
      visualSetting: "Location: Paddy Step Wells. Terraced stone wells and rice paddies.",
    };
    const shot = {
      happening: "Sensors and solar pumps keep drinking water clear.",
      subjects: ["Solar Power", "Internet of Things"],
    };

    const teamFresh = buildSuperheroVisionPrompt({
      worldCard,
      shot,
      stageId: "transition",
      heroDomains: ["power", "portal"],
      isEdit: false,
    });
    assert.match(teamFresh, /Power and Portal/);
    assert.match(teamFresh, /reference image/i);
    assert.equal(assertCleanImagePrompt(teamFresh).ok, true);

    const teamEdit = buildSuperheroVisionPrompt({
      worldCard,
      shot,
      stageId: "transition",
      heroDomains: ["power", "portal"],
      isEdit: true,
    });
    assert.match(teamEdit, /^Edit this vibrant comic/i);
    assert.match(teamEdit, /Power and Portal/);
    assert.equal(assertCleanImagePrompt(teamEdit).ok, true);

    const winClimax = buildSuperheroVisionPrompt({
      worldCard,
      shot,
      stageId: "transformed",
      heroDomains: ["power", "portal"],
      isEdit: false,
      outcomeKind: "win",
    });
    assert.match(winClimax, /CRISIS RESOLVED/i);
    assert.equal(assertCleanImagePrompt(winClimax).ok, true);

    const baseline = buildSuperheroVisionPrompt({
      worldCard,
      shot: { happening: "Ordinary morning around the step well." },
      stageId: "present",
      heroDomains: [],
      isEdit: false,
    });
    assert.match(baseline, /ordinary local people/i);
    assert.equal(assertCleanImagePrompt(baseline).ok, true);
  });
});
