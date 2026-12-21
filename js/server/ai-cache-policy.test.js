// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prepareCacheRequest, validateCacheResult, privateCacheResult } from "./ai-cache-policy.mjs";
import { createQuestRequestAuthority, createPortalQuestRequestAuthority } from "./quest-request-authority.mjs";
import { buildFastPayload, sanitizeFast } from "./fast-eval.mjs";
import { buildWishMatchPrompt, sanitizeWishMatch, sanitizeWishSparks } from "./wish-first.mjs";
import { localScenariosForGlobal } from "../data.js";
import { normalizeMission } from "../mission-normalize.js";
import { resolveTechTrack } from "../ontology/index.js";

const ref = { packageId: "island", questId: "island", revision: `sha256:${"ab".repeat(32)}` };
const mission = { id: "island", title: "The crossing", globalId: "water", startYear: 2026, collapseYear: 2032,
  place: "Bay", stakeholder: "Jay", scene: "The ferry broke.", grounding: "No bridge", pressure: { Hunger: 3 },
  briefBeats: [{ id: "day", role: "place", title: "Bay", bodyMd: "High tide.", imagePrompt: "A broken ferry" },
    { id: "storm", role: "obstacle", title: "Storm", bodyMd: "Waves rise." },
    { id: "job", role: "job", title: "Job", bodyMd: "Keep the ferry running." }] };
const initial = { packageRef: ref, questId: mission.id, year: 2026, pressure: mission.pressure };
const imageRecipe = ({ prompt, kind }) => ({ prompt: `${kind}: ${prompt}`, imageMode: "generate", heroRefDataUrl: null });
const sets = new Map();
function save(operation, result, index = 0) {
  const setRef = randomUUID();
  sets.set(setRef, { operation, result, setRef });
  return { setRef, index };
}
async function prepare(operation, selection = {}, options = {}) {
  const mode = ["card-art", "briefing-still"].includes(operation) ? "idea-image" : operation.split("/")[0];
  const body = { mode, messages: [], context: { ...initial, ...options.context }, ...options.body };
  const authorize = createQuestRequestAuthority({ loadCatalog: async () => ({ ok: true, quests: [] }),
    resolvePackage: async packageRef => ({ ok: true, packageRef, trust: "official", record: { id: "island",
      mission: { ...mission, ...options.mission } } }) });
  const portal = createPortalQuestRequestAuthority({ origin: "https://fixture.invalid", fetchImpl: async (_, init) => {
    const guarded = await authorize(JSON.parse(init.body));
    return Response.json({ ok: guarded.ok, context: guarded.body?.context });
  } });
  const authority = await (options.portal ? portal : authorize)(body);
  body.context = authority.body?.context;
  return prepareCacheRequest({ body, authority, imageRecipe, resolve: async (_, id) => sets.get(id),
    request: { v: 1, operation, selection, intent: "open", ...options.request }, ...options.deps });
}
const wishes = ["Help the island cross safely", "Keep the medicine cold", "Grow food through winter"];
const spark = { focusTechId: "drones", techIds: ["drones"] };
const drafts = (method, lenses = [method, method, method]) => lenses.map((lens, i) => ({
  title: `Dock ${i}`, lens, howText: method === "define" ? `How might we cross channel ${i}?` : `Carry supplies on route ${i}.`,
  techId: ["discover", "define"].includes(method) ? null : "drones", secondaryTechId: null,
  world: ["discover", "define"].includes(method) ? "plain" : "atoms", eases: "Hunger", imagePrompt: `A ferry ${i}`,
}));
const wb = (method, fields = {}) => ({ method, lenses: [method], flow: "tech-first",
  techIds: ["discover", "define"].includes(method) ? [] : ["drones"], ...fields });
const publish = (spec, ideas) => validateCacheResult(spec.operation,
  sanitizeFast("workbench-lens", { ideas }, "ai", spec.context), spec.context);

test("uses only official revisions or the exact installed curated variant; no session or page identity", async () => {
  const one = await prepare("idea-sparks", spark);
  assert.match(one.scope, /^[0-9a-f]{64}$/);
  assert.match(one.family, /^[0-9a-f]{64}$/);
  const two = await prepare("idea-sparks", { techIds: ["drones"], focusTechId: "drones" }, { portal: true,
    body: { clientSessionId: "private" }, request: { intent: "more", previousSetRef: randomUUID() } });
  assert.equal(one.family, two.family);
  assert.ok(!JSON.stringify(two).includes("private"));
  assert.notEqual(one.scope, (await prepare("idea-sparks", spark, { context: {
    packageRef: { ...ref, revision: `sha256:${"cd".repeat(32)}` } } })).scope);
  assert.notEqual(one.family, (await prepare("idea-sparks", { focusTechId: "ai", techIds: ["ai"] })).family);
  const m = normalizeMission(localScenariosForGlobal("water")[0], "water");
  const context = { packageRef: null, questId: m.id, year: m.startYear, pressure: m.pressure, seedId: m.seedId };
  const builtIn = await prepare("wish-sparks", {}, { context });
  assert.equal(builtIn.context.mission.title, m.title);
  assert.equal(await prepare("wish-sparks", {}, { context: { ...context, questId: "another" } }), null);
  assert.equal(await prepare("wish-sparks", {}, { context: { ...context, seedId: undefined } }), null);
  await assert.rejects(prepare("wish-sparks", {}, { deps: { authority: { ok: false } } }), { status: 403 });
});

test("checks original inputs before portal filtering, blocks mixed requests before lookup", async () => {
  let calls = 0;
  const opts = { portal: true, deps: { resolve() { calls++; } } };
  const selection = { wishItemRef: { setRef: randomUUID(), index: 0 } };
  for (const context of [{ year: 2027 }, { pressure: {} }, { considerationIds: ["a"] }, { rules: [{ id: "extra" }] }]) {
    assert.equal(await prepare("wish-match", selection, { ...opts, context }), null);
  }
  for (const extra of [{ context: { wish: wishes[0] } }, { body: { messages: [{ content: "secret" }] } },
    { body: { prompt: "secret" } }, { context: { avoidTitles: [] } }, { context: { guidance: "mine" } },
    { request: { v: 2 } }, { request: { intent: "more", previousSetRef: randomUUID() } },
    { request: { intent: "resume" } }, { request: { page: 5 } }, { request: { selection: { ...selection, title: "x" } } }]) {
    await assert.rejects(prepare("wish-match", selection, { ...opts, ...extra }), { status: 400 });
  }
  assert.equal(calls, 0);
  assert.equal(await prepare("idea-sparks", spark, { deps: { searchEnabled: true } }), null);
  await assert.rejects(prepare("chat"), { status: 400 });
});

test("wish chip → matched powers → art, styles and reference bytes change art only", async () => {
  const clean = validateCacheResult("wish-sparks", sanitizeWishSparks({ wishes }), {});
  const wishItemRef = save("wish-sparks", clean.result, 1);
  const spec = await prepare("wish-match", { wishItemRef });
  assert.ok(buildWishMatchPrompt(spec.context).user.includes(wishes[1]));
  assert.deepEqual(spec.parents, [wishItemRef.setRef]);
  const other = await prepare("wish-match", { wishItemRef: { ...wishItemRef, index: 2 } });
  assert.notEqual(spec.family, other.family);
  const cards = ["ai", "drones", "iot", "solar"].map(techId => ({ techId, superpowerTitle: "Water",
    superpowerPitch: "Clean water", wishBridge: "Help Jay", draftTitle: "Tide watch",
    draftHow: `Use ${techId} to guide the ferry.`, targetCrisisIds: ["crisis-local"] }));
  const check = rows => validateCacheResult("wish-match", sanitizeWishMatch({ cards: rows }, spec.context), spec.context);
  assert.equal(check([{ ...cards[0], targetCrisisIds: ["bad"] }, ...cards.slice(1)]), null);
  assert.equal(check([{ ...cards[0], draftHow: undefined }, ...cards.slice(1)]), null);
  const itemRef = save("wish-match", check(cards).result, 1);
  const assessment = await prepare("assess-feasibility", { itemRef }, { deps: { searchEnabled: false } });
  assert.equal(assessment.context.inventionHow, cards[1].draftHow);
  assert.deepEqual(assessment.context.selectedTechIds, [cards[1].techId]);
  const art = await prepare("card-art", { itemRef, superheroMode: true }, { context: { year: 2028 } });
  assert.ok(art.imageBody.prompt.includes(cards[1].draftHow));
  assert.equal(art.positionless, true);
  assert.notEqual(art.family, (await prepare("card-art", { itemRef, superheroMode: false })).family);
  const edited = await prepare("card-art", { itemRef, superheroMode: true }, { deps: {
    imageRecipe: body => ({ ...imageRecipe(body), imageMode: "edit", heroRefDataUrl: "data:fixture" }) } });
  assert.notEqual(art.family, edited.family);
  await assert.rejects(prepare("wish-match", { wishItemRef: itemRef }), { status: 409 });
  await assert.rejects(prepare("wish-match", { wishItemRef: { ...wishItemRef, index: 3 } }), { status: 409 });
});

test("a curated pack variant keeps the same Quest scope for Quick Invent and its first assessment", async () => {
  const variant = localScenariosForGlobal("infectious").find(row => row.seedId === "infectious-san-lucas-general-hospital");
  const m = normalizeMission(variant, "infectious");
  const context = { packageRef: null, questId: m.id, year: m.startYear, pressure: m.pressure, seedId: m.seedId };
  const seed = await prepare("workbench-lens/seed", wb("seed"), { context });
  const result = publish(seed, drafts("seed").map(row => ({ ...row, eases: "" }))).result;
  const itemRef = save(seed.operation, result);
  sets.get(itemRef.setRef).receiptDay = "2026-12-20";
  const spec = await prepare("assess-feasibility", { itemRef }, { context, deps: { searchEnabled: true } });
  assert.equal(spec.scope, seed.scope);
  assert.equal(spec.context.inventionHow, result.ideas[0].howText);
});

test("initial feasibility is derived only from the purchased draft, starting world and search receipt day", async () => {
  const mode = "assess-feasibility";
  const seed = await prepare("workbench-lens/seed", wb("seed"));
  const itemRef = save(seed.operation, publish(seed, drafts("seed")).result);
  const parent = sets.get(itemRef.setRef);
  parent.receiptDay = "2026-12-20";
  const selection = { itemRef };
  const opts = { portal: true, deps: { searchEnabled: true } };
  const spec = await prepare(mode, selection, opts);
  assert.equal(spec.positionless, true);
  assert.deepEqual(spec.parents, [itemRef.setRef]);
  const payload = buildFastPayload(mode, spec.context);
  assert.equal(payload.inventionHow, drafts("seed")[0].howText);
  assert.equal(payload.stack[0].id, "drones");
  assert.equal(payload.grounding, mission.grounding);
  assert.equal(payload.year, mission.startYear);
  assert.equal(payload.priorTiming, null);
  assert.equal((await prepare(mode, selection, opts)).family, spec.family);
  assert.notEqual((await prepare(mode, { itemRef: { ...itemRef, index: 1 } }, opts)).family, spec.family);
  assert.notEqual((await prepare(mode, selection, { ...opts, mission: { grounding: "New limits" } })).family, spec.family);
  const noSearch = { deps: { searchEnabled: false } };
  const offline = await prepare(mode, selection, noSearch);
  assert.notEqual(offline.family, spec.family);
  parent.receiptDay = "2026-12-21";
  assert.notEqual((await prepare(mode, selection, opts)).family, spec.family);
  assert.equal((await prepare(mode, selection, noSearch)).family, offline.family);
  for (const context of [{ year: 2028 }, { considerationIds: ["seen"] }, { pressure: {} }, { rules: ["new"] }]) {
    assert.equal(await prepare(mode, selection, { ...opts, context }), null);
  }
  for (const key of ["inventionHow", "acceptedArguments", "priorTiming", "backcastCandidates", "grounding", "receiptDay"]) {
    await assert.rejects(prepare(mode, { ...selection, [key]: "private" }, opts), { status: 400 });
    await assert.rejects(prepare(mode, selection, { ...opts, context: { [key]: "private" } }), { status: 400 });
  }
  await assert.rejects(prepare(mode, { itemRef: save("wish-sparks", { source: "ai", wishes }) }, opts), { status: 409 });
  const timing = { level: "green", reason: "Ready." };
  const check = (value, source = "ai") => validateCacheResult(mode, sanitizeFast(mode, { timing: value }, source, spec.context), spec.context);
  assert.equal(check(timing).result.timing.level, "green");
  for (const raw of [{ timing: { level: "Green", reason: "Ready." } }, { ...timing },
    { timing: { ...timing, reason: "Losses are <50% and yield is > 20%." } },
    { timing: { ...timing, reason: "Ready for field trials. ".repeat(30) } }]) {
    const answer = sanitizeFast(mode, raw, "ai", spec.context);
    assert.deepEqual(validateCacheResult(mode, answer, spec.context).result, answer);
  }
  assert.equal(check(timing, "local"), null);
  assert.equal(validateCacheResult(mode, { source: "ai", timing }, spec.context), null);
  for (const bad of [null, {}, { level: "green" }, { ...timing, level: "maybe" }, { ...timing, reason: "<b>Ready</b>" }]) {
    assert.equal(check(bad), null);
    assert.equal(privateCacheResult(mode, sanitizeFast(mode, { timing: bad }, "ai", spec.context), spec.context), null);
  }
});

test("private delivery requires real provider rows, not trace data, local fallbacks or forged references", () => {
  const raw = { wishes: [wishes[0]] };
  const answer = sanitizeWishSparks(raw);
  answer._quotaTokens = { input: 10 };
  answer.content = { setRef: randomUUID() };
  assert.deepEqual(privateCacheResult("wish-sparks", answer, {}).result, { source: "ai", wishes: raw.wishes });
  assert.equal(privateCacheResult("wish-sparks", { ...answer }, {}), null);
  for (const method of ["discover", "define", "seed", "sit", "scamper"]) {
    const context = wb(method);
    const operation = `workbench-lens/${method}`;
    const check = ideas => privateCacheResult(operation, sanitizeFast("workbench-lens", { ideas }, "ai", context), context);
    assert.equal(check([]), null);
    const first = drafts(method)[0];
    assert.equal(check([{ ...first, title: "<script>" }]), null);
    const delivered = check([{ ...first, itemRef: { setRef: randomUUID() } }]);
    assert.equal(delivered.result.ideas.length, 1);
    assert.equal(delivered.result.ideas[0].itemRef, undefined);
    assert.equal(delivered.fingerprints.length, 1);
  }
});

test("only missing summary and authored Imagine beats qualify", async () => {
  const missing = await prepare("fill-quest-summary");
  assert.equal(missing.positionless, true);
  assert.equal(await prepare("fill-quest-summary", {}, { mission: { summary: "Already done" } }), null);
  const selection = { beatIndex: 0, superheroMode: false };
  const still = await prepare("briefing-still", selection);
  assert.equal(still.imageBody.prompt, "A broken ferry");
  for (const changes of [{ imageUrl: "https://example.org/day.jpg" }, { imagePrompt: "" }]) {
    assert.equal(await prepare("briefing-still", selection, { mission: { briefBeats: [{ ...mission.briefBeats[0], ...changes }, ...mission.briefBeats.slice(1)] } }), null);
  }
  assert.equal(validateCacheResult("fill-quest-summary", sanitizeFast("fill-quest-summary", { summary: {} }), {}), null);
  const ok = sanitizeFast("fill-quest-summary", { summary: "Jay missed the ferry." });
  assert.equal(validateCacheResult("fill-quest-summary", ok, {}).result.summary, ok.summary);
});

test("Discover → Define → Quick Invent → ordered SIT and SCAMPER remixes, authored inputs and unbound flow", async () => {
  const discover = await prepare("workbench-lens/discover", wb("discover"));
  const clue = save(discover.operation, publish(discover, drafts("discover")).result);
  const clueRefs = [clue, "clue:stakeholder"];
  const define = await prepare("workbench-lens/define", wb("define", { clueRefs }));
  assert.deepEqual(buildFastPayload("workbench-lens", define.context).discoveryNotes,
    ["Dock 0: Carry supplies on route 0.", "Jay: The ferry broke."]);
  const briefRef = save(define.operation, publish(define, drafts("define")).result);
  const uc = resolveTechTrack("drones").milestones[0].useCases[0];
  const seed = await prepare("workbench-lens/seed", wb("seed", { briefRef, useCases: [uc.id] }));
  const payload = buildFastPayload("workbench-lens", seed.context);
  assert.equal(payload.hmwBrief, "How might we cross channel 0?");
  assert.equal(payload.useCaseHint, uc.title);
  const seedRef = save(seed.operation, publish(seed, drafts("seed")).result);
  for (const [method, lenses] of [["sit", ["subtraction", "division"]], ["scamper", ["R", "S"]]]) {
    const remix = chosen => prepare(`workbench-lens/${method}`, wb(method, { lenses: chosen, seedRef, briefRef }));
    const spec = await remix(lenses);
    assert.equal(spec.context.seedText, "Carry supplies on route 0.");
    const reversed = [...lenses].reverse();
    assert.notEqual(spec.family, (await remix(reversed)).family);
    assert.equal(publish(spec, drafts(method, reversed)), null);
    assert.equal(publish(spec, drafts(method, lenses)).result.ideas.length, 2);
    await assert.rejects(remix([lenses[0], lenses[0]]), { status: 400 });
  }
  const unbound = await prepare(seed.operation, wb("seed", { techIds: [], flow: "problem-first", briefRef: "hmw-insight", clueRefs }));
  assert.ok(unbound.context.hmwBrief.includes("Dock 0"));
  assert.equal(unbound.context.problemFirst, true);
  assert.deepEqual(unbound.context.availableTechs, []);
  assert.equal(await prepare("workbench-lens/scamper", wb("scamper", { seedRef, lenses: [..."SCAMP"] })), null);
  await assert.rejects(prepare(seed.operation, wb("seed", { useCases: ["manual"] })), { status: 400 });
  await assert.rejects(prepare(seed.operation, wb("seed", { techIds: ["fake"] })), { status: 400 });
});

test("rejects fallback padding, forged provenance, bad lenses/tech/meters and normalized repeats", async () => {
  const spec = await prepare("idea-sparks", spark);
  const ideas = drafts("seed").map(({ title, imagePrompt, howText, eases }) =>
    ({ title, imagePrompt, insertText: howText, blurb: title, eases }));
  const check = rows => validateCacheResult(spec.operation, sanitizeFast(spec.operation, { ideas: rows }, "ai", spec.context), spec.context);
  assert.equal(check(ideas.slice(1)), null);
  assert.equal(check([{ ...ideas[0], insertText: "  CARRY  supplies on route １. " }, ...ideas.slice(1)]), null);
  assert.equal(validateCacheResult(spec.operation, { ideas, source: "ai" }, spec.context), null);
  const good = check(ideas);
  assert.equal(new Set(good.fingerprints).size, 3);
  const itemRef = save(spec.operation, good.result);
  const art = await prepare("card-art", { itemRef, superheroMode: true });
  assert.ok(art.imageBody.heroDomains.length);
  const seed = await prepare("workbench-lens/seed", wb("seed"));
  assert.equal(publish(seed, []), null);
  for (const bad of [{ howText: {} }, { techId: "ai" }, { eases: "Unknown" }, { lens: "C" }, { imagePrompt: "<script>" }]) {
    const rows = drafts("seed");
    Object.assign(rows[0], bad);
    assert.equal(publish(seed, rows), null);
  }
});