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
  coInventStreamRequested,
  coInventStreamHealth,
  createCoInventSse,
  safeStreamError,
  isConversationalStreamMode,
} from "./coinvent-stream.mjs";
import { readResponsesStream, streamCreateOpts, REASONING_PREVIEW_CAP } from "./coinvent-provider.mjs";
import { executeStreamedCoInvent, readCoInventProviderStream, readWorkshopTextTurn } from "./coinvent-turn.mjs";
import { publicCoInventResult } from "./coinvent-output.mjs";
import {
  resolveWorkshopTool,
  WORKSHOP_TOOL_SCHEMAS,
  WORKSHOP_TOOL_VERSION,
  boundInspectPayload,
  buildCompactWorkshopSummary,
  buildVoiceWorkshopSummary,
  WORKSHOP_TOOL_INSTRUCTIONS,
} from "../workshop-tools.js";
import { voiceToolSchemas } from "./voice-prompt.mjs";

function fakeRes() {
  const chunks = [];
  const listeners = {};
  return {
    chunks,
    status: 0,
    headers: null,
    writableEnded: false,
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    write(frame, cb) {
      chunks.push(String(frame));
      cb?.();
      return true;
    },
    end() {
      this.writableEnded = true;
    },
    on(name, fn) {
      listeners[name] = fn;
    },
    once(name, fn) {
      listeners[name] = fn;
    },
    emit(name) {
      listeners[name]?.();
    },
  };
}

function frames(res) {
  return res.chunks.join("");
}

describe("co-invent stream negotiation", () => {
  it("stays off unless the flag and Accept header and mode agree", () => {
    const env = { FF_CO_INVENT_STREAM: "1" };
    assert.equal(
      coInventStreamRequested({ headers: { accept: "text/event-stream" } }, "chat", env),
      true
    );
    assert.equal(
      coInventStreamRequested({ headers: { accept: "application/json" } }, "chat", env),
      false
    );
    assert.equal(
      coInventStreamRequested({ headers: { accept: "text/event-stream" } }, "score-pathway", env),
      false
    );
    assert.equal(
      coInventStreamRequested({ headers: { accept: "text/event-stream" } }, "chat", {}),
      false
    );
    assert.equal(isConversationalStreamMode("draft-how"), true);
    const health = coInventStreamHealth({});
    assert.equal(health.coInventStream, false);
  });

  it("writes start, deltas, one result, and ignores a second terminal", () => {
    const res = fakeRes();
    const sse = createCoInventSse(res, { requestId: "r1", mode: "chat", heartbeatMs: 0 });
    sse.open();
    sse.start();
    sse.status("thinking");
    sse.messageDelta("Hello");
    sse.status("answering");
    sse.result(publicCoInventResult({ message: "Hello there.", _quotaTokens: { inputTokens: 9 } }));
    sse.messageDelta("nope");
    sse.error({ code: "malformed_output" });
    const body = frames(res);
    assert.match(res.headers["Content-Type"], /text\/event-stream/);
    assert.equal(res.headers["Content-Length"], undefined);
    assert.match(body, /event: start/);
    assert.match(body, /event: message_delta/);
    assert.match(body, /Hello/);
    assert.match(body, /event: result/);
    assert.equal(body.includes("_quotaTokens"), false);
    assert.equal((body.match(/event: result/g) || []).length, 1);
    assert.equal(body.includes("event: error"), false);
    assert.equal(res.writableEnded, true);
  });

  it("errors before a result stay a single terminal event", () => {
    const res = fakeRes();
    const sse = createCoInventSse(res, { requestId: "r2", mode: "chat", heartbeatMs: 0 });
    sse.open();
    sse.error({ code: "provider_failed", message: "raw token sk-secret" });
    const body = frames(res);
    assert.match(body, /event: error/);
    assert.equal(body.includes("sk-secret"), false);
    assert.equal(safeStreamError("provider_failed").message.includes("snag"), true);
  });
});

describe("provider stream adapter", () => {
  it("forwards public deltas and keeps reasoning out of the answer", async () => {
    const deltas = [];
    const reasoning = [];
    const phases = [];
    async function* events() {
      yield { type: "response.reasoning_summary_text.delta", delta: "First thought", summary_index: 0 };
      yield { type: "response.reasoning_summary_text.done", text: "First thought", summary_index: 0 };
      yield { type: "response.reasoning_text.delta", delta: "duplicate raw trace" };
      yield { type: "response.reasoning_summary_text.delta", delta: " continues", summary_index: 1 };
      yield { type: "response.output_text.delta", delta: '{"message":"Hel', output_index: 0, item_id: "m1" };
      yield { type: "response.output_text.delta", delta: "lo", output_index: 0, item_id: "m1" };
      yield { type: "response.function_call_arguments.delta", delta: "{}" };
      yield { type: "response.output_text.delta", delta: " secret", output_index: 1, item_id: "other" };
      yield { type: "response.output_text.done", text: '{"message":"Hello"}', output_index: 0, item_id: "m1" };
      yield {
        type: "response.completed",
        response: {
          output_text: '{"message":"Hello","proposals":{}}',
          usage: { input_tokens: 4, output_tokens: 2, output_tokens_details: { reasoning_tokens: 7 } },
          status: "completed",
        },
      };
    }
    const read = await readResponsesStream(events(), {
      onDelta: (text) => deltas.push(text),
      onReasoning: (text) => reasoning.push(text),
      onPhase: (phase) => phases.push(phase),
    });
    assert.equal(deltas.join(""), "Hello");
    assert.equal(reasoning.join(""), "First thought\n\n continues");
    assert.equal(JSON.stringify(read).includes("duplicate raw trace"), false);
    assert.deepEqual(phases, ["answering", "finalizing"]);
    assert.equal(read.preview, "Hello");
    assert.equal(read.usage.input_tokens, 4);
    assert.equal(read.usage.output_tokens_details.reasoning_tokens, 7);
    assert.equal(read.assembled.includes("Hello"), true);
  });

  it("does not attach a JSON schema unless the probe flag is on", () => {
    const plain = streamCreateOpts({ model: "grok-4.7", temperature: 0.8 }, {});
    assert.equal(plain.stream, true);
    assert.equal(plain.text, undefined);
    assert.equal(plain.model, "grok-4.7");
    const forced = streamCreateOpts({ model: "grok-4.7" }, { FF_CO_INVENT_JSON_SCHEMA: "1" });
    assert.equal(forced.text.format.type, "json_schema");
    assert.equal(forced.text.format.schema.properties.message.type, "string");
  });

  it("stops the thinking preview at the cap and still reads the answer", async () => {
    const reasoning = [];
    async function* events() {
      yield { type: "response.reasoning_summary_text.delta", delta: "A".repeat(REASONING_PREVIEW_CAP + 50) };
      yield { type: "response.reasoning_summary_text.delta", delta: "more" };
      yield { type: "response.output_text.delta", delta: '{"message":"Done"}', output_index: 0, item_id: "m" };
      yield {
        type: "response.completed",
        response: { output_text: '{"message":"Done"}', status: "completed" },
      };
    }
    const read = await readResponsesStream(events(), {
      onReasoning: (text) => reasoning.push(text),
    });
    assert.equal(reasoning.join("").length, REASONING_PREVIEW_CAP);
    assert.equal(read.preview, "Done");
  });

  it("surfaces provider failure without treating a prefix as success", async () => {
    async function* events() {
      yield { type: "response.output_text.delta", delta: '{"message":"partial', output_index: 0, item_id: "m" };
      yield { type: "error", error: { message: "boom" } };
    }
    await assert.rejects(() => readResponsesStream(events(), {}), /provider_failed/);
  });
});

describe("provider accept and quota", () => {
  it("forwards reasoning deltas through the provider reader", async () => {
    const reasoning = [];
    async function* events() {
      yield { type: "response.reasoning_summary_text.delta", delta: "Weighing the gate", summary_index: 0 };
      yield { type: "response.output_text.delta", delta: '{"message":"Hi"}', output_index: 0, item_id: "m" };
      yield {
        type: "response.completed",
        response: { output_text: '{"message":"Hi"}', status: "completed" },
      };
    }
    const client = { responses: { create: async () => events() } };
    const read = await readCoInventProviderStream(client, { model: "grok-4.7" }, {
      onReasoning: (text) => reasoning.push(text),
    });
    assert.deepEqual(reasoning, ["Weighing the gate"]);
    assert.equal(read.preview, "Hi");
    assert.equal(JSON.stringify(read).includes("Weighing the gate"), false);
  });

  it("leaves quotaOutcome unset when create rejects before accept", async () => {
    let connected = false;
    const client = {
      responses: {
        create: async () => {
          const err = new Error("401 expired session");
          err.status = 401;
          throw err;
        },
      },
    };
    await assert.rejects(
      () => readCoInventProviderStream(client, { model: "grok-4.7" }, {
        onConnected: () => { connected = true; },
      }),
      (err) => {
        assert.match(err.message, /401 expired/);
        assert.equal(err.quotaOutcome, undefined);
        assert.equal(err.status, 401);
        return true;
      }
    );
    assert.equal(connected, false);
  });

  it("retains the hold when the stream fails after accept with no usage", async () => {
    let connected = false;
    async function* events() {
      yield { type: "error", error: { message: "boom" } };
    }
    const client = { responses: { create: async () => events() } };
    await assert.rejects(
      () => readCoInventProviderStream(client, { model: "grok-4.7" }, {
        onConnected: () => { connected = true; },
      }),
      (err) => {
        assert.equal(err.code, "provider_failed");
        assert.equal(err.quotaOutcome, "retain");
        assert.equal(err.quotaMeasure, undefined);
        return true;
      }
    );
    assert.equal(connected, true);
  });

  it("settles known usage when the stream fails after accept", async () => {
    async function* events() {
      yield {
        type: "response.completed",
        response: { usage: { input_tokens: 3, output_tokens: 1 }, status: "completed" },
      };
      yield { type: "error", error: { message: "boom" } };
    }
    const client = { responses: { create: async () => events() } };
    await assert.rejects(
      () => readCoInventProviderStream(client, { model: "grok-4.7" }, {}),
      (err) => {
        assert.equal(err.quotaOutcome, "settle");
        assert.deepEqual(err.quotaMeasure, { inputTokens: 3, outputTokens: 1 });
        return true;
      }
    );
  });
});

describe("workshop tools in co-inventor turns", () => {
  const workshop = {
    version: WORKSHOP_TOOL_VERSION, runId: "solo-run", revision: "4",
    sections: {
      overview: { year: 2026, movesLeft: 4, boardFlow: "tech-first", activeDialog: null },
      tech: [{ id: "drones", name: "Drones", world: "atoms", onBoard: true, recommended: true, dealtMilestones: [] }],
      milestones: Array.from({ length: 14 }, (_, index) => ({ id: `milestone-${index}`, techId: "drones", forecast: true })),
      use_cases: [],
      pathways: [],
      ingredients: [],
      crises: [{ id: "c1", name: "Clean Water", pressure: 3, goal: 1, lamp: null }],
      connections: [],
      roadblocks: [],
      rules: [],
      ideas: [],
      workbench: { open: false, flow: "quick", step: "picker", method: "seed", fields: { idea: "Player's current draft" } },
      activity: [{ seq: 1, summary: "Opened Drones (capabilities)" }],
    },
  };
  const context = { pathwayInvent: true, workshop };
  const createOpts = { input: [], tools: WORKSHOP_TOOL_SCHEMAS, max_output_tokens: 800 };
  const call = (name, args, id) => ({ type: "function_call", name, call_id: id, arguments: JSON.stringify(args) });

  it("pages scoped inspection, validates args, exposes unified tools in tutor mode, and builds compact/voice summaries", () => {
    const first = resolveWorkshopTool("inspect_workshop", { section: "milestones", target: "drones" }, context);
    assert.equal(first.output.rows.length, 12);
    assert.equal(first.output.nextCursor, 12);
    const next = resolveWorkshopTool("inspect_workshop", { section: "milestones", cursor: 12 }, context);
    assert.equal(next.output.rows.length, 2);
    assert.equal(next.output.nextCursor, null);
    assert.equal(resolveWorkshopTool("select_workbench_option", { kind: "use_case", id: "use" }, context).output.error, "invalid_arguments");
    assert.equal(resolveWorkshopTool("inspect_workshop", "{", context).output.error, "invalid_arguments");
    assert.equal(resolveWorkshopTool("select_emtech", { action: "add", techId: "battery" }, context, "t1").output.ok, true);
    assert.equal(resolveWorkshopTool("draft_use_case", { title: "Storm patrols", techId: "drones" }, context, "t2").output.ref, "$last_use_case");
    assert.equal(resolveWorkshopTool("draft_invention", { title: "Mapper", howText: "Maps storm runoff after rain." }, context, "t3").output.ref, "$last_idea");
    assert.equal(resolveWorkshopTool("make_connection", { kind: "start_pathway", ideaId: "$last_idea" }, context, "t4").output.ref, "$last_pathway");
    assert.deepEqual(voiceToolSchemas(context), WORKSHOP_TOOL_SCHEMAS);
    const tutorTools = voiceToolSchemas({ ...context, tutorMode: true }).map(({ name }) => name);
    assert.ok(tutorTools.includes("show_lesson_media"));
    assert.ok(tutorTools.includes("end_tutoring"));
    assert.ok(tutorTools.includes("draft_invention"));
    assert.ok(tutorTools.includes("make_connection"));
    const compact = buildCompactWorkshopSummary(workshop);
    assert.equal(compact.boardTechs[0].id, "drones");
    assert.equal(compact.recentActivity[0].summary, "Opened Drones (capabilities)");
    assert.match(buildVoiceWorkshopSummary(workshop), /Opened Drones \(capabilities\)/);
  });

  it("asks the client to page inspect when the voice snapshot has no catalog", () => {
    const slim = {
      pathwayInvent: true,
      workshop: {
        version: WORKSHOP_TOOL_VERSION,
        runId: workshop.runId,
        revision: workshop.revision,
        compact: buildCompactWorkshopSummary(workshop),
      },
    };
    const queued = resolveWorkshopTool(
      "inspect_workshop",
      { section: "milestones", target: "drones" },
      slim,
      "voice-inspect"
    );
    assert.equal(queued.output.status, "queued");
    assert.equal(queued.action.name, "inspect_workshop");
    assert.equal(queued.action.args.target, "drones");
    assert.equal(queued.action.runId, "solo-run");
    const drafted = resolveWorkshopTool(
      "prefill_workbench_draft",
      { field: "idea", text: "Map the runoff." },
      slim,
      "voice-draft"
    );
    assert.equal(drafted.action.expected, "Player's current draft");
    const bounded = boundInspectPayload({
      rows: [{ id: "m1", detail: "D".repeat(900), useCases: [{ title: "T".repeat(500) }] }],
      total: 40,
      nextCursor: 12,
    });
    assert.equal(bounded.rows.length, 1);
    assert.equal(bounded.rows[0].detail.length, 420);
    assert.equal(bounded.rows[0].useCases[0].title.length, 420);
    assert.equal(bounded.total, 40);
    assert.equal(bounded.nextCursor, 12);
  });

  it("speaks Public support as crisis pressure out of 5, not a score", () => {
    const summary = buildVoiceWorkshopSummary({
      version: WORKSHOP_TOOL_VERSION,
      runId: "solo-run",
      revision: "4",
      sections: {
        overview: { year: 2026, boardFlow: "tech-first", evaluationPending: false },
        tech: [],
        crises: [{
          id: "c-support",
          name: "Blood Bank Doubt",
          role: "support",
          pressure: 3,
          goal: 1,
          lamp: "red",
          pending: false,
        }],
      },
    });
    assert.match(summary, /Higher is worse, even when the label sounds good \(Public support\)/);
    assert.match(summary, /Public support — Blood Bank Doubt \[c-support\]: 3\/5, need 1 or less, light red/);
    assert.doesNotMatch(summary, /pressure 3\/1/);
    const checking = buildVoiceWorkshopSummary({
      version: WORKSHOP_TOOL_VERSION,
      runId: "solo-run",
      revision: "4",
      sections: {
        overview: { year: 2026, boardFlow: "tech-first", evaluationPending: true },
        tech: [],
        crises: [{
          id: "c-support",
          name: "Blood Bank Doubt",
          role: "support",
          pressure: 3,
          goal: 1,
          lamp: "red",
        }],
      },
    });
    assert.match(checking, /Public support — Blood Bank Doubt \[c-support\] \(re-checking\)/);
    assert.doesNotMatch(checking, /3\/5/);
    assert.match(WORKSHOP_TOOL_INSTRUCTIONS, /Higher is worse, even when the label sounds good \(Public support\)/);
    assert.match(WORKSHOP_TOOL_INSTRUCTIONS, /pressure is that severity out of 5 and goal is the hold line/);
  });

  it("feeds one inspection round back to the provider and returns only validated actions", async () => {
    const requests = [];
    const reasoning = { type: "reasoning", id: "reasoning-1", encrypted_content: "opaque" };
    const output = [
      { output: [reasoning, call("inspect_workshop", { section: "milestones", cursor: 12 }, "inspect")], usage: { input_tokens: 20, output_tokens: 120 } },
      { output: [call("prefill_workbench_draft", { field: "idea", text: "Map runoff with drones." }, "draft")],
        output_text: '{"message":"I’ll prepare a draft."}', usage: { input_tokens: 45, output_tokens: 60 } },
    ];
    const client = { responses: { async create(opts) { requests.push(opts); return output.shift(); } } };
    const result = await readWorkshopTextTurn({ client, createOpts, context });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].max_output_tokens, 680);
    assert.equal(requests[1].input[0], reasoning);
    assert.equal(requests[1].tools.some(({ name }) => name === "inspect_workshop"), false);
    assert.equal(JSON.parse(requests[1].input.find((item) => item.type === "function_call_output").output).rows[0].id, "milestone-12");
    assert.deepEqual(result.actions, [{
      id: "draft", name: "prefill_workbench_draft", args: { field: "idea", text: "Map runoff with drones." },
      runId: "solo-run", revision: "4", expected: "Player's current draft",
    }]);
    assert.deepEqual(result.usage, { input_tokens: 65, output_tokens: 180 });
  });

  it("delivers a function-only streamed result through the public envelope", async () => {
    let calls = 0;
    const client = { responses: { async create() {
      calls += 1;
      if (calls === 1) {
        return (async function* () {
          yield { type: "response.completed", response: {
            output: [call("select_workbench_option", { kind: "flow", id: "quick" }, "selection")],
            usage: { input_tokens: 10, output_tokens: 20 },
          } };
        })();
      }
      return (async function* () {
        yield { type: "response.completed", response: {
          output: [],
          output_text: '{"message":"Opened Quick Invent for you."}',
          usage: { input_tokens: 12, output_tokens: 14 },
        } };
      })();
    } } };
    const result = await executeStreamedCoInvent({
      client, createOpts, workshopContext: context, delivery: {},
      finalize: (parsed) => parsed,
    });
    assert.equal(publicCoInventResult(result).workshopActions[0].id, "selection");
    assert.equal(publicCoInventResult(result).message, "Opened Quick Invent for you.");
  });

  it("does not run a second provider round after the turn is stopped", async () => {
    const abort = new AbortController();
    let requests = 0;
    const client = { responses: { async create() {
      requests++;
      abort.abort();
      return { output: [call("inspect_workshop", { section: "overview" }, "inspect")],
        usage: { input_tokens: 10, output_tokens: 20 } };
    } } };
    await assert.rejects(readWorkshopTextTurn({ client, createOpts, context, signal: abort.signal }), { code: "cancelled" });
    assert.equal(requests, 1);
  });
});
