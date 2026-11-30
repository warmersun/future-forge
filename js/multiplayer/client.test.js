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

import { it } from "node:test";
import assert from "node:assert/strict";
import { RoomClient } from "./client.js";

it("refunds a cancelled voice reservation by ID before the room acknowledges it", async () => {
  const client = new RoomClient();
  const messages = [];
  client.ws = { readyState: 1, send: (message) => messages.push(JSON.parse(message)) };
  const controller = new AbortController();
  const admission = client.requestAiAsync(
    { mode: "voice", requestId: "cancelled-voice", clientSessionId: "fixture-player" },
    { signal: controller.signal }
  );

  controller.abort();
  await assert.rejects(admission, { name: "AbortError" });
  assert.equal(messages[0].payload.clientActionId, "cancelled-voice");
  assert.deepEqual(messages[1], {
    type: "finish_ai",
    clientActionId: "cancelled-voice",
    ok: false,
  });

  const next = client.requestAiAsync({
    mode: "voice",
    requestId: "next-voice",
    clientSessionId: "fixture-player",
  });
  client.emit({ type: "ai_pending", clientActionId: "cancelled-voice" });
  assert.equal(client.finishVoiceJob(false), false);
  client.emit({ type: "ai_pending", clientActionId: "next-voice" });
  assert.equal((await next).clientActionId, "next-voice");
  assert.equal(client.finishVoiceJob(true), true);
  assert.deepEqual(messages.slice(2).map((message) => message.type), ["request_ai", "finish_ai"]);
  assert.equal(messages.at(-1).clientActionId, "next-voice");
  assert.equal(messages.at(-1).ok, true);
});
