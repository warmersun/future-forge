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

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizePublicRel,
  isPublicRel,
  safePublicPath,
  safeContentPath,
  stampDecisionsApiOnly,
} from "./static.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("decisions-only HTML stamp", () => {
  it("writes the server flag onto the document element before first paint", () => {
    const html = `<html lang="en" data-decisions-api-only="1"><head></head></html>`;
    assert.match(stampDecisionsApiOnly(html, false), /<html lang="en" data-decisions-api-only="0">/);
    assert.match(stampDecisionsApiOnly(`<html lang="en">`, true), /<html lang="en" data-decisions-api-only="1">/);
  });
});

describe("static allowlist", () => {
  it("serves index and public trees", () => {
    assert.equal(normalizePublicRel("/"), "index.html");
    assert.equal(normalizePublicRel("/index.html"), "index.html");
    assert.equal(isPublicRel("index.html"), true);
    assert.equal(isPublicRel("second-pane.html"), true);
    assert.equal(isPublicRel("css/styles.css"), true);
    assert.equal(isPublicRel("js/main.js"), true);
    assert.equal(isPublicRel("js/game.js"), true);
    assert.equal(isPublicRel("js/deep-link.js"), true);
    assert.equal(isPublicRel("js/deep-link.test.js"), false);
    assert.equal(isPublicRel("js/join-origin.js"), true);
    assert.equal(isPublicRel("js/join-origin.test.js"), false);
    assert.equal(normalizePublicRel("/?q=learn-daily-1"), "index.html");
    assert.equal(isPublicRel("js/auth.js"), true);
    assert.equal(isPublicRel("js/cloud/quest-board.js"), true);
    assert.equal(isPublicRel("js/cloud/continue.js"), true);
    assert.equal(isPublicRel("js/server/clerk-auth.mjs"), false);
    assert.equal(isPublicRel("js/server/db.mjs"), false);
    assert.equal(isPublicRel("js/server/quest-board.mjs"), false);
    assert.equal(isPublicRel("js/server/cloud-gate.mjs"), false);
    assert.equal(isPublicRel("js/multiplayer/ui.js"), true);
    assert.equal(isPublicRel("assets/problems/x.jpg"), true);
    assert.equal(isPublicRel("assets/considerations/water/water-paddy-step-wells.json"), true);
  });

  it("blocks secrets and server source", () => {
    assert.equal(isPublicRel(".env"), false);
    assert.equal(normalizePublicRel("/.env"), null);
    assert.equal(isPublicRel("server.mjs"), false);
    assert.equal(isPublicRel("package.json"), false);
    assert.equal(isPublicRel("package-lock.json"), false);
    assert.equal(isPublicRel("data/usage/summary.json"), false);
    assert.equal(isPublicRel("node_modules/ws/package.json"), false);
    assert.equal(isPublicRel("scripts/validate-quest.mjs"), false);
    assert.equal(isPublicRel("js/rooms/room-manager.mjs"), false);
    assert.equal(isPublicRel("js/usage-metrics.mjs"), false);
    assert.equal(isPublicRel("js/server/static.mjs"), false);
    assert.equal(isPublicRel("js/meta.test.js"), false);
  });

  it("blocks path traversal and resolves under root only", () => {
    assert.equal(normalizePublicRel("/js/../../.env"), null);
    assert.equal(normalizePublicRel("/../.env"), null);
    assert.equal(safePublicPath(ROOT, "/.env"), null);
    assert.equal(safePublicPath(ROOT, "/server.mjs"), null);
    assert.equal(safePublicPath(ROOT, "/data/usage/summary.json"), null);
    const index = safePublicPath(ROOT, "/index.html");
    assert.ok(index);
    assert.ok(index.endsWith(`${path.sep}index.html`));
    const game = safePublicPath(ROOT, "/js/game.js");
    assert.ok(game && game.includes(`${path.sep}js${path.sep}game.js`));
  });

  it("serves an unpacked package under /content/ and refuses escape", () => {
    const root = path.join(ROOT, "unpacked");
    const page = safeContentPath(root, "/content/lessons/harbor/01.html");
    assert.ok(page && page.endsWith(`${path.sep}lessons${path.sep}harbor${path.sep}01.html`));
    assert.equal(safeContentPath(root, "/content/../.env"), null);
    assert.equal(safeContentPath(root, "/content/secret.env"), null);
    assert.equal(safeContentPath(root, "/content/notes.md"), null);
  });
});
