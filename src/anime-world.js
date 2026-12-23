import { tileFace, spikeSprite } from './tile-art.js';
import { BACKGROUNDS, backgroundImage, backgroundCrop } from './backgrounds.js';

// Procedural artwork: shared textures/geometry keep the mobile scene lightweight.
export function initAnimeStyle(view) {
  const T = view.THREE;
  view.animeTextures = [];
  const ramp = new T.DataTexture(new Uint8Array([110, 180, 235, 255]), 4, 1, T.RedFormat);
  ramp.minFilter = ramp.magFilter = T.NearestFilter;
  ramp.needsUpdate = true;
  view.toonRamp = ramp;
  view.animeTextures.push(ramp);
  view.outlineMaterial = new T.MeshBasicMaterial({ color: '#284839', side: T.BackSide });
}

export function tileMaterial(view, type) {
  const key = 'tile-' + type;
  if (!view.materials.has(key)) {
    const T = view.THREE;
    const map = new T.CanvasTexture(tileFace(type));
    if (type === 'spike' && !spikeSprite().complete) {
      spikeSprite().addEventListener('load', () => { map.needsUpdate = true; }, { once: true });
    }
    map.colorSpace = T.SRGBColorSpace;
    view.animeTextures.push(map);
    const material = new T.MeshBasicMaterial({ map, alphaTest: .4 });
    view.materials.set(key, material);
  }
  return view.materials.get(key);
}

export function makeTerrain(view, type) {
  const T = view.THREE;
  // One draw call per tile. Sample a bright stripe from the tile's front for
  // the top face. A single material covers the sides and underside as well.
  const box = view.geometry('terrain-' + type, () => {
    const height = type === 'platform' ? 1 / 3 : 1;
    const geometry = new T.BoxGeometry(1, height, .8);
    geometry.translate(0, (1 - height) / 2, 0);
    const { uv, normal } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const y = uv.getY(i);
      const up = normal.getY(i);
      if (up === 1) {
        uv.setY(i, type === 'block' ? .86 + .08 * y : .9 + .05 * y);
      } else if (up === -1) {
        uv.setY(i, 1 - height + .01 + .04 * y);
      } else {
        uv.setY(i, 1 - height + y * height);
      }
    }
    return geometry;
  });
  return new T.Mesh(box, tileMaterial(view, type));
}

export function makeCoin(view) {
  const T = view.THREE;
  // Both caps share one texture and the edge uses a strip of its gold bevel.
  const disc = view.geometry('coin', () => {
    const geometry = new T.CylinderGeometry(.32, .32, .13, 28);
    const { uv, normal } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      if (normal.getY(i) === 0) uv.setXY(i, .5, .12 + uv.getY(i) * .26);
    }
    return geometry.rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  });
  const coin = new T.Mesh(disc, tileMaterial(view, 'coin'));
  coin.userData.spin = true;
  return coin;
}

export function buildAnimeBackdrop(view) {
  const theme = BACKGROUNDS[view.stage.background] ?? BACKGROUNDS.tropicalSea;
  const image = backgroundImage(theme);
  const T = view.THREE;
  view.scene.background = new T.Color(theme.horizon);
  let texture;
  return (width, height, camera, cameraY, scale) => {
    if (!image?.complete || !image.naturalWidth) return;
    if (!texture) {
      // Apply the same light tint as Canvas once, never re-upload the painting
      // as the camera moves. The shader handles the crop via the UV transform.
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      ctx.fillStyle = theme.wash + '26';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = T.LinearFilter;
      view.animeTextures.push(texture);
      view.scene.background = texture;
    }
    const crop = backgroundCrop(image, width, height, view.stage, camera, cameraY, scale);
    texture.repeat.set(crop.width, crop.height);
    texture.offset.set(crop.x, 1 - crop.y - crop.height);
  };
}
