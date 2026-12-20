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
 * Shared audit logic for built-in curated Quest Considerations decks.
 * Used by both scripts/validate-considerations.mjs and
 * scripts/report-considerations-coverage.mjs so validation and reporting agree.
 */

import fs from "node:fs";
import path from "node:path";
import { selectAuthoredConsideration, validateConsiderationDeck } from "../js/authored-considerations.js";
import {
  allTechIds,
  CURATED_COLLAPSE_YEARS,
  CURATED_MAX_COLLAPSE_YEAR,
  CURATED_TARGET_CONSIDERATIONS,
  GAME,
  GLOBALS,
  listCuratedSeeds,
} from "../js/data.js";
import { listBankConsiderationEntries } from "../js/sim/considerations.js";
import { validatePredictionsBank } from "../js/sim/world-foresight.js";

const REVIEW_SCHEMA = "future-forge.considerations-review/v1";
const REVIEW_STATUSES = new Set(["approved", "pending", "needs-revision"]);
const BUILT_IN_ROOT_FILES = new Set(["README.md", "review-status.json"]);

function readUtf8Json(absPath) {
  const bytes = fs.readFileSync(absPath);
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function normalizeReviewEntry(raw, label, errors) {
  if (typeof raw === "string") {
    if (!REVIEW_STATUSES.has(raw)) {
      errors.push(`assets/considerations/review-status.json: invalid status "${raw}" for ${label}`);
      return null;
    }
    return { status: raw, notes: "" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(`assets/considerations/review-status.json: entry for ${label} must be a status string or object`);
    return null;
  }
  const status = raw.status;
  if (typeof status !== "string" || !REVIEW_STATUSES.has(status)) {
    errors.push(`assets/considerations/review-status.json: invalid status "${status}" for ${label}`);
    return null;
  }
  const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
  return { status, notes };
}

function readReviewStatus(assetsDir, validThemeIds, validSeedIds, errors) {
  const file = path.join(assetsDir, "review-status.json");
  const themes = new Map();
  const quests = new Map();
  if (!fs.existsSync(file)) return { present: false, themes, quests };
  let doc;
  try {
    doc = readUtf8Json(file);
  } catch (err) {
    errors.push(`assets/considerations/review-status.json: invalid UTF-8 JSON: ${err.message}`);
    return { present: true, themes, quests };
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    errors.push("assets/considerations/review-status.json: must be a JSON object");
    return { present: true, themes, quests };
  }
  for (const key of Object.keys(doc)) {
    if (!["schema", "themes", "quests"].includes(key)) {
      errors.push(`assets/considerations/review-status.json: unknown field ${key}`);
    }
  }
  if (doc.schema !== REVIEW_SCHEMA) {
    errors.push(`assets/considerations/review-status.json: schema must be ${REVIEW_SCHEMA}`);
  }
  if (doc.themes !== undefined) {
    if (!doc.themes || typeof doc.themes !== "object" || Array.isArray(doc.themes)) {
      errors.push("assets/considerations/review-status.json: themes must be an object");
    } else {
      for (const [themeId, val] of Object.entries(doc.themes)) {
        if (!validThemeIds.has(themeId)) {
          errors.push(`assets/considerations/review-status.json: unknown theme ID "${themeId}"`);
          continue;
        }
        const entry = normalizeReviewEntry(val, `themes.${themeId}`, errors);
        if (entry) themes.set(themeId, entry);
      }
    }
  }
  if (doc.quests !== undefined) {
    if (!doc.quests || typeof doc.quests !== "object" || Array.isArray(doc.quests)) {
      errors.push("assets/considerations/review-status.json: quests must be an object");
    } else {
      for (const [seedId, val] of Object.entries(doc.quests)) {
        if (!validSeedIds.has(seedId)) {
          errors.push(`assets/considerations/review-status.json: unknown quest seedId "${seedId}"`);
          continue;
        }
        const entry = normalizeReviewEntry(val, `quests.${seedId}`, errors);
        if (entry) quests.set(seedId, entry);
      }
    }
  }
  return { present: true, themes, quests };
}

/**
 * Check a validated built-in deck against startYear (2026) and every supported
 * rotatable collapse year (2032, 2034, 2036).
 */
export function checkBuiltInDeckCoverage(deck, relPath, {
  startYear = GAME.startYear,
  collapseYears = CURATED_COLLAPSE_YEARS,
} = {}) {
  const maxCollapse = Math.max(...collapseYears);
  const maxPlayable = maxCollapse - 1;
  const errors = [];
  for (const card of deck.considerations) {
    if (card.revealUntil < startYear || card.revealFrom > maxPlayable) {
      errors.push(`${relPath}: unreachable card ${card.id} outside ${startYear}–${maxPlayable}`);
    }
  }
  const byCollapseYear = {};
  for (const collapseYear of collapseYears) {
    const last = collapseYear - 1;
    const seenIds = new Set();
    const missingYears = [];
    for (let year = startYear; year <= last; year++) {
      const trigger = year === startYear ? "manual" : "auto";
      const card = selectAuthoredConsideration(deck, {
        year,
        collapseYear,
        seenIds,
        trigger,
        random: () => 0,
      });
      if (card) seenIds.add(card.id);
      else {
        missingYears.push(year);
        errors.push(
          `${relPath}: [${collapseYear}] no ${trigger === "manual" ? "manual Ask" : "annual reveal"} available in ${year}`
        );
      }
    }
    byCollapseYear[collapseYear] = {
      ok: missingYears.length === 0,
      missingYears,
      summary: `manual ${startYear}, annual ${last === startYear ? "none" : `${startYear + 1}–${last}`}`,
    };
  }
  const complete = Object.values(byCollapseYear).every((r) => r.ok);
  return {
    ok: errors.length === 0,
    complete,
    errors,
    byCollapseYear,
    maxPlayable,
    summary: `manual ${startYear}, annual ${startYear + 1}–${maxPlayable} (${collapseYears.join("/")})`,
  };
}

function recordUsage(usageMap, deck, questKey, themeKey, sourceKind = "built-in") {
  for (const card of deck.considerations) {
    for (let i = 0; i < card.sourceIds.length; i++) {
      const id = card.sourceIds[i];
      let row = usageMap.get(id);
      if (!row) {
        row = {
          entryId: id,
          cardCount: 0,
          primaryCount: 0,
          supportingCount: 0,
          questIds: new Set(),
          themeIds: new Set(),
          sources: new Set(),
        };
        usageMap.set(id, row);
      }
      row.cardCount++;
      if (i === 0) row.primaryCount++;
      else row.supportingCount++;
      row.questIds.add(questKey);
      if (themeKey) row.themeIds.add(themeKey);
      row.sources.add(sourceKind);
    }
  }
}

function collectPackagedDefaultBankUsage(root, bank, usageMap) {
  const questsDir = path.join(root, "quests");
  const sidecarsDir = path.join(root, "considerations");
  if (!fs.existsSync(questsDir)) return 0;
  let decksCounted = 0;
  for (const name of fs.readdirSync(questsDir).sort()) {
    if (!name.endsWith(".json")) continue;
    let tile;
    try {
      tile = readUtf8Json(path.join(questsDir, name));
    } catch {
      continue;
    }
    if (!tile || tile.kind === "module" || typeof tile.id !== "string") continue;
    const boundId = Object.hasOwn(tile, "predictionBankId")
      ? tile.predictionBankId
      : tile.mission?.predictionBankId;
    if (boundId !== undefined && boundId !== bank.id) continue;
    let rawDeck = null;
    if (Object.hasOwn(tile, "considerationDeck")) {
      rawDeck = tile.considerationDeck;
    } else {
      const sidecar = path.join(sidecarsDir, `${tile.id}.json`);
      if (fs.existsSync(sidecar)) {
        try {
          rawDeck = readUtf8Json(sidecar);
        } catch {
          continue;
        }
      }
    }
    if (!rawDeck) continue;
    const checked = validateConsiderationDeck(rawDeck, {
      questId: tile.id,
      bank,
      bankId: bank.id,
    });
    if (!checked.ok || !checked.deck) continue;
    recordUsage(usageMap, checked.deck, `packaged:${tile.id}`, tile.globalId || null, "packaged");
    decksCounted++;
  }
  return decksCounted;
}

/**
 * Audit built-in curated Quest Considerations decks under `assets/considerations/`.
 * @param {{
 *   root: string,
 *   themeFilter?: string[]|null,
 *   includePackaged?: boolean,
 * }} opts
 */
export function auditBuiltInConsiderations({
  root,
  themeFilter = null,
  includePackaged = false,
} = {}) {
  const allSeeds = listCuratedSeeds();
  const validThemeIds = new Set(GLOBALS.filter((g) => g.id !== "other").map((g) => g.id));
  const validSeedIds = new Set(allSeeds.map((s) => s.seedId));
  const filterSet = Array.isArray(themeFilter) && themeFilter.length ? new Set(themeFilter) : null;

  const targetThemes = GLOBALS.filter(
    (g) => g.id !== "other" && (!filterSet || filterSet.has(g.id))
  );
  const targetSeeds = allSeeds.filter((s) => !filterSet || filterSet.has(s.themeId));
  const seedsByTheme = new Map();
  for (const s of allSeeds) {
    if (!seedsByTheme.has(s.themeId)) seedsByTheme.set(s.themeId, new Set());
    seedsByTheme.get(s.themeId).add(s.seedId);
  }

  const errors = [];
  const orphans = [];

  // Load and validate default predictions bank
  const bankPath = path.join(root, "predictions/default.json");
  let bank = null;
  const bankErrors = [];
  if (!fs.existsSync(bankPath)) {
    bankErrors.push("predictions/default.json: file not found");
  } else {
    try {
      const doc = readUtf8Json(bankPath);
      const checked = validatePredictionsBank(doc, allTechIds());
      if (!checked.bank) {
        bankErrors.push(`predictions/default.json: ${checked.errors.join("; ")}`);
      } else if (doc.id !== checked.bank.id) {
        bankErrors.push(`predictions/default.json: expected exact bank id ${checked.bank.id}`);
      } else {
        bank = checked.bank;
      }
    } catch (err) {
      bankErrors.push(`predictions/default.json: invalid UTF-8 JSON: ${err.message}`);
    }
  }
  errors.push(...bankErrors);

  const eligibleEntries = bank
    ? listBankConsiderationEntries(bank).filter(
        (e) => e.kind === "prediction" || e.authoredStatus === "predicted"
      )
    : [];

  const assetsDir = path.join(root, "assets/considerations");
  const review = fs.existsSync(assetsDir)
    ? readReviewStatus(assetsDir, validThemeIds, validSeedIds, errors)
    : { present: false, themes: new Map(), quests: new Map() };

  // Scan for stray files / unknown theme directories / orphan deck files
  if (fs.existsSync(assetsDir)) {
    for (const entryName of fs.readdirSync(assetsDir).sort()) {
      const entryPath = path.join(assetsDir, entryName);
      const rel = `assets/considerations/${entryName}`;
      const stat = fs.statSync(entryPath);
      if (stat.isFile()) {
        if (!BUILT_IN_ROOT_FILES.has(entryName)) {
          const msg = `orphan ${rel}: place built-in decks under assets/considerations/<themeId>/<seedId>.json`;
          orphans.push(rel);
          errors.push(msg);
        }
        continue;
      }
      if (!stat.isDirectory()) continue;
      if (!validThemeIds.has(entryName)) {
        const msg = `orphan ${rel}/: unknown theme directory "${entryName}"`;
        orphans.push(`${rel}/`);
        errors.push(msg);
        continue;
      }
      if (filterSet && !filterSet.has(entryName)) continue;
      const expectedSeeds = seedsByTheme.get(entryName) || new Set();
      for (const childName of fs.readdirSync(entryPath).sort()) {
        const childPath = path.join(entryPath, childName);
        const childRel = `${rel}/${childName}`;
        const childStat = fs.statSync(childPath);
        if (childStat.isDirectory()) {
          const msg = `orphan ${childRel}/: expected flat <seedId>.json files inside theme directory`;
          orphans.push(`${childRel}/`);
          errors.push(msg);
          continue;
        }
        if (!childName.endsWith(".json")) continue;
        const baseId = childName.slice(0, -5);
        if (!expectedSeeds.has(baseId)) {
          const otherSeed = allSeeds.find((s) => s.seedId === baseId);
          const hint = otherSeed
            ? `seed "${baseId}" belongs in theme "${otherSeed.themeId}"`
            : `no curated seedId "${baseId}" in theme "${entryName}"`;
          const msg = `orphan ${childRel}: ${hint}`;
          orphans.push(childRel);
          errors.push(msg);
        }
      }
    }
  }

  const usageMap = new Map();
  const quests = [];
  const questsByTheme = new Map();
  for (const g of targetThemes) questsByTheme.set(g.id, []);

  for (const seed of targetSeeds) {
    const relPath = `assets/considerations/${seed.themeId}/${seed.seedId}.json`;
    const absPath = path.join(root, relPath);
    const questReview = review.quests.get(seed.seedId)?.status || null;
    const themeReview = review.themes.get(seed.themeId)?.status || null;

    if (!fs.existsSync(absPath)) {
      const record = {
        themeId: seed.themeId,
        themeTitle: seed.themeTitle,
        seedId: seed.seedId,
        title: seed.seed.title,
        path: relPath,
        status: "missing",
        cards: 0,
        meetsTarget: false,
        evidenceValid: null,
        annualCoverage: "none",
        coverageSummary: "",
        reviewStatus: questReview || themeReview || null,
        errors: [],
      };
      quests.push(record);
      questsByTheme.get(seed.themeId)?.push(record);
      continue;
    }

    let raw;
    try {
      raw = readUtf8Json(absPath);
    } catch (err) {
      const msg = `${relPath}: invalid UTF-8 JSON: ${err.message}`;
      errors.push(msg);
      const record = {
        themeId: seed.themeId,
        themeTitle: seed.themeTitle,
        seedId: seed.seedId,
        title: seed.seed.title,
        path: relPath,
        status: "invalid",
        cards: 0,
        meetsTarget: false,
        evidenceValid: false,
        annualCoverage: "incomplete",
        coverageSummary: "",
        reviewStatus: questReview || themeReview || "pending",
        errors: [msg],
      };
      quests.push(record);
      questsByTheme.get(seed.themeId)?.push(record);
      continue;
    }

    if (!bank) {
      const msg = `${relPath}: cannot validate without a valid predictions/default.json`;
      errors.push(msg);
      const record = {
        themeId: seed.themeId,
        themeTitle: seed.themeTitle,
        seedId: seed.seedId,
        title: seed.seed.title,
        path: relPath,
        status: "invalid",
        cards: Array.isArray(raw?.considerations) ? raw.considerations.length : 0,
        meetsTarget: false,
        evidenceValid: false,
        annualCoverage: "incomplete",
        coverageSummary: "",
        reviewStatus: questReview || themeReview || "pending",
        errors: [msg],
      };
      quests.push(record);
      questsByTheme.get(seed.themeId)?.push(record);
      continue;
    }

    const validated = validateConsiderationDeck(raw, {
      questId: seed.seedId,
      bank,
      bankId: bank.id,
    });
    if (!validated.ok || !validated.deck) {
      const questErrors = validated.errors.map((e) => `${relPath}: ${e}`);
      errors.push(...questErrors);
      const record = {
        themeId: seed.themeId,
        themeTitle: seed.themeTitle,
        seedId: seed.seedId,
        title: seed.seed.title,
        path: relPath,
        status: "invalid",
        cards: Array.isArray(raw?.considerations) ? raw.considerations.length : 0,
        meetsTarget: false,
        evidenceValid: false,
        annualCoverage: "incomplete",
        coverageSummary: "",
        reviewStatus: questReview || themeReview || "pending",
        errors: questErrors,
      };
      quests.push(record);
      questsByTheme.get(seed.themeId)?.push(record);
      continue;
    }

    const deck = validated.deck;
    const coverage = checkBuiltInDeckCoverage(deck, relPath);
    if (!coverage.ok) errors.push(...coverage.errors);
    recordUsage(usageMap, deck, seed.seedId, seed.themeId, "built-in");

    const record = {
      themeId: seed.themeId,
      themeTitle: seed.themeTitle,
      seedId: seed.seedId,
      title: seed.seed.title,
      path: relPath,
      status: coverage.ok ? "valid" : "invalid",
      cards: deck.considerations.length,
      meetsTarget: deck.considerations.length >= CURATED_TARGET_CONSIDERATIONS,
      evidenceValid: true,
      annualCoverage: coverage.complete ? "complete" : "incomplete",
      coverageSummary: coverage.summary,
      byCollapseYear: coverage.byCollapseYear,
      reviewStatus: questReview || themeReview || "pending",
      errors: coverage.errors,
    };
    quests.push(record);
    questsByTheme.get(seed.themeId)?.push(record);
  }

  let packagedDecksCounted = 0;
  if (includePackaged && bank) {
    packagedDecksCounted = collectPackagedDefaultBankUsage(root, bank, usageMap);
  }

  // Build theme rollups
  const themes = targetThemes.map((g) => {
    const qList = questsByTheme.get(g.id) || [];
    const present = qList.filter((q) => q.status !== "missing");
    const valid = qList.filter((q) => q.status === "valid");
    const invalid = qList.filter((q) => q.status === "invalid");
    const cards = qList.reduce((sum, q) => sum + q.cards, 0);
    const completeCount = qList.filter((q) => q.annualCoverage === "complete").length;
    const annualCoverage =
      present.length === 0
        ? "None"
        : completeCount === qList.length
          ? "Complete"
          : "Incomplete";
    const evidence =
      present.length === 0
        ? "—"
        : present.every((q) => q.evidenceValid === true)
          ? "Valid"
          : "Invalid";

    const rawThemeStatus = review.themes.get(g.id)?.status || null;
    const allCompleteAndValid =
      valid.length === qList.length && qList.length > 0 && annualCoverage === "Complete" && evidence === "Valid";
    let reviewLabel = "—";
    if (present.length > 0) {
      if (rawThemeStatus === "approved") {
        reviewLabel = allCompleteAndValid ? "Approved" : "Needs re-review";
      } else if (rawThemeStatus === "needs-revision") {
        reviewLabel = "Needs revision";
      } else {
        reviewLabel = "Pending";
      }
    }

    return {
      themeId: g.id,
      themeTitle: g.title,
      questCount: qList.length,
      deckCount: present.length,
      validDeckCount: valid.length,
      invalidDeckCount: invalid.length,
      cards,
      meetsTargetCount: qList.filter((q) => q.meetsTarget).length,
      annualCoverage,
      evidence,
      review: reviewLabel,
      reviewNotes: review.themes.get(g.id)?.notes || "",
    };
  });

  // Build prediction usage summary across all eligible entries in default.json
  const byEntry = eligibleEntries.map((entry) => {
    const u = usageMap.get(entry.entryId);
    return {
      entryId: entry.entryId,
      kind: entry.kind,
      year: entry.year,
      headline: entry.headline,
      cardCount: u?.cardCount || 0,
      primaryCount: u?.primaryCount || 0,
      supportingCount: u?.supportingCount || 0,
      questCount: u?.questIds.size || 0,
      themeCount: u?.themeIds.size || 0,
      sources: u ? [...u.sources].sort() : [],
    };
  });
  const referenced = byEntry
    .filter((r) => r.cardCount > 0)
    .sort((a, b) =>
      b.cardCount - a.cardCount ||
      b.questCount - a.questCount ||
      a.entryId.localeCompare(b.entryId)
    );
  const neverReferenced = byEntry
    .filter((r) => r.cardCount === 0)
    .sort((a, b) => a.year - b.year || a.entryId.localeCompare(b.entryId));

  const validDecks = quests.filter((q) => q.status === "valid").length;
  const missingDecks = quests.filter((q) => q.status === "missing").length;
  const invalidDecks = quests.filter((q) => q.status === "invalid").length;
  const totalCards = quests.reduce((sum, q) => sum + q.cards, 0);

  return {
    root,
    bank,
    bankId: bank?.id || null,
    bankErrors,
    eligibleEntries,
    themes,
    quests,
    orphans,
    errors,
    reviewPresent: review.present,
    predictionUsage: {
      bankId: bank?.id || null,
      includePackaged,
      packagedDecksCounted,
      totalEligible: eligibleEntries.length,
      predictionsCount: eligibleEntries.filter((e) => e.kind === "prediction").length,
      predictedMilestonesCount: eligibleEntries.filter((e) => e.kind === "milestone").length,
      referencedCount: referenced.length,
      neverReferencedCount: neverReferenced.length,
      mostReferenced: referenced,
      neverReferenced,
    },
    totals: {
      themesTotal: themes.length,
      themesWithDecks: themes.filter((t) => t.deckCount > 0).length,
      themesComplete: themes.filter((t) => t.annualCoverage === "Complete").length,
      questsTotal: quests.length,
      presentDecks: quests.length - missingDecks,
      validDecks,
      missingDecks,
      invalidDecks,
      totalCards,
      targetCards: quests.length * CURATED_TARGET_CONSIDERATIONS,
      meetsTargetCount: quests.filter((q) => q.meetsTarget).length,
      completeAnnualCount: quests.filter((q) => q.annualCoverage === "complete").length,
      orphanCount: orphans.length,
      errorCount: errors.length,
      maxCollapseYear: CURATED_MAX_COLLAPSE_YEAR,
      targetPerQuest: CURATED_TARGET_CONSIDERATIONS,
      startYear: GAME.startYear,
      collapseYears: [...CURATED_COLLAPSE_YEARS],
    },
  };
}
