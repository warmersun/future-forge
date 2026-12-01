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
import {
  buildTypeSafeInspect,
  getTypeSafeClient,
  resolveTypeSafeModel,
} from "./typesafe-client.mjs";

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
  const payload = buildFastPayload(mode, context);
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
