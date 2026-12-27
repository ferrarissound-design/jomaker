import { TILE } from './stage.js';

// Keep a bounded trail in memory, separate from the saved best-time ghost.
// Force samples at takeoff, on both sides of a warp, and at respawn.
const RATE = 20;
const MAX_POINTS = RATE * 120 + 1;
const MAX_MISSES = 100;
const cell = (index, limit) => Math.max(0, Math.min(limit - 1, Math.floor(index)));

// A start, checkpoint or warp can be suspended above a hole. Until the
// player touches ground, use the nearest neighboring floor as its lip.
function spawnFloor(game) {
  const { x, y, w, h } = game.player;
  const col = Math.floor((x + w / 2) / TILE);
  const below = Math.ceil((y + h) / TILE);
  for (let row = below; row < game.stage.height; row++) {
    if (game.solids.has(`${col - 1},${row}`) || game.solids.has(`${col + 1},${row}`)) return row * TILE;
  }
  return below * TILE;
}

export class RunLog {
  constructor(game) {
    this.points = [];
    this.next = 0;
    this.misses = [];
    this.skipped = false;
    this.startJumps = this.lastJump = game.jumpSerial;
    this.lastWarp = game.warpCooldown;
    this.deaths = game.deaths;
    this.t = game.elapsed;
    this.x = game.player.x + game.player.w / 2;
    this.y = game.player.y + game.player.h;
    this.floor = spawnFloor(game);
    this.addPoint(true);
  }

  addPoint(split, jump = false) {
    const last = this.points[(this.next + MAX_POINTS - 1) % MAX_POINTS];
    if (last?.t === this.t) {
      if (jump) last.jump = true;
      return;
    }
    if (this.points.length === MAX_POINTS) this.skipped = true;
    this.points[this.next] = { x: this.x, y: this.y, t: this.t, break: split, jump };
    this.next = (this.next + 1) % MAX_POINTS;
  }

  capture(game) {
    const died = game.deaths !== this.deaths;
    const split = died || game.warpCooldown > this.lastWarp;
    const jumped = game.jumpSerial !== this.lastJump;
    if (split || jumped) this.addPoint(false, jumped);

    if (died) {
      const { cause, x, y } = game.lastMiss;
      const { width, height } = game.stage;
      this.misses.push({
        x: cell(x ?? (this.holeX ?? this.x) / TILE, width),
        y: cell(y ?? this.floor / TILE, height),
        t: game.elapsed,
        cause,
      });
      if (this.misses.length > MAX_MISSES) this.misses.shift();
    }

    const sample = Math.floor(game.elapsed * RATE + 1e-6) !== Math.floor(this.t * RATE + 1e-6);
    this.lastWarp = game.warpCooldown;
    this.lastJump = game.jumpSerial;
    this.deaths = game.deaths;
    this.t = game.elapsed;
    const p = game.player;
    this.x = p.x + p.w / 2;
    this.y = p.y + p.h;
    if (split || p.grounded) {
      this.floor = split ? spawnFloor(game) : this.y;
      this.holeX = null;
    } else if (this.y <= this.floor) {
      // A late jump or a spring can carry the player back above the gap.
      this.holeX = null;
    } else if (this.holeX == null) {
      // Horizontal input can carry the player several cells beyond a gap
      // before they fall far enough off screen to trigger a respawn.
      this.holeX = this.x;
    }
    if (split || sample) this.addPoint(split);
  }

  snapshot(game) {
    // A pause or finish may fall between samples. Keep snapshots independent
    // of subsequent capture, including the next jump tagging its takeoff.
    const points = this.points
      .slice(this.next)
      .concat(this.points.slice(0, this.next))
      .map((p) => ({ ...p }));
    if (points.at(-1).t !== this.t) {
      points.push({ x: this.x, y: this.y, t: this.t, break: false, jump: false });
    }
    points[0].break = true;
    return {
      points,
      misses: this.misses.map((m) => ({ ...m })),
      deaths: game.deaths,
      elapsed: game.elapsed,
      coins: game.coins.size,
      jumps: game.jumpSerial - this.startJumps,
      clear: game.clear,
      skipped: this.skipped,
    };
  }
}
