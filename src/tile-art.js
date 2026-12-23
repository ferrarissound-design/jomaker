// Palette, editor, Canvas fallback and WebGL all sample the same tile faces.
// Bake the artwork once at 4x so small tiles downsample cleanly on phones.
const faces = new Map();

export function tileFace(type) {
  if (faces.has(type)) return faces.get(type);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.scale(4, 4);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (type === 'ground') grass(ctx);
  else if (type === 'spike') spikes(ctx);
  else if (type === 'key') key(ctx);
  else if (type === 'block') block(ctx);
  else if (type === 'platform') platform(ctx);
  else if (type === 'coin') coin(ctx);
  else flag(ctx, type);
  faces.set(type, canvas);
  return canvas;
}

function gradient(ctx, a, b, from, to) {
  const fill = ctx.createLinearGradient(0, a, 0, b);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  return fill;
}

function grass(ctx) {
  ctx.fillStyle = gradient(ctx, 13, 48, '#e59750', '#93533f');
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = '#724131';
  ctx.fillRect(0, 46, 48, 2);
  for (const [x, y, size] of [[4,27,4], [15,21,3], [30,25,5], [18,37,6], [6,41,2], [42,34,3], [35,42,2]]) {
    ctx.fillStyle = '#783e30a0';
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x, y - size * .65);
    ctx.lineTo(x + size, y - size * .2);
    ctx.lineTo(x + size * .5, y + size * .65);
    ctx.lineTo(x - size * .7, y + size * .4);
    ctx.fill();
    ctx.strokeStyle = '#ffcb7b9c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x - size * .7, y + size * .5);
    ctx.lineTo(x + size * .5, y + size * .75);
    ctx.stroke();
  }
  const fringe = (y, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, y);
    ctx.quadraticCurveTo(6, y + 9, 12, y + 1);
    ctx.quadraticCurveTo(18, y + 14, 24, y);
    ctx.quadraticCurveTo(29, y + 7, 34, y);
    ctx.quadraticCurveTo(41, y + 10, 48, y);
    ctx.lineTo(48, 0);
    ctx.fill();
  };
  fringe(13, '#89453285');
  fringe(10, '#395b23');
  fringe(8, gradient(ctx, 3, 15, '#a5e535', '#43a83a'));
  fringe(5, '#a8e835');
  ctx.fillStyle = '#dfff7f';
  ctx.fillRect(0, 0, 48, 2.7);
  ctx.strokeStyle = '#dfff7f';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(6, 4);
  ctx.lineTo(9, 6);
  ctx.moveTo(19, 6);
  ctx.lineTo(22, 4);
  ctx.moveTo(39, 4);
  ctx.lineTo(42, 5);
  ctx.stroke();
}

function block(ctx) {
  ctx.fillStyle = '#833d28';
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = gradient(ctx, 4, 45, '#ffe387', '#cc6026');
  ctx.fillRect(2, 2, 44, 43);
  ctx.fillStyle = '#fff2be';
  ctx.fillRect(6, 3, 36, 3);
  ctx.fillStyle = '#a24c2b';
  ctx.fillRect(5, 8, 38, 33);
  ctx.fillStyle = gradient(ctx, 10, 39, '#ffbd53', '#ed8b34');
  ctx.fillRect(6, 9, 36, 30);
  for (const x of [11, 37]) {
    for (const y of [14, 34]) {
      ctx.fillStyle = '#ac5626';
      ctx.beginPath();
      ctx.arc(x, y, 1.9, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#fff78c';
      ctx.fillRect(x - 1, y - 1.6, 1.8, 1.4);
    }
  }
}

function platform(ctx) {
  // The short face of the one-way ledge uses the top third of this tile.
  ctx.fillStyle = '#235349';
  ctx.fillRect(0, 0, 48, 16);
  ctx.fillStyle = '#54ac42';
  ctx.fillRect(1, 2, 46, 11);
  ctx.fillStyle = '#a4de39';
  ctx.fillRect(1, 1, 46, 6);
  ctx.fillStyle = '#ddff89';
  ctx.fillRect(2, 1, 44, 2.5);
  ctx.fillStyle = '#308146';
  ctx.fillRect(5, 9, 27, 2);
  ctx.fillRect(37, 9, 5, 2);
}

function coin(ctx) {
  const disk = (radius, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(24, 24, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disk(24, '#954316');
  disk(22, gradient(ctx, 5, 42, '#fffbc6', '#ffa01c'));
  disk(17.5, '#d5760b');
  disk(15, gradient(ctx, 11, 37, '#ffa207', '#ffef30'));
  ctx.fillStyle = '#b86508';
  ctx.beginPath();
  ctx.roundRect(19, 13, 10, 23, 4);
  ctx.fill();
  ctx.fillStyle = '#fff796';
  ctx.beginPath();
  ctx.roundRect(22, 13, 7, 20, 4);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(24, 24, 19.5, Math.PI * 1.15, Math.PI * 1.42);
  ctx.stroke();
}

function flag(ctx, type) {
  const color = { goal: '#ff6338', start: '#14bf89', checkpoint: '#2688ed', reached: '#f29719' }[type];
  ctx.fillStyle = '#294461';
  ctx.beginPath();
  ctx.roundRect(4, 43, 15, 5, 2);
  ctx.fill();
  ctx.fillRect(8, 5, 6, 39);
  ctx.fillStyle = '#fff4bc';
  ctx.fillRect(10, 5, 2, 38);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#243f5c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(13, 7);
  ctx.bezierCurveTo(24, 1, 34, 11, 45, 6);
  ctx.lineTo(40, 17);
  ctx.lineTo(45, 28);
  ctx.bezierCurveTo(31, 34, 25, 23, 13, 29);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(11, 5, 3.7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe669';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'white';
  if (type === 'start') {
    ctx.beginPath();
    ctx.moveTo(22, 10);
    ctx.lineTo(34, 17);
    ctx.lineTo(22, 24);
    ctx.fill();
  } else {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5 - Math.PI / 2;
      const r = i % 2 ? 4.5 : 9.3;
      ctx.lineTo(27 + r * Math.cos(angle), 17 + r * Math.sin(angle));
    }
    ctx.fill();
  }
}

function key(ctx) {
  for (const [width, color] of [[10, '#673726'], [6, '#ffcd2d'], [2, '#fff9af']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(16, 16, 10, 0, Math.PI * 2);
    ctx.moveTo(23, 23);
    ctx.lineTo(40, 40);
    ctx.lineTo(42, 36);
    ctx.moveTo(33, 33);
    ctx.lineTo(38, 28);
    ctx.stroke();
  }
}

let spikeImage;

export function spikeSprite() {
  if (!spikeImage) {
    spikeImage = new Image();
    spikeImage.decoding = 'async';
    spikeImage.src = new URL('./assets/sprites/51CF049A-807B-4434-B262-7694990C3EE5.webp', import.meta.url).href;
  }
  return spikeImage;
}

function spikes(ctx) {
  const image = spikeSprite();
  const paint = () => {
    ctx.clearRect(0, 0, 48, 48);
    // Alpha bounds in the 384px runtime WebP. Align the base with the floor.
    ctx.drawImage(image, 37, 123, 310, 138, 0, 10, 48, 38);
  };
  if (image.complete && image.naturalWidth) return paint();
  image.addEventListener('load', paint, { once: true });
  ctx.fillStyle = '#e15762';
  for (let x = 0; x < 48; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 48);
    ctx.lineTo(x + 8, 10);
    ctx.lineTo(x + 16, 48);
    ctx.fill();
  }
}
