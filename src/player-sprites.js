import {
  PLAYER_CHARACTER_STORAGE_KEY, normalizePlayerCharacter, TOA_FRAMES, TOA_SPRITE_SRC, JO_FRAMES, JO_SPRITE_SRC, MOMOSE_FRAMES, MOMOSE_SPRITE_SRC
} from './player-characters.js';

export function selectedSkin(id) {
  if (id == null) {
    try { id = globalThis.localStorage?.getItem(PLAYER_CHARACTER_STORAGE_KEY); }
    catch { /* Browser storage may be disabled. */ }
  }
  return normalizePlayerCharacter(id);
}

export const PLAYER_SHEETS = {
  momose: { src: MOMOSE_SPRITE_SRC, frames: MOMOSE_FRAMES, minHeight: 70 },
  jo: { src: JO_SPRITE_SRC, frames: JO_FRAMES, minHeight: 72 },
  toa: { src: TOA_SPRITE_SRC, frames: TOA_FRAMES, minHeight: 70 }
};

const sprite = name => new URL(`./assets/sprites/${name}.webp`, import.meta.url).href;
export const DINO = {
  idle: sprite('9914630D-0C2F-469E-B82B-ED918A8EFB35'),
  jumpRight: sprite('B1003C9C-4C47-4249-B6A9-1507F723BB9B'),
  jumpLeft: sprite('70FE4599-3EA7-4DB1-A5DA-43DE8A833E60'),
  walkRight: [sprite('029A536A-CC50-4049-B511-605245126177'), sprite('7B1D2CC0-C6BB-4150-83C2-ACAF5D70B983')],
  walkLeft: [sprite('594F8DAD-DC51-4DFF-9AC3-784FCB70FF74'), sprite('90285534-ECDC-4BA6-96D4-BBA630AE34B7')]
};

export function drawVectorPlayer(ctx, p, time) {
  const dir = p.facing ?? (p.vx < 0 ? -1 : 1);
  const running = p.grounded && Math.abs(p.vx) > 1;
  const step = running ? Math.sin(time * 18) * 2.8 : 0;
  const bob = running ? Math.abs(Math.sin(time * 18)) * 1.2 : (!p.grounded ? -1.5 : 0);

  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + bob);
  ctx.scale(dir, 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Tail: the silhouette intentionally extends beyond the physics hitbox.
  ctx.fillStyle = '#73cb7e';
  ctx.beginPath();
  ctx.moveTo(-7, 17);
  ctx.bezierCurveTo(-18, 15, -29, 20, -38, 28);
  ctx.bezierCurveTo(-25, 25, -14, 26, -4, 29);
  ctx.closePath();
  ctx.fill();

  // Back bumps.
  ctx.fillStyle = '#5caf69';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(-8 + i * 5, 12 - Math.abs(i - 1.5), 2.7, Math.PI, 0);
    ctx.fill();
  }

  // Body and pale belly.
  ctx.fillStyle = '#82d98a';
  ctx.beginPath();
  ctx.ellipse(-1, 24, 17, 13, -0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dff2c9';
  ctx.beginPath();
  ctx.ellipse(5, 26, 9, 9, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Legs with a tiny run cycle.
  ctx.fillStyle = '#67bd73';
  ctx.beginPath(); ctx.roundRect(-8, 29 + step, 9, 11 - step * .25, 4); ctx.fill();
  ctx.beginPath(); ctx.roundRect(5, 29 - step, 9, 11 + step * .25, 4); ctx.fill();

  // Feet and claws.
  ctx.fillStyle = '#5aa866';
  ctx.beginPath(); ctx.roundRect(-10, 37 + step, 13, 5, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(3, 37 - step, 14, 5, 3); ctx.fill();
  ctx.fillStyle = '#f4f0d6';
  ctx.beginPath();
  ctx.moveTo(-8, 40 + step); ctx.lineTo(-4, 39 + step); ctx.lineTo(-5, 42 + step);
  ctx.moveTo(8, 40 - step); ctx.lineTo(12, 39 - step); ctx.lineTo(11, 42 - step);
  ctx.fill();

  // Tiny T-rex arms.
  ctx.strokeStyle = '#65b970';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(8, 24);
  ctx.lineTo(15, 28);
  ctx.lineTo(19, 26);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 26); ctx.lineTo(21, 24);
  ctx.moveTo(18, 27); ctx.lineTo(22, 28);
  ctx.stroke();

  // Oversized head and snout, inspired by the soft 3D dinosaur reference.
  ctx.fillStyle = '#8be393';
  ctx.beginPath();
  ctx.ellipse(10, 11, 14, 12, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(20, 15, 13, 8.5, 0.03, 0, Math.PI * 2);
  ctx.fill();

  // Brow gives it the grumpy-cute T-rex expression.
  ctx.fillStyle = '#6ec877';
  ctx.beginPath();
  ctx.ellipse(10, 6, 9, 3.3, -0.22, 0, Math.PI * 2);
  ctx.fill();

  // Mouth.
  ctx.fillStyle = '#653d3d';
  ctx.beginPath();
  ctx.roundRect(12, 14, 18, 7, 3);
  ctx.fill();
  ctx.fillStyle = '#e98a88';
  ctx.beginPath();
  ctx.roundRect(18, 18, 10, 3, 2);
  ctx.fill();

  // Teeth.
  ctx.fillStyle = '#fffdf0';
  for (let i = 0; i < 4; i++) {
    const tx = 14 + i * 4;
    ctx.beginPath();
    ctx.moveTo(tx, 14);
    ctx.lineTo(tx + 2, 18);
    ctx.lineTo(tx + 4, 14);
    ctx.closePath();
    ctx.fill();
  }

  // Eye with a vertical pupil.
  ctx.fillStyle = '#f5d46f';
  ctx.beginPath(); ctx.ellipse(11, 10, 3.7, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#273a32';
  ctx.beginPath(); ctx.ellipse(11.5, 10, 1.1, 3.2, 0, 0, Math.PI * 2); ctx.fill();

  // Nostril.
  ctx.fillStyle = '#355d45';
  ctx.beginPath(); ctx.ellipse(26, 12, 1.5, 1.1, 0, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}
