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
 * First-Time Experience overlay (Premium · Grok):
 *   Step 1: "What do you wish existed?" (plain human wish + 3 starter chips, zero tech jargon)
 *   Loading ("thinking" & generating): displays `assets/superheroes/atoms-and-bits-alliance.png`
 *   Step 2: "Technology gives us superpowers" (3–4 Grok Imagine illustrated Superpower Cards)
 *   Step 3: Instant click -> auto-draft, link to emTech & crises, evaluate -> 1-click "Torch Passed" handover -> Big Boy Tempo 4-lane board
 */

import {
  ALLIANCE_HERO_IMAGE,
  superpowerForTech,
  superheroForTech,
} from "./superpowers.js";

const BODY_CLASS = "is-wish-first";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function summarizeDilemma(mission) {
  if (!mission) return "";
  const job = String(mission.job || "").trim();
  if (job) return job;
  const problem = String(mission.problem || mission.summary || mission.scene || "").trim();
  if (!problem) return "";
  const firstTwo = problem.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
  return firstTwo.slice(0, 260);
}

// Only the delivery envelope can identify a shared item. Never recover a
// reference by comparing text or trusting a property on a private card.
function orderedRefs(content, count) {
  if (content?.v !== 1 || content.page !== 1 || typeof content.family !== "string" || !content.family.trim() ||
      typeof content.setRef !== "string" || !content.setRef.trim() || !Array.isArray(content.items) ||
      content.items.length !== count || !Array.from(content.items).every((item, index) =>
        item?.slot === index && item.itemRef?.index === index && item.itemRef.setRef === content.setRef)) {
    throw new Error("Could not verify the suggestions. Please try again.");
  }
  return content.items.map(({ itemRef: { setRef, index } }) => Object.freeze({ setRef, index }));
}

/**
 * Create the Wish-First experience controller.
 * Return an empty scope for private/off play. A nonempty run/actor/context
 * scope defers acquisition until open. On a shared match, send only the
 * wishItemRef, never the local text; use card.itemRef for shared art.
 *
 * @param {{
 *   getRoot: () => HTMLElement | null,
 *   getCacheScope?: (mission: object) => string,
 *   fetchSparks: (mission: object, opts?: { signal?: AbortSignal, prefetch: boolean }) => Promise<{ wishes?: string[], content?: object }>,
 *   fetchMatches: (mission: object, wish: string, opts?: { signal?: AbortSignal, wishItemRef?: object }) => Promise<{ cards?: object[], content?: object }>,
 *   fetchCardImage?: (card: object, mission: object, opts?: { signal?: AbortSignal }) => Promise<string | null>,
 *   onChooseSuperpower: (card: object, wish: string) => Promise<{ ok: boolean, error?: string, draftTitle?: string, outcome?: object }>,
 *   onCompleteHandover?: (card: object | null, wish: string, result: object | null) => void,
 *   onSkip?: () => void,
 *   getHeroImageUrl?: (mission: object) => string | null,
 *   doc?: Document,
 * }} opts
 */
export function createWishFirstUi(opts) {
  const doc = opts?.doc || (typeof document !== "undefined" ? document : null);

  let state = {
    open: false,
    phase: "idle", // idle | wish | matching | generating | superpowers | applying | handover | error
    mission: null,
    missionId: "",
    wish: "",
    sparks: [],
    sparksLoading: false,
    cards: [],
    imagesReady: 0,
    imagesTotal: 0,
    selectedCard: null,
    handoverResult: null,
    error: "",
    errorAction: "match", // match | apply
  };

  /** @type {Map<string, { wishes: string[], refs: object[], loading: boolean }>} */
  const sparksCache = new Map();
  let openKey = "";
  let wishItemRef;
  let pendingSparks = null;
  let activeAbort = null;
  let imageAbort = null;
  let activeGenRunId = 0;
  let wiredRoot = null;

  function rootEl() {
    return opts?.getRoot?.() || null;
  }

  function setBodyActive(active) {
    if (!doc?.body?.classList) return;
    doc.body.classList.toggle(BODY_CLASS, Boolean(active));
  }

  function abortActiveRequests() {
    activeGenRunId += 1;
    try {
      activeAbort?.abort?.();
    } catch {
      /* ignore */
    }
    try {
      imageAbort?.abort?.();
    } catch {
      /* ignore */
    }
    activeAbort = null;
    imageAbort = null;
  }

  function cacheKey(mission, scope = opts.getCacheScope?.(mission) || "") {
    const ref = mission?.packageRef || mission?.runWorld?.packageRef;
    return JSON.stringify([scope, mission?.id, ref?.packageId, ref?.questId, ref?.revision, mission?.seedId]);
  }

  function current(runId = activeGenRunId) {
    return state.open && runId === activeGenRunId && openKey === cacheKey(state.mission);
  }

  function syncSparksFromCache() {
    const entry = sparksCache.get(openKey);
    state.sparks = entry?.wishes || [];
    state.sparksLoading = Boolean(entry?.loading);
  }

  function cancelSparks() {
    if (!pendingSparks) return;
    const { key, controller } = pendingSparks;
    pendingSparks = null;
    sparksCache.delete(key);
    controller?.abort();
  }

  /**
   * A shared lookup can buy a set. Only open() may start that request.
   * Keep the legacy briefing prefetch for non-shared play.
   */
  async function loadSparks(mission, prefetch) {
    const missionId = String(mission?.id || "").trim();
    if (!missionId || typeof opts?.fetchSparks !== "function") return [];
    const scope = opts.getCacheScope?.(mission) || "";
    const key = cacheKey(mission, scope);
    if (prefetch && scope) return [];
    if (pendingSparks && pendingSparks.key !== key) cancelSparks();
    const existing = sparksCache.get(key);
    if (existing) return [...existing.wishes];

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    pendingSparks = { key, scope, controller };
    const signal = controller?.signal;
    const entry = { wishes: [], refs: [], loading: true };
    sparksCache.set(key, entry);
    while (sparksCache.size > 24) sparksCache.delete(sparksCache.keys().next().value);

    try {
      const res = await opts.fetchSparks(mission, { signal, prefetch });
      if (signal?.aborted || cacheKey(mission) !== key || sparksCache.get(key) !== entry) return [];
      const wishes = Array.isArray(res?.wishes)
        ? res.wishes.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 3)
        : [];
      if (scope && res?.content != null) {
        if (wishes.length !== 3 || wishes.length !== res.wishes?.length || wishes.some((w, i) => res.wishes[i] !== w)) return [];
        entry.refs = orderedRefs(res.content, wishes.length);
      }
      entry.wishes = wishes;
      return [...wishes];
    } catch {
      return [];
    } finally {
      entry.loading = false;
      if (sparksCache.get(key) === entry) {
        pendingSparks = null;
        if (!entry.wishes.length) sparksCache.delete(key);
        if (openKey === key && current()) {
          syncSparksFromCache();
          if (state.phase === "wish") render();
        }
      }
    }
  }

  function open(mission) {
    const missionId = String(mission?.id || "").trim() || "quest";
    const key = cacheKey(mission);
    if (state.open && key === openKey) {
      if (rootEl() !== wiredRoot) {
        wireRoot();
        render();
      }
      return;
    }
    abortActiveRequests();
    openKey = key;
    wishItemRef = undefined;

    state = {
      open: true,
      phase: "wish",
      mission: mission || null,
      missionId,
      wish: "",
      sparks: [],
      sparksLoading: false,
      cards: [],
      imagesReady: 0,
      imagesTotal: 0,
      selectedCard: null,
      handoverResult: null,
      error: "",
      errorAction: "match",
    };

    void loadSparks(mission, false);
    syncSparksFromCache();

    setBodyActive(true);
    wireRoot();
    render();
    const input = rootEl()?.querySelector?.("[data-wish-input]");
    if (input && typeof input.focus === "function") {
      setTimeout(() => {
        try {
          input.focus();
        } catch {
          /* ignore */
        }
      }, 30);
    }
  }

  function close() {
    state.open = false;
    state.phase = "idle";
    if (pendingSparks?.scope && pendingSparks.key === openKey) cancelSparks();
    abortActiveRequests();
    setBodyActive(false);
    const root = rootEl();
    if (root) {
      root.hidden = true;
      root.innerHTML = "";
    }
  }

  function skip() {
    if (!current()) return;
    if (state.phase === "handover") {
      completeHandover();
      return;
    }
    close();
    opts?.onSkip?.();
  }

  function completeHandover() {
    if (!current() || state.phase !== "handover") return;
    const card = state.selectedCard;
    const wish = state.wish;
    const result = state.handoverResult;
    close();
    opts?.onCompleteHandover?.(card, wish, result);
  }

  function revealCardsNow() {
    if (!current() || state.phase !== "generating" || !state.cards.length) return;
    state.phase = "superpowers";
    render();
  }

  async function submitWish(rawWish, selectedRef) {
    const wish = String(rawWish ?? state.wish ?? "").trim();
    if (wish.length < 4 || !state.mission || !current() ||
        !(state.phase === "wish" || (state.phase === "error" && state.errorAction === "match"))) return false;

    abortActiveRequests();
    const runId = activeGenRunId;
    activeAbort = typeof AbortController !== "undefined" ? new AbortController() : null;

    state.wish = wish;
    wishItemRef = selectedRef;
    state.phase = "matching";
    state.error = "";
    state.errorAction = "match";
    state.cards = [];
    state.imagesReady = 0;
    state.imagesTotal = 0;
    render();

    try {
      const res = await opts.fetchMatches(state.mission, wish, {
        signal: activeAbort?.signal, ...(wishItemRef ? { wishItemRef } : {}),
      });
      if (!current(runId)) return false;
      const rows = Array.isArray(res?.cards) ? res.cards.filter(Boolean).slice(0, 4) : [];
      const shared = selectedRef && !res?.privateMatch;
      const refs = shared ? orderedRefs(res?.content, rows.length) : [];
      if (shared && (rows.length < 3 || rows.length !== res?.cards?.length ||
          rows.some((c) => typeof c.techId !== "string" || !c.techId.trim()))) {
        throw new Error("Incomplete set of superpowers.");
      }
      const cards = rows.map(({ itemRef: _ignored, ...c }, i) => ({
        ...c,
        ...(refs[i] ? { itemRef: refs[i] } : {}),
        imageUrl: c.imageUrl || null,
        imagePending: typeof opts?.fetchCardImage === "function" && !c.imageUrl,
      }));
      if (!cards.length) {
        throw new Error("Could not find matching superpowers for that wish. Try rephrasing.");
      }

      state.cards = cards;

      if (typeof opts?.fetchCardImage === "function") {
        imageAbort = typeof AbortController !== "undefined" ? new AbortController() : null;
        const needCount = cards.filter((c) => c.imagePending).length;
        state.imagesReady = cards.length - needCount;
        state.imagesTotal = cards.length;
        state.phase = needCount > 0 ? "generating" : "superpowers";
        render();

        if (needCount > 0) {
          await Promise.allSettled(cards.filter((c) => c.imagePending).map((c) => loadCardImage(c, runId)));
          if (!current(runId)) return false;
          if (state.phase === "generating") {
            state.phase = "superpowers";
            render();
          }
        }
      } else {
        state.phase = "superpowers";
        render();
      }
      return true;
    } catch (e) {
      if (e?.name === "AbortError" || !current(runId)) return false;
      state.phase = "error";
      state.errorAction = "match";
      state.error = String(e?.message || "Could not reach Premium (Grok) AI right now.");
      render();
      return false;
    }
  }

  async function loadCardImage(card, runId) {
    const signal = imageAbort?.signal;
    if (!current(runId) || signal?.aborted) return;
    let url;
    try {
      url = await opts.fetchCardImage(card, state.mission, { signal });
    } catch {
      /* Keep the portrait fallback. An explicit retry requests only this image. */
    }
    if (!current(runId) || signal?.aborted) return;
    card.imageUrl = url || null;
    card.imagePending = false;
    state.imagesReady = state.cards.filter((c) => !c.imagePending).length;
    if (state.phase === "generating" || state.phase === "superpowers") render();
  }

  async function chooseSuperpower(index) {
    const card = state.cards[index];
    const runId = activeGenRunId;
    if (!current(runId) || !card || !(state.phase === "superpowers" ||
        (state.phase === "error" && state.errorAction === "apply" && card === state.selectedCard))) return false;
    try {
      imageAbort?.abort?.();
    } catch {
      /* ignore */
    }
    state.selectedCard = card;
    state.handoverResult = null;
    state.phase = "applying";
    state.error = "";
    state.errorAction = "apply";
    render();

    try {
      const result = await opts.onChooseSuperpower(card, state.wish);
      if (!current(runId)) return false;
      if (result && result.ok === false) {
        throw new Error(result.error || "Could not evaluate that plan right now.");
      }
      state.handoverResult = result || { ok: true };
      state.phase = "handover";
      render();
      const cta = rootEl()?.querySelector?.("[data-wf-action='complete-handover']");
      if (cta && typeof cta.focus === "function") {
        setTimeout(() => {
          try {
            cta.focus();
          } catch {
            /* ignore */
          }
        }, 30);
      }
      return true;
    } catch (e) {
      if (!current(runId)) return false;
      state.phase = "error";
      state.errorAction = "apply";
      state.error = String(e?.message || "Something went wrong while testing your plan.");
      render();
      return false;
    }
  }

  function backToWish() {
    if (!current()) return;
    abortActiveRequests();
    wishItemRef = undefined;
    state.selectedCard = null;
    state.cards = [];
    state.phase = "wish";
    state.handoverResult = null;
    state.error = "";
    render();
    const input = rootEl()?.querySelector?.("[data-wish-input]");
    if (input && typeof input.focus === "function") input.focus();
  }

  function wireRoot() {
    const root = rootEl();
    if (!root || root === wiredRoot) return;
    wiredRoot = root;

    root.addEventListener("click", (ev) => {
      if (root !== rootEl() || !current()) return;
      const btn = ev.target?.closest?.("[data-wf-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-wf-action");
      if (action === "skip") {
        skip();
      } else if (action === "submit-wish") {
        const input = root.querySelector("[data-wish-input]");
        if (input && typeof input.value === "string") state.wish = input.value;
        void submitWish(state.wish);
      } else if (action === "pick-spark") {
        const idx = Number(btn.getAttribute("data-spark-index"));
        const text = state.sparks[idx];
        if (text) void submitWish(text, sparksCache.get(openKey)?.refs[idx]);
      } else if (action === "back-wish") {
        backToWish();
      } else if (action === "reveal-cards-now") {
        revealCardsNow();
      } else if (action === "retry-image") {
        const card = state.cards[Number(btn.getAttribute("data-card-index"))];
        if (!current() || state.phase !== "superpowers" || !card?.itemRef || card.imagePending || card.imageUrl) return;
        card.imagePending = true;
        render();
        void loadCardImage(card, activeGenRunId);
      } else if (action === "choose-card") {
        const idx = Number(btn.getAttribute("data-card-index"));
        void chooseSuperpower(idx);
      } else if (action === "complete-handover") {
        completeHandover();
      } else if (action === "retry" && state.phase === "error") {
        if (state.errorAction === "apply" && state.selectedCard) {
          const idx = state.cards.indexOf(state.selectedCard);
          if (idx >= 0) void chooseSuperpower(idx);
          else backToWish();
        } else {
          void submitWish(state.wish, wishItemRef);
        }
      }
    });

    root.addEventListener("input", (ev) => {
      if (root !== rootEl() || !current() || state.phase !== "wish") return;
      const input = ev.target?.closest?.("[data-wish-input]");
      if (!input) return;
      wishItemRef = undefined;
      state.wish = input.value || "";
      const submitBtn = root.querySelector("[data-wf-action='submit-wish']");
      if (submitBtn) submitBtn.disabled = state.wish.trim().length < 4;
    });

    root.addEventListener("keydown", (ev) => {
      if (root !== rootEl() || !current() || state.phase !== "wish") return;
      const input = ev.target?.closest?.("[data-wish-input]");
      if (!input) return;
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        state.wish = input.value || "";
        if (state.wish.trim().length >= 4) void submitWish(state.wish);
      }
    });
  }

  function renderTopBar() {
    const place = String(state.mission?.place || state.mission?.title || "This place").trim();
    return `
      <header class="wf-topbar">
        <div class="wf-place-pill">
          <span class="wf-step-badge">First-Time Experience</span>
          <span class="wf-place-name">${escapeHtml(place)}</span>
        </div>
        <button type="button" class="wf-skip-btn" data-wf-action="skip">
          Skip to 4-lane board →
        </button>
      </header>
    `;
  }

  function renderWishStep() {
    const m = state.mission || {};
    const heroUrl = opts?.getHeroImageUrl?.(m) || "";
    const dilemma = summarizeDilemma(m);
    const canSubmit = state.wish.trim().length >= 4;

    let sparksHtml = "";
    if (state.sparksLoading) {
      sparksHtml = `
        <div class="wf-sparks-wrap" aria-busy="true">
          <p class="wf-sparks-label">Or tap a starting wish:</p>
          <div class="wf-sparks-list">
            <span class="wf-spark-shimmer"></span>
            <span class="wf-spark-shimmer"></span>
            <span class="wf-spark-shimmer"></span>
          </div>
        </div>
      `;
    } else if (state.sparks.length) {
      sparksHtml = `
        <div class="wf-sparks-wrap">
          <p class="wf-sparks-label">Or tap a starting wish:</p>
          <div class="wf-sparks-list">
            ${state.sparks
              .map(
                (text, idx) => `
                  <button type="button" class="wf-spark-chip" data-wf-action="pick-spark" data-spark-index="${idx}">
                    ✨ ${escapeHtml(text)}
                  </button>
                `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-wish">
        <div class="wf-story-card">
          ${
            heroUrl
              ? `<div class="wf-story-media"><img src="${escapeHtml(heroUrl)}" alt="${escapeHtml(m.place || m.title || "")}" /></div>`
              : ""
          }
          <div class="wf-story-copy">
            <h2 class="wf-story-title">${escapeHtml(m.title || m.place || "A real local dilemma")}</h2>
            ${dilemma ? `<p class="wf-story-dilemma">${escapeHtml(dilemma)}</p>` : ""}
          </div>
        </div>

        <div class="wf-wish-panel">
          <label class="wf-wish-heading" for="wf-wish-textarea">
            Forget technology for a second. If you had a magic wand here, what would you wish existed?
          </label>
          <textarea
            id="wf-wish-textarea"
            class="wf-wish-input"
            data-wish-input
            rows="3"
            maxlength="400"
            placeholder="e.g. I wish families got warned the minute dirty water entered the well…"
          >${escapeHtml(state.wish)}</textarea>
          <div class="wf-wish-actions">
            <button
              type="button"
              class="btn btn-primary wf-submit-btn"
              data-wf-action="submit-wish"
              ${canSubmit ? "" : "disabled"}
            >
              Reveal the superpowers →
            </button>
          </div>
          ${sparksHtml}
        </div>
      </div>
    `;
  }

  function renderAllianceLoadingStep({ title, subtitle, showProgress = false }) {
    const pct =
      showProgress && state.imagesTotal > 0
        ? Math.min(100, Math.round((state.imagesReady / state.imagesTotal) * 100))
        : 0;
    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-loading">
        <div class="wf-alliance-card">
          <div class="wf-alliance-media">
            <img
              src="${escapeHtml(ALLIANCE_HERO_IMAGE)}"
              alt="The Atoms &amp; Bits Alliance — Power, Automator, Mover, LifeForce, Link, and Portal"
            />
          </div>
          <div class="wf-alliance-status">
            <div class="wf-alliance-head">
              <div class="wf-spinner is-sm" aria-hidden="true"></div>
              <h2>${escapeHtml(title)}</h2>
            </div>
            ${state.wish ? `<p class="wf-quoted-wish">“${escapeHtml(state.wish)}”</p>` : ""}
            <p class="wf-loader-sub">${escapeHtml(subtitle)}</p>
            ${
              showProgress
                ? `
                  <div class="wf-gen-progress">
                    <div class="wf-gen-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${state.imagesTotal}" aria-valuenow="${state.imagesReady}">
                      <span class="wf-gen-fill" style="width:${pct}%"></span>
                    </div>
                    <span class="wf-gen-count">${state.imagesReady} / ${state.imagesTotal} illustrated</span>
                    <button type="button" class="wf-skip-btn" data-wf-action="reveal-cards-now">
                      Show cards now →
                    </button>
                  </div>
                `
                : ""
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderSuperpowersStep() {
    const gridClass =
      state.cards.length === 3 ? "wf-power-grid is-grid-3" : "wf-power-grid is-grid-2";

    const cardsHtml = state.cards
      .map((card, idx) => {
        const fallbackSp = superpowerForTech(card.techId);
        const hero = superheroForTech(card.techId);
        const title = card.superpowerTitle || fallbackSp?.title || card.techName || card.techId;
        const pitch = card.superpowerPitch || fallbackSp?.pitch || "";
        const bridge = card.wishBridge || "";
        const techName = card.techName || card.techId;
        const imgSrc = card.imageUrl || hero?.image || ALLIANCE_HERO_IMAGE;
        const isPortraitFallback = !card.imageUrl && Boolean(hero?.image);

        return `
          <article class="wf-power-card" style="--wf-hero-accent:${escapeHtml(hero?.accent || "#38bdf8")}">
            <div class="wf-power-media${card.imagePending ? " is-pending" : ""}${isPortraitFallback ? " is-portrait-fallback" : ""}">
              <img
                src="${escapeHtml(imgSrc)}"
                alt="${escapeHtml(hero ? `${hero.label}: ${title}` : title)}"
              />
              ${
                hero
                  ? `<span class="wf-hero-badge">${escapeHtml(hero.label)}</span>`
                  : ""
              }
              ${
                card.imagePending
                  ? `<span class="wf-media-pending-pill">Illustrating…</span>`
                  : ""
              }
            </div>
            <div class="wf-power-content">
              <div class="wf-power-head">
                <h3 class="wf-power-title">${escapeHtml(title)}</h3>
                <span class="wf-power-tech-tag">Powered by <strong>${escapeHtml(techName)}</strong></span>
              </div>
              ${pitch ? `<p class="wf-power-pitch">${escapeHtml(pitch)}</p>` : ""}
              ${bridge ? `<p class="wf-power-bridge">${escapeHtml(bridge)}</p>` : ""}
              ${card.itemRef && !card.imageUrl && !card.imagePending && typeof opts.fetchCardImage === "function"
                ? `<button type="button" class="wf-back-btn" data-wf-action="retry-image" data-card-index="${idx}">Retry illustration</button>` : ""}
              <button
                type="button"
                class="btn btn-primary wf-power-cta"
                data-wf-action="choose-card"
                data-card-index="${idx}"
              >
                Try this superpower →
              </button>
            </div>
          </article>
        `;
      })
      .join("");

    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-superpowers">
        <div class="wf-wish-echo">
          <button type="button" class="wf-back-btn" data-wf-action="back-wish">← Change wish</button>
          <span class="wf-wish-echo-text">Your wish: <strong>“${escapeHtml(state.wish)}”</strong></span>
        </div>
        <div class="wf-power-intro">
          <h2>Technology gives us superpowers</h2>
          <p>Pick one superpower below — we’ll draft your plan, wire it to the problem, and test how it holds up.</p>
        </div>
        <div class="${gridClass}">${cardsHtml}</div>
      </div>
    `;
  }

  function renderApplyingStep() {
    const card = state.selectedCard || {};
    const place = String(state.mission?.place || "this place").trim();
    const visualSrc = card.imageUrl || ALLIANCE_HERO_IMAGE;
    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-loading">
        <div class="wf-alliance-card">
          <div class="wf-alliance-media">
            <img
              src="${escapeHtml(visualSrc)}"
              alt="${escapeHtml(card.superpowerTitle || card.techName || "The Atoms & Bits Alliance")}"
            />
          </div>
          <div class="wf-alliance-status">
            <div class="wf-alliance-head">
              <div class="wf-spinner is-sm" aria-hidden="true"></div>
              <h2>Bringing “${escapeHtml(card.superpowerTitle || card.techName || "your superpower")}” to ${escapeHtml(place)}…</h2>
            </div>
            <p class="wf-loader-sub">Drafting your idea in Quick Invent, linking it to ${escapeHtml(card.techName || "the technology")} and the local crisis, and running the evaluation.</p>
          </div>
        </div>
      </div>
    `;
  }

  function formatHandoverList(items) {
    const clean = (Array.isArray(items) ? items : []).map((s) => String(s || "").trim()).filter(Boolean);
    if (!clean.length) return "";
    if (clean.length === 1) return clean[0];
    return `${clean.slice(0, 2).join(" & ")}${clean.length > 2 ? ` (+${clean.length - 2} more)` : ""}`;
  }

  function renderHandoverStep() {
    const card = state.selectedCard || {};
    const hero = superheroForTech(card.techId);
    const sp = superpowerForTech(card.techId);
    const techName = card.techName || sp?.title || card.techId || "this technology";
    const heroLabel = hero?.label || "The Atoms & Bits Alliance";
    const place = String(state.mission?.place || "this place").trim();
    const draftTitle = String(
      state.handoverResult?.draftTitle || card.draftTitle || "your first plan"
    ).trim();
    const outcome = state.handoverResult?.outcome || {};
    const eased = Array.isArray(outcome.easedCrises) ? outcome.easedCrises : [];
    const blocked = Array.isArray(outcome.blockedCrises) ? outcome.blockedCrises : [];
    const unplugged = Array.isArray(outcome.unpluggedCrises) ? outcome.unpluggedCrises : [];
    const gaps = [...blocked, ...unplugged];

    let pulseText =
      "Your first plan is wired onto the 4-lane board — combine powers, refine it, or pass Town Rules.";
    if (outcome.earlyBlocked) {
      pulseText =
        "⏳ Ahead of its time here — on the board, try +2 yrs to jump forward or refine your plan.";
    } else if (eased.length && gaps.length) {
      pulseText = `✓ First move eased ${formatHandoverList(eased)} — one superpower isn’t enough yet for ${formatHandoverList(gaps)}.`;
    } else if (eased.length) {
      pulseText = `✓ First move already eased ${formatHandoverList(eased)} — keep building on the 4-lane board.`;
    } else if (gaps.length) {
      pulseText = `⚡ One superpower hit real-world limits on ${formatHandoverList(gaps)} — add another tech, refine your plan, or pass a Town Rule.`;
    }

    const visualSrc = card.imageUrl || hero?.image || ALLIANCE_HERO_IMAGE;
    const isPortraitFallback = !card.imageUrl && Boolean(hero?.image);

    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-handover">
        <article class="wf-handover-card" style="--wf-hero-accent:${escapeHtml(hero?.accent || "#38bdf8")}">
          <div class="wf-handover-media${isPortraitFallback ? " is-portrait-fallback" : ""}">
            <img
              src="${escapeHtml(visualSrc)}"
              alt="${escapeHtml(hero ? `${heroLabel} handing you ${techName}` : techName)}"
            />
            <span class="wf-torch-badge">🔥 Torch Passed · ${escapeHtml(heroLabel)} → You</span>
          </div>
          <div class="wf-handover-body">
            <p class="wf-handover-kicker">Your turn on the real board</p>
            <h2>Now you hold the superpower of ${escapeHtml(techName)}.</h2>
            <p class="wf-handover-copy">
              ${escapeHtml(heroLabel)} wired your first move (“${escapeHtml(draftTitle)}”) onto ${escapeHtml(place)}.
              From here, the mentors step back — combine more technologies, sharpen the plan, or pass Town Rules to solve the whole crisis.
            </p>
            <p class="wf-handover-pulse" role="status">${escapeHtml(pulseText)}</p>
            <button
              type="button"
              class="btn btn-primary wf-handover-cta"
              data-wf-action="complete-handover"
            >
              Take the controls →
            </button>
          </div>
        </article>
      </div>
    `;
  }

  function renderErrorStep() {
    return `
      ${renderTopBar()}
      <div class="wf-body wf-step-loading">
        <div class="wf-loader-card wf-error-card">
          <h2>Couldn’t complete that step</h2>
          <p class="wf-error-msg">${escapeHtml(state.error)}</p>
          <div class="wf-error-actions">
            <button type="button" class="btn btn-primary" data-wf-action="retry">Try again</button>
            <button type="button" class="btn btn-secondary" data-wf-action="back-wish">← Change wish</button>
            <button type="button" class="btn btn-ghost" data-wf-action="skip">Skip to 4-lane board →</button>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const root = rootEl();
    if (!root) return;
    if (!state.open) {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    if (state.phase === "wish") root.innerHTML = renderWishStep();
    else if (state.phase === "matching") {
      root.innerHTML = renderAllianceLoadingStep({
        title: "Finding the real superpowers behind your wish…",
        subtitle: "Matching your human wish to the Atoms & Bits Alliance.",
        showProgress: false,
      });
    } else if (state.phase === "generating") {
      root.innerHTML = renderAllianceLoadingStep({
        title: "Loading your illustrated superpowers…",
        subtitle: "See each hero bring your wish to life in this place.",
        showProgress: true,
      });
    } else if (state.phase === "superpowers") root.innerHTML = renderSuperpowersStep();
    else if (state.phase === "applying") root.innerHTML = renderApplyingStep();
    else if (state.phase === "handover") root.innerHTML = renderHandoverStep();
    else if (state.phase === "error") root.innerHTML = renderErrorStep();
  }

  return {
    prefetchSparks: (mission) => loadSparks(mission, true),
    open,
    close,
    skip,
    completeHandover,
    submitWish: (text) => submitWish(text),
    revealCardsNow,
    chooseSuperpower,
    backToWish,
    isOpen: () => state.open,
    getState: () => ({
      ...state,
      sparks: [...state.sparks],
      cards: state.cards.map((c) => ({ ...c })),
    }),
  };
}
