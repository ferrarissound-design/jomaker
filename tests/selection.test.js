import test from 'node:test';
import assert from 'node:assert/strict';
import { StageEditor, createStage, validateStage } from '../src/stage.js';
import { capture, editSelection, placementError, rectangle } from '../src/selection.js';

const from = { x: 5, y: 3 };
const rect = rectangle({ x: 7, y: 5 }, from);
const warp = (x, target = '') => ({ type: 'warp', x, y: 4, props: { target } });
const course = () =>
  new StageEditor({
    ...createStage(),
    objects: [
      { type: 'cannon', ...from, props: { direction: 'left', interval: 1.1 } },
      { type: 'movingPlatform', x: 7, y: 5, props: { axis: 'y', distance: 5, speed: 2 } },
      warp(5, '7,4'),
      warp(7, '10,4'),
      warp(10, '5,4'),
      { type: 'goal', x: 24, y: 11 },
    ],
  });
const routes = (editor) => editor.stage.objects.filter((o) => o.type === 'warp').map((o) => o.props.target);

test('reverse marquee is inclusive and empty cells cannot capture another group', () => {
  const editor = course();
  assert.deepEqual(rect, { ...from, width: 3, height: 3 });
  const picked = capture(editor.stage, rect);
  assert.equal(picked.count, 4);
  assert.ok(placementError(editor.stage, picked, 'copy', { x: 9, y: 3 }));
  assert.equal(placementError(editor.stage, picked, 'move', { x: 6, y: 3 }), '');
});

test('moving over part of the source moves each tile once and repairs inbound warp links', () => {
  const editor = course();
  const before = structuredClone(editor.stage);
  assert.equal(editSelection(editor, rect, 'move', { x: 6, y: 3 }), '');
  assert.deepEqual(routes(editor), ['8,4', '10,4', '6,4']);
  assert.deepEqual(editor.stage.objects[0], { ...before.objects[0], x: 6 });
  assert.deepEqual(editor.stage.objects[1], { ...before.objects[1], x: 8 });
  const after = structuredClone(validateStage(editor.stage));
  editor.undo();
  assert.deepEqual(editor.stage, before);
  editor.redo();
  assert.deepEqual(editor.stage, after);
});

test('copies retain independent settings, duplicate internal warp links, preserve external links', () => {
  const editor = course();
  const before = structuredClone(editor.stage);
  assert.equal(editSelection(editor, rect, 'copy', { x: 13, y: 6 }), '');
  assert.deepEqual(routes(editor), ['7,4', '10,4', '5,4', '15,7', '10,4']);
  assert.deepEqual(editor.stage.objects[6].props, before.objects[0].props);
  assert.notEqual(editor.stage.objects[6].props, editor.stage.objects[0].props);
  assert.equal(editor.undoStack.length, 1);
  editor.undo();
  assert.deepEqual(editor.stage, before);
});

test('copying an automatic warp pair preserves both round trips', () => {
  const editor = course();
  editor.stage.objects = [warp(5), warp(7)];
  assert.equal(editSelection(editor, rect, 'copy', { x: 8, y: 3 }), '');
  assert.deepEqual(routes(editor), ['', '5,4', '', '8,4']);
});

test('a bulk deletion removes broken links, protects the start, and undoes in one step', () => {
  const editor = course();
  const before = structuredClone(editor.stage);
  assert.equal(editSelection(editor, rectangle(editor.stage.playerStart, { x: 7, y: 3 }), 'delete'), '');
  assert.deepEqual(editor.stage.playerStart, before.playerStart);
  assert.deepEqual(routes(editor), ['']);
  assert.equal(editor.stage.objects.length, 2);
  editor.undo();
  assert.deepEqual(editor.stage, before);
});

test('nothing changes for collisions, out-of-bounds selections, duplicate flags and empty regions', () => {
  const editor = course();
  const before = structuredClone(editor.stage);
  const start = rectangle(before.playerStart, before.playerStart);
  const goal = rectangle(before.objects.at(-1), before.objects.at(-1));
  for (const [box, action, to] of [
    [rect, 'move', { x: 0, y: 10 }],
    [rect, 'copy', { x: 9, y: 3 }],
    [rect, 'move', { x: 78, y: 3 }],
    [rect, 'move', { x: -1, y: 3 }],
    [rect, 'copy', { x: 40, y: 12 }],
    [rect, 'copy', from],
    [goal, 'copy', { x: 12, y: 1 }],
    [start, 'delete'],
    [start, 'copy', { x: 12, y: 1 }],
    [rectangle({ x: 3, y: 3 }, { x: 3, y: 3 }), 'move', { x: 5, y: 8 }],
  ])
    assert.ok(editSelection(editor, box, action, to));
  assert.deepEqual(editor.stage, before);
  assert.equal(editor.undoStack.length, 0);
  assert.equal(editSelection(editor, start, 'move', { x: 3, y: 9 }), '');
  assert.deepEqual(editor.stage.playerStart, { x: 3, y: 9 });
  assert.equal(editSelection(editor, goal, 'move', { x: 3, y: 10 }), '');
  assert.equal(editor.stage.objects.filter((o) => o.type === 'goal').length, 1);
});
