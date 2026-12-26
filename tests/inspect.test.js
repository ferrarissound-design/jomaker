import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSES } from '../src/courses.js';
import { GameEngine } from '../src/engine.js';
import { inspectCourse } from '../src/inspect.js';
import { createStage, PARTS, resizeStage, StageEditor, validateStage } from '../src/stage.js';

function course(...objects) {
  const stage = createStage();
  stage.objects.push(...objects);
  return validateStage(stage);
}

const codes = (stage) => inspectCourse(stage).map((issue) => issue.code);
const warp = (x, target) => ({
  type: 'warp',
  x,
  y: 11,
  ...(target === undefined ? {} : { props: { target } }),
});

test('the initial stage, all featured courses and the legacy sample have no issues', () => {
  const sample = JSON.parse(readFileSync(new URL('../stages/sample.json', import.meta.url), 'utf8'));
  for (const stage of [createStage(), ...COURSES.map((c) => c.stage), sample]) {
    assert.deepEqual(inspectCourse(stage), [], stage.name);
  }
});

test('a cropped goal points to an empty square above a floor, and inspection never changes undo history', () => {
  const editor = new StageEditor(createStage());
  editor.change((stage) => resizeStage(stage, 15));
  editor.place('spike', 14, 11);
  const before = structuredClone(editor.stage);
  const [issue] = inspectCourse(editor.stage);
  assert.equal(issue.code, 'missing-goal');
  assert.equal(issue.severity, 'error');
  assert.equal(issue.type, 'goal');
  assert.deepEqual([issue.x, issue.y], [13, 11]);
  assert.deepEqual(editor.stage, before);
  editor.place('goal', issue.x, issue.y);
  assert.deepEqual(inspectCourse(editor.stage), []);
  editor.undo();
  assert.deepEqual(editor.stage, before);
  editor.undo();
  editor.undo();
  assert.deepEqual(editor.stage, createStage());
});

test('warps allow automatic cycles and flag missing, self and stale destinations separately', () => {
  assert.deepEqual(codes(course(warp(4, '10,11'))), ['lone-warp']);
  assert.deepEqual(codes(course(warp(4), warp(8, ''), warp(12, '4,11'))), []);
  const level = course(warp(4, '4,11'), warp(8, '9,11'), { type: 'coin', x: 9, y: 11 }, warp(12));
  const issues = inspectCourse(level);
  assert.deepEqual(
    issues.map((i) => [i.code, i.x]),
    [
      ['self-warp', 4],
      ['missing-warp-target', 8],
    ],
  );
  const engine = new GameEngine(level);
  assert.ok(engine.useWarp(engine.warps[1]));
  assert.equal(engine.warpLockKey, '12,11');
});

test('linked gates use stage-wide controls and warn once per missing kind', () => {
  const stage = course(
    { type: 'door', x: 3, y: 11 },
    { type: 'door', x: 7, y: 11 },
    { type: 'key', x: 6, y: 11 },
    { type: 'switchBlock', x: 10, y: 11 },
    { type: 'switchBlock', x: 10, y: 10 },
    { type: 'timerBlock', x: 14, y: 11 },
    { type: 'pressureBlock', x: 17, y: 11 },
  );
  assert.deepEqual(codes(stage), ['missing-key', 'missing-switch', 'missing-timer-switch', 'missing-plate']);
  stage.objects.push(
    { type: 'key', x: 4, y: 11 },
    { type: 'switch', x: 8, y: 11 },
    { type: 'timerSwitch', x: 13, y: 11 },
    { type: 'plate', x: 16, y: 11 },
  );
  // A player can hold a plate without a crate.
  assert.deepEqual(codes(stage), []);
});

test('enemy doors count all three enemy types but not a cannon', () => {
  const stage = course({ type: 'enemyDoor', x: 12, y: 11 }, { type: 'cannon', x: 6, y: 11 });
  assert.deepEqual(codes(stage), ['empty-enemy-door']);
  for (const type of ['enemy', 'flyingEnemy', 'trikeEnemy']) {
    assert.deepEqual(codes({ ...stage, objects: [...stage.objects, { type, x: 5, y: 10 }] }), []);
  }
});

test('spawn hazards include the start and each recovery flag, not a low but safe landing', () => {
  const stage = course({ type: 'checkpoint', x: 5, y: 10 }, { type: 'checkpoint', x: 9, y: 7 });
  stage.objects = stage.objects.filter((o) => !(o.x === 2 && o.y === 12));
  stage.objects.push({ type: 'spike', x: 5, y: 11 });
  const issues = inspectCourse(stage);
  assert.deepEqual(
    issues.map((i) => [i.code, i.type, i.x, i.y]),
    [
      ['unsafe-spawn', 'start', 2, 11],
      ['spawn-spike', 'checkpoint', 5, 10],
    ],
  );
  for (const issue of issues) {
    const game = new GameEngine(stage);
    if (issue.type === 'checkpoint') {
      game.checkpoint = { x: issue.x, y: issue.y };
      game.reset(false);
    }
    game.step(0.75, { left: false, right: false, jump: false });
    assert.ok(game.deaths > 0);
  }
});

test('spikes anywhere before the first landing warn for starts and checkpoints', () => {
  const editor = new StageEditor(createStage());
  editor.place('start', 2, 9);
  editor.place('checkpoint', 6, 7);
  for (const x of [2, 6]) editor.place('spike', x, 11);
  editor.place('coin', 6, 9);
  const issues = inspectCourse(editor.stage);
  assert.deepEqual(
    issues.map((i) => [i.code, i.type, i.x, i.y]),
    [
      ['spawn-spike', 'start', 2, 9],
      ['spawn-spike', 'checkpoint', 6, 7],
    ],
  );
  for (const issue of issues) {
    const game = new GameEngine(editor.stage);
    if (issue.type === 'checkpoint') {
      game.checkpoint = { x: issue.x, y: issue.y };
      game.reset(false);
    }
    game.step(0.5, { left: false, right: false, jump: false });
    assert.ok(game.deaths > 0);
  }
  editor.place('platform', 2, 10);
  editor.place('juracore', 6, 10);
  assert.deepEqual(codes(editor.stage), []);
});

test('a moving platform cannot rescue a spawn through the floor or a wall', () => {
  const editor = new StageEditor(createStage());
  editor.place('erase', 2, 12);
  editor.place('movingPlatform', 4, 12);
  assert.deepEqual(codes(editor.stage), ['unsafe-spawn']);
  const game = new GameEngine(editor.stage);
  game.step(0.75, { left: false, right: false, jump: false });
  assert.ok(game.deaths > 0);
  editor.place('erase', 3, 12);
  assert.deepEqual(codes(editor.stage), []);

  const vertical = course({ type: 'movingPlatform', x: 2, y: 9, props: { axis: 'y', distance: 4 } });
  vertical.objects = vertical.objects.filter((o) => o.x !== 2 || o.y !== 12);
  vertical.objects.push({ type: 'block', x: 2, y: 10 });
  assert.deepEqual(codes(vertical), ['unsafe-spawn']);
});

test('springs, cannons, platforms and working warps can save an airborne spawn', () => {
  for (const objects of [
    [{ type: 'spring', x: 2, y: 12 }],
    [{ type: 'cannon', x: 2, y: 12 }],
    [{ type: 'platform', x: 2, y: 13 }],
    [{ type: 'movingPlatform', x: 4, y: 12 }],
    [{ type: 'movingPlatform', x: 2, y: 10, props: { axis: 'y', distance: 3 } }],
    [{ ...warp(2), y: 12 }, warp(15)],
  ]) {
    const stage = createStage();
    stage.objects = stage.objects.filter((o) => o.type !== 'ground');
    stage.objects.push(...objects);
    assert.deepEqual(codes(validateStage(stage)), []);
  }
});

test('every finding is addressable on the shortest and longest empty maps', () => {
  for (const [width, height] of [
    [10, 8],
    [300, 40],
  ]) {
    const stage = validateStage({
      ...createStage(),
      width,
      height,
      playerStart: { x: width - 1, y: height - 1 },
      objects: [],
    });
    const issues = inspectCourse(stage);
    assert.deepEqual(
      issues.map((i) => i.severity),
      ['error', 'warning'],
    );
    for (const issue of issues) {
      assert.ok(issue.title && issue.detail && Object.hasOwn(PARTS, issue.type));
      assert.ok(issue.x >= 0 && issue.x < width && issue.y >= 0 && issue.y < height);
    }
  }
});

test('a nearly full course still suggests the last free square rather than the start', () => {
  const stage = { ...createStage(), width: 10, height: 8, playerStart: { x: 9, y: 5 }, objects: [] };
  for (let x = 0; x < 10; x++) {
    for (let y = 0; y < 8; y++) {
      if ((x === 9 && y === 5) || (x === 3 && y === 2)) continue;
      stage.objects.push({ type: 'coin', x, y });
    }
  }
  const [issue] = inspectCourse(validateStage(stage));
  assert.deepEqual([issue.x, issue.y], [3, 2]);
  stage.objects.push({ type: 'coin', x: 3, y: 2 });
  const [full] = inspectCourse(validateStage(stage));
  assert.notDeepEqual([full.x, full.y], [9, 5]);
});
