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

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { packageRevision } from "../package-identity.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CLI = path.join(ROOT, "scripts/quest-package.py");
const id = "companion-moonshots-304";
const quest = `quests/${id}.json`;
const sidecar = `considerations/${id}.json`;
const bank = "companion-dock-test";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function deck() {
  return {
    schema: "future-forge.considerations/v1", questId: id, predictionBankId: bank,
    considerations: [{
      id: "dispatch-shifts", revealFrom: 2030, revealUntil: 2033,
      headline: "The night shift could lose its backup",
      shift: "If dispatch needs more people, experienced sorters might move to daytime work.",
      connection: "The dock’s night crew relies on those sorters to check damaged parcels.",
      question: "Who would still be on hand when a label is unreadable?",
      sourceIds: ["dock-staffing", "trend:dock-inspection:dock-inspection-2026"],
    }],
  };
}

function run(...args) {
  return spawnSync("python3", [CLI, ...args], { encoding: "utf8" });
}

function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

function setup(t, v2 = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-deck-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const src = path.join(dir, "src");
  const pkg = path.join(dir, "quest.ffquest");
  const out = path.join(dir, "out");
  function write(rel, doc) {
    const file = path.join(src, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof doc === "string" ? doc : `${JSON.stringify(doc, null, 2)}\n`);
  }
  const tile = read(path.join(ROOT, "test/fixtures", quest));
  if (v2) {
    tile.predictionBankId = bank;
    const file = `predictions/${bank}.json`;
    write(file, read(path.join(ROOT, "test/fixtures", file)));
  } else {
    delete tile.companion;
  }
  write(quest, tile);
  return { src, pkg, out, tile, write, pack: ["pack", src, "-o", pkg, "--no-validate"] };
}

it("pins exact sidecar bytes and embeds the deck only in the delivery / split-loose quest", async (t) => {
  const { src, pkg, out, write, pack } = setup(t);
  write(sidecar, deck());
  ok("pack", src, "-o", pkg);
  ok("verify", pkg);
  const { manifest } = JSON.parse(ok("inspect", pkg, "--json"));
  assert.equal(manifest.version, 2);
  assert.equal(Object.hasOwn(manifest, "considerations"), false);
  const bytes = fs.readFileSync(path.join(src, sidecar));
  assert.equal(manifest.files[sidecar], `sha256:${digest(bytes)}`);
  assert.equal(manifest.revision, await packageRevision(manifest.schema, manifest.id,
    Object.entries(manifest.files).map(([path, digest]) => ({ path, digest })), digest));
  ok("unpack", pkg, out, "--lesson-root", "https://example.org/lessons/", "--asset-root", "https://example.org/assets/");
  for (const rel of [quest, sidecar]) {
    assert.deepEqual(fs.readFileSync(path.join(out, "raw", rel)), fs.readFileSync(path.join(src, rel)));
  }
  assert.deepEqual(read(path.join(out, quest)).considerationDeck, deck());
  assert.equal(fs.existsSync(path.join(out, sidecar)), false);
  write(sidecar, `${bytes}\n`);
  ok(...pack);
  assert.notEqual(JSON.parse(ok("inspect", pkg, "--json")).manifest.revision, manifest.revision);
});

it("rejects invalid paths, wrappers, duplicate decks and invalid bindings even without craft lint", (t) => {
  const { src, pack, tile, write } = setup(t);
  const wrapper = { id: "module-dock", kind: "module", module: "Dock", lessons: [id], totalLessons: 1 };
  write("quests/module-dock.json", wrapper);
  Object.assign(tile, { module: "Dock", isLearningModule: true, lesson: 1, totalLessons: 1 });
  write(quest, tile);
  ok(...pack);
  for (const [rel, doc] of [
    ["considerations/nested/quest.json", deck()], ["considerations/readme.txt", "extra"],
    ["considerations/other.json", { ...deck(), questId: "other" }],
    ["considerations/module-dock.json", { ...deck(), questId: wrapper.id }],
    [sidecar, "{"], [sidecar, { ...deck(), questId: "other" }],
    [sidecar, { ...deck(), predictionBankId: "other" }],
    [sidecar, { ...deck(), considerations: [{ ...deck().considerations[0], sourceIds: ["missing"] }] }],
  ]) {
    write(rel, doc);
    const result = run(...pack);
    assert.equal(result.status, 1, `${rel}: ${JSON.stringify(doc)}`);
    assert.match(result.stderr, /consideration|deck|source|bank/i);
    fs.unlinkSync(path.join(src, rel));
  }
  write(quest, { ...tile, considerationDeck: deck() });
  ok(...pack);
  write(sidecar, deck());
  assert.match(run(...pack).stderr, /inline/);
});

it("v1 supports no deck or an inline default deck, never a sidecar or custom bank", (t) => {
  const { pack, tile, write, pkg, out } = setup(t, false);
  ok(...pack);
  assert.equal(JSON.parse(ok("inspect", pkg, "--json")).manifest.version, 1);
  const inline = deck();
  inline.predictionBankId = "future-forge-default";
  inline.considerations[0].sourceIds = ["trend:solar-grid-scale:desal-solar-2030"];
  write(quest, { ...tile, considerationDeck: inline });
  ok(...pack);
  ok("unpack", pkg, out);
  assert.deepEqual(read(path.join(out, quest)).considerationDeck, inline);
  write(quest, { ...tile, considerationDeck: { ...deck(), predictionBankId: inline.predictionBankId } });
  assert.match(run(...pack).stderr, /sourceIds/);
  write(quest, { ...tile, considerationDeck: deck() });
  assert.match(run(...pack).stderr, /predictionBankId/);
  write(quest, tile);
  write(sidecar, inline);
  assert.equal(run(...pack).status, 1);
});

it("verify and unpack reject both stale hashes and a rehashed invalid source before extraction", (t) => {
  const { pack, pkg, out, write } = setup(t);
  write(sidecar, deck());
  ok(...pack);
  // Simulate a third-party ZIP writer that bypassed pack's semantic checks.
  const rewrite = spawnSync("python3", ["-B", "-c", `
import json, runpy, sys
from pathlib import Path
cli, pkg, sidecar = sys.argv[1:]
api = runpy.run_path(cli)
tree = api['read_tree_from_zip'](Path(pkg))
manifest = json.loads(tree.pop('manifest.json'))
tree[sidecar] = tree[sidecar].replace(b'dock-staffing', b'unknown-source')
api['write_zip'](Path(pkg + '.stale'), tree, manifest)
manifest['files'][sidecar] = api['sha256_hex'](tree[sidecar])
manifest['revision'] = api['package_revision'](manifest['schema'], manifest['id'], manifest['files'])
api['write_zip'](Path(pkg), tree, manifest)
`, CLI, pkg, sidecar], { encoding: "utf8" });
  assert.equal(rewrite.status, 0, rewrite.stderr);
  assert.match(run("verify", `${pkg}.stale`).stderr, /hash mismatch for considerations\//);
  for (const args of [["verify", pkg], ["unpack", pkg, out]]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /source|consideration/i);
    assert.doesNotMatch(result.stderr, /hash mismatch|revision does not match/);
  }
  assert.equal(fs.existsSync(out), false);
});
