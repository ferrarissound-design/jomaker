import { JURACORE_DURATION } from '../src/juracore-runtime.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, PARTS, StageEditor, createStage } from '../src/stage.js';
import { GameEngine } from '../src/engine.js';
import { encodeStage, decodeStage } from '../src/share.js';

const idle = { left: false, right: false, jump: false };

function stageWithCore(extra = []) {
  const stage = createStage();
  stage.objects.push({ type: 'juracore', x: 3, y: 11 }, ...extra);
  return stage;
}

function placePlayerOn(game, x, y) {
  Object.assign(game.player, { x: x * TILE + 8, y: y * TILE + 8, vx: 0, vy: 0 });
}

test('Juracore is a placeable and shareable stage part', () => {
  assert.equal(PARTS.juracore[1], 'ジュラコア');
  const editor = new StageEditor(createStage());
  assert.equal(editor.place('juracore', 6, 11), true);
  const decoded = decodeStage(encodeStage(editor.stage));
  assert.ok(decoded.objects.some(o => o.type === 'juracore' && o.x === 6 && o.y === 11));
});

test('collecting Juracore starts the eight-second power and hides the pickup', () => {
  const game = new GameEngine(stageWithCore());
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);
  assert.ok(game.collectedJuraCores.has('3,11'));
  assert.ok(game.juracoreTimer > JURACORE_DURATION - .02);
  assert.ok(game.juracoreTimer <= JURACORE_DURATION);
});

test('powered player defeats enemies and cancels cannon shots on contact', () => {
  const game = new GameEngine(stageWithCore([{ type: 'enemy', x: 5, y: 11, props: { direction: 'left' } }]));
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);
  assert.ok(game.juracoreTimer > 0);

  const enemy = game.enemies[0];
  Object.assign(enemy, { x: game.player.x, y: game.player.y, vx: 0, vy: 0 });
  game.projectiles.push({ x: game.player.x, y: game.player.y, w: 15, h: 11, vx: 0 });
  const deathsBefore = game.deaths;
  game.step(1 / 120, idle);

  assert.equal(game.deaths, deathsBefore);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.projectiles.length, 0);
});

test('powered player destroys a flipped trike instead of merely kicking it', () => {
  const game = new GameEngine(stageWithCore([{ type: 'trikeEnemy', x: 5, y: 11, props: { direction: 'left' } }]));
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);

  const trike = game.enemies[0];
  trike.state = 'flipped';
  trike.flippedTimer = 0;
  trike.vx = 0;
  trike.x = game.player.x + game.player.w + 1;
  trike.y = game.player.y;
  const deathsBefore = game.deaths;
  game.step(1 / 120, { left: false, right: true, jump: false });

  assert.equal(game.deaths, deathsBefore);
  assert.ok(!game.enemies.includes(trike));
});

test('spikes are harmless during Juracore power but pits stay lethal', () => {
  const game = new GameEngine(stageWithCore([{ type: 'spike', x: 6, y: 11 }]));
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);
  assert.ok(game.juracoreTimer > 0);

  const deathsBeforeSpike = game.deaths;
  placePlayerOn(game, 6, 11);
  game.step(1 / 120, idle);
  assert.equal(game.deaths, deathsBeforeSpike);
  assert.ok(game.juracoreTimer > 0);

  game.player.y = game.stage.height * TILE + 101;
  game.step(1 / 120, idle);
  assert.equal(game.deaths, deathsBeforeSpike + 1);
  assert.equal(game.juracoreTimer, 0);
});

test('Juracore power expires normally', () => {
  const game = new GameEngine(stageWithCore());
  game.juracoreTimer = 1 / 60;
  game.step(1 / 120, idle);
  assert.ok(game.juracoreTimer > 0);
  game.step(1 / 120, idle);
  assert.equal(game.juracoreTimer, 0);
});

test('running into a core and a shot in the same step grants immediate protection', () => {
  const game = new GameEngine(stageWithCore());
  const edge = 3 * TILE + 8;
  game.player.x = edge - game.player.w - 1;
  game.projectiles.push({ x: edge, y: game.player.y, w: 15, h: 11, vx: 0 });
  game.step(1 / 120, { ...idle, right: true });
  assert.equal(game.deaths, 0);
  assert.equal(game.juracoreSerial, 1);
  assert.equal(game.projectiles.length, 0);
});

test('a powered player crossing a spike can still pick up a nearby coin', () => {
  const game = new GameEngine(stageWithCore([
    { type: 'spike', x: 4, y: 11 },
    { type: 'coin', x: 5, y: 11 }
  ]));
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);
  game.player.x = 5 * TILE - game.player.w / 2;
  game.step(1 / 120, idle);
  assert.equal(game.deaths, 0);
  assert.equal(game.coins.size, 1);
});

test('a clear freezes remaining power, and retry resets it', () => {
  const game = new GameEngine(stageWithCore());
  placePlayerOn(game, 3, 11);
  game.step(1 / 120, idle);
  placePlayerOn(game, 24, 11);
  game.step(1 / 120, idle);
  assert.equal(game.clear, true);
  const timeLeft = game.juracoreTimer;
  game.step(1 / 120, idle);
  assert.equal(game.juracoreTimer, timeLeft);
  game.reset();
  assert.equal(game.juracoreTimer, 0);
  assert.equal(game.collectedJuraCores.size, 0);
});
