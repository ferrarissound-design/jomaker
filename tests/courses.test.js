import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/engine.js';
import { StageEditor, TILE } from '../src/stage.js';
import { encodeStage, decodeStage } from '../src/share.js';
import { COURSES } from '../src/courses.js';

// Hold right throughout. Tap and hold jump at these map columns, measured
// from the player's center. Springs launch automatically.
const jumpAt = [
  [8.5, 32, 39.8],
  [6.5, 11.9, 17.5, 31.6, 36.2, 44.1],
  [5.6, 11, 16, 34.4, 38.7, 47, 62, 71.6]
];

test('featured courses cover all difficulties and support editing and sharing', () => {
  assert.deepEqual(COURSES.map(c => c.difficulty), [1, 2, 3]);
  for (const { stage } of COURSES) {
    const editor = new StageEditor(stage);
    assert.equal(editor.place('coin', 1, 10), true);
    assert.equal(stage.objects.length + 1, editor.stage.objects.length);
    editor.undo();
    assert.deepEqual(decodeStage(encodeStage(editor.stage)), stage);
  }
});

for (const { stage, difficulty } of COURSES) {
  test(`${stage.name}: collect every coin and reach every checkpoint in a no-miss run`, () => {
    const game = new GameEngine(stage);
    const jumps = [...jumpAt[difficulty - 1]];
    const checkpoints = new Set();
    let releaseAt = 0;
    for (let frame = 0; frame < 120 * 20 && !game.clear && !game.deaths; frame++) {
      const center = (game.player.x + game.player.w / 2) / TILE;
      const jump = jumps.length > 0 && center >= jumps[0];
      if (jump) {
        jumps.shift();
        releaseAt = frame + 38;
      }
      game.step(1 / 120, { left: false, right: true, jump, jumpHeld: frame < releaseAt });
      if (game.checkpoint) checkpoints.add(game.checkpoint.x);
    }
    assert.equal(game.deaths, 0);
    assert.equal(game.clear, true);
    assert.equal(checkpoints.size, stage.objects.filter(o => o.type === 'checkpoint').length);
    assert.equal(game.coins.size, stage.objects.filter(o => o.type === 'coin').length);
  });
}
