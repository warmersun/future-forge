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
  createRoomAiQuotaState,
  canReserveRoomAi,
  reserveRoomAiJob,
  resolveRoomAiJob,
  rejectRoomAiJob,
  ROOM_AI_QUOTAS,
  KNOWN_AI_JOB_MODES,
} from "./ai_jobs.js";
import { createSimState, friendsFeatureFlags } from "./state.js";

const mission = {
  id: "m1",
  globalId: "climate",
  title: "T",
  place: "P",
  startYear: 2026,
  collapseYear: 2034,
  pressure: { Floods: 2 },
  pressureRise: { Floods: 1 },
  winMax: { Floods: 1 },
  scene: "s",
  suggested: ["ai"],
};

function freshSim() {
  return createSimState(mission, { id: "climate" }, { features: friendsFeatureFlags() });
}

describe("ai_jobs quotas", () => {
  it("allows thinking reserve under limits without spending Moves", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const startAp = sim.ap;
    const r = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "chat", reservedAp: 1, clientActionId: "c1" },
      { features: sim.featureFlags }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, startAp);
    assert.equal(r.sim.turnPhase, "ai_pending");
    assert.equal(r.sim.pendingAi.mode, "chat");
    assert.equal(r.sim.pendingAi.reservedAp, 0);
    assert.equal(quota.roomCoInventUsed, 1);
    assert.equal(quota.byPlayer.p1.session, 1);
  });

  it("commitment AI modes spend 1 Move while thinking modes stay free", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const startAp = sim.ap;
    const a = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "chat", reservedAp: 0, clientActionId: "c-a" },
      { features: sim.featureFlags }
    );
    assert.equal(a.ok, true);
    assert.equal(a.sim.ap, startAp);
    Object.assign(sim, resolveRoomAiJob(a.sim, quota, "c-a").sim);
    const b = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "judge-challenge", reservedAp: 1, clientActionId: "c-b" },
      { features: sim.featureFlags }
    );
    assert.equal(b.ok, true);
    assert.equal(b.sim.ap, startAp - 1);
    assert.equal(b.sim.pendingAi.reservedAp, 1);
  });

  it("rejects over per-player/min without spending AP", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const now = 1_000_000;
    for (let i = 0; i < ROOM_AI_QUOTAS.perPlayerPerMin; i++) {
      const r = reserveRoomAiJob(
        sim,
        quota,
        "p1",
        { mode: "chat", reservedAp: 0, clientActionId: `pre-${i}` },
        { features: sim.featureFlags, now, allowConcurrent: true }
      );
      assert.equal(r.ok, true);
      // resolve so next can proceed if concurrent not needed
      Object.assign(sim, resolveRoomAiJob(r.sim, quota, `pre-${i}`).sim);
    }
    const apBefore = sim.ap;
    const blocked = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "chat", reservedAp: 1, clientActionId: "over" },
      { features: sim.featureFlags, now }
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "player_rate_quota");
    assert.equal(sim.ap, apBefore);
  });

  it("rejects player session quota", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const now = 2_000_000;
    // burn session with reservedAp 0 and allow concurrent false by resolving each
    for (let i = 0; i < ROOM_AI_QUOTAS.perPlayerPerSession; i++) {
      // advance minute window so only session matters
      const t = now + i * 61_000;
      const r = reserveRoomAiJob(
        sim,
        quota,
        "p2",
        { mode: "chat", reservedAp: 0, clientActionId: `s-${i}` },
        { features: sim.featureFlags, now: t }
      );
      assert.equal(r.ok, true, r.error);
      Object.assign(sim, resolveRoomAiJob(r.sim, quota, `s-${i}`).sim);
    }
    const blocked = reserveRoomAiJob(
      sim,
      quota,
      "p2",
      { mode: "chat", reservedAp: 1, clientActionId: "s-over" },
      { features: sim.featureFlags, now: now + 99 * 61_000 }
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, "player_session_quota");
  });

  it("single-flight pose/judge", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const a = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "pose-challenge", reservedAp: 1, clientActionId: "pose1" },
      { features: sim.featureFlags }
    );
    assert.equal(a.ok, true);
    assert.equal(quota.poseJudgeBusy, true);
    // second player cannot pose while busy (even with allowConcurrent for AP)
    const sim2 = { ...a.sim, pendingAi: null, turnPhase: "act" };
    const b = reserveRoomAiJob(
      sim2,
      quota,
      "p2",
      { mode: "judge-challenge", reservedAp: 1, clientActionId: "j1" },
      { features: sim.featureFlags, allowConcurrent: true }
    );
    assert.equal(b.ok, false);
    assert.equal(b.error, "pose_judge_busy");
    const done = resolveRoomAiJob(a.sim, quota, "pose1");
    assert.equal(done.ok, true);
    assert.equal(quota.poseJudgeBusy, false);
  });

  it("reject refunds commitment Move", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const startAp = sim.ap;
    const r = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "judge-challenge", reservedAp: 1, clientActionId: "fail1" },
      { features: sim.featureFlags }
    );
    assert.equal(r.sim.ap, startAp - 1);
    const rej = rejectRoomAiJob(r.sim, quota, "fail1", { features: sim.featureFlags });
    assert.equal(rej.ok, true);
    assert.equal(rej.sim.ap, startAp);
    assert.equal(rej.sim.pendingAi, null);
    assert.equal(rej.sim.apSpentThisTurn, 0);
  });

  it("thinking modes always cost 0 Moves even if reservedAp is passed", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const startAp = sim.ap;
    const r = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "idea-sparks", reservedAp: 1, clientActionId: "sparks" },
      { features: sim.featureFlags }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, startAp);
    assert.equal(r.sim.pendingAi.reservedAp, 0);
  });

  it("idempotent clientActionId does not double-spend", () => {
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const a = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "chat", reservedAp: 1, clientActionId: "same" },
      { features: sim.featureFlags }
    );
    const b = reserveRoomAiJob(
      a.sim,
      quota,
      "p1",
      { mode: "chat", reservedAp: 1, clientActionId: "same" },
      { features: sim.featureFlags }
    );
    assert.equal(b.ok, true);
    assert.equal(b.idempotent, true);
    assert.equal(a.sim.ap, b.sim.ap);
    assert.equal(quota.roomCoInventUsed, 1);
  });

  it("canReserveRoomAi is pure", () => {
    const quota = createRoomAiQuotaState();
    const a = canReserveRoomAi(quota, "x", "chat");
    assert.equal(a.ok, true);
    assert.equal(quota.roomCoInventUsed, 0);
  });

  it("registers futurist-consider as a 0-Move non-pose/judge AI mode", () => {
    assert.equal(KNOWN_AI_JOB_MODES.has("futurist-consider"), true);
    const sim = freshSim();
    const quota = createRoomAiQuotaState();
    const startAp = sim.ap;
    const r = reserveRoomAiJob(
      sim,
      quota,
      "p1",
      { mode: "futurist-consider", reservedAp: 1, clientActionId: "fut-1" },
      { features: sim.featureFlags }
    );
    assert.equal(r.ok, true);
    assert.equal(r.sim.ap, startAp);
    assert.equal(r.sim.pendingAi.reservedAp, 0);
    assert.equal(quota.poseJudgeBusy, false);
  });
});
