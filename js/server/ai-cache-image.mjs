// Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
// SPDX-License-Identifier: GPL-3.0-or-later

// Both direct game delivery and Cloud publication require real decoded pixels.
import sharp from "sharp";

export const MAX_BYTES = 5 * 1024 * 1024;
const SIDE = 4096;

export async function decodeCacheImage(imageUrl) {
  try {
    if (typeof imageUrl !== "string" || imageUrl.length > 32 + 4 * Math.ceil(MAX_BYTES / 3)) throw new Error();
    const header = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(imageUrl);
    if (!header) throw new Error();
    const mime = header[1];
    const payload = imageUrl.slice(header[0].length);
    const data = Buffer.from(payload, "base64");
    if (!data.length || data.length > MAX_BYTES || data.toString("base64") !== payload) throw new Error();
    // Don't pass e.g. an SVG masquerading as a PNG to a multi-format decoder.
    const magic = mime === "image/png" ? data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : mime === "image/jpeg" ? data[0] === 255 && data[1] === 216 && data[2] === 255
        : data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP";
    if (!magic) throw new Error();
    const image = sharp(data, { limitInputPixels: SIDE * SIDE, failOn: "warning" });
    const { width, height, format, pages } = await image.metadata();
    if (`image/${format}` !== mime || pages > 1 || width > SIDE || height > SIDE) throw new Error();
    // Metadata alone succeeds for some truncated files. Force full pixel decode.
    await image.timeout({ seconds: 5 }).resize(1, 1).raw().toBuffer();
    return { data, mime };
  } catch { throw Object.assign(new Error("cache_invalid_image"), { code: "cache_invalid_image", status: 400 }); }
}
