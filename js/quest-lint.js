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
 * Quest lint — warnings (not failures) for authored Quest tiles.
 *
 * Player text is a beat sequence plus a short form (the place, the bigger
 * problem). This module does not grade voice or length. It checks the data
 * the game needs: crisis meters, grounding for the model, shelf reasons,
 * research URLs, and learning-field pairs.
 * Pure; safe for Node tests and the browser.
 */

import {
  splitMarkdownSections,
  splitBodyChunks,
  roleFromHeading,
  normalizeBriefHeading,
} from "./brief-beats.js";
import { DO_NOT_SAY } from "./tech-why.js";
import { plainTextFromMarkdown } from "./md-lite.js";
import { GAME, techById } from "./data.js";
import { baseTechCost } from "./sim/economy.js";

/** What the co-inventor sees of the brief (js/game.js getContext). */
export const BRIEF_AI_CLIP = 2800;
/** What fast-eval sees of grounding (js/server/fast-eval.mjs GROUNDING_CAP). */
export const GROUNDING_AI_CLIP = 3000;
export const WALK_CARD_CAP = 8;

const PERSONAL_GROUNDING_HEADINGS = new Set([
  "the work",
  "technologies",
  "standing",
  "honest limits",
]);

const GROUNDING_HEADINGS = new Set([
  "technology",
  "capabilities",
  "trends & predictions",
  "trends and predictions",
  "trends",
  "predictions",
  "milestone",
  "milestones",
  "unlocks use case(s)",
  "unlocks use cases",
  "unlocks use case",
  "unlocks",
  "use cases",
  "use case",
  "applications",
  "honest limits",
]);

const PLACEHOLDERS = [
  /fill after research/i,
  /replace with/i,
  /a named person does/i,
  /trouble at fictive/i,
  /fictive field site/i,
  /what went wrong at this place/i,
];

/**
 * @param {object} rawTile — parsed JSON as authored
 * @param {object} validated — result of validateQuestTile / validateQuestDocument
 * @param {{ techs?: object[] }} [opts]
 * @returns {{ warnings: { code: string, hint: string }[] }}
 */
export function lintQuestTile(rawTile, validated, opts = {}) {
  /** @type {{ code: string, hint: string }[]} */
  const warnings = [];
  const warn = (code, hint) => warnings.push({ code, hint });
  const tile = rawTile && typeof rawTile === "object" ? rawTile : {};
  const kind = String(validated?.kind || validated?.tile?.kind || tile.kind || "quest");

  if (kind === "module") {
    lintModule(tile, validated, warn);
    return { warnings };
  }

  const mission = validated?.mission || {};
  const missionIn = tile.mission && typeof tile.mission === "object" ? tile.mission : {};
  const pick = (key) => (tile[key] !== undefined ? tile[key] : missionIn[key]);
  const spotlightId = String(mission.spotlight?.techId || tile.spotlight?.techId || "");
  const suggested = Array.isArray(mission.suggested) && mission.suggested.length
    ? mission.suggested.map(String)
    : Array.isArray(missionIn.suggested)
      ? missionIn.suggested.map(String)
      : spotlightId
        ? [spotlightId]
        : [];
  const summary = str(tile.summary || missionIn.summary);
  const title = str(tile.title || missionIn.title);
  const scene = str(missionIn.scene);
  const encourage = str(tile.spotlight?.encourageCopy ?? missionIn.spotlight?.encourageCopy);
  const briefMd = str(missionIn.briefMd);
  const beats = Array.isArray(pick("briefBeats")) ? pick("briefBeats") : [];

  /** @type {[string, string][]} */
  const playerFields = [
    ["title", title],
    ["summary", summary],
    ["scene", scene],
    ["encourageCopy", encourage],
    ["briefMd", plainTextFromMarkdown(briefMd)],
    ...beats.map((b, i) => [`briefBeats[${i}]`, plainTextFromMarkdown(str(b?.bodyMd))]),
  ];

  const focus = mission.focus === "personal" || pick("focus") === "personal" ? "personal" : "world";
  lintBrief(briefMd, warn, focus);
  const pressure = missionIn.pressure && typeof missionIn.pressure === "object" ? missionIn.pressure : {};
  /** @type {[string, string][]} */
  const placeholderFields = [
    ["title", title],
    ["summary", summary],
    ["scene", scene],
    ["briefMd", briefMd],
    ["encourageCopy", encourage],
  ];
  for (const [role, meter] of Object.entries(pressure)) {
    if (!meter || typeof meter !== "object") continue;
    placeholderFields.push([`pressure.${role}.label`, str(meter.label)]);
    placeholderFields.push([`pressure.${role}.description`, str(meter.description)]);
  }
  lintPlaceholders(placeholderFields, warn);
  lintDoNotSay(playerFields, pressure, warn);
  lintPressure(pressure, warn, focus);
  lintResourcesAndClock({
    resources: pick("resources"),
    spotlightId,
    pressure,
    mission,
    missionIn,
    techs: opts.techs,
  }, warn);
  lintGrounding(pick("grounding"), warn, focus);
  lintResearch(tile.research, warn);
  lintCompanion(tile, mission, missionIn, warn);
  lintSuggestedWhy(suggested, mission.suggestedWhy || pick("suggestedWhy"), pressure, warn);
  lintLearning(mission, pick, warn);

  return { warnings };
}

/**
 * Print-ready lines for the CLI.
 * @param {{ code: string, hint: string }[]} warnings
 */
export function formatLintWarnings(warnings) {
  return (warnings || []).map((w) => `WARN ${w.code}: ${w.hint}`);
}

// ---------------------------------------------------------------------------

function str(v) {
  return v == null ? "" : String(v);
}

function lintModule(tile, validated, warn) {
  const t = validated?.tile || tile;
  const fields = [
    ["title", str(t.title || tile.title)],
    ["summary", str(t.summary || tile.summary)],
    ["overviewMd", plainTextFromMarkdown(str(t.overviewMd || tile.overviewMd))],
  ];
  lintDoNotSay(fields, {}, warn);
}

function lintBrief(briefMd, warn, focus = "world") {
  if (!briefMd.trim()) return;
  const sections = splitMarkdownSections(briefMd);
  const roles = [];
  let chunkTotal = 0;

  for (const s of sections) {
    roles.push(roleFromHeading(s.title));
    chunkTotal += splitBodyChunks(s.body).length;
  }

  if (focus === "personal") {
    if (!roles.includes("person")) {
      warn("brief_missing_section:person", "No The person section; name who this quest is about and what they can decide.");
    }
    if (!roles.includes("place")) {
      warn("brief_missing_section:place", "No The place section; that is where this person works or lives.");
    }
    if (!roles.includes("change")) {
      warn("brief_missing_section:change", "No What's changing section; that is how the work is shifting.");
    }
    if (roles.includes("strain")) {
      warn(
        "personal_bigger_problem",
        "A personal quest brief includes The bigger problem; keep the story on this person's work."
      );
    }
  } else {
    if (!roles.includes("place")) {
      warn("brief_missing_section:place", "No The place section; that is the local problem in the short form.");
    }
    if (!roles.includes("strain")) {
      warn(
        "brief_missing_section:strain",
        "No The bigger problem section; that is what this scene is an instance of."
      );
    }
  }

  const plain = plainTextFromMarkdown(briefMd);
  if (chunkTotal > WALK_CARD_CAP) {
    warn(
      `brief_cards_over_cap:${chunkTotal}`,
      `The brief would derive ${chunkTotal} walkthrough cards; the engine merges down to ${WALK_CARD_CAP}, so cut paragraphs or author briefBeats.`
    );
  }
  if (plain.length > BRIEF_AI_CLIP) {
    warn(
      `brief_ai_clip:${plain.length}`,
      `The co-inventor reads only the first ${BRIEF_AI_CLIP} characters of the brief; keep the decisive facts early or trim.`
    );
  }
}

function lintPlaceholders(fields, warn) {
  for (const [field, text] of fields) {
    if (!text) continue;
    if (PLACEHOLDERS.some((re) => re.test(text)) || ((field === "title" || field === "summary") && /\(fictive\)/i.test(text))) {
      warn(
        `template_placeholder:${field}`,
        `${field} still carries placeholder text; replace it with the real place and people.`
      );
    }
  }
}

function lintDoNotSay(fields, pressure, warn) {
  const all = [...fields];
  for (const [role, meter] of Object.entries(pressure || {})) {
    if (!meter || typeof meter !== "object") continue;
    all.push([`pressure.${role}.label`, str(meter.label)]);
    all.push([`pressure.${role}.description`, str(meter.description)]);
  }
  for (const [field, text] of all) {
    if (!text) continue;
    const m = DO_NOT_SAY.exec(text);
    if (m) {
      warn(
        `do_not_say:${field}:${m[1]}`,
        `"${m[1]}" is UI or developer jargon that player copy keeps off the page; say it in plain words.`
      );
    }
  }
}

function lintPressure(pressure, warn, focus = "world") {
  if (focus === "personal") {
    const livelihood = pressure.livelihood && typeof pressure.livelihood === "object" ? pressure.livelihood : null;
    const fulfillment = pressure.fulfillment && typeof pressure.fulfillment === "object" ? pressure.fulfillment : null;
    const buyIn = pressure.buyIn && typeof pressure.buyIn === "object" ? pressure.buyIn : null;
    if (fulfillment && Number(fulfillment.pressureRise) > 0) {
      warn(
        "pressure_fulfillment_rises",
        "Fulfillment rises with the calendar; set pressureRise 0 unless this job is actively draining them."
      );
    }
    if (buyIn && Number(buyIn.pressureRise) > 0) {
      warn(
        "pressure_buyin_rises",
        "Buy-in rises with the calendar; set pressureRise 0 unless the workplace door closes even if they stop asking."
      );
    }
    const others = [fulfillment, buyIn].filter(Boolean).map((meter) => Number(meter.pressure));
    if (livelihood && others.length && others.some((start) => Number(livelihood.pressure) <= start)) {
      warn(
        "pressure_livelihood_not_hotter",
        "Livelihood is not the hottest meter; new personal tiles start livelihood at 3 so the runway is the first clock."
      );
    }
    for (const role of ["livelihood", "fulfillment", "buyIn"]) {
      const meter = pressure[role];
      if (meter && typeof meter === "object" && !str(meter.description).trim()) {
        warn(
          `pressure_missing_description:${role}`,
          `pressure.${role} has no description; one or two everyday sentences of what this meter means feed the crisis popup and the AI.`
        );
      }
    }
    return;
  }
  const local = pressure.local && typeof pressure.local === "object" ? pressure.local : null;
  const global = pressure.global && typeof pressure.global === "object" ? pressure.global : null;
  const support = pressure.support && typeof pressure.support === "object" ? pressure.support : null;
  if (support && Number(support.pressureRise) > 0) {
    warn(
      "pressure_support_rises",
      "Support rises with the calendar; set pressureRise 0 unless you mean trust to rot with time."
    );
  }
  if (local && global && Number(local.pressure) <= Number(global.pressure)) {
    warn(
      "pressure_local_not_hotter",
      "Local is not hotter than global; new tiles start local 3 and global 2 so this year's harm is the first act."
    );
  }
  for (const role of ["local", "global", "support"]) {
    const m = pressure[role];
    if (m && typeof m === "object" && !str(m.description).trim()) {
      warn(
        `pressure_missing_description:${role}`,
        `pressure.${role} has no description; one or two everyday sentences of what this meter means here feed the crisis popup and the AI.`
      );
    }
  }
}

function lintResourcesAndClock(
  { resources, spotlightId, pressure, mission, missionIn, techs },
  warn
) {
  const maxBudget = GAME.maxBudget ?? 10;
  const maxWill = GAME.maxWill ?? 5;
  const res = resources && typeof resources === "object" ? resources : {};
  const startingBudget =
    res.startingBudget != null && Number.isFinite(Number(res.startingBudget))
      ? Number(res.startingBudget)
      : GAME.startingBudget ?? 5;
  const startingWill =
    res.startingWill != null && Number.isFinite(Number(res.startingWill))
      ? Number(res.startingWill)
      : GAME.startingWill ?? 3;
  const apMax =
    res.apMax != null && Number.isFinite(Number(res.apMax))
      ? Number(res.apMax)
      : GAME.apMax ?? 3;

  if (
    startingBudget > maxBudget ||
    startingWill > maxWill ||
    apMax < 1 ||
    startingBudget < 0 ||
    startingWill < 0
  ) {
    warn(
      "resources_over_cap",
      `resources override out of capacity bounds (apMax >= 1, startingBudget 0..${maxBudget}, startingWill 0..${maxWill}).`
    );
  }

  if (spotlightId) {
    const tech = Array.isArray(techs)
      ? techs.find((t) => t && t.id === spotlightId) || techById(spotlightId)
      : techById(spotlightId);
    if (tech) {
      const cost = baseTechCost(tech);
      if (cost.budget > startingBudget || cost.will > startingWill) {
        warn(
          `resources_spotlight_unaffordable:${spotlightId}`,
          `Spotlight tech "${spotlightId}" requires ${cost.budget} Budget / ${cost.will} Goodwill, exceeding starting capacity (${startingBudget} Budget / ${startingWill} Goodwill).`
        );
      }
    }
  }

  const startYear = Number(mission?.startYear ?? missionIn?.startYear ?? GAME.startYear ?? 2026);
  const collapseYear = Number(mission?.collapseYear ?? missionIn?.collapseYear ?? startYear + 10);
  if (Number.isFinite(startYear) && Number.isFinite(collapseYear) && collapseYear <= startYear) {
    warn(
      "clock_immediate_collapse:years",
      `collapseYear (${collapseYear}) must be strictly greater than startYear (${startYear}).`
    );
  }
  for (const [role, m] of Object.entries(pressure || {})) {
    if (!m || typeof m !== "object") continue;
    const start = Number(m.pressure);
    const rise = Number(m.pressureRise) || 0;
    if (!Number.isFinite(start)) continue;
    if (start >= 5) {
      warn(
        `clock_immediate_collapse:${role}`,
        `pressure.${role} starts at ${start} (>= 5), collapsing the quest immediately.`
      );
    } else if (rise > 0 && start + rise >= 5) {
      warn(
        `clock_immediate_collapse:${role}`,
        `pressure.${role} (${start}) + pressureRise (${rise}) hits 5 on the very first year tick.`
      );
    }
  }
}

function lintGrounding(grounding, warn, focus = "world") {
  if (typeof grounding !== "string" || !grounding.trim()) {
    warn(
      "grounding_missing",
      "No grounding; the AI has no capability truth for this Quest, so add the emTech → product category → … → honest limits chain."
    );
    return;
  }
  const limitsAt = grounding.search(/^#{1,3}\s+honest limits\b/im);
  if (limitsAt < 0) {
    if (grounding.length > GROUNDING_AI_CLIP) {
      warn(
        "grounding_limits_missing",
        `grounding is ${grounding.length} characters with no Honest limits heading; add one inside the first ${GROUNDING_AI_CLIP} characters.`
      );
    }
  } else if (limitsAt > GROUNDING_AI_CLIP) {
    warn(
      `grounding_limits_past_clip:${limitsAt}`,
      `Honest limits starts at character ${limitsAt}; fast-eval reads only the first ${GROUNDING_AI_CLIP}, so move it up (right after Milestone).`
    );
  }
  for (const s of splitMarkdownSections(grounding)) {
    const key = normalizeBriefHeading(s.title).replace(/[:.]+$/, "");
    if (key === "the place") continue; // preamble before the first heading
    const allowed = focus === "personal" ? PERSONAL_GROUNDING_HEADINGS : GROUNDING_HEADINGS;
    if (!allowed.has(key)) {
      warn(
        `grounding_unknown_heading:${s.title}`,
        `"${s.title}" is not part of the grounding chain; move tutor-only notes to aiTutorContext.`
      );
    }
  }
}

function lintCompanion(tile, mission, missionIn, warn) {
  const raw =
    tile?.companion !== undefined
      ? tile.companion
      : missionIn?.companion !== undefined
        ? missionIn.companion
        : mission?.companion;
  if (!raw || typeof raw !== "object") return;
  const src = raw.source && typeof raw.source === "object" ? raw.source : {};
  const sponsor = str(tile.sponsorName || mission?.sponsorName || missionIn?.sponsorName)
    .trim()
    .toLowerCase();
  if (sponsor) {
    const names = [src.author, src.speaker, src.show, src.publication, raw.partnerName]
      .map((s) => str(s).trim().toLowerCase())
      .filter(Boolean);
    if (names.includes(sponsor)) {
      warn(
        "companion_author_as_sponsor",
        "sponsorName matches the source byline, show, or partner. A source credit is not a sponsor."
      );
    }
  }
  const url = str(src.url).trim();
  const sources = Array.isArray(tile.research?.sources) ? tile.research.sources : [];
  const urls = sources.map((s) => str(typeof s === "string" ? s : s?.url).trim());
  if (url && !urls.includes(url)) {
    warn(
      "companion_source_not_in_research",
      "Put source.url in research.sources. research is the citation and is not shown to the player."
    );
  }
  const invitation = str(raw.invitation).trim();
  const encourage = str(
    tile.spotlight?.encourageCopy ||
      mission?.spotlight?.encourageCopy ||
      missionIn?.spotlight?.encourageCopy
  );
  const brief = str(tile.briefMd || missionIn?.briefMd || mission?.briefMd);
  if (invitation && !encourage.includes(invitation) && !brief.includes(invitation)) {
    warn(
      "companion_invitation_not_in_quest",
      "The invitation should be the Quest ask, inside encourageCopy or briefMd."
    );
  }
  const limits = str(raw.evidence?.limits).trim();
  if (limits && limits.length < 40) {
    warn(
      "companion_limits_thin",
      "evidence.limits should say what the source does not establish, in at least 40 characters."
    );
  }
  if (!raw.exploration) {
    warn(
      "companion_exploration_missing",
      "A source-connected Quest should include companion.exploration. Legacy files stay valid."
    );
  }
}

function lintResearch(research, warn) {
  if (!research || typeof research !== "object") return;
  const sources = research.sources;
  if (Array.isArray(sources) && sources.length === 0) {
    warn("research_sources_empty", "research.sources is an empty array; add the https sources you used or omit the key.");
    return;
  }
  if (!Array.isArray(sources)) {
    warn("research_sources_missing", "research has no sources; cite the advance with https links or omit research.");
    return;
  }
  for (const s of sources) {
    const url = typeof s === "string" ? s : str(s?.url);
    if (!url) continue;
    if (!/^https:\/\//i.test(url)) {
      warn(`research_source_not_https:${url}`, "Sources must be https URLs.");
    }
    if (/https?:\/\/(www\.)?example\.(com|org)\b/i.test(url)) {
      warn(`research_source_placeholder:${url}`, "Replace the example.com placeholder with the real source.");
    }
  }
}

function lintSuggestedWhy(suggested, why, pressure, warn) {
  const labels = Object.values(pressure || {})
    .map((m) => str(m?.label).trim().toLowerCase())
    .filter(Boolean);
  const map = why && typeof why === "object" && !Array.isArray(why) ? why : {};
  for (const id of suggested) {
    const text = str(map[id]).trim();
    if (!text) {
      warn(
        `suggestedWhy_missing:${id}`,
        `No suggestedWhy for ${id}; write one plain sentence (≤120 chars) saying what this family could do here and which meter it eases.`
      );
      continue;
    }
    const low = text.toLowerCase();
    if (labels.length && !labels.some((l) => low.includes(l))) {
      warn(
        `suggestedWhy_no_meter_label:${id}`,
        `suggestedWhy for ${id} names no crisis meter label; include the label verbatim so it ranks first in "What could help here?".`
      );
    }
  }
}

function lintLearning(mission, pick, warn) {
  const isLearning = mission.isLearningModule === true || pick("isLearningModule") === true;
  const lesson = mission.lesson ?? pick("lesson");
  const total = mission.totalLessons ?? pick("totalLessons");
  if ((lesson != null) !== (total != null)) {
    warn(
      "learning_lesson_without_total",
      "lesson and totalLessons must travel together or the progress bar paints nothing."
    );
  }
  if (isLearning && !str(mission.aiTutorContext || pick("aiTutorContext")).trim()) {
    warn(
      "learning_no_tutor_context",
      "isLearningModule is set but there is no aiTutorContext; the tutor has nothing to teach."
    );
  }
}
