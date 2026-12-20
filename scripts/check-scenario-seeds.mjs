#!/usr/bin/env node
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
 * Strict craft linter for shipped quest packs (js/scenario-seeds.js).
 *
 * Usage:
 *   node scripts/check-scenario-seeds.mjs
 *   node scripts/check-scenario-seeds.mjs --themes=asteroid,rogue-si,chem-bio,education
 */

import { GLOBALS, MISSIONS, TECHS } from "../js/data.js";
import { SCENARIO_ANGLE_PACKS } from "../js/scenario-seeds.js";
import {
  deriveBriefBeats,
  splitMarkdownSections,
  splitSentences,
  wordCount,
} from "../js/brief-beats.js";

const VALID_TECH_IDS = new Set(TECHS.map((t) => t.id));
const VALID_SEED_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const FLAGSHIP_MISSION_IDS = new Set(MISSIONS.map((m) => m.id));
const VALID_ROLES = ["local", "global", "support"];
const EXPECTED_BEAT_ROLES = ["place", "obstacle", "strain", "job"];

const BOILERPLATE_PATTERNS = [
  { code: "boilerplate_bigger_problem", re: /\bthis scene is one instance of\b/i },
  { code: "boilerplate_job", re: /\bcan get through this year without the same harm landing again\b/i },
  { code: "workshop_riddle", re: /(?:^|[.!?]\s+)who (?:designs|builds|invents|writes|makes)\b/i },
  { code: "dev_jargon", re: /\b(?:crisis meter|emtech|quest tile|catalog id|unlock the card)\b/i },
];

const BOILERPLATE_WHY_RE = /\bcould help\b.+\bease\b.+\bthis year\b/i;

/**
 * Words that indicate a *bad* thing (higher = worse). If a meter label uses a
 * positive/neutral word (trust, jobs, faith, rights, safety, space, etc.), it
 * must be qualified by one of these negative words so the 0–5 direction is clear.
 */
const NEGATIVE_QUALIFIER_RE =
  /\b(loss|lost|lack|gap|gaps|shortage|deficit|drop|decline|erosion|collapse|crisis|crises|risk|risks|threat|danger|hazard|harm|damage|injury|injuries|illness|disease|death|deaths|bleed|bleeds|outbreak|fever|delay|delays|lag|wait|backlog|blind|blindness|missed|unseen|untracked|unchecked|untested|unverified|false|fake|error|errors|failure|failures|fail|broken|outage|outages|blackout|cutoff|cutoffs|lock|locks|lockout|drift|leak|leaks|spill|contamination|pollution|smoke|glare|flood|floods|flooding|drought|heat|panic|fear|distrust|backlash|friction|pushback|burnout|exhaustion|flight|exit|turnover|absenteeism|dropout|dropouts|debt|cost|costs|burden|strain|overload|crowding|overcrowding|displacement|eviction|hunger|poverty|conflict|escalation|alarm|alarms|miscalculation|proliferation|diversion|misuse|sabotage|abuse|capture|override|runaway|bypass|breach|exposure|waste|scarcity|unmet|stalled|closed|closure|closures|stranded|empty|dry|weak|broken|bottleneck|chokepoint|confusion|noise|interference|slow)\b/i;

const POSITIVE_TRAP_RE =
  /\b(trust|faith|jobs|employment|rights|safety|health|peace|access|coverage|space|capacity|income|wages|revenue|funds|funding|budget|water|power|energy|food|housing|shelter|staff|staffing|teachers|nurses|learning|education|literacy|calendar|days|time|clock|rules|checks|permits|papers|data|memory|truth)\b/i;

function parseArgs(argv) {
  const themes = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--themes=")) {
      themes.push(
        ...a
          .slice("--themes=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (a === "--themes" && argv[i + 1]) {
      themes.push(
        ...argv[i + 1]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
      i += 1;
    }
  }
  return { themeFilter: themes.length ? [...new Set(themes)] : null };
}

/**
 * Lint a single quest entry from SCENARIO_ANGLE_PACKS.
 * @param {string} themeId
 * @param {number} idx
 * @param {object} q
 * @returns {string[]}
 */
export function lintSeedQuest(themeId, idx, q) {
  const issues = [];
  const tag = `${themeId}[${idx}]`;
  const fail = (code, msg) => issues.push(`${tag} ${code}: ${msg}`);

  if (!q || typeof q !== "object") {
    fail("not_object", "quest is not an object");
    return issues;
  }

  // Permanent authoring seedId
  const seedId = typeof q.seedId === "string" ? q.seedId.trim() : "";
  if (!seedId) {
    fail("missing_seedId", "permanent seedId is required");
  } else if (!VALID_SEED_ID_RE.test(seedId)) {
    fail("invalid_seedId", `seedId "${seedId}" must be a lowercase slug (1–80 chars)`);
  } else if (!seedId.startsWith(`${themeId}-`)) {
    fail("seedId_prefix", `seedId "${seedId}" must start with "${themeId}-"`);
  } else if (FLAGSHIP_MISSION_IDS.has(seedId)) {
    fail("seedId_mission_collision", `seedId "${seedId}" collides with flagship MISSIONS id`);
  }

  // Title, places, stakeholder
  const title = String(q.title || "").trim();
  if (title.length < 8 || title.length > 85) {
    fail("title_length", `title must be 8–85 chars (got ${title.length})`);
  }
  if (!Array.isArray(q.places) || !q.places.length || !String(q.places[0] || "").trim()) {
    fail("missing_place", "places must be a non-empty array");
  }
  if (!String(q.stakeholder || "").trim()) {
    fail("missing_stakeholder", "stakeholder is required");
  }

  // Summary
  const summary = String(q.summary || "").trim();
  if (summary.length < 60 || summary.length > 240) {
    fail("summary_length", `summary must be 60–240 chars (got ${summary.length})`);
  }
  for (const p of BOILERPLATE_PATTERNS) {
    if (p.re.test(summary)) fail(`summary_${p.code}`, `summary matched ${p.code}`);
  }

  // briefMd 4-beat structure
  const briefMd = String(q.briefMd || "").trim();
  if (!briefMd) {
    fail("missing_briefMd", "briefMd is required");
  } else {
    const sections = splitMarkdownSections(briefMd);
    const secRoles = sections.map((s) => s.role);
    if (JSON.stringify(secRoles) !== JSON.stringify(EXPECTED_BEAT_ROLES)) {
      fail(
        "brief_headings",
        `briefMd sections must be [place, obstacle, strain, job] (got [${secRoles.join(", ")}])`
      );
    }
    const beats = deriveBriefBeats(briefMd);
    const beatRoles = beats.map((b) => b.role);
    if (JSON.stringify(beatRoles) !== JSON.stringify(EXPECTED_BEAT_ROLES)) {
      fail(
        "brief_beats_count",
        `briefMd must derive exactly 4 beats [place, obstacle, strain, job] (got [${beatRoles.join(", ")}])`
      );
    }
    for (const beat of beats) {
      const text = beat.bodyMd.replace(/\n+/g, " ").trim();
      const words = wordCount(text);
      const sentences = splitSentences(text);
      const minW = beat.role === "job" ? 10 : 14;
      const maxW = beat.role === "job" ? 36 : 55;
      if (words < minW || words > maxW) {
        fail(
          `beat_words_${beat.role}`,
          `${beat.title} has ${words} words (target ${minW}–${maxW})`
        );
      }
      if (sentences.length < 1 || sentences.length > 3) {
        fail(
          `beat_sentences_${beat.role}`,
          `${beat.title} has ${sentences.length} sentences (target 1–3)`
        );
      }
      const avgWords = sentences.length ? words / sentences.length : words;
      if (avgWords > 26) {
        fail(
          `beat_sentence_too_long_${beat.role}`,
          `${beat.title} averages ${avgWords.toFixed(1)} words/sentence (max 26)`
        );
      }
      for (const p of BOILERPLATE_PATTERNS) {
        if (p.re.test(text)) fail(`brief_${beat.role}_${p.code}`, `${beat.title} matched ${p.code}`);
      }
    }
  }

  // Crisis meters
  const meters = q.crisisMeters;
  if (!meters || typeof meters !== "object" || Array.isArray(meters)) {
    fail("missing_crisisMeters", "crisisMeters object is required");
  } else {
    const present = VALID_ROLES.filter((r) => meters[r] != null && meters[r] !== false);
    if (!present.includes("local")) {
      fail("missing_local_meter", "crisisMeters.local is required");
    }
    if (present.length < 2 || present.length > 3) {
      fail("meter_count", `expected 2–3 crisisMeters (got ${present.length})`);
    }
    const labels = new Set();
    for (const role of present) {
      const m = meters[role];
      if (!m || typeof m !== "object" || Array.isArray(m)) {
        fail(`meter_${role}_not_object`, `crisisMeters.${role} must be { label, description }`);
        continue;
      }
      const label = String(m.label || "").trim();
      const desc = String(m.description || "").trim();
      if (label.length < 3 || label.length > 36) {
        fail(`meter_${role}_label_len`, `meter label "${label}" must be 3–36 chars`);
      }
      const normLabel = label.toLowerCase();
      if (labels.has(normLabel)) {
        fail(`meter_${role}_duplicate`, `duplicate meter label "${label}"`);
      }
      labels.add(normLabel);

      // Polarity check: if it uses a positive/neutral word without a negative qualifier, flag it.
      if (POSITIVE_TRAP_RE.test(label) && !NEGATIVE_QUALIFIER_RE.test(label)) {
        fail(
          `meter_${role}_polarity`,
          `meter label "${label}" looks positive/ambiguous — name the bad thing that gets worse (higher = worse)`
        );
      }
      if (desc.length < 35 || desc.length > 220) {
        fail(
          `meter_${role}_desc_len`,
          `crisisMeters.${role}.description must be 35–220 chars (got ${desc.length})`
        );
      }
    }
  }

  // Suggested techs & suggestedWhy
  if (!Array.isArray(q.suggested) || q.suggested.length < 3 || q.suggested.length > 5) {
    fail(
      "suggested_count",
      `suggested must list 3–5 fitting techs (got ${Array.isArray(q.suggested) ? q.suggested.length : 0})`
    );
  }
  if (Array.isArray(q.suggested) && q.suggested.length) {
    const whyObj = q.suggestedWhy && typeof q.suggestedWhy === "object" ? q.suggestedWhy : {};
    const seenWhy = new Set();
    for (const tid of q.suggested) {
      if (!VALID_TECH_IDS.has(tid)) {
        fail("invalid_tech_id", `unknown tech id "${tid}"`);
        continue;
      }
      const why = String(whyObj[tid] || "").trim();
      if (why.length < 30 || why.length > 180) {
        fail(`suggestedWhy_${tid}_len`, `suggestedWhy.${tid} must be 30–180 chars (got ${why.length})`);
      }
      if (BOILERPLATE_WHY_RE.test(why)) {
        fail(`suggestedWhy_${tid}_boilerplate`, `suggestedWhy.${tid} uses banned boilerplate`);
      }
      const skeleton = why.toLowerCase().replace(/\b[a-z]+\b/, "").trim();
      if (seenWhy.has(skeleton)) {
        fail(`suggestedWhy_${tid}_duplicate`, `suggestedWhy.${tid} duplicates another tech's reason`);
      }
      seenWhy.add(skeleton);
    }
  }

  // Optional rules check
  if (q.rules != null) {
    if (!Array.isArray(q.rules)) {
      fail("rules_not_array", "rules must be an array");
    } else {
      for (const r of q.rules) {
        if (!r?.id || !r?.kind || !r?.label || !r?.body) {
          fail("rule_incomplete", "each rule needs id, kind, label, and body");
        }
      }
    }
  }

  return issues;
}

export function lintThemePacks(themeIds) {
  const allIssues = [];
  let checkedQuests = 0;
  const seenSeedIds = new Map();
  for (const tid of themeIds) {
    const pack = SCENARIO_ANGLE_PACKS[tid];
    if (!Array.isArray(pack) || pack.length !== 4) {
      allIssues.push(`${tid} pack_count: expected 4 quests (got ${Array.isArray(pack) ? pack.length : 0})`);
      continue;
    }
    const titles = new Set();
    for (let i = 0; i < pack.length; i++) {
      checkedQuests += 1;
      const q = pack[i];
      const seedId = typeof q?.seedId === "string" ? q.seedId.trim() : "";
      if (seedId) {
        if (seenSeedIds.has(seedId)) {
          allIssues.push(
            `${tid}[${i}] duplicate_seedId: "${seedId}" already used by ${seenSeedIds.get(seedId)}`
          );
        } else {
          seenSeedIds.set(seedId, `${tid}[${i}]`);
        }
      }
      const t = String(q?.title || "").trim().toLowerCase();
      if (t && titles.has(t)) {
        allIssues.push(`${tid}[${i}] duplicate_title: "${q.title}"`);
      }
      titles.add(t);
      allIssues.push(...lintSeedQuest(tid, i, q));
    }
  }
  return { checkedThemes: themeIds.length, checkedQuests, issues: allIssues };
}

// CLI entry
if (import.meta.url === `file://${process.argv[1]}`) {
  const { themeFilter } = parseArgs(process.argv.slice(2));
  const defaultThemes = GLOBALS.map((g) => g.id).filter((id) => id !== "other");
  const targets = themeFilter || defaultThemes;
  const res = lintThemePacks(targets);
  console.log(
    `Checked ${res.checkedThemes} theme(s), ${res.checkedQuests} quest(s): ${res.issues.length} issue(s)`
  );
  if (res.issues.length) {
    for (const line of res.issues.slice(0, 60)) {
      console.log(`  - ${line}`);
    }
    if (res.issues.length > 60) {
      console.log(`  ... and ${res.issues.length - 60} more`);
    }
    process.exitCode = 1;
  }
}
