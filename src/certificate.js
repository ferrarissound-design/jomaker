import { BACKGROUNDS } from './backgrounds.js';
import { formatTime } from './records.js';

const ink = '#102f53';
const rounded = 'Rounded, "Hiragino Maru Gothic ProN", "Noto Sans CJK JP", sans-serif';
const medals = [
  ['クリア', '#c0ffe7', '#56e5ab', '#02654c'],
  ['ノーミス', '#f0dcff', '#bf9aff', '#602ba1'],
  ['全コイン', '#fff898', '#ffc52a', '#89440a'],
];

async function artwork(src) {
  const image = new Image();
  image.src = new URL(src, import.meta.url).href;
  await image.decode();
  return image;
}

function gradient(ctx, top, bottom, ...colors) {
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function shape(ctx, path, fill, border, width = 0) {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (width) {
    ctx.strokeStyle = border;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
}

function panel(ctx, x, y, w, h, radius, ...colors) {
  const path = new Path2D();
  path.roundRect(x, y, w, h, radius);
  shape(ctx, path, ...colors);
}

function star(x, y, size) {
  const path = new Path2D();
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI * (i / 5 - 0.5);
    const r = i % 2 ? size * 0.54 : size;
    path.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  path.closePath();
  return path;
}

function text(ctx, value, x, y, size, maxWidth, color = ink, align = 'center', numeric = false) {
  ctx.font = numeric ? `${size}px Lilita, sans-serif` : `900 ${size}px ${rounded}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y, maxWidth);
}

// Use the record book's green flag, violet star and gold coin for the three awards.
function badge(ctx, x, y, index, earned) {
  ctx.save();
  ctx.translate(x, y);
  const [, light, dark, stroke] = medals[index];
  if (earned) {
    panel(ctx, -33, -29, 66, 66, 33, stroke);
    panel(ctx, -33, -33, 66, 66, 33, gradient(ctx, -33, 33, light, dark), stroke, 3);
    panel(ctx, -28, -28, 56, 56, 28, '#ffffff15', '#ffffffad', 2);
    if (index === 0) {
      shape(ctx, new Path2D('M-12 16 V-16 Q-4 -22 4 -16 Q9 -13 16 -16 V3 Q9 8 2 4 Q-4 0 -12 4'), stroke, stroke, 4);
    } else if (index === 1) {
      shape(ctx, star(0, 0, 18), stroke, stroke, 4);
    } else {
      panel(ctx, -16, -16, 32, 32, 16, dark, stroke, 4);
      panel(ctx, -3, -10, 6, 20, 3, stroke);
    }
  } else {
    panel(ctx, -33, -33, 66, 66, 33, '#eaf2f9', '#cfdeeb', 3);
    panel(ctx, -12, -3, 24, 6, 3, '#9cb1c7');
  }
  ctx.restore();
}

function ribbon(ctx) {
  const tail = new Path2D('M146 404 H45 L77 463 L45 516 H199 L146 474 Z');
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) ctx.transform(-1, 0, 0, 1, 1200, 0);
    shape(ctx, tail, '#ffb414', ink, 7);
    shape(ctx, new Path2D('M145 457 L199 516 V449 Z'), '#cc6716', ink, 7);
    ctx.restore();
  }
  panel(ctx, 116, 362, 968, 125, 20, '#eb8717', ink, 8);
  panel(ctx, 116, 355, 968, 120, 20, gradient(ctx, 355, 475, '#fffc91', '#ffdf2b', '#ffbf13'), ink, 8);
  panel(ctx, 126, 365, 948, 100, 13, '#ffffff00', '#fff9b1', 4);
  for (const x of [175, 1025]) shape(ctx, star(x, 416, 23), '#fffc9e', '#9b4b09', 4);
  text(ctx, '全ステージクリア認定証', 600, 417, 69, 782);
}

function laurel(ctx, side, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  for (let i = 0; i < 6; i++) {
    const leaf = new Path2D();
    leaf.ellipse(0, 0, 15, 6, -0.57, 0, Math.PI * 2);
    leaf.ellipse(12, 12, 16, 6, 0.65, 0, Math.PI * 2);
    shape(ctx, leaf, '#f3aa20');
    ctx.translate(20, 1);
    ctx.rotate(-0.17);
  }
  ctx.restore();
}

async function loadFonts() {
  // If a web font fails to load, keep the system Japanese fallback usable.
  await Promise.allSettled([
    document.fonts.load('900 40px Rounded', '全ステージクリア認定証'),
    document.fonts.load('40px Lilita', '0123456789'),
  ]);
}

export async function drawCertificate(entries) {
  const [hero, title, scenes] = await Promise.all([
    artwork('./assets/backgrounds/hero.webp'),
    artwork('./assets/title.svg'),
    Promise.all(entries.map(({ stage }) => artwork(BACKGROUNDS[stage.background].src))),
    loadFonts(),
  ]);
  const earned = entries.map(({ record }) => [true, record.noMiss, record.allCoins]);
  const count = earned.flat().filter(Boolean).length;
  const total = entries.length * medals.length;
  const complete = count === total;

  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 2250;
  const ctx = canvas.getContext('2d');
  ctx.scale(1.5, 1.5);
  ctx.imageSmoothingQuality = 'high';
  ctx.lineJoin = ctx.lineCap = 'round';

  // Keep the artwork and typography in one 1200 × 1500 coordinate system.
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1200, 1500);
  const frame = complete
    ? gradient(ctx, 0, 1500, '#ffdf4a', '#ffe793', '#ffb92a')
    : gradient(ctx, 0, 1500, '#8cebff', '#ffffff', '#71bcff');
  panel(ctx, 13, 13, 1174, 1474, 47, frame);
  panel(ctx, 29, 29, 1142, 1442, 34, '#fff', ink, 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(32, 32, 1136, 1436, 31);
  ctx.clip();
  ctx.drawImage(hero, 32, 25, 1136, 400);
  ctx.drawImage(title, 65, 110, 594, 157);
  ctx.restore();
  ctx.save();
  ctx.translate(0, 9);
  ribbon(ctx);
  ctx.restore();

  laurel(ctx, -1, 299, 574);
  laurel(ctx, 1, 901, 574);
  text(ctx, complete ? '全メダル達成！' : '獲得メダル', 468, 557, 43, 267, complete ? '#ac5400' : ink);
  text(ctx, `${count} / ${total}`, 734, 556, 67, 222, complete ? '#ac5400' : '#076dc7', 'center', true);

  const columns = [829, 939, 1070];
  panel(ctx, 60, 622, 1080, 66, 18, '#e7f4ff');
  text(ctx, 'ステージ', 94, 655, 30, 180, ink, 'left');
  text(ctx, 'ベストタイム', 680, 655, 29, 188);
  medals.forEach(([label], i) => text(ctx, label, columns[i], 655, 27, 108));

  entries.forEach(({ stage, record }, i) => {
    const y = 746 + 108 * i;
    const image = scenes[i];
    if (i) panel(ctx, 76, y - 54, 1048, 2, 1, '#dbe8f3');
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(77, y - 38, 126, 76, 14);
    ctx.clip();
    const w = image.naturalHeight * 126 / 76;
    ctx.drawImage(image, (image.naturalWidth - w) / 2, 0, w, image.naturalHeight, 77, y - 38, 126, 76);
    ctx.restore();
    text(ctx, stage.name, 224, y, 34, 346, ink, 'left');
    text(ctx, formatTime(record.bestTime), 680, y, 44, 187, ink, 'center', true);
    earned[i].forEach((won, index) => badge(ctx, columns[index], y, index, won));
  });

  if (complete) {
    const gold = gradient(ctx, 1376, 1438, '#fff7a4', '#ffd324', '#ffa718');
    panel(ctx, 60, 1365, 1080, 86, 22, gradient(ctx, 1365, 1451, '#284776', '#10294c'));
    text(ctx, 'パーフェクト！', 600, 1409, 47, 485, gold);
    const crown = new Path2D('M-30 -16 L-13 -4 L0 -24 L13 -4 L30 -16 L24 14 H-24 Z M-24 19 H24 V24 H-24 Z');
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(600 + side * 237, 1407);
      shape(ctx, crown, gradient(ctx, -24, 19, '#fff7a4', '#ffd324', '#ffa718'));
      shape(ctx, star(side * 107, 0, 15), '#ffe361');
      shape(ctx, star(side * 176, 0, 11), '#fff6b3');
      shape(ctx, star(side * 244, 0, 8), '#ffffff');
      ctx.restore();
    }
  } else {
    panel(ctx, 60, 1369, 1080, 76, 21, '#e3f4ff');
    text(ctx, 'おめでとう！', 600, 1407, 42, 500);
    for (const x of [360, 840]) shape(ctx, star(x, 1407, 23), '#ffd22d', '#d98909', 3);
  }
  return canvas;
}
