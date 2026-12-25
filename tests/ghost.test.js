import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/engine.js';
import { GhostRace } from '../src/ghost.js';
import { RecordStore } from '../src/records.js';
import { createStage } from '../src/stage.js';

const memory = () => ({
  data: new Map(),
  getItem(key) {
    return this.data.get(key) ?? null;
  },
  setItem(key, value) {
    this.data.set(key, value);
  },
});
const cache = 'jomaker.ghosts.v1';
const player = { x: 0, y: 0, w: 28, h: 38 };
const stage = createStage();

function clear(storage, { course = stage, wait = 0 } = {}) {
  const records = new RecordStore(storage);
  const game = new GameEngine(course);
  const race = new GhostRace(records.get(course), storage);
  race.start(game);
  while (!game.clear && game.elapsed < 10) {
    game.step(1 / 120, { left: false, right: game.elapsed >= wait });
    race.capture(game);
  }
  assert.ok(game.clear);
  const outcome = records.save(course, { time: game.elapsed, deaths: game.deaths, coins: game.coins.size });
  const notice = race.finish(game, outcome);
  return { race, notice, ...outcome };
}

test('only a real fastest clear is cached, with the same course identity as records', () => {
  const storage = memory();
  const { race, record } = clear(storage);
  assert.equal(race.at(record.bestTime, player), null);
  const replay = new GhostRace(record, storage);
  const p = replay.at(0.125, player);
  assert.ok(Math.abs(p.x - (106 + 0.125 * 260)) < 1);
  assert.equal(p.grounded, true);
  assert.equal(p.vx, 260);
  assert.equal(replay.at(0.125, p), null, 'hide overlapping sprites');
  const before = storage.getItem(cache);
  clear(storage, { wait: 0.5 });
  assert.equal(storage.getItem(cache), before);
  const records = new RecordStore(storage);
  assert.ok(new GhostRace(records.get({ ...stage, name: '改名', background: 'classic' }), storage).best);
  assert.equal(new GhostRace(records.get({ ...stage, width: 81 }), storage).best, null);
  replay.toggle();
  assert.equal(new GhostRace(record, storage).at(0.125, player), null);
  replay.toggle();
  assert.ok(new GhostRace(record, storage).at(0.125, player));
});

test('never replay an older run for a faster record even if the new ghost write failed', () => {
  const storage = memory();
  const old = clear(storage, { wait: 1 });
  const faster = clear(storage, { wait: 0.5 });
  assert.ok(faster.race.best.time < old.record.bestTime);
  storage.setItem = function (key, value) {
    if (key === cache) throw new Error('quota');
    this.data.set(key, value);
  };
  const latest = clear(storage);
  assert.ok(latest.notice);
  assert.ok(latest.race.at(0.1, player), 'retry uses in-memory run');
  const record = new RecordStore(storage).get(stage);
  assert.equal(record.bestTime, latest.record.bestTime);
  assert.equal(record.clears, 3);
  assert.equal(new GhostRace(record, storage).best, null);
  assert.equal(new GhostRace(faster.record, storage).best.time, faster.record.bestTime);
});

test('legacy records and corrupt or inaccessible ghost storage are safe', () => {
  const storage = memory();
  const records = new RecordStore(storage);
  const { record } = records.save(stage, { time: 2, deaths: 1, coins: 0 });
  const { race } = clear(storage);
  assert.equal(race.best, null, 'a slower clear never impersonates a legacy best');
  assert.equal(storage.getItem(cache), null);
  for (const text of ['bad json', 'null', JSON.stringify([{ key: record.key, time: 2, poses: [null] }])]) {
    storage.setItem(cache, text);
    assert.equal(new GhostRace(record, storage).best, null);
  }
  const previous = new Map(storage.data);
  storage.setItem = () => {
    throw new Error('storage full');
  };
  assert.equal(clear(storage).saved, false);
  assert.deepEqual(storage.data, previous);
  const disabled = new GhostRace(record, {
    getItem() {
      throw new Error('blocked');
    },
  });
  disabled.toggle();
  assert.equal(disabled.enabled, false);
});

test('snap at warps and respawns, preserve left-facing jump poses, reset on retry', () => {
  const storage = memory();
  const race = new GhostRace(null, storage);
  const game = { player: { x: 50, y: -80, facing: -1, vx: -260 }, deaths: 0, warpCooldown: 0 };
  race.start(game);
  race.capture({ ...game, elapsed: 0.05, warpCooldown: 0.55, player: { ...game.player, x: 14300 } });
  race.capture({ ...game, elapsed: 0.1, deaths: 1 });
  game.elapsed = 0.12;
  game.clear = true;
  race.finish(game, { record: { key: 'warp', bestTime: game.elapsed }, saved: true });
  race.start(game);
  assert.equal(race.at(0.04, player).x, 50);
  const p = race.at(0.09, player);
  assert.equal(p.x, 14300);
  assert.equal(p.y, -80);
  assert.equal(p.vx, -260);
  assert.equal(p.grounded, false);
  assert.equal(race.at(0.1, player).x, 50);
  assert.equal(race.poses.length, 1);
});

test('limited cache is independent of records and stopped or very long attempts do not write', () => {
  const storage = memory();
  for (let i = 0; i < 9; ++i) clear(storage, { course: { ...stage, width: stage.width + i } });
  const before = storage.getItem(cache);
  assert.equal(JSON.parse(before).length, 8);
  assert.ok(before.length <= 128 * 1024);
  assert.equal(new RecordStore(storage).read().length, 9);
  const game = new GameEngine(stage);
  const race = new GhostRace(null, storage);
  race.start(game);
  race.finish(game, {});
  game.clear = true;
  game.elapsed = 301;
  race.capture(game);
  assert.match(race.finish(game, { record: { key: 'long', bestTime: 301 }, saved: true }), /5分/);
  assert.equal(storage.getItem(cache), before);
});
