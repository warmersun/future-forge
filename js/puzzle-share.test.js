import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puzzleSnapshot, wrapText, puzzleBriefBlocks, puzzleDeltaColor, puzzleMeter, puzzleHasPendingEvaluation, renderPuzzleBoard } from './puzzle-share.js';
import { seedCrisisBoard } from './board/board-state.js';
import { createPathway, addTechTrack, pathwayContentFingerprint, plugWire } from './board/pathway-model.js';

function fixture() {
  const mission = { title: 'The next move', briefMd: '## Your job\n\nKeep the town dry.', pressure: { Floods: 3 }, pressureDesc: { Floods: 'Water enters homes.' }, winMax: { Floods: 1 } };
  const made = createPathway(seedCrisisBoard(mission), {
    techId: 'ai', title: 'Flood forecast', howText: 'Forecast the crest and warn households.', timingPct: 95, timingLevel: 'green',
  });
  const { board } = plugWire(made.board, made.pathwayId, 'crisis-local');
  const pathway = board.pathways[made.pathwayId];
  const idea = pathway.ingredients[0];
  const fp = pathwayContentFingerprint(pathway, board);
  board.pathwayImpacts[fp] = { pending: false, crisisDelta: { local: -2 }, crisisReasons: { local: 'Warnings give households time to move their belongings. '.repeat(20) } };
  return { mission, board, pathway, idea, pressure: { Floods: 1 }, year: 2030, turn: 2 };
}

test('snapshot preserves committed board entries, live pressure, targets, full rationale and matching pathway', () => {
  const source = fixture(), before = JSON.stringify(source);
  const snap = puzzleSnapshot(source);
  assert.equal(snap.tiles.length, 2);
  assert.equal(snap.tiles.every(t => t.onBoard && !('q' in t)), true);
  assert.equal(snap.crises[0].value, 1);
  assert.equal(snap.crises[0].goal, 1);
  assert.equal(snap.crises[0].description, 'Water enters homes.');
  assert.equal(snap.crises[0].scores[0].delta, -2);
  assert.equal(snap.crises[0].scores[0].label, 'ai');
  assert.equal(snap.paths[0].label, 'ai');
  assert.ok(snap.crises[0].scores[0].reason.length > 500);
  assert.equal(snap.paths[0].howText, 'Forecast the crest and warn households.');
  assert.match(snap.briefing, /Keep the town dry/);
  assert.equal(JSON.stringify(source), before);
});

test('pending scores do not export stale rationale or relief', () => {
  const source = fixture();
  Object.values(source.board.pathwayImpacts)[0].pending = true;
  const row = puzzleSnapshot(source).crises[0].scores[0];
  assert.equal(row.pending, true);
  assert.equal(row.reason, '');
  assert.equal(row.delta, 0);
});

test('multi-emTech labels match between pathway descriptions and crisis scores', () => {
  const source = fixture();
  source.pathway.ingredients.push({ id: 'second', techId: 'computing', title: 'Forecast alerts', howText: 'Send alerts.', timingPct: 95 });
  const snap = puzzleSnapshot(source);
  assert.equal(snap.paths.length, 1);
  assert.equal(snap.paths[0].label, 'ai · computing');
  assert.equal(snap.crises[0].scores[0].label, snap.paths[0].label);
});

test('pathway descriptions fall back to member inventions when no combined essay exists', () => {
  const source = fixture();
  source.idea.howText = 'Sensors warn households before the crest arrives.';
  assert.equal(puzzleSnapshot(source).paths[0].howText, source.idea.howText);
});

test('empty position and absent meter values remain explicit', () => {
  assert.deepEqual(puzzleSnapshot({}).tiles, []);
  const source = fixture();
  source.pressure = {};
  assert.equal(puzzleSnapshot(source).crises[0].value, null);
});

test('wrapping preserves paragraphs and splits long tokens without truncation', () => {
  const ctx = { measureText: text => ({ width: text.length }) };
  const lines = wrapText(ctx, 'A short line\n\nabcdefghijklmnop', 7);
  assert.ok(lines.every(line => line.length <= 7));
  assert.ok(lines.includes(''));
  assert.equal(lines.join('').replaceAll(' ', ''), 'Ashortlineabcdefghijklmnop');
});

test('render snapshot retains artwork and timing and cannot follow later board edits', () => {
  const source = fixture();
  source.idea.artUrl = '/tile.png';
  source.idea.timingPct = 85;
  const snap = puzzleSnapshot(source);
  source.idea.timingPct = 9;
  source.idea.artUrl = '/changed.png';
  assert.ok(Object.values(snap.renderBoard.pathways)[0]);
  assert.equal(snap.renderBoard.tiles[source.idea.id].artUrl, '/tile.png');
  assert.equal(snap.renderBoard.tiles[source.idea.id].feasibilityPct, 85);
});

test('title light follows coverage, bonds and timing, including all three colors', () => {
  const source = fixture();
  const crisis = source.board.crises['crisis-local'];
  const idea = source.idea;
  crisis.lamp = 'green';
  idea.timingPct = 95;
  assert.deepEqual(puzzleSnapshot(source).evaluation, { level: 'green', pending: false });
  crisis.lamp = 'yellow';
  assert.equal(puzzleSnapshot(source).evaluation.level, 'yellow');
  crisis.lamp = 'red';
  assert.equal(puzzleSnapshot(source).evaluation.level, 'red');
  crisis.lamp = 'green';
  idea.timingPct = 10;
  idea.timingLevel = "red";
  assert.equal(puzzleSnapshot(source).evaluation.level, 'red');
  idea.timingPct = 95;
  source.board.wires = {};
  assert.equal(puzzleSnapshot(source).evaluation.level, 'red');
});

test('pending title light matches the app last settled color', () => {
  const source = fixture();
  source.idea.timingPending = true;
  source.lastFeasibilityLightLevel = 'green';
  assert.deepEqual(puzzleSnapshot(source).evaluation, { level: 'green', pending: true });
});

test('briefing preserves heading, paragraph and list structure', () => {
  assert.deepEqual(puzzleBriefBlocks('## The place\n\nA **busy** town.\n\n## Your job\n\n- Keep homes dry.\n- Protect jobs.'), [
    { type: 'heading', text: 'The place' }, { type: 'paragraph', text: 'A busy town.' },
    { type: 'heading', text: 'Your job' }, { type: 'bullet', text: 'Keep homes dry.' },
    { type: 'bullet', text: 'Protect jobs.' },
  ]);
});

test('crisis dots use HUD thresholds, including absent or non-default goals', () => {
  assert.deepEqual(puzzleMeter(1, null), { value: 1, color: '#6ee7b7' });
  assert.equal(puzzleMeter(1, 0).color, '#fbbf24');
  assert.equal(puzzleMeter(4, 1).color, '#f87171');
  assert.equal(puzzleMeter(4, 4).color, '#6ee7b7');
  assert.equal(puzzleMeter(8, 1).value, 5);
  assert.equal(puzzleMeter(null, 1).value, null);
});

test('delta colors distinguish easing, zero, worsening and pending', () => {
  assert.equal(puzzleDeltaColor(-1), '#6ee7b7');
  assert.equal(puzzleDeltaColor(0), '#edf3f6');
  assert.equal(puzzleDeltaColor(1), '#f87171');
  assert.equal(puzzleDeltaColor(-1, true), '#a8bac7');
});

test('share gating waits for live scores and tile work, but not empty boards or obsolete scores', () => {
  assert.equal(puzzleHasPendingEvaluation(null), false);
  const source = fixture();
  assert.equal(puzzleHasPendingEvaluation(source.board), false);
  const impact = Object.values(source.board.pathwayImpacts)[0];
  impact.pending = true;
  assert.equal(puzzleHasPendingEvaluation(source.board), true);
  impact.pending = false;
  impact.concernsPending = true;
  assert.equal(puzzleHasPendingEvaluation(source.board), true);
  impact.concernsPending = false;
  source.board.pathwayImpacts.obsolete = { pending: true };
  assert.equal(puzzleHasPendingEvaluation(source.board), false);
  source.idea.timingPending = true;
  assert.equal(puzzleHasPendingEvaluation(source.board), true);
});

test('renderPuzzleBoard draws direct Lane 1 Tech -> Lane 3 Pathway wire when Lane 2 is bypassed', async (t) => {
  const prevDoc = globalThis.document;
  const prevImage = globalThis.Image;
  const moves = [];
  const curves = [];
  t.after(() => {
    globalThis.document = prevDoc;
    globalThis.Image = prevImage;
  });
  globalThis.Image = class {
    set src(_v) { queueMicrotask(() => this.onload?.()); }
  };
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      toDataURL: () => 'data:image/png;base64,AA==',
      getContext: () => ({
        font: '',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        textBaseline: 'top',
        measureText: (txt) => ({ width: String(txt || '').length * 8 }),
        fillRect() {},
        fillText() {},
        beginPath() {},
        moveTo(x, y) { moves.push([x, y]); },
        lineTo() {},
        quadraticCurveTo() {},
        bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2) {
          curves.push({ from: moves.at(-1), to: [x2, y2] });
        },
        arc() {},
        closePath() {},
        fill() {},
        stroke() {},
        save() {},
        restore() {},
        setLineDash() {},
      }),
    }),
  };

  const source = fixture();
  source.board = addTechTrack(source.board, 'ai');
  const snap = puzzleSnapshot(source);
  assert.deepEqual(snap.renderBoard.useCases, {});
  await renderPuzzleBoard(snap);

  // Lane 1 right edge = 28 + 16 + (426 - 32) = 438; Lane 3 left edge = 28 + 2*(426+52) + 16 = 1000
  assert.ok(
    curves.some((c) => c.from?.[0] === 438 && c.to?.[0] === 1000),
    `expected direct Lane 1 -> Lane 3 curve, got ${JSON.stringify(curves)}`
  );
});
