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

import { WORKSHOP_TOOL_VERSION } from "../workshop-tools.js";
import { WORKBENCH_FLOWS } from "./workbench-methods.js";

function clip(value, limit = 420) {
  return typeof value === "string" ? value.slice(0, limit) : "";
}

export function buildWorkshopToolSnapshot({
  runId,
  view,
  board,
  milestones,
  activity = [],
  uiExtra = {},
}) {
  const wb = view.workbench;
  const pending =
    view.wires.some((wire) => wire.pending) ||
    view.pathways.some((pw) => pw.scoring || pw.timingPending);
  const lanes =
    view.boardFlow === "problem-first"
      ? ["problem", "pathway", "use", "tech"]
      : ["tech", "use", "pathway", "problem"];
  const activeDialog = view.openChallenger
    ? "roadblock"
    : view.argumentModalOpen
      ? "argument"
      : wb.open && !(view.techModal.open && view.techModal.preview)
        ? "workbench"
        : view.techModal.open
          ? view.techModal.view === "detail"
            ? "tech-detail"
            : "tech-picker"
          : uiExtra.customUseOpen
            ? "custom-use"
            : null;

  const sections = {
    overview: {
      year: view.year,
      movesLeft: view.movesLeft,
      boardFlow: view.boardFlow,
      evaluationPending: pending,
      lanes,
      focusedTechId: view.focusedTechId,
      focusedPathwayId: view.focusedPathwayId,
      selectedUseCaseIds: view.selectedUseCaseIds,
      traceSelection: uiExtra.traceSelection || null,
      concernsSummoned: Boolean(board?.concernsSummoned),
      activeDialog,
      openTechDetail:
        view.techModal.open && view.techModal.view === "detail"
          ? {
              techId: view.techModal.techId || null,
              tab: view.techModal.tab || "capabilities",
              preview: Boolean(view.techModal.preview),
            }
          : null,
      openRoadblock: view.openChallenger
        ? {
            id: view.openChallenger.id,
            angle: view.openChallenger.angle || "",
            name: view.openChallenger.name || "",
            wireId: view.openChallenger.wireId || null,
            draft: clip(uiExtra.roadblockDraft || "", 400),
          }
        : null,
      editingPathwayId: uiExtra.editingPathwayId || null,
      editHowBuffer: uiExtra.editingPathwayId ? clip(uiExtra.editHowBuffer || "", 800) : "",
      workbench: {
        open: wb.open,
        flow: wb.flow,
        step: wb.step,
        method: wb.method,
        hmwLocked: wb.hmwLocked,
      },
    },
    tech: view.catalog.map((row) => ({
      id: row.id,
      name: row.name,
      world: row.world,
      onBoard: row.onBoard,
      recommended: row.recommended,
      dealtMilestones: Array.isArray(board?.techTracks?.[row.id]?.activeMilestoneIds)
        ? [...board.techTracks[row.id].activeMilestoneIds]
        : [],
      summary: clip(row.why, 200),
    })),
    milestones,
    use_cases: view.useCases.map((row) => ({
      id: row.id,
      title: row.title,
      techId: row.techId || null,
      milestoneId: row.milestoneId || null,
      year: row.milestoneYear,
      early: row.milestoneYear > view.year,
      origin: row.origin || "catalog",
      world: row.world || "bits",
      description: clip(row.blurb),
      selected: view.selectedUseCaseIds.includes(row.id),
    })),
    pathways: view.pathways.map((row) => ({
      id: row.id,
      title: row.title,
      how: clip(row.howText, 1200),
      customHow: clip(board?.pathways?.[row.id]?.customHow || "", 1200),
      timing: row.timingPending ? "pending" : row.timingLevel,
      timingReason: clip(row.timingReason),
      bridge: row.bridge,
      rdFactor: board?.pathways?.[row.id]?.rdBoost?.factor ?? null,
      convergences: (board?.pathways?.[row.id]?.convergences || []).map((c) => ({
        title: clip(c.title, 80),
        reason: clip(c.reason, 180),
      })),
      ingredientIds: row.ingredients.map((item) => item.id),
    })),
    ingredients: view.pathways.flatMap((row) =>
      row.ingredients.map((item) => ({
        id: item.id,
        pathwayId: row.id,
        title: item.title,
        techId: item.techId || null,
        techStatus: item.techStatus || (item.techId ? "committed" : "plain"),
        proposedTechId: item.proposedTechId || null,
        useCaseIds: item.useCaseIds || [],
        world: item.world,
        how: clip(item.howText, 1200),
        milestoneId: item.linkedMilestoneId || null,
        beyondForecasts: Boolean(item.beyondForecasts),
      }))
    ),
    crises: view.crises.map((row) => {
      const checking = view.wires.some((wire) => wire.crisisId === row.id && wire.pending);
      return {
        id: row.id,
        name: row.name,
        role: row.role,
        description: clip(row.description || row.blurb),
        pending: checking,
        pressure: checking ? null : row.level,
        goal: row.goal,
        lamp: checking ? null : row.lamp,
      };
    }),
    connections: view.wires.map((row) => ({
      id: row.id,
      pathwayId: row.pathwayId,
      crisisId: row.crisisId,
      pending: row.pending,
      early: row.state === "early",
      lamp: row.pending ? null : row.lamp,
      delta: row.pending ? null : row.delta,
      reason: row.pending ? "" : clip(row.reason),
    })),
    rules: view.rules.map((row, index) => ({
      id: row?.id || `rule-${index + 1}`,
      text: clip(
        typeof row === "string" ? row : row?.body || row?.text || row?.description || row?.label
      ),
    })),
    roadblocks: Object.values(board.challengers || {}).map((row) => ({
      id: row.id,
      wireId: row.wireId,
      angle: row.angle,
      question: clip(row.question),
      speech: clip(row.speech),
      answer: clip(row.playerAnswer),
      lamp: row.answerPending ? null : row.lamp,
      pending: Boolean(row.answerPending),
    })),
    workbench: {
      open: wb.open,
      flow: wb.flow,
      step: wb.step,
      method: wb.method,
      busy: wb.busy,
      flows: WORKBENCH_FLOWS.map(({ id, label, steps }) => ({ id, label, steps })),
      fields: {
        discovery: wb.discoveryInput,
        hmw: wb.hmwBrief,
        idea: wb.draftText,
        idea_title: wb.draftTitle,
      },
      hmwLocked: wb.hmwLocked,
      sitLens: wb.sitLens,
      scamperLetters: wb.scamperLetters,
      targetPathwayId: wb.targetPathwayId,
      remixSeed: wb.remixSeed
        ? {
            kind: wb.remixSeed.kind,
            id: wb.remixSeed.id,
            title: wb.remixSeed.title,
            how: clip(wb.remixSeed.howText),
            world: wb.remixSeed.world,
          }
        : null,
      sitLenses: wb.sitLenses.map(({ id, label, hint }) => ({ id, label, hint })),
      scamperLenses: wb.scamperLenses.map(({ id, label, hint }) => ({ id, label, hint })),
    },
    clues: wb.discoveryClues.map(({ id, kind, title, detail, selected }) => ({
      id,
      kind,
      title,
      detail: clip(detail),
      selected,
    })),
    hmw_candidates: wb.hmwCandidates.map(({ id, howText }) => ({ id, text: clip(howText) })),
    ideas: wb.ideas.map((row) => ({
      id: row.id,
      title: row.title,
      how: clip(row.howText, 1200),
      techId: row.techId || null,
      techStatus: row.techStatus || (row.techId ? "committed" : "plain"),
      useCaseIds: row.useCaseIds || [],
      world: row.world || "bits",
      staged: row.staged,
      cost: row.mintCostLabel,
      earlyYear: row.earlyForecast,
    })),
    remix_seeds: wb.seedChoices.map(({ key, label }) => ({ id: key, label })),
    activity: Array.isArray(activity)
      ? activity.slice(-12).map((row) => ({
          seq: Number(row.seq) || 0,
          summary: clip(row.summary, 180),
        }))
      : [],
  };
  return { version: WORKSHOP_TOOL_VERSION, runId, sections };
}
