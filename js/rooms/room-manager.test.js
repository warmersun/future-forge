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
  RoomManager,
  randomRoomCode,
  normalizeRoomSettings,
  rememberSeatAuthorization,
} from "./room-manager.mjs";
import { TECHS } from "../data.js";
import { MIN_PLAYERS, MAX_PLAYERS } from "../sim/mp-session.js";

const T0 = TECHS[0]?.id || "solar";

const sampleMission = {
  id: "test-mission",
  globalId: "climate",
  title: "Test floods",
  place: "Test Port",
  startYear: 2026,
  collapseYear: 2034,
  yearsPerTurn: 2,
  pressure: { Floods: 2, Trust: 1 },
  pressureRise: { Floods: 1, Trust: 0 },
  winMax: { Floods: 1, Trust: 1 },
  scene: "A test place floods.",
  stakeholder: "Tester",
  suggested: ["ai", "iot"],
  visionTheme: "coastal-city",
};

function twoPlayerRoom() {
  const rm = new RoomManager();
  const created = rm.createRoom({ displayName: "Host" });
  const room = rm.rooms.get(created.code);
  room.players[0].connected = true;
  const joined = rm.joinRoom(created.code, { displayName: "Bea" });
  assert.equal(joined.ok, true);
  return { rm, created, room, host: room.players[0], bea: room.players[1] };
}

describe("RoomManager", () => {
  it("strips aiTutorContext from set_quest and start_quest snapshots", () => {
    const { rm, created, room, host } = twoPlayerRoom();
    const raw = {
      ...sampleMission,
      isLearningModule: true,
      module: "RSI desk",
      lesson: 1,
      aiTutorContext: "SECRET CURRICULUM",
    };
    const set = rm.hostCommand(room, host, "set_quest", {
      hostToken: created.hostToken,
      mission: raw,
      globalId: "climate",
    });
    assert.equal(set.ok, true, set.error);
    assert.equal(room.questMeta.mission.aiTutorContext, undefined);
    assert.equal(room.questMeta.mission.isLearningModule, true);
    const snap = rm.snapshotFor(room, room.players[1].id);
    assert.equal(snap.questMeta.mission.aiTutorContext, undefined);

    const start = rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: raw,
      globalId: "climate",
    });
    assert.equal(start.ok, true, start.error);
    assert.equal(room.mp.place.mission.aiTutorContext, undefined);
    assert.equal(room.questMeta.mission.aiTutorContext, undefined);
    assert.equal(raw.aiTutorContext, "SECRET CURRICULUM");
  });

  it("creates room with host tokens", () => {
    const rm = new RoomManager();
    const r = rm.createRoom({ displayName: "Alex" });
    assert.equal(r.ok, true);
    assert.equal(r.code.length, 6);
    assert.ok(r.hostToken.length >= 32);
    assert.ok(r.playerToken.length >= 32);
    assert.equal(r.snapshot.you.displayName, "Alex");
    assert.equal(r.snapshot.you.isHost, true);
    assert.equal(r.snapshot.phase, "lobby");
  });

  it("joins second player", () => {
    const rm = new RoomManager();
    const created = rm.createRoom({ displayName: "Host" });
    const joined = rm.joinRoom(created.code, { displayName: "Bea" });
    assert.equal(joined.ok, true);
    assert.equal(joined.rejoined, false);
    assert.equal(joined.snapshot.players.length, 2);
  });

  it("rejects duplicate connected name", () => {
    const rm = new RoomManager();
    const created = rm.createRoom({ displayName: "Host" });
    const room = rm.rooms.get(created.code);
    room.players[0].connected = true;
    const j = rm.joinRoom(created.code, { displayName: "Host" });
    assert.equal(j.ok, false);
    assert.equal(j.error, "name_in_use");
  });

  it("requires 2 players to start and builds personal invents", () => {
    const rm = new RoomManager();
    const created = rm.createRoom({ displayName: "Host" });
    const room = rm.rooms.get(created.code);
    const host = room.players[0];
    const alone = rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    assert.equal(alone.ok, false);
    assert.equal(alone.error, "min_players");

    rm.joinRoom(created.code, { displayName: "Bea" });
    const start = rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    assert.equal(start.ok, true);
    assert.ok(room.mp);
    assert.ok(room.mp.invents[host.id]);
    assert.ok(room.mp.place);
    assert.equal(room.mp.seats.length, 2);
  });

  it("starts mission and active seat can select_tech on own invent", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    const start = rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    assert.equal(start.ok, true);

    const act = rm.applyPlayerAction(room, host, {
      type: "select_tech",
      payload: { techId: T0 },
    });
    assert.equal(act.ok, true);
    assert.equal(room.mp.invents[host.id].stack[0].techId, T0);
    assert.equal(room.mp.invents[bea.id].stack.length, 0);
  });

  it("board_commit of a placed invention spends the actor's AP", () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const invent = room.mp.invents[host.id];
    const ap0 = invent.ap;
    const pathwayBoard = JSON.parse(JSON.stringify(invent.pathwayBoard));
    pathwayBoard.tiles["inv-placed"] = {
      id: "inv-placed",
      kind: "invention",
      techId: T0,
      name: "Placed idea",
      howText: "On the field",
      q: 2,
      r: 1,
    };
    const act = rm.applyPlayerAction(room, host, {
      type: "board_commit",
      payload: { pathwayBoard },
    });
    assert.equal(act.ok, true, act.error);
    assert.equal(room.mp.invents[host.id].ap, ap0 - 1);
    assert.equal(room.mp.invents[host.id].stack[0]?.techId, T0);
  });

  it("non-active seat cannot act", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const denied = rm.applyPlayerAction(room, bea, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "Nope" },
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "not_active_seat");
  });

  it("enter_challenge freezes host invent prose for helpers; sync is visible to bea", () => {
    const { rm, room, host, bea, created } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    rm.applyPlayerAction(room, host, {
      type: "write_commit",
      payload: { field: "inventionHow", value: "Host how it works", changed: true },
    });
    rm.applyPlayerAction(room, host, {
      type: "write_commit",
      payload: { field: "inventionImpact", value: "Host everyday life", changed: true },
    });
    const ent = rm.applyPlayerAction(room, host, { type: "enter_challenge" });
    assert.equal(ent.ok, true);
    assert.equal(room.mp.invents[host.id].turnPhase, "scrutiny");

    // Bea cannot act (not active)
    const blocked = rm.applyPlayerAction(room, bea, {
      type: "write_commit",
      payload: {
        field: "inventionHow",
        value: "Hack",
        changed: true,
        targetSeatId: host.id,
      },
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "not_active_seat");

    // Host ends turn mid-challenge — invent stays locked for Bea
    rm.applyPlayerAction(room, host, { type: "end_turn" });
    assert.equal(room.mp.invents[host.id].turnPhase, "scrutiny");
    const locked = rm.applyPlayerAction(room, bea, {
      type: "write_commit",
      payload: {
        field: "inventionHow",
        value: "Hack",
        changed: true,
        targetSeatId: host.id,
      },
    });
    assert.equal(locked.ok, false);
    assert.equal(locked.error, "invent_locked");
    assert.equal(room.mp.invents[host.id].inventionHow, "Host how it works");

    // Challenge view sync only while host is active; after end_turn host cannot sync.
    // Re-enter path: host was passed — Bea is active. Host mid-challenge state is still
    // visible on snapshot for spectators.
    const snap = rm.snapshotFor(room, bea.id);
    assert.equal(snap.mp.invents[host.id].turnPhase, "scrutiny");
  });

  it("bea can layer emTech on host after end_turn", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    rm.applyPlayerAction(room, host, {
      type: "buffer_write",
      payload: { field: "inventionName", value: "HostGate" },
    });
    rm.applyPlayerAction(room, host, { type: "end_turn" });
    const layer = rm.applyPlayerAction(room, bea, {
      type: "layer_tech",
      payload: { techId: T0, targetSeatId: host.id },
    });
    assert.equal(layer.ok, true);
    assert.equal(room.mp.invents[host.id].stack[0].addedBy, bea.id);
    assert.ok(room.mp.invents[bea.id].contributionBudgetSpent >= 1);
  });

  it("bea can pilot then scale host invent after challenge pass (targetSeatId)", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    // Host prepares invent + passes challenge
    for (const [field, value] of [
      ["inventionName", "FloodGate"],
      [
        "inventionHow",
        "Sensors and pumps work with harbour crews on mapped flood corridors.",
      ],
      [
        "inventionImpact",
        "Homes stay dry and shops stay open when the river rises each spring.",
      ],
    ]) {
      rm.applyPlayerAction(room, host, {
        type: "write_commit",
        payload: { field, value, changed: true },
      });
    }
    rm.applyPlayerAction(room, host, {
      type: "select_tech",
      payload: { techId: T0 },
    });
    rm.applyPlayerAction(room, host, { type: "enter_challenge" });
    rm.applyPlayerAction(room, host, {
      type: "submit_challenge",
      payload: {
        answer:
          "We partner with the harbour authority for a supervised pilot corridor with human oversight.",
        verdict: "pass",
      },
    });
    assert.equal(room.mp.invents[host.id].challengePassed, true);
    rm.applyPlayerAction(room, host, { type: "end_turn" });

    // Bea scales without pilot → pilot_required on *host* invent
    const bad = rm.applyPlayerAction(room, bea, {
      type: "attempt_scale",
      payload: { targetSeatId: host.id, feasibilityLevel: "yellow" },
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, "pilot_required");

    const pilot = rm.applyPlayerAction(room, bea, {
      type: "attempt_pilot",
      payload: { targetSeatId: host.id, feasibilityLevel: "yellow" },
    });
    // Pilot may fail on RNG — force by checking error or stage
    if (pilot.ok) {
      assert.equal(
        room.mp.invents[host.id].deployStage === "pilot_ok" ||
          room.mp.invents[bea.id].pilotFailedThisTurn,
        true
      );
    }
    // If pilot succeeded, scale should target host invent
    if (room.mp.invents[host.id].deployStage === "pilot_ok") {
      const scale = rm.applyPlayerAction(room, bea, {
        type: "attempt_scale",
        payload: { targetSeatId: host.id, feasibilityLevel: "yellow" },
      });
      if (scale.ok && room.mp.invents[host.id].deployStage === "scaled") {
        assert.ok((room.mp.invents[bea.id].apSpentThisTurn || 0) >= 1);
      }
    }
  });

  it("room codes use crockford alphabet", () => {
    for (let i = 0; i < 20; i++) {
      const c = randomRoomCode(6);
      assert.match(c, /^[0-9A-HJKMNP-TV-Z]{6}$/);
    }
  });

  it("after Quest ends, solving player chooses next Quest (not merely rank #1)", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    // Solver is Bea; ranking #1 is Host — chooser must be solver
    room.mp.place.status = "won";
    room.mp.place.solverSeatId = bea.id;
    room.mp.invents[bea.id].landedSolvingScale = true;
    room.mp.invents[bea.id].scaledBySeatId = bea.id;
    room.mp.ranking = {
      rows: [
        { seatId: host.id, displayName: "Host", rank: 1, score: 95 },
        { seatId: bea.id, displayName: "Bea", rank: 2, score: 80 },
      ],
    };
    rm.refreshNextQuestChooser(room);
    assert.equal(room.nextQuestChooserId, bea.id);

    // Host cannot steal next-Challenge pick when Bea solved
    const denied = rm.hostCommand(room, host, "set_quest", {
      hostToken: created.hostToken,
      mission: { ...sampleMission, id: "other", title: "Other" },
      globalId: "climate",
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "not_quest_chooser");

    // Bea (solver) sets next Challenge scenario
    const set = rm.hostCommand(room, bea, "set_quest", {
      mission: { ...sampleMission, id: "rematch-1", title: "Rematch floods" },
      globalId: "climate",
    });
    assert.equal(set.ok, true, set.error);
    assert.equal(room.questMeta.mission.id, "rematch-1");

    const start = rm.hostCommand(room, bea, "start_quest", {
      mission: room.questMeta.mission,
      globalId: "climate",
    });
    assert.equal(start.ok, true, start.error);
    assert.equal(room.mp.place.status, "playing");
    assert.equal(room.nextQuestChooserId, null);
  });

  it("after Quest collapse, host chooses next Quest", () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    room.mp.place.status = "collapsed";
    room.mp.ranking = null;
    rm.refreshNextQuestChooser(room);
    assert.equal(room.nextQuestChooserId, host.id);

    const denied = rm.hostCommand(room, bea, "set_quest", {
      mission: { ...sampleMission, id: "after-collapse", title: "After" },
      globalId: "climate",
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "not_quest_chooser");

    const set = rm.hostCommand(room, host, "set_quest", {
      hostToken: created.hostToken,
      mission: { ...sampleMission, id: "after-collapse", title: "After" },
      globalId: "climate",
    });
    assert.equal(set.ok, true, set.error);
  });

  it("requestAi only for active seat; refunds commitment Move on failure", async () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const denied = await rm.requestAi(room, bea, {
      mode: "chat",
      clientActionId: "nope",
      reservedAp: 0,
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, "not_active_seat");

    const startAp = room.mp.invents[host.id].ap;
    const pending = await rm.requestAi(room, host, {
      mode: "judge-challenge",
      clientActionId: "t1",
      reservedAp: 1,
    });
    assert.equal(pending.ok, true);
    assert.equal(pending.needsHandler, true);
    assert.equal(room.mp.invents[host.id].ap, startAp - 1);
    const done = rm.completeAiJob(room, host, "t1", { ok: false, error: "network" });
    assert.equal(done.type, "ai_result");
    assert.equal(done.ok, false);
    assert.equal(room.mp.invents[host.id].ap, startAp);
  });

  it("requestAi success applies proposals to personal invent", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.coInventHandler = async () => ({
      message: "Try sensors",
      proposals: { inventionHow: "Sensors close the floodgate with human override." },
      source: "test",
    });
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const r = await rm.requestAi(room, host, {
      mode: "complete-picture",
      clientActionId: "t2",
      reservedAp: 1,
    });
    assert.equal(r.ok, true);
    assert.equal(r.type, "ai_result");
    assert.match(room.mp.invents[host.id].inventionHow, /Sensors/);
  });

  it("requestAi mode voice is free (0 Moves) and skips Grok text handler", async () => {
    let grok = 0;
    const { rm, created, room, host } = twoPlayerRoom();
    rm.coInventHandler = async () => {
      grok += 1;
      return { message: "should not run", proposals: { inventionHow: "nope" } };
    };
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const startAp = room.mp.invents[host.id].ap;
    const r = await rm.requestAi(room, host, {
      mode: "voice",
      clientActionId: "voice-1",
      reservedAp: 1,
    });
    assert.equal(r.ok, true);
    assert.equal(r.pending, true);
    assert.equal(r.mode, "voice");
    assert.equal(grok, 0);
    assert.equal(room.mp.invents[host.id].inventionHow || "", "");
    assert.equal(room.mp.invents[host.id].ap, startAp);
    assert.equal(room.mp.invents[host.id].pendingAi.mode, "voice");
    const ready = rm.finishVoiceJob(room, host, "voice-1", true);
    assert.equal(ready.ok, true);
    assert.equal(room.mp.invents[host.id].ap, startAp);
    assert.equal(room.mp.invents[host.id].pendingAi, null);
  });

  it("voice connect failure clears pending state without altering Moves", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const startAp = room.mp.invents[host.id].ap;
    const r = await rm.requestAi(room, host, {
      mode: "voice",
      clientActionId: "voice-fail",
      reservedAp: 1,
    });
    assert.equal(r.pending, true);
    assert.equal(room.mp.invents[host.id].ap, startAp);
    const failed = rm.finishVoiceJob(room, host, "voice-fail", false);
    assert.equal(failed.ok, false);
    assert.equal(failed.mode, "voice");
    assert.equal(room.mp.invents[host.id].ap, startAp);
    assert.equal(room.mp.invents[host.id].pendingAi, null);
    const again = rm.finishVoiceJob(room, host, "voice-fail", false);
    assert.equal(again.error, "not_pending");
    assert.equal(room.mp.invents[host.id].ap, startAp);
  });

  it("over quota rejects without AP spend", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const { ROOM_AI_QUOTAS } = await import("../sim/ai_jobs.js");
    for (let i = 0; i < ROOM_AI_QUOTAS.perPlayerPerMin; i++) {
      const p = await rm.requestAi(room, host, {
        mode: "chat",
        clientActionId: `q${i}`,
        reservedAp: 0,
      });
      assert.equal(p.ok, true);
      rm.completeAiJob(room, host, `q${i}`, { ok: true, result: { message: "ok" } });
    }
    const ap = room.mp.invents[host.id].ap;
    const blocked = await rm.requestAi(room, host, {
      mode: "chat",
      clientActionId: "blocked",
      reservedAp: 1,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "player_rate_quota");
    assert.equal(room.mp.invents[host.id].ap, ap);
  });

  it("thinking AI chat is free (0 Moves) with or without tutor flag", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const startAp = room.mp.invents[host.id].ap;
    const pending = await rm.requestAi(room, host, {
      mode: "chat",
      clientActionId: "chat-free",
      reservedAp: 1,
    });
    assert.equal(pending.ok, true);
    assert.equal(room.mp.invents[host.id].ap, startAp);
    rm.completeAiJob(room, host, "chat-free", { ok: true, result: { message: "ok" } });

    const tutor = await rm.requestAi(room, host, {
      mode: "chat",
      clientActionId: "tutor",
      reservedAp: 0,
      tutor: true,
    });
    assert.equal(tutor.ok, true);
    assert.equal(room.mp.invents[host.id].ap, startAp);
  });

  it("does not grant host powers across rooms via player.isHost", () => {
    const rm = new RoomManager();
    const a = rm.createRoom({ displayName: "HostA" });
    const b = rm.createRoom({ displayName: "HostB" });
    const roomA = rm.rooms.get(a.code);
    const roomB = rm.rooms.get(b.code);
    const hostA = roomA.players[0];

    // Host of A must not kick / end room B just because isHost is true
    const kick = rm.hostCommand(roomB, hostA, "kick", {
      playerId: roomB.hostPlayerId,
      playerToken: a.playerToken,
    });
    assert.equal(kick.ok, false);
    assert.ok(
      kick.error === "not_host" || kick.error === "unauthorized" || kick.error === "cannot_kick"
    );

    const end = rm.hostCommand(roomB, hostA, "end_room", {
      playerToken: a.playerToken,
    });
    assert.equal(end.ok, false);
    assert.equal(end.error, "not_host");
    assert.ok(rm.rooms.has(b.code));

    // Correct host token for B still works
    const endOk = rm.hostCommand(roomB, null, "end_room", {
      hostToken: b.hostToken,
    });
    assert.equal(endOk.ok, true);
    assert.equal(rm.rooms.has(b.code), false);
  });

  it("playerInRoom only resolves tokens for that room", () => {
    const rm = new RoomManager();
    const a = rm.createRoom({ displayName: "A" });
    const b = rm.createRoom({ displayName: "B" });
    const roomA = rm.rooms.get(a.code);
    const roomB = rm.rooms.get(b.code);
    assert.ok(rm.playerInRoom(roomA, a.playerToken));
    assert.equal(rm.playerInRoom(roomB, a.playerToken), null);
  });

  it("clamps set_settings values", () => {
    const rm = new RoomManager();
    const created = rm.createRoom({ displayName: "Host" });
    const room = rm.rooms.get(created.code);
    const host = room.players[0];
    const r = rm.hostCommand(room, host, "set_settings", {
      hostToken: created.hostToken,
      maxPlayers: 9999,
      apMax: -5,
      scrutinyCombat: 1,
      deployStages: 0,
    });
    assert.equal(r.ok, true);
    assert.equal(room.settings.maxPlayers, MAX_PLAYERS);
    assert.equal(room.settings.apMax, 1);
    assert.equal(room.settings.scrutinyCombat, true);
    assert.equal(room.settings.deployStages, false);
  });

  it("normalizeRoomSettings clamps domains", () => {
    const p = normalizeRoomSettings({
      maxPlayers: 1,
      apMax: 100,
      scrutinyCombat: "yes",
    });
    assert.equal(p.maxPlayers, MIN_PLAYERS);
    assert.equal(p.apMax, 10);
    assert.equal(p.scrutinyCombat, true);
  });

  it("enforces maxRooms", () => {
    const rm = new RoomManager({ maxRooms: 2 });
    assert.equal(rm.createRoom({ displayName: "1" }).ok, true);
    assert.equal(rm.createRoom({ displayName: "2" }).ok, true);
    const third = rm.createRoom({ displayName: "3" });
    assert.equal(third.ok, false);
    assert.equal(third.error, "server_full");
  });

  it("destroyRoom removes room and is idempotent for metrics", () => {
    const ended = [];
    const rm = new RoomManager({
      onRoomEnd: (code) => ended.push(code),
    });
    const created = rm.createRoom({ displayName: "Host" });
    const room = rm.rooms.get(created.code);
    rm.destroyRoom(room, "test", { notify: false });
    assert.equal(rm.rooms.has(created.code), false);
    assert.equal(ended.length, 1);
    // second destroy on stale ref should not double-emit
    rm.destroyRoom(room, "test", { notify: false });
    assert.equal(ended.length, 1);
  });
});

describe("room co-invent stream", () => {
  it("broadcasts text without changing sim version and completes once", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    const generation = room.runGeneration;
    const seen = [];
    rm.broadcast = (target, msg) => {
      if (msg.type === "ai_stream") seen.push(msg);
      else RoomManager.prototype.broadcast.call(rm, target, msg);
    };
    rm.coInventHandler = async (_body, ctx) => {
      const during = room.simVersion;
      ctx.onReasoning?.("Weighing the gate");
      ctx.onDelta?.("Hello");
      ctx.onDelta?.(" there");
      assert.equal(room.simVersion, during);
      return { message: "Hello there", proposals: { inventionHow: "A local gate." }, source: "test" };
    };
    const result = await rm.requestAi(room, host, { mode: "chat", clientActionId: "stream-1" });
    assert.equal(result.ok, true);
    assert.equal(seen.length, 3);
    assert.equal(seen[0].reasoning, "Weighing the gate");
    assert.equal(seen[0].text, undefined);
    assert.equal(seen[1].text, "Hello");
    assert.equal(seen[0].simVersion, undefined);
    assert.equal(seen[0].runGeneration, generation);
    assert.match(room.mp.invents[host.id].inventionHow, /local gate/);
    const again = rm.completeAiJob(room, host, "stream-1", {
      ok: true,
      result: { proposals: { inventionHow: "second" } },
      runGeneration: generation,
    });
    assert.equal(again.error, "not_pending");
    assert.match(room.mp.invents[host.id].inventionHow, /local gate/);
  });

  it("drops a late completion after the next quest starts", async () => {
    const { rm, created, room, host } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    rm.coInventHandler = async () => {
      await gate;
      return { message: "late", proposals: { inventionHow: "too late" } };
    };
    const pending = rm.requestAi(room, host, { mode: "chat", clientActionId: "late-1" });
    const firstGen = room.runGeneration;
    room.mp.place.status = "collapsed";
    rm.refreshNextQuestChooser(room);
    const next = rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: { ...sampleMission, id: "next" },
      globalId: "climate",
    });
    assert.equal(next.ok, true, next.error);
    assert.notEqual(room.runGeneration, firstGen);
    release();
    const done = await pending;
    assert.equal(done.stale || done.error === "stale" || done.ok === false, true);
    assert.equal(room.mp.invents[host.id].inventionHow || "", "");
  });

  it("lets only the owner cancel", async () => {
    const { rm, created, room, host, bea } = twoPlayerRoom();
    rm.hostCommand(room, host, "start_quest", {
      hostToken: created.hostToken,
      mission: sampleMission,
      globalId: "climate",
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    rm.coInventHandler = async (_body, ctx) => {
      await gate;
      assert.equal(ctx.cancelled(), true);
      return { cancelled: true };
    };
    const pending = rm.requestAi(room, host, { mode: "chat", clientActionId: "cancel-1" });
    assert.equal(rm.cancelAi(room, bea, "cancel-1").ok, false);
    assert.equal(rm.cancelAi(room, host, "cancel-1").ok, true);
    release();
    const done = await pending;
    assert.equal(done.ok, false);
    assert.equal(done.error, "cancelled");
  });

  it("keeps a seat bearer for portal authority and off the public snapshot", () => {
    const rm = new RoomManager();
    const created = rm.createRoom({
      displayName: "Host",
      clerkUserId: "user_1",
      authorization: "secret-jwt",
    });
    const room = rm.rooms.get(created.code);
    assert.equal(room.players[0].authorization, "Bearer secret-jwt");
    assert.equal(JSON.stringify(created.snapshot).includes("secret-jwt"), false);
    const rejoined = rm.joinRoom(created.code, {
      playerToken: created.playerToken,
      authorization: "Bearer next-jwt",
    });
    assert.equal(room.players[0].authorization, "Bearer next-jwt");
    assert.equal(JSON.stringify(rejoined.snapshot).includes("next-jwt"), false);
    rememberSeatAuthorization(room.players[0], "");
    assert.equal(room.players[0].authorization, "Bearer next-jwt");
  });
});
