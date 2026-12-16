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
  isLearningMission,
  isSponsoredMission,
  isModuleEntry,
  isLearningEntry,
  isSponsoredEntry,
  isPersonalEntry,
  isLibraryCatalogSource,
  isLibraryCatalogEntry,
  catalogNeedsAccount,
  catalogAccessKind,
  catalogGroupAccessKinds,
  CATALOG_ACCESS_CHIPS,
  partitionCatalogQuests,
  groupLearningModules,
  catalogTopLevel,
  newestCatalogCards,
  catalogHubCounts,
  lockedCatalogHubEntry,
  sameModuleLessonOffer,
} from "./quest-catalog.js";

function lesson(over = {}) {
  const id = over.id || "lesson-1";
  return {
    id,
    kind: "quest",
    title: over.title || "Lesson",
    summary: over.summary || "Invent a thing.",
    mission: {
      id,
      isLearningModule: true,
      module: over.module || "Same-day dollars",
      lesson: over.lesson || 1,
      totalLessons: over.totalLessons || 4,
      sponsorName: over.sponsorName,
      title: over.title || "Lesson",
      summary: over.summary || "Invent a thing.",
    },
    ...over,
  };
}

function wrapper(over = {}) {
  return {
    id: "module-same-day-dollars",
    kind: "module",
    title: "Same-day dollars at the market",
    summary: "Invent local dollar uses at Mira’s stall.",
    module: "Same-day dollars",
    lessons: [
      "lesson-1",
      "lesson-2",
      "lesson-3",
      "lesson-4",
    ],
    totalLessons: 4,
    overviewMd: "## Path\n\nFour invent jobs.",
    coverImageUrl: "assets/quests/base-onchain-dollars/l1-place-1.png",
    sponsorName: "Base",
    mission: null,
    ...over,
  };
}

describe("quest-catalog", () => {
  it("classifies learning, sponsored, and module entries", () => {
    assert.equal(isLearningMission({ isLearningModule: true }), true);
    assert.equal(isSponsoredMission({ sponsorName: "Base" }), true);
    assert.equal(isModuleEntry(wrapper()), true);
    assert.equal(isLearningEntry(wrapper()), true);
    assert.equal(isSponsoredEntry(wrapper()), true);
    assert.equal(isSponsoredEntry(lesson({ sponsorName: "Base" })), true);
    assert.equal(isLearningEntry(lesson()), true);
  });

  it("includes sponsored learning in both filters", () => {
    const sponsoredLesson = lesson({ id: "s1", sponsorName: "Base" });
    const unsponsored = lesson({
      id: "u1",
      module: "Sensors",
      sponsorName: undefined,
    });
    delete unsponsored.mission.sponsorName;
    const standalone = {
      id: "q1",
      kind: "quest",
      mission: { id: "q1", sponsorName: "Acme" },
    };
    const parts = partitionCatalogQuests({
      remote: [sponsoredLesson, unsponsored, standalone, wrapper()],
      local: [lesson({ id: "local-1" })],
      imported: [],
    });
    assert.equal(parts.sponsored.some((e) => e.id === "s1"), true);
    assert.equal(parts.sponsored.some((e) => e.id === "module-same-day-dollars"), true);
    assert.equal(parts.learning.some((e) => e.id === "s1"), true);
    assert.equal(parts.learning.some((e) => e.id === "u1"), true);
    assert.equal(parts.library.some((e) => e.id === "local-1"), true);
  });

  it("keeps all remote cards, even without a tag, and isolates local and imported Quests", () => {
    const id = "companion-maras-robot-shift";
    const packageRef = { packageId: "loose-quest", questId: id, revision: `sha256:${"a".repeat(64)}` };
    const mara = lockedCatalogHubEntry({
      id, gated: false, access: "open", packageRef,
      companion: { medium: "podcast", move: "prediction" },
    }, "remote");
    assert.equal(mara.gated, false);
    assert.equal(catalogNeedsAccount(mara, { clerkReady: true }), false);
    assert.deepEqual(mara.packageRef, packageRef);
    const plain = { id: "plain", mission: { id: "plain" } };
    const disk = { ...mara, source: "hosted" };
    const imported = lesson({ id: "import", sponsorName: "Base" });
    const parts = partitionCatalogQuests({ remote: [plain, mara], local: [disk], imported: [imported] });
    assert.deepEqual(parts.remote, [plain, mara]);
    assert.deepEqual(parts.companions, [mara]);
    assert.deepEqual(parts.learning, []);
    assert.deepEqual(parts.sponsored, []);
    assert.deepEqual(parts.library, [disk, imported]);
    assert.deepEqual(parts.all, [plain, mara, disk, imported]);
    assert.deepEqual(catalogHubCounts(parts), { remote: 2, library: 2 });
  });

  it("interleaves modules with standalone cards by latest addition, preserving lesson order", () => {
    const w = wrapper({ lessons: ["first", "second"], totalLessons: 2 });
    const first = lesson({ id: "first", lesson: 1, totalLessons: 2 });
    const second = lesson({ id: "second", lesson: 2, totalLessons: 2 });
    first.mission.companion = { move: "prediction" };
    const older = { id: "older", mission: {} };
    const latest = { id: "latest", companion: { medium: "podcast" } };
    const remote = [w, first, older, second, latest];
    const parts = partitionCatalogQuests({ remote });
    const cards = (pool) => newestCatalogCards(pool, catalogTopLevel(pool).groups);
    const order = (pool) => cards(pool).map(({ group, entry }) => group?.wrapper.id || entry.id);
    assert.deepEqual(order(parts.remote), [latest.id, w.id, older.id]);
    assert.deepEqual(order(parts.companions), [latest.id, w.id]);
    assert.deepEqual(order(parts.sponsored), [w.id]);
    assert.deepEqual(order(parts.learning), [w.id]);
    assert.deepEqual(cards(parts.companions)[1].group.entries, [first, second]);
    assert.deepEqual(remote, [w, first, older, second, latest]);
  });

  it("does not merge unrelated lessons without a module or transfer their tags", () => {
    const one = { id: "one", isLearningModule: true, sponsorName: "Base" };
    const two = { id: "two", isLearningModule: true, companion: { medium: "video" } };
    const parts = partitionCatalogQuests({ remote: [one, two] });
    assert.deepEqual(parts.companions, [two]);
    assert.deepEqual(parts.sponsored, [one]);
    assert.deepEqual(catalogTopLevel(parts.learning).standalone, [one, two]);
  });

  it("groups lessons and attaches a wrapper for summary + order", () => {
    const lessons = [
      lesson({ id: "lesson-3", lesson: 3 }),
      lesson({ id: "lesson-1", lesson: 1, summary: "Payout job." }),
      lesson({ id: "lesson-2", lesson: 2 }),
      lesson({ id: "lesson-4", lesson: 4 }),
    ];
    const groups = groupLearningModules([...lessons, wrapper()]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].wrapper.id, "module-same-day-dollars");
    assert.equal(groups[0].summary, "Invent local dollar uses at Mira’s stall.");
    assert.deepEqual(
      groups[0].entries.map((e) => e.id),
      ["lesson-1", "lesson-2", "lesson-3", "lesson-4"]
    );
  });

  it("groups by title without a wrapper and synthesizes summary", () => {
    const groups = groupLearningModules([
      lesson({ id: "a", lesson: 2, summary: "Second." }),
      lesson({ id: "b", lesson: 1, summary: "First job." }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].wrapper, null);
    assert.equal(groups[0].entries[0].id, "b");
    assert.equal(groups[0].summary, "First job.");
  });

  it("catalogTopLevel treats 2+ lessons as a module; a single lesson stays a card", () => {
    const many = catalogTopLevel([
      lesson({ id: "a", lesson: 1 }),
      lesson({ id: "b", lesson: 2 }),
    ]);
    assert.equal(many.groups.length, 1);
    assert.equal(many.standalone.length, 0);

    const one = catalogTopLevel([
      lesson({
        id: "solo",
        lesson: 1,
        totalLessons: 1,
        module: "Solo path",
      }),
    ]);
    assert.equal(one.groups.length, 0);
    assert.equal(one.standalone.length, 1);

    const wrappedOne = catalogTopLevel([
      lesson({ id: "lesson-1", lesson: 1, totalLessons: 1 }),
      wrapper({
        lessons: ["lesson-1"],
        totalLessons: 1,
      }),
    ]);
    assert.equal(wrappedOne.groups.length, 1);
  });

  it("hub counts modules as one, not each nested lesson", () => {
    const parts = partitionCatalogQuests({
      remote: [
        wrapper(),
        lesson({ id: "lesson-1", lesson: 1, sponsorName: "Base" }),
        lesson({ id: "lesson-2", lesson: 2, sponsorName: "Base" }),
        lesson({ id: "lesson-3", lesson: 3, sponsorName: "Base" }),
        lesson({ id: "lesson-4", lesson: 4, sponsorName: "Base" }),
        { id: "spot", kind: "quest", mission: { id: "spot", sponsorName: "Acme" } },
      ],
      local: [],
      imported: [],
    });
    const counts = catalogHubCounts(parts);
    assert.equal(counts.remote, 2);
    assert.equal(parts.learning.length, 5);
  });

  it("mpPick does not hide learning tiles from hub counts", () => {
    const unsponsored = lesson({
      id: "u1",
      module: "Sensors",
      sponsorName: undefined,
    });
    delete unsponsored.mission.sponsorName;
    const hostedLearn = lesson({ id: "local-learn", source: "hosted" });
    hostedLearn.source = "hosted";
    const parts = partitionCatalogQuests({
      remote: [
        wrapper(),
        lesson({ id: "lesson-1", lesson: 1, sponsorName: "Base" }),
        lesson({ id: "lesson-2", lesson: 2, sponsorName: "Base" }),
        unsponsored,
        { id: "spot", kind: "quest", mission: { id: "spot", sponsorName: "Acme" } },
      ],
      local: [hostedLearn],
      imported: [],
    });
    const solo = catalogHubCounts(parts);
    const mp = catalogHubCounts(parts, { mpPick: true });
    assert.deepEqual(mp, solo);
    assert.equal(mp.remote, 3);
    assert.equal(parts.learning.length, 4);
    assert.equal(parts.sponsored.length, 4);
    assert.equal(mp.library, 1);
  });

  it("classifies the group as Sponsored if only the wrapper is sponsored", () => {
    const lessons = [
      lesson({ id: "lesson-1", lesson: 1 }),
      lesson({ id: "lesson-2", lesson: 2 }),
    ];
    delete lessons[0].mission.sponsorName;
    delete lessons[1].mission.sponsorName;
    const parts = partitionCatalogQuests({
      remote: [wrapper({ lessons: ["lesson-1", "lesson-2"], totalLessons: 2 }), ...lessons],
      local: [],
      imported: [],
    });
    assert.equal(parts.sponsored.some((e) => e.id === "module-same-day-dollars"), true);
    assert.equal(parts.sponsored.some((e) => e.id === "lesson-1"), true);
    assert.equal(parts.sponsored.some((e) => e.id === "lesson-2"), true);
    assert.equal(parts.learning.length, 3);
    assert.equal(catalogHubCounts(parts).remote, 1);
  });

  it("classifies the group as Sponsored if only a lesson is sponsored", () => {
    const w = wrapper({ sponsorName: "" });
    delete w.sponsorName;
    const parts = partitionCatalogQuests({
      remote: [
        w,
        lesson({ id: "lesson-1", lesson: 1, sponsorName: "Base" }),
        lesson({ id: "lesson-2", lesson: 2 }),
      ],
      local: [],
      imported: [],
    });
    assert.equal(parts.sponsored.some((e) => e.id === "module-same-day-dollars"), true);
    assert.equal(parts.sponsored.some((e) => e.id === "lesson-2"), true);
    assert.equal(parts.learning.length, 3);
  });

  it("attaches lessons by wrapper lessons[] even when module titles differ", () => {
    const groups = groupLearningModules([
      wrapper({
        module: "Same-day dollars at the market",
        lessons: ["lesson-1", "lesson-2"],
      }),
      lesson({ id: "lesson-1", module: "Other title", lesson: 1 }),
      lesson({ id: "lesson-2", module: "Other title", lesson: 2 }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].key, "Same-day dollars at the market");
    assert.deepEqual(
      groups[0].entries.map((e) => e.id),
      ["lesson-1", "lesson-2"]
    );
  });

  it("resolves wrapper lesson ids through slugId", () => {
    const groups = groupLearningModules([
      wrapper({
        lessons: ["Spotlight Crypto Saltpier Payout 2026"],
        totalLessons: 1,
      }),
      lesson({
        id: "spotlight-crypto-saltpier-payout-2026",
        lesson: 1,
        totalLessons: 1,
      }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].entries.length, 1);
    assert.equal(groups[0].entries[0].id, "spotlight-crypto-saltpier-payout-2026");
  });

  it("keeps a wrapper with zero resolvable lessons as an empty module", () => {
    const groups = groupLearningModules([
      wrapper({ lessons: ["missing-id"], totalLessons: 4 }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].wrapper.id, "module-same-day-dollars");
    assert.equal(groups[0].entries.length, 0);
    const top = catalogTopLevel(groups[0].wrapper ? [groups[0].wrapper] : []);
    assert.equal(top.groups.length, 1);
    assert.equal(top.groups[0].entries.length, 0);
  });
});

describe("catalog access chips", () => {
  it("labels open, account, and billing paid", () => {
    assert.equal(catalogAccessKind({ access: "open" }), "open");
    assert.equal(catalogAccessKind({ mission: { access: "account" } }), "account");
    assert.equal(catalogAccessKind({ tile: { access: "paid" } }), "paid");
    assert.equal(CATALOG_ACCESS_CHIPS.paid.label, "Paid");
    assert.equal(CATALOG_ACCESS_CHIPS.account.label, "Account");
    assert.equal(CATALOG_ACCESS_CHIPS.open.label, "Free");
  });

  it("treats a waived paid tile and an unlabeled lesson as sign-in", () => {
    assert.equal(
      catalogAccessKind({ access: "paid", sponsorName: "Acme" }),
      "account"
    );
    assert.equal(
      catalogAccessKind({ access: "paid", entitlement: "catalog.free" }),
      "account"
    );
    assert.equal(
      catalogAccessKind({ isLearningModule: true, lesson: 1 }),
      "account"
    );
    assert.equal(catalogAccessKind({ source: "hosted", kind: "quest" }), "open");
    assert.equal(catalogAccessKind({ source: "remote", kind: "quest" }), "open");
  });

  it("lists each distinct level on a module, in Free, Sign in, Paid order", () => {
    const group = {
      entries: [
        { access: "paid" },
        { access: "open" },
        { access: "paid", sponsorName: "Acme" },
        { access: "open" },
      ],
      wrapper: { kind: "module" },
    };
    assert.deepEqual(catalogGroupAccessKinds(group), ["open", "account", "paid"]);
    assert.deepEqual(
      catalogGroupAccessKinds({ entries: [], wrapper: { kind: "module" } }),
      ["account"]
    );
  });
});

describe("catalogNeedsAccount / Library source", () => {
  it("treats hosted and imported as Library", () => {
    assert.equal(isLibraryCatalogSource("hosted"), true);
    assert.equal(isLibraryCatalogSource("imported"), true);
    assert.equal(isLibraryCatalogSource("remote"), false);
    assert.equal(isLibraryCatalogEntry({ source: "hosted" }), true);
    assert.equal(isLibraryCatalogEntry({ mission: { source: "imported" } }), true);
    assert.equal(isLibraryCatalogEntry({ source: "remote" }), false);
  });

  it("never requires an account for Library learning tiles", () => {
    const hosted = lesson({
      id: "hearthline",
      source: "hosted",
      access: "account",
      isLearningModule: true,
    });
    hosted.mission.access = "account";
    const imported = lesson({
      id: "import-1",
      source: "imported",
      access: "account",
    });
    imported.mission.source = "imported";
    imported.mission.access = "account";
    assert.equal(catalogNeedsAccount(hosted, { clerkReady: true }), false);
    assert.equal(catalogNeedsAccount(imported, { clerkReady: true }), false);
  });

  it("offers the same module after a learning lesson", () => {
    const lessons = [1, 2, 3, 4].map((n) =>
      lesson({ id: `lesson-${n}`, lesson: n, title: `Lesson ${n}` })
    );
    const groups = groupLearningModules([wrapper(), ...lessons]);
    const offer = sameModuleLessonOffer(lessons[0].mission, groups);
    assert.equal(offer.module, "Same-day dollars");
    assert.equal(offer.moduleKey, "Same-day dollars");
    assert.equal(offer.hasLaterLesson, true);
    assert.equal(offer.nextId, "lesson-2");
    assert.equal(offer.nextTitle, "Lesson 2");

    const last = sameModuleLessonOffer(lessons[3].mission, groups);
    assert.equal(last.hasLaterLesson, false);
    assert.equal(last.nextId, "");

    assert.equal(sameModuleLessonOffer({ title: "Theme quest" }, groups), null);

    const solo = lesson({
      id: "only",
      module: "One-off",
      lesson: 1,
      totalLessons: 1,
    });
    assert.equal(
      sameModuleLessonOffer(solo.mission, groupLearningModules([solo])),
      null
    );

    const offline = sameModuleLessonOffer(
      lesson({ id: "lesson-1", lesson: 1, totalLessons: 4 }).mission,
      []
    );
    assert.equal(offline.hasLaterLesson, true);
    assert.equal(offline.moduleKey, "Same-day dollars");
    assert.equal(offline.nextId, "");
  });

  it("skips solved later lessons when choosing the next one", () => {
    const lessons = [1, 2, 3].map((n) =>
      lesson({ id: `lesson-${n}`, lesson: n, title: `Lesson ${n}` })
    );
    const groups = groupLearningModules(lessons);
    const offer = sameModuleLessonOffer(lessons[0].mission, groups, {
      solvedIds: new Set(["lesson-1", "lesson-2"]),
    });
    assert.equal(offer.nextId, "lesson-3");
    assert.equal(offer.nextTitle, "Lesson 3");
  });

  it("orders locked cards by lesson and offers the next one", () => {
    const cards = [3, 1, 2].map((n) => ({
      id: `lesson-${n}`,
      title: `Lesson ${n}`,
      gated: true,
      access: "account",
      isLearningModule: true,
      module: "Same-day dollars",
      lesson: n,
      totalLessons: 3,
      source: "remote",
    }));
    const groups = groupLearningModules(cards);
    assert.deepEqual(
      groups[0].entries.map((e) => e.id),
      ["lesson-1", "lesson-2", "lesson-3"]
    );
    assert.equal(groups[0].totalLessons, 3);
    const offer = sameModuleLessonOffer(
      {
        id: "lesson-1",
        isLearningModule: true,
        module: "Same-day dollars",
        lesson: 1,
        totalLessons: 3,
      },
      groups
    );
    assert.equal(offer.nextId, "lesson-2");
    assert.equal(offer.nextTitle, "Lesson 2");
  });

  it("keeps a locked card as a hub entry without a mission body", () => {
    const entry = lockedCatalogHubEntry(
      {
        id: "lesson-2",
        title: "Lesson 2",
        summary: "The stall closed.",
        gated: true,
        access: "account",
        isLearningModule: true,
        module: "Same-day dollars",
        lesson: 2,
        totalLessons: 4,
        globalId: "payments",
        place: "Harbor market",
        source: "remote",
        tile: { aiTutorContext: "SECRET" },
      },
      "remote"
    );
    assert.equal(entry.mission, null);
    assert.equal(entry.gated, true);
    assert.equal(entry.lesson, 2);
    assert.equal(entry.globalId, "payments");
    assert.equal(entry.place, "Harbor market");
    assert.equal(JSON.stringify(entry).includes("SECRET"), false);
    assert.equal(lockedCatalogHubEntry({ id: "plain", title: "Open" }, "remote"), null);
  });

  it("groups a gated lesson card that has no mission body", () => {
    const card = {
      id: "lesson-2",
      title: "Lesson 2",
      gated: true,
      access: "account",
      isLearningModule: true,
      module: "Same-day dollars",
      lesson: 2,
      source: "remote",
    };
    assert.equal(isLearningEntry(card), true);
    const groups = groupLearningModules([wrapper(), card]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].entries.length, 1);
    assert.equal(groups[0].entries[0].mission, undefined);
  });

  it("locks remote learning when Clerk is ready", () => {
    const remote = lesson({ id: "remote-1", source: "remote" });
    remote.mission.source = "remote";
    assert.equal(catalogNeedsAccount(remote, { clerkReady: true }), true);
    assert.equal(catalogNeedsAccount(remote, { clerkReady: false }), false);
    const openRemote = lesson({ id: "open-r", source: "remote", access: "open" });
    openRemote.mission.source = "remote";
    openRemote.mission.access = "open";
    assert.equal(catalogNeedsAccount(openRemote, { clerkReady: true }), false);
  });
});

describe("personal partition", () => {
  it("selects personal quests from the card, mission, or tile and leaves world quests out", () => {
    const onCard = { id: "card", focus: "personal", title: "Night desk" };
    const onMission = { id: "mission", mission: { id: "mission", focus: "personal" } };
    const onTile = { id: "tile", tile: { focus: "personal", mission: { focus: "personal" } } };
    const world = { id: "world", mission: { id: "world", focus: "world" } };
    const omitted = { id: "plain", mission: { id: "plain" } };
    const localPersonal = {
      id: "local-personal",
      source: "hosted",
      mission: { id: "local-personal", focus: "personal" },
    };
    assert.equal(isPersonalEntry(onCard), true);
    assert.equal(isPersonalEntry(onMission), true);
    assert.equal(isPersonalEntry(onTile), true);
    assert.equal(isPersonalEntry(world), false);
    assert.equal(isPersonalEntry(omitted), false);
    const parts = partitionCatalogQuests({
      remote: [onCard, onMission, onTile, world, omitted],
      local: [localPersonal],
    });
    assert.deepEqual(
      parts.personal.map((e) => e.id),
      ["card", "mission", "tile"]
    );
    assert.equal(parts.remote.some((e) => e.id === "world"), true);
    assert.equal(parts.library.some((e) => e.id === "local-personal"), true);
  });

  it("keeps a personal flag on a gated card and does not pull in a world sibling", () => {
    const personal = lockedCatalogHubEntry(
      {
        id: "harbor-desk",
        title: "Harbor desk",
        summary: "One person's night shift.",
        access: "open",
        focus: "personal",
        source: "remote",
        character: { name: "Secret Name" },
        tile: { focus: "personal", character: { name: "Secret Name" } },
      },
      "remote"
    );
    assert.equal(personal.focus, "personal");
    assert.equal(personal.mission, null);
    assert.equal(JSON.stringify(personal).includes("Secret Name"), false);
    const sibling = lesson({ id: "lesson-9", module: "Harbor desk" });
    const parts = partitionCatalogQuests({ remote: [personal, sibling] });
    assert.deepEqual(parts.personal.map((e) => e.id), ["harbor-desk"]);
    assert.equal(parts.learning.some((e) => e.id === "lesson-9"), true);
  });
});

describe("companion partition", () => {
  it("stays out of Sponsored unless sponsorName is set", () => {
    const companion = {
      id: "kiln",
      title: "Night shift",
      source: "remote",
      mission: { id: "kiln", title: "Night shift", companion: { move: "opinion" } },
    };
    const sponsored = {
      ...companion,
      id: "paid-kiln",
      sponsorName: "Acme",
      mission: { ...companion.mission, id: "paid-kiln", sponsorName: "Acme" },
    };
    const parts = partitionCatalogQuests({
      remote: [companion, sponsored],
      local: [],
      imported: [],
    });
    assert.equal(parts.sponsored.some((e) => e.id === "kiln"), false);
    assert.equal(parts.sponsored.some((e) => e.id === "paid-kiln"), true);
  });
});
