import { BACKGROUNDS, backgroundImage } from './backgrounds.js';
import { DINO } from './player-sprites.js';
import { formatTime } from './records.js';
import { drawPart, render } from './render.js';
import { PARTS, TILE } from './stage.js';
import { spikeSprite, tileFace } from './tile-art.js';

const ink = '#102f53';
const rounded = 'Rounded, "Hiragino Maru Gothic ProN", "Noto Sans CJK JP", sans-serif';
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function panel(ctx, x, y, w, h, r, color, stroke, lineWidth = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (lineWidth) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function text(ctx, value, x, y, size, maxWidth, color = ink, numeric = false) {
  ctx.font = numeric ? `${size}px Lilita, sans-serif` : `900 ${size}px ${rounded}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y, maxWidth);
}

// Keep the start in view even when the course travels right to left or vertically.
function scene(ctx, stage, dino) {
  const start = stage.playerStart;
  const goal = stage.objects.find((o) => o.type === 'goal');
  const left = goal && goal.x < start.x;
  const columns = Math.min(stage.width, 18);
  const unit = 1026 / columns;
  const x = clamp(start.x + 0.5 - columns * (left ? 0.8 : 0.2), 0, stage.width - columns);
  // Leave the logo clear and show the floor below high starting points.
  const foot = clamp((start.y + 1) * unit, 193 + 1.75 * unit, 628 - unit);
  const y = start.y + 1 - foot / unit;
  ctx.save();
  ctx.translate(27, 27);
  ctx.beginPath();
  ctx.roundRect(0, 0, 1026, 628, [30, 30, 0, 0]);
  ctx.clip();
  render(ctx, 1026, 628, stage, x * TILE, unit / TILE, false, null, 0.45, null, y * TILE);
  ctx.imageSmoothingQuality = 'high';
  const side = 1.75 * unit;
  const center = clamp((start.x + 0.5 - x) * unit, side / 2, 1026 - side / 2);
  ctx.translate(center, foot);
  if (left) ctx.scale(-1, 1);
  ctx.drawImage(dino, -side / 2, -side * 0.95, side, side);
  ctx.restore();
}

// Keep combining marks and joined emoji together when a long name needs two rows.
function title(ctx, name) {
  const value = name.trim() || '名前のない冒険';
  ctx.font = `900 70px ${rounded}`;
  if (ctx.measureText(value).width <= 1260) {
    text(ctx, value, 540, 751, 70, 944);
    return;
  }
  const chars =
    typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter('ja').segment(value), (s) => s.segment)
      : Array.from(value);
  const middle = Math.ceil(chars.length / 2);
  text(ctx, chars.slice(0, middle).join(''), 540, 720, 50, 944);
  text(ctx, chars.slice(middle).join(''), 540, 783, 50, 944);
}

function metrics(ctx, stage, record, theme) {
  const coins = stage.objects.filter((o) => o.type === 'coin').length;
  const last = record ? ['自己ベスト', formatTime(record.bestTime)] : ['テーマ', theme.name];
  const fields = [['長さ', stage.width + 'マス'], ['コイン', coins + '枚'], last];
  panel(ctx, 64, 848, 952, 149, 28, '#eaf6ff');
  for (const x of [355, 639]) panel(ctx, x, 874, 4, 97, 2, '#c7e2f6');
  fields.forEach(([label, value], i) => {
    const center = [209, 498, 827][i];
    text(ctx, label, center + 23, 892, 32, 212, '#406584');
    text(ctx, value, center, 952, 50, i < 2 ? 235 : 322, ink, i === 2 && record);
    const x = center - label.length * 16 - 28;
    if (i < 2 || record) {
      const image = tileFace(['start', 'coin', 'goal'][i]);
      ctx.drawImage(image, x, 870, 43, 43);
    } else {
      ctx.fillStyle = '#1674b9';
      ctx.fill(new Path2D(`M${x} 908 l12 -20 5 7 12 -21 19 34 Z`));
    }
  });
}

function miniMap(ctx, stage) {
  panel(ctx, 64, 1022, 952, 154, 24, ink);
  const h = 120 / stage.height;
  const w = Math.min(910 / stage.width, 4 * h);
  const x = 540 - (w * stage.width) / 2;
  const y = 1039;
  ctx.fillStyle = '#4484ba55';
  for (let cx = 87; cx <= 996; cx += 24) {
    for (let cy = 1041; cy <= 1159; cy += 24) ctx.fillRect(cx, cy, 3, 3);
  }
  for (const part of stage.objects) {
    if (part.type === 'coin') {
      ctx.fillStyle = '#ffdf39';
      ctx.beginPath();
      ctx.arc(
        x + (part.x + 0.5) * w,
        y + (part.y + 0.5) * h,
        Math.max(1.5, Math.min(w, h) * 0.48),
        0,
        Math.PI * 2,
      );
      ctx.fill();
      continue;
    }
    ctx.fillStyle = part.type === 'ground' ? '#87e66d' : PARTS[part.type][2];
    ctx.fillRect(x + part.x * w, y + part.y * h, Math.ceil(w), Math.ceil(h));
  }
  function marker(part, type) {
    if (!part) return;
    const px = x + w * (part.x + 0.5);
    const py = Math.max(y + 42, y + h * (part.y + 1));
    drawPart(ctx, type, clamp(px - 11, 73, 964), py - 44, 47);
  }
  marker(stage.playerStart, 'start');
  marker(
    stage.objects.find((o) => o.type === 'goal'),
    'goal',
  );
}

export async function drawStageCard(stage, record) {
  const theme = BACKGROUNDS[stage.background] ?? BACKGROUNDS.tropicalSea;
  const [logo, dino, jump] = await Promise.all([
    loadImage(new URL('./assets/title.svg', import.meta.url).href),
    loadImage(DINO.idle),
    loadImage(DINO.jumpRight),
    backgroundImage(theme).decode(),
    Promise.allSettled([
      stage.objects.some((part) => part.type === 'spike') && spikeSprite().decode(),
      document.fonts.load('900 44px Rounded', 'ステージカード'),
      document.fonts.load('50px Lilita', '0123456789'),
    ]),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.lineJoin = 'round';
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, 1350);
  panel(ctx, 12, 12, 1056, 1326, 45, '#ffda29');
  panel(ctx, 26, 26, 1028, 1298, 32, '#fff', ink, 6);
  scene(ctx, stage, dino);
  ctx.drawImage(logo, 65, 63, 483, 127);
  panel(ctx, 669, 86, 341, 87, 26, ink);
  panel(ctx, 669, 78, 341, 87, 26, '#ffda29', ink, 6);
  text(ctx, 'ステージカード', 840, 122, 41, 306);
  panel(ctx, 24, 651, 1032, 7, 0, ink);
  title(ctx, stage.name);
  metrics(ctx, stage, record, theme);
  miniMap(ctx, stage);
  panel(ctx, 28, 1205, 1024, 118, [0, 0, 30, 30], '#0566b1');
  ctx.drawImage(jump, 50, 1189, 134, 134);
  text(ctx, '「コードで遊ぶ」から元の画像を開こう！', 603, 1265, 42, 848, '#fff');
  return canvas;
}
