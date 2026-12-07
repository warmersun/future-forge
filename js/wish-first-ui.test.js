/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
GPL-3.0-or-later
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createWishFirstUi } from "./wish-first-ui.js";

function fakeEnv() {
  const classes = new Set();
  const listeners = {};
  const root = {
    hidden: true,
    innerHTML: "",
    addEventListener(ev, fn) { listeners[ev] = fn; },
    querySelector() { return null; },
  };
  const doc = {
    body: {
      classList: {
        toggle(cls, on) {
          if (on) classes.add(cls);
          else classes.delete(cls);
        },
        contains: (cls) => classes.has(cls),
      },
    },
  };
  return { root, doc, classes, listeners };
}

describe("wish-first-ui controller", () => {
  const mission = {
    id: "m-paddy",
    title: "Fertilizer runoff fouling the Paddy Step Wells",
    place: "Paddy Step Wells, Telangana",
    job: "Keep fertilizer runoff out of the step wells without hurting harvests.",
  };

  it("prefetches sparks, walks Wish -> Superpowers -> Applying -> Handover -> Complete, and cleans up body class", async () => {
    const env = fakeEnv();
    let appliedPayload = null;
    let handoverPayload = null;
    const ui = createWishFirstUi({
      getRoot: () => env.root,
      doc: env.doc,
      fetchSparks: async () => ({
        wishes: [
          "Warn families before dirty water reaches the well",
          "Grow strong rice without washing chemicals downstream",
          "Catch runoff before it spoils drinking pots",
        ],
      }),
      fetchMatches: async (_m, wish) => ({
        cards: [
          {
            techId: "iot",
            techName: "Internet of Things",
            superpowerTitle: "Tiny Stick-On Water Sensors",
            superpowerPitch: "Watch water every minute and text an alert.",
            wishBridge: `Brings "${wish}" to life right at the well rim.`,
            draftTitle: "Well-rim runoff alert",
            draftHow: "Mount cheap sensors at the step-well rim to warn Sita's village early.",
            targetCrisisIds: ["c1"],
          },
          {
            techId: "synbio",
            techName: "Synthetic Biology",
            superpowerTitle: "Helpful Living Microbes",
            superpowerPitch: "Feed crops naturally so less fertilizer runs off.",
            wishBridge: "Stops pollution at the roots.",
            draftTitle: "Self-feeding paddy microbes",
            draftHow: "Coat paddy seeds with nitrogen-fixing microbes to cut runoff.",
            targetCrisisIds: ["c1"],
          },
        ],
      }),
      onChooseSuperpower: async (card, wish) => {
        appliedPayload = { card, wish };
        return {
          ok: true,
          draftTitle: card.draftTitle,
          outcome: {
            earlyBlocked: false,
            easedCrises: ["Water Contamination"],
            blockedCrises: [],
            unpluggedCrises: ["Child Illness"],
            hasTrustGap: false,
          },
        };
      },
      onCompleteHandover: (card, wish, result) => {
        handoverPayload = { card, wish, result };
      },
    });

    await ui.prefetchSparks(mission);
    ui.open(mission);

    assert.equal(ui.isOpen(), true);
    assert.equal(env.classes.has("is-wish-first"), true);
    assert.equal(ui.getState().phase, "wish");
    assert.equal(ui.getState().sparks.length, 3);
    assert.match(env.root.innerHTML, /Forget technology for a second/);
    assert.match(env.root.innerHTML, /Skip to 4-lane board/);

    const ok = await ui.submitWish("Warn families before dirty water reaches the well");
    assert.equal(ok, true);
    assert.equal(ui.getState().phase, "superpowers");
    assert.equal(ui.getState().cards.length, 2);
    assert.match(env.root.innerHTML, /Technology gives us superpowers/);
    assert.match(env.root.innerHTML, /Tiny Stick-On Water Sensors/);
    assert.match(env.root.innerHTML, /Powered by <strong>Internet of Things<\/strong>/);

    const applied = await ui.chooseSuperpower(0);
    assert.equal(applied, true);
    assert.equal(appliedPayload?.card?.techId, "iot");
    assert.equal(ui.getState().phase, "handover");
    assert.equal(ui.isOpen(), true);
    assert.equal(env.classes.has("is-wish-first"), true);
    assert.match(env.root.innerHTML, /Torch Passed · Portal → You/);
    assert.match(env.root.innerHTML, /Now you hold the superpower of Internet of Things\./);
    assert.match(env.root.innerHTML, /First move eased Water Contamination/);
    assert.match(env.root.innerHTML, /Take the controls →/);

    ui.completeHandover();
    assert.equal(handoverPayload?.card?.techId, "iot");
    assert.equal(handoverPayload?.result?.draftTitle, "Well-rim runoff alert");
    assert.equal(ui.isOpen(), false);
    assert.equal(env.classes.has("is-wish-first"), false);
  });

  it("shows honest error state (no offline fallback) and lets user skip cleanly", async () => {
    const env = fakeEnv();
    let skipped = false;
    const ui = createWishFirstUi({
      getRoot: () => env.root,
      doc: env.doc,
      fetchSparks: async () => { throw new Error("offline"); },
      fetchMatches: async () => { throw new Error("Wish-First intro requires Premium (Grok) mode."); },
      onChooseSuperpower: async () => ({ ok: true }),
      onSkip: () => { skipped = true; },
    });

    ui.open(mission);
    const ok = await ui.submitWish("I wish the water stayed clean");
    assert.equal(ok, false);
    assert.equal(ui.getState().phase, "error");
    assert.match(env.root.innerHTML, /Premium \(Grok\) mode/);

    ui.skip();
    assert.equal(skipped, true);
    assert.equal(ui.isOpen(), false);
    assert.equal(env.classes.has("is-wish-first"), false);
  });

  it("shows atoms-and-bits-alliance.png while thinking/generating, generates card images in parallel, and uses 2x2 grid for 4 cards and 3-in-a-row for 3 cards", async () => {
    const env = fakeEnv();
    const phasesSeen = [];
    const htmlWhileGenerating = [];
    const imageCalls = [];

    const makeCards = (count) =>
      ["iot", "synbio", "ai", "quantum"].slice(0, count).map((techId, i) => ({
        techId,
        techName: techId,
        superpowerTitle: `Power ${i + 1}`,
        superpowerPitch: "Plain superpower pitch.",
        wishBridge: "Connects to wish.",
        draftTitle: `Plan ${i + 1}`,
        draftHow: "Concrete local plan for Paddy Step Wells.",
        targetCrisisIds: ["c1"],
      }));

    let cardCount = 4;
    const ui = createWishFirstUi({
      getRoot: () => env.root,
      doc: env.doc,
      fetchSparks: async () => ({ wishes: ["Clean water after early rains"] }),
      fetchMatches: async () => {
        phasesSeen.push(ui.getState().phase);
        assert.match(env.root.innerHTML, /assets\/superheroes\/atoms-and-bits-alliance\.png/);
        return { cards: makeCards(cardCount) };
      },
      fetchCardImage: async (card) => {
        imageCalls.push(card.techId);
        htmlWhileGenerating.push(env.root.innerHTML);
        return `data:image/jpeg;base64,img-${card.techId}`;
      },
      onChooseSuperpower: async () => ({ ok: true }),
    });

    ui.open(mission);
    await ui.submitWish("Clean water after early rains");

    assert.deepEqual(phasesSeen, ["matching"]);
    assert.equal(imageCalls.length, 4);
    assert.ok(htmlWhileGenerating.every((h) => h.includes("assets/superheroes/atoms-and-bits-alliance.png")));
    assert.equal(ui.getState().phase, "superpowers");
    assert.match(env.root.innerHTML, /wf-power-grid is-grid-2/);
    assert.match(env.root.innerHTML, /data:image\/jpeg;base64,img-synbio/);
    assert.match(env.root.innerHTML, /LifeForce/);
    assert.match(env.root.innerHTML, /Portal/);

    // Now test 3 cards -> 3-in-a-row grid
    cardCount = 3;
    ui.backToWish();
    await ui.submitWish("Another clean water wish");
    assert.match(env.root.innerHTML, /wf-power-grid is-grid-3/);
  });

  it("tailors Torch Passed outcome pulse for zero-impact and early-year results and finishes cleanly via skip", async () => {
    const env = fakeEnv();
    let completedCount = 0;
    let skippedCount = 0;
    let nextOutcome = {
      earlyBlocked: false,
      easedCrises: [],
      blockedCrises: ["Wasted Brine", "Truck Feedstock"],
      unpluggedCrises: ["Terrace Trust"],
      hasTrustGap: true,
    };
    const ui = createWishFirstUi({
      getRoot: () => env.root,
      doc: env.doc,
      fetchSparks: async () => ({ wishes: ["Keep brine in a closed loop"] }),
      fetchMatches: async () => ({
        cards: [
          {
            techId: "robots",
            techName: "Robots",
            superpowerTitle: "Tireless Helping Hands",
            superpowerPitch: "Automate loop handling.",
            wishBridge: "Protects workers.",
            draftTitle: "Canister Swap on the Loop",
            draftHow: "Use robots to swap sealed brine canisters on the loop.",
            targetCrisisIds: ["c1", "c2"],
          },
        ],
      }),
      onChooseSuperpower: async (card) => ({
        ok: true,
        draftTitle: card.draftTitle,
        outcome: nextOutcome,
      }),
      onCompleteHandover: () => {
        completedCount += 1;
      },
      onSkip: () => {
        skippedCount += 1;
      },
    });

    ui.open(mission);
    await ui.submitWish("Keep brine in a closed loop");
    await ui.chooseSuperpower(0);
    assert.equal(ui.getState().phase, "handover");
    assert.match(env.root.innerHTML, /Torch Passed · Automator → You/);
    assert.match(env.root.innerHTML, /One superpower hit real-world limits on Wasted Brine &amp; Truck Feedstock/);

    ui.skip();
    assert.equal(completedCount, 1);
    assert.equal(skippedCount, 0);
    assert.equal(ui.isOpen(), false);

    nextOutcome = { earlyBlocked: true, easedCrises: [], blockedCrises: [], unpluggedCrises: [] };
    ui.open(mission);
    await ui.submitWish("Keep brine in a closed loop");
    await ui.chooseSuperpower(0);
    assert.match(env.root.innerHTML, /Ahead of its time here/);
    ui.completeHandover();
    assert.equal(completedCount, 2);
  });
});
