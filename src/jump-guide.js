import { GameEngine } from './engine.js';
import { TILE } from './stage.js';

const step = 1 / 120;
const horizon = 4;
const moving = new Set(['enemy', 'trikeEnemy', 'flyingEnemy', 'movingPlatform', 'crate', 'cannon']);
const idle = { left: false, right: false, jump: false, jumpHeld: false };
const foot = (p) => ({ x: p.x + p.w / 2, y: p.y + p.h });
const busyError = { error: '予測の計算が多いため「試す」で確認してください' };
const floorError = { error: '足場のすぐ上にある空きマスを選んでください' };

function trace(game, direction, hold, deadline) {
  // The normal spawn has a small gap above the floor. Wait for contact, but
  // never let an airborne start silently become a jump from a lower floor.
  const p = game.player;
  for (let i = 0; i < 20 && !p.grounded; i++) game.step(step, idle);
  if (!p.grounded || game.deaths || game.clear || game.warpCooldown) return null;

  const origin = foot(p);
  const points = [origin];
  let rise = 0;
  let outcome = 'timeout';
  const input = { left: direction < 0, right: direction > 0, jump: true, jumpHeld: true };
  // A chain of springs can keep the player airborne indefinitely.
  for (let i = 0; i < horizon / step; i++) {
    if (i % 16 === 0 && performance.now() > deadline) return busyError;
    input.jumpHeld = i < hold;
    game.step(step, input);
    input.jump = false;
    if (game.warpCooldown) {
      outcome = 'warp';
      break; // Stop at the entrance; never draw a line to the destination.
    }
    // On a miss the engine has already respawned a new player. The old
    // body's position still describes the instant of impact.
    const point = foot(p);
    points.push(point);
    rise = Math.max(rise, origin.y - point.y);
    if (game.deaths || game.clear || p.grounded) {
      outcome = game.deaths ? 'miss' : game.clear ? 'clear' : 'land';
      break;
    }
  }
  return { points, outcome, rise, distance: Math.abs(points.at(-1).x - origin.x) };
}

export function predictJump(stage, cell, direction = 1) {
  if (
    !Number.isInteger(cell?.x) ||
    !Number.isInteger(cell?.y) ||
    cell.x < 0 ||
    cell.x >= stage.width ||
    cell.y < 0 ||
    cell.y >= stage.height - 1
  ) {
    return floorError;
  }
  if (stage.objects.some((o) => o.x === cell.x && o.y === cell.y))
    return { error: 'パーツのないマスかスタートを選んでください' };

  // Collision checks between movers can be quadratic. Do not tie up the
  // editor simulating two full jumps on pathological imported courses.
  const actors = stage.objects.reduce((n, o) => n + Number(moving.has(o.type)), 0);
  if (actors > 128 || actors * stage.objects.length > 100000) return busyError;

  // With no moving parts, distant tiles cannot affect the flight. Retain
  // all portals so even a warp to the other end of the level still works.
  const reach = Math.ceil((260 * horizon) / TILE) + 1;
  const objects = actors
    ? stage.objects
    : stage.objects.filter((o) => o.type === 'warp' || Math.abs(o.x - cell.x) <= reach);
  // The engine scans switches and other dynamic tiles on every tick.
  // Bound the synchronous work even for a single distant enemy and many gates.
  if (objects.length > 2048) return busyError;
  const deadline = objects.length > 512 || actors > 32 ? performance.now() + 80 : Infinity;
  const game = new GameEngine({ ...stage, objects, playerStart: cell });
  const short = trace(game, direction, 6, deadline); // 50 ms tap
  if (!short) return floorError;
  if (short.error) return short;
  game.reset();
  const long = trace(game, direction, Infinity, deadline);
  return long.error ? long : { short, long };
}

const blue = '#1269df';
const orange = '#e86108';

function marker(ctx, x, y, radius, color, outcome) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius, radius);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 0.23;
  ctx.stroke();
  ctx.beginPath();
  if (outcome === 'land') {
    ctx.moveTo(-0.46, 0);
    ctx.lineTo(-0.1, 0.35);
    ctx.lineTo(0.47, -0.33);
  } else if (outcome === 'miss') {
    ctx.moveTo(-0.35, -0.35);
    ctx.lineTo(0.35, 0.35);
    ctx.moveTo(0.35, -0.35);
    ctx.lineTo(-0.35, 0.35);
  } else if (outcome === 'warp') {
    ctx.moveTo(-0.25, 0.42);
    ctx.lineTo(-0.25, -0.42);
    ctx.lineTo(0.45, 0);
    ctx.closePath();
  } else if (outcome === 'clear') {
    ctx.moveTo(-0.3, 0.48);
    ctx.lineTo(-0.3, -0.45);
    ctx.lineTo(0.47, -0.19);
    ctx.lineTo(-0.3, 0.07);
  } else {
    ctx.arc(0, 0, 0.29, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

// The editor supplies a DPR-adjusted canvas. Draw in CSS pixels so dots and
// terminal symbols stay legible when zooming far out.
export function drawJumpGuide(ctx, prediction, view) {
  if (!prediction?.long) return;
  const { scale, width, height } = view;
  const x = (p) => (p.x - view.x) * scale;
  const y = (p) => (p.y - view.y) * scale;
  const size = Math.max(6, Math.min(11, TILE * scale * 0.23));
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const routes = [
    [prediction.long, orange],
    [prediction.short, blue],
  ];
  for (const [route, color] of routes) {
    ctx.beginPath();
    for (const point of route.points) ctx.lineTo(x(point), y(point));
    ctx.setLineDash(color === blue ? [size * 0.55, size * 1.02] : []);
    ctx.strokeStyle = 'white';
    ctx.lineWidth = size * 0.42 + 3;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.42;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const start = prediction.long.points[0];
  marker(ctx, x(start), y(start), size * 0.85, '#19385c');
  const a = prediction.long.points.at(-1),
    b = prediction.short.points.at(-1);
  const shared = Math.hypot(x(a) - x(b), y(a) - y(b)) < size;
  for (const [route, color] of routes) {
    const end = route.points.at(-1);
    // The actual fall trigger is below the floor. Show the cross where
    // the route leaves the viewport instead of losing it off screen.
    let point = end;
    if (route.outcome === 'miss' && y(end) > height - size - 2) {
      point = route.points.findLast((p) => y(p) <= height - size - 2);
    }
    if (point && x(point) > -size && x(point) < width + size)
      marker(ctx, x(point), y(point), shared && color === orange ? size * 1.45 : size, color, route.outcome);
  }
  ctx.restore();
}
