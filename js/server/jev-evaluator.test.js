import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TypeSafeClient } from "@typesafe-ai/sdk";
import { buildFastPayload } from "./fast-eval.mjs";
import { evaluateWithJev } from "./jev-evaluator.mjs";
import { authoritativeQuestContext } from "./quest-world-context.mjs";
import { TIMING_OPTIONS, PATHWAY_TIMING_OPTIONS, FACT_CHECK_OPTIONS } from "../sim/jev-decisions.js";

describe("Jev Considerations at the TypeSafe request boundary", () => {
  const bank = {
    schema: "future-forge.predictions/v2", id: "ferry-bank", title: "Ferry forecasts",
    predictions: [
      { id: "shifts", year: 2027, headline: "Later shifts", detail: "Crews start later." },
      { id: "crossings", year: 2029, headline: "More ferries", detail: "Evening service expands." },
    ],
  };
  const card = {
    id: "commute", revealFrom: 2027, revealUntil: 2028, sourceIds: ["shifts", "crossings"],
    headline: "Later trips home", shift: "Workers might commute later.",
    connection: "The last ferry may matter more than the first.",
  };
  const howText = "Schedule ferry trips from shift rosters.";
  const part = { techId: "ai", howText };
  const input = {
    year: 2027, inventionHow: howText, pathway: { howText, inventions: [part], ingredients: [part] },
    considerationIds: [card.id, "early", "unknown"], activeConsiderations: [{ headline: "FORGED" }],
  };

  async function sentRequest(mode, context) {
    let sent;
    const client = new TypeSafeClient({
      apiKey: "test-only", compression: false,
      fetch: async (_url, init) => {
        sent = JSON.parse(init.body);
        return Response.json({ answers: {} });
      },
    });
    const result = await evaluateWithJev({ mode, context }, { client, includeInspect: true });
    assert.deepEqual(sent.state.activeConsiderations, result.llm.state.activeConsiderations);
    return sent;
  }

  for (const focus of ["world", "personal"]) {
    it(`sends the same revealed cards as Grok for ${focus} timing and impact`, async () => {
      const role = focus === "personal" ? "livelihood" : "local";
      const mission = {
        id: "ferry", focus, startYear: 2026, collapseYear: 2032, crisisRoles: [role],
        considerationDeck: { considerations: [card, { ...card, id: "early", revealFrom: 2028 }] },
      };
      for (const [mode, question] of [
        ["assess-feasibility", "supported_by_available_or_commodity"],
        ["assess-pathway-feasibility", "combined_supported_by_parts_or_available"],
        ["score-pathway", `role_${role}_effect`],
      ]) {
        const { context } = authoritativeQuestContext({ ...input, mode }, { ok: true, bank, record: { mission } });
        const expected = buildFastPayload(mode, context).activeConsiderations;
        assert.deepEqual(expected.map(row => row.cardId), [card.id]);
        const { state, questions } = await sentRequest(mode, context);
        assert.deepEqual(state.activeConsiderations, expected, mode);
        const [row] = state.activeConsiderations;
        assert.equal(row.status, "due");
        assert.equal(row.hypothesis.connection, card.connection);
        assert.equal(row.hypothesis.notBefore, 2029);
        assert.equal(row.hypothesis.supportingRows[0].status, "not_yet");
        assert.match(state.considerationScope, /not_yet.*conditional/);
        assert.match(questions[question].instructions, /activeConsiderations/);
      }
    });
  }

  it("omits unresolved or client-injected rows and leaves unrelated judgments alone", async () => {
    const context = { ...input, predictionsBank: bank, considerationIds: ["shifts"] };
    for (const [mode, extra] of [
      ["assess-feasibility", { predictionsBankId: "wrong-bank" }],
      ["score-pathway", { considerationIds: [], crisisRoles: [{ role: "local" }] }],
      ["assess-plain", {}],
    ]) {
      const sent = await sentRequest(mode, { ...context, ...extra });
      assert.doesNotMatch(JSON.stringify(sent), /activeConsiderations|considerationScope|FORGED/);
    }
  });
});

describe("jev-evaluator (fail-closed)", () => {
  it("rejects disallowed modes with 403", async () => {
    await assert.rejects(
      () => evaluateWithJev({ mode: "chat", context: {} }, { client: null }),
      (err) => err.status === 403 && err.code === "decisions_api_mode_disabled"
    );
    await assert.rejects(
      () => evaluateWithJev({ mode: "pose-challenge", context: {} }, { client: null }),
      (err) => err.status === 403 && err.code === "decisions_api_mode_disabled"
    );
  });

  it("fails closed with 503 when TypeSafe API key / client is missing", async () => {
    await assert.rejects(
      () =>
        evaluateWithJev(
          {
            mode: "assess-feasibility",
            context: { year: 2026, inventionHow: "Solar microgrid powers water pumps." },
          },
          { client: null }
        ),
      (err) => err.status === 503 && err.code === "decisions_api_key_missing"
    );
  });

  it("fails closed when the TypeSafe client throws or returns malformed output", async () => {
    const failingClient = {
      async systemOne() {
        throw new Error("socket hang up");
      },
    };
    await assert.rejects(
      () =>
        evaluateWithJev(
          { mode: "assess-plain", context: { inventionHow: "Community water rota." } },
          { client: failingClient }
        ),
      (err) => err.status === 503 && err.code === "decisions_api_unavailable"
    );

    const badClient = {
      async systemOne() {
        return { model: "jev-1.14.0", answers: null };
      },
    };
    await assert.rejects(
      () =>
        evaluateWithJev(
          { mode: "assess-plain", context: { inventionHow: "Community water rota." } },
          { client: badClient }
        ),
      (err) => err.status === 502 && err.code === "decisions_api_invalid_response"
    );
  });

  it("short-circuits fact-check with empty assessments without calling the client", async () => {
    let called = false;
    const client = {
      async systemOne() {
        called = true;
        return {};
      },
    };
    const out = await evaluateWithJev(
      {
        mode: "fact-check-argument",
        context: { year: 2026, claim: "Solar works.", assessments: { timings: [], pathways: [] } },
      },
      { client }
    );
    assert.equal(called, false);
    assert.equal(out.verdict, "reject");
    assert.equal(out.reasonCode, FACT_CHECK_OPTIONS.rejected_no_assessments.code);
  });

  it("returns predefined options, full untruncated grounding, and developer inspect trace on success", async () => {
    const longGrounding = `${"Lesson detail. ".repeat(300)}## Honest limits\nPilot one stall, not the whole coast.`;
    const mockClient = {
      async systemOne(req) {
        assert.ok(req.state.invention.howText.includes("Solar"));
        assert.ok(req.state.availableNow);
        assert.ok(req.state.nearHorizonStretch);
        assert.ok(req.state.farFutureNotReady);
        assert.ok(req.state.questGrounding.includes("## Honest limits"));
        return {
          model: "jev-1.14.0",
          usage: { input_tokens: 420, output_tokens: 0 },
          answers: {
            is_concrete_mechanism: { type: "noul", noul: 0.94 },
            is_physically_impossible: { type: "noul", noul: 0.02 },
            violates_hard_limit: { type: "noul", noul: 0.03 },
            requires_far_future_capability: { type: "noul", noul: 0.02 },
            requires_near_horizon_capability: { type: "noul", noul: 0.05 },
            supported_by_available_or_commodity: { type: "noul", noul: 0.95 },
            overclaims_demonstrated_scale: { type: "noul", noul: 0.06 },
          },
        };
      },
    };
    const out = await evaluateWithJev(
      {
        mode: "assess-feasibility",
        context: {
          year: 2026,
          inventionHow: "Solar PV powers drip irrigation pumps.",
          grounding: longGrounding,
        },
      },
      { client: mockClient, includeInspect: true }
    );
    assert.equal(out.source, "typesafe");
    assert.equal(out.timing.level, "green");
    assert.equal(out.timing.reasonCode, TIMING_OPTIONS.possible_in_year.code);
    assert.equal(out.llm.provider, "typesafe");
    assert.equal(out.llm.model, "jev-1.14.0");
    assert.equal(out._quotaTokens.inputTokens, 420);
  });

  it("evaluates assess-pathway-feasibility end-to-end through TypeSafe Jev with per-idea R&D context", async () => {
    const mockClient = {
      async systemOne(req) {
        assert.equal(req.state.pathway.parts.length, 2);
        assert.equal(req.state.pathway.parts[0].rdOutcome, "succeeded_via_extra_rd");
        assert.ok(req.questions.parts_integrate_coherently);
        assert.ok(req.questions.combined_introduces_far_future_claim);
        assert.ok(req.questions.combined_supported_by_parts_or_available);
        return {
          model: "jev-1.14.0",
          usage: { input_tokens: 510, output_tokens: 0 },
          answers: {
            parts_integrate_coherently: { type: "noul", noul: 0.9 },
            parts_contradict: { type: "noul", noul: 0.03 },
            combined_physically_impossible: { type: "noul", noul: 0.01 },
            combined_introduces_far_future_claim: { type: "noul", noul: 0.02 },
            combined_introduces_near_horizon_claim: { type: "noul", noul: 0.04 },
            combined_scale_or_handoff_gap: { type: "noul", noul: 0.05 },
            combined_supported_by_parts_or_available: { type: "noul", noul: 0.91 },
          },
        };
      },
    };
    const out = await evaluateWithJev(
      {
        mode: "assess-pathway-feasibility",
        context: {
          year: 2026,
          place: "Port Talbot, Wales",
          selectedTechIds: ["computing", "iot"],
          pathway: {
            howText: "R&D-hardened local workstation feeds thermal alerts to shift tablets.",
            hasCustomHow: false,
            needsBridge: false,
            ingredients: [
              {
                title: "Local workstation",
                techId: "computing",
                world: "bits",
                howText: "Runs local thermal models.",
                timingLevel: "yellow",
                rdBoost: { factor: 2 },
              },
              {
                title: "Shift tablet",
                techId: "iot",
                world: "split",
                howText: "Operators confirm every alert before turning valves.",
                timingLevel: "green",
              },
            ],
          },
        },
      },
      { client: mockClient, includeInspect: true }
    );
    assert.equal(out.source, "typesafe");
    assert.equal(out.timing.level, "green");
    assert.equal(out.timing.reasonCode, PATHWAY_TIMING_OPTIONS.rd_hardened_in_year.code);
    assert.equal(out.timing.reason, PATHWAY_TIMING_OPTIONS.rd_hardened_in_year.label);
    assert.equal(out._quotaTokens.inputTokens, 510);
  });
});

import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

describe("server.mjs FF_DECISIONS_API_ONLY=1 HTTP gating", () => {
  it("when enabled, blocks disabled routes/modes with 403, and fails closed without a TypeSafe key", async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "ff-decisions-only-"));
    const reservation = createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));

    const child = spawn(process.execPath, ["server.mjs"], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH,
        HOME: work,
        TMPDIR: os.tmpdir(),
        FF_SKIP_GAME_ENV_FILE: "1",
        FF_DECISIONS_API_ONLY: "1",
        FF_PORT: String(port),
        FF_HOST: "127.0.0.1",
        FF_QUESTS_DIR: path.join(work, "quests"),
        FF_QUESTS_REMOTE_URL: "off",
        FF_TRENDS_REMOTE_URL: "off",
        FF_USAGE_ENABLED: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const base = `http://127.0.0.1:${port}`;
    try {
      let health = null;
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`${base}/api/health`);
          if (r.ok) {
            health = await r.json();
            break;
          }
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      assert.ok(health, "server became healthy");
      assert.equal(health.config.FF_DECISIONS_API_ONLY, true);
      const page = await fetch(`${base}/`);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(html, /<html[^>]*data-decisions-api-only="1"/);
      assert.equal(health.coInventor, false);
      assert.equal(health.vision, false);
      assert.equal(health.features.tts, false);
      assert.equal(health.features.voice, false);
      assert.equal(health.ai, false);

      for (const route of ["/api/vision", "/api/idea-image", "/api/tts", "/api/co-invent-voice/session"]) {
        const res = await fetch(`${base}${route}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 403, `${route} must be 403`);
        const json = await res.json();
        assert.equal(json.error, "decisions_api_only_disabled");
      }

      for (const mode of ["chat", "pose-challenge", "idea-sparks", "workbench-lens"]) {
        const res = await fetch(`${base}/api/co-invent`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, context: {} }),
        });
        assert.equal(res.status, 403, `mode ${mode} must be 403`);
        const json = await res.json();
        assert.equal(json.error, "decisions_api_mode_disabled");
      }

      const failClosed = await fetch(`${base}/api/co-invent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "assess-feasibility",
          context: { year: 2026, inventionHow: "Solar PV powers clinic cold-chain freezers." },
        }),
      });
      assert.equal(failClosed.status, 503);
      const failJson = await failClosed.json();
      assert.equal(failJson.error, "decisions_api_key_missing");
      assert.equal(failJson.retryable, true);
    } finally {
      child.kill("SIGTERM");
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
});
