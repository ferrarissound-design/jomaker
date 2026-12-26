import { drawJuracore, drawPoweredPlayerEffect } from './render-juracore.js';
import { tileFace } from './tile-art.js';
import { drawAnimeEnemy, ENEMY_VISUAL_WIDTH_TILES } from './anime-enemies-sprites.js';
import { TILE, PARTS } from './stage.js';
import { drawBackground } from './backgrounds.js';
import { characterFrameFor } from './player-characters.js';
import { PLAYER_SHEETS, DINO, drawVectorPlayer, selectedSkin } from './player-sprites.js';

const spriteImages = new Map();
function getSprite(src) {
  if (!spriteImages.has(src)) {
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
    spriteImages.set(src, image);
  }
  return spriteImages.get(src);
}

export function drawPart(ctx, type, x, y, size = TILE, time = 0, active = false, props = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / TILE, size / TILE);
  ctx.fillStyle = PARTS[type]?.[2] ?? '#fff';

  if (type === 'ground' || type === 'block' || type === 'platform') {
    ctx.drawImage(tileFace(type), 0, 0, 48.25, 48);
  }

  if (['breakable', 'switchBlock', 'pressureBlock', 'timerBlock'].includes(type)) {
    ctx.beginPath();
    ctx.roundRect(1.5, 1.5, 45, 45, 5);
    ctx.fill();
    ctx.strokeStyle = '#532715a8';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (type === 'breakable') {
      ctx.strokeStyle = '#8a5d42';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 7); ctx.lineTo(22, 22); ctx.lineTo(14, 38);
      ctx.moveTo(22, 22); ctx.lineTo(39, 12);
      ctx.moveTo(22, 22); ctx.lineTo(37, 39);
      ctx.stroke();
    } else {
      ctx.fillStyle = type === 'switchBlock' ? '#ffd1cd' : type === 'pressureBlock' ? '#c9e8ee' : type === 'timerBlock' ? '#f4dec0' : '#ffd28a';
      ctx.fillRect(4, 3, 40, 6);
      ctx.fillStyle = '#152c3620';
      ctx.fillRect(7, 28, 12, 4);
      ctx.fillRect(29, 17, 10, 4);
    }
  }

  if (type === 'movingPlatform') {
    ctx.fillStyle = '#235349';
    ctx.beginPath();
    ctx.roundRect(0, 0, 48, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#419383';
    ctx.fillRect(1, 2, 46, 13);
    ctx.fillStyle = '#b7f360';
    ctx.fillRect(1, 1, 46, 4);
    ctx.fillStyle = '#ffdb58';
    ctx.fillRect(5, 5, 38, 9);
    ctx.translate(24, 9);
    if (props?.axis === 'y') ctx.rotate(Math.PI / 2);
    ctx.strokeStyle = '#133341';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (const dx of [-1, 1]) {
      ctx.moveTo(dx * 3, -3);
      ctx.lineTo(dx * 7, 0);
      ctx.lineTo(dx * 3, 3);
    }
    ctx.stroke();
  }

  if (type === 'crate') {
    ctx.fillStyle = '#b9875f';
    ctx.beginPath(); ctx.roundRect(4, 4, 40, 40, 5); ctx.fill();
    ctx.strokeStyle = '#74543d'; ctx.lineWidth = 4;
    ctx.strokeRect(9, 9, 30, 30);
    ctx.beginPath(); ctx.moveTo(10, 10); ctx.lineTo(38, 38); ctx.moveTo(38, 10); ctx.lineTo(10, 38); ctx.stroke();
  }

  if (type === 'plate') {
    ctx.fillStyle = active ? '#5e8791' : '#91abb1';
    ctx.beginPath(); ctx.roundRect(3, active ? 38 : 34, 42, active ? 7 : 11, 4); ctx.fill();
    ctx.fillStyle = '#d9e7e9';
    ctx.fillRect(9, active ? 39 : 35, 30, 3);
  }

  if (type === 'cannon') {
    const left = props?.direction === 'left';
    ctx.fillStyle = '#596a72';
    ctx.beginPath(); ctx.arc(left ? 27 : 21, 28, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(left ? 2 : 21, 20, 25, 14);
    ctx.fillStyle = '#263942';
    ctx.beginPath(); ctx.arc(left ? 28 : 20, 28, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a9aa0';
    ctx.fillRect(10, 41, 25, 5);
  }

  if (type === 'spring') {
    ctx.fillStyle = '#f08f52';
    ctx.beginPath(); ctx.roundRect(5, 34, 38, 10, 4); ctx.fill();
    ctx.strokeStyle = '#7f6256'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 34); ctx.lineTo(18, 22); ctx.lineTo(26, 34); ctx.lineTo(34, 22); ctx.lineTo(40, 34);
    ctx.stroke();
    ctx.fillStyle = '#ffd07a';
    ctx.beginPath(); ctx.roundRect(7, 17, 34, 7, 3); ctx.fill();
  }

  if (type === 'coin') {
    const width = 28 + Math.sin(time * 3) * 4;
    ctx.drawImage(tileFace('coin'), 24 - width / 2, 8, width, 32);
  }

  if (type === 'key' || type === 'spike') {
    ctx.drawImage(tileFace(type), 0, 0, 48, 48);
  }

  if (type === 'juracore') drawJuracore(ctx, 0, 0, time);

  if (type === 'door' || type === 'enemyDoor') {
    ctx.beginPath(); ctx.roundRect(7, 3, 34, 45, 6); ctx.fill();
    ctx.strokeStyle = type === 'enemyDoor' ? '#4c3e61' : '#6c5142'; ctx.lineWidth = 3; ctx.strokeRect(11, 7, 26, 38);
    ctx.fillStyle = '#f2d9a6';
    if (type === 'enemyDoor') {
      ctx.font = 'bold 19px sans-serif'; ctx.fillText('◆', 15, 31);
    } else {
      ctx.beginPath(); ctx.arc(32, 27, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (type === 'switch' || type === 'timerSwitch') {
    ctx.fillStyle = active ? '#6bcf8c' : type === 'timerSwitch' ? '#d79c58' : '#ef8a68';
    ctx.beginPath(); ctx.roundRect(5, 29, 38, 13, 6); ctx.fill();
    ctx.fillStyle = '#fff7df';
    ctx.beginPath(); ctx.arc(24, active ? 30 : 23, 10, 0, Math.PI * 2); ctx.fill();
    if (type === 'timerSwitch') {
      ctx.fillStyle = '#6f5330'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`${Number(props?.duration ?? 3.2).toFixed(1)}s`, 10, 18);
    }
  }

  if (type === 'warp') {
    const pulse = 2 + Math.sin(time * 4) * 2;
    ctx.strokeStyle = '#7994db'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(24, 25, 15 + pulse, 20, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#d9dcff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(24, 25, 7 + pulse / 2, 12, 0, 0, Math.PI * 2); ctx.stroke();
  }

  if (type === 'enemy' || type === 'flyingEnemy' || type === 'trikeEnemy') {
    drawAnimeEnemy(ctx, type, -8, -9, 64, 56, time, props?.direction === 'left' ? -1 : 1);
  }

  if (type === 'checkpoint' || type === 'start' || type === 'goal') {
    ctx.drawImage(tileFace(active ? 'reached' : type), 0, 0, 48, 48);
  }

  ctx.restore();
}

export function drawPlayer(ctx, p, time, character = p.character) {
  const sheetCharacter = PLAYER_SHEETS[selectedSkin(character)];
  const sheet = sheetCharacter && getSprite(sheetCharacter.src);
  if (sheet?.complete && sheet.naturalWidth) {
    const source = characterFrameFor(sheetCharacter.frames, p, time);
    const targetHeight = Math.max(p.h * 1.9, sheetCharacter.minHeight);
    const targetWidth = targetHeight * source.w / source.h;
    ctx.drawImage(
      sheet,
      source.x, source.y, source.w, source.h,
      p.x + p.w / 2 - targetWidth * ((source.anchorX ?? source.w / 2) / source.w), p.y + p.h - targetHeight,
      targetWidth, targetHeight
    );
    return;
  }
  const dir = p.facing ?? (p.vx < 0 ? -1 : 1);
  const running = p.grounded && Math.abs(p.vx) > 1;
  const walkingLeft = running && dir < 0;
  const jumpingLeft = !p.grounded && dir < 0;
  const dedicatedLeft = walkingLeft || jumpingLeft;
  const walkFrames = walkingLeft ? DINO.walkLeft : DINO.walkRight;
  const frameIndex = running ? Math.floor(time * 8) % 2 : 0;
  const frame = getSprite(!p.grounded ? (jumpingLeft ? DINO.jumpLeft : DINO.jumpRight)
    : running ? walkFrames[frameIndex] : DINO.idle);

  if (!frame?.complete || !frame.naturalWidth || !frame.naturalHeight) {
    drawVectorPlayer(ctx, p, time);
    return;
  }

  const footY = !p.grounded ? (jumpingLeft ? 1156 : 1155) : running ? (walkingLeft ? [1153, 1135] : [1121, 1157])[frameIndex] : 1193;
  const targetHeight = Math.max(p.h * 1.7, 62);
  const targetWidth = targetHeight * (frame.naturalWidth / frame.naturalHeight);

  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + p.h);
  ctx.scale(dedicatedLeft ? 1 : dir, 1);
  ctx.drawImage(frame, -targetWidth * (dedicatedLeft ? .38 : .62), -targetHeight * footY / 1254, targetWidth, targetHeight);
  ctx.restore();
}

// Canvas and WebGL must both wait for an occupied gate to become solid
// again, even after its switch or pressure plate has been released.
export function isPartHidden(o, key, game) {
  if (!game) return false;
  switch (o.type) {
    case 'juracore': return game.collectedJuraCores.has(key);
    case 'coin': return game.coins.has(key);
    case 'key': return game.collectedKeys.has(key);
    case 'door':
    case 'breakable':
    case 'switchBlock':
    case 'pressureBlock':
    case 'timerBlock':
    case 'enemyDoor':
      return !game.solids.has(key);
    default: return false;
  }
}

export function render(ctx, w, h, stage, camera, scale, editing, game, time, selected, cameraY = 0, character, ghost = null) {
  if (w <= 0 || h <= 0) return;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'medium';
  drawBackground(ctx, w, h, stage, camera, cameraY, scale, editing);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-camera, -cameraY);

  if (editing) {
    const night = ['classic', 'crystalCave', 'auroraCliff'].includes(stage.background);
    const stageW = stage.width * TILE, stageH = stage.height * TILE;
    const right = Math.min(stageW, camera + w / scale);
    const bottom = Math.min(stageH, cameraY + h / scale);
    // Keep non-placeable space visually distinct for short levels and zoomed-out views.
    ctx.fillStyle = '#1332496e';
    if(cameraY<0)ctx.fillRect(camera, cameraY, right-camera, -cameraY);
    ctx.fillRect(stageW, cameraY, Math.max(0, camera + w / scale - stageW), h / scale);
    ctx.fillRect(camera, stageH, right - camera, Math.max(0, cameraY + h / scale - stageH));
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = night ? '#ffffff42' : '#16537b45';
    ctx.beginPath();
    for (let x = Math.ceil(camera / TILE) * TILE; x <= right; x += TILE) {
      ctx.moveTo(x, Math.max(0,cameraY)); ctx.lineTo(x, bottom);
    }
    for (let y = Math.max(0,Math.ceil(cameraY / TILE) * TILE); y <= bottom; y += TILE) {
      ctx.moveTo(camera, y); ctx.lineTo(right, y);
    }
    ctx.stroke();
  }

  for (const o of stage.objects) {
    if (o.x * TILE < camera - TILE * 2 || o.x * TILE > camera + w / scale + TILE) continue;
    if (o.y * TILE < cameraY - TILE * 2 || o.y * TILE > cameraY + h / scale + TILE) continue;
    const key = `${o.x},${o.y}`;
    if (game && ['enemy', 'flyingEnemy', 'trikeEnemy', 'movingPlatform', 'crate'].includes(o.type)) continue;
    if (isPartHidden(o, key, game)) continue;

    const active =
      (o.type === 'checkpoint' && game?.checkpoint?.x === o.x && game?.checkpoint?.y === o.y) ||
      (o.type === 'switch' && game?.switchOn) ||
      (o.type === 'timerSwitch' && game?.timerGate > 0) ||
      (o.type === 'plate' && game?.pressureActive);
    drawPart(ctx, o.type, o.x * TILE, o.y * TILE, TILE, time, active, o.props);
  }

  if (editing) {
    drawPart(ctx, 'start', stage.playerStart.x * TILE, stage.playerStart.y * TILE);
    if (selected && selected.x >= 0 && selected.x < stage.width && selected.y >= 0 && selected.y < stage.height) {
      const x = selected.x * TILE, y = selected.y * TILE;
      ctx.fillStyle = '#ffe75955';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = '#124465'; ctx.lineWidth = 4 / scale;
      ctx.strokeRect(x, y, TILE, TILE);
      ctx.strokeStyle = '#ffe759'; ctx.lineWidth = 2 / scale;
      ctx.strokeRect(x, y, TILE, TILE);
    }
  }

  if (game) {
    for (const platform of game.movingPlatforms) {
      if (platform.x > camera - TILE && platform.x < camera + w / scale + TILE) {
        drawPart(ctx, 'movingPlatform', platform.x, platform.y, TILE, time, false, platform);
      }
    }
    for (const crate of game.crates) {
      if (crate.x > camera - TILE && crate.x < camera + w / scale + TILE) {
        drawPart(ctx, 'crate', crate.x - 4, crate.y - 4, TILE, time);
      }
    }
    for (const e of game.enemies) {
      if (e.x > camera - TILE && e.x < camera + w / scale + TILE) {
        const enemyType = e.type ?? 'enemy';
        const flying = enemyType === 'flyingEnemy';
        const ew = TILE * (ENEMY_VISUAL_WIDTH_TILES[enemyType] ?? ENEMY_VISUAL_WIDTH_TILES.enemy), eh = ew * 140 / 160;
        const direction = enemyType === 'trikeEnemy' ? e.direction : (e.vx < 0 ? -1 : 1);
        drawAnimeEnemy(ctx, enemyType, e.x + e.w / 2 - ew * (direction < 0 ? .45 : .55),
          flying ? e.y + e.h / 2 - eh * .55 : e.y + e.h - eh * 132 / 140,
          ew, eh, time, direction, e.state);
      }
    }
    ctx.fillStyle = '#344950';
    for (const shot of game.projectiles) {
      ctx.beginPath();
      ctx.ellipse(shot.x + shot.w / 2, shot.y + shot.h / 2, shot.w / 2, shot.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (ghost) {
      ctx.save();
      ctx.globalAlpha = ghost.opacity;
      drawPlayer(ctx, ghost, time, character);
      ctx.restore();
    }
    drawPlayer(ctx, game.player, time, character);
    drawPoweredPlayerEffect(ctx, game, time);
  }

  ctx.restore();
}
