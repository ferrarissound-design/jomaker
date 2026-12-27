import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../src/engine.js';
import { RunLog } from '../src/run-log.js';
import { createStage, StageEditor, TILE } from '../src/stage.js';

const idle = { left: false, right: false, jump: false, jumpHeld: false };
const right = { ...idle, right: true };

function run(...parts) {
  const editor = new StageEditor(createStage());
  for (const part of parts) assert.ok(editor.place(...part));
  const game = new GameEngine(editor.stage);
  const log = new RunLog(game);
  const step = (input = right) => {
    game.step(1 / 120, input);
    log.capture(game);
  };
  const until = (done) => {
    for (let i = 0; i < 480 && !done(); i++) step();
    assert.ok(done());
    return log.snapshot(game);
  };
  return { game, log, step, until };
}

test('trail includes the feet at spawn and the exact finish between regular samples', () => {
  const { game, until } = run(['coin', 4, 11], ['goal', 7, 11]);
  const result = until(() => game.clear);
  const { points, elapsed } = result;
  assert.deepEqual(points[0], { x: 120, y: 574, t: 0, break: true, jump: false });
  assert.equal(points.at(-1).t, game.elapsed);
  assert.equal(points.at(-1).x, game.player.x + game.player.w / 2);
  assert.equal(points.at(-1).y, game.player.y + game.player.h);
  assert.equal(points.length, Math.floor(elapsed * 20) + 2);
  assert.equal(result.coins, 1);
  assert.equal(result.clear, true);
  assert.equal(result.skipped, false);
  assert.deepEqual(result.misses, []);
});

test('jump pins mark actual takeoffs, preserve pause snapshots and start fresh on retry', () => {
  const { game, log, step } = run();
  for (let i = 0; i < 12; i++) step(idle);
  const before = log.snapshot(game);
  step({ ...idle, jump: true, jumpHeld: true });
  step({ ...idle, jump: true, jumpHeld: true }); // midair press cannot start another jump
  const after = log.snapshot(game);
  assert.equal(after.jumps, 1);
  assert.equal(before.points.at(-1).jump, false);
  assert.deepEqual(
    after.points.filter((p) => p.jump),
    [{ ...before.points.at(-1), jump: true }],
  );
  assert.equal(after.points.at(-1).t, game.elapsed);
  game.reset();
  const retry = new RunLog(game).snapshot(game);
  assert.equal(retry.jumps, 0);
  assert.equal(retry.elapsed, 0);
  assert.equal(retry.points.length, 1);
});

test('warps and checkpoint respawns split trails even when they land between sample times', () => {
  const { game, until } = run(['checkpoint', 4, 11], ['warp', 5, 11], ['warp', 12, 11], ['spike', 14, 11]);
  const result = until(() => game.deaths);
  assert.deepEqual(
    result.points.filter((p) => p.break).map((p) => p.x),
    [2.5, 12.5, 4.5].map((x) => x * TILE),
  );
  assert.deepEqual(result.misses, [{ x: 14, y: 11, t: game.elapsed, cause: 'spike' }]);
  assert.equal(result.points.at(-1).break, true);
  assert.equal(result.deaths, 1);
  game.reset();
  assert.equal(game.lastMiss, null);
});

test('fall points to the gap the player crossed before drifting offscreen', () => {
  const { game, until } = run(['erase', 5, 12], ['erase', 6, 12], ['erase', 7, 12]);
  const { misses, points } = until(() => game.deaths);
  assert.ok(points.at(-2).x > 7 * TILE);
  assert.deepEqual(misses, [{ x: 5, y: 12, t: game.elapsed, cause: 'fall' }]);
});

test('a late jump clears the first gap before a fall into the next one', () => {
  const gaps = [5, 6, 8, 9, 10, 11, 12, 13, 14];
  const { game, log, step } = run(...gaps.map((x) => ['erase', x, 12]));
  for (let i = 0; i < 300 && !game.deaths; i++) step({ ...right, jump: i === 66, jumpHeld: i >= 66 });
  assert.deepEqual(log.snapshot(game).misses, [{ x: 9, y: 12, t: game.elapsed, cause: 'fall' }]);
});

test('an airborne start above a missing floor points to the hole under the start', () => {
  const { game, log, step } = run(['start', 2, 4], ['erase', 2, 12]);
  for (let i = 0; i < 200 && !game.deaths; i++) step(idle);
  assert.deepEqual(log.snapshot(game).misses, [{ x: 2, y: 12, t: game.elapsed, cause: 'fall' }]);
});

test('moving enemies and shots record the impact cell rather than their spawn cell', () => {
  for (const [cause, x] of [
    ['trikeEnemy', 7],
    ['enemy', 7],
    ['flyingEnemy', 10],
    ['shot', 6],
  ]) {
    const { game, until } = run([cause === 'shot' ? 'cannon' : cause, 9, 11]);
    const { misses } = until(() => game.deaths);
    assert.deepEqual(misses, [{ x, y: 11, t: game.elapsed, cause }]);
  }
});

test('long attempts retain a bounded chronological tail and full totals', () => {
  const { game, log, step } = run(['spike', 3, 11]);
  for (let i = 0; i < 120 * 130; i++) step();
  const result = log.snapshot(game);
  assert.ok(result.skipped);
  assert.ok(result.deaths > 100);
  assert.equal(result.deaths, game.deaths);
  assert.equal(result.misses.length, 100);
  assert.ok(result.points.length <= 2402);
  assert.ok(result.points[0].break);
  assert.ok(result.points[0].t > 0);
  assert.equal(result.points.at(-1).t, game.elapsed);
  for (const items of [result.points, result.misses]) {
    assert.ok(items.every((item, i) => !i || item.t > items[i - 1].t));
  }
});
