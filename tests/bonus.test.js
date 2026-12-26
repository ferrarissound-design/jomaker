import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameEngine } from '../src/engine.js';
import { inspectCourse } from '../src/inspect.js';
import { encodeStage, decodeStage } from '../src/share.js';
import { STAMPS, stampPreview } from '../src/stamps.js';
import { TILE, validateStage } from '../src/stage.js';

const stage = validateStage(
  JSON.parse(readFileSync(new URL('../stages/bonus.json', import.meta.url), 'utf8')),
);
const checkpoints = stage.objects.filter((o) => o.type === 'checkpoint');

test('the bonus stage passes inspection and shares as an ordinary version 1 stage', () => {
  assert.equal(stage.name, '虹のしかけ大行進');
  assert.equal(stage.background, 'balloonIsle');
  assert.deepEqual(inspectCourse(stage), []);
  assert.deepEqual(decodeStage(encodeStage(stage)), stage);
});

test('the nine example sets retain their parts and settings, including both warp targets', () => {
  // Anchors are the handles used in the editor, measured from the top left.
  const anchors = {
    arc: [7, 11],
    stairs: [13, 12],
    bridge: [17, 10],
    switch: [26, 11],
    warp: [32, 11],
    key: [39, 11],
    crate: [49, 11],
    spring: [57, 11],
    timer: [69, 11],
  };
  const blank = { ...stage, objects: [] };
  for (const [name, [x, y]] of Object.entries(anchors)) {
    const { parts, error } = stampPreview(blank, STAMPS['stamp-' + name], { x, y });
    assert.equal(error, '');
    for (const part of parts) {
      assert.deepEqual(
        stage.objects.find((o) => o.x === part.x && o.y === part.y),
        part,
        name,
      );
    }
  }
});

// Hold right. Jump along the rainbow, over the steps and the low block,
// after pushing the crate onto the plate, and across the final gap.
const jumps = [5.6, 11.8, 37.7, 47.7, 66.6];
function run(game, targets) {
  const deaths = game.deaths;
  const flags = new Set();
  let next = 0,
    release = 0,
    warped = false,
    bounced = false;
  for (let frame = 0; frame < 120 * 20 && !game.clear && game.deaths === deaths; frame++) {
    const x = (game.player.x + game.player.w / 2) / TILE;
    const jump = next < targets.length && x >= targets[next];
    if (jump) {
      next++;
      release = frame + 38;
    }
    game.step(1 / 120, { left: false, right: true, jump, jumpHeld: frame < release });
    if (game.checkpoint) flags.add(game.checkpoint.x);
    warped ||= game.warpLockKey === '34,11';
    bounced ||= game.player.vy <= -849;
  }
  return { flags, warped, bounced };
}

test('the rainbow route clears with every coin, even when jumps shift half a tile', () => {
  const total = stage.objects.filter((o) => o.type === 'coin').length;
  assert.equal(total, 46);
  for (const offset of [-0.5, 0, 0.5]) {
    const game = new GameEngine(stage);
    const { flags, warped, bounced } = run(
      game,
      jumps.map((x) => x + offset),
    );
    assert.ok(game.clear);
    assert.equal(game.deaths, 0);
    assert.equal(game.coins.size, total);
    assert.deepEqual([...flags], [22, 44, 63]);
    assert.ok(game.switchOn && warped && game.openedDoors.has('41,11'));
    assert.ok(game.pressureActive && bounced && game.timerGate > 0);
  }
});

test('all three checkpoints allow a fresh start after the puzzle state resets', () => {
  for (const flag of checkpoints) {
    const game = new GameEngine(stage);
    game.checkpoint = { x: flag.x, y: flag.y };
    game.reset(false);
    run(
      game,
      jumps.filter((x) => x > flag.x),
    );
    assert.ok(game.clear);
    assert.equal(game.deaths, 0);
  }
});

test('a missed last jump returns the player just before the timer, ready to retry', () => {
  const game = new GameEngine(stage);
  run(game, jumps.slice(0, -1));
  assert.equal(game.deaths, 1);
  assert.equal(game.checkpoint.x, 63);
  assert.equal(game.timerGate, 0);
  run(game, jumps.slice(-1));
  assert.ok(game.clear);
  assert.equal(game.deaths, 1);
});
