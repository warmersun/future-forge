/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
*/

/**
 * Server-side TypeSafe (Jev) client wrapper. Never import from browser code.
 * Key lookup: FF_TYPESAFE_API_KEY, else TYPESAFE_API_KEY.
 * Model lookup: FF_TYPESAFE_MODEL, else TYPESAFE_DEFAULT_MODEL, else "jev-latest".
 */

import { TypeSafeClient } from "@typesafe-ai/sdk";

export const DEFAULT_TYPESAFE_MODEL = "jev-latest";
export const DEFAULT_TYPESAFE_TIMEOUT_MS = 12_000;

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {string}
 */
export function resolveTypeSafeApiKey(env = process.env) {
  const ff = String(env?.FF_TYPESAFE_API_KEY || "").trim();
  if (ff) return ff;
  return String(env?.TYPESAFE_API_KEY || "").trim();
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {boolean}
 */
export function hasTypeSafeApiKey(env = process.env) {
  return Boolean(resolveTypeSafeApiKey(env));
}

/**
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {string}
 */
export function resolveTypeSafeModel(env = process.env) {
  const m = String(
    env?.FF_TYPESAFE_MODEL || env?.TYPESAFE_DEFAULT_MODEL || ""
  ).trim();
  return m || DEFAULT_TYPESAFE_MODEL;
}

/**
 * JSON-safe snapshot of TypeSafe questions for Developer Mode AI inspect.
 * @param {Record<string, object>} [questions]
 */
export function jsonSafeQuestions(questions = {}) {
  const out = {};
  for (const [id, q] of Object.entries(questions || {})) {
    if (!q || typeof q !== "object") continue;
    out[id] = {
      type: q.type || null,
      instructions: q.instructions ?? null,
      criteria: q.criteria ?? null,
    };
  }
  return out;
}

/**
 * Build a compact, JSON-safe inspect trace for Developer Mode AI inspect.
 * @param {object|null|undefined} response
 * @param {{ mode?: string, state?: object, questions?: object, decisions?: object, ms?: number }} [extra]
 */
export function buildTypeSafeInspect(response, extra = {}) {
  return {
    provider: "typesafe",
    mode: extra.mode || null,
    model: response?.model || null,
    usage: response?.usage || null,
    ms: Number.isFinite(Number(extra.ms)) ? Math.max(0, Math.round(Number(extra.ms))) : null,
    state: extra.state || null,
    questions: jsonSafeQuestions(extra.questions || {}),
    answers: response?.answers || null,
    decisions: extra.decisions || null,
  };
}

/**
 * @param {{
 *   env?: NodeJS.ProcessEnv|Record<string, string|undefined>,
 *   apiKey?: string,
 *   model?: string,
 *   timeout?: number,
 *   fetch?: typeof fetch,
 *   logLevel?: "debug"|"info"|"warn"|"error"|"off",
 * }} [opts]
 * @returns {TypeSafeClient|null}
 */
export function getTypeSafeClient(opts = {}) {
  const env = opts.env || process.env;
  const apiKey =
    opts.apiKey != null
      ? String(opts.apiKey).trim()
      : resolveTypeSafeApiKey(env);
  if (!apiKey) return null;
  return new TypeSafeClient({
    apiKey,
    defaultModel: opts.model || resolveTypeSafeModel(env),
    timeout:
      Number.isFinite(opts.timeout) && opts.timeout > 0
        ? opts.timeout
        : DEFAULT_TYPESAFE_TIMEOUT_MS,
    logLevel: opts.logLevel || "warn",
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
}
