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
 * Regenerate curated quest packs (js/scenario-seeds.js) for every theme.
 *
 * Uses the same generate-scenarios path as the game:
 *   1) Live SuperGrok / XAI (preferred) via co-invent
 *   2) Local seed builder fallback if AI is offline
 *
 * Usage:
 *   node scripts/generate-scenario-seeds.mjs
 *   node scripts/generate-scenario-seeds.mjs --themes air,climate
 *   node scripts/generate-scenario-seeds.mjs --themes=air,climate
 *   node scripts/generate-scenario-seeds.mjs --local-only
 *   node scripts/generate-scenario-seeds.mjs --dry-run
 *   node scripts/generate-scenario-seeds.mjs --fill-descriptions
 *   node scripts/generate-scenario-seeds.mjs --fill-descriptions --themes infectious
 *   node scripts/generate-scenario-seeds.mjs --fill-summaries --local-only
 *   node scripts/generate-scenario-seeds.mjs --rewrite-summaries
 *   node scripts/generate-scenario-seeds.mjs --rewrite-briefs --local-only
 *   node scripts/generate-scenario-seeds.mjs --rewrite-briefs --themes infectious

 *
 * Requires SuperGrok session (~/.grok/auth.json) or FF_XAI_API_KEY for AI packs.
 */
import fs from "node:fs";
import { sanitizeSuggestedWhy, WHY_MAX } from "../js/tech-why.js";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import {
  GAME,
  GLOBALS,
  TECHS,
  localScenariosForGlobal,
  techForAi,
} from "../js/data.js";
import { themeDepthFor } from "../js/sim/sustainable.js";
import {
  SCENE_PROSE,
  SCENE_PROSE_CAPSULE,
  SCENE_HINT_REWRITE,
  SCENE_CHAR_CAP,
  assertSceneReadable,
  sceneRepairInstruction,
} from "../js/scene-prose.js";
import { BRIEF_MD_RECIPE, briefMdFromLivedStory } from "../js/brief-beats.js";
import { SCENARIO_PACK_SUMMARIES } from "../js/scenario-pack-summaries.js";
import { QUEST_SUMMARY_RECIPE, clipSummary } from "../js/quest-summary.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "js/scenario-seeds.js");
const GROK_HOME = process.env.FF_GROK_HOME || path.join(os.homedir(), ".grok");
const AUTH_PATH = path.join(GROK_HOME, "auth.json");
const XAI_BASE = "https://api.x.ai/v1";
const MODEL = process.env.FF_XAI_MODEL || "grok-4.7";
const SCENARIO_COUNT = 4;

/**
 * Parse CLI args. Supports:
 *   --themes=a,b
 *   --themes a,b
 *   --themes a --themes b
 * Unknown flags are ignored except a missing value after --themes errors.
 * @param {string[]} argv process.argv.slice(2)
 * @returns {{ localOnly: boolean, dryRun: boolean, fillDescriptions: boolean, fillSummaries: boolean, rewriteSummaries: boolean, rewriteBriefs: boolean, themeFilter: string[] | null }}
 */
export function parseSeedArgs(argv) {
  const localOnly = argv.includes("--local-only");
  const dryRun = argv.includes("--dry-run");
  const fillDescriptions = argv.includes("--fill-descriptions");
  const fillSummaries = argv.includes("--fill-summaries");
  const rewriteSummaries = argv.includes("--rewrite-summaries");
  const rewriteBriefs = argv.includes("--rewrite-briefs");
  /** @type {string[]} */
  const themeIds = [];
  let sawThemesFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (
      a === "--local-only" ||
      a === "--dry-run" ||
      a === "--fill-descriptions" ||
      a === "--fill-summaries" ||
      a === "--rewrite-summaries" ||
      a === "--rewrite-briefs"
    ) {
      continue;
    }
    if (a.startsWith("--themes=")) {
      sawThemesFlag = true;
      themeIds.push(
        ...a
          .slice("--themes=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
      continue;
    }
    if (a === "--themes") {
      sawThemesFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("--themes requires a value (e.g. --themes maternal,food or --themes=maternal,food)");
      }
      themeIds.push(
        ...next
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
      i += 1;
      continue;
    }
  }

  if (sawThemesFlag && themeIds.length === 0) {
    throw new Error("--themes was set but no theme ids parsed");
  }

  const themeFilter = sawThemesFlag ? [...new Set(themeIds)] : null;
  return { localOnly, dryRun, fillDescriptions, fillSummaries, rewriteSummaries, rewriteBriefs, themeFilter };
}

const args = process.argv.slice(2);
const { localOnly, dryRun, fillDescriptions, fillSummaries, rewriteSummaries, rewriteBriefs, themeFilter } =
  parseSeedArgs(args);

function loadEnvFile() {
  for (const file of [path.join(ROOT, ".env"), path.join(ROOT, ".env.local")]) {
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

loadEnvFile();

function readAuthFile() {
  try {
    if (!fs.existsSync(AUTH_PATH)) return null;
    const all = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8"));
    const storeKey = all.active || Object.keys(all.sessions || all)[0];
    const entry =
      all.sessions?.[storeKey] ||
      all[storeKey] ||
      (all.key || all.accessToken ? all : null);
    if (!entry?.key && !entry?.accessToken) return null;
    return {
      storeKey,
      entry: {
        ...entry,
        key: entry.key || entry.accessToken,
        email: entry.email || storeKey,
      },
      all,
    };
  } catch {
    return null;
  }
}

function tokenExpired(entry) {
  if (!entry?.expiresAt && !entry?.expires) return false;
  const exp = Date.parse(entry.expiresAt || entry.expires);
  if (!Number.isFinite(exp)) return false;
  return Date.now() > exp - 60_000;
}

async function refreshSuperGrokToken(storeKey, entry, all) {
  const refresh = entry.refreshToken || entry.refresh_token;
  if (!refresh) throw new Error("No refresh token");
  const res = await fetch("https://auth.x.ai/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refresh,
    }),
  });
  if (!res.ok) throw new Error(`refresh failed ${res.status}`);
  const data = await res.json();
  const key = data.access_token;
  if (!key) throw new Error("no access_token");
  entry.key = key;
  if (data.expires_in) {
    entry.expiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
  }
  if (all.sessions?.[storeKey]) all.sessions[storeKey] = entry;
  try {
    fs.writeFileSync(AUTH_PATH, JSON.stringify(all, null, 2));
  } catch {
    /* ignore */
  }
  return key;
}

async function resolveAccessToken() {
  const session = readAuthFile();
  if (session) {
    try {
      if (tokenExpired(session.entry)) {
        return await refreshSuperGrokToken(session.storeKey, session.entry, session.all);
      }
      return session.entry.key;
    } catch (e) {
      console.warn("[auth]", e.message);
    }
  }
  const apiKey = process.env.FF_XAI_API_KEY || "";
  if (apiKey && !apiKey.startsWith("eyJ")) return apiKey;
  if (session?.entry?.key) return session.entry.key;
  return null;
}

const MODE_INSTRUCTION =
  "Generate MULTIPLE distinct local Quests (crisis episodes) for context.globalTheme (a global problem). " +
  "Return top-level scenarios: an array of 4 objects (or context.scenarioCount). " +
  "Each Quest MUST be a concrete place living a piece of the global problem — different geographies, stakeholders, and angles. " +
  "Each scene MUST include BOTH (1) lived local harm people feel now AND (2) a local driver/system that keeps producing the theme problem — not only how people shelter from symptoms. " +
  SCENE_PROSE +
  " " +
  BRIEF_MD_RECIPE +
  " Each object fields: id (slug), title, place, scene, summary, briefMd, stakeholder, startYear (2026), collapseYear (2032–2036), yearsPerTurn (2), " +
  "pressure (structured crisis meters — see CRITICAL), " +
  "suggested (4–7 tech ids from availableTechs only — mix protection and abatement when relevant), " +
  "suggestedWhy (object: for EACH suggested id, one everyday-words sentence ≤120 chars — what that family could do in THIS place and which crisis meter label it eases), " +
  "visionTheme (one of: coastal-city, food-city, care-city, energy-city, learn-city, rebuild-city, social-city, ocean-city), " +
  "source ('generated'). message: one short invite line. proposals empty. Follow context.guidance when present. " +
  QUEST_SUMMARY_RECIPE +
  " " +
  "CRITICAL — pressure is an object with up to three role keys: local, global, support. " +
  "Omit a role to leave that crisis meter off the HUD. " +
  "Each present role is { \"label\": \"plain English HUD name\", \"description\": \"1-3 everyday sentences of what this meter means in this place\", \"pressure\": 0-5, \"pressureRise\": 0-3, \"winMax\": 0-5 }. " +
  "local = lived local harm; global = systemic/driver pressure; support = trust/legitimacy/public fear. " +
  "label: plain English, 1–3 words, Title Case with spaces. " +
  "description: place-specific strain in everyday words, not the generic local/global/support lecture. " +
  "label: plain English, 1–3 words, Title Case with spaces. " +
  "Good labels: \"Dirty air\", \"Sick days\", \"Truck exhaust\", \"Flooding\", \"Jobs\". " +
  "BAD labels: AlleyPM, BenzeneSpikes, GensetHours, CorridorPM. " +
  "Default full Quest uses all three roles.";

const SYSTEM = `You are the AI Co-Inventor in Future Forge.
When mode is generate-scenarios: invent MULTIPLE distinct local mission scenarios for context.globalTheme.
Return a single JSON object only (no markdown fences) with top-level "scenarios" array and "message".
Hard rules: only use technology ids from availableTechs; stay local; concrete inventable places.
${SCENE_PROSE_CAPSULE}
${BRIEF_MD_RECIPE}
Crisis meter names on the HUD must be plain English anyone understands — never camelCase codes or lab jargon.
Each present pressure role should include a short place-specific description of what that meter means here.`;

function extractJson(text) {
  if (!text) return null;
  let s = text.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(s.slice(start, end + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function humanizeMeterKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (/\s/.test(s)) return s;
  let spaced = s.replace(/[_-]+/g, " ");
  spaced = spaced.replace(/([a-z\d])([A-Z])/g, "$1 $2");
  spaced = spaced.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (/^[A-Z0-9]{2,}$/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}

const CRISIS_ROLES = ["local", "global", "support"];

/**
 * Split a crisisMeters value (string label or { label, description }) plus optional sibling desc.
 * @param {unknown} value
 * @param {unknown} [extraDesc]
 * @returns {{ label: string, description: string }}
 */
function meterLabelDesc(value, extraDesc) {
  let label = "";
  let description = typeof extraDesc === "string" ? extraDesc.trim() : "";
  if (value && typeof value === "object" && !Array.isArray(value)) {
    label = String(value.label ?? value.name ?? "").trim();
    const nested =
      value.description ?? value.desc ?? value.blurb ?? value.detail;
    if (typeof nested === "string" && nested.trim() && !description) {
      description = nested.trim();
    }
  } else if (value != null && value !== false) {
    label = String(value).trim();
  }
  return {
    label: label.slice(0, 40),
    description: description.slice(0, 400),
  };
}

function packHasMeterDescs(pack) {
  const cm = pack?.crisisMeters || {};
  const extra = pack?.crisisMeterDescs || {};
  const roles = CRISIS_ROLES.filter((r) => meterLabelDesc(cm[r], extra[r]).label);
  return roles.length > 0 && roles.every((r) => meterLabelDesc(cm[r], extra[r]).description);
}

/**
 * Extract crisisMeters { local, global, support } labels from AI / legacy scenario JSON.
 * @returns {Record<string, string>}
 */
function extractCrisisMeters(raw) {
  /** @type {Record<string, string>} */
  const meters = {};
  const p = raw?.pressure;
  const cm = raw?.crisisMeters;
  if (cm && typeof cm === "object" && !Array.isArray(cm)) {
    for (const role of CRISIS_ROLES) {
      if (cm[role] == null) continue;
      if (typeof cm[role] === "string") {
        const lab = humanizeMeterKey(cm[role]) || String(cm[role]).trim();
        if (lab) meters[role] = lab;
      } else if (typeof cm[role] === "object" && cm[role].label) {
        const lab = humanizeMeterKey(cm[role].label) || String(cm[role].label);
        if (lab) meters[role] = lab;
      }
    }
  }
  if (Object.keys(meters).length) return meters;

  if (p && typeof p === "object" && !Array.isArray(p)) {
    const structured =
      Object.keys(p).some((k) => CRISIS_ROLES.includes(k)) &&
      Object.keys(p).every(
        (k) =>
          !CRISIS_ROLES.includes(k) ||
          (p[k] && typeof p[k] === "object" && !Array.isArray(p[k]))
      );
    if (structured) {
      for (const role of CRISIS_ROLES) {
        if (!p[role]) continue;
        const lab =
          humanizeMeterKey(p[role].label || role) || String(p[role].label || role);
        if (lab) meters[role] = lab;
      }
      if (Object.keys(meters).length) return meters;
    }
    // Flat legacy: first three keys → local, global, support
    Object.keys(p)
      .slice(0, 3)
      .forEach((k, i) => {
        const role = CRISIS_ROLES[i];
        const v = p[k];
        const lab =
          v && typeof v === "object" && v.label
            ? humanizeMeterKey(v.label) || String(v.label)
            : k === "Trust"
              ? "Trust"
              : humanizeMeterKey(k) || String(k).slice(0, 40);
        if (lab) meters[role] = lab;
      });
  }
  if (!Object.keys(meters).length) {
    return { local: "Pressure", global: "Capacity", support: "Trust" };
  }
  return meters;
}

/**
 * Optional place-specific meter descriptions from AI / structured pressure.
 * @returns {Record<string, string>}
 */
function extractCrisisMeterDescs(raw) {
  /** @type {Record<string, string>} */
  const descs = {};
  const cm = raw?.crisisMeters;
  const p = raw?.pressure;
  if (cm && typeof cm === "object" && !Array.isArray(cm)) {
    for (const role of CRISIS_ROLES) {
      const { description } = meterLabelDesc(cm[role]);
      if (description) descs[role] = description;
    }
  }
  if (p && typeof p === "object" && !Array.isArray(p)) {
    for (const role of CRISIS_ROLES) {
      if (descs[role]) continue;
      const { description } = meterLabelDesc(p[role]);
      if (description) descs[role] = description;
    }
  }
  if (raw?.crisisMeterDescs && typeof raw.crisisMeterDescs === "object") {
    for (const role of CRISIS_ROLES) {
      if (descs[role]) continue;
      const d = raw.crisisMeterDescs[role];
      if (typeof d === "string" && d.trim()) {
        descs[role] = d.trim().slice(0, 400);
      }
    }
  }
  return descs;
}

function normalizeScenario(raw, globalId) {
  const place = String(raw.place || "Local place").slice(0, 80);
  const title = String(raw.title || "Local Quest").slice(0, 100);
  const seedId = typeof raw.seedId === "string" && raw.seedId.trim() ? raw.seedId.trim() : "";
  const crisisMeters = extractCrisisMeters(raw);
  const crisisMeterDescs = extractCrisisMeterDescs(raw);
  const valid = new Set(TECHS.map((t) => t.id));
  const suggested = (Array.isArray(raw.suggested) ? raw.suggested : [])
    .map(String)
    .filter((id) => valid.has(id))
    .slice(0, 8);
  const suggestedWhy = sanitizeSuggestedWhy(
    raw.suggestedWhy,
    new Set(suggested.length ? suggested : ["ai", "iot", "networks"])
  );
  const gTitle = String(raw.globalTitle || "").trim();
  const briefMd =
    String(raw.briefMd || "").trim() ||
    briefMdFromLivedStory({
      scene: String(raw.scene || "").slice(0, SCENE_CHAR_CAP),
      title,
      stakeholder: String(raw.stakeholder || "Local working group"),
      crisisMeters: crisisMeters,
      globalTitle: gTitle,
    });
  return {
    ...(seedId ? { seedId } : {}),
    places: [place],
    title,
    scene: String(raw.scene || "").slice(0, SCENE_CHAR_CAP),
    ...(briefMd ? { briefMd: briefMd.slice(0, 8000) } : {}),
    stakeholder: String(raw.stakeholder || "Local working group").slice(0, 120),
    crisisMeters,
    ...(Object.keys(crisisMeterDescs).length ? { crisisMeterDescs } : {}),
    suggested: suggested.length ? suggested : ["ai", "iot", "networks"],
    ...(suggestedWhy ? { suggestedWhy } : {}),
    visionTheme: String(raw.visionTheme || "rebuild-city").slice(0, 40),
  };
}

function localPackForTheme(g) {
  const list = localScenariosForGlobal(g, { count: SCENARIO_COUNT, salt: 0 });
  return list.map((m) => {
    /** @type {Record<string, string>} */
    const crisisMeters = {};
    /** @type {Record<string, string>} */
    const crisisMeterDescs = {};
    const p = m.pressure;
    if (p && typeof p === "object") {
      for (const role of CRISIS_ROLES) {
        if (p[role]?.label) crisisMeters[role] = String(p[role].label);
        if (typeof p[role]?.description === "string" && p[role].description.trim()) {
          crisisMeterDescs[role] = p[role].description.trim().slice(0, 400);
        }
      }
    }
    if (!Object.keys(crisisMeters).length) {
      Object.assign(crisisMeters, {
        local: "Pressure",
        global: "Capacity",
        support: "Trust",
      });
    }
    return {
      ...(m.seedId ? { seedId: m.seedId } : {}),
      places: [m.place],
      title: m.title,
      scene: m.scene,
      ...(m.briefMd ? { briefMd: m.briefMd } : {}),
      stakeholder: m.stakeholder || "Local working group",
      crisisMeters,
      ...(Object.keys(crisisMeterDescs).length ? { crisisMeterDescs } : {}),
      suggested: m.suggested || ["ai", "iot", "networks"],
      ...(m.suggestedWhy ? { suggestedWhy: m.suggestedWhy } : {}),
      visionTheme: m.visionTheme || "rebuild-city",
      ...(Array.isArray(m.rules) && m.rules.length ? { rules: m.rules } : {}),
    };
  });
}

function parseScenarioList(text) {
  const parsed = extractJson(text);
  const list = Array.isArray(parsed?.scenarios)
    ? parsed.scenarios
    : Array.isArray(parsed?.missions)
      ? parsed.missions
      : [];
  return list;
}

/**
 * @param {import("openai").default} client
 * @param {object} g
 * @param {object} payload
 * @param {string} [extraUser]
 */
async function callScenarioModel(client, payload, extraUser = "") {
  const response = await client.responses.create({
    model: MODEL,
    temperature: 0.55,
    input: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content:
          `Co-invention session state (JSON):\n${JSON.stringify(payload, null, 2)}\n\n` +
          (extraUser ? `${extraUser}\n\n` : "") +
          `Respond with the required JSON object only.`,
      },
    ],
  });
  return response.output_text || "";
}

/**
 * @param {object[]} packs normalized packs
 * @returns {{ ok: boolean, reasons: string[], failedIndexes: number[] }}
 */
function scorePackReadability(packs) {
  /** @type {string[]} */
  const reasons = [];
  /** @type {number[]} */
  const failedIndexes = [];
  packs.forEach((p, i) => {
    const r = assertSceneReadable(p.scene);
    if (!r.ok) {
      failedIndexes.push(i);
      for (const reason of r.reasons) {
        reasons.push(`[${i}]${reason}`);
      }
    }
  });
  return { ok: failedIndexes.length === 0, reasons, failedIndexes };
}

async function aiPackForTheme(client, g) {
  const depth = themeDepthFor(g);
  // Place/title/stakeholder only — omit full scene so old dense prose cannot re-bias style.
  const seedMissions = localScenariosForGlobal(g, { count: SCENARIO_COUNT, salt: 0 }).map(
    (m) => ({
      id: m.id,
      title: m.title,
      place: m.place,
      stakeholder: m.stakeholder,
      suggested: m.suggested,
      visionTheme: m.visionTheme,
      pressure: m.pressure,
      collapseYear: m.collapseYear,
      sceneHint: SCENE_HINT_REWRITE,
    })
  );
  const guidance =
    "Quests are local crisis episodes under this theme. Each quest scene MUST include: " +
    "(1) lived local harm in a concrete place, (2) a local driver of the theme problem " +
    "(not only how people shelter from it). Different geographies and stakeholders. " +
    "Inventable with emerging tech. Pure shelter-only framing is incomplete for source themes. " +
    SCENE_PROSE +
    " seedMissions are topic anchors only (place/title); invent fresh scene text with story craft — never copy prior dense style. " +
    " Crisis meter names (pressure object keys) appear on the player HUD: plain English, 1–3 words " +
    "(Dirty air, Sick days, Truck exhaust) — never camelCase or opaque jargon. " +
    "Asteroid = civilization-class NEO; nuclear = strategic misjudgment risk.";

  const payload = {
    mode: "generate-scenarios",
    modeInstruction: MODE_INSTRUCTION,
    globalTheme: {
      id: g.id,
      title: g.title,
      blurb: g.blurb,
      kind: g.kind,
    },
    scenarioCount: SCENARIO_COUNT,
    seedMissions,
    forceRegen: true,
    guidance,
    depthCharacter: depth.depthCharacter,
    availableTechs: TECHS.map((t) => techForAi(t, GAME.startYear)),
    year: GAME.startYear,
    designRule:
      "emTech categories are always pickable; feasibility timing judges claims in how-it-works vs year.",
    conversation: [{ role: "user", content: "[Generate Quests]" }],
  };

  let text = await callScenarioModel(client, payload);
  let list = parseScenarioList(text);
  if (list.length < 2) {
    throw new Error(`AI returned ${list.length} scenarios`);
  }
  let packs = list.slice(0, SCENARIO_COUNT).map((raw) => normalizeScenario(raw, g.id));
  let score = scorePackReadability(packs);

  if (!score.ok) {
    process.stdout.write(`craft-retry (${score.failedIndexes.length})… `);
    const repairPayload = {
      ...payload,
      seedMissions: packs.map((p, i) => ({
        title: p.title,
        place: (p.places && p.places[0]) || "",
        stakeholder: p.stakeholder,
        sceneDraft: p.scene,
        needsRhythmFix: score.failedIndexes.includes(i),
        suggested: p.suggested,
        visionTheme: p.visionTheme,
      })),
      conversation: [
        { role: "user", content: "[Generate Quests]" },
        {
          role: "user",
          content: sceneRepairInstruction(score.reasons),
        },
      ],
    };
    text = await callScenarioModel(client, repairPayload, sceneRepairInstruction(score.reasons));
    list = parseScenarioList(text);
    if (list.length >= 2) {
      packs = list.slice(0, SCENARIO_COUNT).map((raw) => normalizeScenario(raw, g.id));
      score = scorePackReadability(packs);
      if (!score.ok) {
        process.stdout.write(`craft-warn (${score.reasons.slice(0, 3).join(";")})… `);
      } else {
        process.stdout.write("craft-ok… ");
      }
    }
  }

  if (!packs.every(packHasMeterDescs)) {
    process.stdout.write("desc-retry… ");
    const missing = packs
      .map((p, i) => (packHasMeterDescs(p) ? null : i))
      .filter((i) => i != null);
    const descFix =
      "Each present pressure role MUST include description: 1-3 everyday sentences of place-specific strain (not the generic local/global/support lecture).";
    const repairPayload = {
      ...payload,
      seedMissions: packs.map((p, i) => ({
        title: p.title,
        place: (p.places && p.places[0]) || "",
        stakeholder: p.stakeholder,
        sceneDraft: p.scene,
        crisisMeters: p.crisisMeters,
        crisisMeterDescs: p.crisisMeterDescs || {},
        needsDescriptionFix: missing.includes(i),
        suggested: p.suggested,
        visionTheme: p.visionTheme,
      })),
      conversation: [
        { role: "user", content: "[Generate Quests]" },
        { role: "user", content: descFix },
      ],
    };
    text = await callScenarioModel(client, repairPayload, descFix);
    list = parseScenarioList(text);
    if (list.length >= 2) {
      const next = list.slice(0, SCENARIO_COUNT).map((raw) => normalizeScenario(raw, g.id));
      if (next.some(packHasMeterDescs)) packs = next;
    }
  }

  return packs;
}

function metersForBrief(pack) {
  const cm = pack.crisisMeters || {};
  const descs = pack.crisisMeterDescs || {};
  /** @type {Record<string, { label: string, description: string }>} */
  const out = {};
  for (const r of CRISIS_ROLES) {
    const { label, description } = meterLabelDesc(cm[r], descs[r]);
    if (!label && !description) continue;
    out[r] = { label, description };
  }
  return out;
}

function localSuggestedWhy(pack) {
  const suggested = Array.isArray(pack.suggested) ? pack.suggested : [];
  const cm = pack.crisisMeters || {};
  const hottest =
    meterLabelDesc(cm.local, pack.crisisMeterDescs?.local).label ||
    meterLabelDesc(cm.global, pack.crisisMeterDescs?.global).label ||
    "this crisis";
  /** @type {Record<string, string>} */
  const raw = {};
  for (const id of suggested) {
    const tech = TECHS.find((t) => t.id === id);
    const name = String(tech?.name || id).replace(/\s+/g, " ").trim();
    const who =
      String(pack.stakeholder || "the people here").split(",")[0].trim() ||
      "the people here";
    raw[id] = `${name} could help ${who} ease ${hottest} this year.`;
  }
  return sanitizeSuggestedWhy(raw, new Set(suggested));
}

function localBriefForPack(pack, g) {
  return briefMdFromLivedStory({
    scene: pack.scene,
    title: pack.title,
    stakeholder: pack.stakeholder,
    crisisMeters: metersForBrief(pack),
    globalTitle: g?.title || "",
  });
}

function jsString(s) {
  return JSON.stringify(String(s ?? ""));
}

function packToJs(pack, indent = "    ") {
  const cm = pack.crisisMeters || {};
  const descs = pack.crisisMeterDescs || {};
  const meterParts = CRISIS_ROLES.filter((r) => meterLabelDesc(cm[r], descs[r]).label)
    .map((r) => {
      const { label, description } = meterLabelDesc(cm[r], descs[r]);
      if (description) {
        return `${r}: { label: ${jsString(label)}, description: ${jsString(description)} }`;
      }
      return `${r}: ${jsString(label)}`;
    })
    .join(", ");
  const sug = (pack.suggested || []).map((k) => jsString(k)).join(", ");
  const whyEntries = Object.entries(pack.suggestedWhy || {}).filter(
    ([k, v]) => (pack.suggested || []).includes(k) && typeof v === "string" && v.trim()
  );
  const whyLines = whyEntries.length
    ? `${indent}  suggestedWhy: {\n${whyEntries
        .map(([k, v]) => `${indent}    ${jsString(k)}: ${jsString(v.trim().slice(0, WHY_MAX))},`)
        .join("\n")}\n${indent}  },\n`
    : "";
  const places = (pack.places || []).map((p) => jsString(p)).join(", ");
  const summaryLine = pack.summary
    ? `${indent}  summary: ${jsString(pack.summary)},\n`
    : "";
  const briefLine = pack.briefMd
    ? `${indent}  briefMd:\n${indent}    ${jsString(pack.briefMd)},\n`
    : "";
  const seedIdLine = pack.seedId ? `${indent}  seedId: ${jsString(pack.seedId)},\n` : "";
  const rulesLine = rulesToJs(pack.rules, indent);
  return (
    `${indent}{\n` +
    seedIdLine +
    `${indent}  places: [${places}],\n` +
    `${indent}  title: ${jsString(pack.title)},\n` +
    summaryLine +
    `${indent}  scene:\n${indent}    ${jsString(pack.scene)},\n` +
    briefLine +
    `${indent}  stakeholder: ${jsString(pack.stakeholder)},\n` +
    `${indent}  crisisMeters: { ${meterParts} },\n` +
    `${indent}  suggested: [${sug}],\n` +
    whyLines +
    `${indent}  visionTheme: ${jsString(pack.visionTheme)},\n` +
    rulesLine +
    `${indent}}`
  );
}

function rulesToJs(rules, indent) {
  if (!Array.isArray(rules) || !rules.length) return "";
  const items = rules
    .filter((r) => r && typeof r === "object")
    .map((r) => {
      const effects = Array.isArray(r.effects)
        ? r.effects.map((e) => jsString(e)).join(", ")
        : "";
      return (
        `${indent}    {\n` +
        `${indent}      id: ${jsString(r.id)},\n` +
        `${indent}      kind: ${jsString(r.kind)},\n` +
        `${indent}      label: ${jsString(r.label)},\n` +
        `${indent}      body: ${jsString(r.body)},\n` +
        (effects ? `${indent}      effects: [${effects}],\n` : "") +
        `${indent}    }`
      );
    });
  if (!items.length) return "";
  return `${indent}  rules: [\n${items.join(",\n")}\n${indent}  ],\n`;
}

function writeSeedsFile(packsByTheme, meta) {
  const keys = Object.keys(packsByTheme);
  const body = keys
    .map((id) => {
      const key = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(id) ? id : JSON.stringify(id);
      const packs = packsByTheme[id] || [];
      const inner = packs.map((p) => packToJs(p)).join(",\n");
      return `  ${key}: [\n${inner}\n  ]`;
    })
    .join(",\n\n");

  const header = `/**
 * Curated local mission angle packs — one quality set per global theme.
 * Used by localScenariosForGlobal / ensureScenarios as the product seed.
 *
 * Regenerated: ${meta.generatedAt}
 * Source: ${meta.source}
 * Themes: ${keys.length}
 * Logic: harm + local driver in every scene (Sustainable / Scale depth).
 * Prose: design-challenge story craft (hook → mechanism → open challenge); easy first read, not shorter-for-its-own-sake.
 * Crisis meters: crisisMeters: { local, global, support } — HUD labels per perspective.
 *   Optional description on a role: { label, description } (place-specific strain).
 *   (buildLocalScenarioVariants expands to structured mission.pressure with levels.)
 * Brief: briefMd uses ## The place / ## The bigger problem / ## Your job.
 *
 * Re-run: node scripts/generate-scenario-seeds.mjs
 * Scale rule: existential themes (asteroid, nuclear, rogue SI, chem-bio…) are
 * planetary or civilizational stakes told through concrete institutional places.
 */

/** @type {Record<string, object[]>} */
export const SCENARIO_ANGLE_PACKS = {
${body},

  _default: [
    {
      places: ["Local Ward", "Town Center", "District Hub"],
      title: "Crisis lands in {place}",
      scene:
        "People in {place} feel this global problem in daily life. A local driver keeps it going — invent for this place and year, not a slogan.",
      briefMd:
        "## The place\\n\\nPeople in {place} feel this global problem in daily life.\\n\\n## The bigger problem\\n\\nA local driver keeps producing the same harm.\\n\\n## Your job\\n\\nInvent a way the people here can get through this year without the same harm landing again.",
      stakeholder: "Local working group",
      crisisMeters: { local: "Pressure", global: "Capacity", support: "Trust" },
      suggested: ["ai", "iot", "networks", "solar", "battery"],
      visionTheme: "rebuild-city",
    },
  ],
};
`;
  return header;
}

function writeSummariesFile(packsByTheme) {
  const keys = Object.keys(packsByTheme);
  const body = keys
    .map((id) => {
      const key = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(id) ? id : JSON.stringify(id);
      const packs = packsByTheme[id] || [];
      const lines = packs
        .map((p) => `    ${jsString(clipSummary(p.summary) || "")},`)
        .join("\n");
      return `  ${key}: [\n${lines}\n  ]`;
    })
    .join(",\n");
  return `/**
 * Authored 2–3 line summaries for curated theme packs (same order as SCENARIO_ANGLE_PACKS).
 * Instance lede: named person, place, what went wrong now.
 */

export const SCENARIO_PACK_SUMMARIES = {
${body},
};
`;
}

async function loadExistingPacks() {
  try {
    const mod = await import(`../js/scenario-seeds.js?t=${Date.now()}`);
    const packs = mod.SCENARIO_ANGLE_PACKS || {};
    /** @type {Record<string, object[]>} */
    const out = {};
    for (const [k, v] of Object.entries(packs)) {
      if (k === "_default") continue;
      if (Array.isArray(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

async function fillPackMeterDescs(client, g, pack) {
  if (packHasMeterDescs(pack)) return pack;
  const cm = pack.crisisMeters || {};
  const extra = { ...(pack.crisisMeterDescs || {}) };
  /** @type {Record<string, string>} */
  const labels = {};
  /** @type {string[]} */
  const missing = [];
  for (const r of CRISIS_ROLES) {
    const { label, description } = meterLabelDesc(cm[r], extra[r]);
    if (!label) continue;
    labels[r] = label;
    if (!description) missing.push(r);
  }
  if (!missing.length) return pack;

  const extraUser =
    "Write missing crisis-meter descriptions for this existing quest. " +
    "Return JSON only with keys " +
    JSON.stringify(missing) +
    '. Each value is 1-3 everyday sentences of place-specific strain (same voice as the scene), not a generic local/global/support lecture. Example: { "local": "…", "global": "…", "support": "…" }';
  const payload = {
    mode: "fill-meter-descriptions",
    globalTheme: { id: g.id, title: g.title },
    quest: {
      title: pack.title,
      place: (pack.places && pack.places[0]) || "",
      stakeholder: pack.stakeholder,
      scene: pack.scene,
      labels,
      missingRoles: missing,
    },
  };
  const text = await callScenarioModel(client, payload, extraUser);
  const parsed = extractJson(text);
  const src = parsed?.descriptions && typeof parsed.descriptions === "object" ? parsed.descriptions : parsed;
  /** @type {Record<string, string>} */
  const crisisMeters = {};
  /** @type {Record<string, string>} */
  const crisisMeterDescs = { ...extra };
  for (const r of CRISIS_ROLES) {
    const { label, description } = meterLabelDesc(cm[r], extra[r]);
    if (!label) continue;
    crisisMeters[r] = label;
    if (description) crisisMeterDescs[r] = description;
  }
  if (src && typeof src === "object") {
    for (const r of missing) {
      const d = src[r];
      if (typeof d === "string" && d.trim()) {
        crisisMeterDescs[r] = d.trim().slice(0, 400);
      }
    }
  }
  return {
    ...pack,
    crisisMeters,
    ...(Object.keys(crisisMeterDescs).length ? { crisisMeterDescs } : {}),
  };
}

async function aiFillThemeSummaries(client, g, packs) {
  const extraUser =
    QUEST_SUMMARY_RECIPE +
    ` Return JSON only: { "summaries": ["…"] } with exactly ${packs.length} strings, same order as quests. Compress each scene into that quest's instance lede. Named person and place from THAT scene. Do not invent a new plot. Do not name a technology or product. Do not start with the theme title.`;
  const payload = {
    mode: "fill-quest-summary",
    globalTheme: { id: g.id, title: g.title },
    quests: packs.map((p, i) => ({
      index: i,
      title: p.title,
      scene: p.scene,
      stakeholder: p.stakeholder,
    })),
  };
  const text = await callScenarioModel(client, payload, extraUser);
  const parsed = extractJson(text);
  const arr = Array.isArray(parsed?.summaries)
    ? parsed.summaries
    : Array.isArray(parsed)
      ? parsed
      : [];
  return packs.map((_, i) => clipSummary(arr[i]));
}

function persistSummaryRewrite(packsByTheme, meta, { backupOnce }) {
  if (dryRun) return;
  if (backupOnce.needed && fs.existsSync(OUT)) {
    const bak = OUT.replace(/\.js$/, `.bak-${Date.now()}.js`);
    fs.copyFileSync(OUT, bak);
    console.log(`Backup: ${path.relative(ROOT, bak)}`);
    backupOnce.needed = false;
  }
  fs.writeFileSync(OUT, writeSeedsFile(packsByTheme, meta));
  fs.writeFileSync(path.join(ROOT, "js/scenario-pack-summaries.js"), writeSummariesFile(packsByTheme));
}

async function fillMissingSummaries(client, themes, { force = false } = {}) {
  const concurrency = force ? 4 : 1;
  console.log(
    force
      ? `Rewrite-summaries: 1 API call per theme (${themes.length} themes, concurrency ${concurrency}); write after each batch`
      : "Fill-summaries mode: keeping scenes, adding missing pack.summary"
  );
  const packsByTheme = await loadExistingPacks();
  let filled = 0;
  let skipped = 0;
  const backupOnce = { needed: true };
  const summariesPath = path.join(ROOT, "js/scenario-pack-summaries.js");

  async function rewriteTheme(g, index) {
    const packs = packsByTheme[g.id];
    if (!Array.isArray(packs) || !packs.length) {
      skipped += 1;
      console.log(`[${index + 1}/${themes.length}] ${g.id}… skip (no packs)`);
      return;
    }
    process.stdout.write(`[${index + 1}/${themes.length}] ${g.id}… `);
    try {
      const summaries = await aiFillThemeSummaries(client, g, packs);
      let themeFilled = 0;
      packsByTheme[g.id] = packs.map((pack, pi) => {
        const summary = summaries[pi];
        if (!summary) return pack;
        themeFilled += 1;
        return { ...pack, summary };
      });
      filled += themeFilled;
      console.log(`filled ${themeFilled}/${packs.length}`);
    } catch (err) {
      console.warn(`FAIL ${err?.message || err}`);
    }
  }

  if (force) {
    if (!client) throw new Error("rewrite requires AI");
    for (let i = 0; i < themes.length; i += concurrency) {
      const batch = themes.slice(i, i + concurrency);
      await Promise.all(batch.map((g, j) => rewriteTheme(g, i + j)));
      persistSummaryRewrite(
        packsByTheme,
        {
          generatedAt: new Date().toISOString(),
          source: `rewrite-summaries filled=${filled} skipped=${skipped}`,
        },
        { backupOnce }
      );
    }
    if (!dryRun) {
      console.log(`Wrote ${path.relative(ROOT, OUT)}`);
      console.log(`Wrote ${path.relative(ROOT, summariesPath)}`);
    }
    return;
  }

  for (let i = 0; i < themes.length; i++) {
    const g = themes[i];
    const packs = packsByTheme[g.id];
    if (!Array.isArray(packs) || !packs.length) {
      console.log(`[${i + 1}/${themes.length}] ${g.id}… skip (no packs)`);
      skipped += 1;
      continue;
    }
    process.stdout.write(`[${i + 1}/${themes.length}] ${g.id}… `);
    const table = SCENARIO_PACK_SUMMARIES[g.id] || [];
    const next = [];
    let themeFilled = 0;
    for (let pi = 0; pi < packs.length; pi++) {
      const pack = packs[pi];
      const existing = clipSummary(pack.summary);
      if (existing) {
        next.push(pack);
        continue;
      }
      let summary = clipSummary(table[pi]);
      if (!summary && client) {
        try {
          const one = await aiFillThemeSummaries(client, g, [pack]);
          summary = one[0];
        } catch (err) {
          console.warn(`\n  AI summary failed for ${pack.title}: ${err?.message || err}`);
        }
      }
      if (summary) {
        next.push({ ...pack, summary });
        themeFilled += 1;
      } else {
        next.push(pack);
      }
    }
    packsByTheme[g.id] = next;
    filled += themeFilled;
    console.log(`filled ${themeFilled}/${packs.length}`);
  }

  persistSummaryRewrite(
    packsByTheme,
    {
      generatedAt: new Date().toISOString(),
      source: `fill-summaries filled=${filled} skipped=${skipped}`,
    },
    { backupOnce }
  );
  if (!dryRun) {
    console.log(`Wrote ${path.relative(ROOT, OUT)}`);
    console.log(`Wrote ${path.relative(ROOT, summariesPath)}`);
  }
}

async function rewritePackBriefs(client, themes) {
  console.log(
    client
      ? `Rewrite-briefs: keep scenes; write briefMd + suggestedWhy (${themes.length} themes)`
      : "Rewrite-briefs (local): keep scenes; synthesize briefMd + suggestedWhy"
  );
  const packsByTheme = await loadExistingPacks();
  let filled = 0;
  let skipped = 0;
  const backupOnce = { needed: true };

  for (let i = 0; i < themes.length; i++) {
    const g = themes[i];
    const packs = packsByTheme[g.id];
    if (!Array.isArray(packs) || !packs.length) {
      skipped += 1;
      console.log(`[${i + 1}/${themes.length}] ${g.id}… skip (no packs)`);
      continue;
    }
    process.stdout.write(`[${i + 1}/${themes.length}] ${g.id}… `);
    let next = packs.map((pack) => {
      const briefMd = localBriefForPack(pack, g);
      const suggestedWhy = localSuggestedWhy(pack) || pack.suggestedWhy || null;
      return {
        ...pack,
        briefMd,
        ...(suggestedWhy ? { suggestedWhy } : {}),
      };
    });
    if (client) {
      try {
        const extraUser =
          BRIEF_MD_RECIPE +
          ` Keep each quest's place, people, and facts. Return JSON only: { "items": [ { "briefMd": "…", "suggestedWhy": { "techId": "…" } } ] } with exactly ${packs.length} items, same order. suggestedWhy: one ≤120 char sentence per suggested id. Do not name products. Do not close The place with Who designs X?`;
        const payload = {
          mode: "fill-quest-briefs",
          globalTheme: { id: g.id, title: g.title },
          quests: packs.map((p, pi) => ({
            index: pi,
            title: p.title,
            scene: p.scene,
            stakeholder: p.stakeholder,
            suggested: p.suggested,
            crisisMeters: p.crisisMeters,
          })),
        };
        const text = await callScenarioModel(client, payload, extraUser);
        const parsed = extractJson(text);
        const items = Array.isArray(parsed?.items)
          ? parsed.items
          : Array.isArray(parsed)
            ? parsed
            : [];
        next = packs.map((pack, pi) => {
          const item = items[pi] || {};
          const briefMd = String(item.briefMd || "").trim() || localBriefForPack(pack, g);
          const suggestedWhy =
            sanitizeSuggestedWhy(item.suggestedWhy, new Set(pack.suggested || [])) ||
            pack.suggestedWhy ||
            localSuggestedWhy(pack);
          return {
            ...pack,
            briefMd,
            ...(suggestedWhy ? { suggestedWhy } : {}),
          };
        });
      } catch (err) {
        console.warn(`AI fail (${err?.message || err}); local brief`);
      }
    }
    packsByTheme[g.id] = next;
    filled += next.length;
    console.log(`filled ${next.length}/${packs.length}`);
  }

  persistSummaryRewrite(
    packsByTheme,
    {
      generatedAt: new Date().toISOString(),
      source: `rewrite-briefs filled=${filled} skipped=${skipped}`,
    },
    { backupOnce }
  );
  if (dryRun) {
    console.log("\n--dry-run: not writing file.");
    return;
  }
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
  console.log(`Wrote ${path.relative(ROOT, path.join(ROOT, "js/scenario-pack-summaries.js"))}`);
}

async function fillMissingMeterDescriptions(client, themes) {
  console.log("Fill-descriptions mode: keeping scenes, adding missing crisisMeters.description");
  const packsByTheme = await loadExistingPacks();
  let filled = 0;
  let skipped = 0;
  for (let i = 0; i < themes.length; i++) {
    const g = themes[i];
    const packs = packsByTheme[g.id];
    if (!Array.isArray(packs) || !packs.length) {
      console.log(`[${i + 1}/${themes.length}] ${g.id}… skip (no packs)`);
      skipped += 1;
      continue;
    }
    process.stdout.write(`[${i + 1}/${themes.length}] ${g.id}… `);
    const next = [];
    let themeFilled = 0;
    for (const pack of packs) {
      if (packHasMeterDescs(pack)) {
        next.push(pack);
        continue;
      }
      const updated = await fillPackMeterDescs(client, g, pack);
      next.push(updated);
      if (packHasMeterDescs(updated)) themeFilled += 1;
      await new Promise((r) => setTimeout(r, 250));
    }
    packsByTheme[g.id] = next;
    filled += themeFilled;
    console.log(`filled ${themeFilled}/${packs.length}`);
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    source: `fill-descriptions filled=${filled} skipped=${skipped}`,
  };
  const text = writeSeedsFile(packsByTheme, meta);
  if (dryRun) {
    console.log("\n--dry-run: not writing file.");
    return;
  }
  if (fs.existsSync(OUT)) {
    const bak = OUT.replace(/\.js$/, `.bak-${Date.now()}.js`);
    fs.copyFileSync(OUT, bak);
    console.log(`Backup: ${path.relative(ROOT, bak)}`);
  }
  fs.writeFileSync(OUT, text);
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
  console.log("Next: bump STORAGE_SCENARIOS in js/game.js if players still see old packs (currently v12).");
}

const SEED_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const SEED_TRAILING_STOP_RE = /-(?:and|of|for|the|in|at|on|to|with|by|from|or)$/;

function deriveSeedId(themeId, place, taken) {
  const beforeComma = String(place || "quest").split(",")[0].trim();
  let part = beforeComma
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
  const maxPart = Math.max(12, 60 - themeId.length - 1);
  if (part.length > maxPart) part = part.slice(0, maxPart).replace(/-[^-]*$/, "");
  while (SEED_TRAILING_STOP_RE.test(part)) part = part.replace(SEED_TRAILING_STOP_RE, "");
  if (!part) part = "quest";
  let candidate = `${themeId}-${part}`;
  let suffix = 2;
  while (!SEED_SLUG_RE.test(candidate) || taken.has(candidate)) {
    const tail = `-${suffix++}`;
    candidate = `${themeId}-${part.slice(0, Math.max(1, 78 - themeId.length - tail.length))}${tail}`;
  }
  return candidate;
}

/**
 * Preserve permanent seedIds across regeneration: match by place/title first,
 * then positional index, only minting a new unique seedId for brand-new slots.
 */
function preserveThemeSeedIds(themeId, incomingPacks, priorPacks, globalTaken) {
  const prior = Array.isArray(priorPacks) ? priorPacks : [];
  const usedPrior = new Set();
  const assigned = incomingPacks.map(() => null);
  const norm = (s) => String(s || "").trim().toLowerCase();

  incomingPacks.forEach((pack, i) => {
    const p0 = norm(pack.places?.[0]);
    const t = norm(pack.title);
    const matchIdx = prior.findIndex(
      (old, oi) =>
        !usedPrior.has(oi) &&
        typeof old?.seedId === "string" &&
        old.seedId.trim() &&
        ((p0 && norm(old.places?.[0]) === p0) || (t && norm(old.title) === t))
    );
    if (matchIdx >= 0) {
      usedPrior.add(matchIdx);
      assigned[i] = prior[matchIdx].seedId.trim();
      globalTaken.add(assigned[i]);
    }
  });

  incomingPacks.forEach((pack, i) => {
    if (assigned[i]) return;
    if (i < prior.length && !usedPrior.has(i) && typeof prior[i]?.seedId === "string" && prior[i].seedId.trim()) {
      usedPrior.add(i);
      assigned[i] = prior[i].seedId.trim();
      globalTaken.add(assigned[i]);
    }
  });

  return incomingPacks.map((pack, i) => {
    let id = assigned[i];
    if (!id && typeof pack.seedId === "string" && pack.seedId.trim() && !globalTaken.has(pack.seedId.trim())) {
      id = pack.seedId.trim();
    }
    if (!id) {
      id = deriveSeedId(themeId, pack.places?.[0] || pack.title || `slot-${i + 1}`, globalTaken);
    }
    globalTaken.add(id);
    return { ...pack, seedId: id };
  });
}

async function main() {
  if (themeFilter) {
    const known = new Set(GLOBALS.map((g) => g.id));
    const unknown = themeFilter.filter((id) => !known.has(id));
    if (unknown.length) {
      throw new Error(
        `Unknown theme id(s): ${unknown.join(", ")}. Known: ${[...known].join(", ")}`
      );
    }
  }

  // `other` is a valid theme with no curated pack. Never invent four quests for it.
  const themes = GLOBALS.filter(
    (g) => g.id !== "other" && (!themeFilter || themeFilter.includes(g.id))
  );
  if (themeFilter) {
    console.log(
      `Generating quest packs for ${themes.length} theme(s): ${themes.map((g) => g.id).join(", ")}`
    );
  } else {
    console.log(`Generating quest packs for ALL ${themes.length} themes (no --themes filter)…`);
  }

  let client = null;
  let source = "local";
  if (!localOnly) {
    const token = await resolveAccessToken();
    if (token) {
      client = new OpenAI({ apiKey: token, baseURL: XAI_BASE });
      source = "ai";
      console.log(`AI: ${MODEL}`);
    } else {
      console.warn("No SuperGrok session / FF_XAI_API_KEY — using local packs only.");
    }
  } else {
    console.log("Local-only mode.");
  }

  if (fillDescriptions) {
    if (!client) {
      throw new Error("--fill-descriptions requires SuperGrok session or FF_XAI_API_KEY");
    }
    await fillMissingMeterDescriptions(client, themes);
    return;
  }

  if (fillSummaries || rewriteSummaries) {
    if (rewriteSummaries && !client) {
      throw new Error("--rewrite-summaries requires SuperGrok session or FF_XAI_API_KEY");
    }
    await fillMissingSummaries(client, themes, { force: rewriteSummaries });
    return;
  }

  if (rewriteBriefs) {
    await rewritePackBriefs(client, themes);
    return;
  }

  // Always load existing packs so permanent seedIds survive full and filtered regenerations.
  const existingPacks = await loadExistingPacks();
  const globalTakenSeedIds = new Set();
  for (const [tid, list] of Object.entries(existingPacks)) {
    if (themes.some((g) => g.id === tid)) continue;
    for (const p of list || []) {
      if (typeof p?.seedId === "string" && p.seedId.trim()) globalTakenSeedIds.add(p.seedId.trim());
    }
  }
  /** @type {Record<string, object[]>} */
  const packsByTheme = themeFilter ? { ...existingPacks } : {};
  if (themeFilter) {
    console.log(`Merge mode: keeping ${Object.keys(packsByTheme).length} existing themes`);
  }

  // Ensure every GLOBAL has something if full rebuild
  if (!themeFilter) {
    for (const g of GLOBALS) {
      if (g.id === "other") continue;
      if (!packsByTheme[g.id]) packsByTheme[g.id] = localPackForTheme(g);
    }
  }

  let aiOk = 0;
  let localOk = 0;
  let fail = 0;

  for (let i = 0; i < themes.length; i++) {
    const g = themes[i];
    process.stdout.write(`[${i + 1}/${themes.length}] ${g.id}… `);
    try {
      if (client) {
        try {
          const packs = await aiPackForTheme(client, g);
          packsByTheme[g.id] = preserveThemeSeedIds(g.id, packs, existingPacks[g.id], globalTakenSeedIds);
          aiOk += 1;
          console.log(`AI (${packs.length})`);
          // gentle rate limit
          await new Promise((r) => setTimeout(r, 400));
          continue;
        } catch (e) {
          console.warn(`AI fail (${e.message}); local fallback`);
        }
      }
      packsByTheme[g.id] = preserveThemeSeedIds(g.id, localPackForTheme(g), existingPacks[g.id], globalTakenSeedIds);
      localOk += 1;
      console.log(`local (${packsByTheme[g.id].length})`);
    } catch (e) {
      fail += 1;
      console.error(`FAIL ${e.message}`);
      packsByTheme[g.id] = preserveThemeSeedIds(g.id, localPackForTheme(g), existingPacks[g.id], globalTakenSeedIds);
    }
  }

  // Full rebuild: include all GLOBALS even if somehow skipped
  if (!themeFilter) {
    for (const g of GLOBALS) {
      if (g.id === "other") continue;
      if (!packsByTheme[g.id]?.length) {
        packsByTheme[g.id] = localPackForTheme(g);
      }
    }
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    source: client ? `mixed ai=${aiOk} local=${localOk}` : source,
  };
  const text = writeSeedsFile(packsByTheme, meta);

  if (dryRun) {
    console.log("\n--dry-run: not writing file. Sample air pack:\n");
    console.log(JSON.stringify(packsByTheme.air || packsByTheme[themes[0]?.id], null, 2));
    return;
  }

  // backup
  if (fs.existsSync(OUT)) {
    const bak = OUT.replace(/\.js$/, `.bak-${Date.now()}.js`);
    fs.copyFileSync(OUT, bak);
    console.log(`Backup: ${path.relative(ROOT, bak)}`);
  }
  fs.writeFileSync(OUT, text);
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
  console.log(`Done. AI=${aiOk} local=${localOk} fail=${fail}`);
  console.log("Next: bump STORAGE_SCENARIOS in js/game.js if players still see old packs (currently v12).");
}

const isMain =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
