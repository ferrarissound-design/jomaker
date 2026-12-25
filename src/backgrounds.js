import { TILE } from './stage.js';

// Keep the original IDs so saved courses, records and JO1 codes remain valid.
function theme(id, name, sky, horizon, wash) {
  const src = new URL(`./assets/backgrounds/${id}.webp`, import.meta.url).href;
  return { id, name, src, sky, horizon, wash };
}

export const BACKGROUNDS = {
  tropicalSea: theme('tropicalSea', '空の草原', '#5fc7ff', '#d6f6fc', '#edfcff'),
  sunsetCoast: theme('sunsetCoast', '夕焼け海岸', '#be76a7', '#ffe2a8', '#fff2e7'),
  classic: theme('classic', '星降る山', '#252865', '#8863c4', '#251e55'),
  balloonIsle: theme('balloonIsle', '気球の島', '#73cdff', '#ffe58e', '#fffbe2'),
  auroraCliff: theme('auroraCliff', 'オーロラの崖', '#201e65', '#3ea5c0', '#151d42'),
  crystalCave: theme('crystalCave', '水晶の洞窟', '#06244c', '#36b2ac', '#072940'),
};

const images = new Map();

export function backgroundName(id) {
  return BACKGROUNDS[id]?.name ?? BACKGROUNDS.tropicalSea.name;
}

export function backgroundImage(theme) {
  if (typeof Image === 'undefined') return null;
  if (!images.has(theme.id)) {
    const image = new Image();
    image.decoding = 'async';
    image.src = theme.src;
    images.set(theme.id, image);
  }
  return images.get(theme.id);
}

// The same normalized, top-left crop drives Canvas and WebGL. Leave some
// overhang even on ultra-wide screens. Parallax eases across the entire course
// without wrapping a non-tileable painting or stretching it on rotation.
export function backgroundCrop(image, w, h, stage, camera, cameraY, scale) {
  const aspect = image.naturalWidth / image.naturalHeight;
  const coverWidth = Math.max(w * 1.16, h * 1.06 * aspect);
  const coverHeight = coverWidth / aspect;
  const width = w / coverWidth;
  const height = h / coverHeight;

  function offset(travel, position, imageSize, fraction) {
    if (travel <= 0) return (1 - fraction) / 2;
    const progress = Math.max(0, Math.min(1, position / travel));
    const span = Math.min(1 - fraction, travel * scale * .16 / imageSize);
    return (1 - fraction) / 2 + (progress - .5) * span;
  }

  return {
    x: offset(stage.width * TILE - w / scale, camera, coverWidth, width),
    y: offset(stage.height * TILE - h / scale, cameraY, coverHeight, height),
    width, height
  };
}

export function drawBackground(ctx, w, h, stage, camera, cameraY, scale, editing) {
  const theme = BACKGROUNDS[stage.background] ?? BACKGROUNDS.tropicalSea;
  const image = backgroundImage(theme);
  if (image?.complete && image.naturalWidth) {
    const crop = backgroundCrop(image, w, h, stage, camera, cameraY, scale);
    const iw = image.naturalWidth, ih = image.naturalHeight;
    ctx.drawImage(image, crop.x * iw, crop.y * ih, crop.width * iw, crop.height * ih, 0, 0, w, h);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, theme.sky);
    gradient.addColorStop(1, theme.horizon);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }

  // Separate scenery from interactive objects, especially under the edit grid.
  ctx.fillStyle = theme.wash + (editing ? '80' : '26');
  ctx.fillRect(0, 0, w, h);
}
