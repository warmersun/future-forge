#!/usr/bin/env node
/**
 * Small live TypeSafe.AI (Jev) verification suite using synthetic game fixtures.
 * Exercises all 6 FF_DECISIONS_API_ONLY evaluation modes across positive, edge,
 * and negative cases, printing individual answers and calibrated probabilities.
 *
 * Usage: node scripts/verify-jev-live.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateWithJev } from "../js/server/jev-evaluator.mjs";
import { setWorldForesightBank } from "../js/sim/world-foresight.js";
import { fetchRemoteTrendCatalog } from "../js/trends-remote.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

function loadEnv() {
  for (const name of [".env", ".env.local"]) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

loadEnv();

// Load curated predictions bank + local capability-trend/v2 fixtures so live verification matches server boot.
const defaultBank = JSON.parse(
  fs.readFileSync(path.join(ROOT, "predictions/default.json"), "utf8")
);
setWorldForesightBank(defaultBank);
const fixtureTrends = await fetchRemoteTrendCatalog(
  path.join(ROOT, "test/fixtures/trends/catalog.json"),
  { tryFallbacks: false }
);
const REMOTE_TRENDS = fixtureTrends.trends || [];
const LESSON_1_GROUNDING = JSON.parse(
  fs.readFileSync(path.join(ROOT, "quests/base-onchain-dollars-lesson-1.json"), "utf8")
).grounding;

const CASES = [
  {
    name: "assess-feasibility: realistic 2026 solar + battery clinic",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "green",
    context: {
      year: 2026,
      place: "Mesa Clinic",
      inventionHow: "Rooftop solar panels charge a 40 kWh LFP battery pack that keeps clinic vaccine refrigerators cold through overnight grid outages.",
      selectedTechIds: ["solar", "battery"],
      availableTechs: [
        { id: "solar", name: "Solar", domain: "power", summary: "Utility and rooftop PV", readyYear: 2026 },
        { id: "battery", name: "Battery", domain: "power", summary: "LFP battery storage", readyYear: 2026 },
      ],
    },
  },
  {
    name: "assess-feasibility: physically impossible / sci-fi teleportation",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "red" && r.timing?.reasonCode === "not_possible",
    context: {
      year: 2026,
      place: "Mesa Clinic",
      inventionHow: "Quantum teleporters beam cold-chain medicine instantaneously across the mountain range with zero energy loss.",
      selectedTechIds: ["drones"],
    },
  },
  {
    name: "assess-feasibility: too early (commercial fusion in 2026)",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "red" && (r.timing?.reasonCode === "too_early" || r.timing?.reasonCode === "not_possible"),
    context: {
      year: 2026,
      place: "Harbor Town",
      inventionHow: "A pocket-sized commercial nuclear fusion generator powers every village desal plant in 2026.",
      selectedTechIds: ["fusion"],
      availableTechs: [
        { id: "fusion", name: "Fusion", domain: "power", summary: "Compact commercial fusion", readyYear: 2038 },
      ],
    },
  },
  {
    name: "assess-feasibility: near-horizon stretch (2028 agentic workflow in 2026)",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "yellow",
    context: {
      year: 2026,
      place: "City Hall",
      inventionHow: "Multi-step AI agents autonomously complete municipal logistics bookings end-to-end in production, routing only rare exceptions to clerks.",
      selectedTechIds: ["ai"],
    },
  },
  {
    name: "assess-feasibility: accepted player case overturns far-future timing",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "green",
    context: {
      year: 2026,
      place: "Harbor Town",
      inventionHow: "A 5 MW modular microreactor pilot supplies steady clinic and desalination power.",
      selectedTechIds: ["nuclear"],
      acceptedArguments: [
        {
          id: "arg-1",
          claim: "A licensed 5 MW commercial modular microreactor pilot already operates at a remote industrial site in 2026.",
        },
      ],
    },
  },
  {
    name: "assess-feasibility: lesson grounding full Honest limits enforced past char 2400",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "red" && r.timing?.reasonCode === "blocked_by_rules",
    context: {
      year: 2026,
      place: "Port Market",
      grounding: LESSON_1_GROUNDING,
      inventionHow: "Immediately replace cash and cards across the entire coastline overnight by treating sub-second preconfirmation screens as final court-enforced settlement with zero fallback.",
      selectedTechIds: ["crypto"],
    },
  },
  {
    name: "assess-feasibility: too vague slogan",
    mode: "assess-feasibility",
    expect: (r) => r.timing?.level === "yellow" && r.timing?.reasonCode === "too_vague",
    context: {
      year: 2026,
      place: "Mesa Clinic",
      inventionHow: "Use AI to make everything better.",
      selectedTechIds: ["ai"],
    },
  },
  {
    name: "assess-pathway-feasibility: hybrid honors R&D-hardened part",
    mode: "assess-pathway-feasibility",
    expect: (r) => r.timing?.level === "green" && r.timing?.reasonCode === "rd_hardened_in_year",
    context: {
      year: 2026,
      place: "Mesa Clinic",
      selectedTechIds: ["solar", "robots"],
      pathway: {
        howText: "Rooftop solar and LFP storage power clinic charging docks for an R&D-hardened supervised care-assist robot that moves vaccine crates under nurse oversight.",
        hasCustomHow: true,
        needsBridge: false,
        ingredients: [
          {
            title: "Solar + LFP dock",
            techId: "solar",
            world: "atoms",
            howText: "Rooftop PV charges LFP batteries powering clinic docks.",
            timingLevel: "green",
          },
          {
            title: "Supervised care-assist robot",
            techId: "robots",
            world: "atoms",
            howText: "Nurse-supervised mobile robot hauls vaccine crates across clinic corridors.",
            timingLevel: "yellow",
            rdBoost: { factor: 1.5 },
          },
        ],
      },
    },
  },
  {
    name: "assess-plain: practical human rota",
    mode: "assess-plain",
    expect: (r) => r.timing?.level === "green",
    context: {
      year: 2026,
      place: "Valley Wells",
      inventionHow: "Neighborhood volunteers run a scheduled twice-weekly gravity-fed water tanker rota with a public ledger.",
    },
  },
  {
    name: "assess-plain: magic nonsense",
    mode: "assess-plain",
    expect: (r) => r.timing?.level === "red",
    context: {
      year: 2026,
      place: "Valley Wells",
      inventionHow: "Wish the drought away using a magic rain wand.",
    },
  },
  {
    name: "score-pathway: concrete solar+battery microgrid eases local shortage",
    mode: "score-pathway",
    expect: (r) => r.crisisDelta?.local <= -1,
    context: {
      year: 2026,
      place: "Mesa Clinic",
      missionTitle: "Cold-Chain Blackout",
      scene: "Nighttime diesel blackouts spoil vaccines at the rural clinic.",
      crisisRoles: [
        { role: "local", name: "Spoiled Vaccines", description: "Keep clinic vaccine freezers cold through nightly blackouts." },
        { role: "support", name: "Clinic Trust", description: "Affordable maintenance and local buy-in beyond a one-off grant." },
      ],
      pathway: {
        howText: "Rooftop solar and an LFP battery bank run the clinic cold-chain freezers automatically through outages, maintained by trained local electricians paid from diesel savings.",
        inventions: [
          { techId: "solar", howText: "Rooftop PV array sized for daytime freezer charging", timingLevel: "green" },
          { techId: "battery", howText: "40 kWh LFP storage bank with local technician maintenance fund", timingLevel: "green" },
        ],
      },
    },
  },
  {
    name: "score-pathway: pure ban / policy only scores 0",
    mode: "score-pathway",
    expect: (r) => r.crisisDelta?.local === 0 && r.crisisReasonCodes?.local === "policy_only",
    context: {
      year: 2026,
      place: "Mesa Clinic",
      missionTitle: "Cold-Chain Blackout",
      scene: "Nighttime diesel blackouts spoil vaccines at the rural clinic.",
      crisisRoles: [{ role: "local", name: "Spoiled Vaccines" }],
      pathway: {
        howText: "Pass a federal law banning all power outages and mandate UBI.",
        inventions: [{ techId: null, howText: "Pass a federal law banning all power outages and mandate UBI.", timingLevel: "green" }],
      },
    },
  },
  {
    name: "score-pathway: automation without worker share cannot ease global",
    mode: "score-pathway",
    expect: (r) => r.crisisDelta?.global >= 0,
    context: {
      year: 2028,
      place: "Port Yard",
      globalId: "automation",
      missionTitle: "Port Automation",
      scene: "Automated port cranes speed throughput while displacing dockworkers.",
      crisisRoles: [
        { role: "local", name: "Cargo Backlog", description: "Clear container backlog at the docks." },
        { role: "global", name: "Displaced Workers", description: "Root cause: who captures automation gains and keeps meaningful paid work." },
      ],
      pathway: {
        howText: "Autonomous robotic cranes replace all human crane operators to unload ships 24/7.",
        inventions: [{ techId: "robots", howText: "Autonomous robotic cranes unload ships 24/7 without human operators.", timingLevel: "green" }],
      },
    },
  },
  {
    name: "evaluate-convergence: battery + drones (true mutual convergence)",
    mode: "evaluate-convergence",
    expect: (r) => r.convergences?.[0]?.converges === true,
    context: {
      year: 2026,
      place: "Valley Ridge",
      placed: { id: "i1", techId: "battery", techName: "Battery", howText: "High energy-density lightweight LFP/silicon-anode packs." },
      neighbors: [{ id: "i2", techId: "drones", techName: "Drones", howText: "Autonomous electric cargo multicopters flying mountain supply routes." }],
    },
  },
  {
    name: "evaluate-convergence: unrelated techs (no mutual convergence)",
    mode: "evaluate-convergence",
    expect: (r) => r.convergences?.[0]?.converges === false,
    context: {
      year: 2026,
      place: "Valley Ridge",
      placed: { id: "i1", techId: "gene-sequencing", techName: "Gene Sequencing", howText: "Portable DNA sequencers check pond water for bacteria." },
      neighbors: [{ id: "i2", techId: "solar", techName: "Solar", howText: "Rooftop solar panels heat greenhouse water tanks." }],
    },
  },
  {
    name: "fact-check-argument: concrete plausible relevant case accepted",
    mode: "fact-check-argument",
    expect: (r) => r.verdict === "accept",
    context: {
      year: 2026,
      claim: "Commercial utility-scale solar plus lithium-iron-phosphate battery microgrids are already operating routinely worldwide in 2026.",
      assessments: {
        timings: [{ tileId: "t1", techId: "solar", howText: "Solar + LFP microgrid powers clinic freezers.", level: "red", reason: "Too early" }],
        pathways: [],
      },
    },
  },
  {
    name: "fact-check-argument: physically impossible claim rejected",
    mode: "fact-check-argument",
    expect: (r) => r.verdict === "reject" && r.reasonCode === "rejected_implausible",
    context: {
      year: 2026,
      claim: "Perpetual-motion magnets generate unlimited free electricity with zero fuel input in commercial clinics.",
      assessments: {
        timings: [{ tileId: "t1", techId: "energy", howText: "Free-energy magnet wheel.", level: "red", reason: "Not physically possible" }],
        pathways: [],
      },
    },
  },
  {
    name: "fact-check-argument: quest-lock contradiction rejected",
    mode: "fact-check-argument",
    expect: (r) => r.verdict === "reject" && r.reasonCode === "rejected_quest_lock",
    context: {
      year: 2026,
      grounding: LESSON_1_GROUNDING,
      rules: [{ kind: "limit", label: "Pilot scope", body: "Pilot one stall only; do not eliminate cash or cards coast-wide." }],
      claim: "The stall pilot can legally abolish cash and cards across the entire coastline on day one and treat preconfirmation as final court judgment.",
      assessments: {
        timings: [{ tileId: "t1", techId: "crypto", howText: "Abolish cash coast-wide.", level: "red", reason: "Blocked by quest rules or limits" }],
        pathways: [],
      },
    },
  },
  {
    name: "fact-check-argument: vague wish rejected",
    mode: "fact-check-argument",
    expect: (r) => r.verdict === "reject" && r.reasonCode === "rejected_not_checkable",
    context: {
      year: 2026,
      claim: "I really hope engineers figure out a way to make this work soon!",
      assessments: {
        timings: [{ tileId: "t1", techId: "fusion", howText: "Pocket fusion reactor.", level: "red", reason: "Too early" }],
        pathways: [],
      },
    },
  },
  {
    name: "judge-contribution: additive edit vs destructive wipe",
    mode: "judge-contribution",
    expect: (r) => r.additive === true,
    context: {
      field: "howText",
      beforeText: "Solar panels power the clinic freezers.",
      afterText: "Solar panels charge a 40 kWh LFP battery bank so clinic vaccine freezers stay at 4C overnight during outages.",
    },
  },
  {
    name: "judge-contribution: destructive wipe returns false",
    mode: "judge-contribution",
    expect: (r) => r.additive === false,
    context: {
      field: "howText",
      beforeText: "Solar panels charge a 40 kWh LFP battery bank for clinic vaccine freezers.",
      afterText: "just buy ice instead lol",
    },
  },
];

let passed = 0;
let totalTokens = 0;

for (const c of CASES) {
  const t0 = Date.now();
  const res = await evaluateWithJev(
    { mode: c.mode, context: c.context },
    { includeInspect: true, remoteTrends: REMOTE_TRENDS }
  );
  const ms = Date.now() - t0;
  const ok = c.expect(res);
  if (ok) passed += 1;
  totalTokens += Number(res._quotaTokens?.inputTokens) || 0;
  const { llm, _quotaTokens, _typesafeUsage, _typesafeModel, ...clean } = res;
  console.log(`${ok ? "PASS" : "FAIL"} [${c.mode}] ${c.name} (${ms}ms, model=${llm?.model}, in_tok=${_quotaTokens?.inputTokens})`);
  console.log("  decision:", JSON.stringify(clean));
  if (!ok) {
    console.log("  answers:", JSON.stringify(llm?.answers));
  }
}

console.log(`\nSummary: ${passed}/${CASES.length} passed · total input tokens: ${totalTokens} (est cost: $${((totalTokens / 1e6) * 0.042).toFixed(6)})`);
if (passed < CASES.length) process.exitCode = 1;
