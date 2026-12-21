// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import { createDealState } from "./ai-deal-state.js?v=deals-2";

// Positions are fixed by the starting roster, not by the order turns are
// taken. The game server independently checks the token and derives the seat.
export function dealActor(room, hotseat, multiplayer) {
  if (room.isRoom()) {
    const client = room.client();
    const snap = client?.snapshot;
    const id = room.myId();
    const position = (snap?.mp?.seatOrder || []).indexOf(id) + 1;
    const playerToken = client?.session?.playerToken;
    if (!position || !id || !playerToken || !snap.runGeneration) return {};
    return { binding: { type: "room", position, playerToken, generation: snap.runGeneration },
      canAct: room.isMyTurn() && room.getViewId() === id };
  }
  if (hotseat.isHotseat()) {
    const order = hotseat.getSession()?.seatOrder || [];
    const id = hotseat.getActiveId();
    const position = order.indexOf(id) + 1;
    if (!position || !id) return {};
    return { binding: { type: "hotseat", position, count: order.length },
      canAct: hotseat.getViewId() === id && hotseat.isMyTurn() };
  }
  return multiplayer ? {} : { binding: { type: "solo" }, canAct: true };
}

// Keep legacy prompts and transport credentials out of deal descriptors, traces,
// storage and the model. Returning null is permission to use the private path;
// once a purchase is attempted a network error must never have that meaning.
export function createDealClient({ apiFetch, current, onQuota, onChange, onDelivery }) {
  let enabled = new Set();
  let deals = null, roomKey = "", permit = null;
  let localRun = 0;
  function saveRoomCursor() {
    if (!roomKey || !deals) return;
    try { sessionStorage.setItem(roomKey, JSON.stringify(deals.snapshot())); } catch { /* in-memory only */ }
  }
  function reset(saved, room = "") {
    localRun++;
    roomKey = room ? `ff.deals.v1:${room}` : "";
    if (roomKey) {
      try { saved = JSON.parse(sessionStorage.getItem(roomKey)); } catch { /* in-memory only */ }
    }
    deals = globalThis.crypto?.subtle && crypto.randomUUID ? createDealState(saved) : null;
    // The private editor needs a stable run even before the first deal.
    if (deals && deals.run !== saved?.run) saveRoomCursor();
    permit = null;
  }
  function scope(operation) {
    if (!deals || !enabled.size || (operation && !enabled.has(operation))) return "";
    // Enable illustrated lanes together. Never repair a reference-only
    // card by sending the player's copy to a private provider.
    if (["wish-match", "idea-sparks", "workbench-lens/seed", "workbench-lens/sit", "workbench-lens/scamper"]
        .includes(operation) && !enabled.has("card-art")) return "";
    const { mission, owner, binding, disabled } = current();
    if (disabled || !binding || !owner || !mission?.id || !(mission.packageRef || mission.seedId)) return "";
    return ownerScope(owner, binding, mission);
  }
  function ownerScope(owner, binding, mission) {
    return JSON.stringify([owner, deals.run, binding.type, binding.generation, binding.position || 1,
      mission.id, mission.packageRef?.packageId, mission.packageRef?.revision]);
  }
  function draftScope() {
    const { binding, owner, mission, canAct } = current();
    // A draft does not change owners when the AI tier or allowlist changes.
    if (binding?.type === "solo" && !owner) return "";
    if (binding && canAct && deals && mission?.id) return ownerScope(owner, binding, mission);
    // No persistent key for a viewed seat or a local counter that may repeat
    // across page loads on origins without Web Crypto.
    return "memory:" + JSON.stringify([owner, localRun, mission?.id, binding?.type,
      binding?.generation, binding?.position, Boolean(canAct)]);
  }
  async function post(path, body, signal) {
    const res = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal });
    // One line per actual request, not per caller sharing the pending promise.
    // Only the game server knows whether an open was a hit or a free replay.
    const cacheLog = res.headers?.get?.("X-FF-AI-Cache");
    if (cacheLog) console.info(`[ai-cache] ${cacheLog}`);
    const data = await res.json();
    if (!res.ok || data?.error || !data) {
      if (res.status === 402 || ["subscription_required", "quota_spent"].includes(data?.error)) onQuota(data, res.status);
      throw Object.assign(new Error(data?.message || "Could not load the suggestions. Please try again."), { code: data?.error });
    }
    return data;
  }
  async function send({ operation, selection, more, signal }) {
    const start = scope(operation);
    if (!start) {
      console.info(`[ai-cache] ${operation}: BYPASS - ${enabled.has(operation) ? "not eligible" : "disabled"}`);
      return null;
    }
    const { mission, binding, context, initial, canAct, pendingRun } = current();
    const common = operation === "briefing-still" || operation === "fill-quest-summary";
    const image = operation === "card-art" || operation === "briefing-still";
    if (!common && !canAct) throw new Error("Wait for your turn.");
    if (!initial && !common && !image) {
      console.info(`[ai-cache] ${operation}: BYPASS - world changed`);
      return null;
    }
    const instance = deals;
    const active = () => !signal?.aborted && instance === deals && start === scope(operation) && (common || current().canAct);
    const result = await deals.send({ operation, selection, more, seat: binding.position || 1 }, async contentRequest => {
      const cacheBinding = { ...binding };
      const requestContext = { ...context, questId: mission.id, packageRef: mission.packageRef, seedId: mission.seedId };
      if (binding.type === "solo" && pendingRun) {
        await pendingRun;
        if (!active()) throw new Error("Stale game");
        const runId = current().context.runId;
        if (!runId) throw new Error("Could not start the Cloud run.");
        requestContext.runId = runId;
      }
      if (binding.type !== "room") cacheBinding.run = deals.run;
      if (binding.type === "hotseat") {
        if (!permit || permit.expires <= Date.now() + 15_000) {
          const data = await post("/api/ai-cache-seat", { binding: cacheBinding,
            context: { ...context, questId: mission.id, packageRef: mission.packageRef } }, signal);
          if (!active() || !data.permit) throw new Error("Seat changed");
          permit = data.permit;
        }
        cacheBinding.permit = permit;
      }
      if (!active()) throw new Error("Stale game");
      return post(image ? "/api/idea-image" : "/api/co-invent", {
        mode: image ? "idea-image" : operation.split("/")[0], aiEngine: "grok", messages: [],
        context: requestContext,
        contentRequest, cacheBinding,
      }, signal);
    }, active);
    if (result && active()) {
      if (roomKey) saveRoomCursor();
      else if (binding.type === "solo") onChange();
      onDelivery?.();
    }
    if (!active()) throw new Error("Stale game");
    return result;
  }
  return { configure(operations) { enabled = new Set(Array.isArray(operations) ? operations : []); }, reset, scope, draftScope, send,
    draftSession: () => localRun,
    snapshot: () => deals?.snapshot() };
}
