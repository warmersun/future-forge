// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later

// Portal only. Neither storage credentials nor object names cross the game API.
import { createHash } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

const BUCKET = "ai-cache";
const MAX_BYTES = 5 * 1024 * 1024;
const SIDE = 4096;
const ext = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);
const digestOf = bytes => createHash("sha256").update(bytes).digest("hex");
const hash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const error = (code, status = 409) => Object.assign(new Error(code), { code, status });
const unavailable = () => error("cache_asset_unavailable", 503);
const corrupt = () => error("cache_asset_corrupt");

function objectName({ slot, attemptId, digest, mime }) {
  if (!hash(slot) || !hash(digest) || !ext.has(mime) || typeof attemptId !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(attemptId)) throw corrupt();
  return `v1/${slot}/${attemptId}/${digest}.${ext.get(mime)}`;
}

function branchClient(env) {
  const { AWS_ENDPOINT_URL_S3: endpoint, AWS_REGION: region, AWS_ACCESS_KEY_ID: accessKeyId,
    AWS_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (![endpoint, region, accessKeyId, secretAccessKey].every(s => typeof s === "string" && s.trim())) throw unavailable();
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw unavailable();
  return new S3Client({ endpoint, region, credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true, maxAttempts: 1, followRegionRedirects: false });
}

async function decode(imageUrl) {
  try {
    if (typeof imageUrl !== "string" || imageUrl.length > 32 + 4 * Math.ceil(MAX_BYTES / 3)) throw corrupt();
    const header = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(imageUrl);
    if (!header) throw corrupt();
    const mime = header[1];
    const payload = imageUrl.slice(header[0].length);
    const data = Buffer.from(payload, "base64");
    if (!data.length || data.length > MAX_BYTES || data.toString("base64") !== payload) throw corrupt();
    // Don't pass e.g. an SVG masquerading as a PNG to a multi-format decoder.
    const magic = mime === "image/png" ? data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : mime === "image/jpeg" ? data[0] === 255 && data[1] === 216 && data[2] === 255
        : data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP";
    if (!magic) throw corrupt();
    const image = sharp(data, { limitInputPixels: SIDE * SIDE, failOn: "warning" });
    const { width, height, format, pages } = await image.metadata();
    if (`image/${format}` !== mime || pages > 1 || width > SIDE || height > SIDE) throw corrupt();
    // Metadata alone succeeds for some truncated files. Force full pixel decode.
    await image.timeout({ seconds: 5 }).resize(1, 1).raw().toBuffer();
    return { data, mime };
  } catch { throw error("cache_invalid_image", 400); }
}

export function createAiCacheAssets({ env = process.env, s3, timeoutMs = 10000 } = {}) {
  async function send(command, abortSignal) {
    try {
      s3 ??= branchClient(env);
      return await s3.send(command, { abortSignal });
    } catch (e) {
      if (command instanceof GetObjectCommand && e?.name === "NoSuchKey") throw error("cache_asset_missing");
      // A lost response can leave the immutable object in place. Verify it as usual.
      if (command instanceof PutObjectCommand && e?.name === "PreconditionFailed") return;
      throw unavailable();
    }
  }

  async function read({ slot, objectKey, digest, mime, bytes }, signal = AbortSignal.timeout(timeoutMs)) {
    if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_BYTES || typeof objectKey !== "string" ||
        objectKey !== objectName({ slot, attemptId: objectKey.split("/")[2], digest, mime })) throw corrupt();
    const { Body, ContentLength, ContentType } = await send(new GetObjectCommand({ Bucket: BUCKET, Key: objectKey }), signal);
    const data = Buffer.alloc(bytes);
    let size = 0;
    const stop = () => Body?.destroy?.();
    signal.addEventListener("abort", stop, { once: true });
    try {
      if (ContentType !== mime || (ContentLength != null && ContentLength !== bytes)) throw corrupt();
      for await (const chunk of Body) {
        signal.throwIfAborted();
        if (!(chunk instanceof Uint8Array) || size + chunk.length > bytes) throw corrupt();
        data.set(chunk, size);
        size += chunk.length;
      }
    } catch (e) {
      if (e?.code === "cache_asset_corrupt") throw corrupt();
      throw unavailable();
    } finally {
      signal.removeEventListener("abort", stop);
      stop();
    }
    if (signal.aborted) throw unavailable();
    if (size !== bytes || digestOf(data) !== digest) throw corrupt();
    return `data:${mime};base64,${data.toString("base64")}`;
  }

  async function write({ slot, attemptId, imageUrl }) {
    const { data, mime } = await decode(imageUrl);
    const digest = digestOf(data);
    const objectKey = objectName({ slot, attemptId, digest, mime });
    const signal = AbortSignal.timeout(timeoutMs);
    await send(new PutObjectCommand({ Bucket: BUCKET, Key: objectKey, ContentType: mime,
      Body: data, IfNoneMatch: "*" }), signal);
    const meta = { objectKey, digest, mime, bytes: data.length };
    await read({ ...meta, slot }, signal);
    return meta;
  }
  return { write, read };
}