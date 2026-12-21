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

function click(env, action, index) {
  const button = { getAttribute: (name) => name === "data-wf-action" ? action : String(index) };
  env.listeners.click({ target: { closest: () => button } });
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
const wishes = ["Shield the well", "Protect the harvest", "Catch the runoff"];
const cards = ["iot", "synbio", "ai", "quantum"].map((techId) => ({ techId }));
function content(setRef, rows) {
  return {
    v: 1, family: "test-family", setRef, page: 1,
    items: rows.map((_, slot) => ({ slot, itemRef: { setRef, index: slot } })),
  };
}

describe("wish-first-ui controller", () => {
  const mission = {
    id: "m-paddy",
    title: "Fertilizer runoff fouling the Paddy Step Wells",
    place: "Paddy Step Wells, Telangana",
    job: "Keep fertilizer runoff out of the step wells without hurting harvests.",
  };

  it("defers scoped sparks to open, joins repeated opens and isolates revision, run and actor", async () => {
    const env = fakeEnv();
    let scope = "private-run-a/seat1";
    const calls = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => scope,
      fetchSparks: (_, { prefetch, signal }) => new Promise((resolve) => calls.push({ prefetch, signal, resolve })),
    });
    const a = { ...mission, packageRef: { packageId: "p", revision: 1 } };
    const b = { ...mission, packageRef: { packageId: "p", revision: 2 } };
    void ui.prefetchSparks(a);
    await settle();
    assert.equal(calls.length, 0);
    ui.open(a);
    ui.open({ ...a });
    assert.deepEqual(calls.map((c) => c.prefetch), [false]);
    scope = "private-run-b/seat1";
    ui.open(a);
    assert.equal(calls.length, 2);
    calls[1].resolve({ wishes, content: content("current", wishes) });
    calls[0].resolve({ wishes: ["Wrong owner"] });
    await settle();
    ui.close();
    ui.open(a);
    assert.deepEqual(ui.getState().sparks, wishes);
    assert.doesNotMatch(env.root.innerHTML, /private-run|current/);
    ui.open(b);
    assert.deepEqual(ui.getState().sparks, []);
    assert.equal(calls.length, 3);
    scope = "private-run-b/seat2";
    ui.open(b);
    assert.equal(calls.length, 4);
    calls[2].resolve({ wishes: ["Other seat"] });
    calls[3].resolve({ wishes });
    await settle();
    assert.deepEqual(ui.getState().sparks, wishes);
  });

  it("keeps private prefetch in flight through open and does not promote unscoped chips to shared selections", async () => {
    const env = fakeEnv();
    const calls = [], matches = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => "",
      fetchSparks: (_, { prefetch, signal }) => new Promise((resolve) => calls.push({ prefetch, signal, resolve })),
      fetchMatches: async (_, text, opts) => { matches.push([text, opts.wishItemRef]); return { cards }; },
    });
    const loading = ui.prefetchSparks(mission);
    ui.open(mission);
    void ui.prefetchSparks({ ...mission });
    assert.deepEqual(calls.map((c) => c.prefetch), [true]);
    assert.equal(calls[0].signal.aborted, false);
    assert.equal(ui.getState().sparksLoading, true);
    calls[0].resolve({ wishes, content: content("unscoped", wishes) });
    assert.deepEqual(await loading, wishes);
    assert.deepEqual(ui.getState().sparks, wishes);
    click(env, "pick-spark", 0);
    await settle();
    assert.deepEqual(matches, [[wishes[0], undefined]]);
  });

  it("does not rejoin an aborted load when returning before the abandoned callback settles", async () => {
    const env = fakeEnv();
    let scope = "seat1";
    const calls = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => scope,
      fetchSparks: (_, { signal }) => new Promise((resolve) => calls.push({ signal, resolve })),
    });
    ui.open(mission);
    scope = "seat2";
    ui.open(mission);
    scope = "seat1";
    ui.open(mission);
    assert.equal(calls[0].signal.aborted, true);
    assert.equal(calls.length, 3);
    calls[2].resolve({ wishes, content: content("new", wishes) });
    calls[0].resolve({ wishes: ["Aborted"] });
    calls[1].resolve({ wishes: ["Other player"] });
    await settle();
    assert.deepEqual(ui.getState().sparks, wishes);
    assert.equal(ui.getState().sparksLoading, false);
  });

  it("detaches an abandoned scoped acquisition and ignores controls belonging to a previous owner", async () => {
    const env = fakeEnv();
    const calls = [];
    let scope = "run-a", skips = 0;
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => scope,
      fetchSparks: (_, { signal }) => new Promise((resolve) => calls.push({ signal, resolve })),
      onSkip: () => skips++,
    });
    ui.open(mission);
    click(env, "skip");
    assert.equal(calls[0].signal.aborted, true);
    calls[0].resolve({ wishes, content: content("abandoned", wishes) });
    await settle();
    ui.open(mission);
    assert.equal(calls.length, 2);
    scope = "run-b";
    click(env, "skip");
    calls[1].resolve({ wishes });
    await settle();
    assert.equal(skips, 1);
    assert.deepEqual(ui.getState().sparks, []);
  });

  it("only matches the chosen chip, keeps its ref on retry and carries all card refs through art and handover", async () => {
    const env = fakeEnv();
    const matches = [], images = [], selected = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => "run",
      fetchSparks: async () => ({ wishes, content: content("sparks", wishes) }),
      fetchMatches: async (_, text, { wishItemRef }) => {
        matches.push({ text, wishItemRef });
        if (matches.length === 1) throw new Error("Unavailable");
        return { cards, content: content("match", cards) };
      },
      fetchCardImage: async (card) => {
        images.push(card.itemRef);
        if (images.length === 3) throw new Error("Missing still");
        return `image-${card.techId}`;
      },
      onChooseSuperpower: async (card) => { selected.push(card.itemRef); return { ok: true }; },
      onCompleteHandover: (card) => selected.push(card.itemRef),
    });
    ui.open(mission);
    await settle();
    assert.deepEqual(matches, []);
    click(env, "pick-spark", 1);
    click(env, "pick-spark", 1);
    await settle();
    assert.equal(ui.getState().phase, "error");
    assert.deepEqual(images, []);
    click(env, "retry");
    await settle();
    const pick = { text: wishes[1], wishItemRef: { setRef: "sparks", index: 1 } };
    assert.deepEqual(matches, [pick, pick]);
    const refs = content("match", cards).items.map((item) => item.itemRef);
    assert.deepEqual(images, refs);
    assert.match(env.root.innerHTML, /data-wf-action="retry-image"/);
    click(env, "retry-image", 2);
    click(env, "retry-image", 2);
    await settle();
    assert.equal(matches.length, 2);
    assert.deepEqual(images, [...refs, refs[2]]);
    assert.doesNotMatch(env.root.innerHTML, /data-wf-action="retry-image"/);
    await ui.chooseSuperpower(2);
    ui.completeHandover();
    assert.deepEqual(selected, [refs[2], refs[2]]);
  });

  it("supports a shared wish with private matches when only sparks are enabled", async () => {
    const env = fakeEnv();
    const art = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => "run",
      fetchSparks: async () => ({ wishes, content: content("sparks", wishes) }),
      fetchMatches: async () => ({ cards, privateMatch: true }),
      fetchCardImage: async card => { art.push(card.itemRef); return "private"; },
    });
    ui.open(mission);
    await settle();
    click(env, "pick-spark", 0);
    await settle();
    assert.deepEqual(art, cards.map(() => undefined));
  });

  it("keeps retyped identical wishes and their retries and art private, even after undo", async () => {
    const env = fakeEnv();
    const refs = [], art = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => "run",
      fetchSparks: async () => ({ wishes, content: content("sparks", wishes) }),
      fetchMatches: async (_, text, { wishItemRef }) => {
        refs.push([text, wishItemRef]);
        if (refs.length <= 2) throw new Error("Try again");
        return { cards: [{ techId: "iot", itemRef: { setRef: "untrusted", index: 0 } }] };
      },
      fetchCardImage: async (card) => { art.push(card.itemRef); return "private"; },
    });
    ui.open(mission);
    await settle();
    click(env, "pick-spark", 0);
    await settle();
    click(env, "back-wish");
    const input = { value: "some new text", closest: () => input };
    env.listeners.input({ target: input });
    input.value = wishes[0];
    env.listeners.input({ target: input });
    env.listeners.keydown({ target: input, key: "Enter", preventDefault() {} });
    await settle();
    click(env, "retry");
    await settle();
    assert.deepEqual(refs, [[wishes[0], { setRef: "sparks", index: 0 }], [wishes[0], undefined], [wishes[0], undefined]]);
    assert.deepEqual(art, [undefined]);
  });

  it("rejects mismatched order/count and drops a late match before it starts art for another run", async () => {
    const env = fakeEnv();
    let scope = "a", complete, malformed = true;
    const art = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => scope,
      fetchSparks: async () => {
        const meta = content("sparks", wishes);
        if (malformed) meta.items.reverse();
        return { wishes, content: meta };
      },
      fetchMatches: () => new Promise((resolve) => { complete = resolve; }),
      fetchCardImage: async (card) => { art.push(card); },
    });
    ui.open(mission);
    await settle();
    assert.deepEqual(ui.getState().sparks, []);
    malformed = false;
    ui.close();
    ui.open(mission);
    await settle();
    click(env, "pick-spark", 0);
    complete({ cards, content: content("match", cards.slice(1)) });
    await settle();
    assert.equal(ui.getState().phase, "error");
    click(env, "retry");
    scope = "b";
    complete({ cards, content: content("match", cards) });
    await settle();
    assert.deepEqual(art, []);
    assert.deepEqual(ui.getState().cards, []);
  });

  it("does not start shared art for a short or invalid set even if the metadata counts agree", async () => {
    const env = fakeEnv();
    let rows = cards.slice(0, 2);
    const art = [];
    const ui = createWishFirstUi({
      getRoot: () => env.root, doc: env.doc, getCacheScope: () => "run",
      fetchSparks: async () => ({ wishes, content: content("sparks", wishes) }),
      fetchMatches: async () => ({ cards: rows, content: content("match", rows) }),
      fetchCardImage: async (card) => { art.push(card); },
    });
    ui.open(mission);
    await settle();
    click(env, "pick-spark", 0);
    await settle();
    assert.equal(ui.getState().phase, "error");
    rows = [cards[0], {}, cards[2]];
    click(env, "retry");
    await settle();
    assert.equal(ui.getState().phase, "error");
    assert.deepEqual(art, []);
  });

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
