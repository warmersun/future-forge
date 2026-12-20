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
import { slimMissionForContinue, snapshotForWire, resolvePackageContinueMission } from "./continue.js";
import { parseRunStateBody, RUN_STATE_MAX_BYTES } from "../server/run-state.mjs";
import { prepareRunWorld } from "../sim/run-world.js";
import { boardForWire, createEmptyBoard, isBoardEntryPlaced } from "../board/board-state.js";
import { isPathwayBoard, migrateToPathwayBoard, projectToTiles } from "../board/pathway-model.js";
import { restoreAuthoredConsiderations } from "../authored-considerations.js";
import { cloneConsiderations } from "../sim/considerations.js";
import * as continueModule from "./continue.js";
import fs from "node:fs";

const ref = { packageId: "package-a", questId: "quest-a", revision: `sha256:${"ab".repeat(32)}` };
const bank = {
  schema: "future-forge.predictions/v2", id: "bank-a", title: "Synthetic calendar",
  predictions: [{ id: "test-row", year: 2026, headline: "Synthetic", detail: "Not a real prediction." }],
};
const legacyTile = JSON.parse(fs.readFileSync(new URL("../../test/fixtures/quests/companion-moonshots-304.json", import.meta.url), "utf8"));
const legacyBank = JSON.parse(fs.readFileSync(new URL("../../test/fixtures/predictions/companion-dock-test.json", import.meta.url), "utf8"));

describe("legacy Continue recovery", () => {
  it("blocks invalid/missing banks and malformed saved companions before applying progress", () => {
    const live = { cloudRunId: "live", year: 2026, pathwayBoard: { tiles: {} } };
    const malformed = { exploration: { premise: { mode: "assumed", bankId: legacyBank.id } } };
    for (const [companion, predictionsBank] of [
      [legacyTile.companion, undefined], [legacyTile.companion, false],
      [legacyTile.companion, {}], [legacyTile.companion, { ...legacyBank, id: "other" }],
      [legacyTile.companion, { ...legacyBank, trends: [], predictions: [] }],
      [legacyTile.companion, { ...legacyBank, schema: "future-forge.predictions/v1" }], [malformed, legacyBank],
    ]) {
      const snapshot = { questId: legacyTile.id, runId: "saved", year: 2030, board: { tiles: { saved: {} } },
        play: { mission: { id: legacyTile.id, access: "account", companion }, predictionsBank, reflection: "Preserve me" } };
      const before = structuredClone(snapshot);
      const next = continueModule.applyContinueSnapshot(live, snapshot);
      assert.equal(next.error, "legacy_world_unresolved");
      assert.match(next.message, /preserve|export/i);
      assert.equal(next.cloudRunId, live.cloudRunId);
      assert.equal(next.pathwayBoard, live.pathwayBoard);
      assert.equal(next.year, live.year);
      assert.equal(next.skipSeed, false);
      assert.deepEqual(snapshot, before);
    }
  });

  it("preflights the raw saved companion rather than a replacement catalog companion", () => {
    const snapshot = { questId: legacyTile.id, play: { mission: { id: legacyTile.id, access: "account",
      companion: { exploration: { premise: { mode: "assumed", bankId: legacyBank.id } } } }, predictionsBank: legacyBank } };
    const result = continueModule.validateContinueWorld(snapshot, { id: legacyTile.id });
    assert.equal(result.error, "legacy_world_unresolved");
  });

  it("keeps failure markers through browser wire projection and refuses old error codes", () => {
    for (const error of ["saved_bank_missing", "saved_bank_invalid", "bank_invalid", "bank_too_large", "missing_row", "bank_mismatch", "legacy_world_unresolved"]) {
      const snapshot = { questId: "legacy", play: { mission: { id: "legacy", predictionsBankError: error } } };
      const wire = snapshotForWire(snapshot);
      assert.equal(wire.play.mission.predictionsBankError, error);
      const next = continueModule.applyContinueSnapshot({}, wire);
      assert.equal(next.error, "legacy_world_unresolved");
    }
  });

  it("never falls through an explicitly empty saved bank to a second copy", () => {
    const saved = { id: legacyTile.id, access: "account", companion: legacyTile.companion };
    for (const predictionsBank of [null, false, "", {}]) {
      const result = continueModule.validateContinueWorld({ questId: saved.id,
        play: { mission: saved, predictionsBank }, predictionsBank: legacyBank });
      assert.equal(result.error, "legacy_world_unresolved");
    }
    assert.equal(continueModule.validateContinueWorld({ questId: saved.id }, saved).error, "legacy_world_unresolved");
  });

  it("browser Continue stops before catalog refresh/start and leaves the bad snapshot intact", async () => {
    const source = fs.readFileSync(new URL("../game.js", import.meta.url), "utf8");
    const handler = source.slice(source.indexOf("let continueInFlight = false;"), source.indexOf("async function syncCloudPins()"));
    const snapshot = { questId: legacyTile.id, play: { mission: { id: legacyTile.id, access: "account", companion: legacyTile.companion } } };
    const state = { cloudContinue: snapshot, hostedQuestsLoaded: false };
    const messages = [];
    const unexpected = () => { assert.fail("invalid save reached catalog or start"); };
    const run = new Function("state", "$", "flashToast", "validateContinueWorld", "refreshHostedQuests", "resolveContinueMission", "startMission",
      `${handler}; return continueCloudRun;`)(state, () => ({}), (s) => messages.push(s), continueModule.validateContinueWorld, unexpected, unexpected, unexpected);
    await run();
    assert.equal(state.cloudContinue, snapshot);
    assert.match(messages[0], /preserve|export/i);
  });

  it("browser GET failure displays recovery guidance without clearing a cached save", async () => {
    const source = fs.readFileSync(new URL("../game.js", import.meta.url), "utf8");
    const handler = source.slice(source.indexOf("async function maybeOfferContinue()"), source.indexOf("function overlayContinueCompanion("));
    const state = { cloudContinue: { questId: "keep-this-save" } };
    const saved = state.cloudContinue;
    const messages = [];
    const run = new Function("state", "$", "isClerkSignedIn", "apiFetch", "flashToast", "legacyWorldUnresolved",
      `${handler}; return maybeOfferContinue;`)(state, () => ({}), () => true,
      async () => ({ ok: false, status: 409, json: async () => ({ error: "legacy_world_unresolved" }) }),
      (s) => messages.push(s), () => ({ message: "Preserve or export the save for recovery." }));
    await run();
    assert.equal(state.cloudContinue, saved);
    assert.match(messages[0], /preserve|export/i);
  });

  it("restores the exact valid legacy bank and reflection without changing the original", () => {
    const snapshot = { questId: legacyTile.id, play: { mission: { id: legacyTile.id, access: "account", companion: legacyTile.companion },
      predictionsBank: legacyBank, reflection: "My private observation" } };
    const checked = continueModule.validateContinueWorld(snapshot);
    assert.equal(checked.ok, true);
    assert.equal(checked.world.trust, "legacy");
    assert.equal(checked.world.bank.id, legacyBank.id);
    assert.notEqual(checked.world.bank, legacyBank);
    assert.equal(continueModule.applyContinueSnapshot({}, snapshot).play.reflection, "My private observation");
  });
});

describe("Continue pathway board and Considerations", () => {
  const source = fs.readFileSync(new URL("../game.js", import.meta.url), "utf8");
  const helpers = source.slice(source.indexOf("const PATHWAY_MIRROR_PREFIX"), source.indexOf("async function maybeOfferContinue()"));
  const activeIds = source.slice(source.indexOf("function activeConsiderationIds()"), source.indexOf("function syncConsiderationsToBoard("));
  const start = source.indexOf("closeConsiderationsModal({ force: true });", source.indexOf("function startMission("));
  const restore = source.slice(start, source.indexOf("resetWorkshopScroll();", start));
  const records = (...ids) => ids.map((entryId) => ({ entryId, headline: `News ${entryId}`, year: 2027, introducedYear: 2026 }));
  const board = (rev, ...ids) => ({ ...createEmptyBoard(), rev, activeConsiderationIds: ids });

  function harness() {
    const state = { mission: { id: "quest-a" }, cloudRunId: "run-a", year: 2026 };
    state.mission.considerationDeck = { considerations: ["A", "B"].map(id => ({
      id, revealFrom: 2026, revealUntil: 2027, headline: `Card ${id}`, shift: "Demand could change.", sourceIds: ["ferry"],
    })) };
    const storage = new Map();
    const localStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
    const deps = { state, localStorage, boardForWire, createEmptyBoard, isBoardEntryPlaced, isPathwayBoard, migrateToPathwayBoard,
      projectToTiles, cloneConsiderations, restoreAuthoredConsiderations };
    const methods = new Function(...Object.keys(deps), `
      let cloudRunStateTimer = null, restoringMissionBoard = false, focusedTechId = null;
      const console = { warn: (label, error) => { throw error; } };
      const isClerkSignedIn = () => false, missionPickSession = null, mpBridge = () => null;
      const closeConsiderationsModal = () => {}, resetDeployBayState = () => {};
      const ensurePathwayWorkshop = () => ({
        restoreFromBoard() { scheduleCloudRunState(); },
        importSparkBatches() {}, syncPathwayScores() {}, refreshAfterYearChange() {},
      });
      ${helpers}
      ${activeIds}
      return { scheduleCloudRunState, flushCloudRunState, restore(restored) {
        state.considerations = [];
        state.pathwayBoard = createEmptyBoard();
        state.cloudRunId = restored.cloudRunId;
        ${restore}
      } };`)(...Object.values(deps));
    const key = "ff.pathwayContinue.v1:quest-a";
    return {
      state,
      save(rev, ids, flush = false) {
        state.pathwayBoard = board(rev, ...ids);
        state.considerations = records(...ids);
        if (flush) methods.flushCloudRunState({ keepalive: true });
        else methods.scheduleCloudRunState();
      },
      mirror: () => JSON.parse(storage.get(key)),
      replaceMirror: (value) => storage.set(key, JSON.stringify(value)),
      resume(cloudBoard, ids, runId = "run-a") {
        const snapshot = { questId: state.mission.id, runId, board: cloudBoard, play: { freeTechIds: [], turn: 3 } };
        if (ids) snapshot.play.considerations = records(...ids);
        const before = structuredClone(snapshot);
        const localBefore = storage.get(key);
        methods.restore(continueModule.applyContinueSnapshot({}, snapshot));
        assert.deepEqual(snapshot, before);
        assert.equal(storage.get(key), localBefore, "a save callback during restore must not rewrite the mirror");
        assert.equal(state.turn, 3);
        assert.deepEqual(state.pathwayBoard.activeConsiderationIds, state.considerations.map((row) => row.entryId));
        return [state.pathwayBoard.rev, state.considerations.map((row) => row.entryId)];
      },
    };
  }

  it("restores a newer same-run mirror as one revision and protects it from stale saves", () => {
    const h = harness();
    h.save(8, ["A", "B"]);
    assert.deepEqual(h.resume(board(7, "A"), ["A"]), [8, ["A", "B"]]);
    assert.deepEqual(h.state.considerations.map(row => row.headline), ["Card A", "Card B"]);
    h.save(7, ["A"], true);
    h.save(1, []);
    assert.equal(h.mirror().board.rev, 8);
    assert.deepEqual(h.resume(null, ["A"]), [8, ["A", "B"]]);
  });

  it("keeps cloud on newer or tied revisions, including explicit empty and legacy absent lists", () => {
    const h = harness();
    h.save(7, ["A"]);
    assert.deepEqual(h.resume(board(8, "B"), ["B"]), [8, ["B"]]);
    assert.deepEqual(h.resume(board(7), []), [7, []]);
    assert.deepEqual(h.resume(board(8), []), [8, []]);
    assert.deepEqual(h.resume(board(9)), [9, []]);
  });

  it("persists empty lists, handles legacy mirrors and sanitizes only the winning records", () => {
    const h = harness();
    h.save(8, [], true);
    assert.deepEqual(h.mirror().considerations, []);
    assert.deepEqual(h.resume(board(7, "A"), ["A"]), [8, []]);
    const legacy = h.mirror();
    delete legacy.considerations;
    h.replaceMirror(legacy);
    assert.deepEqual(h.resume({ tiles: {} }), [8, []]);
    h.replaceMirror({ ...legacy, considerations: [...records("B", "B"), {}] });
    assert.deepEqual(h.resume(board(7, "A"), ["A"]), [8, ["B"]]);
  });

  it("rejects foreign quest and mismatched or one-sided run IDs before selecting either half", () => {
    const h = harness();
    h.save(8, ["B"]);
    const local = h.mirror();
    for (const foreign of [{ runId: "run-b" }, { runId: null }, { questId: "quest-b" }]) {
      h.replaceMirror({ ...local, ...foreign });
      assert.deepEqual(h.resume(board(7), []), [7, []]);
    }
    h.replaceMirror(local);
    assert.deepEqual(h.resume(board(7), [], null), [7, []]);
  });

  it("keeps the invention compatibility check for legacy unbound saves", () => {
    const h = harness();
    h.state.cloudRunId = null;
    h.save(8, ["B"]);
    assert.deepEqual(h.resume({ tiles: {} }, [], null), [8, ["B"]]);
    const other = { tiles: { x: { kind: "invention", id: "x" } } };
    assert.deepEqual(h.resume(other, ["A"], null), [migrateToPathwayBoard(other).rev, ["A"]]);
  });
});

function mission(trust = "official") {
  return { id: "quest-a", globalId: "water", title: "Authoritative", source: trust === "official" ? "remote" : "imported",
    predictionBankId: bank.id, packageRef: structuredClone(ref),
    runWorld: { packageRef: structuredClone(ref), bank: structuredClone(bank), trust, questId: "quest-a" } };
}

describe("package Continue wire and restoration", () => {
  it("official snapshots keep both refs and omit bank copies through browser and server", () => {
    const raw = mission();
    raw.runWorld.bank.predictions[0].detail = "x".repeat(RUN_STATE_MAX_BYTES);
    const slim = slimMissionForContinue(raw);
    assert.deepEqual(slim.packageRef, ref);
    assert.equal(slim.predictionBankId, bank.id);
    assert.equal(slim.runWorld, undefined);
    const wire = snapshotForWire({ questId: raw.id, play: { mission: raw, predictionsBank: raw.runWorld.bank } });
    assert.deepEqual(wire.play.packageRef, ref);
    assert.equal(wire.play.predictionsBank, undefined);
    assert.ok(Buffer.byteLength(JSON.stringify(wire)) < 2000);
    const parsed = parseRunStateBody(wire);
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.state.play.packageRef, ref);
    assert.deepEqual(parsed.state.play.mission.packageRef, ref);
    assert.equal(parsed.state.play.predictionsBank, undefined);
  });

  it("uses the server-authoritative resolved mission without a current-catalog lookup", async () => {
    const authoritative = mission();
    const snapshot = { questId: ref.questId, packageRef: ref, play: { mission: authoritative } };
    const restored = await resolvePackageContinueMission(snapshot, () => { throw new Error("must not fetch"); });
    assert.equal(restored.title, "Authoritative");
    assert.equal(restored.runWorld.bank.id, bank.id);
    assert.notEqual(restored.runWorld, authoritative.runWorld);
  });

  it("requests the exact revision and never overlays saved mission fields on the response", async () => {
    const stale = { ...slimMissionForContinue(mission()), title: "Tampered saved title", companion: { claim: "Tampered" } };
    const snapshot = { questId: ref.questId, play: { packageRef: ref, mission: stale } };
    let fetched = 0;
    const restored = await resolvePackageContinueMission(snapshot, async (id, exactRef) => {
      fetched++;
      assert.equal(id, ref.questId);
      assert.deepEqual(exactRef, ref);
      return { mission: mission() };
    });
    assert.equal(fetched, 1);
    assert.equal(restored.title, "Authoritative");
    assert.equal(restored.companion, undefined);
    assert.equal(restored.packageRef.revision, ref.revision);
    const wrong = mission();
    wrong.packageRef.revision = `sha256:${"cd".repeat(32)}`;
    assert.equal(await resolvePackageContinueMission(snapshot, async () => ({ mission: wrong })), null);
    assert.equal(await resolvePackageContinueMission(snapshot, async () => null), null);
  });

  it("does not look up malformed saved reference tokens", async () => {
    const snapshot = { questId: ref.questId, play: { packageRef: { ...ref, revision: ` ${ref.revision}` } } };
    assert.equal(await resolvePackageContinueMission(snapshot, () => { throw new Error("must not fetch"); }), null);
  });

  it("keeps local imports local across the actual wire/parser/restore pipeline", async () => {
    const local = mission("local-import");
    const wire = snapshotForWire({ questId: ref.questId, play: { mission: local } });
    assert.equal(wire.play.packageRef, undefined);
    const parsed = parseRunStateBody(wire);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.state.play.packageRef, undefined);
    assert.equal(parsed.state.play.mission.runWorld.trust, "local-import");
    const restored = await resolvePackageContinueMission(parsed.state, () => { throw new Error("must not fetch official release"); });
    assert.equal(restored.source, "imported");
    assert.equal(prepareRunWorld(restored, { restoring: true }).world.trust, "local-import");
  });
});
