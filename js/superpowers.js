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
 * Plain-English "Superpowers" framing for all 29 emerging technologies,
 * plus localStorage persistence for the opt-in Wish-First first-time mode.
 *
 * Core idea: technology is what gives humans superpowers. On minute 1,
 * lead with what a tool lets people DO in plain physical terms, and keep
 * the category name (IoT, Quantum Computing, Synthetic Biology…) as the
 * quiet "Powered by …" tag underneath.
 */

export const WISH_FIRST_STORAGE_KEY = "future-forge:wishFirstMode";

export const ALLIANCE_HERO_IMAGE = "assets/superheroes/atoms-and-bits-alliance.png";

/**
 * Six Atoms & Bits Alliance superheroes matching `DOMAINS` in `js/data.js`.
 * @type {Record<string, { domain: string, label: string, image: string, accent: string }>}
 */
export const SUPERHERO_DOMAINS = Object.freeze({
  power: {
    domain: "power",
    label: "Power",
    image: "assets/superheroes/power.png",
    accent: "#fbbf24",
  },
  automator: {
    domain: "automator",
    label: "Automator",
    image: "assets/superheroes/automator.png",
    accent: "#7c9cff",
  },
  mover: {
    domain: "mover",
    label: "Mover",
    image: "assets/superheroes/mover.png",
    accent: "#38bdf8",
  },
  lifeforce: {
    domain: "lifeforce",
    label: "LifeForce",
    image: "assets/superheroes/lifeforce.png",
    accent: "#34d399",
  },
  link: {
    domain: "link",
    label: "Link",
    image: "assets/superheroes/link.png",
    accent: "#c4b5fd",
  },
  portal: {
    domain: "portal",
    label: "Portal",
    image: "assets/superheroes/portal.png",
    accent: "#fb923c",
  },
});

/** Tech ID -> domain map matching `TECHS` in `js/data.js`. */
export const TECH_SUPERHERO_DOMAIN = Object.freeze({
  computing: "power",
  energy: "power",
  crypto: "power",
  quantum: "power",
  geothermal: "power",
  tidal: "power",
  solar: "power",
  wind: "power",
  wave: "power",
  nuclear: "power",
  battery: "power",
  ai: "automator",
  robots: "automator",
  networks: "mover",
  transportation: "mover",
  "self-driving": "mover",
  drones: "mover",
  "quantum-internet": "mover",
  space: "mover",
  synbio: "lifeforce",
  bci: "lifeforce",
  "genetic-engineering": "lifeforce",
  "gene-sequencing": "lifeforce",
  "alt-proteins": "lifeforce",
  vr: "link",
  print3d: "portal",
  iot: "portal",
  materials: "portal",
  nano: "portal",
});

/**
 * Plain-English superpower entries keyed by `TECHS[i].id` from `js/data.js`.
 * @type {Record<string, { title: string, pitch: string }>}
 */
export const SUPERPOWERS = Object.freeze({
  computing: {
    title: "Pocket-Sized Super-Brains",
    pitch: "Run smart tools, local maps, and instant calculations anywhere — even offline.",
  },
  energy: {
    title: "Neighborhood Mini-Power Grids",
    pitch: "Share, balance, and route electricity cleanly so clinics, pumps, and homes stay powered.",
  },
  crypto: {
    title: "Tamper-Proof Public Ledgers",
    pitch: "Track shared funds, aid, or records openly so everyone can verify where every dollar went.",
  },
  quantum: {
    title: "Molecule & Recipe Simulator",
    pitch: "Test millions of new fertilizer, medicine, or battery recipes on a computer instead of years in a lab.",
  },
  geothermal: {
    title: "Always-On Earth Heat",
    pitch: "Tap steady underground heat anywhere to power homes, greenhouses, and clean water pumps day and night.",
  },
  tidal: {
    title: "Clockwork Ocean Power",
    pitch: "Turn predictable daily ocean tides into steady, clean electricity for coastal towns.",
  },
  solar: {
    title: "Sunlight Into Plug-In Power",
    pitch: "Drop affordable panels onto any roof, pole, or pump to make clean power right where it's needed.",
  },
  wind: {
    title: "Power From Moving Air",
    pitch: "Harvest steady breezes across plains and coasts to run whole towns without burning fuel.",
  },
  wave: {
    title: "Power From Rolling Waves",
    pitch: "Capture constant ocean swell to run coastal desalination, harbors, and island microgrids.",
  },
  nuclear: {
    title: "Compact Round-the-Clock Power",
    pitch: "Generate huge, carbon-free electricity and heat from a tiny footprint rain or shine.",
  },
  battery: {
    title: "Bottled Electricity On Demand",
    pitch: "Store cheap clean energy for nights, storms, clinics, and long-running tools in the field.",
  },
  ai: {
    title: "Tireless Pattern Spotter & Advisor",
    pitch: "Reads photos, readings, or questions in seconds to spot hidden trouble and guide fast decisions.",
  },
  robots: {
    title: "Tireless Helping Hands",
    pitch: "Do dangerous, repetitive, or precise physical work alongside people without getting tired.",
  },
  networks: {
    title: "Instant Connection Anywhere",
    pitch: "Link remote villages, phones, and clinics together even where cables and cell towers don't reach.",
  },
  transportation: {
    title: "Fast, Clean Moving of People & Goods",
    pitch: "Get food, medicine, and commuters across hard terrain cheaper, cleaner, and faster.",
  },
  "self-driving": {
    title: "Vehicles That Steer Themselves",
    pitch: "Run round-the-clock shuttles, farm machines, or supply vans safely without needing a driver on every shift.",
  },
  drones: {
    title: "Flying Helpers",
    pitch: "Reach remote roofs, fields, or flooded roads in minutes to inspect, map, or drop light supplies.",
  },
  "quantum-internet": {
    title: "Unbreakable Private Links",
    pitch: "Send ultra-sensitive health, grid, or civic data over channels that reveal any eavesdropper immediately.",
  },
  space: {
    title: "Eyes & Signals From Orbit",
    pitch: "Spot droughts, leaks, wildfires, or crop stress from above and beam connectivity to every corner of Earth.",
  },
  synbio: {
    title: "Helpful Living Microbes",
    pitch: "Use engineered microbes to clean polluted water, feed crops naturally, or brew medicines locally.",
  },
  bci: {
    title: "Direct Mind-to-Tool Control",
    pitch: "Let people communicate or control assistive devices directly from brain signals without moving a muscle.",
  },
  "genetic-engineering": {
    title: "Resilient, Self-Defending Life",
    pitch: "Help crops survive drought or disease and fix root causes of inherited illnesses at the source.",
  },
  "gene-sequencing": {
    title: "Instant DNA Detective",
    pitch: "Identify germs, crop blights, or water contaminants in hours by reading their exact genetic fingerprint.",
  },
  "alt-proteins": {
    title: "Protein Without the Huge Footprint",
    pitch: "Brew nutritious, everyday protein locally with a fraction of the land, water, and runoff.",
  },
  vr: {
    title: "Step-Inside Practice Worlds",
    pitch: "Let anyone walk through a flood plan, train for surgery, or visit a future neighborhood before it's built.",
  },
  print3d: {
    title: "Make Spare Parts On the Spot",
    pitch: "Print custom pipes, valves, shelters, or medical tools locally instead of waiting weeks for shipments.",
  },
  iot: {
    title: "Tiny Stick-On Sensors",
    pitch: "Watch water, soil, air, or machines 24/7 and send an alert the minute something goes wrong.",
  },
  materials: {
    title: "Smarter Everyday Surfaces",
    pitch: "Use lightweight coatings, membranes, and fabrics that filter water, block heat, or pull moisture from air.",
  },
  nano: {
    title: "Microscopic Filters & Coatings",
    pitch: "Catch tiny toxins, deliver medicine straight to sick cells, or make ultra-efficient filters at the molecular scale.",
  },
});

/**
 * Look up the plain-English superpower entry for a technology id.
 * @param {string} techId
 * @returns {{ title: string, pitch: string } | null}
 */
export function superpowerForTech(techId) {
  const id = String(techId || "").trim();
  return id && SUPERPOWERS[id] ? SUPERPOWERS[id] : null;
}

/**
 * Look up the Atoms & Bits Alliance superhero for a domain key.
 * @param {string} domain
 * @returns {{ domain: string, label: string, image: string, accent: string } | null}
 */
export function superheroForDomain(domain) {
  const key = String(domain || "").trim().toLowerCase();
  return key && SUPERHERO_DOMAINS[key] ? SUPERHERO_DOMAINS[key] : null;
}

/**
 * Look up the Atoms & Bits Alliance superhero for a technology ID.
 * @param {string} techId
 * @returns {{ domain: string, label: string, image: string, accent: string } | null}
 */
export function superheroForTech(techId) {
  const id = String(techId || "").trim();
  const domain = id ? TECH_SUPERHERO_DOMAIN[id] : null;
  return domain ? SUPERHERO_DOMAINS[domain] : null;
}

/**
 * Deduplicate and order unique superhero domain keys for a list of tech IDs.
 * @param {Iterable<string>|null|undefined} techIds
 * @returns {string[]}
 */
export function superheroDomainsForTechIds(techIds) {
  if (!techIds || typeof techIds[Symbol.iterator] !== "function") return [];
  const seen = new Set();
  const out = [];
  for (const rawId of techIds) {
    const id = String(rawId || "").trim();
    if (!id) continue;
    const domain = TECH_SUPERHERO_DOMAIN[id];
    if (!domain || !SUPERHERO_DOMAINS[domain] || seen.has(domain)) continue;
    seen.add(domain);
    out.push(domain);
  }
  return out;
}

/**
 * Return unique superhero descriptor objects for a list of tech IDs.
 * @param {Iterable<string>|null|undefined} techIds
 * @returns {{ domain: string, label: string, image: string, accent: string }[]}
 */
export function superheroesForTechIds(techIds) {
  return superheroDomainsForTechIds(techIds)
    .map((domain) => SUPERHERO_DOMAINS[domain])
    .filter(Boolean);
}

/**
 * Build a concise scene description for an individual invention in Superhero Mode.
 * @param {{ title?: string, howText?: string, techIds?: Iterable<string>, place?: string }} [opts]
 * @returns {string}
 */
export function buildHeroInventionSceneDescription({
  title = "",
  howText = "",
  techIds = [],
  place = "",
} = {}) {
  const heroes = superheroesForTechIds(techIds);
  const placeName = String(place || "").replace(/\s+/g, " ").trim() || "a local community";
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  const cleanHow = String(howText || "").replace(/\s+/g, " ").trim();
  const heroNames = heroes.map((h) => h.label).join(" and ");
  const lead = heroes.length
    ? `${heroes.length > 1 ? "Heroes" : "Hero"} ${heroNames} in ${placeName}${cleanTitle ? `, bringing "${cleanTitle}" to life` : ""}.`
    : `Local people in ${placeName}${cleanTitle ? `, putting "${cleanTitle}" into practice` : ""}.`;
  return [lead, cleanHow]
    .filter(Boolean)
    .join(" ")
    .slice(0, 620);
}

/**
 * Build a concise scene description for Grok Imagine illustrating a Superpower Card.
 * @param {{ card: object, mission?: object }} opts
 * @returns {string}
 */
export function buildSuperpowerSceneDescription({ card, mission } = {}) {
  const place = String(mission?.place || mission?.title || "a local community").trim();
  const hero = superheroForTech(card?.techId);
  const heroLabel = hero?.label || "the superhero";
  const title = String(card?.superpowerTitle || card?.draftTitle || "").trim();
  const how = String(card?.draftHow || card?.wishBridge || card?.superpowerPitch || "").trim();
  return [
    `Hero ${heroLabel} in ${place}, demonstrating "${title}".`,
    how,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 620);
}

/**
 * Format the catalog concisely for the Grok `wish-match` prompt.
 * @param {Array<{ id: string, name?: string }>} techs
 * @returns {Array<{ id: string, name: string, superpower: string, pitch: string }>}
 */
export function formatSuperpowerCatalogForPrompt(techs = []) {
  const list = Array.isArray(techs) && techs.length
    ? techs
    : Object.keys(SUPERPOWERS).map((id) => ({ id, name: id }));
  return list
    .filter((t) => t && t.id && SUPERPOWERS[t.id])
    .map((t) => ({
      id: String(t.id),
      name: String(t.name || t.id),
      superpower: SUPERPOWERS[t.id].title,
      pitch: SUPERPOWERS[t.id].pitch,
    }));
}

function resolveStorage(storage) {
  if (storage && typeof storage.getItem === "function") return storage;
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    /* private browsing */
  }
  return null;
}

/**
 * Wish & Superpowers start mode toggle (defaults ON for everyone in Premium · Grok mode;
 * returns false only when explicitly turned off).
 * @param {Storage|null|undefined} [storage]
 * @returns {boolean}
 */
export function readWishFirstMode(storage) {
  const s = resolveStorage(storage);
  if (!s) return true;
  try {
    const raw = s.getItem(WISH_FIRST_STORAGE_KEY);
    if (raw === null || raw === undefined || raw === "") return true;
    return raw !== "0" && raw !== "false";
  } catch {
    return true;
  }
}

/**
 * Persist opt-in Wish-First mode toggle.
 * @param {boolean} enabled
 * @param {Storage|null|undefined} [storage]
 */
export function writeWishFirstMode(enabled, storage) {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.setItem(WISH_FIRST_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    /* private browsing */
  }
}
