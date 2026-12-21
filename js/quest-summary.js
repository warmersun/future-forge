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

/**
 * Player-facing quest summary (invent-banner lede).
 * Instance story — named person, place, what went wrong now.
 * Shared by schema, skill writers, seed fill, AI fallback.
 */

export const SUMMARY_CAP = 420;

export const SUMMARY_LOADING_COPY = "Shaping the job…";

/** Locked voice + recipe for every writer (skill, seed fill, generate-scenarios, fill-quest-summary). */
export const QUEST_SUMMARY_RECIPE = `QUEST SUMMARY (player-facing lede, max ${SUMMARY_CAP} chars):
One instance of the global problem. As short as clarity allows. The invent banner and every catalog card show the whole summary, so the first sentence is what a browsing player reads.
Voice and whether anyone is named are free. Do not pad to three sentences.
Naming the applicable emTech is allowed. Do not pad. Do not turn it into a law, a ban, or a bill.`;

export const FILL_QUEST_SUMMARY_SYSTEM = `You write ONE player-facing quest summary for Future Forge.
${QUEST_SUMMARY_RECIPE}
Return JSON only: { "summary": "…" }.`;

/**
 * @param {string|null|undefined} raw
 * @returns {string}
 */
export function clipSummary(raw) {
  return String(raw || "").trim().slice(0, SUMMARY_CAP);
}

const TITLE_CASE_WORD = /^(?:[A-Z][A-Za-z-]*|[A-Z]{2,}|and|of|the|for|in)$/;

/**
 * True when a summary opens as a topic label or an outcome, not an instance story.
 * @param {string|null|undefined} text
 */
export function isThemeWordLede(text) {
  const s = String(text || "").trim();
  if (!s) return false;
  if (/\bthis is about how far\b/i.test(s)) return true;
  if (/\bbuild your invention around\b/i.test(s)) return true;
  if (/^Invent a way\b/i.test(s)) return true;
  const m = /^([^.!?]+)\.\s+/.exec(s);
  if (!m) return false;
  const first = m[1].trim();
  const words = first.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 6) return false;
  const allTitle = words.every((w) => TITLE_CASE_WORD.test(w));
  const hasLowerContent = words.some(
    (w) => /^[a-z]/.test(w) && !/^(and|of|the|for|in)$/.test(w)
  );
  return allTitle && !hasLowerContent;
}

/**
 * @param {HTMLElement|null|undefined} el
 * @param {{ summary?: string, loading?: boolean }} [opts]
 */
export function paintMissionSummary(el, opts = {}) {
  if (!el) return;
  if (opts.loading) {
    el.hidden = false;
    el.removeAttribute("hidden");
    el.setAttribute("aria-busy", "true");
    el.classList.add("is-loading");
    el.textContent = SUMMARY_LOADING_COPY;
    return;
  }
  el.classList.remove("is-loading");
  el.removeAttribute("aria-busy");
  const text = clipSummary(opts.summary);
  if (!text) {
    el.hidden = true;
    el.setAttribute("hidden", "");
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.removeAttribute("hidden");
  el.textContent = text;
}

/** @type {Map<string, Promise<string>>} */
const summaryInflight = new Map();
const currentSummary = new WeakMap();

/**
 * Paint an authored summary, or request one when missing.
 * @param {object|null|undefined} mission
 * @param {HTMLElement|null|undefined} el
 * @param {() => Promise<{ summary?: string }>} request
 * @param {string} [scope] private owner and run partition, never sent to the model
 * @returns {Promise<string>}
 */
export async function ensureQuestSummary(mission, el, request, scope = "") {
  const key = JSON.stringify([scope, mission?.id, mission?.packageRef?.packageId, mission?.packageRef?.revision]);
  if (el) currentSummary.set(el, key);
  const existing = clipSummary(mission?.summary);
  if (existing) {
    paintMissionSummary(el, { summary: existing });
    return existing;
  }
  const id = String(mission?.id || "");
  if (!el || !id || typeof request !== "function") {
    paintMissionSummary(el, { summary: "" });
    return "";
  }
  paintMissionSummary(el, { loading: true });
  let p = summaryInflight.get(key);
  if (!p) {
    p = Promise.resolve()
      .then(() => request())
      .then((data) => clipSummary(data?.summary))
      .catch(() => "")
      .finally(() => summaryInflight.delete(key));
    summaryInflight.set(key, p);
  }
  const text = await p;
  if (currentSummary.get(el) !== key) return "";
  if (text && mission) mission.summary = text;
  paintMissionSummary(el, { summary: text });
  return text;
}
