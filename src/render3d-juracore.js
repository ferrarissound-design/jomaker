import { JURACORE_WARNING } from './juracore-runtime.js';

export function makeJuracore(view) {
  const T = view.THREE;
  const group = new T.Group();
  if (!view.materials.has('juracore')) {
    view.materials.set('juracore', new T.MeshToonMaterial({
      color: 0xe79032,
      emissive: 0x8b3e12,
      emissiveIntensity: .52,
      gradientMap: view.toonRamp
    }));
    view.materials.set('juracore-glow', new T.MeshBasicMaterial({ color: 0xfff3bc }));
  }

  const core = new T.Mesh(
    view.geometry('juracore', () => new T.DodecahedronGeometry(.33, 0)),
    view.materials.get('juracore')
  );
  const glow = view.materials.get('juracore-glow');
  const center = new T.Mesh(view.geometry('juracore-center', () => new T.OctahedronGeometry(.1)), glow);
  center.position.z = .31;
  group.add(core, center);

  const moteGeometry = view.geometry('juracore-mote', () => new T.OctahedronGeometry(.045));
  const motes = [];
  for (let i = 0; i < 5; i++) {
    const mote = new T.Mesh(moteGeometry, glow);
    group.add(mote);
    motes.push(mote);
  }
  group.userData.juracore = { core, center, motes };
  return group;
}

export function updateJuracore(node, time) {
  const { core, center, motes } = node.userData.juracore;
  core.rotation.x = time * .7;
  core.rotation.y = time * 1.3;
  const pulse = 1 + Math.sin(time * 5.2) * .07;
  core.scale.set(pulse, 1.15 * pulse, .72 * pulse);
  center.scale.set(.7 * pulse, 1.7 * pulse, .55 * pulse);
  motes.forEach((mote, i) => {
    const a = time * 1.7 + i * Math.PI * 2 / motes.length;
    const r = .48 + (i % 2) * .06;
    mote.position.set(Math.cos(a) * r, Math.sin(a) * r * .68, .12 + Math.sin(a * 1.4) * .05);
    mote.rotation.z = -time * 2 + i;
  });
}

function makePowerAura(renderer) {
  const T = renderer.THREE;
  const group = new T.Group();
  group.renderOrder = 8;

  const ringMaterial = new T.MeshBasicMaterial({
    color: 0xffb43c,
    transparent: true,
    opacity: .58,
    depthWrite: false,
    side: T.DoubleSide
  });
  const ringGeometry = new T.RingGeometry(.48, .56, 32);
  const ring = new T.Mesh(ringGeometry, ringMaterial);
  group.add(ring);

  const moteMaterial = new T.MeshBasicMaterial({
    color: 0xffe08a,
    transparent: true,
    opacity: .95,
    depthWrite: false
  });
  const moteGeometry = new T.OctahedronGeometry(.055, 0);
  const motes = [];
  for (let i = 0; i < 7; i++) {
    const mote = new T.Mesh(moteGeometry, moteMaterial);
    group.add(mote);
    motes.push(mote);
  }

  renderer.dynamic.add(group);
  renderer.materials.set('power-ring', ringMaterial);
  renderer.materials.set('power-mote', moteMaterial);
  renderer.geometries.set('power-ring', ringGeometry);
  renderer.geometries.set('power-mote', moteGeometry);
  return { group, ring, ringMaterial, motes, moteMaterial };
}

export function updatePowerAura(renderer, game, time) {
  if (!renderer.juracoreAura && !game.juracoreTimer) return;
  const aura = renderer.juracoreAura ??= makePowerAura(renderer);
  const powered = game?.juracoreTimer > 0;
  aura.group.visible = Boolean(powered);
  renderer.playerNode.material.color.setHex(powered ? 0xffe3a1 : 0xffffff);
  renderer.playerNode.material.opacity = 1;
  if (!powered) return;
  const warning = game.juracoreTimer <= JURACORE_WARNING;
  const flicker = warning && Math.floor(time * 12) % 2 === 0;
  const alpha = flicker ? .22 : .62;
  const cx = (game.player.x + game.player.w / 2) / 48;
  const cy = renderer.stage.height - (game.player.y + game.player.h / 2) / 48;
  aura.group.position.set(cx, cy, .44);
  aura.group.rotation.z = -time * .35;
  const pulse = 1 + Math.sin(time * 8) * .08;
  aura.ring.scale.setScalar(pulse);
  aura.ringMaterial.opacity = alpha;
  aura.moteMaterial.opacity = flicker ? .38 : .95;
  aura.motes.forEach((mote, i) => {
    const a = -time * (2.1 + i * .025) + i * Math.PI * 2 / aura.motes.length;
    const r = .66 + (i % 3) * .07;
    mote.position.set(Math.cos(a) * r, Math.sin(a) * r * .78, .04 + (i % 2) * .03);
    const s = .8 + Math.sin(time * 5 + i) * .18;
    mote.scale.setScalar(s);
  });
  renderer.playerNode.material.opacity = flicker ? .72 : 1;
}
