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

import { setTimeout as sleep } from "node:timers/promises";

const operations = new Set(["wish-sparks", "wish-match", "idea-sparks", "fill-quest-summary", "assess-feasibility",
  "card-art", "briefing-still", ...["seed", "discover", "define", "sit", "scamper"].map(m => `workbench-lens/${m}`)]);
export function cacheOperations(env = process.env) {
  if (!["observe", "read", "fill"].includes(env.FF_AI_CACHE_MODE)) return [];
  return [...new Set(String(env.FF_AI_CACHE_OPERATIONS || "").split(",").map(s => s.trim()).filter(s => operations.has(s)))];
}
function reject(code, status = 503) {
  throw Object.assign(new Error(code), { code, status });
}

// Never share a delivery promise: even simultaneous waiters have independent
// access checks, cancellations and receipts. Only the producing lease is shared.
export async function coordinateDeal({ spec, request, identity, cloud, generate, validate, privateResult,
  active = () => true, wait = sleep, deadline = Date.now() + 45_000, observe = () => {}, readOnly = false }) {
  const { scope, family, operation, positionless, imageBody } = spec;
  const { actor, runKey } = identity;
  const kind = imageBody ? "image" : "text";
  const base = { actor, runKey, scope, family, operation, kind, position: positionless ? 0 : identity.position,
    intent: request.intent, ...(request.previousSetRef ? { previousSetRef: request.previousSetRef } : {}) };
  const check = () => {
    if (!active()) reject("cancelled", 409);
    if (Date.now() >= deadline) reject("cache_wait_expired");
  };
  check();
  const lookupOnly = readOnly || request.intent === "resume";
  let state = await cloud(lookupOnly ? "status" : "claim", base);
  if (state?.state === "pending") observe("joined");
  for (let delay = 250; state?.state === "pending"; delay = Math.min(delay * 2, 1800)) {
    check();
    await wait(Math.min(delay + Math.floor(Math.random() * 100), deadline - Date.now()));
    check();
    state = await cloud("status", { ...base, slot: state.slot });
    if (!lookupOnly && state?.state === "vacant") {
      check();
      state = await cloud("claim", base);
    }
  }
  const { slot, attemptId } = state || {};
  const delivery = (deal, generated) => {
    if (!active()) reject("cancelled", 409);
    const { result, setRef, page } = deal;
    if (!result || !setRef || !Number.isSafeInteger(page) || page !== state.page || deal.slot !== slot ||
        (!generated && setRef !== state.setRef) || (request.intent === "resume" && !deal.replay)) reject("invalid_cache_delivery");
    const items = result.wishes || result.cards || result.ideas || [];
    const content = { v: 1, family, setRef, page,
      items: items.map((_, index) => ({ slot: index, itemRef: { setRef, index } })) };
    // A retransmitted publish is still this attempt's first fill, not a
    // second purchase. Replayed acquisitions must not add to credit savings.
    if (!generated && deal.replay) observe("replay");
    else observe(generated ? "generated" : "reused", deal.chargedHalfPoints);
    return imageBody ? { ok: true, cached: !generated, imageUrl: result.imageUrl, content }
      : { ...result, content };
  };
  if (state?.state === "ready") {
    check();
    return delivery(await cloud("acquire", { ...base, slot, setRef: state.setRef }), false);
  }
  if (lookupOnly || state?.state !== "owner" || !attemptId) reject("cache_unavailable");
  const attempt = { ...base, slot, attemptId };
  let dispatched = false;
  let reservation = null;
  let lost = false;
  let renewing = false;
  const timer = setInterval(async () => {
    if (lost || renewing) return;
    renewing = true;
    try { await cloud("renew", attempt); }
    catch (error) {
      // Never dispatch on a doubtful lease. Once dispatched, a transient
      // outage is not proof of expiry: publication checks the live lease again.
      if (!dispatched || (error?.status && error.status < 500)) lost = true;
    }
    finally { renewing = false; }
  }, 15_000);
  timer.unref();
  let finalized = false;
  let publishing = false;
  let finishing = false;
  try {
    check();
    const context = structuredClone(spec.context || {});
    if (state.avoidTitles?.length) {
      context.avoidTitles = state.avoidTitles;
      context.refresh = true;
    }
    const body = imageBody ? structuredClone(imageBody) : { mode: operation.split("/")[0], context, messages: [] };
    const out = await generate(body, async (reservationId) => {
      check();
      if (!reservationId || lost || reservation) reject("cache_dispatch_unavailable");
      reservation = reservationId;
      await cloud("dispatch", { ...attempt, reservationId });
      check();
      if (lost) reject("cache_dispatch_unavailable");
      dispatched = true;
    });
    if (!out.ok) throw Object.assign(new Error(out.error), out, { code: out.error });
    if (!dispatched || reservation !== out.reservationId || lost || !out.settlement?.ok || out.settlement.verified !== true || !Number.isSafeInteger(out.settlement.actualMicro) ||
        out.settlement.actualMicro < 0) reject("cache_unconfirmed_settlement");
    const clean = imageBody ? (out.result?.ok && out.result.imageUrl ? { result: { imageUrl: out.result.imageUrl } } : null)
      : validate(operation, out.result, context);
    const paid = { ...attempt, reservationId: reservation, parents: spec.parents || [] };
    if (clean?.result) {
      const payload = { ...paid, result: clean.result, titles: clean.titles || [],
        fingerprints: positionless ? [] : clean.fingerprints || [] };
      publishing = true;
      for (let n = 0; n < 2; n++) {
        let deal;
        try { deal = await cloud("publish", payload); }
        catch (error) {
          if (["cache_asset_missing", "cache_asset_corrupt", "cache_invalid_output", "payload_too_large"].includes(error.code)) break;
          if (error.status && error.status < 500) throw error;
          continue; // retry the same immutable publication, never inference
        }
        finalized = true;
        return delivery(deal, true);
      }
    }

    // This is the producer's own answer, not permission to make another call.
    // Do not invent a setRef, send the private answer to Cloud, or use fail()
    // to close a successful generation: fail() restores unpublished charges.
    const direct = clean || privateResult?.(operation, out.result, context);
    if (!direct?.result) reject("cache_invalid_output", 502);
    if (imageBody) {
      const { decodeCacheImage } = await import("./ai-cache-image.mjs");
      await decodeCacheImage(direct.result.imageUrl);
    }
    if (!active()) reject("cancelled", 409);
    const competitive = identity.competitive && !positionless;
    const fingerprints = competitive ? direct.fingerprints : [];
    if (competitive && !fingerprints?.length) reject("cache_invalid_output", 502);
    finishing = true;
    let closed;
    try { closed = await cloud("finish", { ...paid, fingerprints }); }
    catch (error) {
      // A total write outage must not discard a verified solo answer. Leave
      // reconciliation to Cloud. Never bypass a denial or a seat exclusion.
      if (competitive || (error.status && error.status < 500)) throw error;
    }
    if (closed && closed.state !== "private" && !(closed.state === "ready" && clean)) reject("invalid_cache_delivery");
    if (!closed && competitive) reject("cache_unavailable");
    finalized = true;
    if (closed?.state === "ready" && clean) {
      // Both publish responses were lost but the same attempt committed.
      return delivery({ ...closed, result: clean.result, chargedHalfPoints: closed.originalChargePoints * 2 }, true);
    }
    if (!active()) reject("cancelled", 409);
    observe("direct", closed ? out.settlement.actualMicro * 2 : undefined,
      !closed ? "cache_finish_unconfirmed" : clean ? "cache_write_failed" : "not_shareable");
    return imageBody ? { ok: true, cached: false, imageUrl: direct.result.imageUrl, privateDelivery: true }
      : { ...direct.result, privateDelivery: true };
  } catch (error) {
    // Only the store can verify an unpublished debit. Never retry inference.
    // A publication collision was already recovered; a finish collision rolled back.
    if (!finalized && (finishing || error.code !== "cache_collision")) {
      const uncertain = publishing || (dispatched && error.code !== "cache_invalid_output" &&
        error.quotaOutcome !== "settle" && error.quotaOutcome !== "release");
      try { await cloud("fail", { ...attempt, uncertain }); }
      catch { /* preserve the original error, including billing denials */ }
    }
    throw error;
  } finally { clearInterval(timer); }
}
