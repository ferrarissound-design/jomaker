import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../src/engine.js';
import { predictJump } from '../src/jump-guide.js';
import { createStage, StageEditor, TILE } from '../src/stage.js';

function level(...items) {
  const editor = new StageEditor(createStage());
  for (const item of items) assert.ok(editor.place(...item));
  return editor.stage;
}

function jump(...items) {
  const stage = level(...items);
  return predictJump(stage, stage.playerStart);
}

test('jump predictions match the live foot position on every tick, in both directions', () => {
  const stage = createStage();
  const cell = { x: 10, y: 11 };
  for (const direction of [-1, 1]) {
    const prediction = predictJump(stage, cell, direction);
    assert.ok(prediction.long.rise > prediction.short.rise);
    assert.ok(prediction.long.distance > prediction.short.distance);
    for (const kind of ['short', 'long']) {
      const path = prediction[kind];
      assert.equal(path.outcome, 'land');
      const game = new GameEngine({ ...stage, playerStart: cell });
      game.step(6 / 120, { left: false, right: false });
      assert.equal(game.player.grounded, true);
      for (const [index, point] of path.points.entries()) {
        if (index) {
          game.step(1 / 120, {
            left: direction < 0,
            right: direction > 0,
            jump: index === 1,
            jumpHeld: kind === 'long' || index <= 6,
          });
        }
        const p = game.player;
        assert.deepEqual(point, { x: p.x + p.w / 2, y: p.y + p.h });
        assert.equal(p.grounded, index === 0 || index === path.points.length - 1);
      }
    }
  }
});

test('invalid launch cells do not silently replace parts or fall onto a lower floor', () => {
  const stage = level(['coin', 3, 11], ['erase', 4, 12]);
  const before = structuredClone(stage);
  for (const [x, y] of [
    [-1, 11],
    [80, 11],
    [2, -1],
    [2, 13],
    [3, 11],
    [2, 12],
    [2, 10],
    [4, 11],
    [4.5, 11],
  ]) {
    assert.ok(predictJump(stage, { x, y }).error);
  }
  assert.equal(predictJump(stage, stage.playerStart).long.outcome, 'land');
  assert.deepEqual(stage, before);
});

test('a head bump changes the jump, but the two predictions never share broken terrain', () => {
  const stage = level(['breakable', 2, 10]);
  const before = structuredClone(stage);
  const { short, long } = predictJump(stage, stage.playerStart);
  assert.ok(long.rise < TILE);
  assert.deepEqual(short, long);
  assert.deepEqual(stage, before);
  const wall = jump(['block', 3, 9]);
  assert.ok(wall.long.distance < wall.short.distance);
});

test('the first landing includes thin platforms and a spring extends the arc', () => {
  const platform = jump(['platform', 5, 10]);
  assert.equal(platform.long.points.at(-1).y, 10 * TILE);
  assert.equal(platform.short.points.at(-1).y, 12 * TILE);
  const bounce = jump(['spring', 4, 11]);
  assert.equal(bounce.short.outcome, 'land');
  assert.ok(bounce.short.rise > 4 * TILE);
  assert.ok(bounce.short.distance > bounce.long.distance);
});

test('a miss, goal or warp ends the route without tracing the teleport or respawn', () => {
  const spike = jump(['spike', 4, 11]);
  assert.equal(spike.short.outcome, 'miss');
  assert.ok(spike.short.points.at(-1).x > 4 * TILE);
  assert.equal(spike.long.outcome, 'land');
  const gap = jump(...Array.from({ length: 8 }, (_, i) => ['erase', 3 + i, 12]));
  assert.equal(gap.long.outcome, 'miss');
  assert.ok(gap.long.points.at(-1).y > 14 * TILE);
  const warp = jump(['warp', 4, 11], ['warp', 26, 11]);
  assert.equal(warp.short.outcome, 'warp');
  assert.ok(warp.short.points.every(({ x }) => x < 5 * TILE));
  assert.equal(jump(['goal', 5, 10]).long.outcome, 'clear');
});

test('an endless spring trap and dense moving obstacles cannot run an unbounded preview', () => {
  const trap = jump(['spring', 4, 11], ...Array.from({ length: 6 }, (_, i) => ['block', 5, 6 + i]));
  assert.equal(trap.long.outcome, 'timeout');
  assert.ok(trap.long.points.length <= 481);
  const stage = createStage();
  stage.width = 300;
  for (let x = 80; x < 300; x++) stage.objects.push({ type: 'movingPlatform', x, y: 3 });
  assert.ok(predictJump(stage, stage.playerStart).error);
});

test('dense remote gates and one enemy do not block the editor', () => {
  const stage = createStage();
  stage.width = 300;
  for (let x = 80; x < 300; x++) {
    for (let y = 0; y < 10; y++) stage.objects.push({ type: 'timerBlock', x, y });
  }
  assert.equal(predictJump(stage, stage.playerStart).long.outcome, 'land');
  stage.objects.push({ type: 'enemy', x: 280, y: 11 });
  assert.match(predictJump(stage, stage.playerStart).error, /試す/);
});
