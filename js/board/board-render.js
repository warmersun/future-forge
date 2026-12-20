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
 * Pure HTML renderer + live DOM port-to-port SVG Bezier wire measurer
 * for the 4-lane Visual Ontology Board.
 */

import { CHALLENGE_ANGLES, DOMAINS, TECHS } from "../data.js";
import { techLearnCardHtml } from "../learn-stack.js";
import { GENERAL_CAPABILITY_ID, buildModalUseCases } from "../ontology/index.js";
import { buildFamilyCatalog, familyForTechId } from "../ontology/tech-families.js";
import { SUPERHERO_DOMAINS, superpowerForTech, superheroForTech } from "../superpowers.js";
import { RULE_KIND_LABELS } from "../sim/policy-rules.js";
import { WORKBENCH_FLOWS, stepsForWorkbenchFlow } from "./workbench-methods.js";

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const WORLD_META = {
  bits: {
    label: "Bits",
    title: "Bits — digital, software, or information technology",
  },
  atoms: {
    label: "Atoms",
    title: "Atoms — physical matter, energy, or hardware technology",
  },
  split: {
    label: "Bridge",
    title: "Bridge — spans both Bits and Atoms (connects digital and physical worlds)",
  },
  plain: {
    label: "Non-emTech",
    title: "Non-emTech — an ordinary invention that needs no emerging technology (e.g. build more farms); docks with any world",
  },
};

const WORLD_SVG_BITS = `<svg class="ontology-world-svg is-bits" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1.3"/><rect x="6.75" y="6.75" width="2.5" height="2.5" rx="0.4" fill="currentColor" stroke="none"/><path d="M6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14"/></svg>`;

const WORLD_SVG_ATOMS = `<svg class="ontology-world-svg is-atoms" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="8" cy="8" r="1.45" fill="currentColor" stroke="none"/><ellipse cx="8" cy="8" rx="6.2" ry="2.5"/><ellipse cx="8" cy="8" rx="6.2" ry="2.5" transform="rotate(60 8 8)"/><ellipse cx="8" cy="8" rx="6.2" ry="2.5" transform="rotate(120 8 8)"/></svg>`;

const WORLD_SVG_LINK = `<svg class="ontology-world-link-svg" viewBox="0 0 12 10" width="10" height="9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 5h9M3.5 2.8 1.5 5l2 2.2M8.5 2.8 10.5 5l-2 2.2"/></svg>`;

const WORLD_SVG_PLAIN = `<svg class="ontology-world-svg is-plain" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 2.3a3.2 3.2 0 0 0-3.9 4.3L2.6 10.7a1.4 1.4 0 0 0 2 2l4.1-4.1a3.2 3.2 0 0 0 4.3-3.9l-1.9 1.9-1.7-.3-.3-1.7z"/></svg>`;

function normalizeWorld(world) {
  if (world === "atoms" || world === "split" || world === "plain") return world;
  return "bits";
}

function worldIconSvg(world) {
  const key = normalizeWorld(world);
  if (key === "atoms") return WORLD_SVG_ATOMS;
  if (key === "split") {
    return `<span class="ontology-world-bridge-pair" aria-hidden="true">${WORLD_SVG_BITS}${WORLD_SVG_LINK}${WORLD_SVG_ATOMS}</span>`;
  }
  if (key === "plain") return WORLD_SVG_PLAIN;
  return WORLD_SVG_BITS;
}

export function worldBadge(world) {
  const key = normalizeWorld(world);
  const meta = WORLD_META[key];
  return `<span class="ontology-world is-${key}" title="${escapeHtml(meta.title)}">${worldIconSvg(key)}<span class="ontology-world-label">${meta.label}</span></span>`;
}

function lampDot(level, pending = false) {
  if (pending) {
    return `<span class="ontology-lamp is-pending" title="Evaluating…"></span>`;
  }
  if (level === "failed") {
    return `<span class="ontology-lamp is-failed" title="Check failed"></span>`;
  }
  const lamp = level === "green" || level === "yellow" || level === "red" ? level : "red";
  return `<span class="ontology-lamp is-${lamp}" title="${lamp}"></span>`;
}

function timingLampLevel(item) {
  return item?.timingFailed ? "failed" : item?.timingLevel;
}

function signed(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  if (v > 0) return `+${v}`;
  return String(v);
}

function wireEffect(wire) {
  if (wire.error || wire.timingUnavailable) return "";
  if (Number.isFinite(wire.previousDelta)) return `${signed(wire.previousDelta)} → ${signed(wire.delta)}`;
  return signed(wire.delta);
}

function wireReason(wire) {
  const stale = Number.isFinite(wire.staleDelta) ? `Previous effect ${signed(wire.staleDelta)} is out of date. ` : "";
  return stale + (wire.reason || "");
}

function roleLabel(role) {
  if (role === "local") return "Here & now";
  if (role === "global") return "Root cause";
  if (role === "support") return "Public support";
  return "";
}

function challengerMeta(angle) {
  return (
    CHALLENGE_ANGLES.find((a) => a.id === angle) || {
      id: angle || "stakeholder",
      label: String(angle || "Challenger"),
      subtitle: "Hard question",
      visual: "assets/challengers/stakeholder.jpg",
    }
  );
}

/**
 * Compute the exact upstream + downstream causal chain across all 4 lanes for
 * a selected node (`view.trace`: `{ type, id }`).
 * Returns null if `view.trace` is absent or refers to an item no longer on the board.
 *
 * @param {object} view
 */
export function resolveChainHighlight(view) {
  const trace = view?.trace;
  if (!trace || !trace.type || !trace.id) return null;

  const tracks = Array.isArray(view?.tracks) ? view.tracks : [];
  const useCases = Array.isArray(view?.useCases) ? view.useCases : [];
  const pathways = Array.isArray(view?.pathways) ? view.pathways : [];
  const crises = Array.isArray(view?.crises) ? view.crises : [];
  const wires = Array.isArray(view?.wires) ? view.wires : [];

  const trackById = new Map(tracks.map((t) => [t.techId, t]));
  const ucById = new Map(useCases.map((u) => [u.id, u]));
  const pwById = new Map(pathways.map((p) => [p.id, p]));
  const crisisById = new Map(crises.map((c) => [c.id, c]));
  const wireById = new Map(wires.map((w) => [w.id, w]));

  const msToTrack = new Map();
  const msById = new Map();
  for (const t of tracks) {
    for (const m of t.milestones || []) {
      msToTrack.set(m.id, t.techId);
      msById.set(m.id, m);
    }
  }

  const pwUseCaseIds = (pw) => {
    const out = [];
    for (const ing of pw?.ingredients || []) {
      for (const uid of ing.useCaseIds || []) {
        if (uid) out.push(uid);
      }
    }
    return out;
  };

  const techIds = new Set();
  const milestoneIds = new Set();
  const useCaseIds = new Set();
  const pathwayIds = new Set();
  const wireIds = new Set();
  const crisisIds = new Set();
  const tier1Edges = new Set();
  const tier2Edges = new Set();
  const wbIdeas = Array.isArray(view?.workbench?.ideas) ? view.workbench.ideas : [];
  const wbUcIds = new Set();
  const wbCoveredTechIds = new Set();
  for (const idea of wbIdeas) {
    for (const uid of idea?.useCaseIds || []) {
      const uc = ucById.get(uid);
      if (uc) {
        wbUcIds.add(uid);
        if (uc.techId) wbCoveredTechIds.add(uc.techId);
      }
    }
  }
  const wbDirectTechIds = new Set();
  for (const idea of wbIdeas) {
    const tid = idea?.techId || idea?.proposedTechId;
    if (tid && !wbCoveredTechIds.has(tid)) wbDirectTechIds.add(tid);
  }
  const linkedWbIdeaIds = new Set();

  const addUpstreamFromUseCase = (uc) => {
    if (!uc) return;
    useCaseIds.add(uc.id);
    if (uc.techId) techIds.add(uc.techId);
    if (uc.milestoneId) {
      milestoneIds.add(uc.milestoneId);
      tier1Edges.add(`${uc.milestoneId}->${uc.id}`);
      const tId = msToTrack.get(uc.milestoneId);
      if (tId) techIds.add(tId);
    } else if (uc.techId) {
      tier1Edges.add(`tech:${uc.techId}->${uc.id}`);
    }
  };

  const pwDirectTechIds = (pw) => {
    const coveredByUc = new Set();
    for (const ing of pw?.ingredients || []) {
      for (const uid of ing.useCaseIds || []) {
        const uc = ucById.get(uid);
        if (uc?.techId) coveredByUc.add(uc.techId);
      }
    }
    const direct = [];
    const seen = new Set();
    for (const ing of pw?.ingredients || []) {
      const tid = ing.techId || ing.proposedTechId;
      if (tid && !coveredByUc.has(tid) && !seen.has(tid)) {
        seen.add(tid);
        direct.push(tid);
      }
    }
    return direct;
  };

  const addUpstreamFromPathway = (pw) => {
    if (!pw) return;
    pathwayIds.add(pw.id);
    for (const ing of pw.ingredients || []) {
      if (ing.techId) techIds.add(ing.techId);
      if (ing.proposedTechId) techIds.add(ing.proposedTechId);
      for (const uid of ing.useCaseIds || []) {
        const uc = ucById.get(uid);
        if (uc) {
          tier2Edges.add(`${uc.id}->${pw.id}`);
          addUpstreamFromUseCase(uc);
        }
      }
    }
    for (const tid of pwDirectTechIds(pw)) {
      techIds.add(tid);
      tier2Edges.add(`tech:${tid}->${pw.id}`);
    }
  };

  const addDownstreamFromPathway = (pwId) => {
    pathwayIds.add(pwId);
    for (const w of wires) {
      if (w.pathwayId === pwId) {
        wireIds.add(w.id);
        if (w.crisisId) crisisIds.add(w.crisisId);
      }
    }
  };

  const addDownstreamFromUseCase = (ucId) => {
    useCaseIds.add(ucId);
    for (const pw of pathways) {
      if (pwUseCaseIds(pw).includes(ucId)) {
        tier2Edges.add(`${ucId}->${pw.id}`);
        addDownstreamFromPathway(pw.id);
      }
    }
    if (wbUcIds.has(ucId)) {
      tier2Edges.add(`${ucId}->workbench`);
      for (const idea of wbIdeas) {
        if ((idea?.useCaseIds || []).includes(ucId)) linkedWbIdeaIds.add(idea.id);
      }
    }
  };

  let label = "";

  if (trace.type === "tech") {
    const track = trackById.get(trace.id);
    if (!track) return null;
    label = track.name || track.techId;
    techIds.add(track.techId);
    for (const m of track.milestones || []) {
      if (m.dealt) milestoneIds.add(m.id);
    }
    for (const uc of useCases) {
      if (uc.techId === track.techId || msToTrack.get(uc.milestoneId) === track.techId) {
        addUpstreamFromUseCase(uc);
        addDownstreamFromUseCase(uc.id);
      }
    }
    for (const pw of pathways) {
      if ((pw.ingredients || []).some((ing) => (ing.techId || ing.proposedTechId) === track.techId)) {
        if (pwDirectTechIds(pw).includes(track.techId)) {
          tier2Edges.add(`tech:${track.techId}->${pw.id}`);
        }
        addDownstreamFromPathway(pw.id);
      }
    }
    for (const idea of wbIdeas) {
      if ((idea?.techId || idea?.proposedTechId) === track.techId) {
        linkedWbIdeaIds.add(idea.id);
        if (wbDirectTechIds.has(track.techId)) {
          tier2Edges.add(`tech:${track.techId}->workbench`);
        }
      }
    }
  } else if (trace.type === "milestone") {
    const ms = msById.get(trace.id);
    if (!ms) return null;
    const tId = msToTrack.get(ms.id);
    label = `${ms.year ? `${ms.year} · ` : ""}${ms.label || ms.id}`;
    milestoneIds.add(ms.id);
    if (tId) techIds.add(tId);
    for (const uc of useCases) {
      if (uc.milestoneId === ms.id) {
        tier1Edges.add(`${ms.id}->${uc.id}`);
        addDownstreamFromUseCase(uc.id);
      }
    }
  } else if (trace.type === "usecase") {
    const uc = ucById.get(trace.id);
    if (!uc) return null;
    label = uc.title || uc.id;
    addUpstreamFromUseCase(uc);
    addDownstreamFromUseCase(uc.id);
  } else if (trace.type === "pathway") {
    const pw = pwById.get(trace.id);
    if (!pw) return null;
    label = pw.title || pw.id;
    addUpstreamFromPathway(pw);
    addDownstreamFromPathway(pw.id);
  } else if (trace.type === "crisis") {
    const cr = crisisById.get(trace.id);
    if (!cr) return null;
    label = cr.name || cr.role || cr.id;
    crisisIds.add(cr.id);
    for (const w of wires) {
      if (w.crisisId === cr.id) {
        wireIds.add(w.id);
        const pw = pwById.get(w.pathwayId);
        if (pw) addUpstreamFromPathway(pw);
      }
    }
  } else if (trace.type === "wire") {
    const w = wireById.get(trace.id);
    if (!w) return null;
    const pw = pwById.get(w.pathwayId);
    const cr = crisisById.get(w.crisisId);
    label = `${pw?.title || w.pathwayTitle || "Pathway"} → ${cr?.name || cr?.role || "Crisis"}`;
    wireIds.add(w.id);
    if (w.crisisId) crisisIds.add(w.crisisId);
    if (pw) addUpstreamFromPathway(pw);
  } else {
    return null;
  }

  return {
    type: trace.type,
    id: trace.id,
    label,
    techIds,
    milestoneIds,
    useCaseIds,
    pathwayIds,
    wireIds,
    crisisIds,
    tier1Edges,
    tier2Edges,
    workbenchLinked: linkedWbIdeaIds.size > 0,
    workbenchIdeaCount: linkedWbIdeaIds.size,
  };
}

function chainCardClass(highlight, type, id, idSet) {
  if (!highlight) return "";
  if (highlight.type === type && highlight.id === id) return " is-chain-selected";
  if (idSet?.has(id)) return " is-chain-linked";
  return " is-chain-dim";
}

/** Shipped predictions bank — treated as built-in, so its capabilities carry no attribution tag. */
const DEFAULT_PREDICTIONS_BANK_ID = "future-forge-default";

const PLURAL_TECH_IDS = new Set(["robots", "networks", "self-driving", "drones", "alt-proteins"]);

function clipPhrase(raw, maxLen = 64) {
  const clean = String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;,:]+$/, "");
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const space = cut.lastIndexOf(" ");
  return `${(space > 14 ? cut.slice(0, space) : cut).replace(/[,;:\-–—]+$/, "")}…`;
}

function joinList(items, limit = 2) {
  const list = items.filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  if (list.length <= limit + 1) {
    return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
  }
  const rest = list.length - limit;
  return `${list.slice(0, limit).join(", ")}, and ${rest} more`;
}

/**
 * Turn the highlighted 4-lane causal chain into a plain-English narrative sentence:
 *   "<Tech> reached <milestone>, enabling <use cases>. We build <pathway> to address <crises>."
 * Falls back gracefully for partial chains (unplugged pathways, undealt techs, empty crises, human steps).
 *
 * @param {object|null} highlight
 * @param {object} view
 * @returns {{ html: string, text: string } | null}
 */
export function formatChainSentence(highlight, view) {
  if (!highlight) return null;
  const year = Number(view?.year) || 2026;
  const tracks = Array.isArray(view?.tracks) ? view.tracks : [];
  const useCases = Array.isArray(view?.useCases) ? view.useCases : [];
  const pathways = Array.isArray(view?.pathways) ? view.pathways : [];
  const crises = Array.isArray(view?.crises) ? view.crises : [];

  const chainTechs = tracks.filter((t) => highlight.techIds.has(t.techId));
  const chainMs = [];
  for (const t of tracks) {
    for (const m of t.milestones || []) {
      if (highlight.milestoneIds.has(m.id)) chainMs.push(m);
    }
  }
  const chainUcs = useCases.filter((u) => highlight.useCaseIds.has(u.id));
  const chainPws = pathways.filter((p) => highlight.pathwayIds.has(p.id));
  const chainCrises = crises.filter((c) => highlight.crisisIds.has(c.id));

  const isPluralTech =
    chainTechs.length > 1 ||
    (chainTechs.length === 1 && PLURAL_TECH_IDS.has(chainTechs[0].techId));

  const techHtmlParts = chainTechs.map(
    (t) => `<strong class="trace-tech">${escapeHtml(t.name || t.techId)}</strong>`
  );
  const techTextParts = chainTechs.map((t) => t.name || t.techId);

  const msMax = chainMs.length > 1 ? 38 : 66;
  const msHtmlParts = chainMs.map((m) => {
    const isForecast = m.status !== "reached";
    const early = Number(m.year) > year;
    const clipped = clipPhrase(m.label || m.id, msMax);
    const yrTag =
      m.year && !clipped.includes(String(m.year))
        ? ` (${isForecast ? "~" : ""}${m.year})`
        : "";
    return `<span class="trace-ms${early ? " is-early" : ""}">${escapeHtml(clipped + yrTag)}</span>`;
  });
  const msTextParts = chainMs.map((m) => {
    const isForecast = m.status !== "reached";
    const clipped = clipPhrase(m.label || m.id, msMax);
    const yrTag =
      m.year && !clipped.includes(String(m.year))
        ? ` (${isForecast ? "~" : ""}${m.year})`
        : "";
    return clipped + yrTag;
  });

  const ucMax = chainUcs.length > 1 ? 44 : 84;
  const ucHtmlParts = chainUcs.map(
    (u) => `<span class="trace-uc">${escapeHtml(clipPhrase(u.title || u.id, ucMax))}</span>`
  );
  const ucTextParts = chainUcs.map((u) => clipPhrase(u.title || u.id, ucMax));

  const pwMax = chainPws.length > 1 ? 42 : 72;
  const pwHtmlParts = chainPws.map(
    (p) => `<strong class="trace-pw">${escapeHtml(clipPhrase(p.title || p.id, pwMax))}</strong>`
  );
  const pwTextParts = chainPws.map((p) => clipPhrase(p.title || p.id, pwMax));

  const crHtmlParts = chainCrises.map(
    (c) => `<strong class="trace-crisis">${escapeHtml(c.name || c.role || c.id)}</strong>`
  );
  const crTextParts = chainCrises.map((c) => c.name || c.role || c.id);

  const isProblemFirst = view?.boardFlow === "problem-first";
  if (isProblemFirst) {
    const revHtml = [];
    const revText = [];
    if (chainCrises.length && chainPws.length) {
      revHtml.push(`To address ${joinList(crHtmlParts, 3)}, we build ${joinList(pwHtmlParts, 2)}`);
      revText.push(`To address ${joinList(crTextParts, 3)}, we build ${joinList(pwTextParts, 2)}`);
    } else if (chainPws.length) {
      revHtml.push(`We build ${joinList(pwHtmlParts, 2)}`);
      revText.push(`We build ${joinList(pwTextParts, 2)}`);
    } else if (chainCrises.length) {
      revHtml.push(
        `${joinList(crHtmlParts, 3)} <span class="trace-hint">— frame &amp; ideate a pathway in the Workbench.</span>`
      );
      revText.push(`${joinList(crTextParts, 3)} — frame & ideate a pathway in the Workbench.`);
    }

    if (chainUcs.length) {
      const lead = revHtml.length ? ", requiring " : "Requires ";
      revHtml.push(`${lead}${joinList(ucHtmlParts, 2)}`);
      revText.push(`${lead}${joinList(ucTextParts, 2)}`);
    }

    if (chainTechs.length || chainMs.length) {
      const subjHtml = techHtmlParts.length ? joinList(techHtmlParts, 2) : `<strong class="trace-tech">this capability</strong>`;
      const subjText = techTextParts.length ? joinList(techTextParts, 2) : "this capability";
      if (chainMs.length) {
        const allAhead = chainMs.every((m) => m.status !== "reached" && Number(m.year) > year);
        const verb = allAhead ? "forecast to reach" : "reaching";
        const joiner = revHtml.length ? " — unlocked by " : "Unlocked by ";
        revHtml.push(`${joiner}${subjHtml} ${verb} ${joinList(msHtmlParts, 2)}`);
        revText.push(`${joiner}${subjText} ${verb} ${joinList(msTextParts, 2)}`);
      } else {
        const joiner = revHtml.length ? " — backed by " : "Backed by ";
        revHtml.push(`${joiner}${subjHtml}`);
        revText.push(`${joiner}${subjText}`);
      }
    }

    if (revHtml.length) {
      const joinedHtml = revHtml.join("");
      const joinedText = revText.join("");
      const needsDot = !/[.!?]$/.test(joinedText);
      return {
        html: needsDot && !joinedHtml.includes("trace-hint") ? `${joinedHtml}.` : joinedHtml,
        text: needsDot && !joinedHtml.includes("trace-hint") ? `${joinedText}.` : joinedText,
      };
    }
  }

  const htmlSentences = [];
  const textSentences = [];
  let techUsedInLead = false;

  // Sentence 1: <emTech> reached <milestone>, enabling <use cases>.
  // When no milestone is in the chain, skip repeating raw capability text:
  //   - with use cases: "<emTech> enable(s) <use cases>."
  //   - tech + pathway only: fold into Sentence 2 ("Using <emTech>, we build <pathway>...")
  //   - tech alone: "<emTech> — tap a milestone (or + Custom) to add use cases."
  if (chainMs.length || chainUcs.length) {
    const subjHtml = techHtmlParts.length
      ? joinList(techHtmlParts, 2)
      : `<strong class="trace-tech">This capability</strong>`;
    const subjText = techTextParts.length ? joinList(techTextParts, 2) : "This capability";
    techUsedInLead = true;

    let s1Html = "";
    let s1Text = "";

    if (chainMs.length) {
      const allAheadForecast = chainMs.every(
        (m) => m.status !== "reached" && Number(m.year) > year
      );
      const verb = allAheadForecast
        ? isPluralTech
          ? "are forecast to reach"
          : "is forecast to reach"
        : "reached";
      s1Html = `${subjHtml} ${verb} ${joinList(msHtmlParts, 2)}`;
      s1Text = `${subjText} ${verb} ${joinList(msTextParts, 2)}`;
      if (chainUcs.length) {
        s1Html += `, enabling ${joinList(ucHtmlParts, 2)}`;
        s1Text += `, enabling ${joinList(ucTextParts, 2)}`;
      }
    } else {
      const verb = isPluralTech ? "enable" : "enables";
      s1Html = `${subjHtml} ${verb} ${joinList(ucHtmlParts, 2)}`;
      s1Text = `${subjText} ${verb} ${joinList(ucTextParts, 2)}`;
    }

    if (!chainPws.length) {
      if (highlight.workbenchLinked) {
        const n = highlight.workbenchIdeaCount || 1;
        s1Html += ` <span class="trace-hint">— feeds ${n} unassigned ${n === 1 ? "idea" : "ideas"} in the Ideation Workbench.</span>`;
        s1Text += ` — feeds ${n} unassigned ${n === 1 ? "idea" : "ideas"} in the Ideation Workbench.`;
      } else if (chainUcs.length) {
        s1Html += ` <span class="trace-hint">— ready to build a pathway in Lane 3.</span>`;
        s1Text += " — ready to build a pathway in Lane 3.";
      } else {
        s1Html += ` <span class="trace-hint">— tap a milestone to deal use cases.</span>`;
        s1Text += " — tap a milestone to deal use cases.";
      }
    } else {
      s1Html += ".";
      s1Text += ".";
    }

    htmlSentences.push(s1Html);
    textSentences.push(s1Text);
  } else if (chainTechs.length && !chainPws.length) {
    if (highlight.workbenchLinked) {
      const n = highlight.workbenchIdeaCount || 1;
      htmlSentences.push(
        `${joinList(techHtmlParts, 2)} <span class="trace-hint">feeds ${n} unassigned ${n === 1 ? "idea" : "ideas"} in the Ideation Workbench — open Workbench to assemble a Pathway.</span>`
      );
      textSentences.push(
        `${joinList(techTextParts, 2)} feeds ${n} unassigned ${n === 1 ? "idea" : "ideas"} in the Ideation Workbench — open Workbench to assemble a Pathway.`
      );
    } else {
      htmlSentences.push(
        `${joinList(techHtmlParts, 2)} <span class="trace-hint">— tap a milestone (or + Custom) to add use cases.</span>`
      );
      textSentences.push(
        `${joinList(techTextParts, 2)} — tap a milestone (or + Custom) to add use cases.`
      );
    }
    techUsedInLead = true;
  }

  // Sentence 2: We build <pathway> to address <crises>.
  if (chainPws.length) {
    const isHumanOnly = !chainTechs.length && !chainUcs.length;
    const humanTagHtml = isHumanOnly ? ` <span class="trace-hint">(non-emTech step)</span>` : "";
    const humanTagText = isHumanOnly ? " (non-emTech step)" : "";
    const leadHtml =
      !techUsedInLead && techHtmlParts.length
        ? `Using ${joinList(techHtmlParts, 2)}, we build`
        : "We build";
    const leadText =
      !techUsedInLead && techTextParts.length
        ? `Using ${joinList(techTextParts, 2)}, we build`
        : "We build";
    if (chainCrises.length) {
      htmlSentences.push(
        `${leadHtml} ${joinList(pwHtmlParts, 2)}${humanTagHtml} to address ${joinList(crHtmlParts, 3)}.`
      );
      textSentences.push(
        `${leadText} ${joinList(pwTextParts, 2)}${humanTagText} to address ${joinList(crTextParts, 3)}.`
      );
    } else {
      htmlSentences.push(
        `${leadHtml} ${joinList(pwHtmlParts, 2)}${humanTagHtml} <span class="trace-hint">— plug into a crisis in Lane 4 to address it.</span>`
      );
      textSentences.push(
        `${leadText} ${joinList(pwTextParts, 2)}${humanTagText} — plug into a crisis in Lane 4 to address it.`
      );
    }
  } else if (chainCrises.length) {
    const pluralCr = chainCrises.length > 1;
    htmlSentences.push(
      `${joinList(crHtmlParts, 3)} ${pluralCr ? "have" : "has"} no pathways plugged in yet <span class="trace-hint">— plug a pathway from Lane 3 to address ${pluralCr ? "them" : "it"}.</span>`
    );
    textSentences.push(
      `${joinList(crTextParts, 3)} ${pluralCr ? "have" : "has"} no pathways plugged in yet — plug a pathway from Lane 3 to address ${pluralCr ? "them" : "it"}.`
    );
  }

  if (!htmlSentences.length) {
    return {
      html: `<strong class="trace-pw">${escapeHtml(highlight.label)}</strong>`,
      text: highlight.label,
    };
  }

  return {
    html: htmlSentences.join(" "),
    text: textSentences.join(" "),
  };
}

function renderTraceBar(highlight, view) {
  if (!highlight) return "";
  const sentence = formatChainSentence(highlight, view);
  return `<div class="ontology-trace-bar" role="status" aria-live="polite">
    <span class="ontology-trace-dot" aria-hidden="true"></span>
    <span class="ontology-trace-copy">${sentence.html}</span>
    <button type="button" class="ontology-trace-clear" data-action="clear-trace" title="Show all connections (Esc)">Show all ×</button>
  </div>`;
}

/**
 * Render the complete 4-lane board HTML. Safe in Node (no DOM required).
 * @param {object} view
 */
export function renderOntologyBoard(view) {
  const isProblemFirst = view?.boardFlow === "problem-first";
  const showTechHints = Boolean(view?.showTechHints);
  const year = Number(view?.year) || 2026;
  const tracks = Array.isArray(view?.tracks) ? view.tracks : [];
  const useCases = Array.isArray(view?.useCases) ? view.useCases : [];
  const pathways = Array.isArray(view?.pathways) ? view.pathways : [];
  const crises = Array.isArray(view?.crises) ? view.crises : [];
  const wires = Array.isArray(view?.wires) ? view.wires : [];
  const rules = Array.isArray(view?.rules) ? view.rules : [];
  const sparks = Array.isArray(view?.sparks) ? view.sparks : [];
  const catalog = Array.isArray(view?.catalog) ? view.catalog : [];
  const selected = new Set(view?.selectedUseCaseIds || []);
  const collapsedSet = new Set(view?.collapsedCards || []);
  const focusedTechId = view?.focusedTechId || tracks[0]?.techId || "";
  const focusedTechName =
    tracks.find((t) => t.techId === focusedTechId)?.name ||
    catalog.find((t) => t.id === focusedTechId)?.name ||
    "";
  const highlight = resolveChainHighlight(view);
  const wb = view?.workbench || { open: false, draftCount: 0 };
  const wbOpen = Boolean(wb.open);

  const ucById = new Map(useCases.map((u) => [u.id, u]));
  const wbIdeas = Array.isArray(wb?.ideas) ? wb.ideas : [];
  const wbLiveUcIds = [
    ...new Set(
      wbIdeas
        .flatMap((idea) => idea?.useCaseIds || [])
        .filter((uid) => Boolean(uid) && ucById.has(uid))
    ),
  ];
  const wbCoveredTechIds = new Set(
    wbLiveUcIds.map((uid) => ucById.get(uid)?.techId).filter(Boolean)
  );
  const wbDirectTechIds = [
    ...new Set(
      wbIdeas
        .map((idea) => idea?.techId || idea?.proposedTechId)
        .filter((tid) => Boolean(tid) && !wbCoveredTechIds.has(tid))
    ),
  ];
  const wiredUcIds = new Set(wbLiveUcIds);
  for (const pw of pathways) {
    for (const ing of pw.ingredients || []) {
      for (const uid of ing.useCaseIds || []) {
        if (uid) wiredUcIds.add(uid);
      }
    }
  }
  const directTechUseCases = new Set(
    useCases.filter((uc) => !uc.milestoneId && uc.techId).map((uc) => uc.techId)
  );
  const directTechPathways = new Set(wbDirectTechIds);
  for (const pw of pathways) {
    const coveredByUc = new Set();
    for (const ing of pw.ingredients || []) {
      for (const uid of ing.useCaseIds || []) {
        const uc = ucById.get(uid);
        if (uc?.techId) coveredByUc.add(uc.techId);
      }
    }
    for (const ing of pw.ingredients || []) {
      const tid = ing.techId || ing.proposedTechId;
      if (tid && !coveredByUc.has(tid)) {
        directTechPathways.add(tid);
      }
    }
  }

  const showSuperpowers = Boolean(view?.showSuperpowers);
  const techLane = tracks.length
    ? tracks
        .map((track) =>
          renderTrack(
            track,
            year,
            focusedTechId,
            highlight,
            directTechUseCases.has(track.techId) || directTechPathways.has(track.techId),
            showSuperpowers
          )
        )
        .join("")
    : isProblemFirst
      ? `<div class="ontology-empty-card">
          <p class="ontology-empty-title">Needed emTech &amp; milestones</p>
          <p class="ontology-empty">Creating a Pathway links its required emTech here — or add any tech to browse capabilities &amp; curves.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-add-tech-empty" data-action="toggle-picker">+ Add tech</button>
        </div>`
      : `<div class="ontology-empty-card">
          <p class="ontology-empty-title">Start at the left of the chain</p>
          <p class="ontology-empty">Pick an emerging tech to explore its capabilities and milestones.</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-tech-empty" data-action="toggle-picker">+ Add tech</button>
        </div>`;

  const activeUseCases =
    pathways.length > 0
      ? useCases.filter(
          (uc) => wiredUcIds.has(uc.id) || selected.has(uc.id) || uc.origin === "custom"
        )
      : useCases;
  const tuckedUseCases =
    pathways.length > 0
      ? useCases.filter(
          (uc) => !wiredUcIds.has(uc.id) && !selected.has(uc.id) && uc.origin !== "custom"
        )
      : [];

  const activeUseHtml = activeUseCases
    .map((uc) => renderUseCase(uc, year, selected.has(uc.id), highlight, wiredUcIds.has(uc.id)))
    .join("");
  const tuckedUseHtml = tuckedUseCases.length
    ? `<details class="ontology-uc-more">
        <summary>+${tuckedUseCases.length} more unlocked use case${tuckedUseCases.length === 1 ? "" : "s"}</summary>
        <div class="ontology-uc-more-list">${tuckedUseCases
          .map((uc) => renderUseCase(uc, year, selected.has(uc.id), highlight, wiredUcIds.has(uc.id)))
          .join("")}</div>
      </details>`
    : "";

  const useLane = useCases.length
    ? `${activeUseHtml}${tuckedUseHtml}`
    : isProblemFirst
      ? `<div class="ontology-empty-card">
          <p class="ontology-empty-title">Required use cases</p>
          <p class="ontology-empty">Assessing a Pathway populates the functional use cases it relies on here — or define your own below.</p>
        </div>`
      : `<div class="ontology-empty-card">
          <p class="ontology-empty-title">Unlock building blocks <span class="ontology-optional-pill">Optional</span></p>
          <p class="ontology-empty">Pick a milestone in Lane 1 to deal use cases here, define your own — or invent straight from an emTech in Lane 1.</p>
        </div>`;

  const customTechField =
    tracks.length > 1
      ? `<label class="ontology-custom-tech">
          <span>From tech:</span>
          <select name="techId" class="ontology-trend-select">
            ${tracks
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.techId)}"${t.techId === focusedTechId ? " selected" : ""}>${escapeHtml(t.icon ? `${t.icon} ` : "")}${escapeHtml(t.name)}</option>`
              )
              .join("")}
          </select>
        </label>`
      : focusedTechName
        ? `<div class="ontology-custom-tech"><span>From tech:</span> <strong>${escapeHtml(focusedTechName)}</strong></div>`
        : "";

  const customUseCard = view?.customUseOpen
    ? `<form class="ontology-custom-form ontology-custom-card-open" data-action="custom-use">
        <div class="ontology-custom-card-head">
          <strong>✍️ Define your own use case</strong>
          <button type="button" class="ontology-icon-btn is-remove" data-action="toggle-custom-use" aria-label="Close custom use case form">×</button>
        </div>
        ${customTechField}
        <input name="title" class="ontology-input" maxlength="80" placeholder="e.g. Offline syllabus quiz on locked tablets" autocomplete="off" />
        <div class="ontology-inline-actions">
          <button type="submit" class="btn btn-primary btn-sm">Add use case</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-custom-use">Cancel</button>
        </div>
      </form>`
    : `<button type="button" class="ontology-dashed-cta is-custom-use" data-action="toggle-custom-use">
        <span class="ontology-dashed-cta-title">✍️ Define your own use case</span>
        <span class="ontology-dashed-cta-sub">Write a local use case not in the deck</span>
      </button>`;

  const renderPathwayCardForLane = (pw) =>
    renderPathwayCard(pw, crises, wires, {
      enforceWorlds: view?.enforceWorlds !== false,
      focused: view?.focusedPathwayId === pw.id,
      highlight,
      ucById,
    });

  const pathCardsHtml = [...pathways].reverse().map(renderPathwayCardForLane).join("");

  const wbIdeaCount = Number(wb?.ideaCount ?? wb?.draftCount ?? 0) || 0;
  const wbBreakdown = Array.isArray(wb?.ideaBreakdown) ? wb.ideaBreakdown : [];
  const wbIdeasWaiting = wbIdeaCount > 0 && pathways.length === 0;
  const wbSummaryPills = [
    ...wbBreakdown.map(
      (item) =>
        `<span class="ontology-wb-pill${item.kind === "plain" ? " is-plain" : item.kind === "unbound" ? " is-unbound" : ""}">${item.icon ? `<span aria-hidden="true">${escapeHtml(item.icon)}</span> ` : ""}${escapeHtml(item.name)} <strong>${item.count}</strong></span>`
    ),
    ...(selected.size > 0
      ? [
          `<span class="ontology-wb-pill is-uc">🎯 ${selected.size} Use Case${selected.size === 1 ? "" : "s"} selected</span>`,
        ]
      : []),
  ].join("");
  const wbBadgeText =
    wbIdeaCount > 0
      ? `${wbIdeaCount} unassigned ${wbIdeaCount === 1 ? "idea" : "ideas"} →`
      : "Open →";
  const inventCtaSub = wbIdeasWaiting
    ? `${wbIdeaCount} ${wbIdeaCount === 1 ? "idea" : "ideas"} saved — open Workbench to start or assemble a Pathway`
    : wbIdeaCount > 0
      ? "Reopen your saved ideas to refine or add to a Pathway"
      : selected.size > 0
        ? "Develop ideas from your selected Use Cases, combine into a Pathway, and score"
        : isProblemFirst
          ? "Frame tensions, develop ideas, and assemble a Pathway"
          : "Develop ideas for your emTechs, assemble Pathways, and score";
  const wbHasInLinks = wbLiveUcIds.length > 0 || wbDirectTechIds.length > 0;
  const wbInPortLit = Boolean(
    highlight && [...highlight.tier2Edges].some((e) => e.endsWith("->workbench"))
  );
  const wbInPortHtml = wbHasInLinks
    ? `<span class="ontology-port is-in is-wb-port is-lit${wbInPortLit ? " is-chain-lit" : ""}" data-port-wb-in="workbench" data-from-ucs="${escapeHtml(wbLiveUcIds.join(","))}" data-from-techs="${escapeHtml(wbDirectTechIds.join(","))}" aria-hidden="true"></span>`
    : "";
  const inventCtaCard = `<button type="button" class="ontology-dashed-cta is-invent-pathway${selected.size > 0 ? " has-selection" : ""}${wbIdeaCount > 0 ? " has-ideas" : ""}${wbIdeasWaiting ? " has-ideas-waiting" : ""}${highlight?.workbenchLinked ? " is-chain-linked" : ""}" id="btn-open-workbench" data-action="open-workbench-smart">
      ${wbInPortHtml}
      <span class="ontology-wb-cta-top">
        <span class="ontology-dashed-cta-title">💡 Ideation Workbench</span>
        <span class="ontology-wb-cta-badge${wbIdeasWaiting ? " is-waiting" : ""}">${escapeHtml(wbBadgeText)}</span>
      </span>
      ${wbSummaryPills ? `<span class="ontology-wb-pills">${wbSummaryPills}</span>` : ""}
      <span class="ontology-dashed-cta-sub">${escapeHtml(inventCtaSub)}</span>
    </button>`;

  const emptyPathHint =
    !pathways.length
      ? `<p class="ontology-empty ontology-lane-hint">${
          wbIdeaCount > 0
            ? `No Pathways assembled yet — open the Ideation Workbench above to turn 1 or more of your ${wbIdeaCount} saved ${wbIdeaCount === 1 ? "idea" : "ideas"} into a Pathway, then wire it to a Crisis.`
            : isProblemFirst
              ? "Unpack the problem or jump straight to ideas — then wire your Pathway to a Crisis."
              : "Build a Pathway from your ideas in the Ideation Workbench, then wire it to a Crisis."
        }</p>`
      : "";
  const pathLane = `${inventCtaCard}${pathCardsHtml}${emptyPathHint}`;

  const canManageRules = view?.budgetWillEnabled !== false;
  const activeRuleCount = rules.filter((r) => r && r.status !== "suspended").length;
  const ruleCountText = rules.length
    ? activeRuleCount === rules.length
      ? `${rules.length} active`
      : `${activeRuleCount}/${rules.length} active`
    : "Policy & norms";
  const ruleChips = rules.length
    ? rules
        .map((rule) => {
          const ruleId = String(rule.id || "");
          const kindLabel = RULE_KIND_LABELS[rule.kind] || "Policy";
          const kindLower = kindLabel.toLowerCase();
          const label = rule.label || ruleId || "Rule";
          const bodyPreview = String(rule.body || "").trim();
          const readTitle = bodyPreview
            ? `Read full ${kindLower}: ${label} — ${bodyPreview}`
            : `Read full ${kindLower}: ${label}`;
          const sus = rule.status === "suspended";
          const removeBtn =
            canManageRules && ruleId
              ? `<button type="button" class="ontology-rule-remove" data-action="remove-rule" data-rule-id="${escapeHtml(ruleId)}" title="Remove this ${escapeHtml(kindLower)} · Uses 1 Move · 1 Goodwill" aria-label="Remove ${escapeHtml(kindLabel)} ${escapeHtml(label)}">×</button>`
              : "";
          return `<span class="ontology-rule-item${sus ? " is-suspended" : ""}"><button type="button" class="ontology-rule" data-action="read-rule" data-rule-id="${escapeHtml(ruleId)}" title="${escapeHtml(readTitle)}" aria-label="Read ${escapeHtml(kindLabel)} ${escapeHtml(label)}"><span class="ontology-rule-kind">${escapeHtml(kindLabel)}</span> <span class="ontology-rule-label">${escapeHtml(label)}</span></button>${removeBtn}</span>`;
        })
        .join("")
    : `<span class="ontology-rule is-empty">No town rules passed yet</span>`;

  const problemLane =
    `<div class="ontology-rules-card" aria-label="Town rules">
      <div class="ontology-rules-head">
        <span class="ontology-rules-kicker">🏛️ Town Rules</span>
        <span class="ontology-rules-count">${escapeHtml(ruleCountText)}</span>
      </div>
      <div class="ontology-rules-chips">${ruleChips}</div>
      <button type="button" class="ontology-dashed-cta is-town-rule" data-action="tool-lobby" title="Pass or lobby a local regulation, law, policy, or ban — uses 1 Move and 1 Goodwill">
        <span class="ontology-dashed-cta-title">🏛️ Pass / Lobby a Town Rule</span>
        <span class="ontology-dashed-cta-sub">Shape local rules · Uses 1 Move · 1 Goodwill</span>
      </button>
    </div>` +
    (crises
      .map((c) => renderCrisisCard(c, wires, highlight, isProblemFirst))
      .join("") ||
      `<p class="ontology-empty">Crises land here after the briefing.</p>`);

  const techModalHtml = view?.techModal?.open
    ? renderTechModal(view.techModal, catalog, year, {
        isProblemFirst,
        showTechHints,
        showSuperpowers,
      })
    : view?.pickerOpen
      ? renderTechModal(
          { open: true, view: "catalog", familyId: null, techId: null, tab: "capabilities", track: null },
          catalog,
          year,
          { isProblemFirst, showTechHints, showSuperpowers }
        )
      : "";

  const workbenchModalHtml = wbOpen
    ? renderWorkbenchModal(view, wb, tracks, useCases, pathways, crises, wires, selected, collapsedSet)
    : "";

  const roadblockModal = view?.openChallenger
    ? renderRoadblockModal(view.openChallenger, Boolean(view?.isTutorial))
    : "";

  const argumentModal = view?.argumentModalOpen
    ? renderArgumentModal(view, pathways, wb)
    : "";

  const wireRoadblockTokens = renderWireRoadblockTokens(wires, highlight);

  const summonBanner = view?.summoning
    ? (() => {
        const meta = challengerMeta(view.summoning.angle);
        return `<div class="ontology-summon-banner" role="status" aria-live="polite">
          <img class="ontology-summon-avatar" src="${escapeHtml(meta.visual)}" alt="" />
          <span class="ontology-spinner" aria-hidden="true"></span>
          <div class="ontology-summon-copy">
            <strong>${escapeHtml(meta.label)}</strong> is crafting a hard question for your pathway…
          </div>
        </div>`;
      })()
    : "";

  const futuristBanner =
    view?.futurist?.visible && view?.futurist?.busy && !view?.decisionsApiOnly
      ? `<div class="ontology-summon-banner is-futurist" data-futurist-board-banner role="status" aria-live="polite">
          <span class="ontology-spinner" aria-hidden="true"></span>
          <div class="ontology-summon-copy">
            <strong>✦ The Futurist</strong> is scanning the horizon…
          </div>
        </div>`
      : "";

  const nums = isProblemFirst
    ? { problem: 1, pathway: 2, use: 3, tech: 4 }
    : { tech: 1, use: 2, pathway: 3, problem: 4 };

  const techSection = `<section id="ontology-lane-tech" class="ontology-lane" data-lane="tech" aria-label="Tech and milestones">
          <header class="ontology-lane-head">
            <h2><span class="ontology-lane-num">${nums.tech}</span> Tech &amp; Milestones</h2>
            <button type="button" class="ontology-mini-btn is-accent" id="btn-add-tech" data-action="toggle-picker">+ Add tech</button>
          </header>
          <div class="ontology-lane-body">${techLane}</div>
        </section>`;
  const useSection = `<section id="ontology-lane-use" class="ontology-lane" data-lane="use" aria-label="Use cases">
          <header class="ontology-lane-head">
            <h2><span class="ontology-lane-num">${nums.use}</span> Use Cases</h2>
          </header>
          <div class="ontology-lane-body">${useLane}${customUseCard}</div>
        </section>`;
  const pathwaySection = `<section id="ontology-lane-pathway" class="ontology-lane" data-lane="pathway" data-drop="pathway" aria-label="Pathway">
          <header class="ontology-lane-head">
            <h2><span class="ontology-lane-num">${nums.pathway}</span> Pathway</h2>
          </header>
          <div class="ontology-lane-body">${pathLane}</div>
        </section>`;
  const problemSection = `<section id="ontology-lane-problem" class="ontology-lane" data-lane="problem" data-drop="crisis" aria-label="Problem">
          <header class="ontology-lane-head">
            <h2><span class="ontology-lane-num">${nums.problem}</span> Problem</h2>
          </header>
          <div class="ontology-lane-body">${problemLane}</div>
        </section>`;

  const lanesBody = `<div class="ontology-lanes${isProblemFirst ? " is-problem-first" : ""}">
        ${
          isProblemFirst
            ? `${problemSection}${pathwaySection}${useSection}${techSection}`
            : `${techSection}${useSection}${pathwaySection}${problemSection}`
        }
      </div>`;

  const isMultiplayer = Boolean(view?.isMultiplayer);
  const movesEmptySolo = !isMultiplayer && view?.movesLeft === 0;
  const plusOneTitle = isMultiplayer
    ? "Advance your invent +1 year"
    : movesEmptySolo
      ? `Moves used — advance to ${year + 1} to refresh Moves`
      : "Advance +1 year and refresh Moves";

  const circuitPills = isProblemFirst
    ? `<button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="problem">1 · Problem <span>${crises.length}</span></button>
        <button type="button" class="ontology-step-pill${wbOpen ? " is-active" : ""}" data-action="jump-lane" data-lane="pathway">2 · Pathway <span>${pathways.length}</span></button>
        <button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="use">3 · Use Cases <span>${useCases.length}</span></button>
        <button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="tech">4 · Tech <span>${tracks.length}</span></button>`
    : `<button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="tech">1 · Tech <span>${tracks.length}</span></button>
        <button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="use">2 · Use Cases <span>${useCases.length}</span></button>
        <button type="button" class="ontology-step-pill${wbOpen ? " is-active" : ""}" data-action="jump-lane" data-lane="pathway">3 · Pathway <span>${pathways.length}</span></button>
        <button type="button" class="ontology-step-pill" data-action="jump-lane" data-lane="problem">4 · Problem <span>${crises.length}</span></button>`;

  const wishBanner =
    view?.wishFirstBanner && !view.wishFirstBanner.dismissed && !wbOpen
      ? (() => {
          const wbInfo = view.wishFirstBanner;
          const hero = superheroForTech(wbInfo.techId);
          const heroLabel = hero?.label || "The Alliance";
          const techName =
            TECHS.find((t) => t.id === wbInfo.techId)?.name || wbInfo.techId || "this technology";
          const blocked = Array.isArray(wbInfo.blockedCrises) ? wbInfo.blockedCrises : [];
          const unplugged = Array.isArray(wbInfo.unpluggedCrises) ? wbInfo.unpluggedCrises : [];
          const gaps = [...blocked, ...unplugged].filter(Boolean);
          const hasGaps = gaps.length > 0;
          const gapText =
            gaps.length <= 2
              ? gaps.join(" & ")
              : `${gaps.slice(0, 2).join(", ")} (+${gaps.length - 2} more)`;
          const copy = wbInfo.earlyBlocked
            ? `<strong>${escapeHtml(heroLabel)} handed you ${escapeHtml(techName)}</strong> — it's too early for ${year}. Try <strong>+2 yrs</strong> to let the future catch up, or edit your plan.`
            : hasGaps
              ? `<strong>${escapeHtml(heroLabel)} handed you ${escapeHtml(techName)} — now you’re in command.</strong> One power isn’t enough for ${escapeHtml(gapText)}: add another tech, refine your plan${wbInfo.hasTrustGap ? ", or pass a Town Rule" : ""}.`
              : `<strong>${escapeHtml(heroLabel)} handed you ${escapeHtml(techName)} — now you’re in command.</strong> Your first move landed — build on it to clear the board.`;
          const avatarHtml = hero?.image
            ? `<img class="wf-banner-avatar" src="${escapeHtml(hero.image)}" alt="" />`
            : "";
          return `<div class="wish-first-reveal-banner" role="status" style="--wf-hero-accent:${escapeHtml(hero?.accent || "#38bdf8")}">
            <div class="wf-banner-lead">
              ${avatarHtml}
              <span class="wish-first-reveal-copy">${hero ? "" : "✨ "}${copy}</span>
            </div>
            <div class="wish-first-reveal-actions">
              ${
                hasGaps && !wbInfo.earlyBlocked
                  ? `<button type="button" class="ontology-mini-btn" data-action="open-tech-catalog">+ Add another tech</button>`
                  : ""
              }
              ${
                wbInfo.pathwayId
                  ? `<button type="button" class="ontology-mini-btn is-accent" data-action="edit-pathway-how" data-pathway-id="${escapeHtml(wbInfo.pathwayId)}">Edit my idea</button>`
                  : ""
              }
              <button type="button" class="ontology-icon-btn" data-action="dismiss-wish-first-banner" aria-label="Dismiss handover banner" title="Dismiss">×</button>
            </div>
          </div>`;
        })()
      : "";

  return `<div class="ontology-topbar">
      <div class="ontology-flow-switch" role="group" aria-label="Innovation direction">
        <button type="button" class="ontology-flow-btn${!isProblemFirst ? " is-active" : ""}" data-action="set-flow" data-flow="tech-first" aria-pressed="${!isProblemFirst}" title="Tech-Push: start from emerging tech &amp; milestones → problem">Tech → Problem</button>
        <button type="button" class="ontology-flow-btn${isProblemFirst ? " is-active" : ""}" data-action="set-flow" data-flow="problem-first" aria-pressed="${isProblemFirst}" title="Problem-Pull (Backcast): start from the problem &amp; work back to needed emTech &amp; capability level">Problem → Tech</button>
      </div>
      <div class="ontology-circuit" role="tablist" aria-label="Lanes">
        ${circuitPills}
      </div>
      <div class="ontology-calendar" role="group" aria-label="Quest timeline">
        <button type="button" class="ontology-year-badge" data-action="open-year-dialog" title="Inspect world foresight for ${year}">📅 <span class="ontology-year-prefix">QUEST YEAR: </span>${year}</button>
        <button type="button" class="ontology-time-btn${movesEmptySolo ? " is-moves-empty" : ""}" data-action="year-plus" data-years="1" title="${escapeHtml(plusOneTitle)}">${movesEmptySolo ? "+1 yr →" : "+1 yr"}</button>
        <button type="button" class="ontology-time-btn is-jump" data-action="year-plus" data-years="2" title="Look Ahead: inspect capability curves and jump +2 years">+2 yrs</button>
      </div>
      <div class="ontology-toolbar-right">
        ${
          view?.unused?.count > 0 && !wbOpen
            ? `<button type="button" class="ontology-mini-btn is-prune" data-action="prune-unused" title="${escapeHtml(view.unused.tooltip || "Remove unconnected items")}">🧹 Clear unused <span class="ontology-prune-count">${view.unused.count}</span></button>`
            : ""
        }
        ${
          view?.futurist?.visible && !view?.decisionsApiOnly
            ? `<button type="button" class="ontology-mini-btn is-considerations${view.futurist.busy ? " is-busy" : ""}" data-action="open-considerations" title="${escapeHtml(
                view.futurist.busy
                  ? "The Futurist is scanning the horizon…"
                  : "View Considerations and ask the Futurist (0 Moves)"
              )}">✦ Considerations${
                view.futurist.busy
                  ? ` <span class="ontology-considerations-busy" aria-hidden="true">…</span>`
                  : view.futurist.count > 0
                    ? ` <span class="ontology-considerations-count">${view.futurist.count}</span>`
                    : ""
              }</button>`
            : ""
        }
        <button type="button" class="ontology-mini-btn" data-action="tool-share">Share puzzle</button>
      </div>
    </div>
    ${wishBanner}
    ${summonBanner}
    ${futuristBanner}
    <div class="ontology-lanes-scroll" data-lanes-scroll>
    <div class="ontology-lanes-stage${highlight && !wbOpen ? " has-chain-highlight" : ""}${wbOpen ? " is-workbench-open" : ""}${isProblemFirst ? " is-problem-first" : ""}" data-lanes-stage>
      <svg class="ontology-wires" viewBox="0 0 1000 800" aria-hidden="true">${wbOpen ? "" : renderFallbackWires(wires, pathways, crises, highlight, "base", isProblemFirst)}</svg>
      <svg class="ontology-wires is-active-layer" viewBox="0 0 1000 800" aria-hidden="true">${wbOpen ? "" : renderFallbackWires(wires, pathways, crises, highlight, "active", isProblemFirst)}</svg>
      <div class="ontology-wire-tokens" data-wire-tokens>${wbOpen ? "" : wireRoadblockTokens}</div>
      ${lanesBody}
    </div>
    </div>
    ${wbOpen ? "" : renderTraceBar(highlight, view)}
    ${view.techModal?.preview ? workbenchModalHtml + techModalHtml : techModalHtml + workbenchModalHtml}
    ${roadblockModal}
    ${argumentModal}`;
}

function renderQualitativeTimeline(track, milestones, year) {
  const W = 320;
  const H = 68;
  const padL = 22;
  const padR = 22;
  const cy = 40;
  const years = [
    year,
    ...milestones.map((m) => Number(m.year)).filter(Number.isFinite),
  ];
  const minY = Math.min(...years, year - 4);
  const maxY = Math.max(...years, year + 4);
  const span = Math.max(4, maxY - minY);
  const sx = (yr) => padL + ((yr - minY) / span) * (W - padL - padR);
  const nowX = Math.max(padL, Math.min(W - padR, sx(year)));

  const nodes = milestones
    .map((m) => {
      const yr = Number(m.year) || year;
      const cx = sx(yr);
      const isForecast = m.status !== "reached";
      const early = yr > year;
      const stroke = early ? "#fb7185" : isForecast ? "#fbbf24" : "#34d399";
      const fill = isForecast ? "#0c1220" : "#34d399";
      const yrLabel = isForecast ? `~${yr}` : String(yr);
      const ucNames = (m.useCases || []).map((u) => u.title).filter(Boolean).join(", ");
      const dotTitle = `${yrLabel}: ${m.label}${ucNames ? ` — unlocks ${ucNames} (click to inspect)` : ""}`;
      return `<g class="ontology-qual-dot${m.dealt ? " is-dealt" : ""}${m.needed ? " is-needed" : ""}" data-action="inspect-milestone" data-tech-id="${escapeHtml(track.techId)}" data-milestone-id="${escapeHtml(m.id)}" role="button" tabindex="0">
        <title>${escapeHtml(dotTitle)}</title>
        ${m.needed ? `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="13.5" fill="none" stroke="#f472b6" stroke-width="1.8" stroke-dasharray="3 2"></circle>` : ""}
        ${m.dealt ? `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="10.5" fill="${stroke}" opacity="0.24"></circle>` : ""}
        <circle cx="${cx.toFixed(1)}" cy="${cy}" r="5.5" fill="${fill}" stroke="${stroke}" stroke-width="2.4"></circle>
        <text x="${cx.toFixed(1)}" y="${cy + 18}" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="600">${escapeHtml(yrLabel)}</text>
      </g>`;
    })
    .join("");

  const labelX = Math.max(36, Math.min(W - 36, nowX));
  return `<div class="ontology-chart-panel is-qual">
    <p class="ontology-trend-line">📉 ${escapeHtml(track.trendSummary || "Qualitative capability progression")}</p>
    <svg class="ontology-qual-bar" viewBox="0 0 ${W} ${H}" role="img" aria-label="Capability timeline for ${escapeHtml(track.name || track.techId)}">
      <line x1="${padL}" y1="${cy}" x2="${nowX.toFixed(1)}" y2="${cy}" stroke="#34d399" stroke-width="2.8" stroke-linecap="round"></line>
      <line x1="${nowX.toFixed(1)}" y1="${cy}" x2="${W - padR}" y2="${cy}" stroke="#fbbf24" stroke-width="2.2" stroke-dasharray="5 4"></line>
      <line x1="${nowX.toFixed(1)}" y1="16" x2="${nowX.toFixed(1)}" y2="${H - 8}" stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="3 3"></line>
      <text x="${labelX.toFixed(1)}" y="12" text-anchor="middle" fill="#38bdf8" font-size="10.5" font-weight="700">NOW ${year}</text>
      ${nodes}
    </svg>
  </div>`;
}

function renderTimingAssessment(pw) {
  if (pw?.timingError) {
    return `<div class="ontology-timing-block is-error">
      <span class="ff-eval-tag is-error">⚠ ${escapeHtml(pw.timingError)}</span>
      <button type="button" class="btn btn-ghost btn-sm" data-action="retry-timing" data-pathway-id="${escapeHtml(pw.id)}">↻ Retry</button>
    </div>`;
  }
  if (pw?.timingFailed) {
    const reason = String(pw.timingReason || "").trim();
    return `<div class="ontology-timing-block is-failed">
      <div class="ontology-timing-bar is-failed">
        <div class="ontology-timing-fill" style="width:0%"></div>
        <span class="ontology-timing-label">Feasibility check failed</span>
      </div>
      ${reason ? `<p class="ontology-timing-reason">${escapeHtml(reason)}</p>` : ""}
    </div>`;
  }
  const pct =
    pw.timingPct != null
      ? Math.max(5, Math.min(99, Math.round(pw.timingPct)))
      : pw.timingLevel === "green"
        ? 82
        : pw.timingLevel === "yellow"
          ? 55
          : 22;
  const level = pw.timingLevel || "yellow";
  const reason = !pw.timingPending ? String(pw.timingReason || "").trim() : "";
  if (pw.decisionsApiOnly) {
    if (pw.timingPending) {
      return `<div class="ontology-timing-block is-pending">
        <span class="ff-eval-tag is-pending"><span class="ontology-spinner" aria-hidden="true"></span> ${pw.isWholePathwayTiming ? "Checking pathway feasibility…" : "Checking readiness…"}</span>
      </div>`;
    }
    const label =
      reason ||
      (level === "green"
        ? pw.isWholePathwayTiming
          ? "Combined pathway is feasible in this year"
          : "Possible in this year"
        : level === "yellow"
          ? "Uncertain readiness"
          : "Too early");
    return `<div class="ontology-timing-block is-${escapeHtml(level)}">
      <span class="ff-eval-tag is-${escapeHtml(level)}">${escapeHtml(label)}</span>
    </div>`;
  }
  const barLabel = pw.timingPending
    ? pw.isWholePathwayTiming
      ? "⏳ Checking pathway feasibility…"
      : "⏳ Checking year honesty…"
    : level === "green"
      ? pw.isWholePathwayTiming
        ? `Feasible pathway (${pct}%)`
        : `Honest for this year (${pct}%)`
      : level === "yellow"
        ? `Partial stretch (${pct}%)`
        : `Stretch claim (${pct}%)`;
  return `<div class="ontology-timing-block is-${escapeHtml(level)}">
    <div class="ontology-timing-bar is-${escapeHtml(level)}${pw.timingPending ? " is-pending" : ""}">
      <div class="ontology-timing-fill" style="width:${pct}%"></div>
      <span class="ontology-timing-label">${escapeHtml(barLabel)}</span>
    </div>
    ${reason ? `<p class="ontology-timing-reason">${escapeHtml(reason)}</p>` : ""}
  </div>`;
}

function renderIdeaFeasibility(item, opts = {}) {
  const err = String(item?.effTimingError ?? item?.timingError ?? "").trim();
  if (err) {
    const retryBtn =
      opts.kind === "draft"
        ? `<button type="button" class="btn btn-ghost btn-sm" data-action="retry-draft-timing" data-draft-id="${escapeHtml(item.id)}">↻ Retry</button>`
        : opts.kind === "ingredient" && opts.pathwayId
          ? `<button type="button" class="btn btn-ghost btn-sm" data-action="retry-ingredient-timing" data-pathway-id="${escapeHtml(opts.pathwayId)}" data-ingredient-id="${escapeHtml(item.id)}">↻ Retry</button>`
          : "";
    return `<div class="wb-idea-assess is-error">
      <div class="wb-idea-assess-head">
        <span class="ff-eval-tag is-error">⚠ ${escapeHtml(err)}</span>
        <div class="wb-idea-assess-tools">${retryBtn}</div>
      </div>
    </div>`;
  }
  const pending = Boolean(item?.effTimingPending ?? item?.timingPending);
  const failed = item?.effTimingFailed != null ? Boolean(item.effTimingFailed) : Boolean(item?.timingFailed);
  const level = failed ? "failed" : item?.effTimingLevel || item?.timingLevel || "yellow";
  const rawPct = item?.effTimingPct ?? item?.timingPct;
  const pct =
    rawPct != null && Number.isFinite(Number(rawPct))
      ? Math.max(5, Math.min(99, Math.round(Number(rawPct))))
      : level === "green"
        ? 82
        : level === "red"
          ? 22
          : 55;
  const reason = !pending
    ? String(item?.effTimingReason ?? item?.timingReason ?? "").trim()
    : "";
  const hasRd = Boolean(item?.rdBoost);
  const rdBadge = hasRd
    ? `<span class="ontology-badge is-rd wb-idea-rd-badge" title="Extra R&amp;D boost applied to this idea">🧪 R&amp;D ${escapeHtml(item.rdBoost.factor)}×</span>`
    : "";
  let rdBtn = "";
  if (!hasRd && !pending && !failed && opts.kind === "draft") {
    rdBtn = `<button type="button" class="wb-idea-rd-btn" data-action="tool-rd-draft" data-draft-id="${escapeHtml(item.id)}" title="Spend 1 Move + 1 Budget to roll an R&amp;D boost on this idea">🧪 Roll R&amp;D</button>`;
  } else if (!hasRd && !pending && !failed && opts.kind === "ingredient" && opts.pathwayId) {
    rdBtn = `<button type="button" class="wb-idea-rd-btn" data-action="tool-rd-ingredient" data-pathway-id="${escapeHtml(opts.pathwayId)}" data-ingredient-id="${escapeHtml(item.id)}" title="Spend 1 Move + 1 Budget to roll an R&amp;D boost on this idea">🧪 Roll R&amp;D</button>`;
  }
  const canArgue =
    !pending &&
    !failed &&
    (level === "yellow" || level === "red") &&
    !item?.earlyMilestoneLocked;
  let argBtn = "";
  if (canArgue && opts.kind === "draft") {
    argBtn = `<button type="button" class="wb-idea-arg-btn" data-action="tool-argument-draft" data-draft-id="${escapeHtml(item.id)}" title="File a fact-checked argument against this assessment (1 Move)">⚖️ File argument</button>`;
  } else if (canArgue && opts.kind === "ingredient" && opts.pathwayId) {
    argBtn = `<button type="button" class="wb-idea-arg-btn" data-action="tool-argument-ingredient" data-pathway-id="${escapeHtml(opts.pathwayId)}" data-ingredient-id="${escapeHtml(item.id)}" title="File a fact-checked argument against this assessment (1 Move)">⚖️ File argument</button>`;
  }
  const itemArgs = Array.isArray(item?.arguments) ? item.arguments : [];
  const argBadges = itemArgs
    .map((a) => {
      const tone = a.pending ? "is-pending" : a.verdict === "accept" ? "is-accept" : "is-reject";
      const icon = a.pending ? "⏳" : a.verdict === "accept" ? "⚖️✓" : "⚖️✗";
      const claim = String(a.claim || "");
      return `<span class="ontology-badge is-arg ${tone}" title="${escapeHtml(a.reason || claim)}">${icon} ${escapeHtml(claim.slice(0, 44))}${claim.length > 44 ? "…" : ""}</span>`;
    })
    .join("");
  if (opts.decisionsApiOnly || item?.decisionsApiOnly) {
    if (pending) {
      return `<div class="wb-idea-assess is-pending">
        <div class="wb-idea-assess-head">
          <span class="ff-eval-tag is-pending"><span class="ontology-spinner" aria-hidden="true"></span> Checking feasibility…</span>
        </div>
      </div>`;
    }
    const tagText =
      reason ||
      (level === "green"
        ? "Possible in this year"
        : level === "yellow"
          ? "Uncertain readiness"
          : "Too early");
    return `<div class="wb-idea-assess is-${escapeHtml(level)}">
      <div class="wb-idea-assess-head">
        <span class="ff-eval-tag is-${escapeHtml(level)}">${escapeHtml(tagText)}</span>
        <div class="wb-idea-assess-tools">${rdBadge}${rdBtn}${argBtn}</div>
      </div>
      ${argBadges ? `<div class="wb-idea-args">${argBadges}</div>` : ""}
    </div>`;
  }
  const label = pending
    ? "⏳ Checking feasibility…"
    : failed
      ? "Feasibility check failed"
      : level === "green"
        ? `Feasible (${pct}%)`
        : level === "yellow"
          ? `Stretch (${pct}%)`
          : `Not feasible (${pct}%)`;
  return `<div class="wb-idea-assess is-${escapeHtml(pending ? "pending" : level)}">
    <div class="wb-idea-assess-head">
      <span class="wb-idea-assess-pill is-${escapeHtml(pending ? "pending" : level)}">
        ${lampDot(level, pending)}
        <span>${escapeHtml(label)}</span>
      </span>
      <div class="wb-idea-assess-tools">${rdBadge}${rdBtn}${argBtn}</div>
    </div>
    ${reason ? `<p class="wb-idea-assess-reason">${escapeHtml(reason)}</p>` : ""}
    ${argBadges ? `<div class="wb-idea-args">${argBadges}</div>` : ""}
  </div>`;
}

function collapseChevronBtn(key, collapsed, label) {
  return `<button type="button" class="ontology-collapse-btn${collapsed ? " is-collapsed" : ""}" data-action="toggle-card-collapse" data-collapse-key="${escapeHtml(key)}" aria-expanded="${collapsed ? "false" : "true"}" aria-label="${collapsed ? "Expand" : "Collapse"} ${escapeHtml(label)}" title="${collapsed ? "Expand panel" : "Collapse panel"}"><span aria-hidden="true">${collapsed ? "▸" : "▾"}</span></button>`;
}

function renderTrack(
  track,
  year,
  focusedTechId,
  highlight = null,
  hasDirectUseCases = false,
  showSuperpowers = false
) {
  const milestones = Array.isArray(track.milestones) ? track.milestones : [];
  const pickedMilestones = milestones.filter((m) => m.dealt || m.needed);
  const isFocused = track.techId === focusedTechId;
  const trackChainCls = chainCardClass(highlight, "tech", track.techId, highlight?.techIds);
  const trackInChain = Boolean(highlight && highlight.techIds.has(track.techId));

  const renderPickedMilestoneRow = (m) => {
    const isForecast = m.status !== "reached";
    const early = Number(m.year) > year;
    const icon = m.origin === "collector" ? "🃏" : isForecast ? "◌" : "●";
    const yearText = isForecast ? `~${m.year}` : String(m.year);
    const msSelected = Boolean(highlight && highlight.type === "milestone" && highlight.id === m.id);
    const msLinked = Boolean(highlight && highlight.milestoneIds.has(m.id) && !msSelected);
    const msDim = Boolean(trackInChain && highlight.milestoneIds.size > 0 && !highlight.milestoneIds.has(m.id));
    const cls = [
      "ontology-ms",
      "is-birdseye",
      isForecast ? "is-predicted is-forecast" : "is-reached",
      early ? "is-ahead is-early" : "is-playable",
      m.dealt ? "is-dealt" : "",
      m.needed ? "is-needed" : "",
      msSelected ? "is-chain-selected" : "",
      msLinked ? "is-chain-linked" : "",
      msDim ? "is-chain-dim" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const portLit = Boolean(highlight && [...highlight.tier1Edges].some((e) => e.startsWith(`${m.id}->`)));
    const neededPill = m.needed
      ? `<span class="ontology-ms-needed" title="${escapeHtml((m.neededBy || []).length ? `Needed by: ${m.neededBy.join(", ")}` : "Capability level needed by your Pathway")}">🎯</span>`
      : "";

    return `<div class="ontology-ms-row">
      <button type="button" class="${cls}" data-action="open-tech-detail" data-tech-id="${escapeHtml(track.techId)}" title="${escapeHtml(m.label)} — click to explore capabilities &amp; milestones">
        <span class="ontology-ms-top">
          <span class="ontology-ms-year">${icon} ${escapeHtml(yearText)}</span>
          ${neededPill}
          ${early ? `<span class="ontology-early-pill">⏳ ~${m.year}</span>` : ""}
        </span>
        <span class="ontology-ms-label">${escapeHtml(m.label)}</span>
      </button>
      <span class="ontology-port is-out${m.dealt ? " is-lit" : ""}${early && m.dealt ? " is-early" : ""}${portLit ? " is-chain-lit" : ""}" data-port-ms="${escapeHtml(m.id)}" aria-hidden="true"></span>
    </div>`;
  };

  const dealtCount = milestones.filter((m) => m.dealt).length;
  const techPortLit = Boolean(
    highlight &&
      ([...highlight.tier1Edges].some((e) => e.startsWith(`tech:${track.techId}->`)) ||
        [...highlight.tier2Edges].some((e) => e.startsWith(`tech:${track.techId}->`)))
  );
  const techPortActive = Boolean(hasDirectUseCases || dealtCount > 0);

  return `<article class="ontology-card ontology-tech is-birdseye${isFocused ? " is-focused" : ""}${trackChainCls}" data-tech-id="${escapeHtml(track.techId)}">
    <span class="ontology-port is-out is-tech-port${techPortActive ? " is-lit" : ""}${techPortLit ? " is-chain-lit" : ""}" data-port-tech="${escapeHtml(track.techId)}" aria-hidden="true"></span>
    <header class="ontology-card-head">
      <button type="button" class="ontology-tech-focus" data-action="open-tech-detail" data-tech-id="${escapeHtml(track.techId)}" title="Explore capabilities, trend curve &amp; milestones">
        ${track.icon ? `<span class="ontology-tech-icon" aria-hidden="true">${escapeHtml(track.icon)}</span>` : ""}
        <h3>${escapeHtml(track.name || track.techId)}</h3>
      </button>
      ${worldBadge(track.world)}
      <button type="button" class="ontology-icon-btn is-remove" data-action="remove-tech" data-tech-id="${escapeHtml(track.techId)}" aria-label="Remove ${escapeHtml(track.name)}" title="Remove from board">×</button>
    </header>
    ${(() => {
      const sp = showSuperpowers ? superpowerForTech(track.techId) : null;
      const hero = showSuperpowers ? superheroForTech(track.techId) : null;
      return sp
        ? `<div class="ontology-tech-superpower" style="--wf-hero-accent:${escapeHtml(hero?.accent || "#38bdf8")}">
            ${hero ? `<span class="ontology-tech-hero-chip"><img class="ontology-tech-hero-avatar" src="${escapeHtml(hero.image)}" alt="" />${escapeHtml(hero.label)}</span>` : ""}
            <span class="ontology-tech-superpower-text"><strong>${escapeHtml(sp.title)}</strong> — ${escapeHtml(sp.pitch)}</span>
          </div>`
        : "";
    })()}
    ${
      pickedMilestones.length
        ? `<div class="ontology-spine is-birdseye">${pickedMilestones.map(renderPickedMilestoneRow).join("")}</div>
           <div class="ontology-tech-card-actions">
             <button type="button" class="ontology-tech-explore-link" data-action="open-tech-detail" data-tech-id="${escapeHtml(track.techId)}">+ Pick milestones / Explore →</button>
             <button type="button" class="ontology-tech-invent-cta" data-action="invent-with-tech" data-tech-id="${escapeHtml(track.techId)}" title="Skip Lane 2 Use Cases and invent directly with ${escapeHtml(track.name || track.techId)}">✨ Invent →</button>
           </div>`
        : `<div class="ontology-tech-card-actions is-empty">
             <button type="button" class="ontology-tech-explore-cta" data-action="open-tech-detail" data-tech-id="${escapeHtml(track.techId)}">Explore capabilities &amp; pick a milestone →</button>
             <button type="button" class="ontology-tech-invent-cta" data-action="invent-with-tech" data-tech-id="${escapeHtml(track.techId)}" title="Skip Lane 2 Use Cases and invent directly with ${escapeHtml(track.name || track.techId)}">✨ Invent →</button>
           </div>`
    }
    ${
      Array.isArray(track.capabilityGaps) && track.capabilityGaps.length
        ? `<div class="ontology-cap-gap" role="status">
            <strong>⚠️ Beyond known forecasts</strong>
          </div>`
        : ""
    }
  </article>`;
}

function renderUseCase(uc, year, isSelected, highlight = null, isWired = false) {
  const early = Number(uc.milestoneYear) > year;
  const ucChainCls = chainCardClass(highlight, "usecase", uc.id, highlight?.useCaseIds);
  const inEdgeKey = uc.milestoneId
    ? `${uc.milestoneId}->${uc.id}`
    : uc.techId
      ? `tech:${uc.techId}->${uc.id}`
      : "";
  const inPortLit = Boolean(highlight && inEdgeKey && highlight.tier1Edges.has(inEdgeKey));
  const outPortLit = Boolean(
    highlight && [...highlight.tier2Edges].some((e) => e.startsWith(`${uc.id}->`))
  );
  const blurb = String(uc.blurb || "").trim();
  const tags = [];
  if (uc.origin === "collector") tags.push(`<span class="ontology-use-tag">🃏 Collected</span>`);
  else if (uc.origin === "custom") tags.push(`<span class="ontology-use-tag">✍️ Custom</span>`);
  if (early) tags.push(`<span class="ontology-early-pill">Too early (~${uc.milestoneYear})</span>`);

  return `<article class="ontology-card ontology-use is-compact${isSelected ? " is-selected" : ""}${early ? " is-early" : ""}${ucChainCls}" data-usecase-id="${escapeHtml(uc.id)}" draggable="true">
    <span class="ontology-port is-in${early ? " is-early" : " is-lit"}${inPortLit ? " is-chain-lit" : ""}" data-port-uc-in="${escapeHtml(uc.id)}" data-from-ms="${escapeHtml(uc.milestoneId || "")}" data-from-tech="${escapeHtml(uc.techId || "")}" data-wire-tone="${early ? "early" : "solid"}" aria-hidden="true"></span>
    <div class="ontology-use-head">
      <button type="button" class="ontology-use-select" data-action="toggle-use" data-id="${escapeHtml(uc.id)}" aria-pressed="${isSelected ? "true" : "false"}">
        <strong>${escapeHtml(uc.title)}</strong>
        ${blurb ? `<p class="ontology-use-description">${escapeHtml(blurb)}</p>` : ""}
      </button>
      <button type="button" class="ontology-icon-btn is-remove" data-action="remove-use" data-id="${escapeHtml(uc.id)}" aria-label="Remove ${escapeHtml(uc.title)}" title="Dismiss use case">×</button>
    </div>
    ${tags.length ? `<div class="ontology-use-tags">${tags.join("")}</div>` : ""}
    <span class="ontology-port is-out${isSelected || isWired ? " is-lit" : ""}${outPortLit ? " is-chain-lit" : ""}" data-port-uc-out="${escapeHtml(uc.id)}" aria-hidden="true"></span>
  </article>`;
}

function renderSparkCard(idea) {
  return `<div class="ontology-spark-card${idea.artUrl ? " has-art" : ""}" data-idea-id="${escapeHtml(idea.id)}">
    <button type="button" class="ontology-spark-dismiss" data-action="dismiss-spark" data-idea-id="${escapeHtml(idea.id)}" aria-label="Remove ${escapeHtml(idea.title)}" title="Remove idea">×</button>
    <div class="ontology-spark-main">
      ${idea.artUrl ? `<img class="ontology-spark-art" src="${escapeHtml(idea.artUrl)}" alt="" loading="lazy" draggable="false" />` : ""}
      <div class="ontology-spark-body">
        <strong>${escapeHtml(idea.title)}</strong>
        <p>${escapeHtml(idea.blurb || idea.howText || idea.insertText || "")}</p>
      </div>
    </div>
    <div class="ontology-spark-foot">
      ${idea.eases ? `<span class="ontology-eases-tag">Aims at: ${escapeHtml(idea.eases)}</span>` : `<span></span>`}
      <button type="button" class="ontology-spark-btn" data-action="place-spark" data-idea-id="${escapeHtml(idea.id)}">+ Add</button>
    </div>
  </div>`;
}

function renderSparksSection(opts) {
  const sparks = Array.isArray(opts.sparks) ? opts.sparks : [];
  if (!sparks.length) {
    return `<div id="ontology-sparks" class="ontology-sparks" hidden></div>`;
  }
  const sparkById = new Map(sparks.map((idea) => [idea.id, idea]));
  const slots =
    Array.isArray(opts.sparkSlots) && opts.sparkSlots.length
      ? opts.sparkSlots
      : sparks.map((idea) => ({ kind: "spark", ideaId: idea.id }));
  const seenSparks = new Set();
  const items = [];
  for (const slot of slots) {
    if (slot?.kind === "pathway" && slot.pathwayId && opts.pathwayById?.has(slot.pathwayId)) {
      if (!opts.renderedInSparks?.has(slot.pathwayId)) {
        opts.renderedInSparks?.add(slot.pathwayId);
        items.push(opts.renderPathway(opts.pathwayById.get(slot.pathwayId)));
      }
    } else if (slot?.kind === "spark" && slot.ideaId && sparkById.has(slot.ideaId)) {
      seenSparks.add(slot.ideaId);
      items.push(renderSparkCard(sparkById.get(slot.ideaId)));
    }
  }
  for (const idea of sparks) {
    if (!seenSparks.has(idea.id)) {
      items.push(renderSparkCard(idea));
    }
  }
  return `<div id="ontology-sparks" class="ontology-sparks" aria-label="Generated local invention ideas">
    <div class="ontology-sparks-head">
      <span>Pick an idea for this place:</span>
      <div class="ontology-sparks-actions">
        <button type="button" class="ontology-link-btn" data-action="refresh-ideas" ${opts.createBusy ? "disabled" : ""}>↻ Refresh</button>
        <button type="button" class="ontology-link-btn is-dismiss" data-action="clear-sparks" title="Remove all unused ideas">Clear</button>
      </div>
    </div>
    ${items.join("")}
  </div>`;
}

function renderPathwayComposer(opts) {
  const techOptions = (opts.tracks || [])
    .map(
      (t) =>
        `<button type="button" class="ontology-focus-chip${t.techId === opts.focusedTechId ? " is-on" : ""}" data-action="focus-tech" data-tech-id="${escapeHtml(t.techId)}">${escapeHtml(t.icon ? `${t.icon} ` : "")}${escapeHtml(t.name)}</button>`
    )
    .join("");

  const writeBox = opts.writeOpen
    ? `<div class="ontology-write-box">
        <label class="ontology-how-label">
          <span>How does it work in this place?</span>
          <textarea class="ontology-textarea" data-role="draft-how" rows="3" maxlength="2000" placeholder="Who does what, with what hardware/workflow, here this year…">${escapeHtml(opts.draftHow || "")}</textarea>
        </label>
        ${opts.isProblemFirst && !opts.selectedCount ? '<p class="ontology-selected-hint">Write the idea first. The board will look for a matching technology.</p>' : ""}
        <div class="ontology-inline-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="write-pathway">${opts.isProblemFirst ? "Add Idea" : "Add Invention"}</button>
          ${opts.coInventorSupported ? `<button type="button" class="btn btn-secondary btn-sm" data-action="ask-co-inventor" title="Open the AI Co-Inventor to brainstorm your idea">💬 Ask Co-Inventor</button>` : ""}
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-write">Close</button>
        </div>
      </div>`
    : "";

  return `<div class="ontology-composer">
    ${techOptions ? `<div class="ontology-focus-row"><span class="ontology-focus-label">Tech:</span>${techOptions}</div>` : ""}
    <div class="ontology-composer-actions">
      <button type="button" class="btn btn-secondary btn-sm${opts.createBusy ? " is-busy" : ""}" id="btn-ask-ideas" data-action="ask-ideas" ${!opts.focusedTechId || opts.createBusy ? "disabled" : ""}>
        ${opts.createBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Generating ideas…` : `✨ Ask for ideas${opts.focusedTechName ? ` (${escapeHtml(opts.focusedTechName)})` : ""}`}
      </button>
      <button type="button" class="btn btn-ghost btn-sm${opts.writeOpen ? " is-on" : ""}" data-action="toggle-write">✍️ Write</button>
    </div>
    ${opts.createBusy ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Drafting 3 local ideas &amp; card art…</div>` : ""}
    ${opts.selectedCount ? `<p class="ontology-selected-hint">✓ ${opts.selectedCount} use case${opts.selectedCount === 1 ? "" : "s"} linked into your next invention</p>` : ""}
    ${writeBox}
  </div>`;
}

function renderPathwayCard(pw, crises, wires, opts) {
  const ings = pw.ingredients || [];
  const arts = pw.decisionsApiOnly ? [] : ings.map((i) => i.artUrl).filter(Boolean);
  const artPending = pw.decisionsApiOnly ? false : ings.some((i) => i.artPending);
  const artBanner = arts.length
    ? `<div class="ontology-art-strip is-birdseye${arts.length > 1 ? " is-mosaic" : ""}">${arts
        .slice(0, 2)
        .map((url) => `<img src="${escapeHtml(url)}" alt="" loading="lazy" draggable="false" />`)
        .join("")}</div>`
    : artPending
      ? `<div class="ontology-art-shimmer" aria-hidden="true"><span> painting tile…</span></div>`
      : "";

  const hasConv = (pw.convergences || []).length > 0;
  const convBadge = hasConv
    ? `<span class="ontology-badge is-conv" title="Cross-tech convergence bonus">⚡ ×1.25</span>`
    : pw.convergenceError
      ? `<span class="ff-eval-tag is-error">⚠ ${escapeHtml(pw.convergenceError)}</span> <button type="button" class="btn btn-ghost btn-sm" data-action="retry-convergence" data-pathway-id="${escapeHtml(pw.id)}">↻ Retry</button>`
      : "";
  const bridge =
    pw.bridge && opts.enforceWorlds
      ? `<span class="ontology-badge is-bridge" title="Bits + Atoms fused without a Bridge or Non-emTech step">⚠️ Bridge?</span>`
      : "";
  const ingRdCount = ings.filter((i) => i && i.rdBoost).length;
  const rd = pw.rdBoost
    ? `<span class="ontology-badge is-rd" title="Research boost applied">🧪 ${escapeHtml(pw.rdBoost.factor)}×</span>`
    : ingRdCount > 0
      ? `<span class="ontology-badge is-rd" title="Per-idea R&amp;D boost applied">🧪 R&amp;D${ingRdCount > 1 ? ` ×${ingRdCount}` : ` ${escapeHtml(ings.find((i) => i.rdBoost).rdBoost.factor)}×`}</span>`
      : "";
  const ingPill = `<span class="ontology-pw-count-pill">${ings.length} ${ings.length === 1 ? "idea" : "ideas"}</span>`;

  const connectedCrisisIds = new Set(
    wires.filter((w) => w.pathwayId === pw.id).map((w) => w.crisisId)
  );

  const plugMenu = crises.length
    ? `<details class="ontology-pop-menu" data-menu="plug">
        <summary class="ontology-pill-btn is-plug${pw.plugBlocked ? " is-blocked" : ""}" data-action="plug-into-menu" title="${pw.plugBlocked ? escapeHtml(pw.plugBlockedReason || "Fix pathway feasibility first") : "Plug this pathway into a crisis"}">🔌 Plug (${connectedCrisisIds.size}/${crises.length}) ▾</summary>
        <div class="ontology-pop-list">
          ${pw.plugBlocked ? `<p class="ontology-pop-note">${escapeHtml(pw.plugBlockedReason || "Whole-pathway feasibility must be yellow or green to plug in.")}</p>` : ""}
          ${crises
            .map((c) => {
              const wired = wires.find((w) => w.pathwayId === pw.id && w.crisisId === c.id);
              return wired
                ? `<button type="button" class="is-wired" data-action="unplug" data-wire-id="${escapeHtml(wired.id)}">✓ ${escapeHtml(c.name || c.role)} (Unplug)</button>`
                : `<button type="button" data-action="plug-pair" data-pathway-id="${escapeHtml(pw.id)}" data-crisis-id="${escapeHtml(c.id)}" ${pw.plugBlocked ? `disabled title="${escapeHtml(pw.plugBlockedReason || "Fix pathway feasibility first")}"` : ""}>→ ${escapeHtml(c.name || c.role)}</button>`;
            })
            .join("")}
        </div>
      </details>`
    : "";

  const ucById = opts.ucById instanceof Map ? opts.ucById : null;
  const liveUcIds = [
    ...new Set(
      ings
        .flatMap((ing) => ing.useCaseIds || [])
        .filter((uid) => !ucById || ucById.has(uid))
    ),
  ];
  const fromUcs = liveUcIds.join(",");
  const coveredTechIds = new Set(
    liveUcIds.map((uid) => ucById?.get(uid)?.techId).filter(Boolean)
  );
  const directTechIds = [
    ...new Set(
      ings
        .map((ing) => ing.techId || ing.proposedTechId)
        .filter((tid) => Boolean(tid) && !coveredTechIds.has(tid))
    ),
  ];
  const fromTechs = directTechIds.join(",");

  const proposedRows = ings
    .filter((ing) => ing.techStatus === "proposed" && ing.proposedTechId)
    .map(
      (ing) => `<div class="ontology-proposed-tech">
        <span class="ontology-proposed-copy">🔗 Needs <strong>${escapeHtml(ing.proposedTechName || ing.proposedTechId)}</strong>${ing.proposedCostLabel ? ` (${escapeHtml(ing.proposedCostLabel)})` : ""}</span>
        <button type="button" class="ontology-mini-btn is-accent" data-action="commit-proposed-tech" data-pathway-id="${escapeHtml(pw.id)}" data-ingredient-id="${escapeHtml(ing.id)}" title="Commit this emTech onto your pathway (spends 1 Move + reversible Budget)">✓ Commit</button>
      </div>`
    )
    .join("");

  const scoringBanner = pw.scoring
    ? `<div class="ontology-busy-banner" role="status" aria-live="polite"><span class="ontology-spinner" aria-hidden="true"></span> Scoring…</div>`
    : "";

  const timingTagRow = pw.timingError
    ? `<div class="ontology-timing-block is-error">
        <span class="ff-eval-tag is-error">⚠ ${escapeHtml(pw.timingError)}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-action="retry-timing" data-pathway-id="${escapeHtml(pw.id)}">↻ Retry</button>
      </div>`
    : pw.decisionsApiOnly && !pw.timingPending && pw.timingReason
      ? `<div class="ontology-timing-block is-${escapeHtml(pw.timingLevel || "yellow")}">
          <span class="ff-eval-tag is-${escapeHtml(pw.timingLevel || "yellow")}">${escapeHtml(pw.timingReason)}</span>
        </div>`
      : "";

  const highlight = opts.highlight || null;
  const pwChainCls = chainCardClass(highlight, "pathway", pw.id, highlight?.pathwayIds);
  const inPortLit = Boolean(
    highlight && [...highlight.tier2Edges].some((e) => e.endsWith(`->${pw.id}`))
  );
  const outPortLit = Boolean(
    highlight && wires.some((w) => w.pathwayId === pw.id && highlight.wireIds.has(w.id))
  );

  const pwCardClasses = [
    "ontology-card",
    "ontology-pathway",
    "is-birdseye",
    opts.focused ? "is-focused" : "",
    pw.scoring ? "is-scoring" : "",
    pw.polishing ? "is-polishing" : "",
    pwChainCls.trim(),
  ]
    .filter(Boolean)
    .join(" ");

  return `<article class="${pwCardClasses}" data-pathway-id="${escapeHtml(pw.id)}" data-drop="pathway" draggable="true">
    <span class="ontology-port is-in${fromUcs || fromTechs ? " is-lit" : ""}${inPortLit ? " is-chain-lit" : ""}" data-port-pw-in="${escapeHtml(pw.id)}" data-from-ucs="${escapeHtml(fromUcs)}" data-from-techs="${escapeHtml(fromTechs)}" aria-hidden="true"></span>
    <header class="ontology-card-head">
      <button type="button" class="ontology-pw-title-btn" data-action="open-pathway-detail" data-pathway-id="${escapeHtml(pw.id)}" title="Open Deliver &amp; Scoring details">
        <h3>${escapeHtml(pw.title)}</h3>
      </button>
      ${lampDot(timingLampLevel(pw), pw.timingPending || pw.scoring)}
      <button type="button" class="ontology-icon-btn is-remove" data-action="remove-pathway" data-pathway-id="${escapeHtml(pw.id)}" aria-label="Remove ${escapeHtml(pw.title)}" title="Remove pathway">×</button>
    </header>
    ${artBanner}
    ${scoringBanner}
    ${timingTagRow}
    ${proposedRows}
    <div class="ontology-badges">${ingPill}${convBadge}${bridge}${rd}</div>
    <footer class="ontology-pathway-foot">
      <button type="button" class="ontology-pill-btn is-inspect" data-action="open-pathway-detail" data-pathway-id="${escapeHtml(pw.id)}">Inspect &amp; Score →</button>
      ${plugMenu}
    </footer>
    <span class="ontology-port is-out${connectedCrisisIds.size ? " is-lit" : ""}${outPortLit ? " is-chain-lit" : ""}" data-port-pw-out="${escapeHtml(pw.id)}" title="Drag onto a Crisis in Lane 4 to plug in" aria-hidden="true"></span>
  </article>`;
}

/** Emoji for a use case's source emTech (own icon, else family icon, else 🎯). */
function useCaseTechEmoji(uc) {
  const tid = String(uc?.techId || "");
  const tech = tid ? TECHS.find((t) => t.id === tid) : null;
  return tech?.icon || familyForTechId(tid)?.icon || "🎯";
}

function worldDot(world) {
  const key = normalizeWorld(world);
  const meta = WORLD_META[key];
  return `<span class="ontology-world-icon is-${key}" title="${escapeHtml(meta.title)}" aria-label="${escapeHtml(meta.label)}">${worldIconSvg(key)}</span>`;
}

function renderCrisisCard(
  crisis,
  wires,
  highlight = null,
  isProblemFirst = false
) {
  const inbound = wires.filter((w) => w.crisisId === crisis.id);
  const roleText = roleLabel(crisis.role);
  const meterPips =
    crisis.level != null
      ? `<span class="ontology-meter-tag" title="Crisis pressure 0–5 (collapse at 5)">${crisis.level}/5${crisis.goal != null ? ` · goal ≤${crisis.goal}` : ""}</span>`
      : "";
  const crisisChainCls = chainCardClass(highlight, "crisis", crisis.id, highlight?.crisisIds);
  const crisisInChain = Boolean(highlight && highlight.crisisIds.has(crisis.id));
  const inPortLit = Boolean(
    highlight && inbound.some((w) => highlight.wireIds.has(w.id))
  );

  const wireReads = inbound
    .map((w) => {
      const delta = wireEffect(w);
      const early = w.state === "early" ? `Too early (~${w.year || ""})` : "";
      const blocked = (w.challengers || []).some((ch) => ch.lamp === "red");
      const deltaCls =
        w.pending
          ? "is-pending"
          : w.delta <= -1
            ? "is-good"
            : w.delta > 0 || w.state === "early"
              ? "is-bad"
              : "is-flat";

      const roadblocks = (w.challengers || [])
        .map((ch) => {
          const meta = challengerMeta(ch.angle);
          return `<button type="button" class="ontology-roadblock-pill is-${escapeHtml(ch.lamp || "red")}" data-action="open-roadblock" data-challenger-id="${escapeHtml(ch.id)}">
            <img src="${escapeHtml(meta.visual)}" alt="" />
            <span>🛑 ${escapeHtml(meta.label)}: ${ch.lamp === "red" ? "Blocking — tap to answer" : "Cleared"}</span>
            ${lampDot(ch.lamp, ch.answerPending || ch.posePending)}
          </button>`;
        })
        .join("");

      const summoningPill = w.summoning
        ? (() => {
            const meta = challengerMeta(w.summoning.angle);
            return `<div class="ontology-busy-banner is-challenger" role="status">
              <img src="${escapeHtml(meta.visual)}" alt="" />
              <span class="ontology-spinner" aria-hidden="true"></span>
              <span>${escapeHtml(meta.label)} is sharpening a hard question…</span>
            </div>`;
          })()
        : "";

      const wireCls = !highlight
        ? ""
        : highlight.type === "wire" && highlight.id === w.id
          ? " is-chain-selected"
          : highlight.wireIds.has(w.id)
            ? " is-chain-linked"
            : crisisInChain
              ? " is-chain-dim"
              : "";

      return `<div class="ontology-wire-read is-compact${blocked ? " is-blocked" : ""}${w.pending ? " is-scoring" : ""}${w.error ? " is-error" : ""}${wireCls}" data-wire-id="${escapeHtml(w.id)}" data-wire-state="${escapeHtml(w.state || "solid")}" title="${escapeHtml(w.reason || early || "Connected")}">
        <div class="ontology-wire-read-top">
          ${lampDot(w.lamp, w.pending)}
          <button type="button" class="ontology-wire-pw-link" data-action="open-pathway-detail" data-pathway-id="${escapeHtml(w.pathwayId)}" title="Open Deliver &amp; Scoring breakdown">
            <strong>${escapeHtml(w.pathwayTitle || "Pathway")}</strong>
          </button>
          ${
            w.error
              ? `<button type="button" class="btn btn-ghost btn-sm" data-action="retry-score" data-pathway-id="${escapeHtml(w.pathwayId)}" title="${escapeHtml(w.error)}">⚠ Retry</button>`
              : w.pending
                ? `<span class="ontology-delta-chip is-pending"><span class="ontology-spinner" aria-hidden="true"></span> Scoring…</span>`
                : early
                  ? `<span class="ontology-delta-chip is-bad">⏳ ~${escapeHtml(w.year || "")}</span>`
                  : delta
                    ? `<span class="ontology-delta-chip ${deltaCls}">${escapeHtml(delta)}</span>`
                    : ""
          }
          <button type="button" class="ontology-icon-btn is-remove" data-action="unplug" data-wire-id="${escapeHtml(w.id)}" title="Unplug wire" aria-label="Unplug ${escapeHtml(w.pathwayTitle)}">×</button>
        </div>
        ${w.error || w.timingUnavailable ? `<span class="ff-eval-tag is-error">${escapeHtml(wireReason(w))}</span>` : w.reason && !w.pending ? `<span class="ff-eval-tag ${deltaCls}">${escapeHtml(w.reason)}</span>` : ""}
        ${summoningPill}
        ${roadblocks}
      </div>`;
    })
    .join("");

  const anyScoring = inbound.some((w) => w.pending);

  return `<article class="ontology-card ontology-crisis is-birdseye is-${escapeHtml(crisis.lamp || "red")}${anyScoring ? " is-scoring" : ""}${crisisChainCls}" data-crisis-id="${escapeHtml(crisis.id)}" data-crisis-slot="${escapeHtml(crisis.id)}" data-drop="crisis">
    <span class="ontology-port is-in${inbound.length ? " is-lit" : ""}${inPortLit ? " is-chain-lit" : ""}" data-port-crisis-in="${escapeHtml(crisis.id)}" aria-hidden="true"></span>
    <header class="ontology-card-head">
      <div class="ontology-crisis-title">
        ${roleText ? `<span class="ontology-crisis-role">${escapeHtml(roleText)}</span>` : ""}
        <h3>${escapeHtml(crisis.name || crisis.role)}</h3>
      </div>
      <div class="ontology-crisis-meta">
        ${meterPips}
        ${lampDot(crisis.lamp, anyScoring)}
      </div>
    </header>
    <p class="ontology-crisis-desc">${escapeHtml(crisis.description || "")}</p>
    ${
      isProblemFirst
        ? `<div class="ontology-crisis-pull-bar">
            <button type="button" class="ontology-mini-btn is-accent" data-action="wb-frame-crisis" data-crisis-id="${escapeHtml(crisis.id)}" title="Unpack this crisis in Diamond 1 and ideate backward to needed tech">⤢ Frame &amp; Ideate →</button>
          </div>`
        : ""
    }
    ${
      inbound.length
        ? `<div class="ontology-inbound-list">${wireReads}</div>`
        : `<p class="ontology-unplugged-hint">${
            isProblemFirst
              ? "Frame in Workbench → or plug a Pathway to address."
              : "Drag a Pathway here (or use 🔌 Plug) to address."
          }</p>`
    }
  </article>`;
}

function renderWireRoadblockTokens(wires, highlight = null) {
  const out = [];
  for (const w of wires) {
    const tokenCls = !highlight
      ? ""
      : highlight.wireIds.has(w.id)
        ? " is-chain-linked"
        : " is-chain-dim";
    for (const ch of w.challengers || []) {
      const meta = challengerMeta(ch.angle);
      out.push(
        `<button type="button" class="ontology-wire-token is-${escapeHtml(ch.lamp || "red")}${tokenCls}" data-wire-token="${escapeHtml(w.id)}" data-action="open-roadblock" data-challenger-id="${escapeHtml(ch.id)}" title="${escapeHtml(meta.label)}: ${escapeHtml(ch.question || ch.speech || "Tap to respond")}">
          <img src="${escapeHtml(meta.visual)}" alt="" />
          <span class="ontology-wire-token-name">${escapeHtml(meta.label)}</span>
          ${lampDot(ch.lamp, ch.answerPending || ch.posePending)}
        </button>`
      );
    }
  }
  return out.join("");
}

/**
 * Fallback deterministic SVG paths for SSR/Node unit tests before live DOM measurement runs.
 */
function renderFallbackWires(
  wires,
  pathways,
  crises,
  highlight = null,
  layer = "base",
  isProblemFirst = false
) {
  return wires
    .filter((wire) => {
      const hit = Boolean(highlight && highlight.wireIds.has(wire.id));
      return layer === "active" ? hit : !hit;
    })
    .map((wire) => {
      const from = Math.max(0, pathways.findIndex((p) => p.id === wire.pathwayId));
      const to = Math.max(0, crises.findIndex((c) => c.id === wire.crisisId));
      const y1 = 90 + from * 140;
      const y2 = 90 + to * 140;
      const blocked = (wire.challengers || []).some((ch) => ch.lamp === "red");
      const state = wire.state === "early" ? "early" : wire.pending ? "pending" : blocked ? "blocked" : wire.lamp || "solid";
      const dash = wire.state === "early" ? `stroke-dasharray="8 6"` : "";
      const hlCls = highlight ? (layer === "active" ? " is-highlighted" : " is-dimmed") : "";
      const d = isProblemFirst
        ? `M 280 ${y1} C 210 ${y1}, 190 ${y2}, 120 ${y2}`
        : `M 720 ${y1} C 790 ${y1}, 810 ${y2}, 880 ${y2}`;
      return `<path class="ontology-wire-path is-tier-3${hlCls}" data-wire-id="${escapeHtml(wire.id)}" data-wire-state="${escapeHtml(wire.state === "early" ? "early" : "solid")}" data-wire-lamp="${escapeHtml(state)}" d="${d}" ${dash} />`;
    })
    .join("");
}

export function milestonesForCapability(track, capabilityId = track?.activeTrend?.id) {
  return (track?.milestones || []).filter(
    (m) => !capabilityId || !m.capabilityId || m.capabilityId === capabilityId
  );
}

function renderTechModal(techModal, catalog, year, opts = {}) {
  const isProblemFirst = Boolean(opts.isProblemFirst);
  const showHints = !isProblemFirst || Boolean(opts.showTechHints);
  const viewMode = techModal?.view === "detail" && techModal?.track ? "detail" : "catalog";
  const hintToggleBtn = isProblemFirst
    ? `<button type="button" class="ontology-mini-btn${opts.showTechHints ? " is-accent" : ""}" data-action="toggle-tech-hints">${opts.showTechHints ? "🙈 Hide tech hints" : "💡 Show tech hints"}</button>`
    : "";

  if (viewMode === "detail") {
    const track = techModal.track;
    const allTrends = Array.isArray(track.trends) ? track.trends : [];
    const allMilestones = Array.isArray(track.milestones) ? track.milestones : [];
    const boardUcSet = new Set(Array.isArray(track.boardUseCaseIds) ? track.boardUseCaseIds : []);
    const bankId = String(techModal.predictionsBankId || "").trim();
    // Shipped default bank counts as built-in; only side-loaded banks get attribution.
    const bankIsSideLoaded = Boolean(bankId) && bankId !== DEFAULT_PREDICTIONS_BANK_ID;
    const bankFullTitle = String(techModal.predictionsBankTitle || "").trim();
    const bankAttrName = String(techModal.predictionsBankAttribution || "").trim();
    const bankShortName = bankAttrName || bankFullTitle || "Predictions bank";
    const hasGeneral =
      track.hasGeneral != null
        ? Boolean(track.hasGeneral)
        : allMilestones.some(
            (m) => !m.isHistoryAnchor && !m.capabilityId && (m.useCases || []).length > 0
          );
    const generalCap = {
      id: GENERAL_CAPABILITY_ID,
      title: allTrends.length
        ? track.hasQuestOverride
          ? "General & Quest"
          : "General capabilities"
        : `${track.name || track.techId} capabilities`,
      summary: track.capability || "",
      prose: "",
      rate: track.trendSummary || "",
      hasCurve: false,
      unit: "",
      sources: [],
      sideLoaded: false,
    };
    const trendCaps = allTrends.map((t) => ({
      id: t.id,
      title: t.name || t.capability || t.id,
      summary: t.capability || t.summary || "",
      prose: t.summary || "",
      rate: t.trendSummary || "",
      hasCurve: t.hasCurve !== false && Boolean(t.compounding),
      unit: t.unit || "",
      sources: Array.isArray(t.sources) ? t.sources.filter((s) => s?.label) : [],
      sideLoaded: t.source === "bank" && bankIsSideLoaded,
    }));
    const capabilities = trendCaps.length
      ? hasGeneral
        ? track.hasQuestOverride
          ? [generalCap, ...trendCaps]
          : [...trendCaps, generalCap]
        : trendCaps
      : [generalCap];

    const activeCapId =
      track.activeCapId || track.activeTrend?.id || capabilities[0]?.id;
    const activeCap = capabilities.find((c) => c.id === activeCapId) || capabilities[0];
    const predictions = [...(techModal.predictions || [])]
      .sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));
    const tab =
      techModal.tab === "learn"
        ? "learn"
        : techModal.tab === "predictions" && predictions.length > 0
          ? "predictions"
          : "capabilities";
    const capMilestones = allMilestones.filter((m) => {
      if (!m || m.isHistoryAnchor) return false;
      if (activeCap.id === GENERAL_CAPABILITY_ID) return !m.capabilityId;
      return m.capabilityId === activeCap.id;
    });
    const modalUseCases = Array.isArray(track.modalUseCases)
      ? track.modalUseCases
      : buildModalUseCases(allMilestones, activeCap.id, year, boardUcSet);
    const inPlayUcs = modalUseCases.filter((u) => Number(u.milestoneYear) <= year);
    const aheadUcs = modalUseCases.filter((u) => Number(u.milestoneYear) > year);
    const bankInPlay = predictions.filter((m) => Number(m.year) <= year);
    const bankAhead = predictions.filter((m) => Number(m.year) > year);
    const bankTitle =
      String(techModal.predictionsBankTitle || "").trim() || "Loaded Predictions Bank";
    const renderPrediction = (row) => {
      const ahead = row.year > year;
      const source = [row.attribution?.name, row.sourceNote].filter(Boolean).join(" · ");
      return `<article class="ff-ms-card is-bank${ahead ? " is-early" : ""}">
        <div class="ff-ms-card-top">
          <span class="ontology-ms-year">🔮 ${escapeHtml(String(row.year))}</span>
          <span class="ontology-ms-badge is-bank">${ahead ? "Ahead" : "In play"}</span>
        </div>
        <strong class="ff-ms-card-title">${escapeHtml(row.headline)}</strong>
        <p class="ff-ms-card-detail">${escapeHtml(row.detail)}</p>
        ${source ? `<span class="ontology-ms-attr">Source: ${escapeHtml(source)}</span>` : ""}
      </article>`;
    };

    const sideLoadedCapIds = new Set(capabilities.filter((c) => c.sideLoaded).map((c) => c.id));
    const sideTag = () =>
      `<span class="ff-src-tag" title="${escapeHtml(bankFullTitle || bankShortName)}">🔮 ${escapeHtml(bankShortName)}</span>`;

    const countPickedForCap = (capId) => {
      const seen = new Set();
      for (const m of allMilestones) {
        if (!m || m.isHistoryAnchor) continue;
        const match =
          capId === GENERAL_CAPABILITY_ID ? !m.capabilityId : m.capabilityId === capId;
        if (!match) continue;
        for (const u of m.useCases || []) {
          if (u?.id && boardUcSet.has(u.id)) seen.add(u.id);
        }
      }
      return seen.size;
    };

    const renderCapCard = (cap) => {
      const isSelected = cap.id === activeCap.id;
      const capUcCount = countPickedForCap(cap.id);
      const kindGlyph = cap.hasCurve ? "📈" : "📍";
      const kindLabel = cap.hasCurve ? "Curve" : "Timeline";
      const attribution = cap.sideLoaded
        ? `<p class="ff-cap-attr">🔮 From <strong>${escapeHtml(bankFullTitle || bankShortName)}</strong>${bankAttrName && bankAttrName !== bankFullTitle ? ` · ${escapeHtml(bankAttrName)}` : ""}</p>`
        : "";
      return `<div class="ff-cap-item${isSelected ? " is-active" : ""}${cap.sideLoaded ? " is-side-loaded" : ""}">
        <button type="button" class="ff-cap-row" data-action="select-capability" data-tech-id="${escapeHtml(track.techId)}" data-capability-id="${escapeHtml(cap.id)}" aria-pressed="${isSelected ? "true" : "false"}" aria-expanded="${isSelected ? "true" : "false"}">
          <span class="ff-cap-row-main">
            <strong class="ff-cap-row-title">${escapeHtml(cap.title)}</strong>
            ${cap.sideLoaded ? sideTag() : ""}
          </span>
          <span class="ff-cap-glyphs">
            <span class="ff-cap-glyph" title="${kindLabel}" aria-label="${kindLabel}">${kindGlyph}</span>
            ${capUcCount > 0 ? `<span class="ff-cap-count" title="${capUcCount} picked" aria-label="${capUcCount} picked">${capUcCount}</span>` : ""}
          </span>
        </button>
        ${
          isSelected
            ? `<div class="ff-cap-body">
                ${cap.summary ? `<p class="ff-cap-card-desc">${escapeHtml(cap.summary)}</p>` : ""}
                ${cap.rate ? `<span class="ff-cap-card-rate">📉 ${escapeHtml(cap.rate)}</span>` : ""}
                <div class="ff-cap-body-meta">
                  <span class="ff-cap-badge">${kindGlyph} ${kindLabel}</span>
                  ${capUcCount > 0 ? `<span class="ff-cap-picked">${capUcCount} picked</span>` : ""}
                </div>
                ${attribution}
              </div>`
            : ""
        }
      </div>`;
    };

    const expandedUcId = techModal.expandedUseCaseId || null;
    const renderUseCaseDetailRow = (u) => {
      const isForecast = u.milestoneStatus !== "reached";
      const early = Number(u.milestoneYear) > year;
      const isOpen = expandedUcId === u.id;
      const yearText = isForecast ? `~${u.milestoneYear}` : String(u.milestoneYear);
      const statusText =
        u.milestoneOrigin === "collector"
          ? "🃏 Collected"
          : isForecast
            ? early
              ? "◌ Forecast"
              : "◌ Forecast · In play"
            : "● Reached";
      const ucSideLoaded = Boolean(u.capabilityId && sideLoadedCapIds.has(u.capabilityId));
      const sourceText =
        [u.milestoneAttribution, u.milestoneSourceNote].filter(Boolean).join(" · ") ||
        (ucSideLoaded ? bankFullTitle || bankShortName : "");
      const pickLabel = u.linked
        ? "✓ In a Pathway"
        : u.dealt
          ? "✓ On board"
          : "+ Pick";
      const pickTitle = u.linked
        ? "On board · Used by a Pathway"
        : u.dealt
          ? "On board — click to remove from Lane 2"
          : "Pick Use Case — adds it to Lane 2 and links its milestone on Lane 1";
      const bodyId = `ff-uc-body-${String(u.id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
      const leadingTag = early
        ? `<span class="ontology-ms-year">◌ ~${escapeHtml(String(u.milestoneYear))}</span>`
        : u.milestoneOrigin === "collector"
          ? `<span class="ontology-ms-year">🃏</span>`
          : "";
      const distinctDetail =
        u.milestoneDetail && u.milestoneDetail.trim() !== String(u.blurb || "").trim()
          ? u.milestoneDetail
          : "";
      return `<article class="ff-ms-row${u.dealt ? " is-picked" : ""}${early ? " is-early" : ""}${u.needed ? " is-needed" : ""}${isOpen ? " is-open" : ""}${ucSideLoaded ? " is-side-loaded" : ""}" data-uc-row="${escapeHtml(u.id)}" data-ms-row="${escapeHtml(u.milestoneId)}">
        <div class="ff-ms-row-head">
          <button type="button" class="ff-ms-row-toggle" data-action="expand-modal-usecase" data-tech-id="${escapeHtml(track.techId)}" data-milestone-id="${escapeHtml(u.milestoneId)}" data-usecase-id="${escapeHtml(u.id)}" aria-expanded="${isOpen ? "true" : "false"}" aria-controls="${escapeHtml(bodyId)}">
            ${leadingTag}
            <strong class="ff-ms-card-title">${escapeHtml(u.title)}</strong>
            ${u.needed ? `<span class="ff-ms-flag is-needed" title="Needed by your Pathway" aria-label="Needed by your Pathway">🎯</span>` : ""}
            ${ucSideLoaded ? `<span class="ff-ms-flag is-side-loaded" title="From ${escapeHtml(bankFullTitle || bankShortName)}" aria-label="From ${escapeHtml(bankShortName)}">🔮</span>` : ""}
          </button>
          <button type="button" class="ff-ms-toggle-pill${u.dealt ? " is-on" : ""}" data-action="toggle-modal-usecase" data-tech-id="${escapeHtml(track.techId)}" data-milestone-id="${escapeHtml(u.milestoneId)}" data-usecase-id="${escapeHtml(u.id)}" title="${escapeHtml(pickTitle)}" aria-pressed="${Boolean(u.dealt)}"${u.linked ? ' aria-disabled="true"' : ""}>${pickLabel}</button>
        </div>
        ${
          isOpen
            ? `<div class="ff-ms-row-body" id="${escapeHtml(bodyId)}">
                ${u.blurb ? `<p class="ff-ms-card-detail">${escapeHtml(u.blurb)}</p>` : ""}
                <div class="ff-ms-uc-preview">Unlocked by <span>${escapeHtml(yearText)} · ${escapeHtml(u.milestoneLabel)}</span></div>
                <span class="ontology-ms-badge">${escapeHtml(statusText)}</span>${u.needed ? ` <span class="ontology-ms-needed">🎯 Needed</span>` : ""}
                ${distinctDetail ? `<p class="ff-ms-card-detail">${escapeHtml(distinctDetail)}</p>` : ""}
                ${sourceText ? `<span class="ontology-ms-attr">Source: ${escapeHtml(sourceText)}</span>` : ""}
                ${early ? `<em class="ontology-ms-early">⏳ ${isForecast ? "Forecast ahead" : "Ahead"} of ${year} — adds a dashed Too Early wire until ${u.milestoneYear}</em>` : ""}
              </div>`
            : ""
        }
      </article>`;
    };

    const techObj = TECHS.find((t) => t.id === track.techId) || null;
    const domainLabel = techObj?.domain ? DOMAINS[techObj.domain]?.label || techObj.domain : "";
    const learnHtml = techObj
      ? `<div class="ff-tech-learn-wrap">${techLearnCardHtml(techObj, { year, domainLabel })}</div>`
      : `<p class="ontology-empty">No reference notes available for this technology.</p>`;

    const chartSection = activeCap.hasCurve
      ? `<div class="ontology-chart-panel ff-modal-chart">
          <div class="ontology-chart-meta">
            <strong class="ontology-chart-title">${escapeHtml(activeCap.title)}</strong>
            ${activeCap.unit ? `<span class="ontology-chart-unit">${escapeHtml(activeCap.unit)}</span>` : ""}
          </div>
          <div class="ontology-chart-canvas is-modal"><canvas data-trend-tech="${escapeHtml(track.techId)}"></canvas></div>
          <div class="ontology-chart-foot">
            <span>● Reached · ◌ Forecast</span>
            <span>Click any milestone dot to inspect its Use Cases</span>
          </div>
        </div>`
      : renderQualitativeTimeline(track, capMilestones, year);

    const sourcesHtml = activeCap.sources.length
      ? `<div class="ontology-chart-sources">${activeCap.sources
          .slice(0, 4)
          .map((s) =>
            s.url
              ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)}</a>`
              : `<span>${escapeHtml(s.label)}</span>`
          )
          .join(" · ")}</div>`
      : "";

    const predictionsLinkHtml = predictions.length
      ? `<button type="button" class="ff-ms-predictions-link" data-action="tech-modal-tab" data-tab="predictions">🔮 ${predictions.length} ${predictions.length === 1 ? "prediction" : "predictions"} from ${escapeHtml(bankTitle)} →</button>`
      : "";

    const predictionsTabBody = `<div class="ff-tech-predictions-view">
      <div class="ff-section-head">
        <div>
          <h4>🔮 ${escapeHtml(bankTitle)}</h4>
          <p class="ontology-meta">${predictions.length} ${predictions.length === 1 ? "prediction" : "predictions"} matching ${escapeHtml(track.name || track.techId)}.</p>
        </div>
      </div>
      ${
        bankInPlay.length
          ? `<div class="ff-ms-grid">${bankInPlay.map(renderPrediction).join("")}</div>`
          : `<p class="ontology-empty">No bank predictions at or before ${year}.</p>`
      }
      <div class="ontology-year-divider" role="separator" aria-label="Current quest year ${year}">
        <span>📅 QUEST YEAR: ${year}</span>
      </div>
      ${
        bankAhead.length
          ? `<div class="ff-ms-grid">${bankAhead.map(renderPrediction).join("")}</div>`
          : `<p class="ontology-all-reached">All loaded predictions for ${escapeHtml(track.name || track.techId)} are in play by ${year}.</p>`
      }
    </div>`;

    const detailBody =
      tab === "learn"
        ? learnHtml
        : tab === "predictions"
          ? predictionsTabBody
          : `<div class="ff-tech-detail-layout">
              <section class="ff-tech-caps-section" aria-label="Capabilities" data-scroll-key="caps">
                <div class="ff-section-head">
                  <h4>Capabilities (${capabilities.length})</h4>
                </div>
                ${allTrends.length && track.hasQuestOverride && track.capability ? `<p class="ff-cap-prose">${escapeHtml(track.capability)}</p>` : ""}
                <div class="ff-cap-rail">${capabilities.map(renderCapCard).join("")}</div>
              </section>
              <section class="ff-tech-curve-pane" aria-label="Trajectory" data-scroll-key="curve:${escapeHtml(activeCap.id)}">
                ${activeCap.prose ? `<p class="ff-cap-prose">${escapeHtml(activeCap.prose)}</p>` : ""}
                ${sourcesHtml}
                ${chartSection}
              </section>
              <section class="ff-tech-milestones-pane" aria-label="Use Cases">
                <div class="ff-section-head">
                  <h4>Use Cases</h4>
                  <span class="ontology-meta">Pick Use Cases to add them to Lane 2.</span>
                </div>
                <div class="ff-ms-scroll" data-scroll-key="ms:${escapeHtml(activeCap.id)}">
                  ${inPlayUcs.length ? `<div class="ff-ms-list">${inPlayUcs.map(renderUseCaseDetailRow).join("")}</div>` : ""}
                  <div class="ontology-year-divider is-sticky" role="separator" aria-label="Current quest year ${year}">
                    <span>📅 QUEST YEAR: ${year}</span>
                  </div>
                  ${
                    aheadUcs.length
                      ? `<div class="ff-ms-list">${aheadUcs.map(renderUseCaseDetailRow).join("")}</div>`
                      : `<p class="ontology-all-reached">All listed Use Cases are in play by ${year}.</p>`
                  }
                </div>
                ${predictionsLinkHtml}
              </section>
            </div>`;

    return `<div class="ontology-modal-scrim ff-fullscreen-scrim" data-action="close-picker">
      <div id="ontology-tech-detail" class="ff-fullscreen-modal ff-tech-modal" role="dialog" aria-modal="true" tabindex="-1" data-dialog-screen="${escapeHtml(track.techId)}:${tab}" aria-label="${escapeHtml(track.name || track.techId)} capabilities and milestones">
        <header class="ff-fullscreen-head">
          <div class="ff-fullscreen-head-left">
            <button type="button" class="btn btn-ghost btn-sm" data-action="open-tech-catalog">← All emTechs</button>
            <div class="ff-tech-modal-title">
              ${track.icon ? `<span class="ontology-tech-icon" aria-hidden="true">${escapeHtml(track.icon)}</span>` : ""}
              <h3>${escapeHtml(track.name || track.techId)}</h3>
              ${worldBadge(track.world)}
            </div>
          </div>
          <div class="ff-modal-tabs" role="tablist" aria-label="Technology views">
            <button type="button" class="ff-modal-tab${tab === "capabilities" ? " is-active" : ""}" data-action="tech-modal-tab" data-tab="capabilities" role="tab" aria-selected="${tab === "capabilities"}">📈 Capabilities &amp; Milestones</button>
            ${
              predictions.length > 0
                ? `<button type="button" class="ff-modal-tab${tab === "predictions" ? " is-active" : ""}" data-action="tech-modal-tab" data-tab="predictions" role="tab" aria-selected="${tab === "predictions"}">🔮 Predictions (${predictions.length})</button>`
                : ""
            }
            <button type="button" class="ff-modal-tab${tab === "learn" ? " is-active" : ""}" data-action="tech-modal-tab" data-tab="learn" role="tab" aria-selected="${tab === "learn"}">📖 About</button>
          </div>
          <div class="ff-fullscreen-head-right">
            <button type="button" class="btn btn-secondary btn-sm" data-action="invent-with-tech" data-tech-id="${escapeHtml(track.techId)}" title="Skip Lane 2 Use Cases and invent directly with ${escapeHtml(track.name || track.techId)}">✨ Invent with ${escapeHtml(track.name || track.techId)} →</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="close-tech-modal">Done → Back to 4-Lane View</button>
          </div>
        </header>
        <div class="ff-fullscreen-body">${detailBody}</div>
      </div>
    </div>`;
  }

  // Catalog view: 6 Superpower Heroes (in Wish-First) or 11-family hierarchy + inline expansion
  const recommended = showHints ? catalog.filter((t) => t.recommended) : [];
  const browseMode = opts.showSuperpowers ? techModal?.browseMode || "heroes" : "families";
  const families = buildFamilyCatalog(catalog);
  const expandedFamId = techModal?.familyId || null;
  const expandedHeroDomain = techModal?.heroDomain || null;

  const HERO_DOMAIN_TAGLINES = {
    power: "Clean energy, compute & raw grid capacity",
    automator: "AI & robots doing tireless physical or cognitive work",
    mover: "Transit, drones & global connectivity",
    lifeforce: "Living systems, food & biotechnology",
    link: "Shared presence, spatial tools & human alignment",
    portal: "Sensors, 3D fabrication & programmable materials",
  };

  const renderMemberCard = (tech) => {
    const showRec = showHints && tech.recommended;
    const sp = opts.showSuperpowers ? superpowerForTech(tech.id) : null;
    return `<div class="ontology-picker-item${tech.onBoard ? " is-on-board" : ""}">
      <button type="button" class="tech-card${showRec ? " recommended" : ""}${tech.onBoard ? " is-on-board" : ""}" data-action="pick-tech" data-tech-id="${escapeHtml(tech.id)}" data-id="${escapeHtml(tech.id)}">
        <span class="ontology-picker-top">
          <strong>${escapeHtml(tech.icon ? `${tech.icon} ` : "")}${escapeHtml(tech.name)}</strong>
          ${worldBadge(tech.world)}
          ${tech.costLabel ? `<span class="ontology-cost-pill">${escapeHtml(tech.costLabel)}</span>` : ""}
          ${tech.onBoard ? `<span class="ontology-on-board-pill" aria-label="Already on your board">✓ On board</span>` : ""}
        </span>
        ${sp ? `<span class="ontology-picker-superpower">⚡ <strong>${escapeHtml(sp.title)}</strong> — ${escapeHtml(sp.pitch)}</span>` : ""}
        <span class="ontology-picker-why">${escapeHtml(showHints ? tech.why || "" : tech.genericSummary || tech.why || "")}</span>
      </button>
    </div>`;
  };

  const renderFamilyCard = (fam) => {
    const showRec = showHints && fam.recommended;
    const isExpanded = fam.isMulti && expandedFamId === fam.id;
    const primary = fam.members[0];
    if (!fam.isMulti && primary) {
      return renderMemberCard(primary);
    }
    return `<div class="ontology-picker-item is-family${fam.onBoard ? " is-on-board" : ""}${isExpanded ? " is-expanded" : ""}">
      <button type="button" class="tech-card is-family-card${showRec ? " recommended" : ""}${isExpanded ? " is-expanded" : ""}" data-action="expand-tech-family" data-family-id="${escapeHtml(fam.id)}" aria-expanded="${isExpanded ? "true" : "false"}">
        <span class="ontology-picker-top">
          <strong>${escapeHtml(fam.icon ? `${fam.icon} ` : "")}${escapeHtml(fam.label)}</strong>
          ${worldBadge(fam.world)}
          <span class="ff-family-count-pill">${fam.members.length} techs ${isExpanded ? "▾" : "▸"}</span>
        </span>
        <span class="ontology-picker-why">${escapeHtml(fam.subtitle || fam.why || "")}</span>
      </button>
    </div>`;
  };

  const heroGroups = Object.values(SUPERHERO_DOMAINS).map((hero) => {
    const members = catalog.filter(
      (t) => (superheroForTech(t.id)?.domain || t.domain) === hero.domain
    );
    return {
      ...hero,
      members,
      onBoard: members.some((m) => m.onBoard),
      recommended: members.some((m) => m.recommended),
    };
  });

  const renderHeroDomainCard = (hg) => {
    const showRec = showHints && hg.recommended;
    const isExpanded = expandedHeroDomain === hg.domain;
    return `<div class="ontology-picker-item is-family is-hero-domain${hg.onBoard ? " is-on-board" : ""}${isExpanded ? " is-expanded" : ""}" style="--wf-hero-accent:${escapeHtml(hg.accent)}">
      <button type="button" class="tech-card is-family-card is-hero-domain-card${showRec ? " recommended" : ""}${isExpanded ? " is-expanded" : ""}" data-action="expand-tech-hero" data-hero-domain="${escapeHtml(hg.domain)}" aria-expanded="${isExpanded ? "true" : "false"}">
        <span class="ontology-picker-top is-hero-top">
          <img class="ontology-hero-domain-avatar" src="${escapeHtml(hg.image)}" alt="" />
          <span class="ontology-hero-domain-meta">
            <strong>${escapeHtml(hg.label)}</strong>
            <span class="ff-family-count-pill">${hg.members.length} techs ${isExpanded ? "▾" : "▸"}</span>
          </span>
        </span>
        <span class="ontology-picker-why">${escapeHtml(HERO_DOMAIN_TAGLINES[hg.domain] || "")}</span>
      </button>
    </div>`;
  };

  const expandedHero = heroGroups.find((h) => h.domain === expandedHeroDomain) || null;
  const expandedHeroPanel = expandedHero
    ? `<div class="ff-family-subpanel ff-hero-subpanel" role="region" aria-label="${escapeHtml(expandedHero.label)} technologies" style="--wf-hero-accent:${escapeHtml(expandedHero.accent)}">
        <div class="ff-family-subhead">
          <span class="ff-hero-subhead-lead">
            <img class="ontology-tech-hero-avatar" src="${escapeHtml(expandedHero.image)}" alt="" />
            <strong>${escapeHtml(expandedHero.label)} — choose which technology to take command of:</strong>
          </span>
          <button type="button" class="ontology-link-btn" data-action="expand-tech-hero" data-hero-domain="${escapeHtml(expandedHero.domain)}">Collapse ×</button>
        </div>
        <div class="ontology-picker-grid">${expandedHero.members.map(renderMemberCard).join("")}</div>
      </div>`
    : "";

  const expandedFam = families.find((f) => f.isMulti && f.id === expandedFamId) || null;
  const expandedPanel = expandedFam
    ? `<div class="ff-family-subpanel" role="region" aria-label="${escapeHtml(expandedFam.label)} technologies">
        <div class="ff-family-subhead">
          <strong>${escapeHtml(expandedFam.icon)} ${escapeHtml(expandedFam.label)} — pick a specific technology:</strong>
          <button type="button" class="ontology-link-btn" data-action="expand-tech-family" data-family-id="${escapeHtml(expandedFam.id)}">Collapse ×</button>
        </div>
        <div class="ontology-picker-grid">${expandedFam.members.map(renderMemberCard).join("")}</div>
      </div>`
    : "";

  const browseSwitcher = opts.showSuperpowers
    ? `<div class="ontology-flow-switch ontology-picker-browse-switch" role="group" aria-label="Browse technologies by">
        <button type="button" class="ontology-flow-btn${browseMode === "heroes" ? " is-active" : ""}" data-action="set-tech-browse-mode" data-mode="heroes" aria-pressed="${browseMode === "heroes"}">6 Superpower Heroes</button>
        <button type="button" class="ontology-flow-btn${browseMode === "families" ? " is-active" : ""}" data-action="set-tech-browse-mode" data-mode="families" aria-pressed="${browseMode === "families"}">11 Tech Families</button>
      </div>`
    : "";

  return `<div class="ontology-modal-scrim ff-fullscreen-scrim" data-action="close-picker">
    <div id="ontology-tech-picker" class="ff-fullscreen-modal ontology-picker-modal" role="dialog" aria-modal="true" tabindex="-1" aria-label="Add an emerging technology">
      <header class="ff-fullscreen-head">
        <div class="ff-fullscreen-head-left">
          <div>
            <h3>Choose an emerging technology</h3>
            <p class="ontology-meta">${
              isProblemFirst
                ? "Pick an emTech to explore its capabilities &amp; curve. Frontier techs use town Budget or Goodwill only when committed to a Pathway."
                : "Pick an emTech to explore its capabilities, trend curve, and milestones."
            }</p>
          </div>
        </div>
        <div class="ff-fullscreen-head-right">
          <button type="button" class="btn btn-secondary btn-sm" data-action="tool-collection">🃏 Collector cards</button>
          ${hintToggleBtn}
          <button type="button" class="btn btn-primary btn-sm" data-action="close-tech-modal">Done → Back to 4-Lane View</button>
        </div>
      </header>
      <div class="ff-fullscreen-body">
        ${
          recommended.length
            ? `<section class="ontology-picker-group">
                <h4>Suggested for this place</h4>
                <div class="ontology-picker-grid">${recommended.map(renderMemberCard).join("")}</div>
              </section>`
            : ""
        }
        <section class="ontology-picker-group">
          <div class="ontology-picker-head-row">
            <h4>${browseMode === "heroes" ? "6 Atoms &amp; Bits Superpower Heroes" : "11 Emerging Technology Families"}</h4>
            ${browseSwitcher}
          </div>
          ${
            browseMode === "heroes"
              ? `<div class="ontology-picker-grid is-hero-domains">${heroGroups.map(renderHeroDomainCard).join("")}</div>${expandedHeroPanel}`
              : `<div class="ontology-picker-grid is-families">${families.map(renderFamilyCard).join("")}</div>${expandedPanel}`
          }
        </section>
      </div>
    </div>
  </div>`;
}

function renderRoadblockModal(ch, isTutorial) {
  const meta = challengerMeta(ch.angle);
  return `<div class="ontology-modal-scrim" data-action="close-roadblock-scrim">
    <div id="ontology-roadblock" class="ontology-roadblock-modal" role="dialog" aria-modal="true" tabindex="-1" data-dialog-screen="${escapeHtml(ch.id)}" aria-labelledby="roadblock-dialog-title">
      <div class="ontology-roadblock-banner">
        <img class="ontology-roadblock-portrait" src="${escapeHtml(meta.visual)}" alt="" />
        <div>
          <span class="ontology-crisis-role">Wire Roadblock · ${escapeHtml(meta.subtitle)}</span>
          <h3 id="roadblock-dialog-title">${escapeHtml(meta.label)} ${lampDot(ch.lamp, ch.answerPending)}</h3>
          <p class="ontology-roadblock-speech">${escapeHtml(ch.speech || "")}</p>
        </div>
      </div>
      ${ch.question && ch.question !== ch.speech ? `<p class="ontology-roadblock-question"><strong>Hard question:</strong> ${escapeHtml(ch.question)}</p>` : ""}
      ${ch.answerFeedback ? `<div class="ontology-roadblock-feedback is-${escapeHtml(ch.lamp || "red")}">${escapeHtml(ch.answerFeedback)}</div>` : ""}
      <p class="ontology-meta">Clear this roadblock <strong>either</strong> by closing this card and upgrading your Pathway in Lane 3 so it fixes the flaw, <strong>or</strong> by answering directly below:</p>
      ${ch.answerPending ? `<div class="ontology-busy-banner is-challenger" role="status"><span class="ontology-spinner" aria-hidden="true"></span> ${escapeHtml(meta.label)} is judging your defense…</div>` : ""}
      ${ch.drafting ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Co-inventor is drafting a defense reply…</div>` : ""}
      <label class="ontology-how-label">
        <span>Your defense (who acts, who pays, or what hard limit you respect)</span>
        <textarea class="ontology-textarea" data-role="roadblock-text" rows="3" maxlength="2000" placeholder="Name the concrete mechanism, steward, or safeguard…" ${ch.answerPending || ch.drafting ? "disabled" : ""}>${escapeHtml(ch.draft ?? ch.playerAnswer ?? "")}</textarea>
      </label>
      <div class="ontology-inline-actions">
        <button type="button" class="btn btn-primary btn-sm${ch.answerPending ? " is-busy" : ""}" data-action="roadblock-submit" data-challenger-id="${escapeHtml(ch.id)}" ${ch.answerPending || ch.drafting ? "disabled" : ""}>${ch.answerPending ? `<span class="ontology-spinner" aria-hidden="true"></span> Judging defense…` : "Submit defense"}</button>
        <button type="button" class="btn btn-secondary btn-sm${ch.drafting ? " is-busy" : ""}" data-action="roadblock-draft-ai" data-challenger-id="${escapeHtml(ch.id)}" ${ch.answerPending || ch.drafting ? "disabled" : ""}>${ch.drafting ? `<span class="ontology-spinner" aria-hidden="true"></span> Drafting…` : "✨ Draft reply"}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="wb-remix-roadblock" data-challenger-id="${escapeHtml(ch.id)}" ${ch.answerPending ? "disabled" : ""} title="Open SCAMPER in the Innovation Workbench preloaded with this roadblock">🔧 Remix in Workbench</button>
        ${isTutorial ? `<button type="button" class="btn btn-secondary btn-sm" data-action="roadblock-suggest" data-challenger-id="${escapeHtml(ch.id)}" ${ch.answerPending ? "disabled" : ""}>Fill tutorial reply →</button>` : ""}
        <button type="button" class="btn btn-ghost btn-sm" data-action="close-roadblock">Close &amp; edit board</button>
      </div>
    </div>
  </div>`;
}

function argumentTargetUnready(view, pathways, wb) {
  const kind = String(view?.argumentTargetKind || "pathway");
  const ideas = Array.isArray(wb?.ideas) ? wb.ideas : Array.isArray(wb?.drafts) ? wb.drafts : [];
  if (kind === "draft") {
    const draft = ideas.find((d) => d.id === view?.argumentTargetDraftId);
    if (!draft) return false;
    const err = String(draft.timingError || draft.effTimingError || "").trim();
    return Boolean(draft.timingPending || draft.effTimingPending || err);
  }
  if (kind === "ingredient") {
    const pw = (pathways || []).find((p) => p.id === view?.argumentTargetPathwayId);
    const ing = (pw?.ingredients || []).find((row) => row.id === view?.argumentTargetIngredientId);
    if (!ing) return false;
    const err = String(ing.timingError || ing.effTimingError || "").trim();
    return Boolean(ing.timingPending || ing.effTimingPending || err);
  }
  const pathwayId = view?.argumentTargetPathwayId;
  const pw = (pathways || []).find((p) => p.id === pathwayId) || pathways?.[0];
  if (!pw) return false;
  return Boolean(pw.timingPending || pw.timingError);
}

function renderArgumentModal(view, pathways, wb) {
  const kind = String(view?.argumentTargetKind || "pathway");
  const claim = view?.argumentClaim || "";
  const busy = Boolean(view?.argumentBusy);
  const unready = argumentTargetUnready(view, pathways, wb);
  const ideas = Array.isArray(wb?.ideas) ? wb.ideas : Array.isArray(wb?.drafts) ? wb.drafts : [];

  let intro =
    "Disagree with a timing or capability assessment? State a real-world demonstrated fact. An independent fact-check verifies the claim and attaches it to your Pathway.";
  let hiddenFields = "";
  let targetBlock = "";

  if (kind === "draft") {
    const draft = ideas.find((d) => d.id === view?.argumentTargetDraftId) || ideas[0] || null;
    const lvl = draft?.effTimingLevel || draft?.timingLevel || "yellow";
    const lvlLabel = lvl === "red" ? "Not feasible" : lvl === "green" ? "Feasible" : "Stretch";
    const reason = String(draft?.effTimingReason ?? draft?.timingReason ?? "").trim();
    intro =
      "Disagree with this feasibility assessment? State a real-world demonstrated fact. An independent fact-check verifies the claim and attaches it to this idea (and any Pathway it joins).";
    hiddenFields = `<input type="hidden" name="targetKind" value="draft" />
      <input type="hidden" name="draftId" value="${escapeHtml(draft?.id || "")}" />`;
    targetBlock = `<div class="ontology-arg-context is-${escapeHtml(lvl)}">
      <div class="ontology-arg-context-head">
        <span class="ontology-arg-context-label">Idea</span>
        <strong>${escapeHtml(draft?.title || "Selected idea")}</strong>
        <span class="ontology-arg-context-pill">${lampDot(lvl, false)} ${escapeHtml(lvlLabel)}</span>
      </div>
      ${reason ? `<p class="ontology-arg-context-reason">${escapeHtml(reason)}</p>` : ""}
    </div>`;
  } else if (kind === "ingredient") {
    const pw =
      pathways.find((p) => p.id === view?.argumentTargetPathwayId) || pathways[0] || null;
    const ing =
      (pw?.ingredients || []).find((r) => r.id === view?.argumentTargetIngredientId) ||
      pw?.ingredients?.[0] ||
      null;
    const lvl = ing?.effTimingLevel || ing?.timingLevel || "yellow";
    const lvlLabel = lvl === "red" ? "Not feasible" : lvl === "green" ? "Feasible" : "Stretch";
    const reason = String(ing?.effTimingReason ?? ing?.timingReason ?? "").trim();
    intro =
      "Disagree with this idea’s feasibility assessment? State a real-world demonstrated fact. An independent fact-check verifies the claim and attaches it to this idea and its Pathway.";
    hiddenFields = `<input type="hidden" name="targetKind" value="ingredient" />
      <input type="hidden" name="pathwayId" value="${escapeHtml(pw?.id || "")}" />
      <input type="hidden" name="ingredientId" value="${escapeHtml(ing?.id || "")}" />`;
    targetBlock = `<div class="ontology-arg-context is-${escapeHtml(lvl)}">
      <div class="ontology-arg-context-head">
        <span class="ontology-arg-context-label">Idea</span>
        <strong>${escapeHtml(ing?.title || pw?.title || "Selected idea")}</strong>
        <span class="ontology-arg-context-pill">${lampDot(lvl, false)} ${escapeHtml(lvlLabel)}</span>
      </div>
      ${reason ? `<p class="ontology-arg-context-reason">${escapeHtml(reason)}</p>` : ""}
    </div>`;
  } else {
    const explicitPw = pathways.find((p) => p.id === view?.argumentTargetPathwayId) || null;
    const targetPw = explicitPw || pathways[0] || null;
    const targetId = targetPw?.id || "";
    intro =
      "Disagree with a whole-pathway feasibility or crisis score? State a real-world demonstrated fact. An independent fact-check verifies the claim and attaches it to your Pathway.";
    hiddenFields = `<input type="hidden" name="targetKind" value="pathway" />`;
    if (explicitPw || pathways.length <= 1) {
      const lvl = targetPw?.timingLevel || "yellow";
      const reason = String(targetPw?.timingReason || "").trim();
      hiddenFields += `<input type="hidden" name="pathwayId" value="${escapeHtml(targetId)}" />`;
      targetBlock = `<div class="ontology-arg-context is-${escapeHtml(lvl)}">
        <div class="ontology-arg-context-head">
          <span class="ontology-arg-context-label">Pathway</span>
          <strong>${escapeHtml(targetPw?.title || "Pathway")}</strong>
        </div>
        ${reason ? `<p class="ontology-arg-context-reason">${escapeHtml(reason)}</p>` : ""}
      </div>`;
    } else {
      targetBlock = `<label class="ontology-how-label">
        <span>Attach to Pathway</span>
        <select name="pathwayId" class="ontology-select">
          ${pathways.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === targetId ? "selected" : ""}>${escapeHtml(p.title)}</option>`).join("")}
        </select>
      </label>`;
    }
  }

  return `<div class="ontology-modal-scrim" data-action="close-argument-scrim">
    <div id="ontology-argument" class="ontology-roadblock-modal" role="dialog" aria-modal="true" tabindex="-1" aria-label="Add factual case / proof">
      <header class="ontology-modal-head">
        <h3>⚖️ Add factual case / proof</h3>
        <button type="button" class="btn btn-ghost btn-sm" data-action="close-argument">Close</button>
      </header>
      <p class="ontology-meta">${escapeHtml(intro)}</p>
      <form data-action="submit-argument">
        ${hiddenFields}
        ${targetBlock}
        <label class="ontology-how-label">
          <span>Demonstrated real-world fact</span>
          <textarea name="claim" class="ontology-textarea" rows="3" maxlength="400" placeholder="e.g. Quantized 14B open-weight models already run at >15 tokens/sec on 16GB consumer laptops offline.">${escapeHtml(claim)}</textarea>
        </label>
        ${unready ? `<p class="ontology-meta">Wait for this feasibility check to finish before adding a case.</p>` : ""}
        <div class="ontology-inline-actions">
          <button type="submit" class="btn btn-primary btn-sm" ${busy || unready ? "disabled" : ""}>${busy ? "Fact-checking…" : "Fact-check & attach (1 Move)"}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="close-argument">Cancel</button>
        </div>
      </form>
    </div>
  </div>`;
}

/* ── Full-Screen Method-First Innovation Workbench (Zero Side Rails) ── */

function renderSeedSelector(wb) {
  const choices = wb.seedChoices || [];
  const seed = wb.remixSeed || null;
  const activeKey = seed
    ? seed.kind === "roadblock" && seed.pathwayId
      ? `pathway:${seed.pathwayId}`
      : `${seed.kind}:${seed.id}`
    : "";
  const previewText = String(seed?.howText || "").trim();
  const previewHtml = previewText
    ? `<p class="wb-seed-preview">${escapeHtml(previewText)}</p>`
    : "";
  if (!choices.length) {
    return `<div class="wb-seed-bar">
      <div class="wb-seed-bar-row"><span class="wb-seed-bar-label">Remixing:</span> <strong>${escapeHtml(seed?.title || "Concrete Idea")}</strong></div>
      ${previewHtml}
    </div>`;
  }
  return `<div class="wb-seed-bar">
    <label class="wb-seed-select-wrap">
      <span class="wb-seed-bar-label">Remixing:</span>
      <select class="ontology-trend-select wb-seed-select" data-action="wb-pick-seed">
        ${choices
          .map(
            (c) =>
              `<option value="${escapeHtml(c.key)}"${c.key === activeKey ? " selected" : ""}>${escapeHtml(c.label)}</option>`
          )
          .join("")}
      </select>
    </label>
    ${previewHtml}
  </div>`;
}

function renderAddTechPopover(wb) {
  const conv = wb?.convergence;
  if (!conv) return "";
  const isProblemFirst = wb?.boardFlow === "problem-first";
  const families = Array.isArray(conv.families) ? conv.families : [];
  const expandedFamId = wb?.convFamilyId || null;
  const activeTechId = wb?.activeTechId || null;

  const hintBtn = isProblemFirst
    ? `<button type="button" class="ontology-link-btn${wb?.showTechHints ? " is-on" : ""}" data-action="toggle-tech-hints" title="Toggle Quest-authored suggested tech highlights">${wb?.showTechHints ? "🙈 Hide hints" : "💡 Show tech hints"}</button>`
    : "";

  const renderTechChip = (t) => {
    const isSelected = Boolean(activeTechId && t.id === activeTechId);
    const cls = [
      "wb-conv-chip",
      t.inPlay ? "is-in-play" : "",
      t.recommended ? "is-rec" : "",
      isSelected ? "is-slot-a" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return `<button type="button" class="${cls}" data-action="wb-add-ideate-tech" data-tech-id="${escapeHtml(t.id)}" title="${escapeHtml(t.name)} — ${escapeHtml(t.summary)}">
      <span>${escapeHtml(t.icon ? `${t.icon} ` : "")}${escapeHtml(t.name)}</span>
    </button>`;
  };

  const famButtons = families
    .map((fam) => {
      if (!fam.isMulti && fam.members[0]) {
        return renderTechChip(fam.members[0]);
      }
      const isExpanded = expandedFamId === fam.id;
      const cls = [
        "wb-conv-chip",
        "is-family",
        fam.inPlay ? "is-in-play" : "",
        fam.recommended ? "is-rec" : "",
        fam.hasSelectedMember ? "is-slot-a" : "",
        isExpanded ? "is-expanded" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `<button type="button" class="${cls}" data-action="wb-conv-expand-family" data-family-id="${escapeHtml(fam.id)}" aria-expanded="${isExpanded ? "true" : "false"}">
        <span>${escapeHtml(fam.icon)} ${escapeHtml(fam.label)}</span>
        <span class="ff-conv-fam-count">${fam.members.length} ${isExpanded ? "▾" : "▸"}</span>
      </button>`;
    })
    .join("");

  const expandedFam = families.find((f) => f.isMulti && f.id === expandedFamId) || null;
  const subChips = expandedFam
    ? `<div class="ff-conv-subrow">
        <span class="ff-conv-subhead">${escapeHtml(expandedFam.icon)} ${escapeHtml(expandedFam.label)}:</span>
        <div class="wb-conv-chips">${expandedFam.members.map(renderTechChip).join("")}</div>
      </div>`
    : "";

  return `<section class="wb-conv-panel ff-conv-popover" aria-label="Add an emerging technology">
    <header class="wb-conv-panel-head">
      <div class="ff-conv-title">
        <strong>+ Add an emTech (11 Families)</strong>
        <span class="wb-conv-panel-sub">Pick an emerging tech to add to your board and invent with. Combine different emTech ideas in a Pathway for ⚡ Convergence.</span>
      </div>
      <div class="wb-conv-panel-actions">
        ${hintBtn}
        <button type="button" class="ontology-link-btn" data-action="wb-toggle-add-tech">Close ×</button>
      </div>
    </header>
    <div class="wb-conv-chips is-families">${famButtons}</div>
    ${subChips}
  </section>`;
}

function isDuplicateIdeaBody(title, howText) {
  const norm = (s) =>
    String(s || "")
      .trim()
      .replace(/[\s]+/g, " ")
      .replace(/[.…!?]+$/g, "")
      .toLowerCase();
  const a = norm(title);
  const b = norm(howText);
  return Boolean(a && b && a === b);
}

function renderPathwayPartnerHint(pw, wb) {
  const partners = wb?.pathwayPartnersById?.[pw?.id];
  if (!Array.isArray(partners) || !partners.length) return "";
  const chips = partners
    .map(
      (p) =>
        `<button type="button" class="wb-pw-pair-chip${p.inPlay ? " is-in-play" : ""}" data-action="wb-pair-pathway-tech" data-tech-id="${escapeHtml(p.id)}" data-pathway-id="${escapeHtml(pw.id)}" title="Switch to ${escapeHtml(p.name)} in Develop Ideas to invent a complementary idea for this Pathway">${p.icon ? `<span aria-hidden="true">${escapeHtml(p.icon)}</span> ` : ""}${escapeHtml(p.name)}${p.inPlay ? "" : " +"}</button>`
    )
    .join("");
  return `<div class="wb-pw-pair-hint">
    <span class="wb-pw-pair-label">⚡ Pair for Convergence — add an idea with:</span>
    <div class="wb-pw-pair-chips">${chips}</div>
  </div>`;
}

function renderWorkbenchIdeaCard(idea, wb, pathways = [], decisionsApiOnly = false) {
  const remixMenu = `<details class="ontology-pop-menu wb-draft-remix" data-menu="draft-remix">
    <summary class="ontology-link-btn">Remix ▾</summary>
    <div class="ontology-pop-list">
      <button type="button" data-action="wb-remix" data-source-kind="draft" data-source-id="${escapeHtml(idea.id)}" data-target-method="sit">📦 Into SIT</button>
      <button type="button" data-action="wb-remix" data-source-kind="draft" data-source-id="${escapeHtml(idea.id)}" data-target-method="scamper">🔧 Into SCAMPER</button>
    </div>
  </details>`;

  const artThumb = idea.artUrl
    ? `<img class="wb-idea-art" src="${escapeHtml(idea.artUrl)}" alt="" loading="lazy" draggable="false" />`
    : idea.artPending
      ? `<div class="wb-idea-thumb-shimmer" title="Visualizing idea…"><span>🎨</span></div>`
      : `<div class="wb-idea-thumb-fallback is-${escapeHtml(normalizeWorld(idea.world))}" aria-hidden="true">${worldIconSvg(idea.world)}</div>`;

  const metaBadges = [
    idea.hasSynergy ? `<span class="ontology-badge is-conv">⚡ ×1.25</span>` : "",
    idea.earlyForecast ? `<span class="ontology-early-pill">~${idea.earlyForecast}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const pwList = Array.isArray(pathways) ? pathways : [];
  const promoBlocked = Boolean(idea.promoteBlocked);
  const promoPending = Boolean(idea.promotePending);
  const promoTitle = escapeHtml(
    idea.promoteBlockedReason || "Red idea cannot enter a Pathway — discard & rewrite, Remix, Roll R&D, or Look Ahead."
  );
  let actionButtons = "";
  if (promoPending) {
    actionButtons = `<button type="button" class="wb-mint-idea-btn is-blocked" disabled title="Checking idea feasibility…">⏳ Checking…</button>`;
  } else if (promoBlocked) {
    const blockedLabel = idea.effTimingError
      ? "🚫 Blocked (Retry)"
      : idea.promoteFailed
        ? "🚫 Check failed"
        : "🚫 Blocked (Red)";
    actionButtons = `<button type="button" class="wb-mint-idea-btn is-blocked" disabled title="${promoTitle}">${blockedLabel}</button>`;
  } else if (pwList.length === 0) {
    actionButtons = `<button type="button" class="wb-mint-idea-btn" data-action="wb-start-pathway" data-idea-id="${escapeHtml(idea.id)}" title="Start a Pathway in Deliver with this idea">
      → Start Pathway
    </button>`;
  } else if (pwList.length === 1) {
    const pw = pwList[0];
    actionButtons = `<div class="wb-idea-actions">
      <button type="button" class="wb-mint-idea-btn" data-action="wb-add-to-pathway" data-idea-id="${escapeHtml(idea.id)}" data-pathway-id="${escapeHtml(pw.id)}" title="Add this idea into Pathway #1: ${escapeHtml(pw.title || "Pathway #1")}">
        + Add to Pathway #1
      </button>
      <button type="button" class="wb-new-pw-mini-btn" data-action="wb-start-pathway" data-idea-id="${escapeHtml(idea.id)}" title="Start a separate new Pathway with this idea">
        + New
      </button>
    </div>`;
  } else if (pwList.length <= 3) {
    const pwBtns = pwList
      .map(
        (pw, idx) =>
          `<button type="button" class="wb-mint-idea-btn is-pw-pick" data-action="wb-add-to-pathway" data-idea-id="${escapeHtml(idea.id)}" data-pathway-id="${escapeHtml(pw.id)}" title="Add this idea into Pathway #${idx + 1}: ${escapeHtml(pw.title || `Pathway #${idx + 1}`)}" aria-label="Add ${escapeHtml(idea.title)} to Pathway #${idx + 1}">+ Pathway #${idx + 1}</button>`
      )
      .join("");
    actionButtons = `<div class="wb-idea-actions">
      ${pwBtns}
      <button type="button" class="wb-new-pw-mini-btn" data-action="wb-start-pathway" data-idea-id="${escapeHtml(idea.id)}" title="Start a separate new Pathway with this idea">
        + New
      </button>
    </div>`;
  } else {
    const items = pwList
      .map(
        (pw, idx) =>
          `<button type="button" data-action="wb-add-to-pathway" data-idea-id="${escapeHtml(idea.id)}" data-pathway-id="${escapeHtml(pw.id)}">+ Pathway #${idx + 1} — ${escapeHtml(pw.title || "Pathway")}</button>`
      )
      .join("");
    actionButtons = `<div class="wb-idea-actions">
      <details class="ontology-pop-menu wb-add-pw-menu" data-menu="add-pw">
        <summary class="wb-mint-idea-btn">+ Add to Pathway ▾</summary>
        <div class="ontology-pop-list">${items}</div>
      </details>
      <button type="button" class="wb-new-pw-mini-btn" data-action="wb-start-pathway" data-idea-id="${escapeHtml(idea.id)}" title="Start a separate new Pathway with this idea">
        + New
      </button>
    </div>`;
  }

  const assessHtml = renderIdeaFeasibility(idea, { kind: "draft", decisionsApiOnly });
  const isPlainIdea = !idea.techId && (idea.techStatus === "plain" || idea.world === "plain");
  const techMeta = idea.techId ? TECHS.find((t) => t.id === idea.techId) : null;
  const techBadgeHtml = idea.techId
    ? `<span class="wb-idea-tech-badge">${techMeta?.icon || idea.techIcon ? `<span aria-hidden="true">${escapeHtml(techMeta?.icon || idea.techIcon)}</span> ` : ""}${escapeHtml(idea.techName || techMeta?.name || idea.techId)}</span>`
    : isPlainIdea
      ? `<span class="wb-idea-tech-badge is-plain">🛠️ Non-emTech</span>`
      : `<span class="wb-idea-tech-badge is-unbound">🧭 Unassigned</span>`;
  const ucTagsHtml =
    Array.isArray(idea.useCaseTitles) && idea.useCaseTitles.length
      ? `<div class="wb-idea-uc-tags">${idea.useCaseTitles
          .map((t) => `<span class="wb-idea-uc-tag">🎯 ${escapeHtml(t)}</span>`)
          .join("")}</div>`
      : "";
  const showHowBody = !isDuplicateIdeaBody(idea.title, idea.howText);

  return `<article class="wb-idea-card${!decisionsApiOnly && idea.artUrl ? " has-art" : ""}${promoBlocked && !promoPending ? " is-red-blocked" : ""}" data-wb-draft-id="${escapeHtml(idea.id)}" draggable="${promoBlocked ? "false" : "true"}">
    <header class="wb-draft-head">
      <span class="wb-lens-tag is-${escapeHtml(idea.method || "seed")}">${escapeHtml(idea.lensLabel || "Idea")}</span>
      ${techBadgeHtml}
      ${isPlainIdea ? "" : worldBadge(idea.world)}
      ${metaBadges}
      <button type="button" class="ontology-icon-btn is-remove" data-action="wb-delete-draft" data-draft-id="${escapeHtml(idea.id)}" aria-label="Delete idea ${escapeHtml(idea.title)}" title="Discard idea">×</button>
    </header>
    <div class="wb-idea-main">
      ${decisionsApiOnly ? "" : `<div class="wb-idea-thumb">${artThumb}</div>`}
      <div class="wb-idea-body">
        ${ucTagsHtml}
        <strong class="wb-draft-title">${escapeHtml(idea.title)}</strong>
        ${showHowBody ? `<p class="wb-draft-how">${escapeHtml(idea.howText)}</p>` : ""}
      </div>
    </div>
    ${assessHtml}
    <footer class="wb-draft-foot">
      <div class="wb-draft-meta">
        ${idea.eases ? `<span class="ontology-eases-tag">Aims at: ${escapeHtml(idea.eases)}</span>` : ""}
        ${remixMenu}
      </div>
      ${actionButtons}
    </footer>
  </article>`;
}

function renderWorkbenchPickerStep(wb, pathways) {
  const canRemix =
    wb.canRemix !== undefined
      ? Boolean(wb.canRemix)
      : (wb.ideas || wb.drafts || []).length > 0 || (pathways || []).length > 0;
  const cards = WORKBENCH_FLOWS.map((flow) => {
    const isRemixFlow = flow.id === "sit" || flow.id === "scamper";
    const locked = isRemixFlow && !canRemix;
    return `<button type="button" class="ff-method-card${wb.flow === flow.id && !locked ? " is-active" : ""}${locked ? " is-disabled" : ""}" data-action="wb-choose-flow" data-flow="${escapeHtml(flow.id)}"${locked ? ' disabled aria-disabled="true" title="Create a concrete Idea first to remix"' : ""}>
      <div class="ff-method-card-top">
        <span class="ff-method-icon" aria-hidden="true">${flow.icon}</span>
        <span class="ff-method-badge">${escapeHtml(flow.badge)}</span>
      </div>
      <h3 class="ff-method-title">${escapeHtml(flow.label)}</h3>
      <span class="ff-method-sub">${escapeHtml(flow.subtitle)}</span>
      <p class="ff-method-desc">${escapeHtml(flow.description)}</p>
      ${locked ? `<span class="ff-method-lock">🔒 Create a concrete Idea first to remix</span>` : ""}
    </button>`;
  }).join("");

  const existingJump = pathways.length
    ? `<div class="ff-method-footer">
        <button type="button" class="btn btn-secondary btn-sm" data-action="wb-set-step" data-step="deliver">
          Or inspect &amp; score existing Pathways (${pathways.length}) →
        </button>
      </div>`
    : "";

  return `<div class="ff-wb-screen is-picker">
    <div class="ff-wb-intro">
      <h3>How do you want to invent?</h3>
      <p class="ontology-meta">Pick one method — we’ll show only the steps you need for that way of thinking.</p>
    </div>
    <div class="ff-method-grid">${cards}</div>
    ${existingJump}
  </div>`;
}

function renderWorkbenchDiscoverStep(wb, decisionsApiOnly = false) {
  const cluesHtml = (wb.discoveryClues || [])
    .map(
      (clue) => `<div class="wb-clue-card${clue.selected ? " is-selected" : ""}">
        <button type="button" class="wb-clue-main" data-action="wb-toggle-clue" data-clue-id="${escapeHtml(clue.id)}" aria-pressed="${clue.selected ? "true" : "false"}">
          <div class="wb-clue-head">
            <span class="wb-clue-badge">${escapeHtml(clue.badge || "Clue")}</span>
            <span class="wb-clue-check" aria-hidden="true">${clue.selected ? "✓ Pinned" : "+ Pin"}</span>
          </div>
          <strong class="wb-clue-title">${escapeHtml(clue.title)}</strong>
          <p class="wb-clue-detail">${escapeHtml(clue.detail)}</p>
        </button>
        ${clue.removable ? `<button type="button" class="ontology-icon-btn is-remove wb-clue-del" data-action="wb-remove-clue" data-clue-id="${escapeHtml(clue.id)}" title="Remove insight" aria-label="Remove insight">×</button>` : ""}
      </div>`
    )
    .join("");

  const discoverBusy = Boolean(wb.busy && wb.busyKind === "discover");

  return `<div class="ff-wb-screen is-discover">
    <div class="ff-wb-intro">
      <h3>◇ 1 · Discover — Unpack ground tensions</h3>
      <p class="ontology-meta">Explore what is actually breaking down before jumping to gadgets. Pin the tensions that matter most or add your own field observation.</p>
    </div>
    <div class="wb-clue-list is-grid">${cluesHtml}</div>
    ${discoverBusy ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Unpacking hidden ground tensions…</div>` : ""}
    <div class="wb-prompt-box wb-discover-composer">
      <label class="wb-field-label" for="wb-discovery-input">What else is scarce, broken, or overlooked in this place?</label>
      <input id="wb-discovery-input" type="text" class="wb-scarcity-input" data-role="wb-discovery-input" maxlength="240" value="${escapeHtml(wb.discoveryInput || "")}" placeholder="e.g. Cargo must cross cut-off terrain where there are no all-season roads…" />
      <div class="wb-prompt-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="wb-add-insight">+ Add Insight</button>
        ${
          decisionsApiOnly
            ? ""
            : `<span class="wb-actions-sep"></span>
        <button type="button" class="btn btn-secondary btn-sm${discoverBusy ? " is-busy" : ""}" data-action="wb-deal-discover-ai" ${wb.busy ? "disabled" : ""}>
          ${discoverBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Unpacking…` : "✨ Unpack Hidden Tensions (AI)"}
        </button>`
        }
      </div>
    </div>
    <div class="ff-wb-step-foot">
      <span></span>
      <button type="button" class="btn btn-primary" data-action="wb-set-step" data-step="define">Next: Define "How Might We…" →</button>
    </div>
  </div>`;
}

function renderWorkbenchDefineStep(wb, decisionsApiOnly = false) {
  const defineBusy = Boolean(wb.busy && wb.busyKind === "define");
  const activeBrief = String(wb.hmwBrief || "").trim();
  const hmwList = wb.hmwCandidates || [];
  const hmwCardsHtml = hmwList.length
    ? hmwList
        .map((item) => {
          const isChosen =
            Boolean(activeBrief) &&
            activeBrief.toLowerCase() === String(item.howText || "").trim().toLowerCase();
          return `<div class="wb-hmw-card${isChosen ? " is-on" : ""}">
            <button type="button" class="wb-hmw-option${isChosen ? " is-on" : ""}" data-action="wb-pick-hmw" data-hmw="${escapeHtml(item.howText)}" aria-pressed="${isChosen ? "true" : "false"}">
              <div class="wb-hmw-head">
                <span class="wb-hmw-tag">${escapeHtml(item.tag || "How Might We")}</span>
                <span class="wb-hmw-check" aria-hidden="true">${isChosen ? "✓ Selected" : "+ Select"}</span>
              </div>
              <p class="wb-hmw-text">${escapeHtml(item.howText)}</p>
            </button>
            <button type="button" class="ontology-icon-btn is-remove wb-hmw-del" data-action="wb-remove-hmw" data-hmw-id="${escapeHtml(item.id || "")}" data-hmw="${escapeHtml(item.howText)}" title="Remove problem frame" aria-label="Remove problem frame">×</button>
          </div>`;
        })
        .join("")
    : `<div class="wb-empty-bench wb-hmw-empty">
        <p>No suggested problem frames left — write your own brief below, click <strong>✨ Draft HMW Options (AI)</strong>${wb.dismissedHmwCount > 0 ? `, or <button type="button" class="ontology-link-btn" data-action="wb-restore-hmw">Restore defaults</button>` : ""}.</p>
      </div>`;

  return `<div class="ff-wb-screen is-define">
    <div class="ff-wb-intro">
      <h3>◆ 2 · Define — Frame "How Might We…"</h3>
      <p class="ontology-meta">Converge your pinned tensions into one sharp question naming who, desired outcome, and constraint.</p>
    </div>
    <div class="wb-bench-head">
      <span>Suggested Problem Frames</span>
      ${
        decisionsApiOnly
          ? ""
          : `<button type="button" class="ontology-link-btn wb-hmw-ai-btn${defineBusy ? " is-busy" : ""}" data-action="wb-deal-hmw-ai" ${wb.busy ? "disabled" : ""}>
        ${defineBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Drafting…` : "✨ Draft HMW Options (AI)"}
      </button>`
      }
    </div>
    ${defineBusy ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Drafting "How Might We…" problem frames…</div>` : ""}
    <div class="wb-hmw-list">${hmwCardsHtml}</div>
    <div class="wb-define-box">
      <div class="wb-define-box-head">
        <label class="wb-field-label" for="wb-hmw-textarea">◆ Your Defined Design Brief ("How Might We…")</label>
        ${wb.hmwBrief ? `<button type="button" class="ontology-link-btn is-dismiss" data-action="wb-clear-hmw">Clear</button>` : ""}
      </div>
      <textarea id="wb-hmw-textarea" class="ontology-textarea wb-hmw-textarea" data-role="wb-hmw-input" rows="3" maxlength="280" placeholder="Click a suggested frame above or write your own: How might we help…">${escapeHtml(wb.hmwBrief || "")}</textarea>
    </div>
    <div class="ff-wb-step-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-action="wb-set-step" data-step="discover">← Back to Discover</button>
      <div class="ff-wb-step-foot-right">
        <button type="button" class="btn btn-ghost btn-sm" data-action="wb-set-step" data-step="ideate">Skip to Ideas →</button>
        <button type="button" class="btn btn-primary wb-lock-hmw-btn" data-action="wb-lock-hmw">◆ Lock Brief &amp; Develop Ideas →</button>
      </div>
    </div>
  </div>`;
}

function renderWorkbenchIdeateStep(view, wb, useCases, pathways, selected) {
  const ideasBusy = Boolean(wb.busy && (!wb.busyKind || wb.busyKind === "ideas"));
  const activeFlow = wb.flow === "sit" || wb.flow === "scamper" ? wb.flow : wb.flow === "double-diamond" ? "double-diamond" : "quick";
  const isProblemFirst = view.boardFlow === "problem-first";
  const activeTechId = wb?.activeTechId || null;
  const counts = wb?.ideaCounts || { total: 0, countByTech: {}, plainCount: 0, unboundCount: 0 };
  const techUseCases =
    wb.method === "seed"
      ? useCases.filter((u) => (activeTechId ? u.techId === activeTechId : !u.techId))
      : [];
  const pickedUcs = techUseCases.filter((u) => selected.has(u.id));
  const canAddTech = wb.method === "seed";

  let methodControlsHtml = "";
  let aiDealBtns = "";

  if (wb.method === "sit") {
    const seedSelect = renderSeedSelector(wb);
    const quads = wb.sitLenses
      .map(
        (lens) => `<button type="button" class="wb-sit-card${wb.sitLens === lens.id ? " is-on" : ""}" data-action="wb-sit-select" data-lens="${escapeHtml(lens.id)}">
          <div class="wb-sit-top">
            <span class="wb-sit-sym" aria-hidden="true">${escapeHtml(lens.symbol)}</span>
            <strong>${escapeHtml(lens.label)}</strong>
          </div>
          <span class="wb-sit-short">${escapeHtml(lens.short)}</span>
        </button>`
      )
      .join("");
    methodControlsHtml = `<div class="wb-method-panel is-sit">
      ${seedSelect}
      <div class="wb-sit-grid" role="radiogroup" aria-label="SIT closed-world lenses">${quads}</div>
    </div>`;
    aiDealBtns = `<button type="button" class="btn btn-secondary btn-sm${ideasBusy ? " is-busy" : ""}" data-action="wb-deal-ai" data-scope="focused" ${wb.busy ? "disabled" : ""}>
      ${ideasBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Dealing…` : "✨ Deal 1 SIT Idea (AI)"}
    </button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="wb-deal-ai" data-scope="all" ${wb.busy ? "disabled" : ""} title="Generate one idea for each of the 4 closed-world SIT lenses">✨ All 4</button>`;
  } else if (wb.method === "scamper") {
    const seedSelect = renderSeedSelector(wb);
    const chosenSet = new Set(wb.scamperLetters || []);
    const recommendedSet = new Set(wb.challengerGuide?.scamper || []);
    const rbBanner =
      wb.remixSeed?.challengerAngle
        ? (() => {
            const meta = challengerMeta(wb.remixSeed.challengerAngle);
            return `<div class="wb-challenger-banner">
              <img src="${escapeHtml(meta.visual)}" alt="" draggable="false" />
              <div>
                <strong>🛑 Unblocking ${escapeHtml(meta.label)}</strong>
                <p>${escapeHtml(wb.remixSeed.challengerQuestion || wb.challengerGuide?.note || "")}</p>
              </div>
            </div>`;
          })()
        : "";
    const pills = wb.scamperLenses
      .map((l) => {
        const on = chosenSet.has(l.id);
        const rec = recommendedSet.has(l.id);
        return `<button type="button" class="wb-scamper-pill${on ? " is-on" : ""}${rec ? " is-rec" : ""}" data-action="wb-scamper-toggle" data-letter="${escapeHtml(l.id)}" title="${escapeHtml(l.label)}: ${escapeHtml(l.hint)}">
          <span class="wb-scamper-letter">${escapeHtml(l.letter)}</span>
          <span class="wb-scamper-name">${escapeHtml(l.label)}</span>
        </button>`;
      })
      .join("");
    methodControlsHtml = `<div class="wb-method-panel is-scamper">
      ${rbBanner}
      ${seedSelect}
      <div class="wb-scamper-head">
        <span>Toggle 1–3 remix lenses:</span>
        <button type="button" class="ontology-link-btn" data-action="wb-scamper-top3" title="Auto-select the 3 strongest SCAMPER lenses for this seed">🎯 Pick Top 3</button>
      </div>
      <div class="wb-scamper-bar">${pills}</div>
    </div>`;
    const n = (wb.scamperLetters || []).length || 1;
    aiDealBtns = `<button type="button" class="btn btn-secondary btn-sm${ideasBusy ? " is-busy" : ""}" data-action="wb-deal-ai" data-scope="focused" ${wb.busy ? "disabled" : ""}>
      ${ideasBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Dealing…` : `✨ Deal ${n} SCAMPER ${n === 1 ? "Idea" : "Ideas"} (AI)`}
    </button>`;
  } else {
    const tracks = Array.isArray(view?.tracks) ? view.tracks : [];
    const trackMap = new Map(tracks.map((t) => [t.techId, t]));
    const ideateTechChips = [
      ...tracks.map((t) => ({ id: t.techId, name: t.name || t.techId, icon: t.icon || "" })),
      ...(activeTechId && !trackMap.has(activeTechId)
        ? (() => {
            const meta = TECHS.find((t) => t.id === activeTechId);
            return meta ? [{ id: meta.id, name: meta.name, icon: meta.icon || "" }] : [];
          })()
        : []),
    ];
    const unboundChip = isProblemFirst
      ? `<button type="button" class="wb-seed-tech-chip${!activeTechId ? " is-on" : ""}" data-action="wb-toggle-ideate-tech" data-tech-id="__unbound__" aria-pressed="${!activeTechId ? "true" : "false"}" title="Brainstorm problem-first ideas without choosing an emTech yet"><span class="wb-seed-uc-icon" aria-hidden="true">🧭</span>Unassigned / Pick later${counts.unboundCount > 0 ? `<span class="wb-chip-count">${counts.unboundCount}</span>` : ""}</button>`
      : "";
    const techChipsHtml = ideateTechChips
      .map((t) => {
        const isOn = activeTechId === t.id;
        const c = counts.countByTech?.[t.id] || 0;
        return `<button type="button" class="wb-seed-tech-chip${isOn ? " is-on" : ""}" data-action="wb-toggle-ideate-tech" data-tech-id="${escapeHtml(t.id)}" aria-pressed="${isOn ? "true" : "false"}" title="Invent with ${escapeHtml(t.name)} and filter ideas below">${t.icon ? `<span class="wb-seed-uc-icon" aria-hidden="true">${escapeHtml(t.icon)}</span>` : ""}${escapeHtml(t.name)}${c > 0 ? `<span class="wb-chip-count">${c}</span>` : ""}</button>`;
      })
      .join("");
    const addTechChip = `<button type="button" class="wb-seed-tech-chip is-add-tech${wb.addTechOpen ? " is-on" : ""}" data-action="wb-toggle-add-tech" aria-expanded="${wb.addTechOpen ? "true" : "false"}" title="Add another emTech from the catalog">+ Add emTech</button>`;
    const techStrip = `<div class="wb-seed-ucs wb-seed-techs"><span class="wb-seed-ucs-label">Using emTech:</span>${unboundChip}${techChipsHtml}${addTechChip}</div>`;
    const ucSubrow = techUseCases.length
      ? `<div class="wb-seed-ucs wb-seed-uc-subrow"><span class="wb-seed-ucs-label">Use case <span class="wb-opt-hint">(optional)</span>:</span>${techUseCases
          .map((u) => {
            const on = selected.has(u.id);
            return `<button type="button" class="wb-seed-uc-btn${on ? " is-on" : ""}" data-action="wb-toggle-ideate-uc" data-id="${escapeHtml(u.id)}" aria-pressed="${on ? "true" : "false"}" title="${on ? "Click to stop scoping to this use case" : "Click to focus your idea on this use case"}"><span class="wb-seed-uc-icon" aria-hidden="true">${escapeHtml(useCaseTechEmoji(u))}</span>${escapeHtml(u.title)}${on ? `<span class="wb-seed-uc-check" aria-hidden="true">✓</span>` : ""}</button>`;
          })
          .join("")}</div>`
      : "";
    methodControlsHtml = `<div class="wb-method-panel is-seed ff-seed-bar is-stacked">
      ${techStrip}
      ${ucSubrow}
    </div>`;
    aiDealBtns = `<button type="button" class="btn btn-secondary btn-sm${ideasBusy ? " is-busy" : ""}" data-action="wb-deal-ai" data-scope="focused" ${wb.busy ? "disabled" : ""}>
      ${ideasBusy ? `<span class="ontology-spinner" aria-hidden="true"></span> Dealing…` : "✨ Deal 3 Ideas (AI)"}
    </button>`;
  }

  if (view?.decisionsApiOnly) aiDealBtns = "";
  const addTechPopover =
    canAddTech && wb.addTechOpen ? renderAddTechPopover(wb) : "";

  const hasBrief = Boolean(String(wb.hmwBrief || "").trim());
  const hmwBanner =
    activeFlow === "double-diamond"
      ? hasBrief
        ? `<div class="wb-hmw-banner is-locked">
            <span class="wb-hmw-banner-kicker">◆ Design Brief</span>
            <strong class="wb-hmw-banner-text">${escapeHtml(wb.hmwBrief)}</strong>
            <button type="button" class="ontology-link-btn" data-action="wb-set-step" data-step="define">✎ Reframe</button>
          </div>`
        : `<div class="wb-hmw-banner is-empty">
            <span>◇ Want sharper ideas? Frame a <strong>How Might We…</strong> brief in Define.</span>
            <button type="button" class="ontology-link-btn" data-action="wb-set-step" data-step="define">← Open Define</button>
          </div>`
      : "";

  const noAiImages = Boolean(view?.decisionsApiOnly);
  const allIdeas = wb.ideas || wb.drafts || [];
  const totalIdeaCount = allIdeas.length;
  const visibleIdeas = Array.isArray(wb.visibleIdeas) ? wb.visibleIdeas : allIdeas;
  const visibleCount = visibleIdeas.length;
  const activeFilter = wb.ideasFilter || "active";
  const filterTechId = wb.filterTechId || null;
  const filterTechMeta = filterTechId ? TECHS.find((t) => t.id === filterTechId) : null;
  const activeFilterCount = filterTechId
    ? counts.countByTech?.[filterTechId] || 0
    : counts.unboundCount || 0;
  const activeFilterLabel = filterTechMeta
    ? `${filterTechMeta.icon ? `${filterTechMeta.icon} ` : ""}${filterTechMeta.name}`
    : "🧭 Unassigned";

  const filterPillsHtml =
    totalIdeaCount > 0 || filterTechMeta
      ? `<div class="wb-ideas-filter-pills" role="tablist" aria-label="Filter ideas">
          ${
            filterTechMeta || counts.unboundCount > 0
              ? `<button type="button" class="wb-filter-pill${activeFilter === "active" ? " is-on" : ""}" data-action="wb-set-ideas-filter" data-filter="active" role="tab" aria-selected="${activeFilter === "active" ? "true" : "false"}">${escapeHtml(activeFilterLabel)} (${activeFilterCount})</button>`
              : ""
          }
          ${
            counts.plainCount > 0
              ? `<button type="button" class="wb-filter-pill${activeFilter === "plain" ? " is-on" : ""}" data-action="wb-set-ideas-filter" data-filter="plain" role="tab" aria-selected="${activeFilter === "plain" ? "true" : "false"}">🛠️ Non-emTech (${counts.plainCount})</button>`
              : ""
          }
          ${
            filterTechMeta && counts.unboundCount > 0
              ? `<button type="button" class="wb-filter-pill${activeFilter === "unbound" ? " is-on" : ""}" data-action="wb-set-ideas-filter" data-filter="unbound" role="tab" aria-selected="${activeFilter === "unbound" ? "true" : "false"}">🧭 Unassigned (${counts.unboundCount})</button>`
              : ""
          }
          <button type="button" class="wb-filter-pill${activeFilter === "all" ? " is-on" : ""}" data-action="wb-set-ideas-filter" data-filter="all" role="tab" aria-selected="${activeFilter === "all" ? "true" : "false"}">All (${totalIdeaCount})</button>
        </div>`
      : "";

  const ideasHtml = visibleCount
    ? visibleIdeas.map((idea) => renderWorkbenchIdeaCard(idea, wb, pathways, noAiImages)).join("")
    : totalIdeaCount > 0
      ? `<div class="wb-empty-bench">
          <p><strong>No ${escapeHtml(activeFilter === "plain" ? "Non-emTech" : activeFilterLabel)} ideas yet</strong> — write one above, or <button type="button" class="ontology-link-btn" data-action="wb-set-ideas-filter" data-filter="all">show all ${totalIdeaCount} saved ${totalIdeaCount === 1 ? "idea" : "ideas"}</button>.</p>
        </div>`
      : pathways.length > 0
        ? `<div class="wb-empty-bench">
            <p><strong>All ideas moved into your ${pathways.length === 1 ? "Pathway" : "Pathways"} below</strong> — ${noAiImages ? "write more ideas above" : "write or deal more ideas above"}, or click <strong>Deliver &amp; Score →</strong>.</p>
          </div>`
        : `<div class="wb-empty-bench">
            <p><strong>No ideas yet</strong> — ${noAiImages ? "write your own idea above to get started." : "write your own above or click <strong>✨ Deal Ideas (AI)</strong>."}</p>
          </div>`;

  const clearBtnLabel =
    activeFilter === "all"
      ? `Clear all (${totalIdeaCount})`
      : `Clear shown (${visibleCount})`;

  const lastAdded = wb.lastAdded || null;
  const lastAddedPwIdx = lastAdded
    ? pathways.findIndex((p) => p.id === lastAdded.pathwayId)
    : -1;
  const addedBanner =
    lastAdded && lastAddedPwIdx >= 0
      ? `<div class="ff-ideate-added-banner" role="status" aria-live="polite">
          <span>✓ Added <strong>${escapeHtml(lastAdded.title)}</strong> to <strong>Pathway #${lastAddedPwIdx + 1}</strong></span>
          <button type="button" class="ontology-link-btn" data-action="open-pathway-detail" data-pathway-id="${escapeHtml(lastAdded.pathwayId)}">Inspect in Deliver →</button>
        </div>`
      : "";

  const pathwaysTrayHtml = pathways.length
    ? `<section class="ff-ideate-pathways" aria-label="In Your Pathways">
        ${addedBanner}
        <div class="ff-ideate-pathways-head">
          <strong>In Your Pathways (${pathways.length})</strong>
          <span class="ontology-meta">Ideas move here when added — click ↩ to pull any idea back to Ideas.</span>
        </div>
        <div class="ff-ideate-pw-list">
          ${pathways
            .map((pw, idx) => {
              const isHighlighted = Boolean(lastAdded && lastAdded.pathwayId === pw.id);
              const ings = pw.ingredients || [];
              const chipsHtml = ings
                .map(
                  (ing) => `<span class="ff-ideate-ing-chip">
                    ${!noAiImages && ing.artUrl ? `<img class="ff-ideate-ing-thumb" src="${escapeHtml(ing.artUrl)}" alt="" />` : worldDot(ing.world)}
                    <span class="ff-ideate-ing-title">${escapeHtml(ing.title)}</span>
                    <button type="button" class="wb-inv-return-btn" data-action="wb-return-ingredient" data-pathway-id="${escapeHtml(pw.id)}" data-ingredient-id="${escapeHtml(ing.id)}" title="Return to Ideas" aria-label="Return ${escapeHtml(ing.title)} to Ideas">↩</button>
                  </span>`
                )
                .join("");
              const convBadge =
                (pw.convergences || []).length > 0
                  ? `<span class="ontology-badge is-conv">⚡ Synergy</span>`
                  : "";
              const partnerHint = renderPathwayPartnerHint(pw, wb);
              return `<div class="ff-ideate-pw-row${isHighlighted ? " is-highlight" : ""}" data-drop="wb-fuse-pathway" data-pathway-id="${escapeHtml(pw.id)}">
                <div class="ff-ideate-pw-meta">
                  ${lampDot(timingLampLevel(pw), pw.timingPending || pw.scoring)}
                  <button type="button" class="ff-ideate-pw-jump" data-action="open-pathway-detail" data-pathway-id="${escapeHtml(pw.id)}">Pathway #${idx + 1}</button>
                  <span class="wb-pw-part-count">${ings.length} ${ings.length === 1 ? "idea" : "ideas"}</span>
                  ${convBadge}
                </div>
                <div class="ff-ideate-ing-chips">${chipsHtml}</div>
                ${partnerHint}
              </div>`;
            })
            .join("")}
        </div>
      </section>`
    : "";

  return `<div class="ff-wb-screen is-ideate">
    ${hmwBanner}
    ${methodControlsHtml}
    ${addTechPopover}
    <div class="wb-prompt-box">
      <p class="wb-prompt-q">${escapeHtml(wb.prompt?.question || "")}</p>
      ${wb.prompt?.hint ? `<p class="wb-prompt-hint">${escapeHtml(wb.prompt.hint)}</p>` : ""}
      <input type="text" class="wb-draft-title-input" data-role="wb-draft-title" maxlength="72" value="${escapeHtml(wb.draftTitle || "")}" placeholder="Specific idea name (optional)" />
      <textarea class="ontology-textarea wb-draft-textarea" data-role="wb-draft-text" rows="3" maxlength="1200" placeholder="${
        wb.method === "sit" || wb.method === "scamper"
          ? "Edit the remixed draft to explain the new HOW under this lens…"
          : pickedUcs.length > 0
            ? "Explain the HOW — turn the general use case into a concrete, specific example…"
            : activeTechId
              ? "Explain the HOW — describe a concrete way to apply this emTech here…"
              : "Explain the HOW — describe a concrete local idea…"
      }">${escapeHtml(wb.draftText || "")}</textarea>
      <div class="wb-prompt-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="wb-add-player-draft">+ Save Idea</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="wb-add-nonemtech-draft" title="Save what you wrote as an ordinary invention that needs no emerging tech (e.g. build more farms to feed people)">+ Non-emTech Invention</button>
        ${view?.coInventorSupported ? `<button type="button" class="btn btn-ghost btn-sm" data-action="ask-co-inventor" title="Open the AI Co-Inventor to brainstorm this lens">💬 Ask Co-Inventor</button>` : ""}
        <span class="wb-actions-sep"></span>
        ${aiDealBtns}
      </div>
    </div>
    ${ideasBusy ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Generating illustrated idea cards…</div>` : ""}
    <div class="wb-bench-head">
      <div class="wb-bench-head-left">
        <span>Ideas</span>
        ${filterPillsHtml}
      </div>
      ${visibleCount > 0 ? `<button type="button" class="ontology-link-btn is-dismiss" data-action="wb-clear-drafts" title="${activeFilter === "all" ? "Clear all saved ideas" : "Clear only the currently shown ideas"}">${escapeHtml(clearBtnLabel)}</button>` : ""}
    </div>
    <div class="wb-drafts-bench ff-ideas-grid" data-drop="wb-ideas-bench">${ideasHtml}</div>
    ${pathwaysTrayHtml}
    <div class="ff-wb-step-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-action="wb-set-step" data-step="${activeFlow === "double-diamond" ? "define" : "picker"}">← Back</button>
      <button type="button" class="btn btn-primary${pathways.length === 0 ? " is-disabled" : ""}" data-action="wb-set-step" data-step="deliver"${pathways.length === 0 ? ' disabled aria-disabled="true" title="Start at least one Pathway from an idea first"' : ""}>
        Deliver &amp; Score (${pathways.length} ${pathways.length === 1 ? "pathway" : "pathways"}) →
      </button>
    </div>
  </div>`;
}

function renderWorkbenchDeliverStep(view, wb, pathways, crises, wires, enforceWorlds) {
  const pwTabs = pathways
    .map((pw, idx) => {
      const isActive = pw.id === wb.targetPathwayId || (!wb.targetPathwayId && idx === 0);
      return `<button type="button" class="ff-pw-tab${isActive ? " is-active" : ""}" data-action="wb-select-pathway" data-pathway-id="${escapeHtml(pw.id)}">
        ${lampDot(timingLampLevel(pw), pw.timingPending || pw.scoring)}
        <span>Pathway #${idx + 1}: ${escapeHtml(pw.title)}</span>
      </button>`;
    })
    .join("");

  const activePw =
    pathways.find((p) => p.id === wb.targetPathwayId) || pathways[0] || null;

  if (!activePw) {
    return `<div class="ff-wb-screen is-deliver is-empty">
      <div class="wb-assemble-empty">
        <h3>No Pathways assembled yet</h3>
        <p class="ontology-meta">Generate or write ideas first, then click <strong>→ Start Pathway</strong> on an idea.</p>
        <button type="button" class="btn btn-primary" data-action="wb-set-step" data-step="ideate">← Go to Ideas</button>
      </div>
    </div>`;
  }

  const pwIndex = pathways.findIndex((p) => p.id === activePw.id);
  const pwNum = pwIndex + 1;
  const ings = activePw.ingredients || [];
  const multi = ings.length > 1;
  const convPairs = new Set(
    (activePw.convergences || []).flatMap((c) => {
      if (c.aId && c.bId) return [`${c.aId}|${c.bId}`, `${c.bId}|${c.aId}`];
      return [];
    })
  );
  const trackNameById = new Map(
    (view?.tracks || []).map((t) => [t.techId, t.name || t.techId])
  );

  const tilesHtml = ings
    .map((ing, idx) => {
      const nextIng = ings[idx + 1];
      const isConvLink = Boolean(nextIng && convPairs.has(`${ing.id}|${nextIng.id}`));
      const artContent = ing.artUrl
        ? `<img class="wb-inv-art" src="${escapeHtml(ing.artUrl)}" alt="${escapeHtml(ing.title)}" loading="lazy" draggable="false" />`
        : ing.artPending
          ? `<div class="wb-inv-shimmer" aria-label="Visualizing idea"><span>🎨 Painting…</span></div>`
          : `<div class="wb-inv-fallback is-${escapeHtml(normalizeWorld(ing.world))}">
              ${worldIconSvg(ing.world)}
              <span>${escapeHtml(ing.techId || "Non-emTech")}</span>
            </div>`;
      const techLabel = ing.techId
        ? trackNameById.get(ing.techId) || ing.techId
        : "Non-emTech";
      const worldMeta = WORLD_META[normalizeWorld(ing.world)] || WORLD_META.bits;

      const noArt = Boolean(view?.decisionsApiOnly);
      const ingAssessHtml = renderIdeaFeasibility(ing, {
        kind: "ingredient",
        pathwayId: activePw.id,
        decisionsApiOnly: noArt,
      });
      const tile = noArt
        ? `<div class="wb-inv-tile${multi ? " is-part" : " is-solo"} is-no-art" data-ingredient-id="${escapeHtml(ing.id)}">
        <div class="wb-inv-caption">
          <div class="wb-inv-caption-top">
            <span class="wb-inv-title-wrap">${worldDot(ing.world)} <strong class="wb-inv-title" title="${escapeHtml(ing.title)}">${escapeHtml(ing.title)}</strong></span>
            <button type="button" class="wb-inv-return-btn" data-action="wb-return-ingredient" data-pathway-id="${escapeHtml(activePw.id)}" data-ingredient-id="${escapeHtml(ing.id)}" title="Return to Ideas" aria-label="Return ${escapeHtml(ing.title)} to Ideas">↩</button>
          </div>
          <span class="wb-inv-meta">${escapeHtml(techLabel)} · ${escapeHtml(worldMeta.label)}</span>
          ${ingAssessHtml}
        </div>
      </div>`
        : `<div class="wb-inv-tile${multi ? " is-part" : " is-solo"}" data-ingredient-id="${escapeHtml(ing.id)}">
        <div class="wb-inv-art-box">
          ${artContent}
          <span class="wb-inv-world-overlay">${worldDot(ing.world)}</span>
        </div>
        <div class="wb-inv-caption">
          <div class="wb-inv-caption-top">
            <strong class="wb-inv-title" title="${escapeHtml(ing.title)}">${escapeHtml(ing.title)}</strong>
            <button type="button" class="wb-inv-return-btn" data-action="wb-return-ingredient" data-pathway-id="${escapeHtml(activePw.id)}" data-ingredient-id="${escapeHtml(ing.id)}" title="Return to Ideas" aria-label="Return ${escapeHtml(ing.title)} to Ideas">↩</button>
          </div>
          <span class="wb-inv-meta">${escapeHtml(techLabel)} · ${escapeHtml(worldMeta.label)}</span>
          ${ingAssessHtml}
        </div>
      </div>`;
      const connector = nextIng
        ? `<div class="wb-chain-link${isConvLink ? " is-conv" : ""}">${isConvLink ? "⚡" : "+"}</div>`
        : "";
      return tile + connector;
    })
    .join("");

  const timingBar = renderTimingAssessment(activePw);
  const convBadges = (activePw.convergences || [])
    .map(
      (row) =>
        `<span class="ontology-badge is-conv" title="${escapeHtml(row.reason || "")}">⚡ ${escapeHtml(row.title || "Synergy")} ×1.25</span>`
    )
    .join("");
  const convErrorBadge =
    !convBadges && activePw.convergenceError
      ? `<span class="ff-eval-tag is-error">⚠ ${escapeHtml(activePw.convergenceError)}</span> <button type="button" class="btn btn-ghost btn-sm" data-action="retry-convergence" data-pathway-id="${escapeHtml(activePw.id)}">↻ Retry</button>`
      : "";
  const rdBadge = activePw.rdBoost
    ? `<span class="ontology-badge is-rd">🧪 R&amp;D ${escapeHtml(activePw.rdBoost.factor)}×</span>`
    : "";
  const argBadges = (activePw.arguments || [])
    .map((a) => {
      const tone = a.pending ? "is-pending" : a.verdict === "accept" ? "is-accept" : "is-reject";
      const icon = a.pending ? "⏳" : a.verdict === "accept" ? "⚖️✓" : "⚖️✗";
      return `<span class="ontology-badge is-arg ${tone}" title="${escapeHtml(a.reason || a.claim)}">${icon} ${escapeHtml(a.claim.slice(0, 48))}${a.claim.length > 48 ? "…" : ""}</span>`;
    })
    .join("");

  const bridgeBlock =
    activePw.bridge && enforceWorlds
      ? `<div class="wb-visual-bridge-warn">
          <span class="ontology-badge is-bridge">⚠️ Missing Bridge</span>
          <button type="button" class="ontology-mini-btn wb-add-bridge-btn" data-action="wb-add-human-bridge" data-pathway-id="${escapeHtml(activePw.id)}">+ Non-emTech Bridge</button>
        </div>`
      : "";

  const proposedRows = ings
    .filter((ing) => ing.techStatus === "proposed" && ing.proposedTechId)
    .map(
      (ing) => `<div class="ontology-proposed-tech">
        <span class="ontology-proposed-copy">🔗 Needs <strong>${escapeHtml(ing.proposedTechName || ing.proposedTechId)}</strong>${ing.proposedCostLabel ? ` (${escapeHtml(ing.proposedCostLabel)})` : ""}</span>
        <button type="button" class="ontology-mini-btn is-accent" data-action="commit-proposed-tech" data-pathway-id="${escapeHtml(activePw.id)}" data-ingredient-id="${escapeHtml(ing.id)}">✓ Commit</button>
      </div>`
    )
    .join("");

  const isEditing = view?.editingPathwayId === activePw.id;
  const howTextClean = String(activePw.howText || "").trim();
  const scoringBanner = activePw.scoring
    ? `<div class="ontology-busy-banner" role="status" aria-live="polite"><span class="ontology-spinner" aria-hidden="true"></span> Scoring pathway against plugged crises…</div>`
    : "";

  const howControls = isEditing
    ? `<div class="ontology-edit-how wb-pw-edit-how">
        <div class="wb-pw-how-head"><span class="wb-pw-how-kicker">Pathway mechanism</span></div>
        <textarea class="ontology-textarea" data-role="pathway-how-input" data-pathway-id="${escapeHtml(activePw.id)}" rows="4" maxlength="4000" ${activePw.polishing ? "disabled" : ""}>${escapeHtml(activePw.howText || "")}</textarea>
        ${activePw.polishing ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Weaving mechanism with AI…</div>` : ""}
        <div class="ontology-inline-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="save-pathway-how" data-pathway-id="${escapeHtml(activePw.id)}" ${activePw.polishing ? "disabled" : ""}>Save</button>
          ${view?.decisionsApiOnly ? "" : `<button type="button" class="btn btn-secondary btn-sm${activePw.polishing ? " is-busy" : ""}" data-action="polish-how" data-pathway-id="${escapeHtml(activePw.id)}" ${activePw.polishing ? "disabled" : ""}>${activePw.polishing ? `<span class="ontology-spinner" aria-hidden="true"></span> Weaving…` : "✨ Polish (AI)"}</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-edit-how" ${activePw.polishing ? "disabled" : ""}>Cancel</button>
        </div>
      </div>`
    : `<div class="wb-pw-how-wrap">
        <div class="wb-pw-how-head">
          <span class="wb-pw-how-kicker">Pathway mechanism</span>
          ${activePw.hasCustomHow ? `<span class="wb-pw-how-edited">Edited</span>` : ""}
        </div>
        <p class="wb-pw-how${howTextClean ? "" : " is-empty"}">${escapeHtml(
          howTextClean || "No mechanism written yet — click Edit mechanism to describe how this pathway works."
        )}</p>
        ${activePw.polishing ? `<div class="ontology-busy-banner" role="status"><span class="ontology-spinner" aria-hidden="true"></span> Weaving ideas into one mechanism…</div>` : ""}
        <div class="wb-pw-how-tools">
          <button type="button" class="ontology-link-btn" data-action="edit-pathway-how" data-pathway-id="${escapeHtml(activePw.id)}" ${activePw.polishing ? "disabled" : ""}>✏️ Edit mechanism</button>
          ${!view?.decisionsApiOnly && multi ? `<button type="button" class="ontology-link-btn${activePw.polishing ? " is-busy" : ""}" data-action="polish-how" data-pathway-id="${escapeHtml(activePw.id)}" ${activePw.polishing ? "disabled" : ""}>${activePw.polishing ? `<span class="ontology-spinner" aria-hidden="true"></span> Weaving…` : "✨ Weave ideas together (AI)"}</button>` : ""}
        </div>
      </div>`;

  const crisisPills = crises
    .map((c) => {
      const wire = wires.find((w) => w.pathwayId === activePw.id && w.crisisId === c.id);
      if (wire) {
        const dStr = wire.pending ? "…" : signed(wire.delta);
        return `<button type="button" class="ff-crisis-target-pill is-wired is-${escapeHtml(wire.lamp || "red")}" data-action="unplug" data-wire-id="${escapeHtml(wire.id)}" title="Click to unplug from ${escapeHtml(c.name || c.role)}">
          ${lampDot(wire.lamp, wire.pending)}
          <span>✓ ${escapeHtml(c.name || c.role)}${dStr ? ` (${escapeHtml(dStr)})` : ""}</span>
        </button>`;
      }
      return `<button type="button" class="ff-crisis-target-pill${activePw.plugBlocked ? " is-blocked" : ""}" data-action="plug-pair" data-pathway-id="${escapeHtml(activePw.id)}" data-crisis-id="${escapeHtml(c.id)}" ${activePw.plugBlocked ? `disabled title="${escapeHtml(activePw.plugBlockedReason || "Fix whole-pathway feasibility before plugging in")}"` : `title="Plug this pathway into ${escapeHtml(c.name || c.role)}"`}>
        <span>+ Target ${escapeHtml(c.name || c.role)}</span>
      </button>`;
    })
    .join("");

  const wiredRows = wires
    .filter((w) => w.pathwayId === activePw.id)
    .map((w) => {
      const crisis = crises.find((c) => c.id === w.crisisId);
      const delta = wireEffect(w);
      const early = w.state === "early" ? `Too early (~${w.year || ""})` : "";
      const deltaCls = w.pending
        ? "is-pending"
        : w.delta <= -1
          ? "is-good"
          : w.delta > 0 || w.state === "early"
            ? "is-bad"
            : "is-flat";
      const roadblocks = (w.challengers || [])
        .map((ch) => {
          const meta = challengerMeta(ch.angle);
          return `<div class="ff-deliver-roadblock is-${escapeHtml(ch.lamp || "red")}">
            <div class="ff-deliver-rb-info">
              <img src="${escapeHtml(meta.visual)}" alt="" />
              <div>
                <strong>🛑 ${escapeHtml(meta.label)} ${lampDot(ch.lamp, ch.answerPending || ch.posePending)}</strong>
                <p>${escapeHtml(ch.question || ch.speech || "")}</p>
              </div>
            </div>
            <div class="ff-deliver-rb-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-action="open-roadblock" data-challenger-id="${escapeHtml(ch.id)}">${ch.lamp === "red" ? "Answer Roadblock" : "Review Answer"}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="wb-remix-roadblock" data-challenger-id="${escapeHtml(ch.id)}">🔧 Remix in SCAMPER</button>
            </div>
          </div>`;
        })
        .join("");
      return `<div class="ff-deliver-score-card is-${escapeHtml(w.lamp || "red")}" data-wire-id="${escapeHtml(w.id)}">
        <div class="ff-deliver-score-head">
          <div class="ff-deliver-score-title">
            ${lampDot(w.lamp, w.pending)}
            <strong>${escapeHtml(crisis?.name || crisis?.role || "Crisis")}</strong>
            ${crisis?.level != null ? `<span class="ontology-meter-tag">${crisis.level}/5</span>` : ""}
          </div>
          <div class="ff-deliver-score-meta">
            ${w.error ? `<button type="button" class="btn btn-ghost btn-sm" data-action="retry-score" data-pathway-id="${escapeHtml(w.pathwayId)}">↻ Retry</button>` : w.pending ? `<span class="ontology-delta-chip is-pending">Scoring…</span>` : delta ? `<span class="ontology-delta-chip ${deltaCls}">${escapeHtml(delta)}</span>` : ""}
            <button type="button" class="ontology-icon-btn is-remove" data-action="unplug" data-wire-id="${escapeHtml(w.id)}" title="Unplug from ${escapeHtml(crisis?.name || "crisis")}">×</button>
          </div>
        </div>
        <p class="ff-deliver-score-reason">${escapeHtml(w.pending ? "Evaluating how this pathway affects this crisis…" : wireReason(w) || early || "Connected.")}</p>
        ${roadblocks}
      </div>`;
    })
    .join("");

  const hasWholePathwayIssue =
    Boolean(activePw.isWholePathwayTiming) &&
    !activePw.timingPending &&
    !activePw.timingFailed &&
    !activePw.timingError &&
    activePw.timingLevel !== "green";
  const hasSettledCrisisScore = wires.some(
    (w) => w.pathwayId === activePw.id && !w.pending
  );
  const showPathwayArgBtn = hasWholePathwayIssue || hasSettledCrisisScore;


  const feasibilityNote = activePw.isWholePathwayTiming
    ? "Whole-pathway assessment of how these ideas work together as one system."
    : "Mirrors this idea’s feasibility until combined with another idea or edited.";
  return `<div class="ff-wb-screen is-deliver">
    <div class="ff-deliver-topbar">
      <div class="ff-pw-tabs" role="tablist" aria-label="Pathways">${pwTabs}</div>
      <div class="ff-deliver-top-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="wb-set-step" data-step="ideate">+ Add / Remix Ideas</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="wb-break-pathway" data-pathway-id="${escapeHtml(activePw.id)}">↩ Break apart</button>
      </div>
    </div>

    <div class="ff-deliver-card" data-pathway-id="${escapeHtml(activePw.id)}">
      <div class="wb-visual-pw-head">
        <div class="wb-pw-head-left">
          ${lampDot(timingLampLevel(activePw), activePw.timingPending || activePw.scoring)}
          <strong>Pathway #${pwNum}: ${escapeHtml(activePw.title)}</strong>
          <span class="wb-pw-part-count">${ings.length} ${ings.length === 1 ? "idea" : "ideas"}</span>
        </div>
        <div class="ff-deliver-remix-btns">
          <button type="button" class="ontology-pill-btn is-remix" data-action="wb-remix" data-source-kind="pathway" data-source-id="${escapeHtml(activePw.id)}" data-target-method="sit">📦 Remix SIT</button>
          <button type="button" class="ontology-pill-btn is-remix" data-action="wb-remix" data-source-kind="pathway" data-source-id="${escapeHtml(activePw.id)}" data-target-method="scamper">🔧 Remix SCAMPER</button>
        </div>
      </div>

      <div class="wb-visual-chain">${tilesHtml}</div>
      ${renderPathwayPartnerHint(activePw, wb)}
      ${proposedRows}
      ${bridgeBlock}
      ${howControls}
    </div>

    <div class="ff-deliver-grid">
      <section class="ff-deliver-panel" aria-label="Whole-pathway feasibility">
        <div class="ff-section-head">
          <h4>Pathway Feasibility</h4>
          <span class="ontology-meta">${escapeHtml(feasibilityNote)}</span>
        </div>
        ${timingBar}
        ${scoringBanner}
        ${convBadges || convErrorBadge || rdBadge || argBadges ? `<div class="ontology-badges">${convBadges}${convErrorBadge}${rdBadge}${argBadges}</div>` : ""}
        ${showPathwayArgBtn ? `<div class="ff-deliver-boost-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="tool-argument" data-pathway-id="${escapeHtml(activePw.id)}">⚖️ File fact-checked argument</button>
        </div>` : ""}
      </section>

      <section class="ff-deliver-panel" aria-label="Target crises and scoring">
        <div class="ff-section-head">
          <h4>Target Crises &amp; Scoring</h4>
          <span class="ontology-meta">Toggle which crises this pathway addresses.</span>
        </div>
        ${activePw.plugBlocked ? `<p class="ff-deliver-plug-blocked">${escapeHtml(activePw.plugBlockedReason || "Whole-pathway feasibility must be yellow or green to plug into crises.")}</p>` : ""}
        <div class="ff-crisis-targets">${crisisPills || `<span class="ontology-meta">No crises on board yet.</span>`}</div>
        <div class="ff-deliver-scores">
          ${wiredRows || `<p class="ontology-empty">${activePw.plugBlocked ? "Resolve pathway feasibility on the left to unlock crisis scoring." : "Tap a Crisis pill above to plug in and score this pathway."}</p>`}
        </div>
      </section>
    </div>

    <div class="ff-wb-step-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-action="wb-set-step" data-step="ideate">← Back to Ideas</button>
      <button type="button" class="btn btn-primary" data-action="toggle-workbench">Done → Back to 4-Lane View</button>
    </div>
  </div>`;
}

function renderWorkbenchModal(
  view,
  wb,
  tracks,
  useCases,
  pathways,
  crises,
  wires,
  selected
) {
  const step = wb.step || "picker";
  const flow = wb.flow || "picker";
  const flowMeta = WORKBENCH_FLOWS.find((f) => f.id === flow) || null;
  const steps = flowMeta ? stepsForWorkbenchFlow(flow) : [];

  const activeIdx = steps.findIndex((s) => s.id === step);
  const renderFacet = (s, idx, sideCls) => {
    const isActive = s.id === step;
    const isDone = activeIdx > idx;
    const isLocked = s.id === "deliver" && pathways.length === 0 && !isActive;
    const pts =
      sideCls === "is-diverge"
        ? "2,20 18,7 119,2 119,38 18,33"
        : "1,2 102,7 118,20 102,33 1,38";
    return `<button type="button" class="ff-dd-half ${sideCls}${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}${isLocked ? " is-disabled" : ""}" data-action="wb-set-step" data-step="${escapeHtml(s.id)}" role="tab" aria-selected="${isActive ? "true" : "false"}"${isLocked ? ' disabled aria-disabled="true" title="Start at least one Pathway from an idea first"' : ""}>
      <svg class="ff-dd-shape" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true"><polygon points="${pts}" /></svg>
      <span class="ff-dd-label">${escapeHtml(s.label)}</span>
    </button>`;
  };

  let stepperHtml = "";
  if (step === "picker") {
    stepperHtml = `<span class="ff-wb-step-label">Choose a Method</span>`;
  } else if (steps.length === 4) {
    stepperHtml = `<div class="ff-dd-stepper is-double" role="tablist" aria-label="Double Diamond phases">
      <div class="ff-dd-diamond is-problem" title="Diamond 1 · Problem Space">
        ${renderFacet(steps[0], 0, "is-diverge")}
        ${renderFacet(steps[1], 1, "is-converge")}
      </div>
      <span class="ff-dd-pinch" aria-hidden="true">◆</span>
      <div class="ff-dd-diamond is-solution" title="Diamond 2 · Solution Space">
        ${renderFacet(steps[2], 2, "is-diverge")}
        ${renderFacet(steps[3], 3, "is-converge")}
      </div>
    </div>`;
  } else {
    stepperHtml = `<div class="ff-dd-stepper is-single" role="tablist" aria-label="Workbench phases">
      <div class="ff-dd-diamond is-solution">
        ${steps[0] ? renderFacet(steps[0], 0, "is-diverge") : ""}
        ${steps[1] ? renderFacet(steps[1], 1, "is-converge") : ""}
      </div>
    </div>`;
  }

  let bodyHtml = "";
  if (step === "discover") {
    bodyHtml = renderWorkbenchDiscoverStep(wb, Boolean(view?.decisionsApiOnly));
  } else if (step === "define") {
    bodyHtml = renderWorkbenchDefineStep(wb, Boolean(view?.decisionsApiOnly));
  } else if (step === "ideate") {
    bodyHtml = renderWorkbenchIdeateStep(view, wb, useCases, pathways, selected);
  } else if (step === "deliver") {
    bodyHtml = renderWorkbenchDeliverStep(
      view,
      wb,
      pathways,
      crises,
      wires,
      view?.enforceWorlds !== false
    );
  } else {
    bodyHtml = renderWorkbenchPickerStep(wb, pathways);
  }

  return `<div class="ontology-modal-scrim ff-fullscreen-scrim">
    <section id="ontology-workbench-modal" class="ff-fullscreen-modal ff-workbench-modal" role="dialog" aria-modal="true" tabindex="-1" data-dialog-screen="${escapeHtml(flow)}:${escapeHtml(step)}" aria-label="Innovation Workbench">
      <header class="ff-fullscreen-head is-wb-head">
        <div class="ff-fullscreen-head-left">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-workbench" data-action="toggle-workbench" title="Return to the 4-lane view">← 4-Lane View</button>
          <div class="ff-wb-head-title">
            <strong>Workbench</strong>
            ${flowMeta && step !== "picker" ? `<span class="ff-wb-flow-pill">${flowMeta.icon} ${escapeHtml(flowMeta.label)}</span>` : ""}
          </div>
        </div>
        <div class="ff-fullscreen-head-center">
          ${stepperHtml}
        </div>
        <div class="ff-fullscreen-head-right">
          ${step !== "picker" ? `<button type="button" class="btn btn-ghost btn-sm" data-action="wb-set-step" data-step="picker">Switch method</button>` : ""}
          <button type="button" class="btn btn-ghost btn-sm ff-wb-close-btn" data-action="toggle-workbench" title="Close Workbench and return to the 4-lane view">Close ×</button>
        </div>
      </header>
      <div class="ff-fullscreen-body">${bodyHtml}</div>
    </section>
  </div>`;
}

/**
 * Measure live port positions inside `[data-lanes-stage]` and draw crisp,
 * scroll-accurate cubic Bezier wires across all 3 lane gaps (`1→2`, `2→3`, `3→4`),
 * plus position Challenger Roadblock tokens directly at wire midpoints.
 * When `opts.highlight` is provided, active causal-chain wires render in the
 * foreground SVG overlay while unrelated wires recede cleanly behind lanes.
 * No-op in headless Node tests.
 *
 * @param {HTMLElement|null} root
 * @param {{ wires?: object[], highlight?: object|null }} [opts]
 */
export function syncOntologyWireGeometry(root, opts = {}) {
  if (!root || typeof window === "undefined") return;
  const stage = root.querySelector?.("[data-lanes-stage]");
  const baseSvg = stage?.querySelector?.("svg.ontology-wires:not(.is-active-layer)");
  const activeSvg = stage?.querySelector?.("svg.ontology-wires.is-active-layer");
  if (!stage || !baseSvg || typeof stage.getBoundingClientRect !== "function") return;
  if (stage.classList?.contains("is-workbench-open")) {
    baseSvg.innerHTML = "";
    if (activeSvg) activeSvg.innerHTML = "";
    return;
  }

  const stageRect = stage.getBoundingClientRect();
  const w = Math.max(stage.scrollWidth || 0, Math.round(stageRect.width));
  const h = Math.max(stage.scrollHeight || 0, Math.round(stageRect.height));
  if (w < 40 || h < 40) return;

  for (const svg of [baseSvg, activeSvg]) {
    if (!svg) continue;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;
  }

  const centerOf = (el) => {
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return {
      x: r.left - stageRect.left + stage.scrollLeft + r.width / 2,
      y: r.top - stageRect.top + stage.scrollTop + r.height / 2,
    };
  };

  const bezier = (p1, p2) => {
    const diff = p2.x - p1.x;
    const span = Math.abs(diff);
    const dir = diff < 0 ? -1 : 1;
    const dx = (span >= 8 ? Math.max(18, Math.min(span * 0.42, 140)) : 16) * dir;
    return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${(p1.x + dx).toFixed(1)} ${p1.y.toFixed(1)}, ${(p2.x - dx).toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  };

  const highlight = opts.highlight || null;
  const basePaths = [];
  const activePaths = [];

  const pushPath = (markup, isHit) => {
    if (highlight && isHit && activeSvg) activePaths.push(markup);
    else basePaths.push(markup);
  };

  // Tier 1: Lane 1 Milestone (or Tech card for custom use cases) -> Lane 2 Use Case
  for (const ucPort of stage.querySelectorAll("[data-port-uc-in]")) {
    const msId = ucPort.getAttribute("data-from-ms");
    const techId = ucPort.getAttribute("data-from-tech");
    const ucId = ucPort.getAttribute("data-port-uc-in");
    if ((!msId && !techId) || !ucId) continue;
    const msPort = msId
      ? stage.querySelector(`[data-port-ms="${CSS?.escape ? CSS.escape(msId) : msId}"]`)
      : null;
    const p1 =
      (msPort ? centerOf(msPort) : null) ||
      (techId
        ? centerOf(
            stage.querySelector(`[data-port-tech="${CSS?.escape ? CSS.escape(techId) : techId}"]`)
          )
        : null);
    const p2 = centerOf(ucPort);
    if (!p1 || !p2) continue;
    const tone = ucPort.getAttribute("data-wire-tone") === "early" ? "early" : "solid";
    const dash = tone === "early" ? ` stroke-dasharray="6 5"` : "";
    const edgeKey = msId ? `${msId}->${ucId}` : `tech:${techId}->${ucId}`;
    const isHit = Boolean(highlight && highlight.tier1Edges?.has(edgeKey));
    const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";
    pushPath(
      `<path class="ontology-wire-path is-tier-1${hlCls}" data-wire-state="${tone}" d="${bezier(p1, p2)}"${dash} />`,
      isHit
    );
  }

  // Tier 2: Lane 2 Use Case -> Lane 3 Pathway, plus direct Lane 1 Tech -> Lane 3 Pathway
  // (when an ingredient was invented directly from a Tech or Convergence Canvas without a Lane 2 Use Case).
  for (const pwPort of stage.querySelectorAll("[data-port-pw-in]")) {
    const pwId = pwPort.getAttribute("data-port-pw-in");
    if (!pwId) continue;
    const p2 = centerOf(pwPort);
    if (!p2) continue;

    const ucCsv = pwPort.getAttribute("data-from-ucs") || "";
    for (const ucId of ucCsv.split(",").filter(Boolean)) {
      const ucOut = stage.querySelector(`[data-port-uc-out="${CSS?.escape ? CSS.escape(ucId) : ucId}"]`);
      const p1 = centerOf(ucOut);
      if (!p1) continue;
      const ucIn = stage.querySelector(`[data-port-uc-in="${CSS?.escape ? CSS.escape(ucId) : ucId}"]`);
      const tone = ucIn?.getAttribute("data-wire-tone") === "early" ? "early" : "link";
      const dash = tone === "early" ? ` stroke-dasharray="6 5"` : "";
      const isHit = Boolean(highlight && highlight.tier2Edges?.has(`${ucId}->${pwId}`));
      const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";
      pushPath(
        `<path class="ontology-wire-path is-tier-2${hlCls}" data-wire-state="${tone === "early" ? "early" : "solid"}" d="${bezier(p1, p2)}"${dash} />`,
        isHit
      );
    }

    const techCsv = pwPort.getAttribute("data-from-techs") || "";
    for (const techId of techCsv.split(",").filter(Boolean)) {
      const techOut = stage.querySelector(
        `[data-port-tech="${CSS?.escape ? CSS.escape(techId) : techId}"]`
      );
      const p1 = centerOf(techOut);
      if (!p1) continue;
      const isHit = Boolean(highlight && highlight.tier2Edges?.has(`tech:${techId}->${pwId}`));
      const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";
      const markup = `<path class="ontology-wire-path is-tier-2 is-direct-tech${hlCls}" data-wire-state="solid" data-from-tech="${escapeHtml(techId)}" data-to-pw="${escapeHtml(pwId)}" d="${bezier(p1, p2)}" />`;
      // When no chain highlight is active, draw direct Tech -> Pathway wires in the foreground
      // SVG layer so they stay visible across empty Lane 2 rather than hiding behind Lane 2's card surface.
      if ((!highlight || isHit) && activeSvg) activePaths.push(markup);
      else basePaths.push(markup);
    }
  }

  // Tier 2 (Workbench): Lane 2 Use Case -> Ideation Workbench card, and direct Lane 1 Tech -> Ideation Workbench card
  // for unassigned ideas waiting in the Workbench.
  for (const wbPort of stage.querySelectorAll("[data-port-wb-in]")) {
    const p2 = centerOf(wbPort);
    if (!p2) continue;

    const ucCsv = wbPort.getAttribute("data-from-ucs") || "";
    for (const ucId of ucCsv.split(",").filter(Boolean)) {
      const ucOut = stage.querySelector(`[data-port-uc-out="${CSS?.escape ? CSS.escape(ucId) : ucId}"]`);
      const p1 = centerOf(ucOut);
      if (!p1) continue;
      const isHit = Boolean(highlight && highlight.tier2Edges?.has(`${ucId}->workbench`));
      const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";
      pushPath(
        `<path class="ontology-wire-path is-tier-2 is-workbench-wire${hlCls}" data-wire-state="solid" data-from-uc="${escapeHtml(ucId)}" data-to-wb="workbench" d="${bezier(p1, p2)}" stroke-dasharray="5 4" />`,
        isHit
      );
    }

    const techCsv = wbPort.getAttribute("data-from-techs") || "";
    for (const techId of techCsv.split(",").filter(Boolean)) {
      const techOut = stage.querySelector(
        `[data-port-tech="${CSS?.escape ? CSS.escape(techId) : techId}"]`
      );
      const p1 = centerOf(techOut);
      if (!p1) continue;
      const isHit = Boolean(highlight && highlight.tier2Edges?.has(`tech:${techId}->workbench`));
      const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";
      const markup = `<path class="ontology-wire-path is-tier-2 is-direct-tech is-workbench-wire${hlCls}" data-wire-state="solid" data-from-tech="${escapeHtml(techId)}" data-to-wb="workbench" d="${bezier(p1, p2)}" stroke-dasharray="5 4" />`;
      if ((!highlight || isHit) && activeSvg) activePaths.push(markup);
      else basePaths.push(markup);
    }
  }

  // Tier 3: Lane 3 Pathway -> Lane 4 Crisis (+ midpoint tokens for Wire Roadblocks)
  const wires = Array.isArray(opts.wires) ? opts.wires : [];
  for (const wire of wires) {
    const escPw = CSS?.escape ? CSS.escape(wire.pathwayId) : wire.pathwayId;
    const escCr = CSS?.escape ? CSS.escape(wire.crisisId) : wire.crisisId;
    const p1 = centerOf(stage.querySelector(`[data-port-pw-out="${escPw}"]`));
    const p2 = centerOf(stage.querySelector(`[data-port-crisis-in="${escCr}"]`));
    if (!p1 || !p2) continue;
    const blocked = (wire.challengers || []).some((ch) => ch.lamp === "red");
    const stateAttr = wire.state === "early" ? "early" : "solid";
    const lampAttr =
      wire.state === "early"
        ? "early"
        : wire.pending || wire.summoning
          ? "pending"
          : blocked
            ? "blocked"
            : wire.lamp || "solid";
    const dash =
      wire.state === "early"
        ? ` stroke-dasharray="8 6"`
        : wire.pending || wire.summoning
          ? ` stroke-dasharray="10 6"`
          : "";
    const isHit = Boolean(highlight && highlight.wireIds?.has(wire.id));
    const hlCls = highlight ? (isHit ? " is-highlighted" : " is-dimmed") : "";

    if (blocked) {
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      pushPath(
        `<path class="ontology-wire-path is-tier-3${hlCls}" data-wire-id="${escapeHtml(wire.id)}" data-wire-state="${stateAttr}" data-wire-lamp="solid" d="${bezier(p1, mid)}" />`,
        isHit
      );
      pushPath(
        `<path class="ontology-wire-path is-tier-3 is-halted${hlCls}" data-wire-state="early" data-wire-lamp="blocked" d="${bezier(mid, p2)}" stroke-dasharray="5 6" />`,
        isHit
      );
    } else {
      pushPath(
        `<path class="ontology-wire-path is-tier-3${hlCls}" data-wire-id="${escapeHtml(wire.id)}" data-wire-state="${stateAttr}" data-wire-lamp="${escapeHtml(lampAttr)}" d="${bezier(p1, p2)}"${dash} />`,
        isHit
      );
    }

    const escWire = CSS?.escape ? CSS.escape(wire.id) : wire.id;
    const token = stage.querySelector(`[data-wire-token="${escWire}"]`);
    if (token) {
      token.style.left = `${((p1.x + p2.x) / 2).toFixed(1)}px`;
      token.style.top = `${((p1.y + p2.y) / 2).toFixed(1)}px`;
      token.style.opacity = "";
    }
  }

  baseSvg.innerHTML = basePaths.join("");
  if (activeSvg) activeSvg.innerHTML = activePaths.join("");
}
