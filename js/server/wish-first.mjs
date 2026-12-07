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
 * Premium (Grok-only) Wish-First onboarding helpers:
 * - `wish-sparks`: prefetch 3 plain-English human wishes (zero tech jargon)
 *   for any Quest while the player reads the illustrated briefing.
 * - `wish-match`: turn the player's plain-English wish into 3–4 Superpower
 *   Cards backed by real `TECHS` IDs + ready-to-draft local Quick Invent plans
 *   and target crisis IDs. No timing/year jargon on this screen.
 *
 * Strictly Premium (Grok) only — never falls back to offline/local heuristics.
 */

import path from "node:path";
import zlib from "node:zlib";
import { SUPERPOWERS, SUPERHERO_DOMAINS, formatSuperpowerCatalogForPrompt } from "../superpowers.js";

export const SUPERHERO_DOMAIN_ALLOWLIST = new Set(Object.keys(SUPERHERO_DOMAINS));

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

/**
 * Center a portrait (e.g. 2:3) superhero PNG onto a clean 16:9 RGB canvas
 * (1024×576) with zero stretching so Grok Imagine `/images/edits` with
 * `aspect_ratio: "16:9"` preserves natural unstretched hero proportions.
 * Zero external dependencies (uses built-in `node:zlib`).
 *
 * @param {Buffer} buf
 * @param {{ outW?: number, outH?: number }} [opts]
 * @returns {Buffer}
 */
export function padHeroPngTo16x9(buf, opts = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 33) return buf;
  if (buf.readUInt32BE(0) !== 0x89504e47) return buf;

  let pos = 8;
  let w = 0;
  let h = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR" && data.length >= 10) {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    }
    pos += 12 + len;
  }
  if (!w || !h || bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) return buf;

  const outW = opts.outW || 1024;
  const outH = opts.outH || 576;
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const pixels = Buffer.alloc(h * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const xVal = raw[srcOff + x];
      const a = x >= bpp ? pixels[dstOff + x - bpp] : 0;
      const b = y > 0 ? pixels[dstOff - stride + x] : 0;
      const c = y > 0 && x >= bpp ? pixels[dstOff - stride + x - bpp] : 0;
      let v = xVal;
      if (f === 1) v = (xVal + a) & 255;
      else if (f === 2) v = (xVal + b) & 255;
      else if (f === 3) v = (xVal + ((a + b) >> 1)) & 255;
      else if (f === 4) v = (xVal + paeth(a, b, c)) & 255;
      pixels[dstOff + x] = v;
    }
  }

  const scale = Math.min(outW / w, outH / h);
  const drawW = Math.max(1, Math.round(w * scale));
  const drawH = Math.max(1, Math.round(h * scale));
  const padL = Math.floor((outW - drawW) / 2);
  const padT = Math.floor((outH - drawH) / 2);

  const outRaw = Buffer.alloc(outH * (outW * 3 + 1));
  for (let y = 0; y < outH; y++) {
    const rowOff = y * (outW * 3 + 1);
    outRaw[rowOff] = 0;
    outRaw.fill(255, rowOff + 1, rowOff + 1 + outW * 3);
    if (y < padT || y >= padT + drawH) continue;
    const sy = Math.min(h - 1, Math.floor((y - padT) / scale));
    const sRow = sy * stride;
    for (let dx = 0; dx < drawW; dx++) {
      const sx = Math.min(w - 1, Math.floor(dx / scale));
      const si = sRow + sx * bpp;
      const di = rowOff + 1 + (padL + dx) * 3;
      if (bpp === 4) {
        const a = pixels[si + 3] / 255;
        outRaw[di] = Math.round(pixels[si] * a + 255 * (1 - a));
        outRaw[di + 1] = Math.round(pixels[si + 1] * a + 255 * (1 - a));
        outRaw[di + 2] = Math.round(pixels[si + 2] * a + 255 * (1 - a));
      } else {
        outRaw[di] = pixels[si];
        outRaw[di + 1] = pixels[si + 1];
        outRaw[di + 2] = pixels[si + 2];
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(outW, 0);
  ihdr.writeUInt32BE(outH, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(outRaw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Resolve the allowlisted on-disk PNG path for a superhero character reference.
 * @param {string} domain
 * @param {string} rootDir
 * @returns {string | null}
 */
export function superheroAssetPath(domain, rootDir) {
  const key = String(domain || "").trim().toLowerCase();
  if (!key || !SUPERHERO_DOMAIN_ALLOWLIST.has(key) || !rootDir) return null;
  return path.join(rootDir, "assets", "superheroes", `${key}.png`);
}

/**
 * Build the Grok Imagine character-reference edit prompt for a Superpower Card.
 * Keeps the reference hero's likeness, suit, colors, and emblem faithful while
 * placing them in the Quest's real local setting demonstrating the idea.
 * @param {string} rawPrompt
 * @param {string} heroDomain
 * @returns {string}
 */
export function buildSuperpowerHeroImagePrompt(rawPrompt, heroDomain) {
  const hero = SUPERHERO_DOMAINS[String(heroDomain || "").trim().toLowerCase()];
  const heroName = hero?.label || "the superhero";
  const scene = String(rawPrompt || "").replace(/\s+/g, " ").trim().slice(0, 650);
  return [
    `Vibrant 16:9 cinematic concept art illustration featuring the exact superhero character ${heroName} from the reference image (keep their exact face, hair, natural unstretched proportions, costume design, colors, and chest emblem faithful).`,
    "Replace the plain white reference background completely with the rich real-world outdoor or community setting below, showing the hero actively helping local people bring this emerging-technology superpower to life.",
    "Dynamic composition, expressive warm daylight, rich environmental detail. Pure visual artwork with absolutely no text, no letters, no captions, no speech bubbles, no logos, and no watermarks.",
    scene || `${heroName} demonstrating a practical technology superpower alongside neighbors.`,
  ].join(" ");
}

export const WISH_FIRST_MODES = Object.freeze({
  "wish-sparks": { temperature: 0.6, maxOutputTokens: 450 },
  "wish-match": { temperature: 0.5, maxOutputTokens: 1200 },
});

/**
 * @param {string} mode
 * @returns {boolean}
 */
export function isWishFirstMode(mode) {
  return Boolean(mode && Object.prototype.hasOwnProperty.call(WISH_FIRST_MODES, mode));
}

function clip(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function summarizeCrises(context) {
  const raw = Array.isArray(context?.crises)
    ? context.crises
    : Array.isArray(context?.mission?.crises)
      ? context.mission.crises
      : [];
  return raw
    .filter((c) => c && (c.id || c.name))
    .slice(0, 6)
    .map((c, idx) => ({
      id: String(c.id || `crisis-${idx + 1}`),
      name: clip(c.name || c.title || c.id, 80),
      role: clip(c.role || "", 32),
      description: clip(c.description || c.text || "", 220),
    }));
}

function summarizePlace(context) {
  const m = context?.mission || {};
  return {
    title: clip(m.title || context?.missionTitle || "", 120),
    place: clip(m.place || context?.place || "", 100),
    stakeholder: clip(m.stakeholder || "", 120),
    job: clip(m.job || m.summary || m.goal || "", 260),
    theme: clip(context?.global?.name || context?.themeName || "", 80),
    crises: summarizeCrises(context),
  };
}

/**
 * Build system + user prompts for `wish-sparks`.
 * @param {object} context
 */
export function buildWishSparksPrompt(context = {}) {
  const place = summarizePlace(context);
  const system = [
    "You are helping a complete beginner enter Future Forge for the first time.",
    "Write 3 short, warm, everyday human wishes for what someone living in this place might wish existed if they had a magic wand.",
    "STRICT RULES:",
    "- ZERO technology names or buzzwords. Never mention AI, IoT, sensors, drones, robots, quantum, blockchain, crypto, biotech, DNA, solar, apps, software, or algorithms.",
    "- Speak in plain human desires about the place (e.g., 'A way to warn families before bad water reaches the well', 'Crops that thrive without polluting runoff', 'A way to keep medicine cold when power cuts out').",
    "- Each wish must be 6–15 words, distinct in angle, and grounded in this specific place and its crises.",
    "- Respond with ONLY a valid JSON object: {\"wishes\": [\"...\", \"...\", \"...\"]}.",
  ].join("\n");

  const user = `Quest context (JSON):\n${JSON.stringify(place)}\n\nReturn ONLY {"wishes": ["...", "...", "..."]}.`;
  return { system, user };
}

/**
 * Build system + user prompts for `wish-match`.
 * @param {object} context
 */
export function buildWishMatchPrompt(context = {}) {
  const place = summarizePlace(context);
  const wish = clip(context?.wish || "", 400);
  const catalog = formatSuperpowerCatalogForPrompt(context?.availableTechs);

  const system = [
    "You are Future Forge's warm first-time guide.",
    "Core message: technology is what gives humans superpowers.",
    "A newcomer just shared a plain-English wish for a concrete place. Translate their wish into 3 to 4 distinct Superpower Cards backed by real technologies from the provided catalog.",
    "STRICT RULES:",
    "- Return 3 or 4 cards, each with a DIFFERENT `techId` chosen ONLY from `catalog[].id`.",
    "- DO NOT mention years, timelines, forecasts, milestones, 'ready today', 'too early', or 'coming in 2030'. Keep timing completely out of this step.",
    "- `superpowerTitle`: 2–6 words describing the vivid physical superpower (NO tech acronyms like IoT/AI/BCI/VR).",
    "- `superpowerPitch`: 1 plain sentence explaining what this technology gives humans the superpower to do.",
    "- `wishBridge`: 1 warm sentence explaining how this superpower brings their exact wish to life in this place.",
    "- `draftTitle`: crisp 3–7 word title for their local plan (for Quick Invent).",
    "- `draftHow`: concrete 1–2 sentence local plan combining their wish + this technology in this specific place (clear mechanism, who uses it, no buzzword salad).",
    "- `targetCrisisIds`: array of 1–2 matching IDs chosen ONLY from `place.crises[].id`.",
    "- Respond with ONLY valid JSON: {\"cards\": [{ \"techId\", \"superpowerTitle\", \"superpowerPitch\", \"wishBridge\", \"draftTitle\", \"draftHow\", \"targetCrisisIds\" }] }.",
  ].join("\n");

  const payload = { place, wish, catalog };
  const user = `Input (JSON):\n${JSON.stringify(payload)}\n\nReturn ONLY the JSON object with 3–4 cards.`;
  return { system, user };
}

/**
 * Sanitize `wish-sparks` Grok output.
 * @param {any} parsed
 * @returns {{ source: "ai", wishes: string[] }}
 */
export function sanitizeWishSparks(parsed) {
  const raw = Array.isArray(parsed?.wishes)
    ? parsed.wishes
    : Array.isArray(parsed?.sparks)
      ? parsed.sparks
      : [];
  const seen = new Set();
  const wishes = [];
  for (const item of raw) {
    const text = clip(typeof item === "string" ? item : item?.text || item?.wish || "", 120);
    if (!text || text.length < 8) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    wishes.push(text);
    if (wishes.length >= 3) break;
  }
  return { source: "ai", wishes };
}

/**
 * Sanitize `wish-match` Grok output against the real catalog and Quest crises.
 * @param {any} parsed
 * @param {object} context
 * @returns {{ source: "ai", cards: Array<object> }}
 */
export function sanitizeWishMatch(parsed, context = {}) {
  const availableTechs = Array.isArray(context?.availableTechs) && context.availableTechs.length
    ? context.availableTechs
    : Object.keys(SUPERPOWERS).map((id) => ({ id, name: id }));
  const techById = new Map(
    availableTechs
      .filter((t) => t && t.id && SUPERPOWERS[t.id])
      .map((t) => [String(t.id), { id: String(t.id), name: String(t.name || t.id) }])
  );
  const crises = summarizeCrises(context);
  const validCrisisIds = new Set(crises.map((c) => c.id));
  const fallbackCrisisId = crises[0]?.id || null;

  const rawCards = Array.isArray(parsed?.cards)
    ? parsed.cards
    : Array.isArray(parsed?.matches)
      ? parsed.matches
      : [];

  const seenTech = new Set();
  const cards = [];
  for (const row of rawCards) {
    if (!row || typeof row !== "object") continue;
    const techId = String(row.techId || row.tech || "").trim();
    if (!techId || !techById.has(techId) || seenTech.has(techId)) continue;
    const base = SUPERPOWERS[techId];
    const techMeta = techById.get(techId);
    const superpowerTitle = clip(row.superpowerTitle || row.title || base.title, 70) || base.title;
    const superpowerPitch = clip(row.superpowerPitch || row.pitch || base.pitch, 220) || base.pitch;
    const wishBridge = clip(row.wishBridge || row.bridge || row.reason || "", 260);
    const draftTitle = clip(row.draftTitle || row.ideaTitle || superpowerTitle, 90) || superpowerTitle;
    const draftHow = clip(
      row.draftHow || row.how || row.mechanism || wishBridge || `${superpowerPitch}`,
      500
    );
    if (!draftHow) continue;

    const rawTargets = Array.isArray(row.targetCrisisIds)
      ? row.targetCrisisIds
      : Array.isArray(row.crisisIds)
        ? row.crisisIds
        : [];
    const targetCrisisIds = [...new Set(rawTargets.map(String).filter((id) => validCrisisIds.has(id)))].slice(0, 2);
    if (!targetCrisisIds.length && fallbackCrisisId) {
      targetCrisisIds.push(fallbackCrisisId);
    }

    seenTech.add(techId);
    cards.push({
      techId,
      techName: techMeta.name,
      superpowerTitle,
      superpowerPitch,
      wishBridge,
      draftTitle,
      draftHow,
      targetCrisisIds,
    });
    if (cards.length >= 4) break;
  }

  return { source: "ai", cards };
}
