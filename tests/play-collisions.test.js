import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/engine.js';
import { createStage, StageEditor, TILE } from '../src/stage.js';
import { placeStamp, STAMPS } from '../src/stamps.js';
import { ThreePlayRenderer } from '../src/render3d.js';

const idle = { left: false, right: false, jump: false, jumpHeld: false };
const right = { ...idle, right: true };
const left = { ...idle, left: true };
const tick = 1 / 120;
function run(game, ticks, input = idle) {
  for (let i = 0; i < ticks; i++) game.step(tick, input);
}

test('a falling crate rests on the player and cannot eject them through either wall', () => {
  for (const side of [1, -1]) {
    const editor = new StageEditor(createStage());
    editor.place('crate', 2, 7);
    for (let y = 8; y <= 11; y++) editor.place('block', 2 + side, y);
    editor.place('goal', 2 + side * 2, 11);
    const game = new GameEngine(editor.stage);
    const [crate] = game.crates;
    const away = side === 1 ? left : right;

    run(game, 120);
    const before = game.player.x;
    assert.equal(crate.y + crate.h, game.player.y);
    run(game, 1, away);
    assert.equal(game.player.x, before - side * 260 * tick);
    assert.equal(game.clear, false);
    run(game, 45, away);
    assert.equal(crate.y + crate.h, 12 * TILE);
    assert.equal(crate.x, crate.spawnX);
    assert.equal(game.deaths, 0);
  }
});

test('warping into a crate does not count as pushing it from the opposite side', () => {
  const editor = new StageEditor(createStage());
  editor.place('warp', 3, 11);
  editor.place('warp', 8, 11);
  editor.place('crate', 8, 7);
  editor.place('block', 9, 11);
  editor.place('goal', 10, 11);
  for (const jump of [false, true]) {
    const game = new GameEngine(editor.stage);
    run(game, 120);
    for (let i = 0; i < 60 && !game.warpCooldown; i++) run(game, 1, right);
    assert.equal(game.warpLockKey, '8,11');
    const before = game.player.x;
    if (jump) run(game, 1, { ...idle, jump: true, jumpHeld: true });
    assert.ok(game.player.y + game.player.h <= 12 * TILE);
    run(game, 1, left);
    assert.equal(game.player.x, before - 260 * tick);
    assert.equal(game.clear, false);
  }
});

test('jump taps during the spring launch preserve the full arc and both coins', () => {
  const editor = new StageEditor(createStage());
  assert.equal(placeStamp(editor, STAMPS['stamp-spring'], { x: 6, y: 11 }), '');
  const replay = (press) => {
    const game = new GameEngine(editor.stage);
    let top = Infinity;
    for (let i = 1; i <= 300; i++) {
      game.step(tick, { ...right, jump: i === press, jumpHeld: i >= press && i < press + 6 });
      top = Math.min(top, game.player.y);
    }
    return { top, coins: game.coins.size, jumps: game.jumpSerial };
  };
  const baseline = replay(Infinity);
  assert.equal(baseline.coins, 2);
  assert.equal(baseline.jumps, 0);
  // The spring fires on tick 29. Try the next tick and a later press.
  for (const tick of [30, 40]) assert.deepEqual(replay(tick), baseline);
});

function checkBlock(game, x, visible) {
  const o = game.stage.objects.find(o => o.x === x && o.y === 11);
  const key = x + ',11';
  assert.equal(game.solids.has(key), visible);
  const renderer = Object.create(ThreePlayRenderer.prototype);
  const node = { userData: {} };
  renderer.staticEntries = [{ o, key, node }];
  renderer.updateStatic(game, 0);
  assert.equal(node.visible, visible);
}

test('pressure blocks remain hidden only where the player prevents restoration', () => {
  const editor = new StageEditor(createStage());
  editor.place('plate', 3, 11);
  editor.place('pressureBlock', 4, 11);
  editor.place('pressureBlock', 7, 11);
  const game = new GameEngine(editor.stage);
  run(game, 48, right);
  run(game, 600);
  assert.equal(game.pressureActive, false);
  checkBlock(game, 4, false);
  checkBlock(game, 7, true);
  run(game, 20, right);
  checkBlock(game, 4, true);
});

test('switch blocks remain hidden while a crate prevents restoration', () => {
  const editor = new StageEditor(createStage());
  editor.place('switchBlock', 4, 11);
  editor.place('crate', 4, 7);
  const game = new GameEngine(editor.stage);
  game.setSwitch(true);
  run(game, 120);
  game.setSwitch(false);
  checkBlock(game, 4, false);
  run(game, 100, right);
  checkBlock(game, 4, true);
});
