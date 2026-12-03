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
 * Friends room client (PR9) — REST + WebSocket.
 * Stores tokens in sessionStorage.
 */

import { getClientSessionId } from "../client-session.js";
import { apiFetch, currentClerkAuthorization } from "../auth.js";
import { CO_INVENT_TURN_MS } from "../coinventor-stream.js?v=stream-1";

const SS_KEY = "future-forge:roomSession";

function withSeatAuthorization(payload) {
  const authorization = currentClerkAuthorization();
  if (!authorization) return payload;
  return { ...payload, authorization };
}

export function loadRoomSession() {
  try {
    const raw = sessionStorage.getItem(SS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveRoomSession(session) {
  try {
    if (!session) sessionStorage.removeItem(SS_KEY);
    else sessionStorage.setItem(SS_KEY, JSON.stringify(session));
  } catch {
    /* ignore */
  }
}

function wsUrl() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/ws/rooms`;
}

export class RoomClient {
  constructor() {
    this.session = loadRoomSession();
    this.snapshot = null;
    this.ws = null;
    this.handlers = new Set();
    this.reconnectTimer = null;
    this.intentionalClose = false;
  }

  on(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  emit(evt) {
    for (const fn of this.handlers) {
      try {
        fn(evt);
      } catch (e) {
        console.error("[room]", e);
      }
    }
  }

  async create(displayName) {
    const res = await apiFetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        clientSessionId: getClientSessionId(),
      }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "create_failed");
    this.session = {
      code: data.code,
      playerToken: data.playerToken,
      hostToken: data.hostToken,
      playerId: data.playerId,
      displayName: displayName || "Host",
      isHost: true,
    };
    saveRoomSession(this.session);
    this.snapshot = data.snapshot;
    await this.connect();
    return data;
  }

  async join(code, displayName) {
    const prev = loadRoomSession();
    const body = {
      displayName,
      clientSessionId: getClientSessionId(),
      playerToken:
        prev?.code === String(code).toUpperCase() ? prev.playerToken : undefined,
    };
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "join_failed");
    this.session = {
      code: String(code).toUpperCase(),
      playerToken: data.playerToken,
      hostToken: data.hostToken || null,
      playerId: data.playerId,
      displayName: displayName || "Player",
      isHost: Boolean(data.hostToken),
    };
    saveRoomSession(this.session);
    this.snapshot = data.snapshot;
    await this.connect();
    return data;
  }

  connect() {
    return new Promise((resolve, reject) => {
      if (!this.session?.playerToken) {
        reject(new Error("no_session"));
        return;
      }
      this.intentionalClose = false;
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          /* ignore */
        }
      }
      const ws = new WebSocket(wsUrl());
      this.ws = ws;
      const t = setTimeout(() => {
        reject(new Error("ws_timeout"));
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }, 8000);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "auth",
            token: this.session.playerToken,
            clientSessionId: getClientSessionId(),
          })
        );
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === "hello") {
          clearTimeout(t);
          this.snapshot = msg.snapshot;
          this.emit({ type: "hello", snapshot: msg.snapshot });
          resolve(msg);
          return;
        }
        if (msg.type === "snapshot") {
          // Prefer personalized if you is set
          if (msg.snapshot) this.snapshot = msg.snapshot;
          this.emit(msg);
          return;
        }
        if (msg.type === "patch" && (msg.mp || msg.sim)) {
          if (this.snapshot) {
            if (msg.simVersion && this.snapshot.simVersion && msg.simVersion > this.snapshot.simVersion + 1) {
              this.resync();
              return;
            }
            // Prefer explicit patch fields. Never invent a sticky "outcome" phase
            // from an old snapshot when the place is still playing (that desynced tables).
            const nextPlace = msg.place ?? msg.mp?.place ?? this.snapshot.place;
            let nextPhase = this.snapshot.phase || "playing";
            if (msg.phase != null && msg.phase !== "") {
              nextPhase = msg.phase;
            } else if (nextPlace?.status === "won" || nextPlace?.status === "collapsed" || nextPlace?.status === "abandoned_by_vote") {
              nextPhase = "outcome";
            } else if (nextPlace?.status === "playing") {
              nextPhase = "playing";
            }
            this.snapshot = {
              ...this.snapshot,
              simVersion: msg.simVersion,
              sim: msg.sim ?? this.snapshot.sim,
              mp: msg.mp ?? this.snapshot.mp,
              place: nextPlace,
              invents:
                msg.invents ??
                msg.mp?.invents ??
                this.snapshot.invents,
              openTable: msg.openTable ?? msg.mp?.openTable ?? this.snapshot.openTable,
              ranking: msg.ranking !== undefined ? msg.ranking : this.snapshot.ranking,
              nextQuestChooserId:
                msg.nextQuestChooserId !== undefined
                  ? msg.nextQuestChooserId
                  : this.snapshot.nextQuestChooserId,
              activeSeatId: msg.activeSeatId ?? msg.mp?.activeSeatId ?? this.snapshot.activeSeatId,
              fieldLocks: msg.fieldLocks || this.snapshot.fieldLocks,
              phase: nextPhase,
              you: msg.you
                ? { ...(this.snapshot.you || {}), ...msg.you }
                : this.snapshot.you,
            };
          }
          this.emit(msg);
          return;
        }
        if (msg.type === "presence" || msg.type === "lobby" || msg.type === "settings" || msg.type === "locks") {
          if (this.snapshot) {
            if (msg.players) this.snapshot.players = msg.players;
            if (msg.questMeta) {
              this.snapshot.questMeta = msg.questMeta;
            }
            if (msg.phase) this.snapshot.phase = msg.phase;
            if (msg.settings) this.snapshot.settings = msg.settings;
            if (msg.nextQuestChooserId !== undefined) {
              this.snapshot.nextQuestChooserId = msg.nextQuestChooserId;
            }
            // Always apply fieldLocks when present (including {} after unlock)
            if (msg.fieldLocks !== undefined) this.snapshot.fieldLocks = msg.fieldLocks;
          }
          this.emit(msg);
          return;
        }
        if (
          msg.type === "next_quest_started" ||
          msg.type === "quest_started" ||
          msg.type === "host_ok"
        ) {
          if (msg.snapshot) this.snapshot = msg.snapshot;
          if (msg.phase) {
            if (this.snapshot) this.snapshot.phase = msg.phase;
          }
          if (msg.simVersion != null && this.snapshot) {
            this.snapshot.simVersion = msg.simVersion;
          }
          this.emit(msg);
          return;
        }
        if (msg.type === "ai_pending" || msg.type === "ai_result") {
          if (this.snapshot && (msg.sim || msg.mp)) {
            this.snapshot = {
              ...this.snapshot,
              simVersion: msg.simVersion ?? this.snapshot.simVersion,
              sim: msg.sim ?? this.snapshot.sim,
              mp: msg.mp ?? this.snapshot.mp,
              place: msg.mp?.place ?? this.snapshot.place,
              invents: msg.mp?.invents ?? this.snapshot.invents,
              openTable: msg.mp?.openTable ?? this.snapshot.openTable,
              phase: "playing",
            };
          }
          this.emit(msg);
          return;
        }
        if (msg.type === "kicked" || msg.type === "room_ended") {
          this.leaveLocal();
          this.emit(msg);
          return;
        }
        this.emit(msg);
      };

      ws.onerror = () => {
        clearTimeout(t);
        // resolve may already have fired
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.intentionalClose && this.session) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => {
            this.connect().catch(() => {});
          }, 1500);
        }
      };
    });
  }

  async resync() {
    if (!this.session) return;
    try {
      const res = await apiFetch(
        `/api/rooms/${this.session.code}/snapshot?token=${encodeURIComponent(this.session.playerToken)}`
      );
      const data = await res.json();
      if (data.ok && data.snapshot) {
        this.snapshot = data.snapshot;
        this.emit({ type: "snapshot", snapshot: data.snapshot });
      }
    } catch {
      /* ignore */
    }
  }

  sendAction(action) {
    if (!this.ws || this.ws.readyState !== 1) throw new Error("not_connected");
    this.ws.send(JSON.stringify({ type: "action", action }));
  }

  /**
   * PR10: request room co-inventor AI (server reserves AP/quota then proxies).
   * @param {{ mode: string, userLabel?: string, prompt?: string, messages?: object[], reservedAp?: number, clientActionId?: string, context?: object }} payload
   * @returns {string} clientActionId
   */
  requestAi(payload = {}) {
    if (!this.ws || this.ws.readyState !== 1) throw new Error("not_connected");
    const clientActionId =
      payload.clientActionId || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.ws.send(
      JSON.stringify({
        type: "request_ai",
        payload: withSeatAuthorization({ ...payload, clientActionId }),
      })
    );
    return clientActionId;
  }

  /**
   * Promise wrapper for CoInventor transport — waits for matching ai_result.
   * @param {object} body — { mode, messages, context }
   * @returns {Promise<object>} co-invent style result
   */
  requestAiAsync(body = {}, opts = {}) {
    const socket = this.ws;
    if (!socket || socket.readyState !== 1) {
      return Promise.reject(new Error("not_connected"));
    }
    const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });
    if (opts.signal?.aborted) return Promise.reject(abortError());
    const clientActionId = body.requestId || `co-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const voice = body.mode === "voice";
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn) => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        off();
        opts.signal?.removeEventListener("abort", onAbort);
        fn();
      };
      const t = setTimeout(() => {
        if (voice) cancelRequest();
        finish(() => reject(Object.assign(new Error("ai_timeout"), { code: "interrupted" })));
      }, voice ? 90000 : (opts.timeoutMs || CO_INVENT_TURN_MS));
      const off = this.on((evt) => {
        if (evt.type === "ai_stream" && evt.clientActionId === clientActionId) {
          opts.onEvent?.({
            event: evt.reasoning ? "reasoning_delta" : evt.phase ? "status" : "message_delta",
            phase: evt.phase,
            text: evt.reasoning || evt.text || "",
            seq: evt.seq,
            requestId: clientActionId,
          });
          return;
        }
        if (evt.type === "reject" && !evt.clientActionId) {
          // generic reject — ignore unless we just sent
        }
        if (voice && evt.type === "ai_pending" && evt.clientActionId === clientActionId) {
          this._pendingVoiceActionId = clientActionId;
          finish(() => resolve({ pending: true, clientActionId }));
          return;
        }
        if (evt.type === "ai_result" && evt.clientActionId === clientActionId) {
          if (evt.ok === false) {
            finish(() => reject(new Error(evt.error || "ai_failed")));
            return;
          }
          const result = evt.result || {};
          finish(() => resolve({
            message: result.message || "",
            proposals: result.proposals || null,
            teaching: result.teaching || [],
            source: result.source || null,
            challengeSpeech: result.challengeSpeech,
            challengeQuestion: result.challengeQuestion,
            verdict: result.verdict,
            quality: result.quality,
            draftAnswer: result.draftAnswer,
            timing: result.timing,
            ideas: result.ideas,
            lights: result.lights,
            angle: result.angle,
            angleLabel: result.angleLabel,
            lesson: result.lesson,
            damage: result.damage,
            additive: result.additive,
            reason: result.reason,
          }));
        }
        if (evt.type === "reject" && evt.error && evt.clientActionId === clientActionId) {
          finish(() => reject(new Error(evt.error)));
        }
      });
      const cancelRequest = () => {
        try {
          // The room processes these messages in order. A voice reservation can
          // already exist on the server while its acknowledgement is in flight.
          socket.send(JSON.stringify(voice
            ? { type: "finish_ai", clientActionId, ok: false }
            : { type: "cancel_ai", clientActionId }));
        } catch {
          /* socket already closed */
        }
      };
      const onAbort = () => {
        cancelRequest();
        finish(() => reject(abortError()));
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        socket.send(
          JSON.stringify({
            type: "request_ai",
            payload: withSeatAuthorization({
              mode: body.mode || "chat",
              messages: body.messages,
              context: body.context,
              clientSessionId: body.clientSessionId || getClientSessionId(),
              reservedAp: body.reservedAp ?? 1,
              tutor: Boolean(body.tutor || body.context?.tutorMode),
              clientActionId,
              userLabel: body.userLabel,
              prompt: body.prompt,
              ...(body.aiEngine ? { aiEngine: body.aiEngine } : {}),
            }),
          })
        );
      } catch (e) {
        finish(() => reject(e));
      }
    });
  }

  /**
   * Resolve or refund the voice job reserved by requestAiAsync.
   * No-op when this client never reserved one.
   * @param {boolean} ok
   */
  finishVoiceJob(ok) {
    const id = this._pendingVoiceActionId;
    this._pendingVoiceActionId = null;
    if (!id || !this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(
      JSON.stringify({
        type: "finish_ai",
        clientActionId: id,
        ok: Boolean(ok),
      })
    );
    return true;
  }

  async hostCmd(cmd, payload = {}) {
    // Host for lobby start; rematch may be the ranking winner (not always host)
    const isRematchCmd = cmd === "set_quest" || cmd === "start_quest";
    if (!this.session?.isHost && !this.session?.hostToken && !isRematchCmd) {
      throw new Error("not_host");
    }
    // Prefer WS
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(
        JSON.stringify({
          type: "host",
          cmd,
          hostToken: this.session.hostToken || undefined,
          playerToken: this.session.playerToken,
          payload,
        })
      );
      return { ok: true, via: "ws" };
    }
    const res = await apiFetch(`/api/rooms/${this.session.code}/host`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cmd,
        hostToken: this.session.hostToken,
        playerToken: this.session.playerToken,
        ...payload,
      }),
    });
    return res.json();
  }

  leaveLocal() {
    this.intentionalClose = true;
    clearTimeout(this.reconnectTimer);
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.session = null;
    this.snapshot = null;
    saveRoomSession(null);
  }
}
