import test from 'node:test';
import assert from 'node:assert/strict';
import { STAMPS, placeStamp, stampPreview } from '../src/stamps.js';
import { createStage, StageEditor, TILE, validateStage } from '../src/stage.js';
import { GameEngine } from '../src/engine.js';
import { decodeStage, encodeStage } from '../src/share.js';
import { editSelection } from '../src/selection.js';

const anchor = { x: 9, y: 11 };

test('each set is previewed without mutations and placed in a single undoable edit', () => {
  for (const template of Object.values(STAMPS)) {
    const initial = createStage();
    const editor = new StageEditor(initial);
    const { parts, target, error } = stampPreview(editor.stage, template, anchor);
    assert.equal(error, '');
    assert.equal(target.x + Math.floor(target.width / 2), anchor.x);
    assert.equal(target.y + target.height - 1, anchor.y);
    assert.deepEqual(editor.stage, initial);
    assert.equal(editor.undoStack.length, 0);
    assert.equal(placeStamp(editor, template, anchor), '');
    const next = structuredClone(editor.stage);
    assert.deepEqual(next.objects.slice(initial.objects.length), parts);
    assert.deepEqual(decodeStage(encodeStage(next)), next);
    assert.equal(editor.undoStack.length, 1);
    editor.undo();
    assert.deepEqual(editor.stage, initial);
    editor.redo();
    assert.deepEqual(editor.stage, next);
    const { x, y } = parts[0];
    assert.ok(editor.place('erase', x, y));
    assert.equal(editor.stage.objects.length, next.objects.length - 1);
  }
});

test('outside, occupied, start and goal placements reject the entire set without consuming redo', () => {
  const editor = new StageEditor(createStage());
  editor.place('coin', 8, 10);
  editor.place('coin', 30, 10);
  editor.undo();
  const before = structuredClone(editor.stage);
  const arc = STAMPS['stamp-arc'];
  for (const p of [
    { x: 1, y: 11 },
    { x: 78, y: 11 },
    { x: 4, y: 1 },
    { x: 5, y: 14 },
    { x: 4, y: 11 },
    { x: 22, y: 11 },
    { x: 9, y: 11 },
    { x: 7, y: 12 },
  ]) {
    const error = stampPreview(editor.stage, arc, p).error;
    assert.ok(error);
    assert.equal(placeStamp(editor, arc, p), error);
    assert.deepEqual(editor.stage, before);
    assert.equal(editor.undoStack.length, 1);
    assert.equal(editor.redoStack.length, 1);
  }
});

test('a portal pair preserves the prior automatic cycle and can be moved with its partner', () => {
  const editor = new StageEditor(createStage());
  editor.place('warp', 4, 11);
  editor.place('warp', 5, 11);
  const before = structuredClone(editor.stage);
  const pair = STAMPS['stamp-warp'];
  const warps = () => editor.stage.objects.filter((o) => o.type === 'warp');
  const routes = () => warps().map((o) => o.props.target);
  assert.equal(placeStamp(editor, pair, anchor), '');
  assert.deepEqual(routes(), ['', '4,11', '11,11', '7,11']);
  editor.undo();
  assert.deepEqual(editor.stage, before);
  editor.redo();
  assert.equal(editSelection(editor, { x: 7, y: 11, width: 5, height: 1 }, 'move', { x: 8, y: 10 }), '');
  assert.deepEqual(routes(), ['', '4,11', '12,10', '8,10']);
  assert.equal(placeStamp(editor, pair, { x: 18, y: 11 }), '');
  assert.deepEqual(routes(), ['', '4,11', '12,10', '8,10', '20,11', '16,11']);
  validateStage(editor.stage);
});

test('a new pair preserves fallback routes after deleting warp destinations', () => {
  const editor = new StageEditor(createStage());
  for (const x of [4, 5, 7, 15]) editor.place('warp', x, 11);
  const portals = editor.stage.objects.filter((o) => o.type === 'warp');
  portals[0].props.target = '7,11';
  portals[1].props.target = '15,11';
  editor.place('erase', 7, 11);
  editor.place('erase', 15, 11);
  const before = structuredClone(editor.stage);
  function routes() {
    const game = new GameEngine(editor.stage);
    return game.warps.map((portal) => {
      game.warpCooldown = 0;
      assert.ok(game.useWarp(portal));
      return game.warpLockKey;
    });
  }
  assert.deepEqual(routes(), ['5,11', '4,11']);
  // One end reuses a deleted destination, and the other follows the last warp.
  assert.equal(placeStamp(editor, STAMPS['stamp-warp'], anchor), '');
  assert.deepEqual(routes(), ['5,11', '4,11', '11,11', '7,11']);
  editor.undo();
  assert.deepEqual(editor.stage, before);
  editor.redo();
  assert.deepEqual(routes(), ['5,11', '4,11', '11,11', '7,11']);
});

// Drive the actual player across an otherwise plain floor. Every set must be
// passable and all of its coins collectible without editing individual tiles.
test('all nine sets work on flat ground and allow an all-coin no-miss clear', () => {
  assert.equal(Object.keys(STAMPS).length, 9);
  for (const [id, template] of Object.entries(STAMPS)) {
    const editor = new StageEditor(createStage());
    assert.equal(placeStamp(editor, template, anchor), '');
    const game = new GameEngine(editor.stage);
    const jumps =
      {
        'stamp-arc': [7.55],
        'stamp-stairs': [7.05, 9.6],
        'stamp-bridge': [6.2],
        'stamp-crate': [8.8],
      }[id] ?? [];
    let release = 0;
    for (let frame = 0; frame < 900 && !game.clear; frame++) {
      const center = (game.player.x + game.player.w / 2) / TILE;
      const jump = jumps.length > 0 && center >= jumps[0];
      if (jump) {
        jumps.shift();
        release = frame + 39;
      }
      game.step(1 / 120, { left: false, right: true, jump, jumpHeld: frame < release });
    }
    assert.equal(game.clear, true, id);
    assert.equal(game.deaths, 0, id);
    assert.equal(game.coins.size, template.parts.filter((o) => o.type === 'coin').length, id);
    if (id === 'stamp-key') assert.equal(game.openedDoors.size, 1);
    if (id === 'stamp-switch') assert.ok(game.switchOn);
    if (id === 'stamp-crate') assert.ok(game.pressureActive);
  }
});
