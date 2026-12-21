// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import sharp from "sharp";
import { createAiCacheAssets } from "./ai-cache-assets.mjs";

const slot = "a".repeat(64), attemptId = randomUUID();
const pixels = (width = 4) => sharp({ create: { width, height: 4, channels: 3, background: "#ff8912" } });
const url = (body, mime = "image/png") => `data:${mime};base64,${body.toString("base64")}`;
const png = await pixels().png().toBuffer();
const imageUrl = url(png);

function fixture() {
  const objects = new Map(), commands = [];
  const s3 = { async send(command, { abortSignal }) {
    const { Bucket, Key, Body, ContentType } = command.input;
    commands.push(command.constructor.name);
    assert.ok(abortSignal);
    assert.equal(Bucket, "ai-cache");
    if (Body) {
      objects.set(Key, { ContentType, ContentLength: Body.length, data: Body });
      return {};
    }
    const entry = objects.get(Key);
    if (!entry) throw Object.assign(new Error("private details"), { name: "NoSuchKey" });
    if (entry.error) throw entry.error;
    return { ...entry, Body: Readable.from([entry.data.subarray(0, 3), entry.data.subarray(3)]) };
  } };
  return { assets: createAiCacheAssets({ s3 }), objects, commands };
}

test("private immutable object names; read after write, bounded format checks and stable retry", async () => {
  const { assets, objects, commands } = fixture();
  for (const format of ["png", "jpeg", "webp"]) {
    const imageUrl = url(await pixels().toFormat(format).toBuffer(), `image/${format}`);
    const meta = await assets.write({ imageUrl, slot, attemptId });
    assert.deepEqual(commands.slice(-2), ["PutObjectCommand", "GetObjectCommand"]);
    assert.deepEqual(Object.keys(meta).sort(), ["bytes", "digest", "mime", "objectKey"]);
    assert.ok(meta.objectKey.startsWith(`v1/${slot}/${attemptId}/${meta.digest}.`));
    assert.equal(await assets.read({ ...meta, slot }), imageUrl);
    assert.deepEqual(await assets.write({ imageUrl, slot, attemptId }), meta);
    assert.notEqual((await assets.write({ imageUrl, slot, attemptId: randomUUID() })).objectKey, meta.objectKey);
  }
  assert.equal(objects.size, 6);
});

test("reject non-image, forged MIME, short/truncated, oversized, noncanonical and remote data before PUT", async () => {
  const { assets, commands } = fixture();
  for (const data of ["https://outside.invalid/image", url(png, "image/jpeg"), url(Buffer.from("not png")),
    url(png.subarray(0, 36)), url(Buffer.alloc(5 * 1024 * 1024 + 1)), url(await pixels(4097).png().toBuffer()),
    url(Buffer.from("<svg/>"), "image/svg+xml"), imageUrl + "!", imageUrl + "\n"]) {
    await assert.rejects(assets.write({ slot, attemptId, imageUrl: data }), { code: "cache_invalid_image" });
  }
  await assert.rejects(assets.write({ slot: "../quests", attemptId, imageUrl }));
  assert.equal(commands.length, 0);
});

test("fail closed on tampering, oversized streaming reads, missing objects and expired credentials", async () => {
  const { assets, commands, objects } = fixture();
  const meta = await assets.write({ slot, attemptId, imageUrl });
  for (const bad of [{ slot: "b".repeat(64) }, { objectKey: "../quests/catalog.json" }, { bytes: 1e8 }, { digest: "0".repeat(64) }]) {
    await assert.rejects(assets.read({ slot, ...meta, ...bad }));
  }
  assert.equal(commands.length, 2);
  const entry = objects.get(meta.objectKey);
  for (const bad of [{ ContentType: "image/jpeg" }, { ContentLength: 1 }, { data: Buffer.alloc(meta.bytes) },
    { ContentLength: undefined, data: Buffer.concat([png, png]) }]) {
    objects.set(meta.objectKey, { ...entry, ...bad });
    await assert.rejects(assets.read({ slot, ...meta }), { code: "cache_asset_corrupt" });
  }
  objects.set(meta.objectKey, { error: Object.assign(new Error("private credentials"), { name: "ExpiredToken" }) });
  await assert.rejects(assets.read({ slot, ...meta }), { message: "cache_asset_unavailable", status: 503 });
  objects.clear();
  await assert.rejects(assets.read({ slot, ...meta }), { code: "cache_asset_missing", status: 409 });
});

test("no branch storage config never falls back to AWS; failed verification does not publish", async () => {
  const opts = { slot, attemptId, imageUrl };
  await assert.rejects(createAiCacheAssets({ env: {} }).write(opts), { status: 503 });
  const s3 = { async send(command) {
    if (command.input.Body) return {};
    return { ContentType: "image/png", Body: Readable.from([Buffer.from("changed")]) };
  } };
  await assert.rejects(createAiCacheAssets({ s3 }).write(opts), { code: "cache_asset_corrupt" });
});