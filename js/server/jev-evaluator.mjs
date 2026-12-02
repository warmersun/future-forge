/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
*/

/**
 * Server-side orchestrator for TypeSafe.AI (Jev) evaluations under FF_DECISIONS_API_ONLY.
 *
 * Fail-closed: never falls back to Grok or regex heuristics.
 * If the API key is missing, a mode is disallowed, or the TypeSafe call fails,
 * throws a structured error so the client can surface a retryable error state.
 */

import { DECISIONS_API_ALLOWED_MODES } from "../data.js";
import { buildFastPayload } from "./fast-eval.mjs";
import { JEV_MODE_BUILDERS } from "../sim/jev-decisions.js";
import { predictionsBankForContext } from "../companion-context.js";
import { getCachedRemoteTrends } from "../trends-remote.mjs";
import {
  buildTypeSafeInspect,
  getTypeSafeClient,
  resolveTypeSafeModel,
} from "./typesafe-client.mjs";

const JEV_GROUNDING_CAP = 16_000;
const JEV_BRIEFING_CAP = 8_000;

function fullGroundingOf(context) {
  const g =
    (typeof context?.grounding === "string" && context.grounding.trim()) ||
    (typeof context?.mission?.grounding === "string" &&
      context.mission.grounding.trim()) ||
    "";
  return g ? g.slice(0, JEV_GROUNDING_CAP) : null;
}

function fullBriefingOf(context) {
  const raw =
    (typeof context?.briefMd === "string" && context.briefMd) ||
    (typeof context?.briefing === "string" && context.briefing) ||
    (typeof context?.mission?.briefMd === "string" && context.mission.briefMd) ||
    "";
  const text = String(raw).trim();
  return text ? text.slice(0, JEV_BRIEFING_CAP) : null;
}

function rawRulesOf(context) {
  const raw = context?.rules || context?.mission?.rules || [];
  if (!Array.isArray(raw) || !raw.length) return null;
  return raw.slice(0, 12).map((r) => ({
    id: r?.id || null,
    kind: r?.kind || null,
    label: String(r?.label || "").trim().slice(0, 120),
    body: String(r?.body || "").trim().slice(0, 400),
    status: r?.status === "suspended" ? "suspended" : "active",
  }));
}

function questTrendsOf(context) {
  const raw = Array.isArray(context?.trends)
    ? context.trends
    : Array.isArray(context?.mission?.trends)
      ? context.mission.trends
      : [];
  return raw.length ? raw : null;
}

/**
 * Enrich the fast-eval payload specifically for Jev without altering legacy
 * buildFastPayload contracts: passes full untruncated quest grounding/briefing,
 * active rules, and the full server-layered curated capability catalog.
 */
function enrichPayloadForJev(mode, payload, context, opts = {}) {
  if (!payload || typeof payload !== "object") return payload;
  const enriched = { ...payload };

  if (
    mode === "assess-feasibility" ||
    mode === "assess-pathway-feasibility" ||
    mode === "score-pathway" ||
    mode === "fact-check-argument"
  ) {
    const fullGrounding = fullGroundingOf(context);
    if (fullGrounding) enriched.grounding = fullGrounding;
    const fullBriefing = fullBriefingOf(context);
    if (fullBriefing) enriched.briefing = fullBriefing;
    const rules = rawRulesOf(context);
    if (rules) enriched.rules = rules;
  }

  if (mode === "assess-feasibility" || mode === "assess-pathway-feasibility") {
    const remoteTrends = Array.isArray(opts.remoteTrends)
      ? opts.remoteTrends
      : getCachedRemoteTrends();
    if (remoteTrends.length) enriched.remoteTrends = remoteTrends;
    const questTrends = questTrendsOf(context);
    if (questTrends) enriched.questTrends = questTrends;
    const bank = predictionsBankForContext(context);
    if (bank) enriched.predictionsBank = bank;
  }

  return enriched;
}

/**
 * Create a structured HTTP-aware error for fail-closed Decisions API behavior.
 * @param {string} code
 * @param {string} message
 * @param {number} status
 */
export function decisionsApiError(code, message, status = 503) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  err.decisionsApi = true;
  return err;
}

/**
 * Execute one of the 6 allowed evaluation modes directly against TypeSafe Jev.
 *
 * @param {object} body - Request body from POST /api/co-invent
 * @param {{
 *   client?: { systemOne: (req: object, opts?: object) => Promise<object> } | null,
 *   env?: NodeJS.ProcessEnv,
 *   model?: string,
 *   signal?: AbortSignal,
 *   includeInspect?: boolean,
 * }} [opts]
 */
export async function evaluateWithJev(body = {}, opts = {}) {
  const mode = String(body?.mode || "chat");
  if (!DECISIONS_API_ALLOWED_MODES.has(mode) || !JEV_MODE_BUILDERS[mode]) {
    throw decisionsApiError(
      "decisions_api_mode_disabled",
      `Mode "${mode}" is disabled when FF_DECISIONS_API_ONLY is enabled.`,
      403
    );
  }

  const context = body?.context && typeof body.context === "object" ? body.context : {};
  const payload = enrichPayloadForJev(mode, buildFastPayload(mode, context), context, opts);
  const spec = JEV_MODE_BUILDERS[mode];
  const built = spec.build(payload);

  // Short-circuit deterministic pre-checks (e.g. fact-check with no settled assessments,
  // or evaluate-convergence with no neighbors, or score-pathway with no crisis roles).
  if (!built.questions || !Object.keys(built.questions).length) {
    const decided = spec.decide({}, payload, built.meta);
    return {
      ...decided,
      ...(opts.includeInspect
        ? {
            llm: buildTypeSafeInspect(null, {
              mode,
              state: built.state,
              questions: built.questions || {},
              decisions: decided,
              ms: 0,
            }),
          }
        : {}),
    };
  }

  const client =
    opts.client !== undefined ? opts.client : getTypeSafeClient({ env: opts.env });
  if (!client) {
    throw decisionsApiError(
      "decisions_api_key_missing",
      "TypeSafe API key is not configured (set FF_TYPESAFE_API_KEY or TYPESAFE_API_KEY).",
      503
    );
  }

  const model = opts.model || resolveTypeSafeModel(opts.env);
  const started = Date.now();
  let response;
  const jsonChars = (value) => {
    try {
      return JSON.stringify(value ?? null).length;
    } catch {
      return -1;
    }
  };
  const bucket = built.state?.availableNow;
  const near = built.state?.nearHorizonStretch;
  const far = built.state?.farFutureNotReady;
  const sizeSnap = {
    mode,
    model,
    stateChars: jsonChars(built.state),
    questionsChars: jsonChars(built.questions),
    questionCount: Object.keys(built.questions || {}).length,
    groundingChars: jsonChars(built.state?.questGrounding),
    briefingChars: jsonChars(built.state?.questBriefing),
    rulesChars: jsonChars(built.state?.questRules),
    availableNowChars: jsonChars(bucket),
    availableMilestoneCount: Array.isArray(bucket?.milestones) ? bucket.milestones.length : 0,
    nearChars: jsonChars(near),
    nearMilestoneCount: Array.isArray(near?.milestones) ? near.milestones.length : 0,
    farChars: jsonChars(far),
    farMilestoneCount: Array.isArray(far?.milestones) ? far.milestones.length : 0,
    backcastChars: jsonChars(built.state?.backcastOptions),
    acceptedFactsChars: jsonChars(built.state?.acceptedFacts),
    remoteTrendCount: Array.isArray(payload?.remoteTrends) ? payload.remoteTrends.length : 0,
    questTrendCount: Array.isArray(payload?.questTrends) ? payload.questTrends.length : 0,
    bankTrendCount: Array.isArray(payload?.predictionsBank?.trends)
      ? payload.predictionsBank.trends.length
      : 0,
    howChars: String(built.state?.invention?.howText || "").length,
  };
  // #region agent log
  fetch('http://127.0.0.1:7253/ingest/8efc81da-0202-467c-bc72-ac686e5a23d2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'47e552'},body:JSON.stringify({sessionId:'47e552',runId:'pre-fix',hypothesisId:'A-E',location:'jev-evaluator.mjs:evaluateWithJev',message:'typesafe request size',data:sizeSnap,timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  try {
    response = await client.systemOne(
      {
        model,
        state: built.state,
        questions: built.questions,
      },
      opts.signal ? { signal: opts.signal } : undefined
    );
  } catch (e) {
    // #region agent log
    fetch('http://127.0.0.1:7253/ingest/8efc81da-0202-467c-bc72-ac686e5a23d2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'47e552'},body:JSON.stringify({sessionId:'47e552',runId:'pre-fix',hypothesisId:'A-E',location:'jev-evaluator.mjs:evaluateWithJev:catch',message:'typesafe request failed',data:{...sizeSnap,status:e?.status||null,error:String(e?.message||'').slice(0,300)},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
    const err = decisionsApiError(
      "decisions_api_unavailable",
      `Assessment unavailable: ${e?.message || "TypeSafe request failed"}`,
      e?.status >= 400 && e?.status < 600 ? e.status : 503
    );
    err.cause = e;
    throw err;
  }

  const ms = Date.now() - started;
  if (!response || typeof response.answers !== "object" || !response.answers) {
    throw decisionsApiError(
      "decisions_api_invalid_response",
      "Assessment unavailable: malformed response from TypeSafe API.",
      502
    );
  }

  const decided = spec.decide(response.answers, payload, built.meta);
  const inputTokens = Number(response?.usage?.input_tokens) || 0;
  const outputTokens = Number(response?.usage?.output_tokens) || 0;

  return {
    ...decided,
    _quotaTokens: { inputTokens, outputTokens },
    _typesafeUsage: response?.usage || null,
    _typesafeModel: response?.model || model,
    ...(opts.includeInspect
      ? {
          llm: buildTypeSafeInspect(response, {
            mode,
            state: built.state,
            questions: built.questions,
            decisions: decided,
            ms,
          }),
        }
      : {}),
  };
}
