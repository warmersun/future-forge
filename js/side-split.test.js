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
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  DEFAULT_RATIO,
  KEY_STEP,
  MIN_BOTTOM_PX,
  MIN_TOP_PX,
  SIDE_SPLIT_KEY,
  bindVisionSplit,
  clampSplitRatio,
  readSplitRatio,
  writeSplitRatio,
} from "./side-split.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("clampSplitRatio", () => {
  it("defaults and clamps to 15–85% when height is unknown", () => {
    assert.equal(clampSplitRatio(NaN, 0), DEFAULT_RATIO);
    assert.equal(clampSplitRatio(0.5, 0), 0.5);
    assert.equal(clampSplitRatio(0.01, 0), 0.15);
    assert.equal(clampSplitRatio(0.99, 0), 0.85);
  });

  it("keeps room for the image and the co-inventor", () => {
    const h = 400;
    const r = clampSplitRatio(0.5, h);
    assert.ok(r * h >= MIN_BOTTOM_PX - 1);
    assert.ok((1 - r) * h >= MIN_TOP_PX - 8);
    assert.ok(clampSplitRatio(0.95, h) * h <= h - MIN_TOP_PX);
    assert.ok(clampSplitRatio(0.05, h) * h >= MIN_BOTTOM_PX - 1);
  });

  it("shrinks mins when the stack is shorter than both floors", () => {
    const h = 220;
    const r = clampSplitRatio(0.5, h);
    assert.ok(r > 0 && r < 1);
    assert.ok(r * h > 40);
    assert.ok((1 - r) * h > 40);
  });
});

describe("split ratio storage", () => {
  it("round-trips a valid ratio and ignores junk", () => {
    const s = memoryStorage();
    assert.equal(readSplitRatio(s), DEFAULT_RATIO);
    writeSplitRatio(0.42, s);
    assert.equal(s.getItem(SIDE_SPLIT_KEY), "0.42");
    assert.equal(readSplitRatio(s), 0.42);
    s.setItem(SIDE_SPLIT_KEY, "nope");
    assert.equal(readSplitRatio(s), DEFAULT_RATIO);
  });
});

function fakeStack(doc) {
  const listeners = new Map();
  const handle = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener() {},
    setPointerCapture() {},
    setAttribute() {},
  };
  const stack = {
    dataset: {},
    clientHeight: 800,
    style: { setProperty() {} },
    classList: { add() {}, remove() {} },
    ownerDocument: doc,
    querySelector(sel) {
      return sel === ".vision-split-handle" ? handle : null;
    },
  };
  return { stack, listeners };
}

describe("workshop shared upper pane", () => {
  it("keeps co-inventor below all three tabs without resetting collapse", () => {
    const source = readFileSync(new URL("./game.js", import.meta.url), "utf8");
    const start = source.indexOf("function applyInventSidePanes()");
    const end = source.indexOf("function seedLearningVisionStill()", start);
    const panes = Object.fromEntries(["vision", "coinventor", "log", "aitrace"].map((id) => [
      `#side-${id}`,
      { hidden: false, classList: { add(name) { this[name] = true; } } },
    ]));
    const stack = {
      querySelector() { return null; },
      insertBefore(pane) { pane.parentElement = this; },
    };
    const classes = new Set(["is-co-collapsed"]);
    const panel = {
      classList: {
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      },
      querySelector() { return stack; },
      querySelectorAll() { return []; },
    };
    const state = {};
    const apply = runInNewContext(`(${source.slice(start, end)})`, {
      state,
      workshopTutorCallActive: () => false,
      visionPaneAway: () => false,
      isCoInventorTabMode: () => false,
      document: {
        querySelector: (selector) => selector.includes(".vision-panel") ? panel : panes[selector],
        dispatchEvent() {},
      },
      Event: class {},
    });
    for (const tab of ["vision", "log", "aitrace", "coinventor"]) {
      state.sideTab = tab;
      apply();
      assert.equal(stack.hidden, false);
      assert.equal(panes["#side-coinventor"].hidden, false);
      assert.ok(classes.has("is-co-collapsed"));
      assert.equal(classes.has("is-co-tabbed"), false);
      const shown = tab === "coinventor" ? "vision" : tab;
      for (const id of ["vision", "log", "aitrace"]) {
        assert.equal(panes[`#side-${id}`].hidden, id !== shown);
      }
    }
    for (const id of ["log", "aitrace"]) {
      assert.equal(panes[`#side-${id}`].parentElement, stack);
      assert.ok(panes[`#side-${id}`].classList["vision-stack-top"]);
    }
  });

  it("hides the co-inventor unless its own tab is selected on a short screen", () => {
    const source = readFileSync(new URL("./game.js", import.meta.url), "utf8");
    const start = source.indexOf("function applyInventSidePanes()");
    const end = source.indexOf("function seedLearningVisionStill()", start);
    const tabStart = source.indexOf("function setSideTab(tab)");
    const tabEnd = source.indexOf("/** Stay pinned", tabStart);
    const panes = Object.fromEntries(["vision", "coinventor", "log", "aitrace", "assessment"].map((id) => [
      `#side-${id}`,
      { hidden: false, classList: { add(name) { this[name] = true; } } },
    ]));
    const stack = {
      querySelector() { return null; },
      insertBefore(pane) { pane.parentElement = this; },
    };
    const classes = new Set(["is-co-collapsed"]);
    const panel = {
      classList: {
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      },
      querySelector() { return stack; },
      querySelectorAll() { return []; },
    };
    const state = {};
    let tutorCall = false;
    const { apply, setTab } = runInNewContext(`
      ${source.slice(start, end)}
      ${source.slice(tabStart, tabEnd)}
      ({ apply: applyInventSidePanes, setTab: setSideTab })
    `, {
      state,
      $: (selector) => selector === "#side-assessment" ? { scrollIntoView() {} } : null,
      $$: () => [],
      workshopTutorCallActive: () => tutorCall,
      visionPaneAway: () => false,
      assessmentPaneAway: () => false,
      isCoInventorTabMode: () => true,
      refreshCoachMarks() {},
      document: {
        querySelector: (selector) => selector.includes(".vision-panel") ? panel : panes[selector],
        dispatchEvent() {},
      },
      Event: class {},
    });
    for (const tab of ["vision", "log", "aitrace", "coinventor"]) {
      state.sideTab = tab;
      apply();
      assert.equal(stack.hidden, false);
      assert.ok(classes.has("is-co-tabbed"));
      assert.equal(classes.has("is-co-collapsed"), false);
      assert.equal(panes["#side-coinventor"].hidden, tab !== "coinventor");
      for (const id of ["vision", "log", "aitrace"]) {
        assert.equal(panes[`#side-${id}`].hidden, id !== tab);
      }
    }
    state.sideTab = "vision";
    tutorCall = true;
    apply();
    assert.equal(panes["#side-coinventor"].hidden, false);
    assert.equal(panes["#side-vision"].hidden, true);

    setTab("assessment");
    assert.equal(state.sideTab, "assessment");
    assert.equal(panes["#side-assessment"].hidden, false);
    assert.equal(panes["#side-coinventor"].hidden, false);
    assert.equal(classes.has("is-tutor-assessment"), true);

    tutorCall = false;
    apply();
    assert.equal(panes["#side-assessment"].hidden, false);
    assert.equal(panes["#side-coinventor"].hidden, true);
    assert.equal(classes.has("is-tutor-assessment"), false);
  });

  it("uncollapses co-inventor and switches cleanly to Log when Future vision is on a second screen (tall)", () => {
    const source = readFileSync(new URL("./game.js", import.meta.url), "utf8");
    const start = source.indexOf("function applyInventSidePanes()");
    const end = source.indexOf("function seedLearningVisionStill()", start);
    const panes = Object.fromEntries(["coinventor", "log", "aitrace"].map((id) => [
      `#side-${id}`,
      { hidden: false, classList: { add(name) { this[name] = true; } } },
    ]));
    const stack = {
      querySelector() { return null; },
      insertBefore(pane) { pane.parentElement = this; },
    };
    const classes = new Set(["is-co-collapsed"]);
    const panel = {
      classList: {
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      },
      querySelector() { return stack; },
      querySelectorAll() { return []; },
    };
    const state = { coInventorCollapsed: true, sideTab: "vision" };
    const apply = runInNewContext(`(${source.slice(start, end)})`, {
      state,
      workshopTutorCallActive: () => false,
      visionPaneAway: () => true,
      isCoInventorTabMode: () => false,
      document: {
        querySelector: (selector) => selector.includes(".vision-panel") ? panel : panes[selector],
        dispatchEvent() {},
      },
      Event: class {},
    });
    apply();
    assert.ok(classes.has("is-vision-away"));
    assert.equal(classes.has("is-co-collapsed"), false);
    assert.equal(panes["#side-coinventor"].hidden, false);
    assert.equal(panes["#side-log"].hidden, true);

    state.sideTab = "log";
    apply();
    assert.equal(classes.has("is-co-collapsed"), false);
    assert.equal(panes["#side-coinventor"].hidden, true);
    assert.equal(panes["#side-log"].hidden, false);
  });

  it("keeps Assessment tabbed when Future vision moves to a second screen on a short viewport", () => {
    const source = readFileSync(new URL("./game.js", import.meta.url), "utf8");
    const start = source.indexOf("function applyInventSidePanes()");
    const end = source.indexOf("function seedLearningVisionStill()", start);
    const panes = Object.fromEntries(["assessment", "coinventor", "log", "aitrace"].map((id) => [
      `#side-${id}`,
      { hidden: false, classList: { add(name) { this[name] = true; } } },
    ]));
    const stack = {
      querySelector() { return null; },
      insertBefore(pane) { pane.parentElement = this; },
    };
    const classes = new Set(["is-co-collapsed"]);
    const panel = {
      classList: {
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      },
      querySelector() { return stack; },
      querySelectorAll() { return []; },
    };
    const state = { coInventorCollapsed: true, sideTab: "assessment" };
    const apply = runInNewContext(`(${source.slice(start, end)})`, {
      state,
      workshopTutorCallActive: () => false,
      visionPaneAway: () => true,
      isCoInventorTabMode: () => true,
      document: {
        querySelector: (selector) => {
          if (selector.includes(".vision-panel")) return panel;
          if (selector === "#tab-assessment") return {};
          return panes[selector];
        },
        dispatchEvent() {},
      },
      Event: class {},
    });
    apply();
    assert.ok(classes.has("is-vision-away"));
    assert.ok(classes.has("is-co-tabbed"));
    assert.equal(classes.has("is-co-collapsed"), false);
    assert.equal(panes["#side-assessment"].hidden, false);
    assert.equal(panes["#side-coinventor"].hidden, true);
  });

  it("under decisionsApiOnly: shows #side-vision during quest briefing walk, then switches to #side-assessment", () => {
    const source = readFileSync(new URL("./game.js", import.meta.url), "utf8");
    const start = source.indexOf("function applyInventSidePanes()");
    const end = source.indexOf("\nfunction seedLearningVisionStill()", start);
    const makePane = (id) => ({ id, hidden: false, parentElement: null, classList: { add() {} } });
    const panes = {
      "#side-vision": makePane("side-vision"),
      "#side-coinventor": makePane("side-coinventor"),
      "#side-aitrace": makePane("side-aitrace"),
      "#side-log": makePane("side-log"),
      "#side-assessment": makePane("side-assessment"),
    };
    const handle = { hidden: false };
    const stack = { hidden: false, insertBefore(node) { node.parentElement = stack; }, querySelector: () => handle };
    const panel = {
      classList: { add() {}, remove() {}, toggle() {} },
      querySelector: (s) => (s === ".vision-co-stack" ? stack : s === ".vision-split-handle" ? handle : null),
      querySelectorAll: () => [],
    };
    const bodyClasses = new Set(["is-quest-briefing"]);
    const state = { sideTab: "assessment", developer: false };
    const apply = runInNewContext(`(${source.slice(start, end)})`, {
      GAME: { decisionsApiOnly: true },
      state,
      $$: () => [],
      document: {
        body: { classList: { contains: (c) => bodyClasses.has(c) } },
        querySelector: (selector) => {
          if (selector.includes(".vision-panel")) return panel;
          if (selector === "#vision-root.is-briefing") return bodyClasses.has("is-quest-briefing") ? {} : null;
          return panes[selector] || null;
        },
        dispatchEvent() {},
      },
      Event: class {},
    });

    // During briefing walk: #side-vision (briefing overlay host) must be visible, #side-assessment hidden
    apply();
    assert.equal(panes["#side-vision"].hidden, false);
    assert.equal(panes["#side-assessment"].hidden, true);
    assert.equal(panes["#side-coinventor"].hidden, true);

    // After clicking Start inventing: #side-vision hidden, #side-assessment visible
    bodyClasses.delete("is-quest-briefing");
    apply();
    assert.equal(panes["#side-vision"].hidden, true);
    assert.equal(panes["#side-assessment"].hidden, false);
    assert.equal(panes["#side-coinventor"].hidden, true);
  });
});

describe("bindVisionSplit shared ratio", () => {
  it("arrow keys on a second handle continue from the saved ratio", () => {
    const storage = memoryStorage();
    const stacks = [];
    const doc = {
      querySelectorAll() {
        return stacks.map((s) => s.stack);
      },
    };
    const a = fakeStack(doc);
    const b = fakeStack(doc);
    stacks.push(a, b);
    bindVisionSplit(a.stack, { storage });
    bindVisionSplit(b.stack, { storage });
    a.listeners.get("keydown")({ key: "ArrowUp", preventDefault() {} });
    const afterFirst = readSplitRatio(storage);
    assert.ok(Math.abs(afterFirst - (DEFAULT_RATIO + KEY_STEP)) < 1e-9);
    b.listeners.get("keydown")({ key: "ArrowUp", preventDefault() {} });
    assert.ok(Math.abs(readSplitRatio(storage) - (DEFAULT_RATIO + KEY_STEP * 2)) < 1e-9);
  });
});

describe("workshop right-hand side panel CSS", () => {
  const css = readFileSync(new URL("../css/styles.css", import.meta.url), "utf8");

  it("keeps desktop ontology-board workshop-layout as a 2-column grid when pinned", () => {
    assert.match(
      css,
      /body\.ontology-board:not\(\.is-quest-briefing\)\s+\.workshop-layout,\s*body\.ontology-board:not\(\.is-quest-briefing\)\s+\.workshop-layout\.is-tech-collapsed\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*74fr\)\s+minmax\(240px,\s*26fr\);[^}]*grid-template-areas:\s*"invent vision";[^}]*\}/
    );
  });

  it("defines --vision-dock-width and single-column grid when the right-hand panel is collapsed", () => {
    assert.match(
      css,
      /body\.ontology-board:not\(\.is-quest-briefing\)\s+\.workshop-layout\.is-vision-collapsed,\s*body\.ontology-board:not\(\.is-quest-briefing\)\s+\.workshop-layout\.is-tech-collapsed\.is-vision-collapsed\s*\{[^}]*--vision-dock-width:\s*min\(max\(36vw,\s*28rem\),\s*calc\(100%\s*-\s*2\.5rem\)\);[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);[^}]*grid-template-areas:\s*"invent";[^}]*overflow-x:\s*clip;[^}]*\}/
    );
  });

  it("keeps the <=1024px stacked workshop-layout grid rule intact", () => {
    assert.match(
      css,
      /@media\s*\(max-width:\s*1024px\)\s*\{[\s\S]*?body\.ontology-board:not\(\.is-quest-briefing\)\s+\.workshop-layout\.is-tech-collapsed\.is-vision-collapsed\s*\{[^}]*grid-template-areas:\s*"invent"\s+"vision";[^}]*\}/
    );
  });

  it("has no dangling selector commas before blank lines in styles.css", () => {
    const dangling = [];
    const lines = css.split(/\r?\n/);
    for (let i = 0; i < lines.length - 1; i++) {
      if (lines[i].trimEnd().endsWith(",") && lines[i + 1].trim() === "") {
        dangling.push(`${i + 1}: ${lines[i].trim()}`);
      }
    }
    assert.deepEqual(dangling, []);
  });
});
