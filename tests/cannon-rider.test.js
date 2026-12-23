import test from 'node:test';
import assert from 'node:assert/strict';

import { StageEditor, TILE, createStage, defaultPropsFor } from '../src/stage.js';
import { GameEngine } from '../src/engine.js';

test('new cannons default to facing left', () => {
  assert.equal(defaultPropsFor('cannon').direction, 'left');
});

test('player can land on the visible top of a cannon', () => {
  const stage = createStage();
  const cannon = { type: 'cannon', x: 5, y: 9, props: { direction: 'left', interval: 8 } };
  stage.objects.push(cannon);

  const game = new GameEngine(stage);
  const top = cannon.y * TILE + 13;
  game.player.x = cannon.x * TILE + 10;
  game.player.y = top - game.player.h - 2;
  game.player.vy = 120;
  game.player.grounded = false;

  game.move(game.player, 1 / 30, true);

  assert.equal(game.player.grounded, true);
  assert.equal(game.player.vy, 0);
  assert.equal(game.player.y + game.player.h, top);
});

test('player cannot pass through a cannon from the left side', () => {
  const stage = createStage();
  const cannon = { type: 'cannon', x: 5, y: 9, props: { direction: 'left', interval: 8 } };
  stage.objects.push(cannon);

  const game = new GameEngine(stage);
  const left = cannon.x * TILE;
  const top = cannon.y * TILE + 13;
  game.player.x = left - game.player.w - 2;
  game.player.y = top + 6;
  game.player.vx = 180;
  game.player.vy = 0;

  game.move(game.player, 1 / 30, true);

  assert.equal(game.player.x + game.player.w, left);
});

test('player cannot pass through a cannon from the right side', () => {
  const stage = createStage();
  const cannon = { type: 'cannon', x: 5, y: 9, props: { direction: 'left', interval: 8 } };
  stage.objects.push(cannon);

  const game = new GameEngine(stage);
  const right = (cannon.x + 1) * TILE;
  const top = cannon.y * TILE + 13;
  game.player.x = right + 2;
  game.player.y = top + 6;
  game.player.vx = -180;
  game.player.vy = 0;

  game.move(game.player, 1 / 30, true);

  assert.equal(game.player.x, right);
});

test('cannon remains one-way so the player is not blocked from below', () => {
  const stage = createStage();
  const cannon = { type: 'cannon', x: 5, y: 9, props: { direction: 'left', interval: 8 } };
  stage.objects.push(cannon);

  const game = new GameEngine(stage);
  const top = cannon.y * TILE + 13;
  game.player.x = cannon.x * TILE + 10;
  game.player.y = top + 4;
  game.player.vy = -400;
  game.player.grounded = false;

  game.move(game.player, 1 / 120, true);

  assert.equal(game.player.grounded, false);
  assert.ok(game.player.vy < 0);
});

test('newly placed cannons face left in play, while legacy ones without settings still fire right', () => {
  const stage = createStage();
  stage.objects.push({ type: 'cannon', x: 5, y: 11 });
  const editor = new StageEditor(stage);
  editor.place('cannon', 12, 11);
  const game = new GameEngine(editor.stage);
  game.updateCannons(1);
  assert.deepEqual(game.projectiles.map(shot => Math.sign(shot.vx)), [1, -1]);
});
