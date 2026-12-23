import { TILE } from './stage.js';

const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function movePlatforms(game, dt) {
  const platforms = game.movingPlatforms;
  if (!platforms.length) return;

  // Predict all positions first so moving platforms reverse together,
  // regardless of the order in which the player placed them.
  const proposals = platforms.map(platform => {
    platform.prevX = platform.x;
    platform.prevY = platform.y;
    const { w, h, axis, baseX, baseY, motionPhase, motionDirection, speed, distance } = platform;
    const phase = motionPhase + dt * speed * motionDirection;
    const offset = Math.sin(phase) * TILE * distance;
    const x = axis === 'x' ? Math.max(0, Math.min(game.stage.width * TILE - w, baseX + offset)) : baseX;
    const y = axis === 'y' ? Math.max(0, Math.min(game.stage.height * TILE - h, baseY + offset)) : baseY;
    const body = { x, y, w, h };
    const blocked = game.nearby(body).some(o => overlaps(body, o)) ||
      game.crates.some(crate => overlaps(body, crate));
    return { body, phase, blocked };
  });

  for (let i = 0; i < proposals.length; i++) {
    for (let j = i + 1; j < proposals.length; j++) {
      if (overlaps(proposals[i].body, proposals[j].body)) {
        proposals[i].blocked = proposals[j].blocked = true;
      }
    }
  }

  platforms.forEach((platform, i) => {
    const { body, phase, blocked } = proposals[i];
    if (blocked) {
      platform.motionDirection *= -1;
    } else {
      platform.x = body.x;
      platform.y = body.y;
      platform.motionPhase = phase;
    }
  });
}
