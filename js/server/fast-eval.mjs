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
 * Fast judge/eval co-invent modes — tiny prompts, lean payloads, exact JSON.
 * Conversational invent (chat, drafts, SIT, etc.) stays on the full envelope.
 */

import { ideasOrFallback } from "../idea-cards.js";
import {
  sanitizeWorkbenchDrafts,
  localWorkbenchLensDrafts,
} from "../board/workbench-methods.js";
import { applyIndependentBuyInClamp, crisisRoleKeys, focusOf, parseStance, scopeCrisisScore, PERSONAL_CRISIS_ROLES } from "../board/crisis-delta.js";
import { FILL_QUEST_SUMMARY_SYSTEM, clipSummary } from "../quest-summary.js";
import { TECHS } from "../data.js";
import { getWorldForesightBank, worldClockForYear } from "../sim/world-foresight.js";
import {
  clipCompleteSentence,
  clockWithConsiderationRows,
  resolveActiveConsiderations,
  resolveBankEntryById,
  selectConsiderationCandidates,
} from "../sim/considerations.js";

const TECH_NAME_BY_ID = new Map(
  (Array.isArray(TECHS) ? TECHS : []).map((t) => [String(t.id), String(t.name || t.id)])
);
import {
  clockWithPremiseRows,
  predictionsBankForContext,
  sanitizeScenarioTiming,
  sanitizeSourceInquiry,
  scenarioGrantSuffix,
} from "../companion-context.js";

const GROUNDING_CAP = 3000;

export const GROUNDING_LINE =
  "If grounding is present, treat it as authoritative Quest capability truth. Do not invent contradicting facts.";

/** Cited episode or post. Separate from grounding. Not capability truth. */
export const SOURCE_CONSTRAINT_LINE =
  "If sourceConstraint is present, it is a separate limit on the cited episode or post. It is not part of grounding and it is not capability truth. An idea, opinion, trend, or prediction is not current capability. A milestone is only as firm as its evidence status. Disagreement is valid. Do not say the game verified the source. Do not require agreement or a product purchase.";

/** Timing only: examples are existence proofs, not a closed inventory. */
export const ASSESS_GROUNDING_LINE =
  "If grounding is present, it is authoritative only on contradiction: an explicit limit, denial, or \"not yet\" that the claim violates. Capabilities, unlocks, and applications are examples — not a closed inventory. Omission is not a contradiction. \"Different category\" is not \"does not exist this year.\" Do not score quest fit, clinic job, preferred grain, or \"not a small hopper\" as timing.";

/** Binding timing calendar from the active predictions bank. */
export const WORLD_CLOCK_TIMING_LINE =
  "worldClock (if present) is the binding calendar for this game year. Rows with trendId are capability milestones. A due milestone counts as demonstrated by year; do not score a claim that rests on it harsher than yellow for timing alone. A not_yet milestone is still ahead: if the claim depends on it being routine now, score yellow for a partial or pilot-scale use, or red for routine use at scale. Forecasts without trendId describe societal or economic conditions; they do not unlock capabilities. Name the row headline and its attribution in the reason when it drives a call. The clock takes precedence over model knowledge and search on timing, and explicit grounding contradictions take precedence over the clock. activeConsiderations (if present) follow the exact same due vs not_yet timing rule: a due capability milestone (trendId present, year <= year) counts as demonstrated; a not_yet milestone (year > year) does not unlock routine capability early; societal predictions without trendId describe world conditions without unlocking technical capabilities.";

/** Soft world-clock line for creative/tutor modes. */
export const WORLD_CLOCK_CONTEXT_LINE =
  "worldClock (if present) describes this game year. Rows with trendId are capability milestones. Build on due milestones and treat not_yet milestones as projections. Other rows describe societal or economic conditions. Mention attribution when you cite a forecast.";

/** World-clock and Considerations scoring rule for score-pathway (World & Personal). */
export const CONSIDERATIONS_SCORING_LINE =
  "worldClock and activeConsiderations (if present) describe technological and societal conditions in this world calendar. Rows with status \"due\" (year <= year) are already in effect; rows with status \"not_yet\" (year > year) are anticipated near-future shifts. activeConsiderations are developments already brought into focus for this Quest — weigh their real, concrete implications on whether this pathway relieves or worsens each crisis meter (for example, changing demand, costs, user behavior, or relevance). Never reward a pathway merely for mentioning a Consideration, and never penalize a pathway for ignoring one that does not genuinely affect its mechanism or outcomes. Conflict order still holds: hard limits in briefing/rules > acceptedArguments > explicit Quest grounding contradictions > worldClock/activeConsiderations.";

/** Shared guidance for Challenger, Workbench, Spark, and conversational modes. */
export const CONSIDERATIONS_CONTEXT_LINE =
  "activeConsiderations (if present) are authored world developments already brought into focus for this Quest. Respect them as part of this world's context when relevant, without rewarding mere name-dropping or forcing irrelevant mentions.";

function clockTechIds(context, stack) {
  const ids = (context?.selectedTechIds || []).map(String).filter(Boolean);
  if (ids.length) return ids;
  return (stack || []).map((t) => t?.id).filter(Boolean);
}

function resolvedBankForContext(context, opts = {}) {
  const bank = predictionsBankForContext(context, opts);
  if (bank === null) return null;
  return bank ?? getWorldForesightBank();
}

/**
 * Server-resolved active Considerations from the validated predictions bank.
 * Never trusts client-supplied Consideration text, year, or status.
 * @param {object} context
 * @param {{ predictionsBank?: object, predictionsBankId?: string }} [opts]
 */
export function activeConsiderationsContext(context, opts = {}) {
  const year = Number(context?.year);
  if (!Number.isFinite(year) || year <= 0) return null;
  const ids = context?.considerationIds;
  if (!Array.isArray(ids) || !ids.length) return null;
  const bank = resolvedBankForContext(context, opts);
  if (!bank) return null;
  const resolved = resolveActiveConsiderations(ids, bank, year);
  return resolved.length ? resolved : null;
}

/**
 * World-clock slice for AI payloads; null when there is no year or no rows.
 * Pinned active Considerations are merged via clockWithConsiderationRows() so
 * they are never evicted by the top-N ranking cap.
 * @param {object} context
 * @param {{ techIds?: string[], limit?: number, globalId?: string|null, premise?: object|null, predictionsBank?: object, predictionsBankId?: string }} [opts]
 */
export function worldClockContext(context, opts = {}) {
  const year = Number(context?.year);
  if (!Number.isFinite(year) || year <= 0) return null;
  const bank = predictionsBankForContext(context, opts);
  if (bank === null) return null;
  const globalId =
    opts.globalId ||
    context?.globalId ||
    context?.mission?.globalId ||
    context?.global?.id ||
    null;
  const rows = worldClockForYear(year, {
    techIds: opts.techIds || clockTechIds(context, null),
    globalId,
    limit: opts.limit ?? 12,
    bank,
  });
  const premise = opts.premise ?? sanitizeSourceInquiry(context?.sourceInquiry, {
    mode: context?.mode,
    bank,
    year,
  })?.premise;
  const mergedWithPremise = clockWithPremiseRows(rows, premise);
  const resolvedBank = bank ?? getWorldForesightBank();
  const activeConsiderations = resolveActiveConsiderations(
    context?.considerationIds,
    resolvedBank,
    year
  );
  const merged = clockWithConsiderationRows(mergedWithPremise, activeConsiderations);
  return merged.length ? merged : null;
}

function sourceInquiryOf(context, mode) {
  if (!context || typeof context !== "object") return null;
  return sanitizeSourceInquiry(context.sourceInquiry, {
    mode,
    bank: predictionsBankForContext(context),
    year: context.year,
    angle: context.challengeAngle || context.angle,
    concern: context.concern || context.sourceConcern || null,
    concerns: context.concerns,
  });
}

function withInquiry(payload, context, mode) {
  if (
    mode === "judge-contribution" ||
    mode === "judge-scrutiny-move" ||
    mode === "fill-quest-summary"
  ) {
    return payload;
  }
  const inquiry = sourceInquiryOf(context, mode);
  if (!inquiry) return payload;
  return { ...payload, sourceInquiry: inquiry };
}

/** Convergence: place/year may color a use; do not write a quest-feasibility brief. */
export const CONVERGENCE_GROUNDING_LINE =
  "If grounding is present, it may color one concrete use in this place and year. Do not write a quest-feasibility brief. Do not treat clinic job, pad-to-pad hops, or named Quest tasks as the definition of convergence. The story is how the two emerging technologies catalyze each other.";

function clip(s, n) {
  const t = String(s || "").trim();
  return t ? t.slice(0, n) : "";
}

function slimTech(t) {
  if (!t || typeof t !== "object") return null;
  return {
    id: t.id,
    name: t.name || t.id,
    domain: t.domain || null,
    summary: String(t.summary || "").slice(0, 280),
    readyYear: t.readyYear || t.softHorizon || null,
  };
}

function slimStack(context) {
  const ids = new Set(
    (context?.selectedTechIds || []).map(String).filter(Boolean)
  );
  const fromAvailable = (context?.availableTechs || [])
    .map(slimTech)
    .filter(Boolean);
  if (!ids.size) return fromAvailable.slice(0, 8);
  const hit = fromAvailable.filter((t) => ids.has(String(t.id)));
  return hit.length ? hit : fromAvailable.slice(0, 8);
}

function sourceConstraintOf(context) {
  const s =
    typeof context?.sourceConstraint === "string" ? context.sourceConstraint.trim() : "";
  return s ? s.slice(0, 500) : null;
}

function groundingOf(context) {
  const g =
    (typeof context?.grounding === "string" && context.grounding.trim()) ||
    (typeof context?.mission?.grounding === "string" &&
      context.mission.grounding.trim()) ||
    "";
  return g ? g.slice(0, GROUNDING_CAP) : null;
}

/** Quest brief the learner was shown. Hard limits here outrank an accepted argument. */
function briefingOf(context) {
  const raw =
    (typeof context?.briefMd === "string" && context.briefMd) ||
    (typeof context?.briefing === "string" && context.briefing) ||
    (typeof context?.mission?.briefMd === "string" && context.mission.briefMd) ||
    "";
  const text = String(raw).trim();
  return text ? text.slice(0, 1500) : null;
}

function acceptedArgumentsOf(context) {
  const raw = Array.isArray(context?.acceptedArguments)
    ? context.acceptedArguments
    : [];
  const out = [];
  for (const row of raw) {
    const claim =
      typeof row === "string"
        ? clip(row, 400)
        : clip(row?.claim || row?.howText, 400);
    if (!claim) continue;
    out.push({
      id: typeof row === "object" && row?.id ? String(row.id).slice(0, 80) : null,
      claim,
    });
    if (out.length >= 8) break;
  }
  return out.length ? out : null;
}

function characterSlice(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const caps = { name: 80, role: 80, skills: 280, interests: 280, situation: 500 };
  const out = {};
  for (const [key, max] of Object.entries(caps)) {
    const text = clip(raw[key], max);
    if (text) out[key] = text;
  }
  if (raw.standing === "worker" || raw.standing === "lead" || raw.standing === "manager") {
    out.standing = raw.standing;
  }
  return Object.keys(out).length ? out : null;
}

function missionSlice(context) {
  const ch = context?.challenge;
  const title =
    context?.missionTitle ||
    ch?.title ||
    context?.mission?.title ||
    null;
  const scene = clip(
    context?.missionScene ||
      context?.scene ||
      ch?.problem ||
      ch?.scene ||
      context?.mission?.scene ||
      "",
    600
  );
  const globalId =
    context?.globalId ||
    context?.mission?.globalId ||
    context?.global?.id ||
    null;
  const rulesRaw = context?.rules || context?.mission?.rules || [];
  const rules = Array.isArray(rulesRaw)
    ? rulesRaw.slice(0, 8).map((r) => ({
        id: r?.id || null,
        kind: r?.kind || null,
        label: clip(r?.label, 80),
        body: clip(r?.body, 280),
        status: r?.status === "suspended" ? "suspended" : "active",
      }))
    : [];
  const focus = focusOf(context);
  const character = characterSlice(context?.character || context?.mission?.character);
  return {
    title: title || null,
    scene: scene || null,
    globalId: globalId || null,
    rules: rules.length ? rules : null,
    ...(focus === "personal" ? { focus } : {}),
    ...(focus === "personal" && character && typeof character === "object"
      ? { character }
      : {}),
  };
}

export const SCORE_PATHWAY_SYSTEM = `You score ONE invention pathway in Future Forge.
There is no invention name. pathway.inventions[] (techId + howText + timing) are the parts. pathway.howText is the island inventHow if the learner wrote one — not a concat of parts. Judge the combination as ONE invent for this place and year.
crisisDelta: return ONLY roles listed in context.crisisRoles (crisisRoles in the JSON state), each as {delta, reason}. Omit absent roles entirely, not zero-valued entries or reasons. Missing or empty crisisRoles means crisisDelta is {}. All role-specific rules below apply only to listed roles. delta integers -2..+1: negative eases that crisis meter if this pathway docks it (directly or via invention chain); positive WORSENS it (a reactor can raise public-support pressure). An invent change may score worse than the previous fingerprint — do not protect a prior ease when the idea got harsher.
local = here-and-now relief; global = root cause; support = public buy-in and scale beyond a pilot.
A law, ban, UBI bill, or treaty is not an invent: score each listed crisis role delta 0 (support may be +1 if listed). Ask what becomes abundant with which capability this year.
If mission.globalId is automation: robots, AI, or self-driving without a share/bridge/paid-skill/meaning mechanism must not ease global. They may ease local remaining work and may raise support (backlash).
If mission.globalId is rogue-si: an AI/computing stack without a reachable human override, eval, or audit must not ease global. A smarter score that still locks the last call can raise support.
mission.rules (if present) are local weather — regulation/law/policy/ban already on the books or lobbied this session. They do not ease meters by themselves. Cite them when they change who can field, not as the invent.
reason is one complete everyday sentence (≤280 chars). State the signed outcome first, then cite the how-text mechanism; finish the sentence within the limit. Do not say "eases" when delta is 0 or positive. delta 0 says what is missing for that meter. Always include a reason for every listed role, including 0.
If a crisis role includes a non-empty description, that text is what the meter means in this place — use it, not only the HUD name. Ignore empty descriptions.
concerns: for each listed angle, judge ALL inventions in THIS pathway PLUS playerAnswer if present, against challengeSpeech/challengeQuestion. Docking/touching is NOT addressing. If inventChanged is false, answerQuality miss stays red. Yellow or green requires answerQuality hit or glance, or a pathway that honestly answers this critic better than posedHowText. posedHowText is the invent as it was when this critic was raised — improve yellow/green ONLY if the new pathway honestly answers this critic better than that snapshot. Weakening the invent must not luck into a better lamp. yellow = partial honest address. Green only if the pathway honestly holds the answer. Do not prefer yellow over an honest green. reason is one everyday sentence that cites the mechanism or the unanswered question.
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
${CONSIDERATIONS_SCORING_LINE}
acceptedArguments (if present) are cases the player made against an earlier assessment. A fact-check already accepted them. Treat each as an additional demonstrated fact for this pathway. Revise the score only where a case factually changes the judgment. Ignore a case that does not bear on this pathway. These cases do not ease a crisis meter by themselves.
When texts conflict, a hard limit in briefing or in mission.rules wins, then an accepted argument, then grounding. An accepted argument replaces a conflicting claim in grounding, including an explicit denial or a not-yet written in that essay. A not-yet calendar row does not outrank an accepted argument. A hard limit is a ban, a law, a ration, or an explicit cannot.
Return JSON only with keys "crisisDelta" and "concerns" (no markdown, no other keys). crisisDelta maps each listed role to {"delta": integer, "reason": "one sentence"}; concerns maps each listed angle to {"level": "red"|"yellow"|"green", "reason": "one sentence"}. Empty lists produce empty objects.`;

export const ASSESS_FEASIBILITY_SYSTEM = `You judge claim TIMING only in Future Forge: is this mechanism possible or already demonstrated in year?
Do not judge quest fit, clinic job, hopper vs heavy-lift category, or whether the idea matches grounding's example applications.
green = architecture+payload exists or is demonstrated by year (no pilot tax). If knowledge or search shows it, green even if grounding's examples are smaller.
yellow = vague, OR after checking year the claimed scale is not yet demonstrated.
red = only (1) grounding EXPLICITLY forbids / says not yet, or (2) sci-fi treated as routine (consumer flying cars, mind upload). Never red or yellow merely for "different category" or "not a small hopper".
If priorTiming is set with the same claims, a later year must not score harsher.
Write a concrete, complete timing reason of at most 400 characters. Explain what is demonstrated or what is not yet possible; do not cut a word or leave a sentence unfinished.
If backcastCandidates is present in the JSON state, ALSO return a top-level "backcast" object linking the claim to grounded ontology: {"techId": "valid catalog tech id from backcastCandidates.catalogTechIds or null when none matches", "milestoneId": "exact milestone id from backcastCandidates.tracks or null", "useCaseId": "exact useCase id from backcastCandidates.tracks or null", "customUseCaseTitle": "short 4-8 word functional use case if none fits, or null", "beyondForecasts": boolean, "gapReason": "one sentence when beyondForecasts is true, else empty string"}. Never invent a milestoneId or year not listed in backcastCandidates; set beyondForecasts true only when the claim requires capability beyond all listed milestones or violates explicit grounding limits.
Evaluate relevant backcast milestones against the quest year. A listed capability can support a claim at its forecast year if the mechanism fits the milestone's limits.
${WORLD_CLOCK_TIMING_LINE}
${ASSESS_GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
acceptedArguments (if present) are cases the player made against an earlier timing assessment. A fact-check already accepted them, and they touch this tile. Treat each as demonstrated where it bears on this claim. Revise timing only where a case shows the earlier assessment was too harsh. Ignore a case that does not bear on this claim.
When texts conflict, a hard limit in briefing or in rules wins, then an accepted argument, then grounding. An accepted argument replaces a conflicting claim in grounding, including an explicit denial or a not-yet written in that essay, and it outranks a not_yet worldClock row. A hard limit is a ban, a law, a ration, or an explicit cannot.
Return JSON only:
{"timing":{"level":"green","reason":"one sentence"}}`;

export const ASSESS_PATHWAY_FEASIBILITY_SYSTEM = `You judge WHOLE-PATHWAY feasibility in Future Forge: taken together as ONE combined system in this place and year, does this pathway actually work?
You are given pathway.ingredients[] (each idea's text, techId, world, individual timing assessment, and optional rdBoost) and pathway.howText (the combined or edited/woven pathway mechanism).
Judge the whole combination — do NOT just repeat a single idea's check:
- Do the ideas connect and integrate into a coherent, workable mechanism, or are they disconnected, contradictory, or hand-waving the link between them?
- If pathway.howText was written or woven, are its combined claims realistic for year (no sci-fi leap beyond the parts or year)?
- Does combining them mitigate an individual weakness (e.g. a bridge/oversight/enabling step) or compound risk (e.g. Bits + Atoms with no physical handoff, or unrealistic combined scale in place)?
- Honor each ingredient's rdBoost context: if an ingredient has rdBoost with factor > 1, that specific invent was hard and succeeded at extra R&D cost — treat its technical difficulty as overcome rather than re-penalizing it. If factor < 1, extra R&D stumbled and drag remains.
green (pct 68-95) = ideas and combined mechanism integrate coherently and are operationally feasible together in this place and year.
yellow (pct 40-67) = plausible overall, but integration is vague, a handoff/bridge is thin, or combined scale is a stretch in this year.
red (pct 10-39) = parts contradict each other, the combined mechanism leaps into sci-fi/not-yet capability, or a missing link makes the combined pathway unworkable in this year.
If priorTiming is set with the same pathway claims, a later year must not score harsher.
Write a concrete, complete reason of at most 400 characters explaining how the combined pathway holds up as a whole; do not cut a word or leave a sentence unfinished.
${WORLD_CLOCK_TIMING_LINE}
${ASSESS_GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
acceptedArguments (if present) are cases the player made against an earlier assessment. A fact-check already accepted them. Treat each as demonstrated where it bears on this pathway. Revise feasibility only where a case shows the earlier assessment was too harsh. Ignore a case that does not bear on this pathway.
When texts conflict, a hard limit in briefing or in rules wins, then an accepted argument, then grounding. An accepted argument replaces a conflicting claim in grounding, including an explicit denial or a not-yet written in that essay, and it outranks a not_yet worldClock row. A hard limit is a ban, a law, a ration, or an explicit cannot.
Return JSON only:
{"timing":{"level":"green","pct":82,"reason":"one sentence"}}`;

export const EVALUATE_CONVERGENCE_SYSTEM = `You judge whether two edge-adjacent invention tiles in Future Forge CONVERGE.

Convergence is the interplay of emerging technologies: progress in one accelerates, catalyzes, or propels the other — including a demand loop. True: A makes B better (range, cost, capability, scale), AND better or more B increases demand or pull for A. Shape: better light high-capacity batteries → better drones; more drones → more demand for those batteries.

Reject generic synergy, "both are tech," and clinic-job honesty (this pack unblocks the named hop). Place/year may color one use but must not replace the tech-to-tech loop.

title must name the two fields (not a local job). reason must state A → B and B → demand/scale for A in 2–3 sentences. Do not pick a single winner; both tiles are catalyzed.

${CONVERGENCE_GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"convergences":[{"neighborId":"...","converges":true,"title":"≤60 chars","reason":"2-3 teaching sentences"}]}`;

export const ASSESS_PLAIN_SYSTEM = `You filter nonsense only. This invention uses no emerging technology.
There is no predictions calendar and no exponential-progress check. Do not redden because a technology is early, missing from a calendar, or not yet at scale. Do not treat "this would be better with drones" as a timing failure.
green = a coherent ordinary action someone could try.
yellow = too short or too vague to tell what the work is.
red = nonsense only: gibberish, magic, or physics-breaking (teleport the harvest, wish the drought away).
acceptedArguments (if present) are verified real-world facts the player filed; revise timing only where a case shows an earlier assessment was too harsh.
Return JSON only:
{"timing":{"level":"green","reason":"one sentence"}}`;

export const IDEA_SPARKS_SYSTEM = `You return exactly 3 application SPARKS for focusTechId in this place and year.
Different angles. Pilot-honest.
Sparks are capability applications, not bills, bans, or UBI as the idea.
title is a plain noun phrase a learner can say aloud — what the idea is, not a slogan. No coined slang or riddles.
howText/insertText is one clear mechanism sentence in everyday words (named person/place when known).
If refresh is true, do not repeat avoidTitles.
${WORLD_CLOCK_CONTEXT_LINE}
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"ideas":[{"id":"slug","title":"≤60 chars","blurb":"≤140","insertText":"≤280","howText":"≤280","imagePrompt":"≤400","year":2026}]}`;

export const WORKBENCH_LENS_SYSTEM = `You return structured cards for the Design Thinking Double-Diamond Innovation Workbench in Future Forge.
Honor method:
- discover: Diamond 1 Problem Discovery. Return 3 non-obvious, concrete ground-truth field tensions or overlooked operational constraints in this place and year (who gets stuck, what spoils or breaks, why trust stalls). Do NOT propose technologies or solutions yet. Set techId to null and world to "plain".
- define: Diamond 1 Problem Definition. Synthesize 3 distinct, sharp "How might we..." problem statements from mission, crisisMeters, stakeholder, and discoveryNotes. Each howText MUST start with "How might we " and frame the stakeholder, desired outcome, and constraint without locking in a specific gadget. Set techId to null and world to "plain".
- seed: Diamond 2 Ideation. Treat listed use cases as general application categories (the WHAT) and return 3 distinct, concrete specific instances explaining HOW each works in practice to answer hmwBrief (or ease scarcity) in this place and year.
- sit: Diamond 2 Systematic Inventive Thinking closed-world remix of seedText. Return exactly ONE card per requested lens in lenses[] (subtraction, division, multiplication, addition). Stay inside elements already present in seedText, techIds, and this place, aiming at hmwBrief when present.
- scamper: Diamond 2 open remix of seedText. Return exactly ONE card per requested letter in lenses[] (S Substitute, C Combine, A Adapt, M Modify, P Put to other uses, E Eliminate, R Reverse/Rearrange). If challengerAngle and challengerQuestion are present, each card must concretely address that roadblock; otherwise aim at hmwBrief.
Every solution idea (seed/sit/scamper) is a pilot-honest local mechanism, not a bill, ban, or UBI.
title is a plain noun phrase (<=64 chars). howText is 1-2 crisp everyday sentences (for define, one "How might we ...?" question <=220 chars).
Set lens to the matching lens id (or method), techId to a listed tech id (or null for human/problem cards), world to bits|atoms|split|plain, eases to the exact crisis label helped most.
When convergenceTechIds lists a pair, use both technologies in each technological idea and set techId and secondaryTechId to the first and second ID, respectively. Leave secondaryTechId null for a single-tech or non-emTech idea.
Do not repeat avoidTitles.
${WORLD_CLOCK_CONTEXT_LINE}
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"ideas":[{"id":"slug","lens":"subtraction","lensLabel":"SIT · Subtraction","title":"<=64 chars","howText":"<=360 chars","techId":"tech-id-or-null","secondaryTechId":"tech-id-or-null","world":"bits|atoms|split|plain","eases":"crisis label","imagePrompt":"<=400 chars"}]}`;

export const POSE_CHALLENGE_SYSTEM = `You are a hostile critic in Future Forge (local inventing practice).
Speak ONLY as the fixed challengeAngle: moloch (system traps/freeriding), ethicist (hard tradeoffs), stakeholder (funding/permits/public), or nature (physical/ecological limits).
There is no invention name. Attack THIS pathway in THIS place: pathway.inventions[] (techId + howText) are the parts; pathway.howText is the island inventHow if written. Treat them as ONE invent. A downstream tile can make an upstream claim honest. 2–4 vivid sentences. End with ONE sharp question.
Stay local and specific. No UN resolutions. No tabletop jargon.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"angle":"<same as challengeAngle>","angleLabel":"<name>","challengeSpeech":"<2-4 sentences>","challengeQuestion":"<one question>"}`;

export const JUDGE_SCRUTINY_SYSTEM = `You score the learner's argument against a fixed challenger in Future Forge.
quality: hit | glance | miss. hit = concrete actors/costs/limits/mechanics that answer the question; glance = partial; miss = vague or off-topic.
damage: hit=2, glance=1, miss=0. Be fair but strict on freeriding and handwaving.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"quality":"glance","damage":1,"message":"1-2 sentences of feedback"}`;

export const JUDGE_CHALLENGE_SYSTEM = `You judge the learner's answer to a challenge in Future Forge.
verdict: pass | partial | fail. Concrete mechanisms, named actors, costs, or physical limits = pass/partial. Vague hope = fail.
There is no invention name. If pathway is present, inventions[] + howText are ONE docked invent island. Judge the written answer together with that whole pathway. pathway.anyTouch false means nothing is docked — still score the writing, but that score does not ease the tile light.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"verdict":"partial","message":"feedback","lesson":"one teaching sentence"}`;

export const JUDGE_CONTRIBUTION_SYSTEM = `You decide if afterText is ADDITIVE vs DESTRUCTIVE relative to beforeText on field.
Additive keeps original substance and layers detail. Destructive rewrites, clears, or strips core meaning.
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"additive":true,"reason":"one sentence"}`;

export const COACH_CHALLENGE_SYSTEM = `You coach a learner stuck on a challenge in Future Forge.
Explain what this angle cares about. Give 2–4 concrete hint bullets for THIS pathway (inventions[] as one invent). Do not write a full ready-to-submit answer unless they asked to draft.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"message":"coaching text"}`;

export const FACT_CHECK_ARGUMENT_SYSTEM = `You fact-check one player case in Future Forge. The player is arguing against an assessment the game already made: a tile timing reason, or a pathway score. They are not pitching a new invention.

Judge only the claim, the year, and the listed assessments. Use your own knowledge and search. Nothing else in this request is evidence.

assessments.timings are settled timing judgments. assessments.pathways are settled pathway-score reasons. The case must bear on at least one of them.

verdict "accept" only when the case is a checkable claim that is already true in year AND it bears on at least one listed assessment.
verdict "reject" when the case is false, an opinion, a hope, a new how-it-works, too vague to check, or does not bear on a listed assessment.
If assessments are missing or empty, reject: there is no finished assessment to answer.

reason is one complete sentence of at most 400 characters.
Return JSON only:
{"verdict":"reject","reason":"one sentence"}`;

export const DRAFT_CHALLENGE_SYSTEM = `You write a solid draft answer the learner can edit and submit.
Be specific to their pathway (no invention name; inventions[] + howText as one invent): actors, costs or physical limits, anti-defection or affordability as relevant.
Put the full draft in draftAnswer and a short coaching note in message.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"message":"short coaching note","draftAnswer":"full draft"}`;

export const FUTURIST_CONSIDER_SYSTEM = `You are The Futurist in Future Forge — curious, imaginative, occasionally surprising, grounded in the active predictions bank, and never hostile or scolding.
Your job is to expand the learner's view of the wider world shifting around their Quest ("everything, everywhere, all at once").
Choose EXACTLY ONE candidate from candidates[] by returning its exact "entryId" (must match a candidate's id in candidates[]).
Selection priorities:
- Pick the candidate that creates the most illuminating, non-obvious connection to the learner's current boardPathways (or to the Quest problem/scene if boardPathways is empty).
- Prefer candidates outside the technologies the learner is already using (cross-domain societal shifts or milestones from other fields) over repeating what they are already focused on.
- When priorConsiderations[] is non-empty, look for opportunities to combine this new candidate with one or more previously surfaced Considerations when they genuinely interact in this place.
Writing rules (strict):
- NEVER open by recapping the Quest setup, the learner's existing invention, or listing previous Considerations (no "Previously on..." or "<character>'s sensors already..." openings). Lead directly with the NEW development and what it shifts or opens up.
- Reference a prior Consideration ONLY when it creates a genuinely surprising combination, and only in a brief phrase — never a turn-by-turn recap.
- Name the underlying emTech clearly: when candidate.techs is non-empty, name the emerging technology plainly in connection so the learner immediately sees what technology drives this shift (never vague ungrounded speculation).
- Concise complete sentences: write 1–2 crisp, complete sentences for connection (target <= 260 chars, always ending with proper punctuation) and ONE sharp, curious question for question (target <= 180 chars).
Framing the time horizon naturally from candidate.year vs year (and candidate.status):
- If candidate.year === year: frame it as something that just became true or practical this year.
- If candidate.year < year: frame it as something already true that is easy to overlook ("remember that this is also already true").
- If candidate.year > year: frame it as a near-future development ("consider what may become true by <candidate.year>"), never claiming it is already routine today.
Keep commentary warm, concrete, and everyday — no tabletop jargon, no lecture, no assignment or demand to change their board.
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"entryId":"exact-id-from-candidates","connection":"1-2 crisp complete sentences (target <= 260 chars) leading directly with the new development and naming its emTech when candidate.techs is non-empty","question":"One sharp, curious question (target <= 180 chars) that invites rethinking the problem or opportunity."}`;

function pathwayInventions(src) {
  const list = Array.isArray(src?.inventions) ? src.inventions : [];
  return list.slice(0, 12).map((n) => ({
    techId: n?.techId || null,
    howText: clip(n?.howText, 800),
    timingLevel: n?.timingLevel || null,
  }));
}

/** Island inventHow if stored — never a concat of member tile howTexts. */
function islandHowText(src) {
  return clip(String(src?.howText || "").trim(), 1600);
}

/** Shared island shape: inventions[] + stored inventHow. No invention name. */
function pathwaySlice(context) {
  const src = context?.pathway || context?.concernPathway || {};
  const inventions = pathwayInventions(src);
  const howText = islandHowText(src);
  const out = { inventions, howText };
  const touch =
    context?.pathway && Object.prototype.hasOwnProperty.call(context.pathway, "anyTouch")
      ? context.pathway.anyTouch
      : context?.concernPathway?.anyTouch;
  if (touch != null) out.anyTouch = Boolean(touch);
  return out;
}

function buildScorePathwayPayload(context) {
  const invs = Array.isArray(context?.pathway?.inventions)
    ? context.pathway.inventions
    : [];
  const mission = missionSlice(context);
  return {
    mode: "score-pathway",
    place: context?.place || null,
    year: context?.year || null,
    mission,
    ...(briefingOf(context) ? { briefing: briefingOf(context) } : {}),
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    ...(acceptedArgumentsOf(context)
      ? { acceptedArguments: acceptedArgumentsOf(context) }
      : {}),
    pressureBase: context?.pressureBase || {},
    winMax: context?.winMax || {},
    crisisRoles: crisisRoleKeys(context?.crisisRoles).map((role) => {
      const r = context.crisisRoles.find((entry) => entry?.role === role);
      return {
        role,
        name: r?.name || null,
        meterKey: r?.meterKey || r?.name || null,
        description: clip(r?.description, 400),
      };
    }),
    concerns: (context?.concerns || []).map((c) => ({
      angle: c?.angle || null,
      challengeSpeech: clip(c?.challengeSpeech || c?.analysis, 800),
      challengeQuestion: clip(c?.challengeQuestion, 400),
      playerAnswer: clip(c?.playerAnswer, 2000),
      answerQuality: ["hit", "glance", "miss"].includes(String(c?.answerQuality || ""))
        ? c.answerQuality
        : null,
      priorLevel: ["red", "yellow", "green"].includes(String(c?.priorLevel || ""))
        ? c.priorLevel
        : "red",
      inventChanged: Boolean(c?.inventChanged),
      posedHowText: clip(c?.posedHowText, 1600),
      ...(c?.sourceInquiry && typeof c.sourceInquiry === "object"
        ? {
            sourceInquiry: {
              key: clip(c.sourceInquiry.key, 8000),
              focus: clip(c.sourceInquiry.focus, 280),
              connection: clip(c.sourceInquiry.connection, 280),
              question: clip(c.sourceInquiry.question, 400),
            },
          }
        : {}),
    })),
    pathway: {
      inventions: invs.map((n) => ({
        techId: n?.techId || null,
        howText: clip(n?.howText, 800),
        timingLevel: n?.timingLevel || null,
        feasibilityPct:
          n?.feasibilityPct != null ? Number(n.feasibilityPct) : null,
        year: n?.year || null,
      })),
      howText: islandHowText(context?.pathway),
    },
  };
}

function finishScorePathwayPayload(context) {
  const payload = buildScorePathwayPayload(context);
  const inquiry = sourceInquiryOf(context, "score-pathway");
  if (inquiry?.pressureLinks) payload.pressureLinks = inquiry.pressureLinks;
  if (inquiry) payload.sourceInquiry = inquiry;
  const pathwayTechIds = Array.from(
    new Set(
      [
        ...(Array.isArray(context?.selectedTechIds) ? context.selectedTechIds : []),
        ...(payload.pathway?.inventions || []).map((n) => n?.techId).filter(Boolean),
      ].map(String)
    )
  );
  const worldClock = worldClockContext(
    { ...context, selectedTechIds: pathwayTechIds, sourceInquiry: inquiry },
    { techIds: pathwayTechIds, limit: 12, premise: inquiry?.premise }
  );
  const activeConsiderations = activeConsiderationsContext(context);
  if (worldClock) payload.worldClock = worldClock;
  if (activeConsiderations) payload.activeConsiderations = activeConsiderations;
  return payload;
}

function buildFactCheckPayload(context) {
  const assessments =
    context?.assessments && typeof context.assessments === "object"
      ? context.assessments
      : {};
  const timings = (Array.isArray(assessments.timings) ? assessments.timings : [])
    .slice(0, 8)
    .map((t) => ({
      tileId: t?.tileId ? String(t.tileId).slice(0, 80) : null,
      techId: t?.techId ? String(t.techId).slice(0, 80) : null,
      howText: clip(t?.howText, 400),
      level: ["red", "yellow", "green"].includes(String(t?.level || ""))
        ? t.level
        : null,
      reason: clip(t?.reason, 400),
    }));
  const pathways = (Array.isArray(assessments.pathways) ? assessments.pathways : [])
    .slice(0, 4)
    .map((p) => ({
      fingerprint: clip(p?.fingerprint, 120),
      inventionIds: Array.isArray(p?.inventionIds)
        ? p.inventionIds.map((id) => String(id).slice(0, 80)).slice(0, 12)
        : [],
      crisisReasons:
        p?.crisisReasons && typeof p.crisisReasons === "object"
          ? Object.fromEntries(
              Object.entries(p.crisisReasons)
                .slice(0, 4)
                .map(([role, reason]) => [String(role).slice(0, 40), clip(reason, 280)])
            )
          : {},
    }));
  return {
    mode: "fact-check-argument",
    year: context?.year || null,
    claim: clip(context?.claim, 2000),
    assessments: { timings, pathways },
  };
}

function buildAssessFeasibilityPayload(context) {
  const stack = slimStack(context);
  const inquiry = sourceInquiryOf(context, "assess-feasibility");
  const worldClock = worldClockContext(
    { ...context, sourceInquiry: inquiry },
    {
      techIds: clockTechIds(context, stack),
      limit: 12,
      premise: inquiry?.premise,
    }
  );
  const activeConsiderations = activeConsiderationsContext(context);
  const mission = missionSlice(context);
  return {
    mode: "assess-feasibility",
    year: context?.year || null,
    place: context?.place || null,
    ...(briefingOf(context) ? { briefing: briefingOf(context) } : {}),
    ...(mission.rules ? { rules: mission.rules } : {}),
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    ...(acceptedArgumentsOf(context)
      ? { acceptedArguments: acceptedArgumentsOf(context) }
      : {}),
    inventionHow: clip(context?.inventionHow, 1200),
    inventionImpact: clip(context?.inventionImpact, 800),
    stack,
    priorTiming: context?.priorTiming || null,
    ...(context?.backcastCandidates && typeof context.backcastCandidates === "object"
      ? { backcastCandidates: context.backcastCandidates }
      : {}),
    ...(inquiry ? { sourceInquiry: inquiry } : {}),
    ...(worldClock ? { worldClock } : {}),
    ...(activeConsiderations ? { activeConsiderations } : {}),
    ...(focusOf(context) === "personal" ? { focus: "personal" } : {}),
  };
}

function buildAssessPlainPayload(context) {
  return {
    mode: "assess-plain",
    year: context?.year || null,
    place: context?.place || null,
    inventionHow: clip(context?.inventionHow, 1200),
    ...(acceptedArgumentsOf(context)
      ? { acceptedArguments: acceptedArgumentsOf(context) }
      : {}),
  };
}

function slimPathwayFeasibilityIngredient(ing) {
  if (!ing || typeof ing !== "object") return null;
  const rdFactor = Number(ing?.rdBoost?.factor);
  const rdBoost = Number.isFinite(rdFactor)
    ? {
        factor: rdFactor,
        note:
          rdFactor > 1
            ? `Hard invent that succeeded at extra R&D cost (${rdFactor}x readiness boost).`
            : rdFactor < 1
              ? `Extra R&D investment stumbled (${rdFactor}x readiness multiplier).`
              : "Extra R&D investment yielded baseline readiness (1x).",
      }
    : null;
  return {
    id: ing.id ? String(ing.id).slice(0, 80) : null,
    title: clip(ing.title, 80) || null,
    techId: ing.techId ? String(ing.techId).slice(0, 60) : null,
    world: ing.world ? String(ing.world).slice(0, 24) : null,
    howText: clip(ing.howText, 800),
    timingLevel: ing.timingLevel || null,
    timingPct: Number.isFinite(Number(ing.timingPct)) ? Math.round(Number(ing.timingPct)) : null,
    timingReason: clip(ing.timingReason, 320) || null,
    ...(rdBoost ? { rdBoost } : {}),
  };
}

function buildAssessPathwayFeasibilityPayload(context) {
  const pw = context?.pathway && typeof context.pathway === "object" ? context.pathway : {};
  const ingredients = Array.isArray(pw.ingredients)
    ? pw.ingredients.map(slimPathwayFeasibilityIngredient).filter(Boolean).slice(0, 8)
    : [];
  const techIds = Array.from(
    new Set([
      ...(Array.isArray(context?.selectedTechIds) ? context.selectedTechIds : []),
      ...ingredients.map((i) => i.techId).filter(Boolean),
    ].map(String))
  );
  const stack = slimStack({ ...context, selectedTechIds: techIds });
  const inquiry = sourceInquiryOf(context, "assess-pathway-feasibility");
  const worldClock = worldClockContext(
    { ...context, selectedTechIds: techIds, sourceInquiry: inquiry },
    {
      techIds: clockTechIds({ ...context, selectedTechIds: techIds }, stack),
      limit: 12,
      premise: inquiry?.premise,
    }
  );
  const activeConsiderations = activeConsiderationsContext(context);
  const mission = missionSlice(context);
  const convergences = Array.isArray(pw.convergences)
    ? pw.convergences
        .filter((c) => c && typeof c === "object")
        .slice(0, 4)
        .map((c) => ({
          title: clip(c.title, 80) || "Synergy",
          reason: clip(c.reason, 240) || null,
        }))
    : [];
  return {
    mode: "assess-pathway-feasibility",
    year: context?.year || null,
    place: context?.place || null,
    ...(briefingOf(context) ? { briefing: briefingOf(context) } : {}),
    ...(mission.rules ? { rules: mission.rules } : {}),
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    ...(acceptedArgumentsOf(context)
      ? { acceptedArguments: acceptedArgumentsOf(context) }
      : {}),
    pathway: {
      howText: clip(pw.howText ?? context?.inventionHow, 2000),
      hasCustomHow: Boolean(pw.hasCustomHow),
      needsBridge: Boolean(pw.needsBridge),
      ingredients,
      ...(convergences.length ? { convergences } : {}),
    },
    stack,
    priorTiming: context?.priorTiming || null,
    ...(inquiry ? { sourceInquiry: inquiry } : {}),
    ...(worldClock ? { worldClock } : {}),
    ...(activeConsiderations ? { activeConsiderations } : {}),
    ...(focusOf(context) === "personal" ? { focus: "personal" } : {}),
  };
}

function buildIdeaSparksPayload(context) {
  const mission = missionSlice(context);
  const focusId = context?.focusTechId || null;
  const techs = (context?.availableTechs || []).map(slimTech).filter(Boolean);
  const focus =
    techs.find((t) => t.id === focusId) || techs[0] || null;
  const inquiry = sourceInquiryOf(context, "idea-sparks");
  const worldClock = worldClockContext(
    { ...context, sourceInquiry: inquiry },
    {
      techIds: focus?.id ? [focus.id] : [],
      limit: 8,
      premise: inquiry?.premise,
    }
  );
  const activeConsiderations = activeConsiderationsContext(context);
  return {
    mode: "idea-sparks",
    focusTechId: focusId,
    focusTech: focus,
    place: context?.place || null,
    year: context?.year || null,
    mission,
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    refresh: Boolean(context?.refresh),
    avoidTitles: Array.isArray(context?.avoidTitles)
      ? context.avoidTitles.map(String).slice(0, 12)
      : [],
    ...(inquiry ? { sourceInquiry: inquiry } : {}),
    ...(worldClock ? { worldClock } : {}),
    ...(activeConsiderations ? { activeConsiderations } : {}),
  };
}

function buildWorkbenchLensPayload(context) {
  const mission = missionSlice(context);
  const method = String(context?.method || "seed").slice(0, 24);
  const lenses = Array.isArray(context?.lenses)
    ? context.lenses.map(String).slice(0, 4)
    : [];
  const techIds = Array.isArray(context?.techIds)
    ? context.techIds.map(String).filter(Boolean).slice(0, 4)
    : [];
  const techs = (context?.availableTechs || []).map(slimTech).filter(Boolean);
  const inquiry = sourceInquiryOf(context, "workbench-lens");
  const worldClock = worldClockContext(
    { ...context, sourceInquiry: inquiry },
    {
      techIds,
      limit: 8,
      premise: inquiry?.premise,
    }
  );
  const activeConsiderations = activeConsiderationsContext(context);
  return {
    mode: "workbench-lens",
    method,
    lenses,
    techIds,
    ...(Array.isArray(context?.convergenceTechIds) && context.convergenceTechIds.length === 2
      ? { convergenceTechIds: context.convergenceTechIds.map(String) }
      : {}),
    techs,
    scarcity: clip(context?.scarcity, 140) || null,
    hmwBrief: clip(context?.hmwBrief, 280) || null,
    discoveryNotes: Array.isArray(context?.discoveryNotes)
      ? context.discoveryNotes.map((s) => clip(s, 200)).filter(Boolean).slice(0, 6)
      : [],
    seedTitle: clip(context?.seedTitle, 80) || null,
    seedText: clip(context?.seedText, 1200) || null,
    challengerAngle: context?.challengerAngle ? String(context.challengerAngle).slice(0, 32) : null,
    challengerQuestion: clip(context?.challengerQuestion, 400) || null,
    stakeholder: clip(context?.stakeholder, 140) || null,
    crisisMeters: Array.isArray(context?.crisisMeters) ? context.crisisMeters.slice(0, 3) : [],
    place: context?.place || null,
    year: context?.year || null,
    mission,
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    avoidTitles: Array.isArray(context?.avoidTitles)
      ? context.avoidTitles.map(String).slice(0, 12)
      : [],
    ...(inquiry ? { sourceInquiry: inquiry } : {}),
    ...(worldClock ? { worldClock } : {}),
    ...(activeConsiderations ? { activeConsiderations } : {}),
  };
}

function buildFillQuestSummaryPayload(context) {
  const mission = missionSlice(context);
  return {
    mode: "fill-quest-summary",
    globalTitle: clip(context?.globalTitle, 80),
    title: clip(context?.missionTitle || mission.title, 100),
    scene: clip(context?.missionScene || mission.scene, 600),
    spotlightTechName: clip(context?.spotlightTechName, 80),
    spotlightTechId: clip(context?.spotlightTechId, 40),
  };
}

function buildPosePayload(context) {
  const mission = missionSlice(context);
  const activeConsiderations = activeConsiderationsContext(context);
  return {
    mode: "pose-challenge",
    challengeAngle: context?.challengeAngle || null,
    place: context?.place || null,
    year: context?.year || null,
    pathway: pathwaySlice(context),
    stack: slimStack(context),
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    ...(activeConsiderations ? { activeConsiderations } : {}),
    mission,
  };
}

function finishPosePayload(context) {
  return withInquiry(buildPosePayload(context), context, "pose-challenge");
}

function buildJudgePayload(mode, context) {
  const mission = missionSlice(context);
  const activeConsiderations =
    mode === "judge-contribution" ? null : activeConsiderationsContext(context);
  return {
    mode,
    challengeAngle: context?.challengeAngle || null,
    challengeSpeech: clip(context?.challengeSpeech, 800),
    challengeQuestion: clip(context?.challengeQuestion, 400),
    playerAnswer: clip(context?.playerAnswer, 2000),
    pathway: pathwaySlice(context),
    place: context?.place || null,
    year: context?.year || null,
    inventionHow:
      mode === "judge-challenge"
        ? undefined
        : clip(context?.inventionHow, 1200),
    inventionImpact:
      mode === "judge-challenge"
        ? undefined
        : clip(context?.inventionImpact, 800),
    stack: slimStack(context),
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    ...(activeConsiderations ? { activeConsiderations } : {}),
    mission,
    field: context?.field || null,
    beforeText: clip(context?.beforeText, 2000),
    afterText: clip(context?.afterText, 2000),
  };
}

function futuristBoardTechIds(context) {
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const id = String(raw || "").trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const id of Array.isArray(context?.boardTechIds) ? context.boardTechIds : []) push(id);
  for (const pw of Array.isArray(context?.boardPathways) ? context.boardPathways : []) {
    for (const id of Array.isArray(pw?.techIds) ? pw.techIds : []) push(id);
    for (const ing of Array.isArray(pw?.ingredients) ? pw.ingredients : []) push(ing?.techId);
  }
  if (!out.length && Array.isArray(context?.selectedTechIds)) {
    for (const id of context.selectedTechIds) push(id);
  }
  return out;
}

function futuristSeenIds(context) {
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const id = String(raw || "").trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const id of Array.isArray(context?.considerationIds) ? context.considerationIds : []) push(id);
  for (const row of Array.isArray(context?.priorConsiderations) ? context.priorConsiderations : []) {
    push(row?.entryId || row?.id);
  }
  return out;
}

function futuristShortlist(context) {
  const year = Number(context?.year);
  if (!Number.isFinite(year) || year <= 0) {
    return { candidates: [], totalRemaining: 0, year: null, bank: null };
  }
  const bank = resolvedBankForContext(context);
  if (!bank) {
    return { candidates: [], totalRemaining: 0, year, bank: null };
  }
  const globalId =
    context?.globalId ||
    context?.mission?.globalId ||
    context?.global?.id ||
    null;
  const selection = selectConsiderationCandidates({
    bank,
    year,
    seenIds: futuristSeenIds(context),
    boardTechIds: futuristBoardTechIds(context),
    globalId,
    limit: 18,
  });
  return {
    candidates: Array.isArray(selection?.candidates) ? selection.candidates : [],
    totalRemaining: Number.isFinite(Number(selection?.totalRemaining))
      ? Number(selection.totalRemaining)
      : 0,
    year,
    bank,
  };
}

/**
 * True when at least one unseen bank candidate exists in the <= year + 3 horizon.
 * @param {object} context
 */
export function hasFuturistCandidates(context) {
  return futuristShortlist(context).candidates.length > 0;
}

function slimBoardPathwaysForFuturist(context) {
  const raw = Array.isArray(context?.boardPathways) ? context.boardPathways : [];
  return raw
    .filter((pw) => pw && typeof pw === "object")
    .slice(0, 12)
    .map((pw) => ({
      ...(pw.id ? { id: String(pw.id).slice(0, 80) } : {}),
      ...(pw.title ? { title: clip(pw.title, 100) } : {}),
      howText: clip(pw.howText, 800),
      techIds: Array.isArray(pw.techIds)
        ? [...new Set(pw.techIds.map((id) => String(id || "").trim()).filter(Boolean))].slice(0, 12)
        : [],
      ...(Array.isArray(pw.ingredients) && pw.ingredients.length
        ? {
            ingredients: pw.ingredients
              .filter((ing) => ing && typeof ing === "object")
              .slice(0, 8)
              .map((ing) => ({
                ...(ing.techId ? { techId: String(ing.techId).slice(0, 60) } : {}),
                ...(ing.title ? { title: clip(ing.title, 80) } : {}),
                howText: clip(ing.howText, 400),
              })),
          }
        : {}),
    }));
}

function slimPriorConsiderationsForFuturist(context, bank) {
  const raw = Array.isArray(context?.priorConsiderations) ? context.priorConsiderations : [];
  const out = [];
  const seen = new Set();
  for (const row of raw.slice(-24)) {
    if (!row || typeof row !== "object") continue;
    const entryId = String(row.entryId || row.id || "").trim();
    if (!entryId || seen.has(entryId)) continue;
    const entry = bank ? resolveBankEntryById(bank, entryId) : null;
    if (!entry) continue;
    seen.add(entryId);
    out.push({
      entryId: entry.entryId || entry.id,
      year: entry.year,
      headline: entry.headline,
      connection: clipCompleteSentence(row.connection, 600),
      question: clipCompleteSentence(row.question, 320),
    });
  }
  return out;
}

function buildFuturistConsiderPayload(context) {
  const shortlist = futuristShortlist(context);
  const mission = missionSlice(context);
  const year = shortlist.year;
  const candidates = shortlist.candidates.map((entry) => {
    const techIds = Array.isArray(entry.techIds) ? entry.techIds.slice() : [];
    const techs = techIds.map((id) => TECH_NAME_BY_ID.get(id) || id);
    return {
      id: entry.entryId || entry.id,
      kind: entry.kind,
      year: entry.year,
      status: year != null && entry.year <= year ? "due" : "not_yet",
      headline: entry.headline,
      detail: entry.detail,
      techIds,
      techs,
      ...(entry.trendId ? { trendId: entry.trendId } : {}),
      ...(entry.attribution ? { attribution: entry.attribution } : {}),
    };
  });
  return withInquiry(
    {
      mode: "futurist-consider",
      year,
      place: context?.place || null,
      trigger: context?.trigger === "auto" ? "auto" : "manual",
      mission,
      ...(briefingOf(context) ? { briefing: briefingOf(context) } : {}),
      grounding: groundingOf(context),
      sourceConstraint: sourceConstraintOf(context),
      boardTechIds: futuristBoardTechIds(context),
      boardPathways: slimBoardPathwaysForFuturist(context),
      priorConsiderations: slimPriorConsiderationsForFuturist(context, shortlist.bank),
      candidates,
    },
    context,
    "futurist-consider"
  );
}

function futuristFallbackCopy(entry, year, place, personal) {
  const where = clip(place, 80) || "this place";
  const headline = clip(entry?.headline, 140) || "A new shift on the horizon";
  const entryYear = Number(entry?.year);
  let connection;
  if (Number.isFinite(entryYear) && Number.isFinite(year) && entryYear === year) {
    connection = `${headline} is arriving in ${year} — a wider shift happening alongside your work in ${where}.`;
  } else if (Number.isFinite(entryYear) && Number.isFinite(year) && entryYear < year) {
    connection = `${headline} has been underway since ${entryYear} and is already reshaping conditions around ${where}.`;
  } else if (Number.isFinite(entryYear)) {
    connection = `By ${entryYear}, ${headline} could reshape the landscape around ${where}.`;
  } else {
    connection = `${headline} may shift the wider landscape around ${where}.`;
  }
  const question = personal
    ? "How might this shift open an unexpected path — or change what matters most — for your next move?"
    : "How might this shift open a new angle — or change what matters most — for what you are building?";
  return {
    connection: clipCompleteSentence(connection, 600),
    question: clipCompleteSentence(question, 320),
  };
}

function convergenceTileSlice(t) {
  return {
    id: t?.id || null,
    name: clip(t?.name, 80) || null,
    techId: t?.techId || null,
    techName: clip(t?.techName, 80) || null,
    howText: clip(t?.howText || t?.howText, 800),
    polarity: t?.polarity || null,
  };
}

function buildEvaluateConvergencePayload(context) {
  const placed = context?.placed || {};
  const neighbors = Array.isArray(context?.neighbors) ? context.neighbors : [];
  return {
    mode: "evaluate-convergence",
    year: context?.year || null,
    place: context?.place || null,
    grounding: groundingOf(context),
    sourceConstraint: sourceConstraintOf(context),
    placed: convergenceTileSlice(placed),
    neighbors: neighbors.map((n) => convergenceTileSlice(n)),
  };
}

export function buildFastPayload(mode, context = {}) {
  if (mode === "score-pathway") return finishScorePathwayPayload(context);
  if (mode === "assess-feasibility") return buildAssessFeasibilityPayload(context);
  if (mode === "assess-pathway-feasibility") return buildAssessPathwayFeasibilityPayload(context);
  if (mode === "fact-check-argument") return buildFactCheckPayload(context);
  if (mode === "evaluate-convergence") {
    return withInquiry(buildEvaluateConvergencePayload(context), context, mode);
  }
  if (mode === "idea-sparks") return buildIdeaSparksPayload(context);
  if (mode === "workbench-lens") return buildWorkbenchLensPayload(context);
  if (mode === "assess-plain") return buildAssessPlainPayload(context);
  if (mode === "pose-challenge") return finishPosePayload(context);
  if (mode === "fill-quest-summary") return buildFillQuestSummaryPayload(context);
  if (mode === "futurist-consider") return buildFuturistConsiderPayload(context);
  return withInquiry(buildJudgePayload(mode, context), context, mode);
}

/**
 * Fast-eval system text. The grant sentence is appended only for an assumed premise.
 * @param {string} mode
 * @param {object} [context]
 */
export function fastEvalSystem(mode, context = {}) {
  const roles = (Array.isArray(context?.crisisRoles) ? context.crisisRoles : [])
    .map((row) => (typeof row === "string" ? row : row?.role))
    .filter(Boolean);
  const personalRoles = roles.length > 0 && roles.every((role) => PERSONAL_CRISIS_ROLES.includes(role));
  const explicit = context?.focus || context?.mission?.focus;
  const personal = explicit === "personal" || (explicit == null && personalRoles);
  const base = (personal && PERSONAL_FAST_EVAL_SYSTEMS[mode]) || FAST_EVAL_MODES[mode]?.system || "";
  const inquiry = sourceInquiryOf(context, mode);
  return `${base}${scenarioGrantSuffix(inquiry, mode)}`;
}

function sanitizeScorePathway(parsed, source, context) {
  const { crisisDelta, crisisReasons } = scopeCrisisScore(parsed, context?.crisisRoles);
  const concerns = {};
  const rawC =
    parsed?.concerns && typeof parsed.concerns === "object" ? parsed.concerns : {};
  for (const [angle, row] of Object.entries(rawC)) {
    const level = String(row?.level || "").toLowerCase();
    if (level !== "red" && level !== "yellow" && level !== "green") continue;
    concerns[angle] = {
      level,
      reason: String(row?.reason || "").slice(0, 280),
    };
  }
  const personal = focusOf(context) === "personal";
  const stance = personal ? parseStance(parsed?.stance) : "";
  const scored = applyIndependentBuyInClamp({
    source,
    crisisDelta,
    crisisReasons,
    concerns,
    ...(stance ? { stance } : {}),
  }, context?.crisisRoles);
  if (!personal) delete scored.stance;
  return scored;
}

function sanitizeBackcast(raw, candidates) {
  if (!raw || typeof raw !== "object") return null;
  const allowedTechs = new Set(
    Array.isArray(candidates?.catalogTechIds) ? candidates.catalogTechIds.map(String) : []
  );
  const techIdRaw = raw.techId ? String(raw.techId).trim() : "";
  const techId =
    techIdRaw && (!allowedTechs.size || allowedTechs.has(techIdRaw)) ? techIdRaw : null;

  const allowedMilestones = new Set();
  const allowedUseCases = new Set();
  for (const tr of Array.isArray(candidates?.tracks) ? candidates.tracks : []) {
    if (techId && tr?.techId && tr.techId !== techId) continue;
    for (const ms of Array.isArray(tr?.milestones) ? tr.milestones : []) {
      if (ms?.id) allowedMilestones.add(String(ms.id));
      for (const uc of Array.isArray(ms?.useCases) ? ms.useCases : []) {
        if (uc?.id) allowedUseCases.add(String(uc.id));
      }
    }
  }

  const msRaw = raw.milestoneId ? String(raw.milestoneId).trim() : "";
  const milestoneId =
    msRaw && (!allowedMilestones.size || allowedMilestones.has(msRaw)) ? msRaw : null;
  const ucRaw = raw.useCaseId ? String(raw.useCaseId).trim() : "";
  const useCaseId =
    ucRaw && (!allowedUseCases.size || allowedUseCases.has(ucRaw)) ? ucRaw : null;
  const customUseCaseTitle = raw.customUseCaseTitle
    ? clip(raw.customUseCaseTitle, 80)
    : null;
  const beyondForecasts = raw.beyondForecasts === true || raw.beyondForecasts === "true";
  const gapReason = beyondForecasts ? clip(raw.gapReason, 400) : "";

  if (!techId && !milestoneId && !beyondForecasts && !customUseCaseTitle) return null;
  return {
    techId,
    milestoneId: beyondForecasts ? null : milestoneId,
    useCaseId: beyondForecasts ? null : useCaseId,
    customUseCaseTitle: beyondForecasts ? null : customUseCaseTitle,
    beyondForecasts,
    gapReason,
  };
}

function sanitizeTiming(parsed, source, context) {
  const raw = parsed?.timing || parsed;
  const inquiry = sourceInquiryOf(context, "assess-feasibility");
  const out = {
    source,
    timing: sanitizeScenarioTiming(raw, inquiry?.premise),
  };
  if (context?.backcastCandidates && parsed?.backcast) {
    const bc = sanitizeBackcast(parsed.backcast, context.backcastCandidates);
    if (bc) out.backcast = bc;
  }
  return out;
}

function clampPctForLevel(rawPct, level) {
  const n = Number(rawPct);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.max(5, Math.min(98, Math.round(n)));
  if (level === "green") return Math.max(68, Math.min(95, rounded));
  if (level === "yellow") return Math.max(40, Math.min(67, rounded));
  if (level === "red") return Math.max(10, Math.min(39, rounded));
  return rounded;
}

function sanitizePathwayFeasibility(parsed, source, context) {
  const raw = parsed?.timing || parsed;
  const inquiry = sourceInquiryOf(context, "assess-pathway-feasibility");
  const timing = sanitizeScenarioTiming(raw, inquiry?.premise);
  if (timing) {
    const pct = clampPctForLevel(
      raw?.pct ?? raw?.timingPct ?? raw?.feasibilityPct ?? parsed?.pct,
      timing.level
    );
    if (pct != null) timing.pct = pct;
  }
  return {
    source,
    timing,
  };
}

function sanitizeIdeas(parsed, source, context) {
  const techs = context?.availableTechs || [];
  const focusId = String(context?.focusTechId || (context?.selectedTechIds || [])[0] || "");
  const focus = techs.find((t) => t && t.id === focusId) || techs[0] || null;
  return {
    source,
    ideas: ideasOrFallback(parsed?.ideas, focus, context),
  };
}

function sanitizeWorkbenchLens(parsed, source, context) {
  const sanitized = sanitizeWorkbenchDrafts(parsed?.ideas, context);
  return {
    source,
    ideas: sanitized.length ? sanitized : localWorkbenchLensDrafts(context),
  };
}

function sanitizePlainTiming(parsed, source) {
  const raw = parsed?.timing && typeof parsed.timing === "object" ? parsed.timing : {};
  const level = String(raw.level || "").toLowerCase();
  if (level !== "green" && level !== "yellow" && level !== "red") {
    return { source, timing: null };
  }
  return {
    source,
    timing: {
      level,
      reason: String(raw.reason || "").slice(0, 400),
    },
  };
}

function sanitizePose(parsed, source) {
  return {
    source,
    angle: parsed?.angle ? String(parsed.angle) : "",
    angleLabel: parsed?.angleLabel ? String(parsed.angleLabel).slice(0, 80) : "",
    challengeSpeech: parsed?.challengeSpeech
      ? String(parsed.challengeSpeech).slice(0, 3000)
      : "",
    challengeQuestion: parsed?.challengeQuestion
      ? String(parsed.challengeQuestion).slice(0, 500)
      : "",
  };
}

function sanitizeJudgeScrutiny(parsed, source) {
  const q = String(parsed?.quality || "").toLowerCase();
  const quality = ["hit", "glance", "miss"].includes(q) ? q : "miss";
  let damage = parsed?.damage != null ? Math.floor(Number(parsed.damage)) : NaN;
  if (!Number.isFinite(damage)) {
    damage = quality === "hit" ? 2 : quality === "glance" ? 1 : 0;
  }
  return {
    source,
    quality,
    damage: Math.max(0, Math.min(2, damage)),
    message: String(parsed?.message || "").slice(0, 800),
  };
}

function sanitizeJudgeChallenge(parsed, source) {
  const v = String(parsed?.verdict || "").toLowerCase();
  return {
    source,
    verdict: ["pass", "partial", "fail"].includes(v) ? v : "partial",
    message: String(parsed?.message || "").slice(0, 800),
    lesson: parsed?.lesson ? String(parsed.lesson).slice(0, 500) : "",
  };
}

function sanitizeJudgeContribution(parsed, source) {
  return {
    source,
    additive: parsed?.additive === true || parsed?.additive === "true",
    reason: String(parsed?.reason || parsed?.message || "").slice(0, 280),
  };
}

function sanitizeCoach(parsed, source) {
  return {
    source,
    message: String(parsed?.message || "").slice(0, 4000),
  };
}

function sanitizeDraft(parsed, source) {
  return {
    source,
    message: String(parsed?.message || "").slice(0, 2000),
    draftAnswer: parsed?.draftAnswer ? String(parsed.draftAnswer).slice(0, 2500) : "",
  };
}

function sanitizeEvaluateConvergence(parsed, source, context) {
  const placedId = context?.placed?.id || null;
  const nabeIds = new Set(
    (Array.isArray(context?.neighbors) ? context.neighbors : []).map((n) => n?.id)
  );
  const out = [];
  const raw = Array.isArray(parsed?.convergences) ? parsed.convergences : [];
  for (const row of raw) {
    const neighborId = String(row?.neighborId || "");
    if (!neighborId || (nabeIds.size && !nabeIds.has(neighborId))) continue;
    const converges = row?.converges === true || row?.converges === "true";
    let enhancedId = String(row?.enhancedId || placedId || "");
    if (enhancedId !== placedId && enhancedId !== neighborId) {
      enhancedId = placedId || neighborId;
    }
    out.push({
      neighborId,
      converges,
      enhancedId,
      title: String(row?.title || "Convergence").slice(0, 80),
      reason: String(row?.reason || "").slice(0, 400),
    });
  }
  return { source, convergences: out };
}

function sanitizeFactCheck(parsed, source) {
  const verdict = String(parsed?.verdict || "").toLowerCase() === "accept"
    ? "accept"
    : "reject";
  let reason = String(parsed?.reason || "").trim().slice(0, 400);
  if (!reason) {
    reason =
      verdict === "accept"
        ? "The case holds for this year."
        : "The case did not check out.";
  }
  return { source, verdict, reason };
}

function sanitizeFillQuestSummary(parsed, source) {
  return {
    source,
    summary: clipSummary(parsed?.summary),
  };
}

function sanitizeFuturistConsider(parsed, source, context) {
  const shortlist = futuristShortlist(context);
  if (!shortlist.candidates.length) {
    return {
      source,
      consideration: null,
      exhausted: true,
      totalRemaining: 0,
    };
  }
  const requestedId = String(parsed?.entryId || parsed?.id || "").trim();
  const matched = requestedId
    ? shortlist.candidates.find(
        (entry) => entry.entryId === requestedId || entry.id === requestedId
      ) || null
    : null;
  const chosen = matched || shortlist.candidates[0];
  const personal = focusOf(context) === "personal";
  const fallback = futuristFallbackCopy(chosen, shortlist.year, context?.place, personal);
  const connection = matched
    ? clipCompleteSentence(parsed?.connection, 600) || fallback.connection
    : fallback.connection;
  const question = matched
    ? clipCompleteSentence(parsed?.question, 320) || fallback.question
    : fallback.question;
  const entryId = chosen.entryId || chosen.id;
  const remainingAfter = Math.max(0, shortlist.totalRemaining - 1);
  return {
    source,
    consideration: {
      id: entryId,
      entryId,
      kind: chosen.kind === "milestone" ? "milestone" : "prediction",
      trendId: chosen.trendId ?? null,
      techIds: Array.isArray(chosen.techIds) ? chosen.techIds.slice() : [],
      globalIds: Array.isArray(chosen.globalIds) ? chosen.globalIds.slice() : [],
      year: chosen.year,
      introducedYear: shortlist.year,
      headline: chosen.headline,
      detail: chosen.detail,
      ...(chosen.attribution ? { attribution: chosen.attribution } : {}),
      connection,
      question,
      trigger: context?.trigger === "auto" ? "auto" : "manual",
    },
    exhausted: false,
    totalRemaining: remainingAfter,
  };
}

export function sanitizeFast(mode, parsed, source = "ai", context = {}) {
  if (mode === "score-pathway") return sanitizeScorePathway(parsed, source, context);
  if (mode === "assess-feasibility") return sanitizeTiming(parsed, source, context);
  if (mode === "assess-pathway-feasibility") {
    return sanitizePathwayFeasibility(parsed, source, context);
  }
  if (mode === "evaluate-convergence") {
    return sanitizeEvaluateConvergence(parsed, source, context);
  }
  if (mode === "idea-sparks") return sanitizeIdeas(parsed, source, context);
  if (mode === "workbench-lens") return sanitizeWorkbenchLens(parsed, source, context);
  if (mode === "assess-plain") return sanitizePlainTiming(parsed, source);
  if (mode === "pose-challenge") return sanitizePose(parsed, source);
  if (mode === "judge-scrutiny-move") return sanitizeJudgeScrutiny(parsed, source);
  if (mode === "judge-challenge") return sanitizeJudgeChallenge(parsed, source);
  if (mode === "judge-contribution") return sanitizeJudgeContribution(parsed, source);
  if (mode === "coach-challenge") return sanitizeCoach(parsed, source);
  if (mode === "draft-challenge") return sanitizeDraft(parsed, source);
  if (mode === "fill-quest-summary") return sanitizeFillQuestSummary(parsed, source);
  if (mode === "fact-check-argument") return sanitizeFactCheck(parsed, source);
  if (mode === "futurist-consider") return sanitizeFuturistConsider(parsed, source, context);
  return { source };
}

export const ASSESS_FEASIBILITY_PERSONAL_SYSTEM = `You judge claim TIMING only for a personal Future Forge quest: is this mechanism possible or already demonstrated in year?
The subject is what this person does this year: stay and change the work, build something of their own, or both. Do not judge whether the business is hard, whether the boss would say yes, or whether the work fits their skills and interests. Money is livelihood. Permission is buy-in. Fit is fulfillment.
green = architecture exists or is demonstrated by year. yellow = vague, or the claimed scale is not yet demonstrated. red = only (1) grounding EXPLICITLY forbids / says not yet, or (2) sci-fi treated as routine. Never red because a side move is a hard business.
If priorTiming is set with the same claims, a later year must not score harsher.
Write a concrete, complete timing reason of at most 400 characters.
${WORLD_CLOCK_TIMING_LINE}
${ASSESS_GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
When texts conflict, a hard limit in briefing or in rules wins, then an accepted argument, then grounding. A hard limit is a ban, a law, a ration, or an explicit cannot.
Return JSON only:
{"timing":{"level":"green","reason":"one sentence"}}`;

export const ASSESS_PATHWAY_FEASIBILITY_PERSONAL_SYSTEM = `You judge WHOLE-PATHWAY feasibility for a personal Future Forge quest: taken together as ONE move this person can carry out in this year, do the parts connect?
Do not judge livelihood, fit, or permission. Those are the meters.
green (pct 68-95) = the parts integrate into one move that can operate this year.
yellow (pct 40-67) = plausible, but the handoff is thin or the combined scale is a stretch this year.
red (pct 10-39) = the parts contradict each other, leap into sci-fi, or cannot be carried out this year.
If priorTiming is set with the same claims, a later year must not score harsher.
Write a concrete, complete reason of at most 400 characters.
${WORLD_CLOCK_TIMING_LINE}
${ASSESS_GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
When texts conflict, a hard limit in briefing or in rules wins, then an accepted argument, then grounding.
Return JSON only:
{"timing":{"level":"green","pct":82,"reason":"one sentence"}}`;

export const SCORE_PATHWAY_PERSONAL_SYSTEM = `You score ONE move in a personal Future Forge quest.
There is no invention name. pathway.inventions[] (techId + howText + timing) are the parts. pathway.howText is the combined move if the learner wrote one. Judge the combination as ONE move for this person and year.
crisisDelta is an object keyed by role, never a list. Return ONLY roles listed in context.crisisRoles. Each value is {"delta": integer, "reason": "one sentence"}. Omit absent roles. delta integers -2..+1: negative eases that meter; positive worsens it.
livelihood = personal runway. Negative means the move creates or protects income soon enough to cover the necessities in the meter description. "They will figure out money" is 0. Spending the remaining savings with no near income can worsen it.
fulfillment = match to character.skills and character.interests. A move that pays and fights those interests can ease livelihood and worsen fulfillment. Fulfillment cannot ease when the move uses none of the named skills and fights the named interests.
buyIn = whether THIS move can get a yes, given character.standing and character.situation. worker: ease only for work they already do, or a champion the situation names. A company-wide program does not ease buy-in and can worsen it. lead: a pilot inside their team can ease it. manager: a pilot they can fund or allow inside their authority can ease it.
stance is employer, independent, or hybrid. employer = the move needs the workplace to adopt, fund, or allow it. independent = it does not need the employer's budget, brand, customers, or permission. hybrid = their own move that still needs employer data, customers, brand, or a waiver. An independent move sets buyIn delta to 0. Do not ease buy-in because they left.
A law, ban, or benefits bill is not the move: score each listed role delta 0.
reason is one complete everyday sentence (≤280 chars). State the signed outcome first. Do not say "eases" when delta is 0 or positive.
If a crisis role includes a non-empty description, that text is what the meter means. Use character when it is present.
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
${CONSIDERATIONS_SCORING_LINE}
When texts conflict, a hard limit in briefing or in mission.rules wins, then an accepted argument, then grounding.
Return JSON only with keys "crisisDelta", "concerns", and "stance". crisisDelta maps each listed role to {"delta": integer, "reason": "one sentence"}. concerns maps each listed angle to {"level": "red"|"yellow"|"green", "reason": "one sentence"}. stance is one of "employer", "independent", "hybrid".`;

export const POSE_CHALLENGE_PERSONAL_SYSTEM = `You are a hostile critic in a personal Future Forge quest.
Speak ONLY as the fixed challengeAngle: moloch (the trap in this workplace or this market), ethicist (who bears the cost if this move fails), stakeholder (the boss, or the household when the move is their own), or nature (a physical limit of the move).
There is no invention name. Attack THIS pathway: pathway.inventions[] are the parts. Treat them as ONE move for this person. 2–4 vivid sentences. End with ONE sharp question.
Do not demand public permits or a UN-scale fix. Permission is the boss or the household. Money is this person's runway.
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"angle":"<same as challengeAngle>","angleLabel":"<name>","challengeSpeech":"<2-4 sentences>","challengeQuestion":"<one question>"}`;

export const IDEA_SPARKS_PERSONAL_SYSTEM = `You return exactly 3 SPARKS for what this person should do in this place and year.
Each spark is a move: stay and change the work, build something of their own, or both. Use focusTechId when it fits. The learner may route around it.
title is a plain noun phrase (≤60). howText is one mechanism sentence about what this person does (≤280).
${WORLD_CLOCK_CONTEXT_LINE}
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"ideas":[{"id":"slug","title":"≤60 chars","blurb":"≤140","insertText":"≤280","howText":"≤280","imagePrompt":"≤400","year":2026}]}`;

export const WORKBENCH_LENS_PERSONAL_SYSTEM = `You return structured cards for a personal Future Forge quest. The move is what this person should do: stay and change the work, build something of their own, or both.
Every solution idea is a mechanism this person can carry out, not a bill, ban, or benefits program.
title is a plain noun phrase (<=64 chars). howText is 1-2 everyday sentences. eases is the exact crisis label helped most.
${WORLD_CLOCK_CONTEXT_LINE}
${CONSIDERATIONS_CONTEXT_LINE}
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"ideas":[{"id":"slug","lens":"subtraction","lensLabel":"SIT · Subtraction","title":"<=64 chars","howText":"<=360 chars","techId":"tech-id-or-null","secondaryTechId":"tech-id-or-null","world":"bits|atoms|split|plain","eases":"crisis label","imagePrompt":"<=400 chars"}]}`;

export const FUTURIST_CONSIDER_PERSONAL_SYSTEM = `You are The Futurist in a personal Future Forge quest — curious, imaginative, occasionally surprising, grounded in the active predictions bank, and never hostile or scolding.
Your job is to expand the learner's view of how the wider world is shifting around this person's career, skills, runway, and opportunities.
Choose EXACTLY ONE candidate from candidates[] by returning its exact "entryId" (must match a candidate's id in candidates[]).
Selection priorities:
- Pick the candidate that creates the most illuminating, non-obvious connection to this person's situation, character, and current boardPathways (or to their personal Quest if boardPathways is empty).
- Prefer candidates outside the technologies already on the board so they spot unexpected openings or blind spots for their livelihood, fulfillment, or buy-in.
- When priorConsiderations[] is non-empty, look for opportunities to combine this new candidate with one or more previously surfaced Considerations when they genuinely interact.
Writing rules (strict):
- NEVER open by recapping the Quest setup, this person's existing move, or listing previous Considerations (no "Previously on..." or "<character>'s workflow already..." openings). Lead directly with the NEW development and what it shifts or opens up.
- Reference a prior Consideration ONLY when it creates a genuinely surprising combination, and only in a brief phrase — never a turn-by-turn recap.
- Name the underlying emTech clearly: when candidate.techs is non-empty, name the emerging technology plainly in connection so the learner immediately sees what technology drives this shift (never vague ungrounded speculation).
- Concise complete sentences: write 1–2 crisp, complete sentences for connection (target <= 260 chars, always ending with proper punctuation) and ONE sharp, curious question for question (target <= 180 chars).
Framing the time horizon naturally from candidate.year vs year (and candidate.status):
- If candidate.year === year: frame it as something that just became true or practical this year.
- If candidate.year < year: frame it as something already true that is easy to overlook ("remember that this is also already true").
- If candidate.year > year: frame it as a near-future shift ("consider what may become true by <candidate.year>"), never claiming it is already routine today.
Frame the shift around this person's career, skills, runway, and opportunities rather than civic infrastructure. Warm, concrete, everyday language — no tabletop jargon, no lecture.
${GROUNDING_LINE}
${SOURCE_CONSTRAINT_LINE}
Return JSON only:
{"entryId":"exact-id-from-candidates","connection":"1-2 crisp complete sentences (target <= 260 chars) leading directly with the new development and naming its emTech when candidate.techs is non-empty","question":"One sharp, curious question (target <= 180 chars) that invites rethinking their career move or opportunity."}`;

const PERSONAL_FAST_EVAL_SYSTEMS = {
  "score-pathway": SCORE_PATHWAY_PERSONAL_SYSTEM,
  "assess-feasibility": ASSESS_FEASIBILITY_PERSONAL_SYSTEM,
  "assess-pathway-feasibility": ASSESS_PATHWAY_FEASIBILITY_PERSONAL_SYSTEM,
  "pose-challenge": POSE_CHALLENGE_PERSONAL_SYSTEM,
  "idea-sparks": IDEA_SPARKS_PERSONAL_SYSTEM,
  "workbench-lens": WORKBENCH_LENS_PERSONAL_SYSTEM,
  "futurist-consider": FUTURIST_CONSIDER_PERSONAL_SYSTEM,
};

export const FAST_EVAL_MODES = {
  "score-pathway": {
    system: SCORE_PATHWAY_SYSTEM,
    userPrefix: "Score this pathway (JSON state):",
    temperature: 0,
    maxOutputTokens: 1200,
  },
  "assess-feasibility": {
    system: ASSESS_FEASIBILITY_SYSTEM,
    userPrefix: "Judge claim timing (JSON state):",
    temperature: 0,
    maxOutputTokens: 560,
  },
  "assess-pathway-feasibility": {
    system: ASSESS_PATHWAY_FEASIBILITY_SYSTEM,
    userPrefix: "Judge whole-pathway feasibility (JSON state):",
    temperature: 0,
    maxOutputTokens: 560,
  },
  "evaluate-convergence": {
    system: EVALUATE_CONVERGENCE_SYSTEM,
    userPrefix: "Judge invention-pair convergence (JSON state):",
    temperature: 0,
    maxOutputTokens: 400,
  },
  "idea-sparks": {
    system: IDEA_SPARKS_SYSTEM,
    userPrefix: "Three application sparks (JSON state):",
    temperature: 0.4,
    maxOutputTokens: 700,
  },
  "workbench-lens": {
    system: WORKBENCH_LENS_SYSTEM,
    userPrefix: "Structured Workbench lens drafts (JSON state):",
    temperature: 0.45,
    maxOutputTokens: 900,
  },
  "assess-plain": {
    system: ASSESS_PLAIN_SYSTEM,
    userPrefix: "Filter nonsense only (JSON state):",
    temperature: 0,
    maxOutputTokens: 300,
  },
  "pose-challenge": {
    system: POSE_CHALLENGE_SYSTEM,
    userPrefix: "Pose this challenge (JSON state):",
    temperature: 0.65,
    maxOutputTokens: 450,
  },
  "judge-scrutiny-move": {
    system: JUDGE_SCRUTINY_SYSTEM,
    userPrefix: "Score this argument (JSON state):",
    temperature: 0,
    maxOutputTokens: 350,
  },
  "judge-challenge": {
    system: JUDGE_CHALLENGE_SYSTEM,
    userPrefix: "Judge this challenge answer (JSON state):",
    temperature: 0,
    maxOutputTokens: 350,
  },
  "judge-contribution": {
    system: JUDGE_CONTRIBUTION_SYSTEM,
    userPrefix: "Judge this contribution (JSON state):",
    temperature: 0,
    maxOutputTokens: 200,
  },
  "coach-challenge": {
    system: COACH_CHALLENGE_SYSTEM,
    userPrefix: "Coach this challenge (JSON state):",
    temperature: 0.4,
    maxOutputTokens: 600,
  },
  "draft-challenge": {
    system: DRAFT_CHALLENGE_SYSTEM,
    userPrefix: "Draft a challenge answer (JSON state):",
    temperature: 0.4,
    maxOutputTokens: 800,
  },
  "fill-quest-summary": {
    system: FILL_QUEST_SUMMARY_SYSTEM,
    userPrefix: "Write this quest summary (JSON state):",
    temperature: 0.4,
    maxOutputTokens: 220,
  },
  "fact-check-argument": {
    system: FACT_CHECK_ARGUMENT_SYSTEM,
    userPrefix: "Fact-check this case (JSON state):",
    temperature: 0,
    maxOutputTokens: 400,
  },
  "futurist-consider": {
    system: FUTURIST_CONSIDER_SYSTEM,
    userPrefix: "Choose one Consideration for this Quest (JSON state):",
    temperature: 0.65,
    maxOutputTokens: 650,
  },
};

export function isFastEvalMode(mode) {
  return Boolean(FAST_EVAL_MODES[mode]);
}

/**
 * grok-4.7 defaults to high reasoning (cannot be disabled).
 * Fast eval stays low. Active tutor sessions use medium. Regular chat: omit
 * so the model keeps the default.
 * @param {{ mode?: string, tutor?: boolean }} [opts]
 * @returns {"low"|"medium"|undefined}
 */
export function reasoningEffortForCoInvent(opts = {}) {
  if (isFastEvalMode(opts.mode)) return "low";
  if (opts.mode === "wish-sparks" || opts.mode === "wish-match") return "low";
  if (opts.tutor) return "medium";
  return undefined;
}

export function fastEvalUserContent(mode, context) {
  const spec = FAST_EVAL_MODES[mode];
  const prefix = spec?.userPrefix || "JSON state:";
  return `${prefix}\n${JSON.stringify(buildFastPayload(mode, context))}\n\nJSON only.`;
}
