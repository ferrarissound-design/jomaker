// Ghosts are an optional cache, kept separate from permanent clear records.
// Sample the 120 Hz physics clock every six ticks, including the initial pose.
const RATE = 20;
const MAX_SECONDS = 300;
const MAX_TRACKS = 8;
const MAX_CHARS = 128 * 1024;
const STORAGE_KEY = 'jomaker.ghosts.v1';
const PREFERENCE = 'jomaker.showGhost';
const sampleIndex = (time) => Math.floor(time * RATE + 1e-6);

// A stage is at most 14,400 × 1,920 pixels. One 31-bit integer holds
// 14 bits of X, 13 of signed Y (including jumps above the stage) and 4 flags.
const LEFT = 1 << 27;
const MOVING = 1 << 28;
const GROUNDED = 1 << 29;
const SNAP = 1 << 30;
const getX = (pose) => pose & 0x3fff;
const getY = (pose) => ((pose >>> 14) & 0x1fff) - 4096;

function pack(p, snap) {
  return (
    (Math.round(p.x) & 0x3fff) |
    (((Math.round(p.y) + 4096) & 0x1fff) << 14) |
    (p.facing < 0 ? LEFT : 0) |
    (Math.abs(p.vx) > 1 ? MOVING : 0) |
    (p.grounded ? GROUNDED : 0) |
    (snap ? SNAP : 0)
  );
}

function valid(track) {
  return (
    typeof track?.key === 'string' &&
    Number.isFinite(track.time) &&
    track.time > 0 &&
    track.time <= MAX_SECONDS &&
    Array.isArray(track.poses) &&
    track.poses.length === sampleIndex(track.time) + 2 &&
    track.poses.every((pose) => Number.isInteger(pose) && pose >= 0 && pose <= 0x7fffffff)
  );
}

function readTracks(storage) {
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text || text.length > MAX_CHARS) return [];
    const tracks = JSON.parse(text);
    if (Array.isArray(tracks)) return tracks.slice(0, MAX_TRACKS).filter(valid);
  } catch {
    // A corrupt cache or disabled storage should never block a run.
  }
  return [];
}

function loadBest(storage, record) {
  if (!record) return null;
  return readTracks(storage).find((t) => t.key === record.key && t.time === record.bestTime) ?? null;
}

function storeBest(storage, best) {
  if (best.key.length > MAX_CHARS) return false;
  const previous = readTracks(storage).filter((t) => t.key !== best.key);
  const tracks = [best, ...previous.slice(0, MAX_TRACKS - 1)];
  // A single atomic replacement. Never delete stages or records to make space.
  while (tracks.length) {
    const text = JSON.stringify(tracks);
    if (text.length <= MAX_CHARS) {
      try {
        storage.setItem(STORAGE_KEY, text);
        return true;
      } catch {
        return false;
      }
    }
    tracks.pop();
  }
  return false;
}

export class GhostRace {
  constructor(record, storage) {
    this.enabled = true;
    try {
      this.storage = storage ?? globalThis.localStorage;
      this.enabled = this.storage.getItem(PREFERENCE) !== 'off';
    } catch {
      this.storage = null;
    }
    this.best = loadBest(this.storage, record);
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      this.storage.setItem(PREFERENCE, this.enabled ? 'on' : 'off');
    } catch {
      // Keep the switch functional in this session.
    }
  }

  start(game) {
    this.poses = [pack(game.player, false)];
    this.lastDeaths = game.deaths;
    this.lastWarp = game.warpCooldown;
    this.snap = false;
  }

  capture(game) {
    if (game.elapsed > MAX_SECONDS) return;
    // Avoid drawing a false path across the level on warps or respawns.
    if (game.deaths !== this.lastDeaths || game.warpCooldown > this.lastWarp) this.snap = true;
    this.lastDeaths = game.deaths;
    this.lastWarp = game.warpCooldown;
    if (sampleIndex(game.elapsed) === this.poses.length) {
      this.poses.push(pack(game.player, this.snap));
      this.snap = false;
    }
  }

  finish(game, { record, saved }) {
    if (!game.clear || (!saved && this.best?.time < record.bestTime)) return;
    if (record.bestTime !== this.best?.time) this.best = loadBest(this.storage, record);
    if (game.elapsed !== record.bestTime || this.best) return;
    if (game.elapsed > MAX_SECONDS) return '5分を超えたため、ゴーストは保存されません。';
    // Always include the finish pose, even for the final fractional sample.
    this.poses.push(pack(game.player, this.snap));
    this.best = { key: record.key, time: game.elapsed, poses: this.poses };
    if (!saved || !storeBest(this.storage, this.best)) return 'ゴーストは今回のリトライでのみ使えます。';
  }

  at(time, player) {
    if (!this.enabled || !this.best || time >= this.best.time) return null;
    const { poses } = this.best;
    const i = sampleIndex(time);
    const from = poses[i],
      to = poses[i + 1];
    const end = Math.min((i + 1) / RATE, this.best.time);
    const t = to & SNAP || time <= i / RATE ? 0 : (time - i / RATE) / (end - i / RATE);
    const x = getX(from) + (getX(to) - getX(from)) * t;
    const y = getY(from) + (getY(to) - getY(from)) * t;
    const distance = Math.hypot(x - player.x, y - player.y);
    if (distance < 4) return null;
    const pose = t < 0.5 ? from : to;
    const facing = pose & LEFT ? -1 : 1;
    return {
      x,
      y,
      facing,
      w: player.w,
      h: player.h,
      vx: pose & MOVING ? facing * 260 : 0,
      grounded: Boolean(pose & GROUNDED),
      opacity: Math.min(0.45, distance / 90),
    };
  }
}
