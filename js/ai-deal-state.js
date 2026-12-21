// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later

// Private progress is a cursor, not a receipt. The Cloud must verify every
// reference against the authenticated payer and run, even after Continue.
const uuid = value => typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
const hex = value => typeof value === "string" && /^[a-f\d]{64}$/.test(value);
// Even a minimal valid cursor needs more than 200 bytes. A valid 400 KB
// Continue snapshot fits below this guard. Never evict an accepted page.
export const MAX_SAVED_SERIES = 2048;
const valid = row => hex(row?.family) && uuid(row?.setRef) && Number.isSafeInteger(row?.page) && row.page > 0;

export function sanitizeDealState(raw) {
  if (!uuid(raw?.run) || !Array.isArray(raw.series) || raw.series.length > MAX_SAVED_SERIES) return null;
  const series = raw.series.filter(row => valid(row) && hex(row.key))
    .map(({ key, family, setRef, page }) => ({ key, family, setRef, page }));
  return { run: raw.run, series };
}

export function itemFields(itemRef, name = "itemRef") {
  return uuid(itemRef?.setRef) && Number.isInteger(itemRef.index) && itemRef.index >= 0 && itemRef.index < 8
    ? { [name]: { setRef: itemRef.setRef, index: itemRef.index } } : {};
}

async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export function createDealState(saved) {
  const restored = sanitizeDealState(saved);
  const run = restored?.run || crypto.randomUUID();
  const series = new Map((restored?.series || []).map(row => [row.key, row]));
  const pending = new Map();
  function send({ operation, selection = {}, more = false, seat = 1 }, request, active = () => true) {
    const cursor = JSON.stringify([seat, operation, selection]);
    if (pending.has(cursor)) return pending.get(cursor);
    const task = (async () => {
      const key = await hash(cursor);
      const previous = series.get(key);
      if (!active()) throw new Error("Stale game");
      const intent = previous ? more ? "more" : "resume" : "open";
      const result = await request({ v: 1, operation, selection, intent,
        ...(previous ? { previousSetRef: previous.setRef } : {}) });
      if (!active()) throw new Error("Stale game");
      // Already generated and charged. Never request again, synthesize a
      // receipt, or advance/erase the last successfully purchased page.
      if (result?.privateDelivery === true) {
        const image = operation === "card-art" || operation === "briefing-still";
        const rows = operation === "wish-sparks" ? result.wishes : operation === "wish-match" ? result.cards : result.ideas;
        const usable = image ? result.ok && /^data:image\/(jpeg|png|webp);base64,/.test(result.imageUrl) :
          result.source === "ai" && (operation === "assess-feasibility" ? ["green", "yellow", "red"].includes(result.timing?.level) :
            operation === "fill-quest-summary" ? result.summary?.trim() :
              Array.isArray(rows) && rows.length && rows.every(row => row && !row.itemRef));
        if (!usable || result.content || result.privateRequired || intent === "resume") throw new Error("Invalid private AI delivery");
        return result;
      }
      if (result?.privateRequired === true) return null;
      if (!result) throw new Error("Missing AI suggestion delivery");
      const c = result.content;
      const items = result.ideas || result.wishes || result.cards || [];
      if (c?.v !== 1 || !valid(c) || !Array.isArray(items) || !Array.isArray(c.items) || c.items.length !== items.length ||
          c.items.some((it, i) => it?.slot !== i || it.itemRef?.setRef !== c.setRef || it.itemRef.index !== i) ||
          c.page !== (previous ? previous.page + Number(more) : 1) || (previous && previous.family !== c.family) ||
          (previous && (previous.setRef === c.setRef) === Boolean(more))) throw new Error("Invalid AI suggestion delivery");
      // A one-shot open is already idempotent. Don't evict competitive
      // progression just because a batch contains many illustrations.
      if (operation === "idea-sparks" || operation.startsWith("workbench-lens/")) {
        series.set(key, { key, family: c.family, setRef: c.setRef, page: c.page });
      }
      return result;
    })().finally(() => pending.delete(cursor));
    pending.set(cursor, task);
    return task;
  }
  return { run, send, snapshot: () => ({ run, series: [...series.values()] }) };
}
