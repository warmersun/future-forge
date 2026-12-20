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

import { listBankConsiderationEntries } from "./sim/considerations.js?v=authored-1";

const SCHEMA = "future-forge.considerations/v1";
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const TEXT_LIMITS = { headline: 120, shift: 360, connection: 600, question: 360 };
const DECK_FIELDS = ["schema", "questId", "predictionBankId", "considerations"];
const CARD_FIELDS = ["id", "revealFrom", "revealUntil", ...Object.keys(TEXT_LIMITS), "sourceIds"];

function checkObject(value, fields, path, errors) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    errors.push(`${path} must be a JSON object`);
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) errors.push(`${path}: unknown field ${key}`);
  }
  for (const key of fields) {
    if (!Object.hasOwn(value, key)) errors.push(`${path}.${key} is required`);
  }
  return true;
}

function checkSlug(value, path, errors) {
  if (typeof value !== "string" || !SLUG.test(value)) {
    errors.push(`${path} must be a lowercase slug (1–80 characters)`);
  }
}

function plainText(value, limit) {
  return typeof value === "string" && value.length <= limit && /\S/.test(value) &&
    !/[\u0000-\u001f\u007f]|<\/?[a-zA-Z][^>]*>/.test(value);
}

function validYear(value) {
  return Number.isInteger(value) && value >= 2020 && value <= 2300;
}

function checkSources({ sourceIds, revealFrom }, path, sources, errors) {
  if (!Array.isArray(sourceIds) || sourceIds.length < 1 || sourceIds.length > 3) {
    errors.push(`${path}.sourceIds must contain 1–3 source IDs`);
    return;
  }
  const seen = new Set();
  for (const [index, id] of sourceIds.entries()) {
    const where = `${path}.sourceIds[${index}]`;
    if (!plainText(id, 160) || id.trim() !== id) {
      errors.push(`${where} must be an exact source ID (1–160 characters)`);
      continue;
    }
    if (seen.has(id)) errors.push(`${where}: duplicate source ID ${id}`);
    seen.add(id);
    if (!sources) continue;
    const source = sources.get(id);
    if (!source || (source.kind !== "prediction" && source.authoredStatus !== "predicted")) {
      errors.push(`${where}: ${id} must reference a prediction or predicted milestone`);
    } else if (validYear(revealFrom) && source.year > revealFrom + 3) {
      errors.push(`${where}: ${id} (${source.year}) is later than revealFrom + 3`);
    }
  }
}

/** Omit bank for shape-only validation. A supplied bank is the run's validated calendar. */
export function validateConsiderationDeck(raw, { questId, bank, bankId } = {}) {
  const errors = [];
  const invalid = () => ({ ok: false, errors, deck: null });
  if (!checkObject(raw, DECK_FIELDS, "deck", errors)) return invalid();
  if (raw.schema !== SCHEMA) errors.push(`schema must be ${SCHEMA}`);
  checkSlug(raw.questId, "questId", errors);
  checkSlug(raw.predictionBankId, "predictionBankId", errors);
  if (questId !== undefined && raw.questId !== questId) errors.push("questId does not match the quest");
  if ((bankId !== undefined && raw.predictionBankId !== bankId) ||
      (bank?.id !== undefined && raw.predictionBankId !== bank.id)) {
    errors.push("predictionBankId does not match the bank");
  }
  const cards = raw.considerations;
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 100) {
    errors.push("considerations must contain 1–100 cards");
    return invalid();
  }
  const sources = bank === undefined ? null :
    new Map(listBankConsiderationEntries(bank).map(entry => [entry.entryId, entry]));
  const ids = new Set();
  for (const [index, card] of cards.entries()) {
    const path = `considerations[${index}]`;
    if (!checkObject(card, CARD_FIELDS, path, errors)) continue;
    checkSlug(card.id, `${path}.id`, errors);
    if (ids.has(card.id)) errors.push(`${path}.id: duplicate card ID`);
    ids.add(card.id);
    for (const key of ["revealFrom", "revealUntil"]) {
      if (!validYear(card[key])) errors.push(`${path}.${key} must be an integer from 2020 to 2300`);
    }
    if (validYear(card.revealFrom) && validYear(card.revealUntil) && card.revealUntil < card.revealFrom) {
      errors.push(`${path}.revealUntil must not precede revealFrom`);
    }
    for (const [key, limit] of Object.entries(TEXT_LIMITS)) {
      if (!plainText(card[key], limit)) errors.push(`${path}.${key} must be plain text (1–${limit} characters)`);
    }
    checkSources(card, path, sources, errors);
  }
  if (errors.length) return invalid();
  const considerations = cards.map(card => ({ ...card, sourceIds: [...card.sourceIds] }));
  return { ok: true, errors, deck: { ...raw, considerations } };
}

/**
 * Maximum annual coverage for interval windows: in deadline order, assign each
 * card its earliest free year. Only occupied slots are traversed, never gaps in
 * the calendar. A failed assignment can't block another, later window.
 */
function annualCoverage(byExpiry, year, collapseYear, skip) {
  const taken = new Set();
  for (const card of byExpiry) {
    if (card === skip) continue;
    let slot = Math.max(year + 1, card.revealFrom);
    while (taken.has(slot)) slot++;
    if (slot <= card.revealUntil && slot < collapseYear) taken.add(slot);
  }
  return taken.size;
}

/** Select from a validated deck without changing either the deck or the seen IDs. */
export function selectAuthoredConsideration(deck, {
  year, seenIds = [], trigger = "auto", random = Math.random, collapseYear,
} = {}) {
  if (!Array.isArray(deck?.considerations) || !validYear(year)) return null;
  const seen = new Set(seenIds);
  const unseen = deck.considerations
    .filter(card => !seen.has(card.id) && year <= card.revealUntil)
    .sort((a, b) => a.revealUntil - b.revealUntil);
  let choices = unseen.filter(card => card.revealFrom <= year);
  if (!choices.length) return null;
  if (trigger !== "manual") {
    const expiry = choices[0].revealUntil;
    choices = choices.filter(card => card.revealUntil === expiry);
  } else if (Number.isFinite(collapseYear) && collapseYear > year + 1) {
    const coverage = annualCoverage(unseen, year, collapseYear);
    // All choices are already open. A later-expiring one can always substitute
    // for an earlier one. Thus the safe choices form a prefix, including ties.
    let low = 0;
    let high = choices.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (annualCoverage(unseen, year, collapseYear, choices[mid]) === coverage) low = mid + 1;
      else high = mid;
    }
    choices = choices.slice(0, low);
  }
  if (choices.length < 2) return choices[0] ?? null;
  return choices[Math.floor(random() * choices.length)] ?? null;
}

/** A card is the unit of history. Several cards can draw on the same forecast. */
export function authoredRecord(card, introducedYear, trigger) {
  const { id, headline, shift, connection, question, sourceIds } = card;
  return {
    id, entryId: id, year: card.revealFrom, headline, connection, question, introducedYear,
    trigger: trigger === "manual" ? "manual" : "auto",
    scenario: { headline, shift, connection, sourceId: sourceIds[0], supportIds: sourceIds.slice(1) },
  };
}

/** Restore the reveal order, never prose or source IDs from an old save. */
export function restoreAuthoredConsiderations(deck, saved, year) {
  if (!deck || !Array.isArray(saved) || !validYear(year)) return [];
  const available = new Map(deck.considerations.map(card => [card.id, card]));
  const records = [];
  for (const ref of saved) {
    const card = available.get(ref?.entryId);
    const when = ref?.introducedYear;
    if (!card || !validYear(when) || when > year || when < card.revealFrom || when > card.revealUntil) continue;
    records.push(authoredRecord(card, when, ref.trigger));
    available.delete(card.id);
  }
  return records;
}
