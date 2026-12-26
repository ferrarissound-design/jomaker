import { makeJuracore, updateJuracore, updatePowerAura } from './render3d-juracore.js';
import { makeStagePart } from './anime-stage-parts.js';
import { makeAnimeEnemy, animateAnimeEnemy } from './anime-enemies-sprites.js';
import { TILE, PARTS } from './stage.js';
import { initAnimeStyle, makeTerrain, buildAnimeBackdrop, makeCoin, tileMaterial } from './anime-world.js';
import { characterFrameNameFor } from './player-characters.js';
import { PLAYER_SHEETS, DINO, drawVectorPlayer, selectedSkin } from './player-sprites.js';

export async function createPlayRenderer(canvas, stage, playerCharacter) {
  const THREE = await import('./vendor/three/three.module.min.js');
  return new ThreePlayRenderer(THREE, canvas, stage, playerCharacter);
}

export class ThreePlayRenderer {
  constructor(THREE, canvas, stage, playerCharacter) {
    this.THREE = THREE;
    this.stage = stage;
    this.playerCharacter = selectedSkin(playerCharacter);
    this.canvas = canvas;
    this.materials = new Map();
    this.geometries = new Map();
    initAnimeStyle(this);
    this.staticEntries = [];
    this.enemySignature = '';
    this.enemyNodes = [];
    this.crateNodes = [];
    this.platformNodes = [];
    this.projectileNodes = [];
    this.effects = [];
    this.lastLandingSerial = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, .1, 140);
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(0xf6fbff, 0x88989f, 1.35);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff3df, 1.8);
    sun.position.set(8, 18, 12);
    this.sun = sun;
    this.scene.add(sun);

    this.world = new THREE.Group();
    this.dynamic = new THREE.Group();
    this.scene.add(this.world, this.dynamic);

    this.updateBackdrop = buildAnimeBackdrop(this);
    this.buildStaticStage();
    this.loadPlayerSprites();
    const playerMaterial = new THREE.SpriteMaterial({
      map: this.fallbackTexture,
      // Tall character sprites extend above the collision body. Keep the
      // silhouette readable beside solid tiles and beneath narrow ledges.
      depthTest: false,
      transparent: true,
      depthWrite: false,
      alphaTest: .02,
      toneMapped: false
    });
    this.playerNode = new THREE.Sprite(playerMaterial);
    this.playerNode.userData.baseScale = 1.55;
    this.playerNode.userData.ownedMaterial = playerMaterial;
    this.playerNode.scale.set(1.55, 1.55, 1);
    this.playerNode.renderOrder = 4;
    this.dynamic.add(this.playerNode);
    this.playerShadow = this.makeContactShadow();
    this.dynamic.add(this.playerShadow);
  }

  loadPlayerSprites() {
    const T = this.THREE;
    // Keep a visible player during image decode and if a sprite is unavailable.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.scale(2.4, 2.4);
    drawVectorPlayer(ctx, { x: 26, y: 35, w: 28, grounded: true, vx: 0 }, 0);
    this.fallbackTexture = new T.CanvasTexture(canvas);
    this.fallbackTexture.colorSpace = T.SRGBColorSpace;
    this.animeTextures.push(this.fallbackTexture);

    this.playerTextures = [];
    this.playerLeftTextures = [];
    const skin = PLAYER_SHEETS[this.playerCharacter];
    if (skin) {
      const sheet = new Image();
      this.playerSheet = sheet;
      sheet.decoding = 'async';
      sheet.onload = () => {
        const frames = {};
        for (const [name, frame] of Object.entries(skin.frames)) {
          const crop = document.createElement('canvas');
          crop.width = frame.w;
          crop.height = frame.h;
          crop.getContext('2d').drawImage(sheet, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
          const texture = new T.CanvasTexture(crop);
          texture.colorSpace = T.SRGBColorSpace;
          frames[name] = texture;
          this.animeTextures.push(texture);
        }
        this.sheetTextures = frames;
      };
      sheet.src = skin.src;
      return;
    }

    const loader = new T.TextureLoader();
    const load = src => {
      const texture = loader.load(src);
      texture.colorSpace = T.SRGBColorSpace;
      return texture;
    };
    this.playerIdleTexture = load(DINO.idle);
    this.playerTextures = DINO.walkRight.map(load);
    this.playerLeftTextures = DINO.walkLeft.map(load);
    this.playerJumpTexture = load(DINO.jumpRight);
    this.playerLeftJumpTexture = load(DINO.jumpLeft);
  }

  geometry(name, factory) {
    if (!this.geometries.has(name)) this.geometries.set(name, factory());
    return this.geometries.get(name);
  }

  material(color) {
    const key = 'toon-' + color;
    if (!this.materials.has(key)) {
      this.materials.set(key, new this.THREE.MeshToonMaterial({
        gradientMap: this.toonRamp,
        color
      }));
    }
    return this.materials.get(key);
  }

  mesh(geometry, material) {
    const mesh = new this.THREE.Mesh(geometry, material);
    if (material.isMeshToonMaterial) {
      const outline = new this.THREE.Mesh(geometry, this.outlineMaterial);
      outline.scale.setScalar(1.035);
      mesh.add(outline);
    }
    return mesh;
  }

  box(w, h, d, color) {
    const m = this.mesh(
      this.geometry('box', () => new this.THREE.BoxGeometry(1, 1, 1)),
      this.material(color)
    );
    m.scale.set(w, h, d);
    return m;
  }

  sphere(w, h, d, color) {
    const m = this.mesh(
      this.geometry('sphere', () => new this.THREE.SphereGeometry(.5, 16, 10)),
      this.material(color)
    );
    m.scale.set(w, h, d);
    return m;
  }

  cylinder(radius, height, color, segments = 12) {
    const key = `cylinder-${segments}`;
    const m = this.mesh(
      this.geometry(key, () => new this.THREE.CylinderGeometry(.5, .5, 1, segments)),
      this.material(color)
    );
    m.scale.set(radius * 2, height, radius * 2);
    return m;
  }

  torus(radius, tube, color) {
    const key = `torus-${radius}-${tube}`;
    return this.mesh(
      this.geometry(key, () => new this.THREE.TorusGeometry(radius, tube, 10, 24)),
      this.material(color)
    );
  }

  makeContactShadow() {
    const material = new this.THREE.MeshBasicMaterial({
      color: 0x244b46,
      transparent: true,
      opacity: .2,
      depthWrite: false
    });
    const shadow = this.mesh(
      this.geometry('contact-shadow', () => new this.THREE.CircleGeometry(.42, 24)),
      material
    );
    shadow.scale.set(1.05, .3, 1);
    shadow.renderOrder = 3;
    shadow.userData.ownedMaterial = material;
    return shadow;
  }

  makePart(type, props = null) {
    if (type === 'ground' || type === 'block' || type === 'platform') return makeTerrain(this, type);
    if (type === 'coin') return makeCoin(this);
    if (type === 'juracore') return makeJuracore(this);
    const part = makeStagePart(this, type, props);
    if (part) return part;
    const T = this.THREE;
    const g = new T.Group();

    if (type === 'warp') {
      const outer = this.torus(.38, .07, '#7994db');
      const inner = this.torus(.22, .035, '#d9dcff');
      g.add(outer, inner);
      g.userData.pulse = true;
      return g;
    }

    if (['spike', 'key', 'checkpoint', 'goal', 'start'].includes(type)) {
      const plane = this.geometry('tile-face', () => new T.PlaneGeometry(1, 1));
      const sprite = new T.Mesh(plane, tileMaterial(this, type));
      const size = type === 'goal' ? 1.55 : type === 'checkpoint' ? 1.18 : 1;
      sprite.scale.set(size, size, 1);
      sprite.position.y = (size - 1) / 2;
      g.add(sprite);
      if (type === 'checkpoint') g.userData.flag = sprite;
      return g;
    }

    g.add(this.box(.78, .78, .58, PARTS[type]?.[2] ?? '#ffffff'));
    return g;
  }

  buildStaticStage() {
    for (const o of this.stage.objects) {
      if (['enemy', 'flyingEnemy', 'trikeEnemy', 'movingPlatform', 'crate'].includes(o.type)) continue;
      const node = this.makePart(o.type, o.props);
      node.position.set(o.x + .5, this.stage.height - o.y - .5, this.depthFor(o.type));
      this.world.add(node);
      this.staticEntries.push({ o, key: `${o.x},${o.y}`, node });
    }
  }

  depthFor(type) {
    if (['ground', 'block', 'breakable', 'switchBlock', 'pressureBlock', 'timerBlock', 'platform'].includes(type)) return 0;
    if (['door', 'enemyDoor', 'cannon'].includes(type)) return .24;
    return .48;
  }

  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  hidden(o, key, game) {
    if (!game) return false;
    if (o.type === 'juracore' && game.collectedJuraCores?.has(key)) return true;
    if (o.type === 'coin' && game.coins.has(key)) return true;
    if (o.type === 'key' && game.collectedKeys.has(key)) return true;
    if (o.type === 'door' && game.openedDoors.has(key)) return true;
    if (o.type === 'breakable' && game.brokenBlocks.has(key)) return true;
    if (o.type === 'switchBlock' && game.switchOn) return true;
    if (o.type === 'pressureBlock' && game.pressureActive) return true;
    if (o.type === 'timerBlock' && game.timerGate > 0) return true;
    if (o.type === 'enemyDoor' && game.enemies.length === 0) return true;
    return false;
  }

  updateStatic(game, time) {
    for (const entry of this.staticEntries) {
      const { o, key, node } = entry;
      node.visible = !this.hidden(o, key, game);
      if (!node.visible) continue;
      if (node.userData.juracore) {
        node.position.y = this.stage.height - o.y - .5 + .045 * Math.sin(time * 3.2 + o.x * .17);
        updateJuracore(node, time);
      }
      if (node.userData.spin) {
        node.rotation.y = time * 3.2 + o.x * .25;
        node.position.y = this.stage.height - o.y - .5 + .065 * Math.sin(time * 3 + o.x * .5);
      }
      if (node.userData.pulse) {
        const pulse = 1 + Math.sin(time * 4.2) * .07;
        node.scale.setScalar(pulse);
      }
      if (o.type === 'checkpoint' && node.userData.flag) {
        const active = game?.checkpoint?.x === o.x && game?.checkpoint?.y === o.y;
        node.userData.flag.material = tileMaterial(this, active ? 'reached' : 'checkpoint');
      }
      if (['switch', 'timerSwitch', 'plate'].includes(o.type) && node.userData.button) {
        const active = o.type === 'switch' ? game?.switchOn
          : o.type === 'timerSwitch' ? game?.timerGate > 0
            : game?.pressureActive;
        node.userData.button.position.y = active ? -.18 : (o.type === 'plate' ? -.36 : -.08);
      }
    }
  }

  releaseDynamicNode(node) {
    if (!node) return;
    this.dynamic.remove(node);
    if (node.userData.ownedMaterial) {
      node.userData.ownedMaterial.dispose();
      node.userData.ownedMaterial = null;
    }
  }

  ensureEnemies(game) {
    const signature = game.enemies.map(e => e.type ?? 'enemy').join('|');
    if (signature === this.enemySignature) return;
    for (const node of this.enemyNodes) this.releaseDynamicNode(node);
    this.enemyNodes = game.enemies.map(e => {
      const node = makeAnimeEnemy(this, e.type ?? 'enemy');
      this.dynamic.add(node);
      return node;
    });
    this.enemySignature = signature;
  }

  ensureCount(list, targetCount, factory) {
    while (list.length < targetCount) {
      const node = factory();
      this.dynamic.add(node);
      list.push(node);
    }
    while (list.length > targetCount) {
      const node = list.pop();
      this.releaseDynamicNode(node);
    }
  }

  bodyPosition(node, body, z) {
    node.position.set(
      (body.x + body.w / 2) / TILE,
      this.stage.height - (body.y + body.h / 2) / TILE,
      z
    );
  }

  bodyBottom(body) {
    return this.stage.height - (body.y + body.h) / TILE;
  }

  spawnLandingDust(body, time) {
    const T = this.THREE;
    const material = new T.MeshBasicMaterial({
      color: 0xeaf0d8,
      transparent: true,
      opacity: .3,
      depthWrite: false
    });
    const group = new T.Group();
    const geometry = this.geometry('landing-dust', () => new T.SphereGeometry(.5, 8, 6));
    for (const [x, y, s] of [[-.23, .015, .12], [0, .04, .15], [.23, .015, .11]]) {
      const puff = this.mesh(geometry, material);
      puff.position.set(x, y, 0);
      puff.scale.set(s * 1.6, s, s);
      group.add(puff);
    }
    group.position.set((body.x + body.w / 2) / TILE, this.bodyBottom(body) + .035, .78);
    group.renderOrder = 4;
    this.dynamic.add(group);
    this.effects.push({ node: group, material, born: time, baseY: group.position.y });
  }

  updateEffects(time) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      const age = time - effect.born;
      if (age < 0 || age >= .38) {
        this.dynamic.remove(effect.node);
        effect.material.dispose();
        this.effects.splice(i, 1);
        continue;
      }
      const t = age / .38;
      effect.node.position.y = effect.baseY + t * .16;
      const grow = 1 + t * 1.35;
      effect.node.scale.set(grow, grow, grow);
      effect.material.opacity = .3 * (1 - t);
    }
  }

  updatePlayerSprite(node, player, time) {
    // Anchor the visible feet to the collision body's bottom, not image center.
    node.position.set(
      (player.x + player.w / 2) / TILE,
      this.bodyBottom(player),
      .42
    );
    const playerFacing = player.vx < -.01 ? -1 : player.vx > .01 ? 1 : (player.facing ?? 1);
    const playerRunning = player.grounded && Math.abs(player.vx) > 1;
    const walkingLeft = playerRunning && playerFacing < 0;
    const jumpingLeft = !player.grounded && playerFacing < 0;
    const dedicatedLeft = walkingLeft || jumpingLeft;
    const walkTextures = walkingLeft ? this.playerLeftTextures : this.playerTextures;
    const playerFrame = playerRunning ? Math.floor(time * 8) % 2 : 0;
    const characterFrameName = characterFrameNameFor(player, time);
    const sheetFrames = this.sheetTextures && PLAYER_SHEETS[this.playerCharacter].frames;
    const playerTexture = this.sheetTextures ? this.sheetTextures[characterFrameName]
      : !player.grounded ? (jumpingLeft ? this.playerLeftJumpTexture : this.playerJumpTexture)
        : playerRunning ? walkTextures[playerFrame] : this.playerIdleTexture;
    // All player materials already use a map. Swapping it needs no shader recompile.
    const fallback = this.fallbackTexture && !playerTexture?.image;
    node.material.map = fallback ? this.fallbackTexture : playerTexture;
    if (sheetFrames) {
      const source = sheetFrames[characterFrameName];
      const playerHeight = this.playerCharacter === 'jo' ? 1.76 : 1.72;
      node.center.set((source.anchorX ?? source.w / 2) / source.w, 0);
      node.scale.set(playerHeight * source.w / source.h, playerHeight, 1);
    } else if (fallback) {
      node.center.set(.5, .0375);
      node.scale.set(1.55 * playerFacing, 1.55, 1);
    } else {
      // Source PNGs have different transparent margins (all are 1254px square).
      const footY = !player.grounded ? (jumpingLeft ? 1156 : 1155)
        : playerRunning ? (walkingLeft ? [1153, 1135] : [1121, 1157])[playerFrame] : 1193;
      node.center.set(dedicatedLeft ? .38 : .62, 1 - footY / 1254);
      const playerScale = node.userData.baseScale ?? 1.55;
      node.scale.set(playerScale * (!dedicatedLeft && playerFacing < 0 ? -1 : 1), playerScale, 1);
    }
  }

  updateDynamic(game, time, ghost = null) {
    this.updatePlayerSprite(this.playerNode, game.player, time);
    if (ghost && !this.ghostNode) {
      // Share the selected character's textures, but use a separate material.
      this.ghostNode = new this.THREE.Sprite(this.playerNode.material.clone());
      this.ghostNode.renderOrder = this.playerNode.renderOrder - 1;
      this.dynamic.add(this.ghostNode);
    }
    if (this.ghostNode) this.ghostNode.visible = Boolean(ghost);
    if (ghost) {
      this.updatePlayerSprite(this.ghostNode, ghost, time);
      this.ghostNode.material.opacity = ghost.opacity;
    }

    this.playerShadow.visible = Boolean(game.player.grounded);
    if (this.playerShadow.visible) {
      this.playerShadow.position.set(
        (game.player.x + game.player.w / 2) / TILE,
        this.bodyBottom(game.player) + .045,
        .415
      );
      const speedSquash = Math.min(.16, Math.abs(game.player.vx) / (TILE * 16));
      this.playerShadow.scale.set(1.05 + speedSquash, .3 - speedSquash * .35, 1);
      this.playerShadow.material.opacity = .2;
    }

    if (this.lastLandingSerial === null) {
      this.lastLandingSerial = game.landingSerial;
    } else if (game.landingSerial !== this.lastLandingSerial) {
      this.lastLandingSerial = game.landingSerial;
      if (game.player.grounded) this.spawnLandingDust(game.player, time);
    }
    this.updateEffects(time);

    this.ensureEnemies(game);
    for (let i = 0; i < game.enemies.length; i++) {
      const enemy = game.enemies[i];
      const node = this.enemyNodes[i];
      animateAnimeEnemy(this, node, enemy, time + i * .125);
    }

    this.ensureCount(this.platformNodes, game.movingPlatforms.length, () => this.makePart('movingPlatform', game.movingPlatforms[this.platformNodes.length]));
    for (let i = 0; i < game.movingPlatforms.length; i++) {
      const p = game.movingPlatforms[i];
      const node = this.platformNodes[i];
      node.position.set((p.x + p.w / 2) / TILE, this.stage.height - p.y / TILE - .5, 0);
    }

    this.ensureCount(this.crateNodes, game.crates.length, () => this.makePart('crate'));
    for (let i = 0; i < game.crates.length; i++) {
      this.bodyPosition(this.crateNodes[i], game.crates[i], .46);
      this.crateNodes[i].scale.setScalar(.84);
    }

    this.ensureCount(this.projectileNodes, game.projectiles.length, () => this.sphere(.3, .22, .24, '#344950'));
    for (let i = 0; i < game.projectiles.length; i++) {
      const shot = game.projectiles[i];
      this.bodyPosition(this.projectileNodes[i], shot, .62);
      this.projectileNodes[i].rotation.z = time * 8;
    }
  }

  updateCamera(cameraPx, cameraYPx, scale, width, height, player = null) {
    const visibleW = width / scale / TILE;
    const visibleH = height / scale / TILE;
    const baseTargetX = (cameraPx + width / scale / 2) / TILE;
    const baseTargetY = this.stage.height - (cameraYPx + height / scale / 2) / TILE;
    const portrait = height > width * 1.08;
    const focusBlend = portrait ? .2 : .08;
    const playerX = player ? (player.x + player.w / 2) / TILE : baseTargetX;
    const playerY = player ? this.stage.height - (player.y + player.h / 2) / TILE : baseTargetY;
    const targetX = baseTargetX * (1 - focusBlend) + playerX * focusBlend;
    const targetY = baseTargetY * (1 - focusBlend) + playerY * focusBlend;
    const fov = this.camera.fov * Math.PI / 180;
    const baseDistance = visibleH / (2 * Math.tan(fov / 2));
    const distance = Math.max(portrait ? 6.6 : 7.2, baseDistance * (portrait ? .88 : .96));

    this.camera.position.set(
      targetX + visibleW * (portrait ? .045 : .055),
      targetY + visibleH * (portrait ? .055 : .075),
      distance
    );
    this.camera.lookAt(targetX, targetY + (portrait ? .02 : 0), .08);
    this.sun.position.set(targetX + 7, targetY + 13, 11);
    this.sun.target.position.set(targetX, targetY, 0);
    if (!this.sun.target.parent) this.scene.add(this.sun.target);
  }

  render(game, cameraPx, cameraYPx, scale, width, height, time, ghost = null) {
    if (width <= 0 || height <= 0) return;
    this.updateStatic(game, time);
    this.updateDynamic(game, time, ghost);
    updatePowerAura(this, game, time);
    this.updateCamera(cameraPx, cameraYPx, scale, width, height, game?.player);
    this.updateBackdrop(width, height, cameraPx, cameraYPx, scale);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const node of this.enemyNodes) this.releaseDynamicNode(node);
    this.enemyNodes = [];
    for (const effect of this.effects) {
      this.dynamic.remove(effect.node);
      effect.material.dispose();
    }
    this.effects = [];
    if (this.playerShadow?.userData.ownedMaterial) {
      this.playerShadow.userData.ownedMaterial.dispose();
      this.playerShadow.userData.ownedMaterial = null;
    }
    this.ghostNode?.material.dispose();
    if (this.playerNode?.userData.ownedMaterial) {
      this.playerNode.userData.ownedMaterial.dispose();
      this.playerNode.userData.ownedMaterial = null;
    }
    for (const texture of this.playerTextures) texture.dispose();
    for (const texture of this.playerLeftTextures) texture.dispose();
    this.playerJumpTexture?.dispose();
    this.playerLeftJumpTexture?.dispose();
    this.playerIdleTexture?.dispose();
    if (this.playerSheet) this.playerSheet.onload = null;
    for (const material of this.materials.values()) material.dispose();
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const texture of this.animeTextures) texture.dispose();
    this.outlineMaterial.dispose();
    this.renderer.dispose();
  }
}
