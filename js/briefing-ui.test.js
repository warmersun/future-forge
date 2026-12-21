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
  briefingOwnsRoot,
  briefingStorageKey,
  extractBriefingMeters,
  hasQuestBriefing,
  isBriefingDismissed,
  lastBriefingPaint,
  paintQuestBriefing,
  replayQuestBriefing,
  resetQuestBriefing,
  sceneCopyFromMission,
  setBriefingDismissed,
} from "./briefing-ui.js";

function memStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
  };
}

describe("briefing-ui storage", () => {
  it("builds a stable key", () => {
    assert.equal(briefingStorageKey("abc"), "ff.briefing.done.abc");
    assert.equal(briefingStorageKey(""), "");
  });

  it("remembers dismiss / replay", () => {
    const s = memStore();
    assert.equal(isBriefingDismissed("q1", s), false);
    setBriefingDismissed("q1", true, s);
    assert.equal(isBriefingDismissed("q1", s), true);
    setBriefingDismissed("q1", false, s);
    assert.equal(isBriefingDismissed("q1", s), false);
  });

  it("resetQuestBriefing clears dismissed flags so a new quest starts fresh", () => {
    const s = memStore();
    setBriefingDismissed("q1", true, s);
    setBriefingDismissed("q2", true, s);
    resetQuestBriefing({ clearDismissed: true, storage: s });
    assert.equal(isBriefingDismissed("q1", s), false);
    assert.equal(isBriefingDismissed("q2", s), false);
  });

  it("resetQuestBriefing can clear only the next mission's flag", () => {
    const s = memStore();
    setBriefingDismissed("q1", true, s);
    setBriefingDismissed("q2", true, s);
    resetQuestBriefing({ missionId: "q2", storage: s });
    assert.equal(isBriefingDismissed("q1", s), true);
    assert.equal(isBriefingDismissed("q2", s), false);
  });
});

describe("briefing-ui paint", () => {
  const beats = [
    {
      id: "place-1",
      role: "place",
      title: "The place",
      bodyMd: "Nurse Amina seals a swab under the awning.",
      imageUrl: "assets/problems/infectious.jpg",
    },
    {
      id: "strain-1",
      role: "strain",
      title: "What's strained",
      bodyMd: "The cooler fills while the truck is gone.",
      imageUrl: "assets/problems/infectious.jpg",
    },
    {
      id: "job-1",
      role: "job",
      title: "Your job",
      bodyMd: "Invent a same-shift workflow.",
      imageUrl: "assets/problems/infectious.jpg",
    },
  ];

  function fakeEl(className = "") {
    const el = {
      className,
      hidden: false,
      innerHTML: "",
      textContent: "",
      dataset: {},
      children: [],
      classList: {
        _c: new Set(className.split(/\s+/).filter(Boolean)),
        add(...xs) {
          xs.forEach((x) => this._c.add(x));
          el.className = [...this._c].join(" ");
        },
        remove(...xs) {
          xs.forEach((x) => this._c.delete(x));
          el.className = [...this._c].join(" ");
        },
        contains(x) {
          return this._c.has(x);
        },
        toggle(x, on) {
          if (on === false || (on === undefined && this._c.has(x))) {
            this.remove(x);
            return false;
          }
          this.add(x);
          return true;
        },
      },
      querySelector(sel) {
        const cls = String(sel).replace(/^\./, "").split(/[\s.\[]/)[0];
        const stack = [...el.children];
        while (stack.length) {
          const n = stack.shift();
          if (n.classList?.contains(cls) || String(n.className).split(/\s+/).includes(cls)) {
            return n;
          }
          stack.push(...(n.children || []));
        }
        return null;
      },
      querySelectorAll(sel) {
        const cls = String(sel).replace(/^\./, "").split(/[\s.>\[]/)[0];
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (c.classList?.contains(cls) || String(c.className).split(/\s+/).includes(cls)) {
              out.push(c);
            }
            walk(c);
          }
        };
        walk(el);
        return out;
      },
      appendChild(c) {
        c.parentNode = el;
        el.children.push(c);
        return c;
      },
      remove() {
        const parent = el.parentNode;
        if (parent?.children) {
          const i = parent.children.indexOf(el);
          if (i >= 0) parent.children.splice(i, 1);
        }
        el.parentNode = null;
      },
      attrs: {},
      setAttribute(k, v) {
        el.attrs[k] = String(v);
      },
      getAttribute(k) {
        return k in el.attrs ? el.attrs[k] : null;
      },
      closest(sel) {
        const wants = String(sel || "")
          .split(",")
          .map((part) => part.trim().replace(/^[.#]/, "").split(/[\s.#\[]/)[0])
          .filter(Boolean);
        let n = el;
        while (n) {
          const classes = String(n.className || "").split(/\s+/);
          if (wants.some((w) => n.classList?.contains(w) || classes.includes(w) || n.id === w)) {
            return n;
          }
          n = n.parentNode;
        }
        return null;
      },
      addEventListener() {},
    };
    return el;
  }

  function installDom() {
    const created = [];
    globalThis.document = {
      createElement(tag) {
        const n = fakeEl();
        n.tagName = String(tag).toUpperCase();
        created.push(n);
        return n;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener() {},
    };
    return created;
  }

  const settle = () => new Promise((resolve) => setImmediate(resolve));
  function artWalk(id) {
    installDom();
    const root = fakeEl("vision-canvas-wrap");
    const img = root.appendChild(fakeEl("vision-image"));
    let click;
    root.contains = () => true;
    root.addEventListener = (event, fn) => { if (event === "click") click = fn; };
    const next = () => {
      const button = fakeEl();
      button.setAttribute("data-brief", "next");
      button.closest = () => button;
      click({ target: button, preventDefault() {} });
    };
    const mission = {
      id, scene: "The clinic", place: "Crossing Clinic 7", packageRef: { packageId: "p", revision: 1 },
      briefBeats: beats.map((beat, i) => ({
        ...beat, imageUrl: i === 0 ? beat.imageUrl : "", imagePrompt: `Draw beat ${i}`,
      })),
    };
    return { root, img, next, mission };
  }

  it("uses authored art first and requests a shared still only on navigation; repaint joins and replay keeps the raw frame", async (t) => {
    const { root, img, next, mission } = artWalk("scoped-art");
    const legacy = t.mock.method(globalThis, "fetch", async () => ({ json: async () => ({}) }));
    const calls = [], frames = [];
    const opts = {
      getCacheScope: () => "private-run-seat", superheroMode: true,
      fetchSharedBeat: (args) => new Promise((resolve) => calls.push({ ...args, resolve })),
      onFrameReady: (frame) => frames.push(frame),
    };
    paintQuestBriefing(root, mission, opts);
    await settle();
    assert.equal(img.src, beats[0].imageUrl);
    assert.equal(calls.length, 0);
    assert.equal(legacy.mock.callCount(), 0);
    next();
    paintQuestBriefing(root, { ...mission }, opts);
    await settle();
    assert.equal(calls.length, 1);
    const { mission: sent, beat, beatIndex, body, resolve } = calls[0];
    assert.deepEqual(sent, mission);
    assert.equal(beat.id, beats[1].id);
    assert.equal(beatIndex, 1);
    assert.equal(body.kind, "brief");
    assert.equal(body.prompt, "Draw beat 1");
    assert.equal(body.superheroMode, true);
    assert.match(body.id, /^brief-.*-sh$/);
    assert.ok(body.clientSessionId);
    assert.doesNotMatch(JSON.stringify([body, root.dataset]), /private-run-seat/);
    const raw = "data:image/png;base64,YWJj";
    resolve({ ok: true, imageUrl: raw });
    await settle();
    assert.match(img.src, /^blob:/);
    assert.deepEqual(frames.map((frame) => frame.url), [beats[0].imageUrl, raw]);
    replayQuestBriefing(root);
    next();
    assert.deepEqual(frames.map((frame) => frame.url), [beats[0].imageUrl, raw, beats[0].imageUrl, raw]);
    assert.equal(calls.length, 1);
    assert.equal(legacy.mock.callCount(), 0);
  });

  it("isolates generated frames by run, seat, revision and style; stale frames and denied requests never reach legacy generation", async (t) => {
    const { root, img, mission } = artWalk("replacement-art");
    mission.briefBeats[0].imageUrl = "";
    let scope = "run-a/1";
    const legacy = t.mock.method(globalThis, "fetch", async () => ({ json: async () => ({}) }));
    const calls = [], frames = [];
    const opts = {
      getCacheScope: () => scope,
      fetchSharedBeat: ({ body }) => new Promise((resolve, reject) => calls.push({ body, resolve, reject })),
      onFrameReady: ({ url }) => frames.push(url),
    };
    paintQuestBriefing(root, mission, opts);
    scope = "run-b/1";
    paintQuestBriefing(root, mission, opts);
    await settle();
    assert.equal(calls.length, 2);
    calls[1].resolve({ ok: true, imageUrl: "current" });
    calls[0].resolve({ ok: true, imageUrl: "old" });
    await settle();
    assert.deepEqual(frames, ["current"]);
    assert.equal(img.src, "current");
    scope = "run-b/2";
    paintQuestBriefing(root, mission, opts);
    await settle();
    assert.equal(calls.length, 3);
    calls[2].resolve({ ok: true, imageUrl: "seat2" });
    await settle();
    opts.superheroMode = true;
    paintQuestBriefing(root, mission, opts);
    await settle();
    assert.equal(calls.length, 4);
    calls[3].resolve({ ok: true, imageUrl: "hero" });
    await settle();
    const revised = { ...mission, packageRef: { packageId: "p", revision: 2 } };
    paintQuestBriefing(root, revised, opts);
    await settle();
    assert.equal(calls.length, 5);
    calls[4].reject(new Error("denied"));
    await settle();
    paintQuestBriefing(root, revised, opts);
    await settle();
    assert.equal(calls.length, 5, "repainting a denied frame must not silently buy a retry");
    assert.deepEqual(frames, ["current", "seat2", "hero"]);
    assert.equal(legacy.mock.callCount(), 0);
  });

  it("checks ownership at delivery and before navigation even without a host repaint", async (t) => {
    const { root, img, mission, next } = artWalk("changed-owner");
    mission.briefBeats[0].imageUrl = "";
    const legacy = t.mock.method(globalThis, "fetch", async () => ({ json: async () => ({}) }));
    let scope = "owner";
    const calls = [], frames = [];
    paintQuestBriefing(root, mission, {
      getCacheScope: () => scope,
      fetchSharedBeat: () => new Promise((resolve) => calls.push(resolve)),
      onFrameReady: (frame) => frames.push(frame),
    });
    await settle();
    scope = "replacement";
    calls[0]({ ok: true, imageUrl: "old" });
    await settle();
    next();
    await settle();
    assert.deepEqual(frames, []);
    assert.notEqual(img.src, "old");
    assert.equal(calls.length, 1);
    assert.equal(legacy.mock.callCount(), 0);
  });

  it("never dispatches legacy art when the scoped adapter is missing, or shared art without a prompt", async (t) => {
    const { root, mission, next } = artWalk("no-adapter");
    mission.briefBeats[0].imageUrl = "";
    mission.briefBeats[1].imagePrompt = "";
    const legacy = t.mock.method(globalThis, "fetch", async () => ({ json: async () => ({}) }));
    const shared = t.mock.fn(async () => ({ ok: true, imageUrl: "unexpected" }));
    const opts = { getCacheScope: () => "run" };
    paintQuestBriefing(root, mission, opts);
    await settle();
    next();
    paintQuestBriefing(root, mission, { ...opts, fetchSharedBeat: shared });
    await settle();
    assert.equal(shared.mock.callCount(), 0);
    assert.equal(legacy.mock.callCount(), 0);
  });

  it("legacy next-beat prefetch joins navigation rather than dispatching again", async (t) => {
    const { root, img, next, mission } = artWalk("legacy-art");
    mission.briefBeats[2].imagePrompt = "";
    const requests = [];
    t.mock.method(globalThis, "fetch", async (url, init) => ({
      json: () => new Promise((resolve) => requests.push({ url, body: JSON.parse(init.body), resolve })),
    }));
    const shared = t.mock.fn(async () => ({ ok: true, imageUrl: "unexpected" }));
    paintQuestBriefing(root, mission, { getCacheScope: () => "", fetchSharedBeat: shared });
    await settle();
    assert.equal(requests.length, 1);
    next();
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "/api/idea-image");
    assert.equal(requests[0].body.prompt, "Draw beat 1");
    requests[0].resolve({ ok: true, imageUrl: "legacy" });
    await settle();
    assert.equal(img.src, "legacy");
    assert.equal(shared.mock.callCount(), 0);
  });

  it("briefingOwnsRoot is per canvas", () => {
    const a = fakeEl("vision-canvas-wrap is-briefing");
    const b = fakeEl("vision-canvas-wrap");
    assert.equal(briefingOwnsRoot(a), true);
    assert.equal(briefingOwnsRoot(b), false);
    assert.equal(briefingOwnsRoot(null), false);
  });

  it("falls back to problem/description when there is no scene", () => {
    assert.equal(
      sceneCopyFromMission({ problem: "The fridge sheet does not match." }),
      "The fridge sheet does not match."
    );
    assert.equal(
      sceneCopyFromMission({ description: "A border clinic waits." }),
      "A border clinic waits."
    );
    installDom();
    const root = fakeEl("vision-canvas-wrap");
    const sceneEl = fakeEl("ws-mission-scene");
    const snap = paintQuestBriefing(root, { id: "q-empty", problem: "Only a problem line." }, {
      sceneEl,
    });
    assert.equal(snap.used, false);
    assert.equal(sceneEl.hidden, false);
    assert.equal(sceneEl.textContent, "Only a problem line.");
  });

  it("keeps beat title on the overlay without a duplicate job line", () => {
    installDom();
    const root = fakeEl("vision-canvas-wrap");
    const banner = fakeEl("challenge-banner");
    const sceneEl = fakeEl("ws-mission-scene");
    banner.appendChild(sceneEl);
    const snap = paintQuestBriefing(
      root,
      {
        id: "q-walk",
        summary: "Invent a same-shift workflow.",
        place: "Crossing Clinic 7",
        briefMd: "## The place\n\nClinic.\n\n## Your job\n\nInvent it.",
        briefBeats: beats,
      },
      { sceneEl, summary: "Invent a same-shift workflow." }
    );
    assert.equal(snap.active, true);
    assert.equal(snap.mode, "walk");
    assert.equal(briefingOwnsRoot(root), true);
    assert.equal(banner.classList.contains("is-briefing-walk"), true);
    assert.equal(banner.classList.contains("is-briefing-recap"), false);
    const overlay = root.querySelector(".quest-briefing-overlay");
    assert.ok(overlay);
    assert.doesNotMatch(overlay.innerHTML, /quest-briefing-job/);
    assert.doesNotMatch(overlay.innerHTML, /Full brief/);
    assert.doesNotMatch(overlay.innerHTML, /Start inventing/);
    assert.match(overlay.innerHTML, /The place/);
    assert.equal(lastBriefingPaint()?.mode, "walk");
    assert.equal(sceneEl.hidden, true);
    assert.doesNotMatch(sceneEl.innerHTML, /quest-brief-recap/);
  });

  it("after dismiss paints a compact recap, not the whole essay", () => {
    installDom();
    const store = memStore();
    setBriefingDismissed("q-recap", true, store);
    const root = fakeEl("vision-canvas-wrap");
    const banner = fakeEl("challenge-banner");
    const sceneEl = fakeEl("ws-mission-scene");
    banner.appendChild(sceneEl);
    const snap = paintQuestBriefing(
      root,
      {
        id: "q-recap",
        place: "Crossing Clinic 7",
        spotlight: { encourageCopy: "Invent a same-shift workflow." },
        briefMd:
          "## The place\n\nNurse Amina seals a swab.\n\n## The bigger problem\n\nTruth lives in a capital lab.\n\n## Your job\n\nInvent a same-shift workflow.",
        briefBeats: beats,
      },
      { sceneEl, storage: store }
    );
    assert.equal(snap.active, false);
    assert.equal(snap.mode, "off");
    assert.equal(sceneEl.hidden, false);
    assert.equal(banner.classList.contains("is-briefing-recap"), true);
    assert.equal(banner.classList.contains("is-briefing-walk"), false);
    assert.match(sceneEl.innerHTML, /quest-brief-recap/);
    assert.match(sceneEl.innerHTML, /The place/);
    assert.match(sceneEl.innerHTML, /The bigger problem/);
    assert.match(sceneEl.innerHTML, /Read the whole story/);
    assert.doesNotMatch(sceneEl.innerHTML, /quest-brief-recap-title">Your job/);
    assert.doesNotMatch(sceneEl.innerHTML, /Labeled tubes stack/);
    // Essay is briefMd minus Your job; recap-speak stays a sibling of details so
    // CSS `.quest-brief-recap:has(.quest-brief-full[open])` can hide the clip.
    assert.match(sceneEl.innerHTML, /quest-brief-recap-speak[\s\S]*<details class="quest-brief-full"/);
    assert.match(sceneEl.innerHTML, /<h2>The place<\/h2>/);
    assert.match(sceneEl.innerHTML, /<h2>The bigger problem<\/h2>/);
    assert.doesNotMatch(sceneEl.innerHTML, /<h2>Your job<\/h2>/);
    assert.doesNotMatch(sceneEl.innerHTML, /quest-brief-full-body[\s\S]*Invent a same-shift workflow/);
  });

  it("fullscreens the walk and clears it on unmount, reset, and dismiss", () => {
    installDom();
    const body = fakeEl();
    document.body = body;
    const root = fakeEl("vision-canvas-wrap");
    const banner = fakeEl("challenge-banner");
    const sceneEl = fakeEl("ws-mission-scene");
    banner.appendChild(sceneEl);
    const mission = {
      id: "q-full",
      place: "Crossing Clinic 7",
      briefMd: "## The place\n\nClinic.\n\n## Your job\n\nInvent it.",
      briefBeats: beats,
    };

    const walking = paintQuestBriefing(root, mission, { sceneEl });
    assert.equal(walking.mode, "walk");
    assert.equal(body.classList.contains("is-quest-briefing"), true);

    const empty = paintQuestBriefing(
      root,
      { id: "q-empty", problem: "Only a problem line." },
      { sceneEl }
    );
    assert.equal(empty.used, false);
    assert.equal(body.classList.contains("is-quest-briefing"), false);

    paintQuestBriefing(root, mission, { sceneEl });
    assert.equal(body.classList.contains("is-quest-briefing"), true);
    resetQuestBriefing();
    assert.equal(body.classList.contains("is-quest-briefing"), false);

    const store = memStore();
    setBriefingDismissed("q-full", true, store);
    const fresh = fakeEl("vision-canvas-wrap");
    const dismissed = paintQuestBriefing(fresh, mission, { sceneEl, storage: store });
    assert.equal(dismissed.mode, "off");
    assert.equal(body.classList.contains("is-quest-briefing"), false);
  });

  it("mounts the Replay briefing button in .vision-stack-top stage bar", () => {
    installDom();
    const store = memStore();
    setBriefingDismissed("q-replay-bar", true, store);
    const stackTop = fakeEl("vision-stack-top");
    const stageBar = fakeEl("vision-stage-bar");
    const root = fakeEl("vision-canvas-wrap");
    stackTop.appendChild(stageBar);
    stackTop.appendChild(root);
    paintQuestBriefing(
      root,
      {
        id: "q-replay-bar",
        place: "Crossing Clinic 7",
        briefMd: "## The place\n\nClinic.\n\n## Your job\n\nInvent it.",
        briefBeats: beats,
      },
      { storage: store }
    );
    const btn = stageBar.querySelector(".quest-briefing-replay");
    assert.ok(btn);
    assert.equal(btn.textContent, "Replay briefing");
    assert.equal(btn.hidden, false);
  });

  it("exposes hasQuestBriefing and replayQuestBriefing for banner controls", () => {
    installDom();
    const body = fakeEl();
    document.body = body;
    const store = memStore();
    setBriefingDismissed("q-replay-api", true, store);
    const root = fakeEl("vision-canvas-wrap");
    const sceneEl = fakeEl("ws-mission-scene");

    assert.equal(hasQuestBriefing(root), false);
    assert.equal(replayQuestBriefing(root), false);

    let lastMode = null;
    paintQuestBriefing(
      root,
      {
        id: "q-replay-api",
        place: "Crossing Clinic 7",
        briefMd: "## The place\n\nClinic.\n\n## Your job\n\nInvent it.",
        briefBeats: beats,
      },
      {
        sceneEl,
        storage: store,
        onChange: (snap) => {
          lastMode = snap?.mode;
        },
      }
    );
    assert.equal(hasQuestBriefing(root), true);
    assert.equal(body.classList.contains("is-quest-briefing"), false);

    assert.equal(replayQuestBriefing(root), true);
    assert.equal(lastMode, "walk");
    assert.equal(body.classList.contains("is-quest-briefing"), true);
    assert.equal(briefingOwnsRoot(root), true);
  });

  it("extracts crisis meters from both normalized and structured missions", () => {
    const norm = extractBriefingMeters({
      pressure: { "Missed Asteroids": 3, "Warning Delay": 2 },
      pressureDesc: {
        "Missed Asteroids": "Sunward objects slip past ground telescopes unnoticed.",
        "Warning Delay": "Slow orbit checks leave cities little time to prepare.",
      },
    });
    assert.equal(norm.length, 2);
    assert.equal(norm[0].label, "Missed Asteroids");
    assert.equal(norm[0].value, 3);
    assert.match(norm[0].description, /ground telescopes/);

    const structured = extractBriefingMeters({
      pressure: {
        local: { label: "Untreated Fevers", pressure: 3, description: "Patients wait days for answers." },
        support: { label: "Market Panic", pressure: 2, description: "Rumors empty the trading floor." },
      },
    });
    assert.equal(structured.length, 2);
    assert.equal(structured[1].label, "Market Panic");
    assert.equal(structured[1].value, 2);
  });

  it("shows crisis meters only on the final beat of the walkthrough", () => {
    installDom();
    const root = fakeEl("vision-canvas-wrap");
    const listeners = [];
    root.addEventListener = (type, fn) => {
      if (type === "click") listeners.push(fn);
    };
    const mission = {
      id: "q-meters-final",
      place: "Survey Desk",
      briefMd: [
        "## The place",
        "",
        "Analysts missed a fast rock coming from the daytime sky.",
        "",
        "## What's in the way",
        "",
        "Ground telescopes cannot look near the sun.",
        "",
        "## The bigger problem",
        "",
        "City-killer asteroids can arrive with days of warning.",
        "",
        "## Your job",
        "",
        "Spot sunward asteroids weeks earlier so orbits can be checked.",
      ].join("\n"),
      pressure: {
        "Blind-Spot Rocks": 3,
        "Late Warnings": 2,
      },
      pressureDesc: {
        "Blind-Spot Rocks": "Objects approaching from near the sun go unseen.",
        "Late Warnings": "Short notice leaves no time for civil protection.",
      },
    };
    const snap = paintQuestBriefing(root, mission, { storage: memStore() });
    assert.equal(snap.beats.length, 4);
    assert.equal(snap.index, 0);
    const overlay = root.querySelector(".quest-briefing-overlay");
    assert.ok(overlay);
    assert.equal(overlay.innerHTML.includes("quest-briefing-meters"), false);

    // Jump straight to Beat 4 (index 3) via dot click
    const dotBtn = fakeEl("quest-briefing-dot");
    dotBtn.setAttribute("data-brief", "dot");
    dotBtn.setAttribute("data-brief-i", "3");
    root.contains = () => true;
    dotBtn.closest = () => dotBtn;
    listeners[0]({ target: dotBtn, preventDefault() {} });

    assert.equal(lastBriefingPaint().index, 3);
    assert.match(overlay.innerHTML, /quest-briefing-meters/);
    assert.match(overlay.innerHTML, /Blind-Spot Rocks/);
    assert.match(overlay.innerHTML, /3\/5/);
    assert.match(overlay.innerHTML, /Objects approaching from near the sun/);
  });
});
