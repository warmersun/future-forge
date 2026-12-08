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
 * Superhero Mode comic-book story curation, outcome strip HTML renderer,
 * and 1080px-wide shareable comic-page PNG generator.
 */

import {
  ALLIANCE_HERO_IMAGE,
  superheroForTech,
  superheroesForTechIds,
} from "./superpowers.js";
import {
  resolveBriefBeats,
  briefBeatAuthoredUrl,
  isSafeBriefImageUrl,
} from "./brief-beats.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clipText(value, max = 160) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function firstSentence(value, max = 160) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const first = s.split(/(?<=[.!?])\s+/)[0] || s;
  return clipText(first, max);
}

/**
 * Check whether an image URL is usable inside the comic strip or canvas export.
 * Accepts data:image, blob:, http(s):, and safe relative asset paths.
 * @param {string|null|undefined} url
 * @returns {boolean}
 */
export function isUsableComicImageUrl(url) {
  const u = String(url || "").trim();
  if (!u) return false;
  if (u.startsWith("data:image")) return true;
  if (u.startsWith("blob:")) return true;
  if (/^https?:\/\//i.test(u)) {
    try {
      if (typeof location !== "undefined") {
        const page = location.href.split("#")[0].split("?")[0];
        const abs = u.split("#")[0].split("?")[0];
        if (abs === page || abs === `${location.origin}/` || abs === location.origin) {
          return false;
        }
      }
    } catch {
      /* ignore */
    }
    return true;
  }
  return /^(assets|quests|content)\/[a-z0-9._/-]+$/i.test(u) || /^\/[a-z0-9._/-]+$/i.test(u);
}

/** data: and packaged assets survive export. blob: and remote URLs often do not. */
function isDurableComicImageUrl(url) {
  const u = String(url || "").trim();
  if (!isUsableComicImageUrl(u)) return false;
  if (u.startsWith("data:image")) return true;
  return /^(assets|quests|content)\//i.test(u) || u.startsWith("/");
}

/**
 * First image the comic can actually draw. A dead blob or page URL must not
 * hide a data URL, an opening frame, or the alliance still.
 * @param {...(string|null|undefined)} candidates
 * @returns {string}
 */
export function pickComicImageUrl(...candidates) {
  const urls = [];
  for (const candidate of candidates) {
    const u = String(candidate || "").trim();
    if (!u || !isUsableComicImageUrl(u) || urls.includes(u)) continue;
    urls.push(u);
  }
  return urls.find(isDurableComicImageUrl) || urls[0] || ALLIANCE_HERO_IMAGE || "";
}

function outcomeBadgeFor(kind, meta = {}) {
  if (meta?.bankrupt) return { label: "OUT OF CAPITAL", tone: "collapse" };
  if (kind === "win") return { label: "QUEST HELD", tone: "win" };
  if (kind === "partial") return { label: "PARTIAL HOLD", tone: "partial" };
  if (kind === "collapse") return { label: "TOO LATE", tone: "collapse" };
  return { label: "STORY SO FAR", tone: "neutral" };
}

function climaxKickerFor(kind, meta = {}) {
  if (meta?.bankrupt) return "THE FUTURE · OUT OF CAPITAL";
  if (kind === "win") return "THE FUTURE · QUEST HELD!";
  if (kind === "partial") return "THE FUTURE · HOLDING ON…";
  if (kind === "collapse") return "THE FUTURE · TOO LATE";
  return "THE FUTURE";
}

function climaxCaptionFor({ mission, outcome, wish }) {
  const place = String(mission?.place || "the community").trim();
  const impact = clipText(outcome?.inventionImpact || "", 150);
  if (impact) return impact;
  if (outcome?.kind === "win") {
    return wish
      ? `The crisis in ${place} eased — bringing "${clipText(wish, 80)}" to life.`
      : `Crisis meters fell in ${place}, and the pathway held.`;
  }
  if (outcome?.kind === "partial") {
    return `Pressure eased in ${place}, though part of the crisis still needs work.`;
  }
  if (outcome?.kind === "collapse") {
    return outcome?.meta?.bankrupt
      ? `Capital ran dry in ${place} before the full plan could scale.`
      : `By ${outcome?.year || "the end"}, crisis in ${place} surged past what landed in time.`;
  }
  return `How the future unfolded in ${place}.`;
}

/**
 * Snapshot placed pathway inventions in chronological order from the board.
 * @param {object|null|undefined} pathwayBoard
 * @param {(techId: string) => object|null|undefined} [techById]
 * @returns {Array<{ id: string, title: string, howText: string, techId: string|null, techName: string, artUrl: string|null }>}
 */
export function snapshotPathwayInventionsForStory(pathwayBoard, techById) {
  if (!pathwayBoard || typeof pathwayBoard !== "object") return [];
  const pathways = Object.values(pathwayBoard.pathways || {});
  const out = [];
  const seen = new Set();
  for (const pw of pathways) {
    if (!pw || typeof pw !== "object") continue;
    for (const ing of pw.ingredients || []) {
      if (!ing || typeof ing !== "object") continue;
      const id = String(ing.id || "").trim();
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      const techId = ing.techId ? String(ing.techId).trim() : null;
      const tech = techId && typeof techById === "function" ? techById(techId) : null;
      out.push({
        id: id || `ing-${out.length + 1}`,
        title: String(ing.title || tech?.name || "Local step").trim(),
        howText: String(ing.howText || "").trim(),
        techId,
        techName: String(tech?.name || ing.techName || techId || "").trim(),
        artUrl: isUsableComicImageUrl(ing.artUrl) ? String(ing.artUrl) : null,
      });
    }
  }
  return out;
}

function questProblemStillUrl(mission) {
  const gid = String(mission?.globalId || "").trim();
  if (!/^[a-z0-9-]+$/i.test(gid)) return "";
  const path = `assets/problems/${gid}.jpg`;
  return isUsableComicImageUrl(path) ? path : "";
}

function resolveOpeningFallbackUrl(mission) {
  try {
    const beats = resolveBriefBeats(mission || {}, {
      summary: mission?.summary,
      title: mission?.title,
    });
    const authored = beats.length ? briefBeatAuthoredUrl(beats[0]) : "";
    if (authored && isSafeBriefImageUrl(authored) && isUsableComicImageUrl(authored)) {
      return authored;
    }
  } catch {
    /* ignore */
  }
  return questProblemStillUrl(mission) || ALLIANCE_HERO_IMAGE;
}

/**
 * Build the curated comic-book story model for the Final Assessment screen
 * and the shareable comic-page PNG.
 *
 * Chronological arc:
 *  1. Opening Crisis splash (full width)
 *  2. Placed Inventions on pathways (2-column comic grid)
 *  3. Key Challenger scene (if generated)
 *  4. Final Future Vision climax splash (full width)
 *
 * @param {{
 *   mission?: object|null,
 *   outcome?: object|null,
 *   inventions?: Array<object>,
 *   storyState?: object|null,
 *   techById?: (id: string) => object|null|undefined,
 * }} opts
 */
export function buildSuperheroComicStory({
  mission = null,
  outcome = null,
  inventions = [],
  storyState = null,
  techById = null,
} = {}) {
  const st = storyState || outcome?.superheroStory || {};
  const wish = String(st.wish || "").trim();
  const list = Array.isArray(inventions) && inventions.length
    ? inventions
    : Array.isArray(outcome?.superheroInventions)
      ? outcome.superheroInventions
      : [];

  const questStill = resolveOpeningFallbackUrl(mission);
  const openingUrl = pickComicImageUrl(st.openingUrl, questStill, ALLIANCE_HERO_IMAGE);
  const openingFallbacks = [questStill, ALLIANCE_HERO_IMAGE].filter(
    (url) => url && url !== openingUrl
  );
  const openingCaption = wish
    ? `Wish: "${clipText(wish, 130)}"`
    : clipText(
        st.openingCaption ||
          firstSentence(mission?.job || mission?.problem || mission?.summary || mission?.scene, 150),
        150
      ) || `Crisis in ${mission?.place || "this place"}.`;

  const panels = [];
  panels.push({
    id: "opening",
    index: 1,
    role: "opening",
    span: "full",
    kicker: "THE CRISIS",
    title: String(mission?.place || mission?.title || "Opening").trim(),
    caption: openingCaption,
    imageUrl: openingUrl,
    imageFallbacks: openingFallbacks,
    heroes: [],
    techName: "",
    accent: "#fbbf24",
    pending: false,
  });

  const middlePanels = [];
  for (const ing of list) {
    if (!ing) continue;
    const hero = ing.techId ? superheroForTech(ing.techId) : null;
    const tech = ing.techId && typeof techById === "function" ? techById(ing.techId) : null;
    const techName = String(ing.techName || tech?.name || "").trim();
    const imageUrl = isUsableComicImageUrl(ing.artUrl)
      ? String(ing.artUrl)
      : hero?.image || "";
    const description = String(ing.howText || ing.title || tech?.summary || "").trim();
    middlePanels.push({
      id: `inv-${middlePanels.length + 1}`,
      index: panels.length + middlePanels.length + 1,
      role: "invention",
      span: "half",
      kicker: hero ? `ENTER ${hero.label.toUpperCase()}` : "LOCAL ACTION",
      // Names often are just the start of the how-text. One description line is enough.
      title: "",
      caption: clipText(description, 180) || "Put into action locally.",
      imageUrl,
      heroes: hero ? [hero] : [],
      techName,
      accent: hero?.accent || "#f59e0b",
      pending: false,
    });
  }

  if (isUsableComicImageUrl(st.challengerUrl)) {
    middlePanels.push({
      id: "challenger",
      index: panels.length + middlePanels.length + 1,
      role: "challenger",
      span: "half",
      kicker: "THE CHALLENGE",
      title: clipText(st.challengerAngle || "Hard Question", 60),
      caption:
        clipText(st.challengerCaption, 155) ||
        "The community stress-tested the plan under real pressure.",
      imageUrl: String(st.challengerUrl),
      heroes: [],
      techName: "",
      accent: "#f87171",
      pending: false,
    });
  }

  const allTechIds = [
    ...list.map((i) => i?.techId).filter(Boolean),
    ...((outcome?.techs || []).map((t) => t?.id || t).filter(Boolean)),
  ];
  const heroes = superheroesForTechIds(allTechIds);
  const climaxUrl = pickComicImageUrl(st.climaxUrl, outcome?.visionUrl, openingUrl, ALLIANCE_HERO_IMAGE);
  const climaxPending = Boolean(st.climaxPending);

  const climaxPanel = {
    id: "climax",
    index: panels.length + middlePanels.length + 1,
    role: "climax",
    span: "full",
    kicker: climaxKickerFor(outcome?.kind, outcome?.meta),
    title:
      [mission?.place, outcome?.year ? `Year ${outcome.year}` : ""]
        .filter(Boolean)
        .join(" · ") || "Final Vision",
    caption: climaxCaptionFor({ mission, outcome, wish }),
    imageUrl: climaxUrl,
    heroes,
    techName: "",
    accent: outcome?.kind === "win" ? "#34d399" : outcome?.kind === "collapse" ? "#f87171" : "#fbbf24",
    pending: climaxPending,
  };

  // Group middle panels into 2-column rows; promote an odd trailing panel to full width
  const rows = [{ kind: "full", panels: [panels[0]] }];
  for (let i = 0; i < middlePanels.length; i += 2) {
    const first = middlePanels[i];
    const second = middlePanels[i + 1];
    if (second) {
      rows.push({ kind: "pair", panels: [first, second] });
    } else {
      first.span = "full";
      rows.push({ kind: "full", panels: [first] });
    }
  }
  rows.push({ kind: "full", panels: [climaxPanel] });

  const allPanels = [panels[0], ...middlePanels, climaxPanel];
  const badge = outcomeBadgeFor(outcome?.kind, outcome?.meta);

  return {
    issueTitle: String(mission?.title || outcome?.inventionName || "Superhero Story").trim(),
    place: String(mission?.place || "").trim(),
    year: outcome?.year ?? null,
    outcomeKind: String(outcome?.kind || ""),
    outcomeBadge: badge,
    wish,
    heroes,
    techs: Array.isArray(outcome?.techs) ? outcome.techs : [],
    panels: allPanels,
    rows,
    climaxPending,
  };
}

function renderHeroPillsHtml(heroes) {
  if (!Array.isArray(heroes) || !heroes.length) return "";
  return `<div class="comic-hero-pills">${heroes
    .map(
      (h) =>
        `<span class="comic-hero-pill" style="--hero-accent:${escapeHtml(h.accent || "#fbbf24")}">` +
        `<span class="comic-hero-dot" aria-hidden="true"></span>${escapeHtml(h.label)}</span>`
    )
    .join("")}</div>`;
}

function renderComicPanelHtml(panel) {
  const spanClass = panel.span === "full" ? "comic-panel--full" : "comic-panel--half";
  const roleClass = `comic-panel--${escapeHtml(panel.role)}`;
  const pendingHtml = panel.pending
    ? `<div class="comic-climax-badge" role="status" aria-live="polite">Painting final climax…</div>`
    : "";
  const imgHtml = panel.imageUrl
    ? `<img class="comic-panel-img" src="${escapeHtml(panel.imageUrl)}" alt="${escapeHtml(panel.title || panel.caption || panel.kicker)}" loading="lazy" />`
    : `<div class="comic-panel-empty">No frame captured</div>`;
  const titleHtml = panel.title
    ? `<div class="comic-caption-title">${escapeHtml(panel.title)}</div>`
    : "";

  return `
    <article class="comic-panel ${spanClass} ${roleClass}${panel.pending ? " is-pending" : ""}">
      <div class="comic-panel-frame">
        ${imgHtml}
        <span class="comic-panel-num" aria-hidden="true">#${panel.index}</span>
        ${renderHeroPillsHtml(panel.heroes)}
        ${pendingHtml}
      </div>
      <div class="comic-caption-box">
        <div class="comic-caption-kicker">${escapeHtml(panel.kicker)}</div>
        ${titleHtml}
        <p class="comic-caption-text">${escapeHtml(panel.caption)}</p>
      </div>
    </article>
  `;
}

/**
 * Render the comic-book story strip markup for `#outcome-comic-strip`.
 * @param {ReturnType<typeof buildSuperheroComicStory>} story
 * @param {{ canNativeShare?: boolean }} [opts]
 * @returns {string}
 */
export function renderOutcomeComicHtml(story, { canNativeShare = false } = {}) {
  if (!story || !Array.isArray(story.rows)) return "";
  const meta = [story.place, story.year ? `Year ${story.year}` : ""].filter(Boolean).join(" · ");
  const wishHtml = story.wish
    ? `<div class="comic-wish-banner"><span class="comic-wish-label">THE WISH</span><span class="comic-wish-text">“${escapeHtml(story.wish)}”</span></div>`
    : "";
  const shareBtnHtml = canNativeShare
    ? `<button type="button" class="btn btn-secondary btn-sm" data-comic-action="share">Share</button>`
    : "";

  const rowsHtml = story.rows
    .map((row) => {
      const cls = row.kind === "pair" ? "comic-row comic-row--pair" : "comic-row comic-row--full";
      return `<div class="${cls}">${row.panels.map(renderComicPanelHtml).join("")}</div>`;
    })
    .join("");

  return `
    <div class="comic-masthead">
      <div class="comic-masthead-main">
        <div class="comic-masthead-kicker">ATOMS &amp; BITS ALLIANCE · ISSUE RECAP</div>
        <h2 class="comic-masthead-title">${escapeHtml(story.issueTitle)}</h2>
        ${meta ? `<p class="comic-masthead-meta">${escapeHtml(meta)}</p>` : ""}
      </div>
      <div class="comic-masthead-side">
        <span class="comic-verdict comic-verdict--${escapeHtml(story.outcomeBadge?.tone || "neutral")}">${escapeHtml(story.outcomeBadge?.label || "STORY")}</span>
        <div class="comic-actions">
          <button type="button" class="btn btn-primary btn-sm" data-comic-action="download">Download comic</button>
          <button type="button" class="btn btn-secondary btn-sm" data-comic-action="copy">Copy image</button>
          ${shareBtnHtml}
        </div>
      </div>
    </div>
    ${wishHtml}
    <div class="comic-grid">
      ${rowsHtml}
    </div>
  `;
}

/* —— Shareable 1080px Comic-Page PNG Renderer —— */

function absoluteComicAssetUrl(url) {
  const u = String(url || "").trim();
  if (!u || /^(data:|blob:|https?:)/i.test(u)) return u;
  try {
    if (typeof document !== "undefined" && document.baseURI) {
      return new URL(u, document.baseURI).href;
    }
  } catch {
    /* keep the original path */
  }
  return u;
}

function isCrossOriginComicUrl(url) {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    if (typeof location === "undefined") return true;
    return new URL(url, location.href).origin !== location.origin;
  } catch {
    return true;
  }
}

function decodedDocumentImage(url) {
  if (!url || typeof document === "undefined") return null;
  let nodes;
  try {
    nodes = document.querySelectorAll("img");
  } catch {
    return null;
  }
  for (const img of nodes) {
    if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) continue;
    const attr = img.getAttribute?.("src") || "";
    if (attr !== url) continue;
    if (/^https?:\/\//i.test(attr) && isCrossOriginComicUrl(attr)) continue;
    return img;
  }
  return null;
}

function loadComicImage(url) {
  const ready = decodedDocumentImage(url);
  if (ready) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const src = absoluteComicAssetUrl(url);
    if (!isUsableComicImageUrl(url) || !src || typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const succeed = () => {
      if (settled) return;
      if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) return;
      settled = true;
      resolve(img);
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      resolve(null);
    };
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) succeed();
      else fail();
    };
    img.onerror = fail;
    if (isCrossOriginComicUrl(src)) {
      try {
        img.crossOrigin = "anonymous";
      } catch {
        /* ignore */
      }
    }
    try {
      img.src = src;
    } catch {
      fail();
      return;
    }
    // A large data URL can report complete before its pixels exist. Resolving
    // empty there drops the frame; wait for decode instead.
    if (img.complete && img.naturalWidth > 0) {
      succeed();
      return;
    }
    // A quest still (assets/problems/*.jpg) is often not decoded in the same
    // turn. decode() can reject before onload; that must not drop the frame.
    if (typeof img.decode === "function") {
      img.decode().then(() => succeed()).catch(() => {});
    }
  });
}

async function loadFirstComicImage(urls) {
  for (const url of urls) {
    const img = await loadComicImage(url);
    if (img) return img;
  }
  return null;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Wrap caption text to `maxLines`. The last line keeps the words that did not
 * fit, even when an earlier word is repeated, then trims with an ellipsis.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} [maxLines]
 * @returns {string[]}
 */
export function measureWrappedLines(ctx, text, maxWidth, maxLines = 4) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(" ");
        // Trim remaining words to fit last line cleanly
        let last = rest;
        while (last.length > 4 && ctx.measureText(`${last}…`).width > maxWidth) {
          last = last.slice(0, -1).trimEnd();
        }
        lines.push(last === rest ? last : `${last}…`);
        return lines;
      }
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCoverImage(ctx, img, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const ir = (img.naturalWidth || img.width) / (img.naturalHeight || img.height || 1);
  const tr = w / h;
  let dw;
  let dh;
  let dx;
  let dy;
  if (ir > tr) {
    dh = h;
    dw = h * ir;
    dx = x - (dw - w) / 2;
    dy = y;
  } else {
    dw = w;
    dh = w / ir;
    dx = x;
    dy = y - (dh - h) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function measurePanelLayout(ctx, panel, w, imgH) {
  const boxPadX = 16;
  const innerW = w - boxPadX * 2;
  ctx.font = "700 18px system-ui, sans-serif";
  const titleLines = panel.title ? measureWrappedLines(ctx, panel.title, innerW, 2) : [];
  ctx.font = "500 17px system-ui, sans-serif";
  const captionLines = panel.caption ? measureWrappedLines(ctx, panel.caption, innerW, 4) : [];
  const kickerH = 22;
  const titleH = titleLines.length ? titleLines.length * 23 + 4 : 0;
  const captionH = captionLines.length ? captionLines.length * 22 + 2 : 0;
  const captionBoxH = 14 + kickerH + titleH + captionH + 12;
  return {
    w,
    imgH,
    captionBoxH,
    totalH: imgH + captionBoxH,
    titleLines,
    captionLines,
  };
}

function drawComicPanelCanvas(ctx, panel, img, x, y, layout) {
  const { w, imgH, captionBoxH, totalH, titleLines, captionLines } = layout;

  // Drop shadow & dark ink panel frame
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  roundRectPath(ctx, x + 5, y + 6, w, totalH, 10);
  ctx.fill();

  ctx.save();
  roundRectPath(ctx, x, y, w, totalH, 10);
  ctx.clip();

  // Artwork area
  ctx.fillStyle = "#141a2e";
  ctx.fillRect(x, y, w, imgH);
  if (img) {
    drawCoverImage(ctx, img, x, y, w, imgH);
  } else {
    ctx.fillStyle = "rgba(247, 240, 230, 0.45)";
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.fillText("No frame captured", x + 24, y + imgH / 2);
  }

  // Top-left panel # badge
  const numText = `#${panel.index}`;
  ctx.font = "800 15px system-ui, sans-serif";
  const numW = Math.ceil(ctx.measureText(numText).width) + 18;
  roundRectPath(ctx, x + 12, y + 12, numW, 28, 7);
  ctx.fillStyle = "#0b0d14";
  ctx.fill();
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#fde68a";
  ctx.fillText(numText, x + 21, y + 31);

  // Top-right hero pill(s)
  if (Array.isArray(panel.heroes) && panel.heroes.length) {
    let px = x + w - 12;
    const py = y + 12;
    for (let i = panel.heroes.length - 1; i >= 0; i--) {
      const hero = panel.heroes[i];
      ctx.font = "700 14px system-ui, sans-serif";
      const labelW = Math.ceil(ctx.measureText(hero.label).width);
      const pillW = labelW + 30;
      const pillX = px - pillW;
      if (pillX < x + numW + 24) break;
      roundRectPath(ctx, pillX, py, pillW, 28, 14);
      ctx.fillStyle = "rgba(11, 13, 20, 0.88)";
      ctx.fill();
      ctx.strokeStyle = hero.accent || "#fbbf24";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = hero.accent || "#fbbf24";
      ctx.beginPath();
      ctx.arc(pillX + 13, py + 14, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff4e6";
      ctx.fillText(hero.label, pillX + 22, py + 19);
      px = pillX - 6;
    }
  }

  // Yellow comic narrator caption box
  const cy = y + imgH;
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(x, cy, w, captionBoxH);
  ctx.fillStyle = "#0b0d14";
  ctx.fillRect(x, cy, w, 4);

  let textY = cy + 28;
  ctx.fillStyle = "#9a3412";
  ctx.font = "800 14px system-ui, sans-serif";
  ctx.fillText(String(panel.kicker || "").toUpperCase(), x + 16, textY);
  textY += 22;

  if (titleLines.length) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 18px system-ui, sans-serif";
    for (const line of titleLines) {
      ctx.fillText(line, x + 16, textY);
      textY += 23;
    }
    textY += 4;
  }

  ctx.fillStyle = "#1e293b";
  ctx.font = "500 17px system-ui, sans-serif";
  for (const line of captionLines) {
    ctx.fillText(line, x + 16, textY);
    textY += 22;
  }

  ctx.restore();

  // Outer comic ink border + subtle warm trim
  roundRectPath(ctx, x, y, w, totalH, 10);
  ctx.strokeStyle = "#0b0d14";
  ctx.lineWidth = 5;
  ctx.stroke();
  roundRectPath(ctx, x - 1, y - 1, w + 2, totalH + 2, 11);
  ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/**
 * Render a 1080px-wide classic comic-book page PNG of the session story.
 * @param {ReturnType<typeof buildSuperheroComicStory>} story
 * @returns {Promise<{ dataUrl: string, blob: Blob|null, width: number, height: number } | null>}
 */
export async function renderSuperheroComicPng(story) {
  if (!story || !Array.isArray(story.rows) || typeof document === "undefined") return null;

  const w = 1080;
  const padX = 56;
  const contentW = w - padX * 2;
  const colGap = 20;
  const rowGap = 24;
  const halfW = (contentW - colGap) / 2;
  const fullImgH = 510;
  const halfImgH = 268;

  // Load each panel, falling through to an earlier frame or the alliance still
  // when the preferred URL cannot be decoded (revoked blob, huge data URL).
  const openingUrl = story.panels.find((p) => p.role === "opening")?.imageUrl || "";
  const loadedEntries = await Promise.all(
    story.panels.map(async (panel) => {
      const urls = [panel.imageUrl, ...(panel.imageFallbacks || [])];
      if (panel.role === "climax") {
        if (openingUrl) urls.push(openingUrl);
        urls.push(ALLIANCE_HERO_IMAGE);
      }
      return [panel.id, await loadFirstComicImage(urls)];
    })
  );
  const imgMap = new Map(loadedEntries);

  // Measure layout using a tiny scratch 2D context
  const probe = document.createElement("canvas");
  probe.width = 16;
  probe.height = 16;
  const pCtx = probe.getContext("2d");
  if (!pCtx) return null;

  pCtx.font = "800 38px system-ui, sans-serif";
  const issueLines = measureWrappedLines(pCtx, story.issueTitle, contentW - 240, 2);
  pCtx.font = "500 20px system-ui, sans-serif";
  const wishLines = story.wish
    ? measureWrappedLines(pCtx, `THE WISH: “${story.wish}”`, contentW - 36, 2)
    : [];

  const rowLayouts = story.rows.map((row) => {
    if (row.kind === "pair") {
      const a = measurePanelLayout(pCtx, row.panels[0], halfW, halfImgH);
      const b = measurePanelLayout(pCtx, row.panels[1], halfW, halfImgH);
      const maxTotal = Math.max(a.totalH, b.totalH);
      a.captionBoxH += maxTotal - a.totalH;
      a.totalH = maxTotal;
      b.captionBoxH += maxTotal - b.totalH;
      b.totalH = maxTotal;
      return { kind: "pair", layouts: [a, b], height: maxTotal };
    }
    const single = measurePanelLayout(pCtx, row.panels[0], contentW, fullImgH);
    return { kind: "full", layouts: [single], height: single.totalH };
  });

  let totalH = 56; // top margin
  totalH += 34 + issueLines.length * 44 + 34; // masthead
  if (wishLines.length) {
    totalH += 20 + wishLines.length * 26 + 24;
  }
  totalH += 22;
  for (const rl of rowLayouts) {
    totalH += rl.height + rowGap;
  }
  if (story.heroes.length) {
    totalH += 64;
  }
  totalH += 88; // footer

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = Math.ceil(totalH);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, "#0b0d19");
  bg.addColorStop(0.5, "#11162a");
  bg.addColorStop(1, "#0b0d19");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, canvas.height);

  // Subtle comic accent glow
  ctx.fillStyle = "rgba(251, 191, 36, 0.08)";
  ctx.beginPath();
  ctx.arc(160, 120, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(56, 189, 248, 0.07)";
  ctx.beginPath();
  ctx.arc(920, canvas.height - 220, 260, 0, Math.PI * 2);
  ctx.fill();

  let y = 58;

  // Masthead
  ctx.fillStyle = "#fbbf24";
  ctx.font = "800 17px system-ui, sans-serif";
  ctx.fillText("FUTURE FORGE · SUPERHERO STORY", padX, y);

  // Outcome verdict stamp on top right
  const badgeText = story.outcomeBadge?.label || "STORY";
  ctx.font = "800 18px system-ui, sans-serif";
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 34;
  const badgeX = w - padX - badgeW;
  const badgeY = y - 16;
  const tone = story.outcomeBadge?.tone;
  const badgeBg =
    tone === "win"
      ? "rgba(52, 211, 153, 0.2)"
      : tone === "collapse"
        ? "rgba(248, 113, 113, 0.2)"
        : "rgba(251, 191, 36, 0.2)";
  const badgeStroke =
    tone === "win" ? "#34d399" : tone === "collapse" ? "#f87171" : "#fbbf24";
  roundRectPath(ctx, badgeX, badgeY, badgeW, 38, 10);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.strokeStyle = badgeStroke;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = "#fff4e6";
  ctx.fillText(badgeText, badgeX + 17, badgeY + 25);

  y += 42;
  ctx.fillStyle = "#fff4e6";
  ctx.font = "800 38px system-ui, sans-serif";
  for (const line of issueLines) {
    ctx.fillText(line, padX, y);
    y += 44;
  }

  const meta = [story.place, story.year ? `Year ${story.year}` : ""].filter(Boolean).join(" · ");
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 20px system-ui, sans-serif";
  if (meta) {
    ctx.fillText(meta, padX, y);
  }
  y += 28;

  // Optional Wish banner
  if (wishLines.length) {
    const wishBoxH = 18 + wishLines.length * 26 + 12;
    roundRectPath(ctx, padX, y, contentW, wishBoxH, 10);
    ctx.fillStyle = "rgba(254, 240, 138, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(253, 224, 71, 0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
    let wy = y + 32;
    ctx.fillStyle = "#fef08a";
    ctx.font = "600 19px system-ui, sans-serif";
    for (const line of wishLines) {
      ctx.fillText(line, padX + 18, wy);
      wy += 26;
    }
    y += wishBoxH + 22;
  } else {
    y += 14;
  }

  // Draw comic grid rows
  for (let i = 0; i < story.rows.length; i++) {
    const row = story.rows[i];
    const rl = rowLayouts[i];
    if (row.kind === "pair") {
      drawComicPanelCanvas(
        ctx,
        row.panels[0],
        imgMap.get(row.panels[0].id) || null,
        padX,
        y,
        rl.layouts[0]
      );
      drawComicPanelCanvas(
        ctx,
        row.panels[1],
        imgMap.get(row.panels[1].id) || null,
        padX + halfW + colGap,
        y,
        rl.layouts[1]
      );
    } else {
      drawComicPanelCanvas(
        ctx,
        row.panels[0],
        imgMap.get(row.panels[0].id) || null,
        padX,
        y,
        rl.layouts[0]
      );
    }
    y += rl.height + rowGap;
  }

  // Heroes roster bar
  if (story.heroes.length) {
    let hx = padX;
    for (const hero of story.heroes) {
      ctx.font = "700 17px system-ui, sans-serif";
      const tw = Math.ceil(ctx.measureText(hero.label).width);
      const pw = tw + 34;
      if (hx + pw > w - padX) break;
      roundRectPath(ctx, hx, y, pw, 36, 18);
      ctx.fillStyle = "rgba(22, 30, 52, 0.95)";
      ctx.fill();
      ctx.strokeStyle = hero.accent || "#fbbf24";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = hero.accent || "#fbbf24";
      ctx.beginPath();
      ctx.arc(hx + 15, y + 18, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff4e6";
      ctx.fillText(hero.label, hx + 26, y + 24);
      hx += pw + 10;
    }
    y += 58;
  }

  // Footer
  ctx.fillStyle = "rgba(247, 240, 230, 0.55)";
  ctx.font = "500 18px system-ui, sans-serif";
  ctx.fillText("Future Forge by Warmer Sun · warmersun.com", padX, y + 12);

  // Outer page frame
  roundRectPath(ctx, 20, 20, w - 40, canvas.height - 40, 18);
  ctx.strokeStyle = "rgba(253, 224, 71, 0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise((resolve) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((b) => resolve(b || null), "image/png");
    } else {
      resolve(null);
    }
  });
  return { dataUrl, blob, width: w, height: canvas.height };
}
