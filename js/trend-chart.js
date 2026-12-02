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
 * Chart.js config + mount helpers for capability-trend Wait charts.
 * Expects window.Chart (UMD) when mounting; buildTrendChartConfig is DOM-free.
 */

import { sampleCurve, valueAtYear } from "./capability-trend.js";

let _annotationRegistered = false;

/**
 * Best-effort register annotation plugin if present as UMD global.
 * chartjs-plugin-annotation.min.js auto-registers when Chart is already loaded.
 */
export function ensureChartPlugins() {
  if (typeof globalThis === "undefined") return;
  const Chart = globalThis.Chart;
  if (!Chart || _annotationRegistered) return;
  const plugin =
    globalThis.ChartAnnotation ||
    globalThis["chartjs-plugin-annotation"] ||
    null;
  if (plugin && typeof Chart.register === "function") {
    try {
      Chart.register(plugin);
    } catch {
      /* already registered */
    }
  }
  _annotationRegistered = true;
}

/**
 * @param {object} [css]
 */
function defaultCss(css = {}) {
  return {
    text: css.text || "#e2e8f0",
    textMute: css.textMute || "#94a3b8",
    accent: css.accent || "#38bdf8",
    accent2: css.accent2 || "#a78bfa",
    warn: css.warn || "#fbbf24",
    grid: css.grid || "rgba(148, 163, 184, 0.18)",
    reached: css.reached || "#34d399",
    predicted: css.predicted || "#fbbf24",
    nowLine: css.nowLine || "rgba(56, 189, 248, 0.85)",
    nextLine: css.nextLine || "rgba(251, 191, 36, 0.85)",
  };
}

/**
 * Format a capability value for tooltips / labels.
 * @param {number} v
 * @param {string} [unit]
 */
export function formatTrendValue(v, unit = "") {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  let s;
  if (Math.abs(n) >= 1e6 || (Math.abs(n) > 0 && Math.abs(n) < 0.01)) {
    s = n.toExponential(2);
  } else if (Math.abs(n) >= 100) {
    s = Math.round(n).toLocaleString("en-US");
  } else {
    s = Number(n.toPrecision(3)).toString();
  }
  return unit ? `${s} ${unit}` : s;
}

/** Return the modeled value only when the year is in the authored domain. */
export function trendValueInDomain(trend, year) {
  if (year == null || year === "") return null;
  const y = Number(year);
  const start = Number(trend?.domain?.start);
  const end = Number(trend?.domain?.end);
  if (trend?.domain?.start == null || trend?.domain?.end == null ||
      !Number.isFinite(y) || !Number.isFinite(start) || !Number.isFinite(end) ||
      end <= start || y < start || y > end) return null;
  return valueAtYear(trend, y);
}

/**
 * Pure Chart.js config builder (no canvas required).
 * @param {object} trend normalized capability trend
 * @param {{yearNow?: number, yearNext?: number, spotlight?: boolean,
 *   css?: object, curveSteps?: number, nowLabel?: string, dashedModel?: boolean,
 *   displayMin?: number, displayMax?: number, explorerTicks?: boolean,
 *   onLayout?: (chart: object) => void}} [opts]
 * onLayout receives the chart after each layout, including resize layouts;
 * use chart.scales.x and chart.chartArea for external rail alignment.
 */
export function buildTrendChartConfig(trend, opts = {}) {
  if (!trend || trend.hasCurve === false || !trend.compounding || !trend.anchor) {
    return null;
  }
  const css = defaultCss(opts.css);
  const yearNow = Number(opts.yearNow);
  const yearNext = Number(opts.yearNext);
  const unit = String(trend?.unit || "");
  const domainStart = Number(trend?.domain?.start);
  const domainEnd = Number(trend?.domain?.end);
  const compact = Boolean(opts.compact);
  const playable = Array.isArray(opts.playableMilestones) ? opts.playableMilestones : [];
  const playableYears = playable.map((m) => Number(m.year)).filter(Number.isFinite);
  const effMax =
    opts.displayMax != null && Number.isFinite(Number(opts.displayMax))
      ? Number(opts.displayMax)
      : Number.isFinite(domainEnd)
        ? Math.max(domainEnd, ...(playableYears.length ? playableYears : [domainEnd]), Number.isFinite(yearNow) ? yearNow + 1 : domainEnd)
        : undefined;

  const curve = sampleCurve(trend, opts.curveSteps ?? 40).map((p) => ({
    x: p.x,
    y: p.y,
  }));
  // If playable forecasts extend slightly past domainEnd, add a dashed continuation tail
  const extraTail = [];
  if (Number.isFinite(domainEnd) && Number.isFinite(effMax) && effMax > domainEnd && curve.length) {
    const endVal = valueAtYear(trend, effMax);
    if (Number.isFinite(endVal) && endVal > 0) {
      extraTail.push(curve.at(-1), { x: effMax, y: endVal });
    }
  }

  const reached = (trend?.milestones || [])
    .filter((m) => m.status === "reached")
    .map((m) => ({
      x: m.year,
      y: m.value,
      label: m.label,
      status: m.status,
      date: m.date,
    }));
  const predicted = (trend?.milestones || [])
    .filter((m) => m.status === "predicted")
    .map((m) => ({
      x: m.year,
      y: m.value,
      label: m.label,
      status: m.status,
      date: m.date,
    }));

  const playableReached = [];
  const playableForecast = [];
  for (const pm of playable) {
    const py = Number(pm.year);
    if (!Number.isFinite(py)) continue;
    const val = Number.isFinite(Number(pm.value)) && Number(pm.value) > 0
      ? Number(pm.value)
      : valueAtYear(trend, py);
    if (!Number.isFinite(val) || val <= 0) continue;
    const ucTitles = Array.isArray(pm.useCases)
      ? pm.useCases.map((u) => u?.title).filter(Boolean)
      : [];
    const pt = {
      x: py,
      y: val,
      label: pm.label || `${py} milestone`,
      status: pm.status === "reached" ? "reached" : "predicted",
      date: String(py),
      milestoneId: pm.id,
      dealt: Boolean(pm.dealt),
      early: Number.isFinite(yearNow) && py > yearNow,
      useCount: Array.isArray(pm.useCases) ? pm.useCases.length : 0,
      ucTitles,
    };
    if (pt.status === "reached") playableReached.push(pt);
    else playableForecast.push(pt);
  }

  /** @type {Record<string, object>} */
  const annotations = {};
  if (Number.isFinite(yearNow)) {
    annotations.nowLine = {
      type: "line",
      xMin: yearNow,
      xMax: yearNow,
      borderColor: css.nowLine,
      borderWidth: 2,
      borderDash: [4, 3],
      label: {
        display: true,
        content: opts.nowLabel ?? "now",
        position: "start",
        backgroundColor: "rgba(2, 6, 14, 0.75)",
        color: css.text,
        font: { size: 10 },
      },
    };
  }
  if (Number.isFinite(yearNext) && yearNext !== yearNow) {
    annotations.nextLine = {
      type: "line",
      xMin: yearNext,
      xMax: yearNext,
      borderColor: css.nextLine,
      borderWidth: 2,
      borderDash: [2, 2],
      label: {
        display: true,
        content: "after Wait",
        position: "end",
        backgroundColor: "rgba(2, 6, 14, 0.75)",
        color: css.warn,
        font: { size: 10 },
      },
    };
  }
  const neededVal = Number(opts.neededThreshold?.value);
  if (Number.isFinite(neededVal) && neededVal > 0) {
    annotations.neededLine = {
      type: "line",
      yMin: neededVal,
      yMax: neededVal,
      borderColor: css.neededLine || "rgba(244, 114, 182, 0.92)",
      borderWidth: 2,
      borderDash: [6, 4],
      label: {
        display: true,
        content: opts.neededThreshold?.label || "🎯 Needed capability",
        position: "end",
        backgroundColor: "rgba(2, 6, 14, 0.84)",
        color: "#fbcfe8",
        font: { size: 10 },
      },
    };
  }

  const lineColor = opts.spotlight ? css.warn : css.accent;

  const datasets = [
    {
      type: "line",
      label: opts.dashedModel ? "Trend model" : "Trend",
      data: curve,
      borderColor: lineColor,
      backgroundColor: "transparent",
      borderWidth: 2,
      ...(opts.dashedModel ? { borderDash: [6, 4] } : {}),
      pointRadius: 0,
      pointHoverRadius: 0,
      tension: 0,
      order: 4,
    },
    {
      type: "scatter",
      label: "Reached",
      data: reached,
      backgroundColor: playable.length ? "rgba(52, 211, 153, 0.55)" : css.reached,
      borderColor: playable.length ? "rgba(52, 211, 153, 0.8)" : css.reached,
      pointRadius: playable.length ? 3 : 5,
      pointHoverRadius: playable.length ? 5 : 7,
      order: 3,
    },
    {
      type: "scatter",
      label: "Predicted",
      data: predicted,
      backgroundColor: "transparent",
      borderColor: css.predicted,
      borderWidth: 2,
      pointRadius: playable.length ? 3.5 : 5,
      pointHoverRadius: playable.length ? 5.5 : 7,
      order: 3,
    },
  ];

  if (extraTail.length) {
    datasets.push({
      type: "line",
      label: "Forecast curve",
      data: extraTail,
      borderColor: css.predicted,
      backgroundColor: "transparent",
      borderWidth: 1.8,
      borderDash: [5, 4],
      pointRadius: 0,
      pointHoverRadius: 0,
      order: 4,
    });
  }
  if (playableReached.length) {
    datasets.push({
      type: "scatter",
      label: "Playable reached",
      data: playableReached,
      backgroundColor: css.reached,
      borderColor: (ctx) => (ctx.raw?.dealt ? "#ffffff" : "#0c1220"),
      borderWidth: (ctx) => (ctx.raw?.dealt ? 2.5 : 1.8),
      pointRadius: (ctx) => (ctx.raw?.dealt ? 7.5 : 6.5),
      pointHoverRadius: 9,
      order: 1,
    });
  }
  if (playableForecast.length) {
    datasets.push({
      type: "scatter",
      label: "Playable forecast",
      data: playableForecast,
      backgroundColor: "#0c1220",
      borderColor: (ctx) => (ctx.raw?.early && ctx.raw?.dealt ? "#fb7185" : css.predicted),
      borderWidth: 2.5,
      pointRadius: (ctx) => (ctx.raw?.dealt ? 7.5 : 6.5),
      pointHoverRadius: 9,
      order: 1,
    });
  }

  return {
    type: "scatter",
    ...(typeof opts.onLayout === "function" ? {
      plugins: [{ id: "trendChartLayout", afterLayout(chart) { opts.onLayout(chart); } }],
    } : {}),
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "nearest", intersect: true },
      ...(typeof opts.onClickMilestone === "function"
        ? {
            onClick(_evt, elements, chart) {
              const hit = elements.find((el) => {
                const raw = chart?.data?.datasets?.[el.datasetIndex]?.data?.[el.index];
                return Boolean(raw?.milestoneId);
              });
              if (hit) {
                const raw = chart.data.datasets[hit.datasetIndex].data[hit.index];
                opts.onClickMilestone(raw.milestoneId);
              }
            },
            onHover(_evt, elements, chart) {
              const canvas = chart?.canvas;
              if (!canvas) return;
              const clickable = elements.some((el) => {
                const raw = chart?.data?.datasets?.[el.datasetIndex]?.data?.[el.index];
                return Boolean(raw?.milestoneId);
              });
              canvas.style.cursor = clickable ? "pointer" : "default";
            },
          }
        : {}),
      plugins: {
        legend: { display: false },
        title: { display: false },
        tooltip: {
          filter(item) {
            // Hide dense curve points; keep milestone scatters
            return item.datasetIndex !== 0 && item.dataset?.label !== "Forecast curve";
          },
          callbacks: {
            title(items) {
              const raw = items[0]?.raw;
              if (raw?.label) return raw.label;
              return "";
            },
            label(item) {
              const raw = item.raw || {};
              if (raw.milestoneId) {
                const state = raw.early
                  ? `Forecast · Too early (~${raw.x})`
                  : raw.status === "predicted"
                    ? `Forecast · In play (~${raw.x})`
                    : `Reached (${raw.x})`;
                const titles = Array.isArray(raw.ucTitles) ? raw.ucTitles : [];
                if (titles.length) {
                  return `${state} · Unlocks: ${titles.join(", ")} · Click to inspect`;
                }
                const count = raw.useCount || 0;
                return count
                  ? `${state} · ${count} ${count === 1 ? "use case" : "use cases"} · Click to inspect`
                  : state;
              }
              const bits = [
                formatTrendValue(raw.y ?? item.parsed?.y, unit),
                raw.status ? String(raw.status) : "",
                raw.date ? String(raw.date) : "",
              ].filter(Boolean);
              return bits.join(" · ");
            },
          },
        },
        annotation: {
          annotations,
        },
      },
      scales: {
        x: {
          type: "linear",
          min: opts.displayMin != null && Number.isFinite(Number(opts.displayMin))
            ? Number(opts.displayMin) : Number.isFinite(domainStart) ? domainStart : undefined,
          max: effMax,
          title: {
            display: !compact,
            text: "Year",
            color: css.textMute,
          },
          ticks: {
            color: css.textMute,
            maxTicksLimit: compact ? 5 : undefined,
            font: compact ? { size: 10 } : undefined,
            callback(v) {
              return Number.isInteger(v) ? String(v) : "";
            },
          },
          grid: { color: css.grid },
        },
        y: {
          type: "logarithmic",
          title: {
            display: !compact,
            text: unit || "Capability",
            color: css.textMute,
          },
          ticks: {
            color: css.textMute,
            font: compact ? { size: 10 } : undefined,
            callback(v) {
              const n = Number(v);
              if (!Number.isFinite(n) || n <= 0) return "";
              if (opts.explorerTicks) return String(Number(n.toPrecision(12)));
              // Show decade ticks roughly
              const log10 = Math.log10(n);
              if (Math.abs(log10 - Math.round(log10)) > 0.001) return "";
              return formatTrendValue(n);
            },
          },
          grid: { color: css.grid },
        },
      },
    },
  };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} trend
 * @param {object} [opts]
 * @returns {object|null} Chart instance or null if Chart.js missing
 */
export function mountTrendChart(canvas, trend, opts = {}) {
  ensureChartPlugins();
  const Chart = typeof globalThis !== "undefined" ? globalThis.Chart : null;
  if (!Chart || !canvas) return null;
  const config = buildTrendChartConfig(trend, opts);
  if (!config) return null;
  return new Chart(canvas, config);
}

/**
 * @param {object|null|undefined} chart
 */
export function destroyTrendChart(chart) {
  if (chart && typeof chart.destroy === "function") {
    try {
      chart.destroy();
    } catch {
      /* ignore */
    }
  }
}
