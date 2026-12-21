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
 * AI Co-Inventor client — brainstorms with the learner via /api/co-invent
 */

import { workshopFailureText } from "./workshop-tools.js";
import { getClientSessionId } from "./client-session.js";
import { inventDraftFieldsForContext } from "./lean-coinvent-context.js?v=deals-1";
import {
  apiFetch,
  isClerkReady,
  isClerkSignedIn,
  openCloudSignIn,
  refreshClerkToken,
  shouldPromptCloudSignIn,
} from "./auth.js";
import { notifyQuotaDepleted, refreshAiUsage } from "./ai-usage.js?v=deals-2";
import { isSafeHttpUrl, renderChatMarkdown } from "./md-lite.js?v=voice-18";
import { bindPackageMediaUrls, resolvePackageMediaUrl } from "./lesson-media.js?v=voice-18";
import {
  attachReadAloud,
  pruneDetachedReadAloud,
  plainTextFromEl,
  stopReadAloud,
} from "./read-aloud.js";
import {
  sharedVoiceCallFor,
  hangupVoice,
  isVoiceLive,
} from "./coinventor-voice.js?v=deals-2";
import {
  beginAssistantSpeech,
  capVoiceHistory,
  commitUserVoiceCaption,
  reduceVoiceTranscript,
  settleVoiceTurn,
  tutorToggleLocked,
  voiceBlocksModeSwitch,
} from "./voice-context.js?v=authored-1";
import { VOICE_CHOICES, knownVoiceId } from "./voice-choices.js?v=voice-19";
import {
  captureHowProvenance,
  draftQuoteForBubble,
  pathwayHowApplyCopy,
  pathwayHowTargetsPathway,
  howApplyDecision,
  howAppliedLabel,
} from "./coinventor-how-apply.js?v=stream-1";
import {
  CO_INVENT_TURN_MS,
  isConversationalStreamMode,
  postCoInvent,
  appendThoughts,
  mergeThoughtState,
  settledThoughts,
  streamStatusLabel,
} from "./coinventor-stream.js?v=stream-7";
import {
  announcementDelta,
  captureTurnIdentity,
  sameTurnOwner,
  shouldFollowScroll,
  terminalTurnView,
} from "./coinventor-turn.js?v=stream-2";
import { createLatencyTrace, markLatency, publicLatencyRecord } from "./coinvent-latency.js?v=stream-1";

function noteAiUsage() {
  refreshAiUsage(apiFetch).catch(() => {});
}

const SIGNED_IN_TUTOR_RETRY_MESSAGE =
  "The tutor couldn't confirm this sign-in. Try the message again.";

function cloudQuotaText(data) {
  const base = data?.message || data?.error || "Co-inventor unavailable";
  const url = String(data?.topUpUrl || data?.subscribeUrl || "").trim();
  if (data?.error === "subscription_required" || data?.error === "quota_spent") {
    notifyQuotaDepleted(data);
  }
  if (!url) return base;
  if (data.error !== "subscription_required" && data.error !== "quota_spent") return base;
  return `${base}\n\n[Reset usage ($20)](${url})`;
}

export { hangupVoice };

/** Chat replies can be shorter than brief/scene hosts. */
const CO_READ_MIN_CHARS = 40;

/** Problem-first order: which tech, what it can do here, teach me, timing — then remix tools. */
const QUICK_ACTIONS = [
  {
    mode: "suggest-stack",
    label: "Which tech could help here?",
    hint: "Suggests a few emTechs for this place and says why each one fits",
  },
  {
    mode: "art-of-the-possible",
    label: "Art of the possible",
    hint: "What already works with these emTechs here, this year — and what is still a stretch",
  },
  { mode: "explain-techs", label: "Teach me", hint: "Plain-words primer on the emTechs on your board" },
  { mode: "spark", label: "Spark ideas", hint: "Frame the Quest and ask one good question" },
  {
    mode: "push-further",
    label: "Timing check",
    hint: "Is this idea honest for this year, or should you Look Ahead?",
    advanced: true,
  },
  {
    mode: "sit",
    label: "SIT invent",
    hint: "Systematic Inventive Thinking: remix a minted idea by adding, removing, splitting, or multiplying a part",
    advanced: true,
  },
  {
    mode: "scamper",
    label: "SCAMPER invent",
    hint: "Remix a minted idea: Substitute · Combine · Adapt · Modify · Put to other uses · Eliminate · Reverse",
    advanced: true,
  },
  { mode: "draft-name", label: "Name it", hint: "Invention name", advanced: true },
];

/** Match invent howOk threshold — enough substance for SIT / SCAMPER to remake. */
const HOW_IT_WORKS_MIN = 20;
const HOW_GATED_MODES = new Set(["sit", "scamper"]);
const HOW_GATED_DISABLED_TITLE = "Write how it works first (a short paragraph)";
const HOW_GATED_DISABLED_TITLE_PATHWAY = "Commit at least one idea to a pathway first";

function workshopActionFeedback(results) {
  const labels = {
    tech_added: "Added emTech to Lane 1.",
    tech_focused: "Selected emTech.",
    tech_removed: "Removed emTech from Lane 1.",
    flow_changed: "Switched 4-lane flow direction.",
    milestone_dealt: "Picked milestone onto Lane 2.",
    milestone_undealt: "Removed milestone from Lane 2.",
    use_case_drafted: "Added use case to Lane 2.",
    invention_drafted: "Staged invention idea in Workbench.",
    pathway_updated: "Updated pathway description.",
    connected: "Connection updated.",
    disconnected: "Connection removed.",
    selected: "Selection updated.",
    prefilled: "Draft filled in the Workbench.",
    shown: "Target highlighted in the Workshop.",
    needs_confirmation: "Review the proposed replacement before applying it.",
  };
  return [...new Set(results.flatMap((result) => {
    if (!result?.ok) return [workshopFailureText(result?.error)];
    return labels[result.status] ? [labels[result.status]] : [];
  }))].join(" ");
}


export class CoInventor {
  /**
   * @param {object} opts
   * @param {() => object} opts.getContext — returns challenge, techs, draft fields
   * @param {(proposals: object) => void} opts.applyProposals
   * @param {(techId: string) => object|null} opts.techById
   * @param {(mode: string) => boolean|Promise<boolean>} [opts.beforeRequest] — return false to abort (e.g. no AP)
   * @param {(mode: string, ok: boolean) => void} [opts.afterRequest] — cleanup after AI call
   * @param {(body: object) => Promise<object>} [opts.transport] — replace fetch /api/co-invent (e.g. room WS)
   * @param {(info: object) => void} [opts.onTrace] — developer inspect: sent/received payload
   * @param {boolean} [opts.showQuickActions=true] — invent chips (spark, stack, …); off on Challenge
   * @param {"pathway"|"legacy"} [opts.surface="legacy"] — pathway workshop vs essay/stack apply
   * @param {string} [opts.placeholder] — compose box placeholder
   * @param {string} [opts.subtitle] — header subtitle default before health check
   * @param {boolean} [opts.tutorMode=false] — active tutor session (0 Moves + badge)
   * @param {boolean} [opts.learningQuest=false] — learning module (can resume tutoring)
   * @param {() => void} [opts.onEndTutoring] — learner ends tutor session
   * @param {() => void} [opts.onResumeTutoring] — learner resumes tutor session
   * @param {(reason?: string) => void} [opts.onTutorSessionEnded] — after AI signals endTutoring
   */
  constructor(opts) {
    this.getContext = opts.getContext;
    this.applyProposals = opts.applyProposals;
    this.runWorkshopActions = opts.runWorkshopActions || null;
    this.getWorkshopContext = opts.getWorkshopContext || null;
    this.techById = opts.techById;
    this.beforeRequest = opts.beforeRequest || null;
    this.afterRequest = opts.afterRequest || null;
    this.transport = opts.transport || null;
    this.onTrace = opts.onTrace || null;
    this.showQuickActions = opts.showQuickActions !== false;
    this.surface = opts.surface === "pathway" ? "pathway" : "legacy";
    this.placeholder =
      opts.placeholder ||
      "Brainstorm with your co-inventor… e.g. “What if we grew the seawalls instead of building them?”";
    this.subtitle = opts.subtitle || "Your creative partner for this challenge";
    this.tutorMode = Boolean(opts.tutorMode);
    this.learningQuest = Boolean(opts.learningQuest);
    this.onEndTutoring = opts.onEndTutoring || null;
    this.onResumeTutoring = opts.onResumeTutoring || null;
    this.onTutorSessionEnded = opts.onTutorSessionEnded || null;
    this.onHistoryChange = opts.onHistoryChange || null;
    this.getOwner = opts.getOwner || null;
    /** Separate full transcripts: tutor session vs regular co-inventor. */
    this.histories = {
      tutor: Array.isArray(opts.histories?.tutor) ? [...opts.histories.tutor] : [],
      coinventor: Array.isArray(opts.histories?.coinventor)
        ? [...opts.histories.coinventor]
        : [],
    };
    this.activeHistoryKey = this._historyKeyForState();
    /** Active lane — always the same array as histories[activeHistoryKey]. */
    this.messages = this.histories[this.activeHistoryKey];
    this.busy = false;
    this.turnOwner = null;
    this._abort = null;
    this._pending = null;
    this._provisionalUser = null;
    this._unfinished = [];
    this._turnSettled = null;
    this._announced = "";
    /** When false (e.g. multiplayer spectator), chips/send stay disabled. */
    this.interactive = true;
    this.available = null;
    this.root = null;
    this._voice = null;
    this._voiceStarting = false;
    this._voiceError = "";
    this._tutorCallOpen = false;
    this._voiceCaptionIndex = null;
    this._voicePending = null;
    this._voiceUserCaption = "";
    this._voiceAsstCaption = "";
    this._voiceReconnecting = false;
    /** Server VAD heard the learner. Independent of mic and speaker mute. */
    this._voiceHearing = false;
    /** null = health not in yet; only lock the mic after a definite no. */
    this.aiLive = null;
  }

  /** @returns {"tutor"|"coinventor"} */
  _historyKeyForState() {
    return this.learningQuest && this.tutorMode ? "tutor" : "coinventor";
  }

  /**
   * Snapshot both histories for remount (Invent ↔ Challenge).
   * @returns {{ tutor: object[], coinventor: object[], activeHistoryKey: string }}
   */
  exportHistories() {
    return {
      tutor: [...(this.histories.tutor || [])],
      coinventor: [...(this.histories.coinventor || [])],
      activeHistoryKey: this.activeHistoryKey,
    };
  }

  /**
   * Restore both histories after remount.
   * @param {{ tutor?: object[], coinventor?: object[], activeHistoryKey?: string }|null} data
   */
  importHistories(data) {
    if (!data || typeof data !== "object") return;
    this.histories = {
      tutor: Array.isArray(data.tutor) ? [...data.tutor] : [],
      coinventor: Array.isArray(data.coinventor) ? [...data.coinventor] : [],
    };
    const key =
      data.activeHistoryKey === "tutor" || data.activeHistoryKey === "coinventor"
        ? data.activeHistoryKey
        : this._historyKeyForState();
    this.activeHistoryKey = key;
    this.messages = this.histories[key];
    this._invalidateTurn("remount");
    this.renderMessages();
  }

  /**
   * In-flight voice merge state. Not part of the saved transcript.
   * @returns {{ captionIndex: number|null, pending: object|null, userCaption: string, asstCaption: string, reconnecting: boolean }}
   */
  exportVoiceDraft() {
    const pending = this._voicePending;
    return {
      captionIndex: this._voiceCaptionIndex ?? null,
      pending: pending
        ? {
            ...pending,
            proposals: pending.proposals ? { ...pending.proposals } : null,
          }
        : null,
      userCaption: this._voiceUserCaption || "",
      asstCaption: this._voiceAsstCaption || "",
      reconnecting: Boolean(this._voiceReconnecting),
    };
  }

  /**
   * Restore merge state after the panel remounts during a live call.
   * @param {object|null|undefined} data
   */
  importVoiceDraft(data) {
    if (!data || typeof data !== "object") return;
    const idx = Number(data.captionIndex);
    this._voiceCaptionIndex = Number.isInteger(idx) && idx >= 0 && idx < this.messages.length ? idx : null;
    this._voicePending = data.pending && typeof data.pending === "object" ? data.pending : null;
    this._voiceUserCaption = String(data.userCaption || "");
    this._voiceAsstCaption = String(data.asstCaption || "");
    this._voiceReconnecting = Boolean(data.reconnecting);
    if (this._voiceAsstCaption) {
      this.setVoiceCaption("Co-inventor", this._voiceAsstCaption);
    } else if (this._voiceUserCaption) {
      this.setVoiceCaption("You", this._voiceUserCaption);
    }
    if (this._voicePending && !this._voiceAsstCaption) this._flushOpenVoiceTurn();
  }

  /**
   * Switch active transcript when tutor session toggles.
   * @param {"tutor"|"coinventor"} nextKey
   */
  _switchHistoryLane(nextKey) {
    if (nextKey !== "tutor" && nextKey !== "coinventor") return;
    if (nextKey === this.activeHistoryKey) {
      this.messages = this.histories[nextKey];
      return;
    }
    // messages is already a reference into histories[old]; nothing to flush
    this.activeHistoryKey = nextKey;
    this.messages = this.histories[nextKey];
    this.renderMessages();
  }

  mount(root, { voiceHeader, onTutorCallChange } = {}) {
    this.unmountVoiceHeader();
    this.root = root;
    this.voiceHeader = voiceHeader || null;
    this._voiceHeaderHome = voiceHeader?.parentElement || null;
    this.onTutorCallChange = onTutorCallChange;
    root.innerHTML = `
      <div class="co-header">
        <div class="co-header-text">
          <div class="co-title-line">
            <div class="co-title">AI Co-Inventor</div>
            <button type="button" class="btn-second-screen" data-second-screen="coinventor" aria-pressed="false" aria-label="Show AI co-inventor on the second screen" title="Show AI co-inventor on the second screen">
              <svg class="icon-send" viewBox="0 0 16 16" aria-hidden="true"><rect x="0.8" y="1.6" width="8" height="6" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3 9.2h3.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><rect x="7.2" y="6.4" width="8" height="5.6" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M9.6 14.2h3.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
              <svg class="icon-back" viewBox="0 0 16 16" aria-hidden="true"><path d="M7.4 3.2 3.2 8l4.2 4.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.8 8H13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
            </button>
          </div>
          <div class="co-sub" id="co-status">${escapeHtml(this.subtitle)}</div>
        </div>
        <div class="co-header-actions">
          <span
            class="co-tutor-badge"
            id="co-tutor-badge"
            hidden
            title="Tutoring"
          >Tutoring</span>
          <button
            type="button"
            class="btn btn-ghost btn-sm co-tutor-toggle"
            id="co-end-tutor"
            hidden
            title="Switch to co-inventor mode"
          >End tutoring</button>
          <button
            type="button"
            class="btn btn-ghost btn-sm co-tutor-toggle"
            id="co-resume-tutor"
            hidden
            title="Resume AI tutor mode — one short idea at a time (learning quests only)"
          >Resume tutoring</button>
          <button type="button" class="btn btn-ghost btn-sm" id="co-clear" title="Clear chat">Clear</button>
          <button
            type="button"
            class="btn btn-ghost btn-sm co-collapse-toggle"
            id="co-collapse-toggle"
            aria-expanded="true"
            aria-label="Collapse AI co-inventor"
            title="Collapse AI co-inventor"
          ><svg class="co-collapse-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </div>
      </div>
      <div class="co-actions" id="co-actions" ${this.showQuickActions ? "" : "hidden"}></div>
      <div class="co-messages" id="co-messages" role="log"></div>
      <div id="co-stream-live" class="visually-hidden" aria-live="polite"></div>
      <button type="button" id="co-stream-jump" class="co-stream-jump" hidden>New answer text</button>
      <div class="co-voice-caption" id="co-voice-caption" hidden>
        <span class="co-voice-who" id="co-voice-who"></span>
        <span class="co-voice-text" id="co-voice-text"></span>
      </div>
      <form class="co-compose" id="co-form">
        <textarea
          id="co-input"
          rows="2"
          placeholder="${escapeHtml(this.placeholder)}"
        ></textarea>
        ${voiceControlsHtml()}
        <button type="button" class="btn btn-ghost btn-sm" id="co-stop" hidden>Stop</button>
        <button type="submit" class="btn btn-primary btn-sm" id="co-send">Send</button>
      </form>
    `;

    const actions = root.querySelector("#co-actions");
    if (this.showQuickActions && actions) {
      actions.hidden = false;
      const chips = QUICK_ACTIONS.filter(
        (a) => !(this.surface === "pathway" && a.mode === "draft-name")
      );
      const primaryChips = chips.filter((a) => !a.advanced);
      const moreChips = chips.filter((a) => a.advanced);
      const chipBtn = (a) =>
        `<button type="button" class="co-chip" data-mode="${a.mode}" title="${a.hint}">${a.label}</button>`;
      actions.innerHTML =
        primaryChips.map(chipBtn).join("") +
        (moreChips.length
          ? `<details class="co-actions-more"><summary class="co-chip co-chip-more">More prompts</summary><div class="co-actions-more-list">${moreChips
              .map(chipBtn)
              .join("")}</div></details>`
          : "");
      actions.querySelectorAll(".co-chip[data-mode]").forEach((btn) => {
        btn.addEventListener("click", () => this.runMode(btn.dataset.mode));
      });
    } else if (actions) {
      actions.hidden = true;
      actions.innerHTML = "";
    }

    root.querySelector("#co-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = root.querySelector("#co-input");
      const text = input.value.trim();
      if (!text || this.busy || this.turnOwner) return;
      input.value = "";
      this.sendChat(text);
    });
    root.querySelector("#co-stop")?.addEventListener("click", () => {
      this._invalidateTurn("stop");
    });
    root.querySelector("#co-stream-jump")?.addEventListener("click", () => {
      const box = root.querySelector("#co-messages");
      if (box) box.scrollTop = box.scrollHeight;
      const jump = root.querySelector("#co-stream-jump");
      if (jump) jump.hidden = true;
    });

    root.querySelector("#co-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        root.querySelector("#co-form").requestSubmit();
      }
    });

    root.querySelector("#co-clear").addEventListener("click", () => {
      if (this.learningQuest && this.tutorMode) return;
      this.reset(true);
    });
    const collapseButton = root.querySelector("#co-collapse-toggle");
    const collapsed = root.closest(".vision-panel")?.classList.contains("is-co-collapsed");
    const collapseLabel = `${collapsed ? "Expand" : "Collapse"} AI co-inventor`;
    collapseButton?.setAttribute("aria-expanded", String(!collapsed));
    collapseButton?.setAttribute("aria-label", collapseLabel);
    if (collapseButton) collapseButton.title = collapseLabel;
    collapseButton?.addEventListener("click", () => {
      document.dispatchEvent(new CustomEvent("ff-co-inventor-toggle-collapse"));
    });
    root.querySelector("#co-end-tutor")?.addEventListener("click", () => {
      if (
        tutorToggleLocked({
          busy: this.busy,
          interactive: this.interactive,
          live: isVoiceLive(),
          fromLane: "tutor",
          toLane: "coinventor",
        })
      ) {
        return;
      }
      try {
        this.onEndTutoring?.();
      } catch {
        /* host */
      }
    });
    root.querySelector("#co-resume-tutor")?.addEventListener("click", () => {
      if (
        tutorToggleLocked({
          busy: this.busy,
          interactive: this.interactive,
          live: isVoiceLive(),
          fromLane: "coinventor",
          toLane: "tutor",
        })
      ) {
        return;
      }
      try {
        this.onResumeTutoring?.();
      } catch {
        /* host */
      }
    });
    this.bindVoiceControls(root);
    if (voiceHeader) {
      voiceHeader.innerHTML = voiceControlsHtml(voiceHeader.id + "-");
      this.bindVoiceControls(voiceHeader, voiceHeader.id + "-");
      voiceHeader.hidden = false;
    }
    root.querySelector("#co-voice-pick")?.addEventListener("change", (e) => {
      const id = knownVoiceId(e.target?.value);
      if (!id) return;
      writeStoredVoice(id);
      this.ensureVoice().setVoice(id);
    });

    this.syncChipGates();
    this.applyTutorModeUi();
    this._voice = sharedVoiceCallFor(this);
    if (!isVoiceLive()) this._voice.setVoice(readStoredVoice());
    else this._selectVoice(this._voice.voiceId);
    this.syncVoiceChrome();
    this.checkHealth();
  }

  bindVoiceControls(dock, prefix = "") {
    dock.querySelector(`#${prefix}co-voice`)?.addEventListener("click", () => {
      void this.toggleVoice();
    });
    dock.querySelector(`#${prefix}co-voice-stop`)?.addEventListener("click", () => {
      this.ensureVoice().hangup();
    });
    dock.querySelector(`#${prefix}co-voice-speaker`)?.addEventListener("click", () => {
      const voice = this.ensureVoice();
      voice.setSpeakerMuted(!voice.speakerMuted);
      this.syncVoiceChrome();
    });
    dock.querySelector(`#${prefix}co-voice-mic`)?.addEventListener("click", () => {
      const voice = this.ensureVoice();
      const next = !voice.micMuted;
      voice.setMicMuted(next);
      if (next) this._voiceHearing = false;
      this.syncVoiceChrome();
    });
  }

  unmountVoiceHeader() {
    this.restoreVoiceHeaderHome();
    if (this.voiceHeader) {
      this.voiceHeader.replaceChildren();
      this.voiceHeader.hidden = true;
      this.voiceHeader = null;
    }
    this._voiceHeaderHome = null;
  }

  ensureVoice() {
    this._voice = sharedVoiceCallFor(this);
    return this._voice;
  }

  async toggleVoice() {
    const voice = this.ensureVoice();
    if (this._voiceStarting || (voice.state !== "idle" && voice.state !== "error")) return;
    if (this.turnOwner) this._invalidateTurn("voice");
    if (!this.interactive || this.busy) return;
    if (this.available === false || this.aiLive === false) {
      this.setVoiceCaption(
        "Co-inventor",
        "Voice needs SuperGrok — text still works. Run grok login or set FF_XAI_API_KEY."
      );
      return;
    }
    this._voiceError = "";
    this._voiceStarting = true;
    this.syncVoiceChrome();
    try {
      await voice.start();
    } finally {
      this._voiceStarting = false;
      this.syncVoiceChrome();
    }
  }

  noteVoiceContext() {
    if (!isVoiceLive()) return;
    try {
      this._voice?.pushContext?.(this._buildRequestContext());
    } catch {
      /* host */
    }
  }

  _commitVoiceTranscript(event) {
    const next = reduceVoiceTranscript(
      {
        messages: this.messages.slice(),
        captionIndex: this._voiceCaptionIndex ?? null,
        pending: this._voicePending ?? null,
      },
      event
    );
    this._voiceCaptionIndex = next.captionIndex;
    this._voicePending = next.pending;
    if (!next.changed) return;
    this.messages.splice(0, this.messages.length, ...next.messages);
    this.renderMessages();
    try {
      this.onHistoryChange?.();
    } catch {
      /* host */
    }
  }

  /** Fold a partial caption and any waiting proposals into one bubble. */
  _flushOpenVoiceTurn() {
    const next = settleVoiceTurn({
      messages: this.messages.slice(),
      captionIndex: this._voiceCaptionIndex ?? null,
      pending: this._voicePending ?? null,
      asstCaption: this._voiceAsstCaption || "",
    });
    this._voiceCaptionIndex = next.captionIndex;
    this._voicePending = next.pending;
    this._voiceAsstCaption = next.asstCaption;
    if (!next.changed) return;
    this.messages.splice(0, this.messages.length, ...next.messages);
    this.renderMessages();
    try {
      this.onHistoryChange?.();
    } catch {
      /* host */
    }
  }

  onVoiceState(state, detail) {
    if (state === "error") this._voiceError = detail?.error || "Voice dropped — try again";
    else this._voiceError = "";
    const tutorCallOpen = isVoiceLive() && this._historyKeyForState() === "tutor";
    if (tutorCallOpen !== this._tutorCallOpen) {
      this._tutorCallOpen = tutorCallOpen;
      this.onTutorCallChange?.(tutorCallOpen);
    }
    this.syncVoiceChrome(state);
    this.setBusyUi(this.busy);
    if (state === "idle" || state === "error") {
      this._voiceCaptionIndex = null;
      this._voicePending = null;
      this._voiceUserCaption = "";
      this._voiceAsstCaption = "";
      this._voiceReconnecting = false;
      this._voiceHearing = false;
      this.setVoiceCaption("", "");
    } else if (state === "connecting") {
      this._voiceReconnecting = Boolean(detail?.reconnecting);
      if (detail?.reconnecting) this._flushOpenVoiceTurn();
      this.setVoiceCaption(
        "Co-inventor",
        detail?.reconnecting ? "Reconnecting…" : "Connecting…"
      );
    } else if (state === "listening" || state === "speaking") {
      const restore = this._voiceReconnecting;
      this._voiceReconnecting = false;
      const quiet = !this._voiceUserCaption && !this._voiceAsstCaption;
      if (restore || quiet) {
        if (this._voiceAsstCaption) {
          this.setVoiceCaption("Co-inventor", this._voiceAsstCaption);
        } else if (state === "listening" && this._voiceUserCaption) {
          this.setVoiceCaption("You", this._voiceUserCaption);
        } else if (state === "listening") {
          this.setVoiceCaption("Co-inventor", "Listening — talk anytime. Tap to hang up.");
        } else {
          this.setVoiceCaption("Co-inventor", "Speaking…");
        }
      }
    }
  }

  onVoiceEvent(ev) {
    const type = ev?.type;
    if (type === "workshop_action") {
      if (!isVoiceLive()) return { ok: false, error: "workshop_unavailable" };
      const [result] = this.applyWorkshopActions([ev.action]);
      const feedback = workshopActionFeedback([result]);
      const replacement = result?.replacement;
      if (feedback || replacement) {
        this.messages.push({
          role: "assistant", content: "", local: true,
          workshopFeedback: feedback, workshopReplacements: replacement ? [replacement] : [],
        });
        this.renderMessages();
      }
      return result;
    }
    if (type === "user_speech_started") {
      if (!this._voice?.micMuted) this._voiceHearing = true;
      this.syncVoiceChrome();
      return;
    }
    if (type === "user_speech_stopped") {
      this._voiceHearing = false;
      this.syncVoiceChrome();
      return;
    }
    if (type === "voice") {
      this._selectVoice(ev.voice);
      return;
    }
    if (type === "user_caption") {
      const text = String(ev.text || "").trim();
      this._voiceUserCaption = text;
      this.setVoiceCaption("You", text || "…");
      if (ev.final && text) {
        this._flushOpenVoiceTurn();
        const next = commitUserVoiceCaption(this.messages, {
          text,
          itemId: ev.itemId,
        });
        if (!next.changed) return;
        this.messages.splice(0, this.messages.length, ...next.messages);
        this.renderMessages();
        try {
          this.onHistoryChange?.();
        } catch {
          /* host */
        }
      }
      return;
    }
    if (type === "assistant_caption") {
      if (ev.final) {
        const text = String(ev.text || this._voiceAsstCaption || "").trim();
        this._voiceAsstCaption = "";
        this.setVoiceCaption("Co-inventor", text);
        this._commitVoiceTranscript({ type: "caption_final", text });
      } else {
        this._voiceCaptionIndex = beginAssistantSpeech({
          captionIndex: this._voiceCaptionIndex ?? null,
          asstCaption: this._voiceAsstCaption || "",
        });
        this._voiceAsstCaption += String(ev.text || "");
        this.setVoiceCaption("Co-inventor", this._voiceAsstCaption || "…");
      }
      return;
    }
    if (type === "assistant_turn_done") {
      this._flushOpenVoiceTurn();
      return;
    }
    if (type === "proposals") {
      const endTutor = Boolean(ev.endTutoring && this.tutorMode && this.learningQuest);
      this._commitVoiceTranscript({
        type: "proposals",
        proposals: ev.proposals,
        message: ev.message || "",
        endTutoring: Boolean(ev.endTutoring),
        media: ev.media,
      });
      // A tool result that lands after the reconnect flush has no later
      // response.done to publish it. Fold it now. An end-tutoring turn
      // folds onto this lane before the call hangs up.
      if (endTutor || (this._voiceReconnecting && this._voicePending)) {
        this._flushOpenVoiceTurn();
      }
      if (endTutor) {
        if (isVoiceLive()) hangupVoice();
        try {
          this.onTutorSessionEnded?.("ai");
        } catch {
          /* host */
        }
      }
      return;
    }
    if (type === "error") {
      const msg = String(ev.error || "Voice dropped");
      this._voiceError = msg;
      this.syncVoiceChrome();
      this.setVoiceCaption("Co-inventor", msg);
      this.pushAssistant({
        message: msg,
        proposals: emptyProposals(),
        teaching: [],
      });
    }
  }

  setVoiceCaption(who, text) {
    const bar = this.root?.querySelector("#co-voice-caption");
    const whoEl = this.root?.querySelector("#co-voice-who");
    const textEl = this.root?.querySelector("#co-voice-text");
    if (!bar) return;
    const show = Boolean(who && text);
    bar.hidden = !show;
    if (whoEl) whoEl.textContent = who || "";
    if (textEl) textEl.textContent = text || "";
  }

  _voiceStartTitle() {
    return this._historyKeyForState() === "tutor"
      ? "Talk to AI tutor"
      : "Talk to AI co-inventor";
  }

  _selectVoice(id) {
    const next = knownVoiceId(id);
    if (!next) return;
    const sel = this.root?.querySelector("#co-voice-pick");
    if (sel) sel.value = next;
    writeStoredVoice(next);
  }

  syncTutorVoiceGate() {
    const endBtn = this.root?.querySelector("#co-end-tutor");
    const resumeBtn = this.root?.querySelector("#co-resume-tutor");
    const live = isVoiceLive();
    const paint = (btn, fromLane, toLane, hangTitle, idleTitle) => {
      if (!btn) return;
      const voiceBlocked = voiceBlocksModeSwitch(live, fromLane, toLane);
      btn.disabled = tutorToggleLocked({
        busy: this.busy,
        interactive: this.interactive,
        live,
        fromLane,
        toLane,
      });
      if (voiceBlocked) btn.title = hangTitle;
      else if (!this.interactive && this._lockReason) btn.title = this._lockReason;
      else btn.title = idleTitle;
    };
    paint(
      endBtn,
      "tutor",
      "coinventor",
      "Hang up before ending tutoring",
      "Switch to co-inventor mode"
    );
    paint(
      resumeBtn,
      "coinventor",
      "tutor",
      "Hang up before resuming tutoring",
      "Resume AI tutor mode — one short idea at a time (learning quests only)"
    );
  }

  syncVoiceChrome(state) {
    const st = state || this._voice?.state || "idle";
    const live = st === "connecting" || st === "listening" || st === "speaking";
    if (this.root) this.paintVoiceControls(this.root, "", st, live);
    if (this.voiceHeader) {
      this.paintVoiceControls(this.voiceHeader, this.voiceHeader.id + "-", st, live);
    }
    this.root?.classList.toggle("co-voice-live", live);
    this.placeVoiceDock();
    this.syncTutorVoiceGate();
  }

  /**
   * The top bar sits under fullscreen workshop dialogs. While a call is live
   * and one of those dialogs is open, park the header dock on document.body
   * so mute and hang-up stay above the scrim. Closing the dialog puts it back.
   */
  placeVoiceDock() {
    const header = this.voiceHeader;
    const home = this._voiceHeaderHome;
    if (!header || !home) return;
    const live =
      this._voice?.state === "connecting" ||
      this._voice?.state === "listening" ||
      this._voice?.state === "speaking";
    const doc = header.ownerDocument;
    const open = Boolean(doc?.querySelector?.(".ff-fullscreen-scrim"));
    if (live && open && doc?.body) {
      if (header.parentElement !== doc.body) doc.body.appendChild(header);
      header.classList.add("is-voice-overlay");
      header.hidden = false;
      return;
    }
    header.classList.remove("is-voice-overlay");
    if (header.parentElement !== home) home.appendChild(header);
  }

  restoreVoiceHeaderHome() {
    const header = this.voiceHeader;
    const home = this._voiceHeaderHome;
    if (!header) return;
    header.classList.remove("is-voice-overlay");
    if (home && header.parentElement !== home) home.appendChild(header);
  }

  paintVoiceControls(dock, prefix, st, live) {
    const select = (id) => dock.querySelector(`#${prefix}${id}`);
    const btn = select("co-voice");
    if (!btn) return;
    const micMuted = Boolean(this._voice?.micMuted);
    const speakerMuted = Boolean(this._voice?.speakerMuted);
    const hearing = Boolean(this._voiceHearing) && !micMuted;
    const focused = dock.ownerDocument.activeElement;
    btn.hidden = live;
    btn.classList.toggle("is-connecting", st === "connecting");
    btn.setAttribute("aria-pressed", "false");
    const idleTitle = this._voiceStartTitle();
    const titles = {
      idle: idleTitle,
      error: this._voiceError || "Voice dropped — tap to try again",
    };
    const locked =
      Boolean(this.busy) ||
      !this.interactive ||
      this.available === false ||
      this.aiLive === false;
    btn.disabled = locked && !live;
    const label = select("co-voice-label");
    if (label && label.textContent !== idleTitle) label.textContent = idleTitle;
    if (btn.disabled && !live) {
      if (!this.interactive && this._lockReason) btn.title = this._lockReason;
      else if (this.aiLive === false) {
        btn.title = "Voice needs SuperGrok — run grok login or set FF_XAI_API_KEY";
      } else if (this.available === false) {
        btn.title = "Co-inventor is offline";
      } else {
        btn.title = titles[st] || idleTitle;
      }
    } else {
      btn.title = titles[st] || idleTitle;
    }
    btn.setAttribute("aria-label", label ? idleTitle : btn.title);

    const speaker = select("co-voice-speaker");
    const pill = select("co-voice-mic-pill");
    const mic = select("co-voice-mic");
    const stop = select("co-voice-stop");
    const pick = select("co-voice-pick");
    const activity = select("co-voice-activity");
    if (speaker) {
      speaker.hidden = !live;
      speaker.classList.toggle("is-muted", speakerMuted);
      speaker.setAttribute("aria-pressed", speakerMuted ? "true" : "false");
      const speakerName = this._historyKeyForState() === "tutor" ? "AI tutor" : "co-inventor";
      speaker.title = `${speakerMuted ? "Unmute" : "Mute"} ${speakerName}`;
      speaker.setAttribute("aria-label", speaker.title);
    }
    if (pill) pill.hidden = !live;
    if (mic) {
      mic.classList.toggle("is-muted", micMuted);
      mic.setAttribute("aria-pressed", micMuted ? "true" : "false");
      mic.title = micMuted ? "Unmute microphone" : "Mute microphone";
      mic.setAttribute("aria-label", mic.title);
    }
    if (stop) stop.hidden = !live;
    if (pick) {
      pick.disabled = locked && !live;
      const chosen = knownVoiceId(this._voice?.voiceId) || readStoredVoice();
      if (pick.value !== chosen) pick.value = chosen;
    }
    if (activity) {
      activity.classList.toggle("is-live", live);
      activity.classList.toggle("is-connecting", st === "connecting");
      activity.classList.toggle("is-hearing", live && hearing);
      activity.classList.toggle("is-speaking", live && st === "speaking");
    }
    const status = select("co-voice-status");
    if (status) {
      const message = this._voiceError || (st === "connecting" ? "Connecting…" : "");
      if (status.textContent !== message) status.textContent = message;
    }
    if (prefix && live && focused === btn) stop?.focus({ preventScroll: true });
    if (prefix && !live && focused === stop && !btn.disabled) btn.focus({ preventScroll: true });
  }

  /**
   * Sync tutor session chrome (badge, End/Resume, free-AP subtitle) and swap chat lane.
   * @param {{ tutorMode?: boolean, learningQuest?: boolean, subtitle?: string }} [opts]
   */
  setTutorSession(opts = {}) {
    if (opts.tutorMode != null) this.tutorMode = Boolean(opts.tutorMode);
    if (opts.learningQuest != null) this.learningQuest = Boolean(opts.learningQuest);
    if (opts.subtitle != null) this.subtitle = String(opts.subtitle);
    const nextKey = this._historyKeyForState();
    if (voiceBlocksModeSwitch(isVoiceLive(), this.activeHistoryKey, nextKey)) {
      hangupVoice();
    }
    if (nextKey !== this.activeHistoryKey) this._invalidateTurn("lane");
    this._switchHistoryLane(nextKey);
    this.applyTutorModeUi();
  }

  /** @deprecated use setTutorSession */
  setTutorMode(on, opts = {}) {
    this.setTutorSession({ tutorMode: on, ...opts });
  }

  applyTutorModeUi() {
    if (!this.root) return;
    const badge = this.root.querySelector("#co-tutor-badge");
    const endBtn = this.root.querySelector("#co-end-tutor");
    const resumeBtn = this.root.querySelector("#co-resume-tutor");
    // Learning quests always show "Tutoring"; highlight only while session is active
    if (badge) {
      badge.hidden = !this.learningQuest;
      badge.classList.toggle("is-active", Boolean(this.tutorMode));
      badge.classList.toggle("is-idle", Boolean(this.learningQuest && !this.tutorMode));
      badge.title = this.tutorMode
        ? "Tutor mode on — one short idea at a time"
        : "Tutor mode off — Resume tutoring anytime";
      badge.setAttribute("aria-pressed", this.tutorMode ? "true" : "false");
    }
    if (endBtn) endBtn.hidden = !(this.learningQuest && this.tutorMode);
    if (resumeBtn) resumeBtn.hidden = !(this.learningQuest && !this.tutorMode);
    this.root.classList.toggle("is-tutor-mode", this.tutorMode);
    this.root.classList.toggle("is-learning-quest", this.learningQuest);
    this.syncClearButton();
    this.syncChipGates();
    this.syncVoiceChrome();
    const status = this.root.querySelector("#co-status");
    if (!status || status.classList.contains("co-offline")) return;
    if (this.tutorMode) {
      status.textContent =
        this.subtitle || "Tutor mode · one short idea at a time — ask anything freely";
      status.dataset.tutorOwned = "1";
    } else if (this.learningQuest) {
      status.textContent =
        this.subtitle ||
        "Co-inventor mode · brainstorming is always free — Resume tutoring anytime";
      status.dataset.tutorOwned = "1";
    } else {
      delete status.dataset.tutorOwned;
    }
  }

  /**
   * Clear: disabled while tutoring; otherwise respects busy/spectator lock.
   */
  syncClearButton() {
    const clear = this.root?.querySelector("#co-clear");
    if (!clear) return;
    const tutorLock = Boolean(this.learningQuest && this.tutorMode);
    const busyLock = Boolean(this.busy) || !this.interactive;
    clear.disabled = tutorLock || busyLock;
    clear.setAttribute("aria-disabled", clear.disabled ? "true" : "false");
    clear.classList.toggle("is-tutor-locked", tutorLock);
    if (tutorLock) {
      clear.title = "Chat is kept while tutoring — End tutoring to clear the co-inventor thread";
    } else if (busyLock && this._lockReason) {
      clear.title = this._lockReason;
    } else {
      clear.title = "Clear chat";
    }
  }

  /**
   * Enable/disable invent chips. Tutor session locks the whole row; otherwise
   * busy / spectator, then SIT / SCAMPER how-it-works gates.
   */
  syncChipGates() {
    this.noteVoiceContext();
    if (!this.root || !this.showQuickActions) return;
    const tutorLock = Boolean(this.learningQuest && this.tutorMode);
    const locked = Boolean(this.busy) || !this.interactive || isVoiceLive();
    const ctx = (() => {
      try {
        return this.getContext?.() || {};
      } catch {
        return {};
      }
    })();
    const howOk = ctx.pathwayInvent
      ? (ctx.pathwayBoard?.pathways || []).some(
          (p) => String(p.howText || "").trim().length >= HOW_IT_WORKS_MIN
        )
      : String(ctx.inventionHow || "").trim().length >= HOW_IT_WORKS_MIN;
    this.root.querySelectorAll(".co-chip[data-mode]").forEach((chip) => {
      const mode = chip.dataset.mode;
      const action = QUICK_ACTIONS.find((a) => a.mode === mode);
      if (tutorLock) {
        chip.disabled = true;
        chip.title = "End tutoring to use invent tools";
        chip.classList.add("is-tutor-locked");
        return;
      }
      chip.classList.remove("is-tutor-locked");
      if (locked) {
        chip.disabled = true;
        if (this._lockReason) chip.title = this._lockReason;
        return;
      }
      if (HOW_GATED_MODES.has(mode)) {
        chip.disabled = !howOk;
        chip.title = howOk
          ? action?.hint || mode
          : this.surface === "pathway"
            ? HOW_GATED_DISABLED_TITLE_PATHWAY
            : HOW_GATED_DISABLED_TITLE;
        return;
      }
      chip.disabled = false;
      if (action) chip.title = action.hint;
    });
  }

  async checkHealth() {
    const status = this.root?.querySelector("#co-status");
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      this.available = Boolean(data.coInventor);
      this.aiLive = Boolean(data.ai);
      if (data.features && Object.prototype.hasOwnProperty.call(data.features, "voice")) {
        this.aiLive = Boolean(data.features.voice) || Boolean(data.ai);
      }
      if (status) {
        if (!this.available) {
          status.textContent = "Offline";
          status.classList.add("co-offline");
          delete status.dataset.tutorOwned;
        } else if (this.tutorMode || this.learningQuest) {
          status.classList.remove("co-offline");
          this.applyTutorModeUi();
        } else if (this.aiLive && data.auth === "supergrok") {
          status.textContent = "SuperGrok — invent with me";
          status.classList.remove("co-offline");
        } else if (this.aiLive) {
          status.textContent = "Grok online — invent with me";
          status.classList.remove("co-offline");
        } else {
          status.textContent = "Local co-inventor — run grok login for SuperGrok";
          status.classList.remove("co-offline");
        }
      }
    } catch {
      this.available = false;
      this.aiLive = false;
      if (status) {
        status.textContent = "Server unreachable — run npm start";
        status.classList.add("co-offline");
        delete status.dataset.tutorOwned;
      }
    } finally {
      this.syncVoiceChrome();
    }
  }

  /**
   * Clear the **co-inventor** chat lane only. No-op while tutoring (Clear disabled).
   * @param {boolean} [seedWelcome=true]
   */
  reset(seedWelcome = true) {
    if (this.learningQuest && this.tutorMode) return;
    this._invalidateTurn("reset");
    hangupVoice();
    this.histories.coinventor = [];
    if (this.activeHistoryKey === "coinventor") {
      this.messages = this.histories.coinventor;
      this.renderMessages();
    }
    if (seedWelcome) this.seedWelcome();
  }

  /**
   * Wipe both lanes (new mission). Always allowed.
   * @param {boolean} [seedWelcome=false]
   */
  clearAllHistories(seedWelcome = false) {
    this._invalidateTurn("reset");
    hangupVoice();
    this.histories = { tutor: [], coinventor: [] };
    this.activeHistoryKey = this._historyKeyForState();
    this.messages = this.histories[this.activeHistoryKey];
    this.renderMessages();
    if (seedWelcome) this.seedWelcome();
  }

  /** Active lane message count (for Resume spam control). */
  activeHistoryLength() {
    return this.messages?.length || 0;
  }

  /** Length of a named lane. */
  historyLength(key) {
    return this.histories?.[key]?.length || 0;
  }

  seedWelcome() {
    const ctx = this.getContext();
    const title = ctx.challenge?.title || "this mission";
    const year = ctx.year ? ` (${ctx.year})` : "";
    const pathwaySurface = this.surface === "pathway";
    this.pushAssistant(
      {
        message: pathwaySurface
          ? `I'm your co-inventor for **${title}**${year}. ` +
            `Pick emTechs and build invention ideas in the **Innovation Workbench** — categories are never locked by year. ` +
            `Feasibility judges whether a tile's *how it works* over-claims. ` +
            `Use **Art of the possible** for milestones and current capabilities. You lead; I brainstorm, teach, and draft mint-box text with you.`
          : `I'm your co-inventor for **${title}**${year}. ` +
            `Pick any emTech categories this place needs — nothing is locked by year. ` +
            `Feasibility judges whether your *how it works* over-claims. ` +
            `Use **Art of the possible** for milestones and current capabilities. You lead; I brainstorm, teach, and draft with you.`,
        proposals: emptyProposals(),
        teaching: [],
      },
      { local: true }
    );
  }

  onChallengeStart() {
    this.reset(true);
  }

  async runMode(mode) {
    if (this.learningQuest && this.tutorMode) {
      this.syncChipGates();
      return;
    }
    if (HOW_GATED_MODES.has(mode)) {
      const how = String(this.getContext?.()?.inventionHow || "").trim();
      if (how.length < HOW_IT_WORKS_MIN) {
        this.syncChipGates();
        return;
      }
    }
    const labels = Object.fromEntries(QUICK_ACTIONS.map((a) => [a.mode, a.label]));
    const userText = `[${labels[mode] || mode}]`;
    await this.request({ mode, userText, showUser: mode === "chat" ? true : true, userDisplay: userText });
  }

  _liveTurn(turn) {
    const owner = this.getOwner?.() || {};
    return captureTurnIdentity({
      requestId: turn?.requestId || this.turnOwner?.requestId || "",
      runId: owner.runId ?? null,
      seatId: owner.seatId || "solo",
      lane: this._historyKeyForState(),
      mode: turn?.mode || this.turnOwner?.mode || "chat",
    });
  }

  _turnCurrent(turn) {
    if (!turn || !sameTurnOwner(turn, this.turnOwner)) return false;
    const live = this._liveTurn(turn);
    return (live.runId || null) === (turn.runId || null)
      && live.seatId === turn.seatId
      && live.lane === turn.lane;
  }

  /**
   * Drop an in-flight turn. A late result must not clear a newer one.
   * @param {string} reason
   */
  _invalidateTurn(reason) {
    const turn = this.turnOwner;
    if (!turn || this._turnSettled === turn.requestId) return;
    this._turnSettled = turn.requestId;
    try { this._abort?.abort(); } catch { /* already aborted */ }
    this._markUnfinished(reason);
    this._provisionalUser = null;
    this.busy = false;
    this.turnOwner = null;
    this._abort = null;
    this.setBusyUi(false);
    try { this.afterRequest?.(turn.mode, false); } catch { /* host */ }
    this.syncChipGates();
    this._paintTransient();
  }

  _pendingPreview() {
    const pending = this._pending;
    if (!pending) return "";
    return pending.text || pending.reasoning || "";
  }

  _markUnfinished(reason) {
    const pending = this._pending;
    this._pending = null;
    const preview = pending?.text || pending?.reasoning || "";
    const view = terminalTurnView({
      aborted: true,
      stopReason: reason,
      preview,
    });
    if (!preview || !view.unfinishedNote) return;
    this._unfinished.push({
      requestId: pending.requestId,
      text: preview,
      note: view.unfinishedNote,
    });
  }

  _paintTransient(forceFollow = false) {
    const box = this.root?.querySelector("#co-messages");
    if (!box) return;
    this._forceFollow = forceFollow;
    box.querySelectorAll("[data-pending-turn], [data-provisional-user], [data-unfinished]").forEach((el) => el.remove());
    if (this._provisionalUser) {
      const user = document.createElement("div");
      user.className = "co-msg user";
      user.dataset.provisionalUser = "1";
      const bubble = document.createElement("div");
      bubble.className = "co-bubble";
      bubble.textContent = this._provisionalUser.content;
      user.appendChild(bubble);
      box.appendChild(user);
    }
    for (const item of this._unfinished) {
      const row = document.createElement("div");
      row.className = "co-msg assistant unfinished";
      row.dataset.unfinished = item.requestId || "1";
      const bubble = document.createElement("div");
      bubble.className = "co-bubble";
      const text = document.createElement("div");
      text.className = "co-pending-text";
      text.textContent = item.text;
      const note = document.createElement("p");
      note.className = "co-unfinished-note";
      note.textContent = item.note;
      bubble.append(text, note);
      row.appendChild(bubble);
      box.appendChild(row);
    }
    if (this._pending) {
      const row = document.createElement("div");
      row.className = "co-msg assistant co-pending";
      row.dataset.pendingTurn = this._pending.requestId;
      const bubble = document.createElement("div");
      bubble.className = "co-bubble";
      const thoughts = document.createElement("div");
      thoughts.className = "co-thoughts";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "co-thoughts-trigger";
      const mark = document.createElement("span");
      mark.className = "co-thought-mark";
      mark.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "co-thoughts-label";
      const chevron = document.createElement("span");
      chevron.className = "co-thought-chevron";
      chevron.setAttribute("aria-hidden", "true");
      trigger.append(mark, label, chevron);
      trigger.addEventListener("click", () => {
        if (!this._pending) return;
        this._pending.traceOpen = !this._pending.traceOpen;
        this._pending.tracePinned = true;
        this._syncThoughts(thoughts);
      });
      const body = document.createElement("div");
      body.className = "co-thoughts-body";
      body.addEventListener("scroll", () => {
        if (!this._pending) return;
        const distance = body.scrollHeight - body.scrollTop - body.clientHeight;
        this._pending.traceStick = distance < 32;
      });
      thoughts.append(trigger, body);
      const status = document.createElement("p");
      status.className = "co-pending-status";
      const text = document.createElement("div");
      text.className = "co-pending-text";
      text.textContent = this._pending.text;
      bubble.append(status, text);
      row.append(thoughts, bubble);
      box.appendChild(row);
      this._syncThoughts(thoughts);
      this._syncAnswerChrome(row);
    }
    this._followOrJump(box);
  }

  /**
   * One disclosure for the whole trace. Open while thinking, unless the reader
   * toggled it. Thoughts stay inside, separated, and the block stays collapsed
   * on the answer.
   * @param {HTMLElement} list
   */
  _syncThoughts(list) {
    const pending = this._pending;
    if (!pending || !list) return;
    pending.thoughts = mergeThoughtState(
      pending.thoughts,
      (pending.thoughts || []).map((thought) => thought.text),
      pending.status
    );
    const items = pending.thoughts.filter((thought) => String(thought.text || "").trim());
    const thinking = pending.status === "thinking";
    if (!pending.tracePinned) pending.traceOpen = thinking;
    const show = thinking || items.length > 0;
    list.hidden = !show;
    list.classList.toggle("is-open", Boolean(pending.traceOpen));
    list.classList.toggle("is-live", thinking);
    const trigger = list.querySelector(".co-thoughts-trigger");
    const label = list.querySelector(".co-thoughts-label");
    const body = list.querySelector(".co-thoughts-body");
    if (trigger) trigger.setAttribute("aria-expanded", pending.traceOpen ? "true" : "false");
    if (label && label.textContent !== "Thinking") label.textContent = "Thinking";
    if (!body) return;
    const stick = pending.traceStick;
    body.hidden = !pending.traceOpen || items.length === 0;
    while (body.children.length > items.length) body.lastElementChild.remove();
    for (let index = 0; index < items.length; index += 1) {
      let row = body.children[index];
      if (!row) {
        row = document.createElement("p");
        row.className = "co-thought";
        body.appendChild(row);
      }
      const text = String(items[index].text || "").trim();
      row.classList.toggle("is-live", thinking && index === items.length - 1);
      if (row.textContent !== text) row.textContent = text;
    }
    if (pending.traceOpen && stick) {
      pending.traceStick = true;
      body.scrollTop = body.scrollHeight;
    }
  }

  /** Hide the answer card until there is an answer or a phase line to show. */
  _syncAnswerChrome(row) {
    const pending = this._pending;
    const bubble = row?.querySelector(".co-bubble");
    const status = row?.querySelector(".co-pending-status");
    const text = row?.querySelector(".co-pending-text");
    if (!pending || !bubble) return;
    const showPhase = pending.status === "answering" || pending.status === "finalizing";
    if (status) {
      status.hidden = !showPhase;
      if (showPhase) status.textContent = streamStatusLabel(pending.status);
    }
    if (text) text.textContent = pending.text;
    bubble.hidden = !pending.text && !showPhase;
  }

  _updatePendingNode() {
    const box = this.root?.querySelector("#co-messages");
    const row = box?.querySelector("[data-pending-turn]");
    if (!row || !this._pending) {
      this._paintTransient();
      return;
    }
    const thoughts = row.querySelector(".co-thoughts");
    if (!thoughts) {
      this._paintTransient();
      return;
    }
    this._syncThoughts(thoughts);
    this._syncAnswerChrome(row);
    this._followOrJump(box);
  }

  _followOrJump(box) {
    if (!box) return;
    const distance = box.scrollHeight - box.scrollTop - box.clientHeight;
    const jump = this.root?.querySelector("#co-stream-jump");
    if (this._forceFollow || shouldFollowScroll(distance)) {
      this._forceFollow = false;
      box.scrollTop = box.scrollHeight;
      if (jump) jump.hidden = true;
    } else if (jump) {
      jump.hidden = false;
    }
  }

  _onStreamEvent(turn, ev, trace) {
    if (!this._turnCurrent(turn) || !this._pending) return;
    const name = ev?.event || ev?.type;
    if (name === "status" && ev.phase) {
      this._pending.status = ev.phase;
      this._updatePendingNode();
      return;
    }
    if (name === "reasoning_delta" && ev.text) {
      this._pending.reasoning += String(ev.text);
      const texts = appendThoughts(
        (this._pending.thoughts || []).map((thought) => thought.text),
        ev.text
      );
      this._pending.thoughts = mergeThoughtState(this._pending.thoughts, texts, this._pending.status);
      if (this._pending.status !== "answering" && this._pending.status !== "finalizing") {
        this._pending.status = "thinking";
      }
      this._updatePendingNode();
      return;
    }
    if (name === "message_delta" && ev.text) {
      const prev = this._pending.text;
      this._pending.text += String(ev.text);
      this._pending.status = "answering";
      markLatency(trace, "first_visible_text");
      const spoken = announcementDelta(prev, this._pending.text);
      if (spoken) {
        markLatency(trace, "first_useful_sentence");
        const live = this.root?.querySelector("#co-stream-live");
        if (live) live.textContent = spoken;
      }
      this._updatePendingNode();
    }
  }

  _traceTurn(trace, requestBody, received, ok, error, cancelled) {
    markLatency(trace, "client_final");
    trace.status = cancelled ? "cancelled" : ok ? "ok" : "error";
    if (cancelled) trace.cancellationPhase = this._stopReason || "stop";
    try {
      this.onTrace?.({
        mode: trace.mode,
        sent: requestBody,
        received: received || null,
        ms: Math.round(trace.marks.client_final - trace.marks.submit) || 0,
        ok,
        error: error || null,
        cancelled: Boolean(cancelled),
        latency: publicLatencyRecord(trace),
      });
    } catch {
      /* inspect must not break chat */
    }
  }

  async sendChat(text) {
    await this.request({ mode: "chat", userText: text, showUser: true, userDisplay: text });
  }

  async request({ mode, userText, showUser, userDisplay }) {
    if (this.turnOwner || this.busy) return;
    const owner = this.getOwner?.() || {};
    const requestId = `co-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const turn = captureTurnIdentity({
      requestId,
      runId: owner.runId ?? null,
      seatId: owner.seatId || "solo",
      lane: this._historyKeyForState(),
      mode,
    });
    this.turnOwner = turn;
    this.busy = true;
    this._turnSettled = null;
    this._stopReason = null;
    this._abort = new AbortController();
    this._announced = "";
    const trace = createLatencyTrace({
      requestId,
      mode,
      tutor: turn.lane === "tutor",
      transport: this.transport ? "room" : "http",
    });
    markLatency(trace, "submit");
    this._pending = {
      requestId,
      text: "",
      reasoning: "",
      thoughts: [],
      status: "thinking",
      unfinished: false,
      startedAt: Date.now(),
      traceOpen: true,
      tracePinned: false,
      traceStick: true,
    };
    this._provisionalUser = showUser ? { content: userDisplay || userText } : null;
    this.setBusyUi(true);
    this._paintTransient();
    const deadline = setTimeout(() => {
      if (sameTurnOwner(turn, this.turnOwner)) {
        this._stopReason = "timeout";
        try { this._abort?.abort(); } catch { /* */ }
      }
    }, CO_INVENT_TURN_MS);

    const settle = (ok) => {
      clearTimeout(deadline);
      if (!sameTurnOwner(turn, this.turnOwner)) return;
      if (this._turnSettled === requestId) return;
      this._turnSettled = requestId;
      this.busy = false;
      this.turnOwner = null;
      this._abort = null;
      this._provisionalUser = null;
      if (!this._pending?.unfinished) this._pending = null;
      this.setBusyUi(false);
      try { this.afterRequest?.(mode, ok); } catch { /* host */ }
      this.syncChipGates();
    };

    let requestBody = null;
    try {
      if (this.beforeRequest) {
        const ok = await this.beforeRequest(mode);
        if (!sameTurnOwner(turn, this.turnOwner) || this._abort?.signal.aborted) {
          if (ok) {
            try { this.afterRequest?.(mode, false); } catch { /* already refunded or not reserved */ }
          }
          return;
        }
        if (!ok) {
          this._provisionalUser = null;
          this._pending = null;
          clearTimeout(deadline);
          this._turnSettled = requestId;
          this.busy = false;
          this.turnOwner = null;
          this._abort = null;
          this.setBusyUi(false);
          this._paintTransient();
          this.syncChipGates();
          return;
        }
      }
      if (!this._turnCurrent(turn) || this._abort?.signal.aborted) {
        this._markUnfinished();
        settle(false);
        return;
      }
      markLatency(trace, "preflight_done");
      if (showUser) {
        this.messages.push({ role: "user", content: userDisplay || userText });
        this._provisionalUser = null;
        this.renderMessages();
        try { this.onHistoryChange?.(); } catch { /* host */ }
      }
      const howProvenance = captureHowProvenance(this.getContext?.() || {});
      requestBody = {
        mode,
        requestId,
        clientSessionId: getClientSessionId(),
        messages: capVoiceHistory(
          this.messages.filter((m) => m.role === "user" || m.role === "assistant")
        ).map((m) => ({ role: m.role, content: m.content })),
        context: this._buildRequestContext(),
      };
      markLatency(trace, "auth_headers_start");
      let data = null;
      let sessionRetried = false;
      for (;;) {
        data = null;
        let denied = null;
        if (this.transport) {
          markLatency(trace, "auth_headers_done");
          data = await this.transport(requestBody, {
            signal: this._abort.signal,
            requestId,
            onEvent: (ev) => this._onStreamEvent(turn, ev, trace),
          });
        } else if (isConversationalStreamMode(mode)) {
          const read = await postCoInvent(apiFetch, requestBody, {
            signal: this._abort.signal,
            requestId,
            onEvent: (ev) => this._onStreamEvent(turn, ev, trace),
            onResponse: () => markLatency(trace, "auth_headers_done"),
          });
          if (!this._turnCurrent(turn)) return;
          if (read.kind === "error") {
            const view = terminalTurnView({
              aborted: Boolean(this._abort?.signal.aborted),
              stopReason: this._stopReason,
              preview: this._pendingPreview(),
              errorMessage: read.data?.message,
            });
            if (view.cancelled) {
              clearTimeout(deadline);
              this._traceTurn(trace, requestBody, null, false, null, true);
              if (view.message) {
                this._pending = null;
                this.pushAssistant({
                  message: view.message,
                  proposals: emptyProposals(),
                  teaching: [],
                });
              }
              this._invalidateTurn(view.outcome === "timeout" ? "timeout" : "stop");
              return;
            }
            if (view.unfinishedNote && this._pendingPreview()) {
              const pending = this._pending;
              const preview = this._pendingPreview();
              this._pending = null;
              this._unfinished.push({
                requestId: pending.requestId,
                text: preview,
                note: view.unfinishedNote,
              });
              this._paintTransient();
            } else {
              this._pending = null;
              this.pushAssistant({
                message: view.message,
                proposals: emptyProposals(),
                teaching: [],
              });
            }
            this._traceTurn(trace, requestBody, read.data, false, read.data?.error || "co_invent_failed", false);
            noteAiUsage();
            settle(false);
            return;
          }
          data = read.data;
          if (read.kind === "json" && !read.ok && data?.error) denied = data;
        } else {
          const res = await apiFetch("/api/co-invent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
            signal: this._abort.signal,
          });
          markLatency(trace, "auth_headers_done");
          data = await res.json();
          if (!res.ok && data?.error) denied = data;
        }
        if (
          denied?.error === "sign_in_required" &&
          !sessionRetried &&
          !this.transport &&
          isClerkSignedIn()
        ) {
          sessionRetried = true;
          const token = await refreshClerkToken();
          if (token && this._turnCurrent(turn) && !this._abort?.signal.aborted) continue;
        }
        if (denied) {
          this._pending = null;
          if (shouldPromptCloudSignIn(denied.error, {
            ready: isClerkReady(),
            signedIn: isClerkSignedIn(),
          })) openCloudSignIn();
          const message = denied.error === "sign_in_required" && isClerkSignedIn()
            ? SIGNED_IN_TUTOR_RETRY_MESSAGE
            : cloudQuotaText(denied);
          this.pushAssistant({
            message,
            proposals: emptyProposals(),
            teaching: [],
          });
          this._traceTurn(trace, requestBody, denied, false, denied.error, false);
          noteAiUsage();
          settle(false);
          return;
        }
        break;
      }
      if (!this._turnCurrent(turn)) return;
      if (data?.error && !data.message) {
        this._pending = null;
        this.pushAssistant({
          message: cloudQuotaText(data),
          proposals: emptyProposals(),
          teaching: [],
        });
        this._traceTurn(trace, requestBody, data, false, data.error, false);
        noteAiUsage();
        settle(false);
        return;
      }
      markLatency(trace, "message_complete");
      markLatency(trace, "validated_result");
      let proposals = data?.proposals || emptyProposals();
      if (mode === "sit" || mode === "scamper") proposals = { ...emptyProposals() };
      const thoughts = settledThoughts(this._pending?.thoughts);
      this._pending = null;
      const workshopResults = this.applyWorkshopActions(data?.workshopActions);
      this.messages.push({
        role: "assistant",
        content: data?.message || "",
        workshopFeedback: workshopActionFeedback(workshopResults),
        workshopReplacements: workshopResults.flatMap((result) => result?.replacement ? [result.replacement] : []),
        proposals,
        teaching: data?.teaching,
        endTutoring: Boolean(data?.endTutoring),
        howProvenance,
        ...(thoughts.length ? { thoughts, traceOpen: false } : {}),
      });
      this.renderMessages();
      try { this.onHistoryChange?.(); } catch { /* host */ }
      if (data?.endTutoring && this.tutorMode && this.learningQuest) {
        try { this.onTutorSessionEnded?.("ai"); } catch { /* host */ }
      }
      this._traceTurn(trace, requestBody, data, true, null, false);
      noteAiUsage();
      settle(true);
    } catch (e) {
      clearTimeout(deadline);
      if (!sameTurnOwner(turn, this.turnOwner)) return;
      const cancelled = e?.name === "AbortError" || e?.code === 20;
      if (cancelled) {
        if (!sameTurnOwner(turn, this.turnOwner) || this._turnSettled === requestId) return;
        const view = terminalTurnView({
          aborted: true,
          stopReason: this._stopReason,
          preview: this._pendingPreview(),
        });
        this._traceTurn(trace, requestBody, null, false, null, true);
        if (view.message) {
          this._pending = null;
          this.pushAssistant({
            message: view.message,
            proposals: emptyProposals(),
            teaching: [],
          });
        }
        this._invalidateTurn(view.outcome === "timeout" ? "timeout" : "stop");
        return;
      }
      this._pending = null;
      this.pushAssistant({
        message: `Connection error: ${e.message}. Is the Future Forge server running?`,
        proposals: emptyProposals(),
        teaching: [],
      });
      this._traceTurn(trace, requestBody, null, false, String(e?.message || e), false);
      noteAiUsage();
      settle(false);
    }
  }

  pushAssistant(data, { local } = {}) {
    this.messages.push({
      role: "assistant",
      content: data.message,
      proposals: data.proposals || emptyProposals(),
      teaching: data.teaching || [],
      speaker: data.speaker || null,
      local: Boolean(local),
    });
    this.renderMessages();
    if (!local) {
      try {
        this.onHistoryChange?.();
      } catch {
        /* host */
      }
    }
  }

  replaceLocalWelcome(data) {
    if (this.messages.length > 0 && this.messages.every((m) => m.local)) {
      this.messages.length = 0;
    }
    this.pushAssistant(data, { local: true });
  }

  pushThinking() {
    const id = `think-${Date.now()}`;
    const box = this.root.querySelector("#co-messages");
    const el = document.createElement("div");
    el.className = "co-msg assistant thinking";
    el.dataset.thinkId = id;
    el.innerHTML = `<div class="co-bubble"><span class="ai-snake" aria-hidden="true"></span><span>Thinking with you…</span></div>`;
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
    return id;
  }

  removeThinking(id) {
    this.root?.querySelector(`[data-think-id="${id}"]`)?.remove();
  }

  /**
   * Enable/disable compose + quick chips (multiplayer spectator / not your turn).
   * @param {boolean} on
   * @param {string} [reason]
   */
  setInteractive(on, reason = "") {
    this.interactive = Boolean(on);
    this._lockReason = reason || "";
    if (!this.interactive) hangupVoice();
    this.setBusyUi(this.busy);
  }

  _buildRequestContext() {
    const ctx = this.getContext() || {};
    const workshop = this.getWorkshopContext?.() || null;
    return {
      challenge: ctx.challenge
        ? {
            id: ctx.challenge.id,
            title: ctx.challenge.title,
            problem: ctx.challenge.problem,
            stakes: ctx.challenge.stakes,
            prompt: ctx.challenge.prompt,
            recommended: ctx.challenge.recommended,
            successLens: ctx.challenge.successLens,
          }
        : null,
      selectedTechIds: ctx.selectedTechIds,
      ...inventDraftFieldsForContext(ctx),
      storyFace: ctx.storyFace,
      writeBoth: ctx.writeBoth,
      pathwayInvent: Boolean(ctx.pathwayInvent),
      focusTechId: ctx.focusTechId || null,
      pathwayBoard: ctx.pathwayBoard || null,
      ...(workshop ? { workshop } : {}),
      year: ctx.year,
      turn: ctx.turn,
      place: ctx.place,
      pressure: ctx.pressure,
      metricsPending: Boolean(ctx.metricsPending),
      availableTechs: ctx.availableTechs,
      grounding: ctx.grounding || null,
      ...(ctx.sourceConstraint ? { sourceConstraint: ctx.sourceConstraint } : {}),
      ...(ctx.sourceInquiry ? { sourceInquiry: ctx.sourceInquiry } : {}),
      ...(ctx.considerationIds?.length ? { considerationIds: ctx.considerationIds } : {}),
      ...(ctx.considerationScenarios?.length ? { considerationScenarios: ctx.considerationScenarios } : {}),
      ...(ctx.predictionsBankId ? { predictionsBankId: ctx.predictionsBankId } : {}),
      ...(ctx.packageRef ? { packageRef: structuredClone(ctx.packageRef) } : {}),
      ...(ctx.runId ? { runId: ctx.runId } : {}),
      ...(ctx.predictionsBank && !ctx.packageRef ? { predictionsBank: ctx.predictionsBank } : {}),
      isLearningModule: Boolean(ctx.isLearningModule),
      aiTutorContext: ctx.aiTutorContext || null,
      questId: ctx.questId || ctx.challenge?.id || null,
      source: ctx.source || null,
      tutorMode: Boolean(ctx.tutorMode),
      guidance: ctx.guidance || null,
      spotlightTechId: ctx.spotlightTechId || null,
      spotlightAdvance: ctx.spotlightAdvance || null,
    };
  }

  setBusyUi(busy) {
    const voiceLive = isVoiceLive();
    const turn = Boolean(busy) || Boolean(this.turnOwner);
    const locked = !this.interactive || voiceLive;
    const send = this.root?.querySelector("#co-send");
    const stop = this.root?.querySelector("#co-stop");
    const input = this.root?.querySelector("#co-input");
    if (send) send.disabled = locked || turn;
    if (stop) stop.hidden = !turn;
    if (input) {
      input.disabled = locked;
      if (locked && this._lockReason) input.title = this._lockReason;
      else if (voiceLive) input.title = "Hang up to type";
      else input.removeAttribute("title");
    }
    this.syncClearButton();
    this.root?.querySelectorAll(".co-tutor-toggle").forEach((b) => {
      b.disabled = Boolean(busy) || !this.interactive;
    });
    this.root?.classList.toggle("co-locked", locked && !busy);
    this.syncChipGates();
    this.syncVoiceChrome();
    this.noteVoiceContext();
  }

  renderMessages() {
    const box = this.root?.querySelector("#co-messages");
    if (!box) return;
    const distance = box.scrollHeight - box.scrollTop - box.clientHeight;
    const follow = shouldFollowScroll(distance);
    box.innerHTML = this.messages
      .map((m, idx) => {
        if (m.role === "user") {
          return `<div class="co-msg user"><div class="co-bubble">${escapeHtml(m.content)}</div></div>`;
        }
        return this.renderAssistant(m, idx);
      })
      .join("");

    box.querySelectorAll("[data-thoughts-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const msg = this.messages[Number(btn.dataset.msg)];
        const group = btn.closest(".co-thoughts");
        if (!msg || !group) return;
        msg.traceOpen = !msg.traceOpen;
        group.classList.toggle("is-open", Boolean(msg.traceOpen));
        const body = group.querySelector(".co-thoughts-body");
        if (body) body.hidden = !msg.traceOpen;
        btn.setAttribute("aria-expanded", msg.traceOpen ? "true" : "false");
      });
    });

    box.querySelectorAll("[data-workshop-replacement]").forEach((button) => {
      button.addEventListener("click", () => {
        const message = this.messages[Number(button.dataset.msg)];
        const index = Number(button.dataset.workshopReplacement);
        const replacement = message?.workshopReplacements?.[index];
        if (!replacement) return;
        const [result] = this.applyWorkshopActions([replacement], { confirmed: true });
        message.workshopReplacements.splice(index, 1);
        message.workshopFeedback = workshopActionFeedback([result]);
        this.renderMessages();
      });
    });

    box.querySelectorAll("[data-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.msg);
        const kind = btn.dataset.apply;
        const msg = this.messages[idx];
        if (!msg?.proposals) return;
        // Per-tech: pathway workshop focuses the picker; legacy pays stack costs
        if (kind === "tech") {
          const techId = btn.dataset.techId;
          if (!techId) return;
          const result = this.applyPartial(msg.proposals, "tech", { techId });
          const focused = result?.focusedTechIds?.includes(techId);
          const added = result?.addedTechIds?.includes(techId);
          if (!focused && !added) return; // unaffordable / locked — leave button active
          btn.classList.add("applied");
          btn.disabled = true;
          if (this.surface === "pathway") {
            btn.textContent = btn.textContent.replace(/^Invent with /, "Inventing with ");
          } else {
            btn.textContent = btn.textContent.replace(/^Add /, "Added ");
          }
          return;
        }
        if (kind === "how") {
          const decision = howApplyDecision(
            msg.howProvenance,
            this.getContext?.() || {},
            msg.proposals,
            btn.dataset.confirm === "1"
          );
          if (!decision.allow) {
            btn.dataset.confirm = "1";
            btn.textContent = decision.label || "Apply it to the box in focus now?";
            return;
          }
        }
        const result = this.applyPartial(msg.proposals, kind);
        if (kind === "how" && this.surface === "pathway" && !result?.filledHow) return;
        btn.classList.add("applied");
        btn.disabled = true;
        if (kind === "how" && this.surface === "pathway") {
          btn.textContent = howAppliedLabel(result?.howTarget);
        } else {
          btn.textContent = btn.textContent.replace(/^Apply/, "Applied");
        }
      });
    });

    box.querySelectorAll("[data-apply-all]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.applyAll);
        const msg = this.messages[idx];
        if (!msg?.proposals) return;
        // Apply all still runs techs one-by-one with normal costs (not free bulk)
        const result = this.applyProposals(msg.proposals) || {};
        const added = new Set(result.addedTechIds || []);
        btn.classList.add("applied");
        btn.textContent = "Applied to invention";
        btn.disabled = true;
        // Mark only what actually landed (techs that failed afford stay clickable)
        box.querySelectorAll(`[data-msg="${idx}"]`).forEach((b) => {
          if (b.dataset.apply === "tech") {
            const tid = b.dataset.techId;
            if (tid && added.has(tid)) {
              b.classList.add("applied");
              b.disabled = true;
              b.textContent = b.textContent.replace(/^Add /, "Added ");
            }
            return;
          }
          b.classList.add("applied");
          b.disabled = true;
        });
      });
    });

    pruneDetachedReadAloud();
    if (isVoiceLive()) stopReadAloud();
    box.querySelectorAll(".co-msg.assistant .co-bubble-md").forEach((el) => {
      if (isVoiceLive()) return;
      attachReadAloud(el, {
        minChars: CO_READ_MIN_CHARS,
        getText: () =>
          plainTextFromEl(el, {
            skipSelector: ".read-aloud-bar, .co-proposal-actions, script, style",
          }),
      });
    });

    this._paintTransient(follow);
  }

  applyWorkshopActions(actions, options) {
    if (!Array.isArray(actions) || !actions.length) return [];
    if (!this.runWorkshopActions || !this.interactive) {
      return [{ ok: false, error: "workshop_unavailable" }];
    }
    return this.runWorkshopActions(actions.slice(0, 12), options);
  }

  renderAssistant(m, idx) {
    const p = m.proposals || emptyProposals();
    const hasProps = hasAnyProposal(p);
    const teaching = m.teaching || [];

    let actions = "";
    const hideApplies = this.surface !== "pathway" && !this.showQuickActions;
    const pathwaySurface = this.surface === "pathway";
    if (hasProps && !m.local && !hideApplies) {
      const bits = [];
      // One button per suggested emTech
      for (const id of p.addTechIds || []) {
        const t = this.techById(id);
        if (!t) continue;
        const label = `${t.icon ? `${t.icon} ` : ""}${t.name || id}`;
        if (pathwaySurface) {
          bits.push(
            `<button type="button" class="co-apply co-apply-tech" data-msg="${idx}" data-apply="tech" data-tech-id="${escapeHtml(id)}" title="Focus this emTech so you can Ask for ideas or mint a tile">Invent with ${escapeHtml(label)}</button>`
          );
        } else {
          bits.push(
            `<button type="button" class="co-apply co-apply-tech" data-msg="${idx}" data-apply="tech" data-tech-id="${escapeHtml(id)}" title="Add to board — uses 1 Move and allocates reversible capacity">Add ${escapeHtml(label)}</button>`
          );
        }
      }
      if (!pathwaySurface && p.inventionName) {
        bits.push(
          `<button type="button" class="co-apply" data-msg="${idx}" data-apply="name">Apply name</button>`
        );
      }
      if (p.inventionHow) {
        if (pathwaySurface) {
          let hasPathway = false;
          try {
            hasPathway = pathwayHowTargetsPathway(this.getContext?.(), p);
          } catch {
            hasPathway = false;
          }
          const copy = pathwayHowApplyCopy(hasPathway);
          bits.push(
            `<button type="button" class="co-apply" data-msg="${idx}" data-apply="how" title="${escapeHtml(copy.title)}">${escapeHtml(copy.label)}</button>`
          );
        } else {
          bits.push(
            `<button type="button" class="co-apply" data-msg="${idx}" data-apply="how">Apply how-it-works</button>`
          );
        }
      }
      if (!pathwaySurface && p.inventionImpact) {
        bits.push(
          `<button type="button" class="co-apply" data-msg="${idx}" data-apply="impact">Apply everyday life</button>`
        );
      }
      if (!pathwaySurface && p.scrutiny) {
        bits.push(
          `<button type="button" class="co-apply" data-msg="${idx}" data-apply="scrutiny">Apply scrutiny</button>`
        );
      }
      // "Apply all" only on legacy when there are non-tech proposals too.
      const nonTechCount = pathwaySurface
        ? 0
        : (p.inventionName ? 1 : 0) +
          (p.inventionHow ? 1 : 0) +
          (p.inventionImpact ? 1 : 0) +
          (p.scrutiny ? 1 : 0);
      if (nonTechCount > 0 && bits.length > 1) {
        bits.unshift(
          `<button type="button" class="co-apply co-apply-all" data-apply-all="${idx}" title="Applies story fields; techs still charge normally one by one">Apply all suggestions</button>`
        );
      }
      actions = bits.length
        ? `<div class="co-proposal-actions">${bits.join("")}</div>`
        : "";
    }

    let teach = "";
    if (teaching.length) {
      teach = `<div class="co-teaching">${teaching
        .map((t) => {
          const tech = this.techById(t.techId);
          const label = tech ? `${tech.icon} ${tech.name}` : t.techId;
          return `<div class="co-teach-item"><strong>${escapeHtml(label)}</strong> — ${escapeHtml(t.blurb)}</div>`;
        })
        .join("")}</div>`;
    }

    // Tutor / co-inventor: safe markdown (links, images, lists, bold)
    const roots = this.getContext?.()?.mediaRoots || null;
    const html = formatMessage(bindPackageMediaUrls(m.content || "", roots || {}));
    const lesson = renderLessonMedia(m.media, roots);
    const quote = draftQuoteForBubble(m.content, p.inventionHow);
    const draft = quote
      ? `<blockquote class="co-how-draft">${escapeHtml(quote)}</blockquote>`
      : "";

    const feedback = m.workshopFeedback
      ? `<p class="co-workshop-feedback" role="status">${escapeHtml(m.workshopFeedback)}</p>` : "";
    const replacements = (m.workshopReplacements || []).map((action, index) => `
      <blockquote class="co-how-draft">${escapeHtml(action.args.text)}</blockquote>
      <button type="button" class="co-apply" data-msg="${idx}" data-workshop-replacement="${index}">Apply replacement</button>
    `).join("");

    const speakerHtml = m.speaker
      ? `<div class="co-speaker-head" style="--co-speaker-accent:${escapeHtml(m.speaker.accent || "#38bdf8")}">
          ${m.speaker.avatar ? `<img class="co-speaker-avatar" src="${escapeHtml(m.speaker.avatar)}" alt="" />` : ""}
          <span class="co-speaker-label">${escapeHtml(m.speaker.label || "")}</span>
          ${m.speaker.sublabel ? `<span class="co-speaker-sub">${escapeHtml(m.speaker.sublabel)}</span>` : ""}
        </div>`
      : "";

    return `<div class="co-msg assistant">
      ${renderThoughtRows(m.thoughts, idx, m.traceOpen)}
      <div class="co-bubble co-bubble-md">${speakerHtml}${html}${lesson}${draft}${teach}${actions}${feedback}${replacements}</div>
    </div>`;
  }

  /**
   * @param {object} proposals
   * @param {string} kind
   * @param {{ techId?: string }} [extra]
   * @returns {object|void} result from applyProposals when available
   */
  applyPartial(proposals, kind, extra = {}) {
    const partial = emptyProposals();
    if (kind === "tech") {
      if (!extra.techId) return { addedTechIds: [] };
      partial.addTechIds = [extra.techId];
    } else if (kind === "techs") {
      // Legacy bulk kind — still routes through per-tech cost path in applyProposals
      partial.addTechIds = proposals.addTechIds || [];
      partial.removeTechIds = proposals.removeTechIds || [];
    } else if (kind === "name") {
      partial.inventionName = proposals.inventionName;
    } else if (kind === "how") {
      partial.inventionHow = proposals.inventionHow;
      if (proposals.howTarget === "mint" || proposals.howTarget === "pathway") {
        partial.howTarget = proposals.howTarget;
      }
      if (this.surface === "pathway" && proposals.addTechIds?.[0]) {
        partial.howTechId = proposals.addTechIds[0];
      }
    } else if (kind === "impact") {
      partial.inventionImpact = proposals.inventionImpact;
    } else if (kind === "scrutiny") {
      partial.scrutiny = proposals.scrutiny;
    }
    return this.applyProposals(partial);
  }
}

function emptyProposals() {
  return {
    addTechIds: [],
    removeTechIds: [],
    inventionName: null,
    inventionHow: null,
    inventionImpact: null,
    scrutiny: null,
  };
}

function hasAnyProposal(p) {
  return Boolean(
    p.addTechIds?.length ||
      p.removeTechIds?.length ||
      p.inventionName ||
      p.inventionHow ||
      p.inventionImpact ||
      p.scrutiny
  );
}

function renderThoughtRows(thoughts, idx, open) {
  const list = (Array.isArray(thoughts) ? thoughts : [])
    .map((thought) => String(thought?.text || "").trim())
    .filter(Boolean);
  if (!list.length) return "";
  const expanded = Boolean(open);
  const rows = list.map((text) => `<p class="co-thought">${escapeHtml(text)}</p>`).join("");
  return `<div class="co-thoughts${expanded ? " is-open" : ""}">
    <button type="button" class="co-thoughts-trigger" data-msg="${idx}" data-thoughts-toggle aria-expanded="${expanded ? "true" : "false"}">
      <span class="co-thought-mark" aria-hidden="true"></span>
      <span class="co-thoughts-label">Thinking</span>
      <span class="co-thought-chevron" aria-hidden="true"></span>
    </button>
    <div class="co-thoughts-body"${expanded ? "" : " hidden"}>${rows}</div>
  </div>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatMessage(text) {
  return renderChatMarkdown(text || "");
}

/**
 * Lesson pictures and reading links attached by show_lesson_media.
 * @param {{ images?: { alt?: string, url?: string }[], links?: { label?: string, url?: string }[] }|null|undefined} media
 * @param {{ lessonRoot?: string, assetRoot?: string, includeGameStills?: boolean }|null} [roots]
 */
function renderLessonMedia(media, roots) {
  const images = Array.isArray(media?.images) ? media.images : [];
  const links = Array.isArray(media?.links) ? media.links : [];
  const figures = [];
  for (const img of images) {
    const url = resolvePackageMediaUrl(img?.url, roots || {});
    if (!isSafeHttpUrl(url)) continue;
    const alt = escapeHtml(img?.alt || "");
    const src = escapeHtml(url);
    const cap = alt ? `<figcaption class="co-lesson-cap">${alt}</figcaption>` : "";
    figures.push(
      `<figure class="co-lesson-figure"><img class="md-img" src="${src}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer" />${cap}</figure>`
    );
  }
  const anchors = [];
  for (const link of links) {
    const url = resolvePackageMediaUrl(link?.url, roots || {});
    if (!isSafeHttpUrl(url)) continue;
    const label = escapeHtml(link?.label || "Lesson page");
    anchors.push(
      `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    );
  }
  const linkHtml = anchors.length
    ? `<p class="co-lesson-links">${anchors.join("<br>")}</p>`
    : "";
  return `${figures.join("")}${linkHtml}`;
}

/** Speech-detected bars. The start button and the live mic pill both use them. */
const WAVEFORM_ICON = `<svg class="co-voice-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect class="co-voice-bar" x="3.5" y="8" width="3" height="8" rx="1.5"/><rect class="co-voice-bar" x="8.5" y="4" width="3" height="16" rx="1.5"/><rect class="co-voice-bar" x="13.5" y="6" width="3" height="12" rx="1.5"/><rect class="co-voice-bar" x="18.5" y="9" width="3" height="6" rx="1.5"/></svg>`;

const SPEAKER_ICON = `<svg class="co-voice-glyph co-voice-glyph-on" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 9.5v5h3.2L12 19.2V4.8L6.2 9.5H3z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M15.5 9.2a3.6 3.6 0 0 1 0 5.6M17.8 7a6.2 6.2 0 0 1 0 10"/></svg><svg class="co-voice-glyph co-voice-glyph-off" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 9.5v5h3.2L12 19.2V4.8L6.2 9.5H3z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M16 9l5 6M21 9l-5 6"/></svg>`;

const MIC_ICON = `<svg class="co-voice-glyph co-voice-glyph-on" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20"/></svg><svg class="co-voice-glyph co-voice-glyph-off" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20M5 19L19 5"/></svg>`;

function voiceControlsHtml(prefix = "") {
  return `
    <div class="co-voice-dock" id="${prefix}co-voice-dock"${prefix ? ' role="group" aria-label="AI voice controls"' : ""}>
      <button type="button" class="co-voice-icon-btn" id="${prefix}co-voice-speaker" hidden
        aria-pressed="false" title="Mute co-inventor">${SPEAKER_ICON}</button>
      <div class="co-voice-mic-pill" id="${prefix}co-voice-mic-pill" hidden>
        <span class="co-voice-activity" id="${prefix}co-voice-activity" aria-hidden="true">${WAVEFORM_ICON}</span>
        <button type="button" class="co-voice-icon-btn co-voice-mic" id="${prefix}co-voice-mic"
          aria-pressed="false" title="Mute microphone">${MIC_ICON}</button>
      </div>
      ${prefix ? "" : `
        <label class="co-voice-pick">
          <select id="co-voice-pick" aria-label="Co-inventor voice">${voicePickOptions(readStoredVoice())}</select>
        </label>
      `}
      <button type="button" class="co-voice-btn" id="${prefix}co-voice">
        ${WAVEFORM_ICON}
        ${prefix ? `<span id="${prefix}co-voice-label"></span>` : ""}
      </button>
      <button type="button" class="co-voice-stop" id="${prefix}co-voice-stop" hidden
        title="Hang up" aria-label="Hang up"><span class="co-voice-stop-mark" aria-hidden="true"></span></button>
      ${prefix ? `<span class="co-voice-status" id="${prefix}co-voice-status" role="status"></span>` : ""}
    </div>
  `;
}

const VOICE_STORAGE_KEY = "ff-co-voice-id";

function readStoredVoice() {
  try {
    return knownVoiceId(globalThis.localStorage?.getItem(VOICE_STORAGE_KEY)) || "eve";
  } catch {
    return "eve";
  }
}

function writeStoredVoice(id) {
  const next = knownVoiceId(id);
  if (!next) return;
  try {
    globalThis.localStorage?.setItem(VOICE_STORAGE_KEY, next);
  } catch {
    /* private mode */
  }
}

function voicePickOptions(selected) {
  const id = knownVoiceId(selected) || "eve";
  return VOICE_CHOICES.map(
    (v) => `<option value="${v.id}"${v.id === id ? " selected" : ""}>${v.label}</option>`
  ).join("");
}
