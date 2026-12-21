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
 * Quest briefing — captions + pager overlay Future Vision.
 * Walk: each beat swaps the same pane's still. Authored `imageUrl` wins, then
 * the theme postcard. Imagine only when a beat has `imagePrompt`. Does not
 * write those URLs into VisionRenderer.currentUrl.
 * Walk fills the viewport (`body.is-quest-briefing`) until Start inventing.
 * That restores invent/pathway vision, the workshop, and a compact recap.
 */

import { attachReadAloud, pruneDetachedReadAloud, stopReadAloudFor } from "./read-aloud.js";
import { escapeHtml, renderMarkdownSafe } from "./md-lite.js";
import { apiFetch } from "./auth.js";
import { GAME } from "./data.js";
import { getClientSessionId } from "./client-session.js";
import { dataUrlToBlobUrl } from "./vision.js?v=deals-2";
import {
  briefBeatArtId,
  briefBeatAuthoredUrl,
  briefBeatImagePrompt,
  briefBeatStillUrl,
  briefBeatWantsImagine,
  captionMdFromBeatBody,
  compactRecapFromBeats,
  outcomeJobFromMission,
  resolveBriefBeats,
  splitMarkdownSections,
} from "./brief-beats.js";
import { markQuestBriefed } from "./quest-ratings.js";

const STORAGE_PREFIX = "ff.briefing.done.";
const SPEAK_MIN = 12;
const ART_CACHE_CAP = 24;
const FULLSCREEN_CLASS = "is-quest-briefing";

/** @type {WeakMap<HTMLElement, BriefingRecord>} */
const records = new WeakMap();

let lastPaint = null;
let keysBound = false;
let artGen = 0;

/** @typedef {{raw: string, display: string}} BriefFrame */
/** @type {Map<string, BriefFrame>} */
const artCache = new Map();
/** @type {Map<string, Promise<BriefFrame|null>>} */
const artInflight = new Map();

/**
 * @typedef {{
 *   visionRoot: HTMLElement,
 *   sceneEl: HTMLElement|null,
 *   mission: object,
 *   cacheScope: string,
 *   ownerKey: string,
 *   getCacheScope?: (mission: object) => string,
 *   fetchSharedBeat?: (args: object) => Promise<object>,
 *   missionId: string,
 *   fingerprint: string,
 *   beats: object[],
 *   briefMd: string,
 *   jobLine: string,
 *   place: string,
 *   globalId: string,
 *   meters: Array<{ label: string, value: number, winMax: number, description: string }>,
 *   index: number,
 *   mode: "walk" | "off",
 *   onChange: ((snap: BriefingSnapshot) => void) | null,
 * }} BriefingRecord
 */

/**
 * @typedef {{
 *   used: boolean,
 *   active: boolean,
 *   mode: string,
 *   index: number,
 *   beats: object[],
 *   beat: object | null,
 *   jobLine: string,
 *   missionId: string,
 * }} BriefingSnapshot
 */

export function briefingStorageKey(missionId) {
  const id = String(missionId || "").trim().slice(0, 80);
  if (!id) return "";
  return `${STORAGE_PREFIX}${id}`;
}

export function isBriefingDismissed(missionId, storage) {
  const key = briefingStorageKey(missionId);
  if (!key) return false;
  const store = storage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  try {
    return store?.getItem?.(key) === "1";
  } catch {
    return false;
  }
}

export function setBriefingDismissed(missionId, done, storage) {
  const key = briefingStorageKey(missionId);
  if (!key) return;
  const store = storage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  try {
    if (done) store?.setItem?.(key, "1");
    else store?.removeItem?.(key);
  } catch {
    /* private mode */
  }
}

export function lastBriefingPaint() {
  return lastPaint;
}

/** True when this Future Vision canvas is showing the cartoon walk. */
export function briefingOwnsRoot(root) {
  return Boolean(root?.classList?.contains?.("is-briefing"));
}

/** Left-column copy when there is no briefMd/scene walk. */
export function sceneCopyFromMission(mission) {
  return String(
    mission?.briefMd || mission?.scene || mission?.problem || mission?.description || ""
  ).trim();
}

/**
 * Persistent "Your job" in the challenge banner (solo + Friends). Skippers still see the outcome.
 * @param {HTMLElement|null|undefined} el
 * @param {object|null|undefined} mission
 * @param {{ summary?: string, beats?: object[] }} [opts]
 */
export function paintQuestJob(el, mission, opts = {}) {
  if (!el) return "";
  const line = outcomeJobFromMission(mission, opts);
  if (!line) {
    el.hidden = true;
    el.setAttribute?.("hidden", "");
    el.textContent = "";
    return "";
  }
  el.hidden = false;
  el.removeAttribute?.("hidden");
  el.innerHTML = `<span class="quest-job-kicker">Your job</span> ${escapeHtml(line)}`;
  return line;
}

/**
 * Drop overlay so a new Quest cannot inherit the previous one.
 * @param {{ missionId?: string, clearDismissed?: boolean, storage?: Storage }} [opts]
 */
export function resetQuestBriefing(opts = {}) {
  artGen += 1;
  artInflight.clear();
  lastPaint = emptySnap();
  if (typeof document !== "undefined") {
    // Off-mode records drop the is-briefing class, so a query for that class
    // misses them. WeakMap has no key list; every vision root still in the
    // document is dropped so the same canvas cannot reuse mode "off".
    document.querySelectorAll(".vision-canvas-wrap").forEach((root) => {
      records.delete(root);
      root.classList.remove("is-briefing");
      delete root.dataset.briefingKey;
      root.querySelectorAll(".quest-briefing-overlay").forEach((el) => el.remove());
      removeReplayChip(root);
    });
    const docs = [document];
    const secondDoc = typeof window !== "undefined" ? window.__ffSecondDoc : null;
    if (secondDoc && secondDoc !== document) docs.push(secondDoc);
    for (const d of docs) {
      d.querySelectorAll(".quest-briefing-overlay").forEach((el) => el.remove());
      d.querySelectorAll(".quest-briefing-replay").forEach((el) => el.remove());
      d.querySelectorAll(".vision-canvas-wrap.is-briefing").forEach((el) => {
        el.classList.remove("is-briefing");
        delete el.dataset.briefingKey;
        records.delete(el);
      });
      d.body?.classList?.remove?.(FULLSCREEN_CLASS);
    }
    document
      .querySelectorAll(".challenge-banner.is-briefing-walk, .challenge-banner.is-briefing-recap")
      .forEach((el) => {
        el.classList.remove("is-briefing-walk", "is-briefing-recap");
      });
    document
      .querySelectorAll(
        ".quest-briefing-host, #ws-mission-scene, #hs-play-mission-scene, #mp-mission-scene"
      )
      .forEach((el) => {
        el.classList.remove("quest-briefing-host", "quest-brief");
        delete el.dataset.briefingKey;
        el.innerHTML = "";
        el.hidden = false;
      });
    setQuestBriefingFullscreen(false);
  }
  if (opts.clearDismissed) {
    clearAllBriefingDismissed(opts.storage);
  } else if (opts.missionId) {
    setBriefingDismissed(opts.missionId, false, opts.storage);
  }
}

function clearAllBriefingDismissed(storage) {
  const store =
    storage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  if (!store?.key || typeof store.length !== "number") return;
  try {
    const keys = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {
    /* private mode */
  }
}

// Keep the owner private: it never goes into the DOM fingerprint or image request.
function briefingOwnerKey(mission, scope) {
  const ref = mission?.packageRef || mission?.runWorld?.packageRef;
  return JSON.stringify([scope, mission?.id, ref?.packageId, ref?.questId, ref?.revision, mission?.seedId]);
}

function ownsBriefing(rec) {
  return records.get(rec.visionRoot) === rec && rec.generation === artGen &&
    rec.ownerKey === briefingOwnerKey(rec.mission, rec.getCacheScope?.(rec.mission) || "");
}

/**
 * Overlay captions on Future Vision. Left `sceneEl` is cleared (board stays).
 * Nonempty scope opts into foreground-only shared art. The adapter receives
 * the local body for context, not permission to send a raw shared prompt.
 *
 * @param {HTMLElement|null|undefined} visionRoot — `.vision-canvas-wrap`
 * @param {object|null|undefined} mission
 * @param {{
 *   sceneEl?: HTMLElement|null,
 *   summary?: string,
 *   globalId?: string,
 *   superheroMode?: boolean,
 *   getCacheScope?: (mission: object) => string,
 *   fetchSharedBeat?: (args: { mission: object, beat: object, beatIndex: number, body: object }) => Promise<{ok: boolean, imageUrl?: string}>,
 *   onFrameReady?: (frame: { index: number, url: string, caption: string }) => void,
 *   onChange?: (snap: BriefingSnapshot) => void,
 *   storage?: Storage,
 * }} [opts]
 */
export function paintQuestBriefing(visionRoot, mission, opts = {}) {
  const empty = emptySnap();
  if (!visionRoot) {
    lastPaint = empty;
    return empty;
  }

  const briefMd = String(mission?.briefMd || "").trim();
  const scene = String(mission?.scene || "").trim();
  const sceneEl = opts.sceneEl || null;
  if (sceneEl) {
    sceneEl.innerHTML = "";
    sceneEl.hidden = true;
  }

  if (!briefMd && !scene) {
    unmountOverlay(visionRoot);
    lastPaint = empty;
    if (sceneEl) {
      sceneEl.hidden = false;
      sceneEl.textContent = sceneCopyFromMission(mission);
      sceneEl.closest?.(".challenge-banner")?.classList?.remove?.(
        "is-briefing-walk",
        "is-briefing-recap"
      );
    }
    return empty;
  }

  const beats = resolveBriefBeats(mission, {
    summary: opts.summary,
    title: mission?.title,
  });
  if (!beats.length) {
    unmountOverlay(visionRoot);
    lastPaint = empty;
    if (sceneEl) {
      sceneEl.hidden = false;
      sceneEl.textContent = scene || mission?.problem || mission?.description || "";
    }
    return empty;
  }

  const missionId = String(mission?.id || "").trim() || "quest";
  const fingerprint = `${missionId}|${beats.map((b) => b.id).join(",")}`;
  const jobLine = outcomeJobFromMission(mission, {
    summary: opts.summary,
    title: mission?.title,
    beats,
    encourageCopy: mission?.spotlight?.encourageCopy,
  });
  const place = String(mission?.place || "").trim();
  const globalId = String(opts.globalId || mission?.globalId || "").trim();
  const meters = extractBriefingMeters(mission);
  const dismissed = isBriefingDismissed(missionId, opts.storage);
  if (dismissed) markQuestBriefed(missionId);

  const inventLabel = String(opts.inventLabel || "").trim() || "Start inventing";
  const superheroMode = Boolean(opts.superheroMode);
  const onFrameReady = typeof opts.onFrameReady === "function" ? opts.onFrameReady : null;
  const cacheScope = opts.getCacheScope?.(mission) || "";
  const ownerKey = briefingOwnerKey(mission, cacheScope);
  let rec = records.get(visionRoot);
  if (!rec || rec.fingerprint !== fingerprint || rec.ownerKey !== ownerKey || rec.generation !== artGen) {
    delete visionRoot.dataset.briefingKey;
    if (rec?.mode === "walk") {
      const img = visionRoot.querySelector(".vision-image");
      if (img) img.hidden = true;
    }
    rec = {
      visionRoot,
      generation: artGen,
      ownerKey,
      cacheScope,
      sceneEl,
      missionId,
      fingerprint,
      beats,
      briefMd: briefMd || scene,
      jobLine,
      place,
      globalId,
      meters,
      inventLabel,
      superheroMode,
      onFrameReady,
      index: 0,
      mode: dismissed ? "off" : "walk",
      onChange: typeof opts.onChange === "function" ? opts.onChange : null,
    };
    records.set(visionRoot, rec);
    bindHost(visionRoot);
  } else {
    rec.beats = beats;
    rec.briefMd = briefMd || scene;
    rec.jobLine = jobLine;
    rec.place = place;
    rec.globalId = globalId;
    rec.meters = meters;
    rec.inventLabel = inventLabel;
    rec.superheroMode = superheroMode;
    if (onFrameReady) rec.onFrameReady = onFrameReady;
    rec.missionId = missionId;
    rec.sceneEl = sceneEl;
    if (typeof opts.onChange === "function") rec.onChange = opts.onChange;
  }

  rec.mission = mission;
  rec.getCacheScope = opts.getCacheScope;
  rec.fetchSharedBeat = opts.fetchSharedBeat;
  if (rec.index >= rec.beats.length) rec.index = Math.max(0, rec.beats.length - 1);
  if (rec.index < 0) rec.index = 0;

  paintDom(rec);
  bindKeys();
  if (rec.mode === "walk") requestBeatArt(rec, rec.index, true);
  const snap = snapshot(rec);
  lastPaint = snap;
  return snap;
}

function emptySnap() {
  return {
    used: false,
    active: false,
    mode: "",
    index: 0,
    beats: [],
    beat: null,
    jobLine: "",
    missionId: "",
  };
}

function snapshot(rec) {
  const beat = rec.mode === "walk" ? rec.beats[rec.index] || null : null;
  return {
    used: true,
    active: rec.mode === "walk",
    mode: rec.mode,
    index: rec.index,
    beats: rec.beats,
    beat,
    jobLine: rec.jobLine,
    missionId: rec.missionId,
  };
}

function unmountOverlay(root) {
  if (!root) return;
  removeReplayChip(root);
  root.querySelectorAll(".quest-briefing-overlay").forEach((el) => el.remove());
  root.classList.remove("is-briefing");
  delete root.dataset.briefingKey;
  records.delete(root);
  const banner =
    root.closest?.(".workshop-layout")?.querySelector?.(".challenge-banner") || null;
  banner?.classList?.remove?.("is-briefing-walk", "is-briefing-recap");
  setQuestBriefingFullscreen(false, root);
}

/** Walk owns the viewport. Off, unmount, and reset give the workshop back. */
function setQuestBriefingFullscreen(on, root = null) {
  if (typeof document === "undefined") return;
  const owner = root?.ownerDocument;
  const inSecondPane = Boolean(
    owner && owner !== document && owner.body?.classList?.contains?.("ff-second-pane")
  );
  if (inSecondPane) {
    document.body?.classList?.remove?.(FULLSCREEN_CLASS);
    owner.body?.classList?.toggle?.(FULLSCREEN_CLASS, Boolean(on));
    return;
  }
  document.body?.classList?.toggle?.(FULLSCREEN_CLASS, Boolean(on));
}

function clearBriefing(el) {
  if (!el) return;
  el.querySelectorAll?.(".quest-briefing-overlay")?.forEach?.((n) => n.remove());
  el.classList.remove("quest-briefing-host", "quest-brief", "is-briefing");
  delete el.dataset.briefingKey;
  records.delete(el);
}

function bindHost(root) {
  if (root.dataset.briefingBound === "1") return;
  root.dataset.briefingBound = "1";
  root.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-brief]");
    if (!btn || !root.contains(btn)) return;
    ev.preventDefault();
    const rec = records.get(root);
    if (!rec) return;
    onBriefAction(rec, btn.getAttribute("data-brief"), btn.getAttribute("data-brief-i"));
  });
}

function bindKeys() {
  if (keysBound || typeof document === "undefined") return;
  keysBound = true;
  document.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const tag = String(ev.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (ev.target?.isContentEditable) return;
    const rec = activeWalkRecord();
    if (!rec) return;
    if (ev.key === "ArrowRight" || ev.key === " ") {
      ev.preventDefault();
      step(rec, 1);
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      step(rec, -1);
    }
  });
}

function activeWalkRecord() {
  if (typeof document === "undefined") return null;
  const docs = [document];
  const secondDoc = typeof window !== "undefined" ? window.__ffSecondDoc : null;
  if (secondDoc && secondDoc !== document) docs.push(secondDoc);
  for (const d of docs) {
    for (const el of d.querySelectorAll(".vision-canvas-wrap.is-briefing")) {
      const rec = records.get(el);
      if (rec?.mode === "walk" && el.offsetParent !== null) return rec;
    }
  }
  return null;
}

function onBriefAction(rec, action, indexRaw) {
  if (!ownsBriefing(rec)) return;
  switch (action) {
    case "back":
      step(rec, -1);
      break;
    case "next":
      step(rec, 1);
      break;
    case "done":
    case "invent":
      finishBriefingWalk(rec);
      break;
    case "replay":
      rec.mode = "walk";
      rec.index = 0;
      setBriefingDismissed(rec.missionId, false);
      commit(rec);
      break;
    case "dot": {
      const i = Number(indexRaw);
      if (Number.isInteger(i) && i >= 0 && i < rec.beats.length) {
        rec.mode = "walk";
        rec.index = i;
        commit(rec);
      }
      break;
    }
    default:
      break;
  }
}

function step(rec, delta) {
  if (rec.mode !== "walk" || !ownsBriefing(rec)) return;
  const next = rec.index + delta;
  if (next < 0) return;
  if (next >= rec.beats.length) {
    finishBriefingWalk(rec);
    return;
  }
  rec.index = next;
  commit(rec);
}

function finishBriefingWalk(rec) {
  rec.mode = "off";
  setBriefingDismissed(rec.missionId, true);
  markQuestBriefed(rec.missionId);
  commit(rec);
}

function commit(rec) {
  rec.failedArtKey = null; // Explicit navigation or replay may retry a failed frame.
  paintDom(rec);
  if (rec.mode === "walk") requestBeatArt(rec, rec.index, true);
  const snap = snapshot(rec);
  lastPaint = snap;
  try {
    rec.onChange?.(snap);
  } catch {
    /* ignore */
  }
}

function bannerFromRec(rec) {
  const fromScene = rec?.sceneEl?.closest?.(".challenge-banner");
  if (fromScene) return fromScene;
  return rec?.visionRoot?.closest?.(".workshop-layout")?.querySelector?.(".challenge-banner") || null;
}

function syncBannerMode(rec) {
  const banner = bannerFromRec(rec);
  if (!banner?.classList) return;
  const walk = rec.mode === "walk";
  const recap = rec.mode === "off";
  banner.classList.toggle("is-briefing-walk", walk);
  banner.classList.toggle("is-briefing-recap", recap);
}

function paintDom(rec) {
  const root = rec.visionRoot;
  const paintKey = `${rec.fingerprint}|${rec.mode}|${rec.index}`;
  syncBannerMode(rec);
  setQuestBriefingFullscreen(rec.mode === "walk", root);

  if (rec.mode === "off") {
    root.querySelectorAll(".quest-briefing-overlay").forEach((el) => el.remove());
    root.classList.remove("is-briefing");
    root.dataset.briefingKey = paintKey;
    paintLeftBrief(rec);
    ensureReplayChip(rec);
    pruneDetachedReadAloud();
    return;
  }

  if (rec.sceneEl) {
    rec.sceneEl.innerHTML = "";
    rec.sceneEl.hidden = true;
    rec.sceneEl.classList.remove("quest-brief");
  }
  removeReplayChip(root);
  root.classList.add("is-briefing");
  if (root.dataset.briefingKey === paintKey && root.querySelector(".quest-briefing-overlay")) {
    return;
  }
  root.dataset.briefingKey = paintKey;

  let overlay = root.querySelector(".quest-briefing-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "quest-briefing-overlay";
    root.appendChild(overlay);
  }
  paintWalkOverlay(overlay, rec);

  pruneDetachedReadAloud();
  const speak = overlay.querySelector(".quest-briefing-speak");
  if (speak) {
    attachReadAloud(speak, { minChars: SPEAK_MIN, continueOnChange: true });
  }
}

/**
 * First paint writes the full overlay. Later beats keep `.quest-briefing-speak`
 * so a playing speaker can follow the new caption.
 * @param {HTMLElement} overlay
 * @param {BriefingRecord} rec
 */
function paintWalkOverlay(overlay, rec) {
  const speak = overlay.querySelector(".quest-briefing-speak");
  const body = speak?.querySelector(".quest-briefing-body");
  const nav = overlay.querySelector(".quest-briefing-nav");
  if (!speak || !body || !nav) {
    overlay.innerHTML = renderWalk(rec);
    return;
  }
  syncWalkKicker(overlay, speak, rec.beats[rec.index]);
  body.innerHTML = overlayCaptionHtml(rec.beats[rec.index]);
  syncWalkMeters(overlay, nav, rec);
  nav.innerHTML = renderWalkNavInner(rec);
}

/**
 * Extract 0–5 crisis meters (label, value, winMax, description) from either a
 * normalized mission ({ pressure: { Label: 3 }, pressureDesc: { Label: "..." } })
 * or a structured mission ({ pressure: { local: { label, pressure, description } } }).
 * @param {object|null|undefined} mission
 * @returns {Array<{ label: string, value: number, winMax: number, description: string }>}
 */
export function extractBriefingMeters(mission) {
  if (!mission || typeof mission !== "object") return [];
  const raw = mission.pressure && typeof mission.pressure === "object" ? mission.pressure : null;
  const out = [];
  if (raw) {
    const descs =
      mission.pressureDesc && typeof mission.pressureDesc === "object"
        ? mission.pressureDesc
        : {};
    const wins =
      mission.winMax && typeof mission.winMax === "object" ? mission.winMax : {};
    for (const [key, val] of Object.entries(raw)) {
      if (val && typeof val === "object" && !Array.isArray(val)) {
        const label = String(val.label || val.name || key || "").trim();
        if (!label) continue;
        const num = Number(val.pressure ?? val.value ?? 2);
        const value = Number.isFinite(num) ? Math.max(0, Math.min(5, Math.round(num))) : 2;
        const wm = Number(val.winMax ?? 1);
        const winMax = Number.isFinite(wm) ? Math.max(0, Math.min(5, Math.round(wm))) : 1;
        const description = String(val.description || val.desc || descs[label] || "").trim();
        out.push({ label, value, winMax, description });
      } else if (typeof val === "number" && Number.isFinite(val)) {
        const label = String(key || "").trim();
        if (!label) continue;
        const value = Math.max(0, Math.min(5, Math.round(val)));
        const wm = Number(wins[label] ?? 1);
        const winMax = Number.isFinite(wm) ? Math.max(0, Math.min(5, Math.round(wm))) : 1;
        const description = String(descs[label] || "").trim();
        out.push({ label, value, winMax, description });
      }
    }
  } else if (mission.crisisMeters && typeof mission.crisisMeters === "object") {
    const roles = ["local", "global", "support"];
    for (const role of roles) {
      const val = mission.crisisMeters[role];
      if (!val) continue;
      const label =
        typeof val === "object"
          ? String(val.label || val.name || "").trim()
          : String(val).trim();
      if (!label) continue;
      const description =
        typeof val === "object" ? String(val.description || val.desc || "").trim() : "";
      out.push({
        label,
        value: role === "local" ? 3 : 2,
        winMax: 1,
        description,
      });
    }
  }
  return out.slice(0, 4);
}

function shouldShowWalkMeters(rec) {
  if (!Array.isArray(rec?.meters) || !rec.meters.length) return false;
  return rec.index >= rec.beats.length - 1;
}

function renderWalkMetersInnerHtml(rec) {
  const cards = rec.meters
    .map((m) => {
      const pips = Array.from({ length: 5 }, (_, idx) => {
        const filled = idx < m.value;
        const warn = filled && m.value >= 3 ? " is-high" : "";
        return `<span class="quest-briefing-meter-pip${filled ? " is-filled" : ""}${warn}" aria-hidden="true"></span>`;
      }).join("");
      const desc = m.description
        ? `<p class="quest-briefing-meter-desc">${escapeHtml(m.description)}</p>`
        : "";
      return `<div class="quest-briefing-meter">
          <div class="quest-briefing-meter-top">
            <span class="quest-briefing-meter-label">${escapeHtml(m.label)}</span>
            <span class="quest-briefing-meter-val" aria-label="Starts at ${m.value} out of 5">${m.value}/5</span>
          </div>
          <div class="quest-briefing-meter-pips" aria-hidden="true">${pips}</div>
          ${desc}
        </div>`;
    })
    .join("");
  return `<div class="quest-briefing-meters-head">
        <span>Crisis meters to bring down</span>
        <span class="quest-briefing-meters-note">higher is worse · 5 collapses</span>
      </div>
      <div class="quest-briefing-meter-list">${cards}</div>`;
}

function renderWalkMetersHtml(rec) {
  if (!shouldShowWalkMeters(rec)) return "";
  return `<div class="quest-briefing-meters" aria-label="Crisis meters">${renderWalkMetersInnerHtml(rec)}</div>`;
}

function syncWalkMeters(overlay, nav, rec) {
  let existing = overlay.querySelector(".quest-briefing-meters");
  if (!shouldShowWalkMeters(rec)) {
    existing?.remove();
    return;
  }
  if (!existing) {
    existing = document.createElement("div");
    existing.className = "quest-briefing-meters";
    existing.setAttribute("aria-label", "Crisis meters");
    if (overlay.insertBefore) overlay.insertBefore(existing, nav);
    else overlay.appendChild(existing);
  }
  existing.innerHTML = renderWalkMetersInnerHtml(rec);
}

/**
 * @param {HTMLElement} overlay
 * @param {HTMLElement} speak
 * @param {object|undefined} beat
 */
function syncWalkKicker(overlay, speak, beat) {
  const title = String(beat?.title || "").trim();
  let kicker = overlay.querySelector(".quest-briefing-kicker");
  if (!title) {
    kicker?.remove();
    return;
  }
  if (!kicker) {
    kicker = document.createElement("div");
    kicker.className = "quest-briefing-kicker";
    overlay.insertBefore(kicker, speak);
  }
  kicker.innerHTML = `<span class="quest-briefing-title">${escapeHtml(title)}</span>`;
}

/**
 * Compact recap in the invent column; full story stays behind a disclosure.
 * @param {BriefingRecord} rec
 */
function paintLeftBrief(rec) {
  const el = rec.sceneEl;
  if (!el) return;
  el.hidden = false;
  el.classList.add("quest-brief");
  el.classList.remove("quest-briefing-host");
  el.innerHTML = renderRecap(rec);
  if (!el.dataset.recapFullToggle) {
    el.dataset.recapFullToggle = "1";
    // toggle does not bubble; capture on the scene element survives innerHTML paints.
    el.addEventListener(
      "toggle",
      (ev) => {
        const details = ev.target;
        if (!(details instanceof HTMLDetailsElement)) return;
        if (!details.open || !details.classList.contains("quest-brief-full")) return;
        const clip = el.querySelector(".quest-brief-recap-speak");
        if (clip) stopReadAloudFor(clip);
      },
      true
    );
  }
  const speak = el.querySelector(".quest-brief-recap-speak");
  if (speak) attachReadAloud(speak, { minChars: SPEAK_MIN });
  const full = el.querySelector(".quest-brief-full-body");
  if (full) attachReadAloud(full, { minChars: SPEAK_MIN });
}

function recapSection(title, body) {
  const text = String(body || "").trim();
  if (!text) return "";
  return `<section class="quest-brief-recap-item">
      <h3 class="quest-brief-recap-title">${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
    </section>`;
}

/**
 * Full-story markdown without Your job — the banner already has that line.
 * @param {string} [briefMd]
 */
function essayWithoutJob(briefMd) {
  const sections = splitMarkdownSections(briefMd).filter((s) => s.role !== "job");
  if (!sections.length) return "";
  return sections
    .map((s) => {
      const heading = s.title ? `## ${s.title}` : "";
      return [heading, s.body].filter(Boolean).join("\n\n");
    })
    .join("\n\n")
    .trim();
}

function renderRecap(rec) {
  const recap = compactRecapFromBeats(rec.beats);
  const personal = Boolean(recap.person || recap.change);
  const sections = personal
    ? recapSection("The person", recap.person) +
      recapSection("The place", recap.place) +
      recapSection("What's changing", recap.change)
    : recapSection("The place", recap.place) +
      recapSection("What's in the way", recap.obstacle) +
      recapSection("The bigger problem", recap.strain);
  const essay = essayWithoutJob(rec.briefMd);
  const full = essay
    ? `<details class="quest-brief-full">
        <summary>Read the whole story</summary>
        <div class="quest-brief-full-body">${renderMarkdownSafe(essay)}</div>
      </details>`
    : "";
  return `<div class="quest-brief-recap">
      <div class="quest-brief-recap-speak">${sections}</div>
      ${full}
    </div>`;
}

function visionStageBarFor(root) {
  return (
    root?.closest?.(".vision-stack-top, .side-pane")?.querySelector?.(".vision-stage-bar") ||
    root?.closest?.(".vision-panel")?.querySelector?.(".vision-stage-bar") ||
    null
  );
}

function briefingSummaryBarFor(rec) {
  return (
    rec?.sceneEl?.closest?.("#crisis-briefing")?.querySelector?.(".crisis-briefing-header") ||
    null
  );
}

function attachReplayButton(bar, rec, extraClass = "") {
  if (!bar) return;
  let btn = bar.querySelector(".quest-briefing-replay");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-ghost btn-sm quest-briefing-replay${extraClass ? ` ${extraClass}` : ""}`;
    btn.setAttribute("data-brief", "replay");
    btn.textContent = extraClass ? "Replay" : "Replay briefing";
    const toggle = bar.querySelector(".crisis-briefing-toggle");
    if (toggle && bar.insertBefore) bar.insertBefore(btn, toggle);
    else bar.appendChild(btn);
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const live = records.get(rec.visionRoot);
      if (live) onBriefAction(live, "replay", null);
    });
  }
  btn.hidden = false;
}

function ensureReplayChip(rec) {
  attachReplayButton(visionStageBarFor(rec.visionRoot), rec);
  attachReplayButton(briefingSummaryBarFor(rec), rec, "quest-briefing-replay-inline");
}

function removeReplayChip(root) {
  visionStageBarFor(root)
    ?.querySelectorAll?.(".quest-briefing-replay")
    ?.forEach?.((el) => el.remove());
  const rec = records.get(root);
  briefingSummaryBarFor(rec)
    ?.querySelectorAll?.(".quest-briefing-replay")
    ?.forEach?.((el) => el.remove());
}

function renderWalk(rec) {
  const beat = rec.beats[rec.index];
  const kicker = beat?.title
    ? `<div class="quest-briefing-kicker"><span class="quest-briefing-title">${escapeHtml(
        beat.title
      )}</span></div>`
    : "";
  const caption = overlayCaptionHtml(beat);
  const meters = renderWalkMetersHtml(rec);
  return `${kicker}<div class="quest-briefing-speak">
      <div class="quest-briefing-body" aria-live="polite">${caption}</div>
    </div>
    ${meters}
    <div class="quest-briefing-nav">${renderWalkNavInner(rec)}</div>`;
}

function renderWalkNavInner(rec) {
  const n = rec.beats.length;
  const i = rec.index;
  const last = i >= n - 1;
  const dots = rec.beats
    .map(
      (b, di) =>
        `<button type="button" class="quest-briefing-dot${
          di === i ? " is-active" : ""
        }" data-brief="dot" data-brief-i="${di}" aria-label="Beat ${di + 1}: ${escapeHtml(
          b.title || ""
        )}" ${di === i ? 'aria-current="step"' : ""}></button>`
    )
    .join("");
  const ctaLabel = rec.inventLabel || "Start inventing";
  return `
      <div class="quest-briefing-pager">
        <button type="button" class="quest-briefing-arrow" data-brief="back" ${
          i === 0 ? "disabled" : ""
        } aria-label="Previous">&lt;</button>
        <div class="quest-briefing-dots" role="tablist" aria-label="Briefing steps">${dots}</div>
        <button type="button" class="quest-briefing-arrow" data-brief="${
          last ? "invent" : "next"
        }" aria-label="${last ? escapeHtml(ctaLabel) : "Next"}">&gt;</button>
      </div>
      ${
        last
          ? `<button type="button" class="quest-briefing-invent" data-brief="invent">${escapeHtml(ctaLabel)}</button>`
          : `<span class="quest-briefing-invent-spacer" aria-hidden="true"></span>`
      }
    `;
}

function overlayCaptionHtml(beat) {
  const raw = String(beat?.bodyMd || "").trim();
  if (!raw) return "";
  const md = captionMdFromBeatBody(raw);
  const parts = md.split(/\n\s*\n/).filter(Boolean).slice(0, 4);
  return renderMarkdownSafe(parts.join("\n\n"));
}

function artIdFor(rec, beat) {
  if (!beat) return "";
  const base = briefBeatArtId({
    missionId: rec.missionId,
    beatId: beat.id,
    place: rec.place,
  });
  return rec.superheroMode ? `${base.slice(0, 77)}-sh` : base;
}

function artKeyFor(rec, index) {
  const beat = rec.beats[index];
  return JSON.stringify([rec.ownerKey, rec.superheroMode, rec.place, index, beat.id, beat.imagePrompt]);
}

function notifyBriefFrameReady(rec, index, beat, rawUrl) {
  if (!rec?.onFrameReady || !rawUrl) return;
  try {
    const caption = captionMdFromBeatBody(String(beat?.bodyMd || "")).trim() || String(beat?.title || "").trim();
    rec.onFrameReady({ index, url: rawUrl, caption });
  } catch {
    /* ignore */
  }
}

function requestBeatArt(rec, index, prefetchNext = false) {
  if (typeof document === "undefined") return;
  const beat = rec.beats[index];
  if (!beat || rec.mode !== "walk" || !ownsBriefing(rec)) return;
  // Only the latest paint may present a joined request, including its comic frame.
  const paint = rec.artPaint = {};
  const authored = briefBeatAuthoredUrl(beat);
  if (authored) {
    applyCartoonFrame(rec, index, authored);
    notifyBriefFrameReady(rec, index, beat, authored);
  } else {
    const key = artKeyFor(rec, index);
    const cached = artCache.get(key);
    if (cached) {
      applyCartoonFrame(rec, index, cached.display);
      notifyBriefFrameReady(rec, index, beat, cached.raw);
    } else {
      const fallback = briefBeatStillUrl(beat, { globalId: rec.globalId });
      if (fallback) applyCartoonFrame(rec, index, fallback);
      if (briefBeatWantsImagine(beat) && rec.failedArtKey !== key) {
        fetchBeatArt(rec, index, key).then((frame) => {
          if (paint !== rec.artPaint || rec.mode !== "walk" || rec.index !== index || !ownsBriefing(rec)) return;
          if (frame) {
            applyCartoonFrame(rec, index, frame.display);
            notifyBriefFrameReady(rec, index, beat, frame.raw);
          } else {
            if (rec.cacheScope) rec.failedArtKey = key;
            if (fallback) notifyBriefFrameReady(rec, index, beat, fallback);
          }
        });
      } else if (fallback) {
        notifyBriefFrameReady(rec, index, beat, fallback);
      }
    }
  }
  if (prefetchNext && index + 1 < rec.beats.length && paint === rec.artPaint && ownsBriefing(rec)) {
    const next = rec.beats[index + 1];
    const nextAuthored = briefBeatAuthoredUrl(next);
    if (nextAuthored) {
      prefetchStillUrl(nextAuthored);
    } else if (!rec.cacheScope && briefBeatWantsImagine(next)) {
      // Legacy prefetch joins navigation. A shared acquisition could charge
      // for an unseen beat, so only request that on actual navigation.
      void fetchBeatArt(rec, index + 1, artKeyFor(rec, index + 1));
    } else if (next) {
      const nextStill = briefBeatAuthoredUrl(next) || briefBeatStillUrl(next, { globalId: rec.globalId });
      if (nextStill) prefetchStillUrl(nextStill);
    }
  }
}

function prefetchStillUrl(url) {
  const src = String(url || "").trim();
  if (!src || typeof Image === "undefined") return;
  const pre = new Image();
  pre.src = src;
}

function stillSrcForDisplay(url) {
  const src = String(url || "").trim();
  if (!src) return "";
  if (!src.startsWith("data:")) return src;
  return dataUrlToBlobUrl(src) || "";
}

function rememberArt(key, frame) {
  artCache.set(key, frame);
  while (artCache.size > ART_CACHE_CAP) {
    const oldest = artCache.keys().next().value;
    const oldUrl = artCache.get(oldest).display;
    artCache.delete(oldest);
    if (oldUrl && String(oldUrl).startsWith("blob:")) {
      try {
        URL.revokeObjectURL(oldUrl);
      } catch {
        /* ignore */
      }
    }
  }
}

function fetchBeatArt(rec, beatIndex, key) {
  if (GAME.decisionsApiOnly || !ownsBriefing(rec)) return Promise.resolve(null);
  if (artCache.has(key)) return Promise.resolve(artCache.get(key));
  const hit = artInflight.get(key);
  if (hit) return hit;
  const { mission, cacheScope, fetchSharedBeat, superheroMode } = rec;
  const beat = rec.beats[beatIndex];
  async function load() {
    try {
      const body = {
        id: artIdFor(rec, beat),
        prompt: briefBeatImagePrompt(beat, { place: rec.place }),
        kind: "brief",
        superheroMode,
        clientSessionId: getClientSessionId(),
      };
      let data;
      if (cacheScope) {
        if (typeof fetchSharedBeat !== "function") return null;
        data = await fetchSharedBeat({ mission, beat, beatIndex, body });
      } else {
        const res = await apiFetch("/api/idea-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        data = await res.json();
      }
      if (rec.generation !== artGen || data?.ok !== true || typeof data.imageUrl !== "string") return null;
      const raw = data.imageUrl;
      const display = stillSrcForDisplay(raw);
      if (!display) return null;
      const frame = { raw, display };
      rememberArt(key, frame);
      return frame;
    } catch {
      return null;
    }
  }
  // Reserve before the adapter runs, even if it synchronously repaints.
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  artInflight.set(key, pending);
  load().then((frame) => {
    if (artInflight.get(key) === pending) artInflight.delete(key);
    resolve(frame);
  });
  return pending;
}

/**
 * Show this beat's frame on Future Vision without touching VisionRenderer.currentUrl.
 * @param {BriefingRecord} rec
 * @param {number} index
 * @param {string} url
 */
function applyCartoonFrame(rec, index, url) {
  const src = stillSrcForDisplay(url);
  if (!src) return;
  if (!ownsBriefing(rec)) return;
  if (rec.mode !== "walk" || rec.index !== index) return;
  const img = rec.visionRoot.querySelector(".vision-image");
  if (!img) return;
  const ph = rec.visionRoot.querySelector(".vision-placeholder");
  if (ph) ph.hidden = true;
  const loading = rec.visionRoot.querySelector(".vision-loading");
  if (loading) loading.hidden = true;
  img.hidden = false;
  const swapId = rec.artSwap = {};
  if (img.getAttribute("src") === src) return;

  const swap = () => {
    if (rec.artSwap !== swapId || !ownsBriefing(rec)) return;
    if (rec.mode !== "walk" || rec.index !== index) return;
    if (img.getAttribute("src") === src) {
      img.classList.remove("is-briefing-fade");
      return;
    }
    img.classList.add("is-briefing-fade");
    const show = () => img.classList.remove("is-briefing-fade");
    img.onload = show;
    img.src = src;
    if (img.complete) show();
  };

  if (typeof Image === "undefined" || src.startsWith("data:") || src.startsWith("blob:")) {
    swap();
    return;
  }
  const pre = new Image();
  pre.onload = swap;
  pre.onerror = swap;
  pre.src = src;
  if (pre.complete) swap();
}

/** True when a painted briefing walk can be replayed for `visionRoot`. */
export function hasQuestBriefing(visionRoot) {
  const rec = visionRoot ? records.get(visionRoot) : null;
  return Boolean(rec && Array.isArray(rec.beats) && rec.beats.length > 0);
}

/** Replay the beat-by-beat visual briefing walk for `visionRoot`. */
export function replayQuestBriefing(visionRoot) {
  const rec = visionRoot ? records.get(visionRoot) : null;
  if (!rec || !Array.isArray(rec.beats) || !rec.beats.length) return false;
  onBriefAction(rec, "replay", null);
  return true;
}
