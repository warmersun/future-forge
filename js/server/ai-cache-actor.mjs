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

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { activeSeatId } from "../sim/mp-session.js";

export const digest = (tuple) => createHash("sha256").update(JSON.stringify(tuple)).digest("hex");
const quest = (m) => [m?.packageRef?.questId || m?.id, m?.packageRef?.packageId, m?.packageRef?.revision];
const deny = () => { throw Object.assign(new Error("invalid_cache_actor"), { status: 403, code: "invalid_cache_actor" }); };
const validRun = (run) => typeof run === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(run);

// Local hotseat is not a source of authentication. Sign a bounded set of seats
// for this authenticated payer, run and quest, not an untrusted player name.
export function hotseatPermit({ userId, binding, mission, secret }, now = Date.now()) {
  if (!secret || !userId || !quest(mission)[0] || !validRun(binding?.run) ||
      !Number.isInteger(binding.count) || binding.count < 2 || binding.count > 6) deny();
  const expires = now + 15 * 60_000;
  const mac = createHmac("sha256", secret)
    .update(JSON.stringify(["hotseat/v1", expires, userId, binding.run, binding.count, quest(mission)]))
    .digest("hex");
  return { expires, mac };
}

export function bindActor({ binding, userId, mission, secret, room, player, runId, common = false }) {
  if (!binding || !userId || !quest(mission)[0]) deny();
  let position = 1;
  let active = () => true;
  // The Quest authority verified ownership and revision of this Cloud run.
  // A browser cursor is only a local persistence key, not proof of purchase.
  let run = binding.type === "solo" ? runId : binding.run;
  if (binding.type === "room") {
    const generation = binding.generation;
    if (!room?.mp || !player || !generation || player.clerkUserId !== userId ||
        digest(quest(mission)) !== digest(quest(room.questMeta?.mission))) deny();
    const seats = room.cacheSeats || room.mp.seatOrder;
    position = seats.indexOf(player.id) + 1;
    active = () => room.runGeneration === generation && room.players.includes(player) &&
      room.mp && player.clerkUserId === userId && (common || activeSeatId(room.mp) === player.id);
    if (!position || !active()) deny();
    run = [room.createdAt, room.code, generation];
  } else {
    if (room || !validRun(run)) deny();
    if (binding.type === "hotseat") {
      const permit = binding.permit;
      if (!Number.isSafeInteger(permit?.expires) || permit.expires <= Date.now() ||
          typeof permit.mac !== "string" || !/^[a-f0-9]{64}$/.test(permit.mac)) deny();
      const expected = hotseatPermit({ userId, binding, mission, secret }, permit.expires - 15 * 60_000);
      if (!timingSafeEqual(Buffer.from(permit.mac), Buffer.from(expected.mac))) deny();
      position = binding.position;
      if (!Number.isInteger(position) || position < 1 || position > binding.count) deny();
    } else if (binding.type === "solo") run = run.toLowerCase();
    else deny();
  }
  return { runKey: digest([binding.type, userId, run, quest(mission)]),
    actor: digest([userId, binding.type, player?.id || position]), position, active, competitive: binding.type !== "solo" };
}
