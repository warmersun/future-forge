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

  it("prefetches sparks, walks Wish -> Superpowers -> Applying -> Close, and cleans up body class", async () => {
    const env = fakeEnv();
    let appliedPayload = null;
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
        return { ok: true };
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
});
