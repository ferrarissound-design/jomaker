import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/engine.js';
import { StageEditor, TILE } from '../src/stage.js';
import { encodeStage, decodeStage } from '../src/share.js';
import { COURSES } from '../src/courses.js';

// Hold right throughout. Tap and hold jump at these map columns, measured
// from the player's center. Springs launch automatically.
const jumpAt = {
  'はじまりの空島': [8.5, 32, 39.8],
  '夕焼けのカギ海岸': [6.5, 11.9, 17.5, 31.6, 36.2, 44.1],
  '星降る天空山脈': [5.6, 11, 16, 34.4, 38.7, 47, 62, 71.6],
  'わくわくジャンプ島': [5.1, 10.2, 17.6],
  '星の断崖・ノーミス試練': [5.1, 8.65, 13.65, 18.65, 24.35, 27.85, 32.95, 37.85, 42.05, 61.65, 66.65, 72.65, 77.25],
  '水晶洞窟のひみつ': [10.3, 26.8, 31.9, 45.6, 58, 62.6]
};

test('featured courses cover all difficulties and support editing and sharing', () => {
  assert.deepEqual(COURSES.map(c => c.difficulty), [1, 2, 3, 1, 3, 2]);
  assert.deepEqual(COURSES.map(c => c.stage.name), Object.keys(jumpAt));
  for (const { stage } of COURSES) {
    const editor = new StageEditor(stage);
    assert.equal(editor.place('coin', 1, 10), true);
    assert.equal(stage.objects.length + 1, editor.stage.objects.length);
    editor.undo();
    assert.deepEqual(decodeStage(encodeStage(editor.stage)), stage);
  }
});

function replay(stage, positions, checkpoint = null) {
  const game = new GameEngine(stage);
  if (checkpoint) {
    game.checkpoint = { x: checkpoint.x, y: checkpoint.y };
    game.reset(false);
  }
  return runUntilMissOrClear(game, positions);
}

function runUntilMissOrClear(game, positions) {
  const initialDeaths = game.deaths;
  const jumps = [...positions];
  const checkpoints = new Set();
  let releaseAt = 0, spring = false, warp = false, movingPlatform = false, timer = false;
  for (let frame = 0; frame < 120 * 20 && !game.clear && game.deaths === initialDeaths; frame++) {
    const center = (game.player.x + game.player.w / 2) / TILE;
    const jump = jumps.length > 0 && center >= jumps[0];
    if (jump) {
      jumps.shift();
      releaseAt = frame + 38;
    }
    game.step(1 / 120, { left: false, right: true, jump, jumpHeld: frame < releaseAt });
    const x = (game.player.x + game.player.w / 2) / TILE;
    spring ||= game.player.vy <= -849;
    warp ||= x - center > 1;
    movingPlatform ||= Boolean(game.player.platformKey);
    timer ||= x >= 59.5 && x < 60 && game.timerGate > 0;
    if (game.checkpoint) checkpoints.add(game.checkpoint.x);
  }
  return { game, checkpoints, spring, warp, movingPlatform, timer };
}

for (const { stage } of COURSES) {
  test(`${stage.name}: collect every coin and reach every checkpoint in a no-miss run`, () => {
    const { game, checkpoints } = replay(stage, jumpAt[stage.name]);
    assert.equal(game.deaths, 0);
    assert.equal(game.clear, true);
    assert.equal(checkpoints.size, stage.objects.filter(o => o.type === 'checkpoint').length);
    assert.equal(game.coins.size, stage.objects.filter(o => o.type === 'coin').length);
  });
}

test('new beginner course uses its spring, warp, door and switch and tolerates half-tile jump shifts', () => {
  const stage = COURSES[3].stage;
  for (const offset of [-0.5, 0, 0.5]) {
    const { game, checkpoints, spring, warp } = replay(stage, jumpAt[stage.name].map(x => x + offset));
    assert.equal(game.deaths, 0);
    assert.equal(game.clear, true);
    assert.equal(game.coins.size, 25);
    assert.equal(checkpoints.size, 2);
    assert.ok(spring && warp && game.openedDoors.has('50,11') && game.switchOn);
  }
});

test('new challenge course actually uses the moving platform and timed gate', () => {
  const stage = COURSES[4].stage;
  const { game, movingPlatform, timer } = replay(stage, jumpAt[stage.name]);
  assert.equal(game.deaths, 0);
  assert.equal(game.clear, true);
  assert.equal(game.coins.size, 36);
  assert.ok(movingPlatform && timer);
});

test('the cave bridge route allows half-tile timing shifts and collects every coin', () => {
  const stage = COURSES[5].stage;
  for (const offset of [-0.5, 0.5]) {
    const { game, movingPlatform, spring } = replay(stage, jumpAt[stage.name].map(x => x + offset));
    assert.equal(game.deaths, 0);
    assert.equal(game.clear, true);
    assert.equal(game.coins.size, 41);
    assert.ok(game.pressureActive && movingPlatform && spring);
  }
});

test('missing the cave bridge takes a safe lower route back to the timed gates', () => {
  const stage = COURSES[5].stage;
  const { game, movingPlatform, checkpoints } = replay(stage, [10.3, 45.6, 58, 62.6]);
  assert.equal(game.deaths, 0);
  assert.equal(game.clear, true);
  assert.equal(movingPlatform, false);
  assert.equal(checkpoints.size, 2);
  assert.ok(game.coins.has('37,7')); // The lower spring returns to the upper path.
});

test('falling into both cave pits resets the gates without trapping the player', () => {
  const game = new GameEngine(COURSES[5].stage);
  runUntilMissOrClear(game, [10.3, 26.8, 31.9]); // Walk off the first edge.
  assert.equal(game.deaths, 1);
  assert.equal(game.checkpoint.x, 41);
  assert.ok(game.solids.has('50,11'));
  runUntilMissOrClear(game, [45.6]); // Clear the first gap but miss the second.
  assert.equal(game.deaths, 2);
  assert.equal(game.checkpoint.x, 54);
  assert.ok(game.solids.has('69,11'));
  runUntilMissOrClear(game, [58, 62.6]);
  assert.equal(game.deaths, 2);
  assert.equal(game.clear, true);
});

for (const { stage } of COURSES.slice(3)) {
  test(`${stage.name}: all checkpoints support a restart and completion`, () => {
    for (const checkpoint of stage.objects.filter(o => o.type === 'checkpoint')) {
      const { game } = replay(stage, jumpAt[stage.name].filter(x => x >= checkpoint.x), checkpoint);
      assert.equal(game.deaths, 0);
      assert.equal(game.clear, true);
    }
  });
}
